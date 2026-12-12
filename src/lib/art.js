import { hash } from './util.js';

/** Dominant (vibrant, not-too-light) colour of an image blob -> [r,g,b]. */
export async function dominantColor(blob) {
  try {
    const bmp = await createImageBitmap(blob);
    const c = document.createElement('canvas'); c.width = c.height = 24;
    const x = c.getContext('2d', { willReadFrequently: true });
    x.drawImage(bmp, 0, 0, 24, 24);
    const d = x.getImageData(0, 0, 24, 24).data;
    const buckets = new Map();
    for (let i = 0; i < d.length; i += 4) {
      const r = d[i], g = d[i + 1], b = d[i + 2];
      const max = Math.max(r, g, b), min = Math.min(r, g, b);
      const sat = max ? (max - min) / max : 0, lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
      if (lum > 0.88 || lum < 0.06) continue;
      const k = (r >> 5) + ',' + (g >> 5) + ',' + (b >> 5);
      const e = buckets.get(k) || { n: 0, r: 0, g: 0, b: 0, s: 0 };
      e.n += 1 + sat * 2; e.r += r; e.g += g; e.b += b; e.s++;
      buckets.set(k, e);
    }
    let best = null;
    for (const e of buckets.values()) if (!best || e.n > best.n) best = e;
    if (!best) return [60, 60, 70];
    let col = [best.r / best.s, best.g / best.s, best.b / best.s];
    const lum = (0.2126 * col[0] + 0.7152 * col[1] + 0.0722 * col[2]) / 255;
    if (lum > 0.55) col = col.map((v) => v * 0.55 / lum);
    return col.map(Math.round);
  } catch { return null; }
}

const PALETTES = [['#ff9a5a', '#ff4d6d'], ['#7c5cff', '#2ec4ff'], ['#2ee6a6', '#1e90ff'], ['#ffd166', '#ef476f'], ['#f72585', '#7209b7'], ['#43e97b', '#0f9b8e'], ['#fa709a', '#fee140'], ['#5ee7df', '#b490ca']];
export function generatedColor(title = '') {
  const [a] = PALETTES[parseInt(hash(title), 36) % PALETTES.length];
  const n = parseInt(a.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => Math.round(v * 0.62));
}
/** Deterministic cover art for books without a cover. Returns a data-URL SVG. */
export function generatedCover(title = '', author = '') {
  const h = parseInt(hash(title), 36);
  const [a, b] = PALETTES[h % PALETTES.length];
  const ang = (h >> 3) % 360;
  const words = title.split(/\s+/).slice(0, 8);
  const lines = []; let cur = '';
  for (const w of words) { if ((cur + ' ' + w).trim().length > 14) { lines.push(cur.trim()); cur = w; } else cur += ' ' + w; }
  if (cur) lines.push(cur.trim());
  const L = lines.slice(0, 5);
  const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const text = L.map((l, i) => `<text x="44" y="${300 + i * 58}" font-size="52" font-weight="700" fill="#fff" font-family="Literata,Georgia,serif">${esc(l)}</text>`).join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 900"><defs><linearGradient id="g" gradientTransform="rotate(${ang} .5 .5)"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><rect width="600" height="900" fill="url(#g)"/><circle cx="${420 + (h % 120)}" cy="${140 + (h % 80)}" r="${90 + (h % 50)}" fill="#fff" opacity=".12"/><circle cx="${100 + (h % 90)}" cy="800" r="170" fill="#000" opacity=".14"/>${text}<text x="44" y="840" font-size="26" fill="#fff" opacity=".85" font-family="Inter,system-ui,sans-serif">${esc(author.slice(0, 30))}</text></svg>`;
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}
