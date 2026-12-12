// Tiny reactive store + Preact hook.
import { useEffect, useState, useRef } from 'preact/hooks';
export function createStore(initial) {
  let state = initial;
  const subs = new Set();
  return {
    get: () => state,
    set(patch) {
      const next = typeof patch === 'function' ? patch(state) : patch;
      state = { ...state, ...next };
      subs.forEach((f) => f(state));
    },
    subscribe(f) { subs.add(f); return () => subs.delete(f); },
  };
}
export function useStore(store, selector = (s) => s) {
  const [v, setV] = useState(() => selector(store.get()));
  const sel = useRef(selector); sel.current = selector;
  useEffect(() => {
    const check = (s) => setV((old) => { const n = sel.current(s); return shallowEq(old, n) ? old : n; });
    check(store.get());
    return store.subscribe(check);
  }, [store]);
  return v;
}
function shallowEq(a, b) {
  if (Object.is(a, b)) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b) return false;
  const ka = Object.keys(a), kb = Object.keys(b);
  return ka.length === kb.length && ka.every((k) => Object.is(a[k], b[k]));
}
