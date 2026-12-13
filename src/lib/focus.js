// "Dim screen" while converting: a black screen with almost nothing drawn, the display at minimum brightness,
// the screen kept awake (so Android keeps the GPU and the page at full priority) and every animation switched off.
import { createStore } from './store.js';
import { native } from './native.js';
import { log } from './log.js';

export const focus = createStore({ on: false, bookId: null });
let lock = null;

async function hold() { try { lock = await navigator.wakeLock?.request('screen'); } catch { lock = null; } }
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && focus.get().on) hold(); });

export async function startFocus(bookId = null) {
  if (focus.get().on) return;
  focus.set({ on: true, bookId });
  document.documentElement.classList.add('focus');
  log('focus', 'on', { bookId });
  await hold();
  native.setBrightness?.(0.01);
}
export function stopFocus() {
  if (!focus.get().on) return;
  focus.set({ on: false, bookId: null });
  document.documentElement.classList.remove('focus');
  try { lock?.release(); } catch {} lock = null;
  native.setBrightness?.(-1);
  log('focus', 'off');
}
/** Let the screen time out normally (used when the work is finished). */
export function releaseWake() { try { lock?.release(); } catch {} lock = null; native.setBrightness?.(-1); }
