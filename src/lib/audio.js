export const SR = 24000;

export function rms(x) { let s = 0; for (let i = 0; i < x.length; i++) s += x[i] * x[i]; return Math.sqrt(s / (x.length || 1)); }

/** Trim leading/trailing silence, keep a short natural tail; fade edges to avoid clicks. */
export function trimSilence(x, sr = SR, { thr = 0.006, keepStart = 0.02, keepEnd = 0.06 } = {}) {
  let a = 0, b = x.length - 1;
  while (a < b && Math.abs(x[a]) < thr) a++;
  while (b > a && Math.abs(x[b]) < thr) b--;
  a = Math.max(0, a - Math.round(sr * keepStart));
  b = Math.min(x.length - 1, b + Math.round(sr * keepEnd));
  const y = x.slice(a, b + 1);
  const f = Math.min(Math.round(sr * 0.004), y.length >> 1);
  for (let i = 0; i < f; i++) { const g = i / f; y[i] *= g; y[y.length - 1 - i] *= g; }
  return y;
}

/** Consistent perceived loudness across voices/sentences (RMS target, peak-safe). */
export function normalize(x, targetDb = -20) {
  const r = rms(x);
  if (r < 1e-5) return x;
  let g = Math.pow(10, targetDb / 20) / r;
  let peak = 0;
  for (let i = 0; i < x.length; i++) peak = Math.max(peak, Math.abs(x[i]));
  g = Math.min(g, 0.97 / (peak || 1), 6);
  const y = new Float32Array(x.length);
  for (let i = 0; i < x.length; i++) y[i] = x[i] * g;
  return y;
}

export function toInt16(x) {
  const y = new Int16Array(x.length);
  for (let i = 0; i < x.length; i++) { const v = Math.max(-1, Math.min(1, x[i])); y[i] = v < 0 ? v * 32768 : v * 32767; }
  return y;
}
export function fromInt16(i16) {
  const y = new Float32Array(i16.length);
  for (let i = 0; i < i16.length; i++) y[i] = i16[i] / 32768;
  return y;
}

export function wavBlob(chunks, sr = SR) {
  const total = chunks.reduce((n, c) => n + c.length, 0);
  const buf = new ArrayBuffer(44 + total * 2), v = new DataView(buf);
  const ws = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  ws(0, 'RIFF'); v.setUint32(4, 36 + total * 2, true); ws(8, 'WAVE'); ws(12, 'fmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, sr, true); v.setUint32(28, sr * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  ws(36, 'data'); v.setUint32(40, total * 2, true);
  let o = 44;
  for (const c of chunks) { new Int16Array(buf, o, c.length).set(c); o += c.length * 2; }
  return new Blob([buf], { type: 'audio/wav' });
}
