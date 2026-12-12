// Builds a realistic messy EPUB (cover, TOC page, copyright, parts, footnotes, page breaks, index, ads)
import JSZip from 'jszip';
import { writeFileSync, mkdirSync } from 'node:fs';
const x = (b, t = 'Chapter') => `<?xml version="1.0" encoding="utf-8"?><html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><head><title>${t}</title></head>${b}</html>`;
const lorem = [
  'The lighthouse keeper had not spoken to another soul in eleven days, and the silence had begun to take on a shape of its own.',
  '"Mr. Alder," the radio crackled, "are you receiving? Over." He looked at the dial for a long while before answering.',
  'It was Dr. Whitcombe who had warned him about this, back in 1987, on the mainland. "The sea keeps what it is given," she had said.',
  'He thought of Henry VIII and his many chairs, which made no sense at all, and laughed until his ribs ached.',
  'Outside, the weather turned; the gulls fled inland, shrieking, and the horizon folded itself away like a letter.',
];
const para = (i, fn = false) => `<p>${lorem[i % lorem.length]} ${lorem[(i + 1) % lorem.length]}${fn ? '<sup><a epub:type="noteref" href="notes.xhtml#n1">1</a></sup>' : ''} ${lorem[(i + 2) % lorem.length]}</p>`;
const chapter = (n, t, pg) => x(`<body epub:type="bodymatter chapter"><section id="c${n}"><span epub:type="pagebreak" title="${pg}" id="pg${pg}"/><h1>${t}</h1>${[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((i) => (i === 5 ? `<span epub:type="pagebreak" title="${pg + 1}" id="pg${pg + 1}"/>` : '') + para(i + n, i === 2)).join('')}</section></body>`, t);
const files = {
  'mimetype': 'application/epub+zip',
  'META-INF/container.xml': `<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>`,
  'OEBPS/content.opf': `<?xml version="1.0" encoding="utf-8"?><package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="id"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="id">urn:uuid:1</dc:identifier><dc:title>The Salt Lantern</dc:title><dc:creator>Imogen Hale</dc:creator><dc:language>en</dc:language><meta name="cover" content="cover-img"/></metadata>
<manifest><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/><item id="cover-img" href="cover.svg" media-type="image/svg+xml" properties="cover-image"/><item id="cover" href="cover.xhtml" media-type="application/xhtml+xml"/><item id="title" href="title.xhtml" media-type="application/xhtml+xml"/><item id="copy" href="copyright.xhtml" media-type="application/xhtml+xml"/><item id="toc" href="contents.xhtml" media-type="application/xhtml+xml"/><item id="ded" href="dedication.xhtml" media-type="application/xhtml+xml"/><item id="p1" href="part1.xhtml" media-type="application/xhtml+xml"/><item id="c1" href="ch1.xhtml" media-type="application/xhtml+xml"/><item id="c2" href="ch2.xhtml" media-type="application/xhtml+xml"/><item id="p2" href="part2.xhtml" media-type="application/xhtml+xml"/><item id="c3" href="ch3.xhtml" media-type="application/xhtml+xml"/><item id="epi" href="epilogue.xhtml" media-type="application/xhtml+xml"/><item id="ack" href="ack.xhtml" media-type="application/xhtml+xml"/><item id="notes" href="notes.xhtml" media-type="application/xhtml+xml"/><item id="idx" href="index.xhtml" media-type="application/xhtml+xml"/><item id="ad" href="ad.xhtml" media-type="application/xhtml+xml"/></manifest>
<spine><itemref idref="cover"/><itemref idref="title"/><itemref idref="copy"/><itemref idref="toc"/><itemref idref="ded"/><itemref idref="p1"/><itemref idref="c1"/><itemref idref="c2"/><itemref idref="p2"/><itemref idref="c3"/><itemref idref="epi"/><itemref idref="ack"/><itemref idref="notes"/><itemref idref="idx"/><itemref idref="ad"/></spine></package>`,
  'OEBPS/nav.xhtml': x(`<body><nav epub:type="toc"><ol><li><a href="part1.xhtml">Part One: Tide</a><ol><li><a href="ch1.xhtml">The Keeper</a></li><li><a href="ch2.xhtml">Static</a></li></ol></li><li><a href="part2.xhtml">Part Two: Storm</a><ol><li><a href="ch3.xhtml">The Letter Sea</a></li></ol></li><li><a href="epilogue.xhtml">Epilogue</a></li><li><a href="ack.xhtml">Acknowledgments</a></li><li><a href="index.xhtml">Index</a></li></ol></nav></body>`),
  'OEBPS/cover.svg': `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="900"><rect width="600" height="900" fill="#12263a"/><circle cx="300" cy="380" r="140" fill="#f4c26b"/><rect x="270" y="380" width="60" height="320" fill="#e9eef2"/><text x="300" y="800" font-size="56" text-anchor="middle" fill="#fff" font-family="serif">THE SALT LANTERN</text></svg>`,
  'OEBPS/cover.xhtml': x(`<body epub:type="cover"><img src="cover.svg" alt="Cover"/></body>`),
  'OEBPS/title.xhtml': x(`<body epub:type="titlepage"><h1>The Salt Lantern</h1><p>Imogen Hale</p><p>Harbour &amp; Reed</p></body>`),
  'OEBPS/copyright.xhtml': x(`<body><p>Copyright © 2021 Imogen Hale. All rights reserved.</p><p>ISBN 978-1-234567-89-7</p><p>No part of this publication may be reproduced. First edition.</p><p>Printed in the United States of America</p></body>`),
  'OEBPS/contents.xhtml': x(`<body><h1>Contents</h1><p><a href="ch1.xhtml">The Keeper</a> 3</p><p><a href="ch2.xhtml">Static</a> 21</p><p><a href="ch3.xhtml">The Letter Sea</a> 40</p><p><a href="epilogue.xhtml">Epilogue</a> 77</p><p><a href="ack.xhtml">Acknowledgments</a> 80</p></body>`),
  'OEBPS/dedication.xhtml': x(`<body epub:type="dedication"><p>For my mother, who kept the light on.</p></body>`),
  'OEBPS/part1.xhtml': x(`<body><section epub:type="part"><h1>Part One</h1><h2>Tide</h2></section></body>`),
  'OEBPS/ch1.xhtml': chapter(1, 'Chapter I: The Keeper', 3),
  'OEBPS/ch2.xhtml': chapter(2, 'Chapter II: Static', 21),
  'OEBPS/part2.xhtml': x(`<body><section epub:type="part"><h1>Part Two</h1><h2>Storm</h2></section></body>`),
  'OEBPS/ch3.xhtml': chapter(3, 'Chapter III: The Letter Sea', 40),
  'OEBPS/epilogue.xhtml': x(`<body epub:type="epilogue"><h1>Epilogue</h1>${para(3)}${para(4)}${para(5)}</body>`),
  'OEBPS/ack.xhtml': x(`<body epub:type="acknowledgments"><h1>Acknowledgments</h1><p>Thank you to my editor, my agent, and the lighthouse of Cape Wren.</p></body>`),
  'OEBPS/notes.xhtml': x(`<body epub:type="endnotes"><h1>Notes</h1><aside epub:type="footnote" id="n1"><p>1. This detail is invented.</p></aside></body>`),
  'OEBPS/index.xhtml': x(`<body epub:type="index"><h1>Index</h1>${Array.from({ length: 30 }, (_, i) => `<p>Lantern, ${3 + i}, ${40 + i}</p>`).join('')}</body>`),
  'OEBPS/ad.xhtml': x(`<body><h1>Also by Imogen Hale</h1><p>The Glass Orchard. Sign up for our newsletter at www.harbourreed.com. Follow us on social media.</p></body>`),
};
const zip = new JSZip();
zip.file('mimetype', files.mimetype, { compression: 'STORE' });
for (const [k, v] of Object.entries(files)) if (k !== 'mimetype') zip.file(k, v);
mkdirSync('samples', { recursive: true });
writeFileSync('samples/the-salt-lantern.epub', await zip.generateAsync({ type: 'nodebuffer', mimeType: 'application/epub+zip' }));
console.log('sample epub written');
