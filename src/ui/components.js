import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { html, Icon } from './h.js';
import { generatedCover } from '../lib/art.js';
import { fmtTime } from '../lib/util.js';

const urlCache = new Map();
export function coverSrc(book) {
  if (!book) return '';
  if (book.cover) {
    let u = urlCache.get(book.id);
    if (!u) urlCache.set(book.id, (u = URL.createObjectURL(book.cover)));
    return u;
  }
  return generatedCover(book.title, book.author);
}
export const tintOf = (book) => (book?.color ? book.color.join(',') : '78,62,120');

export const Cover = ({ book, class: cls = '', style, children, progress, downloaded }) => html`
  <div class="cover ${cls}" style=${style}>
    <img src=${coverSrc(book)} alt="" loading="lazy" decoding="async" draggable="false" />
    ${progress > 0 && progress < 1 && html`<div class="pbar"><i style=${{ width: progress * 100 + '%' }}></i></div>`}
    ${downloaded && html`<div class="badge-dl" title="Ready offline"><${Icon} n="check" /></div>`}
    ${children}
  </div>`;

export const Toggle = ({ on, onChange, label }) => html`<button class="toggle ${on ? 'on' : ''}" role="switch" aria-checked=${!!on} aria-label=${label} onClick=${() => onChange(!on)}></button>`;

export function Slider({ value, min, max, step, onInput, onChange, label, fmt = (v) => v, hint, marks }) {
  const p = ((value - min) / (max - min)) * 100;
  return html`<div class="field">
    <div class="lab"><b>${label}</b><span>${fmt(value)}</span></div>
    <input type="range" min=${min} max=${max} step=${step} value=${value} style=${{ '--p': p + '%' }} aria-label=${label}
      onInput=${(e) => onInput?.(parseFloat(e.target.value))} onChange=${(e) => onChange?.(parseFloat(e.target.value))} />
    ${hint && html`<small>${hint}</small>`}
  </div>`;
}

/** Spotify-style scrubber: drag to preview (with sentence snippet), release to seek. Shows what is already rendered. */
export function Scrubber({ pos, dur, onCommit, onPreview, ranges = [], snippet }) {
  const el = useRef(); const [drag, setDrag] = useState(null);
  const frac = dur ? (drag != null ? drag : pos / dur) : 0;
  const at = (e) => { const r = el.current.getBoundingClientRect(); return Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)); };
  const down = (e) => { el.current.setPointerCapture(e.pointerId); const f = at(e); setDrag(f); onPreview?.(f * dur); };
  const move = (e) => { if (drag == null) return; const f = at(e); setDrag(f); onPreview?.(f * dur); };
  const up = (e) => { if (drag == null) return; const f = at(e); setDrag(null); onCommit?.(f * dur); };
  const key = (e) => {
    const d = e.key === 'ArrowRight' ? 10 : e.key === 'ArrowLeft' ? -10 : 0;
    if (d) { e.preventDefault(); onCommit?.(Math.max(0, Math.min(dur, pos + d))); }
  };
  const t = frac * dur;
  const bx = Math.min(0.82, Math.max(0.18, frac)) * 100;
  return html`<div class="scrub ${drag != null ? 'drag' : ''}" ref=${el} role="slider" tabindex="0" aria-label="Seek" aria-valuemin="0" aria-valuemax=${Math.round(dur)} aria-valuenow=${Math.round(pos)} aria-valuetext=${fmtTime(pos)}
      onPointerDown=${down} onPointerMove=${move} onPointerUp=${up} onPointerCancel=${() => setDrag(null)} onKeyDown=${key}>
    <div class="bubble" style=${{ left: bx + '%' }}><b>${fmtTime(t)}</b>${snippet && html`<span>${snippet(t)}</span>`}</div>
    <div class="rail">
      ${ranges.map(([a, b]) => html`<div class="ren" style=${{ left: (a / dur) * 100 + '%', width: ((b - a) / dur) * 100 + '%' }}></div>`)}
      <div class="fill" style=${{ width: frac * 100 + '%' }}></div>
    </div>
    <div class="thumb" style=${{ left: frac * 100 + '%' }}></div>
  </div>`;
}

export function Ring({ value, size = 28 }) {
  const r = 11, c = 2 * Math.PI * r;
  return html`<div class="ring" style=${{ width: size + 'px', height: size + 'px' }}><svg viewBox="0 0 28 28"><circle class="bg" cx="14" cy="14" r=${r}/><circle class="fg" cx="14" cy="14" r=${r} stroke-dasharray=${c} stroke-dashoffset=${c * (1 - value)}/></svg></div>`;
}
export const Equalizer = ({ playing }) => html`<span class="eq ${playing ? '' : 'paused'}"><i></i><i></i><i></i></span>`;

/** Bottom sheet with swipe-to-dismiss. */
export function Sheet({ title, onClose, children, full, right }) {
  const [closing, setClosing] = useState(false);
  const sheet = useRef(); const startY = useRef(null); const dy = useRef(0);
  const close = () => { setClosing(true); setTimeout(onClose, 260); };
  const down = (e) => { startY.current = e.clientY; e.currentTarget.setPointerCapture(e.pointerId); sheet.current.style.animation = 'none'; };
  const move = (e) => { if (startY.current == null) return; dy.current = Math.max(0, e.clientY - startY.current); sheet.current.style.transform = `translateY(${dy.current}px)`; };
  const up = () => { if (startY.current == null) return; startY.current = null; if (dy.current > 110) close(); else { sheet.current.style.transition = 'transform .25s var(--ease)'; sheet.current.style.transform = ''; setTimeout(() => sheet.current && (sheet.current.style.transition = ''), 260); } dy.current = 0; };
  return html`<div>
    <div class="backdrop ${closing ? 'closing' : ''}" onClick=${close}></div>
    <div class="sheet ${full ? 'full' : ''} ${closing ? 'closing' : ''}" ref=${sheet} role="dialog" aria-label=${title}>
      <div class="grab" onPointerDown=${down} onPointerMove=${move} onPointerUp=${up} onPointerCancel=${up}><i></i></div>
      <div class="sh"><h3>${title}</h3>${right || html`<button class="ibtn sm ghost" onClick=${close} aria-label="Close"><${Icon} n="x" /></button>`}</div>
      <div class="body">${children}</div>
    </div></div>`;
}
