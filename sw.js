'use strict';
const PREFIX = 'ne-orthodox-guide-shell-';
const CACHE = PREFIX + 'v1';
const root = new URL('./', self.registration.scope);
const index = new URL('index.html', root).href;
const staticFiles = new Set([
  'guide-pwa.js', 'event-day.css', 'event-day.js', 'live.js', 'championship.js',
  'manifest.webmanifest', 'pairings-qr.png', 'icons/rook-180.png', 'icons/rook-192.png', 'icons/rook-512.png'
].map(path => new URL(path, root).pathname));

function route(request) {
  if (request.method !== 'GET' || request.headers.has('range')) return '';
  const url = new URL(request.url);
  if (url.origin !== root.origin) return '';
  if (request.mode === 'navigate' && (url.pathname === root.pathname || url.pathname === new URL(index).pathname)) return 'page';
  return staticFiles.has(url.pathname) ? 'asset' : '';
}

// The HTML supplies the exact script and style revisions used by this release.
// Save a page for offline navigation only after all of its dependencies are available.
let pageRequest = 0, lastSaved = 0;
async function savePage(response, sequence, refreshAll = false) {
  const html = await response.clone().text();
  const assets = new Set([...staticFiles].filter(path => !/\.(js|css)$/.test(path)).map(path => new URL(path, root).href));
  for (const tag of html.matchAll(/<(?:script|link|img)\b[^>]*>/gi)) {
    const ref = tag[0].match(/\s(?:src|href)=["']([^"']+)["']/i);
    if (!ref) continue;
    const url = new URL(ref[1], root);
    if (url.origin === root.origin && staticFiles.has(url.pathname)) assets.add(url.href);
  }
  if (![...assets].some(url => new URL(url).pathname === new URL('live.js',root).pathname)) {
    throw Error('Unexpected guide HTML');
  }
  const cache = await caches.open(CACHE);
  await Promise.all([...assets].map(async url => {
    if (!refreshAll && await cache.match(url)) return;
    const asset = await fetch(url, {cache:'no-store'});
    if (!asset.ok) throw Error('Guide asset unavailable');
    await cache.put(url, asset);
  }));
  if (sequence >= lastSaved) {
    lastSaved = sequence;
    await cache.put(index, response);
  }
}

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const response = await fetch(index, {cache:'no-store'});
    if (!response.ok) throw Error('Guide unavailable');
    await savePage(response, ++pageRequest, true);
  })());
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) {
      if (name.startsWith(PREFIX) && name !== CACHE) await caches.delete(name);
    }
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const type = route(event.request);
  if (!type) return; // Live data, exports, the relay, and /clock/ use their normal fetch paths.
  const request = event.request;
  const sequence = type === 'page' ? ++pageRequest : 0;
  const network = fetch(request, {cache:'no-store'});
  // Clone before handing the response to the page. A storage failure must never hide a network success.
  event.waitUntil(network.then(response => {
    if (!response.ok) return;
    const copy = response.clone();
    return type === 'page' ? savePage(copy, sequence) : caches.open(CACHE).then(cache => cache.put(request, copy));
  }).catch(() => {}));
  event.respondWith((async () => {
    let response;
    try {
      response = await network;
      if (response.status < 500) return response;
    } catch { /* Try the last complete guide when the network is unavailable. */ }
    const cache = await caches.open(CACHE);
    return await cache.match(type === 'page' ? index : request) || response || Response.error();
  })());
});
