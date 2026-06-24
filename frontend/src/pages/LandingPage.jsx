import { useNavigate } from 'react-router-dom';
import { PhoneCall, BarChart3, Shield, Zap, Landmark, HeartPulse, ShoppingBag, Mic, MessageSquare } from 'lucide-react';

const INDUSTRIES = [
  { key: 'telecom',    icon: PhoneCall,  label: 'Telecom' },
  { key: 'banking',   icon: Landmark,   label: 'Banking' },
  { key: 'healthcare',icon: HeartPulse, label: 'Healthcare' },
  { key: 'ecommerce', icon: ShoppingBag,label: 'E-Commerce' },
];

const LANGS = ['English', 'বাংলা', 'العربية', 'हिंदी', 'Français', 'Español'];

export default function LandingPage() {
  const navigate = useNavigate();

  return (
    <div className="min-h-screen bg-ink-900 text-white flex flex-col">
      <nav className="px-8 py-5 flex items-center justify-between border-b border-white/10">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 bg-signal-600 rounded-lg flex items-center justify-center">
            <PhoneCall size={16} />
          </div>
          <span className="font-bold text-lg tracking-tight">VoxAgent</span>
          <span className="ml-2 text-xs font-mono bg-signal-600/20 text-signal-400 border border-signal-600/30 px-2 py-0.5 rounded-full">v4.0</span>
        </div>
        <div className="flex items-center gap-6">
          <a href="https://github.com/SHOnnay/voxagent" target="_blank" rel="noreferrer" className="text-white/40 hover:text-white text-sm transition-colors">GitHub</a>
          <button onClick={() => navigate('/admin')} className="text-white/40 hover:text-white text-sm transition-colors">Admin</button>
          <button onClick={() => navigate('/voice')} className="bg-signal-600 hover:bg-signal-700 text-white text-sm font-semibold px-4 py-2 rounded-lg transition-colors flex items-center gap-2">
            <Mic size={14} /> Try Voice Demo
          </button>
        </div>
      </nav>

      <main className="flex-1 max-w-6xl mx-auto w-full px-6 py-16 flex flex-col items-center text-center">
        <div className="inline-flex items-center gap-2 border border-white/10 bg-white/5 rounded-full px-4 py-1.5 mb-8 text-sm text-white/50">
          <span className="w-1.5 h-1.5 bg-jade-500 rounded-full animate-pulse-slow" />
          Open Source · AMD LLaMA 4 + Whisper · Fireworks AI
        </div>

        <h1 className="text-6xl md:text-7xl font-extrabold leading-[1.05] mb-6 tracking-tight">
          AI voice agents<br />
          <span className="text-transparent bg-clip-text bg-gradient-to-r from-signal-400 to-signal-600">for any call center.</span>
        </h1>

        <p className="text-white/50 text-xl max-w-2xl mb-6 leading-relaxed">
          VoxAgent is an open-source platform for deploying AI voice support agents. Built for real call centers — multilingual, multi-industry, trainable for your country and language.
        </p>

        {/* Language pills */}
        <div className="flex flex-wrap justify-center gap-2 mb-12">
          {LANGS.map(l => (
            <span key={l} className="bg-white/5 border border-white/10 text-white/40 text-xs px-3 py-1 rounded-full">{l}</span>
          ))}
          <span className="bg-white/5 border border-white/10 text-white/30 text-xs px-3 py-1 rounded-full">+ more via Whisper</span>
        </div>

        {/* CTA buttons */}
        <div className="flex flex-wrap gap-3 justify-center mb-16">
          <button onClick={() => navigate('/voice')} className="flex items-center gap-2 bg-signal-600 hover:bg-signal-700 text-white font-bold px-7 py-3.5 rounded-xl transition-all shadow-xl shadow-signal-600/20 hover:scale-105">
            <Mic size={18} /> Try Voice Call
          </button>
          <button onClick={() => navigate('/chat')} className="flex items-center gap-2 bg-white/5 hover:bg-white/10 border border-white/10 text-white font-semibold px-7 py-3.5 rounded-xl transition-all">
            <MessageSquare size={18} /> Try Chat
          </button>
        </div>

        {/* Industry grid */}
        <div className="w-full max-w-3xl mb-16">
          <p className="text-white/20 text-xs font-mono uppercase tracking-widest mb-5">Industry verticals</p>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            {INDUSTRIES.map(({ key, icon: Icon, label }) => (
              <div key={key} className="flex flex-col gap-3">
                <button
                  onClick={() => navigate(`/voice?industry=${key}`)}
                  className="group bg-white/5 hover:bg-white/10 border border-white/10 hover:border-white/20 rounded-xl p-5 text-left transition-all"
                >
                  <Icon size={20} className="text-white/40 group-hover:text-white mb-3 transition-colors" />
                  <div className="text-sm font-semibold text-white/70 group-hover:text-white">{label}</div>
                  <div className="text-xs text-signal-400 mt-0.5 flex items-center gap-1"><Mic size={9} /> Voice</div>
                </button>
              </div>
            ))}
          </div>
        </div>

        {/* Feature cards */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 w-full max-w-3xl">
          {[
            {
              icon: Mic,
              title: 'Real voice calls',
              desc: 'WebSocket STT→LLM→TTS pipeline. Browser mic in, synthesized voice out. Push-to-talk, multilingual, interruptible.',
            },
            {
              icon: Shield,
              title: 'Open source & trainable',
              desc: 'Fork it. Replace the system prompt, knowledge base, and language config for your country, your industry, your rules.',
            },
            {
              icon: Zap,
              title: 'Dual AMD model routing',
              desc: 'LLaMA 4 Scout for standard queries, Maverick for complex calls. Whisper v3 for STT. All on AMD hardware via Fireworks AI.',
            },
          ].map(({ icon: Icon, title, desc }) => (
            <div key={title} className="bg-white/5 border border-white/10 rounded-xl p-6 text-left">
              <Icon size={18} className="text-signal-400 mb-3" />
              <h3 className="text-sm font-semibold mb-2">{title}</h3>
              <p className="text-xs text-white/40 leading-relaxed">{desc}</p>
            </div>
          ))}
        </div>
      </main>

      <footer className="border-t border-white/10 px-8 py-5 flex items-center justify-between text-white/20 text-xs font-mono">
        <span>VoxAgent v4.0 · Open Source</span>
        <span>React · Node.js · WebSocket · AMD Fireworks AI</span>
        <a href="https://github.com/SHOnnay/voxagent" target="_blank" rel="noreferrer" className="hover:text-white/50 transition-colors">GitHub →</a>
      </footer>
    </div>
  );
}
