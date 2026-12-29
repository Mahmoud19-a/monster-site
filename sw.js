/* Monster (the locked site): its service worker.
 *
 * The site's own pages and scripts are in bundle.bin, locked (AES-GCM). The key is on the player's phone only,
 * once the secret code was typed on the locked page (index.html, which keeps it in IndexedDB "monster-lock").
 * With the key, this worker opens the bundle and runs the site's service worker from it (sw.js of the bundle,
 * see the end of that file); without it, the locked page is all there is. Ren'Py's engines are not locked.
 */
'use strict';

const VERSION = '5329c9018cd0';
// (what belongs to this version: bundle.bin's and rest.bin's SHA-256, and the lock's own number for it)
const BUNDLE = 'mCOOoXwyjgXaPXqCMaJiqY+4mPST+mjojHd0UOPVosk=', IV = 'tT76hIZaF4/FaWav', REST = 'q9+N92iIFZFL0HkkD0gJfn3YBQwAq1nqbZX+OGhwJ/c=';
const PLAIN = 'monster-plain-' + VERSION;
const PLAIN_FILES = ['./', 'lock.json', 'bundle.bin', 'rest.bin', 'manifest.webmanifest', 'icon-180.png', 'icon-192.png', 'icon-512.png'];
const SCOPE = new URL(self.registration.scope);

/** All of one version came? While a new one is being put on the site, a file of the old one can still be given: then this
 *  version is not taken yet (the phone keeps the one it has, and asks again later). */
async function whole() {
  const c = await caches.open(PLAIN);
  const sum = async (n) => btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest('SHA-256', await (await c.match(n)).arrayBuffer()))));
  const lock = await (await c.match('lock.json')).json();
  if (await sum('bundle.bin') === BUNDLE && await sum('rest.bin') === REST && lock.bundleIv === IV) return;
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

/** What one of the locked packs holds (lock/build.py, pack): path -> a function that gives the file, each unpacked
 *  only when it is asked for (Monster opens with two or three of them). */
async function unpack(name, iv, k) {
  const sealed = await (await plainFile(name)).arrayBuffer();
  const plain = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: Uint8Array.from(atob(iv), (c) => c.charCodeAt(0)) }, k, sealed));
  const n = new DataView(plain.buffer).getUint32(0), head = JSON.parse(new TextDecoder().decode(plain.subarray(4, 4 + n))), files = {};
  for (const [p, at, size] of head.files) {
    let ready = null;
    files[p] = () => ready || (ready = new Response(new Blob([plain.subarray(4 + n + at, 4 + n + at + size)]).stream()
      .pipeThrough(new DecompressionStream('gzip'))).arrayBuffer().then((b) => new Uint8Array(b)));
  }
  return { files, more: head.more || null };
}

/** The site, opened with the key: its service worker's handle() and message(), or null when locked. */
async function open() {
  const k = await key();
  if (!k) return null;
  const { files, more } = await unpack('bundle.bin', IV, k);
  // (what is seldom needed, big: in a pack of its own, opened the first time one of its files is asked for)
  let rest = null;
  for (const p of more.files) {
    files[p] = () => {
      if (!rest) { rest = unpack('rest.bin', more.iv, k); rest.catch(() => { rest = null; }); }
      return rest.then((r) => r.files[p]());
    };
  }
  const code = new TextDecoder().decode(await files['sw.js']());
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
