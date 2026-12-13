// Library: import books, persistent catalog, page mapping.
import * as db from './db.js';
import { createStore } from './store.js';
import { parseEpub } from './epub.js';
import { detectKind, parseAny, extOf, UNSUPPORTED_EXT } from './formats.js';
import { uid } from './util.js';
import { dominantColor, generatedCover, generatedColor } from './art.js';

export const library = createStore({ books: [], loaded: false });
export const importJobs = createStore({ jobs: [] });

export async function loadLibrary() {
  const books = await db.all('books');
  books.sort((a, b) => (b.lastPlayed || b.addedAt) - (a.lastPlayed || a.addedAt));
  library.set({ books, loaded: true });
  return books;
}
export const getBook = (id) => library.get().books.find((b) => b.id === id);
export async function saveBook(b) {
  await db.put('books', b);
  const books = library.get().books.filter((x) => x.id !== b.id).concat(b);
  books.sort((x, y) => (y.lastPlayed || y.addedAt) - (x.lastPlayed || x.addedAt));
  library.set({ books });
}

async function shrinkCover(blob, max = 640) {
  if (!blob) return null;
  try {
    const bmp = await createImageBitmap(blob);
    const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    const out = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.88));
    return { blob: out, ratio: bmp.height / bmp.width };
  } catch { return null; }
}

const ESTIMATE_WPP = 275;

export async function importFile(file, onProgress = () => {}) {
  const buf = await file.arrayBuffer();
  const kind = await detectKind(buf, file.name);
  if (!kind) {
    const e = extOf(file.name);
    throw new Error(UNSUPPORTED_EXT.includes(e) ? `.${e} files (Kindle and comic formats) can't be read. Convert the book to EPUB first, for example with Calibre.` : 'Unsupported file. Murmur reads EPUB, PDF, Word, FB2, HTML, Markdown and text files.');
  }
  let parsed;
  if (kind === 'epub') parsed = await parseEpub(buf, onProgress);
  else if (kind === 'pdf') { const { parsePdf } = await import('./pdf.js'); parsed = await parsePdf(buf, { fileName: file.name, onProgress }); }
  else parsed = await parseAny(buf, file.name, kind, onProgress);
  onProgress({ phase: 'saving' });

  // Drop sections that carry no text at all
  const secs = parsed.sections.filter((s) => s.paras.length > 0);
  if (!secs.some((s) => s.include)) {
    // Never end up with an empty book: fall back to reading everything with text.
    secs.forEach((s) => { if (s.words > 40) { s.include = true; s.reason = 'Included (no chapters detected)'; } });
  }
  if (!secs.length) throw new Error('No readable text was found in this file.');

  const id = uid();
  let cum = 0, lastReal = 0;
  const chapters = secs.map((s) => {
    const pages = s.paras.map((p) => parseInt(p.page, 10)).filter((n) => Number.isFinite(n));
    const est = Math.max(1, Math.ceil(s.words / ESTIMATE_WPP));
    let pageStart, pageEnd;
    if (parsed.hasRealPages) {
      // real printed pages; chapters without labels continue from the previous page
      pageStart = pages.length ? Math.min(...pages) : Math.max(1, lastReal);
      pageEnd = pages.length ? Math.max(...pages) : pageStart + est - 1;
      lastReal = Math.max(lastReal, pageEnd);
    } else {
      pageStart = Math.floor(cum / ESTIMATE_WPP) + 1;
      pageEnd = Math.max(pageStart, Math.ceil((cum + s.words) / ESTIMATE_WPP));
    }
    cum += s.words;
    return { title: s.title, kind: s.kind, include: s.include, auto: s.include, reason: s.reason, words: s.words, pageStart, pageEnd };
  });
  const words = chapters.reduce((n, c) => n + (c.include ? c.words : 0), 0);
  const covered = await shrinkCover(parsed.cover);
  const color = covered ? await dominantColor(covered.blob) : generatedColor(parsed.title || file.name);
  const book = {
    id, title: parsed.title || file.name.replace(/\.\w+$/, ''), author: parsed.author || '', source: parsed.source, language: parsed.language,
    addedAt: Date.now(), lastPlayed: 0, cover: covered?.blob || null, color: color || null, words, chapters,
    pageCount: parsed.pageCount || (parsed.hasRealPages ? Math.max(...chapters.map((c) => c.pageEnd)) : Math.max(1, Math.ceil(chapters.reduce((n, c) => n + c.words, 0) / ESTIMATE_WPP))),
    realPages: !!parsed.hasRealPages, fileName: file.name, fileSize: file.size, stripped: parsed.removed || null,
  };
  for (let i = 0; i < secs.length; i++) await db.put('texts', secs[i].paras, `${id}:${i}`);
  await saveBook(book);
  return book;
}

export async function getParas(bookId, ch) { return (await db.get('texts', `${bookId}:${ch}`)) || []; }

export async function setChapterInclude(bookId, ch, include) {
  const b = getBook(bookId); if (!b) return;
  const chapters = b.chapters.map((c, i) => (i === ch ? { ...c, include } : c));
  await saveBook({ ...b, chapters, words: chapters.reduce((n, c) => n + (c.include ? c.words : 0), 0) });
}
export async function resetChapters(bookId) {
  const b = getBook(bookId); if (!b) return;
  const chapters = b.chapters.map((c) => ({ ...c, include: c.auto }));
  await saveBook({ ...b, chapters, words: chapters.reduce((n, c) => n + (c.include ? c.words : 0), 0) });
}
export async function removeBook(id) {
  await db.deleteBook(id);
  library.set({ books: library.get().books.filter((b) => b.id !== id) });
}
export async function patchBook(id, patch) { const b = getBook(id); if (b) await saveBook({ ...b, ...patch }); }

export const includedChapters = (b) => b.chapters.map((c, i) => (c.include ? i : -1)).filter((i) => i >= 0);
export function nextIncluded(b, ch, dir = 1) {
  for (let i = ch + dir; i >= 0 && i < b.chapters.length; i += dir) if (b.chapters[i].include) return i;
  return -1;
}
export const firstIncluded = (b) => includedChapters(b)[0] ?? 0;

/** Page label for chapter start/end (real or estimated). */
export function chapterForPage(b, page) {
  let best = -1;
  b.chapters.forEach((c, i) => { if (c.include && c.pageStart <= page) best = i; });
  return best < 0 ? firstIncluded(b) : best;
}
export async function paraForPage(b, ch, page) {
  const paras = await getParas(b.id, ch);
  const c = b.chapters[ch];
  if (b.realPages) {
    const idx = paras.findIndex((p) => parseInt(p.page, 10) >= page);
    return idx < 0 ? 0 : idx;
  }
  const targetWords = Math.max(0, (page - c.pageStart) * ESTIMATE_WPP);
  let acc = 0;
  for (let i = 0; i < paras.length; i++) { if (acc >= targetWords) return i; acc += (paras[i].t.match(/\S+/g) || []).length; }
  return Math.max(0, paras.length - 1);
}
export function pageOf(b, ch, paraIdx, paras) {
  const c = b.chapters[ch];
  if (!c) return 1;
  if (b.realPages && paras?.[paraIdx]) { const n = parseInt(paras[paraIdx].page, 10); if (Number.isFinite(n)) return n; return c.pageStart; }
  if (!paras?.length) return c.pageStart;
  let w = 0;
  for (let i = 0; i < Math.min(paraIdx, paras.length); i++) w += (paras[i].t.match(/\S+/g) || []).length;
  return c.pageStart + Math.floor(w / ESTIMATE_WPP);
}

export { generatedCover };
