// Manage the voice files stored on this device: the Kokoro model (Cache "transformers-cache") and each voice (Cache "kokoro-voices").
import { VOICES } from './settings.js';
import { unloadEngine } from './tts/engine.js';
import { createStore } from './store.js';

const BASE = 'https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX/resolve/main/';
export const voiceUrl = (id) => `${BASE}voices/${id}.bin`;
const isModelUrl = (u) => u.includes('Kokoro-82M');

async function sizeOf(res) {
  const n = Number(res.headers.get('content-length'));
  return n > 0 ? n : (await res.clone().blob()).size;
}

/** What is stored right now: model size and which voices are downloaded. */
export async function packStatus() {
  const voices = {}; let modelBytes = 0;
  try {
    const vc = await caches.open('kokoro-voices');
    for (const id of Object.keys(VOICES)) { const r = await vc.match(voiceUrl(id)); if (r) voices[id] = await sizeOf(r); }
    const mc = await caches.open('transformers-cache');
    for (const req of await mc.keys()) if (isModelUrl(req.url)) { const r = await mc.match(req); if (r) modelBytes += await sizeOf(r); }
  } catch {}
  return { voices, modelBytes, voiceBytes: Object.values(voices).reduce((a, b) => a + b, 0) };
}

/** Download voices one at a time so each shows up as soon as it is ready. */
export async function downloadVoices(ids, onProgress = () => {}, signal) {
  const vc = await caches.open('kokoro-voices');
  let i = 0;
  for (const id of ids) {
    if (signal?.aborted) break;
    if (!(await vc.match(voiceUrl(id)))) {
      const r = await fetch(voiceUrl(id), { signal });
      if (!r.ok) throw new Error(`Could not download ${VOICES[id]?.[0] || id} (HTTP ${r.status})`);
      await vc.put(voiceUrl(id), r);
    }
    onProgress(++i, ids.length);
  }
}

export async function deleteVoice(id) { await (await caches.open('kokoro-voices')).delete(voiceUrl(id)); }
export async function deleteAllVoices() { await caches.delete('kokoro-voices'); }

/** Remove the speech model itself. The voice engine is stopped first. */
export async function deleteModel() {
  unloadEngine();
  const mc = await caches.open('transformers-cache');
  for (const req of await mc.keys()) if (isModelUrl(req.url)) await mc.delete(req);
}

/** Shared, always-current view of what is stored (used by Settings and the voice picker). */
export const pack = createStore({ voices: {}, modelBytes: 0, voiceBytes: 0, ready: false });
export const refreshPack = async () => pack.set({ ...(await packStatus()), ready: true });
