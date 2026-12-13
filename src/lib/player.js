// The player. Treats a chapter as a *timeline of sentences* so seeking works like an audio file
// whether or not the audio has been rendered yet. Web Audio does gapless scheduling; the output is
// routed through a media element so lock-screen / background playback and MediaSession work.
import { createStore } from './store.js';
import { settings } from './settings.js';
import { getBook, patchBook, nextIncluded, firstIncluded, includedChapters, getParas, pageOf, generatedCover } from './library.js';
import { getPlan, ensureSeg, renderAhead, secPerChar, isRendered } from './synth.js';
import { log } from './log.js';
import { PRIO, engineState, probe as probeEngine } from './tts/engine.js';
import { shape } from './wsola.js';
import { SR } from './audio.js';
import * as db from './db.js';
import { clamp, sleep, buzz } from './util.js';

export const player = createStore({
  bookId: null, ch: 0, seg: 0, status: 'idle', pos: 0, dur: 0, bookPos: 0, bookDur: 0, chTitle: '', page: 1,
  sleep: null, error: null, ended: false, segText: '', updated: 0,
});

let harsh, ctx, master, bus, low, pres, soft, comp, audioEl, dest;
let book = null, plan = null;
let items = [];                 // scheduled buffers [{ch,seg,start,end,gapEnd,src}]
let scheduledEnd = 0, epoch = 0;
let cursor = { ch: 0, seg: 0, frac: 0 };
let wantPlay = false, pendingStop = null, tickTimer = null, lastSave = 0, lastPos = 0, listenedSec = 0, lastTickAt = 0;
let stopAtCh = null, sleepEnds = 0;
const LOOK = 18;                // seconds scheduled ahead
const shaped = new Map();
const plans = new Map();

const S = () => settings.get();
const gapScale = (sp) => 1 + (sp - 1) * 0.6;
const gapSec = (g) => { const s = S(); return ((g === 'p' ? s.pauses.paragraph : g === 'h' ? s.pauses.heading : s.pauses.sentence)) / gapScale(s.speed); };
const chapterGap = () => S().pauses.chapter / gapScale(S().speed);

// ---------- audio graph ----------
function initAudio() {
  if (ctx) return;
  try { ctx = new AudioContext({ sampleRate: SR, latencyHint: 'playback' }); } catch { ctx = new AudioContext(); }
  master = ctx.createGain();
  bus = ctx.createGain();
  low = ctx.createBiquadFilter(); low.type = 'lowshelf'; low.frequency.value = 180;
  pres = ctx.createBiquadFilter(); pres.type = 'peaking'; pres.frequency.value = 3200; pres.Q.value = 0.8;
  // a touch of top-end softening and a gentle cut in the harsh 2-5 kHz band: the voice model's output can sound thin and sibilant
  soft = ctx.createBiquadFilter(); soft.type = 'highshelf'; soft.frequency.value = 6500; soft.gain.value = -3;
  harsh = ctx.createBiquadFilter(); harsh.type = 'peaking'; harsh.frequency.value = 4200; harsh.Q.value = 1.1; harsh.gain.value = -1.5;
  comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -22; comp.knee.value = 18; comp.ratio.value = 2.2; comp.attack.value = 0.012; comp.release.value = 0.25;
  bus.connect(low); low.connect(pres); pres.connect(harsh); harsh.connect(soft); soft.connect(comp); comp.connect(master);
  audioEl = document.createElement('audio');
  audioEl.playsInline = true; audioEl.setAttribute('playsinline', ''); audioEl.style.display = 'none';
  document.body.appendChild(audioEl);
  if (ctx.createMediaStreamDestination) {
    dest = ctx.createMediaStreamDestination();
    master.connect(dest);
    audioEl.srcObject = dest.stream;
  } else master.connect(ctx.destination);
  applyEq();
  ctx.onstatechange = () => { if (ctx.state === 'interrupted' && wantPlay) pause(); };
}
export function applyEq() {
  if (!ctx) return;
  const s = S();
  low.gain.setTargetAtTime(s.warmth, ctx.currentTime, 0.05);
  pres.gain.setTargetAtTime(s.presence, ctx.currentTime, 0.05);
}

// ---------- timeline ----------
function estSec(plan, i) { return plan.segs[i].say.length * secPerChar(); }
export function timeline(p) {
  const s = S();
  const sig = `${p.have}|${s.speed}|${s.pauses.sentence}|${s.pauses.paragraph}|${s.pauses.heading}|${Math.round(secPerChar() * 1000)}`;
  if (p._tl && p._tl.sig === sig) return p._tl;
  const n = p.segs.length, starts = new Float64Array(n + 1);
  let t = 0;
  for (let i = 0; i < n; i++) {
    starts[i] = t;
    const d = Number.isNaN(p.durs[i]) ? estSec(p, i) : p.durs[i];
    t += d / s.speed + gapSec(p.segs[i].gap);
  }
  starts[n] = t;
  return (p._tl = { sig, starts, total: t });
}
function segAt(p, t) {
  const { starts } = timeline(p);
  let lo = 0, hi = p.segs.length - 1;
  while (lo < hi) { const m = (lo + hi + 1) >> 1; if (starts[m] <= t) lo = m; else hi = m - 1; }
  return lo;
}
const chapterSec = (b, ch) => { const c = b.chapters[ch]; return (c.sec ?? c.words * 5.9 * secPerChar()) / S().speed + chapterGap(); };

async function planFor(ch) { return getPlan(book.id, ch); }

// ---------- shaping ----------
function shapedBuffer(key, pcm) {
  const s = S();
  const k = `${key}|${s.speed}|${s.pitch}`;
  let b = shaped.get(k);
  if (!b) {
    const y = shape(pcm, { speed: s.speed, semitones: s.pitch, sr: SR });
    b = ctx.createBuffer(1, Math.max(1, y.length), SR);
    b.copyToChannel(y, 0);
    shaped.set(k, b);
    if (shaped.size > 24) shaped.delete(shaped.keys().next().value);
  }
  return b;
}

probeEngine.playing = () => wantPlay;
probeEngine.ahead = () => (ctx ? Math.max(0, scheduledEnd - ctx.currentTime) : 0);

// ---------- scheduler (WebAudio runner) ----------
async function pump(myEpoch) {
  try {
    while (myEpoch === epoch && wantPlay) {
      const now = ctx.currentTime;
      if (scheduledEnd - now > LOOK) { await sleep(120); continue; }
      const p = await planFor(cursor.ch);
      if (myEpoch !== epoch) return;
      if (cursor.seg >= p.segs.length) {
        const n = stopAtCh === cursor.ch ? -1 : nextIncluded(book, cursor.ch);
        if (n < 0) { pendingStop = { ended: stopAtCh !== cursor.ch, next: stopAtCh === cursor.ch ? nextIncluded(book, cursor.ch) : -1 }; return; }
        scheduledEnd = Math.max(scheduledEnd, now) + chapterGap();
        cursor = { ch: n, seg: 0, frac: 0 };
        continue;
      }
      const i = cursor.seg;
      if (scheduledEnd < now + 0.05) setStatus('buffering');
      const pcm = await ensureSeg(p, i, PRIO.NOW);
      if (myEpoch !== epoch) return;
      const buf = shapedBuffer(p.keys[i], pcm);
      const src = ctx.createBufferSource();
      src.buffer = buf; src.connect(bus);
      const off = clamp(cursor.frac * buf.duration, 0, Math.max(0, buf.duration - 0.05));
      const startAt = Math.max(ctx.currentTime + 0.04, scheduledEnd);
      src.start(startAt, off);
      const it = { ch: cursor.ch, seg: i, start: startAt - off, end: startAt + buf.duration - off, gapEnd: startAt + buf.duration - off + gapSec(p.segs[i].gap), src };
      items.push(it);
      scheduledEnd = it.gapEnd;
      cursor = { ch: cursor.ch, seg: i + 1, frac: 0 };
      if (wantPlay && player.get().status !== 'playing' && startAt - ctx.currentTime < 0.3) setStatus('playing');
    }
  } catch (e) {
    if (e?.message === 'cancelled' || myEpoch !== epoch) return;
    fail(e);
  }
}

function fail(e) {
  log('player', 'error', e?.message || e);
  console.error(e);
  wantPlay = false; stopSources();
  player.set({ status: 'paused', error: friendlyError(e) });
  ctx?.suspend?.();
}
function friendlyError(e) {
  const m = String(e?.message || e);
  if (/fetch|network|load failed|Failed to/i.test(m)) return 'The voice model could not be downloaded. Connect to the internet once to install it, or switch to a system voice in Settings.';
  return m;
}
function stopSources() { for (const it of items) { try { it.src.onended = null; it.src.stop(); it.src.disconnect(); } catch {} } items = []; scheduledEnd = 0; }
function setStatus(status) { if (player.get().status !== status) player.set({ status }); }

function currentItem() {
  if (!ctx) return null;
  const now = ctx.currentTime;
  let cur = null;
  for (const it of items) { if (it.start <= now + 0.001 || cur === null && it.start <= now + 0.05) cur = it; else break; }
  return cur;
}
/** Cursor equivalent to the audible position. */
function capturePosition() {
  if (!ctx || !items.length) return null;
  const it = currentItem();
  if (!it) return { ch: items[0].ch, seg: items[0].seg, frac: 0 };
  const now = ctx.currentTime, d = it.end - it.start;
  if (now >= it.end - 0.02) return { ch: it.ch, seg: it.seg + 1, frac: 0, sameCh: true };
  return { ch: it.ch, seg: it.seg, frac: clamp((now - it.start) / d, 0, 0.98) };
}

function restartPump() {
  stopSources();
  epoch++;
  pendingStop = null;
  if (wantPlay) { setStatus('buffering'); pump(epoch); }
}

// ---------- public controls ----------
export async function open(bookId, { ch, seg, frac, autoplay = false } = {}) {
  const b = getBook(bookId);
  if (!b) return;
  if (book?.id === bookId && plan && ch == null) { if (autoplay) play(); return; }
  if (wantPlay) { wantPlay = false; stopSources(); epoch++; }
  book = b;
  plans.clear(); shaped.clear();
  const prog = await db.get('progress', bookId);
  let c = ch ?? prog?.ch ?? firstIncluded(b);
  if (!b.chapters[c]?.include) c = firstIncluded(b);
  cursor = { ch: c, seg: seg ?? prog?.seg ?? 0, frac: frac ?? prog?.frac ?? 0 };
  player.set({ bookId, error: null, ended: false, status: 'paused', sleep: null });
  stopAtCh = null; sleepEnds = 0;
  await refreshDisplay(true);
  setupMediaSession();
  startTick();
  if (autoplay) play();
}

async function refreshDisplay(force = false) {
  if (!book) return;
  plan = await planFor(cursor.ch);
  if (cursor.seg >= plan.segs.length) cursor.seg = Math.max(0, plan.segs.length - 1);
  pushState(cursor.ch, cursor.seg, cursor.frac, force);
}
function pushState(ch, seg, frac, force) {
  const p = plan && plan.ch === ch ? plan : null;
  if (!p) return;
  const tl = timeline(p);
  const segObj = p.segs[seg];
  let pos = tl.starts[seg] + (Number.isNaN(p.durs[seg]) ? 0 : (p.durs[seg] / S().speed) * frac);
  pos = clamp(pos, 0, tl.total);
  // book-level
  let before = 0;
  for (const i of includedChapters(book)) { if (i >= ch) break; before += chapterSec(book, i); }
  let bookDur = before;
  for (const i of includedChapters(book)) if (i >= ch) bookDur += i === ch ? tl.total : chapterSec(book, i);
  const page = pageOf(book, ch, segObj?.p ?? 0, p.paras);
  player.set({ ch, seg, pos, dur: tl.total, bookPos: before + pos, bookDur, chTitle: book.chapters[ch].title, page, segText: segObj?.s || '', updated: Date.now() });
}

export async function play() {
  if (!book) return;
  initAudio();
  buzz(S().haptics ? 6 : 0);
  player.set({ error: null, ended: false });
  if (player.get().ended || (cursor.ch === nextIncluded(book, -1) && false)) {}
  try { await ctx.resume(); audioEl.play().catch(() => { try { master.disconnect(dest); master.connect(ctx.destination); } catch {} }); } catch {}
  master.gain.cancelScheduledValues(ctx.currentTime); master.gain.setValueAtTime(1, ctx.currentTime);
  wantPlay = true;
  log('player', 'play', { ch: cursor.ch, seg: cursor.seg });
  if (S().engine === 'system') { return sysPlay(); }
  restartPump();
  setStatus('buffering');
  if ('mediaSession' in navigator) navigator.mediaSession.playbackState = 'playing';
  renderAhead(book.id, cursor.ch, undefined, cursor.seg);
}
export function pause(save = true) {
  if (!wantPlay && player.get().status !== 'buffering') return;
  wantPlay = false;
  if (S().engine === 'system') sysStop(); else {
    const pos = capturePosition();
    if (pos) { cursor = pos.sameCh && pos.seg >= (plan?.segs.length ?? 1e9) ? { ch: pos.ch, seg: pos.seg, frac: 0 } : pos; }
    stopSources(); epoch++;
  }
  ctx?.suspend?.();
  setStatus('paused');
  if ('mediaSession' in navigator) navigator.mediaSession.playbackState = 'paused';
  if (save) saveProgress();
  syncDisplayFromCursor();
}
export const toggle = () => (wantPlay ? pause() : play());
async function syncDisplayFromCursor() { try { await refreshDisplay(); } catch {} }

export async function seekTo(ch, seg, frac = 0) {
  if (!book) return;
  if (!book.chapters[ch]?.include) ch = nextIncluded(book, ch) >= 0 ? nextIncluded(book, ch) : firstIncluded(book);
  cursor = { ch, seg, frac };
  if (!plan || plan.ch !== ch) plan = await planFor(ch);
  cursor.seg = clamp(seg, 0, Math.max(0, plan.segs.length - 1));
  pushState(ch, cursor.seg, cursor.frac, true);
  if (wantPlay) { if (S().engine === 'system') sysRestart(); else restartPump(); }
  saveProgress(true);
}
/** Seek by time within the *current chapter timeline* (what the scrubber uses). */
export async function seekTime(t) {
  if (!book) return;
  const p = plan || (await planFor(cursor.ch));
  const tl = timeline(p);
  t = clamp(t, 0, Math.max(0, tl.total - 0.05));
  const i = segAt(p, t);
  const d = Number.isNaN(p.durs[i]) ? 0 : p.durs[i] / S().speed;
  const frac = d > 0 ? clamp((t - tl.starts[i]) / d, 0, 0.97) : 0;
  return seekTo(p.ch, i, frac);
}
export async function skip(deltaSec) {
  const st = player.get();
  let t = st.pos + deltaSec;
  if (t < 0) {
    const pc = nextIncluded(book, st.ch, -1);
    if (pc < 0) return seekTime(0);
    const pp = await planFor(pc);
    plan = pp;
    return seekTime(timeline(pp).total + t);
  }
  if (t >= st.dur) {
    const nc = nextIncluded(book, st.ch, 1);
    if (nc < 0) return seekTime(st.dur);
    return goToChapter(nc);
  }
  return seekTime(t);
}
export async function goToChapter(ch) { return seekTo(ch, 0, 0); }
export async function nextChapter() { const n = nextIncluded(book, player.get().ch, 1); if (n >= 0) return goToChapter(n); }
export async function prevChapter() {
  const st = player.get();
  if (st.pos > 4) return seekTime(0);
  const n = nextIncluded(book, st.ch, -1);
  return n >= 0 ? goToChapter(n) : seekTime(0);
}
export async function seekPage(page) {
  const { chapterForPage, paraForPage } = await import('./library.js');
  const ch = chapterForPage(book, page);
  const pi = await paraForPage(book, ch, page);
  const p = await planFor(ch);
  const seg = Math.max(0, p.segs.findIndex((g) => g.p >= pi));
  return seekTo(ch, seg, 0);
}
export const setSpeed = (v) => { settings.set({ speed: clamp(Math.round(v * 20) / 20, 0.5, 3.5) }); reflow(); };
export function reflow() {
  if (!book) return;
  shaped.clear();
  if (wantPlay && S().engine !== 'system') { const pos = capturePosition(); if (pos) cursor = pos; restartPump(); }
  else if (wantPlay) sysRestart();
  else syncDisplayFromCursor();
  updateMediaPosition();
}
export function replan() {
  if (!book) return;
  plans.clear(); shaped.clear();
  import('./synth.js').then(({ invalidatePlans }) => invalidatePlans(book.id));
  const cur = player.get();
  // keep the reading position by paragraph
  const keepPara = plan?.segs[cur.seg]?.p ?? 0;
  planFor(cursor.ch).then(async (np) => {
    plan = np;
    const seg = Math.max(0, np.segs.findIndex((g) => g.p >= keepPara));
    cursor = { ch: cursor.ch, seg, frac: 0 };
    pushState(cursor.ch, seg, 0, true);
    if (wantPlay) { if (S().engine === 'system') sysRestart(); else restartPump(); }
  });
}

// ---------- sleep timer ----------
export function setSleep(spec) {
  stopAtCh = null; sleepEnds = 0;
  if (ctx) master.gain.setTargetAtTime(1, ctx.currentTime, 0.1);
  if (!spec) return player.set({ sleep: null });
  if (spec.chapter) { stopAtCh = player.get().ch; player.set({ sleep: { kind: 'chapter' } }); }
  else { sleepEnds = Date.now() + spec.minutes * 60000; player.set({ sleep: { kind: 'time', endsAt: sleepEnds } }); }
}

// ---------- tick ----------
function startTick() {
  if (tickTimer) return;
  lastTickAt = performance.now();
  tickTimer = setInterval(tick, 120);
}
let prefetchAt = 0, prevCh = -1;
function tick() {
  const nowMs = performance.now(), dt = (nowMs - lastTickAt) / 1000; lastTickAt = nowMs;
  const st = player.get();
  if (book) book = getBook(book.id) || book;
  if (!book || !plan) return;
  if (S().engine === 'system') return sysTick();
  if (ctx && wantPlay && items.length) {
    const now = ctx.currentTime;
    // underrun?
    const last = items[items.length - 1];
    if (now > last.gapEnd + 0.02 && !pendingStop) setStatus('buffering');
    else if (st.status === 'buffering' && currentItem()) setStatus('playing');
    items = items.filter((it) => { if (it.gapEnd < now - 3) { try { it.src.disconnect(); } catch {} return false; } return true; });
    const it = currentItem();
    if (it) {
      if (!plan || plan.ch !== it.ch) { planFor(it.ch).then((p) => { plan = p; }); return; }
      const d = it.end - it.start;
      const frac = clamp((now - it.start) / d, 0, 1);
      pushState(it.ch, it.seg, frac);
      if (it.ch !== prevCh) onChapterChange(it.ch);
      listenedSec += dt;
    }
    if (pendingStop && now >= scheduledEnd - 0.03) finishStop();
  }
  // sleep timer & fade
  if (sleepEnds) {
    const rem = (sleepEnds - Date.now()) / 1000;
    if (ctx && rem < 10 && rem > 0) master.gain.value = clamp(rem / 10, 0, 1);
    if (rem <= 0) { sleepEnds = 0; player.set({ sleep: null }); pause(); setTimeout(() => ctx && master.gain.setValueAtTime(1, ctx.currentTime), 400); }
  }
  if (nowMs - lastSave > 4000) { lastSave = nowMs; if (wantPlay) saveProgress(); }
  if (nowMs - prefetchAt > 900 && plan) { prefetchAt = nowMs; prefetch(); }
  if (nowMs - lastPos > 1000) { lastPos = nowMs; updateMediaPosition(); }
}
async function prefetch() {
  if (!plan) return;
  const from = wantPlay ? cursor.seg : player.get().seg;
  const p = wantPlay ? await planFor(cursor.ch).catch(() => null) : plan;
  if (!p) return;
  for (let i = from, n = 0; i < p.segs.length && n < 6; i++) {
    if (isRendered(p, i) && !Number.isNaN(p.durs[i])) continue;
    n++;
    ensureSeg(p, i, i === from ? PRIO.NOW : PRIO.SOON).catch(() => {});
  }
  // close to the end of the chapter: get the start of the next one ready so the chapter change has no wait
  if (wantPlay && from + 8 >= p.segs.length) {
    const nx = nextIncluded(book, cursor.ch);
    if (nx >= 0) planFor(nx).then((np) => { for (let i = 0, n = 0; i < np.segs.length && n < 4; i++) { if (isRendered(np, i)) continue; n++; ensureSeg(np, i, PRIO.SOON).catch(() => {}); } }).catch(() => {});
  }
}
function finishStop() {
  const ps = pendingStop; pendingStop = null;
  wantPlay = false; stopSources(); epoch++;
  ctx.suspend?.();
  if (ps.ended) {
    player.set({ status: 'paused', ended: true });
    const last = includedChapters(book).slice(-1)[0];
    saveProgress(true, true);
    patchBook(book.id, { finished: Date.now() });
  } else {
    if (ps.next >= 0) cursor = { ch: ps.next, seg: 0, frac: 0 };
    stopAtCh = null; player.set({ status: 'paused', sleep: null });
    syncDisplayFromCursor(); saveProgress(true);
  }
  if ('mediaSession' in navigator) navigator.mediaSession.playbackState = 'paused';
}
function onChapterChange(ch) {
  prevCh = ch;
  setupMediaSession();
  renderAhead(book.id, ch);
  saveProgress(true);
}

// ---------- persistence ----------
export async function saveProgress(force = false, done = false) {
  if (!book) return;
  const st = player.get();
  const fresh = getBook(book.id);
  await db.put('progress', { bookId: book.id, ch: st.ch, seg: st.seg, frac: 0, pos: st.pos, bookPos: st.bookPos, bookDur: st.bookDur, t: Date.now(), done });
  if (force || wantPlay) {
    const day = new Date().toISOString().slice(0, 10);
    const stats = (await db.kvGet('stats')) || {};
    stats[day] = (stats[day] || 0) + listenedSec; listenedSec = 0;
    await db.kvSet('stats', stats);
    patchBook(book.id, { lastPlayed: Date.now(), progress: st.bookDur ? clamp(st.bookPos / st.bookDur, 0, 1) : 0 });
  }
}

// ---------- MediaSession ----------
let artCache = new Map();
async function artworkFor(b) {
  if (artCache.has(b.id)) return artCache.get(b.id);
  let url;
  if (b.cover) url = URL.createObjectURL(b.cover);
  else {
    url = await new Promise((res) => {
      const img = new Image();
      img.onload = () => { const c = document.createElement('canvas'); c.width = 512; c.height = 768; c.getContext('2d').drawImage(img, 0, 0, 512, 768); c.toBlob((bl) => res(URL.createObjectURL(bl)), 'image/png'); };
      img.onerror = () => res(null);
      img.src = generatedCover(b.title, b.author);
    });
  }
  artCache.set(b.id, url);
  return url;
}
async function setupMediaSession() {
  if (!('mediaSession' in navigator) || !book) return;
  const ms = navigator.mediaSession, st = player.get();
  const art = await artworkFor(book);
  ms.metadata = new MediaMetadata({ title: book.chapters[st.ch]?.title || book.title, artist: book.author || 'Murmur', album: book.title, artwork: art ? [{ src: art, sizes: '512x512', type: book.cover ? 'image/jpeg' : 'image/png' }] : [] });
  const h = (a, f) => { try { ms.setActionHandler(a, f); } catch {} };
  h('play', () => play()); h('pause', () => pause());
  h('previoustrack', () => prevChapter()); h('nexttrack', () => nextChapter());
  h('seekbackward', (d) => skip(-(d?.seekOffset || S().skipSeconds[0])));
  h('seekforward', (d) => skip(d?.seekOffset || S().skipSeconds[1]));
  h('seekto', (d) => seekTime(d.seekTime));
  h('stop', () => pause());
}
function updateMediaPosition() {
  if (!('mediaSession' in navigator) || !navigator.mediaSession.setPositionState) return;
  const st = player.get();
  if (!st.dur) return;
  try { navigator.mediaSession.setPositionState({ duration: st.dur, position: clamp(st.pos, 0, st.dur), playbackRate: 1 }); } catch {}
}

// ---------- system voice runner (instant, no model; foreground only) ----------
let sysTimer = null, sysStartedAt = 0, sysGen = 0;
function sysStop() { sysGen++; clearTimeout(sysTimer); try { speechSynthesis.cancel(); } catch {} }
function sysRestart() { sysStop(); wantPlay = true; sysSpeak(sysGen); }
async function sysPlay() { sysRestart(); setStatus('playing'); }
async function sysSpeak(gen) {
  if (gen !== sysGen || !wantPlay) return;
  const p = await planFor(cursor.ch);
  if (gen !== sysGen) return;
  if (cursor.seg >= p.segs.length) {
    const n = stopAtCh === cursor.ch ? -1 : nextIncluded(book, cursor.ch);
    if (n < 0) { wantPlay = false; setStatus('paused'); if (stopAtCh == null) player.set({ ended: true }); return; }
    cursor = { ch: n, seg: 0, frac: 0 }; plan = await planFor(n); return sysSpeak(gen);
  }
  plan = p;
  const seg = p.segs[cursor.seg], s = S();
  const u = new SpeechSynthesisUtterance(seg.say);
  u.rate = clamp(s.pace * s.speed, 0.5, 3.2); u.pitch = clamp(1 + s.pitch / 12, 0.5, 2);
  const v = speechSynthesis.getVoices().find((x) => x.voiceURI === s.systemVoice) || speechSynthesis.getVoices().find((x) => /^en/i.test(x.lang));
  if (v) u.voice = v;
  sysStartedAt = performance.now();
  pushState(cursor.ch, cursor.seg, 0);
  u.onend = () => { if (gen !== sysGen) return; p.durs[cursor.seg] = (performance.now() - sysStartedAt) / 1000 * s.speed; cursor = { ch: cursor.ch, seg: cursor.seg + 1, frac: 0 }; sysTimer = setTimeout(() => sysSpeak(gen), gapSec(seg.gap) * 1000); };
  u.onerror = () => { if (gen === sysGen) { cursor = { ...cursor, seg: cursor.seg + 1 }; sysTimer = setTimeout(() => sysSpeak(gen), 50); } };
  speechSynthesis.speak(u);
}
function sysTick() {
  if (!wantPlay || !plan) return;
  const el = (performance.now() - sysStartedAt) / 1000;
  const est = Math.max(0.5, plan.segs[cursor.seg]?.say.length * secPerChar() / S().speed || 1);
  pushState(plan.ch, cursor.seg, clamp(el / est, 0, 0.97));
}

// ---------- global ----------
export function currentBook() { return book; }
export function currentPlan() { return plan; }
export function closePlayer() { pause(); book = null; plan = null; player.set({ bookId: null, status: 'idle' }); }
document.addEventListener('visibilitychange', () => { if (document.hidden) saveProgress(); });
addEventListener('pagehide', () => saveProgress());
export { engineState };
