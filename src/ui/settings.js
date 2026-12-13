import { useEffect, useState } from 'preact/hooks';
import { html, Icon } from './h.js';
import { Slider, Toggle } from './components.js';
import { useStore } from '../lib/store.js';
import { settings, setSetting, applyPreset, PRESETS, VOICES, DEFAULTS } from '../lib/settings.js';
import { player, reflow, replan, applyEq } from '../lib/player.js';
import { engineState, loadEngine, isMock, setGpuLoad, retryGpu } from '../lib/tts/engine.js';
import * as db from '../lib/db.js';
import { fmtBytes } from '../lib/util.js';
import { openSheet, toast } from './ui-state.js';
import { library } from '../lib/library.js';
import { invalidatePlans } from '../lib/synth.js';
import { pack, refreshPack, downloadVoices, deleteAllVoices, deleteModel } from '../lib/voicepack.js';

export const voiceHue = (id) => { let h = 0; for (const c of id) h = (h * 31 + c.charCodeAt(0)) % 360; return h; };
export const Avatar = ({ id, size = 46 }) => html`<div class="avatar" style=${{ width: size + 'px', height: size + 'px', background: `linear-gradient(135deg, hsl(${voiceHue(id)} 90% 72%), hsl(${(voiceHue(id) + 50) % 360} 85% 62%))` }}>${(VOICES[id]?.[0] || '?')[0]}</div>`;

// A setting that changes cached audio (voice/pace/dialogue/dictionary) -> replan; playback-only -> reflow.
export function change(patch, kind = 'play') {
  setSetting(patch);
  if (kind === 'render') { invalidatePlans(); replan(); } else if (kind === 'eq') applyEq(); else reflow();
}

export function SettingsView() {
  const s = useStore(settings);
  const e = useStore(engineState);
  const pk = useStore(pack);
  const [dl, setDl] = useState(null);
  useEffect(() => { refreshPack(); }, [e.status]);
  const modelSize = pk.modelBytes > 1e6 ? fmtBytes(pk.modelBytes) : { q8: '≈92 MB', fp16: '≈163 MB', fp32: '≈326 MB' }[e.dtype || (s.device === 'webgpu' && s.quality === 'q8' ? 'fp32' : s.quality)] || 'Demo';
  const nVoices = Object.keys(VOICES).length, have = Object.keys(pk.voices).length;
  const getAll = async () => { setDl({ done: 0, total: nVoices - have }); try { await downloadVoices(Object.keys(VOICES).filter((i) => !pk.voices[i]), (done, total) => setDl({ done, total })); toast('Voices downloaded'); } catch (x) { toast(x.message); } setDl(null); refreshPack(); };
  const rmAll = async () => { if (confirm('Delete all downloaded voices? They download again when used.')) { await deleteAllVoices(); await refreshPack(); toast('Voices deleted'); } };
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
      <${Slider} label="Clarity (presence)" min=${-6} max=${3} step=${0.5} value=${s.presence} fmt=${(x) => (x > 0 ? '+' : '') + x + ' dB'} hint="Keep this low: a big boost makes the voice thin and harsh." onInput=${(x) => change({ presence: x, preset: 'custom' }, 'eq')} />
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
      <div class="opt"><div class="l"><b>${isMock() ? 'Demo voice (testing)' : 'Kokoro 82M'}</b>
        <span>${e.status === 'ready' ? `${modelSize} · ${e.device === 'webgpu' ? 'GPU' : 'CPU'}${e.rtf ? ` · generates ${e.rtf.toFixed(1)}× faster than speech` : ''}` : e.status === 'loading' ? e.message || 'Starting…' : pk.modelBytes > 1e6 ? `${fmtBytes(pk.modelBytes)} on this device` : e.message || `Not downloaded (${modelSize})`}</span></div>
        ${isMock() ? null : e.status === 'loading' ? html`<div class="spinner" style="width:20px;height:20px;border-width:2px"></div>` : pk.modelBytes > 1e6 || e.status === 'ready'
          ? html`<button class="btn danger sm" onClick=${async () => { if (confirm('Delete the voice model? Nothing can be read aloud until you download it again. Your books and audio stay.')) { await deleteModel(); await refreshPack(); toast('Voice model deleted'); } }}>Delete</button>`
          : html`<button class="btn primary sm" onClick=${() => loadEngine(settings.get()).then(refreshPack).catch((x) => toast(x.message))}>Download</button>`}</div>
      ${e.status === 'ready' && e.device !== 'webgpu' && !isMock() ? html`<div class="opt"><div class="l"><b>${e.fellBack ? 'GPU could not start' : 'Running on the CPU'}</b><span>${e.fellBack ? e.fellBack.slice(0, 140) : 'The GPU is switched off.'} · ${e.threads || 1} thread${e.threads > 1 ? 's' : ''}${e.isolated ? '' : ' (not isolated, slower)'}</span></div>${s.device === 'webgpu' ? html`<button class="btn sec sm" onClick=${() => retryGpu().then(refreshPack).catch((x) => toast(x.message))}>Retry</button>` : null}</div>` : null}
      <div class="opt"><div class="l"><b>Offline voices</b><span>${have} of ${nVoices} downloaded${have ? ' · ' + fmtBytes(pk.voiceBytes) : ''}. Others download when first used.</span></div>
        ${dl ? html`<span class="dim" style="font-size:13px">${dl.done}/${dl.total}</span>` : have < nVoices ? html`<button class="btn sec sm" onClick=${getAll}>Download all</button>` : html`<button class="btn danger sm" onClick=${rmAll}>Delete all</button>`}</div>
      ${have > 0 && have < nVoices && !dl ? html`<button class="opt" onClick=${rmAll}><div class="l"><span style="color:var(--bad)">Delete downloaded voices</span></div></button>` : null}
      <div class="opt"><div class="l"><b>Use the GPU</b><span>Faster when the phone supports it, otherwise the CPU is used</span></div><${Toggle} on=${s.device === 'webgpu'} label="GPU" onChange=${(on) => { setSetting({ device: on ? 'webgpu' : 'wasm', ...(on ? {} : { quality: s.quality === 'fp32' ? 'q8' : s.quality }) }); toast('Applies the next time the voice engine starts'); }} /></div>
      ${s.device === 'webgpu' && html`<div class="opt" style="flex-direction:column;align-items:stretch;gap:10px"><div class="l"><b>GPU usage while converting</b><span>Lower keeps the screen smooth</span></div>
        <div class="seg" style="margin:0">${[['low', 'Light'], ['balanced', 'Balanced'], ['full', 'Full']].map(([k, l]) => html`<button class=${(s.gpuLoad || 'balanced') === k ? 'on' : ''} onClick=${() => { setSetting({ gpuLoad: k }); setGpuLoad(k); }}>${l}</button>`)}</div></div>`}
      <div class="opt" style="flex-direction:column;align-items:stretch;gap:10px"><div class="l"><b>Quality</b><span>${{ q8: 'Compact: 92 MB, fast, excellent', fp16: 'Balanced: 163 MB, can sound rough on some phone GPUs', fp32: 'Studio: 326 MB, best with the GPU' }[s.quality]}</span></div>
        <div class="seg" style="margin:0">${[['q8', 'Compact'], ['fp16', 'Balanced'], ['fp32', 'Studio']].map(([k, l]) => html`<button class=${s.quality === k ? 'on' : ''} onClick=${() => { setSetting({ quality: k, device: k === 'fp32' ? 'webgpu' : s.device }); toast('Applies the next time the voice engine starts'); }}>${l}</button>`)}</div></div>
      <div class="opt"><div class="l"><b>Use the phone's own voice</b><span>No download, but it stops when the screen is off</span></div><${Toggle} on=${s.engine === 'system'} label="System voice" onChange=${(on) => { setSetting({ engine: on ? 'system' : 'kokoro' }); replan(); }} /></div>
    </div>

    <div class="gtitle">Help</div>
    <div class="group"><button class="opt" onClick=${() => openSheet('diagnostics')}><div class="l"><b>Diagnostics</b><span>Export a log to share when something is slow or stuck</span></div><span class="faint">Open</span></button></div>

    <div class="gtitle">Privacy</div>
    <div class="group"><div class="opt"><span style="color:var(--good)"><${Icon} n="shield" size="24" /></span><div class="l"><b>100% on-device</b><span>Books, voices and audio stay on this phone. The only network request is the one-time voice model download. No accounts, no analytics.</span></div></div></div>
    <div class="faint" style="text-align:center;font-size:12px;margin:8px 0 28px">Murmur ${typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : 'dev'} · MIT</div>
  </div>`;
}
