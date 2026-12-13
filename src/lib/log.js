// Small on-device log so problems can be diagnosed: nothing leaves the phone unless you export it.
const KEY = 'murmur.log.v1', MAX = 700, KEEP = 350;
let buf = [], saveT;
try { buf = JSON.parse(localStorage.getItem(KEY) || '[]'); } catch {}

const safe = (d) => { try { const s = typeof d === 'string' ? d : JSON.stringify(d, (k, v) => (v instanceof Error ? String(v) : v)); return s.length > 600 ? s.slice(0, 600) + '…' : s; } catch { return String(d); } };
export function log(tag, msg, data) {
  buf.push({ t: new Date().toISOString().slice(5, 23).replace('T', ' '), tag, msg: String(msg), ...(data !== undefined ? { d: safe(data) } : {}) });
  if (buf.length > MAX) buf = buf.slice(-MAX);
  clearTimeout(saveT);
  saveT = setTimeout(() => { try { localStorage.setItem(KEY, JSON.stringify(buf.slice(-KEEP))); } catch {} }, 1500);
}
export const clearLog = () => { buf = []; try { localStorage.removeItem(KEY); } catch {} };
export const logLines = (n = 80) => buf.slice(-n).map((e) => `${e.t} [${e.tag}] ${e.msg}${e.d ? ' ' + e.d : ''}`);

addEventListener('error', (e) => log('error', e.message, `${e.filename || ''}:${e.lineno || ''}`));
addEventListener('unhandledrejection', (e) => log('error', 'unhandled rejection', e.reason?.message || e.reason));

/** Everything useful for diagnosing: device, GPU, engine state, settings, storage, then the log itself. */
export async function buildReport({ settings, engine, library, pack, jobs }) {
  const nav = navigator, lines = [];
  lines.push('Murmur diagnostics', `version: ${typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : 'dev'}`, `time: ${new Date().toISOString()}`);
  lines.push(`native app: ${!!window.Capacitor?.isNativePlatform?.()}`, `userAgent: ${nav.userAgent}`);
  lines.push(`cores: ${nav.hardwareConcurrency}`, `deviceMemory(GB, capped): ${nav.deviceMemory ?? 'n/a'}`, `crossOriginIsolated: ${self.crossOriginIsolated}`, `serviceWorker controlling: ${!!nav.serviceWorker?.controller}`);
  lines.push(`navigator.gpu present: ${'gpu' in nav}`);
  try { const a = await nav.gpu?.requestAdapter(); if (a) { const i = a.info || (await a.requestAdapterInfo?.()) || {}; lines.push(`gpu adapter: ${[i.vendor, i.architecture, i.device, i.description].filter(Boolean).join(' / ') || 'unknown'}`, `gpu limits: maxBufferSize=${a.limits?.maxBufferSize} maxStorageBufferBindingSize=${a.limits?.maxStorageBufferBindingSize}`); } else lines.push('gpu adapter: none returned'); } catch (e) { lines.push('gpu adapter error: ' + e.message); }
  try { const est = await nav.storage?.estimate(); lines.push(`storage: used ${Math.round((est?.usage || 0) / 1e6)} MB of ${Math.round((est?.quota || 0) / 1e6)} MB`); } catch {}
  const s = { ...settings, dict: `${settings.dict?.length || 0} entries` };
  lines.push('settings: ' + JSON.stringify(s));
  lines.push('engine: ' + JSON.stringify(engine));
  lines.push('voice files: ' + JSON.stringify({ modelBytes: pack.modelBytes, voices: Object.keys(pack.voices || {}).length }));
  lines.push(`library: ${library.books.length} books`, 'render jobs: ' + JSON.stringify(jobs));
  lines.push('', '--- log (newest last) ---', ...logLines(400));
  return lines.join('\n');
}

export async function shareText(text, name = 'murmur-log.txt') {
  const file = new File([text], name, { type: 'text/plain' });
  try { if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file], title: 'Murmur log' }); return 'shared'; } } catch (e) { if (e.name === 'AbortError') return 'cancelled'; }
  try { await navigator.share?.({ text, title: 'Murmur log' }); if (navigator.share) return 'shared'; } catch (e) { if (e.name === 'AbortError') return 'cancelled'; }
  try { await navigator.clipboard.writeText(text); return 'copied'; } catch {}
  const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = name; document.body.append(a); a.click(); a.remove();
  return 'downloaded';
}
export async function copyText(text) { try { await navigator.clipboard.writeText(text); return true; } catch { return false; } }
