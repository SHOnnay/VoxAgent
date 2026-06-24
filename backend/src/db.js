const Database = require('better-sqlite3');
const path = require('path');

const DB_PATH = process.env.DB_PATH || path.join(__dirname, '../data/voxagent.db');

let db;

function getDb() {
  if (!db) {
    db = new Database(DB_PATH);
    db.pragma('journal_mode = WAL');
    db.pragma('foreign_keys = ON');
    initSchema();
  }
  return db;
}

function initSchema() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      customer_name TEXT,
      customer_phone TEXT,
      industry TEXT DEFAULT 'telecom',
      session_type TEXT DEFAULT 'chat',
      category TEXT,
      status TEXT DEFAULT 'active',
      escalated INTEGER DEFAULT 0,
      sentiment TEXT DEFAULT 'neutral',
      urgency INTEGER DEFAULT 3,
      total_tokens INTEGER DEFAULT 0,
      message_count INTEGER DEFAULT 0,
      voice_turns INTEGER DEFAULT 0,
      call_duration_seconds INTEGER DEFAULT 0,
      resolution_score REAL,
      csat_prediction REAL,
      agent_score REAL,
      first_contact_resolution INTEGER,
      issue_resolved INTEGER,
      qa_feedback TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      summary TEXT
    );

    CREATE TABLE IF NOT EXISTS messages (
      id TEXT PRIMARY KEY,
      session_id TEXT NOT NULL,
      role TEXT NOT NULL,
      content TEXT NOT NULL,
      model_used TEXT,
      tokens_used INTEGER DEFAULT 0,
      input_type TEXT DEFAULT 'text',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (session_id) REFERENCES sessions(id)
    );

    CREATE TABLE IF NOT EXISTS escalations (
      id TEXT PRIMARY KEY,
      session_id TEXT NOT NULL,
      reason TEXT,
      priority TEXT DEFAULT 'medium',
      urgency INTEGER DEFAULT 3,
      resolved INTEGER DEFAULT 0,
      resolved_by TEXT,
      resolved_note TEXT,
      sla_deadline DATETIME,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (session_id) REFERENCES sessions(id)
    );

    CREATE TABLE IF NOT EXISTS knowledge_base_log (
      id TEXT PRIMARY KEY,
      industry TEXT NOT NULL,
      updated_by TEXT,
      content_length INTEGER,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS voice_sessions (
      id TEXT PRIMARY KEY,
      session_id TEXT NOT NULL,
      ws_id TEXT,
      language TEXT DEFAULT 'en',
      voice TEXT DEFAULT 'nova',
      started_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      ended_at DATETIME,
      turn_count INTEGER DEFAULT 0,
      FOREIGN KEY (session_id) REFERENCES sessions(id)
    );

    CREATE INDEX IF NOT EXISTS idx_messages_session ON messages(session_id);
    CREATE INDEX IF NOT EXISTS idx_sessions_status ON sessions(status);
    CREATE INDEX IF NOT EXISTS idx_sessions_industry ON sessions(industry);
    CREATE INDEX IF NOT EXISTS idx_sessions_type ON sessions(session_type);
    CREATE INDEX IF NOT EXISTS idx_sessions_created ON sessions(created_at);
    CREATE INDEX IF NOT EXISTS idx_escalations_resolved ON escalations(resolved);
    CREATE INDEX IF NOT EXISTS idx_escalations_priority ON escalations(priority);
  `);
}

module.exports = { getDb };
