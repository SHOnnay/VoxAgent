// voiceSocket.js — WebSocket Voice Call Pipeline
//
// Protocol flow:
//   Client                          Server
//     │── {type:'start', ...}  ──────▶│  Create/load session
//     │◀── {type:'ready'}      ───────│
//     │── {type:'audio', data} ──────▶│  STT → LLM → TTS
//     │◀── {type:'transcript'} ───────│  User transcript
//     │◀── {type:'thinking'}   ───────│  LLM processing
//     │◀── {type:'delta', ...} ───────│  Streaming LLM token
//     │◀── {type:'audio', ...} ───────│  TTS audio chunk
//     │◀── {type:'turn_done'}  ───────│  Turn complete
//     │── {type:'stop'}        ──────▶│  End call
//     │◀── {type:'summary'}    ───────│  Call summary + QA score

const WebSocket = require('ws');
const { v4: uuidv4 } = require('uuid');
const { getDb } = require('../db');
const { chat, generateSummary, generateQualityScore, INDUSTRY_CONFIGS } = require('../ai');
const { transcribeAudio, isValidAudioBuffer } = require('./stt');
const { synthesizeSpeech, selectVoice } = require('./tts');

// Active voice sessions: wsId → session state
const activeSessions = new Map();

function setupVoiceWebSocket(server) {
  const wss = new WebSocket.Server({ server, path: '/voice' });

  wss.on('connection', (ws, req) => {
    const wsId = uuidv4();
    const clientIp = req.socket.remoteAddress;
    console.log(`[Voice] Client connected: ${wsId} (${clientIp})`);

    const state = {
      wsId,
      sessionId: null,
      industry: 'telecom',
      language: 'en',
      voice: 'nova',
      gender: 'neutral',
      audioChunks: [],
      isProcessing: false,
      turnCount: 0,
    };
    activeSessions.set(wsId, state);

    ws.on('message', async (rawMsg) => {
      try {
        // Check if binary (audio chunk) or JSON (control message)
        if (rawMsg instanceof Buffer && rawMsg[0] !== 0x7B) {
          // Binary audio data — accumulate
          state.audioChunks.push(rawMsg);
          return;
        }

        const msg = JSON.parse(rawMsg.toString());
        await handleMessage(ws, state, msg);
      } catch (err) {
        send(ws, { type: 'error', message: err.message });
      }
    });

    ws.on('close', () => {
      console.log(`[Voice] Client disconnected: ${wsId}`);
      activeSessions.delete(wsId);
    });

    ws.on('error', (err) => {
      console.error(`[Voice] WS error ${wsId}:`, err.message);
    });

    // Send connection acknowledgment
    send(ws, { type: 'connected', wsId });
  });

  console.log('[Voice] WebSocket server ready on /voice');
  return wss;
}

async function handleMessage(ws, state, msg) {
  switch (msg.type) {

    case 'start': {
      // Initialize voice call session
      const { sessionId, customerName, customerPhone, industry, language, voice, gender } = msg;

      state.industry = INDUSTRY_CONFIGS[industry] ? industry : 'telecom';
      state.language = language || 'en';
      state.voice = voice || selectVoice(state.language, gender);
      state.gender = gender || 'neutral';

      const db = getDb();

      if (sessionId) {
        // Resume existing session
        const existing = db.prepare('SELECT * FROM sessions WHERE id = ?').get(sessionId);
        if (existing) {
          state.sessionId = sessionId;
          send(ws, { type: 'ready', sessionId, resumed: true, industry: state.industry });
          return;
        }
      }

      // Create new session
      const newId = uuidv4();
      db.prepare(`
        INSERT INTO sessions (id, customer_name, customer_phone, industry, session_type)
        VALUES (?, ?, ?, ?, 'voice')
      `).run(newId, customerName || 'Caller', customerPhone || null, state.industry);

      state.sessionId = newId;

      // Greeting message
      const greeting = buildGreeting(customerName, state.industry);
      const greetingTts = await synthesizeSpeech(greeting, { voice: state.voice, speed: 1.0 });

      // Save greeting as first message
      db.prepare(
        `INSERT INTO messages (id, session_id, role, content, model_used) VALUES (?, ?, 'assistant', ?, 'greeting')`
      ).run(uuidv4(), newId, greeting);

      send(ws, {
        type: 'ready',
        sessionId: newId,
        industry: state.industry,
        greeting,
        ...(greetingTts.fallback
          ? { tts: 'browser', text: greeting }
          : { tts: 'audio', audio: greetingTts.audio.toString('base64'), format: greetingTts.format }
        ),
      });
      break;
    }

    case 'audio_end': {
      // Client signals end of audio chunk — process accumulated buffer
      if (state.isProcessing) {
        send(ws, { type: 'busy', message: 'Processing previous turn, please wait.' });
        return;
      }

      if (state.audioChunks.length === 0) {
        send(ws, { type: 'error', message: 'No audio received.' });
        return;
      }

      const audioBuffer = Buffer.concat(state.audioChunks);
      state.audioChunks = [];

      if (!isValidAudioBuffer(audioBuffer)) {
        send(ws, { type: 'error', message: 'Audio too short or empty.' });
        return;
      }

      state.isProcessing = true;
      await processTurn(ws, state, audioBuffer, msg.mimeType || 'audio/webm');
      state.isProcessing = false;
      break;
    }

    case 'text_input': {
      // Direct text input (typing fallback or testing)
      if (!msg.text?.trim()) return;
      if (state.isProcessing) {
        send(ws, { type: 'busy', message: 'Processing, please wait.' });
        return;
      }
      state.isProcessing = true;
      await processTextTurn(ws, state, msg.text.trim());
      state.isProcessing = false;
      break;
    }

    case 'stop': {
      // End call — generate summary and QA
      await endCall(ws, state);
      break;
    }

    case 'interrupt': {
      // User interrupted — signal processing should stop (best-effort)
      state.isProcessing = false;
      send(ws, { type: 'interrupted' });
      break;
    }

    default:
      send(ws, { type: 'error', message: `Unknown message type: ${msg.type}` });
  }
}

async function processTurn(ws, state, audioBuffer, mimeType) {
  const db = getDb();

  // 1. STT
  send(ws, { type: 'transcribing' });
  let transcript;
  try {
    const sttResult = await transcribeAudio(audioBuffer, mimeType, state.language);
    transcript = sttResult.text;
    if (sttResult.language && sttResult.language !== state.language) {
      state.language = sttResult.language; // auto-update detected language
    }
  } catch (err) {
    send(ws, { type: 'error', message: `STT failed: ${err.message}` });
    return;
  }

  if (!transcript) {
    send(ws, { type: 'error', message: 'Could not transcribe audio. Please try again.' });
    return;
  }

  send(ws, { type: 'transcript', text: transcript, role: 'user' });
  await processTextTurn(ws, state, transcript);
}

async function processTextTurn(ws, state, userText) {
  const db = getDb();
  const session = db.prepare('SELECT * FROM sessions WHERE id = ?').get(state.sessionId);
  if (!session || session.status === 'closed') {
    send(ws, { type: 'error', message: 'Session not found or closed.' });
    return;
  }

  // Save user message
  db.prepare(
    `INSERT INTO messages (id, session_id, role, content) VALUES (?, ?, 'user', ?)`
  ).run(uuidv4(), state.sessionId, userText);

  const allMessages = db.prepare(
    'SELECT role, content FROM messages WHERE session_id = ? ORDER BY created_at ASC'
  ).all(state.sessionId);

  // 2. LLM
  send(ws, { type: 'thinking' });

  let aiResponse;
  try {
    aiResponse = await chat(allMessages, {
      customerName: session.customer_name,
      industry: state.industry,
      escalated: !!session.escalated,
      voiceMode: true, // hint to keep responses concise for voice
    });
  } catch (err) {
    send(ws, { type: 'error', message: `AI error: ${err.message}` });
    return;
  }

  // Clean response for voice — strip markdown, keep natural
  const voiceText = cleanForVoice(aiResponse.content);

  send(ws, { type: 'response_text', text: voiceText, escalated: aiResponse.escalated });

  // 3. TTS
  send(ws, { type: 'synthesizing' });
  const ttsResult = await synthesizeSpeech(voiceText, { voice: state.voice, speed: 1.0 });

  // Save assistant message
  const asstMsgId = uuidv4();
  db.prepare(
    `INSERT INTO messages (id, session_id, role, content, model_used, tokens_used) VALUES (?, ?, 'assistant', ?, ?, ?)`
  ).run(asstMsgId, state.sessionId, aiResponse.content, aiResponse.modelUsed, aiResponse.tokensUsed);

  // Update session
  const escalateNow = aiResponse.escalated && !session.escalated;
  if (escalateNow) {
    const slaHours = { critical: 1, high: 4, medium: 8, low: 24 };
    const hours = slaHours[aiResponse.escalationPriority] || 8;
    db.prepare(
      `INSERT INTO escalations (id, session_id, reason, priority, urgency, sla_deadline)
       VALUES (?, ?, ?, ?, ?, datetime('now', '+${hours} hours'))`
    ).run(uuidv4(), state.sessionId, aiResponse.escalationReason, aiResponse.escalationPriority || 'medium', aiResponse.urgency || 5);
  }

  db.prepare(`
    UPDATE sessions SET
      sentiment = ?, category = COALESCE(?, category), urgency = ?,
      escalated = CASE WHEN ? = 1 THEN 1 ELSE escalated END,
      status = CASE WHEN ? = 1 THEN 'escalated' ELSE status END,
      total_tokens = total_tokens + ?, message_count = message_count + 1,
      updated_at = CURRENT_TIMESTAMP
    WHERE id = ?
  `).run(
    aiResponse.sentiment, aiResponse.category || null, aiResponse.urgency || 3,
    escalateNow ? 1 : 0, escalateNow ? 1 : 0,
    aiResponse.tokensUsed, state.sessionId
  );

  state.turnCount++;

  // 4. Send audio or fallback
  if (ttsResult.fallback) {
    send(ws, {
      type: 'turn_done',
      tts: 'browser',
      text: voiceText,
      escalated: aiResponse.escalated,
      escalationReason: aiResponse.escalationReason,
      sentiment: aiResponse.sentiment,
      category: aiResponse.category,
      modelUsed: aiResponse.modelUsed,
      turnCount: state.turnCount,
    });
  } else {
    send(ws, {
      type: 'turn_done',
      tts: 'audio',
      audio: ttsResult.audio.toString('base64'),
      format: ttsResult.format,
      text: voiceText,
      escalated: aiResponse.escalated,
      escalationReason: aiResponse.escalationReason,
      sentiment: aiResponse.sentiment,
      category: aiResponse.category,
      modelUsed: aiResponse.modelUsed,
      turnCount: state.turnCount,
    });
  }
}

async function endCall(ws, state) {
  const db = getDb();
  const session = db.prepare('SELECT * FROM sessions WHERE id = ?').get(state.sessionId);
  if (!session) { send(ws, { type: 'error', message: 'Session not found.' }); return; }

  send(ws, { type: 'ending' });

  const messages = db.prepare(
    'SELECT role, content FROM messages WHERE session_id = ? ORDER BY created_at ASC'
  ).all(state.sessionId);

  let summary = 'No messages in session.';
  let qualityScore = null;

  if (messages.length > 1) {
    try { summary = await generateSummary(messages, state.industry); } catch {}
    try { qualityScore = await generateQualityScore(messages, state.industry, summary); } catch {}
  }

  db.prepare(`
    UPDATE sessions SET
      status = 'closed', summary = ?,
      resolution_score = ?, csat_prediction = ?, agent_score = ?,
      first_contact_resolution = ?, issue_resolved = ?, qa_feedback = ?,
      updated_at = CURRENT_TIMESTAMP
    WHERE id = ?
  `).run(
    summary,
    qualityScore?.resolutionScore ?? null, qualityScore?.csatPrediction ?? null, qualityScore?.agentScore ?? null,
    qualityScore?.firstContactResolution ? 1 : 0, qualityScore?.issueResolved ? 1 : 0, qualityScore?.feedback ?? null,
    state.sessionId
  );

  send(ws, {
    type: 'summary',
    summary,
    qualityScore,
    turnCount: state.turnCount,
    sessionId: state.sessionId,
  });
}

function buildGreeting(customerName, industry) {
  const names = {
    telecom: 'TeleSupport',
    banking: 'BankAssist',
    healthcare: 'CareDesk',
    ecommerce: 'ShopAgent',
  };
  const agentName = names[industry] || 'VoxAgent';
  const name = customerName && customerName !== 'Caller' ? `, ${customerName}` : '';
  return `Hello${name}! Thank you for calling ${agentName}. I'm your AI assistant. How can I help you today?`;
}

function cleanForVoice(text) {
  return text
    .replace(/ESCALATE:\s*[^\n]+\n?/g, '')
    .replace(/\*\*(.+?)\*\*/g, '$1')       // bold
    .replace(/\*(.+?)\*/g, '$1')            // italic
    .replace(/`(.+?)`/g, '$1')              // code
    .replace(/#{1,6}\s/g, '')               // headers
    .replace(/^\s*[-•]\s/gm, '')            // bullets
    .replace(/\n{2,}/g, '. ')              // paragraph breaks → pause
    .replace(/\n/g, ' ')
    .trim();
}

function send(ws, data) {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(data));
  }
}

// Export active sessions count for health endpoint
function getActiveVoiceSessions() {
  return activeSessions.size;
}

module.exports = { setupVoiceWebSocket, getActiveVoiceSessions };
