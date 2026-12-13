import { useEffect, useState } from 'preact/hooks';
import { html, Icon } from './h.js';
import { Cover, tintOf } from './components.js';
import { useStore } from '../lib/store.js';
import { library } from '../lib/library.js';
import { player, toggle, skip } from '../lib/player.js';
import { ReaderView } from './reader.js';
import { ui, route, navigate, openNowPlaying } from './ui-state.js';
import { Home, LibraryView, ImportView } from './views1.js';
import { BookView } from './book.js';
import { SettingsView } from './settings.js';
import { NowPlaying } from './nowplaying.js';
import { SHEETS } from './sheets.js';
import { FocusScreen } from './focus.js';

function useRoute() {
  const [r, setR] = useState(route());
  useEffect(() => { const f = () => setR(route()); addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); }, []);
  return r;
}

function MiniPlayer() {
  const st = useStore(player);
  const { books } = useStore(library);
  const book = books.find((b) => b.id === st.bookId);
  if (!book) return null;
  const playing = st.status === 'playing', busy = st.status === 'buffering';
  return html`<div class="mini" style=${{ '--tint': tintOf(book) }} onClick=${openNowPlaying} role="button" aria-label="Open player">
    <${Cover} book=${book} />
    <div class="grow"><div class="t ell">${st.chTitle || book.title}</div><div class="s ell">${book.title}</div></div>
    <button class="ibtn" aria-label=${playing ? 'Pause' : 'Play'} onClick=${(e) => { e.stopPropagation(); toggle(); }}>${busy ? html`<div class="spinner"></div>` : html`<${Icon} n=${playing ? 'pause' : 'play'} />`}</button>
    <div class="bar"><i style=${{ width: (st.dur ? (st.pos / st.dur) * 100 : 0) + '%' }}></i></div></div>`;
}

export function App() {
  const r = useRoute();
  const { overlays, toast } = useStore(ui);
  const hasBook = useStore(player, (s) => !!s.bookId);
  const tab = r.parts[0] || 'home';
  const view = tab === 'book' ? html`<${BookView} id=${r.parts[1]} query=${r.query} key=${r.parts[1]} />` : tab === 'library' ? html`<${LibraryView} />` : tab === 'import' ? html`<${ImportView} query=${r.query} />` : tab === 'settings' ? html`<${SettingsView} />` : html`<${Home} />`;
  const T = ({ id, path, icon, label }) => html`<button class="tab ${tab === id || (id === 'home' && tab === 'book' && false) ? 'on' : ''}" onClick=${() => navigate(path)} aria-label=${label} aria-current=${tab === id ? 'page' : undefined}><${Icon} n=${icon} /><span>${label}</span></button>`;
  useEffect(() => {
    const k = (e) => {
      if (/INPUT|TEXTAREA|SELECT/.test(e.target.tagName) || e.target.getAttribute('role') === 'slider') return;
      if (e.code === 'Space') { e.preventDefault(); toggle(); } else if (e.key === 'ArrowLeft') skip(-15); else if (e.key === 'ArrowRight') skip(30);
    };
    addEventListener('keydown', k); return () => removeEventListener('keydown', k);
  }, []);
  return html`<div class="main" aria-hidden=${overlays.length > 0 ? 'true' : undefined}>
      ${view}
      ${hasBook && html`<${MiniPlayer} />`}
      <nav class="tabbar" aria-label="Main">
        <${T} id="home" path="/" icon="home" label="Home" />
        <${T} id="library" path="/library" icon="library" label="Library" />
        <button class="tab add ${tab === 'import' ? 'on' : ''}" onClick=${() => navigate('/import')} aria-label="Add book"><span class="plus"><${Icon} n="plus" /></span><span>Add</span></button>
        <${T} id="settings" path="/settings" icon="settings" label="Settings" />
      </nav>
    </div>
    ${overlays.map((o) => o.type === 'np' ? html`<${NowPlaying} key=${o.id} />` : o.type === 'reader' ? html`<${ReaderView} key=${o.id} ...${o.props} />` : (() => { const S = SHEETS[o.name]; return S ? html`<${S} key=${o.id} ...${o.props} />` : null; })())}
    <${FocusScreen} />
    ${toast && html`<div class="toast" key=${toast.id} role="status">${toast.msg}</div>`}`;
}
