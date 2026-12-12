/// <reference lib="webworker" />
import { precache, cleanupOutdatedCaches, matchPrecache } from 'workbox-precaching';
import { clientsClaim } from 'workbox-core';

self.skipWaiting();
clientsClaim();
cleanupOutdatedCaches();
precache(self.__WB_MANIFEST);

// Cross-origin isolation => multithreaded WASM (SharedArrayBuffer) for faster on-device speech.
function isolate(res) {
  if (!res || res.status === 0 || res.type === 'opaque') return res;
  const h = new Headers(res.headers);
  h.set('Cross-Origin-Opener-Policy', 'same-origin');
  h.set('Cross-Origin-Embedder-Policy', 'credentialless');
  h.set('Cross-Origin-Resource-Policy', 'same-origin');
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers: h });
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);

  // "Share to Murmur" from Android / Play Books / Files: stash the files, then open the import screen.
  if (req.method === 'POST' && url.pathname.endsWith('/share-target')) {
    e.respondWith((async () => {
      try {
        const form = await req.formData();
        const cache = await caches.open('murmur-share');
        let i = 0;
        for (const f of form.getAll('book')) {
          if (!(f instanceof File)) continue;
          await cache.put(`/inbox/${Date.now()}-${i++}`, new Response(f, { headers: { 'x-name': encodeURIComponent(f.name), 'content-type': f.type || 'application/octet-stream' } }));
        }
      } catch {}
      return Response.redirect(new URL('./#/import?shared=1', self.registration.scope).href, 303);
    })());
    return;
  }

  if (req.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith((async () => {
    let res = await matchPrecache(req);
    if (!res && req.mode === 'navigate') res = await matchPrecache('index.html');
    if (!res) { try { res = await fetch(req); } catch { res = await matchPrecache('index.html'); } }
    return isolate(res);
  })());
});
