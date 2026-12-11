/* NEXUS — mémoire de la tablette (service worker). Les voix, images et le dictionnaire restent en mémoire :
   le jeu démarre vite et la voix de Denise est instantanée, même avec un Wi-Fi faible. Version injectée par publier.ps1. */
var V = "202612112136", CORE = "core-" + V, VOIX = "voix-pack" /* nom fixe : les numéros des voix ne changent jamais, on garde donc les voix déjà téléchargées d une version à l autre */, LM = "lm-2271478C";
self.addEventListener("install", function (e) { self.skipWaiting(); });
self.addEventListener("activate", function (e) {
  e.waitUntil(caches.keys().then(function (ks) { return Promise.all(ks.filter(function (k) { return k !== CORE && k !== LM && k.indexOf("voix-") !== 0; }).map(function (k) { return caches.delete(k); })); }).then(function () { return self.clients.claim(); }));
});
self.addEventListener("fetch", function (e) {
  var r = e.request, u = new URL(r.url);
  if (r.method !== "GET" || u.origin !== location.origin) return;
  if (/\.mp4$/.test(u.pathname)) { // vidéos : réseau d'abord ; hors ligne, la copie complète gardée par « Jouer hors ligne »
    e.respondWith(fetch(r).then(function (res) { if (res.status === 200 && !r.headers.get("range")) { var c = res.clone(); caches.open(LM).then(function (x) { x.put(u.href, c); }); } return res; })
      .catch(function () { return caches.open(LM).then(function (x) { return x.match(u.href); }).then(function (h) { return h || Response.error(); }); }));
    return;
  }
  if (r.headers.get("range")) return;
  // Voix : sur le réseau elles sont dans les tiroirs /nexus-voixK/ ; en mémoire elles gardent toujours le même nom (voix/N.mp3),
  // donc celles déjà téléchargées restent valables, même si on change un jour de tiroirs.
  var mv = /\/(?:nexus-voix\d+|nexus\/voix)\/(\d+)\.mp3$/.exec(u.pathname);
  if (mv) {
    var cle = new URL("voix/" + mv[1] + ".mp3", self.registration.scope).href, src = new URL("../nexus-voix" + (Math.floor(mv[1] / 25000) + 1) + "/" + mv[1] + ".mp3", self.registration.scope).href;
    e.respondWith(caches.match(cle).then(function (hit) { return hit || fetch(src, { signal: r.signal }).then(function (res) { if (res.status === 200) { var c = res.clone(); e.waitUntil(caches.open(VOIX).then(function (x) { return x.put(cle, c); }).catch(function () {})); } return res; }); }));
    return;
  }
  var p = u.pathname.replace(/^.*\/nexus\//, "");
  if (p === "" || p === "index.html") { // la page : toujours la dernière version si le réseau répond
    // Wi-Fi faible : au bout de 4 secondes on montre la copie en mémoire. On ne garde que les réponses valides.
    var net = fetch(r).then(function (res) { if (res.ok) { var c = res.clone(); caches.open(CORE).then(function (x) { x.put("index.html", c); }); } return res; });
    e.respondWith(new Promise(function (ok) {
      var done = false, t = setTimeout(function () { caches.match("index.html").then(function (h) { if (h && !done) { done = true; ok(h); } }); }, 4000);
      net.then(function (res) { if (!done) { done = true; clearTimeout(t); ok(res); } }).catch(function () { caches.match("index.html").then(function (h) { if (!done) { done = true; clearTimeout(t); ok(h || Response.error()); } }); });
    }));
    return;
  }
  if (/^voix\/\d+\.mp3$/.test(p)) { // voix : copie en mémoire (même dans un ancien tiroir « voix-… »), sinon réseau puis mise en mémoire
    e.respondWith(caches.match(r).then(function (hit) { return hit || fetch(r).then(function (res) { if (res.status === 200) { var c = res.clone(); caches.open(VOIX).then(function (x) { x.put(r, c); }); } return res; }); }));
    return;
  }
  var name = /^voix\/\d+\.mp3$/.test(p) ? VOIX : /^(motvec\.bin|motlist\.txt)$/.test(p) ? LM : CORE;
  e.respondWith(caches.open(name).then(function (c) {
    return c.match(r).then(function (hit) {
      return hit || fetch(r.mode === "navigate" ? r : new Request(r, { cache: "no-cache" })).then(function (res) { if (res.status === 200) c.put(r, res.clone()); return res; }); // no-cache : jamais une vieille copie du navigateur
    });
  }));
});
