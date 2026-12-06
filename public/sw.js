// lili Blog — Service Worker
// Cache-first for static assets, network-first for HTML (with a time limit once
// a copy is cached), stale-while-revalidate for search index & COS images.

var VERSION = new URL(self.location.href).searchParams.get('v') || 'dev';
var CACHE = 'lili-blog-' + VERSION;
// COS image URLs never change content, so this cache is not versioned and
// survives deploys. Kept small: Chrome pads each opaque response to ~7 MB of
// quota, and cross-origin images without CORS are always opaque.
var IMG_CACHE = 'lili-blog-cos-img';
// Astro bundles under /_astro/ are named after their content, so they never go
// stale either and outlive releases as well. They used to live in CACHE, so
// whenever VERSION changed (any edit under public/) they were dropped together
// with it and readers downloaded CSS and JS that had not changed all over
// again (GitHub Pages serves them with max-age=600). check-dist.mjs fails the
// build if a file without a hash shows up there.
var ASSET_CACHE = 'lili-blog-astro';

// Caches whose entries stay valid across releases.
var UNVERSIONED = [IMG_CACHE, ASSET_CACHE];

var PRECACHE = [
  '/',
  '/offline/',
  '/search-catalog.json',
  '/img/favicon-32.png',
  '/img/avatar-ghl-ny.jpg',
];

// Same-origin prefixes served cache-first. Changing any file under the
// un-fingerprinted ones changes VERSION (see src/lib/asset-version.ts).
// /_astro/ is the fingerprinted exception and is stored in ASSET_CACHE.
var CACHE_FIRST = [
  '/js/',
  '/pwa/',
  '/img/',
  '/data/',
  '/_astro/',
];

// Cross-origin hosts served stale-while-revalidate.
var CDN_HOSTS = [
  'blog-1258476669.cos.ap-beijing.myqcloud.com',
];

var LIMITS = {};
LIMITS[CACHE] = 200;
LIMITS[IMG_CACHE] = 60;
// A release adds a handful of bundles; this keeps a long run of them.
LIMITS[ASSET_CACHE] = 100;

// How long a document navigation waits for the network once a copy of the page
// is cached. On a bad connection the host can hang for tens of seconds; after
// this the reader gets the copy, and the response still updates it if it lands.
var NAV_TIMEOUT_MS = 4000;

// ── Helpers ────────────────────────────────────────────────────

var trimPending = {};

// Trim a cache to its limit, oldest entries first. Debounced so a burst of
// puts (e.g. an image-heavy article) triggers one pass.
function scheduleTrim(name) {
  if (trimPending[name]) return;
  trimPending[name] = setTimeout(function () {
    trimPending[name] = null;
    trimCache(name);
  }, 2000);
}

async function trimCache(name) {
  var cache = await caches.open(name);
  var keys = await cache.keys();
  var excess = keys.length - LIMITS[name];
  for (var i = 0; i < excess; i++) {
    await cache.delete(keys[i]);
  }
}

async function cacheOk(name, request, response) {
  var cacheable = response && (response.ok || (name === IMG_CACHE && response.type === 'opaque'));
  if (cacheable) {
    try {
      var cache = await caches.open(name);
      await cache.put(request, response.clone());
      scheduleTrim(name);
    } catch {
      // Quota exceeded (e.g. private browsing): serve uncached.
    }
  }
  return response;
}

// ── Strategies ─────────────────────────────────────────────────

async function networkFirstHtml(request) {
  var network = fetch(request);
  var cached = await caches.match(request);
  if (!cached || request.mode !== 'navigate') {
    // Nothing to fall back to (first visit), or a document fetched by the
    // client-side router, which needs the real page: wait for the network
    // however long it takes.
    try {
      return await cacheOk(CACHE, request, await network);
    } catch {
      return cached || await caches.match('/offline/') || await caches.match('/');
    }
  }

  var timer;
  var timeout = new Promise(function (resolve) {
    timer = setTimeout(function () { resolve(null); }, NAV_TIMEOUT_MS);
  });
  var response = await Promise.race([network.catch(function () { return null; }), timeout]);
  clearTimeout(timer);
  if (response) return cacheOk(CACHE, request, response);

  // Too slow or failed: show the copy. The request is still in flight, and
  // when it does arrive it replaces the copy for the next visit.
  network.then(function (res) { return cacheOk(CACHE, request, res); }).catch(function () {});
  return cached;
}

async function staleWhileRevalidate(name, request) {
  var cache = await caches.open(name);
  var cached = await cache.match(request);
  var fresh = fetch(request)
    .then(function (res) { return cacheOk(name, request, res); })
    .catch(function () { return cached; });
  return cached || fresh;
}

// `name` is CACHE for what is dropped on each release, ASSET_CACHE for the
// fingerprinted bundles.
async function cacheFirst(name, request) {
  var cached = await caches.match(request);
  if (cached) return cached;
  try {
    return await cacheOk(name, request, await fetch(request));
  } catch {
    // Graceful offline fallback instead of a broken Response.error()
    return await caches.match('/offline/') || new Response('', { status: 503, statusText: 'Offline' });
  }
}

// ── Lifecycle ──────────────────────────────────────────────────

// Install: pre-cache the shell.
self.addEventListener('install', function (e) {
  e.waitUntil(
    caches.open(CACHE).then(function (c) {
      return c.addAll(PRECACHE);
    })
  );
  self.skipWaiting();
});

// Activate: drop the previous release's cache, trim the ones that persist.
self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(
        keys.filter(function (k) { return k !== CACHE && UNVERSIONED.indexOf(k) === -1; }).map(function (k) { return caches.delete(k); })
      );
    }).then(function () {
      return Promise.all([CACHE].concat(UNVERSIONED).map(trimCache));
    })
  );
  self.clients.claim();
});

// ── Fetch ──────────────────────────────────────────────────────

self.addEventListener('fetch', function (e) {
  if (e.request.method !== 'GET') return;

  var url = new URL(e.request.url);
  var sameOrigin = url.origin === self.location.origin;

  // Cross-origin CDN images: stale-while-revalidate (no-cors → opaque).
  if (!sameOrigin) {
    if (CDN_HOSTS.indexOf(url.host) !== -1 && url.pathname.match(/\.(jpg|jpeg|png|gif|webp|svg)$/i)) {
      e.respondWith(staleWhileRevalidate(IMG_CACHE, e.request));
    }
    return;
  }

  var path = url.pathname;
  var accept = e.request.headers.get('accept') || '';

  // HTML pages: network-first (always fresh content).
  if (accept.indexOf('text/html') !== -1) {
    e.respondWith(networkFirstHtml(e.request));
    return;
  }

  // Pagefind search index & catalog: stale-while-revalidate.
  if (path.indexOf('/pagefind/') === 0 || path === '/search-catalog.json') {
    e.respondWith(staleWhileRevalidate(CACHE, e.request));
    return;
  }

  // Static assets: cache-first.
  var isStatic = CACHE_FIRST.some(function (prefix) { return path.indexOf(prefix) === 0; });
  if (isStatic) {
    e.respondWith(cacheFirst(path.indexOf('/_astro/') === 0 ? ASSET_CACHE : CACHE, e.request));
  }
});
