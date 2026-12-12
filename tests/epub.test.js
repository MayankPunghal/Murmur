import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DOMParser } from 'linkedom';
globalThis.DOMParser = DOMParser;
const { parseEpub } = await import('../src/lib/epub.js');

test('sample epub: real chapters in, junk out', async () => {
  const b = await parseEpub(readFileSync('samples/the-salt-lantern.epub'));
  assert.equal(b.title, 'The Salt Lantern');
  assert.equal(b.author, 'Imogen Hale');
  const rows = b.sections.map((s) => `${s.include ? 'READ' : 'skip'} | ${s.title} | ${s.reason} | ${s.words}w`);
  console.log(rows.join('\n'));
  const read = b.sections.filter((s) => s.include).map((s) => s.title);
  assert.ok(read.some((t) => /Keeper/.test(t)) && read.some((t) => /Static/.test(t)) && read.some((t) => /Letter Sea/.test(t)) && read.some((t) => /Epilogue/.test(t)));
  for (const bad of ['Contents', 'Acknowledgments', 'Index', 'Also by', 'Notes']) assert.ok(!read.some((t) => t.includes(bad)), 'should skip ' + bad);
  const ch1 = b.sections.find((s) => /Keeper/.test(s.title));
  const text = ch1.paras.map((p) => p.t).join(' ');
  assert.ok(!/invented/.test(text), 'footnote text must not leak');
  assert.ok(!/\bwords\.1\b/.test(text) && !/\s1\s/.test(text.replace(/1987/, '')), 'noteref digit removed: ' + text.slice(0, 400));
  assert.ok(ch1.paras.some((p) => p.page), 'page labels captured');
  assert.equal(b.hasRealPages, true);
  assert.ok(b.cover, 'cover found');
});
