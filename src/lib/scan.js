// Finds readable books inside a folder the user picked (recursively).
import { native } from './native.js';
import { kindFromName, extOf, UNSUPPORTED_EXT, FORMATS } from './formats.js';

const SKIP_DIR = /^(\.|node_modules$|cache$|thumbnails?$|\$recycle|lost\+found|\.trash)/i;
const BOOKISH_MIN = { txt: 40e3, md: 40e3, html: 40e3 };   // don't list every readme / web page as a book

function consider(name, size, path, source, out, skipped) {
  const ext = extOf(name);
  const kind = kindFromName(name);
  if (kind) {
    if (size < (BOOKISH_MIN[kind] ?? 2e3)) return;
    out.push({ id: path + '|' + size, name, path, size, kind, label: FORMATS[kind].label, source });
  } else if (UNSUPPORTED_EXT.includes(ext)) skipped.push({ name, ext });
}

/** Chrome / Edge / Android with the File System Access API. */
export async function scanDirectoryHandle(root, { maxDepth = 8, onProgress = () => {} } = {}) {
  const books = [], skipped = [];
  let seen = 0;
  async function walk(dir, path, depth) {
    for await (const [name, h] of dir.entries()) {
      if (h.kind === 'directory') { if (depth < maxDepth && !SKIP_DIR.test(name)) await walk(h, path + name + '/', depth + 1); continue; }
      seen++;
      if (!kindFromName(name) && !UNSUPPORTED_EXT.includes(extOf(name))) continue;
      const f = await h.getFile();
      consider(name, f.size, path + name, h, books, skipped);
      if (books.length && seen % 25 === 0) onProgress(books.length);
    }
  }
  await walk(root, root.name + '/', 0);
  return finalize(books, skipped);
}

/** Any browser: the <input webkitdirectory> file list. */
export function scanFileList(files) {
  const books = [], skipped = [];
  for (const f of files) {
    const rel = f.webkitRelativePath || f.name;
    if (rel.split('/').slice(0, -1).some((d) => SKIP_DIR.test(d) && d !== rel.split('/')[0])) continue;
    consider(f.name, f.size, rel, f, books, skipped);
  }
  return finalize(books, skipped);
}

function finalize(books, skipped) {
  // collapse duplicates (same file name and size in different folders)
  const seen = new Set();
  const uniq = books.filter((b) => { const k = b.name.toLowerCase() + b.size; if (seen.has(k)) return false; seen.add(k); return true; });
  uniq.sort((a, b) => FORMATS[a.kind].rank - FORMATS[b.kind].rank || a.name.localeCompare(b.name));
  return { books: uniq, skipped, duplicates: books.length - uniq.length };
}

/** Android app only: list every book in shared storage (needs "All files access"). */
export async function scanDevice() {
  const r = await native.scanBooks();
  const books = [], skipped = [];
  for (const f of r.books) { const kind = kindFromName(f.name); if (kind) books.push({ id: f.path + '|' + f.size, name: f.name, path: f.path.replace(/^\/storage\/emulated\/0\//, ''), size: f.size, kind, label: FORMATS[kind].label, source: { nativePath: f.path } }); }
  for (let i = 0; i < r.skipped; i++) skipped.push({});
  return finalize(books, skipped);
}

export const fileOf = async (b) => (b.source instanceof File ? b.source : b.source.nativePath ? native.readFile(b.source.nativePath, b.name) : b.source.getFile());
export const canPickDirectory = () => typeof window.showDirectoryPicker === 'function';
