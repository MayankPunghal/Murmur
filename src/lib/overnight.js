// "Convert whole library": renders every book one after another and keeps the screen awake so the phone does not freeze the page.
import { log } from './log.js';
import { createStore } from './store.js';
import { library } from './library.js';
import { settings } from './settings.js';
import { loadEngine, isMock, setGpuLoad } from './tts/engine.js';
import { native, isNative } from './native.js';
import { renderBook, cancelRender, renderState } from './synth.js';

const FLAG = 'murmur.overnight';
export const overnight = createStore({ running: false, index: 0, total: 0, title: '', done: 0, failed: [], finished: false, wake: false });
let stop = false, lock = null;

async function acquire() {
  try { lock = await navigator.wakeLock?.request('screen'); overnight.set({ wake: !!lock }); lock?.addEventListener('release', () => overnight.set({ wake: false })); } catch { overnight.set({ wake: false }); }
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && overnight.get().running) acquire(); });

export const wakeLockSupported = () => 'wakeLock' in navigator;

export async function startOvernight() {
  if (overnight.get().running) return;
  stop = false;
  localStorage.setItem(FLAG, '1');
  log('overnight', 'start');
  const queue = library.get().books.filter((b) => b.chapters?.some((c) => c.include));
  overnight.set({ running: true, index: 0, total: queue.length, title: '', done: 0, failed: [], finished: false });
  await acquire();
  setGpuLoad('full');   // nobody is using the phone overnight: no resting between sentences
  if (isNative()) { await native.keepAliveStart({ title: 'Converting your library', text: 'Starting…', progress: 0 }); if (!(await native.batteryUnrestricted())) native.requestBatteryExemption(); }
  try { if (!isMock()) await loadEngine(settings.get()); }
  catch (e) { overnight.set({ running: false, failed: [{ title: 'Voice engine', error: e.message }] }); localStorage.removeItem(FLAG); lock?.release(); if (isNative()) native.keepAliveStop(); return; }
  for (let i = 0; i < queue.length && !stop; i++) {
    const b = queue[i];
    overnight.set({ index: i + 1, title: b.title });
    if (isNative()) native.keepAliveUpdate({ title: `Converting book ${i + 1} of ${queue.length}`, text: b.title, progress: Math.round((i / queue.length) * 100) });
    await renderBook(b.id);                       // skips sentences that are already rendered, so a restart resumes
    const st = renderState.get().byBook[b.id];
    if (st?.phase === 'error') overnight.set((o) => ({ failed: [...o.failed, { title: b.title, error: st.error }] }));
    else if (!stop) overnight.set((o) => ({ done: o.done + 1 }));
  }
  localStorage.removeItem(FLAG);
  setGpuLoad(settings.get().gpuLoad);
  if (isNative()) native.keepAliveStop();
  try { await lock?.release(); } catch {}
  log('overnight', stop ? 'stopped' : 'finished', overnight.get());
  overnight.set({ running: false, finished: !stop, title: '' });
  if (!stop && 'Notification' in window && Notification.permission === 'granted') new Notification('Murmur', { body: 'Your library is ready to listen offline.' });
}

export function stopOvernight() {
  stop = true; setGpuLoad(settings.get().gpuLoad); if (isNative()) native.keepAliveStop(); localStorage.removeItem(FLAG);
  library.get().books.forEach((b) => cancelRender(b.id));
}

/** If the page was closed or killed mid-run, pick up again when the app is next opened. */
export function resumeOvernightIfNeeded() { if (localStorage.getItem(FLAG) === '1') startOvernight(); }
