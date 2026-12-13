import { createStore } from './store.js';

export const VOICES = {
  af_heart: ['Heart', 'US', 'F', 'A', 'Warm, expressive, the best all-rounder'],
  af_bella: ['Bella', 'US', 'F', 'A-', 'Rich and cinematic'],
  af_nicole: ['Nicole', 'US', 'F', 'B-', 'Soft, ASMR-like, intimate'],
  af_aoede: ['Aoede', 'US', 'F', 'C+', 'Smooth and melodic'],
  af_kore: ['Kore', 'US', 'F', 'C+', 'Clear and bright'],
  af_sarah: ['Sarah', 'US', 'F', 'C+', 'Friendly and natural'],
  af_alloy: ['Alloy', 'US', 'F', 'C', 'Neutral and steady'],
  af_nova: ['Nova', 'US', 'F', 'C', 'Crisp, modern'],
  af_sky: ['Sky', 'US', 'F', 'C-', 'Light and airy'],
  af_jessica: ['Jessica', 'US', 'F', 'D', 'Casual'],
  af_river: ['River', 'US', 'F', 'D', 'Calm'],
  am_michael: ['Michael', 'US', 'M', 'C+', 'Grounded, classic narrator'],
  am_fenrir: ['Fenrir', 'US', 'M', 'C+', 'Deep and dramatic'],
  am_puck: ['Puck', 'US', 'M', 'C+', 'Lively, playful'],
  am_echo: ['Echo', 'US', 'M', 'D', 'Resonant'],
  am_eric: ['Eric', 'US', 'M', 'D', 'Even-toned'],
  am_liam: ['Liam', 'US', 'M', 'D', 'Young, friendly'],
  am_onyx: ['Onyx', 'US', 'M', 'D', 'Low and smooth'],
  am_adam: ['Adam', 'US', 'M', 'F+', 'Plain'],
  am_santa: ['Santa', 'US', 'M', 'D-', 'Jolly (novelty)'],
  bf_emma: ['Emma', 'UK', 'F', 'B-', 'Polished British narrator'],
  bf_isabella: ['Isabella', 'UK', 'F', 'C', 'Elegant British'],
  bf_alice: ['Alice', 'UK', 'F', 'D', 'Bright British'],
  bf_lily: ['Lily', 'UK', 'F', 'D', 'Gentle British'],
  bm_george: ['George', 'UK', 'M', 'C', 'Classic British audiobook voice'],
  bm_fable: ['Fable', 'UK', 'M', 'C', 'Storyteller'],
  bm_lewis: ['Lewis', 'UK', 'M', 'D+', 'Measured British'],
  bm_daniel: ['Daniel', 'UK', 'M', 'D', 'Warm British'],
};

export const PRESETS = {
  narrator: { label: 'Narrator', blurb: 'Balanced audiobook delivery', pace: 1.0, pauses: { sentence: 0.28, paragraph: 0.75, heading: 1.1, chapter: 2.0 }, warmth: 1, presence: 1, pitch: 0 },
  calm: { label: 'Calm', blurb: 'Slower, softer, longer pauses', pace: 0.9, pauses: { sentence: 0.4, paragraph: 1.0, heading: 1.4, chapter: 2.6 }, warmth: 3, presence: -1, pitch: -1 },
  brisk: { label: 'Brisk', blurb: 'Tight and energetic', pace: 1.12, pauses: { sentence: 0.16, paragraph: 0.45, heading: 0.8, chapter: 1.4 }, warmth: 0, presence: 2, pitch: 0 },
  dramatic: { label: 'Dramatic', blurb: 'Weighty beats, deeper tone', pace: 0.95, pauses: { sentence: 0.34, paragraph: 0.95, heading: 1.3, chapter: 2.4 }, warmth: 2, presence: 1, pitch: -2 },
  deep: { label: 'Deep narrator', blurb: 'Low, slow and weighty', voice: 'bm_george', pace: 0.88, pauses: { sentence: 0.4, paragraph: 1.0, heading: 1.4, chapter: 2.6 }, warmth: 4, presence: 0, pitch: -3 },
  study: { label: 'Study', blurb: 'Crisp and clear, no drama', pace: 1.0, pauses: { sentence: 0.3, paragraph: 0.6, heading: 0.9, chapter: 1.5 }, warmth: -1, presence: 3, pitch: 0 },
};

export const DEFAULTS = {
  engine: 'kokoro',          // 'kokoro' | 'system' | 'mock'
  quality: 'q8',             // q8 (92MB) | fp16 | fp32
  device: 'webgpu',          // webgpu (falls back to wasm if unsupported) | wasm
  gpuLoad: 'balanced',       // low | balanced | full: how much of the time background rendering may keep the GPU busy
  voice: 'af_heart',
  dialogue: false, dialogueVoice: 'am_michael',
  preset: 'narrator',
  pace: 1.0,                 // synthesis pace (baked into cached audio)
  speed: 1.0,                // playback speed (WSOLA, instant)
  pitch: 0,                  // semitones
  warmth: 1, presence: 1,    // EQ dB
  pauses: { sentence: 0.28, paragraph: 0.75, heading: 1.1, chapter: 2.0 },
  announceTitle: true, announceChapters: true,
  renderAhead: 'chapters',   // off | chapters | book
  reader: { theme: 'dark', font: 'serif', size: 20, lh: 1.7, margin: 24, layout: 'paged', justify: false },
  skipFront: true, skipBack: true,
  dict: [],                  // [{from,to,cs,whole}]
  skipSeconds: [15, 30],
  sleepDefault: 30,
  haptics: true,
};
const KEY = 'murmur.settings.v1';
function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || '{}');
    // one-time migration: earlier versions saved the old CPU default, so move existing users to the GPU default
    if (saved.device === 'wasm' && !localStorage.getItem('murmur.gpuDefault')) saved.device = 'webgpu';
    localStorage.setItem('murmur.gpuDefault', '1');
    // a strong presence boost (3 kHz) is what makes speech sound thin and harsh: pull old values back once
    // half-precision maths on the phone GPU can make the voice noisy and metallic: use full precision (re-renders with new audio)
    if (!localStorage.getItem('murmur.fp32')) { if (saved.quality === 'fp16') saved.quality = 'fp32'; localStorage.setItem('murmur.fp32', '1'); }
    if (!localStorage.getItem('murmur.eqSoft')) { if (saved.presence > 2) saved.presence = 1; localStorage.setItem('murmur.eqSoft', '1'); }
    return { ...DEFAULTS, ...saved };
  } catch { return { ...DEFAULTS }; }
}
export const settings = createStore(load());
settings.subscribe((s) => { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch {} });
export const setSetting = (patch) => settings.set(patch);
export function applyPreset(id) {
  const p = PRESETS[id];
  if (p) settings.set({ preset: id, ...(p.voice ? { voice: p.voice } : {}), pace: p.pace, pauses: { ...p.pauses }, warmth: p.warmth, presence: p.presence, pitch: p.pitch });
}
/** Settings that change the *cached* audio (everything else applies instantly). */
export const renderSig = (s = settings.get()) => `${s.engine}|${s.quality}|${s.voice}|${s.dialogue ? s.dialogueVoice : '-'}|${s.pace}`;
export const dictVersion = (s = settings.get()) => (s.dict || []).map((d) => `${d.from}>${d.to}`).join(';');
