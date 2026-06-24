import { useState, useRef, useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Mic, MicOff, PhoneOff, Phone, AlertTriangle,
  ArrowLeft, Cpu, Volume2, CheckCircle, Loader2,
  MessageSquare, Star
} from 'lucide-react';
import clsx from 'clsx';
import { useVoiceCall } from '../hooks/useVoiceCall';

const INDUSTRY_META = {
  telecom:    { label: 'Telecom Support',  accent: '#2563EB', tag: 'TELECOM' },
  banking:    { label: 'Banking Support',  accent: '#10B981', tag: 'BANKING' },
  healthcare: { label: 'Healthcare Desk',  accent: '#E11D48', tag: 'HEALTH' },
  ecommerce:  { label: 'Shop Support',     accent: '#F59E0B', tag: 'RETAIL' },
};

const LANGS = [
  { code: 'en', label: 'English' },
  { code: 'bn', label: 'বাংলা' },
  { code: 'ar', label: 'العربية' },
  { code: 'hi', label: 'हिंदी' },
  { code: 'fr', label: 'Français' },
  { code: 'es', label: 'Español' },
  { code: 'de', label: 'Deutsch' },
  { code: 'tr', label: 'Türkçe' },
];

const SENTIMENT_GLOW = {
  positive: 'shadow-jade-500/30',
  negative: 'shadow-rose-500/30',
  neutral:  'shadow-signal-600/20',
};

const PHASE_LABEL = {
  idle: '',
  connecting: 'Connecting...',
  ready: 'Ready',
  listening: 'Listening',
  processing: 'Processing',
  speaking: 'Speaking',
  ended: 'Call Ended',
};

// Animated waveform bars for listening state
function Waveform({ active }) {
  return (
    <div className="flex items-center gap-0.5 h-5">
      {[1,2,3,4,5,6,7].map(i => (
        <div
          key={i}
          className={clsx(
            'w-0.5 rounded-full bg-signal-400 transition-all',
            active ? 'animate-[waveBar_0.8s_ease-in-out_infinite]' : 'h-1 opacity-30'
          )}
          style={{
            animationDelay: active ? `${i * 0.1}s` : '0s',
            height: active ? undefined : '4px',
          }}
        />
      ))}
      <style>{`
        @keyframes waveBar {
          0%,100% { height: 4px; }
          50% { height: 20px; }
        }
      `}</style>
    </div>
  );
}

function CallTimer({ active }) {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => setSeconds(s => s + 1), 1000);
    return () => clearInterval(t);
  }, [active]);
  const m = String(Math.floor(seconds / 60)).padStart(2, '0');
  const s = String(seconds % 60).padStart(2, '0');
  return <span className="font-mono text-white/40 text-sm tabular-nums">{m}:{s}</span>;
}

export default function VoicePage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const industry = searchParams.get('industry') || 'telecom';
  const meta = INDUSTRY_META[industry] || INDUSTRY_META.telecom;

  const [setupDone, setSetupDone] = useState(false);
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [language, setLanguage] = useState('en');
  const [textInput, setTextInput] = useState('');
  const [showTextInput, setShowTextInput] = useState(false);
  const transcriptRef = useRef(null);

  const {
    phase, sessionId, transcript, status, escalated, sentiment,
    category, modelUsed, summary, qualityScore, isListening,
    turnCount, error,
    connect, startListening, stopListening, sendText, endCall, disconnect,
  } = useVoiceCall();

  useEffect(() => {
    if (transcriptRef.current) {
      transcriptRef.current.scrollTop = transcriptRef.current.scrollHeight;
    }
  }, [transcript]);

  function handleSetup() {
    if (!customerName.trim()) return;
    connect({ industry, customerName: customerName.trim(), customerPhone: customerPhone.trim(), language });
    setSetupDone(true);
  }

  function handleSendText(e) {
    e.preventDefault();
    if (!textInput.trim()) return;
    sendText(textInput.trim());
    setTextInput('');
  }

  const callActive = ['ready', 'listening', 'processing', 'speaking'].includes(phase);

  // ── Setup Screen ─────────────────────────────────────────────────────────
  if (!setupDone) {
    return (
      <div className="min-h-screen bg-ink-900 flex items-center justify-center p-4">
        <div className="w-full max-w-sm">
          <button onClick={() => navigate('/')} className="flex items-center gap-1 text-white/30 hover:text-white/60 text-sm mb-8 transition-colors">
            <ArrowLeft size={14} /> Back
          </button>

          <div className="w-12 h-12 rounded-xl flex items-center justify-center mb-6" style={{ background: meta.accent + '22', border: `1px solid ${meta.accent}44` }}>
            <Phone size={22} style={{ color: meta.accent }} />
          </div>

          <h1 className="text-2xl font-bold text-white mb-1">Voice Call</h1>
          <p className="text-white/40 text-sm mb-8">{meta.label} · AI-powered call center</p>

          <div className="space-y-3 mb-6">
            <input
              autoFocus
              type="text"
              value={customerName}
              onChange={e => setCustomerName(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && handleSetup()}
              placeholder="Your name"
              className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 text-white placeholder-white/20 text-sm focus:outline-none focus:border-white/30 transition-colors"
            />
            <input
              type="tel"
              value={customerPhone}
              onChange={e => setCustomerPhone(e.target.value)}
              placeholder="Phone number (optional)"
              className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 text-white placeholder-white/20 text-sm focus:outline-none focus:border-white/30 transition-colors"
            />
            <select
              value={language}
              onChange={e => setLanguage(e.target.value)}
              className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 text-white text-sm focus:outline-none focus:border-white/30 transition-colors"
            >
              {LANGS.map(l => <option key={l.code} value={l.code} className="bg-ink-900">{l.label}</option>)}
            </select>
          </div>

          <div className="bg-white/5 border border-white/10 rounded-xl p-4 mb-6">
            <p className="text-white/40 text-xs leading-relaxed">
              This demo uses your browser microphone. Press and hold the mic button to speak.
              The AI agent will respond via synthesized voice. All conversations are transcribed and stored.
            </p>
          </div>

          <button
            onClick={handleSetup}
            disabled={!customerName.trim()}
            className={clsx(
              'w-full py-3.5 rounded-xl font-semibold text-sm transition-all',
              customerName.trim() ? 'bg-signal-600 hover:bg-signal-700 text-white' : 'bg-white/5 text-white/20 cursor-not-allowed'
            )}
          >
            Start Call
          </button>
        </div>
      </div>
    );
  }

  // ── Ended Screen ─────────────────────────────────────────────────────────
  if (phase === 'ended') {
    return (
      <div className="min-h-screen bg-ink-900 flex items-center justify-center p-4">
        <div className="w-full max-w-md">
          <div className="text-center mb-8">
            <div className="w-16 h-16 bg-jade-500/10 border border-jade-500/20 rounded-full flex items-center justify-center mx-auto mb-4">
              <CheckCircle size={32} className="text-jade-500" />
            </div>
            <h2 className="text-xl font-bold text-white mb-1">Call Complete</h2>
            <p className="text-white/40 text-sm">{turnCount} turns · {LANGS.find(l => l.code === language)?.label}</p>
          </div>

          {summary && (
            <div className="bg-white/5 border border-white/10 rounded-xl p-5 mb-4">
              <p className="text-xs text-white/30 font-mono uppercase tracking-wider mb-2">Call Summary</p>
              <p className="text-white/70 text-sm leading-relaxed">{summary}</p>
            </div>
          )}

          {qualityScore && (
            <div className="bg-white/5 border border-white/10 rounded-xl p-5 mb-6">
              <p className="text-xs text-white/30 font-mono uppercase tracking-wider mb-3">QA Score</p>
              <div className="grid grid-cols-3 gap-3 mb-3">
                {[
                  { label: 'Resolution', val: qualityScore.resolutionScore, max: 10 },
                  { label: 'CSAT', val: qualityScore.csatPrediction, max: 5 },
                  { label: 'Agent', val: qualityScore.agentScore, max: 10 },
                ].map(({ label, val, max }) => (
                  <div key={label} className="text-center">
                    <div className="text-lg font-bold font-mono text-white">{val?.toFixed(1) ?? '—'}<span className="text-white/20 text-xs">/{max}</span></div>
                    <div className="text-xs text-white/40">{label}</div>
                  </div>
                ))}
              </div>
              {qualityScore.feedback && (
                <p className="text-white/30 text-xs italic mt-2">"{qualityScore.feedback}"</p>
              )}
              <div className="flex gap-3 mt-3 text-xs text-white/30">
                {qualityScore.firstContactResolution && <span className="text-jade-400">✓ First Contact Resolution</span>}
                {qualityScore.issueResolved && <span className="text-jade-400">✓ Issue Resolved</span>}
              </div>
            </div>
          )}

          <button onClick={() => navigate('/')} className="w-full bg-signal-600 hover:bg-signal-700 text-white py-3 rounded-xl text-sm font-semibold transition-colors">
            Back to Home
          </button>
        </div>
      </div>
    );
  }

  // ── Active Call Screen ────────────────────────────────────────────────────
  return (
    <div className="min-h-screen bg-ink-900 flex flex-col">
      {/* Header */}
      <header className="flex items-center justify-between px-5 py-4 border-b border-white/10">
        <div className="flex items-center gap-3">
          <button onClick={() => { disconnect(); navigate('/'); }} className="text-white/30 hover:text-white/60 transition-colors">
            <ArrowLeft size={18} />
          </button>
          <div>
            <div className="text-white text-sm font-semibold leading-none">{customerName}</div>
            <div className="flex items-center gap-2 mt-0.5">
              <span className="text-white/30 text-xs">{meta.label}</span>
              {callActive && <CallTimer active={callActive} />}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-3">
          {category && <span className="text-xs bg-white/5 border border-white/10 text-white/40 px-2 py-0.5 rounded-full font-mono">{category}</span>}
          {escalated && (
            <span className="flex items-center gap-1 text-xs bg-rose-500/10 border border-rose-500/20 text-rose-400 px-2 py-0.5 rounded-full">
              <AlertTriangle size={10} /> Escalated
            </span>
          )}
          {modelUsed && (
            <span className="hidden md:flex items-center gap-1 text-xs text-white/20 font-mono">
              <Cpu size={10} /> {modelUsed}
            </span>
          )}
        </div>
      </header>

      {/* Transcript */}
      <div ref={transcriptRef} className="flex-1 overflow-y-auto px-4 py-4 space-y-3 max-w-2xl w-full mx-auto">
        {transcript.length === 0 && phase === 'connecting' && (
          <div className="flex items-center justify-center h-32 text-white/20 text-sm">
            <Loader2 size={18} className="animate-spin mr-2" /> Connecting to agent...
          </div>
        )}
        {transcript.map(msg => (
          <div key={msg.id} className={clsx('flex gap-2.5', msg.role === 'user' ? 'justify-end' : 'justify-start')}>
            {msg.role === 'assistant' && (
              <div className="w-7 h-7 rounded-full bg-signal-600/20 border border-signal-600/30 flex items-center justify-center flex-shrink-0 mt-0.5">
                <Volume2 size={12} className="text-signal-400" />
              </div>
            )}
            <div className={clsx(
              'px-4 py-2.5 rounded-xl text-sm leading-relaxed max-w-[80%]',
              msg.role === 'user'
                ? 'bg-signal-600 text-white rounded-br-sm'
                : 'bg-white/5 border border-white/10 text-white/80 rounded-bl-sm'
            )}>
              {msg.text}
            </div>
          </div>
        ))}

        {/* Processing indicator */}
        {phase === 'processing' && (
          <div className="flex gap-2.5 justify-start">
            <div className="w-7 h-7 rounded-full bg-signal-600/20 border border-signal-600/30 flex items-center justify-center flex-shrink-0">
              <Volume2 size={12} className="text-signal-400" />
            </div>
            <div className="bg-white/5 border border-white/10 rounded-xl rounded-bl-sm px-4 py-3 flex items-center gap-2">
              <Loader2 size={13} className="animate-spin text-white/30" />
              <span className="text-xs text-white/30 font-mono">{status || 'thinking...'}</span>
            </div>
          </div>
        )}
      </div>

      {/* Error */}
      {error && (
        <div className="mx-4 mb-2 bg-rose-500/10 border border-rose-500/20 rounded-xl px-4 py-2 text-rose-400 text-xs max-w-2xl mx-auto w-full">
          {error}
        </div>
      )}

      {/* Text input fallback */}
      {showTextInput && phase !== 'ended' && (
        <form onSubmit={handleSendText} className="px-4 pb-2 flex gap-2 max-w-2xl mx-auto w-full">
          <input
            type="text"
            value={textInput}
            onChange={e => setTextInput(e.target.value)}
            placeholder="Type a message..."
            disabled={phase === 'processing' || phase === 'speaking'}
            className="flex-1 bg-white/5 border border-white/10 rounded-xl px-3 py-2 text-white placeholder-white/20 text-sm focus:outline-none focus:border-white/20 transition-colors"
          />
          <button type="submit" disabled={!textInput.trim()} className="bg-signal-600 hover:bg-signal-700 text-white px-4 py-2 rounded-xl text-sm disabled:opacity-40 transition-colors">
            Send
          </button>
        </form>
      )}

      {/* Voice Controls */}
      <div className="border-t border-white/10 px-4 py-5 bg-ink-900">
        <div className="flex flex-col items-center gap-4 max-w-2xl mx-auto">

          {/* Status */}
          <div className="flex items-center gap-2 text-sm text-white/40">
            <Waveform active={phase === 'listening'} />
            <span className="font-mono text-xs">{PHASE_LABEL[phase] || status}</span>
          </div>

          {/* Main mic button */}
          <div className="flex items-center gap-8">
            {/* Text toggle */}
            <button
              onClick={() => setShowTextInput(s => !s)}
              className={clsx(
                'w-10 h-10 rounded-full flex items-center justify-center transition-all border',
                showTextInput ? 'bg-white/10 border-white/20 text-white' : 'border-white/10 text-white/30 hover:text-white/60'
              )}
              title="Type instead"
            >
              <MessageSquare size={16} />
            </button>

            {/* Mic hold button */}
            <button
              onMouseDown={startListening}
              onMouseUp={stopListening}
              onTouchStart={startListening}
              onTouchEnd={stopListening}
              disabled={phase === 'processing' || phase === 'speaking' || phase === 'connecting' || phase === 'idle'}
              className={clsx(
                'w-20 h-20 rounded-full flex items-center justify-center transition-all duration-150 shadow-2xl',
                phase === 'listening'
                  ? 'bg-rose-500 shadow-rose-500/40 scale-110'
                  : phase === 'processing' || phase === 'speaking'
                  ? 'bg-white/10 border-2 border-white/10 cursor-not-allowed'
                  : 'bg-signal-600 hover:bg-signal-700 shadow-signal-600/30 hover:scale-105 active:scale-95',
                SENTIMENT_GLOW[sentiment]
              )}
              title="Hold to speak"
            >
              {phase === 'processing' ? (
                <Loader2 size={28} className="text-white/50 animate-spin" />
              ) : phase === 'listening' ? (
                <MicOff size={28} className="text-white" />
              ) : (
                <Mic size={28} className={phase === 'speaking' ? 'text-white/30' : 'text-white'} />
              )}
            </button>

            {/* End call */}
            <button
              onClick={endCall}
              disabled={!callActive}
              className="w-10 h-10 rounded-full flex items-center justify-center border border-rose-500/30 bg-rose-500/10 text-rose-400 hover:bg-rose-500/20 transition-all disabled:opacity-30 disabled:cursor-not-allowed"
              title="End call"
            >
              <PhoneOff size={16} />
            </button>
          </div>

          <p className="text-white/20 text-xs font-mono">
            {phase === 'listening' ? 'Release to send' : phase === 'ready' ? 'Hold mic to speak' : ''}
          </p>
        </div>
      </div>
    </div>
  );
}
