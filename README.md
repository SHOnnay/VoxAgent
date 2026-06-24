# VoxAgent

**Open-source AI voice call center platform. Multi-industry. Multilingual. Self-hostable.**

> Built for AMD Developer Hackathon: ACT II · Track 3 — powered by AMD LLaMA 4 + Whisper via Fireworks AI

---

## What it is

VoxAgent lets you deploy an AI voice agent for any customer support call center in minutes. The agent picks up calls, understands what the customer is saying (speech-to-text), generates a response (LLM), speaks it back (text-to-speech), and escalates when it cannot help.

The entire pipeline runs on AMD hardware via [Fireworks AI](https://fireworks.ai).

**This is built to be forked.** Change the industry, the language, the system prompt, the knowledge base — and you have a voice agent trained for your specific use case, your country, your language.

---

## Demo

| Mode | URL |
|------|-----|
| Voice Call | `/voice?industry=telecom` |
| Chat | `/chat?industry=banking` |
| Admin Dashboard | `/admin` |

---

## Features

### Voice Call Pipeline
- Push-to-talk recording via browser MediaRecorder API
- Speech-to-Text — Fireworks AI Whisper v3 (AMD hardware), auto language detection
- LLM Response — LLaMA 4 Scout (fast) / LLaMA 4 Maverick (complex), non-streaming
- Text-to-Speech — Fireworks AI TTS with browser Web Speech API fallback
- Real-time transcript shown during the call
- Interruptible — user can interrupt agent mid-sentence

### Multi-Industry Agents
| Industry | Categories | Auto-Escalates |
|----------|------------|----------------|
| Telecom | billing, technical, account, cancellation | anger, dispute over $200, human request |
| Banking | transactions, cards, loans, fraud, account | fraud reports, dispute over $500, legal threats |
| Healthcare | appointments, billing, records, prescriptions, insurance | clinical emergency, mental health crisis |
| E-Commerce | orders, returns, shipping, payments, account | dispute over $300, anger, legal threats |

### Multilingual Support
English, Bengali, Arabic, Hindi, French, Spanish, German, Turkish, and any other Whisper-supported language.

### Admin and Operations
- Live session monitoring (voice and chat)
- Escalation queue with SLA tracking
- Per-industry quality scoring (CSAT, resolution, FCR)
- Model routing analytics (Scout vs Maverick)
- Token usage tracking
- Knowledge base editor per industry
- Full call transcripts

### AMD Model Routing
```
Incoming speech
    |
    v
 Whisper v3 STT (AMD)
    |
    v
Complexity router
    |--- Standard --> LLaMA 4 Scout (fast, cost-efficient)
    |--- Complex  --> LLaMA 4 Maverick (higher capability)
              |
              v
        TTS --> browser
```
Complex = contains fraud/legal/anger signals, session over 8 turns, or already escalated.

---

## Architecture

```
voxagent/
├── backend/
│   ├── src/
│   │   ├── server.js              # Express + HTTP server + WebSocket attach
│   │   ├── db.js                  # SQLite schema
│   │   ├── ai.js                  # Fireworks AI: LLM, analysis, QA scoring
│   │   ├── voice/
│   │   │   ├── voiceSocket.js     # WebSocket voice call handler (main pipeline)
│   │   │   ├── stt.js             # Whisper v3 transcription
│   │   │   └── tts.js             # Fireworks TTS + browser fallback
│   │   └── routes/
│   │       ├── sessions.js        # REST: chat sessions
│   │       └── admin.js           # REST: dashboard, escalations, KB, SLA, quality
│   └── Dockerfile
├── frontend/
│   ├── src/
│   │   ├── hooks/
│   │   │   └── useVoiceCall.js    # WebSocket voice call React hook
│   │   ├── pages/
│   │   │   ├── VoicePage.jsx      # Voice call UI (push-to-talk)
│   │   │   ├── ChatPage.jsx       # Text chat UI
│   │   │   ├── LandingPage.jsx
│   │   │   └── AdminPage.jsx      # Operator dashboard
│   │   ├── api.js
│   │   └── App.jsx
│   ├── nginx.conf                 # Nginx: REST + WebSocket proxy
│   └── Dockerfile
├── docker-compose.yml
└── .env.example
```

---

## WebSocket Protocol

Voice calls use a persistent WebSocket connection at `/voice`.

**Client to Server**

| Message | When | Payload |
|---------|------|---------|
| `{type:'start', ...}` | Call begins | industry, customerName, language, voice |
| Binary audio chunks | While recording | Raw audio bytes (webm/wav/ogg) |
| `{type:'audio_end'}` | Recording stopped | mimeType |
| `{type:'text_input', text}` | Text fallback | text |
| `{type:'stop'}` | End call | — |
| `{type:'interrupt'}` | Interrupt agent | — |

**Server to Client**

| Message | When |
|---------|------|
| `{type:'ready', greeting, ...}` | Session initialized |
| `{type:'transcribing'}` | STT started |
| `{type:'transcript', text, role}` | STT result |
| `{type:'thinking'}` | LLM processing |
| `{type:'response_text', text}` | LLM output |
| `{type:'turn_done', tts, audio/text, ...}` | Turn complete and TTS |
| `{type:'summary', summary, qualityScore}` | Call ended |
| `{type:'error', message}` | Error |

---

## Quickstart

### Docker (recommended)

```bash
git clone https://github.com/SHOnnay/voxagent
cd voxagent
cp .env.example .env
# Add your FIREWORKS_API_KEY and ADMIN_SECRET to .env
docker compose up --build
```

Open http://localhost for the voice call demo.
Open http://localhost/admin for the operator dashboard.

### Local Development

```bash
# Backend
cd backend
cp .env.example .env
npm install
npm run dev                 # Starts on :3001 with WebSocket on ws://localhost:3001/voice

# Frontend (new terminal)
cd frontend
npm install
npm run dev                 # Starts on :5173, proxies /api and /voice to :3001
```

---

## Environment Variables

| Variable | Required | Description |
|----------|----------|-------------|
| `FIREWORKS_API_KEY` | Yes | Get from fireworks.ai |
| `ADMIN_SECRET` | Yes | Any strong string — protects admin dashboard |
| `NODE_ENV` | — | development or production |
| `PORT` | — | Backend port (default: 3001) |
| `FRONTEND_URL` | — | Production frontend URL for CORS |
| `DB_PATH` | — | SQLite path (default: ./data/voxagent.db) |

Frontend-only:

| Variable | Description |
|----------|-------------|
| `VITE_API_BASE` | Backend API URL for production |
| `VITE_WS_URL` | WebSocket URL for production (e.g. wss://api.yoursite.com/voice) |

---

## Customizing for Your Use Case

### Add a new industry

In `backend/src/ai.js`, add to `INDUSTRY_CONFIGS`:

```js
myindustry: {
  name: 'My Agent',
  label: 'My Industry',
  categories: ['category1', 'category2', 'other'],
  systemPrompt: `You are VoxAgent for [Company]. Your capabilities: ...`,
  escalationTriggers: 'describe what should trigger escalation',
},
```

Add a default knowledge base entry in `knowledgeBase`:

```js
myindustry: `## My Industry Knowledge Base\n- Key fact 1\n- Key fact 2`,
```

### Change language

Set the `language` field when creating a session. Whisper auto-detects if not set. Add language-specific voice in `tts.js`.

### Train for a specific country

Update the system prompt and knowledge base with local regulations, pricing, policies, and terminology. The knowledge base is editable live via the admin dashboard at `/api/admin/knowledge/:industry`.

### Replace the LLM

Change `MODEL_FAST` and `MODEL_SMART` in `ai.js` to any Fireworks AI model ID:
```js
const MODEL_FAST  = 'accounts/fireworks/models/your-model-here';
const MODEL_SMART = 'accounts/fireworks/models/your-model-here';
```

---

## Deployment

### Render + Vercel

**Backend on Render**
- Root Dir: `backend`
- Build: `npm install`
- Start: `npm start`
- Env: FIREWORKS_API_KEY, ADMIN_SECRET, NODE_ENV=production, FRONTEND_URL
- Render supports WebSocket natively — no extra config needed

**Frontend on Vercel**
- Root Dir: `frontend`
- Framework: Vite
- Env: VITE_API_BASE=https://your-backend.onrender.com/api
- Env: VITE_WS_URL=wss://your-backend.onrender.com/voice

### AMD Developer Cloud

```bash
docker compose up --build -d
```

---

## REST API Reference

### Sessions

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/sessions/meta/industries` | List available industries |
| POST | `/api/sessions` | Create chat session |
| GET | `/api/sessions/:id` | Get session and messages |
| POST | `/api/sessions/:id/messages` | Send message |
| POST | `/api/sessions/:id/messages/stream` | Send message (SSE streaming) |
| POST | `/api/sessions/:id/close` | Close, summarize, and QA score |

### Admin (requires x-admin-secret header)

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/admin/stats` | Dashboard overview |
| GET | `/api/admin/sessions` | Paginated session list |
| GET | `/api/admin/escalations` | Open escalation queue |
| PATCH | `/api/admin/escalations/:id/resolve` | Resolve escalation |
| GET | `/api/admin/session/:id/transcript` | Full session transcript |
| GET | `/api/admin/quality` | QA scores overview |
| GET | `/api/admin/sla` | SLA tracking |
| GET | `/api/admin/knowledge/:industry` | Get knowledge base |
| PUT | `/api/admin/knowledge/:industry` | Update knowledge base |

---

## Roadmap

- [ ] Phone number ingestion via Twilio / SIP
- [ ] Real-time admin: live voice session monitoring
- [ ] PostgreSQL adapter for horizontal scaling
- [ ] Fine-tuning guide for language-specific models
- [ ] CRM webhooks (Salesforce, HubSpot, Zoho)
- [ ] Multi-tenant / white-label support
- [ ] Bangladesh Bangla language fine-tuning example

---

## Tech Stack

| Layer | Technology |
|-------|------------|
| Voice STT | Fireworks AI Whisper v3 (AMD) |
| LLM fast | Fireworks AI LLaMA 4 Scout (AMD) |
| LLM smart | Fireworks AI LLaMA 4 Maverick (AMD) |
| TTS | Fireworks AI TTS + browser Web Speech API fallback |
| Voice transport | WebSocket (ws library) |
| Backend | Node.js 20, Express 4 |
| Database | SQLite (better-sqlite3) |
| Frontend | React 18, Vite, Tailwind CSS, Recharts |
| Container | Docker, Docker Compose, Nginx |

---

Built by [Sakibul Huda Onnay](https://github.com/SHOnnay)
