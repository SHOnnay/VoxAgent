const express = require('express');
const router = express.Router();
const { v4: uuidv4 } = require('uuid');
const { getDb } = require('../db');
const { getKnowledgeBase, updateKnowledgeBase, INDUSTRY_CONFIGS } = require('../ai');

function adminAuth(req, res, next) {
  const secret = req.headers['x-admin-secret'];
  if (!secret || secret !== process.env.ADMIN_SECRET) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  next();
}

// GET /api/admin/stats
router.get('/stats', adminAuth, (req, res) => {
  const db = getDb();

  const overview = db.prepare(`
    SELECT
      COUNT(*) as totalSessions,
      SUM(CASE WHEN status = 'active' THEN 1 ELSE 0 END) as activeSessions,
      SUM(CASE WHEN escalated = 1 THEN 1 ELSE 0 END) as escalatedSessions,
      SUM(CASE WHEN status = 'closed' THEN 1 ELSE 0 END) as closedSessions,
      SUM(total_tokens) as totalTokens,
      AVG(message_count) as avgMessages,
      AVG(CASE WHEN resolution_score IS NOT NULL THEN resolution_score END) as avgResolutionScore,
      AVG(CASE WHEN csat_prediction IS NOT NULL THEN csat_prediction END) as avgCsat,
      AVG(CASE WHEN agent_score IS NOT NULL THEN agent_score END) as avgAgentScore,
      SUM(CASE WHEN first_contact_resolution = 1 THEN 1 ELSE 0 END) as fcrCount,
      SUM(CASE WHEN issue_resolved = 1 THEN 1 ELSE 0 END) as resolvedCount,
      AVG(urgency) as avgUrgency
    FROM sessions
  `).get();

  const byCategory = db.prepare(`
    SELECT category, COUNT(*) as count FROM sessions
    WHERE category IS NOT NULL GROUP BY category ORDER BY count DESC
  `).all();

  const bySentiment = db.prepare(`
    SELECT sentiment, COUNT(*) as count FROM sessions
    WHERE sentiment IS NOT NULL GROUP BY sentiment
  `).all();

  const byIndustry = db.prepare(`
    SELECT industry, COUNT(*) as count,
      SUM(CASE WHEN escalated = 1 THEN 1 ELSE 0 END) as escalated,
      AVG(message_count) as avgMessages,
      AVG(CASE WHEN resolution_score IS NOT NULL THEN resolution_score END) as avgResolutionScore,
      AVG(CASE WHEN csat_prediction IS NOT NULL THEN csat_prediction END) as avgCsat
    FROM sessions GROUP BY industry ORDER BY count DESC
  `).all();

  const modelUsage = db.prepare(`
    SELECT model_used, COUNT(*) as count, SUM(tokens_used) as tokens
    FROM messages WHERE model_used IS NOT NULL GROUP BY model_used
  `).all();

  const recentSessions = db.prepare(`
    SELECT id, customer_name, customer_phone, industry, category, status,
      escalated, sentiment, urgency, message_count, total_tokens,
      resolution_score, csat_prediction, agent_score, issue_resolved,
      created_at, summary
    FROM sessions ORDER BY created_at DESC LIMIT 25
  `).all();

  const hourlyVolume = db.prepare(`
    SELECT strftime('%H', created_at) as hour, COUNT(*) as count
    FROM sessions
    WHERE created_at >= datetime('now', '-24 hours')
    GROUP BY hour ORDER BY hour
  `).all();

  // SLA tracking
  const slaStats = db.prepare(`
    SELECT
      priority,
      COUNT(*) as total,
      SUM(CASE WHEN resolved = 0 AND sla_deadline < datetime('now') THEN 1 ELSE 0 END) as breached,
      SUM(CASE WHEN resolved = 0 THEN 1 ELSE 0 END) as open
    FROM escalations
    GROUP BY priority
  `).all();

  const closedWithScores = overview.closedSessions || 0;
  const fcrRate = closedWithScores > 0
    ? parseFloat(((overview.fcrCount / closedWithScores) * 100).toFixed(1))
    : 0;

  res.json({
    overview: {
      ...overview,
      escalationRate: overview.totalSessions > 0
        ? parseFloat(((overview.escalatedSessions / overview.totalSessions) * 100).toFixed(1))
        : 0,
      avgMessages: parseFloat((overview.avgMessages || 0).toFixed(1)),
      avgResolutionScore: overview.avgResolutionScore ? parseFloat(overview.avgResolutionScore.toFixed(1)) : null,
      avgCsat: overview.avgCsat ? parseFloat(overview.avgCsat.toFixed(2)) : null,
      avgAgentScore: overview.avgAgentScore ? parseFloat(overview.avgAgentScore.toFixed(1)) : null,
      fcrRate,
      avgUrgency: overview.avgUrgency ? parseFloat(overview.avgUrgency.toFixed(1)) : null,
    },
    byCategory,
    bySentiment,
    byIndustry,
    modelUsage,
    recentSessions,
    hourlyVolume,
    slaStats,
  });
});

// GET /api/admin/sessions
router.get('/sessions', adminAuth, (req, res) => {
  const db = getDb();
  const page = parseInt(req.query.page) || 1;
  const limit = Math.min(parseInt(req.query.limit) || 25, 100);
  const offset = (page - 1) * limit;

  const filters = [];
  const params = [];
  if (req.query.status) { filters.push('status = ?'); params.push(req.query.status); }
  if (req.query.industry) { filters.push('industry = ?'); params.push(req.query.industry); }
  if (req.query.escalated === 'true') { filters.push('escalated = 1'); }

  const where = filters.length ? `WHERE ${filters.join(' AND ')}` : '';

  const sessions = db.prepare(
    `SELECT * FROM sessions ${where} ORDER BY created_at DESC LIMIT ? OFFSET ?`
  ).all(...params, limit, offset);

  const total = db.prepare(
    `SELECT COUNT(*) as count FROM sessions ${where}`
  ).get(...params).count;

  res.json({ sessions, total, page, pages: Math.ceil(total / limit) });
});

// GET /api/admin/escalations
router.get('/escalations', adminAuth, (req, res) => {
  const db = getDb();
  const escalations = db.prepare(`
    SELECT e.*, s.customer_name, s.customer_phone, s.industry, s.category, s.message_count, s.urgency,
      CASE WHEN e.sla_deadline < datetime('now') AND e.resolved = 0 THEN 1 ELSE 0 END as sla_breached
    FROM escalations e JOIN sessions s ON e.session_id = s.id
    WHERE e.resolved = 0
    ORDER BY
      CASE e.priority WHEN 'critical' THEN 1 WHEN 'high' THEN 2 WHEN 'medium' THEN 3 ELSE 4 END,
      e.created_at DESC
  `).all();
  res.json({ escalations });
});

// PATCH /api/admin/escalations/:id/resolve
router.patch('/escalations/:id/resolve', adminAuth, (req, res) => {
  const { note, resolvedBy } = req.body || {};
  const db = getDb();
  db.prepare(
    'UPDATE escalations SET resolved = 1, resolved_by = ?, resolved_note = ? WHERE id = ?'
  ).run(resolvedBy || 'admin', note || null, req.params.id);

  const escalation = db.prepare('SELECT session_id FROM escalations WHERE id = ?').get(req.params.id);
  if (escalation) {
    db.prepare(
      `UPDATE sessions SET status = 'active', updated_at = CURRENT_TIMESTAMP WHERE id = ? AND status = 'escalated'`
    ).run(escalation.session_id);
  }

  res.json({ success: true });
});

// GET /api/admin/session/:id/transcript
router.get('/session/:id/transcript', adminAuth, (req, res) => {
  const db = getDb();
  const session = db.prepare('SELECT * FROM sessions WHERE id = ?').get(req.params.id);
  if (!session) return res.status(404).json({ error: 'Not found' });

  const messages = db.prepare(
    'SELECT * FROM messages WHERE session_id = ? ORDER BY created_at ASC'
  ).all(req.params.id);

  res.json({ session, messages });
});

// GET /api/admin/quality — quality scores overview
router.get('/quality', adminAuth, (req, res) => {
  const db = getDb();

  const scores = db.prepare(`
    SELECT id, customer_name, industry, category,
      resolution_score, csat_prediction, agent_score,
      first_contact_resolution, issue_resolved, qa_feedback,
      message_count, created_at
    FROM sessions
    WHERE resolution_score IS NOT NULL
    ORDER BY created_at DESC
    LIMIT 50
  `).all();

  const byIndustry = db.prepare(`
    SELECT industry,
      AVG(resolution_score) as avgResolution,
      AVG(csat_prediction) as avgCsat,
      AVG(agent_score) as avgAgent,
      SUM(first_contact_resolution) as fcrCount,
      COUNT(*) as scoredSessions
    FROM sessions
    WHERE resolution_score IS NOT NULL
    GROUP BY industry
  `).all();

  res.json({ scores, byIndustry });
});

// GET /api/admin/knowledge/:industry — get KB
router.get('/knowledge/:industry', adminAuth, (req, res) => {
  const industry = req.params.industry;
  if (!INDUSTRY_CONFIGS[industry]) return res.status(404).json({ error: 'Unknown industry' });
  res.json({ industry, content: getKnowledgeBase(industry) });
});

// PUT /api/admin/knowledge/:industry — update KB
router.put('/knowledge/:industry', adminAuth, (req, res) => {
  const industry = req.params.industry;
  if (!INDUSTRY_CONFIGS[industry]) return res.status(404).json({ error: 'Unknown industry' });

  const { content } = req.body || {};
  if (typeof content !== 'string') return res.status(400).json({ error: 'content must be a string' });

  updateKnowledgeBase(industry, content);

  const db = getDb();
  db.prepare(
    `INSERT INTO knowledge_base_log (id, industry, updated_by, content_length) VALUES (?, ?, ?, ?)`
  ).run(uuidv4(), industry, req.headers['x-admin-user'] || 'admin', content.length);

  res.json({ success: true, industry, contentLength: content.length });
});

// GET /api/admin/sla — SLA dashboard
router.get('/sla', adminAuth, (req, res) => {
  const db = getDb();

  const open = db.prepare(`
    SELECT e.*, s.customer_name, s.industry, s.category,
      CASE WHEN e.sla_deadline < datetime('now') THEN 1 ELSE 0 END as breached,
      ROUND((julianday(e.sla_deadline) - julianday('now')) * 24, 1) as hours_remaining
    FROM escalations e JOIN sessions s ON e.session_id = s.id
    WHERE e.resolved = 0
    ORDER BY e.sla_deadline ASC
  `).all();

  const summary = db.prepare(`
    SELECT
      COUNT(*) as total,
      SUM(CASE WHEN sla_deadline < datetime('now') AND resolved = 0 THEN 1 ELSE 0 END) as breached,
      SUM(CASE WHEN resolved = 1 THEN 1 ELSE 0 END) as resolved
    FROM escalations
  `).get();

  res.json({ open, summary });
});

module.exports = router;
