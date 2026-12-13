// Runs Kokoro-82M (ONNX) off the main thread. WebGPU when asked and available, else multithreaded WASM.
import { KokoroTTS } from 'kokoro-js';
import { env } from '@huggingface/transformers';

let tts = null;
const post = (m, tr) => self.postMessage(m, tr || []);
const L = (msg, d) => post({ t: 'log', msg, d });

async function init({ ortBase, device, dtype, threads }) {
  env.allowLocalModels = false;
  env.useBrowserCache = true;
  env.backends.onnx.wasm.wasmPaths = ortBase;
  env.backends.onnx.wasm.numThreads = threads || (self.crossOriginIsolated ? Math.max(1, Math.min(4, (self.navigator.hardwareConcurrency || 4) - 1)) : 1);
  const files = new Map();
  const progress_callback = (p) => {
    if (p.status === 'progress' && p.total) { files.set(p.file, { loaded: p.loaded, total: p.total }); let l = 0, t = 0; files.forEach((v) => { l += v.loaded; t += v.total; }); post({ t: 'progress', loaded: l, total: t, file: p.file }); }
    else if (p.status === 'ready' || p.status === 'done') post({ t: 'progress', file: p.file, done: true });
  };
  const load = (d, q) => KokoroTTS.from_pretrained('onnx-community/Kokoro-82M-v1.0-ONNX', { dtype: q, device: d, progress_callback });
  let used = { device, dtype };
  L('init', { device, dtype, webgpuInWorker: 'gpu' in self.navigator, isolated: !!self.crossOriginIsolated, threads: env.backends.onnx.wasm.numThreads, cores: self.navigator.hardwareConcurrency });
  const t0 = Date.now();
  try {
    if (device === 'webgpu' && !('gpu' in self.navigator)) throw new Error('WebGPU unavailable');
    tts = await load(device, device === 'webgpu' && dtype === 'q8' ? 'fp32' : dtype);
    // warm-up (also verifies the backend really works)
    await tts.generate('Ready.', { voice: 'af_heart', speed: 1 });
    L('engine ready', { device, ms: Date.now() - t0 });
  } catch (e) {
    L('first attempt failed', { device, error: String(e?.message || e), stack: String(e?.stack || '').split('\n').slice(0, 3).join(' | ') });
    if (device === 'webgpu') { used = { device: 'wasm', dtype: 'q8', fellBack: String(e?.message || e) }; tts = await load('wasm', 'q8'); await tts.generate('Ready.', { voice: 'af_heart', speed: 1 }); L('fallback ready', { device: 'wasm', ms: Date.now() - t0 }); }
    else throw e;
  }
  post({ t: 'ready', ...used, threads: env.backends.onnx.wasm.numThreads, isolated: !!self.crossOriginIsolated });
}

self.onmessage = async (ev) => {
  const m = ev.data;
  try {
    if (m.t === 'init') await init(m);
    else if (m.t === 'gen') {
      const a = await tts.generate(m.text, { voice: m.voice, speed: m.speed });
      const pcm = a.audio instanceof Float32Array ? a.audio : Float32Array.from(a.audio);
      post({ t: 'audio', id: m.id, pcm, sr: a.sampling_rate || 24000 }, [pcm.buffer]);
    }
  } catch (e) {
    post({ t: m.t === 'gen' ? 'fail' : 'error', id: m.id, message: String(e?.message || e) });
  }
};
