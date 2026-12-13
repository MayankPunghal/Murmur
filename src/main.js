import { pack, refreshPack } from './lib/voicepack.js';
import { log } from './lib/log.js';
import { resumeOvernightIfNeeded } from './lib/overnight.js';
import './styles/app.css';
import { render } from 'preact';
import { html } from './ui/h.js';
import { App } from './ui/app.js';
import { loadLibrary, getBook } from './lib/library.js';
import { persist } from './lib/db.js';
import { settings } from './lib/settings.js';
import { loadEngine, engineState, isMock } from './lib/tts/engine.js';
import { open as openBook, play } from './lib/player.js';
import { runImport } from './ui/importer.js';
import { openNowPlaying, navigate } from './ui/ui-state.js';
import * as db from './lib/db.js';

render(html`<${App} />`, document.getElementById('app'));

(async () => {
  log('app', 'start', { v: typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : 'dev' });
  persist();
  const books = await loadLibrary();
  // restore the last session paused, so the mini-player is ready
  const last = books.find((b) => b.lastPlayed) ;
  const q = new URLSearchParams(location.search);
  if (last) await openBook(last.id);
  if (q.get('action') === 'resume' && last) { openNowPlaying(); }
  // warm the voice engine if it was installed before (so playback starts fast)
  engineState.subscribe((s) => { if (s.status === 'ready' && !isMock()) localStorage.setItem('murmur.engine', '1'); });
  if (isMock()) loadEngine(settings.get());
  else if (settings.get().engine === 'kokoro') {
    // start the voice engine in the background whenever the model is already on the device (the flag alone is not reliable across updates)
    refreshPack().then(() => { if (localStorage.getItem('murmur.engine') || pack.get().modelBytes > 1e6) setTimeout(() => loadEngine(settings.get()).catch(() => {}), 600); });
  }
  setTimeout(resumeOvernightIfNeeded, 1500);
  // PWA file handler (open .epub/.pdf with Murmur)
  window.launchQueue?.setConsumer?.(async (p) => { const files = await Promise.all((p.files || []).map((h) => h.getFile())); if (files.length) { navigate('/import'); runImport(files); } });
})();

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js', { scope: './' }).then(async () => {
    await navigator.serviceWorker.ready;
    // first load: the SW now controls the page; reload once so it gets cross-origin isolation (multithreaded WASM)
    if (!self.crossOriginIsolated && !sessionStorage.getItem('murmur.coi')) { sessionStorage.setItem('murmur.coi', '1'); location.reload(); }
  }).catch(console.warn);
}
