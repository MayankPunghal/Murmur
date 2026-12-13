import { useEffect, useRef, useState } from 'preact/hooks';
import { html } from './h.js';
import { useStore } from '../lib/store.js';
import { focus, stopFocus, releaseWake } from '../lib/focus.js';
import { renderState } from '../lib/synth.js';
import { overnight } from '../lib/overnight.js';
import { library } from '../lib/library.js';
import { fmtDuration } from '../lib/util.js';

/** Near-black screen shown while converting. Press and hold to wake. */
export function FocusScreen() {
  const f = useStore(focus);
  const rs = useStore(renderState);
  const o = useStore(overnight);
  const { books } = useStore(library);
  const [tick, setTick] = useState(0);
  const hold = useRef();
  const book = books.find((b) => b.id === f.bookId);
  const job = f.bookId ? rs.byBook[f.bookId] : null;
  const busy = f.bookId ? !!job?.running : o.running;
  const finished = !busy && ((f.bookId && job?.phase === 'done') || (!f.bookId && o.finished));
  useEffect(() => { const t = setInterval(() => setTick((x) => x + 1), 60000); return () => clearInterval(t); }, []);
  useEffect(() => { if (f.on && !busy) releaseWake(); }, [f.on, busy]);   // all done (or stopped): let the phone sleep by itself
  if (!f.on) return null;
  const pct = f.bookId ? (job?.segTotal ? Math.round((job.segDone / job.segTotal) * 100) : 0) : (o.total ? Math.round(((o.done + 0.5) / o.total) * 100) : 0);
  const line = finished ? 'Finished' : f.bookId ? `${book?.title || 'Book'} · ${pct}%${job?.eta ? ' · ' + fmtDuration(job.eta) + ' left' : ''}` : `Book ${o.index} of ${o.total} · ${pct}%`;
  const down = () => { hold.current = setTimeout(stopFocus, 700); };
  const up = () => clearTimeout(hold.current);
  // drift a little every minute so no pixel stays lit
  const x = ((tick * 37) % 60) - 30, y = ((tick * 53) % 80) - 40;
  return html`<div class="focus-screen" onPointerDown=${down} onPointerUp=${up} onPointerCancel=${up} onPointerLeave=${up}>
    <div style=${{ transform: `translate(${x}px, ${y}px)` }}><div class="fl">${line}</div><div class="fh">Press and hold to wake</div></div></div>`;
}
