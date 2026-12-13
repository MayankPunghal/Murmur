// Everything that isn't EPUB or PDF: plain text, Markdown, HTML, FictionBook (FB2), Word (DOCX).
// Each parser returns the same shape as parseEpub / parsePdf.
import JSZip from 'jszip';
import { classifySection, refineSequence } from './classify.js';
import { splitSections } from './pdf.js';
import { parseDoc, extractDoc } from './epub.js';

export const FORMATS = {
  epub: { label: 'EPUB', rank: 0 }, pdf: { label: 'PDF', rank: 1 }, docx: { label: 'Word', rank: 2 }, fb2: { label: 'FB2', rank: 3 },
  html: { label: 'HTML', rank: 4 }, md: { label: 'Markdown', rank: 5 }, txt: { label: 'Text', rank: 6 },
};
const EXT = { epub: 'epub', pdf: 'pdf', docx: 'docx', fb2: 'fb2', html: 'html', htm: 'html', xhtml: 'html', md: 'md', markdown: 'md', txt: 'txt', text: 'txt' };
export const SUPPORTED_EXT = Object.keys(EXT);
export const ACCEPT = SUPPORTED_EXT.map((e) => '.' + e).join(',') + ',application/epub+zip,application/pdf';
export const extOf = (name = '') => (name.match(/\.([a-z0-9]+)$/i)?.[1] || '').toLowerCase();
export const kindFromName = (name) => EXT[extOf(name)] || null;
/** Formats people have that we cannot read (so we can say so instead of silently ignoring them). */
export const UNSUPPORTED_EXT = ['mobi', 'azw', 'azw3', 'kfx', 'djvu', 'cbz', 'cbr', 'lit', 'ibooks'];

export async function detectKind(buf, name) {
  const u = new Uint8Array(buf.slice(0, 8));
  if (u[0] === 0x25 && u[1] === 0x50 && u[2] === 0x44 && u[3] === 0x46) return 'pdf';
  const byName = kindFromName(name);
  if (u[0] === 0x50 && u[1] === 0x4b) {
    if (byName === 'epub' || byName === 'docx') return byName;
    try { const z = await JSZip.loadAsync(buf); if (z.file('META-INF/container.xml')) return 'epub'; if (z.file('word/document.xml')) return 'docx'; } catch {}
    return null;
  }
  return byName && !['epub', 'docx', 'pdf'].includes(byName) ? byName : null;
}

function finish(sections) {
  for (const s of sections) {
    s.words = s.paras.reduce((n, p) => n + (p.t.match(/\S+/g) || []).length, 0);
    Object.assign(s, classifySection({ title: s.title, paras: s.paras, fromToc: s.fromToc }));
    if (!s.title) s.title = s.include ? '' : s.reason;
  }
  refineSequence(sections);
  let n = 0;
  for (const s of sections) if (!s.title) s.title = `Section ${++n}`;
  return sections.map((s) => ({ title: s.title, kind: s.kind, include: s.include, reason: s.reason, confidence: s.confidence, words: s.words, paras: s.paras }));
}
const book = (source, title, author, sections, language = 'en') => ({ source, title, author, language, cover: null, hasRealPages: false, sections: finish(sections) });

// ---------- plain text / markdown ----------
const GUT_START = /^\s*\*{3}\s*START OF (THE|THIS) PROJECT GUTENBERG EBOOK.*\*{3}\s*$/im;
const GUT_END = /^\s*\*{3}\s*END OF (THE|THIS) PROJECT GUTENBERG EBOOK.*\*{3}\s*$/im;
const decode = (buf) => { const u = new Uint8Array(buf); let enc = 'utf-8'; if (u[0] === 0xff && u[1] === 0xfe) enc = 'utf-16le'; else if (u[0] === 0xfe && u[1] === 0xff) enc = 'utf-16be'; try { return new TextDecoder(enc, { fatal: enc === 'utf-8' }).decode(u); } catch { return new TextDecoder('windows-1252').decode(u); } };

export function parseText(raw, { md = false, fileName = '' } = {}) {
  let text = raw.replace(/^﻿/, '').replace(/\r\n?/g, '\n');
  let title = '', author = '';
  const m = text.match(/^\s*Title:\s*(.+)$/im), a = text.match(/^\s*Author:\s*(.+)$/im);
  if (m) title = m[1].trim(); if (a) author = a[1].trim();
  const s = text.search(GUT_START);
  if (s >= 0) { text = text.slice(text.indexOf('\n', s) + 1); const e = text.search(GUT_END); if (e >= 0) text = text.slice(0, e); }
  const blocks = text.split(/\n\s*\n+/);
  const paras = [];
  for (let b of blocks) {
    b = b.replace(/\s+$/g, '');
    if (!b.trim()) continue;
    const lines = b.split('\n').map((l) => l.trim()).filter(Boolean);
    if (md) {
      const h = lines[0].match(/^(#{1,6})\s+(.*?)\s*#*$/);
      if (h && lines.length === 1) { paras.push({ t: h[2].replace(/[*_`]/g, ''), h: 1, lvl: h[1].length }); if (!title && h[1].length === 1) title = h[2]; continue; }
      if (/^(```|~~~|\|)/.test(lines[0]) || /^[-*_]{3,}$/.test(lines[0])) continue;       // code, tables, rules
    }
    const joined = lines.join(' ').replace(/[*_`]|!\[[^\]]*\]\([^)]*\)/g, '').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/^[>\-*+]\s+/, '').replace(/\s+/g, ' ');
    if (!joined.trim()) continue;
    // short stand-alone lines that look like headings (CHAPTER I, THE END, ALL CAPS)
    const isHead = lines.length === 1 && joined.length < 70 && (/^(chapter|part|book|prologue|epilogue|introduction|preface|foreword|afterword|appendix|section|act|canto)\b/i.test(joined) || (/^[^a-z]*[A-Z]{3}[^a-z]*$/.test(joined) && joined.length > 3));
    paras.push({ t: joined, ...(isHead ? { h: 1 } : {}) });
  }
  if (!title) title = fileName.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
  const secs = splitSections(paras, null, 0);
  return book(md ? 'md' : 'txt', title, author, secs);
}

// ---------- HTML ----------
export function parseHtml(str, { fileName = '' } = {}) {
  const doc = parseDoc(str, 'text/html');
  const ex = extractDoc(doc, fileName);
  const title = (doc.querySelector('title')?.textContent || ex.firstHeading || fileName.replace(/\.[^.]+$/, '')).trim();
  const author = doc.querySelector('meta[name=author]')?.getAttribute('content') || '';
  const paras = ex.paras.map(({ t, h }) => ({ t, ...(h ? { h: 1 } : {}) }));
  return book('html', title, author, splitSections(paras, null, 0));
}

// ---------- FictionBook 2 ----------
export function parseFb2(str, { fileName = '' } = {}) {
  const doc = parseDoc(str, 'application/xml');
  const txt = (el) => (el?.textContent || '').replace(/\s+/g, ' ').trim();
  const title = txt(doc.querySelector('title-info > book-title')) || fileName.replace(/\.[^.]+$/, '');
  const ai = doc.querySelector('title-info > author');
  const author = ai ? [ai.querySelector('first-name'), ai.querySelector('middle-name'), ai.querySelector('last-name')].map(txt).filter(Boolean).join(' ') : '';
  const language = txt(doc.querySelector('title-info > lang')) || 'en';
  const bodies = [...doc.querySelectorAll('body')].filter((b) => !/notes|comments/i.test(b.getAttribute('name') || ''));
  const secs = [];
  const collect = (sec) => {
    const subs = [...sec.children].filter((c) => c.localName === 'section');
    const own = [];
    let t = '';
    for (const c of sec.children) {
      const n = c.localName;
      if (n === 'title') { t = txt(c); own.push({ t, h: 1 }); }
      else if (n === 'p' || n === 'subtitle' || n === 'epigraph' || n === 'cite' || n === 'poem') { const x = txt(c); if (x) own.push({ t: x, ...(n === 'subtitle' ? { h: 1 } : {}) }); }
    }
    if (own.some((p) => !p.h) || !subs.length) secs.push({ title: t, paras: own, fromToc: !!t });
    subs.forEach(collect);
  };
  for (const body of bodies) for (const sec of [...body.children].filter((c) => c.localName === 'section')) collect(sec);
  if (!secs.length) return parseText(txt(doc.documentElement), { fileName });
  return book('fb2', title, author, secs, language);
}

// ---------- Word (DOCX) ----------
export async function parseDocx(buf, { fileName = '' } = {}) {
  const zip = await JSZip.loadAsync(buf);
  const xml = await zip.file('word/document.xml').async('string');
  const doc = parseDoc(xml, 'application/xml');
  const paras = [];
  for (const p of doc.getElementsByTagName('w:p')) {
    const style = p.getElementsByTagName('w:pStyle')[0]?.getAttribute('w:val') || '';
    let t = '';
    for (const n of p.getElementsByTagName('w:t')) t += n.textContent;
    t = t.replace(/\s+/g, ' ').trim();
    if (!t) continue;
    const lvl = /^(Heading|Title)(\d?)/i.exec(style);
    paras.push({ t, ...(lvl ? { h: 1, lvl: lvl[1].toLowerCase() === 'title' ? 0 : +lvl[2] || 1 } : {}) });
  }
  let title = '', author = '';
  try { const core = parseDoc(await zip.file('docProps/core.xml').async('string'), 'application/xml'); title = (core.getElementsByTagName('dc:title')[0]?.textContent || '').trim(); author = (core.getElementsByTagName('dc:creator')[0]?.textContent || '').trim(); } catch {}
  if (!title) title = paras.find((p) => p.lvl === 0)?.t || fileName.replace(/\.[^.]+$/, '');
  // split at the highest heading level that yields chapter-sized parts
  const levels = [...new Set(paras.filter((p) => p.lvl >= 1).map((p) => p.lvl))].sort();
  let secs = null;
  for (const lv of levels) {
    const idx = paras.map((p, i) => (p.lvl === lv ? i : -1)).filter((i) => i >= 0);
    if (idx.length >= 3) {
      secs = [];
      if (idx[0] > 0) secs.push({ title: '', paras: paras.slice(0, idx[0]) });
      idx.forEach((i, k) => secs.push({ title: paras[i].t, paras: paras.slice(i, idx[k + 1] ?? paras.length), fromToc: true }));
      break;
    }
  }
  return book('docx', title, author, secs || splitSections(paras, null, 0));
}

/** Parse any supported book. */
export async function parseAny(buf, name, kind, onProgress) {
  if (kind === 'docx') return parseDocx(buf, { fileName: name });
  const text = decode(buf);
  if (kind === 'fb2') return parseFb2(text, { fileName: name });
  if (kind === 'html') return parseHtml(text, { fileName: name });
  return parseText(text, { md: kind === 'md', fileName: name });
}
