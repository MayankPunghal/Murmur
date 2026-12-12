// Pitch-preserving time-stretch (WSOLA) + pitch shift. Pure JS, runs per sentence in ~ms.

const hann = (n) => { const w = new Float32Array(n); for (let i = 0; i < n; i++) w[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n); return w; };
const winCache = new Map();
const getWin = (n) => { let w = winCache.get(n); if (!w) winCache.set(n, (w = hann(n))); return w; };

/** speed > 1 = faster (shorter), pitch preserved. */
export function timeStretch(x, speed, sr = 24000) {
  if (Math.abs(speed - 1) < 0.015 || x.length < sr * 0.08) return x;
  const N = Math.round(sr * 0.032) & ~1;          // frame
  const Hs = N >> 1;                               // synthesis hop
  const Ha = Hs * speed;                           // analysis hop
  const tol = Math.round(sr * 0.011);
  const w = getWin(N);
  const outLen = Math.ceil(x.length / speed) + N;
  const out = new Float32Array(outLen);
  const norm = new Float32Array(outLen);
  let prev = 0;                                    // previous analysis start
  let k = 0;
  for (let outPos = 0; outPos < outLen - N; outPos += Hs, k++) {
    let a = Math.round(k * Ha);
    if (a + N > x.length + tol) break;
    if (k > 0) {
      const want = prev + Hs;                      // natural continuation of previous frame
      let best = a, bestScore = -Infinity;
      const lo = Math.max(0, a - tol), hi = Math.min(x.length - N, a + tol);
      for (let c = lo; c <= hi; c += 2) {
        let s = 0, e = 1e-9;
        for (let i = 0; i < Hs; i += 2) {
          const u = x[c + i] || 0, v = x[want + i] || 0;
          s += u * v; e += u * u;
        }
        const score = s / Math.sqrt(e);
        if (score > bestScore) { bestScore = score; best = c; }
      }
      a = best;
    }
    for (let i = 0; i < N; i++) {
      const v = (x[a + i] || 0) * w[i];
      out[outPos + i] += v;
      norm[outPos + i] += w[i];
    }
    prev = a;
  }
  const len = Math.min(outLen, Math.floor(x.length / speed));
  const res = new Float32Array(len);
  for (let i = 0; i < len; i++) res[i] = norm[i] > 1e-3 ? out[i] / norm[i] : 0;
  return res;
}

/** Resample by factor (>1 = play faster/higher & shorter) with linear interpolation. */
export function resample(x, factor) {
  if (Math.abs(factor - 1) < 1e-4) return x;
  const n = Math.floor(x.length / factor);
  const y = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const p = i * factor, j = p | 0, f = p - j;
    y[i] = x[j] * (1 - f) + (x[j + 1] ?? x[j]) * f;
  }
  return y;
}

/** speed: tempo multiplier, semitones: pitch shift independent of tempo. */
export function shape(x, { speed = 1, semitones = 0, sr = 24000 } = {}) {
  let y = x;
  const f = Math.pow(2, semitones / 12);
  if (Math.abs(f - 1) > 1e-3) y = resample(y, f);
  const s = speed / f;
  return timeStretch(y, s, sr);
}
