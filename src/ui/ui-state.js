// UI-only state: overlays (Now Playing, sheets), toasts, routing helpers.
import { createStore } from '../lib/store.js';

export const ui = createStore({ overlays: [], toast: null });
let toastT;
export function toast(msg, ms = 2600) { clearTimeout(toastT); ui.set({ toast: { msg, id: Date.now() } }); toastT = setTimeout(() => ui.set({ toast: null }), ms); }

export function openOverlay(o) {
  history.pushState({ overlay: o.type + (o.name || '') }, '');
  ui.set((s) => ({ overlays: [...s.overlays, { ...o, id: Date.now() + Math.random() }] }));
}
export function closeOverlay() {
  if (!ui.get().overlays.length) return;
  history.back();
}
export const openSheet = (name, props = {}) => openOverlay({ type: 'sheet', name, props });
export const openReader = (id) => { if (!ui.get().overlays.some((o) => o.type === 'reader')) openOverlay({ type: 'reader', props: { id } }); };
export const openNowPlaying = () => { if (!ui.get().overlays.some((o) => o.type === 'np')) openOverlay({ type: 'np' }); };
window.addEventListener('popstate', () => ui.set((s) => ({ overlays: s.overlays.slice(0, -1) })));

export function navigate(path) { location.hash = '#' + path; }
export function route() {
  const [p, q] = (location.hash.slice(1) || '/').split('?');
  return { parts: p.split('/').filter(Boolean), query: new URLSearchParams(q || '') };
}
