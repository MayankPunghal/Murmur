// PDF reader with layout analysis: strips running headers/footers/page numbers/footnotes,
// reassembles paragraphs (columns, hyphenation, page-spanning), finds chapters.
import { classifySection, refineSequence, tocLikeness } from './classify.js';

const median = (a) => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
const PAGE_NO = /^(page\s*)?([\divxlc]{1,7}|\d+\s*(of|\/)\s*\d+)$/i;
const normKey = (t) => t.toLowerCase().replace(/\d+/g, '#').replace(/[^\p{L}#]+/gu, ' ').trim();

/** items: [{str,x,y,w,h,font}] -> lines [{y,x0,x1,size,text,bold}] (top-to-bottom, left-to-right) */
export function buildLines(items, tolFactor = 0.45) {
  const its = items.filter((i) => i.str !== '' && i.str != null).sort((a, b) => b.y - a.y || a.x - b.x);
  const lines = [];
  for (const it of its) {
    const size = it.h || 10;
    let line = lines.find((l) => Math.abs(l.y - it.y) <= Math.max(1.5, size * tolFactor));
    if (!line) { line = { y: it.y, parts: [], size: 0 }; lines.push(line); }
    line.parts.push(it);
  }
  const out = lines.map((l) => {
    l.parts.sort((a, b) => a.x - b.x);
    let text = '', prev = null;
    for (const p of l.parts) {
      if (prev) {
        const gap = p.x - (prev.x + prev.w);
        const sz = Math.max(prev.h, p.h) || 10;
        if (gap > sz * 0.18 && !/\s$/.test(prev.str) && !/^\s/.test(p.str)) text += ' ';
      }
      text += p.str;
      prev = p;
    }
    const chars = l.parts.reduce((n, p) => n + p.str.length, 0) || 1;
    const size = l.parts.reduce((n, p) => n + p.h * p.str.length, 0) / chars;
    const bold = l.parts.some((p) => /bold|black|heavy|semibold/i.test(p.font || ''));
    return { y: l.y, x0: l.parts[0].x, x1: Math.max(...l.parts.map((p) => p.x + p.w)), size, text: text.replace(/\s+/g, ' ').trim(), bold };
  }).filter((l) => l.text);
  return out.sort((a, b) => b.y - a.y);
}

/** Detect two-column text and return lines in reading order. */
export function pageLines(page) {
  const { width: W, items } = page;
  const mid = W / 2, band = W * 0.035;
  const body = items.filter((i) => i.str.trim());
  if (body.length > 40) {
    const crossing = body.filter((i) => i.x < mid - band && i.x + i.w > mid + band);
    const left = body.filter((i) => i.x + i.w / 2 < mid), right = body.filter((i) => i.x + i.w / 2 >= mid);
    const leftChars = left.reduce((n, i) => n + i.str.length, 0), rightChars = right.reduce((n, i) => n + i.str.length, 0);
    const tot = leftChars + rightChars;
    if (crossing.length / body.length < 0.12 && leftChars / tot > 0.28 && rightChars / tot > 0.28) {
      const wide = items.filter((i) => i.x < mid - band && i.x + i.w > mid + band);
      const rest = items.filter((i) => !wide.includes(i));
      const l = buildLines(rest.filter((i) => i.x + i.w / 2 < mid)), r = buildLines(rest.filter((i) => i.x + i.w / 2 >= mid));
      const w = buildLines(wide);
      const colTop = Math.max(l[0]?.y ?? 0, r[0]?.y ?? 0);
      const above = w.filter((x) => x.y >= colTop), below = w.filter((x) => x.y < colTop);
      return [...above, ...l, ...r, ...below].map((x, i) => ({ ...x, order: i }));
    }
  }
  return buildLines(items).map((x, i) => ({ ...x, order: i }));
}

/**
 * pages: [{width,height,items}] -> [{lines:[...]}] with headers/footers/page numbers removed.
 */
export function stripFurniture(pages) {
  const N = pages.length;
  const per = pages.map((p) => pageLines(p));
  const sizes = [];
  per.forEach((ls) => ls.forEach((l) => { for (let k = 0; k < Math.min(l.text.length, 80) / 20 + 1; k++) sizes.push(l.size); }));
  const bodySize = median(sizes) || 10;
  const topCount = new Map(), botCount = new Map();
  per.forEach((ls, pi) => {
    const H = pages[pi].height;
    const seenT = new Set(), seenB = new Set();
    for (const l of ls) {
      const rel = l.y / H; // 1 = top
      const k = normKey(l.text);
      if (rel > 0.88) { const key = k; if (!seenT.has(key)) { seenT.add(key); topCount.set(key, (topCount.get(key) || 0) + 1); } }
      else if (rel < 0.12) { const key = k; if (!seenB.has(key)) { seenB.add(key); botCount.set(key, (botCount.get(key) || 0) + 1); } }
    }
  });
  const need = Math.max(2, Math.min(4, Math.ceil(N * 0.15)));
  const removed = { headers: new Set(), footers: new Set() };
  const result = per.map((ls, pi) => {
    const H = pages[pi].height;
    const kept = [];
    for (const l of ls) {
      const rel = l.y / H;
      const k = normKey(l.text);
      const inTop = rel > 0.88, inBot = rel < 0.12;
      if (inTop || inBot) {
        if (PAGE_NO.test(l.text.trim()) || /^[-–—•\s]*\d{1,4}[-–—•\s]*$/.test(l.text)) continue;
        const c = (inTop ? topCount : botCount).get(k) || 0;
        if (k && c >= need && N >= 3) { (inTop ? removed.headers : removed.footers).add(l.text); continue; }
        if (/^page\s+\d+(\s+of\s+\d+)?$/i.test(l.text)) continue;
      }
      // footnotes: markedly smaller type in the lower part of the page
      if (rel < 0.38 && l.size < bodySize * 0.86 && /^[\d*†‡§¹²³]|^\(?\d{1,3}\)?\s/.test(l.text)) continue;
      kept.push(l);
    }
    return { lines: kept, page: pi };
  });
  return { pages: result, bodySize, removed };
}

const END_PUNCT = /[.!?…:;]["'”’)\]]*$/;
const HEAD_RE = /^(chapter|part|book|section|prologue|epilogue|introduction|preface|foreword|afterword|appendix|interlude|act)\b/i;

/** Turns cleaned page lines into paragraphs with heading flags and page numbers. */
export function buildParagraphs(clean) {
  const { pages, bodySize } = clean;
  const gaps = [];
  for (const p of pages) for (let i = 1; i < p.lines.length; i++) {
    const g = p.lines[i - 1].y - p.lines[i].y;
    if (g > 0 && g < bodySize * 3 && Math.abs(p.lines[i].size - p.lines[i - 1].size) < 1) gaps.push(g);
  }
  const lead = median(gaps) || bodySize * 1.25;
  const widths = pages.flatMap((p) => p.lines.map((l) => l.x1 - l.x0)).sort((a, b) => a - b);
  const maxW = widths[Math.floor(widths.length * 0.9)] || 400;
  const lefts = pages.flatMap((p) => p.lines.map((l) => l.x0)).sort((a, b) => a - b);
  const leftMargin = lefts[Math.floor(lefts.length * 0.15)] ?? 0;

  const paras = [];
  let cur = null;
  const flush = () => { if (cur && cur.t.trim()) paras.push(cur); cur = null; };
  for (const p of pages) {
    let prev = null;
    for (const l of p.lines) {
      const isHead = l.size >= bodySize * 1.18 || (l.bold && l.text.length < 70 && /^[\p{Lu}\d]/u.test(l.text) && !END_PUNCT.test(l.text) && l.size >= bodySize * 0.98) ;
      const startsPara = !cur || cur.h !== isHead || (prev && prev.size > 0 && (prev.y - l.y > lead * 1.6)) ||
        (!isHead && prev && (l.x0 - leftMargin > bodySize * 0.9) && END_PUNCT.test(prev.text) && (prev.x1 - prev.x0) < maxW * 1.02) ||
        (!isHead && prev && END_PUNCT.test(prev.text) && (prev.x1 - prev.x0) < maxW * 0.55 && l.x0 - leftMargin > -1) ||
        (isHead && prev && Math.abs(prev.size - l.size) > 1.5);
      if (startsPara) {
        flush();
        cur = { t: l.text, h: isHead, page: p.page + 1, size: l.size };
      } else {
        // join, de-hyphenate
        if (/[\p{L}]-$/u.test(cur.t) && /^[\p{Ll}]/u.test(l.text)) cur.t = cur.t.slice(0, -1) + l.text;
        else cur.t += ' ' + l.text;
      }
      prev = l;
    }
    // paragraphs continuing across the page break are merged below
    if (cur) cur.pageEnd = p.page + 1;
    prev = null;
    if (cur && p !== pages[pages.length - 1]) { cur.open = true; }
    // force a boundary marker so next page's first line decides
    if (cur) { cur.carry = true; paras.push(cur); cur = null; }
  }
  flush();
  // merge page-spanning paragraphs
  const merged = [];
  for (const p of paras) {
    const last = merged[merged.length - 1];
    if (last && last.carry && !last.h && !p.h && p.page === last.pageEnd + 1 && !END_PUNCT.test(last.t) && /^[\p{Ll}\d,;(]/u.test(p.t)) {
      last.t = /-$/.test(last.t) && /^\p{Ll}/u.test(p.t) ? last.t.slice(0, -1) + p.t : last.t + ' ' + p.t;
      last.pageEnd = p.pageEnd; last.carry = p.carry;
    } else merged.push(p);
  }
  // drop figure/table captions, collapse stray one-char paragraphs, and merge consecutive headings of the same size
  const out = [];
  for (const p of merged) {
    if (/^(figure|fig\.|table|source:)\s*\d*[.:]/i.test(p.t) && p.t.length < 160) continue;
    if (p.t.trim().length < 2) continue;
    const last = out[out.length - 1];
    if (last && last.h && p.h && Math.abs(last.size - p.size) < 1.5 && last.page === p.page && last.t.length + p.t.length < 120) { last.t += ' ' + p.t; continue; }
    out.push({ t: p.t.replace(/\s+/g, ' ').trim(), ...(p.h ? { h: 1 } : {}), page: p.page });
  }
  return out;
}

const words = (ps) => ps.reduce((n, p) => n + (p.t.match(/\S+/g) || []).length, 0);
const norm = (s) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/** Split paragraphs into sections using outline entries (page-based) or heading heuristics. */
export function splitSections(paras, outline, pageCount) {
  let points = [];
  if (outline?.length) {
    const maxDepth = Math.max(...outline.map((o) => o.depth));
    const at = (d) => outline.filter((o) => o.depth <= d);
    const wordsBetween = (pts) => pts.map((p, i) => { const nx = pts[i + 1]; return words(paras.filter((q) => q.page >= p.page && (!nx || q.page < nx.page))); });
    let depth = 1;
    for (const floor of [1000, 400, 150]) {
      let found = 0;
      for (let d = maxDepth; d >= 1; d--) { const w = wordsBetween(at(d)).sort((a, b) => a - b); if ((w[Math.floor(w.length / 2)] || 0) >= floor) { found = d; break; } }
      if (found) { depth = found; break; }
    }
    for (const o of at(depth)) {
      // refine: find the paragraph on that page that is (or starts with) the title
      const t = norm(o.title);
      let idx = paras.findIndex((p) => p.page === o.page && t && norm(p.t).length >= 3 && (t.startsWith(norm(p.t)) || norm(p.t).startsWith(t)));
      if (idx < 0) idx = paras.findIndex((p) => p.page >= o.page);
      if (idx >= 0) points.push({ idx, title: o.title });
    }
  }
  if (points.length < 2) {
    points = [];
    paras.forEach((p, i) => {
      if (!p.h || p.t.length >= 90) return;
      if (HEAD_RE.test(p.t)) points.push({ idx: i, title: p.t });
      else { const c = classifySection({ title: p.t, paras: [] }); if (!c.include && c.confidence >= 0.9) points.push({ idx: i, title: p.t }); }
    });
    // append subtitle lines ("Chapter 3" + "The Storm")
    points.forEach((pt) => { const nx = paras[pt.idx + 1]; if (nx?.h && nx.t.length < 80 && !HEAD_RE.test(nx.t)) pt.title = `${pt.title}: ${nx.t}`; });
  }
  points.sort((a, b) => a.idx - b.idx);
  points = points.filter((p, i) => i === 0 || p.idx !== points[i - 1].idx);
  if (points.length < 2) {
    // no structure: chunk by size at paragraph boundaries
    const target = 3500, secs = [];
    let cur = [], w = 0;
    for (const p of paras) { cur.push(p); w += (p.t.match(/\S+/g) || []).length; if (w >= target && /[.!?”"]$/.test(p.t)) { secs.push(cur); cur = []; w = 0; } }
    if (cur.length) secs.push(cur);
    return secs.map((ps, i) => ({ title: `Part ${i + 1}`, paras: ps, fromToc: false, synthetic: true }));
  }
  const sections = [];
  if (points[0].idx > 0) sections.push({ title: '', paras: paras.slice(0, points[0].idx), fromToc: false });
  points.forEach((pt, i) => sections.push({ title: pt.title, paras: paras.slice(pt.idx, points[i + 1]?.idx ?? paras.length), fromToc: true }));
  return sections;
}

// ---------- pdf.js adapter ----------
export async function extractPages(pdf, onProgress = () => {}) {
  const pages = [];
  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const vp = page.getViewport({ scale: 1 });
    const tc = await page.getTextContent();
    const items = tc.items.filter((it) => 'str' in it).map((it) => ({ str: it.str, x: it.transform[4], y: it.transform[5], w: it.width, h: Math.hypot(it.transform[2], it.transform[3]) || it.height, font: tc.styles?.[it.fontName]?.fontFamily + ' ' + it.fontName }));
    pages.push({ width: vp.width, height: vp.height, items });
    page.cleanup();
    onProgress({ phase: 'reading', i, n: pdf.numPages });
    if (i % 8 === 0) await new Promise((r) => setTimeout(r));
  }
  return pages;
}

async function readOutline(pdf) {
  const out = [];
  let raw = null;
  try { raw = await pdf.getOutline(); } catch {}
  if (!raw) return out;
  const walk = async (items, depth) => {
    for (const it of items) {
      try {
        let dest = it.dest;
        if (typeof dest === 'string') dest = await pdf.getDestination(dest);
        if (Array.isArray(dest)) {
          const ref = dest[0];
          const page = typeof ref === 'object' ? (await pdf.getPageIndex(ref)) + 1 : ref + 1;
          out.push({ title: (it.title || '').trim(), page, depth });
        }
      } catch {}
      if (it.items?.length) await walk(it.items, depth + 1);
    }
  };
  await walk(raw, 1);
  return out.filter((o) => o.title);
}

async function renderCover(pdf) {
  try {
    const page = await pdf.getPage(1);
    const vp0 = page.getViewport({ scale: 1 });
    const scale = 640 / vp0.width;
    const vp = page.getViewport({ scale });
    const canvas = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(vp.width, vp.height) : Object.assign(document.createElement('canvas'), { width: vp.width, height: vp.height });
    await page.render({ canvasContext: canvas.getContext('2d'), canvas, viewport: vp }).promise;
    return canvas.convertToBlob ? await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.85 }) : await new Promise((r) => canvas.toBlob(r, 'image/jpeg', 0.85));
  } catch { return null; }
}

export async function parsePdf(data, { pdfjs, fileName = '', onProgress = () => {}, wantCover = true } = {}) {
  const lib = pdfjs || (await loadPdfjs());
  const pdf = await lib.getDocument({ data: new Uint8Array(data instanceof Uint8Array ? data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) : data), isEvalSupported: false, useSystemFonts: true }).promise;
  const meta = await pdf.getMetadata().catch(() => ({}));
  const pages = await extractPages(pdf, onProgress);
  const chars = pages.reduce((n, p) => n + p.items.reduce((m, i) => m + i.str.length, 0), 0);
  if (chars < Math.min(200, pdf.numPages * 30)) {
    const e = new Error('This PDF has no text layer (it looks like scanned images). Run OCR on it first, then import again.');
    e.code = 'NO_TEXT';
    throw e;
  }
  onProgress({ phase: 'analysing' });
  const clean = stripFurniture(pages);
  const paras = buildParagraphs(clean);
  const outline = await readOutline(pdf);
  const raw = splitSections(paras, outline, pdf.numPages);
  const sections = raw.map((s) => {
    const sec = { ...s, words: words(s.paras), file: '' };
    if (!sec.title) sec.title = '';
    return sec;
  });
  for (const s of sections) {
    // "TOC pages" in PDFs are text with dotted leaders; classification catches them from content
    Object.assign(s, classifySection({ title: s.title, paras: s.paras, fromToc: s.fromToc }));
    if (!s.title) s.title = s.include ? '' : s.reason;
    if (s.include && s.paras.length && tocLikeness(s.paras) > 0.6) { s.include = false; s.reason = 'Table of contents'; s.kind = 'front'; }
  }
  refineSequence(sections);
  let n = 0;
  for (const s of sections) if (!s.title) s.title = `Section ${++n}`;
  const info = meta?.info || {};
  const cover = wantCover ? await renderCover(pdf) : null;
  const pageLabels = await pdf.getPageLabels().catch(() => null);
  return {
    source: 'pdf', title: (info.Title || '').trim() || fileName.replace(/\.pdf$/i, '') || 'Untitled', author: (info.Author || '').trim(), language: 'en', cover, hasRealPages: true,
    pageCount: pdf.numPages, pageLabels,
    removed: { headers: [...clean.removed.headers].slice(0, 5), footers: [...clean.removed.footers].slice(0, 5) },
    sections: sections.map((s) => ({ title: s.title, kind: s.kind, include: s.include, reason: s.reason, confidence: s.confidence, words: s.words, paras: s.paras })),
  };
}

let _pdfjs;
export async function loadPdfjs() {
  if (_pdfjs) return _pdfjs;
  const lib = await import('pdfjs-dist');
  lib.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).href;
  return (_pdfjs = lib);
}
