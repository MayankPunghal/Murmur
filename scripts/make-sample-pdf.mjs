import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { writeFileSync, mkdirSync } from 'node:fs';
const doc = await PDFDocument.create();
const font = await doc.embedFont(StandardFonts.TimesRoman), bold = await doc.embedFont(StandardFonts.TimesRomanBold);
const text = 'The harbour woke slowly that morning, one lamp at a time, as the fishermen shook the salt from their coats and argued about the tide. Nobody mentioned the letter. It lay on the table of the chandler\'s shop like a stone, and everyone who passed seemed to step around it, as if it might wake and speak. By noon the rumour had grown legs, and by evening it had grown teeth, and the whole village was whispering about what it meant for the lighthouse and its keeper.';
const wrap = (t, f, size, max) => { const out = []; let line = ''; for (const w of t.split(' ')) { const tr = line ? line + ' ' + w : w; if (f.widthOfTextAtSize(tr, size) > max) { out.push(line); line = w; } else line = tr; } if (line) out.push(line); return out; };
const addPage = (n, title) => {
  const p = doc.addPage([420, 620]);
  p.drawText('THE SALT LANTERN', { x: 150, y: 590, size: 8, font });          // running header
  p.drawText(String(n), { x: 205, y: 25, size: 9, font });                     // page number
  p.drawText('Harbour & Reed · All rights reserved', { x: 120, y: 12, size: 7, font }); // footer
  let y = 540;
  if (title) { p.drawText(title, { x: 50, y, size: 22, font: bold }); y -= 50; }
  for (let k = 0; k < 4; k++) {
    for (const [i, l] of wrap(text, font, 11, 320).entries()) { p.drawText(i === 0 ? '    ' + l : l, { x: 50, y, size: 11, font }); y -= 14; }
    y -= 6;
    if (y < 80) break;
  }
  if (n % 4 === 2) p.drawText('3 This is a footnote that must not be read aloud.', { x: 50, y: 52, size: 7, font });
};
const toc = doc.addPage([420, 620]);
toc.drawText('Contents', { x: 50, y: 540, size: 22, font: bold });
['Chapter 1  The Keeper ........ 3', 'Chapter 2  Static ........ 6', 'Chapter 3  The Letter Sea ........ 9', 'Acknowledgments ........ 12'].forEach((l, i) => toc.drawText(l, { x: 50, y: 490 - i * 20, size: 11, font }));
toc.drawText('2', { x: 205, y: 25, size: 9, font });
const copy = doc.addPage([420, 620]); copy.drawText('Copyright 2021 Imogen Hale. All rights reserved. ISBN 978-1-234567-89-7.', { x: 30, y: 500, size: 9, font });
for (let n = 3; n <= 11; n++) addPage(n, n === 3 ? 'Chapter 1  The Keeper' : n === 6 ? 'Chapter 2  Static' : n === 9 ? 'Chapter 3  The Letter Sea' : null);
const ack = doc.addPage([420, 620]); ack.drawText('Acknowledgments', { x: 50, y: 540, size: 22, font: bold }); ack.drawText('Thanks to everyone who helped.', { x: 50, y: 500, size: 11, font });
mkdirSync('samples', { recursive: true });
writeFileSync('samples/salt-lantern.pdf', await doc.save());
console.log('sample pdf written');
