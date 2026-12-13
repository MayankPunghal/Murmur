// Builds docs/banner.png and docs/hero.png from the app screenshots.
import sharp from 'sharp';
const S = (n) => `docs/screenshots/${n}.png`;
const bars = [[0, 40], [1, 110], [2, 190], [3, 130], [4, 60]].map(([i, h]) => `<rect x="${1090 + i * 44}" y="${250 - h / 2}" width="22" height="${h}" rx="11" fill="url(#g)"/>`).join('');
const banner = `<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="500" viewBox="0 0 1600 500"><defs>
<linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffcf70"/><stop offset="1" stop-color="#ff7a3d"/></linearGradient>
<radialGradient id="b" cx=".78" cy=".5" r=".7"><stop offset="0" stop-color="#ff7a3d" stop-opacity=".28"/><stop offset="1" stop-color="#09090b" stop-opacity="0"/></radialGradient></defs>
<rect width="1600" height="500" fill="#09090b"/><rect width="1600" height="500" fill="url(#b)"/>
<text x="100" y="215" font-family="Inter, Arial, sans-serif" font-size="108" font-weight="800" fill="#fff" letter-spacing="-3">Murmur</text>
<text x="104" y="285" font-family="Inter, Arial, sans-serif" font-size="38" font-weight="600" fill="#ffb340">Any book. Your voice choice. Your phone only.</text>
<text x="104" y="345" font-family="Inter, Arial, sans-serif" font-size="26" fill="#a4a4ae">Private on-device audiobooks from EPUB and PDF. No cloud, no subscription.</text>
${bars}</svg>`;
await sharp(Buffer.from(banner)).png({ compressionLevel: 9 }).toFile('docs/banner.png');

const W = 330, H = Math.round(W * 892 / 412), gap = 40, pad = 80;
const items = ['book', 'now-playing', 'follow-along', 'voices'];
const total = items.length * W + (items.length - 1) * gap + pad * 2;
const round = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><rect width="${W}" height="${H}" rx="34"/></svg>`);
const layers = [];
for (const [i, n] of items.entries()) {
  const img = await sharp(S(n)).resize(W, H).composite([{ input: round, blend: 'dest-in' }]).png().toBuffer();
  layers.push({ input: img, left: pad + i * (W + gap), top: i % 2 ? 90 : 50 });
}
await sharp({ create: { width: total, height: H + 190, channels: 4, background: '#09090b' } }).composite(layers).png({ compressionLevel: 9 }).toFile('docs/hero.png');
// shrink screenshots for the README
import { readdirSync } from 'node:fs';
for (const f of readdirSync('docs/screenshots')) {
  const p = 'docs/screenshots/' + f;
  const buf = await sharp(p).resize(520).png({ palette: true, quality: 90, compressionLevel: 9 }).toBuffer();
  await sharp(buf).toFile(p + '.tmp'); (await import('node:fs')).renameSync(p + '.tmp', p);
}
console.log('docs art ok');
