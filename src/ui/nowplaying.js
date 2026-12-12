import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { html, Icon } from './h.js';
import { Cover, Scrubber, tintOf } from './components.js';
import { useStore } from '../lib/store.js';
import { library } from '../lib/library.js';
import { player, toggle, skip, seekTime, nextChapter, prevChapter, currentPlan, timeline, seekTo, replan } from '../lib/player.js';
import { settings } from '../lib/settings.js';
import { engineState, loadEngine } from '../lib/tts/engine.js';
import { fmtTime, fmtDuration } from '../lib/util.js';
import { openSheet, closeOverlay } from './ui-state.js';

function useRanges(st) {
  return useMemo(() => {
    const p = currentPlan();
    if (!p || !st.dur) return [];
    const tl = timeline(p), out = [];
    let a = -1;
    for (let i = 0; i < p.segs.length; i++) {
      const known = !Number.isNaN(p.durs[i]);
      if (known && a < 0) a = tl.starts[i];
      if ((!known || i === p.segs.length - 1) && a >= 0) { out.push([a, known ? tl.starts[i + 1] : tl.starts[i]]); a = -1; }
    }
    return out;
  }, [st.ch, st.dur, Math.floor(st.updated / 1500)]);
}

function Reader({ followRef }) {
  const st = useStore(player, (s) => ({ ch: s.ch, seg: s.seg, bookId: s.bookId }));
  const plan = currentPlan();
  const box = useRef(); const [follow, setFollow] = useState(true);
  const groups = useMemo(() => {
    const g = []; let last = null;
    for (const sg of plan?.segs || []) { if (!last || last.p !== sg.p || last.head !== sg.head) { last = { p: sg.p, head: sg.head, items: [] }; g.push(last); } last.items.push(sg); }
    return g;
  }, [plan]);
  useEffect(() => { if (!follow) return; const el = box.current?.querySelector('.cur'); el?.scrollIntoView({ block: 'center', behavior: 'smooth' }); }, [st.seg, follow, groups]);
  return html`<div class="reader">
    <div class="txt scroll" ref=${box} onTouchStart=${() => setFollow(false)} onWheel=${() => setFollow(false)}>
      ${groups.map((g) => g.head ? html`<h3>${g.items.map((sg) => html`<span class="s ${sg.i === st.seg ? 'cur' : sg.i < st.seg ? 'done' : ''}" onClick=${() => seekTo(st.ch, sg.i, 0)}>${sg.s} </span>`)}</h3>`
        : html`<p>${g.items.map((sg) => html`<span class="s ${sg.i === st.seg ? 'cur' : sg.i < st.seg ? 'done' : ''}" onClick=${() => seekTo(st.ch, sg.i, 0)}>${sg.s} </span>`)}</p>`)}
    </div>
    ${!follow && html`<button class="pill on follow" onClick=${() => setFollow(true)}><${Icon} n="down" />Jump to current</button>`}
  </div>`;
}

export function NowPlaying() {
  const st = useStore(player);
  const { books } = useStore(library);
  const eng = useStore(engineState);
  const speed = useStore(settings, (s) => s.speed);
  const [mode, setMode] = useState('art');
  const [closing, setClosing] = useState(false);
  const root = useRef(); const sy = useRef(null); const dy = useRef(0);
  const book = books.find((b) => b.id === st.bookId);
  const ranges = useRanges(st);
  if (!book) return null;
  const playing = st.status === 'playing', busy = st.status === 'buffering';
  const close = () => { setClosing(true); setTimeout(closeOverlay, 280); };
  const down = (e) => { sy.current = e.clientY; e.currentTarget.setPointerCapture(e.pointerId); root.current.style.animation = 'none'; };
  const move = (e) => { if (sy.current == null) return; dy.current = Math.max(0, e.clientY - sy.current); root.current.style.transform = `translateY(${dy.current}px)`; };
  const up = () => { if (sy.current == null) return; sy.current = null; if (dy.current > 120) close(); else { root.current.style.transition = 'transform .3s var(--ease)'; root.current.style.transform = ''; setTimeout(() => root.current && (root.current.style.transition = ''), 320); } dy.current = 0; };
  const snippet = (t) => { const p = currentPlan(); if (!p) return ''; const tl = timeline(p); let lo = 0, hi = p.segs.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (tl.starts[m] <= t) lo = m; else hi = m - 1; } return p.segs[lo]?.s; };
  const engineMsg = busy && eng.status === 'loading' ? eng.message : busy ? 'Preparing audio…' : '';
  const bookFrac = st.bookDur ? st.bookPos / st.bookDur : 0;
  const sleepLeft = st.sleep?.kind === 'time' ? Math.max(0, Math.round((st.sleep.endsAt - Date.now()) / 60000)) : null;

  return html`<div class="np ${closing ? 'closing' : ''} ${playing ? '' : 'idle'}" ref=${root} style=${{ '--tint': tintOf(book) }} role="dialog" aria-label="Now playing">
    <div class="np-bg"></div>
    <div class="np-in">
      <div class="np-top" onPointerDown=${down} onPointerMove=${move} onPointerUp=${up} onPointerCancel=${up} style="touch-action:none">
        <button class="ibtn" aria-label="Minimise" onClick=${close}><${Icon} n="down" /></button>
        <div class="mid"><span class="dim" style="letter-spacing:.08em;text-transform:uppercase;font-size:10px;font-weight:700">Playing from</span><b class="ell" style="max-width:56vw">${book.title}</b></div>
        <button class="ibtn" aria-label="More" onClick=${() => openSheet('bookMenu', { id: book.id })}><${Icon} n="more" /></button>
      </div>
      ${mode === 'art' ? html`<div class="np-art"><${Cover} book=${book} /></div>` : html`<${Reader} />`}
      <div class="np-meta"><div class="grow"><div class="t clamp2">${st.chTitle || book.title}</div><div class="a ell">${book.author || book.title}</div></div></div>
      <${Scrubber} pos=${st.pos} dur=${st.dur || 1} ranges=${ranges} snippet=${snippet} onCommit=${(t) => seekTime(t)} />
      <div class="times"><span>${fmtTime(st.pos)}</span><span>-${fmtTime(Math.max(0, st.dur - st.pos))}</span></div>
      <div class="status-line">${st.error ? html`<span style="color:var(--bad)">${st.error}</span>` : engineMsg && html`<div class="spinner" style="width:12px;height:12px;border-width:2px"></div><span>${engineMsg}</span>`}</div>
      <div class="controls">
        <button class="ibtn" aria-label="Previous chapter" onClick=${prevChapter}><${Icon} n="prev" /></button>
        <button class="ibtn skipbtn" aria-label=${`Back ${settings.get().skipSeconds[0]} seconds`} onClick=${() => skip(-settings.get().skipSeconds[0])}><${Icon} n="back" /><span>${settings.get().skipSeconds[0]}</span></button>
        <button class="playfab" aria-label=${playing ? 'Pause' : 'Play'} onClick=${toggle}>${busy ? html`<div class="spinner" style="border-color:rgba(26,17,5,.25);border-top-color:#1a1105"></div>` : html`<${Icon} n=${playing ? 'pause' : 'play'} />`}</button>
        <button class="ibtn skipbtn" aria-label=${`Forward ${settings.get().skipSeconds[1]} seconds`} onClick=${() => skip(settings.get().skipSeconds[1])}><${Icon} n="fwd" /><span>${settings.get().skipSeconds[1]}</span></button>
        <button class="ibtn" aria-label="Next chapter" onClick=${nextChapter}><${Icon} n="next" /></button>
      </div>
      <div class="bookline"><button onClick=${() => openSheet('page')} aria-label="Go to page" style="font-weight:650;color:var(--text)">Page ${st.page}<span class="dim" style="font-weight:500"> of ${book.pageCount}</span></button><div class="minibar"><i style=${{ width: bookFrac * 100 + '%' }}></i></div><span>${fmtDuration(Math.max(0, st.bookDur - st.bookPos))} left</span></div>
      <div class="np-foot">
        <button class="pill" onClick=${() => openSheet('speed')} aria-label="Playback speed"><${Icon} n="gauge" />${speed.toFixed(2).replace(/0$/, '').replace(/\.$/, '')}×</button>
        <button class="pill" onClick=${() => openSheet('voices', { target: 'voice' })} aria-label="Voice"><${Icon} n="voice" />Voice</button>
        <button class="pill ${mode === 'text' ? 'on' : ''}" onClick=${() => setMode(mode === 'art' ? 'text' : 'art')} aria-pressed=${mode === 'text'}><${Icon} n="text" />Text</button>
        <button class="pill" onClick=${() => openSheet('chapters')} aria-label="Chapters"><${Icon} n="list" /></button>
        <button class="pill ${st.sleep ? 'on' : ''}" onClick=${() => openSheet('sleep')} aria-label="Sleep timer"><${Icon} n="moon" />${sleepLeft != null ? sleepLeft + 'm' : ''}</button>
      </div>
    </div></div>`;
}
