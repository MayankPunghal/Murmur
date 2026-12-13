import { useEffect, useState } from 'preact/hooks';
import { html, Icon } from './h.js';
import { Slider, Toggle } from './components.js';
import { useStore } from '../lib/store.js';
import { settings, setSetting, applyPreset, PRESETS, VOICES, DEFAULTS } from '../lib/settings.js';
import { player, reflow, replan, applyEq } from '../lib/player.js';
import { engineState, loadEngine, isMock, setGpuLoad } from '../lib/tts/engine.js';
import * as db from '../lib/db.js';
import { fmtBytes } from '../lib/util.js';
import { openSheet, toast } from './ui-state.js';
import { library } from '../lib/library.js';
import { invalidatePlans } from '../lib/synth.js';
import { packStatus, downloadVoices, deleteVoice, deleteAllVoices, deleteModel } from '../lib/voicepack.js';

export const voiceHue = (id) => { let h = 0; for (const c of id) h = (h * 31 + c.charCodeAt(0)) % 360; return h; };
export const Avatar = ({ id, size = 46 }) => html`<div class="avatar" style=${{ width: size + 'px', height: size + 'px', background: `linear-gradient(135deg, hsl(${voiceHue(id)} 90% 72%), hsl(${(voiceHue(id) + 50) % 360} 85% 62%))` }}>${(VOICES[id]?.[0] || '?')[0]}</div>`;

// A setting that changes cached audio (voice/pace/dialogue/dictionary) -> replan; playback-only -> reflow.
export function change(patch, kind = 'play') {
  setSetting(patch);
  if (kind === 'render') { invalidatePlans(); replan(); } else if (kind === 'eq') applyEq(); else reflow();
}

function VoiceStorage() {
  const [st, setSt] = useState(null);
  const [busy, setBusy] = useState(null);   // {done,total} while downloading
  const [open, setOpen] = useState(false);
  const refresh = () => packStatus().then(setSt);
  useEffect(() => { refresh(); }, []);
  const ids = Object.keys(VOICES);
  const have = st ? Object.keys(st.voices).length : 0;
  const get = async (list) => {
    setBusy({ done: 0, total: list.length });
    try { await downloadVoices(list, (done, total) => setBusy({ done, total })); toast(list.length > 1 ? 'Voices downloaded' : 'Voice downloaded'); }
    catch (e) { toast(e.message); }
    setBusy(null); refresh();
  };
  const del = async (fn, msg) => { await fn(); toast(msg); refresh(); };
  return html`<div class="group">
    <div class="opt"><div class="l"><b>Voice model</b><span>${st ? (st.modelBytes ? fmtBytes(st.modelBytes) + ' stored on this device' : 'Not downloaded yet. Use Load under Voice engine.') : 'Checking…'}</span></div>
      ${st?.modelBytes ? html`<button class="btn danger sm" onClick=${() => confirm('Delete the voice model? You will need to download it again before anything can be read aloud. Your books and rendered audio stay.') && del(deleteModel, 'Voice model deleted')}>Delete</button>` : null}</div>
    <div class="opt"><div class="l"><b>Voices</b><span>${st ? `${have} of ${ids.length} downloaded${have ? ' · ' + fmtBytes(st.voiceBytes) : ''}. A voice downloads the first time you use it; get them all to work fully offline.` : 'Checking…'}</span></div></div>
    <div class="row gap8" style="padding:0 16px 12px">
      <button class="btn primary sm" disabled=${!!busy || have === ids.length} onClick=${() => get(ids.filter((i) => !st?.voices[i]))}>${busy ? `Downloading ${busy.done}/${busy.total}…` : 'Download all voices'}</button>
      ${have ? html`<button class="btn danger sm" disabled=${!!busy} onClick=${() => confirm('Delete all downloaded voices? They download again when used.') && del(deleteAllVoices, 'Voices deleted')}>Delete all</button>` : null}
      <button class="btn sec sm" onClick=${() => setOpen(!open)}>${open ? 'Hide list' : 'Choose'}</button></div>
    ${open && html`<div style="max-height:44vh;overflow:auto" class="scroll">${ids.map((id) => html`<div class="opt"><${Avatar} id=${id} size=${34} /><div class="l"><b>${VOICES[id][0]}</b><span>${VOICES[id][1]} · ${VOICES[id][2] === 'F' ? 'Female' : 'Male'}${st?.voices[id] ? ' · ' + fmtBytes(st.voices[id]) : ''}</span></div>
      ${st?.voices[id] ? html`<button class="btn danger sm" disabled=${!!busy} onClick=${() => del(() => deleteVoice(id), VOICES[id][0] + ' deleted')}>Delete</button>` : html`<button class="btn sec sm" disabled=${!!busy} onClick=${() => get([id])}>Download</button>`}</div>`)}</div>`}
  </div>`;
}

export function SettingsView() {
  const s = useStore(settings);
  const e = useStore(engineState);
  const hasPlayer = useStore(player, (x) => x.bookId);
  const [usage, setUsage] = useState({ used: 0, quota: 0, audio: 0 });
  useEffect(() => { (async () => { const est = (await navigator.storage?.estimate?.()) || {}; setUsage({ used: est.usage || 0, quota: est.quota || 0, audio: await db.totalAudioBytes() }); })(); }, [hasPlayer]);
  const v = VOICES[s.voice];
  return html`<div class="view scroll ${hasPlayer ? 'has-mini' : ''}">
    <div class="page-pad"><h1 class="title">Settings</h1></div>

    <div class="gtitle">Voice</div>
    <div class="group">
      <button class="opt" onClick=${() => openSheet('voices', { target: 'voice' })}><${Avatar} id=${s.voice} /><div class="l"><b>${v?.[0]} <span class="badge warm" style="margin-left:6px">${v?.[1]} · ${v?.[2] === 'F' ? 'Female' : 'Male'}</span></b><span>${v?.[4]}</span></div><span class="faint">Change</span></button>
      <div class="opt"><div class="l"><b>Character voices for dialogue</b><span>Quoted speech is read in a second voice</span></div><${Toggle} on=${s.dialogue} label="Dialogue voice" onChange=${(on) => change({ dialogue: on }, 'render')} /></div>
      ${s.dialogue && html`<button class="opt" onClick=${() => openSheet('voices', { target: 'dialogueVoice' })}><${Avatar} id=${s.dialogueVoice} size=${38} /><div class="l"><b>Dialogue: ${VOICES[s.dialogueVoice]?.[0]}</b><span>${VOICES[s.dialogueVoice]?.[4]}</span></div><span class="faint">Change</span></button>`}
    </div>

    <div class="gtitle">Delivery</div>
    <div class="chips" style="padding:0 20px 12px">${Object.entries(PRESETS).map(([k, p]) => html`<button class="chip ${s.preset === k ? 'on' : ''}" onClick=${() => { applyPreset(k); invalidatePlans(); replan(); applyEq(); }}>${p.label}</button>`)}</div>
    <div class="group">
      <${Slider} label="Narration pace" min=${0.7} max=${1.4} step=${0.01} value=${s.pace} fmt=${(x) => x.toFixed(2) + '×'} hint="How the voice itself speaks. Changes the audio, so it's re-prepared." onInput=${(x) => setSetting({ pace: x, preset: 'custom' })} onChange=${() => { invalidatePlans(); replan(); }} />
      <${Slider} label="Pitch / tone" min=${-4} max=${4} step=${0.5} value=${s.pitch} fmt=${(x) => (x > 0 ? '+' : '') + x + ' st'} hint="Lower = deeper, weightier. Applies instantly, no re-render." onInput=${(x) => change({ pitch: x, preset: 'custom' })} />
      <${Slider} label="Warmth" min=${-6} max=${8} step=${0.5} value=${s.warmth} fmt=${(x) => (x > 0 ? '+' : '') + x + ' dB'} onInput=${(x) => change({ warmth: x, preset: 'custom' }, 'eq')} />
      <${Slider} label="Clarity (presence)" min=${-6} max=${8} step=${0.5} value=${s.presence} fmt=${(x) => (x > 0 ? '+' : '') + x + ' dB'} hint="Boosts consonants so words stay crisp at high speed." onInput=${(x) => change({ presence: x, preset: 'custom' }, 'eq')} />
    </div>
    <div class="gtitle">Pauses</div>
    <div class="group">
      ${[['sentence', 'Between sentences', 0, 1], ['paragraph', 'Between paragraphs', 0.2, 2], ['heading', 'After headings', 0.2, 2.5], ['chapter', 'Between chapters', 0.5, 5]].map(([k, l, a, b]) => html`<${Slider} label=${l} min=${a} max=${b} step=${0.05} value=${s.pauses[k]} fmt=${(x) => x.toFixed(2) + ' s'} onInput=${(x) => change({ pauses: { ...settings.get().pauses, [k]: x }, preset: 'custom' })} />`)}
    </div>

    <div class="gtitle">What gets read</div>
    <div class="group">
      <div class="opt"><div class="l"><b>Announce title and author</b><span>Before the first chapter</span></div><${Toggle} on=${s.announceTitle} label="Announce title" onChange=${(on) => change({ announceTitle: on }, 'render')} /></div>
      <div class="opt"><div class="l"><b>Announce chapter titles</b><span>When the chapter text doesn't already start with it</span></div><${Toggle} on=${s.announceChapters} label="Announce chapters" onChange=${(on) => change({ announceChapters: on }, 'render')} /></div>
      <button class="opt" onClick=${() => openSheet('dictionary')}><div class="l"><b>Pronunciation dictionary</b><span>${s.dict.length ? s.dict.length + ' custom ' + (s.dict.length === 1 ? 'word' : 'words') : 'Teach it names, places and jargon'}</span></div><span class="faint">Edit</span></button>
    </div>

    <div class="gtitle">Offline & storage</div>
    <div class="group">
      <div class="opt"><div class="l"><b>Keep audio ready ahead</b><span>Pre-render in the background while you listen</span></div></div>
      <div class="seg" style="margin:0 16px 14px">${[['off', 'Off'], ['chapters', 'Next 3 chapters'], ['book', 'Whole book']].map(([k, l]) => html`<button class=${s.renderAhead === k ? 'on' : ''} onClick=${() => setSetting({ renderAhead: k })}>${l}</button>`)}</div>
      <div class="opt"><div class="l"><b>Rendered audio on this device</b><span>${fmtBytes(usage.audio)} of ${fmtBytes(usage.quota || 0)} available · about 170 MB per hour</span></div>
        <button class="btn danger sm" onClick=${async () => { if (confirm('Delete all pre-rendered audio? Your books stay; audio is re-created when needed.')) { const { open } = db; const d = await db.open(); await new Promise((r) => { const tx = d.transaction(['audio', 'audioMeta'], 'readwrite'); tx.objectStore('audio').clear(); tx.objectStore('audioMeta').clear(); tx.oncomplete = r; }); invalidatePlans(); setUsage({ ...usage, audio: 0 }); toast('Audio cleared'); } }}>Clear</button></div>
    </div>

    <div class="gtitle">Voice engine</div>
    <div class="group">
      <div class="opt"><div class="l"><b>${isMock() ? 'Demo voice (testing)' : e.status === 'ready' ? 'Kokoro 82M · running on-device' : e.status === 'loading' ? 'Starting…' : 'Kokoro 82M · not loaded'}</b>
        <span>${e.status === 'ready' ? `${e.device === 'webgpu' ? 'GPU (WebGPU)' : 'CPU (WASM, ' + (e.threads || 1) + ' thread' + (e.threads > 1 ? 's' : '') + ')'}${e.rtf ? ` · ${e.rtf.toFixed(1)}× real-time` : ''}` : e.message || 'Downloads once (~92 MB), then works offline'}</span></div>
        ${e.status !== 'ready' && !isMock() && html`<button class="btn primary sm" onClick=${() => loadEngine(settings.get()).catch((x) => toast(x.message))}>Load</button>`}</div>
      ${e.fellBack && html`<div class="opt"><div class="l"><span style="color:var(--accent)">GPU unavailable here, using CPU instead.</span></div></div>`}
      <div class="opt"><div class="l"><b>Quality</b><span>${{ q8: 'Compact (92 MB) — fast, excellent', fp16: 'Balanced (163 MB)', fp32: 'Studio (326 MB) — best fidelity, use with GPU' }[s.quality]}</span></div></div>
      <div class="seg" style="margin:0 16px 12px">${[['q8', 'Compact'], ['fp16', 'Balanced'], ['fp32', 'Studio']].map(([k, l]) => html`<button class=${s.quality === k ? 'on' : ''} onClick=${() => { setSetting({ quality: k, device: k === 'fp32' ? 'webgpu' : s.device }); toast('Takes effect next time the engine loads'); }}>${l}</button>`)}</div>
      <div class="opt"><div class="l"><b>Use GPU when available</b><span>On by default. Falls back to the CPU automatically if unsupported.</span></div><${Toggle} on=${s.device === 'webgpu'} label="WebGPU" onChange=${(on) => setSetting({ device: on ? 'webgpu' : 'wasm', ...(on ? {} : { quality: s.quality === 'fp32' ? 'q8' : s.quality }) })} /></div>
      <div class="opt"><div class="l"><b>GPU usage while rendering</b><span>Lower leaves the screen smooth while audio is prepared in the background. Full is fastest.</span></div></div>
      <div class="seg" style="margin:0 16px 12px">${[['low', 'Light'], ['balanced', 'Balanced'], ['full', 'Full']].map(([k, l]) => html`<button class=${(s.gpuLoad || 'balanced') === k ? 'on' : ''} onClick=${() => { setSetting({ gpuLoad: k }); setGpuLoad(k); }}>${l}</button>`)}</div>
      <div class="opt"><div class="l"><b>Instant system voice</b><span>Uses your phone's built-in voices. No download, but no seeking by time and it pauses with the screen off.</span></div><${Toggle} on=${s.engine === 'system'} label="System voice" onChange=${(on) => { setSetting({ engine: on ? 'system' : 'kokoro' }); replan(); }} /></div>
    </div>

    <div class="gtitle">Voices on this device</div>
    <${VoiceStorage} />

    <div class="gtitle">Privacy</div>
    <div class="group"><div class="opt"><span style="color:var(--good)"><${Icon} n="shield" size="24" /></span><div class="l"><b>100% on-device</b><span>Books, voices and audio stay on this phone. The only network request is the one-time voice model download. No accounts, no analytics.</span></div></div></div>
    <div class="faint" style="text-align:center;font-size:12px;margin:8px 0 28px">Murmur ${typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : 'dev'} · MIT</div>
  </div>`;
}
