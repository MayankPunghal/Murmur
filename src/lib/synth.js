// Chapter plans (text -> segments -> cache keys), on-demand segment audio, and offline rendering.
import * as db from './db.js';
import { buildSegments, segSig } from './text.js';
import { settings, dictVersion } from './settings.js';
import { getBook, getParas, includedChapters, firstIncluded } from './library.js';
import { log } from './log.js';
import { synth, synthCpu, pickLane, cpuLaneSize, loadEngine, PRIO, engineState, isMock, cancelTag, probe, stats as engStats } from './tts/engine.js';
import { SR, toInt16, fromInt16 } from './audio.js';
import { createStore } from './store.js';
import { hash } from './util.js';

const norm = (s) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

// ---- learned seconds-per-character (for duration estimates before audio exists)
const LKEY = 'murmur.learn.v1';
let learn = (() => { try { return JSON.parse(localStorage.getItem(LKEY)) || { c: 1400, s: 100 }; } catch { return { c: 1400, s: 100 }; } })();
export const secPerChar = () => learn.s / learn.c;
function learnFrom(chars, secs) {
  learn.c += chars; learn.s += secs;
  if (learn.c > 400000) { learn.c *= 0.5; learn.s *= 0.5; }
  if (Math.random() < 0.05) try { localStorage.setItem(LKEY, JSON.stringify(learn)); } catch {}
}

export function voiceFor(seg, s = settings.get()) { return seg.dial && s.dialogue ? s.dialogueVoice : s.voice; }
const qualityTag = (s) => (s.engine === 'mock' ? 'mock' : s.quality);

const planCache = new Map();
export function invalidatePlans(bookId) { for (const k of [...planCache.keys()]) if (!bookId || k.startsWith(bookId + ':')) planCache.delete(k); }

/**
 * A plan is everything needed to play one chapter: segments, stable cache keys,
 * and which of them already exist as audio.
 */
export async function getPlan(bookId, ch) {
  const s = settings.get();
  const book = getBook(bookId);
  const c = book.chapters[ch];
  const sigKey = `${bookId}:${ch}:${hash([s.voice, s.dialogue && s.dialogueVoice, s.dialogue, s.pace, qualityTag(s), s.announceChapters, s.announceTitle, dictVersion(s), c.include].join('|'))}`;
  let p = planCache.get(sigKey);
  if (p) return p;
  const paras = await getParas(bookId, ch);
  const first = paras.find((x) => x.t);
  const heads = [];
  const isFirst = ch === firstIncluded(book);
  if (isFirst && s.announceTitle) heads.push(book.author ? `${book.title}. By ${book.author}.` : `${book.title}.`);
  const titleDup = first?.h && (norm(first.t) === norm(c.title) || norm(c.title).includes(norm(first.t)) || norm(first.t).includes(norm(c.title)));
  if (s.announceChapters && c.title && !titleDup && c.kind === 'body' && !/^Section \d+$/.test(c.title)) heads.push(c.title);
  const segs = buildSegments(paras, { dict: s.dict, dialogueVoice: s.dialogue, announceTitle: heads });
  const sigs = segs.map((g) => segSig(g, voiceFor(g, s), s.pace, qualityTag(s), dictVersion(s)));
  const keys = segs.map((_, i) => `${bookId}:${ch}:${i}:${sigs[i]}`);
  const durs = new Float64Array(segs.length).fill(NaN);
  const meta = await db.chapterAudioMeta(bookId, ch);
  let have = 0;
  keys.forEach((k, i) => { const m = meta.get(k); if (m) { durs[i] = m.d; have++; } });
  p = { bookId, ch, segs, sigs, keys, durs, have, paras, title: c.title, key: sigKey, heads };
  planCache.set(sigKey, p);
  if (planCache.size > 12) planCache.delete(planCache.keys().next().value);
  return p;
}

// ---- segment audio
const raw = new Map(); // key -> Float32Array (LRU)
const inflight = new Map();
function remember(key, pcm) { raw.delete(key); raw.set(key, pcm); if (raw.size > 28) raw.delete(raw.keys().next().value); }

async function engineReady() {
  const s = settings.get();
  if (isMock()) return loadEngine(s);
  if (engineState.get().status === 'ready') return;
  await loadEngine(s);
}

/** Ensure segment i exists in storage; returns Float32 PCM (unshaped). */
export function ensureSeg(plan, i, prio = PRIO.SOON, tag = '') {
  const key = plan.keys[i];
  if (raw.has(key)) { const v = raw.get(key); remember(key, v); return Promise.resolve(v); }
  if (inflight.has(key)) { return inflight.get(key); }
  const job = (async () => {
    const stored = !Number.isNaN(plan.durs[i]) ? await db.getAudio(key) : null;
    if (stored) { const pcm = fromInt16(new Int16Array(stored)); remember(key, pcm); return pcm; }
    const s = settings.get();
    const seg = plan.segs[i];
    const lane = pickLane();
    if (lane === 'gpu') await engineReady();
    const opts = { voice: voiceFor(seg, s), pace: s.pace * (seg.head ? 0.96 : 1), prio, tag };
    const pcm = lane === 'cpu' ? await synthCpu(seg.say, opts) : await synth(seg.say, opts);
    const d = pcm.length / SR;
    await db.putAudio(key, toInt16(pcm).buffer, d);
    if (Number.isNaN(plan.durs[i])) plan.have++;
    plan.durs[i] = d;
    learnFrom(seg.say.length, d);
    remember(key, pcm);
    return pcm;
  })().finally(() => inflight.delete(key));
  inflight.set(key, job);
  return job;
}
export const isRendered = (plan, i) => !Number.isNaN(plan.durs[i]);

// ---- offline rendering
export const renderState = createStore({ byBook: {} });
const jobs = new Map(); // bookId -> {cancel:boolean, chapters:[], tag}
const setJob = (id, patch) => renderState.set((st) => ({ byBook: { ...st.byBook, [id]: { ...(st.byBook[id] || {}), ...patch } } }));

export async function chapterStatus(bookId, ch) {
  const plan = await getPlan(bookId, ch);
  let sec = 0, bytes = 0;
  for (let i = 0; i < plan.segs.length; i++) if (!Number.isNaN(plan.durs[i])) sec += plan.durs[i];
  return { done: plan.have, total: plan.segs.length, sec, complete: plan.have >= plan.segs.length && plan.segs.length > 0 };
}

const plan_dur = (p, i) => (Number.isNaN(p.durs[i]) ? 0 : p.durs[i]);
export function renderBook(bookId, chapters = null, { fromSeg = 0 } = {}) {
  if (jobs.has(bookId)) return Promise.resolve();
  const tag = 'render:' + bookId;
  const job = { cancel: false, tag };
  jobs.set(bookId, job);
  return (async () => {
    const book = getBook(bookId);
    const list = chapters || includedChapters(book);
    let doneSegs = 0, totalSegs = 0;
    const plans = [];
    setJob(bookId, { running: true, phase: 'planning', chDone: 0, chTotal: list.length, segDone: 0, segTotal: 0, error: null, startedAt: Date.now() });
    for (const [k, ch] of list.entries()) { const p = await getPlan(bookId, ch); plans.push(p); totalSegs += Math.max(0, p.segs.length - p.have - (k === 0 ? Math.min(fromSeg, p.segs.length) : 0)); }
    setJob(bookId, { segTotal: totalSegs, phase: 'rendering' });
    log('render', 'start', { book: book?.title, chapters: list.length, segs: totalSegs, fromSeg });
    const t0 = Date.now();
    const estOf = (sg) => sg.say.length * secPerChar();
    let estLeft = 0; plans.forEach((p, k) => p.segs.forEach((sg, i) => { if (!isRendered(p, i) && !(k === 0 && i < fromSeg)) estLeft += estOf(sg); }));
    const estTotal = estLeft; let audioDone = 0;
    const g0 = { ...engStats };
    const running = new Set();
    const report = (k) => {
      if (doneSegs % 25 === 0) { const el = (Date.now() - t0) / 1000; log('render', 'progress', { done: doneSegs, of: totalSegs, ch: list[k], lane: pickLane(), overall: +(audioDone / el).toFixed(2), genRtf: +(engineState.get().rtf || 0).toFixed(2), wallSec: Math.round(el), engineGenSec: Math.round((engStats.genMs - g0.genMs) / 1000), restSec: Math.round((engStats.restMs - g0.restMs) / 1000) }); }
      if (doneSegs % 3 === 0 || doneSegs === totalSegs) {
        const el = (Date.now() - t0) / 1000;
        const overall = el > 0 ? audioDone / el : 0;
        setJob(bookId, { segDone: doneSegs, overall, eta: overall > 0 ? Math.max(0, estLeft) / overall : 0, ch: list[k] });
      }
    };
    try {
      for (let k = 0; k < plans.length && !job.cancel; k++) {
        const p = plans[k];
        for (let i = k === 0 ? fromSeg : 0; i < p.segs.length && !job.cancel; i++) {
          if (isRendered(p, i)) continue;
          // never compete with playback: wait while the voice is speaking (the player prepares what it needs itself)
          while (probe.playing() && !job.cancel) await new Promise((r) => setTimeout(r, 500));
          if (job.cancel) break;
          const width = pickLane() === 'cpu' ? cpuLaneSize() : 1;
          const ii = i;
          const pr = ensureSeg(p, ii, PRIO.BACKGROUND, tag).then(() => { doneSegs++; audioDone += plan_dur(p, ii); estLeft -= estOf(p.segs[ii]); report(k); });
          running.add(pr); pr.then(() => running.delete(pr), () => running.delete(pr));
          if (running.size >= width) await Promise.race([...running]);
        }
        await Promise.all([...running]);
        setJob(bookId, { chDone: k + 1 });
      }
      await measureChapters(bookId);
      setJob(bookId, { running: false, phase: job.cancel ? 'paused' : 'done', segDone: doneSegs });
      log('render', job.cancel ? 'paused' : 'done', { done: doneSegs });
    } catch (e) {
      setJob(bookId, { running: false, phase: 'error', error: e.message === 'cancelled' ? null : e.message });
      log('render', 'error', e.message);
    } finally { jobs.delete(bookId); }
  })();
}
export function cancelRender(bookId) { const j = jobs.get(bookId); if (j) { j.cancel = true; cancelTag(j.tag); } }
export const isRendering = (bookId) => jobs.has(bookId);

/** Keep the next chapters rendered while listening. */
export function renderAhead(bookId, ch, mode = settings.get().renderAhead, fromSeg = 0) {
  if (mode === 'off' || jobs.has(bookId)) return;
  const book = getBook(bookId);
  const inc = includedChapters(book);
  const idx = inc.indexOf(ch);
  const list = mode === 'book' ? inc.slice(Math.max(0, idx)) : inc.slice(Math.max(0, idx), idx + 3);
  if (list.length) renderBook(bookId, list, { fromSeg });
}

export async function exportChapterWav(bookId, ch) {
  const { wavBlob } = await import('./audio.js');
  const plan = await getPlan(bookId, ch);
  const s = settings.get();
  const chunks = [];
  const gap = (g) => new Int16Array(Math.round(SR * (g === 'p' ? s.pauses.paragraph : g === 'h' ? s.pauses.heading : s.pauses.sentence)));
  for (let i = 0; i < plan.segs.length; i++) {
    const pcm = await ensureSeg(plan, i, PRIO.SOON);
    chunks.push(toInt16(pcm), gap(plan.segs[i].gap));
  }
  return wavBlob(chunks);
}

/** Record real chapter durations once a chapter is fully rendered (improves book-level time estimates). */
export async function measureChapters(bookId) {
  const { patchBook } = await import('./library.js');
  const b = getBook(bookId);
  if (!b) return;
  let changed = false;
  const chapters = b.chapters.slice();
  for (const ch of includedChapters(b)) {
    const p = await getPlan(bookId, ch);
    if (p.segs.length && p.have >= p.segs.length) {
      let sec = 0; for (let i = 0; i < p.segs.length; i++) sec += p.durs[i] + (p.segs[i].gap === 'p' ? 0.75 : p.segs[i].gap === 'h' ? 1.1 : 0.28) * 1;
      if (Math.abs((chapters[ch].sec || 0) - sec) > 0.5) { chapters[ch] = { ...chapters[ch], sec }; changed = true; }
    }
  }
  if (changed) await patchBook(bookId, { chapters });
}

/** Speak a short sample with a voice (used by the voice picker). */
let previewCtx, previewSrc;
export async function previewVoice(voice, text = 'It was a bright cold day in April, and the clocks were striking thirteen.', onStatus = () => {}) {
  const { synth: syn, PRIO: P } = await import('./tts/engine.js');
  const { hasVoice, downloadVoiceWithProgress } = await import('./voicepack.js');
  const s = settings.get();
  if (!isMock() && engineState.get().status !== 'ready') {
    const off = engineState.subscribe((e) => onStatus({ label: e.message || 'Starting voice engine…', pct: e.progress || 0 }));
    try { await engineReady(); } finally { off?.(); }
  }
  if (!isMock() && !(await hasVoice(voice))) {
    onStatus({ label: 'Downloading voice…', pct: 0 });
    await downloadVoiceWithProgress(voice, (pct) => onStatus({ label: 'Downloading voice…', pct }));
  }
  // generation time is predictable from the measured speed, so show an estimate that fills as it runs
  const audioSec = text.length / 15, rtf = Math.max(0.5, engineState.get().rtf || 1.5), est = (audioSec / rtf) * 1000 + 600, t0 = Date.now();
  const tick = setInterval(() => onStatus({ label: 'Generating…', pct: Math.min(0.95, (Date.now() - t0) / est) }), 120);
  onStatus({ label: 'Generating…', pct: 0 });
  let pcm;
  try { pcm = await syn(text, { voice, pace: s.pace, prio: P.NOW, tag: 'preview' }); } finally { clearInterval(tick); }
  onStatus({ label: 'Playing', pct: 1 });
  previewCtx ||= new AudioContext({ sampleRate: SR });
  await previewCtx.resume();
  try { previewSrc?.stop(); } catch {}
  const b = previewCtx.createBuffer(1, pcm.length, SR); b.copyToChannel(pcm, 0);
  previewSrc = previewCtx.createBufferSource(); previewSrc.buffer = b; previewSrc.connect(previewCtx.destination); previewSrc.start();
  return new Promise((r) => { previewSrc.onended = r; });
}
export function stopPreview() { try { previewSrc?.stop(); } catch {} }
