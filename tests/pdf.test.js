import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { parsePdf } from '../src/lib/pdf.js';

test('sample pdf: chapters found, furniture stripped', async () => {
  const b = await parsePdf(readFileSync('samples/salt-lantern.pdf'), { pdfjs, wantCover: false });
  console.log(b.sections.map((s) => `${s.include ? 'READ' : 'skip'} | ${s.title} | ${s.reason} | ${s.words}w`).join('\n'));
  const all = b.sections.filter((s) => s.include).flatMap((s) => s.paras.map((p) => p.t)).join(' ');
  assert.ok(!/THE SALT LANTERN/.test(all), 'running header leaked');
  assert.ok(!/All rights reserved/.test(all), 'footer leaked');
  assert.ok(!/footnote that must not/.test(all), 'footnote leaked');
  assert.ok(!/\.{4,}/.test(all), 'toc leaked');
  assert.ok(/harbour woke slowly/.test(all));
  const titles = b.sections.filter((s) => s.include).map((s) => s.title);
  assert.ok(titles.some((t) => /Keeper/.test(t)) && titles.some((t) => /Static/.test(t)) && titles.some((t) => /Letter Sea/.test(t)), titles.join(' / '));
  assert.ok(b.removed.headers.length >= 1);
});
