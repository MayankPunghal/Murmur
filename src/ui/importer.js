import { importFile, importJobs, saveBook } from '../lib/library.js';
import { toast } from './ui-state.js';
import { uid } from '../lib/util.js';

const PHASES = { reading: 'Reading the book', analysing: 'Cleaning headers, footers & page numbers', saving: 'Saving to your library' };

export async function runImport(files, { open } = {}) {
  const out = [];
  for (const file of files) {
    const id = uid();
    const upd = (patch) => importJobs.set((s) => ({ jobs: s.jobs.map((j) => (j.id === id ? { ...j, ...patch } : j)) }));
    importJobs.set((s) => ({ jobs: [{ id, name: file.name, phase: 'Opening…', pct: 0, state: 'working' }, ...s.jobs] }));
    try {
      const book = await importFile(file, (p) => upd({ phase: PHASES[p.phase] || 'Working…', pct: p.n ? p.i / p.n : undefined }));
      const read = book.chapters.filter((c) => c.include), skipped = book.chapters.filter((c) => !c.include);
      upd({ state: 'done', book, phase: 'Ready', pct: 1, read: read.length, skipped: skipped.map((c) => c.reason === 'Chapter' ? c.title : c.reason) });
      out.push(book);
    } catch (e) {
      console.error(e);
      upd({ state: 'error', phase: e.message || 'Import failed' });
      toast(e.message || 'Import failed');
    }
  }
  if (out.length === 1 && open) open(out[0]);
  return out;
}

/** Files shared into the PWA via the Web Share Target (stashed by the service worker). */
export async function takeSharedFiles() {
  try {
    const cache = await caches.open('murmur-share');
    const reqs = await cache.keys();
    const files = [];
    for (const r of reqs) {
      const res = await cache.match(r);
      const name = decodeURIComponent(res.headers.get('x-name') || 'shared.epub');
      files.push(new File([await res.blob()], name, { type: res.headers.get('content-type') || '' }));
      await cache.delete(r);
    }
    return files;
  } catch { return []; }
}
