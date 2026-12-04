/* NEXUS — mémoire de la tablette (service worker). Les voix, images et le dictionnaire restent en mémoire :
   le jeu démarre vite et la voix de Denise est instantanée, même avec un Wi-Fi faible. Version injectée par publier.ps1. */
var V = "202612042107", CORE = "core-" + V, VOIX = "voix-1", LM = "lm-EAC9DA39";
self.addEventListener("install", function (e) { self.skipWaiting(); });
self.addEventListener("activate", function (e) {
  e.waitUntil(caches.keys().then(function (ks) { return Promise.all(ks.filter(function (k) { return k !== CORE && k !== VOIX && k !== LM; }).map(function (k) { return caches.delete(k); })); }).then(function () { return self.clients.claim(); }));
});
self.addEventListener("fetch", function (e) {
  var r = e.request, u = new URL(r.url);
  if (r.method !== "GET" || u.origin !== location.origin || r.headers.get("range") || /\.mp4$/.test(u.pathname)) return;
  var p = u.pathname.replace(/^.*\/nexus\//, "");
  if (p === "" || p === "index.html") { // la page : toujours la dernière version si le réseau répond
    e.respondWith(fetch(r).then(function (res) { var c = res.clone(); caches.open(CORE).then(function (x) { x.put("index.html", c); }); return res; }).catch(function () { return caches.match("index.html"); }));
    return;
  }
  var name = /^voix\/\d+\.mp3$/.test(p) ? VOIX : /^(motvec\.bin|motlist\.txt)$/.test(p) ? LM : CORE;
  e.respondWith(caches.open(name).then(function (c) {
    return c.match(r).then(function (hit) {
      return hit || fetch(r).then(function (res) { if (res.status === 200) c.put(r, res.clone()); return res; });
    });
  }));
});
