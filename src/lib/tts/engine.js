// Main-thread TTS manager: one synthesis in flight, priority queue, cancellation, speed telemetry.
import { createStore } from '../store.js';
import { SR, trimSilence, normalize } from '../audio.js';
import { log } from '../log.js';

export const PRIO = { NOW: 0, SOON: 1, BACKGROUND: 2 };
export const engineState = createStore({ status: 'idle', progress: 0, device: null, dtype: null, message: '', rtf: 0, threads: 0, isolated: false, fellBack: '' });

let worker = null, loadPromise = null, loadedKey = '';
let seq = 0;
const pending = new Map();   // id -> {resolve,reject,tag,startedAt,chars}
const queue = [];            // [{prio, seq, job}]
let busy = false;
let mockMode = false;
// Rest between sentences only while the phone is in use: a recent touch, or a screen that is drawing slowly.
// When nobody is touching it (or the screen is off) rendering runs flat out.
let lastInput = 0, frameMs = 16, lastFrame = 0;
for (const ev of ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart']) addEventListener(ev, () => { lastInput = performance.now(); }, { passive: true, capture: true });
const tickFrame = (t) => { if (lastFrame) frameMs = frameMs * 0.9 + Math.min(200, t - lastFrame) * 0.1; lastFrame = t; requestAnimationFrame(tickFrame); };
requestAnimationFrame(tickFrame);
document.addEventListener('visibilitychange', () => { lastFrame = 0; });
const uiBusy = () => document.visibilityState === 'visible';
const restScale = () => (frameMs > 28 ? 2 : 1);
export const stats = { genMs: 0, restMs: 0, jobs: 0 };
let sinceStart = 0, lastRestart = 0, coolTimer = null, coolUntil = 0, lastSettings = null, restarts = 0;
// Share of wall time background synthesis may keep the GPU/CPU busy: leaves gaps so the screen stays smooth.
const REST = { low: 3.0, balanced: 1.5, full: 0 };
/** The player tells the engine whether audio is playing and how many seconds are already scheduled, so it can back off when there is plenty. */
export const probe = { playing: () => false, ahead: () => 0 };
export const setGpuLoad = (v) => { restFactor = REST[v] ?? REST.balanced; };
let restFactor = REST.balanced;

export const isMock = () => mockMode || new URLSearchParams(location.search).get('engine') === 'mock';

function mockSynth(text, speed) {
  const words = (text.match(/\S+/g) || []).length;
  const dur = Math.max(0.4, (words * 0.34) / speed);
  const n = Math.floor(dur * SR), x = new Float32Array(n);
  let ph = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SR, syl = Math.max(0, Math.sin(2 * Math.PI * 3.6 * t)) ** 0.7;
    const f = 130 + 25 * Math.sin(2 * Math.PI * 0.7 * t);
    ph += (2 * Math.PI * f) / SR;
    const env = Math.min(1, t * 40) * Math.min(1, (dur - t) * 40);
    x[i] = 0.35 * env * syl * (Math.sin(ph) + 0.5 * Math.sin(2 * ph) + 0.25 * Math.sin(3 * ph)) / 1.6;
  }
  return x;
}

export async function loadEngine(s) {
  lastSettings = s;
  setGpuLoad(s.gpuLoad);
  const key = `${s.engine}|${s.device}|${s.quality}`;
  if (isMock()) { mockMode = true; engineState.set({ status: 'ready', progress: 1, device: 'mock', dtype: 'mock', message: 'Demo voice (no model)' }); return; }
  if (s.engine !== 'kokoro') return;
  if (loadPromise && loadedKey === key) return loadPromise;
  if (worker) { worker.terminate(); worker = null; }
  loadedKey = key;
  log('engine', 'loading', { device: s.device, quality: s.quality });
  engineState.set({ status: 'loading', progress: 0, message: 'Preparing voice engine…', fellBack: '' });
  const base = new URL('ort/', document.baseURI).href;
  worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
  loadPromise = new Promise((resolve, reject) => {
    worker.onmessage = (ev) => {
      const m = ev.data;
      if (m.t === 'progress') {
        if (m.total) engineState.set({ progress: m.loaded / m.total, message: m.loaded >= m.total ? 'Starting the voice engine…' : `Downloading voice model… ${Math.round((m.loaded / m.total) * 100)}%` });
      } else if (m.t === 'log') {
        log('worker', m.msg, m.d);
      } else if (m.t === 'ready') {
        log('engine', 'ready', { device: m.device, dtype: m.dtype, threads: m.threads, isolated: m.isolated, fellBack: m.fellBack || '' });
        restarts = 0; sinceStart = 0;
        engineState.set({ status: 'ready', progress: 1, device: m.device, dtype: m.dtype, message: '', threads: m.threads, isolated: m.isolated, fellBack: m.fellBack || '' });
        resolve(); pump();
      } else if (m.t === 'error') {
        log('engine', 'error', m.message);
        engineState.set({ status: 'error', message: m.message });
        loadPromise = null; reject(new Error(m.message));
      } else if (m.t === 'audio' || m.t === 'fail') {
        const p = pending.get(m.id); if (!p) return;
        clearTimeout(p.wd);
        pending.delete(m.id);
        busy = false;
        if (m.t === 'audio' && p.prio !== PRIO.NOW && restFactor && uiBusy() && !(probe.playing() && probe.ahead() < 6)) {
          // rest after background/prefetch work; an urgent request cancels the rest (see synth())
          const rest = Math.min(6000, (performance.now() - p.startedAt) * restFactor * restScale());
          coolUntil = performance.now() + rest; stats.restMs += rest;
        }
        if (m.t === 'audio') {
          const secs = m.pcm.length / m.sr, wall = (performance.now() - p.startedAt) / 1000;
          stats.genMs += wall * 1000; stats.jobs++;
          const r = secs / Math.max(0.001, wall), cur = engineState.get().rtf;
          engineState.set({ rtf: cur ? cur * 0.8 + r * 0.2 : r });
          if (wall > 12) gpuTroubleAt = performance.now();
          if (wall > 12) log('engine', 'slow sentence', { sec: +wall.toFixed(1), chars: p.text.length, audio: +secs.toFixed(1) });
          p.resolve(m.pcm);
          // The GPU backend hangs now and then on long runs; a fresh worker costs ~4 s (shaders are cached), a hang costs 25 s.
          if (++sinceStart >= 30 && !isMock() && lastSettings?.device === 'webgpu' && !probe.playing() && !queue.some((q) => q.prio === PRIO.NOW)) {
            log('engine', 'recycling the GPU worker', { jobs: sinceStart });
            if (worker) { worker.terminate(); worker = null; }
            loadPromise = null; loadedKey = ''; busy = false;
            engineState.set({ status: 'idle', message: '' });
            loadEngine(lastSettings).catch((e) => log('engine', 'recycle failed', e.message));
            return;
          }
        } else p.reject(new Error(m.message));
        pump();
      }
    };
    worker.onerror = (e) => { engineState.set({ status: 'error', message: e.message || 'Worker crashed' }); loadPromise = null; reject(e); };
    worker.postMessage({ t: 'init', ortBase: base, device: s.device, dtype: s.quality });
  });
  return loadPromise;
}

/** Restart a stuck engine and re-queue whatever it was working on. */
export function restartEngine() {
  if (!lastSettings || restarts >= 3 && performance.now() - (lastRestart || 0) < 600000) { log('engine', 'restart skipped', { restarts }); return; }
  restarts++; lastRestart = performance.now();
  const jobs = [...pending.values()]; pending.clear(); busy = false;
  jobs.forEach((j) => { clearTimeout(j.wd); queue.push({ prio: j.prio, seq: j.id, job: j }); });
  if (worker) { worker.terminate(); worker = null; }
  loadPromise = null; loadedKey = '';
  engineState.set({ status: 'idle', message: '' });
  loadEngine(lastSettings).catch((e) => log('engine', 'restart failed', e.message));
}

/** Retry the GPU after a fallback (or after changing the setting). */
export function retryGpu() {
  const s = lastSettings || {};
  log('engine', 'retrying GPU');
  if (worker) { worker.terminate(); worker = null; }
  loadPromise = null; loadedKey = '';
  engineState.set({ status: 'idle', message: '' });
  return loadEngine({ ...s, device: 'webgpu' });
}

/** Stop the voice engine and free its memory (used before deleting the model). */
export function unloadEngine() {
  cpuStop();
  if (worker) { worker.terminate(); worker = null; }
  loadPromise = null; loadedKey = '';
  for (const p of pending.values()) p.reject(new Error('Voice engine unloaded'));
  pending.clear(); busy = false;
  localStorage.removeItem('murmur.engine');
  engineState.set({ status: 'idle', progress: 0, message: '', rtf: 0 });
}

function pump() {
  if (busy) return;
  const rest = coolUntil - performance.now();
  if (rest > 0 && queue.length && !queue.some((q) => q.prio === PRIO.NOW)) {
    clearTimeout(coolTimer); coolTimer = setTimeout(pump, rest); return;
  }
  if (!isMock() && engineState.get().status !== 'ready') return;
  if (!queue.length) return;
  queue.sort((a, b) => a.prio - b.prio || a.seq - b.seq);
  const { job } = queue.shift();
  busy = true;
  job.startedAt = performance.now();
  if (isMock()) {
    setTimeout(() => {
      const pcm = mockSynth(job.text, job.speed);
      busy = false;
      const secs = pcm.length / SR, wall = (performance.now() - job.startedAt) / 1000;
      engineState.set({ rtf: Math.min(40, secs / Math.max(0.001, wall)) });
      job.resolve(pcm); pump();
    }, 25);
    return;
  }
  pending.set(job.id, job);
  clearTimeout(job.wd);
  job.wd = setTimeout(() => { gpuTroubleAt = performance.now(); log('engine', 'sentence took over 25 s, restarting the voice engine', { chars: job.text.length }); restartEngine(); }, 25000);
  worker.postMessage({ t: 'gen', id: job.id, text: job.text, voice: job.voice, speed: job.speed });
}

/** Returns Float32Array (trimmed + loudness-normalised, 24 kHz mono). */
export function synth(text, { voice, pace = 1, prio = PRIO.SOON, tag = '' } = {}) {
  return new Promise((resolve, reject) => {
    const id = ++seq;
    const job = { id, prio, text, voice, speed: Math.min(2, Math.max(0.5, pace)), tag, resolve: (pcm) => resolve(normalize(trimSilence(pcm, SR))), reject };
    queue.push({ prio, seq: id, job });
    if (prio === PRIO.NOW) { coolUntil = 0; clearTimeout(coolTimer); }
    pump();
  });
}
/** Promote or drop queued work. */
export function cancelTag(tag) {
  for (let i = queue.length - 1; i >= 0; i--) if (queue[i].job.tag === tag) { queue[i].job.reject(new Error('cancelled')); queue.splice(i, 1); }
}
export function bump(tag, prio) { queue.forEach((q) => { if (q.job.tag === tag) q.prio = prio; }); }
export const queueLength = () => queue.length + (busy ? 1 : 0);

// ---- CPU lane: several single-thread WASM workers in parallel.
// The GPU is only reliable while Murmur is on screen; Android starves it (sentences take a minute, startup ten) once the app is in the
// background or the phone is hot. Sentences are independent, so a few CPU workers working side by side keep going regardless.
let gpuTroubleAt = -1e9;
export const gpuTrouble = () => performance.now() - gpuTroubleAt < 600000;
/** Which lane should the next sentence use? */
export function pickLane() {
  if (isMock()) return 'gpu';
  const s = lastSettings || {};
  if (s.engine !== 'kokoro') return 'gpu';
  if (s.device === 'wasm') return 'cpu';
  return 'gpu';   // measured on the phone: the CPU pool was ~10x slower than the GPU, so it is only used when chosen in Settings
}
export const cpuLaneSize = () => Math.max(1, Math.min(3, Math.floor(((navigator.hardwareConcurrency || 4) - 2) / 2)));
const cpu = { slots: [], queue: [], idle: null };
function cpuSlot() {
  const sl = { worker: null, ready: null, job: null };
  const base = new URL('ort/', document.baseURI).href;
  sl.worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
  sl.ready = new Promise((resolve, reject) => {
    sl.worker.onmessage = (ev) => {
      const m = ev.data;
      if (m.t === 'ready') { log('cpu', 'worker ready', { threads: m.threads }); resolve(); cpuPump(); }
      else if (m.t === 'error') { log('cpu', 'worker failed', m.message); reject(new Error(m.message)); }
      else if (m.t === 'audio' || m.t === 'fail') {
        const j = sl.job; sl.job = null; if (!j) return;
        clearTimeout(j.wd);
        if (m.t === 'audio') {
          const secs = m.pcm.length / m.sr, wall = (performance.now() - j.t0) / 1000;
          stats.genMs += wall * 1000; stats.jobs++;
          if (wall > 25) log('cpu', 'slow sentence', { sec: +wall.toFixed(1), chars: j.text.length });
          j.resolve(m.pcm);
        } else j.reject(new Error(m.message));
        cpuPump();
      }
    };
    sl.worker.onerror = (e) => reject(e);
  });
  sl.ready.catch(() => {});
  sl.worker.postMessage({ t: 'init', ortBase: base, device: 'wasm', dtype: 'q8', threads: 1 });
  return sl;
}
function cpuPump() {
  clearTimeout(cpu.idle); cpu.idle = setTimeout(cpuStop, 180000);
  while (cpu.queue.length) {
    const free = cpu.slots.find((x) => !x.job && x.isReady);
    if (!free) break;
    const j = cpu.queue.shift();
    free.job = j; j.t0 = performance.now();
    j.wd = setTimeout(() => { log('cpu', 'sentence took over 120 s, restarting a CPU worker'); const k = cpu.slots.indexOf(free); free.worker.terminate(); cpu.slots.splice(k, 1); const jb = free.job; free.job = null; cpu.queue.unshift(jb); cpuEnsure(); }, 120000);
    free.worker.postMessage({ t: 'gen', id: j.id, text: j.text, voice: j.voice, speed: j.speed });
  }
}
function cpuEnsure() {
  const n = cpuLaneSize();
  while (cpu.slots.length < n) { const sl = cpuSlot(); cpu.slots.push(sl); sl.ready.then(() => { sl.isReady = true; cpuPump(); }).catch(() => { const k = cpu.slots.indexOf(sl); if (k >= 0) cpu.slots.splice(k, 1); }); }
}
export function cpuStop() {
  clearTimeout(cpu.idle);
  cpu.slots.forEach((x) => x.worker.terminate()); cpu.slots = [];
  const q = cpu.queue.splice(0); q.forEach((j) => j.reject(new Error('cancelled')));
}
/** Same contract as synth(), but runs on the CPU pool. */
export function synthCpu(text, { voice, pace = 1 } = {}) {
  return new Promise((resolve, reject) => {
    cpu.queue.push({ id: ++seq, text, voice, speed: Math.min(2, Math.max(0.5, pace)), resolve: (pcm) => resolve(normalize(trimSilence(pcm, SR))), reject });
    cpuEnsure(); cpuPump();
  });
}
