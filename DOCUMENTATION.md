# VoxAgent Documentation

## Table of Contents

1. [Overview](#overview)
2. [How the Voice Pipeline Works](#how-the-voice-pipeline-works)
3. [Fireworks AI Models Used](#fireworks-ai-models-used)
4. [Backend Reference](#backend-reference)
5. [Frontend Reference](#frontend-reference)
6. [Database Schema](#database-schema)
7. [WebSocket Protocol (full)](#websocket-protocol-full)
8. [REST API (full)](#rest-api-full)
9. [Configuration Guide](#configuration-guide)
10. [Customization Guide](#customization-guide)
11. [Deployment Guide](#deployment-guide)
12. [FAQ](#faq)

---

## Overview

VoxAgent is a full-stack voice AI call center platform. It is designed to be:

- **Working out of the box** — clone, configure two env vars, run `docker compose up`
- **Trainable** — every prompt, knowledge base, language setting, and escalation rule is editable
- **Open source** — designed for the community to fork and adapt for specific countries, languages, and industries

The core idea is to match what commercial products like Bland.ai or Retell.ai do, but in a self-hostable, open, and hackable form.

---

## How the Voice Pipeline Works

A single voice turn follows this path:

```
1. User presses mic button → browser starts recording (MediaRecorder)
2. Audio chunks stream to server via WebSocket (binary frames)
3. User releases button → {type:'audio_end'} sent
4. Server concatenates audio chunks → Buffer
5. Buffer sent to Fireworks AI Whisper v3 (STT)
6. Transcript returned → saved to DB as user message
7. Full conversation history passed to complexity router
8. Router selects LLaMA 4 Scout or LLaMA 4 Maverick
9. Fireworks AI returns LLM response
10. Response analyzed (sentiment, category, escalation) by a second fast model call
11. Response text sent to Fireworks AI TTS (or browser TTS fallback)
12. Audio returned as base64 → client plays it back
13. Session DB updated with sentiment, category, tokens, escalation if triggered
```

All of this happens inside `backend/src/voice/voiceSocket.js → processTurn()`.

For text chat (ChatPage), the same flow runs but skips STT and TTS — going REST → LLM → SSE stream back to browser.

---

## Fireworks AI Models Used

| Role | Model ID | AMD Hardware |
|------|----------|-------------|
| Fast LLM | `accounts/fireworks/models/llama4-scout-instruct-basic` | Yes |
| Smart LLM | `accounts/fireworks/models/llama4-maverick-instruct-basic` | Yes |
| STT | `whisper-v3` via `/v1/audio/transcriptions` | Yes |
| TTS | `accounts/fireworks/models/f5-tts` via `/v1/audio/speech` | Yes (preview) |
| Analysis | `llama4-scout-instruct-basic` (separate call, JSON-only mode) | Yes |

**Why two LLM models?** Cost and latency. Scout handles 80%+ of calls (billing lookups, FAQs, order tracking). Maverick is reserved for fraud reports, legal threats, complex disputes, and long sessions where the customer is frustrated. This routing is the same pattern enterprise call centers use with skill-based routing.

**TTS fallback**: Fireworks TTS is in preview and may not always be available. When unavailable, the server returns `{tts:'browser', text}` and the client uses `window.speechSynthesis` instead. This makes the demo fully functional even without TTS credits.

---

## Backend Reference

### File: `backend/src/server.js`

Entry point. Creates an Express app, attaches middleware (Helmet, CORS, rate limiting, Morgan), mounts REST routers, then calls `setupVoiceWebSocket(server)` to attach the WebSocket server to the same HTTP server.

Key: `http.createServer(app)` is used instead of `app.listen()` because both HTTP and WebSocket need to share port 3001.

### File: `backend/src/ai.js`

All Fireworks AI calls live here. Core exports:

```
chat(messages, sessionContext)           → full turn response with analysis
chatStream(messages, sessionContext, res)→ SSE streaming version
generateSummary(messages, industry)      → 2-3 sentence case note
generateQualityScore(messages, industry, summary) → JSON QA scores
analyzeMessage(userMsg, agentReply, industry) → JSON sentiment/category/escalation
getKnowledgeBase(industry)               → current KB string
updateKnowledgeBase(industry, content)   → update in-memory KB
```

`INDUSTRY_CONFIGS` contains system prompts and escalation triggers per industry.

`knowledgeBase` is an in-memory object. In production, this should be persisted to the DB (the `knowledge_base_log` table tracks updates, but the content itself is in memory and resets on restart). To persist: add a DB read on startup and write on update.

`selectModel()` is the routing logic:
```js
// Returns MODEL_SMART if:
// - session was already escalated
// - message contains any of: fraud, legal, lawyer, lawsuit, complaint, refund, dispute,
//   cancel, angry, furious, manager, supervisor, emergency, police, sue, attorney, harass, threaten
// - message count > 8
// Otherwise returns MODEL_FAST
```

`buildSystemPrompt()` composes the final system prompt from: base industry prompt + voice mode hint (if voice) + customer name + knowledge base + escalation trigger instructions.

### File: `backend/src/voice/voiceSocket.js`

The WebSocket handler. Manages active session state in a `Map`. Each connected client gets a state object:

```js
{
  wsId,           // unique connection ID
  sessionId,      // DB session ID (set after 'start' message)
  industry,       // active industry
  language,       // detected or selected language
  voice,          // TTS voice
  audioChunks,    // accumulated binary audio Buffer array
  isProcessing,   // prevents concurrent turns
  turnCount,      // total turns in this call
}
```

Binary WebSocket frames (non-JSON) are treated as audio chunks and accumulated in `state.audioChunks`. When `{type:'audio_end'}` arrives, the chunks are concatenated and the full turn is processed.

`processTurn()` runs STT → saves user message → calls `chat()` → saves assistant message → handles escalation → calls TTS → sends `turn_done`.

`endCall()` generates summary and quality score, updates session to `closed`, sends `{type:'summary'}`.

`cleanForVoice()` strips markdown, bullets, headers, and escalation markers from LLM output before TTS.

### File: `backend/src/voice/stt.js`

Thin wrapper around Fireworks `/v1/audio/transcriptions`. Sends audio as multipart FormData with the Whisper model. Returns `{text, language, duration}`.

`isValidAudioBuffer()` checks that the buffer is >1KB before sending to Fireworks — prevents billing empty clips from double-clicks or background noise.

### File: `backend/src/voice/tts.js`

Calls Fireworks `/v1/audio/speech` with the F5-TTS model. Returns `{audio: Buffer, format: 'mp3', fallback: false}` on success, or `{audio: null, text, format: 'fallback', fallback: true}` when TTS is unavailable.

`selectVoice()` maps language codes to voice IDs. For languages without a specific mapping (e.g. Bengali), the neutral `nova` voice is used — the voice will still speak the synthesized text, though accent accuracy depends on the TTS model's training data.

### File: `backend/src/db.js`

SQLite schema. All tables created with `IF NOT EXISTS` so it is safe to run on an existing DB.

Key tables:
- `sessions` — one row per support session (voice or chat)
- `messages` — all messages in a session (user + assistant)
- `escalations` — escalation events with SLA deadlines
- `voice_sessions` — voice call metadata (language, voice, turn count)
- `knowledge_base_log` — audit log of KB updates

### File: `backend/src/routes/sessions.js`

REST endpoints for customer-facing session management. Chat (text) and session lifecycle. The `/messages/stream` endpoint uses SSE (Server-Sent Events) for streaming LLM output to the chat UI.

### File: `backend/src/routes/admin.js`

Admin-only endpoints (require `x-admin-secret` header). Stats, escalation management, transcript viewing, quality scores, SLA tracking, and knowledge base CRUD.

---

## Frontend Reference

### Hook: `frontend/src/hooks/useVoiceCall.js`

The core voice call logic. Manages:
- WebSocket connection lifecycle
- MediaRecorder (audio capture)
- TTS playback (AudioContext for binary audio, SpeechSynthesis fallback)
- State: phase, transcript, sentiment, escalation, summary, qualityScore

**Phases:**
```
idle → connecting → ready → listening → processing → speaking → ready → ... → ended
```

`connect(options)` opens the WebSocket and sends `{type:'start'}`.

`startListening()` requests mic permission and starts MediaRecorder. Audio chunks stream to the server as binary WebSocket frames every 250ms.

`stopListening()` stops recording, sends `{type:'audio_end'}`.

`sendText(text)` bypasses STT and sends text directly via `{type:'text_input'}`.

`endCall()` sends `{type:'stop'}` and waits for `{type:'summary'}`.

### Page: `frontend/src/pages/VoicePage.jsx`

Three screens:
1. **Setup** — name, phone, language selection → calls `connect()`
2. **Active call** — transcript, waveform animation, push-to-talk button, end call button, optional text input
3. **Ended** — summary, QA score display

The mic button is `onMouseDown/onTouchStart → startListening`, `onMouseUp/onTouchEnd → stopListening`. This gives push-to-talk behavior.

`CallTimer` counts up from call start using a `setInterval`.

`Waveform` shows animated bars during listening state using CSS `@keyframes`.

### Page: `frontend/src/pages/ChatPage.jsx`

Text chat interface. Calls REST `/sessions/:id/messages`. Shows model used per message. Supports session close + summary display.

### Page: `frontend/src/pages/AdminPage.jsx`

Operator dashboard with three tabs:
- **Overview** — stat cards, category bar chart, sentiment pie chart, AMD model routing bars, industry breakdown
- **Escalations** — open escalation queue with resolve action, transcript link
- **Sessions** — recent session table with transcript modal

`TranscriptModal` loads session transcript via `/api/admin/session/:id/transcript` and renders a message-by-message view with model metadata.

---

## Database Schema

```sql
sessions (
  id TEXT PRIMARY KEY,
  customer_name TEXT,
  customer_phone TEXT,
  industry TEXT DEFAULT 'telecom',
  session_type TEXT DEFAULT 'chat',       -- 'chat' or 'voice'
  category TEXT,
  status TEXT DEFAULT 'active',           -- active | escalated | closed
  escalated INTEGER DEFAULT 0,
  sentiment TEXT DEFAULT 'neutral',       -- positive | neutral | negative
  urgency INTEGER DEFAULT 3,              -- 1-10
  total_tokens INTEGER DEFAULT 0,
  message_count INTEGER DEFAULT 0,
  voice_turns INTEGER DEFAULT 0,
  call_duration_seconds INTEGER DEFAULT 0,
  resolution_score REAL,                  -- 0-10 (AI-scored at close)
  csat_prediction REAL,                   -- 1-5 (predicted CSAT)
  agent_score REAL,                       -- 0-10
  first_contact_resolution INTEGER,       -- 0 or 1
  issue_resolved INTEGER,                 -- 0 or 1
  qa_feedback TEXT,
  created_at DATETIME,
  updated_at DATETIME,
  summary TEXT
)

messages (
  id TEXT PRIMARY KEY,
  session_id TEXT,
  role TEXT,                              -- 'user' or 'assistant'
  content TEXT,
  model_used TEXT,                        -- 'llama4-scout' | 'llama4-maverick' | 'greeting'
  tokens_used INTEGER DEFAULT 0,
  input_type TEXT DEFAULT 'text',         -- 'text' | 'voice'
  created_at DATETIME
)

escalations (
  id TEXT PRIMARY KEY,
  session_id TEXT,
  reason TEXT,
  priority TEXT DEFAULT 'medium',         -- low | medium | high | critical
  urgency INTEGER DEFAULT 3,
  resolved INTEGER DEFAULT 0,
  resolved_by TEXT,
  resolved_note TEXT,
  sla_deadline DATETIME,                  -- computed from priority at creation
  created_at DATETIME
)

voice_sessions (
  id TEXT PRIMARY KEY,
  session_id TEXT,
  ws_id TEXT,
  language TEXT DEFAULT 'en',
  voice TEXT DEFAULT 'nova',
  started_at DATETIME,
  ended_at DATETIME,
  turn_count INTEGER DEFAULT 0
)

knowledge_base_log (
  id TEXT PRIMARY KEY,
  industry TEXT,
  updated_by TEXT,
  content_length INTEGER,
  created_at DATETIME
)
```

SLA deadlines by priority: critical = 1 hour, high = 4 hours, medium = 8 hours, low = 24 hours.

---

## WebSocket Protocol (full)

Endpoint: `ws://host/voice`

### Client → Server

**Start call:**
```json
{
  "type": "start",
  "sessionId": "optional-existing-session-id",
  "customerName": "Alice",
  "customerPhone": "+8801700000000",
  "industry": "telecom",
  "language": "en",
  "voice": "nova",
  "gender": "neutral"
}
```

**Send audio:** Binary WebSocket frame (raw audio bytes, sent continuously while recording)

**Signal end of audio:**
```json
{ "type": "audio_end", "mimeType": "audio/webm;codecs=opus" }
```

**Text fallback:**
```json
{ "type": "text_input", "text": "I want to cancel my contract" }
```

**End call:**
```json
{ "type": "stop" }
```

**Interrupt agent:**
```json
{ "type": "interrupt" }
```

### Server → Client

**Connection acknowledged:**
```json
{ "type": "connected", "wsId": "uuid" }
```

**Session ready:**
```json
{
  "type": "ready",
  "sessionId": "uuid",
  "industry": "telecom",
  "resumed": false,
  "greeting": "Hello! Thank you for calling...",
  "tts": "audio",
  "audio": "base64-mp3-data",
  "format": "mp3"
}
```
If TTS unavailable: `"tts": "browser"`, `"text": "greeting text"` (use SpeechSynthesis)

**Status updates:**
```json
{ "type": "transcribing" }
{ "type": "thinking" }
{ "type": "synthesizing" }
{ "type": "ending" }
```

**User transcript:**
```json
{ "type": "transcript", "text": "I want to cancel my plan", "role": "user" }
```

**Agent response text:**
```json
{ "type": "response_text", "text": "I understand you'd like to cancel...", "escalated": false }
```

**Turn complete:**
```json
{
  "type": "turn_done",
  "tts": "audio",
  "audio": "base64-mp3",
  "format": "mp3",
  "text": "spoken text",
  "escalated": false,
  "escalationReason": null,
  "sentiment": "neutral",
  "category": "cancellation",
  "modelUsed": "llama4-scout",
  "turnCount": 3
}
```

**Call summary:**
```json
{
  "type": "summary",
  "summary": "Customer called about billing...",
  "qualityScore": {
    "resolutionScore": 8.5,
    "csatPrediction": 4.0,
    "agentScore": 7.5,
    "firstContactResolution": true,
    "issueResolved": true,
    "feedback": "Consider offering proactive credit before customer asks."
  },
  "turnCount": 7,
  "sessionId": "uuid"
}
```

**Error:**
```json
{ "type": "error", "message": "STT failed: ..." }
```

**Busy (concurrent turn blocked):**
```json
{ "type": "busy", "message": "Processing previous turn, please wait." }
```

---

## REST API (full)

Base URL: `/api`

All admin endpoints require: `x-admin-secret: <your-secret>`

### Sessions

**GET `/api/sessions/meta/industries`**
```json
{
  "industries": [
    { "key": "telecom", "label": "Telecommunications", "name": "TeleSupport" },
    ...
  ]
}
```

**POST `/api/sessions`**
```json
// Request
{ "customerName": "Alice", "customerPhone": "+880...", "industry": "banking" }

// Response
{ "sessionId": "uuid", "industry": "banking" }
```

**GET `/api/sessions/:id`**
```json
{
  "session": { "id": "uuid", "customer_name": "Alice", "industry": "banking", ... },
  "messages": [{ "id": "uuid", "role": "user", "content": "...", "model_used": null }, ...]
}
```

**POST `/api/sessions/:id/messages`**
```json
// Request
{ "content": "I want to dispute a transaction" }

// Response
{
  "message": { "id": "uuid", "role": "assistant", "content": "..." },
  "escalated": false,
  "escalationReason": null,
  "escalationPriority": "low",
  "sentiment": "neutral",
  "category": "transactions",
  "urgency": 4,
  "modelUsed": "llama4-scout"
}
```

**POST `/api/sessions/:id/messages/stream`**
SSE stream. Events:
```
data: {"type":"meta","model":"llama4-scout"}
data: {"type":"delta","content":"I"}
data: {"type":"delta","content":" understand"}
...
data: {"type":"done","content":"full response","usage":{"total_tokens":142}}
```

**POST `/api/sessions/:id/close`**
```json
{
  "summary": "Customer called about a disputed transaction...",
  "qualityScore": { "resolutionScore": 9, "csatPrediction": 4.5, ... }
}
```

### Admin

**GET `/api/admin/stats`**
```json
{
  "overview": {
    "totalSessions": 47,
    "activeSessions": 3,
    "escalatedSessions": 5,
    "closedSessions": 39,
    "totalTokens": 128400,
    "avgMessages": 6.2,
    "avgResolutionScore": 7.8,
    "avgCsat": 3.9,
    "avgAgentScore": 7.2,
    "fcrCount": 31,
    "resolvedCount": 38,
    "escalationRate": 10.6
  },
  "byCategory": [{ "category": "billing", "count": 14 }, ...],
  "bySentiment": [{ "sentiment": "neutral", "count": 28 }, ...],
  "byIndustry": [{ "industry": "telecom", "count": 22, "escalated": 2, ... }],
  "modelUsage": [{ "model_used": "llama4-scout", "count": 89, "tokens": 94000 }, ...],
  "recentSessions": [...],
  "hourlyVolume": [{ "hour": "09", "count": 5 }, ...]
}
```

**GET `/api/admin/sessions?page=1&status=escalated&industry=banking`**
```json
{ "sessions": [...], "total": 12, "page": 1, "pages": 1 }
```

**GET `/api/admin/escalations`**
```json
{
  "escalations": [{
    "id": "uuid", "session_id": "uuid", "reason": "Fraud report",
    "priority": "critical", "urgency": 9, "resolved": 0,
    "sla_deadline": "2025-07-01T14:00:00", "customer_name": "Alice",
    "industry": "banking", "category": "fraud", "message_count": 5
  }]
}
```

**PATCH `/api/admin/escalations/:id/resolve`**
```json
// Request
{ "note": "Transferred to fraud team", "resolvedBy": "agent@company.com" }
// Response
{ "success": true }
```

**GET `/api/admin/session/:id/transcript`**
```json
{
  "session": { ... },
  "messages": [{ "role": "user", "content": "...", "model_used": null, "tokens_used": 0 }, ...]
}
```

**GET `/api/admin/quality`**
```json
{
  "scores": [{ "id": "uuid", "customer_name": "Alice", "resolution_score": 9, "csat_prediction": 4.5, ... }],
  "byIndustry": [{ "industry": "telecom", "avgResolution": 8.1, "avgCsat": 3.9, ... }]
}
```

**GET `/api/admin/sla`**
```json
{
  "open": [{
    "id": "uuid", "priority": "high", "reason": "Angry customer",
    "sla_deadline": "...", "breached": 0, "hours_remaining": 2.5,
    "customer_name": "Bob", "industry": "telecom"
  }],
  "summary": { "total": 12, "breached": 1, "resolved": 8 }
}
```

**GET `/api/admin/knowledge/:industry`**
```json
{ "industry": "telecom", "content": "## TeleSupport Knowledge Base\n..." }
```

**PUT `/api/admin/knowledge/:industry`**
```json
// Request
{ "content": "## Updated Knowledge Base\n- New policy..." }
// Response
{ "success": true, "industry": "telecom", "contentLength": 420 }
```

---

## Configuration Guide

### Rate Limits

Defaults in `server.js`:
- Global: 200 requests per 15 minutes per IP
- Chat endpoints: 40 requests per minute per IP

Adjust in `server.js`:
```js
const chatLimiter = rateLimit({ windowMs: 60 * 1000, max: 40 });
```

### CORS

In production, `FRONTEND_URL` must be set to your exact frontend origin. Multiple origins require a custom array in the CORS config.

### Knowledge Base Persistence

The knowledge base is in-memory by default and resets on restart. To persist:

1. On startup, read from DB: add to `server.js` or `ai.js`:
```js
// On startup, load KB from DB (pseudocode)
const rows = db.prepare('SELECT industry, content FROM knowledge_base WHERE active = 1').all();
rows.forEach(r => updateKnowledgeBase(r.industry, r.content));
```

2. Add a `knowledge_base` table to the schema with `content` and `industry` columns.

### Audio Quality

The frontend records at the browser's default quality for the selected MIME type. To improve STT accuracy for noisy environments, consider adding audio preprocessing (noise suppression via Web Audio API) before streaming to the server.

---

## Customization Guide

### System Prompt Engineering

The system prompt is in `INDUSTRY_CONFIGS[industry].systemPrompt`. Key elements that improve call quality:

**Be specific about capabilities:**
```
Your capabilities: handle billing inquiries, troubleshoot internet issues,
process plan upgrades, schedule technician visits for service faults.
```

**Set clear tone:**
```
Always address the customer by name. Keep responses to 2-3 sentences in voice mode.
Express empathy before giving solutions.
```

**Define what you cannot do:**
```
You cannot process refunds over $500 without supervisor approval.
You cannot access account details — always verify identity through the secure portal first.
```

**Escalation triggers must be exhaustive:**
```
escalationTriggers: 'customer requests human, mentions legal action or attorney,
  uses profanity repeatedly, dispute exceeds $300, mentions media or press,
  expresses suicidal ideation (escalate immediately to crisis line)'
```

### Adding a Language

1. Add to `LANGS` array in `VoicePage.jsx` and `LandingPage.jsx`
2. Add a voice mapping in `tts.js → selectVoice()`:
```js
sw: 'nova',   // Swahili — use nearest voice, flag for future fine-tuning
```
3. For best results, update the system prompt to include language instructions:
```
When the customer speaks in Bengali, respond in Bengali.
When the customer speaks in English, respond in English.
```

Whisper auto-detects the language from the audio. The `state.language` is updated after the first turn if auto-detection differs from the initial setting.

### Fine-Tuning for a Country

Fine-tuning is not yet integrated, but the system prompt and knowledge base are the fastest way to inject country-specific behavior:

```
## Bangladesh Call Center Knowledge Base
- Currency: BDT (Taka). Always quote prices in Taka.
- Local time zone: BST (UTC+6)
- Common payment methods: bKash, Nagad, Rocket, bank transfer
- Consumer protection: refer to BTRC regulations for telecom disputes
- Language: respond in Bengali when customer speaks Bengali
```

---

## Deployment Guide

### Local Development

Prerequisites: Node.js 18+, npm

```bash
# Clone
git clone https://github.com/SHOnnay/voxagent
cd voxagent

# Backend
cd backend && cp .env.example .env
# Edit .env: set FIREWORKS_API_KEY and ADMIN_SECRET
npm install && npm run dev

# Frontend (new terminal)
cd ../frontend && npm install && npm run dev
```

Backend: http://localhost:3001
Frontend: http://localhost:5173
WebSocket: ws://localhost:3001/voice

### Docker (Production)

```bash
cp .env.example .env
# Edit .env
docker compose up --build -d
docker compose logs -f
```

### Render (Backend) + Vercel (Frontend)

**Render backend:**
1. New Web Service → connect GitHub repo → Root Dir: `backend`
2. Runtime: Node, Build: `npm install`, Start: `npm start`
3. Set env vars: FIREWORKS_API_KEY, ADMIN_SECRET, NODE_ENV=production, FRONTEND_URL

**Vercel frontend:**
1. New Project → connect repo → Root Dir: `frontend`
2. Framework: Vite
3. Set env vars:
   - `VITE_API_BASE` = `https://your-render-service.onrender.com/api`
   - `VITE_WS_URL` = `wss://your-render-service.onrender.com/voice`

Note: Voice calls require HTTPS + WSS in production (browsers block microphone on HTTP). Both Render and Vercel provide HTTPS by default.

### HTTPS / WSS Requirement

Browser microphone access (`getUserMedia`) requires a secure context (HTTPS or localhost). For custom domains, ensure SSL is configured before testing voice.

---

## FAQ

**Does this work without a Fireworks API key?**
No. Fireworks AI is required for STT (Whisper), LLM (LLaMA 4), and TTS. Get a key at fireworks.ai. The TTS fallback uses browser Web Speech API so voice still works if TTS credits run out.

**What happens if the user's language is not English?**
Whisper auto-detects the language from audio. The LLM responds in whatever language the system prompt allows. To ensure Bengali responses to Bengali speech, add this to the system prompt: "When the customer speaks in Bengali, respond in Bengali."

**Can this handle real phone calls?**
Not out of the box. VoxAgent works in the browser via WebRTC mic. For real PSTN phone calls (dial-in numbers), you would integrate Twilio, Vonage, or Plivo to bridge the call audio to the WebSocket endpoint. This is in the roadmap.

**How do I make the knowledge base survive restarts?**
By default the knowledge base is in-memory. Add a `knowledge_base` table to SQLite, load it on startup, and write on update. See the Configuration Guide section above.

**Can I use a different LLM provider?**
Yes. Replace `callFireworks()` in `ai.js` with any OpenAI-compatible API. Fireworks AI is used because it runs LLaMA 4 on AMD hardware, which is required for the AMD hackathon. For general use, any provider works.

**Is the database production-ready?**
SQLite with WAL mode handles moderate traffic well (hundreds of concurrent sessions). For high volume (thousands of concurrent calls), switch to PostgreSQL. The DB layer is isolated in `db.js` so the migration is contained.

**What is the ADMIN_SECRET for?**
It is a simple shared secret that protects all `/api/admin/*` routes. Pass it as the `x-admin-secret` header. In production, replace this with proper authentication (JWT, OAuth, etc.).

**Does it support streaming voice output?**
The LLM response is generated in full before TTS is called. True streaming TTS (sentence-by-sentence) would further reduce perceived latency and is the next architectural improvement. The SSE endpoint in `/messages/stream` supports streaming for the chat interface.

**Where are call recordings stored?**
They are not stored. Audio is processed in memory during the call and discarded. Only the text transcript is persisted in the DB.
