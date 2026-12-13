import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { html, Icon } from './h.js';
import { Cover, tintOf, Ring } from './components.js';
import { useStore } from '../lib/store.js';
import { library, importJobs, getBook } from '../lib/library.js';
import { player, open as openBook, toggle } from '../lib/player.js';
import { settings } from '../lib/settings.js';
import { engineState, loadEngine, isMock } from '../lib/tts/engine.js';
import * as db from '../lib/db.js';
import { navigate, openNowPlaying, toast } from './ui-state.js';
import { runImport, takeSharedFiles } from './importer.js';
import { fmtDuration, fmtBytes } from '../lib/util.js';
import { renderState } from '../lib/synth.js';
import { overnight, startOvernight, stopOvernight, wakeLockSupported } from '../lib/overnight.js';
import { ACCEPT } from '../lib/formats.js';
import { pack, refreshPack } from '../lib/voicepack.js';
import { isNative, native } from '../lib/native.js';
import { scanDevice, scanDirectoryHandle, scanFileList, fileOf, canPickDirectory } from '../lib/scan.js';

const greet = () => { const h = new Date().getHours(); return h < 5 ? 'Late night' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'; };

export function EngineCard() {
  const e = useStore(engineState);
  const s = useStore(settings, (x) => x.engine);
  const pk = useStore(pack);
  useEffect(() => { refreshPack(); }, []);
  if (isMock() || s !== 'kokoro' || e.status === 'ready') return null;
  const loading = e.status === 'loading';
  // the model is already on this device: nothing to install, it starts by itself
  if (!loading && e.status !== 'error' && pk.modelBytes > 1e6) return null;
  return html`<div class="setup">
    <div class="ic"><${Icon} n="voice" /></div>
    <div class="grow">
      <b>${loading ? 'Installing your voice…' : e.status === 'error' ? 'Voice engine failed to load' : 'Install the voice engine'}</b>
      <div class="dim" style="font-size:12.5px;margin-top:2px">${loading ? e.message : e.status === 'error' ? e.message : 'One-time ~92 MB download. After that everything runs offline on this device.'}</div>
      ${loading && html`<div class="prog" style="margin-top:8px"><i style=${{ width: Math.round(e.progress * 100) + '%' }}></i></div>`}
    </div>
    ${!loading && html`<button class="btn primary sm" onClick=${() => loadEngine(settings.get()).catch((err) => toast(err.message))}>${e.status === 'error' ? 'Retry' : 'Install'}</button>`}
  </div>`;
}

export function Home() {
  const { books, loaded } = useStore(library);
  const p = useStore(player, (s) => ({ bookId: s.bookId, status: s.status, bookPos: s.bookPos, bookDur: s.bookDur, chTitle: s.chTitle }));
  const [stats, setStats] = useState({ today: 0, week: 0 });
  useEffect(() => { db.kvGet('stats').then((st = {}) => { const today = new Date().toISOString().slice(0, 10); let week = 0; for (let i = 0; i < 7; i++) week += st[new Date(Date.now() - i * 864e5).toISOString().slice(0, 10)] || 0; setStats({ today: st[today] || 0, week }); }); }, [p.status]);
  const inProgress = books.filter((b) => b.progress > 0 && b.progress < 0.995);
  const hero = books.find((b) => b.id === p.bookId) || inProgress[0] || books[0];
  const heroProg = hero ? (hero.id === p.bookId && p.bookDur ? p.bookPos / p.bookDur : hero.progress || 0) : 0;
  const playing = p.status === 'playing' || p.status === 'buffering';
  const startHero = async () => { if (hero.id === p.bookId) { openNowPlaying(); return; } await openBook(hero.id, { autoplay: false }); openNowPlaying(); };
  const sample = async () => { try { const r = await fetch('samples/the-salt-lantern.epub'); const f = new File([await r.blob()], 'The Salt Lantern.epub'); await runImport([f], { open: (b) => navigate('/book/' + b.id) }); } catch { toast('Could not load the sample'); } };

  if (!loaded) return html`<div class="view scroll"><div class="page-pad"><div class="skel" style="height:32px;width:200px;margin:12px 0"></div><div class="skel" style="height:150px;border-radius:24px"></div></div></div>`;
  return html`<div class="view scroll ${p.bookId ? 'has-mini' : ''}">
    <div class="glow" style=${{ '--tint': hero ? tintOf(hero) : '255,150,60' }}></div>
    <div style="position:relative">
      <div class="page-pad"><h1 class="title">${greet()}</h1><div class="dim">${books.length ? 'Pick up where you left off.' : 'Your private audiobook studio.'}</div></div>
      <${EngineCard} />
      ${!books.length ? html`
        <div class="empty">
          <div class="logo"><svg width="46" height="46" viewBox="0 0 24 24" fill="#1a1105"><rect x="3" y="10" width="2.4" height="4" rx="1.2"/><rect x="7.3" y="7" width="2.4" height="10" rx="1.2"/><rect x="11.6" y="3" width="2.4" height="18" rx="1.2"/><rect x="15.9" y="6.5" width="2.4" height="11" rx="1.2"/><rect x="20" y="10" width="2.4" height="4" rx="1.2"/></svg></div>
          <h2>Any book, in a voice you choose</h2>
          <p>Add an EPUB or PDF. Murmur finds the real chapters, skips the contents page, copyright and footnotes, then reads it aloud with an AI voice that runs entirely on your phone.</p>
          <div class="col gap12" style="align-items:center">
            <button class="btn primary" onClick=${() => navigate('/import')}><${Icon} n="plus" />Add a book</button>
            <button class="btn ghost" onClick=${sample}><${Icon} n="wand" />Try the sample book</button>
          </div>
        </div>` : html`
        ${hero && html`<div class="hero" onClick=${startHero} role="button" aria-label="Open now playing">
          <${Cover} book=${hero} />
          <div class="col grow" style="justify-content:space-between;min-width:0">
            <div><div class="kick">${hero.id === p.bookId && playing ? 'Now playing' : heroProg > 0 ? 'Continue listening' : 'Start listening'}</div>
              <div class="name clamp2">${hero.title}</div><div class="ch ell">${hero.id === p.bookId && p.chTitle ? p.chTitle : hero.author}</div></div>
            <div><div class="minibar"><i style=${{ width: heroProg * 100 + '%' }}></i></div>
              <div class="row" style="justify-content:space-between;margin-top:10px"><span style="font-size:12.5px;color:rgba(255,255,255,.75)">${Math.round(heroProg * 100)}% complete</span>
                <button class="playfab" style="width:48px;height:48px" aria-label=${playing ? 'Pause' : 'Play'} onClick=${async (e) => { e.stopPropagation(); if (hero.id !== p.bookId) await openBook(hero.id); toggle(); }}><${Icon} n=${hero.id === p.bookId && playing ? 'pause' : 'play'} /></button></div></div>
          </div></div>`}
        <div class="stat-row">
          <div class="stat"><b>${fmtDuration(stats.today)}</b><span>Listened today</span></div>
          <div class="stat"><b>${fmtDuration(stats.week)}</b><span>Last 7 days</span></div>
          <div class="stat"><b>${books.length}</b><span>${books.length === 1 ? 'Book' : 'Books'}</span></div>
        </div>
        ${inProgress.length > 1 && html`<h2 class="sec">Jump back in</h2><div class="hscroll">${inProgress.map((b) => html`<${BookCard} book=${b} />`)}</div>`}
        <h2 class="sec">Your library<small onClick=${() => navigate('/library')} style="cursor:pointer">See all</small></h2>
        <div class="hscroll">${books.slice(0, 12).map((b) => html`<${BookCard} book=${b} />`)}</div>`}
    </div></div>`;
}

export function BookCard({ book, onOpen }) {
  const status = useStore(renderState, (s) => s.byBook[book.id]?.phase);
  return html`<div class="card-book" onClick=${() => (onOpen ? onOpen(book) : navigate('/book/' + book.id))} role="button">
    <${Cover} book=${book} progress=${book.progress} downloaded=${book.offline} />
    <div class="name clamp2">${book.title}</div><div class="by ell">${book.author || (book.source === 'pdf' ? 'PDF' : 'EPUB')}</div></div>`;
}

function OvernightCard({ count }) {
  const o = useStore(overnight);
  const [dim, setDim] = useState(false);
  const pct = o.total ? Math.round(((o.done + (o.running ? 0.5 : 0)) / o.total) * 100) : 0;
  if (!count) return null;
  return html`<div class="job" style="margin:0 20px 14px">
    <div class="row gap12"><div style="width:44px;height:44px;border-radius:14px;background:rgba(255,179,64,.14);color:var(--accent);display:grid;place-items:center;flex:none"><${Icon} n="download" size="24" /></div>
      <div class="grow"><b>${o.running ? 'Converting your library…' : o.finished ? 'Library is ready' : 'Convert all books'}</b>
        <div class="dim" style="font-size:12.5px">${o.running ? `Book ${o.index} of ${o.total}${o.title ? ': ' + o.title : ''}` : o.finished ? `${o.done} ${o.done === 1 ? 'book' : 'books'} ready offline` : 'Prepare every book for instant offline listening. Start it before bed.'}</div></div></div>
    ${o.running && html`<div style="margin-top:12px;height:6px;border-radius:6px;background:var(--card3)"><div style=${'height:100%;border-radius:6px;background:var(--accent);transition:width .4s;width:' + pct + '%'}></div></div>
      <div class="faint" style="font-size:12px;margin-top:8px">${o.wake ? 'Screen is kept awake. ' : wakeLockSupported() ? '' : 'This browser cannot keep the screen awake. '}Keep Murmur open on screen and plug in the charger. Closing it pauses the job, and it resumes when you reopen the app.</div>`}
    ${o.failed.length ? html`<div style="color:var(--warn,#ff7a3d);font-size:12.5px;margin-top:8px">${o.failed.length} failed: ${o.failed.map((f) => f.title).join(', ')}</div>` : null}
    <div class="row gap8" style="margin-top:12px">
      ${o.running ? html`<button class="btn sec" style="flex:1" onClick=${() => setDim(true)}>Dim screen</button><button class="btn sec" onClick=${stopOvernight}>Stop</button>`
        : html`<button class="btn primary" style="flex:1" onClick=${startOvernight}>${o.finished ? 'Run again' : 'Convert all'}</button>`}
    </div>
    ${dim && html`<div onClick=${() => setDim(false)} style="position:fixed;inset:0;z-index:999;background:#000;color:#555;display:grid;place-items:center;text-align:center;font-size:14px;padding:30px">
      <div>${o.running ? `Converting book ${o.index} of ${o.total}` : 'Finished'}<div style="font-size:12px;margin-top:6px">Tap anywhere to wake</div></div></div>`}
  </div>`;
}

export function LibraryView() {
  const { books } = useStore(library);
  const [q, setQ] = useState(''); const [f, setF] = useState('all'); const [list, setList] = useState(false);
  const p = useStore(player, (s) => s.bookId);
  const shown = useMemo(() => books.filter((b) => (!q || (b.title + ' ' + b.author).toLowerCase().includes(q.toLowerCase())) && (f === 'all' || (f === 'progress' && b.progress > 0 && b.progress < 0.995) || (f === 'finished' && (b.progress >= 0.995 || b.finished)) || (f === 'new' && !b.progress) || (f === 'offline' && b.offline))), [books, q, f]);
  return html`<div class="view scroll ${p ? 'has-mini' : ''}">
    <div class="page-pad row" style="justify-content:space-between"><h1 class="title">Library</h1>
      <div class="row gap4"><button class="ibtn ghost" aria-label=${list ? 'Grid view' : 'List view'} onClick=${() => setList(!list)}><${Icon} n=${list ? 'library' : 'list'} /></button><button class="ibtn ghost" aria-label="Add book" onClick=${() => navigate('/import')}><${Icon} n="plus" /></button></div></div>
    <${OvernightCard} count=${books.length} />
    <label class="search"><${Icon} n="search" /><input placeholder="Search your books" value=${q} onInput=${(e) => setQ(e.target.value)} aria-label="Search library" /></label>
    <div class="chips" style="margin-top:12px">${[['all', 'All'], ['progress', 'In progress'], ['new', 'Not started'], ['finished', 'Finished'], ['offline', 'Ready offline']].map(([k, l]) => html`<button class="chip ${f === k ? 'on' : ''}" onClick=${() => setF(k)}>${l}</button>`)}</div>
    <div style="height:14px"></div>
    ${!shown.length ? html`<div class="dim" style="text-align:center;padding:60px 30px">${books.length ? 'No books match.' : 'Nothing here yet.'}<div style="margin-top:16px"><button class="btn primary" onClick=${() => navigate('/import')}><${Icon} n="plus" />Add a book</button></div></div>` :
      list ? shown.map((b) => html`<div class="lrow" onClick=${() => navigate('/book/' + b.id)}><${Cover} book=${b} progress=${b.progress} /><div class="grow"><div style="font-weight:650" class="clamp2">${b.title}</div><div class="dim ell" style="font-size:13px">${b.author}</div><div class="faint" style="font-size:12px;margin-top:4px">${b.chapters.filter((c) => c.include).length} chapters · ${Math.round((b.progress || 0) * 100)}%</div></div></div>`)
      : html`<div class="grid">${shown.map((b) => html`<${BookCard} book=${b} />`)}</div>`}
  </div>`;
}


function Finder() {
  const [state, setState] = useState(null);   // {phase:'scanning'|'done', books, skipped, root}
  const [sel, setSel] = useState(new Set());
  const [flt, setFlt] = useState('all');
  const input = useRef();
  const { books: lib } = useStore(library);
  const have = useMemo(() => new Set(lib.map((b) => (b.fileName || '').toLowerCase() + b.fileSize)), [lib]);
  const isHave = (b) => have.has(b.name.toLowerCase() + b.size);
  const done = (res, root) => { setState({ phase: 'done', ...res, root }); setSel(new Set(res.books.filter((b) => !isHave(b) && (b.kind === 'epub' || b.kind === 'pdf')).map((b) => b.id))); setFlt('all'); };
  const scanPhone = async () => {
    if (!(await native.hasAllFilesAccess())) { toast('Allow "All files access" for Murmur, then come back and tap Scan again'); await native.requestAllFilesAccess(); return; }
    setState({ phase: 'scanning', n: 0 });
    try { done(await scanDevice(), 'this phone'); } catch (e) { toast(e.message); setState(null); }
  };
  const pick = async () => {
    if (isNative()) return scanPhone();
    if (canPickDirectory()) {
      try { const dir = await window.showDirectoryPicker({ mode: 'read' }); setState({ phase: 'scanning', n: 0 }); done(await scanDirectoryHandle(dir, { onProgress: (n) => setState({ phase: 'scanning', n }) }), dir.name); }
      catch (e) { if (e.name !== 'AbortError') { toast(e.message); setState(null); } else setState(null); }
    } else input.current.click();
  };
  const fromInput = (e) => { const fl = [...e.target.files]; e.target.value = ''; if (!fl.length) return; setState({ phase: 'scanning', n: 0 }); setTimeout(() => done(scanFileList(fl), (fl[0].webkitRelativePath || '').split('/')[0] || 'folder'), 30); };
  const shown = state?.books?.filter((b) => flt === 'all' || (flt === 'other' ? !['epub', 'pdf'].includes(b.kind) : b.kind === flt)) || [];
  const toggle = (id) => setSel((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const go = async () => {
    const chosen = state.books.filter((b) => sel.has(b.id));
    setState(null);
    const files = []; for (const b of chosen) { try { files.push(await fileOf(b)); } catch {} }
    runImport(files);
  };
  return html`<div class="job" style="margin-top:12px">
    <div class="row gap12"><div style="width:44px;height:44px;border-radius:14px;background:rgba(255,179,64,.14);color:var(--accent);display:grid;place-items:center;flex:none"><${Icon} n="search" size="24" /></div>
      <div class="grow"><b>Find books on this device</b><div class="dim" style="font-size:12.5px">${isNative() ? 'Murmur searches this phone and lists every EPUB, PDF and other book it finds.' : 'Pick a folder and Murmur lists every EPUB, PDF and other book inside it, including subfolders.'}</div></div></div>
    <input ref=${input} type="file" webkitdirectory directory multiple hidden onChange=${fromInput} />
    ${!state && html`<div style="margin-top:12px"><button class="btn primary sm" onClick=${pick}><${Icon} n="search" />${isNative() ? 'Scan this phone' : 'Scan a folder'}</button></div>`}
    ${state?.phase === 'scanning' && html`<div class="row gap8 dim" style="margin-top:12px;font-size:13px"><div class="spinner" style="width:16px;height:16px;border-width:2px"></div>Looking for books… ${state.n ? state.n + ' found' : ''}</div>`}
    ${state?.phase === 'done' && html`<div class="fade-in" style="margin-top:12px">
      <div style="font-weight:650">${state.books.length ? `Found ${state.books.length} ${state.books.length === 1 ? 'book' : 'books'} in “${state.root}”` : `No books found in “${state.root}”`}</div>
      ${state.skipped.length ? html`<div class="faint" style="font-size:12.5px;margin-top:2px">${state.skipped.length} Kindle/comic ${state.skipped.length === 1 ? 'file was' : 'files were'} skipped (not readable). Convert to EPUB with Calibre.</div>` : null}
      ${state.books.length > 0 && html`
        <div class="chips" style="padding:10px 0 6px">${[['all', 'All'], ['epub', 'EPUB'], ['pdf', 'PDF'], ['other', 'Other']].map(([k, l]) => html`<button class="chip ${flt === k ? 'on' : ''}" onClick=${() => setFlt(k)}>${l}</button>`)}</div>
        <div class="row gap8" style="margin-bottom:6px"><button class="btn sec sm" onClick=${() => setSel(new Set(shown.filter((b) => !isHave(b)).map((b) => b.id)))}>Select all shown</button><button class="btn sec sm" onClick=${() => setSel(new Set())}>None</button></div>
        <div style="max-height:46vh;overflow:auto;margin:0 -14px" class="scroll">${shown.map((b) => html`<div class="track" style="padding:9px 14px" onClick=${() => !isHave(b) && toggle(b.id)}>
          <div class="check ${sel.has(b.id) ? 'on' : ''}" style=${isHave(b) ? 'opacity:.35' : ''}>${sel.has(b.id) && html`<${Icon} n="check" />`}</div>
          <div class="grow"><div class="tt ell" style="font-size:14px">${b.name.replace(/\.[^.]+$/, '')}</div><div class="ss"><span class="badge">${b.label}</span><span>${(b.size / 1048576).toFixed(1)} MB</span>${isHave(b) ? html`<span class="badge good">In library</span>` : null}<span class="ell faint" style="max-width:40%">${b.path.split('/').slice(-2, -1)[0] || ''}</span></div></div></div>`)}</div>
        <div class="row gap8" style="margin-top:12px"><button class="btn primary" style="flex:1" disabled=${!sel.size} onClick=${go}>Import ${sel.size} ${sel.size === 1 ? 'book' : 'books'}</button><button class="btn sec" onClick=${() => setState(null)}>Cancel</button></div>`}
      ${!state.books.length && html`<button class="btn sec sm" style="margin-top:10px" onClick=${pick}>Try another folder</button>`}
    </div>`}
  </div>`;
}

export function ImportView({ query }) {
  const jobs = useStore(importJobs, (s) => s.jobs);
  const [over, setOver] = useState(false);
  const input = useRef();
  const p = useStore(player, (s) => s.bookId);
  useEffect(() => { if (query.get('shared')) takeSharedFiles().then((fs) => fs.length && runImport(fs)); }, []);
  const go = (files) => files.length && runImport(files);
  return html`<div class="view scroll ${p ? 'has-mini' : ''}"
      onDragOver=${(e) => { e.preventDefault(); setOver(true); }} onDragLeave=${() => setOver(false)} onDrop=${(e) => { e.preventDefault(); setOver(false); go([...e.dataTransfer.files]); }}>
    <div class="page-pad"><h1 class="title">Add books</h1><div class="dim">EPUB, PDF, Word, FB2, HTML, Markdown and text. Files never leave your device.</div></div>
    <${Finder} />
    <div class="dropzone ${over ? 'over' : ''}">
      <div style="width:64px;height:64px;border-radius:20px;background:rgba(255,179,64,.14);color:var(--accent);display:grid;place-items:center;margin:0 auto 14px"><${Icon} n="download" size="30" /></div>
      <div style="font-weight:700;font-size:17px">Drop files here</div>
      <div class="dim" style="margin:4px 0 6px">or choose from Files, Downloads or Google Drive</div><div class="faint" style="margin:0 20px 16px;font-size:12.5px">Tip: in your phone's file picker, tap the search icon and type <b>.epub</b> to list every EPUB on the device, then select them all.</div>
      <button class="btn primary" onClick=${() => input.current.click()}><${Icon} n="file" />Choose files</button>
      <input ref=${input} type="file" accept=${ACCEPT} multiple hidden onChange=${(e) => { go([...e.target.files]); e.target.value = ''; }} />
    </div>
    ${jobs.map((j) => html`<div class="job fade-in">
      <div class="row gap12"><div class="grow"><div class="ell" style="font-weight:650">${j.book?.title || j.name}</div><div class="dim" style="font-size:12.5px">${j.phase}</div></div>
        ${j.state === 'working' && html`<div class="spinner"></div>`}${j.state === 'done' && html`<span class="badge good">Ready</span>`}${j.state === 'error' && html`<span class="badge" style="color:var(--bad)">Failed</span>`}</div>
      ${j.state === 'working' && html`<div class="prog" style="margin-top:10px"><i style=${{ width: (j.pct ? j.pct * 100 : 12) + '%' }}></i></div>`}
      ${j.state === 'done' && html`<div style="margin-top:10px;font-size:13.5px"><b>${j.read} chapters</b> will be read. Left out automatically:
        <div class="found">${j.skipped.length ? j.skipped.map((s) => html`<span class="reason">${s}</span>`) : html`<span class="reason">nothing</span>`}</div>
        <div class="row gap8" style="margin-top:12px"><button class="btn primary sm" onClick=${() => navigate('/book/' + j.book.id)}>Open book</button><button class="btn sec sm" onClick=${() => navigate('/book/' + j.book.id + '?edit=1')}>Review chapters</button></div></div>`}
    </div>`)}
    <div class="gtitle">Where do my books come from?</div>
    <div class="group">
      <div class="opt"><div class="l"><b>Files, Downloads & Drive</b><span>Any DRM-free .epub or .pdf. Android's picker includes Google Drive.</span></div></div>
      <div class="opt"><div class="l"><b>Share to Murmur</b><span>Install the app, then use “Share” from a file manager or browser and pick Murmur.</span></div></div>
      <div class="opt"><div class="l"><b>Google Play Books</b><span>Books you uploaded yourself can be exported from Play Books and added here. Purchased books are DRM-locked and can't be read by any app.</span></div></div>
    </div>
  </div>`;
}
