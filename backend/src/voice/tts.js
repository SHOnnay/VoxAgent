// tts.js — Text-to-Speech via Fireworks AI
// Primary: Fireworks AI TTS endpoint (when available)
// Fallback: Returns SSML-formatted text for browser Web Speech API
// Note: Fireworks TTS endpoint is in preview — we handle graceful degradation

const FIREWORKS_TTS_URL = 'https://api.fireworks.ai/inference/v1/audio/speech';

/**
 * Convert text to speech audio buffer using Fireworks AI
 * @param {string} text - Text to synthesize
 * @param {object} options
 * @param {string} options.voice - Voice ID (alloy|echo|fable|onyx|nova|shimmer)
 * @param {number} options.speed - Speech speed 0.5-2.0 (default 1.0)
 * @param {string} options.language - Language hint for multilingual voices
 * @returns {Promise<{audio: Buffer|null, format: string, fallback: boolean}>}
 */
async function synthesizeSpeech(text, options = {}) {
  const { voice = 'nova', speed = 1.0 } = options;

  // Sanitize text — remove escalation markers, trim
  const cleanText = text
    .replace(/ESCALATE:\s*[^\n]+\n?/g, '')
    .replace(/[*_`#]/g, '') // strip markdown
    .trim()
    .substring(0, 4096); // TTS max

  if (!cleanText) return { audio: null, format: 'mp3', fallback: true };

  try {
    const response = await fetch(FIREWORKS_TTS_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${process.env.FIREWORKS_API_KEY}`,
      },
      body: JSON.stringify({
        model: 'accounts/fireworks/models/f5-tts',
        input: cleanText,
        voice,
        speed,
        response_format: 'mp3',
      }),
    });

    if (!response.ok) {
      // TTS endpoint not available — return fallback signal
      return { audio: null, text: cleanText, format: 'fallback', fallback: true };
    }

    const arrayBuffer = await response.arrayBuffer();
    return {
      audio: Buffer.from(arrayBuffer),
      format: 'mp3',
      fallback: false,
    };
  } catch {
    // Network error or TTS not available — signal browser TTS fallback
    return { audio: null, text: cleanText, format: 'fallback', fallback: true };
  }
}

/**
 * Select appropriate voice based on language and gender preference
 */
function selectVoice(language = 'en', gender = 'neutral') {
  // Voice map: language → preferred voices
  const voiceMap = {
    en: gender === 'male' ? 'onyx' : 'nova',
    bn: 'nova',   // Bengali — use neutral voice, browser TTS likely needed
    ar: 'nova',   // Arabic
    fr: 'fable',
    es: 'shimmer',
    de: 'echo',
    hi: 'nova',   // Hindi
    default: 'nova',
  };
  return voiceMap[language] || voiceMap.default;
}

module.exports = { synthesizeSpeech, selectVoice };
