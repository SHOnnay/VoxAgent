require('dotenv').config();
const express = require('express');
const http = require('http');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const rateLimit = require('express-rate-limit');
const path = require('path');
const fs = require('fs');

const sessionsRouter = require('./routes/sessions');
const adminRouter = require('./routes/admin');
const { setupVoiceWebSocket } = require('./voice/voiceSocket');

// Ensure data directory exists
const dataDir = path.join(__dirname, '../data');
if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });

const app = express();
const server = http.createServer(app);
const PORT = process.env.PORT || 3001;

app.set('trust proxy', 1);

app.use(helmet({ contentSecurityPolicy: false }));
app.use(cors({
  origin: process.env.NODE_ENV === 'production'
    ? process.env.FRONTEND_URL
    : ['http://localhost:5173', 'http://localhost:3000'],
  credentials: true,
}));

const globalLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 300 });
const chatLimiter = rateLimit({ windowMs: 60 * 1000, max: 40, message: { error: 'Rate limit exceeded.' } });

app.use(globalLimiter);
app.use(morgan(process.env.NODE_ENV === 'production' ? 'combined' : 'dev'));
app.use(express.json({ limit: '50kb' }));

app.use('/api/sessions', chatLimiter, sessionsRouter);
app.use('/api/admin', adminRouter);

app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    version: '4.0.0',
    timestamp: new Date().toISOString(),
    ai: 'fireworks',
    voice: 'websocket+whisper+tts',
  });
});

app.use((req, res) => res.status(404).json({ error: 'Not found' }));
app.use((err, req, res, next) => {
  console.error(err.stack);
  res.status(500).json({ error: 'Internal server error' });
});

// Attach WebSocket server for voice calls
setupVoiceWebSocket(server);

server.listen(PORT, () => {
  console.log(`VoxAgent v4 running on port ${PORT}`);
  console.log(`  REST API : http://localhost:${PORT}/api`);
  console.log(`  Voice WS : ws://localhost:${PORT}/voice`);
});
