const express = require('express');
const router = express.Router();
const { v4: uuidv4 } = require('uuid');
const { getDb } = require('../db');
const { chat, chatStream, generateSummary, generateQualityScore, INDUSTRY_CONFIGS } = require('../ai');

// GET /api/sessions/meta/industries — must be BEFORE /:id to avoid shadowing
router.get('/meta/industries', (req, res) => {
  res.json({ industries: Object.entries(INDUSTRY_CONFIGS).map(([key, c]) => ({ key, label: c.label, name: c.name })) });
});

// POST /api/sessions — create new session
router.post('/', (req, res) => {
  const { customerName, customerPhone, industry } = req.body;
  const industryKey = INDUSTRY_CONFIGS[industry] ? industry : 'telecom';
  const db = getDb();
  const id = uuidv4();

  db.prepare(`
    INSERT INTO sessions (id, customer_name, customer_phone, industry)
    VALUES (?, ?, ?, ?)
  `).run(id, customerName || 'Anonymous', customerPhone || null, industryKey);

  res.json({ sessionId: id, industry: industryKey });
});

// GET /api/sessions/:id — get session with messages
router.get('/:id', (req, res) => {
  const db = getDb();
  const session = db.prepare('SELECT * FROM sessions WHERE id = ?').get(req.params.id);
  if (!session) return res.status(404).json({ error: 'Session not found' });

  const messages = db.prepare(
    'SELECT * FROM messages WHERE session_id = ? ORDER BY created_at ASC'
  ).all(req.params.id);

  res.json({ session, messages });
});

// POST /api/sessions/:id/messages/stream — streaming SSE endpoint
router.post('/:id/messages/stream', async (req, res) => {
  const { content } = req.body;
  if (!content?.trim()) return res.status(400).json({ error: 'Message content required' });

  const db = getDb();
  const session = db.prepare('SELECT * FROM sessions WHERE id = ?').get(req.params.id);
  if (!session) return res.status(404).json({ error: 'Session not found' });
  if (session.status === 'closed') return res.status(400).json({ error: 'Session is closed' });

  // Save user message
  const userMsgId = uuidv4();
  db.prepare(
    `INSERT INTO messages (id, session_id, role, content) VALUES (?, ?, 'user', ?)`
  ).run(userMsgId, req.params.id, content.trim());

  const allMessages = db.prepare(
    'SELECT role, content FROM messages WHERE session_id = ? ORDER BY created_at ASC'
  ).all(req.params.id);

  try {
    const result = await chatStream(allMessages, {
      customerName: session.customer_name,
      industry: session.industry,
      escalated: !!session.escalated,
    }, res);

    // After streaming finishes, persist the message and run analysis async
    const asstMsgId = uuidv4();
    const modelUsed = result.model === 'accounts/fireworks/models/llama4-maverick-instruct-basic'
      ? 'llama4-maverick' : 'llama4-scout';
    const tokensUsed = result.usage?.total_tokens || 0;

    db.prepare(
      `INSERT INTO messages (id, session_id, role, content, model_used, tokens_used) VALUES (?, ?, 'assistant', ?, ?, ?)`
    ).run(asstMsgId, req.params.id, result.content, modelUsed, tokensUsed);

    // Run analysis in background (non-blocking for stream)
    const { analyzeMessage } = require('../ai');
    analyzeMessage(content.trim(), result.content, session.industry).then(analysis => {
      const escalateNow = (analysis.escalate && !session.escalated);
      if (escalateNow) {
        const escalationId = uuidv4();
        // Compute SLA deadline based on priority
        const slaHours = { critical: 1, high: 4, medium: 8, low: 24 };
        const hours = slaHours[analysis.escalationPriority] || 8;
        db.prepare(
          `INSERT INTO escalations (id, session_id, reason, priority, urgency, sla_deadline)
           VALUES (?, ?, ?, ?, ?, datetime('now', '+${hours} hours'))`
        ).run(escalationId, req.params.id, analysis.escalationReason, analysis.escalationPriority, analysis.urgency);
      }

      db.prepare(`
        UPDATE sessions SET
          sentiment = ?,
          category = COALESCE(?, category),
          urgency = ?,
          escalated = CASE WHEN ? = 1 THEN 1 ELSE escalated END,
          status = CASE WHEN ? = 1 THEN 'escalated' ELSE status END,
          total_tokens = total_tokens + ?,
          message_count = message_count + 1,
          updated_at = CURRENT_TIMESTAMP
        WHERE id = ?
      `).run(
        analysis.sentiment,
        analysis.category || null,
        analysis.urgency,
        escalateNow ? 1 : 0,
        escalateNow ? 1 : 0,
        tokensUsed,
        req.params.id
      );
    }).catch(err => console.error('Background analysis error:', err));

  } catch (err) {
    console.error('Stream error:', err);
    if (!res.headersSent) {
      res.status(500).json({ error: 'AI service error', detail: err.message });
    }
  }
});

// POST /api/sessions/:id/messages — non-streaming fallback
router.post('/:id/messages', async (req, res) => {
  const { content } = req.body;
  if (!content?.trim()) return res.status(400).json({ error: 'Message content required' });

  const db = getDb();
  const session = db.prepare('SELECT * FROM sessions WHERE id = ?').get(req.params.id);
  if (!session) return res.status(404).json({ error: 'Session not found' });
  if (session.status === 'closed') return res.status(400).json({ error: 'Session is closed' });

  const userMsgId = uuidv4();
  db.prepare(
    `INSERT INTO messages (id, session_id, role, content) VALUES (?, ?, 'user', ?)`
  ).run(userMsgId, req.params.id, content.trim());

  const allMessages = db.prepare(
    'SELECT role, content FROM messages WHERE session_id = ? ORDER BY created_at ASC'
  ).all(req.params.id);

  try {
    const aiResponse = await chat(allMessages, {
      customerName: session.customer_name,
      industry: session.industry,
      escalated: !!session.escalated,
    });

    const asstMsgId = uuidv4();
    db.prepare(
      `INSERT INTO messages (id, session_id, role, content, model_used, tokens_used) VALUES (?, ?, 'assistant', ?, ?, ?)`
    ).run(asstMsgId, req.params.id, aiResponse.content, aiResponse.modelUsed, aiResponse.tokensUsed);

    const escalateNow = aiResponse.escalated && !session.escalated;
    if (escalateNow) {
      const escalationId = uuidv4();
      const slaHours = { critical: 1, high: 4, medium: 8, low: 24 };
      const hours = slaHours[aiResponse.escalationPriority] || 8;
      db.prepare(
        `INSERT INTO escalations (id, session_id, reason, priority, urgency, sla_deadline)
         VALUES (?, ?, ?, ?, ?, datetime('now', '+${hours} hours'))`
      ).run(escalationId, req.params.id, aiResponse.escalationReason, aiResponse.escalationPriority, aiResponse.urgency || 5);
    }

    db.prepare(`
      UPDATE sessions SET
        sentiment = ?,
        category = COALESCE(?, category),
        urgency = ?,
        escalated = CASE WHEN ? = 1 THEN 1 ELSE escalated END,
        status = CASE WHEN ? = 1 THEN 'escalated' ELSE status END,
        total_tokens = total_tokens + ?,
        message_count = message_count + 1,
        updated_at = CURRENT_TIMESTAMP
      WHERE id = ?
    `).run(
      aiResponse.sentiment,
      aiResponse.category || null,
      aiResponse.urgency || 3,
      escalateNow ? 1 : 0,
      escalateNow ? 1 : 0,
      aiResponse.tokensUsed,
      req.params.id
    );

    res.json({
      message: { id: asstMsgId, role: 'assistant', content: aiResponse.content },
      escalated: aiResponse.escalated,
      escalationReason: aiResponse.escalationReason,
      escalationPriority: aiResponse.escalationPriority,
      sentiment: aiResponse.sentiment,
      category: aiResponse.category,
      urgency: aiResponse.urgency,
      modelUsed: aiResponse.modelUsed,
    });
  } catch (err) {
    console.error('AI error:', err);
    res.status(500).json({ error: 'AI service error', detail: err.message });
  }
});

// POST /api/sessions/:id/close — close, summarize, and quality score
router.post('/:id/close', async (req, res) => {
  const db = getDb();
  const session = db.prepare('SELECT * FROM sessions WHERE id = ?').get(req.params.id);
  if (!session) return res.status(404).json({ error: 'Session not found' });

  const messages = db.prepare(
    'SELECT role, content FROM messages WHERE session_id = ? ORDER BY created_at ASC'
  ).all(req.params.id);

  let summary = 'No messages in session.';
  let qualityScore = null;

  if (messages.length > 0) {
    try {
      summary = await generateSummary(messages, session.industry);
    } catch {
      summary = 'Summary generation failed.';
    }

    try {
      qualityScore = await generateQualityScore(messages, session.industry, summary);
    } catch {
      qualityScore = null;
    }
  }

  db.prepare(`
    UPDATE sessions SET
      status = 'closed',
      summary = ?,
      resolution_score = ?,
      csat_prediction = ?,
      agent_score = ?,
      first_contact_resolution = ?,
      issue_resolved = ?,
      qa_feedback = ?,
      updated_at = CURRENT_TIMESTAMP
    WHERE id = ?
  `).run(
    summary,
    qualityScore?.resolutionScore ?? null,
    qualityScore?.csatPrediction ?? null,
    qualityScore?.agentScore ?? null,
    qualityScore?.firstContactResolution ? 1 : 0,
    qualityScore?.issueResolved ? 1 : 0,
    qualityScore?.feedback ?? null,
    req.params.id
  );

  res.json({ summary, qualityScore });
});

module.exports = router;
