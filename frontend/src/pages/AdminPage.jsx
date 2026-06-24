import { useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer,
  PieChart, Pie, Cell
} from 'recharts';
import {
  ArrowLeft, RefreshCw, AlertTriangle, CheckCircle,
  Users, MessageSquare, Cpu, TrendingUp, X, Star,
  BookOpen, Clock, Shield, Save
} from 'lucide-react';
import { api } from '../api';
import clsx from 'clsx';

const PALETTE = ['#2563EB', '#10B981', '#F59E0B', '#E11D48', '#8B5CF6', '#06B6D4'];

const INDUSTRY_COLORS = {
  telecom: 'text-signal-400 bg-signal-600/10 border-signal-600/20',
  banking: 'text-jade-500 bg-jade-500/10 border-jade-500/20',
  healthcare: 'text-rose-400 bg-rose-500/10 border-rose-500/20',
  ecommerce: 'text-amber-400 bg-amber-500/10 border-amber-500/20',
};

const STATUS_STYLE = {
  active: 'bg-jade-500/10 text-jade-400 border-jade-500/20',
  closed: 'bg-white/5 text-white/30 border-white/10',
  escalated: 'bg-rose-500/10 text-rose-400 border-rose-500/20',
};

const SENTIMENT_STYLE = {
  positive: 'text-jade-400',
  negative: 'text-rose-400',
  neutral: 'text-white/30',
};

const PRIORITY_STYLE = {
  critical: 'bg-rose-500/20 text-rose-300 border-rose-500/30',
  high: 'bg-orange-500/20 text-orange-300 border-orange-500/30',
  medium: 'bg-amber-500/20 text-amber-300 border-amber-500/30',
  low: 'bg-white/5 text-white/40 border-white/10',
};

function StatCard({ icon: Icon, label, value, sub, accent = 'signal' }) {
  const colors = {
    signal: 'bg-signal-600/10 text-signal-400',
    jade: 'bg-jade-500/10 text-jade-400',
    rose: 'bg-rose-500/10 text-rose-400',
    amber: 'bg-amber-500/10 text-amber-400',
    purple: 'bg-purple-500/10 text-purple-400',
  };
  return (
    <div className="bg-white/5 border border-white/10 rounded-xl p-5">
      <div className={clsx('w-9 h-9 rounded-lg flex items-center justify-center mb-4', colors[accent])}>
        <Icon size={16} />
      </div>
      <div className="text-2xl font-bold text-white font-mono">{value}</div>
      <div className="text-xs text-white/40 mt-1">{label}</div>
      {sub && <div className="text-xs text-white/20 mt-0.5">{sub}</div>}
    </div>
  );
}

function TranscriptModal({ sessionId, secret, onClose }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  useState(() => {
    api.getTranscript(secret, sessionId)
      .then(d => { setData(d); setLoading(false); })
      .catch(() => setLoading(false));
  }, []);

  return (
    <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <div className="bg-ink-800 border border-white/10 rounded-2xl w-full max-w-2xl max-h-[80vh] flex flex-col">
        <div className="flex items-center justify-between p-5 border-b border-white/10">
          <div>
            <h3 className="text-white font-semibold">Session Transcript</h3>
            <p className="text-white/30 text-xs mt-0.5 font-mono">{sessionId}</p>
          </div>
          <button onClick={onClose} className="text-white/30 hover:text-white transition-colors"><X size={18} /></button>
        </div>
        <div className="flex-1 overflow-y-auto p-5 space-y-3">
          {loading && <div className="text-white/30 text-sm text-center py-8">Loading...</div>}
          {data?.messages?.map(msg => (
            <div key={msg.id} className={clsx('text-sm', msg.role === 'user' ? 'text-right' : 'text-left')}>
              <span className="text-white/20 text-xs mr-2">{msg.role === 'user' ? 'Customer' : 'Agent'}</span>
              <span className={clsx('inline-block px-3 py-2 rounded-xl max-w-[80%]', msg.role === 'user' ? 'bg-signal-600 text-white' : 'bg-white/5 text-white/70')}>
                {msg.content}
              </span>
              {msg.model_used && <div className="text-white/20 text-[10px] mt-1 font-mono">{msg.model_used} · {msg.tokens_used}t</div>}
            </div>
          ))}
          {data?.session && (
            <div className="mt-4 space-y-3">
              {data.session.summary && (
                <div className="p-4 bg-white/5 border border-white/10 rounded-xl">
                  <div className="text-xs text-white/30 font-mono mb-2">AI SUMMARY</div>
                  <p className="text-white/60 text-sm">{data.session.summary}</p>
                </div>
              )}
              {data.session.resolution_score != null && (
                <div className="p-4 bg-white/5 border border-white/10 rounded-xl">
                  <div className="text-xs text-white/30 font-mono mb-3">QUALITY SCORES</div>
                  <div className="grid grid-cols-3 gap-3 text-center">
                    <div>
                      <div className="text-lg font-bold font-mono text-white">{data.session.resolution_score}<span className="text-white/30 text-xs">/10</span></div>
                      <div className="text-xs text-white/30">Resolution</div>
                    </div>
                    <div>
                      <div className="text-lg font-bold font-mono text-amber-400">{data.session.csat_prediction}<span className="text-white/30 text-xs">/5</span></div>
                      <div className="text-xs text-white/30">Pred. CSAT</div>
                    </div>
                    <div>
                      <div className="text-lg font-bold font-mono text-white">{data.session.agent_score}<span className="text-white/30 text-xs">/10</span></div>
                      <div className="text-xs text-white/30">Agent</div>
                    </div>
                  </div>
                  {data.session.qa_feedback && (
                    <p className="text-white/40 text-xs mt-3 italic">"{data.session.qa_feedback}"</p>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function KnowledgeBaseTab({ secret }) {
  const industries = ['telecom', 'banking', 'healthcare', 'ecommerce'];
  const [selectedIndustry, setSelectedIndustry] = useState('telecom');
  const [content, setContent] = useState('');
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  const loadKB = useCallback(async (industry) => {
    setLoading(true);
    setSaved(false);
    try {
      const data = await api.getKnowledge(secret, industry);
      setContent(data.content);
    } catch {
      setContent('');
    } finally {
      setLoading(false);
    }
  }, [secret]);

  useState(() => { loadKB('telecom'); }, []);

  async function save() {
    setSaving(true);
    try {
      await api.updateKnowledge(secret, selectedIndustry, content);
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    } catch { /* ignore */ }
    finally { setSaving(false); }
  }

  return (
    <div className="space-y-4">
      <div className="flex gap-2 flex-wrap">
        {industries.map(ind => (
          <button
            key={ind}
            onClick={() => { setSelectedIndustry(ind); loadKB(ind); }}
            className={clsx(
              'px-3 py-1.5 rounded-lg text-xs font-mono border transition-all capitalize',
              selectedIndustry === ind
                ? (INDUSTRY_COLORS[ind] || 'bg-white/10 border-white/20 text-white')
                : 'bg-white/5 border-white/10 text-white/40 hover:text-white/60'
            )}
          >
            {ind}
          </button>
        ))}
      </div>

      <div className="bg-white/5 border border-white/10 rounded-xl p-5">
        <div className="flex items-center justify-between mb-3">
          <p className="text-xs text-white/30 font-mono uppercase">Knowledge Base — {selectedIndustry}</p>
          <button
            onClick={save}
            disabled={saving}
            className={clsx(
              'flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg border transition-all',
              saved
                ? 'bg-jade-500/20 border-jade-500/30 text-jade-400'
                : 'bg-signal-600/20 border-signal-600/30 text-signal-400 hover:bg-signal-600/30'
            )}
          >
            <Save size={12} /> {saved ? 'Saved!' : saving ? 'Saving...' : 'Save'}
          </button>
        </div>
        {loading ? (
          <div className="text-white/30 text-sm text-center py-8">Loading...</div>
        ) : (
          <textarea
            value={content}
            onChange={e => setContent(e.target.value)}
            rows={16}
            className="w-full bg-transparent text-white/70 text-sm font-mono resize-none focus:outline-none placeholder-white/20"
            placeholder="Enter knowledge base content (markdown supported)..."
          />
        )}
      </div>
    </div>
  );
}

function SlaTab({ secret }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  useState(() => {
    api.getSla(secret)
      .then(d => { setData(d); setLoading(false); })
      .catch(() => setLoading(false));
  }, []);

  if (loading) return <div className="text-white/30 text-sm text-center py-16">Loading SLA data...</div>;

  return (
    <div className="space-y-6">
      {data?.summary && (
        <div className="grid grid-cols-3 gap-4">
          <div className="bg-white/5 border border-white/10 rounded-xl p-5 text-center">
            <div className="text-2xl font-bold text-white font-mono">{data.summary.total}</div>
            <div className="text-xs text-white/40 mt-1">Total Escalations</div>
          </div>
          <div className={clsx('border rounded-xl p-5 text-center', data.summary.breached > 0 ? 'bg-rose-500/10 border-rose-500/20' : 'bg-white/5 border-white/10')}>
            <div className={clsx('text-2xl font-bold font-mono', data.summary.breached > 0 ? 'text-rose-400' : 'text-white')}>{data.summary.breached}</div>
            <div className="text-xs text-white/40 mt-1">SLA Breached</div>
          </div>
          <div className="bg-jade-500/10 border border-jade-500/20 rounded-xl p-5 text-center">
            <div className="text-2xl font-bold text-jade-400 font-mono">{data.summary.resolved}</div>
            <div className="text-xs text-white/40 mt-1">Resolved</div>
          </div>
        </div>
      )}

      <div className="space-y-3">
        <h3 className="text-sm font-semibold text-white/70">Open Escalations by SLA Deadline</h3>
        {!data?.open?.length && (
          <div className="text-center py-12 text-white/20 text-sm">
            <CheckCircle size={32} className="mx-auto mb-3 opacity-30" />
            No open escalations
          </div>
        )}
        {data?.open?.map(e => (
          <div key={e.id} className={clsx(
            'bg-white/5 rounded-xl p-4 border',
            e.breached ? 'border-rose-500/30 bg-rose-500/5' : 'border-white/10'
          )}>
            <div className="flex items-start justify-between gap-4">
              <div>
                <div className="flex items-center gap-2 mb-1">
                  <span className="text-white font-semibold text-sm">{e.customer_name}</span>
                  <span className={clsx('text-xs border px-2 py-0.5 rounded-full', PRIORITY_STYLE[e.priority] || 'border-white/10 text-white/30')}>
                    {e.priority}
                  </span>
                  {e.breached ? (
                    <span className="text-xs text-rose-400 font-mono">⚠ SLA BREACHED</span>
                  ) : (
                    <span className="text-xs text-white/30 font-mono">
                      {e.hours_remaining > 0 ? `${e.hours_remaining}h remaining` : 'Due now'}
                    </span>
                  )}
                </div>
                <p className="text-white/50 text-sm">{e.reason}</p>
                <div className="text-xs text-white/20 font-mono mt-1">{e.industry} · {e.category}</div>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function AdminPage() {
  const navigate = useNavigate();
  const [secret, setSecret] = useState('');
  const [authed, setAuthed] = useState(false);
  const [stats, setStats] = useState(null);
  const [escalations, setEscalations] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [tab, setTab] = useState('overview');
  const [transcriptSession, setTranscriptSession] = useState(null);

  const load = useCallback(async (s) => {
    setLoading(true);
    setError('');
    try {
      const [statsData, escData] = await Promise.all([api.getStats(s), api.getEscalations(s)]);
      setStats(statsData);
      setEscalations(escData.escalations);
      return true;
    } catch (e) {
      setError(e.message || 'Auth failed');
      return false;
    } finally {
      setLoading(false);
    }
  }, []);

  async function login() {
    const ok = await load(secret);
    if (ok) setAuthed(true);
  }

  async function resolveEscalation(id) {
    await api.resolveEscalation(secret, id);
    setEscalations(prev => prev.filter(e => e.id !== id));
  }

  if (!authed) {
    return (
      <div className="min-h-screen bg-ink-900 flex items-center justify-center p-4">
        <div className="w-full max-w-sm">
          <button onClick={() => navigate('/')} className="flex items-center gap-1 text-white/30 hover:text-white/60 text-sm mb-8 transition-colors">
            <ArrowLeft size={14} /> Back
          </button>
          <h1 className="text-xl font-bold text-white mb-1">Admin Dashboard</h1>
          <p className="text-white/30 text-sm mb-6">Enter your admin secret to continue.</p>
          <input
            type="password"
            value={secret}
            onChange={e => setSecret(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && login()}
            placeholder="Admin secret"
            className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 text-white placeholder-white/20 text-sm focus:outline-none focus:border-white/30 mb-3 transition-colors"
          />
          {error && <p className="text-rose-400 text-xs mb-3">{error}</p>}
          <button
            onClick={login}
            disabled={loading || !secret}
            className="w-full bg-signal-600 hover:bg-signal-700 text-white py-3 rounded-xl text-sm font-semibold transition-colors disabled:opacity-40"
          >
            {loading ? 'Authenticating...' : 'Access Dashboard'}
          </button>
        </div>
      </div>
    );
  }

  const ov = stats?.overview || {};

  const TABS = [
    { id: 'overview', label: 'Overview' },
    { id: 'escalations', label: 'Escalations', badge: escalations.length },
    { id: 'quality', label: 'Quality' },
    { id: 'sla', label: 'SLA' },
    { id: 'knowledge', label: 'Knowledge Base' },
    { id: 'sessions', label: 'Sessions' },
  ];

  return (
    <div className="min-h-screen bg-ink-900 text-white">
      {transcriptSession && (
        <TranscriptModal sessionId={transcriptSession} secret={secret} onClose={() => setTranscriptSession(null)} />
      )}

      <header className="border-b border-white/10 px-6 py-4 flex items-center justify-between sticky top-0 bg-ink-900/80 backdrop-blur z-10">
        <div className="flex items-center gap-3">
          <button onClick={() => navigate('/')} className="text-white/30 hover:text-white/60 transition-colors">
            <ArrowLeft size={18} />
          </button>
          <h1 className="font-bold text-lg">Operations Dashboard</h1>
          {escalations.length > 0 && (
            <span className="bg-rose-500/20 border border-rose-500/30 text-rose-400 text-xs px-2 py-0.5 rounded-full">
              {escalations.length} pending
            </span>
          )}
        </div>
        <button
          onClick={() => load(secret)}
          disabled={loading}
          className="flex items-center gap-1.5 text-white/30 hover:text-white text-xs border border-white/10 px-3 py-1.5 rounded-lg transition-all"
        >
          <RefreshCw size={12} className={loading ? 'animate-spin' : ''} />
          Refresh
        </button>
      </header>

      <div className="max-w-7xl mx-auto px-6 py-8">
        {/* Stat cards */}
        <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-6 gap-4 mb-8">
          <StatCard icon={Users} label="Total sessions" value={ov.totalSessions ?? '—'} accent="signal" />
          <StatCard icon={MessageSquare} label="Active now" value={ov.activeSessions ?? '—'} accent="jade" />
          <StatCard icon={AlertTriangle} label="Escalation rate" value={ov.escalationRate != null ? `${ov.escalationRate}%` : '—'} accent="rose" />
          <StatCard icon={Star} label="Avg. CSAT" value={ov.avgCsat != null ? `${ov.avgCsat}/5` : '—'} sub="predicted" accent="amber" />
          <StatCard icon={TrendingUp} label="Avg. Resolution" value={ov.avgResolutionScore != null ? `${ov.avgResolutionScore}/10` : '—'} accent="purple" />
          <StatCard icon={Cpu} label="Total tokens" value={ov.totalTokens ? (ov.totalTokens / 1000).toFixed(1) + 'k' : '—'} accent="signal" />
        </div>

        {/* Tabs */}
        <div className="flex gap-1 bg-white/5 border border-white/10 p-1 rounded-xl mb-6 w-fit overflow-x-auto">
          {TABS.map(t => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={clsx(
                'px-4 py-1.5 rounded-lg text-sm font-medium transition-all whitespace-nowrap',
                tab === t.id ? 'bg-white/10 text-white' : 'text-white/30 hover:text-white/60'
              )}
            >
              {t.label}
              {t.badge > 0 && (
                <span className="ml-1.5 bg-rose-500/30 text-rose-400 text-xs px-1.5 py-0.5 rounded-full">{t.badge}</span>
              )}
            </button>
          ))}
        </div>

        {/* OVERVIEW */}
        {tab === 'overview' && (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {stats?.byCategory?.length > 0 && (
              <div className="bg-white/5 border border-white/10 rounded-xl p-5">
                <h3 className="text-sm font-semibold text-white/70 mb-4">Issues by Category</h3>
                <ResponsiveContainer width="100%" height={180}>
                  <BarChart data={stats.byCategory} margin={{ left: -20 }}>
                    <XAxis dataKey="category" tick={{ fill: '#ffffff50', fontSize: 11 }} />
                    <YAxis tick={{ fill: '#ffffff50', fontSize: 11 }} />
                    <Tooltip contentStyle={{ background: '#0D0F14', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 8 }} />
                    <Bar dataKey="count" fill="#2563EB" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}

            {stats?.bySentiment?.length > 0 && (
              <div className="bg-white/5 border border-white/10 rounded-xl p-5">
                <h3 className="text-sm font-semibold text-white/70 mb-4">Customer Sentiment</h3>
                <ResponsiveContainer width="100%" height={180}>
                  <PieChart>
                    <Pie data={stats.bySentiment} dataKey="count" nameKey="sentiment" cx="50%" cy="50%" outerRadius={70}
                      label={({ sentiment, percent }) => `${sentiment} ${(percent * 100).toFixed(0)}%`} labelLine={false}>
                      {stats.bySentiment.map((_, i) => <Cell key={i} fill={PALETTE[i % PALETTE.length]} />)}
                    </Pie>
                    <Tooltip contentStyle={{ background: '#0D0F14', border: '1px solid rgba(255,255,255,0.1)', borderRadius: 8 }} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            )}

            {stats?.modelUsage?.length > 0 && (
              <div className="bg-white/5 border border-white/10 rounded-xl p-5">
                <h3 className="text-sm font-semibold text-white/70 mb-4">Model Routing</h3>
                <div className="space-y-3">
                  {stats.modelUsage.map(m => {
                    const total = stats.modelUsage.reduce((a, b) => a + b.count, 0);
                    const pct = total > 0 ? Math.round((m.count / total) * 100) : 0;
                    return (
                      <div key={m.model_used}>
                        <div className="flex justify-between text-xs text-white/40 mb-1">
                          <span className="font-mono">{m.model_used}</span>
                          <span>{m.count} calls · {((m.tokens || 0) / 1000).toFixed(1)}k tokens</span>
                        </div>
                        <div className="h-1.5 bg-white/5 rounded-full overflow-hidden">
                          <div className="h-full bg-signal-600 rounded-full" style={{ width: `${pct}%` }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {stats?.byIndustry?.length > 0 && (
              <div className="bg-white/5 border border-white/10 rounded-xl p-5 md:col-span-2 lg:col-span-3">
                <h3 className="text-sm font-semibold text-white/70 mb-4">Sessions by Industry</h3>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                  {stats.byIndustry.map(ind => (
                    <div key={ind.industry} className={clsx('border rounded-xl p-4', INDUSTRY_COLORS[ind.industry] || 'bg-white/5 border-white/10 text-white/50')}>
                      <div className="text-lg font-bold font-mono">{ind.count}</div>
                      <div className="text-xs opacity-70 mt-0.5 capitalize">{ind.industry}</div>
                      <div className="text-xs opacity-50 mt-2">{ind.escalated} escalated</div>
                      {ind.avgCsat != null && (
                        <div className="text-xs opacity-50 mt-0.5">CSAT {parseFloat(ind.avgCsat).toFixed(1)}/5</div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* ESCALATIONS */}
        {tab === 'escalations' && (
          <div className="space-y-3">
            {escalations.length === 0 && (
              <div className="text-center py-16 text-white/20">
                <CheckCircle size={32} className="mx-auto mb-3 opacity-30" />
                <p className="text-sm">No pending escalations</p>
              </div>
            )}
            {escalations.map(e => (
              <div key={e.id} className={clsx(
                'bg-white/5 border rounded-xl p-5 flex items-start justify-between gap-4',
                e.sla_breached ? 'border-rose-500/40 bg-rose-500/5' : 'border-rose-500/20'
              )}>
                <div>
                  <div className="flex items-center gap-2 mb-1">
                    <AlertTriangle size={14} className="text-rose-400" />
                    <span className="text-white font-semibold text-sm">{e.customer_name}</span>
                    <span className={clsx('text-xs border px-2 py-0.5 rounded-full', PRIORITY_STYLE[e.priority] || 'border-white/10 text-white/30')}>
                      {e.priority}
                    </span>
                    <span className={clsx('text-xs border px-2 py-0.5 rounded-full', INDUSTRY_COLORS[e.industry] || 'border-white/10 text-white/30')}>
                      {e.industry}
                    </span>
                    {e.sla_breached ? <span className="text-xs text-rose-400 font-mono">⚠ SLA BREACHED</span> : null}
                  </div>
                  <p className="text-white/50 text-sm">{e.reason || 'No reason provided'}</p>
                  <div className="flex items-center gap-3 mt-2 text-xs text-white/20 font-mono">
                    <span>{e.category}</span>
                    <span>·</span>
                    <span>{e.message_count} msgs</span>
                    {e.urgency && <><span>·</span><span>urgency {e.urgency}/10</span></>}
                    <span>·</span>
                    <button className="text-signal-400 hover:text-signal-300 transition-colors" onClick={() => setTranscriptSession(e.session_id)}>
                      View transcript
                    </button>
                  </div>
                </div>
                <button
                  onClick={() => resolveEscalation(e.id)}
                  className="flex-shrink-0 bg-jade-500/10 hover:bg-jade-500/20 border border-jade-500/20 text-jade-400 text-xs px-3 py-1.5 rounded-lg transition-all"
                >
                  Resolve
                </button>
              </div>
            ))}
          </div>
        )}

        {/* QUALITY */}
        {tab === 'quality' && (
          <div className="space-y-6">
            {stats?.overview && (
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                <div className="bg-white/5 border border-white/10 rounded-xl p-5 text-center">
                  <div className="text-2xl font-bold text-white font-mono">{ov.avgResolutionScore ?? '—'}<span className="text-white/30 text-sm">/10</span></div>
                  <div className="text-xs text-white/40 mt-1">Avg Resolution Score</div>
                </div>
                <div className="bg-amber-500/10 border border-amber-500/20 rounded-xl p-5 text-center">
                  <div className="text-2xl font-bold text-amber-400 font-mono">{ov.avgCsat ?? '—'}<span className="text-white/30 text-sm">/5</span></div>
                  <div className="text-xs text-white/40 mt-1">Avg Predicted CSAT</div>
                </div>
                <div className="bg-white/5 border border-white/10 rounded-xl p-5 text-center">
                  <div className="text-2xl font-bold text-white font-mono">{ov.avgAgentScore ?? '—'}<span className="text-white/30 text-sm">/10</span></div>
                  <div className="text-xs text-white/40 mt-1">Avg Agent Score</div>
                </div>
                <div className="bg-jade-500/10 border border-jade-500/20 rounded-xl p-5 text-center">
                  <div className="text-2xl font-bold text-jade-400 font-mono">{ov.fcrRate ?? '—'}<span className="text-white/30 text-sm">%</span></div>
                  <div className="text-xs text-white/40 mt-1">First Contact Resolution</div>
                </div>
              </div>
            )}

            <div className="bg-white/5 border border-white/10 rounded-xl overflow-hidden">
              <div className="p-5 border-b border-white/10">
                <h3 className="text-sm font-semibold text-white/70">Recent Scored Sessions</h3>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-white/30 text-xs border-b border-white/10">
                      <th className="pb-3 pt-4 text-left font-medium px-5">Customer</th>
                      <th className="pb-3 pt-4 text-left font-medium pr-4">Industry</th>
                      <th className="pb-3 pt-4 text-center font-medium pr-4">Resolution</th>
                      <th className="pb-3 pt-4 text-center font-medium pr-4">CSAT</th>
                      <th className="pb-3 pt-4 text-center font-medium pr-4">Agent</th>
                      <th className="pb-3 pt-4 text-center font-medium pr-4">FCR</th>
                      <th className="pb-3 pt-4 text-left font-medium pr-5">Feedback</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {stats?.recentSessions?.filter(s => s.resolution_score != null).map(s => (
                      <tr key={s.id} className="hover:bg-white/3 cursor-pointer" onClick={() => setTranscriptSession(s.id)}>
                        <td className="py-3 px-5 text-white/80 font-medium">{s.customer_name}</td>
                        <td className="py-3 pr-4">
                          <span className={clsx('text-xs border px-2 py-0.5 rounded-full', INDUSTRY_COLORS[s.industry] || 'border-white/10 text-white/30')}>
                            {s.industry}
                          </span>
                        </td>
                        <td className="py-3 pr-4 text-center font-mono text-white/70">{s.resolution_score}/10</td>
                        <td className="py-3 pr-4 text-center font-mono text-amber-400">{s.csat_prediction}/5</td>
                        <td className="py-3 pr-4 text-center font-mono text-white/70">{s.agent_score}/10</td>
                        <td className="py-3 pr-4 text-center">
                          {s.issue_resolved ? <CheckCircle size={14} className="text-jade-400 mx-auto" /> : <X size={14} className="text-rose-400 mx-auto" />}
                        </td>
                        <td className="py-3 pr-5 text-white/30 text-xs max-w-xs truncate">{s.summary || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {!stats?.recentSessions?.filter(s => s.resolution_score != null).length && (
                  <div className="text-center py-12 text-white/20 text-sm">No scored sessions yet — close some sessions to generate quality scores</div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* SLA */}
        {tab === 'sla' && <SlaTab secret={secret} />}

        {/* KNOWLEDGE BASE */}
        {tab === 'knowledge' && <KnowledgeBaseTab secret={secret} />}

        {/* SESSIONS */}
        {tab === 'sessions' && (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-white/30 text-xs border-b border-white/10">
                  <th className="pb-3 text-left font-medium pr-4">Customer</th>
                  <th className="pb-3 text-left font-medium pr-4">Industry</th>
                  <th className="pb-3 text-left font-medium pr-4">Category</th>
                  <th className="pb-3 text-left font-medium pr-4">Status</th>
                  <th className="pb-3 text-left font-medium pr-4">Sentiment</th>
                  <th className="pb-3 text-left font-medium pr-4">Urgency</th>
                  <th className="pb-3 text-left font-medium pr-4">Tokens</th>
                  <th className="pb-3 text-left font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {stats?.recentSessions?.map(s => (
                  <tr key={s.id} className="hover:bg-white/3 transition-colors">
                    <td className="py-3 pr-4">
                      <div className="text-white/80 font-medium">{s.customer_name}</div>
                      <div className="text-white/20 text-xs font-mono">{s.customer_phone || '—'}</div>
                    </td>
                    <td className="py-3 pr-4">
                      <span className={clsx('text-xs border px-2 py-0.5 rounded-full', INDUSTRY_COLORS[s.industry] || 'border-white/10 text-white/30')}>
                        {s.industry}
                      </span>
                    </td>
                    <td className="py-3 pr-4 text-white/40 text-xs font-mono">{s.category || '—'}</td>
                    <td className="py-3 pr-4">
                      <span className={clsx('text-xs border px-2 py-0.5 rounded-full', STATUS_STYLE[s.status] || 'border-white/10 text-white/30')}>
                        {s.status}
                      </span>
                    </td>
                    <td className={clsx('py-3 pr-4 text-xs font-medium', SENTIMENT_STYLE[s.sentiment] || 'text-white/30')}>
                      {s.sentiment}
                    </td>
                    <td className="py-3 pr-4 text-white/30 text-xs font-mono">{s.urgency ?? '—'}/10</td>
                    <td className="py-3 pr-4 text-white/30 text-xs font-mono">{s.total_tokens || 0}</td>
                    <td className="py-3">
                      <button
                        onClick={() => setTranscriptSession(s.id)}
                        className="text-xs text-signal-400 hover:text-signal-300 transition-colors"
                      >
                        Transcript
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!stats?.recentSessions?.length && (
              <div className="text-center py-12 text-white/20 text-sm">No sessions yet</div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
