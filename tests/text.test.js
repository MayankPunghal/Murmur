import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeForSpeech, splitSentences, buildSegments, expandRoman, splitDialogue, limitLength, applyDictionary } from '../src/lib/text.js';

test('abbreviations and titles do not split sentences', () => {
  const s = splitSentences('Mr. Smith met Dr. Jones at 5 p.m. on Main St. They talked. J. K. Rowling agreed.');
  assert.equal(s.length, 3, JSON.stringify(s));
  assert.match(s[0], /^Mr\. Smith.*St\.$/);
});
test('normalization', () => {
  assert.equal(normalizeForSpeech('Mr. Smith arrived.'), 'Mister Smith arrived.');
  assert.equal(normalizeForSpeech('He left[12] early.¹'), 'He left early.');
  assert.equal(normalizeForSpeech('Read pp. 1990–2000 now'), 'Read pp. 1990 to 2000 now');
  assert.equal(normalizeForSpeech('Wait — what?'), 'Wait, what?');
  assert.equal(normalizeForSpeech('See https://www.example.com/a/b now'), 'See example dot com now');
  assert.equal(normalizeForSpeech('“Hi,” she said. It’s fine.'), '"Hi," she said. It\'s fine.');
  assert.equal(normalizeForSpeech('i.e. this'), 'that is this');
});
test('roman numerals', () => {
  assert.equal(expandRoman('Chapter XIV begins'), 'Chapter 14 begins');
  assert.equal(expandRoman('King Henry VIII ruled'), 'King Henry the eighth ruled');
  assert.equal(expandRoman('XIV', true), '14');
  assert.equal(expandRoman('I think so'), 'I think so');
  assert.equal(expandRoman('World War II'), 'World War II');
});
test('dictionary', () => {
  assert.equal(applyDictionary('Hermione spoke. hermionee no', [{ from: 'Hermione', to: 'Her-my-oh-nee' }]), 'Her-my-oh-nee spoke. hermionee no');
});
test('dialogue splitting keeps all words', () => {
  const st = { open: false };
  const r = splitDialogue('"Hello there," she said. "How are you?" He nodded.', st);
  assert.deepEqual(r.map((x) => x.dial), [true, false, true, false]);
  assert.equal(r.map((x) => x.text).join(' ').replace(/\s+/g, ' '), '"Hello there," she said. "How are you?" He nodded.');
});
test('long sentences are split without losing words', () => {
  const long = 'word, '.repeat(120).trim();
  const parts = limitLength(long, 200);
  assert.ok(parts.every((p) => p.length <= 200));
  assert.equal(parts.join(' ').replace(/[\s,]+/g, ' ').trim(), long.replace(/[\s,]+/g, ' ').trim());
});
test('buildSegments: headings, gaps, nothing lost', () => {
  const paras = [{ t: 'Chapter IV', h: true }, { t: 'It was dark. Then light came.' }, { t: 'The end.' }];
  const segs = buildSegments(paras);
  assert.deepEqual(segs.map((s) => s.say), ['Chapter 4', 'It was dark.', 'Then light came.', 'The end.']);
  assert.deepEqual(segs.map((s) => s.gap), ['h', 's', 'p', 'p']);
});
