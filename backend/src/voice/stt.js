// stt.js — Speech-to-Text via Fireworks AI (Whisper Large v3)
// Fireworks hosts whisper-v3 on AMD hardware

const FIREWORKS_AUDIO_URL = 'https://api.fireworks.ai/inference/v1/audio/transcriptions';
const WHISPER_MODEL = 'whisper-v3';

/**
 * Transcribe audio buffer to text using Fireworks AI Whisper
 * @param {Buffer} audioBuffer - Raw audio bytes (webm/wav/mp3/ogg)
 * @param {string} mimeType - Audio MIME type (e.g. 'audio/webm')
 * @param {string} language - BCP-47 language code (e.g. 'en', 'bn', 'ar') — null for auto-detect
 * @returns {Promise<{text: string, language: string, duration: number}>}
 */
async function transcribeAudio(audioBuffer, mimeType = 'audio/webm', language = null) {
  const form = new FormData();

  // Convert buffer to Blob for FormData
  const blob = new Blob([audioBuffer], { type: mimeType });
  const ext = mimeType.includes('webm') ? 'webm' : mimeType.includes('mp3') ? 'mp3' : mimeType.includes('ogg') ? 'ogg' : 'wav';
  form.append('file', blob, `audio.${ext}`);
  form.append('model', WHISPER_MODEL);
  form.append('response_format', 'json');
  if (language) form.append('language', language);

  const response = await fetch(FIREWORKS_AUDIO_URL, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${process.env.FIREWORKS_API_KEY}`,
    },
    body: form,
  });

  if (!response.ok) {
    const err = await response.text();
    throw new Error(`Fireworks STT error ${response.status}: ${err}`);
  }

  const data = await response.json();
  return {
    text: (data.text || '').trim(),
    language: data.language || language || 'en',
    duration: data.duration || 0,
  };
}

/**
 * Validate audio buffer is non-empty and meets minimum size (prevents billing empty clips)
 */
function isValidAudioBuffer(buffer) {
  return Buffer.isBuffer(buffer) && buffer.length > 1000; // >1KB = actual audio
}

module.exports = { transcribeAudio, isValidAudioBuffer };
