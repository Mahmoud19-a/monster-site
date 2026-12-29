/* Monster (the locked site): its service worker.
 *
 * The site's own pages and scripts are in bundle.bin, locked (AES-GCM). The key is on the player's phone only,
 * once the secret code was typed on the locked page (index.html, which keeps it in IndexedDB "monster-lock").
 * With the key, this worker opens the bundle and runs the site's service worker from it (sw.js of the bundle,
 * see the end of that file); without it, the locked page is all there is. Ren'Py's engines are not locked.
 */
'use strict';

const VERSION = 'd2e81ee86987';
// (what belongs to this version: bundle.bin's SHA-256, and the lock's own number for it)
const BUNDLE = 'Ud09T11aANrzBONsgETvpaeRqPguhlS5sh0jVZ83g1I=', IV = 'lLZISlZFz8Umwe0F';
const PLAIN = 'monster-plain-' + VERSION;
const PLAIN_FILES = ['./', 'lock.json', 'bundle.bin', 'manifest.webmanifest', 'icon-180.png', 'icon-192.png', 'icon-512.png'];
const SCOPE = new URL(self.registration.scope);

/** All of one version came? While a new one is being put on the site, a file of the old one can still be given: then this
 *  version is not taken yet (the phone keeps the one it has, and asks again later). */
async function whole() {
  const c = await caches.open(PLAIN);
  const sum = new Uint8Array(await crypto.subtle.digest('SHA-256', await (await c.match('bundle.bin')).arrayBuffer()));
  const lock = await (await c.match('lock.json')).json();
  if (btoa(String.fromCharCode(...sum)) === BUNDLE && lock.bundleIv === IV) return;
  await caches.delete(PLAIN);
  throw new Error('Monster: files of two versions');
}

self.addEventListener('install', (ev) => {
  ev.waitUntil(caches.open(PLAIN).then((c) => c.addAll(PLAIN_FILES.map((p) => new Request(p, { cache: 'reload' })))).then(whole).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (ev) => {
  ev.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith('monster-plain-') && k !== PLAIN) await caches.delete(k);
    await self.clients.claim();
  })());
});

function key() {
  return new Promise((ok) => {
    const r = indexedDB.open('monster-lock', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('k');
    r.onerror = () => ok(null);
    r.onsuccess = () => {
      try {
        const g = r.result.transaction('k').objectStore('k').get('key');
        g.onsuccess = () => ok(g.result || null);
        g.onerror = () => ok(null);
      } catch (e) { ok(null); }
    };
  });
}

async function plainFile(name) {
  const c = await caches.open(PLAIN);
  return (await c.match(name)) || fetch(name, { cache: 'reload' });
}

const b64 = (s) => {
  const t = atob(s), n = t.length, out = new Uint8Array(n);
  for (let i = 0; i < n; i++) out[i] = t.charCodeAt(i);
  return out;
};

/** The site, opened with the key: its service worker's handle() and message(), or null when locked. */
async function open() {
  const k = await key();
  if (!k) return null;
  const lock = await (await plainFile('lock.json')).json();
  const sealed = await (await plainFile('bundle.bin')).arrayBuffer();
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64(lock.bundleIv) }, k, sealed);
  const list = JSON.parse(new TextDecoder().decode(plain));
  const files = {};
  // (each file made ready when it is asked for: all of them at once kept the screen black as Monster opened)
  for (const p of Object.keys(list)) {
    Object.defineProperty(files, p, { configurable: true, enumerable: true, get() {
      const v = b64(list[p]);
      Object.defineProperty(files, p, { value: v, enumerable: true });
      list[p] = null;
      return v;
    } });
  }
  const code = new TextDecoder().decode(files['sw.js']);
  return new Function('MONSTER_FILES', 'MONSTER_SCOPE', code + '\n;return { handle: handle, message: message };')(files, SCOPE.href);
}

let site = null;
function opened() {
  if (!site) site = open().catch((err) => { site = null; console.warn('Monster: not opened:', err); return null; });
  return site;
}

self.addEventListener('fetch', (ev) => {
  const req = ev.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== SCOPE.origin) return;
  ev.respondWith((async () => {
    const s = await opened();
    if (s) {
      const r = await s.handle(ev);
      if (r) return r;
    }
    // (a game's own file asked for from the top of the address: answered above)
    if (!url.pathname.startsWith(SCOPE.pathname)) return fetch(req);
    // locked, or one of the open files (the locked page, its icons, the engines' lists)
    const rel = url.pathname.slice(SCOPE.pathname.length);
    const c = await caches.open(PLAIN);
    const hit = await c.match(rel === '' || rel === 'index.html' ? './' : req, { ignoreSearch: true });
    if (hit) return hit;
    try { return await fetch(req); } catch (e) { return new Response('Offline', { status: 503 }); }
  })());
});

self.addEventListener('message', (ev) => {
  const m = ev.data || {};
  if (m.type === 'unlocked') {
    site = null;
    ev.waitUntil(opened().then((s) => { if (ev.ports[0]) ev.ports[0].postMessage(s ? { ok: true } : { ok: false, error: 'locked' }); }));
    return;
  }
  ev.waitUntil(opened().then((s) => { if (s) s.message(ev); }));
});
