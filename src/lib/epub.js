// EPUB 2/3 reader: structure-aware text extraction.
// Output is a list of *sections* (chapters and non-chapters), each already classified.
import JSZip from 'jszip';
import { classifySection, refineSequence } from './classify.js';

const BLOCK = new Set(['p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'li', 'dt', 'dd', 'blockquote', 'div', 'section', 'article', 'ul', 'ol', 'dl', 'figure', 'main', 'body', 'header', 'footer', 'aside', 'nav', 'table', 'pre', 'tr', 'td', 'th', 'center', 'hr', 'details', 'summary', 'address']);
const LEAF = new Set(['p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'li', 'dt', 'dd', 'blockquote', 'div', 'td', 'th', 'center', 'summary', 'address', 'figcaption']);
const SKIP_TAGS = new Set(['script', 'style', 'head', 'svg', 'math', 'img', 'image', 'audio', 'video', 'canvas', 'object', 'iframe', 'rt', 'rp', 'noscript', 'table', 'pre', 'figcaption', 'caption']);
const SKIP_TYPES = /\b(footnotes?|endnotes?|rearnotes?|noteref|footnote|pagebreak|page-list|toc|landmarks|lot|lof|index-group|backlink|sidebar|annotation|cover)\b|doc-(footnotes?|endnotes?|noteref|pagebreak|toc|backlink|pagelist|index)/i;
const HEADING_TYPES = /\b(title|ordinal|bridgehead|subtitle|fulltitle|chapter-title|covertitle)\b|doc-(subtitle|epigraph)/i;

const dirname = (p) => (p.includes('/') ? p.slice(0, p.lastIndexOf('/') + 1) : '');
function resolvePath(base, href) {
  href = decodeURIComponent(href.split('?')[0]);
  const parts = (base + href).split('/');
  const out = [];
  for (const p of parts) { if (p === '..') out.pop(); else if (p !== '.' && p !== '') out.push(p); }
  return out.join('/');
}
const attr = (el, n) => el.getAttribute?.(n) ?? null;
const etype = (el) => (attr(el, 'epub:type') || attr(el, 'type') || '') + ' ' + (attr(el, 'role') || '');
const q = (root, sel) => Array.from(root.querySelectorAll(sel));
const localName = (el) => (el.localName || el.nodeName || '').toLowerCase().replace(/^.*:/, '');

export function parseDoc(str, type) {
  const p = new DOMParser();
  let d = p.parseFromString(str, type);
  if (type.includes('xml') && (d.querySelector?.('parsererror') || !d.documentElement)) d = p.parseFromString(str, 'text/html');
  return d;
}
const children = (el, name) => Array.from(el.children || []).filter((c) => localName(c) === name);
const textOf = (el) => (el?.textContent || '').replace(/\s+/g, ' ').trim();

// ---------- OPF ----------
async function readOpf(zip) {
  const container = parseDoc(await zip.file('META-INF/container.xml').async('string'), 'application/xml');
  const rootEl = q(container, 'rootfile')[0];
  const opfPath = attr(rootEl, 'full-path');
  const opfDoc = parseDoc(await zip.file(opfPath).async('string'), 'application/xml');
  const base = dirname(opfPath);
  const manifest = new Map();
  for (const it of q(opfDoc, 'manifest > item')) {
    manifest.set(attr(it, 'id'), { id: attr(it, 'id'), href: resolvePath(base, attr(it, 'href')), type: attr(it, 'media-type'), props: attr(it, 'properties') || '' });
  }
  const spine = q(opfDoc, 'spine > itemref').map((r) => ({ ...manifest.get(attr(r, 'idref')), linear: attr(r, 'linear') !== 'no' })).filter((x) => x.href);
  const md = (name) => q(opfDoc, `metadata > *`).filter((e) => localName(e) === name);
  const title = textOf(md('title')[0]) || 'Untitled';
  const author = md('creator').map(textOf).filter(Boolean).join(', ');
  const language = textOf(md('language')[0]) || 'en';
  // cover
  let coverItem = [...manifest.values()].find((m) => /\bcover-image\b/.test(m.props));
  if (!coverItem) {
    const meta = q(opfDoc, 'metadata > meta').find((m) => attr(m, 'name') === 'cover');
    if (meta) coverItem = manifest.get(attr(meta, 'content'));
  }
  if (!coverItem) coverItem = [...manifest.values()].find((m) => /image\//.test(m.type || '') && /cover/i.test(m.id + m.href));
  // guide (EPUB2) and nav landmarks give semantic hints per file
  const guide = new Map();
  for (const r of q(opfDoc, 'guide > reference')) guide.set(resolvePath(base, (attr(r, 'href') || '').split('#')[0]), attr(r, 'type') || '');
  const navItem = [...manifest.values()].find((m) => /\bnav\b/.test(m.props));
  const ncxItem = manifest.get(attr(q(opfDoc, 'spine')[0] || {}, 'toc')) || [...manifest.values()].find((m) => m.type === 'application/x-dtbncx+xml');
  return { opfPath, base, manifest, spine, title, author, language, coverItem, guide, navItem, ncxItem };
}

async function readToc(zip, opf) {
  const entries = [];
  const landmarks = new Map();
  if (opf.navItem && zip.file(opf.navItem.href)) {
    const nd = parseDoc(await zip.file(opf.navItem.href).async('string'), 'application/xhtml+xml');
    const navs = q(nd, 'nav');
    const tocNav = navs.find((n) => /\btoc\b/.test(etype(n))) || navs[0];
    const walk = (ol, depth) => {
      for (const li of children(ol, 'li')) {
        const a = Array.from(li.children).find((c) => ['a', 'span'].includes(localName(c)));
        const href = a && localName(a) === 'a' ? attr(a, 'href') : null;
        if (a && href) entries.push({ title: textOf(a), href: resolvePath(dirname(opf.navItem.href), href.startsWith('#') ? opf.navItem.href.split('/').pop() + href : href), depth });
        const sub = children(li, 'ol')[0];
        if (sub) walk(sub, depth + 1);
      }
    };
    if (tocNav) { const ol = q(tocNav, 'ol')[0]; if (ol) walk(ol, 1); }
    const lm = navs.find((n) => /landmarks/.test(etype(n)));
    if (lm) for (const a of q(lm, 'a')) landmarks.set(resolvePath(dirname(opf.navItem.href), (attr(a, 'href') || '').split('#')[0]), attr(a, 'epub:type') || '');
  }
  if (!entries.length && opf.ncxItem && zip.file(opf.ncxItem.href)) {
    const nd = parseDoc(await zip.file(opf.ncxItem.href).async('string'), 'application/xml');
    const walk = (parent, depth) => {
      for (const np of children(parent, 'navpoint')) {
        const label = textOf(q(np, 'navLabel')[0] || q(np, 'navlabel')[0]);
        const src = attr(q(np, 'content')[0], 'src');
        if (src) entries.push({ title: label, href: resolvePath(dirname(opf.ncxItem.href), src), depth });
        walk(np, depth + 1);
      }
    };
    const nm = q(nd, 'navMap')[0] || q(nd, 'navmap')[0];
    if (nm) walk(nm, 1);
  }
  return { entries, landmarks };
}

// ---------- content extraction ----------
function inlineText(el, ctx) {
  let out = '', linkChars = 0, total = 0;
  const walk = (n, inLink) => {
    if (n.nodeType === 3) { const t = n.nodeValue; out += t; total += t.trim().length; if (inLink) linkChars += t.trim().length; return; }
    if (n.nodeType !== 1) return;
    const name = localName(n);
    if (SKIP_TAGS.has(name) && name !== 'figcaption') return;
    if (name === 'br') { out += ' '; return; }
    const ty = etype(n);
    if (/\bpagebreak\b|doc-pagebreak/.test(ty)) { ctx.page = pageLabel(n) ?? ctx.page; return; }
    if (/noteref|doc-noteref|footnote|endnote/.test(ty)) return;
    if ((name === 'sup' || name === 'sub') && /^[\s\d*†‡§\[\]a-z]{0,5}$/i.test(textOf(n))) return;
    if (name === 'a' && /^\s*[\[(]?\d{1,3}[\])]?\s*$/.test(textOf(n)) && /#(fn|note|en|ftn|footnote|endnote|n\d)/i.test(attr(n, 'href') || '')) return;
    if (/display\s*:\s*none/i.test(attr(n, 'style') || '') || n.hasAttribute?.('hidden')) return;
    if (n.id) ctx.pendingIds.push(n.id);
    for (const c of n.childNodes) walk(c, inLink || name === 'a');
  };
  for (const c of el.childNodes) walk(c, false);
  return { text: out.replace(/\s+/g, ' ').trim(), linkRatio: total ? linkChars / total : 0 };
}
function pageLabel(n) {
  const v = attr(n, 'title') || attr(n, 'aria-label') || textOf(n);
  return v ? String(v).trim() : null;
}
const hasBlockChild = (el) => Array.from(el.children || []).some((c) => BLOCK.has(localName(c)) && localName(c) !== 'br');

export function extractDoc(doc, path) {
  const body = doc.querySelector('body') || doc.documentElement;
  const ctx = { page: null, pendingIds: [] };
  const paras = [];
  const types = new Set();
  etype(body).split(/\s+/).filter(Boolean).forEach((t) => types.add(t));
  for (const s of q(doc, 'section, div, article')) if (s.parentNode === body || s.parentNode?.parentNode === body) etype(s).split(/\s+/).filter(Boolean).forEach((t) => types.add(t));
  const emit = (text, el, linkRatio, heading) => {
    if (!text || !/[\p{L}\p{N}]/u.test(text)) { ctx.pendingIds.length = 0; return; }
    const ids = ctx.pendingIds.splice(0);
    paras.push({ t: text, h: heading || undefined, page: ctx.page || undefined, ids: ids.length ? ids : undefined, linkOnly: linkRatio > 0.85 || undefined });
  };
  const visit = (el) => {
    const name = localName(el);
    if (SKIP_TAGS.has(name)) return;
    const ty = etype(el);
    if (/\bpagebreak\b|doc-pagebreak/.test(ty)) { ctx.page = pageLabel(el) ?? ctx.page; return; }
    if (SKIP_TYPES.test(ty) && !/cover/.test(ty)) { if (el.id) ctx.pendingIds.push(el.id); return; }
    if (name === 'aside' || name === 'nav') { if (name === 'nav') { types.add('toc'); } return; }
    if (/display\s*:\s*none/i.test(attr(el, 'style') || '') || el.hasAttribute?.('hidden')) return;
    if (el.id) ctx.pendingIds.push(el.id);
    const cls = (attr(el, 'class') || '').toLowerCase();
    if (/(^|\s)(footnote|endnote|noteref|pagenum|page-num|pageno)(\s|$)/.test(cls)) return;
    const isLeaf = LEAF.has(name) && !hasBlockChild(el);
    if (isLeaf) {
      const heading = /^h[1-6]$/.test(name) || HEADING_TYPES.test(ty) || /(^|[\s_-])(chapter-?(title|head|num)|ch-?title|heading|subtitle)(\s|$)/.test(cls);
      const { text, linkRatio } = inlineText(el, ctx);
      emit(text, el, linkRatio, heading);
      return;
    }
    // container: handle loose text nodes between block children
    let loose = '';
    const flushLoose = () => { const t = loose.replace(/\s+/g, ' ').trim(); loose = ''; if (t) emit(t, el, 0, false); };
    for (const c of el.childNodes) {
      if (c.nodeType === 3) loose += c.nodeValue;
      else if (c.nodeType === 1) {
        const cn = localName(c);
        if (BLOCK.has(cn) || SKIP_TAGS.has(cn) || /pagebreak/.test(etype(c))) { flushLoose(); visit(c); }
        else {
          const fake = { childNodes: [c] };
          const { text } = inlineText(fake, ctx);
          loose += ' ' + text + ' ';
        }
      }
    }
    flushLoose();
  };
  visit(body);
  const firstHeading = paras.find((p) => p.h);
  const title = doc.querySelector('title')?.textContent?.trim();
  return { path, paras, types: [...types], firstHeading: firstHeading?.t, htmlTitle: title };
}

const wc = (paras) => paras.reduce((n, p) => n + (p.t.match(/\S+/g) || []).length, 0);

/** @param {ArrayBuffer|Blob|Uint8Array} data */
export async function parseEpub(data, onProgress = () => {}) {
  const zip = await JSZip.loadAsync(data);
  const opf = await readOpf(zip);
  const { entries, landmarks } = await readToc(zip, opf);

  // --- extract every spine document
  const docs = [];
  for (let i = 0; i < opf.spine.length; i++) {
    const it = opf.spine[i];
    onProgress({ phase: 'reading', i, n: opf.spine.length });
    if (!/x?html|xml/.test(it.type || '') || !zip.file(it.href)) continue;
    const str = await zip.file(it.href).async('string');
    const d = extractDoc(parseDoc(str, 'application/xhtml+xml'), it.href);
    d.guide = opf.guide.get(it.href) || landmarks.get(it.href) || '';
    d.linear = it.linear;
    docs.push(d);
  }
  const docIdx = new Map(docs.map((d, i) => [d.path, i]));
  const hasPageBreaks = docs.some((d) => d.paras.some((p) => p.page));

  // --- TOC -> split points
  let points = [];
  for (const e of entries) {
    const [file, frag] = e.href.split('#');
    const di = docIdx.get(file);
    if (di == null) continue;
    let pi = 0;
    if (frag) {
      const f = decodeURIComponent(frag);
      const idx = docs[di].paras.findIndex((p) => p.ids?.includes(f));
      pi = idx >= 0 ? idx : 0;
    }
    points.push({ di, pi, title: e.title, depth: e.depth });
  }
  points.sort((a, b) => a.di - b.di || a.pi - b.pi);
  // dedupe identical positions, keep the first (outermost) title
  points = points.filter((p, i) => i === 0 || p.di !== points[i - 1].di || p.pi !== points[i - 1].pi);

  // choose the depth that yields chapter-sized sections
  const maxDepth = Math.max(0, ...points.map((p) => p.depth));
  const sectionWords = (pts) => pts.map((p, i) => {
    const nx = pts[i + 1];
    let w = 0;
    for (let d = p.di; d <= (nx ? nx.di : docs.length - 1); d++) {
      const ps = docs[d].paras;
      const a = d === p.di ? p.pi : 0, b = nx && d === nx.di ? nx.pi : ps.length;
      w += wc(ps.slice(a, b));
    }
    return w;
  });
  let chosen = points;
  if (points.length) {
    // Pick the deepest TOC level whose sections are still chapter-sized (not sub-heading fragments).
    const medianAt = (d) => { const w = sectionWords(points.filter((p) => p.depth <= d)).sort((x, y) => x - y); return w[Math.floor(w.length / 2)] || 0; };
    let depth = 1;
    for (const floor of [1000, 400, 150]) {
      let found = 0;
      for (let d = maxDepth; d >= 1; d--) if (medianAt(d) >= floor) { found = d; break; }
      if (found) { depth = found; break; }
    }
    chosen = points.filter((p) => p.depth <= depth);
  }

  // --- assemble sections
  const sections = [];
  const slice = (di, from, to) => docs[di].paras.slice(from, to);
  const addSection = (title, paras, firstDoc, extra = {}) => sections.push({ title, paras, firstDoc, types: docs[firstDoc].types, guide: docs[firstDoc].guide, file: docs[firstDoc].path, ...extra });
  const firstPoint = chosen[0];
  // front: spine docs before the first TOC entry
  const frontLimit = firstPoint ? firstPoint.di : docs.length;
  for (let d = 0; d < frontLimit; d++) {
    if (!docs[d].paras.length && !docs[d].types.length && !docs[d].guide) continue;
    addSection(docs[d].firstHeading || (/^(chapter|untitled|document|unknown|index|section\d*)$/i.test(docs[d].htmlTitle || '') ? '' : docs[d].htmlTitle) || '', docs[d].paras, d);
  }
  if (firstPoint && firstPoint.pi > 0 && wc(slice(firstPoint.di, 0, firstPoint.pi)) > 0) addSection('', slice(firstPoint.di, 0, firstPoint.pi), firstPoint.di);
  if (!chosen.length) {
    // no TOC at all: one section per spine document (already added above for all docs)
  } else {
    chosen.forEach((p, i) => {
      const nx = chosen[i + 1];
      let paras = [];
      const endDoc = nx ? nx.di : docs.length - 1;
      let extraSectionsAfter = [];
      for (let d = p.di; d <= endDoc; d++) {
        const a = d === p.di ? p.pi : 0, b = nx && d === nx.di ? nx.pi : docs[d].paras.length;
        const ps = slice(d, a, b);
        if (d > p.di && !(nx && d === nx.di)) {
          // doc not referenced in TOC: absorb unless it clearly isn't chapter text
          const c = classifySection({ title: docs[d].firstHeading || '', types: docs[d].types, guide: docs[d].guide, file: docs[d].path, paras: ps });
          if (!c.include && c.confidence >= 0.7) { extraSectionsAfter.push({ d, ps }); continue; }
          if (extraSectionsAfter.length) { extraSectionsAfter.push({ d, ps, absorbTail: true }); continue; }
        }
        paras = paras.concat(ps);
      }
      addSection(p.title, paras, p.di, { fromToc: true, outlineLevel: p.depth });
      for (const x of extraSectionsAfter) addSection(docs[x.d].firstHeading || '', x.ps, x.d);
    });
  }

  // --- classify
  for (const s of sections) {
    s.words = wc(s.paras);
    if (!s.title) s.title = s.paras.find((p) => p.h)?.t || '';
    Object.assign(s, classifySection(s));
  }
  refineSequence(sections);
  // Merge consecutive tiny included sections without a title into their neighbour
  const out = sections.filter((s) => s.paras.length > 0 || s.title);
  let n = 0;
  for (const s of out) if (!s.title) s.title = s.include ? `Section ${++n}` : s.reason;

  let coverBlob = null;
  if (opf.coverItem && zip.file(opf.coverItem.href)) {
    try { coverBlob = new Blob([await zip.file(opf.coverItem.href).async('uint8array')], { type: opf.coverItem.type || 'image/jpeg' }); } catch {}
  }
  const clean = out.map((s) => ({ title: s.title, kind: s.kind, include: s.include, reason: s.reason, confidence: s.confidence, words: s.words, paras: s.paras.map(({ t, h, page }) => ({ t, ...(h ? { h: 1 } : {}), ...(page ? { page } : {}) })) }));
  return { source: 'epub', title: opf.title, author: opf.author, language: opf.language, cover: coverBlob, sections: clean, hasRealPages: hasPageBreaks };
}
