// Text -> speakable segments. Conservative by design: we never paraphrase or drop
// real words; we only expand things a TTS engine reliably mis-reads.
import { hash } from './util.js';

const ROMAN = { I: 1, V: 5, X: 10, L: 50, C: 100, D: 500, M: 1000 };
export function romanToInt(s) {
  let n = 0;
  for (let i = 0; i < s.length; i++) {
    const v = ROMAN[s[i]], nx = ROMAN[s[i + 1]] || 0;
    n += v < nx ? -v : v;
  }
  return n;
}
const isRoman = (s) => /^M{0,3}(CM|CD|D?C{0,3})(XC|XL|L?X{0,3})(IX|IV|V?I{0,3})$/.test(s) && s.length > 0;
const ORD = ['', 'first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth', 'eleventh', 'twelfth', 'thirteenth', 'fourteenth', 'fifteenth', 'sixteenth', 'seventeenth', 'eighteenth', 'nineteenth', 'twentieth'];
function ordinal(n) {
  if (n <= 20) return ORD[n];
  const tens = { 20: 'twentieth', 30: 'thirtieth', 40: 'fortieth' };
  const t = { 2: 'twenty', 3: 'thirty', 4: 'forty' };
  if (tens[n]) return tens[n];
  return `${t[Math.floor(n / 10)]}-${ORD[n % 10]}`;
}

const ABBR = [
  [/\bMr\./g, 'Mister'], [/\bMrs\./g, 'Missus'], [/\bMs\./g, 'Ms'], [/\bDr\./g, 'Doctor'],
  [/\bProf\./g, 'Professor'], [/\bSr\./g, 'Senior'], [/\bJr\./g, 'Junior'],
  [/\bCapt\./g, 'Captain'], [/\bCol\./g, 'Colonel'], [/\bGen\./g, 'General'], [/\bLt\./g, 'Lieutenant'],
  [/\bSgt\./g, 'Sergeant'], [/\bGov\./g, 'Governor'], [/\bRev\./g, 'Reverend'], [/\bHon\./g, 'Honorable'],
  [/\bMt\./g, 'Mount'], [/\bvs\.?(?=\s)/g, 'versus'], [/\betc\.(?=\s+[a-z])/g, 'et cetera'], [/\betc\./g, 'et cetera.'],
  [/\be\.g\./gi, 'for example'], [/\bi\.e\./gi, 'that is'], [/\bcf\./g, 'compare'], [/\bviz\./g, 'namely'],
  [/\bNo\.\s?(?=\d)/g, 'number '], [/\bFig\.\s?(?=\d)/g, 'figure '], [/\bVol\.\s?(?=\d|[IVX])/g, 'volume '],
  [/\bapprox\./g, 'approximately'], [/\bAve\./g, 'Avenue'], [/\bBlvd\./g, 'Boulevard'],
];
export const SENTENCE_ABBR = /(?:\b(?:Mr|Mrs|Ms|Dr|Prof|Capt|Col|Gen|Lt|Sgt|Gov|Rev|Hon|Mt|vs|Fig|No|Vol|cf|viz|al|Ph|Esq)|\b[A-Z]|\b(?:e\.g|i\.e|a\.m|p\.m|U\.S|U\.K))\.$/;

const CLEAN = [
  [/[­​-‍⁠﻿]/g, ''],
  [/[  -   　]/g, ' '],
  [/ﬀ/g, 'ff'], [/ﬁ/g, 'fi'], [/ﬂ/g, 'fl'], [/ﬃ/g, 'ffi'], [/ﬄ/g, 'ffl'],
  [/[‘’‛′]/g, "'"], [/[“”‟″]/g, '"'], [/[«»]/g, '"'],
  [/\[(\d{1,3}|[a-z]|\*+|†|‡)\]/g, ''],                // [12] footnote markers
  [/[¹²³⁴⁵⁶⁷⁸⁹⁰]+/g, ''],                              // superscript digits
  [/(?<=[a-z.,;:!?"'”)])\s?[*†‡§¶]+(?=\s|$)/g, ''],      // dagger/asterisk markers
  [/https?:\/\/(?:www\.)?([^\s/]+)[^\s]*/g, (m, h) => h.replace(/\./g, ' dot ')],
  [/\b([\w.+-]+)@([\w-]+(?:\.[\w-]+)+)/g, (m, u, d) => `${u} at ${d.replace(/\./g, ' dot ')}`],
  [/\s*[—―]\s*/g, ', '],                                  // em dash -> clause pause
  [/\s+–\s+/g, ', '],
  [/(\d)\s?[–−]\s?(\d)/g, '$1 to $2'],                    // 1990–2000
  [/\s*\.{3,}\s*|\s*…\s*/g, '... '],
  [/(\w)\s*\/\s*(\w)/g, '$1 slash $2'],
  [/&/g, ' and '],
  [/[•◦▪‣●■□]+/g, ''],
  [/\s{2,}/g, ' '],
];

const CHAPTER_WORDS = /\b(Chapter|CHAPTER|Part|PART|Book|BOOK|Act|ACT|Volume|VOLUME|Canto|Section|Appendix|Scene|SCENE)\s+([IVXLCDM]{1,8})\b/g;
const NAME_ROMAN = /\b([A-Z][a-z]{2,})\s+([IVX]{1,5})\b(?!\.)/g;  // Henry VIII, Louis XIV
const SENT_START_ROMAN = /^([IVXLCDM]{2,8})\.?$/;                // a heading that's only "XIV"

export function expandRoman(s, headingOnly = false) {
  if (headingOnly) {
    const m = s.trim().match(SENT_START_ROMAN);
    if (m && isRoman(m[1])) return String(romanToInt(m[1]));
  }
  s = s.replace(CHAPTER_WORDS, (m, w, r) => (isRoman(r) ? `${w} ${romanToInt(r)}` : m));
  s = s.replace(NAME_ROMAN, (m, name, r) => {
    if (!isRoman(r) || r === 'I' ) return m;
    const n = romanToInt(r);
    if (n < 2 || n > 40) return m;
    if (/^(The|And|But|Chapter|Part|Book|Act|World|War)$/.test(name)) return m;
    return `${name} the ${ordinal(n)}`;
  });
  return s;
}

/** User pronunciation rules: [{from, to, whole?:true, cs?:false}] */
export function applyDictionary(s, dict) {
  if (!dict?.length) return s;
  for (const r of dict) {
    if (!r.from) continue;
    const esc = r.from.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const re = new RegExp(r.whole === false ? esc : `(?<![\\p{L}\\p{N}])${esc}(?![\\p{L}\\p{N}])`, r.cs ? 'gu' : 'giu');
    s = s.replace(re, r.to);
  }
  return s;
}

export function normalizeForSpeech(raw, { dict = [], heading = false } = {}) {
  let s = raw.normalize('NFC');
  for (const [re, to] of CLEAN) s = s.replace(re, to);
  for (const [re, to] of ABBR) s = s.replace(re, to);
  s = expandRoman(s, heading);
  s = applyDictionary(s, dict);
  s = s.replace(/\s+([,.;:!?])/g, '$1').replace(/,\s*,/g, ',').replace(/^[,\s]+/, '').replace(/\s{2,}/g, ' ').trim();
  return s;
}

// ---------- sentences ----------
const seg = typeof Intl !== 'undefined' && Intl.Segmenter ? new Intl.Segmenter('en', { granularity: 'sentence' }) : null;

export function splitSentences(text) {
  let parts;
  if (seg) parts = [...seg.segment(text)].map((x) => x.segment);
  else parts = text.match(/[^.!?]+[.!?]+["')\]]*\s*|[^.!?]+$/g) || [text];
  // merge false splits (abbreviations, initials, closing quotes, lowercase continuation)
  const out = [];
  for (const p of parts) {
    const t = p.trim();
    if (!t) continue;
    const prev = out[out.length - 1];
    if (prev) {
      const endsAbbr = SENTENCE_ABBR.test(prev);
      const startsLower = /^[a-z]/.test(t);
      const onlyCloser = /^["')\]]+$/.test(t);
      const startsCloser = false;
      if (endsAbbr || onlyCloser || startsLower || startsCloser) { out[out.length - 1] = prev + ' ' + t; continue; }
    }
    out.push(t);
  }
  return out;
}

/** Break overlong sentences at clause boundaries (TTS models degrade on very long inputs). */
export function limitLength(sentence, max = 260) {
  if (sentence.length <= max) return [sentence];
  const out = [];
  let rest = sentence;
  while (rest.length > max) {
    let cut = -1;
    const win = rest.slice(0, max);
    for (const re of [/[;:]\s/g, /,\s+(?:and|but|or|so|yet|which|who|while|because|although|that)\s/g, /,\s/g, /\s/g]) {
      let m, last = -1;
      re.lastIndex = 0;
      while ((m = re.exec(win))) if (m.index > max * 0.35) last = m.index + (re === undefined ? 0 : m[0].startsWith(',') || m[0].startsWith(';') || m[0].startsWith(':') ? 1 : 0);
      if (last > 0) { cut = last; break; }
    }
    if (cut < 0) cut = max;
    out.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest) out.push(rest);
  return out;
}

/** Split a paragraph into narration / dialogue runs, carrying quote state. */
export function splitDialogue(text, state = { open: false }) {
  const runs = [];
  let buf = '', inQ = state.open;
  const flush = () => { if (buf.trim()) runs.push({ text: buf.trim(), dial: inQ }); buf = ''; };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"') {
      if (!inQ) { flush(); inQ = true; buf = '"'; }
      else { buf += '"'; flush(); inQ = false; }
    } else buf += c;
  }
  flush();
  state.open = inQ;
  // merge tiny narration tags like "she said." only when needed by caller; keep runs raw here
  return runs;
}

/**
 * Build the speakable segment list for a chapter.
 * paras: [{t, h?:boolean, page?:number}]
 * Returns segments with stable ids: {i, p (para idx), s (display text), say (normalized), dial, head, gap}
 *  gap = silence class that follows this segment: 's' (within paragraph), 'p' (end paragraph), 'h' (after heading)
 */
export function buildSegments(paras, opts = {}) {
  const { dict = [], dialogueVoice = false, announceTitle = null } = opts;
  const segs = [];
  const push = (o) => segs.push({ i: segs.length, ...o });
  for (const a of [].concat(announceTitle || [])) push({ p: -1, s: a, say: normalizeForSpeech(a, { dict, heading: true }), dial: false, head: true, gap: 'h', page: paras[0]?.page });
  paras.forEach((para, pi) => {
    const head = !!para.h;
    const cleaned = para.t.replace(/\s+/g, ' ').trim();
    if (!cleaned) return;
    const before = segs.length;
    if (head) {
      const say = normalizeForSpeech(cleaned, { dict, heading: true });
      if (/[\p{L}\p{N}]/u.test(say)) push({ p: pi, s: cleaned, say, dial: false, head: true, gap: 'h', page: para.page });
      return;
    }
    const st = { open: false };
    const runs = dialogueVoice ? splitDialogue(cleaned, st) : [{ text: cleaned, dial: false }];
    for (const run of runs) {
      for (const sent of splitSentences(run.text)) {
        for (const piece of limitLength(sent)) {
          const say = normalizeForSpeech(piece, { dict });
          if (!/[\p{L}\p{N}]/u.test(say)) continue;
          push({ p: pi, s: piece, say, dial: run.dial, head: false, gap: 's', page: para.page });
        }
      }
    }
    if (segs.length > before) segs[segs.length - 1].gap = 'p';
  });
  return segs;
}

export const wordCount = (s) => (s.match(/\S+/g) || []).length;
export const segSig = (seg, voice, pace, quality, dictVer = '') => hash(`${seg.say}|${voice}|${pace}|${quality}|${dictVer}`);
