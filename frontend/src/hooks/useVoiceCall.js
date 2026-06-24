// useVoiceCall.js — React hook for managing WebSocket voice call
import { useRef, useState, useCallback, useEffect } from 'react';

const WS_URL = import.meta.env.VITE_WS_URL ||
  (window.location.protocol === 'https:' ? 'wss://' : 'ws://') + window.location.host + '/voice';

const RECORDER_MIME = (() => {
  const types = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/mp4'];
  return types.find(t => MediaRecorder.isTypeSupported(t)) || 'audio/webm';
})();

export function useVoiceCall() {
  const wsRef = useRef(null);
  const recorderRef = useRef(null);
  const audioCtxRef = useRef(null);
  const ttsQueueRef = useRef([]);
  const isSpeakingRef = useRef(false);
  const synthRef = useRef(window.speechSynthesis);

  const [phase, setPhase] = useState('idle'); // idle | connecting | ready | listening | processing | speaking | ended
  const [sessionId, setSessionId] = useState(null);
  const [transcript, setTranscript] = useState([]);
  const [status, setStatus] = useState('');
  const [escalated, setEscalated] = useState(false);
  const [sentiment, setSentiment] = useState('neutral');
  const [category, setCategory] = useState(null);
  const [modelUsed, setModelUsed] = useState(null);
  const [summary, setSummary] = useState(null);
  const [qualityScore, setQualityScore] = useState(null);
  const [isListening, setIsListening] = useState(false);
  const [vadActive, setVadActive] = useState(false); // voice activity detected
  const [turnCount, setTurnCount] = useState(0);
  const [error, setError] = useState(null);

  // ── WebSocket message handler ──────────────────────────────────────────────
  const handleWsMessage = useCallback((evt) => {
    let msg;
    try { msg = JSON.parse(evt.data); } catch { return; }

    switch (msg.type) {
      case 'connected':
        break;

      case 'ready':
        setSessionId(msg.sessionId);
        setPhase('ready');
        setStatus('Connected');
        if (msg.greeting) {
          addTranscript('assistant', msg.greeting);
          playTts(msg);
        }
        break;

      case 'transcribing':
        setStatus('Transcribing...');
        break;

      case 'transcript':
        if (msg.role === 'user') addTranscript('user', msg.text);
        break;

      case 'thinking':
        setStatus('Agent thinking...');
        setPhase('processing');
        break;

      case 'synthesizing':
        setStatus('Generating voice...');
        break;

      case 'response_text':
        addTranscript('assistant', msg.text);
        if (msg.escalated) setEscalated(true);
        break;

      case 'turn_done':
        setTurnCount(msg.turnCount || 0);
        if (msg.sentiment) setSentiment(msg.sentiment);
        if (msg.category) setCategory(msg.category);
        if (msg.modelUsed) setModelUsed(msg.modelUsed);
        if (msg.escalated) setEscalated(true);
        playTts(msg);
        break;

      case 'summary':
        setSummary(msg.summary);
        setQualityScore(msg.qualityScore);
        setPhase('ended');
        setStatus('Call ended');
        break;

      case 'ending':
        setStatus('Generating summary...');
        break;

      case 'busy':
        setStatus('Processing, please wait...');
        break;

      case 'interrupted':
        setStatus('Interrupted');
        break;

      case 'error':
        setError(msg.message);
        setStatus('Error: ' + msg.message);
        break;

      default:
        break;
    }
  }, []);

  // ── TTS Playback ───────────────────────────────────────────────────────────
  function playTts(msg) {
    if (msg.tts === 'audio' && msg.audio) {
      playAudioBase64(msg.audio, msg.format || 'mp3');
    } else if (msg.tts === 'browser' || msg.text) {
      playBrowserTts(msg.text || '');
    }
  }

  async function playAudioBase64(base64, format) {
    try {
      setPhase('speaking');
      setStatus('Speaking...');
      if (!audioCtxRef.current) audioCtxRef.current = new AudioContext();
      const ctx = audioCtxRef.current;
      const binary = atob(base64);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
      const buffer = await ctx.decodeAudioData(bytes.buffer);
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.connect(ctx.destination);
      source.onended = () => {
        setPhase('ready');
        setStatus('Listening...');
      };
      source.start(0);
    } catch {
      // Fallback to browser TTS if audio decode fails
      playBrowserTts(msg?.text || '');
    }
  }

  function playBrowserTts(text) {
    if (!text) return;
    setPhase('speaking');
    setStatus('Speaking...');
    if (synthRef.current.speaking) synthRef.current.cancel();
    const utt = new SpeechSynthesisUtterance(text);
    utt.rate = 1.0;
    utt.pitch = 1.0;
    utt.onend = () => {
      setPhase('ready');
      setStatus('Listening...');
    };
    utt.onerror = () => {
      setPhase('ready');
      setStatus('');
    };
    synthRef.current.speak(utt);
  }

  // ── Transcript helper ──────────────────────────────────────────────────────
  function addTranscript(role, text) {
    setTranscript(prev => [...prev, { role, text, id: Date.now() + Math.random() }]);
  }

  // ── Connect ────────────────────────────────────────────────────────────────
  const connect = useCallback(({ industry, customerName, customerPhone, language, voice, gender }) => {
    setPhase('connecting');
    setStatus('Connecting...');
    setError(null);
    setTranscript([]);
    setEscalated(false);
    setSentiment('neutral');
    setCategory(null);
    setSummary(null);
    setQualityScore(null);
    setTurnCount(0);

    const ws = new WebSocket(WS_URL);
    wsRef.current = ws;

    ws.onopen = () => {
      ws.send(JSON.stringify({
        type: 'start',
        industry, customerName, customerPhone, language, voice, gender,
      }));
    };

    ws.onmessage = handleWsMessage;

    ws.onerror = () => {
      setError('WebSocket connection failed. Is the server running?');
      setPhase('idle');
    };

    ws.onclose = () => {
      if (phase !== 'ended') setPhase('idle');
    };
  }, [handleWsMessage]);

  // ── Recording ──────────────────────────────────────────────────────────────
  const startListening = useCallback(async () => {
    if (isListening || phase === 'processing' || phase === 'speaking') return;

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream, { mimeType: RECORDER_MIME });
      recorderRef.current = recorder;

      recorder.ondataavailable = (e) => {
        if (e.data.size > 0 && wsRef.current?.readyState === WebSocket.OPEN) {
          wsRef.current.send(e.data); // Send binary audio chunk
        }
      };

      recorder.start(250); // 250ms chunks
      setIsListening(true);
      setVadActive(true);
      setPhase('listening');
      setStatus('Listening...');
    } catch (err) {
      setError('Microphone access denied: ' + err.message);
    }
  }, [isListening, phase]);

  const stopListening = useCallback(() => {
    if (!isListening || !recorderRef.current) return;

    recorderRef.current.stop();
    recorderRef.current.stream?.getTracks().forEach(t => t.stop());
    recorderRef.current = null;
    setIsListening(false);
    setVadActive(false);

    // Signal end of audio to server
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'audio_end', mimeType: RECORDER_MIME }));
    }
    setStatus('Processing...');
    setPhase('processing');
  }, [isListening]);

  // ── Text fallback ──────────────────────────────────────────────────────────
  const sendText = useCallback((text) => {
    if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return;
    addTranscript('user', text);
    wsRef.current.send(JSON.stringify({ type: 'text_input', text }));
    setPhase('processing');
    setStatus('Processing...');
  }, []);

  // ── End Call ───────────────────────────────────────────────────────────────
  const endCall = useCallback(() => {
    if (synthRef.current.speaking) synthRef.current.cancel();
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'stop' }));
    }
    setStatus('Ending call...');
  }, []);

  // ── Disconnect ─────────────────────────────────────────────────────────────
  const disconnect = useCallback(() => {
    wsRef.current?.close();
    wsRef.current = null;
    setPhase('idle');
    setSessionId(null);
  }, []);

  useEffect(() => {
    return () => {
      wsRef.current?.close();
      if (synthRef.current.speaking) synthRef.current.cancel();
    };
  }, []);

  return {
    phase, sessionId, transcript, status, escalated, sentiment,
    category, modelUsed, summary, qualityScore, isListening,
    vadActive, turnCount, error,
    connect, startListening, stopListening, sendText, endCall, disconnect,
  };
}
