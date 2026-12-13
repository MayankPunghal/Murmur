// In-app book reader: paged or scrolling text with themes, synced with the audio (current sentence highlighted, pages turn with the voice).
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { html, Icon } from './h.js';
import { Sheet, Slider, Toggle } from './components.js';
import { useStore } from '../lib/store.js';
import { settings, setSetting } from '../lib/settings.js';
import { library, getParas, includedChapters, nextIncluded, firstIncluded } from '../lib/library.js';
import { player, open as openBook, toggle, skip, seekTo, nextChapter, prevChapter } from '../lib/player.js';
import { getPlan } from '../lib/synth.js';
import { closeOverlay, openSheet } from './ui-state.js';
import { fmtTime } from '../lib/util.js';

const FONTS = { serif: ['Serif', 'var(--serif)'], sans: ['Sans', 'var(--font)'], book: ['Classic', "Georgia, 'Times New Roman', serif"] };
export const THEMES = { dark: ['Dark', '#0b0b0d', '#d9d9df'], night: ['Night', '#15120e', '#d9cfbd'], black: ['Black', '#000', '#c4c4ca'], paper: ['Paper', '#f6f1e7', '#2a2520'], sepia: ['Sepia', '#f3ead7', '#3d3022'], light: ['Light', '#fbfbfc', '#1c1c20'] };

/** The text itself. Used by the full reader and by the "Text" view of the audio player. */
export function BookText({ book, onCentreTap, embedded }) {
  const rs = useStore(settings, (s) => s.reader);
  const pl = useStore(player, (s) => ({ bookId: s.bookId, ch: s.ch, seg: s.seg, status: s.status }));
  const mine = pl.bookId === book.id;
  const [ch, setCh] = useState(mine ? pl.ch : firstIncluded(book));
  const [data, setData] = useState(null);
  const [page, setPage] = useState(0);
  const [pages, setPages] = useState(1);
  const [following, setFollowing] = useState(true);
  const follow = useRef(true), wantLast = useRef(false), box = useRef(), flow = useRef(), W = useRef(1), lastTap = useRef({ t: 0, el: null }), sx = useRef(null), syncT = useRef();
  const paged = rs.layout === 'paged';

  // load the chapter (paragraphs for display, plan for the sentence list the voice reads)
  useEffect(() => {
    let live = true; setData(null);
    Promise.all([getParas(book.id, ch), getPlan(book.id, ch)]).then(([paras, plan]) => {
      if (!live) return;
      const by = new Map(); for (const sg of plan.segs) if (sg.p >= 0) { if (!by.has(sg.p)) by.set(sg.p, []); by.get(sg.p).push(sg); }
      setData({ paras, by });
    });
    return () => { live = false; };
  }, [book.id, ch]);

  // layout: measure pages
  const measure = () => {
    const b = box.current, f = flow.current; if (!b || !f || !paged) return;
    W.current = b.clientWidth;
    const n = Math.max(1, Math.ceil((f.scrollWidth - 2) / W.current));
    setPages(n);
    return n;
  };
  useLayoutEffect(() => {
    if (!data) return;
    const n = measure();
    if (wantLast.current && n) { setPage(n - 1); wantLast.current = false; } else if (paged) setPage((p) => Math.min(p, (n || 1) - 1));
    const ro = new ResizeObserver(() => measure()); ro.observe(box.current);
    return () => ro.disconnect();
  }, [data, rs.size, rs.lh, rs.margin, rs.font, rs.layout, rs.justify]);

  const curEl = () => flow.current?.querySelector('.cur');
  const pageOf = (el) => Math.max(0, Math.floor(el.offsetLeft / W.current));

  // follow the voice
  useEffect(() => {
    if (!mine || !data || !follow.current) return;
    if (pl.ch !== ch) { setCh(pl.ch); setPage(0); return; }
    const el = curEl(); if (!el) return;
    if (paged) setPage(pageOf(el)); else el.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }, [pl.seg, pl.ch, data, paged, pages]);

  const manual = () => { if (mine && pl.status !== 'paused') { follow.current = false; setFollowing(false); } };
  const syncAudio = () => {   // reading on your own moves the audio position too, so "play" continues from where you are
    if (!mine || pl.status !== 'paused' || !paged) return;
    clearTimeout(syncT.current);
    syncT.current = setTimeout(() => {
      const first = [...(flow.current?.querySelectorAll('.s') || [])].find((el) => pageOf(el) >= pageRef.current);
      if (first) seekTo(ch, +first.dataset.i, 0);
    }, 500);
  };
  const pageRef = useRef(0); pageRef.current = page;
  const go = (dir) => {
    manual();
    if (!paged) { box.current.scrollBy({ top: dir * box.current.clientHeight * 0.85, behavior: 'smooth' }); return; }
    const np = page + dir;
    if (np >= 0 && np < pages) { setPage(np); pageRef.current = np; syncAudio(); return; }
    const to = nextIncluded(book, ch, dir);
    if (to >= 0) { wantLast.current = dir < 0; setCh(to); setPage(0); }
  };
  const jump = () => { follow.current = true; setFollowing(true); if (pl.ch !== ch) setCh(pl.ch); const el = curEl(); if (el) { if (paged) setPage(pageOf(el)); else el.scrollIntoView({ block: 'center', behavior: 'smooth' }); } };

  const onClick = (e) => {
    const r = box.current.getBoundingClientRect(), x = (e.clientX - r.left) / r.width;
    const s = e.target.closest?.('.s');
    const now = Date.now();
    if (s && now - lastTap.current.t < 320 && lastTap.current.el === s) { follow.current = true; setFollowing(true); seekTo(ch, +s.dataset.i, 0); lastTap.current = { t: 0, el: null }; return; }
    lastTap.current = { t: now, el: s || null };
    if (paged && x < 0.28) go(-1); else if (paged && x > 0.72) go(1); else onCentreTap?.();
  };
  const onTouchStart = (e) => { sx.current = e.touches[0].clientX; };
  const onTouchEnd = (e) => { if (sx.current == null || !paged) return; const dx = e.changedTouches[0].clientX - sx.current; sx.current = null; if (Math.abs(dx) > 55) { e.preventDefault?.(); go(dx < 0 ? 1 : -1); } };

  const title = book.chapters[ch]?.title;
  const body = useMemo(() => {
    if (!data) return null;
    const cur = mine && pl.ch === ch ? pl.seg : -1;
    const out = [];
    const firstIsHead = data.paras[0]?.h;
    if (!firstIsHead && title) out.push(html`<h2 class="rd-title">${title}</h2>`);
    data.paras.forEach((para, pi) => {
      const segs = data.by.get(pi);
      const kids = segs ? segs.map((sg) => html`<span class="s ${sg.i === cur ? 'cur' : ''}" data-i=${sg.i}>${sg.s} </span>`) : para.t;
      out.push(para.h ? html`<h3>${kids}</h3>` : html`<p>${kids}</p>`);
    });
    return out;
  }, [data, mine ? pl.seg : -1, mine ? pl.ch : -1, ch]);

  const th = THEMES[rs.theme] || THEMES.dark;
  const vars = { '--rbg': th[1], '--rfg': th[2], '--rsize': rs.size + 'px', '--rlh': rs.lh, '--rm': rs.margin + 'px', '--rfont': FONTS[rs.font]?.[1] || FONTS.serif[1], textAlign: rs.justify ? 'justify' : 'left' };
  return html`<div class="rd ${embedded ? 'embedded' : ''} ${paged ? 'paged' : 'scrolled'}" style=${vars}>
    <div class="rd-box" ref=${box} onClick=${onClick} onTouchStart=${onTouchStart} onTouchEnd=${onTouchEnd} onScroll=${() => !paged && manual()}>
      <div class="rd-flow" ref=${flow} style=${paged ? { transform: `translateX(${-page * W.current}px)`, columnWidth: `${Math.max(120, (box.current?.clientWidth || 360) - 2 * rs.margin)}px`, columnGap: `${2 * rs.margin}px` } : null}>${body || html`<div class="rd-load"><div class="spinner"></div></div>`}</div>
    </div>
    ${mine && !following && html`<button class="pill on rd-follow" onClick=${jump}><${Icon} n="play" />Back to audio</button>`}
    ${paged && data && html`<div class="rd-foot">${title ? html`<span class="ell">${title}</span>` : html`<span></span>`}<span>${page + 1} / ${pages}</span></div>`}
  </div>`;
}

export function ReaderView({ id }) {
  const { books } = useStore(library);
  const pl = useStore(player);
  const rs = useStore(settings, (s) => s.reader);
  const [chrome, setChrome] = useState(true);
  const book = books.find((b) => b.id === id);
  useEffect(() => { if (book && player.get().bookId !== id) openBook(id); }, [id]);
  if (!book) return null;
  const th = THEMES[rs.theme] || THEMES.dark;
  const mine = pl.bookId === id, playing = mine && pl.status === 'playing', busy = mine && pl.status === 'buffering';
  const dark = rs.theme === 'dark' || rs.theme === 'black';
  return html`<div class="rv ${dark ? 'dk' : 'lt'}" style=${{ '--rbg': th[1], '--rfg': th[2] }} role="dialog" aria-label="Reader">
    <div class="rv-top ${chrome ? '' : 'hide'}">
      <button class="ibtn" aria-label="Close reader" onClick=${closeOverlay}><${Icon} n="down" /></button>
      <div class="mid"><b class="ell">${book.title}</b><span class="ell">${mine ? pl.chTitle || '' : ''}</span></div>
      <button class="ibtn" aria-label="Contents" onClick=${() => openSheet('readerChapters', { id })}><${Icon} n="list" /></button>
      <button class="ibtn aa" aria-label="Reading settings" onClick=${() => openSheet('readerSettings')}>Aa</button>
    </div>
    <${BookText} book=${book} onCentreTap=${() => setChrome((c) => !c)} />
    <div class="rv-bar ${chrome ? '' : 'hide'}">
      <button class="ibtn" aria-label="Previous chapter" onClick=${prevChapter}><${Icon} n="prev" /></button>
      <button class="ibtn" aria-label="Back 15 seconds" onClick=${() => skip(-15)}><${Icon} n="left" /></button>
      <button class="ibtn big" aria-label=${playing ? 'Pause' : 'Listen'} onClick=${() => (mine ? toggle() : openBook(id, { autoplay: true }))}>${busy ? html`<div class="spinner"></div>` : html`<${Icon} n=${playing ? 'pause' : 'play'} />`}</button>
      <button class="ibtn" aria-label="Forward 30 seconds" onClick=${() => skip(30)}><${Icon} n="fwd" /></button>
      <button class="ibtn" aria-label="Next chapter" onClick=${nextChapter}><${Icon} n="next" /></button>
    </div>
  </div>`;
}

const set = (patch) => setSetting({ reader: { ...settings.get().reader, ...patch } });
const Seg = ({ value, opts, onPick }) => html`<div class="seg" style="margin:0 0 4px">${opts.map(([k, l]) => html`<button class=${value === k ? 'on' : ''} onClick=${() => onPick(k)}>${l}</button>`)}</div>`;

export function ReaderSettingsSheet() {
  const r = useStore(settings, (s) => s.reader);
  return html`<${Sheet} title="Reading" onClose=${closeOverlay}>
    <div class="rs-themes">${Object.entries(THEMES).map(([k, t]) => html`<button class=${r.theme === k ? 'on' : ''} style=${{ background: t[1], color: t[2] }} onClick=${() => set({ theme: k })} aria-label=${t[0]}>Aa<small>${t[0]}</small></button>`)}</div>
    <div class="group">
      <div class="opt" style="flex-direction:column;align-items:stretch;gap:10px"><div class="l"><b>Font</b></div><${Seg} value=${r.font} opts=${Object.entries(FONTS).map(([k, v]) => [k, v[0]])} onPick=${(v) => set({ font: v })} /></div>
      <${Slider} label="Text size" min=${14} max=${32} step=${1} value=${r.size} fmt=${(x) => x + ' px'} onInput=${(x) => set({ size: x })} />
      <${Slider} label="Line spacing" min=${1.3} max=${2.1} step=${0.05} value=${r.lh} fmt=${(x) => x.toFixed(2)} onInput=${(x) => set({ lh: x })} />
      <${Slider} label="Margins" min=${8} max=${44} step=${2} value=${r.margin} fmt=${(x) => x + ' px'} onInput=${(x) => set({ margin: x })} />
      <div class="opt" style="flex-direction:column;align-items:stretch;gap:10px"><div class="l"><b>Layout</b><span>Tap the sides or swipe to turn pages</span></div><${Seg} value=${r.layout} opts=${[['paged', 'Pages'], ['scroll', 'Scroll']]} onPick=${(v) => set({ layout: v })} /></div>
      <div class="opt"><div class="l"><b>Justify text</b></div><${Toggle} on=${r.justify} label="Justify" onChange=${(on) => set({ justify: on })} /></div>
    </div>
  </${Sheet}>`;
}

export function ReaderChaptersSheet({ id }) {
  const { books } = useStore(library);
  const pl = useStore(player, (s) => ({ bookId: s.bookId, ch: s.ch }));
  const b = books.find((x) => x.id === id);
  const ref = useRef();
  useEffect(() => { ref.current?.querySelector('.on')?.scrollIntoView({ block: 'center' }); }, []);
  if (!b) return null;
  return html`<${Sheet} title="Contents" onClose=${closeOverlay} full>
    <div ref=${ref}>${includedChapters(b).map((i) => html`<button class="opt ${pl.bookId === id && pl.ch === i ? 'on' : ''}" onClick=${async () => { await seekTo(i, 0, 0); closeOverlay(); }}><div class="l"><b>${b.chapters[i].title}</b><span>Page ${b.chapters[i].pageStart}</span></div></button>`)}</div>
  </${Sheet}>`;
}
