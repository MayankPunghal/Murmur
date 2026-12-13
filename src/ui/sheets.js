import { useState, useRef, useEffect } from 'preact/hooks';
import { html, Icon } from './h.js';
import { Sheet, Slider, Equalizer } from './components.js';
import { useStore } from '../lib/store.js';
import { settings, setSetting, VOICES } from '../lib/settings.js';
import { player, setSpeed, setSleep, goToChapter, seekPage, currentBook, replan } from '../lib/player.js';
import { library, getBook, removeBook, includedChapters, patchBook } from '../lib/library.js';
import { engineState, loadEngine, isMock } from '../lib/tts/engine.js';
import { previewVoice, stopPreview, invalidatePlans, exportChapterWav } from '../lib/synth.js';
import { Avatar, change } from './settings.js';
import { ReaderSettingsSheet, ReaderChaptersSheet } from './reader.js';
import { logLines, clearLog, buildReport, shareText, copyText } from '../lib/log.js';
import { renderState } from '../lib/synth.js';
import { pack, refreshPack, downloadVoices, deleteVoice } from '../lib/voicepack.js';
import { closeOverlay, toast, navigate } from './ui-state.js';
import { fmtDuration, fmtTime, fmtBytes } from '../lib/util.js';
import * as db from '../lib/db.js';

export function VoicesSheet({ target = 'voice' }) {
  const s = useStore(settings);
  const e = useStore(engineState);
  const [tab, setTab] = useState('all'); const [busy, setBusy] = useState(null); const [prog, setProg] = useState(null);
  const cur = s[target];
  const pk = useStore(pack);
  const [dl, setDl] = useState(null);
  useEffect(() => { refreshPack(); return stopPreview; }, []);
  const toggleFile = async (id, ev) => {
    ev.stopPropagation();
    try {
      if (pk.voices[id]) { if (!confirm(`Delete the ${VOICES[id][0]} voice from this device? It downloads again when used.`)) return; await deleteVoice(id); }
      else { setDl(id); await downloadVoices([id]); }
    } catch (err) { toast(err.message); }
    setDl(null); refreshPack();
  };
  const pick = (id) => { change({ [target]: id }, 'render'); };
  const preview = async (id, ev) => {
    ev.stopPropagation();
    if (busy === id) { stopPreview(); setBusy(null); return; }
    setBusy(id); setProg({ label: 'Starting…', pct: 0 });
    try { await previewVoice(id, undefined, (p) => setProg(p)); } catch (err) { if (err.message !== 'cancelled') toast(err.message || 'Preview failed'); }
    setBusy((b) => (b === id ? null : b)); setProg(null); refreshPack();
  };
  const list = Object.entries(VOICES).filter(([, v]) => tab === 'all' || (tab === 'f' ? v[2] === 'F' : tab === 'm' ? v[2] === 'M' : v[1] === tab.toUpperCase()));
  return html`<${Sheet} title=${target === 'voice' ? 'Narrator' : 'Dialogue voice'} onClose=${closeOverlay} full>
    <div class="seg">${[['all', 'All'], ['us', 'American'], ['uk', 'British'], ['f', 'Female'], ['m', 'Male']].map(([k, l]) => html`<button class=${tab === k ? 'on' : ''} onClick=${() => setTab(k)}>${l}</button>`)}</div>
    <div class="page-pad dim" style="font-size:12.5px;margin:4px 0 8px">${isMock() ? 'Demo voice' : `Voice model: ${pk.modelBytes > 1e6 ? fmtBytes(pk.modelBytes) : { q8: '≈92 MB', fp16: '≈163 MB', fp32: '≈326 MB' }[e.dtype || (s.device === 'webgpu' && s.quality === 'q8' ? 'fp32' : s.quality)]}`} · each voice ≈0.5 MB${e.status !== 'ready' && !isMock() ? '. The engine loads the first time you tap ▶.' : ''}</div>
    ${list.map(([id, v]) => html`<div class="opt ${cur === id ? 'on' : ''}" role="button" onClick=${() => pick(id)}>
      <${Avatar} id=${id} /><div class="l"><b>${v[0]} <span class="badge" style="margin-left:4px">${v[1]} ${v[2]}</span> ${v[3] <= 'B' && html`<span class="badge good" style="margin-left:4px">Top quality</span>`}</b><span>${busy === id && prog ?  (prog.label === "Playing" ? "Playing…" : `${prog.label} ${Math.round(prog.pct * 100)}%`) : `${v[4]} · ${pk.voices[id] ? fmtBytes(pk.voices[id]) + ' on device' : '≈0.5\u00a0MB'}`}</span></div>
      <button class="ibtn sm" style=${'background:var(--card3);' + (pk.voices[id] ? 'color:var(--good)' : '')} aria-label=${(pk.voices[id] ? 'Delete ' : 'Download ') + v[0]} onClick=${(ev) => toggleFile(id, ev)}>${dl === id ? html`<div class="spinner" style="width:16px;height:16px;border-width:2px"></div>` : html`<${Icon} n=${pk.voices[id] ? 'trash' : 'download'} />`}</button>
      <button class="ibtn sm" style="background:var(--card3)" aria-label=${'Preview ' + v[0]} onClick=${(ev) => preview(id, ev)}>${busy === id ? (prog?.label === 'Playing' ? html`<${Icon} n="pause" />` : html`<span style="font-size:11px;font-weight:750;font-variant-numeric:tabular-nums">${Math.round((prog?.pct || 0) * 100)}%</span>`) : html`<${Icon} n="play" />`}</button>
      <div class="rad"></div></div>`)}
  </${Sheet}>`;
}

export function SpeedSheet() {
  const sp = useStore(settings, (s) => s.speed);
  return html`<${Sheet} title="Playback speed" onClose=${closeOverlay}>
    <div class="bigspeed">${sp.toFixed(2).replace(/0$/, '')}<small>×</small></div>
    <div class="dim" style="text-align:center;font-size:12.5px;margin-bottom:6px">Pitch stays natural at any speed</div>
    <div class="field"><input type="range" min="0.5" max="3.5" step="0.05" value=${sp} style=${{ '--p': ((sp - 0.5) / 3) * 100 + '%' }} aria-label="Speed" onInput=${(e) => setSpeed(parseFloat(e.target.value))} /></div>
    <div class="chips" style="flex-wrap:wrap;justify-content:center;padding-bottom:16px">${[0.8, 1, 1.15, 1.25, 1.5, 1.75, 2, 2.5, 3].map((v) => html`<button class="chip ${Math.abs(sp - v) < 0.01 ? 'on' : ''}" onClick=${() => setSpeed(v)}>${v}×</button>`)}</div>
  </${Sheet}>`;
}

export function SleepSheet() {
  const st = useStore(player, (s) => s.sleep);
  const set = (v) => { setSleep(v); toast(v ? (v.chapter ? 'Stopping at the end of this chapter' : `Sleep timer: ${v.minutes} min`) : 'Sleep timer off'); closeOverlay(); };
  return html`<${Sheet} title="Sleep timer" onClose=${closeOverlay}>
    ${[5, 10, 15, 30, 45, 60, 90].map((m) => html`<button class="opt" onClick=${() => set({ minutes: m })}><div class="l"><b>${m < 60 ? m + ' minutes' : m / 60 + (m === 60 ? ' hour' : ' hours')}</b></div></button>`)}
    <button class="opt" onClick=${() => set({ chapter: true })}><div class="l"><b>End of chapter</b><span>Fades out gently, then stops</span></div></button>
    ${st && html`<button class="opt" onClick=${() => set(null)}><div class="l"><b style="color:var(--bad)">Turn off timer</b></div></button>`}
  </${Sheet}>`;
}

export function ChaptersSheet() {
  const { books } = useStore(library);
  const st = useStore(player, (s) => ({ bookId: s.bookId, ch: s.ch, status: s.status }));
  const b = books.find((x) => x.id === st.bookId);
  const ref = useRef();
  useEffect(() => { ref.current?.querySelector('.on')?.scrollIntoView({ block: 'center' }); }, []);
  if (!b) return null;
  return html`<${Sheet} title="Chapters" onClose=${closeOverlay} full>
    <div ref=${ref}>${includedChapters(b).map((i, n) => html`<button class="opt ${st.ch === i ? 'on' : ''}" onClick=${() => { goToChapter(i); closeOverlay(); }}>
      <div class="n faint" style="width:26px;text-align:center;font-variant-numeric:tabular-nums">${st.ch === i ? html`<${Equalizer} playing=${st.status === 'playing'} />` : n + 1}</div>
      <div class="l"><b style=${{ color: st.ch === i ? 'var(--accent)' : '' }}>${b.chapters[i].title}</b><span>Page ${b.chapters[i].pageStart}</span></div></button>`)}</div>
  </${Sheet}>`;
}

export function PageSheet() {
  const { books } = useStore(library);
  const st = useStore(player, (s) => ({ bookId: s.bookId, page: s.page, chTitle: s.chTitle }));
  const b = books.find((x) => x.id === st.bookId);
  const [p, setP] = useState(st.page);
  if (!b) return null;
  const go = async () => { closeOverlay(); await seekPage(p); };
  return html`<${Sheet} title="Go to page" onClose=${closeOverlay}>
    <div class="bigspeed">${p}<small> / ${b.pageCount}</small></div>
    <div class="dim" style="text-align:center;font-size:12.5px">${b.realPages || b.source === 'pdf' ? 'Printed page numbers from the book' : 'Estimated pages (this EPUB has no fixed pagination)'}</div>
    <div class="field"><input type="range" min="1" max=${b.pageCount} step="1" value=${p} style=${{ '--p': ((p - 1) / Math.max(1, b.pageCount - 1)) * 100 + '%' }} aria-label="Page" onInput=${(e) => setP(parseInt(e.target.value, 10))} /></div>
    <div class="row gap8 page-pad" style="padding-bottom:18px"><input class="textin" type="number" min="1" max=${b.pageCount} value=${p} aria-label="Page number" onInput=${(e) => setP(Math.min(b.pageCount, Math.max(1, parseInt(e.target.value || '1', 10))))} onKeyDown=${(e) => e.key === 'Enter' && go()} /><button class="btn primary" onClick=${go}>Go</button></div>
  </${Sheet}>`;
}

export function DictionarySheet() {
  const dict = useStore(settings, (s) => s.dict);
  const [from, setFrom] = useState(''); const [to, setTo] = useState('');
  const save = (d) => { setSetting({ dict: d }); invalidatePlans(); replan(); };
  const add = () => { if (!from.trim() || !to.trim()) return; save([...dict.filter((x) => x.from.toLowerCase() !== from.trim().toLowerCase()), { from: from.trim(), to: to.trim() }]); setFrom(''); setTo(''); };
  const hear = async (t) => { try { await previewVoice(settings.get().voice, t); } catch (e) { toast(e.message); } };
  return html`<${Sheet} title="Pronunciation" onClose=${closeOverlay} full>
    <div class="page-pad dim" style="font-size:13px;margin-bottom:12px">Tell Murmur how to say tricky words. Spell it the way it sounds — e.g. <b>Hermione</b> → <b>Her-my-oh-nee</b>. Applies to every book.</div>
    <div class="page-pad col gap8"><input class="textin" placeholder="Written as (e.g. Nguyen)" value=${from} onInput=${(e) => setFrom(e.target.value)} aria-label="Written as" /><input class="textin" placeholder="Say it like (e.g. Win)" value=${to} onInput=${(e) => setTo(e.target.value)} onKeyDown=${(e) => e.key === 'Enter' && add()} aria-label="Say it like" />
      <div class="row gap8"><button class="btn primary sm" onClick=${add}>Add word</button>${to && html`<button class="btn sec sm" onClick=${() => hear(to)}><${Icon} n="play" />Hear it</button>`}</div></div>
    <div style="height:14px"></div>
    ${dict.map((d) => html`<div class="opt"><div class="l"><b>${d.from}</b><span>says “${d.to}”</span></div><button class="ibtn sm ghost" aria-label="Hear" onClick=${() => hear(d.to)}><${Icon} n="play" /></button><button class="ibtn sm ghost" aria-label="Delete" onClick=${() => save(dict.filter((x) => x !== d))}><${Icon} n="trash" /></button></div>`)}
    ${!dict.length && html`<div class="faint" style="text-align:center;padding:24px">No custom words yet.</div>`}
  </${Sheet}>`;
}

export function BookMenuSheet({ id }) {
  const b = getBook(id);
  if (!b) return null;
  const clear = async () => { await db.deleteRange(['audio', 'audioMeta'], id + ':'); invalidatePlans(id); await patchBook(id, { offline: false }); toast('Rendered audio removed'); closeOverlay(); };
  const del = async () => { if (!confirm(`Remove “${b.title}” from your library?`)) return; closeOverlay(); setTimeout(async () => { await removeBook(id); navigate('/library'); toast('Book removed'); }, 300); };
  const exp = async () => {
    const ch = includedChapters(b)[0];
    toast('Exporting first chapter as WAV…');
    try { const blob = await exportChapterWav(id, ch); const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `${b.title} - ${b.chapters[ch].title}.wav`.replace(/[\\/:*?"<>|]/g, ''); a.click(); } catch (e) { toast(e.message); }
  };
  return html`<${Sheet} title=${b.title} onClose=${closeOverlay}>
    <button class="opt" onClick=${exp}><${Icon} n="download" /><div class="l"><b>Export first chapter (WAV)</b><span>Save the narration as an audio file</span></div></button>
    <button class="opt" onClick=${clear}><${Icon} n="restore" /><div class="l"><b>Clear rendered audio</b><span>Frees storage; audio is re-created on demand</span></div></button>
    <div class="opt"><${Icon} n="info" /><div class="l"><b>${b.source.toUpperCase()} · ${(b.fileSize / 1048576).toFixed(1)} MB</b><span>${b.words.toLocaleString()} words in ${includedChapters(b).length} chapters</span></div></div>
    <button class="opt" onClick=${del}><span style="color:var(--bad)"><${Icon} n="trash" /></span><div class="l"><b style="color:var(--bad)">Remove from library</b></div></button>
  </${Sheet}>`;
}

export function DiagnosticsSheet() {
  const [lines, setLines] = useState(logLines(60));
  const run = async (how) => {
    const text = await buildReport({ settings: settings.get(), engine: engineState.get(), library: library.get(), pack: pack.get(), jobs: renderState.get().byBook });
    if (how === 'copy') toast((await copyText(text)) ? 'Log copied' : 'Could not copy');
    else { const r = await shareText(text); if (r === 'copied') toast('Log copied to clipboard'); else if (r === 'downloaded') toast('Log saved to Downloads'); }
  };
  return html`<${Sheet} title="Diagnostics" onClose=${closeOverlay} full>
    <div class="page-pad dim" style="font-size:13px;margin:0 0 10px">Export a log to see what the voice engine and renderer are doing. It contains device info, settings and events, never your books' text. Nothing is sent anywhere unless you share it.</div>
    <div class="row gap8" style="padding:0 16px 12px"><button class="btn primary sm" onClick=${() => run('share')}>Export log</button><button class="btn sec sm" onClick=${() => run('copy')}>Copy</button><button class="btn sec sm" onClick=${() => setLines(logLines(60))}>Refresh</button><button class="btn danger sm" onClick=${() => { clearLog(); setLines([]); toast('Log cleared'); }}>Clear</button></div>
    <pre style="margin:0 16px 16px;padding:12px;border-radius:14px;background:var(--card2);font-size:10.5px;line-height:1.45;white-space:pre-wrap;word-break:break-word;color:var(--dim)">${lines.length ? lines.join('\n') : 'No events yet.'}</pre>
  </${Sheet}>`;
}

export const SHEETS = { diagnostics: DiagnosticsSheet, readerSettings: ReaderSettingsSheet, readerChapters: ReaderChaptersSheet, voices: VoicesSheet, speed: SpeedSheet, sleep: SleepSheet, chapters: ChaptersSheet, page: PageSheet, dictionary: DictionarySheet, bookMenu: BookMenuSheet };
