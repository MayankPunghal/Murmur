import test from 'node:test';
import assert from 'node:assert/strict';
import { timeStretch, shape } from '../src/lib/wsola.js';
import { trimSilence, normalize, rms, toInt16, fromInt16 } from '../src/lib/audio.js';

const sr = 24000;
const sine = (f, sec, a = 0.5) => Float32Array.from({ length: sr * sec }, (_, i) => a * Math.sin((2 * Math.PI * f * i) / sr));
const zc = (x) => { let n = 0; for (let i = 1; i < x.length; i++) if ((x[i - 1] < 0) !== (x[i] < 0)) n++; return n; };
const freq = (x) => (zc(x) / 2) / (x.length / sr);

for (const sp of [0.8, 1.25, 1.5, 2, 2.5]) test(`time stretch x${sp} keeps pitch, scales duration`, () => {
  const y = timeStretch(sine(220, 2), sp, sr);
  assert.ok(Math.abs(y.length / sr - 2 / sp) < 0.12, `len ${y.length / sr}`);
  assert.ok(Math.abs(freq(y) - 220) < 8, `freq ${freq(y)}`);
  assert.ok(rms(y) > 0.3, 'level preserved ' + rms(y));
});
test('pitch shift +12 semitones doubles frequency, keeps duration', () => {
  const y = shape(sine(220, 2), { speed: 1, semitones: 12, sr });
  assert.ok(Math.abs(y.length / sr - 2) < 0.12, 'len ' + y.length / sr);
  assert.ok(Math.abs(freq(y) - 440) < 15, 'freq ' + freq(y));
});
test('trim + normalize + int16 roundtrip', () => {
  const x = new Float32Array(sr); x.set(sine(300, 0.3, 0.1), 6000);
  const t = trimSilence(x, sr);
  assert.ok(t.length < 0.45 * sr && t.length > 0.3 * sr);
  const n = normalize(t, -20);
  assert.ok(Math.abs(20 * Math.log10(rms(n)) + 20) < 1.5 || Math.max(...n) > 0.9);
  const r = fromInt16(toInt16(n));
  assert.ok(Math.abs(r[2000] - n[2000]) < 1e-3);
});
