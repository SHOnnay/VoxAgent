import { useState, useEffect, useRef, useCallback } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  PhoneCall, Send, PhoneOff, AlertTriangle, CheckCircle,
  Loader2, ArrowLeft, Cpu, User, Bot, Star
} from 'lucide-react';
import { api } from '../api';
import clsx from 'clsx';

const INDUSTRY_META = {
  telecom:    { label: 'Telecom Support',  color: 'bg-signal-600', placeholder: 'Ask about billing, internet, account...' },
  banking:    { label: 'Banking Support',  color: 'bg-jade-500',   placeholder: 'Ask about transactions, cards, loans...' },
  healthcare: { label: 'Healthcare Desk',  color: 'bg-rose-500',   placeholder: 'Ask about appointments, billing, records...' },
  ecommerce:  { label: 'Shop Support',     color: 'bg-amber-500',  placeholder: 'Ask about orders, returns, shipping...' },
};

const SENTIMENT_DOT = {
  positive: 'bg-jade-500',
  negative: 'bg-rose-500',
  neutral:  'bg-white/20',
};

function Message({ msg }) {
  const isUser = msg.role === 'user';
  return (
    <div className={clsx('flex gap-3 animate-fade-up', isUser ? 'justify-end' : 'justify-start')}>
      {!isUser && (
        <div className="w-7 h-7 rounded-full bg-signal-600 flex items-center justify-center flex-shrink-0 mt-0.5">
          <Bot size={14} />
        </div>
      )}
      <div className={clsx(isUser ? 'msg-bubble-user' : 'msg-bubble-agent')}>
        {msg.content}
        {msg.modelUsed && (
          <div className="flex items-center gap-1 mt-1.5 opacity-50 text-[10px] font-mono">
            <Cpu size={9} /> {msg.modelUsed}
          </div>
        )}
      </div>
      {isUser && (
        <div className="w-7 h-7 rounded-full bg-white/10 flex items-center justify-center flex-shrink-0 mt-0.5">
          <User size={14} />
        </div>
      )}
    </div>
  );
}

function StreamingMessage({ content }) {
  return (
    <div className="flex gap-3 animate-fade-up">
      <div className="w-7 h-7 rounded-full bg-signal-600 flex items-center justify-center flex-shrink-0 mt-0.5">
        <Bot size={14} />
      </div>
      <div className="msg-bubble-agent">
        {content}
        <span className="inline-block w-1.5 h-3.5 bg-white/40 ml-0.5 animate-pulse align-middle" />
      </div>
    </div>
  );
}

export default function ChatPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const industry = searchParams.get('industry') || 'telecom';
  const meta = INDUSTRY_META[industry] || INDUSTRY_META.telecom;

  const [phase, setPhase] = useState('intro');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [sessionId, setSessionId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [streamingContent, setStreamingContent] = useState(null); // null = not streaming
  const [currentModel, setCurrentModel] = useState(null);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [escalated, setEscalated] = useState(false);
  const [sentiment, setSentiment] = useState('neutral');
  const [category, setCategory] = useState(null);
  const [summary, setSummary] = useState('');
  const [qualityScore, setQualityScore] = useState(null);
  const [closing, setClosing] = useState(false);
  const bottomRef = useRef(null);
  const inputRef = useRef(null);
  const cancelStreamRef = useRef(null);

  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: 'smooth' }); }, [messages, streamingContent]);
  useEffect(() => { if (phase === 'chat') inputRef.current?.focus(); }, [phase]);

  async function startSession() {
    if (!customerName.trim()) return;
    try {
      const { sessionId: sid } = await api.createSession(customerName.trim(), customerPhone.trim(), industry);
      setSessionId(sid);
      setMessages([{
        id: 'welcome',
        role: 'assistant',
        content: `Hi ${customerName}! I'm your ${meta.label} AI assistant. How can I help you today?`,
      }]);
      setPhase('chat');
    } catch {
      alert('Failed to connect. Is the backend running?');
    }
  }

  const sendMessage = useCallback(() => {
    if (!input.trim() || loading) return;
    const userContent = input.trim();
    const userMsg = { role: 'user', content: userContent, id: Date.now().toString() };
    setMessages(prev => [...prev, userMsg]);
    setInput('');
    setLoading(true);
    setStreamingContent('');

    let fullContent = '';

    const cancel = api.sendMessageStream(
      sessionId,
      userContent,
      // onDelta
      (delta) => {
        fullContent += delta;
        setStreamingContent(fullContent);
      },
      // onMeta
      (meta) => {
        if (meta.model) setCurrentModel(meta.model);
      },
      // onDone
      (_evt) => {
        // Clean ESCALATE: marker from displayed content
        const clean = fullContent.replace(/ESCALATE:\s*[^\n]+\n?/g, '').trim();
        setMessages(prev => [...prev, {
          id: 'asst-' + Date.now(),
          role: 'assistant',
          content: clean,
          modelUsed: currentModel,
        }]);
        setStreamingContent(null);
        setLoading(false);
        cancelStreamRef.current = null;
      },
      // onError
      (err) => {
        console.error('Stream error:', err);
        setMessages(prev => [...prev, {
          role: 'assistant',
          content: 'Connection error. Please try again.',
          id: 'err-' + Date.now(),
        }]);
        setStreamingContent(null);
        setLoading(false);
      }
    );
    cancelStreamRef.current = cancel;
  }, [input, loading, sessionId, currentModel]);

  async function closeSession() {
    if (cancelStreamRef.current) cancelStreamRef.current();
    setClosing(true);
    try {
      const res = await api.closeSession(sessionId);
      setSummary(res.summary);
      setQualityScore(res.qualityScore);
      setPhase('closed');
    } catch {
      setSummary('Summary unavailable.');
      setPhase('closed');
    }
  }

  if (phase === 'intro') {
    return (
      <div className="min-h-screen bg-ink-900 flex items-center justify-center p-4">
        <div className="w-full max-w-md">
          <button onClick={() => navigate('/')} className="flex items-center gap-1 text-white/30 hover:text-white/60 text-sm mb-8 transition-colors">
            <ArrowLeft size={14} /> Back
          </button>
          <div className={clsx('w-12 h-12 rounded-xl flex items-center justify-center mb-6', meta.color)}>
            <PhoneCall size={22} />
          </div>
          <h1 className="text-2xl font-bold text-white mb-1">{meta.label}</h1>
          <p className="text-white/40 text-sm mb-8">Enter your details to start a support session.</p>
          <div className="space-y-3">
            <input
              autoFocus
              type="text"
              value={customerName}
              onChange={e => setCustomerName(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && startSession()}
              placeholder="Your name"
              className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 text-white placeholder-white/20 text-sm focus:outline-none focus:border-white/30 transition-colors"
            />
            <input
              type="tel"
              value={customerPhone}
              onChange={e => setCustomerPhone(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && startSession()}
              placeholder="Phone number (optional)"
              className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 text-white placeholder-white/20 text-sm focus:outline-none focus:border-white/30 transition-colors"
            />
          </div>
          <button
            onClick={startSession}
            disabled={!customerName.trim()}
            className={clsx(
              'w-full mt-4 py-3.5 rounded-xl font-semibold text-sm transition-all duration-200',
              customerName.trim()
                ? 'bg-signal-600 hover:bg-signal-700 text-white'
                : 'bg-white/5 text-white/20 cursor-not-allowed'
            )}
          >
            Start Session
          </button>
        </div>
      </div>
    );
  }

  if (phase === 'closed') {
    return (
      <div className="min-h-screen bg-ink-900 flex items-center justify-center p-4">
        <div className="w-full max-w-md text-center">
          <div className="w-14 h-14 bg-jade-500/20 border border-jade-500/30 rounded-full flex items-center justify-center mx-auto mb-6">
            <CheckCircle size={28} className="text-jade-500" />
          </div>
          <h2 className="text-xl font-bold text-white mb-2">Session Closed</h2>
          <p className="text-white/40 text-sm mb-8">Thanks, {customerName}.</p>

          {summary && (
            <div className="bg-white/5 border border-white/10 rounded-xl p-5 text-left mb-4">
              <p className="text-xs text-white/30 font-mono uppercase tracking-wider mb-2">Case Summary</p>
              <p className="text-white/70 text-sm leading-relaxed">{summary}</p>
            </div>
          )}

          {qualityScore && (
            <div className="bg-white/5 border border-white/10 rounded-xl p-5 text-left mb-8">
              <p className="text-xs text-white/30 font-mono uppercase tracking-wider mb-4">Session Quality</p>
              <div className="grid grid-cols-3 gap-3 mb-4">
                <div className="text-center">
                  <div className="text-xl font-bold font-mono text-white">{qualityScore.resolutionScore}<span className="text-white/30 text-sm">/10</span></div>
                  <div className="text-xs text-white/30 mt-0.5">Resolution</div>
                </div>
                <div className="text-center">
                  <div className="text-xl font-bold font-mono text-amber-400 flex items-center justify-center gap-1">
                    <Star size={14} />{qualityScore.csatPrediction}<span className="text-white/30 text-sm">/5</span>
                  </div>
                  <div className="text-xs text-white/30 mt-0.5">Pred. CSAT</div>
                </div>
                <div className="text-center">
                  <div className="text-xl font-bold font-mono text-white">{qualityScore.agentScore}<span className="text-white/30 text-sm">/10</span></div>
                  <div className="text-xs text-white/30 mt-0.5">Agent Score</div>
                </div>
              </div>
              <div className="flex gap-3 mb-3">
                <span className={clsx('text-xs border px-2 py-0.5 rounded-full', qualityScore.firstContactResolution ? 'text-jade-400 border-jade-500/30 bg-jade-500/10' : 'text-white/30 border-white/10')}>
                  {qualityScore.firstContactResolution ? '✓ FCR' : '✗ FCR'}
                </span>
                <span className={clsx('text-xs border px-2 py-0.5 rounded-full', qualityScore.issueResolved ? 'text-jade-400 border-jade-500/30 bg-jade-500/10' : 'text-rose-400 border-rose-500/30 bg-rose-500/10')}>
                  {qualityScore.issueResolved ? '✓ Resolved' : '✗ Unresolved'}
                </span>
              </div>
              {qualityScore.feedback && (
                <p className="text-white/40 text-xs italic">"{qualityScore.feedback}"</p>
              )}
            </div>
          )}

          <button
            onClick={() => navigate('/')}
            className="bg-signal-600 hover:bg-signal-700 text-white px-6 py-3 rounded-xl text-sm font-semibold transition-colors"
          >
            Back to Home
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-ink-900 flex flex-col">
      <header className="flex items-center justify-between px-6 py-4 border-b border-white/10 bg-ink-900/80 backdrop-blur sticky top-0 z-10">
        <div className="flex items-center gap-3">
          <button onClick={() => navigate('/')} className="text-white/30 hover:text-white/60 transition-colors">
            <ArrowLeft size={18} />
          </button>
          <div className={clsx('w-2 h-2 rounded-full animate-pulse-slow', SENTIMENT_DOT[sentiment])} />
          <div>
            <div className="text-white text-sm font-semibold leading-none">{customerName}</div>
            <div className="text-white/30 text-xs mt-0.5">{meta.label}</div>
          </div>
        </div>
        <div className="flex items-center gap-3">
          {category && (
            <span className="text-xs bg-white/5 border border-white/10 text-white/40 px-2.5 py-1 rounded-full font-mono">
              {category}
            </span>
          )}
          {currentModel && (
            <span className="hidden sm:flex items-center gap-1 text-[10px] font-mono text-white/20 border border-white/10 px-2 py-1 rounded-full">
              <Cpu size={9} /> {currentModel}
            </span>
          )}
          {escalated && (
            <span className="flex items-center gap-1 text-xs bg-rose-500/10 border border-rose-500/20 text-rose-400 px-2.5 py-1 rounded-full">
              <AlertTriangle size={10} /> Escalated
            </span>
          )}
          <button
            onClick={closeSession}
            disabled={closing}
            className="flex items-center gap-1.5 text-xs text-white/30 hover:text-rose-400 border border-white/10 hover:border-rose-500/30 px-3 py-1.5 rounded-lg transition-all"
          >
            <PhoneOff size={12} />
            {closing ? 'Closing...' : 'End Call'}
          </button>
        </div>
      </header>

      <div className="flex-1 overflow-y-auto px-6 py-6 space-y-4 max-w-3xl w-full mx-auto">
        {messages.map(msg => <Message key={msg.id} msg={msg} />)}
        {streamingContent !== null && <StreamingMessage content={streamingContent} />}
        {loading && streamingContent === null && (
          <div className="flex gap-3 animate-fade-up">
            <div className="w-7 h-7 rounded-full bg-signal-600 flex items-center justify-center flex-shrink-0">
              <Bot size={14} />
            </div>
            <div className="msg-bubble-agent flex items-center gap-2 text-white/30">
              <Loader2 size={14} className="animate-spin" />
              <span className="text-xs font-mono">thinking...</span>
            </div>
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      <div className="border-t border-white/10 px-6 py-4 bg-ink-900/80 backdrop-blur">
        <div className="flex gap-3 max-w-3xl mx-auto">
          <input
            ref={inputRef}
            type="text"
            value={input}
            onChange={e => setInput(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && !e.shiftKey && sendMessage()}
            placeholder={meta.placeholder}
            className="flex-1 bg-white/5 border border-white/10 rounded-xl px-4 py-3 text-white placeholder-white/20 text-sm focus:outline-none focus:border-white/20 transition-colors"
          />
          <button
            onClick={sendMessage}
            disabled={loading || !input.trim()}
            className={clsx(
              'w-11 h-11 rounded-xl flex items-center justify-center transition-all duration-200',
              loading || !input.trim()
                ? 'bg-white/5 text-white/20 cursor-not-allowed'
                : 'bg-signal-600 hover:bg-signal-700 text-white'
            )}
          >
            <Send size={16} />
          </button>
        </div>
      </div>
    </div>
  );
}
