import test from 'node:test';
import assert from 'node:assert/strict';
import JSZip from 'jszip';
import { DOMParser } from 'linkedom';
globalThis.DOMParser = DOMParser;
const { parseText, parseHtml, parseFb2, parseDocx, detectKind } = await import('../src/lib/formats.js');

const para = 'The tide came in slowly and the lamp flickered, as it always did on windy nights like this one. '.repeat(6);
test('plain text: Gutenberg boilerplate removed, chapters split, hard-wrapped lines joined', () => {
  const body = ['CHAPTER I', para, para, 'CHAPTER II', para.replace(/(.{60}) /g, '$1\n'), para, 'CHAPTER III', para, para].join('\n\n');
  const raw = `Title: The Lamp\nAuthor: A. Writer\n\n*** START OF THE PROJECT GUTENBERG EBOOK THE LAMP ***\n\n${body}\n\n*** END OF THE PROJECT GUTENBERG EBOOK THE LAMP ***\nLicense text we must not read.`;
  const b = parseText(raw, { fileName: 'lamp.txt' });
  assert.equal(b.title, 'The Lamp'); assert.equal(b.author, 'A. Writer');
  const read = b.sections.filter((s) => s.include);
  assert.equal(read.length, 3, JSON.stringify(b.sections.map((s) => [s.title, s.include, s.reason])));
  const all = read.flatMap((s) => s.paras.map((p) => p.t)).join(' ');
  assert.ok(!/License text|PROJECT GUTENBERG/.test(all));
  assert.ok(!/\n/.test(all), 'hard wraps joined');
});
test('markdown headings become chapters, code and rules are dropped', () => {
  const raw = `# My Book\n\n## One\n\n${para}\n\n\`\`\`\ncode block\n\`\`\`\n\n## Two\n\n${para}\n\n## Three\n\n${para}`;
  const b = parseText(raw, { md: true, fileName: 'x.md' });
  assert.equal(b.title, 'My Book');
  assert.ok(!b.sections.some((s) => s.paras.some((p) => /code block/.test(p.t))));
});
test('html extraction ignores scripts and nav', () => {
  const b = parseHtml(`<html><head><title>Essay</title><script>evil()</script></head><body><nav>Home About</nav><h1>Essay</h1><p>${para}</p><p>${para}</p></body></html>`, { fileName: 'e.html' });
  const all = b.sections.flatMap((s) => s.paras.map((p) => p.t)).join(' ');
  assert.ok(!/evil|Home About/.test(all)); assert.equal(b.title, 'Essay');
});
test('fb2: sections become chapters, notes body skipped', () => {
  const sec = (t) => `<section><title><p>${t}</p></title><p>${para}</p><p>${para}</p></section>`;
  const x = `<?xml version="1.0"?><FictionBook><description><title-info><book-title>Zed</book-title><author><first-name>Ann</first-name><last-name>Lee</last-name></author><lang>en</lang></title-info></description><body>${sec('One')}${sec('Two')}</body><body name="notes"><section><title><p>1</p></title><p>NOTE TEXT</p></section></body></FictionBook>`;
  const b = parseFb2(x, { fileName: 'z.fb2' });
  assert.equal(b.author, 'Ann Lee'); assert.deepEqual(b.sections.filter((s) => s.include).map((s) => s.title), ['One', 'Two']);
  assert.ok(!JSON.stringify(b).includes('NOTE TEXT'));
});
test('docx: headings split chapters; format detected from content', async () => {
  const p = (t, st) => `<w:p>${st ? `<w:pPr><w:pStyle w:val="${st}"/></w:pPr>` : ''}<w:r><w:t>${t}</w:t></w:r></w:p>`;
  const doc = `<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${['Alpha', 'Beta', 'Gamma'].map((h) => p(h, 'Heading1') + p(para) + p(para)).join('')}</w:body></w:document>`;
  const z = new JSZip(); z.file('word/document.xml', doc);
  const buf = await z.generateAsync({ type: 'arraybuffer' });
  assert.equal(await detectKind(buf, 'mystery.bin'), 'docx');
  const b = await parseDocx(buf, { fileName: 'd.docx' });
  assert.deepEqual(b.sections.filter((s) => s.include).map((s) => s.title), ['Alpha', 'Beta', 'Gamma']);
});
