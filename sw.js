/* Offline support: app shell is cached; network-first for the page so updates arrive, cache fallback when offline.
   Never touches any other site. The passive tree data is cached the first time it loads. */
var CACHE = 'poe2-companion-v4.37.0';
var SHELL = ['./', './index.html', './manifest.webmanifest', './icons/icon-192.png', './icons/icon-512.png', './icons/icon-maskable-512.png', './icons/apple-touch-icon.png', './icons/icon.svg'];
self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(SHELL.map(function (u) { return new Request(u, { cache: 'reload' }); })); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k.indexOf('poe2-companion-') === 0 && k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
self.addEventListener('fetch', function (e) {
  var req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;
  if (req.mode === 'navigate' || /\/(index\.html)?$/.test(url.pathname)) {
    var net = fetch(req).then(function (res) {
      if (res.ok) { var copy = res.clone(); caches.open(CACHE).then(function (c) { c.put('./index.html', copy); }); }
      return res;
    });
    function saved() { return caches.match('./index.html').then(function (r) { return r || caches.match('./'); }); }
    // On weak Wi-Fi, open the saved copy after 4 seconds instead of waiting; the download still finishes and updates the saved copy.
    var slow = new Promise(function (resolve) { setTimeout(function () { saved().then(function (r) { if (r) resolve(r); }); }, 4000); });
    e.respondWith(Promise.race([net.catch(function () { return saved(); }), slow]).then(function (r) { return r || net; }));
    e.waitUntil(net.then(function () {}, function () {}));   // keep the worker alive until the new copy is saved
    return;
  }
  if (/\/data\/status\.json$/.test(url.pathname)) {   // weekly data status: always ask the network, fall back to the last copy offline
    e.respondWith(fetch(req).then(function (res) {
      if (res.ok) { var copy = res.clone(); caches.open(CACHE).then(function (c) { c.put('./data/status.json', copy); }); }
      return res;
    }).catch(function () { return caches.match('./data/status.json').then(function (r) { return r || new Response('null', { headers: { 'Content-Type': 'application/json' } }); }); }));
    return;
  }
  e.respondWith(caches.match(req).then(function (hit) {
    return hit || fetch(req).then(function (res) {
      if (res.ok && (url.pathname.indexOf('/icons/') >= 0 || url.pathname.indexOf('/data/') >= 0 || url.pathname.indexOf('/game/') >= 0)) {   // the game file is saved the first time it loads, so it works offline after that
        var copy = res.clone();
        caches.open(CACHE).then(function (c) {
          return c.put(req, copy).then(function () {   // keep only the newest copy of each data file (old ?v= versions are dead weight)
            if (url.pathname.indexOf('/data/') < 0 && url.pathname.indexOf('/game/') < 0) return;
            return c.keys().then(function (ks) { return Promise.all(ks.filter(function (k) { var u = new URL(k.url); return u.pathname === url.pathname && u.search !== url.search; }).map(function (k) { return c.delete(k); })); });
          });
        });
      }
      return res;
    }).catch(function (e) {   // offline and this week's data file was never opened: last week's copy beats nothing
      if (url.pathname.indexOf('/data/') < 0) throw e;
      return caches.match(req, { ignoreSearch: true }).then(function (old) { if (old) return old; throw e; });
    });
  }));
});
