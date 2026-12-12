// Decides whether a section of a book is real narrative content or "BS"
// (table of contents, copyright, index, endnotes, ads for other books ...).
// Pure functions, unit-tested. Signals are combined: structural semantics
// (epub:type / guide / PDF outline), the title, the file name, and the text itself.

export const KINDS = { BODY: 'body', FRONT: 'front', BACK: 'back' };

const SEM = [
  // [regex over epub:type / role tokens, label, kind, include]
  [/\b(toc|landmarks|page-list|lot|lof|loi)\b|doc-toc/, 'Table of contents', 'front', false],
  [/\b(cover|jacket|frontcover|backcover)\b|doc-cover/, 'Cover', 'front', false],
  [/\b(titlepage|halftitlepage|title-page|seriespage|frontispiece)\b/, 'Title page', 'front', false],
  [/\bcopyright-page\b|\bcopyright\b|doc-credits/, 'Copyright', 'front', false],
  [/\b(dedication|doc-dedication)\b/, 'Dedication', 'front', false],
  [/\b(epigraph|doc-epigraph)\b/, 'Epigraph', 'front', false],
  [/\b(acknowledgments?|acknowledgements?|doc-acknowledgments)\b/, 'Acknowledgments', 'back', false],
  [/\b(index|doc-index)\b/, 'Index', 'back', false],
  [/\b(bibliography|doc-bibliography|biblioentry)\b/, 'Bibliography', 'back', false],
  [/\b(glossary|doc-glossary)\b/, 'Glossary', 'back', false],
  [/\b(endnotes?|footnotes?|rearnotes?|doc-endnotes?|notes)\b/, 'Notes', 'back', false],
  [/\b(colophon|doc-colophon)\b/, 'Colophon', 'back', false],
  [/\b(appendix|appendices|doc-appendix)\b/, 'Appendix', 'back', false],
  [/\b(afterword|doc-afterword)\b/, 'Afterword', 'body', true],
  [/\b(foreword|preface|introduction|prologue|epilogue|doc-foreword|doc-preface|doc-introduction|doc-prologue|doc-epilogue|chapter|part|bodymatter|doc-chapter|doc-part)\b/, 'Chapter', 'body', true],
];

const TITLE_RULES = [
  [/^(table of )?contents?$|^detailed contents$|^list of (figures|tables|illustrations|maps)$/i, 'Table of contents', 'front', false],
  [/^(cover|front ?cover|back ?cover|jacket|book cover)$/i, 'Cover', 'front', false],
  [/^(title( page)?|half[- ]?title|series|also by.*|books? by.*|other books.*|praise( for.*)?|reviews?|endorsements?|about the (author|authors|book)|about the publisher|about us|author'?s? bio(graphy)?|meet the author|the author|more from.*|you may also enjoy.*|newsletter|sign up.*|join our.*|discover more.*|excerpt from.*|bonus (chapter|content|material).*|(a )?(sneak peek|preview).*|copyright( page)?|legal notice|imprint|credits|permissions|publisher'?s? note|a note on the type)$/i, 'Front/back promo', 'front', false],
  [/^(dedication|for\s+.{1,40}|to\s+my\s+.{1,40})$/i, 'Dedication', 'front', false],
  [/^(epigraph)$/i, 'Epigraph', 'front', false],
  [/^(acknowledg(e)?ments?|acknowledgments? and credits|thanks|a note of thanks)$/i, 'Acknowledgments', 'back', false],
  [/^(index|subject index|name index|general index)$/i, 'Index', 'back', false],
  [/^(bibliography|references|works cited|further reading|suggested reading|sources|selected bibliography|recommended reading)$/i, 'Bibliography', 'back', false],
  [/^(glossary|list of abbreviations|abbreviations)$/i, 'Glossary', 'back', false],
  [/^(notes?|endnotes?|footnotes?|chapter notes)$/i, 'Notes', 'back', false],
  [/^(colophon)$/i, 'Colophon', 'back', false],
  [/^(appendix|appendices)(\s+[a-z0-9ivx]+)?(\s*[:.\-–—].*)?$/i, 'Appendix', 'back', false],
  [/^(afterword|epilogue|foreword|preface|introduction|prologue|author'?s? note|translator'?s? note|a note to the reader|editor'?s? note|interlude)(\b.*)?$/i, 'Chapter', 'body', true],
];

const FILE_RULES = [
  [/(^|[\/_\-.])(toc|contents|nav)([\/_\-.\d]|$)/i, 'Table of contents', 'front', false],
  [/(^|[\/_\-.])(cover|jacket)([\/_\-.\d]|$)/i, 'Cover', 'front', false],
  [/(^|[\/_\-.])(titlepage|title_page|title-page|half-?title|titl)([\/_\-.\d]|$)/i, 'Title page', 'front', false],
  [/(^|[\/_\-.])(copyright|copy|legal|rights|imprint)([\/_\-.\d]|$)/i, 'Copyright', 'front', false],
  [/(^|[\/_\-.])(index|idx)([\/_\-.\d]|$)/i, 'Index', 'back', false],
  [/(^|[\/_\-.])(ack|acknowledg\w*|about-?author|aboutauthor|bio|also-?by|alsoby|ad|ads|promo|newsletter|colophon|endnotes?|notes|bibliography|glossary|credits)([\/_\-.\d]|$)/i, 'Back matter', 'back', false],
];

const COPYRIGHT_TEXT = /(all rights reserved|isbn[\s:\-]*[\dxX\-]{9,}|library of congress|cataloging[- ]in[- ]publication|first (published|edition|printing)|no part of this (book|publication)|printed in (the )?(united|usa|u\.s\.|china|india|great britain)|©\s?\d{4}|copyright\s+©?\s*\d{4}|e-?book edition|published by .{3,60}(books|press|publishing)|this is a work of fiction)/gi;
const PROMO_TEXT = /(sign up for|newsletter|follow us on|find us on|available (now )?wherever books are sold|also by the same author|other books by|if you enjoyed this book|please (consider )?leav(e|ing) a review|visit us (at|online)|www\.[a-z0-9\-]+\.(com|org|net))/gi;

/** Roman numerals / numbers only lines etc. */
const NUMERIC_LINE = /^[\s\divxlcdmIVXLCDM.,\-–—]+$/;

export function stats(paras) {
  const text = paras.map((p) => p.t).join('\n');
  const words = (text.match(/\S+/g) || []).length;
  return { text, words, n: paras.length };
}

/** Fraction of lines that look like "Title ..... 12" or end in a page number. */
export function tocLikeness(paras) {
  if (paras.length < 4) return 0;
  let hit = 0;
  for (const p of paras) {
    const t = p.t.trim();
    if (/\.{3,}\s*\d+$/.test(t) || /\s{2,}\d+$/.test(t) || /^\d+\s*[.:\-–]?\s+\S/.test(t) && t.length < 70 || /^(chapter|part|section)\s+[\divxlc]+/i.test(t) && t.length < 80) hit++;
    else if (p.linkOnly) hit++;
  }
  return hit / paras.length;
}

/** Index pages: lots of short lines ending in comma-separated page numbers. */
export function indexLikeness(paras) {
  if (paras.length < 12) return 0;
  let hit = 0;
  for (const p of paras) {
    const t = p.t.trim();
    if (t.length < 90 && /,\s*\d+(\s*[-–]\s*\d+)?(\s*,\s*\d+(\s*[-–]\s*\d+)?)*$/.test(t)) hit++;
  }
  return hit / paras.length;
}

export function countMatches(text, re) {
  re.lastIndex = 0;
  return (text.match(re) || []).length;
}

/**
 * Classify one section.
 * @param {{title?:string, types?:string[], file?:string, guide?:string, paras:{t:string,linkOnly?:boolean}[], fromToc?:boolean, outlineLevel?:number}} s
 * @returns {{kind:'body'|'front'|'back', include:boolean, reason:string, confidence:number}}
 */
export function classifySection(s) {
  const { text, words } = stats(s.paras);
  const title = (s.title || '').replace(/\s+/g, ' ').trim();
  const typeStr = (s.types || []).join(' ').toLowerCase();
  const guide = (s.guide || '').toLowerCase();

  // 1) Explicit semantics from the publisher are the strongest signal.
  if (typeStr || guide) {
    for (const [re, label, kind, inc] of SEM) {
      if (re.test(typeStr) || re.test(guide)) {
        // "chapter/part/bodymatter" only count as positive when nothing negative matched.
        if (kind === 'body') { if (words > 0) return { kind, include: true, reason: label, confidence: 0.75 }; }
        else return { kind, include: inc, reason: label, confidence: 0.95 };
      }
    }
  }

  // 2) Title patterns (also catches PDF outlines which have no semantics).
  if (title) {
    for (const [re, label, kind, inc] of TITLE_RULES) {
      if (re.test(title)) {
        // Very long "Notes"/"Appendix" sections aren't narrative either; short "Introduction" is.
        return { kind, include: inc, reason: label, confidence: 0.9 };
      }
    }
  }

  // 3) File names.
  if (s.file) {
    const base = s.file.split('/').pop();
    for (const [re, label, kind, inc] of FILE_RULES) {
      if (re.test(base) && (words < 600 || /toc|contents|nav|cover|copyright|titlepage/i.test(base))) return { kind, include: inc, reason: label, confidence: 0.7 };
    }
  }

  // 4) Content analysis.
  if (words === 0) return { kind: 'front', include: false, reason: 'Empty / image only', confidence: 0.9 };
  const toc = tocLikeness(s.paras);
  if (toc > 0.55 && s.paras.length >= 6) return { kind: 'front', include: false, reason: 'Table of contents', confidence: 0.8 };
  const idx = indexLikeness(s.paras);
  if (idx > 0.5) return { kind: 'back', include: false, reason: 'Index', confidence: 0.85 };
  const cr = countMatches(text, COPYRIGHT_TEXT);
  if (cr >= 2 && words < 700) return { kind: 'front', include: false, reason: 'Copyright', confidence: 0.85 };
  if (cr >= 4 && words < 1500) return { kind: 'front', include: false, reason: 'Copyright', confidence: 0.7 };
  const promo = countMatches(text, PROMO_TEXT);
  if (promo >= 2 && words < 500) return { kind: 'back', include: false, reason: 'Promotional page', confidence: 0.75 };
  if (words < 12 && s.paras.every((p) => NUMERIC_LINE.test(p.t))) return { kind: 'front', include: false, reason: 'Page marker', confidence: 0.6 };
  if (words < 25 && !s.fromToc && !title) return { kind: 'front', include: false, reason: 'Too short to be a chapter', confidence: 0.5 };

  return { kind: 'body', include: true, reason: 'Chapter', confidence: 0.6 };
}

/** After classifying every section, apply positional knowledge:
 *  things before the first body chapter that look empty stay "front", things after the last
 *  long body chapter that are short & unnamed are "back". */
export function refineSequence(sections) {
  const firstBody = sections.findIndex((s) => s.kind === 'body' && s.include && s.words > 200);
  const lastBody = sections.map((s) => s.kind === 'body' && s.include && s.words > 200).lastIndexOf(true);
  sections.forEach((s, i) => {
    if (s.reason === 'Chapter' && s.confidence <= 0.6) {
      if (firstBody >= 0 && i < firstBody && s.words < 120) { s.kind = 'front'; s.include = false; s.reason = 'Front matter'; }
      if (lastBody >= 0 && i > lastBody && s.words < 200) { s.kind = 'back'; s.include = false; s.reason = 'Back matter'; }
    }
  });
  return sections;
}
