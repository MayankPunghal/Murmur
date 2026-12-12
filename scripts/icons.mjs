import sharp from 'sharp';
const svg = (pad) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><defs>
<linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffcf70"/><stop offset="1" stop-color="#ff7a3d"/></linearGradient></defs>
<rect width="512" height="512" fill="#0c0c10"/>
<g transform="translate(${pad} ${pad}) scale(${(512 - 2 * pad) / 512})">
<rect x="56" y="56" width="400" height="400" rx="${pad ? 0 : 96}" fill="url(#g)" ${pad ? 'opacity="0"' : ''}/>
<g fill="#0c0c10"><rect x="132" y="236" width="28" height="40" rx="14"/><rect x="182" y="196" width="28" height="120" rx="14"/>
<rect x="232" y="150" width="28" height="212" rx="14"/><rect x="282" y="190" width="28" height="132" rx="14"/><rect x="332" y="226" width="28" height="60" rx="14"/></g></g></svg>`;
const any = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffcf70"/><stop offset="1" stop-color="#ff7a3d"/></linearGradient></defs><rect width="512" height="512" rx="112" fill="url(#g)"/><g fill="#14100c"><rect x="120" y="226" width="30" height="60" rx="15"/><rect x="176" y="176" width="30" height="160" rx="15"/><rect x="232" y="120" width="30" height="272" rx="15"/><rect x="288" y="170" width="30" height="172" rx="15"/><rect x="344" y="216" width="30" height="80" rx="15"/></g></svg>`;
const mask = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffcf70"/><stop offset="1" stop-color="#ff7a3d"/></linearGradient></defs><rect width="512" height="512" fill="url(#g)"/><g fill="#14100c"><rect x="150" y="231" width="24" height="50" rx="12"/><rect x="196" y="190" width="24" height="132" rx="12"/><rect x="244" y="146" width="24" height="220" rx="12"/><rect x="292" y="186" width="24" height="140" rx="12"/><rect x="338" y="224" width="24" height="64" rx="12"/></g></svg>`;
await sharp(Buffer.from(any)).resize(512).png().toFile('public/icons/icon-512.png');
await sharp(Buffer.from(any)).resize(192).png().toFile('public/icons/icon-192.png');
await sharp(Buffer.from(mask)).resize(512).png().toFile('public/icons/maskable-512.png');
await sharp(Buffer.from(any)).resize(180).png().toFile('public/icons/apple-touch-icon.png');
await sharp(Buffer.from(any)).resize(64).png().toFile('public/icons/favicon.png');
console.log('icons ok');
