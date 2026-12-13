import { openReader } from './ui-state.js';
import { useEffect, useMemo, useState } from 'preact/hooks';
import { html, Icon } from './h.js';
import { Cover, tintOf, Ring, Equalizer } from './components.js';
import { useStore } from '../lib/store.js';
import { library, setChapterInclude, resetChapters, patchBook, includedChapters } from '../lib/library.js';
import { player, open as openBook, play, pause, seekTo } from '../lib/player.js';
import { settings } from '../lib/settings.js';
import { startFocus } from '../lib/focus.js';
import { renderState, renderBook, cancelRender, chapterStatus, secPerChar } from '../lib/synth.js';
import { engineState } from '../lib/tts/engine.js';
import { fmtDuration, fmtTime, fmtBytes } from '../lib/util.js';
import * as db from '../lib/db.js';
import { navigate, openNowPlaying, openSheet, toast } from './ui-state.js';

export function BookView({ id, query }) {
  const { books } = useStore(library);
  const book = books.find((b) => b.id === id);
  const pl = useStore(player, (s) => ({ bookId: s.bookId, ch: s.ch, status: s.status }));
  const job = useStore(renderState, (s) => s.byBook[id]);
  const speed = useStore(settings, (s) => s.speed);
  const [edit, setEdit] = useState(query.get('edit') === '1');
  const [stat, setStat] = useState({});
  const [bytes, setBytes] = useState(0);

  useEffect(() => {
    if (!book) return;
    let dead = false;
    const run = async () => {
      const out = {};
      for (const ch of includedChapters(book)) out[ch] = await chapterStatus(id, ch);
      if (dead) return;
      setStat(out);
      setBytes(await db.bookAudioBytes(id));
      const all = includedChapters(book).every((c) => out[c]?.complete);
      if (all !== !!book.offline && includedChapters(book).length) patchBook(id, { offline: all });
    };
    run();
    return () => { dead = true; };
  }, [id, book?.chapters, job?.segDone, job?.phase, settings.get().voice, settings.get().pace]);

  if (!book) return html`<div class="view"><div class="page-pad"><button class="btn sec" onClick=${() => navigate('/')}>Back</button><p class="dim">Book not found.</p></div></div>`;
  const inc = includedChapters(book);
  const totalSec = book.chapters.reduce((n, c, i) => n + (c.include ? (c.sec ?? c.words * 5.9 * secPerChar()) : 0), 0) / speed;
  const doneSegs = Object.values(stat).reduce((n, s) => n + s.done, 0), allSegs = Object.values(stat).reduce((n, s) => n + s.total, 0);
  const pct = allSegs ? doneSegs / allSegs : 0;
  const isThis = pl.bookId === id, playing = isThis && (pl.status === 'playing' || pl.status === 'buffering');
  const running = job?.running;
  const resumeLabel = book.progress > 0.005 && book.progress < 0.995 ? 'Resume' : book.progress >= 0.995 ? 'Listen again' : 'Play';

  const mainPlay = async () => {
    if (isThis) { playing ? pause() : play(); return; }
    await openBook(id, book.progress >= 0.995 ? { ch: inc[0], seg: 0, frac: 0 } : {});
    play();
  };
  const playChapter = async (ch) => {
    if (!book.chapters[ch].include) return;
    if (!isThis) await openBook(id, { ch, seg: 0, frac: 0 }); else await seekTo(ch, 0, 0);
    play();
  };
  const dl = () => {
    if (running) { cancelRender(id); toast('Download paused'); return; }
    renderBook(id); toast('Preparing audio for offline listening');
  };

  return html`<div class="view scroll ${pl.bookId ? 'has-mini' : ''}" style=${{ '--tint': tintOf(book) }}>
    <div class="glow" style="height:460px"></div>
    <div class="topbar"><button class="ibtn" aria-label="Back" onClick=${() => (history.length > 1 ? history.back() : navigate('/'))}><${Icon} n="left" /></button>
      <button class="ibtn" aria-label="More" onClick=${() => openSheet('bookMenu', { id })}><${Icon} n="more" /></button></div>
    <div class="bookhead">
      <${Cover} book=${book} />
      <h1>${book.title}</h1>
      <div class="dim">${book.author || ''}</div>
      <div class="faint" style="font-size:12.5px;margin-top:8px">${fmtDuration(totalSec)} · ${inc.length} chapters · ${book.realPages || book.source === 'pdf' ? '' : '≈ '}${book.pageCount} pages · ${book.source.toUpperCase()}</div>
    </div>
    <div class="actions">
      <button class="btn primary" style="flex:1" onClick=${mainPlay}><${Icon} n=${playing ? 'pause' : 'play'} />${playing ? 'Pause' : resumeLabel}</button>
      <button class="ibtn sec" style="background:var(--card2)" aria-label="Read" onClick=${() => openReader(id)}><${Icon} n="book" /></button>
      <button class="ibtn sec" style="background:var(--card2)" aria-label=${running ? 'Pause download' : pct >= 1 ? 'Ready offline' : 'Prepare for offline'} onClick=${dl}>
        ${running ? html`<${Ring} value=${job.segTotal ? job.segDone / job.segTotal : 0} size=${28} />` : pct >= 0.999 ? html`<span style="color:var(--good)"><${Icon} n="check" /></span>` : html`<${Icon} n="download" />`}</button>
      <button class="ibtn" style=${{ background: edit ? 'var(--text)' : 'var(--card2)', color: edit ? '#0b0b0d' : 'inherit' }} aria-label="Edit chapters" aria-pressed=${edit} onClick=${() => setEdit(!edit)}><${Icon} n="edit" /></button>
    </div>
    <div class="page-pad" style="margin:10px 0 4px">
      <div class="row" style="justify-content:space-between;font-size:12.5px;color:var(--dim)">
        <span>${running ? `Rendering audio… ${job.overall ? job.overall.toFixed(1) + '× real-time · ' : ''}${job.eta ? (job.eta < 60 ? 'under a minute' : '~' + fmtDuration(job.eta)) + ' left' : ''}` : pct >= 0.999 ? 'Ready to play offline, instantly' : pct > 0 ? `${Math.round(pct * 100)}% pre-rendered` : 'Not pre-rendered — plays live with a short warm-up'}</span>
        <span style="white-space:nowrap;flex:none;margin-left:12px">${bytes ? fmtBytes(bytes) : ''}</span></div>
      <div class="prog" style="margin-top:6px"><i style=${{ width: (running && job.segTotal ? (job.segDone / job.segTotal) * 100 : pct * 100) + '%' }}></i></div>
      ${running && html`<button class="btn sec sm" style="margin-top:12px;width:100%" onClick=${() => startFocus(id)}>Dim screen while it renders</button>`}
      ${job?.error && html`<div style="color:var(--bad);font-size:12.5px;margin-top:6px">${job.error}</div>`}
    </div>
    ${edit && html`<div class="page-pad" style="margin:14px 0 4px"><div class="group" style="margin:0;padding:12px 14px;background:rgba(255,179,64,.08);border-color:rgba(255,179,64,.25)"><div style="font-size:13.5px"><b>Choose what gets read.</b> Murmur skipped ${book.chapters.filter((c) => !c.auto).length} sections automatically. Tap a row to include or skip it.</div><div class="row gap8" style="margin-top:10px"><button class="btn sec sm" onClick=${() => resetChapters(id)}><${Icon} n="restore" />Reset to automatic</button><button class="btn primary sm" onClick=${() => setEdit(false)}>Done</button></div></div></div>`}
    <h2 class="sec" style="margin-top:20px">Chapters<small>${inc.length} of ${book.chapters.length}</small></h2>
    <div role="list">${book.chapters.map((c, i) => {
      if (!edit && !c.include) return null;
      const st = stat[i];
      const cur = isThis && pl.ch === i;
      const est = (c.sec ?? c.words * 5.9 * secPerChar()) / speed;
      return html`<div class="track ${cur ? 'playing' : ''} ${!c.include ? 'skipped' : ''}" role="listitem" onClick=${() => (edit ? setChapterInclude(id, i, !c.include) : playChapter(i))}>
        ${edit ? html`<div class="check ${c.include ? 'on' : ''}">${c.include && html`<${Icon} n="check" />`}</div>` : html`<div class="n">${cur ? html`<${Equalizer} playing=${pl.status === 'playing'} />` : inc.indexOf(i) + 1}</div>`}
        <div class="grow"><div class="tt clamp2">${c.title}</div>
          <div class="ss"><span>${c.include ? fmtDuration(est) : `${c.words.toLocaleString()} words`}</span><span>· p.${c.pageStart}${c.pageEnd > c.pageStart ? '–' + c.pageEnd : ''}</span>${edit && !c.include && html`<span class="reason">${c.reason}</span>`}${edit && c.include && !c.auto && html`<span class="reason">added by you</span>`}</div></div>
        ${!edit && c.include && st && (st.complete ? html`<span style="color:var(--good)" title="Ready offline"><${Icon} n="check" size="20" /></span>` : st.done > 0 ? html`<${Ring} value=${st.done / st.total} size=${22} />` : null)}
      </div>`;
    })}</div>
    ${book.stripped && (book.stripped.headers.length || book.stripped.footers.length) ? html`<div class="page-pad faint" style="font-size:12.5px;margin-top:18px">Removed from every page: ${[...book.stripped.headers, ...book.stripped.footers].slice(0, 3).map((x) => `“${x.slice(0, 40)}”`).join(', ')}</div>` : null}
  </div>`;
}
