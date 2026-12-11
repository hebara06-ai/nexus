/* NEXUS — Le Mot Caché : interface, maître du jeu vocal, musique cinématographique, dictée, progression. */
(function () {
  "use strict";
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var APP = $("#app");
  function setVh() { document.documentElement.style.setProperty("--vh", window.innerHeight + "px"); } setVh(); ["resize", "orientationchange", "fullscreenchange", "webkitfullscreenchange"].forEach(function (ev) { window.addEventListener(ev, function () { setVh(); setTimeout(setVh, 300); }); });
  var FAST = /[?&]fasttest/.test(location.search); /* mode test muet : jamais par une ancienne adresse ?fast */
  if (/[?&]fast(&|$)/.test(location.search) && !FAST && history.replaceState) history.replaceState(null, "", location.pathname);
  var LITE = /[?&]lite/.test(location.search) || (/Android/.test(navigator.userAgent) && (navigator.hardwareConcurrency || 4) <= 4 && !/[?&]full/.test(location.search)) || (!!navigator.deviceMemory && navigator.deviceMemory <= 2 && !/[?&]full/.test(location.search)); /* peu de mémoire vive : mode allégé aussi */
  if (LITE) document.documentElement.classList.add("lite");
  var LS = { get: function (k, d) { try { var v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } }, set: function (k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} } };
  var cfg = Object.assign({ muted: false, autoTrack: true, voice: true, subs: true, mic: true, vVoice: 1, vMusic: 0.6, vSfx: 0.7, rate: 1, mcVoice: "", edgeVoice: "fr-FR-DeniseNeural", oneVoice: true, name: "" }, LS.get("nexus_cfg", {}));
  if (!cfg.v4) { cfg.v4 = true; cfg.oneVoice = true; if (!cfg.edgeVoice) cfg.edgeVoice = "fr-FR-DeniseNeural"; LS.set("nexus_cfg", cfg); }
  if (!cfg.v3) { cfg.v3 = true; cfg.voice = true; cfg.muted = false; cfg.subs = true; if (!cfg.vMusic || cfg.vMusic < 0.2) cfg.vMusic = 0.6; if (!cfg.vVoice || cfg.vVoice < 0.3) cfg.vVoice = 1; LS.set("nexus_cfg", cfg); }
  function saveCfg() { LS.set("nexus_cfg", cfg); }
  /* Confort : « Lecture facile » (html.easy), « Animations calmes » (html.calm), « Mode petit enfant » (html.petit).
     Le mode petit enfant s'active aussi tout seul quand un joueur humain a moins de 8 ans (ui.petitAuto, fixé au lancement). */
  function isPetit() { return !!(cfg.petit || (typeof ui === "object" && ui && ui.petitAuto)); }
  function applyA11y() { var h = document.documentElement; h.classList.toggle("easy", !!cfg.easy); h.classList.toggle("calm", !!cfg.calm); h.classList.toggle("petit", isPetit()); }
  applyA11y(); window.nxPetit = isPetit;
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, FAST ? ms / 40 : ms); }); }
  function pick(a) { return a[Math.floor(Math.random() * a.length)]; }
  function fmtSay(x) { return Math.round(x) + " pour cent"; }
  function fmt(x) { return (Math.round(x * 10) / 10).toFixed(1).replace(".", ",") + " %"; }
  function mmss(ms) { ms = Math.max(0, Math.ceil(ms / 1000)); return Math.floor(ms / 60) + ":" + ("0" + (ms % 60)).slice(-2); }
  function vib(p) { try { if (navigator.vibrate) navigator.vibrate(p); } catch (e) {} }

  /* ================= SERVEUR LOCAL (voix neuronale, dictée, dictionnaire, sémantique) ================= */
  var srv = { tts: false, stt: false, sem: false, mot: false, ready: false };
  function getJSON(u) { return fetch(u, { cache: "no-cache" }).then(function (r) { return r.json(); }); }
  function reprobe() { if (srv.solo || (srv.tts && srv.sem)) return; getJSON("/health").then(function (h) { var was = srv.tts; srv.tts = !!h.tts; srv.stt = !!h.stt; srv.mot = !!h.sem; if (h.sem && !NX.semMode()) return getJSON("/semdata").then(function (d) { if (d && d.words) { NX.enableSem(d); srv.sem = true; } }); if (!was && srv.tts) toast("Voix du maître du jeu connectée"); }).catch(function () {}); }
  var reprobeT = setInterval(function () { if (srv.solo) return clearInterval(reprobeT); reprobe(); }, 4000);
  var ONLINE = /github\.io$/.test(location.hostname);
  if (ONLINE && "serviceWorker" in navigator) addEventListener("load", function () { try { navigator.serviceWorker.register("sw.js"); if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) {} });
  var srvProbe = (ONLINE ? (srv.sem = true, srv.solo = true, loadPack(), Promise.resolve()) : location.protocol.indexOf("http") === 0 ? Promise.race([getJSON("/health"), new Promise(function (_, j) { setTimeout(j, 3000); })]).then(function (h) { srv.tts = !!h.tts; srv.stt = !!h.stt; srv.sem = !!h.sem; srv.mot = !!h.sem; loadPack(); }).catch(function () { srv.sem = true; srv.solo = true; loadPack(); }) : Promise.resolve())
    .then(function () { if (!srv.sem) return; return getJSON(srv.solo ? "semdata.json" : "/semdata").catch(function () { return getJSON("semdata.json"); }).then(function (d) { if (d && d.words) return NX.enableSemAsync ? NX.enableSemAsync(d) : NX.enableSem(d); srv.sem = false; }).catch(function () { srv.sem = false; }); }) /* décodage des vecteurs par tranches : le menu reste réactif */
    .then(function () { srv.ready = true; if (srv.solo) { loadPack(); setTimeout(lmAuto, 20000); } }); /* dictionnaire (19 Mo) : chargé à la demande, préchargé seulement sur appareil rapide */

  /* Vérifie / corrige un mot ou une expression. Tout mot connu est admis (noms communs, villes, pays, personnes, marques…),
     sauf les mots grossiers, injurieux, sexuels ou pornographiques, refusés poliment (motGrossier, plus bas ; même liste dans serveur.py). */
  var THEMES = [["Tous les mots", []], ["Animaux", ["animal", "chien", "lion", "cheval", "loup"]], ["Oiseaux", ["oiseau", "aigle", "hibou", "moineau"]], ["Mer et vie marine", ["mer", "poisson", "requin", "baleine", "corail"]], ["Nature et verdure", ["forêt", "arbre", "herbe", "feuille", "jardin"]], ["Fleurs", ["fleur", "rose", "tulipe", "pétale"]], ["Architecture", ["architecture", "cathédrale", "pont", "colonne", "château"]], ["Sports", ["sport", "football", "tennis", "natation", "rugby"]], ["Musique", ["musique", "guitare", "piano", "opéra", "chanson"]], ["Religions", ["religion", "église", "mosquée", "prière", "dieu"]], ["Inventeurs et science", ["inventeur", "science", "électricité", "machine", "découverte"]], ["Peintres et art", ["peintre", "peinture", "tableau", "musée", "sculpture"]], ["Écrivains et livres", ["écrivain", "roman", "poème", "livre", "théâtre"]]];
  /* Sans le PC : vérification des mots personnels avec le pack embarqué (30 000 mots courants, mêmes vecteurs que le serveur). */
  var LM = null;
  function loadLM() {
    if (LM) return LM;
    LM = Promise.all([fetch("motlist.txt").then(function (r) { if (!r.ok) throw r.status; return r.text(); }), fetch("motvec.bin").then(function (r) { if (!r.ok) throw r.status; return r.arrayBuffer(); })]).then(function (x) {
      var words = x[0].split(/\r?\n/), n = words.length, D = 300, q = new Int8Array(x[1], 0, n * D), sc = new Float32Array(x[1].slice(n * D)), idx = Object.create(null); /* sans prototype : « constructor » n'est pas un mot connu */
      for (var i = 0; i < n; i++) if (!(words[i] in idx)) idx[words[i]] = i;
      return { words: words, idx: idx, q: q, sc: sc, D: D };
    });
    LM.catch(function () { LM = null; }); return LM;
  }
  function levD(a, b) { if (Math.abs(a.length - b.length) > 1) return 9; var p = [], i, j; for (j = 0; j <= b.length; j++) p[j] = j; for (i = 1; i <= a.length; i++) { var c = [i]; for (j = 1; j <= b.length; j++) c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); p = c; } return p[b.length]; }
  /* Mots outils (objet sans prototype : « constructor » n'en est pas un). */
  var LSTOP = Object.assign(Object.create(null), { le: 1, la: 1, les: 1, l: 1, de: 1, du: 1, des: 1, d: 1, un: 1, une: 1, et: 1, "à": 1, a: 1, au: 1, aux: 1, en: 1, sur: 1, sous: 1, dans: 1, par: 1, pour: 1, avec: 1, sans: 1, ce: 1, se: 1, s: 1, qu: 1, que: 1 });
  /* Forme sans accents (œ → oe) : reconnaît « napoleon », « beyonce », « hopital »… et sert au filtre de politesse. */
  function sansAccent(s) { s = String(s).toLowerCase(); return /^[\x00-\x7f]*$/.test(s) ? s : s.replace(/œ/g, "oe").replace(/æ/g, "ae").normalize("NFD").replace(/[̀-ͯ]/g, ""); } /* sans accent : évite normalize() (lent sur tablette) */
  /* Filtre de politesse : gros mots, injures (dont racistes et homophobes), mots sexuels ou pornographiques.
     Toujours le mot ENTIER (« habite », « conte », « culture », « calcul », « baisse » passent), sans accents ni majuscules,
     chiffres déguisés (« c0nnard ») et lettres répétées (« merdeeee ») ramenés à la forme normale.
     Écriture : « mot » = mot + pluriel s ; « mot+ » = aussi féminin e/es ; « mot= » = cette forme seule. Même liste : serveur.py (GROSSIER). */
  var GROSSIER = Object.create(null);
  ("merde merdeux merdeuse merdique merdier emmerder= emmerde emmerdes= emmerdeur+ emmerdeuse emmerdement putain pute putasse pouffiasse poufiasse petasse grognasse " +
   "salope salopard saloperie salaud connard connarde connasse conne con couille couillon+ couillonner= enculer= encule+ enculeur enfoire+ batard+ bordel " +
   "chier= chie chiant+ chiasse foutre= niquer= nique fdp= ntm= pd= pede tarlouze tantouze gouine fiotte tafiole travelo trouduc fion cul bite bitte teub teube zob chibre pine " +
   "zizi zezette nichon nibard foufoune branler= branle branlette branleur branleuse baise baiseur baiseuse partouze partouzer= orgie fellation sodomie sodomiser= sodomite " +
   "cunnilingus masturbation masturber= masturbe levrette gode godemiche sextoy vibromasseur ejaculation ejaculer= sperme orgasme porno pornographie pornographique porn= xxx= " +
   "erotique erotisme strip-tease striptease stripteaseuse prostitue+ pedophile pedophilie pedo zoophile zoophilie inceste penis vagin vulve clitoris testicule scrotum " +
   "sex= fuck fucking= fucker motherfucker shit bitch dick cock pussy asshole whore slut cum= boobs nigger nigga negro negre negresse bougnoule bougnoul youpin youtre " +
   "bicot crouille chinetoque bamboula niakoue triso abruti+ cretin+ debile imbecile idiot+ raclure garce cassos=").split(" ").forEach(function (w) {
    var m = /^([a-z-]+)([+=]?)$/.exec(w); (m[2] === "=" ? [""] : m[2] === "+" ? ["", "s", "e", "es"] : ["", "s"]).forEach(function (s) { GROSSIER[m[1] + s] = 1; });
  });
  var GROSSIER_EXPR = ["ta gueule", "ta race", "va te faire", "tete de noeud", "trou de balle", "suce ma", "suce moi", "suce mon", "strip tease"];
  /* Expressions normales qui contiennent un de ces mots : retirées avant le contrôle. */
  var POLI_OK = new RegExp("(^| )(" + ["culs? de (sac|jatte|lampe|poule|four|bouteille)s?", "(gratte|tape) culs?", "comic con", "sex appeal", "cul blanc", "pique niqu[a-z]*", "branle bas", "chili con carne", "con carne", "moby dick", "philip k dick", "dick rivers", "cum laude", "rio negro", "pain batard"].join("|") + ")(?= |$)", "g");
  var POLI_OK1 = new RegExp(POLI_OK.source); /* même motif, sans « g », pour .test() */
  var LEET = { "0": "o", "1": "i", "3": "e", "4": "a", "5": "s", "7": "t", "8": "b", "@": "a", "$": "s", "€": "e" };
  NX.rude = function (t) { return motGrossier(t); };
  function motGrossier(text) {
    var t = sansAccent(text).replace(/[0134578@$€]/g, function (c) { return LEET[c]; }).replace(/[^a-z-]+/g, " ").replace(/-+/g, "-");
    var s = (" " + t.replace(/-/g, " ").replace(/ +/g, " ") + " ").replace(POLI_OK, " ");
    for (var e = 0; e < GROSSIER_EXPR.length; e++) if (s.indexOf(" " + GROSSIER_EXPR[e] + " ") >= 0) return true;
    var toks = s.split(" ").concat(t.split(" ").filter(function (x) { return x.indexOf("-") > 0 && !POLI_OK1.test(x.replace(/-/g, " ")); }));
    for (var i = 0; i < toks.length; i++) { var k = toks[i]; if (k && (GROSSIER[k] || GROSSIER[k.replace(/(.)\1{2,}/g, "$1")] || GROSSIER[k.replace(/(.)\1{2,}/g, "$1$1")])) return true; }
    return false;
  }
  /* Index sans accents du pack hors ligne, construit une seule fois, au premier mot introuvable tel quel. */
  function flatLM(M) {
    if (M.fl) return M;
    var fl = new Array(M.words.length), fi = Object.create(null);
    for (var i = 0; i < M.words.length; i++) { var k = sansAccent(M.words[i]); fl[i] = k; if (!(k in fi)) fi[k] = i; }
    M.fl = fl; M.fi = fi; return M;
  }
  /* Forme connue d'un mot (exacte, sinon sans tenir compte des accents), ou null. Mots composés : chaque partie. */
  function motConnu(M, w) {
    if (w in M.idx || LSTOP[w]) return w;
    var id = flatLM(M).fi[sansAccent(w)]; if (id !== undefined) return M.words[id];
    if (w.indexOf("-") < 0) return null;
    var ps = w.split("-").filter(Boolean), out = [];
    for (var i = 0; i < ps.length; i++) { var p = motConnu(M, ps[i]); if (!p) return null; out.push(p); }
    return out.length ? out.join("-") : null;
  }
  async function localMot(text) {
    var raw = text.replace(/\s+/g, " ").trim().slice(0, 80); if (/\d/.test(raw)) return { ok: false, msg: "Utilisez uniquement des lettres." };
    var toks = raw.toLowerCase().split(/[\s'’]+/).filter(Boolean); if (!toks.length) return null;
    var M = await Promise.race([loadLM(), sleep(30000).then(function () { return null; })]), fixed = [], auto = false; if (!M) return null;
    /* Expression écrite sans traits d'union : « arc en ciel » → « arc-en-ciel », « chauve souris » → « chauve-souris ». */
    if (toks.length > 1 && toks.length < 5) { var jn = toks.join("-"); if (jn in M.idx || (flatLM(M).fi[sansAccent(jn)] !== undefined)) toks = [motConnu(M, jn)]; }
    for (var t = 0; t < toks.length; t++) {
      var w = toks[t]; if (!/^[a-zß-öø-ÿœæ-]+$/.test(w)) return { ok: false, msg: "Utilisez uniquement des lettres." };
      var kn = motConnu(M, w); if (kn) { fixed.push(kn); continue; }
      /* Faute de frappe : le mot le plus fréquent à une lettre près (accents ignorés), jamais un mot grossier. */
      var f = sansAccent(w), fl = flatLM(M).fl, best = null;
      for (var i = 0; i < fl.length && !best; i++) { var c = fl[i]; if (c[0] === f[0] && levD(c, f) <= 1 && !motGrossier(c)) best = M.words[i]; }
      if (best) { fixed.push(best); auto = true; continue; }
      var sug = []; for (var k = 0; k < fl.length && sug.length < 3; k++) { var c2 = fl[k]; if (Math.abs(c2.length - f.length) <= 2 && c2.slice(0, 2) === f.slice(0, 2) && levD(c2.slice(0, f.length + 1), f) <= 2 && !motGrossier(c2)) sug.push(M.words[k]); }
      return { ok: false, suggestions: sug, msg: "Je ne connais pas ce mot." };
    }
    var use = fixed.filter(function (x) { return !LSTOP[x]; }); if (!use.length) use = fixed;
    var v = new Float32Array(M.D), cnt = 0;
    function addV(id) { var s = M.sc[id], o = id * M.D; for (var d = 0; d < M.D; d++) v[d] += M.q[o + d] * s; cnt++; }
    /* Mot composé connu (« chauve-souris ») : son propre vecteur ; sinon moyenne de ses parties porteuses de sens. */
    use.forEach(function (x) { if (M.idx[x] !== undefined) return addV(M.idx[x]); x.split("-").forEach(function (p) { if (M.idx[p] !== undefined && !LSTOP[p]) addV(M.idx[p]); }); });
    if (!cnt) return { ok: false, rare: true, msg: "Mot reconnu mais trop rare pour le moteur de proximité." };
    var nn = 0; for (var d2 = 0; d2 < M.D; d2++) nn += v[d2] * v[d2]; nn = Math.sqrt(nn) || 1;
    var i16 = new Int16Array(M.D); for (var d3 = 0; d3 < M.D; d3++) i16[d3] = Math.max(-32767, Math.min(32767, Math.round(v[d3] / nn * 16000)));
    var by = new Uint8Array(i16.buffer), bin = ""; for (var b = 0; b < by.length; b++) bin += String.fromCharCode(by[b]);
    var word = fixed.join(" "); if (!auto && word === raw.toLowerCase().split(/[\s'’]+/).filter(Boolean).join(" ")) word = raw.toLowerCase(); /* garde « l'amour » tel quel */
    var key = NX.addVec(word, btoa(bin));
    return { ok: true, key: key, word: word, auto: auto || word !== raw.toLowerCase(), from: raw };
  }
  function refusPoli() { return { ok: false, rude: true, suggestions: [], msg: "Restons courtois : ce mot n'est pas accepté." }; }
  /* Filtre aussi le résultat : mot retenu après correction automatique, et suggestions proposées. */
  function filtrePoli(r) { if (r && r.ok && motGrossier(r.word)) return refusPoli(); if (r && r.suggestions) r.suggestions = r.suggestions.filter(function (s) { return !motGrossier(s); }); return r; }
  async function lookupWord(text) {
    text = String(text || "").trim();
    if (!text) return { ok: false, msg: "" };
    if (motGrossier(text)) return refusPoli(); /* avant toute recherche, avec ou sans le PC */
    /* Mot déjà connu du jeu (mots secrets de l'encyclopédie : narval, kitsune…) : accepté directement. */
    try { if (NX.semMode() && NX.hasVec(text)) { var rk = NX.resolve(text); if (rk && rk.ok) return { ok: true, key: rk.key, word: rk.word, auto: false, from: text }; } } catch (e) {}
    if (srv.sem && srv.mot) {
      try {
        var r = await getJSON("/mot?w=" + encodeURIComponent(text));
        if (r.reason === "grossier" || (r.ok && motGrossier(r.word))) return refusPoli();
        if (r.ok) { var key = NX.addVec(r.word, r.vec); return { ok: true, key: key, word: r.word, auto: !!r.auto && NX.norm(r.from) !== NX.norm(r.word), from: r.from }; }
        if (r.reason === "chiffres" || r.reason === "caracteres") return { ok: false, msg: "Utilisez uniquement des lettres." };
        if (r.reason === "rare") return { ok: false, rare: true, msg: "Mot reconnu mais trop rare pour le moteur de proximité." };
        return filtrePoli({ ok: false, suggestions: r.suggestions || [], msg: "Je ne connais pas ce mot." });
      } catch (e) { /* serveur indisponible : repli local */ }
    }
    if (srv.sem) { try { var lw = await localMot(text); if (lw) return filtrePoli(lw); } catch (e) {} }
    var c = NX.correct(text);
    if (c.ok) return filtrePoli({ ok: true, key: c.key, word: c.word, auto: !!c.auto, from: c.from });
    return filtrePoli({ ok: false, suggestions: c.suggestions || [], msg: "Mot absent du lexique hors ligne." });
  }

  /* ================= AUDIO : effets ================= */
  var Aud = {
    ctx: null, master: null, mus: null, sfx: null, voice: null, duck: 1,
    init: function () {
      if (this.ctx) { if (this.ctx.state !== "running" && this.ctx.state !== "closed") { try { var rp = this.ctx.resume(); if (rp && rp.catch) rp.catch(function () {}); } catch (e) {} } return; } /* aussi « interrupted » (iOS) */
      var AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
      try { this.ctx = LITE ? new AC({ latencyHint: "playback" }) : new AC(); } catch (e) { this.ctx = new AC(); }
      var comp = this.ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 5; comp.connect(this.ctx.destination);
      this.master = this.ctx.createGain(); this.master.connect(comp);
      this.mus = this.ctx.createGain(); this.mus.connect(this.master); this.sfx = this.ctx.createGain(); this.sfx.connect(this.master); this.voice = this.ctx.createGain(); this.voice.connect(this.master);
      this.applyVol(); Cine.init(this.ctx, this.mus);
    },
    applyVol: function () { if (!this.ctx) return; this.master.gain.value = cfg.muted ? 0 : 1; this.mus.gain.value = 1.7 * cfg.vMusic * this.duck; this.sfx.gain.value = 0.55 * cfg.vSfx; this.voice.gain.value = 1.5 * cfg.vVoice; },
    setDuck: function (d) { this.duck = d; if (this.ctx) this.mus.gain.setTargetAtTime(1.7 * cfg.vMusic * d, this.ctx.currentTime, 0.25); },
    tone: function (f, d, type, v, when) {
      if (!this.ctx) return; var c = this.ctx, t = c.currentTime + (when || 0), o = c.createOscillator(), g = c.createGain();
      o.type = type || "sine"; o.frequency.value = f; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v || 0.4, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + d); o.connect(g); g.connect(this.sfx); o.start(t); o.stop(t + d + 0.05);
    },
    play: function (n) {
      if (!this.ctx) return; var T = this.tone.bind(this);
      if (n === "ok") { T(660, .18, "triangle", .35); T(990, .3, "triangle", .3, .1); }
      else if (n === "hit") { [523, 659, 784, 1047, 1319].forEach(function (f, i) { T(f, .6, "triangle", .35, i * .08); }); Cine.boom(); }
      else if (n === "bad") { T(180, .35, "sawtooth", .22); T(140, .4, "sawtooth", .22, .15); }
      else if (n === "reveal") { T(300, .25, "sine", .4); T(450, .25, "sine", .3, .12); T(900, .5, "triangle", .25, .24); }
      else if (n === "tick") { T(1200, .05, "square", .1); }
      else if (n === "win") { Cine.sting("win"); }
      else if (n === "env") { T(220, .2, "sine", .3); T(330, .3, "sine", .25, .1); }
      else if (n === "coin") { T(1318, .1, "square", .18); T(1760, .25, "square", .18, .08); }
    }
  };

  /* ================= MUSIQUE CINÉMATOGRAPHIQUE ADAPTATIVE ================= */
  var Cine = {
    ctx: null, out: null, bus: null, send: null, scene: "off", timer: null, nextT: 0, step: 0, lv: { pad: 0, arp: 0, bass: 0, beat: 0, hat: 0, cut: 600 }, noise: null, running: false,
    SC: {
      menu: { bpm: 66, pad: .5, arp: .14, bass: .35, beat: .08, hat: 0, cut: 650, prog: "min" },
      think: { bpm: 96, pad: .45, arp: .3, bass: .42, beat: .35, hat: .12, cut: 1200, prog: "min", drive: .45 },
      tense: { bpm: 112, pad: .5, arp: .45, bass: .55, beat: .75, hat: .3, cut: 1900, prog: "min", drive: .8 },
      apoc: { bpm: 126, pad: .45, arp: .5, bass: .6, beat: 1, hat: .4, cut: 2600, prog: "min2", drive: 1 },
      victory: { bpm: 100, pad: .6, arp: .45, bass: .45, beat: .2, hat: .1, cut: 1800, prog: "maj" },
      off: { bpm: 70, pad: 0, arp: 0, bass: 0, beat: 0, hat: 0, cut: 400, prog: "min" }
    },
    PROG: {
      min2: [{ r: 33, p: [45, 52, 57, 60], a: [57, 60, 64, 69] }, { r: 29, p: [41, 48, 53, 57], a: [53, 57, 60, 65] }, { r: 31, p: [43, 50, 55, 59], a: [55, 59, 62, 67] }, { r: 28, p: [40, 47, 52, 56], a: [52, 56, 59, 64] }],
      min: [{ r: 38, p: [50, 57, 62, 65], a: [62, 65, 69, 74] }, { r: 34, p: [46, 53, 58, 62], a: [58, 62, 65, 70] }, { r: 41, p: [53, 57, 60, 65], a: [60, 65, 69, 72] }, { r: 36, p: [48, 55, 60, 64], a: [60, 64, 67, 72] }],
      maj: [{ r: 41, p: [53, 57, 60, 65], a: [65, 69, 72, 77] }, { r: 36, p: [48, 55, 60, 64], a: [64, 67, 72, 76] }, { r: 38, p: [50, 57, 62, 65], a: [62, 65, 69, 74] }, { r: 34, p: [46, 53, 58, 62], a: [65, 70, 74, 77] }]
    },
    ti: 0, tr: 0, swapAt: 0, onTrack: null,
    T: [
      { name: "Obsidienne", tr: 0, bm: 1, prog: "min", pat: [0, 1, 2, 3, 2, 1, 3, 2], wave: "triangle" },
      { name: "Cendres", tr: -2, bm: 0.92, prog: "min2", pat: [0, 2, 1, 3, 2, 3, 1, 2], wave: "triangle" },
      { name: "Vertige", tr: 3, bm: 1.08, prog: "min", pat: [3, 2, 1, 0, 1, 2, 3, 2], wave: "triangle" },
      { name: "Minuit", tr: -5, bm: 0.86, prog: "min2", pat: [0, 1, 0, 2, 0, 3, 2, 1], wave: "triangle" },
      { name: "Cathédrale", tr: 2, bm: 0.95, prog: "min2", pat: [0, 3, 1, 3, 2, 3, 1, 3], wave: "triangle" },
      { name: "Fracture", tr: -7, bm: 1.04, prog: "min", pat: [0, 0, 2, 1, 3, 1, 2, 0], wave: "triangle" },
      { name: "Aube", tr: 5, bm: 0.82, prog: "maj", pat: [0, 2, 1, 3, 2, 1, 3, 1], wave: "sine" },
      { name: "Brume", tr: -3, bm: 0.8, prog: "min2", pat: [0, 1, 2, 1, 3, 2, 1, 0], wave: "sine" }
    ],
    pick: function (i) { if (!this.ctx) return; this.ti = i; this.tr = this.T[i].tr; this.swapAt = this.ctx.currentTime + 1e6; this.lv.pad *= 0.15; this.lv.arp *= 0.1; this.lv.bass *= 0.3; if (this.onTrack) this.onTrack(this.T[i].name); },
    nextTrack: function () {
      if (!this.ctx) return; this.ti = (this.ti + 1) % this.T.length; this.tr = this.T[this.ti].tr; this.swapAt = this.ctx.currentTime + 95 + Math.random() * 40;
      this.lv.pad *= 0.15; this.lv.arp *= 0.1; this.lv.bass *= 0.3; if (this.onTrack) this.onTrack(this.T[this.ti].name);
    },
    init: function (ctx, out) {
      this.swapAt = ctx.currentTime + 100; this.ti = Math.floor(Math.random() * this.T.length); this.tr = this.T[this.ti].tr;
      this.ctx = ctx; this.out = out; this.bus = ctx.createGain(); this.bus.gain.value = 0.5; this.bus.connect(out);
      this.send = ctx.createGain(); this.send.gain.value = 0.45;
      if (LITE) { var dl = ctx.createDelay(1), fb = ctx.createGain(), lp = ctx.createBiquadFilter(); dl.delayTime.value = 0.33; fb.gain.value = 0.35; lp.type = "lowpass"; lp.frequency.value = 1800; this.send.connect(dl); dl.connect(lp); lp.connect(fb); fb.connect(dl); lp.connect(this.bus); var nb0 = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate), nd0 = nb0.getChannelData(0); for (var j0 = 0; j0 < nd0.length; j0++) nd0[j0] = Math.random() * 2 - 1; this.noise = nb0; return; }
      var conv = ctx.createConvolver(), len = Math.floor(ctx.sampleRate * 2.4), ir = ctx.createBuffer(2, len, ctx.sampleRate);
      for (var c = 0; c < 2; c++) { var d = ir.getChannelData(c); for (var i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.6); }
      conv.buffer = ir; this.send.connect(conv); conv.connect(this.bus);
      var nb = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate), nd = nb.getChannelData(0); for (var j = 0; j < nd.length; j++) nd[j] = Math.random() * 2 - 1; this.noise = nb;
    },
    hz: function (m) { return 440 * Math.pow(2, (m + this.tr - 69) / 12); },
    spb: function () { return 60 / (this.SC[this.scene].bpm * this.T[this.ti].bm); },
    set: function (scene) {
      this.scene = scene; if (!this.ctx || scene === "off") return;
      if (!this.running) { this.running = true; this.nextT = this.ctx.currentTime + 0.1; this.step = 0; var self = this; this.timer = setInterval(function () { self.sched(); }, LITE ? 120 : 60); }
    },
    stop: function () { this.scene = "off"; },
    sched: function () {
      var c = this.ctx; if (!c) return; if (cfg.autoTrack && this.scene !== "off" && c.currentTime > this.swapAt) this.nextTrack(); var sc = this.SC[this.scene], k = 0.04, lv = this.lv;
      lv.pad += (sc.pad - lv.pad) * k; lv.arp += (sc.arp - lv.arp) * k; lv.bass += (sc.bass - lv.bass) * k; lv.beat += (sc.beat - lv.beat) * k; lv.hat += (sc.hat - lv.hat) * k; lv.cut += (sc.cut - lv.cut) * k;
      if (this.scene === "off" && lv.pad < 0.01 && lv.bass < 0.01) { clearInterval(this.timer); this.running = false; return; }
      if (this.nextT < c.currentTime - 0.05) this.nextT = c.currentTime + 0.05;
      while (this.nextT < c.currentTime + (LITE ? 0.8 : 0.4)) { this.playStep(this.step, this.nextT); this.nextT += this.spb() / 2; this.step = (this.step + 1) % 32; }
    },
    playStep: function (s, t) {
      var sc = this.SC[this.scene], prog = this.PROG[sc.prog === "maj" ? "maj" : this.T[this.ti].prog], bar = (s >> 3) & 3, pos = s & 7, ch = prog[bar], lv = this.lv, spb = this.spb();
      if (pos === 0) { this.pad(ch, t, spb * 4); this.bass(ch.r, t, spb * 4); if (bar === 0 && lv.beat > 0.5) this.kick(t, 1.2, 38); }
      if (lv.beat > 0.05) { if (pos === 0) this.kick(t, lv.beat, 55); if (pos === 2) this.kick(t, lv.beat * 0.6, 55); if (pos === 4 && lv.beat > 0.7) this.kick(t, lv.beat * 0.7, 55); }
      if (lv.arp > 0.05) { var pat = this.T[this.ti].pat, n = ch.a[pat[pos]] + (pos === 6 ? 12 : 0); this.pluck(t, this.hz(n), lv.arp * (pos % 2 ? 0.55 : 1)); }
      if (lv.hat > 0.05 && pos % 2 === 1) this.hat(t, lv.hat);
      if (sc.drive) { this.drv(ch.r + (pos % 2 ? 12 : 0), t, spb / 2, sc.drive * lv.bass); if ((pos === 2 || pos === 6) && lv.beat > 0.3) this.snare(t, lv.beat); if (pos === 0 && bar % 2 === 0 && lv.beat > 0.6) this.kick(t, 1.3, 32); }
    },
    /* basse pulsée en croches (course contre la montre) et caisse claire : musique rythmée et menaçante */
    drv: function (m, t, dur, v) {
      if (v < 0.02) return; var c = this.ctx, o = c.createOscillator(), f = c.createBiquadFilter(), g = c.createGain(); o.type = "sawtooth"; o.frequency.value = this.hz(m - 12);
      f.type = "lowpass"; f.Q.value = 6; f.frequency.setValueAtTime(this.lv.cut * 0.9, t); f.frequency.exponentialRampToValueAtTime(140, t + dur * 0.9);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.22 * v, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur * 0.95);
      o.connect(f); f.connect(g); g.connect(this.bus); o.start(t); o.stop(t + dur);
    },
    snare: function (t, v) {
      var c = this.ctx; if (!this.noise) return; var s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.noise; f.type = "bandpass"; f.frequency.value = 1900; f.Q.value = 0.8;
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.3 * Math.min(1, v), t + 0.005); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
      s.connect(f); f.connect(g); g.connect(this.bus); g.connect(this.send); s.start(t); s.stop(t + 0.22);
    },
    pad: function (ch, t, dur) {
      var c = this.ctx, lv = this.lv, f = c.createBiquadFilter(), g = c.createGain(); f.type = "lowpass"; f.Q.value = 0.6;
      f.frequency.setValueAtTime(lv.cut * 0.5, t); f.frequency.linearRampToValueAtTime(lv.cut, t + dur * 0.6); f.frequency.linearRampToValueAtTime(lv.cut * 0.6, t + dur);
      var peak = Math.max(0.2 * lv.pad, 0.0002); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + 0.9); g.gain.setValueAtTime(peak, t + dur - 0.2); g.gain.linearRampToValueAtTime(0.0001, t + dur + 1.2);
      f.connect(g); g.connect(this.bus); g.connect(this.send); var self = this;
      ch.p.forEach(function (m) { (LITE ? [0] : [-7, 7]).forEach(function (dt) { var o = c.createOscillator(); o.type = self.T[self.ti].wave; o.frequency.value = self.hz(m); o.detune.value = dt; o.connect(f); o.start(t); o.stop(t + dur + 1.4); }); });
    },
    bass: function (m, t, dur) {
      var c = this.ctx, o = c.createOscillator(), o2 = c.createOscillator(), g = c.createGain(), peak = 0.5 * this.lv.bass; if (peak < 0.005) return;
      o.type = "sine"; o.frequency.value = this.hz(m); o2.type = "triangle"; o2.frequency.value = this.hz(m);
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + 0.15); g.gain.setValueAtTime(peak, t + dur - 0.3); g.gain.linearRampToValueAtTime(0.0001, t + dur);
      o.connect(g); o2.connect(g); g.connect(this.bus); o.start(t); o2.start(t); o.stop(t + dur + 0.05); o2.stop(t + dur + 0.05);
    },
    kick: function (t, v, f0) {
      var c = this.ctx, o = c.createOscillator(), g = c.createGain(); o.type = "sine"; o.frequency.setValueAtTime(f0 * 2.6, t); o.frequency.exponentialRampToValueAtTime(f0 * 0.7, t + 0.18);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.4 * Math.min(1.2, v), t + 0.03); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.45); o.connect(g); g.connect(this.bus); g.connect(this.send); o.start(t); o.stop(t + 0.5);
    },
    pluck: function (t, f, v) {
      var c = this.ctx, o = c.createOscillator(), fl = c.createBiquadFilter(), g = c.createGain(); o.type = "triangle"; o.frequency.value = f; fl.type = "lowpass"; fl.frequency.setValueAtTime(2000, t); fl.frequency.exponentialRampToValueAtTime(500, t + 0.35);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.22 * v, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.5); o.connect(fl); fl.connect(g); g.connect(this.bus); g.connect(this.send); o.start(t); o.stop(t + 0.6);
    },
    hat: function (t, v) {
      var c = this.ctx, s = c.createBufferSource(), h = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.noise; h.type = "highpass"; h.frequency.value = 7500;
      g.gain.setValueAtTime(0.04 * v, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.06); s.connect(h); h.connect(g); g.connect(this.bus); s.start(t, Math.random() * 0.5); s.stop(t + 0.08);
    },
    riser: function (sec) {
      if (!this.ctx) return; var c = this.ctx, t = c.currentTime, s = c.createBufferSource(), b = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.noise; s.loop = true;
      b.type = "bandpass"; b.Q.value = 3; b.frequency.setValueAtTime(300, t); b.frequency.exponentialRampToValueAtTime(6500, t + sec); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.22, t + sec * 0.95); g.gain.linearRampToValueAtTime(0, t + sec + 0.05);
      s.connect(b); b.connect(g); g.connect(this.bus); g.connect(this.send); s.start(t); s.stop(t + sec + 0.1);
    },
    boom: function () {
      if (!this.ctx) return; var c = this.ctx, t = c.currentTime; this.kick(t, 1.3, 42);
      var s = c.createBufferSource(), l = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.noise; l.type = "lowpass"; l.frequency.setValueAtTime(2500, t); l.frequency.exponentialRampToValueAtTime(120, t + 1.2); g.gain.setValueAtTime(0.5, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.4); s.connect(l); l.connect(g); g.connect(this.bus); g.connect(this.send); s.start(t); s.stop(t + 1.5);
    },
    sting: function (kind) {
      if (!this.ctx) return; var self = this, base = kind === "win" ? [60, 64, 67, 72, 76, 79, 84] : [57, 60, 64, 69];
      this.boom(); base.forEach(function (m, i) { self.pluck(self.ctx.currentTime + 0.12 + i * 0.13, self.hz(m), 1.6); });
    }
  };

  /* ================= VOIX : neuronale (serveur) + repli navigateur ================= */
  var Voice = { list: [], ready: false, skipFlag: false, src: null, pending: 0, chain: Promise.resolve(),
    load: function () {
      if (!window.speechSynthesis) return; var all = speechSynthesis.getVoices() || [];
      this.list = all.filter(function (v) { return /^fr/i.test(v.lang); });
      this.list.sort(function (a, b) { function q(v) { return (/Natural|Neural|Online/i.test(v.name) ? 4 : 0) + (/Google/i.test(v.name) ? 2 : 0); } return q(b) - q(a); });
      this.ready = this.list.length > 0;
    },
    voiceFor: function (who) { if (!this.list.length) return null; if (who === "mc") { var s = this.list.filter(function (v) { return v.name === cfg.mcVoice; })[0]; return s || this.list[0]; } return this.list[({ athena: 1, orion: 2, nova: 3, atlas: 4, sphinx: 5 })[who] % this.list.length || 0]; },
    gen: 0, flush: function () { this.gen++; this.skip(); },
    skip: function () { this.skipFlag = true; if (this.src) { try { this.src.stop(); } catch (e) {} } (this.srcs || []).forEach(function (x) { try { x.stop(); } catch (e) {} }); this.srcs = []; Face.tl = null; if (window.speechSynthesis) speechSynthesis.cancel(); }
  };
  if (window.speechSynthesis) { Voice.load(); speechSynthesis.onvoiceschanged = function () { Voice.load(); }; }
  var sub = $("#subtitle");
  function showSub(who, text) { if (!cfg.subs) return; sub.innerHTML = "<b>" + esc(who) + " :</b> " + esc(text); sub.style.display = "block"; }
  function hideSub() { sub.style.display = "none"; }
  function markTalk(who) { document.querySelectorAll(".pl.talk").forEach(function (e) { e.classList.remove("talk"); }); if (who && who !== "mc") { var e = document.querySelector('.pl[data-prof="' + who + '"]'); if (e) e.classList.add("talk"); } }
  function splitText(t) {
    var parts = t.match(/[^.!?…]+[.!?…]*/g) || [t], out = [], cur = "";
    parts.forEach(function (p) { p = p.trim(); if (!p) return; if ((cur + " " + p).length < 190 && cur.length < 12) cur = (cur + " " + p).trim(); else { if (cur) out.push(cur); cur = p; } });
    if (cur) out.push(cur); return out;
  }
  /* Pack de voix : les phrases du jeu enregistrées d'avance avec la vraie voix (Denise), pour jouer sans ordinateur. */
  var PACK = null;
  function packKey(t) { return String(t).replace(/\s+/g, " ").trim(); }
  var PACKP;
  /* Voix en ligne : rangées par tiroirs de 25 000 dans des sites voisins (nexus-voix1, nexus-voix2…), car GitHub limite chaque site à 1 Go. En local : dossier voix/. */
  function voixURL(id) { return /github\.io$/.test(location.hostname) ? "../nexus-voix" + (Math.floor(id / 25000) + 1) + "/" + id + ".mp3" : "voix/" + id + ".mp3"; }
  function loadPack(n) { if (PACK || (PACKP && !n)) return PACKP; PACKP = fetch("voix/index.json", { cache: "no-cache" }).then(function (r) { if (!r.ok) throw 0; return r.json(); }).then(function (j) { PACK = j; NORM = null; warmNorm(j); }).catch(function () { if ((n | 0) < 5) setTimeout(function () { loadPack((n | 0) + 1); }, 3000); }); return PACKP; }
  /* Index normalisé des phrases enregistrées (14 000+) préparé par tranches en arrière-plan : sinon ~300 ms de gel à la première réplique sur tablette. */
  function warmNorm(P) { var ks = Object.keys(P), m = {}, i = 0; (function step() { if (PACK !== P || NORM) return; for (var e = Math.min(ks.length, i + 1200); i < e; i++) { var nk = normK(ks[i]); if (nk && m[nk] == null) m[nk] = P[ks[i]]; } if (i < ks.length) setTimeout(step, 30); else NORM = m; })(); }
  /* Assemblage : une phrase absente du pack est reconstituée avec des morceaux de la vraie voix (nombres, prénoms, bouts de phrase),
     enchaînés sans trou sur l'horloge audio. Plus de voix robot. */
  var NORM = null, BUFC = {}, BUFN = [], SKIPW = {};
  function skipNames() { SKIPW = {}; try { G.view().players.forEach(function (p) { normK(p.name).split(" ").forEach(function (w) { SKIPW[w] = 1; }); }); } catch (e) {} }
  function normK(s) { return String(s).toLowerCase().replace(/[\u2019`]/g, "'").replace(/[«»"\u201c\u201d.,!?…:;()\u2013\u2014-]/g, " ").replace(/\s+/g, " ").trim(); }
  function plan(part) { if (!PACK) return null; var id = PACK[packKey(part)]; if (id != null) return [id]; if (!NORM) { NORM = {}; for (var k in PACK) { var nk = normK(k); if (nk && NORM[nk] == null) NORM[nk] = PACK[k]; } }
    var t = normK(part); if (!t) return []; t = t.split(" "); var n = t.length, best = [0], from = [], pid = [];
    for (var b = 1; b <= n; b++) { best[b] = 1e9; for (var a = Math.max(0, b - 40); a < b; a++) { if (best[a] >= 1e9) continue; var c = t.slice(a, b).join(" "), hid = NORM[c], cost = hid != null ? 1 : (b - a === 1 && SKIPW[c] ? 0.5 : 1e9); if (best[a] + cost < best[b]) { best[b] = best[a] + cost; from[b] = a; pid[b] = hid; } } }
    if (best[n] >= 1e9) { (window.__miss = window.__miss || []).push(part); return null; }
    var out = []; for (var e = n; e > 0; e = from[e]) if (pid[e] != null) out.unshift(pid[e]);
    return out; }
  function envOf(b) { var d = b.getChannelData(0), h = Math.round(b.sampleRate * 0.02), n = Math.ceil(d.length / h), e = new Float32Array(n), mx = 1e-4, j, k; for (j = 0; j < n; j++) { var s2 = 0, a = j * h, z = Math.min(d.length, a + h); for (k = a; k < z; k += 4) s2 += d[k] * d[k]; e[j] = Math.sqrt(s2 * 4 / Math.max(1, z - a)); if (e[j] > mx) mx = e[j]; } for (j = 0; j < n; j++) e[j] = Math.min(1, e[j] / mx * 1.25); return e; }
  function trimB(b) { var d = b.getChannelData(0), a = 0, e = d.length - 1, th = 0.008, sr = b.sampleRate; while (a < e && Math.abs(d[a]) < th) a++; while (e > a && Math.abs(d[e]) < th) e--; return { b: b, o: Math.max(0, a / sr - 0.03), d: Math.min(b.duration, (e - a) / sr + 0.1), env: envOf(b) }; }
  function getBuf(id) { if (BUFC[id]) return BUFC[id]; var p = Promise.race([fetch(voixURL(id)), new Promise(function (_, j) { setTimeout(function () { j(new Error("lent")); }, 9000); })]).then(function (r) { if (!r.ok) throw new Error("pack"); return r.arrayBuffer(); }).then(function (ab) { return new Promise(function (res, rej) { Aud.ctx.decodeAudioData(ab, res, rej); }); }).then(trimB);
    BUFC[id] = p; BUFN.push(id); if (BUFN.length > 70) delete BUFC[BUFN.shift()]; p.catch(function () { delete BUFC[id]; }); return p; }
  function prefetch(text) { try { if (!PACK || !Aud.ctx || !cfg.voice || cfg.muted || FAST) return; splitText(text).slice(0, 2).forEach(function (pt) { var ids = plan(pt); if (ids) ids.forEach(getBuf); }); } catch (e) {} }
  function heard() { var c = Aud.ctx; try { var o = c.getOutputTimestamp && c.getOutputTimestamp(); if (o && o.contextTime > 0) return o.contextTime; } catch (e) {} return c.currentTime - (c.baseLatency || 0.05) - (LITE ? 0.08 : 0.03); }
  function fetchBuf(who, text) {
    if (!srv.tts) { var id = PACK && PACK[packKey(text)]; if (id == null) return Promise.reject(new Error("hors pack")); return fetch(voixURL(id)).then(function (r) { if (!r.ok) throw new Error("pack"); return r.arrayBuffer(); }).then(function (ab) { return new Promise(function (res, rej) { Aud.ctx.decodeAudioData(ab, res, rej); }); }); }
    var p = fetch("/tts?v=" + who + (who === "mc" ? "&x=" + encodeURIComponent(cfg.edgeVoice || "") : "") + "&r=" + (cfg.rate || 1) + "&t=" + encodeURIComponent(text)).then(function (r) { if (!r.ok) throw new Error("tts"); return r.arrayBuffer(); })
      .then(function (ab) { return new Promise(function (res, rej) { Aud.ctx.decodeAudioData(ab, res, rej); }); });
    return Promise.race([p, new Promise(function (_, rej) { setTimeout(function () { rej(new Error("tts lent")); }, 15000); })]);
  }
  /* Dernière chose dite, pour un bouton « Réécouter » global : LASTSAID.fn (posé par ask() tant qu'une question est ouverte)
     relit question + réponses ; sinon on redit LASTSAID.text. Appeler replay() (aussi window.nxReplay). */
  var LASTSAID = { text: "", who: "mc", fn: null };
  function replay() { if (LASTSAID.fn) return LASTSAID.fn(); if (!LASTSAID.text) return Promise.resolve(); Voice.skip(); return say(LASTSAID.text, LASTSAID.who); }
  window.nxReplay = replay;
  /* Toucher un indice de la liste (« table 85,1 % ») le fait relire par Denise. */
  document.addEventListener("click", function (e) {
    var h = e.target && e.target.closest ? e.target.closest(".hint") : null; if (!h || !h.querySelector) return;
    var sp = h.querySelector(".w span"), em = h.querySelector(".w em"); if (!sp || !em) return;
    var w = sp.textContent.replace(/\(auto\)/, "").replace(/^[^A-Za-zÀ-ÿœæ]+/, "").trim(), sc = parseFloat(em.textContent.replace(",", ".").replace(/[^\d.]/g, ""));
    if (!w || isNaN(sc)) return; Aud.init(); Voice.skip(); say(hintSay(w, sc), "mc");
  });
  function say(text, who, opt) {
    opt = opt || {}; who = who || "mc";
    if (opt.soft && Voice.pending > 0) return Promise.resolve();
    if (!opt.soft) { LASTSAID.text = text; LASTSAID.who = who; }
    Voice.pending++; if (window.__sayLog) try { window.__sayLog(text, who); } catch (e) {} if (Voice.pending <= 2) prefetch(text);
    var gn = Voice.gen;
    var p = Voice.chain.then(function () { if (gn === Voice.gen && (!opt.alive || opt.alive())) return speakNow(text, who, opt); }).catch(function () {}).then(function () { Voice.pending--; });
    Voice.chain = p; return p;
  }
  function dayPart() { var h = new Date().getHours(); return h >= 5 && h < 12 ? "matin" : h >= 12 && h < 18 ? "aprem" : h >= 18 && h < 23 ? "soir" : "nuit"; }
  function hello() { var d = dayPart(); return d === "soir" || d === "nuit" ? "Bonsoir" : "Bonjour"; }
  function de(n) { return /^[aeiouyhàâäéèêëîïôöùûüœ]/i.test(String(n)) ? "d'" + n : "de " + n; }
  function thisMoment() { return { matin: "ce matin", aprem: "cet après-midi", soir: "ce soir", nuit: "en ce moment" }[dayPart()]; }
  /* Une phrase avec la voix de la tablette (phrases absentes du pack de voix). */
  function webSpeak(t, who) {
    return new Promise(function (res) { if (!window.speechSynthesis) return res(); if (!Voice.ready) Voice.load(); var prof = NX.PROFILES[who] || { pitch: .85, rate: .95 }, u = new SpeechSynthesisUtterance(t), v = Voice.voiceFor(who), g = setTimeout(res, Math.max(1500, t.length * 90) + 3000);
      if (v) u.voice = v; u.lang = "fr-FR"; u.pitch = who === "mc" ? .85 : prof.pitch; u.rate = Math.max(.6, Math.min(1.5, (who === "mc" ? .95 : prof.rate) * cfg.rate)); u.volume = cfg.vVoice; u.onend = u.onerror = function () { clearTimeout(g); res(); }; speechSynthesis.speak(u); });
  }
  async function speakNow(text, who, opt) {
    var shown = who; if (cfg.oneVoice) who = "mc";
    var name = who === "mc" ? "Hadès" : (NX.PROFILES[who] ? NX.PROFILES[who].name : who);
    var subName = opt.name ? opt.name : shown === "mc" ? name : (NX.PROFILES[shown] ? NX.PROFILES[shown].name : shown), started = false;
    var devil = shown === "mc" && subName === "Hadès";
    function begin(part) { if (opt.onPart) try { opt.onPart(part); } catch (e) {} if (!opt.big) showSub(subName, part); if (devil) { if (!opt.big) miniFace(true); faceTalk(true); } if (!started) { started = true; markTalk(shown); if (opt.onStart) try { opt.onStart(); } catch (e) {} } }
    Voice.skipFlag = false; if (!PACK && PACKP && !FAST) await Promise.race([PACKP, sleep(srv.solo ? 3000 : 600)]);
    /* La voix de Denise (pack) est prioritaire partout, même avec le serveur du PC : son instantané, bouche calée au millimètre. */
    if (PACK && Aud.ctx && cfg.voice && !cfg.muted && !FAST && (!srv.tts || (who === "mc" && splitText(text).every(function (p) { return plan(p); })))) return speakPack(text, who, opt, begin, devil);
    var useTts = (srv.tts || PACK) && Aud.ctx && cfg.voice && !cfg.muted && !FAST;
    if (!useTts) begin(text);
    if (FAST) { await new Promise(function (r) { setTimeout(r, 15); }); hideSub(); markTalk(null); if (devil) { faceTalk(false); miniFace(false); } return; }
    var est = Math.max(900, text.length * 62 / (cfg.rate || 1));
    if (!cfg.voice || cfg.muted) { await new Promise(function (r) { setTimeout(r, opt.fast ? 700 : est * 0.7); }); hideSub(); markTalk(null); if (devil) { faceTalk(false); miniFace(false); } return; }
    Aud.setDuck(0.28);
    try {
      if ((srv.tts || PACK) && Aud.ctx) {
        var parts = splitText(text), bufs = parts.map(function (p) { var q = fetchBuf(who, p); q.catch(function () {}); return q; });
        for (var i = 0; i < parts.length && !Voice.skipFlag; i++) {
          var buf = null; try { buf = await bufs[i]; } catch (e) { if (srv.tts) throw e; } if (Voice.skipFlag) break;
          if (!buf) { begin(parts[i]); Voice.src = null; if (cfg.robot) await webSpeak(parts[i], who); else await sleep(Math.max(1200, parts[i].length * 65)); continue; }
          if (Aud.ctx.state !== "running") { try { await Promise.race([Aud.ctx.resume(), new Promise(function (r) { setTimeout(r, 800); })]); } catch (e) {} }
          var t0 = Aud.ctx.currentTime + 0.06; await new Promise(function (res) { var s = Aud.ctx.createBufferSource(), done = false; function fin() { if (!done) { done = true; res(); } } s.buffer = buf; s.connect(Aud.voice); Voice.src = s; s.onended = fin; setTimeout(fin, buf.duration * 1000 + 1500); s.start(t0); if (who === "mc") Face.tl = [{ t0: t0, o: 0, d: buf.duration, env: envOf(buf) }]; var pi = parts[i]; sleep(Math.max(0, (t0 - heard()) * 1000)).then(function () { if (!done && !Voice.skipFlag) begin(pi); }); }); if (!started) begin(parts[i]); Face.tl = null;
          if (i < parts.length - 1 && !Voice.skipFlag) await new Promise(function (r) { setTimeout(r, opt.fast ? 150 : 380); });
        }
      } else if (window.speechSynthesis && cfg.robot) { if (!Voice.ready) Voice.load(); /* voix robot seulement sur demande explicite (pack de Denise pas encore chargé : sous-titre seul) */
        await new Promise(function (res) {
          var parts = text.match(/[^.!?…]+[.!?…]*/g) || [text], idx = 0, dead = false, guard = setTimeout(function () { dead = true; try { speechSynthesis.cancel(); } catch (e) {} res(); }, est * 2.5 + 4000), prof = NX.PROFILES[who] || { pitch: .85, rate: .95 };
          (function next() { if (dead) return; if (Voice.skipFlag || idx >= parts.length) { clearTimeout(guard); res(); return; } var u = new SpeechSynthesisUtterance(parts[idx++].trim()); u.lang = "fr-FR"; var v = Voice.voiceFor(who); if (v) u.voice = v; u.pitch = who === "mc" ? .85 : prof.pitch; u.rate = Math.max(.6, Math.min(1.5, (who === "mc" ? .95 : prof.rate) * cfg.rate)); u.volume = cfg.vVoice; u.onend = next; u.onerror = next; speechSynthesis.speak(u); })();
        });
      } else await new Promise(function (r) { setTimeout(r, est * 0.7); });
    } catch (e) { begin(text); await new Promise(function (r) { setTimeout(r, est * 0.5); }); }
    if (!started && !Voice.skipFlag) begin(text); Voice.src = null; if (devil) { faceTalk(false); miniFace(false); } if (!Voice.skipFlag && !opt.fast) await new Promise(function (r) { setTimeout(r, 450); }); Aud.setDuck(1); hideSub(); markTalk(null);
  }
  /* Voix du pack : chaque morceau est planifié sur l'horloge audio ; sous-titre et bouche démarrent quand le son est réellement entendu. */
  async function speakPack(text, who, opt, begin, devil) {
    var parts = splitText(text), plans = parts.map(plan), started = false;
    function bufsOf(i) { return plans[i] ? Promise.race([Promise.all(plans[i].map(getBuf)), sleep(10000).then(function () { throw new Error("lent"); })]) : Promise.reject(new Error("hors pack")); }
    var nextP = parts.length ? bufsOf(0) : null; if (nextP) nextP.catch(function () {});
    if (devil && !opt.big) miniFace(true);
    Aud.setDuck(0.28); Voice.srcs = [];
    try { if (Aud.ctx.state !== "running") await Promise.race([Aud.ctx.resume(), sleep(800)]); } catch (e) {}
    for (var i = 0; i < parts.length && !Voice.skipFlag; i++) {
      var segs = null; try { segs = await nextP; } catch (e) { segs = null; }
      if (i + 1 < parts.length) { nextP = bufsOf(i + 1); nextP.catch(function () {}); }
      if (Voice.skipFlag) break;
      if (!segs) { begin(parts[i]); started = true; if (cfg.robot) await webSpeak(parts[i], who); else await sleep( /* jamais la voix robot de l'appareil (opt.robot ignoré) : phrase hors pack = sous-titre seul */Math.max(1200, parts[i].length * 65)); continue; }
      var c = Aud.ctx, t = c.currentTime + 0.06, tl = [];
      segs.forEach(function (sg, k) { var x = c.createBufferSource(); x.buffer = sg.b; x.connect(Aud.voice); x.start(t, sg.o, sg.d); Voice.srcs.push(x); tl.push({ t0: t, o: sg.o, d: sg.d, env: sg.env }); t += sg.d + (k < segs.length - 1 ? 0.03 : 0); });
      Face.tl = tl; var t0 = tl[0].t0, pi = parts[i];
      await sleep(Math.max(0, (t0 - heard()) * 1000)); if (Voice.skipFlag) break; begin(pi); started = true; if (devil) faceTalk(true);
      /* garde-fou en temps réel : un contexte audio suspendu (iPhone interrompu, onglet en veille) fige currentTime ; sans lui, toute la file de voix restait bloquée */
      var wEnd = Date.now() + Math.max(0, t - c.currentTime) * 1000 + 2500; while (!Voice.skipFlag && heard() < t - 0.02 && Date.now() < wEnd) await sleep(60);
      if (i < parts.length - 1 && !Voice.skipFlag) await sleep(opt.fast ? 90 : 200);
    }
    Face.tl = null; Voice.srcs = []; if (!started && !Voice.skipFlag) begin(text); if (devil) { faceTalk(false); miniFace(false); }
    if (!Voice.skipFlag && !opt.fast) await sleep(350); Aud.setDuck(1); hideSub(); markTalk(null);
  }
  /* Préchauffage du cache de voix (les phrases fixes sont ensuite instantanées). */
  var warmed = false;
  async function warmVoices() {
    if (warmed || !srv.tts || FAST) return; warmed = true;
    var lines = ["Voici les règles.", "Rappel : trouvez le mot caché grâce aux indices, et défendez le vôtre. Bonne chance.", "Niveau adulte."].concat(MC.rules, [MC.envelope, MC.roundStart(1), MC.roundStart(2), MC.roundStart(3), "Votre temps est écoulé."], MC.low, [300, 120, 60, 30, 10, 5].map(secsText)), parts = [];
    lines.forEach(function (l) { parts = parts.concat(splitText(l)); });
    for (var i = 0; i < parts.length; i++) { try { await fetch("/tts?v=mc&x=" + encodeURIComponent(cfg.edgeVoice || "") + "&r=" + (cfg.rate || 1) + "&t=" + encodeURIComponent(parts[i])); } catch (e) { return; } }
  }

  /* ================= DICTÉE VOCALE (hors ligne, sur le PC) ================= */
  var Mic = { on: false, stop: null };
  /* Sans le serveur du PC : dictée par la reconnaissance vocale de Chrome (fonctionne avec Internet). */
  var WebSR = window.SpeechRecognition || window.webkitSpeechRecognition;
  function sttOk() { return srv.stt || !!WebSR; }
  function webHear(onLevel) { return new Promise(function (res) { var r = new WebSR(), done = false, txt = ""; r.lang = "fr-FR"; r.interimResults = false; r.maxAlternatives = 1; var err = ""; function fin() { if (done) return; done = true; if (err === "not-allowed" || err === "service-not-allowed") toast("Autorisez le micro pour Chrome (icône du cadenas)"); else if (err === "network") toast("La dictée demande Internet"); res({ web: true, heard: !!txt, text: txt }); } r.onresult = function (e) { try { txt = e.results[0][0].transcript || ""; } catch (er) {} }; r.onend = fin; r.onerror = function (e) { err = e && e.error || ""; fin(); }; setTimeout(fin, 11000); Mic.stop = function () { try { r.stop(); } catch (e) {} }; try { r.start(); if (onLevel) onLevel(1); } catch (e) { fin(); } setTimeout(function () { try { r.stop(); } catch (e) {} }, 8000); }); }
  function sttOf(r) { return r.web ? Promise.resolve({ libre: r.text, mot: r.text }) : fetch("/stt", { method: "POST", body: r.pcm.buffer }).then(function (x) { return x.json(); }); }
  async function recordWord(onLevel) {
    if (!srv.stt && WebSR) return webHear(onLevel);
    var stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    Aud.init(); var ctx = Aud.ctx, src = ctx.createMediaStreamSource(stream), proc = ctx.createScriptProcessor(4096, 1, 1), zero = ctx.createGain(); zero.gain.value = 0;
    var chunks = [], started = false, lastVoice = 0, t0 = Date.now(), floor = 0, nfl = 0;
    return new Promise(function (resolve) {
      function finish() { if (!proc) return; try { proc.disconnect(); src.disconnect(); zero.disconnect(); } catch (e) {} stream.getTracks().forEach(function (t) { t.stop(); }); proc.onaudioprocess = null; var rate = ctx.sampleRate, all = new Float32Array(chunks.reduce(function (n, c) { return n + c.length; }, 0)), o = 0; chunks.forEach(function (c) { all.set(c, o); o += c.length; });
        var ratio = rate / 16000, n = Math.floor(all.length / ratio), pcm = new Int16Array(n); for (var i = 0; i < n; i++) { var a = all[Math.floor(i * ratio)]; pcm[i] = Math.max(-32768, Math.min(32767, a * 32767)); } proc = null; resolve({ pcm: pcm, heard: started }); }
      proc.onaudioprocess = function (e) {
        var d = e.inputBuffer.getChannelData(0); chunks.push(new Float32Array(d)); var s = 0; for (var i = 0; i < d.length; i++) s += d[i] * d[i]; var rms = Math.sqrt(s / d.length), now = Date.now();
        if (now - t0 < 450) { floor += rms; nfl++; return; } var thr = Math.max(0.012, (floor / Math.max(1, nfl)) * 3); if (onLevel) onLevel(Math.min(1, rms / (thr * 4)));
        if (rms > thr) { started = true; lastVoice = now; }
        if ((started && now - lastVoice > 850) || now - t0 > 7000) finish();
      };
      src.connect(proc); proc.connect(zero); zero.connect(ctx.destination);
      Mic.stop = finish;
    });
  }
  async function dictate() {
    if (Mic.on) { if (Mic.stop) Mic.stop(); return; }
    var btn = $("#mic"); Voice.skip();
    if (!sttOk() || (srv.stt && !navigator.mediaDevices)) { setMsg("Dictée indisponible sur cet appareil.", true); return; }
    try {
      Mic.on = true; btn.classList.add("rec"); btn.textContent = "J'écoute…"; setMsg("Parlez maintenant, un mot ou une expression…");
      var r = await recordWord(function (l) { btn.style.opacity = 0.7 + 0.3 * l; });
      btn.style.opacity = 1; btn.classList.remove("rec"); btn.textContent = "Micro"; Mic.on = false;
      if (!r.heard) { setMsg("Je n'ai rien entendu. Rapprochez-vous de la tablette et réessayez.", true); return; }
      setMsg("Analyse…"); var res = await sttOf(r);
      var text = (res.libre || res.mot || "").trim(); if (!text) { setMsg("Je n'ai pas compris. Réessayez ou tapez le mot.", true); return; }
      voiceCommand(text.toLowerCase(), res);
    } catch (e) { Mic.on = false; btn.classList.remove("rec"); btn.textContent = "Micro"; setMsg(e && e.name === "NotAllowedError" ? "Autorisez le micro dans Chrome (cadenas de la barre d'adresse)." : "Micro indisponible : " + (e && e.message || e), true); }
  }
  function voiceCommand(t, res) {
    var v = G && G.view();
    if (v && /\b(score|points)\b/.test(t)) { say((meta && meta.multi ? "" : "Vous avez " + v.players[0].score + (v.players[0].score > 1 ? " points" : " point") + ". ") + "Classement : " + v.ranking.slice(0, 3).map(function (r) { return r.name + " " + r.score; }).join(", ") + ".", "mc"); setMsg(""); return; }
    if (v && t.split(/\s+/).length <= 5 && /\b(temps restant|combien de temps|il reste|chrono|chronometre|chronomètre)\b/.test(t)) { say(v.deadline ? "Il vous reste " + mmss(v.deadline - Date.now()).replace(":", " minutes et ") + " secondes." : "Aucun chronomètre n'est actif.", "mc"); setMsg(""); return; }
    if (t.split(/\s+/).length <= 5 && /\b(les r[èe]gles|r[èe]gles du jeu|explique)/.test(t)) { say(MC.rules[2] + " " + MC.rules[3], "mc"); setMsg(""); return; }
    // reconnaissance libre (tout le français) en priorité ; on retire les petits mots d'appel
    var word = t.replace(/^(le|la|les|un|une|des|du|de|l'|c'est|euh|alors)\s+/g, "").replace(/^l'/, "").trim() || t;
    $("#inp").value = word; setMsg(lmMsg("Vérification de « " + word + " »…"));
    lookupWord(word).then(function (lw) {
      var alts = [];
      function add(x) { x = String(x || "").trim(); if (x && x.indexOf(" ") < 0 && alts.map(NX.norm).indexOf(NX.norm(x)) < 0) alts.push(x); }
      if (lw.ok) add(lw.word); (lw.suggestions || []).forEach(add); if (res && res.mot) add(res.mot); add(word);
      if (lw.ok) $("#inp").value = lw.word;
      setMsg(lw.ok ? "J'ai entendu : « " + t + " »" + (lw.auto ? " → corrigé en « " + lw.word + " »" : "") + ". Touchez Valider, ou choisissez un autre mot :" : "J'ai entendu : « " + t + " ». Choisissez le bon mot :", !lw.ok);
      setChips(alts.slice(0, 4));
    });
    $("#inp").focus();
  }

  /* Question posée à la table : réponse en touchant un bouton OU à voix haute (bouton micro).
     o.who = voix (profil IA), o.name = nom affiché, o.def = réponse par défaut au bout de 25 s (-1 = aucune), o.flat = boutons identiques (quiz). */
  function ask(q, opts, o) {
    o = o || {}; var def = o.def === undefined ? 0 : o.def;
    if (FAST) return Promise.resolve(def < 0 ? 0 : def);
    return new Promise(function (res) {
      document.querySelectorAll("#ask.revu").forEach(function (x) { x.remove(); }); /* une correction encore affichée laisse la place à la nouvelle question */
      var d = document.createElement("div"); d.id = "ask"; if (o.cls) d.className = o.cls; var micOk = srv.stt ? (navigator.mediaDevices && window.isSecureContext) : !!WebSR;
      d.setAttribute("role", "dialog"); d.setAttribute("aria-modal", "true"); d.setAttribute("aria-label", "Question de " + (o.name || "Hadès"));
      d.innerHTML = '<div class="aq"><b>' + esc(o.name || "Hadès") + '</b>' + esc(q) + '</div><div class="ao">' + opts.map(function (x, i) { return '<button data-i="' + i + '"' + (i && !o.flat ? ' class="ghost"' : "") + ">" + esc(x) + "</button>"; }).join("") + "</div>" + '<div class="am"><button class="ghost sm" id="askRd" aria-label="Réécouter la question et les réponses">🔊 Réécouter</button>' + (micOk ? '<button class="ghost sm" id="askMic">🎤 Répondre à voix haute</button>' : "") + '<span id="askH" aria-live="polite"></span></div>';
      document.body.appendChild(d); var done = false, to, rg = 0, rd = !!(o.flat || o.read), who0 = o.who || "mc";
      /* Lecture à voix haute : la question PUIS chaque réponse proposée (quiz), le bouton lu s'allume.
         Une phrase absente du pack de voix est lue par la voix de l'appareil plutôt que passée en silence. */
      function hl(k) { d.querySelectorAll(".ao button").forEach(function (b, j) { b.classList.toggle("rd", j === k); }); }
      function readAll() { var g = ++rg, al = function () { return !done && g === rg; }, p = say(q, who0, { alive: al, robot: rd });
        if (rd) opts.forEach(function (x, k) { p = say(String(x).replace(/[.!?…\s]+$/, "") + ".", who0, { alive: al, robot: true, onStart: function () { if (al()) hl(k); } }); });
        return p.then(function () { if (g === rg) hl(-1); }); }
      /* Correction (quiz, o.good = index affiché de la bonne réponse, o.x = explication) : TOUJOURS montrée ET dite,
         pour enfants comme adultes. Bonne réponse en vert ✔, réponse choisie fausse en rouge ✘ (pas seulement la couleur),
         explication écrite. La boîte reste ouverte jusqu'à la fin de la voix + 2 s, ou « Continuer ». ask() ne rend la main qu'ensuite. */
      function lowArt(s) { s = String(s); return /^(Le|La|Les|L'|L’|Un|Une|Des|Du|Au|Aux) /.test(s + " ") || /^L['’]/.test(s) ? s.charAt(0).toLowerCase() + s.slice(1) : s; }
      function corrText(i) { var g = opts[o.good], x = o.x ? " " + o.x : "";
        if (i < 0) return "Le temps est écoulé ! La bonne réponse était : " + g + "." + x;
        if (i === o.good) return pick(["Bonne réponse !", "Exactement !", "Bravo, c'est juste !"]) + x;
        return "Ce n'était pas " + lowArt(opts[i]) + " : la bonne réponse est " + lowArt(g) + "." + x; }
      function review(i) {
        return new Promise(function (fini) {
          d.classList.add("revu"); d.setAttribute("aria-label", "Correction"); hl(-1); if (i === o.good) Aud.play("hit");
          d.querySelectorAll(".ao button").forEach(function (b, k) { b.disabled = true; b.classList.remove("ghost");
            if (k === o.good) { b.classList.add("good"); b.innerHTML = "✔ " + esc(opts[k]) + " <small>bonne réponse</small>"; }
            else if (k === i) { b.classList.add("bad"); b.innerHTML = "✘ " + esc(opts[k]) + " <small>votre réponse</small>"; } else b.classList.add("dim"); });
          var am = d.querySelector(".am"); if (am) am.style.display = "none";
          var txt = corrText(i), ex = document.createElement("div"); ex.className = "ax"; ex.setAttribute("role", "status");
          ex.innerHTML = "<p><b>" + (i < 0 ? "⏱ Temps écoulé." : i === o.good ? "✔ Bonne réponse !" : "✘ Mauvaise réponse.") + "</b> " + esc(i === o.good ? (o.x || "") : txt.replace(/^Le temps est écoulé ! /, "")) + '</p><div class="am"><button class="ghost sm" id="askRe" aria-label="Réécouter la correction">🔊 Réécouter</button><button class="sm" id="askGo">Continuer ▸</button></div>';
          d.appendChild(ex);
          var closed = false, sg = 0, tmo = setTimeout(close, 45000);
          function close() { if (closed) return; closed = true; clearTimeout(tmo); sg++; if (LASTSAID.fn === reCorr) LASTSAID.fn = null; if (d.isConnected) { d.classList.add("out"); setTimeout(function () { d.remove(); }, 350); } fini(); }
          function sayCorr() { var g = ++sg; return say(txt, who0, { alive: function () { return !closed && g === sg && d.isConnected && !ui.abort; }, robot: true }).then(function () { if (g !== sg || closed) return; if (!d.isConnected || ui.abort) return close(); setTimeout(function () { if (g === sg) close(); }, 2000); }); }
          function reCorr() { if (closed) return Promise.resolve(); sg++; Voice.skip(); return sayCorr(); }
          LASTSAID.fn = reCorr;
          ex.querySelector("#askGo").onclick = function () { if (!closed) { sg++; Voice.skip(); } close(); }; ex.querySelector("#askRe").onclick = reCorr;
          try { ex.querySelector("#askGo").focus(); } catch (e) {}
          sayCorr();
        });
      }
      function fin(i) { if (done) return; done = true; clearTimeout(to); if (ui.askFin === fin) ui.askFin = null; if (LASTSAID.fn === replayQ) LASTSAID.fn = null; if (Mic.on && Mic.stop) Mic.stop(); var live = d.isConnected && !ui.abort; if (live && i !== -2) { Voice.skip(); Aud.play("ok"); }
        if (live && i !== -2 && typeof o.good === "number" && o.good >= 0) review(i).then(function () { res(i); }); else { d.classList.add("out"); setTimeout(function () { d.remove(); }, 350); res(i); } }
      function replayQ() { if (done || Mic.on) return Promise.resolve(); clearTimeout(to); rg++; Voice.skip(); return readAll().then(function () { arm(def >= 0 ? 25000 : 30000); }); }
      LASTSAID.fn = replayQ;
      function arm(ms) { clearTimeout(to); if (done || Mic.on) return; to = setTimeout(function () { if (!d.isConnected || ui.abort) { done = true; if (ui.askFin === fin) ui.askFin = null; d.remove(); return; } fin(def >= 0 ? def : -1); }, ms); }
      ui.askFin = fin;
      d.querySelectorAll(".ao button").forEach(function (b) { b.onclick = function () { fin(+b.dataset.i); }; });
      var mb = d.querySelector("#askMic"); if (mb) mb.onclick = async function () {
        if (Mic.on) { if (Mic.stop) Mic.stop(); return; }
        clearTimeout(to); rg++; hl(-1); Voice.skip(); var h = d.querySelector("#askH");
        try {
          Mic.on = true; mb.textContent = "J'écoute…"; mb.classList.add("rec"); h.textContent = "";
          var r = await recordWord(); Mic.on = false; mb.classList.remove("rec"); mb.textContent = "🎤 Répondre à voix haute"; if (done) return;
          if (!r.heard) { h.textContent = "Je n'ai rien entendu, réessayez."; arm(20000); return; }
          var sr = await sttOf(r); if (done) return;
          var t = (sr.libre || sr.mot || "").toLowerCase(), k = matchAnswer(t, opts, o.syn);
          if (k >= 0) { h.textContent = "J'ai entendu : « " + t + " »"; setTimeout(function () { fin(k); }, 600); }
          else { h.textContent = t ? "J'ai entendu « " + t + " ». Répétez ou touchez une réponse." : "Je n'ai pas compris. Répétez ou touchez une réponse."; arm(20000); }
        } catch (e) { Mic.on = false; mb.classList.remove("rec"); mb.textContent = "🎤 Répondre à voix haute"; h.textContent = e && e.name === "NotAllowedError" ? "Autorisez le micro dans Chrome." : "Micro indisponible."; arm(20000); }
      };
      var rb = d.querySelector("#askRd"); if (rb) rb.onclick = function () { replayQ(); };
      readAll().then(function () { arm(def >= 0 ? 25000 : 30000); });
    });
  }
  /* Associe une phrase entendue à l'une des réponses proposées. */
  function matchAnswer(t, opts, syn) {
    function nz(s) { return " " + String(s || "").toLowerCase().replace(/œ/g, "oe").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, " ").trim() + " "; }
    var n = nz(t); if (!n.trim()) return -1;
    if (syn) for (var s = syn.length - 1; s >= 0; s--) if (syn[s] && syn[s].test(n)) return s;
    var best = -1, bs = 0;
    opts.forEach(function (x, i) { var on = nz(x).trim(), sc = 0; if (n.indexOf(" " + on + " ") >= 0) sc = 10 + on.length; else on.split(/\s+/).forEach(function (w) { if (w.length >= 3 && !/^(les?|la|une?|des|du|de|dans|par|avec|sous)$/.test(w) && n.indexOf(" " + w + " ") >= 0) sc += w.length; }); if (sc > bs) { bs = sc; best = i; } });
    if (best < 0) { var ord = [/ (premier|premiere|reponse a) /, / (deuxieme|second|seconde|reponse b) /, / (troisieme|reponse c) /]; for (var k = 0; k < opts.length && k < 3; k++) if (ord[k].test(n)) return k; }
    return best;
  }

  /* ================= LA TABLE PARLE : culture générale pour enfants et adultes ================= */
  /* Chaque thème : e = version enfant (simple), a = version adulte (plus riche). */
  var SAVOIR = {
    esports: { e: [
      "Dans Rocket League, des voitures jouent au football avec un énorme ballon.",
      "Dans un battle royale, comme Fortnite, le dernier joueur ou la dernière équipe encore en jeu gagne la partie.",
      "Les grands tournois de jeux vidéo remplissent des stades entiers, avec des millions de spectateurs en ligne."
    ], a: [
      "La cagnotte de The International, le tournoi de Dota deux, était alimentée par les achats des joueurs. En deux mille vingt et un, elle a dépassé quarante millions de dollars.",
      "En Corée du Sud, StarCraft est devenu au début des années deux mille un véritable spectacle télévisé, faisant du pays un pionnier de l'e-sport.",
      "En deux mille dix-neuf, un adolescent américain de seize ans, surnommé Bugha, a remporté trois millions de dollars à la Coupe du monde de Fortnite.",
      "Le genre battle royale tire son nom d'un film japonais sorti en l'an deux mille, où des élèves sont forcés de s'affronter sur une île.",
      "Mobile Legends, jeu sur téléphone, est un phénomène en Indonésie et aux Philippines, où ses joueurs professionnels sont des célébrités.",
      "Le championnat du monde de League of Legends, appelé les Worlds, est l'un des événements e-sport les plus regardés de la planète.",
      "Counter-Strike deux a remplacé Counter-Strike : Global Offensive en deux mille vingt-trois, en reprenant ses cartes et ses règles de jeu."
    ] },
    consoles: { e: [
      "La toute première console de salon, la Magnavox Odyssey, est sortie en mille neuf cent soixante-douze.",
      "La Wii se jouait en bougeant la manette, pour faire du tennis ou du bowling."
    ], a: [
      "La PlayStation est née d'un projet avorté : Sony devait fabriquer un lecteur de CD pour la Super Nintendo.",
      "La PlayStation deux, qui servait aussi de lecteur DVD, est la console de salon la plus vendue de l'histoire, avec plus de cent cinquante millions d'exemplaires.",
      "Le Virtual Boy de Nintendo, aux images rouges en relief, fut arrêté au bout d'environ un an. Il reste l'un des grands échecs de la marque.",
      "La Dreamcast fut la dernière console de Sega. Après elle, Sega est devenu uniquement éditeur de jeux.",
      "La Nintendo trois DS affichait des images en relief sans lunettes, grâce à un écran qui envoyait une image différente à chaque œil.",
      "La Neo-Geo de SNK proposait à domicile les mêmes jeux que les bornes d'arcade, mais ses cartouches coûtaient très cher.",
      "La console NEC PC Engine, très populaire au Japon, s'appelait TurboGrafx-seize en Amérique du Nord."
    ] },
    fees: { e: [
      "Les korrigans sont de petits êtres des légendes bretonnes qui dansent la nuit autour des menhirs.",
      "Le leprechaun irlandais est un petit cordonnier qui cache un chaudron d'or.",
      "Dans les légendes scandinaves, les trolls se changent en pierre au soleil.",
      "Les dryades vivent dans les arbres, les naïades dans les rivières et les néréides dans la mer."
    ], a: [
      "La banshee, la femme des tertres féeriques en irlandais, annonce une mort par ses cris et ses lamentations.",
      "La fée Mélusine se changeait en serpent le samedi. Selon la légende, elle fonda la famille de Lusignan et bâtit plusieurs châteaux du Poitou.",
      "Au seizième siècle, Paracelse associa des esprits aux quatre éléments : gnomes pour la terre, ondines pour l'eau, sylphes pour l'air, salamandres pour le feu.",
      "Le métal cobalt doit son nom aux kobolds, lutins des mines allemandes accusés de remplacer l'argent par un minerai sans valeur.",
      "Le kelpie écossais prend la forme d'un cheval pour noyer les voyageurs ; les selkies sont des phoques capables de devenir humains en retirant leur peau.",
      "Les péris de la tradition persane sont des êtres ailés et lumineux, souvent comparés aux fées.",
      "Les elfes des légendes germaniques et scandinaves ont été rendus célèbres par Tolkien, qui en a fait un peuple noble et immortel."
    ] },
    mythmonde: { e: [
      "Baba Yaga, la sorcière des contes slaves, vit dans une maison montée sur des pattes de poule.",
      "Selon la tradition hawaïenne, Pele est la déesse des volcans.",
      "Quetzalcoatl, grand dieu des Aztèques, est un serpent couvert de plumes.",
      "Dans les contes polynésiens, le héros Maui pêche des îles entières avec un hameçon magique."
    ], a: [
      "La ville de Lyon s'appelait Lugdunum, un nom souvent rattaché au dieu gaulois Lug.",
      "Dans la mythologie irlandaise, le Dagda possède un chaudron qui ne se vide jamais et une massue qui tue d'un côté et ressuscite de l'autre.",
      "Selon la tradition hindoue, la trimurti réunit Brahma qui crée, Vishnou qui préserve et Shiva qui détruit pour permettre le renouveau.",
      "L'Épopée de Gilgamesh, roi d'Uruk, est la plus ancienne grande épopée connue. Elle raconte son amitié avec Enkidu et sa quête de l'immortalité.",
      "La porte d'Ishtar de Babylone, couverte de briques bleues ornées d'animaux, a été reconstituée au musée de Pergame, à Berlin.",
      "Aux équinoxes, à Chichén Itzá, l'ombre du soleil couchant dessine sur la pyramide de Kukulkan un serpent qui semble descendre l'escalier.",
      "L'Inti Raymi, la fête inca du Soleil, est rejouée chaque année en juin à Cuzco, au moment du solstice d'hiver de l'hémisphère Sud.",
      "Al-Lat, Al-Uzza et Manat étaient des déesses de l'Arabie préislamique. Le Coran les mentionne pour rejeter leur culte.",
      "Selon le Coran, les djinns ont été créés d'un feu sans fumée. Le folklore arabe y ajoute de nombreuses créatures, comme les ifrits, les marids et les ghouls.",
      "Le rokh, oiseau géant capable d'enlever un éléphant, apparaît dans les voyages de Sindbad le marin, dans les Mille et Une Nuits.",
      "Dans La Conférence des oiseaux, poème persan d'Attar, trente oiseaux partent chercher le Simorgh et découvrent qu'ils sont eux-mêmes le Simorgh : si morgh veut dire trente oiseaux.",
      "Selon la tradition yoruba, Shango est l'orisha du tonnerre, Ogun celui du fer et Oshun celle de l'eau douce. Ces divinités sont aussi honorées au Brésil et à Cuba.",
      "Dans les traditions amazighes, on promenait lors des sécheresses une louche habillée en mariée, la Taghonja, pour demander la pluie à Anzar. Ce rite est plus ancien que l'islam.",
      "Selon la légende coréenne, un ours devenu femme donna naissance à Dangun, fondateur légendaire du premier royaume coréen.",
      "Selon la tradition inuit, Sedna règne au fond de la mer sur les phoques et les baleines, nés de ses doigts coupés."
    ] },
    mythchine: { e: [
      "Selon un mythe chinois, le géant Pangu sépara le ciel et la terre. Son corps devint les montagnes et les rivières.",
      "Selon la légende, Chang'e vit sur la Lune avec un lapin de jade.",
      "Sun Wukong, le roi des singes, voyage sur un nuage. Il a inspiré Son Goku, de Dragon Ball.",
      "Le monstre Nian avait peur du rouge et du bruit : c'est l'une des légendes des décorations rouges du Nouvel An chinois.",
      "En Chine, le dragon est un animal bienveillant qui apporte la pluie, et non un monstre."
    ], a: [
      "Selon la mythologie chinoise, Nüwa façonna les humains dans l'argile jaune et répara le ciel brisé avec des pierres de cinq couleurs.",
      "L'archer Hou Yi abattit neuf des dix soleils qui brûlaient la Terre. Son épouse Chang'e, ayant bu l'élixir d'immortalité, s'envola vers la Lune.",
      "Guan Yu, général de l'époque des Trois Royaumes, est vénéré comme dieu de la loyauté, reconnaissable à son visage rouge et à sa longue barbe.",
      "Mazu, déesse de la mer, était selon la tradition une jeune femme du Fujian qui secourait les marins. Elle est encore très vénérée à Taïwan et dans le sud de la Chine.",
      "Selon la tradition, Xi Wangmu, la Reine Mère de l'Occident, cultive les pêches d'immortalité qui ne mûrissent qu'au bout de milliers d'années.",
      "Les Huit Immortels du taoïsme, chacun avec son attribut magique, sont un thème très populaire de l'art et du théâtre chinois.",
      "Le qilin, parfois appelé licorne chinoise, est un animal bienveillant dont l'apparition annonçait un sage ou une ère de paix.",
      "Le taotie, visage monstrueux sans mâchoire inférieure, orne de nombreux vases en bronze de la Chine antique."
    ] },
    abysses: { e: [
      "Dans les abysses, il fait toujours noir. Beaucoup d'animaux y fabriquent leur propre lumière.",
      "La pieuvre Dumbo a des nageoires qui ressemblent à des oreilles d'éléphant.",
      "L'isopode géant ressemble à un énorme cloporte qui vit au fond de la mer.",
      "Le poisson-vipère a des dents si longues qu'elles dépassent de sa bouche."
    ], a: [
      "Le vampire des abysses n'est ni une pieuvre ni un calmar : il est le dernier représentant d'un groupe ancien. Il se nourrit de neige marine, ces débris qui tombent des eaux supérieures.",
      "Le calmar colossal, de l'océan Austral, possède les plus grands yeux connus du règne animal, de la taille d'un ballon de football.",
      "Le grandgousier, ou poisson-pélican, porte le nom du géant de Rabelais : sa bouche immense peut avaler des proies presque aussi grosses que lui.",
      "Chez certaines baudroies des abysses, le mâle minuscule se fixe sur la femelle et finit par fusionner avec elle.",
      "Certains poissons-dragons des profondeurs produisent une lumière rouge, invisible pour la plupart des autres animaux des abysses : une véritable lampe secrète."
    ] },
    huiles: { e: [
      "L'huile d'olive vierge extra est la meilleure catégorie d'huile d'olive. Elle est obtenue en pressant simplement les olives.",
      "L'huile d'argan vient d'un arbre du Maroc, l'arganier.",
      "L'huile de coco devient solide et blanche quand il fait un peu frais.",
      "L'huile de noix a un bon goût de noisette, mais elle rancit vite : on la garde au frais."
    ], a: [
      "L'huile d'olive lampante doit son nom aux lampes à huile qu'elle alimentait autrefois. Trop défectueuse pour être consommée telle quelle, elle doit être raffinée.",
      "L'huile de grignons est extraite, à l'aide de solvants, des résidus de pulpe et de noyaux laissés après le pressage des olives.",
      "Chaque région oléicole a ses variétés : picual et hojiblanca en Espagne, koroneiki et kalamata en Grèce, chemlali et chétoui en Tunisie, sigoise et chemlal en Algérie.",
      "En Italie, la frantoio et la leccino dominent les oliveraies de Toscane. Au Portugal, la cobrançosa est l'une des variétés traditionnelles.",
      "L'arbequina, petite olive de Catalogne, se prête bien aux plantations très denses, ce qui l'a rendue populaire bien au-delà de l'Espagne.",
      "La picholine est une olive verte et allongée cultivée surtout dans le Gard. La picholine marocaine, très répandue au Maroc, est une variété différente.",
      "Le nom canola vient de l'anglais Canadian oil, low acid : il désigne des variétés de colza mises au point au Canada dans les années soixante-dix.",
      "L'huile de lin est très riche en oméga-trois. Fragile, elle rancit vite : on la garde au frais et on ne la chauffe pas.",
      "Les plantations de palmiers à huile ont causé une importante déforestation en Indonésie et en Malaisie, menaçant des espèces comme l'orang-outan.",
      "Le savoir-faire lié à l'arganier, longtemps porté par les femmes amazighes du sud-ouest du Maroc, est inscrit au patrimoine culturel immatériel de l'Unesco."
    ] },
    selsucre: { e: [
      "La fleur de sel est une fine croûte de cristaux qui se forme à la surface des marais salants. On la ramasse à la main.",
      "Le sel gemme vient des mines : il s'est formé quand d'anciennes mers se sont évaporées.",
      "Il faut environ quarante litres de sève d'érable pour faire un seul litre de sirop.",
      "On ajoute de l'iode à certains sels de table pour aider la thyroïde, une petite glande du cou, à bien fonctionner."
    ], a: [
      "Le sel rose dit de l'Himalaya provient surtout de la mine de Khewra, au Pakistan. Sa couleur vient de traces d'oxyde de fer.",
      "Le sel noir indien, ou kala namak, sent l'œuf à cause de composés soufrés. En cuisine végétalienne, on s'en sert pour imiter le goût de l'œuf.",
      "En Pologne, la mine de sel de Wieliczka abrite des chapelles entièrement sculptées dans le sel, dont une immense salle ornée de lustres en sel.",
      "Le saccharose, notre sucre de table, est formé de glucose et de fructose. Le lactose est formé de glucose et de galactose, et le maltose de deux glucoses.",
      "La stévia vient du Paraguay et du Brésil. Le peuple guarani utilisait ses feuilles pour sucrer ses boissons.",
      "Le xylitol, utilisé dans les chewing-gums sans sucre, est sans danger pour nous mais très toxique pour les chiens.",
      "Le sirop d'agave vient de la plante qui sert aussi à fabriquer la tequila. Contrairement à une idée reçue, l'agave n'est pas un cactus."
    ] },
    fruits: { e: [
      "Le ramboutan est un fruit rouge couvert de longs poils souples. Son nom veut dire cheveux en malais.",
      "La carambole, coupée en tranches, donne de jolies étoiles à cinq branches.",
      "Le fruit du dragon pousse sur un cactus. Sa chair, blanche ou rose, est pleine de petites graines noires.",
      "Le fruit du jacquier est le plus gros fruit qui pousse sur un arbre : il peut peser autant qu'un enfant.",
      "Le kiwano est un fruit orange couvert de petites cornes. À l'intérieur, sa chair verte ressemble à de la gelée.",
      "La fraise porte ses graines à l'extérieur : ce sont les petits points jaunes sur sa peau.",
      "La banane pousse en grosses grappes, appelées régimes, qui pendent du bananier.",
      "Le kiwi vient de Chine. La Nouvelle-Zélande lui a donné le nom de son oiseau national.",
      "L'ananas met plus d'un an à pousser, au cœur d'une plante basse aux feuilles piquantes.",
      "La pomme flotte dans l'eau, car un quart de son volume est fait d'air.",
      "La cerise, la pêche, l'abricot et la prune ont un noyau dur : ce sont des fruits à noyau.",
      "L'orange, le citron, la mandarine et le pamplemousse font partie de la famille des agrumes.",
      "Les dattes poussent sur le palmier dattier, dans les oasis du désert.",
      "La myrtille colore la langue en bleu, grâce à ses pigments naturels.",
      "La pastèque est remplie d'eau : c'est le fruit idéal pour se rafraîchir en été.",
      "La noisette pousse sur le noisetier, un arbuste qu'on trouve dans les haies et les forêts.",
      "La grenade cache des centaines de petites graines rouges et juteuses."
    ], a: [
      "Le durian, surnommé roi des fruits en Asie du Sud-Est, est si odorant qu'il est interdit dans le métro de Singapour et dans de nombreux hôtels.",
      "Le mangoustan, la reine des fruits, cache sous une écorce violette épaisse des quartiers blancs, doux et acidulés.",
      "Le cupuaçu d'Amazonie appartient au même genre botanique que le cacaoyer. Sa pulpe parfumée sert à faire des jus et des desserts au Brésil.",
      "Le jaboticaba brésilien porte ses fruits noirs directement sur son tronc, si bien que l'arbre semble couvert de raisins.",
      "Le coing, dur et âpre quand il est cru, devient fondant à la cuisson. Le mot marmelade vient du portugais marmelo, qui désigne ce fruit.",
      "La clémentine porte le nom du frère Clément, qui l'aurait obtenue près d'Oran, en Algérie, à la fin du dix-neuvième siècle.",
      "Le longane, cousin du litchi, est appelé œil de dragon en Chine : sa chair translucide laisse voir un noyau noir et brillant.",
      "Le camu-camu, petit fruit des rives inondées de l'Amazonie, est réputé pour sa teneur très élevée en vitamine C, parmi les plus fortes connues chez les fruits.",
      "Pour les botanistes, la banane, la tomate, le kiwi et même l'aubergine sont des baies.",
      "Le bananier n'est pas un arbre : son faux tronc est fait de feuilles enroulées. C'est une herbe géante.",
      "Les pommes cultivées descendent surtout d'un pommier sauvage des montagnes du Kazakhstan, en Asie centrale.",
      "La pêche vient de Chine. Les Romains l'appelaient pomme de Perse, car elle était arrivée par l'Iran.",
      "L'avocat a été domestiqué au Mexique et en Amérique centrale. Son nom vient du mot aztèque ahuacatl.",
      "La mangue est cultivée en Inde depuis des milliers d'années. C'est le fruit national de l'Inde.",
      "Les fleurs du figuier sont cachées à l'intérieur de la figue. Certaines sont pollinisées par une minuscule guêpe.",
      "L'ananas est un fruit composé : chaque petite case de son écorce vient d'une fleur différente.",
      "Nos grosses fraises viennent d'un croisement, fait en Europe au dix-huitième siècle, entre un fraisier du Chili et un fraisier d'Amérique du Nord.",
      "La noix de coco n'est pas une vraie noix : c'est une drupe, un fruit à noyau, qui peut voyager longtemps en flottant sur la mer.",
      "La banane et la pomme libèrent de l'éthylène, un gaz naturel qui fait mûrir plus vite les fruits voisins.",
      "Le citron vient du pied de l'Himalaya. Ses cousins, les agrumes, viennent presque tous d'Asie du Sud-Est.",
      "En grec, l'orange se dit portokali, en souvenir des marchands portugais qui l'ont répandue en Europe.",
      "La framboise se détache de son réceptacle blanc quand on la cueille : c'est pour ça qu'elle est creuse.",
      "La cacahuète mûrit sous la terre : après la floraison, la tige de l'arachide s'enfonce dans le sol.",
      "L'olive crue est très amère. On la fait tremper longtemps dans l'eau ou dans la saumure avant de la manger."
    ] },
    legumes: { e: [
      "L'endive pousse dans le noir : c'est pour cela que ses feuilles restent blanches.",
      "Le cresson pousse les pieds dans l'eau claire, dans des bassins appelés cressonnières.",
      "Le topinambour est un cousin du tournesol. On mange ses tubercules, qui poussent sous la terre.",
      "La carotte est une racine. Sa couleur orange vient du bêta-carotène.",
      "L'artichaut est une fleur qu'on mange avant qu'elle ne s'ouvre.",
      "Le brocoli est un bouquet de petits boutons de fleurs.",
      "Le concombre est fait presque entièrement d'eau.",
      "La courgette, la citrouille, le melon et le concombre sont de la même famille.",
      "Une tête d'ail est faite de plusieurs gousses. Chacune peut donner une nouvelle tête d'ail.",
      "Le poivron vert devient souvent rouge, jaune ou orange en mûrissant.",
      "Les petits pois, les haricots et les lentilles sont des légumineuses : leurs graines poussent dans des gousses.",
      "Le maïs éclate en pop-corn parce que l'eau de ses grains se transforme en vapeur.",
      "Les choux de Bruxelles poussent serrés tout le long d'une grande tige."
    ], a: [
      "Le manioc nourrit des centaines de millions de personnes, mais certaines variétés contiennent, crues, des substances qui libèrent du cyanure. Trempage, râpage et cuisson les rendent sans danger.",
      "Le crosne, petit tubercule en forme de chenille venu de Chine, doit son nom à la commune de Crosne, dans l'Essonne, où il fut cultivé à la fin du dix-neuvième siècle.",
      "Le chou romanesco forme des spirales de pointes qui se répètent à plus petite échelle : un bel exemple de forme presque fractale dans la nature.",
      "Le gombo, ou okra, libère une substance visqueuse qui épaissit les sauces. Il a donné son nom au gumbo de Louisiane.",
      "Le piquant du piment vient de la capsaïcine, surtout concentrée dans les membranes blanches. On mesure sa force sur l'échelle de Scoville.",
      "La chayotte s'appelle christophine aux Antilles et chouchou à La Réunion. C'est une cousine de la courge, originaire d'Amérique centrale.",
      "La tomate vient des Andes et a été domestiquée au Mexique. En Europe, on l'a d'abord cultivée comme plante décorative.",
      "Le maïs a été domestiqué au Mexique il y a environ neuf mille ans, à partir d'une herbe sauvage, la téosinte.",
      "Le brocoli, le chou-fleur, le chou de Bruxelles et le chou frisé descendent tous du même chou sauvage.",
      "L'aubergine vient d'Asie. Les marchands arabes l'ont fait connaître en Europe au Moyen Âge.",
      "La pomme de terre, la tomate, l'aubergine et le poivron sont cousins : ils font partie de la famille des solanacées.",
      "Le gingembre qu'on achète n'est pas une racine mais un rhizome, une tige qui pousse sous la terre.",
      "Les peuples d'Amérique cultivaient ensemble le maïs, le haricot et la courge : on les appelait les trois sœurs.",
      "Le poireau est un symbole du pays de Galles. On dit que des soldats gallois en portaient un sur leur casque pour se reconnaître.",
      "La pomme de terre verdie contient de la solanine, une substance qui peut rendre malade.",
      "Les épinards contiennent du fer, mais beaucoup moins que leur réputation ne le laisse croire.",
      "Le pois chiche, la lentille et le petit pois ont été domestiqués au Proche-Orient, en même temps que le blé.",
      "Les feuilles de rhubarbe ne se mangent pas : seules ses tiges acidulées finissent en tarte ou en compote.",
      "Antoine Parmentier a fait aimer la pomme de terre en France au dix-huitième siècle. Le hachis parmentier lui rend hommage.",
      "Les Espagnols ont découvert la pomme de terre au Pérou, au seizième siècle, et l'ont rapportée en Europe."
    ] },
    cereales: { e: [
      "Avec la farine de blé, on fait du pain, des pâtes, des gâteaux et de la semoule.",
      "Le riz pousse souvent les pieds dans l'eau, dans des champs inondés appelés rizières.",
      "Les galettes bretonnes sont faites avec de la farine de sarrasin, aussi appelé blé noir.",
      "La levure fait gonfler la pâte à pain en produisant de petites bulles de gaz.",
      "Le porridge est une bouillie de flocons d'avoine."
    ], a: [
      "Le blé a été domestiqué il y a environ dix mille ans au Proche-Orient, dans une région appelée le Croissant fertile.",
      "Le riz a été domestiqué en Chine, le long du fleuve Yangtsé. Une autre espèce de riz est née en Afrique de l'Ouest.",
      "Le quinoa vient des Andes. Ce n'est pas une vraie céréale : c'est un cousin de l'épinard et de la betterave.",
      "Le sarrasin n'est pas un blé : c'est une plante de la famille de l'oseille et de la rhubarbe.",
      "Le blé dur sert aux pâtes et à la semoule, le blé tendre surtout au pain.",
      "Le levain est un mélange de farine et d'eau où vivent des levures et des bactéries. Il donne au pain un petit goût acidulé.",
      "Le savoir-faire de la baguette de pain est inscrit au patrimoine culturel immatériel de l'humanité depuis deux mille vingt-deux."
    ] },
    boissons: { e: [
      "Le chocolat est fait avec les fèves du cacaoyer, qui poussent dans de grosses cabosses.",
      "Le thé vient de Chine, où on le boit depuis des milliers d'années.",
      "Les grains de café sont les graines d'un petit fruit rouge, la cerise de café.",
      "Au Maroc, on offre du thé à la menthe aux invités, en signe d'accueil.",
      "Il ne faut jamais donner de chocolat à un chien : c'est dangereux pour lui.",
      "Le café contient de la caféine, qui empêche de dormir. On le déconseille aux enfants."
    ], a: [
      "Le caféier arabica vient des forêts d'Éthiopie. La boisson s'est développée au Yémen avant de conquérir le monde.",
      "Selon une légende éthiopienne, un berger nommé Kaldi aurait découvert le café en voyant ses chèvres danser.",
      "Le port de Moka, au Yémen, a longtemps été le grand port du café. Son nom désigne encore un café et un gâteau.",
      "Le café est arrivé en Europe au dix-septième siècle, notamment par Venise et Marseille, puis les cafés se sont multipliés à Paris.",
      "Selon la légende chinoise, l'empereur Shennong aurait découvert le thé quand des feuilles sont tombées dans son eau chaude.",
      "Le thé vert et le thé noir viennent du même arbuste. Pour le thé noir, on laisse les feuilles s'oxyder.",
      "Les Hollandais ont rapporté le thé en Europe au début du dix-septième siècle. Les Anglais l'ont ensuite adopté avec passion.",
      "Chez les Aztèques, les fèves de cacao servaient de monnaie, et le cacao se buvait amer et épicé.",
      "Les Espagnols ont rapporté le cacao en Europe au seizième siècle, et l'ont adouci avec du sucre.",
      "La Côte d'Ivoire et le Ghana produisent plus de la moitié du cacao du monde.",
      "Le chocolat blanc ne contient pas la matière brune du cacao, seulement son beurre, avec du sucre et du lait.",
      "Le Brésil est le premier producteur de café au monde, devant le Viêt Nam."
    ] },
    epices: { e: [
      "Le clou de girofle est un bouton de fleur séché. Il ressemble à un petit clou, d'où son nom.",
      "Le paprika est fait de poivrons rouges séchés et moulus. Il colore le goulasch hongrois.",
      "L'anis étoilé, aussi appelé badiane, a la forme d'une petite étoile.",
      "Le curry n'est pas une seule épice : c'est un mélange de plusieurs épices.",
      "La harissa est une purée de piments rouges très appréciée en Tunisie.",
      "La cannelle est l'écorce d'un arbre, qui s'enroule en bâtons en séchant.",
      "La vanille est le fruit d'une orchidée. On en récolte les gousses.",
      "Le poivre noir est une petite baie séchée au soleil.",
      "Le sucre vient de la canne à sucre ou de la betterave sucrière."
    ], a: [
      "Le macis est la fine membrane rouge qui entoure la noix de muscade. Les deux épices viennent du même fruit, originaire des îles Banda, en Indonésie.",
      "Le poivre de Sichuan n'est pas un vrai poivre : ce sont les baies d'un arbuste de la famille des agrumes. Il provoque un picotement qui engourdit légèrement les lèvres.",
      "Le vrai wasabi est la tige souterraine râpée d'une plante qui pousse dans l'eau froide des ruisseaux japonais. La plupart des pâtes vendues sont du raifort teinté en vert.",
      "Ras el-hanout signifie tête de la boutique en arabe : c'est le meilleur mélange de l'épicier, qui peut réunir plus d'une vingtaine d'épices.",
      "Le garam masala, mélange chaud en hindi, doit son nom à une idée traditionnelle : ces épices réchaufferaient le corps. Il ne s'agit pas de leur piquant.",
      "Le shichimi togarashi japonais, le mélange aux sept saveurs, réunit piment, poivre de Sansho, zestes d'agrume, sésame et algues.",
      "Le colombo antillais a été apporté par des travailleurs venus d'Inde au dix-neuvième siècle. Proche du curry, il parfume les ragoûts de viande et de poisson.",
      "La fève tonka, au parfum de vanille et d'amande, contient de la coumarine, toxique pour le foie à forte dose. On l'utilise donc en toute petite quantité.",
      "Le za'atar du Proche-Orient associe une herbe proche du thym ou de l'origan, du sumac acidulé et des graines de sésame.",
      "Le bouquet garni réunit traditionnellement thym, laurier et persil, ficelés ensemble pour parfumer les plats mijotés.",
      "L'estragon parfume la sauce béarnaise, l'aneth accompagne le saumon gravlax, et le basilic est la base du pesto génois.",
      "Le poivre était si cher au Moyen Âge qu'il servait parfois de monnaie. On disait : cher comme poivre.",
      "Le safran est fait des filaments rouges d'une fleur de crocus. Il faut plus de cent mille fleurs pour en obtenir un kilo.",
      "En mille huit cent quarante et un, à La Réunion, Edmond Albius, un enfant esclave de douze ans, a découvert comment polliniser la vanille à la main.",
      "Madagascar est le premier producteur de vanille au monde, alors que la vanille vient du Mexique.",
      "Le poivre blanc et le poivre noir viennent des mêmes baies : pour le blanc, on retire la peau.",
      "La betterave sucrière s'est développée en France sous Napoléon, quand le blocus empêchait le sucre des colonies d'arriver.",
      "Christophe Colomb cherchait la route des épices vers l'Inde. Il a trouvé l'Amérique, et rapporté le piment."
    ] },
    abeilles: { e: [
      "Les abeilles se parlent en dansant : leur danse indique où se trouvent les fleurs.",
      "Dans une ruche, il y a une seule reine, des milliers d'ouvrières, et quelques mâles appelés faux bourdons.",
      "Les abeilles transportent le pollen de fleur en fleur. Sans elles, beaucoup de fruits ne pousseraient pas.",
      "L'abeille range le pollen dans de petites corbeilles, sur ses pattes arrière.",
      "Il existe des dizaines de miels différents : acacia, lavande, thym, tilleul, châtaignier, et bien d'autres.",
      "On ne donne pas de miel aux bébés de moins d'un an, car il peut contenir une bactérie dangereuse pour eux.",
      "La personne qui élève des abeilles s'appelle un apiculteur."
    ], a: [
      "Pour faire le miel, les abeilles ajoutent des enzymes au nectar, puis le font sécher en ventilant avec leurs ailes.",
      "Ce qui fait d'une larve une reine, c'est sa nourriture : elle reçoit de la gelée royale pendant tout son développement.",
      "Le dard de l'abeille ouvrière a de petits crochets. Il reste planté dans notre peau, et l'abeille en meurt.",
      "Le miel se conserve très longtemps, car il contient peu d'eau, beaucoup de sucre, et il est un peu acide.",
      "Le miel d'acacia reste liquide longtemps, alors que le miel de colza durcit en quelques jours.",
      "Plus un miel est foncé, comme celui de châtaignier, plus son goût est en général puissant.",
      "Le miel de manuka, de Nouvelle-Zélande, est étudié pour ses propriétés antibactériennes. Ce n'est pas un médicament pour autant.",
      "Une peinture de plusieurs milliers d'années, dans les grottes de l'Araignée, en Espagne, montre une personne qui récolte du miel.",
      "Les abeilles fabriquent la propolis avec des résines d'arbres, pour boucher les fentes de la ruche.",
      "La fumée calme les abeilles, car elle brouille les odeurs d'alarme qu'elles s'envoient.",
      "Le blé et le riz sont pollinisés par le vent, mais les pommes, les cerises et les amandes ont besoin des insectes."
    ] },
    laitages: { e: [
      "Au Tibet, on boit un thé salé avec du beurre de yack pour se réchauffer.",
      "Le premier lait d'une maman s'appelle le colostrum. Il protège le bébé grâce à ses anticorps.",
      "Avec la boisson au soja, on fabrique le tofu, en la faisant cailler comme du fromage.",
      "Le beurre est fabriqué en battant de la crème.",
      "Le yaourt est du lait transformé par de bonnes bactéries.",
      "Les trous de l'emmental sont faits par des bulles de gaz.",
      "Le lait et le fromage sont riches en calcium, utile pour les os et les dents.",
      "Le fromage peut être fait avec du lait de vache, de chèvre ou de brebis."
    ], a: [
      "Le koumis est un lait de jument légèrement fermenté, traditionnel chez les peuples des steppes d'Asie centrale comme les Kazakhs et les Mongols.",
      "L'eau de coco est le liquide clair à l'intérieur de la noix. Le lait de coco, lui, s'obtient en pressant la chair râpée avec de l'eau chaude.",
      "L'horchata de Valence, en Espagne, est faite avec le souchet, un petit tubercule. Au Mexique, l'horchata se prépare plutôt avec du riz et de la cannelle.",
      "Le lait de renne, que trayaient autrefois certains éleveurs sames, est bien plus riche en matière grasse que le lait de vache.",
      "Pasteuriser le lait, c'est le chauffer quelques secondes pour détruire la plupart des microbes. Le mot vient de Louis Pasteur.",
      "La présure, une enzyme qui vient traditionnellement de l'estomac du jeune veau, fait cailler le lait pour le fromage.",
      "Le lactose est le sucre du lait. Beaucoup d'adultes dans le monde le digèrent mal.",
      "Les veines bleues du roquefort sont une moisissure sans danger, le Penicillium roqueforti.",
      "Le liquide qui reste quand on fabrique le beurre s'appelle le babeurre.",
      "La baratte est l'ustensile traditionnel dans lequel on bat la crème pour faire le beurre.",
      "La France compte plusieurs centaines de sortes de fromages. Le général de Gaulle s'en serait plaint avec humour."
    ] },
    vitamines: { e: [
      "La vitamine C se trouve dans les fruits et les légumes frais, comme le kiwi, l'orange ou le poivron.",
      "Notre peau fabrique de la vitamine D quand elle reçoit la lumière du soleil.",
      "La carotte contient du bêta-carotène, que le corps transforme en vitamine A.",
      "Le fer aide le sang à transporter l'oxygène. On en trouve dans la viande et les lentilles.",
      "Le calcium construit des os et des dents solides."
    ], a: [
      "La vitamine A aide à voir dans la pénombre, la vitamine D fixe le calcium dans les os, et la vitamine K aide le sang à coaguler.",
      "La vitamine K doit sa lettre au mot allemand Koagulation. On la trouve dans les légumes verts.",
      "La vitamine E protège nos cellules. On la trouve dans les huiles végétales, les amandes et les noisettes.",
      "Le groupe B compte huit vitamines. Elles aident le corps à tirer l'énergie des aliments.",
      "La biotine s'appelait autrefois vitamine H. On la range aujourd'hui dans le groupe B. Les noms vitamine F ou G ne sont plus utilisés.",
      "La vitamine B douze se trouve presque seulement dans les produits animaux. Les végétaliens en prennent souvent en complément.",
      "Le mot vitamine a été inventé en mille neuf cent douze par Casimir Funk, à partir de vita, la vie.",
      "Le scorbut, la maladie des marins, venait d'un manque de vitamine C. Les agrumes l'ont fait reculer.",
      "Le magnésium aide les muscles et les nerfs. On en trouve dans le chocolat noir, les amandes et les céréales complètes.",
      "L'iode est indispensable à la thyroïde. C'est pour ça qu'on en ajoute souvent au sel de cuisine.",
      "Une prise de sang permet de mesurer, par exemple, le fer, le sucre ou les globules, pour aider le médecin."
    ] },
    corps: { e: [
      "Un adulte a deux cent six os. Un bébé en a davantage, qui se soudent en grandissant.",
      "Les côtes forment une cage qui protège le cœur et les poumons.",
      "Le cœur bat environ cent mille fois par jour, sans jamais se reposer.",
      "Les globules blancs sont les soldats du corps : ils combattent les microbes.",
      "La pupille s'agrandit dans le noir pour laisser entrer plus de lumière.",
      "Notre corps est fait d'environ soixante pour cent d'eau. Il faut boire tous les jours.",
      "Quand on transpire, la sueur s'évapore et rafraîchit le corps.",
      "Pendant qu'on dort, le corps grandit et le cerveau range nos souvenirs.",
      "Le bout du nez et les oreilles sont faits de cartilage : c'est pour ça qu'ils se plient.",
      "Un os cassé se répare tout seul : le plâtre sert juste à le tenir bien droit."
    ], a: [
      "La colonne vertébrale compte en général trente-trois vertèbres, parfois trente-quatre, dont sept au cou.",
      "L'intestin grêle mesure plusieurs mètres : on cite souvent six à sept mètres une fois déplié.",
      "Les mains et les pieds réunis contiennent un peu plus de la moitié des os du corps.",
      "Le grand fessier est le muscle le plus volumineux du corps. Nous avons en tout plus de six cents muscles.",
      "L'émail des dents est la matière la plus dure du corps humain, mais il ne repousse pas.",
      "Le cerveau ne pèse qu'un kilo et demi environ, mais il consomme près d'un cinquième de notre énergie au repos.",
      "L'hémisphère gauche du cerveau commande le côté droit du corps, et inversement.",
      "Le poumon gauche est un peu plus petit que le droit, pour laisser de la place au cœur.",
      "Le hoquet vient de petites contractions brusques du diaphragme, le muscle qui nous fait respirer.",
      "Il existe quatre grands groupes sanguins : A, B, AB et O. Karl Landsteiner les a découverts en mille neuf cent un.",
      "Les personnes du groupe O négatif sont des donneurs universels de globules rouges, celles du groupe AB positif des receveurs universels.",
      "En mille six cent vingt-huit, le médecin anglais William Harvey a montré que le sang circule en boucle, poussé par le cœur.",
      "Les cinq saveurs de base sont le sucré, le salé, l'acide, l'amer et l'umami. Le piquant n'en fait pas partie.",
      "Le vestibule, dans l'oreille interne, nous donne le sens de l'équilibre.",
      "La mélanine colore la peau, les cheveux et les yeux, et protège la peau du soleil.",
      "Les ongles et les cheveux sont faits de kératine, comme les plumes des oiseaux et les sabots des chevaux."
    ] },
    capitales: { e: [
      "Alger est la capitale de l'Algérie, Tunis celle de la Tunisie, et Rabat celle du Maroc.",
      "Constantine, en Algérie, est surnommée la ville des ponts suspendus.",
      "La capitale du Luxembourg s'appelle Luxembourg, comme le pays.",
      "Copenhague, la capitale du Danemark, a une statue célèbre : la Petite Sirène.",
      "Oslo est la capitale de la Norvège, et Helsinki celle de la Finlande."
    ], a: [
      "Attention aux pièges : la capitale de la Suisse est Berne, pas Zurich ni Genève. Celle de la Turquie est Ankara, pas Istanbul.",
      "La capitale de l'Australie est Canberra, pas Sydney. Celle du Canada est Ottawa, pas Toronto.",
      "Le Nigeria a pour capitale Abuja, alors que sa plus grande ville est Lagos.",
      "L'Afrique du Sud a trois capitales : Pretoria, Le Cap et Bloemfontein.",
      "Reykjavik, en Islande, est la capitale la plus au nord du monde, parmi les pays indépendants.",
      "Kinshasa et Brazzaville, les capitales des deux Congo, se font face de part et d'autre du fleuve Congo.",
      "La Bolivie a deux capitales : Sucre, la capitale officielle, et La Paz, où siège le gouvernement.",
      "Le Pakistan a construit une capitale toute neuve, Islamabad, dans les années soixante.",
      "Quito, la capitale de l'Équateur, est perchée près de la ligne de l'équateur, à près de trois mille mètres d'altitude.",
      "Washington est la capitale des États-Unis, mais New York est sa plus grande ville.",
      "Édimbourg est la capitale de l'Écosse. Son château est perché sur le rocher d'un ancien volcan."
    ] },
    records: { e: [
      "La Russie est le plus grand pays du monde. Le Canada arrive en deuxième position.",
      "L'Everest, dans l'Himalaya, est la plus haute montagne du monde.",
      "Le Brésil est le plus grand pays d'Amérique du Sud : il en occupe presque la moitié.",
      "L'Algérie est le plus grand pays d'Afrique.",
      "L'Amazonie est la plus grande forêt tropicale du monde."
    ], a: [
      "Le plus grand désert du monde est l'Antarctique : un désert, c'est un endroit où il ne tombe presque pas de pluie ni de neige.",
      "La station Vostok, en Antarctique, a mesuré moins quatre-vingt-neuf degrés en mille neuf cent quatre-vingt-trois : c'est le record officiel de froid.",
      "Dans la vallée de la Mort, aux États-Unis, on a relevé plus de cinquante-six degrés à l'ombre, en mille neuf cent treize.",
      "Les satellites ont mesuré des sols à plus de soixante-dix degrés dans le désert de Lut, en Iran.",
      "Le Canada est le deuxième plus grand pays du monde, mais il compte moins d'habitants que la France.",
      "La mer Caspienne est en réalité le plus grand lac du monde par sa surface.",
      "Le Salto Ángel, au Venezuela, est la plus haute chute d'eau du monde : près de mille mètres.",
      "Monaco est le deuxième plus petit pays du monde, après le Vatican.",
      "Le Sahara est presque aussi grand que les États-Unis."
    ] },
    oceans: { e: [
      "L'océan Austral entoure l'Antarctique. Ses eaux sont parmi les plus froides et les plus agitées du monde.",
      "Les océans couvrent environ sept dixièmes de la Terre : c'est pour ça qu'on l'appelle la planète bleue.",
      "Il ne faut pas boire l'eau de mer : elle est si salée qu'elle donne encore plus soif.",
      "On compte en général cinq océans : Pacifique, Atlantique, Indien, Austral et Arctique.",
      "L'océan Arctique, autour du pôle Nord, est en grande partie couvert de banquise."
    ], a: [
      "Le courant circumpolaire antarctique, le plus puissant courant marin du monde, tourne sans fin autour de l'Antarctique et l'isole des eaux plus chaudes.",
      "Le point le plus profond des océans, dans la fosse des Mariannes, dépasse dix mille neuf cents mètres.",
      "Un litre d'eau de mer contient en moyenne trente-cinq grammes de sel.",
      "La mer est salée parce que les rivières y apportent depuis toujours des minéraux arrachés aux roches.",
      "Si l'on posait l'Everest au fond de la fosse des Mariannes, son sommet resterait à environ deux kilomètres sous l'eau.",
      "La mer paraît bleue parce que l'eau absorbe un peu le rouge de la lumière et renvoie surtout le bleu."
    ] },
    univers: { e: [
      "L'ordre des planètes : Mercure, Vénus, la Terre, Mars, Jupiter, Saturne, Uranus et Neptune.",
      "Pour retenir l'ordre des planètes : Me Voici Toute Mouillée, J'ai Suivi Un Nuage.",
      "La Terre fait le tour du Soleil en un an, et tourne sur elle-même en un jour.",
      "Sur la Lune, on pèse environ six fois moins que sur Terre.",
      "Les astronautes russes s'appellent des cosmonautes.",
      "Une comète est une boule de glace et de poussière. Près du Soleil, elle forme une longue queue.",
      "Notre galaxie, la Voie lactée, a la forme d'une spirale."
    ], a: [
      "Mars est rouge à cause de l'oxyde de fer, la rouille, qui couvre son sol.",
      "Mars a deux petites lunes, Phobos et Deimos, dont les noms veulent dire peur et terreur.",
      "En deux mille vingt et un, le petit hélicoptère Ingenuity a volé sur Mars : une première sur une autre planète.",
      "La comète de Halley revient environ tous les soixante-seize ans. Son prochain passage est attendu vers deux mille soixante et un.",
      "Le Soleil contient plus de quatre-vingt-dix-neuf pour cent de toute la masse du système solaire.",
      "Les saisons viennent de l'inclinaison de la Terre, pas de sa distance au Soleil. La Terre est même un peu plus proche du Soleil en janvier.",
      "Douze astronautes ont marché sur la Lune, tous pendant les missions Apollo, entre mille neuf cent soixante-neuf et mille neuf cent soixante-douze.",
      "Une année-lumière est une distance : environ dix mille milliards de kilomètres.",
      "La galaxie d'Andromède, visible à l'œil nu par une nuit très noire, est à environ deux millions et demi d'années-lumière.",
      "Au centre de notre galaxie se cache un trou noir géant, environ quatre millions de fois plus massif que le Soleil.",
      "Lancée en mille neuf cent soixante-dix-sept, la sonde Voyager un est l'objet fabriqué par l'homme le plus éloigné de la Terre.",
      "L'Univers a environ treize milliards huit cents millions d'années, et la Terre environ quatre milliards et demi.",
      "L'astronomie est une science qui étudie les astres. L'astrologie est une croyance ancienne, dont les prédictions n'ont pas été confirmées par la science.",
      "Les étoiles les plus chaudes sont bleues, les moins chaudes sont rouges.",
      "Pluton est classée planète naine depuis deux mille six. Elle est plus petite que notre Lune."
    ] },
    quotidien: { e: [
      "Le code-barres cache un numéro, que la caisse lit pour trouver le nom et le prix du produit.",
      "Une montgolfière monte parce que l'air chaud est plus léger que l'air froid.",
      "Un crayon à papier ne contient pas de plomb, mais du graphite.",
      "Une bouteille isotherme garde le chaud grâce à du vide entre ses deux parois."
    ], a: [
      "Le micro-ondes chauffe en agitant les molécules d'eau des aliments.",
      "L'arrière du réfrigérateur est tiède : c'est là qu'il rejette la chaleur retirée à l'intérieur.",
      "Dans un autocuiseur, la pression fait bouillir l'eau vers cent vingt degrés : la cuisson va plus vite.",
      "Les écrans tactiles des téléphones détectent la petite charge électrique de notre doigt. Avec des gants ordinaires, ils ne réagissent pas.",
      "Une ampoule LED donne la même lumière qu'une ancienne ampoule à filament en consommant bien moins d'électricité.",
      "Un avion vole grâce à la portance : en avançant, ses ailes dévient l'air vers le bas, et l'air pousse l'avion vers le haut."
    ] },
    religions: { e: [
      "Le livre saint des musulmans s'appelle le Coran. Il est écrit en arabe.",
      "Le livre saint des chrétiens est la Bible. Elle réunit l'Ancien et le Nouveau Testament.",
      "Le texte le plus important du judaïsme est la Torah. Elle est écrite en hébreu.",
      "Les musulmans prient à la mosquée, les juifs à la synagogue, et les chrétiens à l'église.",
      "Noël, pour les chrétiens, fête la naissance de Jésus. Pâques fête sa résurrection.",
      "Pendant le ramadan, les musulmans jeûnent du lever au coucher du soleil. La fin du ramadan est fêtée à l'Aïd el-Fitr.",
      "Hanoukka, la fête juive des Lumières, dure huit jours. Chaque soir, on allume une bougie de plus.",
      "Diwali est la grande fête hindoue des Lumières. On y allume des centaines de petites lampes.",
      "Selon la Bible et le Coran, Noé a construit une grande arche pour sauver les animaux du déluge.",
      "Le Bouddha s'appelait Siddhartha. C'était un prince qui a quitté son palais pour chercher la sagesse.",
      "Le dieu hindou Ganesh a une tête d'éléphant. Pour les hindous, il écarte les obstacles.",
      "Jérusalem est une ville sacrée pour trois religions : le judaïsme, le christianisme et l'islam.",
      "Le pape vit au Vatican, un tout petit pays situé au cœur de Rome.",
      "Shalom en hébreu et salam en arabe veulent dire la même chose : paix."
    ], a: [
      "Le christianisme est la religion qui compte le plus de fidèles au monde, plus de deux milliards. L'islam vient ensuite, avec près de deux milliards de croyants.",
      "Selon l'islam, le message du prophète Mohammed s'adresse à toute l'humanité, et non à un seul peuple.",
      "Les musulmans considèrent Mohammed comme le dernier des prophètes. Ils l'appellent le sceau des prophètes.",
      "Le judaïsme, le christianisme et l'islam sont appelés religions abrahamiques, car tous trois honorent Abraham.",
      "Abraham s'appelle Ibrahim dans le Coran, Moïse s'appelle Moussa, et Jésus s'appelle Issa.",
      "Dans l'islam, Jésus, appelé Issa, est un grand prophète né de Marie. Pour les chrétiens, il est le fils de Dieu.",
      "Moussa, c'est-à-dire Moïse, est le prophète dont le nom revient le plus souvent dans le Coran.",
      "Marie, la mère de Jésus, est la seule femme appelée par son nom dans le Coran.",
      "Les cinq piliers de l'islam sont la profession de foi, la prière, l'aumône, le jeûne du ramadan et le pèlerinage à La Mecque.",
      "L'hégire, le départ de Mohammed de La Mecque vers Médine, marque le début du calendrier musulman.",
      "Le calendrier musulman suit la Lune. C'est pourquoi le ramadan avance d'environ onze jours chaque année.",
      "Le pays qui compte le plus de musulmans au monde n'est pas un pays arabe : c'est l'Indonésie.",
      "Pessah, la Pâque juive, rappelle la sortie d'Égypte des Hébreux, guidés par Moïse.",
      "Le shabbat, jour de repos des juifs pratiquants, commence le vendredi soir et se termine le samedi soir.",
      "Le mur des Lamentations, à Jérusalem, est un reste du mur qui entourait le Temple, détruit par les Romains.",
      "Le Nouveau Testament contient quatre Évangiles : ceux de Matthieu, de Marc, de Luc et de Jean.",
      "Le christianisme a trois grandes branches : les catholiques, les protestants et les orthodoxes.",
      "Beaucoup de chrétiens orthodoxes fêtent Noël le sept janvier, car ils suivent l'ancien calendrier julien.",
      "Quand un nouveau pape est élu, une fumée blanche s'échappe de la cheminée de la chapelle Sixtine.",
      "L'hindouisme est l'une des plus anciennes religions du monde. La plupart des hindous vivent en Inde.",
      "À Bénarès, aussi appelée Varanasi, les pèlerins hindous viennent se purifier dans le Gange, le fleuve sacré.",
      "Le mot Bouddha veut dire l'Éveillé. Le bouddhisme est né en Inde il y a environ deux mille cinq cents ans.",
      "Angkor Vat, au Cambodge, est le plus grand monument religieux du monde. Il a d'abord été hindou, puis bouddhiste.",
      "Sainte-Sophie, à Istanbul, a été une basilique chrétienne pendant plus de neuf siècles avant de devenir une mosquée."
    ] },
    mythgrecque: { e: [
      "Hestia est la déesse du foyer. On lui offrait souvent la première part des repas de fête.",
      "Morphée est le dieu des rêves. On dit qu'on dort dans les bras de Morphée.",
      "Héra est l'épouse de Zeus. Elle est la reine des dieux et la déesse du mariage.",
      "Athéna est la déesse de la sagesse. Son animal est la chouette.",
      "Poséidon, dieu de la mer, se déplace avec un trident à trois pointes.",
      "Hadès règne sur le monde des morts, gardé par Cerbère, un chien à trois têtes.",
      "Icare s'est approché trop près du Soleil : la cire de ses ailes a fondu.",
      "Les dieux grecs habitaient sur le mont Olympe, la plus haute montagne de Grèce.",
      "Hermès, le messager des dieux, porte des sandales ailées.",
      "Les Grecs sont entrés dans Troie cachés dans un grand cheval de bois.",
      "Romulus et Rémus, les fondateurs légendaires de Rome, auraient été nourris par une louve.",
      "Méduse avait des serpents à la place des cheveux, et son regard changeait les gens en pierre."
    ], a: [
      "Chronos, avec un h, personnifie le temps ; Cronos est le Titan père de Zeus. Les deux ont souvent été confondus, dès l'Antiquité.",
      "Hypnos, le Sommeil, et Thanatos, la Mort douce, sont frères jumeaux, enfants de Nyx, la Nuit, que Zeus lui-même évitait de contrarier.",
      "Éris, déesse de la Discorde, lança la pomme d'or destinée à la plus belle, qui mena au jugement de Pâris et à la guerre de Troie.",
      "Le centaure Chiron, sage et savant, fut le maître d'Achille, de Jason et d'Asclépios, le dieu de la médecine.",
      "Bellérophon, monté sur Pégase, vainquit la Chimère, monstre crachant le feu fait d'un lion, d'une chèvre et d'un serpent.",
      "Tomber de Charybde en Scylla vient de l'Odyssée : pour échapper au tourbillon de Charybde, Ulysse passa près du monstre Scylla.",
      "Selon le mythe, Athéna est née adulte et tout armée, en sortant de la tête de Zeus.",
      "Pour devenir protectrice d'Athènes, Athéna a offert un olivier. Poséidon, lui, avait fait jaillir une source d'eau salée.",
      "Poséidon n'est pas le frère d'Athéna, mais son oncle : il est le frère de Zeus, le père d'Athéna.",
      "Zeus, Poséidon et Hadès sont trois frères, fils du titan Cronos et de Rhéa.",
      "Apollon et Artémis sont jumeaux. Apollon est le dieu de la musique et de la lumière, Artémis la déesse de la chasse.",
      "Prométhée a volé le feu aux dieux pour l'offrir aux hommes. Zeus l'a puni très durement.",
      "Dans le mythe grec, Pandore n'ouvre pas une boîte, mais une jarre. Seule l'espérance y reste enfermée.",
      "Le talon d'Achille était son seul point faible : sa mère le tenait par là en le plongeant dans le fleuve des Enfers.",
      "Le fil d'Ariane a permis à Thésée de sortir du labyrinthe après avoir vaincu le Minotaure.",
      "Le mot panique vient de Pan, le dieu des bergers, capable de provoquer des peurs soudaines.",
      "Le mot céréale vient de Cérès, la déesse romaine des moissons, appelée Déméter par les Grecs.",
      "Le mois de janvier doit son nom à Janus, le dieu romain aux deux visages.",
      "Les Romains ont donné d'autres noms aux dieux grecs : Héra devient Junon, Athéna Minerve, Aphrodite Vénus, Hermès Mercure.",
      "Les Jeux olympiques antiques avaient lieu à Olympie, en l'honneur de Zeus. Une trêve suspendait alors les guerres.",
      "Le mot volcan vient de Vulcain, le nom romain d'Héphaïstos, le dieu forgeron.",
      "La marque Nike porte le nom de Niké, la déesse grecque de la victoire."
    ] },
    mythegypte: { e: [
      "Sobek, le dieu à tête de crocodile, était lié au Nil.",
      "Bès, petit dieu barbu qui tire la langue, protégeait les maisons et les enfants.",
      "Nout, la déesse du ciel, est représentée penchée au-dessus de la Terre, le corps couvert d'étoiles.",
      "Râ est le dieu du Soleil dans l'Égypte ancienne.",
      "Horus est un dieu à tête de faucon, fils d'Isis et d'Osiris.",
      "Les Égyptiens adoraient les chats. La déesse Bastet avait souvent l'apparence d'une chatte.",
      "Les Égyptiens écrivaient avec des hiéroglyphes, de petits dessins qui représentent des mots ou des sons.",
      "Le grand Sphinx de Gizeh a un corps de lion et une tête humaine.",
      "Pour préparer la vie après la mort, les Égyptiens transformaient les corps en momies, enveloppées de bandelettes.",
      "Le Nil est le fleuve qui faisait vivre l'Égypte ancienne. Ses crues rendaient les champs fertiles."
    ], a: [
      "Selon les textes funéraires, le cœur du défunt était pesé face à la plume de Maât. Trop lourd, il était dévoré par Ammit, mi-crocodile, mi-lion, mi-hippopotame.",
      "Khépri, le dieu-scarabée, pousse le soleil levant comme le scarabée roule sa boule : d'où les innombrables amulettes en forme de scarabée.",
      "Apophis, serpent du chaos, attaquait chaque nuit la barque du soleil. Sa défaite permettait au jour de se lever.",
      "Selon un mythe, Sekhmet, la lionne destructrice, fut arrêtée par de la bière teintée de rouge, qu'elle prit pour du sang.",
      "Osiris, roi des morts, a été tué par son frère Seth, puis ramené à la vie par son épouse Isis.",
      "Thot, le dieu de l'écriture et du savoir, a une tête d'ibis. Il était le protecteur des scribes.",
      "Selon les Égyptiens, après la mort, le cœur était pesé contre la plume de Maât, déesse de la vérité.",
      "Le scarabée était sacré en Égypte : il représentait le dieu Khépri et le soleil levant.",
      "Selon le mythe, Râ traversait le ciel sur une barque le jour, puis voyageait sous la terre pendant la nuit.",
      "Champollion a déchiffré les hiéroglyphes grâce à la pierre de Rosette, qui portait le même texte en trois écritures.",
      "Le mot papier vient de papyrus, un roseau du Nil sur lequel les Égyptiens écrivaient.",
      "Hatchepsout, une femme pharaon, se faisait représenter avec la fausse barbe des pharaons.",
      "La pyramide de Khéops est la seule des sept merveilles du monde antique encore debout.",
      "Ramsès Deux a régné environ soixante-six ans. Il a fait construire les temples d'Abou Simbel.",
      "Cléopâtre, la dernière reine de l'Égypte ancienne, venait d'une famille d'origine grecque."
    ] },
    mythnordique: { e: [
      "Ratatosk est un écureuil qui court le long de l'arbre Yggdrasil pour porter des messages… et des insultes.",
      "Idunn garde les pommes magiques qui empêchent les dieux de vieillir.",
      "La déesse Skadi aime l'hiver, la montagne et la chasse, et se déplace à skis.",
      "Odin est le roi des dieux nordiques. Il n'a qu'un seul œil.",
      "Thor, le dieu du tonnerre, est le fils d'Odin.",
      "Loki est un dieu farceur, capable de prendre toutes sortes d'apparences.",
      "Le cheval d'Odin, Sleipnir, a huit pattes.",
      "Odin a deux corbeaux qui parcourent le monde et lui racontent tout ce qu'ils voient.",
      "Dans la mythologie nordique, un pont arc-en-ciel, le Bifröst, relie le monde des dieux à celui des hommes.",
      "Le marteau de Thor s'appelle Mjöllnir. Il revient toujours dans sa main."
    ], a: [
      "Freyr possède Skidbladnir, un navire qui a toujours un vent favorable et peut se replier comme un tissu, ainsi qu'un sanglier aux soies d'or.",
      "Nidhögg ronge l'une des racines d'Yggdrasil, tandis qu'un aigle veille au sommet de l'arbre du monde.",
      "Bragi, dieu de la poésie, est l'époux d'Idunn. Selon un poème, des runes étaient gravées sur sa langue.",
      "Heimdall garde le pont Bifröst. Il voit et entend si bien qu'on dit qu'il entend l'herbe pousser.",
      "Yggdrasil est un frêne gigantesque qui relie les neuf mondes de la mythologie nordique.",
      "Le Valhalla est la grande salle d'Odin, où les Valkyries conduisent les guerriers tombés au combat.",
      "Au Ragnarök, la bataille de la fin du monde, le loup Fenrir dévore Odin.",
      "Vidar, un fils d'Odin, venge son père en tuant le loup Fenrir lors du Ragnarök.",
      "Les corbeaux d'Odin s'appellent Hugin et Munin, ce qui veut dire pensée et mémoire.",
      "Odin a donné un œil pour boire à la source de Mimir, qui donne la sagesse.",
      "Le dieu Tyr a perdu une main en aidant les dieux à enchaîner le loup Fenrir.",
      "Baldr, le plus aimé des dieux, a été tué par une flèche de gui, à cause d'une ruse de Loki.",
      "En anglais, Thursday, le jeudi, est le jour de Thor, et Wednesday, le mercredi, le jour de Woden, c'est-à-dire Odin.",
      "La plupart des mythes nordiques nous sont parvenus grâce à des textes écrits en Islande au Moyen Âge."
    ] },
    mythjapon: { e: [
      "Le kappa est une créature de l'eau qui a une coupelle d'eau sur la tête. Il adore les concombres.",
      "Raijin, dieu du tonnerre, frappe des tambours. Son frère Fujin transporte les vents dans un sac.",
      "Le tanuki est un animal farceur des contes japonais qui sait changer d'apparence.",
      "Au Japon, Amaterasu est la déesse du Soleil.",
      "Le shintoïsme est la religion traditionnelle du Japon. Ses divinités s'appellent les kami.",
      "Les grands portiques rouges du Japon s'appellent des torii. Ils marquent l'entrée d'un sanctuaire.",
      "Susanoo, le dieu japonais de la tempête, a vaincu un serpent géant à huit têtes.",
      "Au Japon, le renard est le messager d'Inari, le kami du riz."
    ], a: [
      "Selon le Kojiki, la déesse Ame-no-Uzume dansa devant la grotte où s'était cachée Amaterasu ; le rire des dieux attira la déesse du Soleil au dehors.",
      "Les sanctuaires d'Inari, divinité shintoïste du riz et de la prospérité, sont gardés par des renards. Fushimi Inari, à Kyoto, aligne des milliers de portiques rouges.",
      "Les kitsune, renards du folklore japonais, gagneraient de nouvelles queues avec l'âge et la sagesse, jusqu'à neuf.",
      "Le nurikabe est un mur invisible qui bloque les voyageurs la nuit. La rokurokubi est une femme dont le cou s'allonge dans l'obscurité.",
      "La jorogumo est une araignée du folklore japonais qui prend l'apparence d'une belle femme pour attirer ses victimes.",
      "Selon le mythe, Izanagi et Izanami ont créé les îles du Japon en remuant l'océan avec une lance.",
      "Tsukuyomi est le dieu japonais de la Lune, frère d'Amaterasu et de Susanoo.",
      "Fâchée, Amaterasu s'est un jour cachée dans une grotte, et le monde a été plongé dans le noir.",
      "Un miroir, une épée et un joyau forment les trois trésors sacrés du Japon.",
      "Selon la tradition, la famille impériale du Japon descendrait de la déesse Amaterasu.",
      "Beaucoup de Japonais pratiquent à la fois le shintoïsme et le bouddhisme.",
      "Le Kojiki, écrit au début du huitième siècle, est le plus ancien livre du Japon.",
      "Le grand sanctuaire d'Ise, au Japon, est dédié à Amaterasu. Il est reconstruit à l'identique tous les vingt ans environ.",
      "Dans le shintoïsme, une montagne, une cascade ou un très vieil arbre peuvent abriter un kami."
    ] },
    presidents: { e: [
      "George Washington a été le premier président des États-Unis.",
      "La Thaïlande n'a pas de président : c'est un royaume, avec un roi.",
      "Clovis est souvent présenté comme le premier roi des Francs.",
      "Napoléon Bonaparte a été le premier empereur des Français.",
      "Au Moyen Âge, on devenait chevalier lors d'une cérémonie appelée l'adoubement.",
      "Les gladiateurs combattaient au Colisée, à Rome.",
      "Jules César a conquis la Gaule après avoir vaincu Vercingétorix."
    ], a: [
      "Le premier président de la République française a été Louis-Napoléon Bonaparte, élu en mille huit cent quarante-huit.",
      "Louis-Napoléon Bonaparte, neveu de Napoléon Premier, est ensuite devenu l'empereur Napoléon Trois.",
      "Ahmed Ben Bella a été le premier président de l'Algérie indépendante.",
      "La Thaïlande s'appelait autrefois le Siam. Le roi y est le chef de l'État, et le gouvernement est dirigé par un Premier ministre.",
      "Clovis a été baptisé à Reims. Plus tard, la plupart des rois de France y ont été sacrés.",
      "Hugues Capet est devenu roi en neuf cent quatre-vingt-sept. Ses descendants ont régné pendant plus de huit siècles.",
      "Louis-Philippe a été le dernier roi des Français. Il a quitté le pouvoir en mille huit cent quarante-huit.",
      "Jules César n'a jamais été empereur. Le premier empereur romain est Auguste, qui a donné son nom au mois d'août.",
      "La tapisserie de Bayeux raconte en images la conquête de l'Angleterre par Guillaume le Conquérant.",
      "La peste noire a tué entre un tiers et la moitié des Européens au quatorzième siècle.",
      "Alexandre le Grand a eu pour professeur le philosophe Aristote.",
      "Hannibal, général de Carthage, a traversé les Alpes avec des éléphants pour attaquer Rome.",
      "L'Amérique doit son nom au navigateur italien Amerigo Vespucci.",
      "Nelson Mandela a passé vingt-sept ans en prison avant de devenir le premier président noir de l'Afrique du Sud.",
      "La première femme Première ministre au monde a été Sirimavo Bandaranaike, au Sri Lanka, en mille neuf cent soixante.",
      "Les chiffres que nous utilisons ont été inventés en Inde, puis transmis à l'Europe par le monde arabe.",
      "Élisabeth Deux a régné soixante-dix ans sur le Royaume-Uni, le plus long règne de son histoire."
    ] },
    manga: { e: [
      "Naruto est un jeune ninja qui rêve de devenir Hokage, le chef de son village.",
      "Luffy, le héros de One Piece, a un corps élastique et rêve de devenir le roi des pirates.",
      "Dans Dragon Ball, il faut réunir sept boules de cristal pour faire apparaître un dragon qui exauce un vœu.",
      "Son Goku, le héros de Dragon Ball, avait une queue de singe quand il était petit.",
      "Pokémon veut dire monstres de poche.",
      "Idéfix est le petit chien d'Obélix. Il adore les arbres.",
      "Le capitaine Haddock, l'ami de Tintin, crie souvent : mille sabords !",
      "Lucky Luke est le cow-boy qui tire plus vite que son ombre."
    ], a: [
      "Naruto a été créé par Masashi Kishimoto, One Piece par Eiichirō Oda, et Dragon Ball par Akira Toriyama.",
      "One Piece est l'une des bandes dessinées les plus vendues de toute l'histoire.",
      "Satoshi Tajiri a imaginé Pokémon en se souvenant de son enfance, quand il collectionnait les insectes.",
      "Au Japon, Sacha, le héros du dessin animé Pokémon, s'appelle Satoshi, comme le créateur de la série.",
      "Astérix a été créé par René Goscinny, au scénario, et Albert Uderzo, au dessin.",
      "Le nom Hergé vient des initiales de Georges Remi, inversées : R, G.",
      "Tintin a marché sur la Lune dans une bande dessinée, quinze ans avant Neil Armstrong.",
      "Un manga japonais traditionnel se lit de droite à gauche.",
      "Osamu Tezuka, le créateur d'Astro Boy, est surnommé le dieu du manga.",
      "Le studio Ghibli, cofondé par Hayao Miyazaki, a créé Mon voisin Totoro et Le Voyage de Chihiro."
    ] },
    studios: { e: [
      "Le jeu Hollow Knight a été créé par un tout petit studio australien, Team Cherry.",
      "Dans Cuphead, toutes les animations ont été dessinées à la main, comme dans les vieux dessins animés.",
      "Assassin's Creed est une série de jeux vidéo créée par Ubisoft, une entreprise française.",
      "Mario était d'abord charpentier, avant de devenir plombier.",
      "Yoshi est un petit dinosaure vert que Mario peut chevaucher.",
      "Dans Tetris, chaque pièce est faite de quatre carrés.",
      "Les Lapins crétins sont des héros d'Ubisoft.",
      "Kirby est une petite boule rose qui avale ses ennemis pour copier leurs pouvoirs."
    ], a: [
      "Square, créateur de Final Fantasy, et Enix, éditeur de Dragon Quest, ont fusionné en deux mille trois pour former Square Enix.",
      "The Witcher, de CD Projekt Red, est adapté des romans du Polonais Andrzej Sapkowski.",
      "Elden Ring, de FromSoftware, a été conçu avec la participation de l'écrivain George R. R. Martin.",
      "Valve a créé Half-Life, Portal et Steam, devenue la plus grande boutique de jeux sur ordinateur.",
      "Supercell, créateur de Clash of Clans et Brawl Stars, est un studio finlandais installé à Helsinki.",
      "Larian Studios, en Belgique, a remporté le titre de jeu de l'année en deux mille vingt-trois avec Baldur's Gate trois.",
      "Ubisoft a été fondée en mille neuf cent quatre-vingt-six par les cinq frères Guillemot, une famille bretonne.",
      "Le premier Assassin's Creed est sorti en deux mille sept. Il a été développé au studio Ubisoft Montréal.",
      "Patrice Désilets a été le directeur créatif du premier Assassin's Creed.",
      "Assassin's Creed Origins se déroule en Égypte antique, Odyssey en Grèce antique, et Valhalla chez les Vikings.",
      "Assassin's Creed Mirage se déroule à Bagdad, au neuvième siècle.",
      "Rockstar Games crée les séries Grand Theft Auto et Red Dead Redemption, des jeux réservés aux adultes.",
      "La série Grand Theft Auto est née en Écosse, dans la ville de Dundee.",
      "Shigeru Miyamoto, chez Nintendo, a imaginé Mario, Donkey Kong et The Legend of Zelda.",
      "Mario est apparu pour la première fois en mille neuf cent quatre-vingt-un, dans Donkey Kong, sous le nom de Jumpman.",
      "Minecraft a été créé par le Suédois Markus Persson, surnommé Notch. Microsoft a ensuite racheté son studio.",
      "Tetris a été inventé à Moscou par Alexeï Pajitnov. Son nom mélange tétra, quatre en grec, et tennis.",
      "Rayman, le héros sans bras ni jambes d'Ubisoft, a été créé par Michel Ancel."
    ] },
    objets: { e: [
      "Le papier a été inventé en Chine, il y a environ deux mille ans.",
      "Avant le stylo bille, on écrivait avec une plume trempée dans un encrier.",
      "Avant le réfrigérateur, on gardait les aliments au frais avec des blocs de glace.",
      "Le cadran solaire donne l'heure grâce à l'ombre d'un bâton.",
      "Les premiers jouets Lego étaient en bois.",
      "Le nom Lego vient de deux mots danois qui veulent dire : joue bien.",
      "Dans une vieille ampoule, un fil très fin chauffe tellement qu'il devient lumineux.",
      "La boussole a été inventée en Chine. Son aiguille aimantée montre le nord.",
      "Le sandwich porterait le nom d'un comte anglais qui mangeait sans quitter sa partie de cartes.",
      "Le code QR, ce petit carré de points noirs et blancs, a été inventé au Japon."
    ], a: [
      "Le stylo à bille moderne a été inventé par le Hongrois László Bíró. Le Français Marcel Bich l'a rendu populaire avec le Bic Cristal.",
      "On attribue généralement l'invention du téléphone à Alexander Graham Bell, qui en a déposé le brevet en mille huit cent soixante-seize.",
      "Thomas Edison n'a pas inventé seul l'ampoule électrique, mais il l'a rendue durable et pratique.",
      "Gutenberg a inventé l'imprimerie à caractères mobiles en Europe. En Chine et en Corée, on imprimait déjà avec des caractères mobiles bien avant lui.",
      "Le Français Nicolas Appert a inventé la conserve, en chauffant des aliments dans des bocaux bien fermés.",
      "Le four à micro-ondes est né d'un hasard : un ingénieur a vu fondre une barre chocolatée près d'un appareil radar.",
      "Le mot denim viendrait de : serge de Nîmes, une toile solide fabriquée dans cette ville du sud de la France.",
      "Levi Strauss et Jacob Davis ont fabriqué les premiers jeans renforcés par des rivets en métal.",
      "Le Post-it est né d'une colle ratée, qui collait trop peu.",
      "Le Rubik's Cube a été inventé par le Hongrois Ernő Rubik, un professeur d'architecture.",
      "Les lunettes de vue ont été inventées en Italie, à la fin du treizième siècle.",
      "Le frein de sécurité d'Elisha Otis a rendu les ascenseurs sûrs, et les gratte-ciel possibles.",
      "Denis Papin a inventé une marmite sous pression, l'ancêtre de nos autocuiseurs, au dix-septième siècle.",
      "Le papier, l'imprimerie, la boussole et la poudre sont les quatre grandes inventions de la Chine ancienne."
    ] },
    personnalites: { e: [
      "Elon Musk a fondé SpaceX, une entreprise qui construit des fusées.",
      "La marque de voitures Tesla porte le nom de l'inventeur Nikola Tesla.",
      "Coco Chanel a rendu célèbre la petite robe noire."
    ], a: [
      "Elon Musk est né en Afrique du Sud, avant de s'installer aux États-Unis.",
      "Les fusées de SpaceX peuvent revenir se poser après le décollage, pour être réutilisées.",
      "Marie Curie est née en Pologne, à Varsovie, sous le nom de Maria Sklodowska.",
      "Marie Curie a été la première femme à entrer au Panthéon pour ses propres mérites.",
      "Henry Ford a fait fabriquer sa Ford T à la chaîne, ce qui l'a rendue moins chère.",
      "Le guide Michelin a été créé par une entreprise de pneus, pour donner aux automobilistes l'envie de voyager."
    ] },
    bebes: { e: [
      "Le petit de l'oie s'appelle l'oison, et le petit du cygne s'appelle le cygneau.",
      "Le petit du chat est le chaton, celui du chien le chiot, celui du lion le lionceau.",
      "Le petit de la grenouille s'appelle le têtard. Il nage avec une queue avant que ses pattes ne poussent.",
      "Le petit de la vache est le veau, celui du cheval le poulain, celui du mouton l'agneau.",
      "Le petit de l'oiseau s'appelle l'oisillon. Celui du canard est le caneton, celui de l'aigle l'aiglon.",
      "Le petit de l'ours s'appelle l'ourson, et celui de l'éléphant l'éléphanteau.",
      "Le petit de la baleine s'appelle le baleineau. Il boit le lait de sa mère, sous l'eau."
    ], a: [
      "Le petit du pigeon est le pigeonneau, celui du chameau le chamelon, celui du dauphin le delphineau.",
      "Le petit du sanglier s'appelle le marcassin. Il porte des rayures claires sur le dos pour se cacher.",
      "Le petit du tigre s'appelle le tigreau, et celui du loup le louveteau.",
      "Le petit du cerf et de la biche s'appelle le faon. Celui de l'âne est l'ânon.",
      "Le petit du phoque, tout blanc à la naissance, s'appelle le blanchon.",
      "Le petit de la souris est le souriceau et celui du rat le raton.",
      "Chez les requins, certains bébés sortent d'un œuf, d'autres naissent déjà formés et nagent tout de suite."
    ] },
    mer: { e: [
      "Le dugong et le lamantin sont de gros mammifères marins paisibles qui broutent des plantes sous l'eau.",
      "La baleine bleue est le plus grand animal qui ait jamais vécu sur Terre. Plus grand que tous les dinosaures !",
      "Les dauphins dorment avec une moitié du cerveau seulement. L'autre moitié reste éveillée pour penser à respirer.",
      "L'eau de la mer est salée, alors que l'eau des rivières et des lacs est douce.",
      "Les étoiles de mer n'ont pas de cerveau, et elles peuvent faire repousser un bras perdu.",
      "Le poisson-clown se cache dans une anémone de mer, qui le protège de ses ennemis.",
      "Les tortues de mer reviennent souvent pondre près de la plage où elles sont nées.",
      "La pieuvre peut changer de couleur en un instant pour se cacher.",
      "Certaines méduses brillent dans le noir, comme de petites lampes.",
      "Le crabe marche le plus souvent de côté.",
      "Les orques sont en réalité de très grands dauphins.",
      "Les coquillages sont les maisons d'animaux à corps mou, comme les escargots de mer.",
      "Le bernard-l'ermite habite dans une coquille vide, et il déménage quand il devient trop grand.",
      "L'océan Arctique est le plus petit des océans."
    ], a: [
      "Le nom scientifique du morse, Odobenus, signifie celui qui marche avec les dents.",
      "Le marsouin se distingue du dauphin par son museau court et ses dents aplaties en spatule.",
      "La baleine grise fait l'une des plus longues migrations des mammifères, entre les mers froides de l'Alaska et les lagunes de Basse-Californie, au Mexique.",
      "Le rorqual commun, qui peut dépasser vingt-cinq mètres, est le deuxième plus grand animal du monde après la baleine bleue.",
      "Les baleines à bosse chantent. Leurs chants peuvent durer des heures, et ils changent d'une année à l'autre.",
      "La Méditerranée est une mer presque fermée : elle ne communique avec l'Atlantique que par le détroit de Gibraltar.",
      "Le cachalot peut plonger à plus de mille mètres de profondeur pour chasser le calmar.",
      "Environ la moitié de l'oxygène que nous respirons est produite par le plancton des océans.",
      "La posidonie, qui forme des prairies sous-marines en Méditerranée, n'est pas une algue : c'est une vraie plante à fleurs.",
      "Les calmars géants ont les plus gros yeux du monde animal : ils peuvent dépasser vingt-cinq centimètres.",
      "Les deux tiers des neurones d'une pieuvre se trouvent dans ses bras : chaque bras peut réagir presque tout seul.",
      "La tortue luth peut plonger à plus de mille mètres de profondeur.",
      "Au-delà de mille mètres de profondeur, la lumière du Soleil n'arrive plus du tout : c'est la nuit permanente.",
      "La Grande Barrière de corail, au large de l'Australie, s'étend sur plus de deux mille kilomètres.",
      "Le corail n'est pas une plante : il est formé de minuscules animaux, les polypes.",
      "La mer Morte est si salée qu'on y flotte sans aucun effort.",
      "Les marées sont surtout provoquées par l'attraction de la Lune, aidée par celle du Soleil.",
      "Le morse s'aide de ses longues défenses pour se hisser hors de l'eau, sur la glace.",
      "La longue défense torsadée du narval est en réalité une dent.",
      "Le détroit de Béring sépare l'Asie de l'Amérique. Il ne mesure qu'environ quatre-vingts kilomètres de large."
    ] },
    poissons: { e: [
      "Chez beaucoup de tilapias, la maman garde ses œufs et ses petits dans sa bouche pour les protéger.",
      "Le requin-renard a une queue aussi longue que son corps. Il s'en sert comme d'un fouet.",
      "La raie manta est immense, mais elle ne mange que du plancton.",
      "La truite aime les rivières fraîches et claires, avec beaucoup d'oxygène.",
      "Le requin n'a pas d'os : son squelette est fait de cartilage, comme le bout de notre nez.",
      "Les poissons respirent grâce à leurs branchies, qui prennent l'oxygène dans l'eau.",
      "Le poisson-globe peut se gonfler comme un ballon pour faire peur à ses ennemis.",
      "Le dauphin et la baleine ne sont pas des poissons : ce sont des mammifères, ils viennent respirer l'air à la surface.",
      "L'hippocampe est un poisson. Et chez lui, c'est le papa qui porte les bébés dans une poche !",
      "Le poisson rouge a une bien meilleure mémoire qu'on le croit : il peut se souvenir de choses pendant des mois.",
      "Les requins ont plusieurs rangées de dents. Quand une dent tombe, une autre prend sa place.",
      "La plupart des poissons n'ont pas de paupières : ils dorment les yeux ouverts.",
      "Le requin-baleine est le plus grand poisson du monde, et pourtant il se nourrit surtout de plancton.",
      "Le poisson-chat a des barbillons autour de la bouche, comme des moustaches, pour trouver sa nourriture.",
      "La raie manta est un poisson plat et immense, qui semble voler sous l'eau.",
      "Les sardines nagent en bancs de milliers de poissons, pour se protéger des prédateurs."
    ], a: [
      "La murène possède une seconde mâchoire dans la gorge, qui avance pour entraîner la proie vers l'intérieur.",
      "Le poisson-scie est en réalité une raie. Son long rostre bordé de dents lui sert à repérer et frapper ses proies.",
      "La raie torpille produit des décharges électriques. Les médecins de l'Antiquité l'utilisaient déjà pour engourdir les douleurs.",
      "La chimère, ou poisson-rat, est une lointaine cousine des requins et des raies : son squelette est fait de cartilage.",
      "Le saumon naît en rivière, part grandir en mer, puis remonte la rivière où il est né pour s'y reproduire.",
      "L'anguille fait le chemin inverse du saumon : elle grandit en eau douce, puis traverse l'Atlantique pour se reproduire dans la mer des Sargasses.",
      "En Méditerranée, on trouve notamment le mérou, la dorade, le loup, qu'on appelle aussi bar, le rouget et la sardine.",
      "La carpe, le brochet, la perche et le sandre sont des poissons d'eau douce, qu'on pêche dans les lacs et les rivières.",
      "Le brochet est surnommé le requin d'eau douce : c'est un chasseur redoutable des lacs et des rivières.",
      "Le thon rouge de Méditerranée peut dépasser trois mètres de long et nager à plus de soixante kilomètres heure.",
      "Certains poissons, comme le saumon ou l'anguille, passent de l'eau douce à l'eau salée : on les appelle des poissons migrateurs.",
      "Le poisson-lune peut pondre des centaines de millions d'œufs en une seule fois : c'est un record chez les vertébrés.",
      "Selon les scientifiques, le requin du Groenland peut vivre plus de deux cent cinquante ans : c'est le vertébré connu qui vit le plus longtemps.",
      "Le cœlacanthe, qu'on croyait disparu depuis l'époque des dinosaures, a été retrouvé vivant en mille neuf cent trente-huit, au large de l'Afrique du Sud.",
      "Le gymnote, qu'on appelle parfois anguille électrique, peut produire des décharges de plusieurs centaines de volts.",
      "Les poissons sentent les mouvements de l'eau grâce à leur ligne latérale, une sorte de sixième sens.",
      "La truite fario est la truite sauvage de nos rivières. La truite arc-en-ciel, elle, vient d'Amérique du Nord.",
      "Les poissons-perroquets broutent le corail et rejettent du sable fin. Une partie du sable blanc des plages tropicales vient d'eux.",
      "Le maquereau doit nager presque sans arrêt : c'est en avançant qu'il fait passer l'eau dans ses branchies.",
      "Le silure glane est le plus grand poisson d'eau douce de France : il peut dépasser deux mètres et demi.",
      "On appelle cabillaud la morue fraîche. Salée et séchée, on l'appelle simplement morue.",
      "Chez les soles et les plies, les deux yeux se trouvent du même côté de la tête. Le jeune poisson naît pourtant avec un œil de chaque côté.",
      "L'espadon peut réchauffer ses yeux et son cerveau pour mieux voir dans les eaux froides des profondeurs."
    ] },
    mammiferes: { e: [
      "Le grand fourmilier n'a pas de dents, mais une très longue langue collante pour attraper les fourmis.",
      "La girafe a sept vertèbres dans le cou, exactement comme nous.",
      "L'éléphant est le plus grand animal qui vit sur la terre ferme.",
      "La chauve-souris est le seul mammifère capable de vraiment voler.",
      "Le koala dort jusqu'à vingt heures par jour.",
      "Le bébé kangourou grandit bien au chaud dans la poche de sa maman.",
      "Le guépard est l'animal terrestre le plus rapide du monde.",
      "Chaque zèbre a des rayures différentes, un peu comme nos empreintes digitales.",
      "Le hérisson se met en boule quand il a peur, et ses piquants le protègent.",
      "Le chien a un odorat des milliers de fois plus fin que le nôtre.",
      "La marmotte dort tout l'hiver au fond de son terrier, dans la montagne.",
      "Le dromadaire a une seule bosse, et le chameau en a deux.",
      "Le panda géant passe une grande partie de sa journée à manger du bambou.",
      "Il ne faut pas donner de lait à un hérisson : il ne le digère pas."
    ], a: [
      "Le tatou à neuf bandes donne presque toujours naissance à quatre petits identiques, issus d'un seul œuf.",
      "Le lama, l'alpaga, la vigogne et le guanaco d'Amérique du Sud sont des camélidés, cousins des chameaux et des dromadaires.",
      "Les plus proches parents vivants des hippopotames sont les baleines et les dauphins.",
      "Les bois des cerfs tombent et repoussent chaque année, alors que les cornes des bovidés, creuses, restent toute la vie.",
      "L'ornithorynque est un mammifère… qui pond des œufs.",
      "Les éléphants communiquent avec des sons si graves que nos oreilles ne peuvent pas les entendre.",
      "Les loutres de mer se tiennent parfois par la patte en dormant, pour ne pas dériver.",
      "Le paresseux bouge si peu que des algues poussent dans son pelage.",
      "Les baleines, les dauphins et les phoques sont des mammifères marins : ils allaitent leurs petits.",
      "Les bosses du chameau ne contiennent pas d'eau, mais de la graisse, une réserve d'énergie.",
      "Les dauphins ont chacun leur sifflement personnel, un peu comme un prénom.",
      "Le paresseux ne descend de son arbre qu'environ une fois par semaine, pour faire ses besoins.",
      "Le loup est revenu naturellement en France au début des années quatre-vingt-dix, depuis l'Italie, par le Mercantour.",
      "Le blaireau creuse d'immenses terriers, qui peuvent être utilisés par plusieurs générations.",
      "Sous sa fourrure, l'ours polaire a la peau noire. Et ses poils ne sont pas vraiment blancs : ils sont transparents.",
      "La gestation d'une éléphante dure environ vingt-deux mois : c'est la plus longue des mammifères terrestres.",
      "Le chimpanzé et le bonobo sont nos plus proches cousins dans le monde animal.",
      "La girafe a une langue bleu foncé, presque noire, qui peut mesurer près de cinquante centimètres."
    ] },
    oiseaux: { e: [
      "Le bec-en-sabot peut rester immobile des heures avant d'attraper un poisson.",
      "L'oiseau-lyre d'Australie imite presque tous les bruits qu'il entend, même un appareil photo.",
      "Le condor des Andes plane pendant des heures sans battre des ailes.",
      "Le colibri est capable de voler en marche arrière.",
      "Le manchot ne sait pas voler, mais c'est un excellent nageur.",
      "Les perroquets peuvent imiter la voix humaine.",
      "Les flamants roses sont roses parce qu'ils mangent de petites crevettes et des algues.",
      "L'autruche est le plus grand oiseau du monde, et elle pond les plus gros œufs.",
      "Le pic frappe les troncs avec son bec pour trouver des insectes et creuser son nid.",
      "Les plumes du canard sont imperméables : l'eau glisse dessus.",
      "La chouette chasse la nuit grâce à son ouïe très fine.",
      "Le kiwi, un oiseau de Nouvelle-Zélande, ne sait pas voler.",
      "L'hirondelle construit son nid avec de petites boulettes de boue."
    ], a: [
      "Les poussins d'hoazin, en Amazonie, portent des griffes au bout des ailes pour grimper aux branches. Ils les perdent en grandissant.",
      "Le quetzal, oiseau sacré des Mayas et des Aztèques, a donné son nom à la monnaie du Guatemala.",
      "Le serpentaire, ou messager sagittaire, tue les serpents à grands coups de pattes. On l'appelle aussi secrétaire, à cause des plumes derrière sa tête.",
      "Le casoar d'Australie et de Nouvelle-Guinée est en général timide, mais sa griffe en forme de poignard peut infliger de graves blessures.",
      "Le kakapo de Nouvelle-Zélande est un perroquet nocturne incapable de voler, le plus lourd de tous les perroquets. Chaque individu est suivi par les protecteurs de la nature.",
      "Le martinet peut rester en vol pendant des mois sans jamais se poser.",
      "Les chouettes ne peuvent pas bouger leurs yeux : elles tournent la tête, jusqu'aux trois quarts d'un tour complet.",
      "Les ours polaires vivent au nord, les manchots au sud : dans la nature, ils ne se croisent jamais.",
      "Certaines cigognes qui nichent en Alsace partent l'hiver jusqu'en Afrique, à des milliers de kilomètres. D'autres s'arrêtent désormais en Espagne.",
      "La sterne arctique fait chaque année l'aller-retour entre l'Arctique et l'Antarctique : c'est la plus longue migration du monde animal.",
      "Certains corbeaux sont capables de fabriquer et d'utiliser des outils.",
      "Le faucon pèlerin peut dépasser trois cents kilomètres heure en piqué.",
      "Le coucou pond ses œufs dans le nid d'autres oiseaux, qui élèvent son poussin à sa place.",
      "Les pigeons voyageurs savent retrouver leur pigeonnier à des centaines de kilomètres.",
      "Le gypaète barbu, un grand vautour des montagnes, se nourrit surtout d'os.",
      "Le manchot empereur peut plonger à plus de cinq cents mètres de profondeur.",
      "Le colibri d'Hélène, à Cuba, est le plus petit oiseau du monde : il pèse à peine deux grammes.",
      "Chez le manchot empereur, c'est le papa qui garde l'œuf au chaud sur ses pattes, pendant environ deux mois, sans manger.",
      "L'albatros hurleur a les plus grandes ailes de tous les oiseaux : elles peuvent dépasser trois mètres d'envergure."
    ] },
    forets: { e: [
      "On peut connaître l'âge d'un arbre en comptant les cercles dans son tronc.",
      "L'écureuil oublie beaucoup de noisettes qu'il a cachées… et de nouveaux arbres poussent grâce à lui !",
      "En automne, les feuilles changent de couleur parce que l'arbre arrête de fabriquer le vert de ses feuilles.",
      "Le cerf perd ses bois chaque année, et de nouveaux bois repoussent.",
      "La plupart des sapins gardent leurs aiguilles vertes tout l'hiver.",
      "Le chêne donne des glands, que mangent les écureuils et les sangliers.",
      "Le pic, la chouette et l'écureuil font souvent leur maison dans les trous des vieux arbres.",
      "Le bouleau est facile à reconnaître grâce à son écorce blanche."
    ], a: [
      "Les forêts couvrent environ un tiers des terres de la planète.",
      "Les séquoias géants de Californie font partie des plus grands êtres vivants de la Terre.",
      "Dans une forêt, les arbres peuvent s'échanger des nutriments par leurs racines, grâce à des champignons.",
      "Le chêne peut vivre plusieurs siècles. Certains ont plus de mille ans.",
      "La forêt couvre environ un tiers du territoire de la France métropolitaine.",
      "La forêt des Landes, en Gascogne, est l'une des plus grandes forêts plantées d'Europe. Ses pins ont été plantés au dix-neuvième siècle.",
      "Les champignons qu'on cueille ne sont que les fruits d'un être bien plus grand, caché sous terre : le mycélium.",
      "Certains pins des montagnes de Californie ont près de cinq mille ans : ce sont parmi les plus vieux arbres du monde.",
      "La forêt de Fontainebleau est célèbre dans le monde entier pour ses rochers, où l'on fait de l'escalade.",
      "Les marrons d'Inde ne se mangent pas. Ceux qu'on fait griller en hiver sont en fait des châtaignes."
    ] },
    eaux: { e: [
      "Une rivière se jette dans un fleuve, et le fleuve se jette dans la mer.",
      "Le castor construit des barrages sur les rivières avec des branches et de la boue.",
      "La grenouille commence sa vie dans l'eau, sous la forme d'un têtard.",
      "La Seine traverse Paris avant de se jeter dans la Manche.",
      "Le Rhin forme une partie de la frontière entre la France et l'Allemagne.",
      "La loutre est une excellente nageuse, qui se nourrit surtout de poissons.",
      "Les feuilles du nénuphar flottent sur l'eau.",
      "La libellule pond ses œufs dans l'eau. Ses larves y grandissent avant de s'envoler.",
      "L'endroit où naît une rivière s'appelle la source. Celui où un fleuve rejoint la mer s'appelle l'embouchure."
    ], a: [
      "La Loire est le plus long fleuve de France : environ mille kilomètres.",
      "Le lac Léman est le plus grand lac d'Europe de l'Ouest. Il est partagé entre la France et la Suisse.",
      "Le lac Baïkal, en Russie, est le plus profond du monde, avec plus de mille six cents mètres, et il contient environ un cinquième de l'eau douce de surface de la planète.",
      "Avant de rejoindre la Méditerranée, le Rhône se divise en deux bras et forme la Camargue.",
      "L'Amazone rejette tant d'eau douce qu'elle adoucit l'océan loin au large.",
      "Le Nil et l'Amazone se disputent toujours le titre de plus long fleuve du monde.",
      "Le lac du Bourget, en Savoie, est le plus grand lac naturel entièrement français.",
      "Le Rhin prend sa source dans les Alpes suisses et se jette dans la mer du Nord.",
      "La Garonne et la Dordogne se rejoignent pour former l'estuaire de la Gironde.",
      "Les chutes d'Iguazú, entre l'Argentine et le Brésil, comptent plus de deux cents cascades.",
      "Le Danube traverse ou longe dix pays : c'est le record mondial pour un fleuve.",
      "La Seine prend sa source en Bourgogne, sur le plateau de Langres.",
      "Le lac Titicaca, entre le Pérou et la Bolivie, se trouve à plus de trois mille huit cents mètres d'altitude.",
      "La Volga, en Russie, est le plus long fleuve d'Europe.",
      "L'Amazone est le fleuve qui a le plus grand débit du monde.",
      "Le canal de Suez relie la Méditerranée à la mer Rouge. Le canal de Panama relie l'Atlantique au Pacifique."
    ] },
    sciences: { e: [
      "Un arc-en-ciel apparaît quand la lumière du Soleil traverse des gouttes de pluie.",
      "Sur la Lune, il n'y a pas d'air. Aucun son ne peut donc s'y propager.",
      "Les pieuvres ont trois cœurs, et leur sang est bleu.",
      "Un aimant attire le fer, mais pas le bois ni le plastique.",
      "L'eau gèle à zéro degré, et elle bout à cent degrés.",
      "Le son va plus vite dans l'eau que dans l'air.",
      "Les étoiles sont aussi dans le ciel le jour, mais la lumière du Soleil nous empêche de les voir.",
      "Le tonnerre est le bruit de l'éclair. On voit l'éclair avant, car la lumière va plus vite que le son."
    ], a: [
      "La lumière du Soleil met environ huit minutes pour arriver jusqu'à nous.",
      "En haute montagne, l'eau bout à une température plus basse, parce que la pression de l'air y est plus faible.",
      "Un éclair est environ cinq fois plus chaud que la surface du Soleil.",
      "Le diamant et la mine d'un crayon sont faits du même élément : le carbone.",
      "Vénus tourne sur elle-même dans le sens inverse de la plupart des autres planètes.",
      "La lumière parcourt environ trois cent mille kilomètres en une seule seconde.",
      "L'air que nous respirons contient environ soixante-dix-huit pour cent d'azote, et seulement vingt et un pour cent d'oxygène.",
      "Le mercure est le seul métal liquide à température ambiante.",
      "Le verre est fabriqué surtout à partir de sable, chauffé à très haute température.",
      "Sans air, une plume et un marteau tombent à la même vitesse. Un astronaute l'a montré sur la Lune.",
      "Le zéro absolu, la température la plus basse possible, vaut environ moins deux cent soixante-treize degrés.",
      "L'hydrogène est l'élément le plus abondant de l'Univers."
    ] },
    vie: { e: [
      "On cligne des yeux environ quinze fois par minute, sans même y penser.",
      "Nos empreintes digitales sont uniques : même des vrais jumeaux n'ont pas les mêmes.",
      "Les cheveux et les ongles poussent tout le temps, même pendant qu'on dort.",
      "Le cœur est un muscle, à peu près gros comme notre poing.",
      "Un enfant a vingt dents de lait. Un adulte peut avoir jusqu'à trente-deux dents.",
      "Quand on respire, l'air entre dans nos deux poumons.",
      "Nous avons environ cent mille cheveux sur la tête.",
      "Le crâne est une boîte en os qui protège notre cerveau."
    ], a: [
      "L'os le plus long du corps est le fémur, dans la cuisse. Le plus petit, l'étrier, se trouve dans l'oreille.",
      "La peau est le plus grand organe du corps humain.",
      "Le sang fait le tour complet du corps en environ une minute.",
      "Les globules rouges transportent l'oxygène dans tout le corps.",
      "C'est l'iris qui donne sa couleur à l'œil. La pupille, au centre, est un simple trou qui laisse entrer la lumière.",
      "Le foie est capable de repousser en partie quand on en retire un morceau.",
      "Un adulte a environ cinq litres de sang dans le corps.",
      "Le cœur humain a quatre cavités : deux oreillettes et deux ventricules.",
      "C'est le pancréas qui fabrique l'insuline, qui régule le sucre dans le sang."
    ] },
    histoire: { e: [
      "Les dinosaures ont disparu il y a environ soixante-six millions d'années.",
      "Les grandes pyramides d'Égypte ont plus de quatre mille ans.",
      "Les Gaulois vivaient sur le territoire de la France il y a plus de deux mille ans.",
      "Les hommes préhistoriques ont peint des animaux sur les murs de grottes, comme à Lascaux.",
      "Au Moyen Âge, les châteaux forts étaient souvent entourés de fossés remplis d'eau, les douves.",
      "Le roi Louis Quatorze, qu'on appelait le Roi-Soleil, a fait agrandir le château de Versailles.",
      "Jeanne d'Arc a aidé à libérer la ville d'Orléans, au quinzième siècle.",
      "Les pharaons étaient les rois de l'Égypte ancienne."
    ], a: [
      "La tour Eiffel a été construite pour l'Exposition universelle de mille huit cent quatre-vingt-neuf.",
      "Cléopâtre a vécu plus près de notre époque que de la construction des grandes pyramides.",
      "Napoléon n'était pas si petit : il mesurait environ un mètre soixante-neuf, la taille moyenne de son époque.",
      "Les premiers Jeux olympiques modernes ont eu lieu à Athènes, en mille huit cent quatre-vingt-seize.",
      "Le mot robot vient d'une pièce de théâtre tchèque.",
      "Marie Curie est la première personne à avoir reçu deux prix Nobel, en physique puis en chimie.",
      "Le Titanic a coulé en mille neuf cent douze, lors de son tout premier voyage, après avoir heurté un iceberg.",
      "Contrairement à une idée reçue, la Grande Muraille de Chine n'est pas visible à l'œil nu depuis la Lune.",
      "La Normandie doit son nom aux Vikings, les hommes du Nord, qui s'y sont installés.",
      "Le mur de Berlin est tombé en novembre mille neuf cent quatre-vingt-neuf.",
      "L'écriture est apparue il y a plus de cinq mille ans, en Mésopotamie.",
      "En mille cinq cent trente-neuf, l'ordonnance de Villers-Cotterêts a imposé le français dans les actes officiels du royaume.",
      "Charlemagne a été couronné empereur à Rome, en l'an huit cent.",
      "La guerre de Cent Ans a en réalité duré cent seize ans.",
      "Le tombeau presque intact de Toutânkhamon a été découvert en mille neuf cent vingt-deux.",
      "La cité romaine de Pompéi a été ensevelie par le Vésuve en l'an soixante-dix-neuf.",
      "En France, les femmes ont voté pour la première fois en mille neuf cent quarante-cinq."
    ] },
    geographie: { e: [
      "L'Afrique est le seul continent traversé à la fois par l'équateur et par les deux tropiques.",
      "Les Maldives sont le pays le plus bas du monde : leurs îles dépassent à peine le niveau de la mer.",
      "L'Australie est à la fois un pays et un continent.",
      "On surnomme la France l'Hexagone, à cause de sa forme à six côtés.",
      "L'Antarctique est le continent le plus froid du monde.",
      "Le Sahara est le plus grand désert chaud du monde.",
      "La Corse est une île française de la Méditerranée, surnommée l'île de Beauté.",
      "Le Vatican est le plus petit pays du monde. Il se trouve au cœur de la ville de Rome.",
      "L'Italie a la forme d'une botte."
    ], a: [
      "Le Liechtenstein et l'Ouzbékistan sont les deux seuls pays doublement enclavés : tous leurs voisins sont eux-mêmes privés d'accès à l'océan.",
      "Grâce à ses territoires d'outre-mer, la France est le pays qui s'étend sur le plus grand nombre de fuseaux horaires.",
      "L'Antarctique n'a aucune population permanente : seuls des scientifiques et du personnel s'y relaient dans des stations de recherche.",
      "La Russie s'étend sur onze fuseaux horaires.",
      "Le Sahara est presque aussi grand que l'Europe tout entière.",
      "Le mont Blanc, dans les Alpes, culmine à environ quatre mille huit cents mètres.",
      "Grâce à ses territoires d'outre-mer, la France est le pays qui compte le plus de fuseaux horaires au monde.",
      "La Guyane, en Amérique du Sud, est couverte en grande partie par la forêt amazonienne.",
      "L'Islande est couverte de volcans et de glaciers : on la surnomme la terre de glace et de feu.",
      "Le Canada est le pays qui possède les plus longues côtes du monde.",
      "L'Indonésie compte plus de dix-sept mille îles.",
      "La dune du Pilat, près d'Arcachon, est la plus haute dune d'Europe, avec plus de cent mètres.",
      "Les Andes, qui longent l'ouest de l'Amérique du Sud, forment la plus longue chaîne de montagnes à l'air libre.",
      "La Réunion, dans l'océan Indien, abrite le piton de la Fournaise, l'un des volcans les plus actifs du monde."
    ] },
    insectes: { e: [
      "Les libellules et les demoiselles forment l'ordre des Odonates. Leurs bébés vivent dans l'eau.",
      "Le perce-oreille ne rentre pas dans les oreilles : c'est une vieille légende.",
      "Les mouches et les moustiques n'ont que deux ailes : on les appelle des Diptères.",
      "Les insectes ont six pattes, et leur corps est en trois parties : la tête, le thorax et l'abdomen.",
      "La coccinelle mange les pucerons : c'est l'amie des jardiniers.",
      "Les fourmis vivent en colonies. La reine pond les œufs, et les ouvrières font tout le reste.",
      "La chenille se transforme en papillon à l'abri d'une chrysalide.",
      "Chez les moustiques, seules les femelles piquent.",
      "L'été, dans le sud de la France, ce sont les cigales mâles qui chantent.",
      "Le phasme ressemble à une petite brindille, ce qui le rend presque invisible.",
      "La mante religieuse peut tourner la tête pour regarder derrière elle.",
      "Le bourdon est plus gros et plus poilu que l'abeille."
    ], a: [
      "Les termites sont aujourd'hui classés parmi les Blattoptères : ce sont en quelque sorte des cousins sociaux des blattes.",
      "Les Hémiptères, comme les punaises, les pucerons et les cigales, se nourrissent grâce à un bec piqueur appelé rostre.",
      "Les Mantoptères, les mantes, capturent leurs proies avec leurs pattes avant ravisseuses, repliées comme pour prier.",
      "Les Phasmoptères imitent les brindilles et les feuilles. Chez certaines espèces, les femelles peuvent avoir des petits sans mâle.",
      "Les puces forment l'ordre des Siphonaptères : des insectes sans ailes capables de sauter plus de cent fois leur longueur.",
      "Le bleu du morpho n'est pas un pigment : de minuscules structures sur ses écailles ne renvoient que la lumière bleue.",
      "L'ornithoptère de la reine Alexandra, de Papouasie-Nouvelle-Guinée, est le plus grand papillon du monde. Il est strictement protégé.",
      "La belle-dame migre entre l'Afrique et l'Europe en plusieurs générations successives, sur des milliers de kilomètres.",
      "Les papillons goûtent avec leurs pattes : ils y ont des capteurs de goût.",
      "Une abeille a cinq yeux : deux grands sur les côtés, et trois tout petits sur le dessus de la tête.",
      "En Afrique, certaines termitières dépassent plusieurs mètres de haut, avec un système d'aération naturel.",
      "Le papillon monarque migre sur des milliers de kilomètres, du Canada jusqu'au Mexique.",
      "Les fourmis communiquent surtout grâce à des odeurs, qu'on appelle des phéromones.",
      "On a déjà décrit environ un million d'espèces d'insectes : c'est le groupe d'animaux le plus varié.",
      "La larve de la cigale vit plusieurs années sous terre, avant de sortir à l'air libre pour quelques semaines seulement.",
      "Le ver luisant n'est pas un ver : c'est un petit coléoptère. La femelle brille pour attirer le mâle.",
      "Le ver à soie est la chenille d'un papillon, le bombyx du mûrier. Son cocon est fait d'un seul long fil de soie.",
      "Le bousier, un scarabée, peut s'orienter la nuit grâce à la lumière de la Voie lactée.",
      "Contrairement à la plupart des insectes, les mouches n'ont que deux ailes.",
      "Il y a plus de trois cents millions d'années, des insectes géants proches des libellules avaient des ailes de soixante-dix centimètres d'envergure.",
      "La science qui étudie les insectes s'appelle l'entomologie."
    ] },
    reptiles: { e: [
      "Les serpents n'ont pas de paupières : ils dorment les yeux ouverts.",
      "Le caméléon peut bouger ses deux yeux chacun de son côté.",
      "La tortue ne peut pas sortir de sa carapace : elle fait partie de son squelette.",
      "Pour échapper à un prédateur, le lézard peut abandonner sa queue. Elle repousse ensuite.",
      "La grenouille peut boire à travers sa peau."
    ], a: [
      "Les serpents sentent les odeurs avec leur langue fourchue.",
      "Chez beaucoup de tortues et chez les crocodiles, c'est la température des œufs qui décide si les bébés seront mâles ou femelles.",
      "L'axolotl, une salamandre du Mexique, peut faire repousser ses pattes perdues.",
      "Le dragon de Komodo est le plus grand lézard du monde : il peut atteindre trois mètres de long.",
      "Le crocodile marin est le plus grand reptile vivant : il peut dépasser six mètres.",
      "La tortue d'Hermann est la seule tortue terrestre sauvage de France. On la trouve surtout dans le Var et en Corse.",
      "La tortue luth est la plus grande des tortues marines. Elle se nourrit surtout de méduses."
    ] },
    plantes: { e: [
      "Les plantes fabriquent leur nourriture grâce à la lumière du Soleil.",
      "Le cactus garde de l'eau dans sa tige pour survivre dans le désert.",
      "Quand on souffle sur un pissenlit, ses graines s'envolent avec de petits parachutes.",
      "Les racines boivent l'eau dans la terre pour nourrir toute la plante.",
      "La lavande colore de violet les champs de Provence en été."
    ], a: [
      "Certains bambous poussent de près d'un mètre en une seule journée.",
      "La rafflésie a l'une des plus grandes fleurs du monde : elle peut atteindre près d'un mètre de large, et elle sent la viande pourrie.",
      "La dionée, ou attrape-mouche, est une plante carnivore qui referme ses feuilles sur les insectes.",
      "Les jeunes tournesols suivent le Soleil dans la journée. Une fois en fleur, ils restent tournés vers l'est.",
      "Pour un botaniste, la tomate est un fruit, puisqu'elle contient les graines de la plante.",
      "Les champignons ne sont ni des plantes ni des animaux : ils forment un règne à part."
    ] },
    espace: { e: [
      "La Lune ne brille pas toute seule : elle renvoie la lumière du Soleil.",
      "Le Soleil est une étoile, bien plus grande que la Terre.",
      "Jupiter est la plus grande planète du système solaire.",
      "Saturne a de magnifiques anneaux faits de glace et de poussières.",
      "Il y a huit planètes qui tournent autour du Soleil.",
      "Mars est surnommée la planète rouge, à cause de la poussière rouge qui la recouvre."
    ], a: [
      "Sur Vénus, une journée dure plus longtemps qu'une année.",
      "Sur Mars se dresse le plus haut volcan connu du système solaire, le mont Olympe, plus de deux fois plus haut que l'Everest.",
      "Les traces de pas laissées sur la Lune peuvent y rester très longtemps, car il n'y a ni vent ni pluie.",
      "La Station spatiale internationale fait le tour de la Terre en environ une heure et demie.",
      "Thomas Pesquet est le premier Français à avoir commandé la Station spatiale internationale.",
      "La lumière de Proxima du Centaure, l'étoile la plus proche après le Soleil, met plus de quatre ans à nous parvenir.",
      "Youri Gagarine a été le premier humain à voyager dans l'espace, en mille neuf cent soixante et un.",
      "Neptune est la planète la plus éloignée du Soleil.",
      "Uranus tourne couchée sur le côté.",
      "La Grande Tache rouge de Jupiter est une tempête plus grande que la Terre.",
      "Les fusées européennes Ariane décollent de Kourou, en Guyane."
    ] },
    arts: { e: [
      "La Joconde est exposée au musée du Louvre, à Paris.",
      "Jean de La Fontaine a écrit des fables avec des animaux, comme Le Corbeau et le Renard.",
      "La gamme compte sept notes : do, ré, mi, fa, sol, la, si.",
      "Un piano classique a quatre-vingt-huit touches, blanches et noires.",
      "Une guitare classique a six cordes.",
      "Antoine de Saint-Exupéry, l'auteur du Petit Prince, était aussi aviateur.",
      "Un trio réunit trois musiciens, et un quatuor quatre.",
      "Le violon se joue avec un archet."
    ], a: [
      "Beethoven a composé certaines de ses plus grandes œuvres alors qu'il était devenu presque sourd.",
      "Mozart composait déjà de petits morceaux à l'âge de cinq ans.",
      "Claude Monet a peint de très nombreuses fois les nénuphars de son jardin de Giverny.",
      "L'impressionnisme doit son nom à un tableau de Monet : Impression, soleil levant.",
      "Victor Hugo a écrit Les Misérables et Notre-Dame de Paris.",
      "Le Petit Prince est l'un des livres les plus traduits au monde.",
      "Vincent Van Gogh n'a vendu presque aucun tableau de son vivant.",
      "La statue de la Liberté a été imaginée par le sculpteur français Auguste Bartholdi. Gustave Eiffel en a conçu la structure intérieure.",
      "Charles Perrault a écrit les contes de Cendrillon, du Petit Chaperon rouge et du Chat botté.",
      "Dans Pierre et le Loup, de Prokofiev, chaque personnage est joué par un instrument : l'oiseau par la flûte, le loup par les cors.",
      "Dans Le Carnaval des animaux, Camille Saint-Saëns fait chanter le cygne au violoncelle.",
      "Michel-Ange a peint le plafond de la chapelle Sixtine, au Vatican, en quatre ans environ.",
      "La pyramide de verre du Louvre a été conçue par l'architecte Ieoh Ming Pei, et inaugurée en mille neuf cent quatre-vingt-neuf.",
      "Georges Méliès, magicien devenu cinéaste, a réalisé Le Voyage dans la Lune en mille neuf cent deux."
    ] },
    sports: { e: [
      "Une équipe de football compte onze joueurs sur le terrain.",
      "Les Jeux olympiques d'été ont lieu tous les quatre ans.",
      "Le drapeau olympique compte cinq anneaux entrelacés.",
      "Au judo, on commence avec la ceinture blanche.",
      "Sur le Tour de France, le premier du classement général porte le maillot jaune.",
      "Au rugby, on joue avec un ballon ovale.",
      "Au basket, chaque équipe a cinq joueurs sur le terrain.",
      "Un match de football dure quatre-vingt-dix minutes, sans compter les prolongations.",
      "On pratique le karaté et le judo dans une salle appelée le dojo.",
      "Au karaté, le kata est un enchaînement de mouvements, et le kumite un combat.",
      "Le tennis de table s'appelle aussi ping-pong.",
      "Au curling, on fait glisser de lourdes pierres sur la glace."
    ], a: [
      "Le Tour de France a été créé en mille neuf cent trois.",
      "Un marathon mesure quarante-deux kilomètres et cent quatre-vingt-quinze mètres.",
      "Pierre de Coubertin, un Français, est à l'origine des Jeux olympiques modernes.",
      "Roland-Garros porte le nom d'un aviateur, le premier à traverser la Méditerranée en avion.",
      "Paris a accueilli les Jeux olympiques d'été en mille neuf cent, en mille neuf cent vingt-quatre et en deux mille vingt-quatre.",
      "La pétanque est née à La Ciotat, en Provence, au début du vingtième siècle.",
      "Au basket, un panier marqué derrière la ligne des trois points en vaut trois.",
      "Le judo a été créé au Japon par Jigoro Kano, à la fin du dix-neuvième siècle.",
      "Le basket a été inventé aux États-Unis par James Naismith, en mille huit cent quatre-vingt-onze.",
      "Le volley-ball a été inventé aux États-Unis, en mille huit cent quatre-vingt-quinze.",
      "Le Vendée Globe est une course de voiliers en solitaire, autour du monde, sans escale et sans assistance.",
      "Le karaté moderne est né sur l'île d'Okinawa, au Japon.",
      "Au judo, un ippon est un point parfait qui met fin au combat.",
      "Le taekwondo vient de Corée.",
      "L'escrime se pratique avec trois armes : le fleuret, l'épée et le sabre.",
      "Les premiers Jeux olympiques d'hiver ont eu lieu à Chamonix, en mille neuf cent vingt-quatre.",
      "Le décathlon compte dix épreuves, et l'heptathlon sept.",
      "Un bassin olympique mesure cinquante mètres de long.",
      "Le biathlon associe le ski de fond et le tir à la carabine.",
      "Au Tour de France, le meilleur grimpeur porte un maillot blanc à pois rouges.",
      "Les Vingt-Quatre Heures du Mans sont une course d'endurance où les pilotes se relaient jour et nuit."
    ] },
    cuisine: { e: [
      "Le chocolat est fabriqué à partir des fèves du cacaoyer.",
      "Les abeilles fabriquent le miel à partir du nectar des fleurs.",
      "Le pain est fait avec de la farine, de l'eau, du sel et de la levure.",
      "Autrefois, les carottes étaient souvent violettes ou jaunes. Les carottes orange sont venues plus tard.",
      "Le cidre est fabriqué avec des pommes.",
      "La pizza nous vient d'Italie, et plus précisément de Naples."
    ], a: [
      "La pomme de terre vient des Andes, en Amérique du Sud. Parmentier en a fait la promotion en France au dix-huitième siècle.",
      "Le roquefort est fabriqué avec du lait de brebis, et affiné dans des caves naturelles.",
      "La tomate est arrivée d'Amérique en Europe au seizième siècle.",
      "Le sel de Guérande est récolté à la main dans des marais salants, en Loire-Atlantique.",
      "La vanille Bourbon tient son nom de l'île Bourbon, l'ancien nom de La Réunion.",
      "En France, le sucre vient surtout de la betterave sucrière. Ailleurs, il vient souvent de la canne à sucre.",
      "Le caviar, ce sont des œufs d'esturgeon.",
      "La moutarde de Dijon est une recette, pas une origine protégée : on peut la fabriquer ailleurs qu'à Dijon."
    ] },
    inventions: { e: [
      "Les frères Montgolfier ont fait voler les premières montgolfières, en France.",
      "Louis Braille, devenu aveugle enfant, a inventé une écriture qu'on lit avec le bout des doigts.",
      "La roue a été inventée il y a plus de cinq mille ans.",
      "Les frères Lumière, à Lyon, ont inventé le cinématographe."
    ], a: [
      "Gutenberg a mis au point l'imprimerie à caractères mobiles en Europe, vers mille quatre cent cinquante.",
      "Louis Pasteur a mis au point le vaccin contre la rage en mille huit cent quatre-vingt-cinq.",
      "La première séance de cinéma payante des frères Lumière a eu lieu à Paris, en décembre mille huit cent quatre-vingt-quinze.",
      "Le stéthoscope a été inventé par un médecin français, René Laennec, en mille huit cent seize.",
      "Nicéphore Niépce, un Français, a réalisé la plus ancienne photographie connue, vers mille huit cent vingt-sept.",
      "Le velcro a été inventé par un ingénieur suisse, inspiré par les boules de bardane accrochées aux poils de son chien.",
      "Le Minitel, lancé en France au début des années quatre-vingt, permettait déjà de consulter des services en ligne.",
      "Galilée a été l'un des premiers à observer le ciel avec une lunette. Il a découvert quatre lunes autour de Jupiter."
    ] },
    felins: { e: [
      "Le chat des sables a des poils sous les pattes pour marcher sur le sable brûlant du désert.",
      "Le caracal peut sauter très haut pour attraper un oiseau qui s'envole.",
      "Le tigre est le plus grand de tous les félins.",
      "Contrairement à la plupart des chats, le tigre aime l'eau et nage très bien.",
      "Chaque tigre a des rayures uniques, et elles sont même dessinées sur sa peau.",
      "Le lion est le félin le plus sociable : il vit en groupe, avec plusieurs lionnes et leurs petits.",
      "Chez les lions, ce sont surtout les lionnes qui chassent.",
      "Le rugissement du lion peut s'entendre à plusieurs kilomètres."
    ], a: [
      "Le margay, petit félin d'Amérique, a des chevilles qui pivotent : il peut descendre des arbres la tête la première et se suspendre par une patte.",
      "Le chat de Pallas, ou manul, vit dans les steppes froides d'Asie centrale. Sa fourrure est très épaisse, et ses pupilles restent rondes.",
      "La panthère nébuleuse d'Asie du Sud-Est a, par rapport à sa taille, les plus longues canines de tous les félins actuels.",
      "Le lynx ibérique, avec moins d'une centaine d'individus au début des années deux mille, a été sauvé par l'élevage, les réintroductions et la protection des lapins.",
      "Le chat pêcheur d'Asie du Sud nage très bien et plonge la tête dans l'eau pour attraper des poissons.",
      "Le jaguarondi, au corps allongé et au pelage uni, ressemble davantage à une belette qu'à un chat. Il chasse surtout le jour.",
      "Par rapport à sa taille, le jaguar a la morsure la plus puissante des félins : il peut percer la carapace d'une tortue.",
      "Le léopard hisse souvent ses proies dans les arbres, pour que les lions et les hyènes ne les lui volent pas.",
      "La panthère noire n'est pas une espèce à part : c'est un léopard ou un jaguar au pelage très foncé. Ses taches restent visibles à la lumière.",
      "Le puma, aussi appelé couguar, vit du Canada jusqu'au sud de l'Amérique du Sud.",
      "Le puma ne sait pas rugir : il miaule, siffle et pousse des cris perçants.",
      "Le lynx a des touffes de poils au bout des oreilles, et de grosses pattes qui l'empêchent de s'enfoncer dans la neige.",
      "Le lynx boréal est le plus grand félin sauvage d'Europe. On en trouve en France, notamment dans le Jura.",
      "Le guépard ne peut pas rentrer complètement ses griffes : elles l'aident à accrocher le sol quand il court.",
      "Le guépard ne rugit pas : il ronronne et pousse de petits cris qui ressemblent à ceux d'un oiseau.",
      "Le chat domestique descend du chat sauvage d'Afrique, apprivoisé il y a environ dix mille ans au Proche-Orient.",
      "Le léopard des neiges s'enroule dans sa très longue queue, comme dans une écharpe, pour se protéger du froid."
    ] },
    savane: { e: [
      "Le zèbre, la girafe, l'éléphant et le lion vivent dans la savane africaine.",
      "Dans la savane, il y a une saison des pluies et une saison sèche.",
      "Le baobab est un arbre géant de la savane qui stocke de l'eau dans son tronc.",
      "L'hippopotame passe ses journées dans l'eau pour se protéger du soleil.",
      "L'autruche ne vole pas, mais elle court très vite dans la savane."
    ], a: [
      "Chaque année, plus d'un million de gnous migrent entre le Serengeti, en Tanzanie, et le Masaï Mara, au Kenya.",
      "L'hippopotame est considéré comme l'un des animaux les plus dangereux d'Afrique pour l'être humain.",
      "La hyène tachetée n'est pas seulement charognarde : elle chasse elle-même une grande partie de ses proies.",
      "L'éléphant d'Afrique a de plus grandes oreilles que l'éléphant d'Asie. Il les agite pour se rafraîchir.",
      "La corne du rhinocéros est faite de kératine, la même matière que nos ongles.",
      "Pour brouter l'herbe rase, le phacochère se met à genoux sur ses pattes avant.",
      "Le serval, un félin de la savane, a de très longues pattes et de grandes oreilles pour repérer les rongeurs dans les hautes herbes.",
      "L'autruche peut courir à environ soixante-dix kilomètres heure."
    ] },
    singes: { e: [
      "L'orang-outan vit dans les arbres des forêts de Bornéo et de Sumatra.",
      "Le ouistiti est un tout petit singe d'Amérique du Sud.",
      "Les chimpanzés utilisent des bâtons pour attraper des termites.",
      "Le gibbon se déplace en se balançant de branche en branche avec ses longs bras.",
      "Les singes s'épouillent entre eux : c'est une façon de prendre soin les uns des autres et de rester amis.",
      "Le gorille est le plus grand de tous les singes."
    ], a: [
      "Le mot orang-outan vient du malais, et signifie homme de la forêt.",
      "Le bonobo ne vit qu'en République démocratique du Congo, au sud du fleuve Congo.",
      "Chez les bonobos, ce sont plutôt les femelles qui dominent le groupe.",
      "Les gibbons chantent en duo, le mâle et la femelle, pour marquer leur territoire.",
      "Le babouin vit en grandes troupes, dans les savanes et les montagnes d'Afrique.",
      "Le ouistiti pygmée est l'un des plus petits singes du monde : il pèse une centaine de grammes.",
      "Le singe hurleur d'Amérique du Sud pousse des cris qu'on peut entendre à plusieurs kilomètres.",
      "Certains singes d'Amérique, comme l'atèle, peuvent s'accrocher aux branches avec leur queue.",
      "Le macaque japonais se baigne dans des sources d'eau chaude pendant l'hiver.",
      "Le mandrill, au visage rouge et bleu, est le plus grand des singes à queue.",
      "L'orang-outan est le plus grand mammifère qui vit presque toujours dans les arbres.",
      "Les grands singes, gorilles, chimpanzés, bonobos et orangs-outans, n'ont pas de queue."
    ] },
    jungle: { e: [
      "La forêt tropicale est chaude et humide, et il y pleut très souvent.",
      "Le paresseux vit dans la forêt tropicale d'Amérique, et il bouge très lentement.",
      "Les grenouilles aux couleurs vives de la jungle préviennent ainsi leurs ennemis qu'elles sont toxiques.",
      "Le toucan attrape les fruits au bout des branches avec son grand bec.",
      "Le jaguar est le plus grand félin d'Amérique."
    ], a: [
      "Les forêts tropicales abritent plus de la moitié des espèces animales et végétales terrestres.",
      "L'anaconda vert est le serpent le plus lourd du monde. Le plus long, c'est le python réticulé.",
      "Le paresseux, si lent dans les arbres, est un étonnant nageur.",
      "Le capybara, le plus gros rongeur du monde, vit près des rivières d'Amérique du Sud.",
      "Les fourmis coupe-feuilles cultivent des champignons dans leur nid, avec les feuilles qu'elles découpent.",
      "On appelle canopée l'étage le plus haut de la forêt tropicale. Une grande partie des animaux de la jungle y vit.",
      "Le cacao, le caoutchouc et la vanille viennent de plantes des forêts tropicales."
    ] },
    physique: { e: [
      "Tout ce qui nous entoure est fait de minuscules grains invisibles : les atomes.",
      "La glace flotte sur l'eau, car elle est plus légère que l'eau liquide.",
      "Un arc-en-ciel se forme toujours du côté opposé au Soleil.",
      "Le métal conduit l'électricité, mais pas le bois ni le plastique.",
      "En mélangeant du bleu et du jaune, on obtient du vert.",
      "C'est la gravité qui nous fait tomber vers le sol.",
      "L'eau existe sous trois états : solide, liquide et gazeux."
    ], a: [
      "L'eau est faite d'hydrogène et d'oxygène : deux atomes d'hydrogène pour un atome d'oxygène.",
      "Mendeleïev a rangé les éléments chimiques dans un tableau, en laissant des cases vides pour des éléments encore inconnus.",
      "Le diamant est le matériau naturel le plus dur.",
      "L'eau de mer gèle vers moins deux degrés, à cause du sel qu'elle contient.",
      "Le son ne se propage pas dans le vide : dans l'espace, une explosion serait silencieuse.",
      "L'or ne rouille jamais : c'est pour ça que les bijoux en or restent brillants pendant des siècles.",
      "Avec un prisme, Isaac Newton a montré que la lumière blanche est un mélange de toutes les couleurs.",
      "L'hélium est plus léger que l'air : c'est pour ça qu'il fait monter les ballons.",
      "Dans l'air, le son parcourt environ trois cent quarante mètres par seconde.",
      "L'unité de force s'appelle le newton, en hommage à Isaac Newton.",
      "Le ciel est bleu parce que l'air diffuse surtout la lumière bleue du Soleil. Ce n'est pas le reflet de la mer.",
      "Un bateau en acier flotte grâce à la poussée d'Archimède : sa forme lui fait déplacer beaucoup d'eau.",
      "Passer directement de l'état solide à l'état gazeux s'appelle la sublimation.",
      "Un liquide dont le pH est inférieur à sept est acide ; au-dessus de sept, il est basique.",
      "Le vinaigre et le bicarbonate produisent du gaz carbonique : c'est ce qui fait les bulles.",
      "Autour du noyau d'un atome tournent de minuscules particules : les électrons."
    ] },
    svt: { e: [
      "La Terre est faite de plusieurs couches : la croûte, le manteau et le noyau.",
      "Les volcans crachent de la lave, une roche fondue venue des profondeurs.",
      "Les fossiles sont des traces d'êtres vivants très anciens conservées dans la pierre.",
      "Une graine contient une toute petite plante, prête à germer.",
      "Un tremblement de terre s'appelle aussi un séisme."
    ], a: [
      "L'ADN est une très longue molécule qui contient les instructions de fabrication de chaque être vivant.",
      "Les continents bougent de quelques centimètres par an : c'est la tectonique des plaques.",
      "Le noyau de la Terre est presque aussi chaud que la surface du Soleil.",
      "Notre corps compte des dizaines de milliers de milliards de cellules.",
      "Charles Darwin a expliqué l'évolution des espèces par la sélection naturelle.",
      "Un vaccin apprend à notre système immunitaire à reconnaître un microbe, sans nous rendre malades.",
      "Les virus sont en général bien plus petits que les bactéries.",
      "L'Himalaya grandit encore de quelques millimètres chaque année, car l'Inde continue de pousser contre l'Asie.",
      "Dans les cellules des plantes, ce sont les chloroplastes qui réalisent la photosynthèse, grâce à la chlorophylle.",
      "Le basalte est une roche sombre qui vient de la lave refroidie.",
      "Les falaises d'Étretat sont en craie, faite de minuscules coquilles accumulées au fond d'une ancienne mer."
    ] },
    technologie: { e: [
      "Un robot est une machine qui peut faire des tâches toute seule, grâce à un programme.",
      "Les premiers vélos n'avaient pas de pédales : on avançait en poussant avec les pieds.",
      "Les éoliennes transforment la force du vent en électricité.",
      "Les panneaux solaires transforment la lumière du Soleil en électricité."
    ], a: [
      "Les premiers ordinateurs électroniques étaient si grands qu'ils remplissaient une pièce entière.",
      "En deux mille sept, un TGV a battu le record du monde de vitesse sur rails, à plus de cinq cent soixante-quatorze kilomètres heure.",
      "Le Web a été inventé au CERN, près de Genève, par Tim Berners-Lee, à la fin des années quatre-vingt.",
      "Le GPS fonctionne grâce à des dizaines de satellites qui tournent autour de la Terre.",
      "Le Concorde, un avion supersonique franco-britannique, reliait Paris à New York en environ trois heures et demie.",
      "Le langage binaire des ordinateurs n'utilise que deux chiffres : zéro et un.",
      "Le premier téléphone portable a été présenté en mille neuf cent soixante-treize. Il pesait plus d'un kilo."
    ] },
    decouvertes: { e: [
      "Christophe Colomb a traversé l'Atlantique en mille quatre cent quatre-vingt-douze, et il a atteint les Amériques.",
      "Marie Curie a découvert deux éléments avec son mari Pierre : le polonium et le radium.",
      "Louis Pasteur a montré que de minuscules microbes peuvent nous rendre malades.",
      "Neil Armstrong a été le premier homme à marcher sur la Lune."
    ], a: [
      "Alexander Fleming a découvert la pénicilline, le premier antibiotique, en mille neuf cent vingt-huit, presque par hasard.",
      "Le polonium, découvert par Marie et Pierre Curie, doit son nom à la Pologne, le pays natal de Marie.",
      "Magellan a lancé la première expédition à faire le tour du monde, mais il est mort en chemin, aux Philippines.",
      "Vasco de Gama a été le premier Européen à rejoindre l'Inde par la mer, en contournant l'Afrique.",
      "Copernic a proposé que la Terre tourne autour du Soleil, et non l'inverse.",
      "Albert Einstein a reçu le prix Nobel de physique pour ses travaux sur l'effet photoélectrique, et non pour la relativité.",
      "Edward Jenner a mis au point le premier vaccin, contre la variole, à la fin du dix-huitième siècle.",
      "Roald Amundsen a été le premier à atteindre le pôle Sud, en mille neuf cent onze.",
      "Le commandant Cousteau a mis au point, avec l'ingénieur Émile Gagnan, le scaphandre autonome moderne.",
      "Alessandro Volta a inventé la pile électrique en mille huit cent. Le volt porte son nom.",
      "À dix-neuf ans, Blaise Pascal a inventé une machine à calculer, la Pascaline.",
      "Alfred Nobel, l'inventeur de la dynamite, a légué sa fortune pour créer les prix Nobel."
    ] },
    pays: { e: [
      "Saint-Marin, enclavé en Italie, se présente comme la plus ancienne république du monde encore existante.",
      "Tuvalu, un petit pays du Pacifique, gagne de l'argent en louant son extension internet en point tv.",
      "Le Canada a deux langues officielles : l'anglais et le français.",
      "La Grande Muraille se trouve en Chine.",
      "La Suisse est célèbre pour ses montagnes, son chocolat et ses montres.",
      "Au Japon, on mange souvent avec des baguettes.",
      "Le drapeau du Japon est blanc, avec un rond rouge qui représente le Soleil."
    ], a: [
      "Nauru, plus petite république du monde, s'est enrichie grâce au phosphate, puis a vu l'intérieur de son île dévasté par l'exploitation minière.",
      "L'atoll de Bikini, dans les îles Marshall, a servi aux essais nucléaires américains à partir de mille neuf cent quarante-six. Le maillot de bain deux-pièces a été baptisé de son nom quelques jours plus tard.",
      "Saint-Christophe-et-Niévès, formé de deux îles des Petites Antilles, est le plus petit État souverain des Amériques.",
      "La Suisse a quatre langues nationales : l'allemand, le français, l'italien et le romanche.",
      "Le Kazakhstan est le plus grand pays du monde sans accès à la mer.",
      "Le Chili est un pays très long et très étroit : plus de quatre mille kilomètres du nord au sud.",
      "Le drapeau du Népal n'est pas rectangulaire : il est formé de deux triangles superposés.",
      "Le Groenland est la plus grande île du monde. Il fait partie du royaume du Danemark.",
      "Les lémuriens ne vivent naturellement qu'à Madagascar.",
      "Le Japon compte des milliers d'îles, mais quatre grandes îles principales.",
      "Istanbul, en Turquie, est à cheval sur deux continents : l'Europe et l'Asie.",
      "Le désert d'Atacama, au Chili, est le désert non polaire le plus sec du monde.",
      "Le Kilimandjaro, en Tanzanie, est le point culminant de l'Afrique.",
      "Le drapeau européen compte douze étoiles, quel que soit le nombre de pays membres.",
      "Le Tigre et l'Euphrate traversent l'Irak.",
      "Le Yangzi, en Chine, est le plus long fleuve d'Asie.",
      "Yamoussoukro est la capitale de la Côte d'Ivoire, et Abidjan sa plus grande ville."
    ] },
    familles: { e: [
      "Le loup, le renard et le chien font partie de la même famille : les canidés.",
      "Le lion, le tigre et le chat de la maison sont tous des félins.",
      "Le panda géant est un ours.",
      "La chauve-souris est un mammifère, pas un oiseau : elle allaite ses petits.",
      "Le manchot est un oiseau, même s'il ne vole pas.",
      "L'hyène ressemble à un chien, mais elle n'est pas de la même famille.",
      "Le requin-baleine n'est pas une baleine : c'est un poisson."
    ], a: [
      "Chez les vertébrés, on distingue cinq grands groupes : mammifères, oiseaux, reptiles, amphibiens et poissons.",
      "L'aigle et le faucon sont des rapaces de jour, mais pas de la même famille : l'aigle est un accipitridé, le faucon un falconidé.",
      "Les ours forment la famille des ursidés : l'ours brun, l'ours polaire, le panda géant et plusieurs autres.",
      "Les chauves-souris forment le groupe des chiroptères, ce qui veut dire : mains en forme d'ailes.",
      "L'aile d'une chauve-souris est une fine peau tendue entre de très longs doigts.",
      "Le coyote et le chacal sont des canidés, cousins du loup et du chien.",
      "Le koala, le wombat et l'opossum sont des marsupiaux. L'opossum, lui, vit en Amérique.",
      "Le lapin n'est pas un rongeur : c'est un lagomorphe, comme le lièvre.",
      "Les rongeurs, comme le castor ou l'écureuil, ont des incisives qui poussent toute leur vie.",
      "Les crustacés, les insectes et les araignées sont des arthropodes : leur squelette est à l'extérieur.",
      "Les méduses et les coraux sont des cnidaires. Les étoiles de mer et les oursins sont des échinodermes.",
      "La pieuvre, la seiche et le calmar sont des céphalopodes. Ils font partie des mollusques, comme l'escargot.",
      "Les cétacés à fanons s'appellent les mysticètes, et les cétacés à dents les odontocètes.",
      "Le cachalot est le plus grand des cétacés à dents.",
      "Le lamantin et le dugong sont des siréniens. Leurs plus proches cousins terrestres sont les éléphants.",
      "L'otarie a de petites oreilles visibles ; le phoque, non.",
      "Les requins et les raies ont un squelette en cartilage. Le thon et la sardine ont des arêtes : ce sont des poissons osseux."
    ] },
    prehistoire: { e: [
      "Les dinosaures ont vécu sur Terre pendant plus de cent soixante millions d'années.",
      "Le tricératops avait trois cornes et une grande collerette autour du cou.",
      "Le mammouth laineux était couvert de longs poils pour résister au froid.",
      "Les oiseaux sont les descendants des dinosaures.",
      "Le diplodocus avait un cou et une queue immenses, et il mangeait des plantes."
    ], a: [
      "Le ptéranodon volait, mais ce n'était pas un dinosaure : c'était un ptérosaure.",
      "Le mosasaure était un grand reptile marin, et non un dinosaure.",
      "Les derniers mammouths ont vécu sur l'île Wrangel, dans l'Arctique, il y a environ quatre mille ans : à l'époque des pyramides d'Égypte.",
      "Le tyrannosaure a vécu plus près de notre époque que de celle du stégosaure.",
      "Le premier dinosaure à recevoir un nom scientifique est le mégalosaure, en Angleterre, en mille huit cent vingt-quatre.",
      "Notre espèce, Homo sapiens, est apparue en Afrique il y a environ trois cent mille ans.",
      "L'homme de Néandertal a vécu en Europe pendant des centaines de milliers d'années, et il a côtoyé notre espèce."
    ] },
    habitats: { e: [
      "Le fennec, petit renard du désert, a d'immenses oreilles qui l'aident à se rafraîchir.",
      "Le bouquetin grimpe sur des falaises très raides, dans les Alpes.",
      "L'ours polaire vit en Arctique, et le manchot empereur en Antarctique.",
      "Le héron reste immobile au bord de l'eau pour pêcher."
    ], a: [
      "La toundra est une plaine froide sans arbres, autour de l'Arctique. En profondeur, son sol reste gelé toute l'année.",
      "La taïga est une immense forêt de conifères qui s'étend au nord de la Russie, de l'Europe et du Canada.",
      "Dans une chaîne alimentaire, l'herbe nourrit le zèbre, et le zèbre nourrit le lion.",
      "Le manchot empereur supporte des froids de moins quarante degrés, serré contre ses congénères.",
      "Le chamois et le bouquetin vivent en montagne. Le chamois a de petites cornes crochues.",
      "La Camargue accueille des flamants roses toute l'année.",
      "Les marais et les étangs font partie des milieux les plus riches en espèces."
    ] },
    maths: { e: [
      "Un triangle a trois côtés, un carré en a quatre, et un hexagone six.",
      "La moitié de dix, c'est cinq.",
      "Une heure compte soixante minutes, et une minute soixante secondes.",
      "Un dé à jouer est un cube : il a six faces, toutes carrées."
    ], a: [
      "La somme des angles d'un triangle fait toujours cent quatre-vingts degrés.",
      "Le nombre pi vaut environ trois virgule quatorze : c'est le rapport entre le tour d'un cercle et son diamètre.",
      "Deux est le seul nombre premier pair.",
      "Les alvéoles des abeilles sont des hexagones : c'est la forme qui demande le moins de cire pour ranger le plus de miel.",
      "Cinquante pour cent, c'est la moitié ; vingt-cinq pour cent, c'est un quart."
    ] },
    francais: { e: [
      "Bijou, caillou, chou, genou, hibou, joujou et pou prennent un x au pluriel.",
      "Le petit du lapin s'appelle le lapereau, et celui du lièvre le levraut.",
      "Quand on a une faim de loup, on a très, très faim."
    ], a: [
      "Le mot hippopotame vient du grec, et signifie cheval du fleuve.",
      "Bal, carnaval, chacal, festival et récital font leur pluriel en s, et non en aux.",
      "Poser un lapin, c'est ne pas venir à un rendez-vous.",
      "Faire le pied de grue, c'est attendre longtemps debout.",
      "Le mot alphabet vient des deux premières lettres grecques : alpha et bêta.",
      "Le mot dinosaure vient du grec et signifie terrible lézard.",
      "Donner sa langue au chat, c'est renoncer à trouver la réponse."
    ] },
    informatique: { e: [
      "Le processeur est le cerveau de l'ordinateur : c'est lui qui fait les calculs.",
      "Mario, le célèbre plombier des jeux vidéo, est apparu au début des années quatre-vingt.",
      "Un moteur de recherche aide à trouver des pages sur Internet."
    ], a: [
      "La mémoire vive, ou RAM, s'efface quand on éteint l'ordinateur. Les fichiers, eux, restent sur le disque de stockage.",
      "Un octet est composé de huit bits.",
      "Au dix-neuvième siècle, Ada Lovelace a écrit ce qu'on considère comme l'un des premiers programmes informatiques.",
      "Alan Turing, un mathématicien britannique, est l'un des pères de l'informatique.",
      "Le jeu Tetris a été inventé en Union soviétique, en mille neuf cent quatre-vingt-quatre.",
      "La mascotte du système Linux est un manchot nommé Tux.",
      "Steve Jobs a cofondé Apple en mille neuf cent soixante-seize, avec Steve Wozniak.",
      "Google a été fondé par deux étudiants, Larry Page et Sergey Brin, en mille neuf cent quatre-vingt-dix-huit."
    ] },
    mythologie: { e: [
      "Dans la mythologie grecque, Zeus est le roi des dieux, et il lance la foudre.",
      "Pégase est un cheval ailé de la mythologie grecque.",
      "Le Minotaure, mi-homme mi-taureau, vivait dans un labyrinthe."
    ], a: [
      "Les Romains appelaient Zeus Jupiter, et Poséidon Neptune. Des planètes portent ces noms romains.",
      "Héraclès, que les Romains appelaient Hercule, a dû accomplir douze travaux.",
      "Ulysse a mis dix ans à rentrer chez lui après la guerre de Troie : c'est le récit de l'Odyssée.",
      "Dans la mythologie nordique, Thor est le dieu du tonnerre, armé d'un marteau.",
      "Le dieu égyptien Anubis a une tête de chacal, et il veille sur les morts.",
      "Le jeudi doit son nom au dieu Jupiter, et le mercredi au dieu Mercure."
    ] },
    musique: { e: [
      "La Marseillaise est l'hymne national de la France.",
      "Un orchestre réunit des cordes, des bois, des cuivres et des percussions.",
      "Le tambour, la batterie et le xylophone sont des percussions.",
      "L'orgue est un instrument à clavier, avec des tuyaux dans lesquels passe de l'air."
    ], a: [
      "Jean-Sébastien Bach a composé plus de mille œuvres, dont beaucoup pour l'orgue.",
      "Frédéric Chopin, né en Pologne, a passé une grande partie de sa vie à Paris, et il a écrit surtout pour le piano.",
      "Beethoven a composé neuf symphonies. La dernière se termine par l'Ode à la joie, devenue l'hymne de l'Europe.",
      "Le Boléro de Maurice Ravel répète la même mélodie en montant peu à peu en puissance.",
      "Édith Piaf, surnommée la Môme, a chanté La Vie en rose et Non, je ne regrette rien.",
      "La Marseillaise a été écrite par Rouget de Lisle, à Strasbourg, en mille sept cent quatre-vingt-douze.",
      "Le jazz est né au début du vingtième siècle, à La Nouvelle-Orléans.",
      "Le reggae vient de la Jamaïque, et Bob Marley en est le chanteur le plus célèbre.",
      "Une portée de musique compte cinq lignes.",
      "Mozart a composé plus de six cents œuvres, alors qu'il est mort à trente-cinq ans."
    ] },
    peinture: { e: [
      "Léonard de Vinci était peintre, mais aussi inventeur : il a dessiné des machines volantes.",
      "Van Gogh a peint de célèbres bouquets de tournesols.",
      "Le peintre mélange ses couleurs sur une palette.",
      "En mélangeant du rouge et du jaune, on obtient de l'orange."
    ], a: [
      "Léonard de Vinci a passé les dernières années de sa vie en France, à Amboise.",
      "Pablo Picasso et Georges Braque ont inventé le cubisme.",
      "Edvard Munch, un peintre norvégien, a peint Le Cri.",
      "La Jeune Fille à la perle a été peinte par le Néerlandais Johannes Vermeer.",
      "Edgar Degas a peint et sculpté de nombreuses danseuses de ballet.",
      "Paul Cézanne a peint des dizaines de fois la montagne Sainte-Victoire, près d'Aix-en-Provence.",
      "Paul Gauguin a quitté la France pour peindre à Tahiti.",
      "La Vénus de Milo, statue grecque de l'Antiquité, est exposée au musée du Louvre.",
      "Le David de Michel-Ange, à Florence, mesure plus de cinq mètres de haut."
    ] },
    litterature: { e: [
      "Jean de La Fontaine a écrit la fable Le Lièvre et la Tortue.",
      "Tintin part à l'aventure avec son chien Milou. Il a été créé par le Belge Hergé.",
      "Astérix boit la potion magique préparée par le druide Panoramix.",
      "Dans Le Livre de la jungle, Mowgli est élevé par des loups."
    ], a: [
      "Le vrai nom de Molière était Jean-Baptiste Poquelin.",
      "Voltaire s'appelait en réalité François-Marie Arouet.",
      "Les Trois Mousquetaires, d'Alexandre Dumas, sont en fait quatre, avec d'Artagnan.",
      "Émile Zola a raconté la vie des mineurs du Nord dans Germinal.",
      "William Shakespeare a écrit Roméo et Juliette, une histoire qui se déroule à Vérone.",
      "Jules Verne a imaginé des voyages sous la mer et vers la Lune bien avant qu'ils soient possibles.",
      "Jean de La Fontaine s'est souvent inspiré d'Ésope, un fabuliste grec de l'Antiquité.",
      "Arsène Lupin, le gentleman cambrioleur, a été créé par Maurice Leblanc.",
      "Lewis Carroll a écrit Alice au pays des merveilles."
    ] },
    cinema: { e: [
      "Mickey Mouse a été créé par Walt Disney et le dessinateur Ub Iwerks.",
      "Dans Le Roi lion, le lionceau Simba doit devenir roi.",
      "Dans Le Monde de Nemo, Nemo est un poisson-clown."
    ], a: [
      "Toy Story, sorti en mille neuf cent quatre-vingt-quinze, est le premier long métrage entièrement en images de synthèse.",
      "Charlie Chaplin a créé Charlot, un vagabond au chapeau melon et à la canne.",
      "Louis de Funès a joué le gendarme de Saint-Tropez dans une série de films comiques.",
      "Les premiers films étaient muets : un pianiste jouait souvent dans la salle pendant la projection.",
      "Steven Spielberg a réalisé Les Dents de la mer, E.T. et Jurassic Park."
    ] },
    jeuxvideo: { e: [
      "Mario a un frère, Luigi, habillé en vert.",
      "Dans Minecraft, on construit tout un monde avec des cubes.",
      "Pikachu est un Pokémon de type Électrik.",
      "Sonic est un hérisson bleu qui court très vite."
    ], a: [
      "Pong, sorti en mille neuf cent soixante-douze, imitait une partie de tennis de table.",
      "La toute première génération de Pokémon en comptait cent cinquante et un.",
      "La Game Boy de Nintendo, sortie en mille neuf cent quatre-vingt-neuf, était vendue avec Tetris dans de nombreux pays.",
      "Dans The Legend of Zelda, le héros s'appelle Link. Zelda, c'est la princesse.",
      "Minecraft est l'un des jeux vidéo les plus vendus de tous les temps.",
      "La console PlayStation est fabriquée par Sony, et la Xbox par Microsoft."
    ] }
  };
  /* Quiz : la première réponse est la bonne (l'ordre est mélangé à l'affichage). k = adapté aux enfants. */
  var QUIZ = [
    { q: "Quel fruit tropical, couvert d'épines, est si odorant qu'il est interdit dans le métro de Singapour ?", o: ["Le durian", "Le litchi", "La carambole"], x: "Le durian dégage une odeur très puissante, que certains comparent à du fromage ou à de l'oignon. Sa chair est pourtant crémeuse et sucrée : en Asie du Sud-Est, on le surnomme le roi des fruits.", n: 3 },
    { q: "Quel fruit d'Asie du Sud-Est, à l'écorce violette épaisse et à la chair blanche en quartiers, est surnommé la reine des fruits ?", o: ["Le mangoustan", "Le durian", "Le fruit du dragon"], x: "Le mangoustan forme un couple avec le durian : l'un est appelé la reine, l'autre le roi des fruits. Sous son écorce épaisse se cachent des quartiers blancs, doux et acidulés.", d: 3, n: 6 },
    { q: "Quel fruit, cousin du litchi, est couvert de longs poils souples ?", o: ["Le ramboutan", "Le kiwano", "Le kaki"], x: "Son nom vient du malais rambut, qui veut dire cheveux. Sous cette peau chevelue, on trouve une chair blanche et translucide, très proche de celle du litchi.", n: 4 },
    { q: "Sur quelle plante pousse le fruit du dragon, aussi appelé pitaya ?", o: ["Sur un cactus grimpant", "Sur un palmier", "Sur un pommier"], x: "Le fruit du dragon pousse sur des cactus grimpants originaires d'Amérique. Leurs grandes fleurs blanches ne s'ouvrent que la nuit. Sa chair, blanche ou rose, est parsemée de petites graines noires.", n: 4 },
    { q: "Quel fruit donne des tranches en forme d'étoile quand on le coupe ?", o: ["La carambole", "Le kaki", "La goyave"], x: "La carambole a cinq côtes bien marquées : coupée en rondelles, elle forme des étoiles à cinq branches. On s'en sert souvent pour décorer les desserts.", k: 1, n: 2 },
    { q: "Quel fruit orange, cultivé en Chine et au Japon, rend la bouche râpeuse s'il n'est pas assez mûr ?", o: ["Le kaki", "L'abricot", "La mangue"], x: "Beaucoup de variétés de kaki contiennent des tanins qui assèchent la bouche. Il faut attendre qu'ils soient très mous, presque en gelée, pour les savourer. D'autres variétés se mangent fermes.", n: 4 },
    { q: "Quel est le plus gros fruit qui pousse sur un arbre ?", o: ["Le fruit du jacquier", "La noix de coco", "La pastèque"], x: "Le fruit du jacquier peut peser plusieurs dizaines de kilos. Il pousse directement sur le tronc et les grosses branches. La pastèque, elle, pousse sur une plante rampante, pas sur un arbre.", d: 3, n: 5 },
    { q: "Botaniquement, qu'est-ce qu'une figue ?", o: ["Une fleur refermée sur elle-même", "Une grosse graine", "Une racine sucrée"], x: "La figue est une enveloppe charnue qui contient, à l'intérieur, des centaines de minuscules fleurs. Chez les figuiers sauvages, une toute petite guêpe entre par un trou au sommet pour les polliniser.", d: 3, n: 5 },
    { q: "Quel petit fruit violet d'Amazonie pousse en grappes sur un palmier ?", o: ["L'açaï", "Le cassis", "La myrtille"], x: "L'açaï pousse sur un palmier des forêts inondées d'Amazonie. Au Brésil, on le mange en purée glacée, souvent avec des fruits et des céréales.", n: 3 },
    { q: "Quel fruit d'Amazonie est un proche cousin du cacaoyer ?", o: ["Le cupuaçu", "Le corossol", "La goyave"], x: "Le cupuaçu appartient au même genre que le cacaoyer, Theobroma. Sa pulpe blanche et parfumée sert à faire des jus, des glaces et des desserts au Brésil.", d: 3, n: 8 },
    { q: "Quel arbre brésilien porte ses petits fruits noirs directement collés sur son tronc ?", o: ["Le jaboticaba", "Le feijoa", "Le kiwano"], x: "Le jaboticaba se couvre de fleurs puis de baies noires sur le tronc et les grosses branches : l'arbre semble couvert de raisins. Ses fruits se mangent frais, car ils fermentent très vite.", d: 3, n: 8 },
    { q: "Quel fruit orange couvert de petites cornes a une chair verte et gélatineuse ?", o: ["Le kiwano", "La carambole", "Le ramboutan"], x: "Le kiwano, aussi appelé concombre cornu, vient d'Afrique. C'est un cousin du concombre et du melon, et sa chair rappelle un peu le concombre.", n: 5 },
    { q: "Quel fruit d'Indonésie a une peau brune écailleuse, d'où son surnom de fruit-serpent ?", o: ["Le salak", "Le longane", "La sapotille"], x: "Le salak pousse au pied d'un palmier épineux. Sa peau ressemble à des écailles de serpent et se retire facilement, laissant voir des gousses de chair croquante.", d: 3, n: 8 },
    { q: "Quelle gousse brune à la pulpe acidulée sert à préparer des sauces et des boissons en Inde, en Afrique et au Mexique ?", o: ["Le tamarin", "La vanille", "La caroube"], x: "Le tamarin est le fruit d'un grand arbre originaire d'Afrique tropicale. Sa pulpe à la fois sucrée et acide entre dans de nombreuses sauces, comme certaines sauces au curry ou la sauce anglaise Worcestershire.", n: 4 },
    { q: "Quel fruit très dur et parfumé se mange presque toujours cuit, en gelée ou en pâte ?", o: ["Le coing", "La poire", "Le kaki"], x: "Cru, le coing est dur et âpre. Cuit, il devient fondant et très parfumé. Le mot marmelade vient du portugais marmelo, qui veut dire coing.", n: 4 },
    { q: "Quel fruit, cultivé en Chine depuis des millénaires, est surnommé datte chinoise ?", o: ["Le jujube", "Le litchi", "Le kaki"], x: "Le jujube ressemble à une petite pomme quand il est frais. Une fois séché, il se ride et prend l'aspect d'une datte. Il est très présent dans la cuisine et les desserts chinois.", d: 3, n: 7 },
    { q: "Quel fruit, cousin du litchi, est appelé œil de dragon en Chine ?", o: ["Le longane", "Le ramboutan", "Le jujube"], x: "C'est la traduction de son nom chinois, longyan. Sa chair translucide laisse voir un noyau noir et brillant, comme une pupille.", d: 3, n: 7 },
    { q: "Quel fruit tropical vert, hérissé de pointes molles, a une chair blanche et crémeuse ?", o: ["Le corossol", "La goyave", "La carambole"], x: "Le corossol, aussi appelé graviola, a une chair au goût mêlant ananas et fraise. Ses graines noires ne se mangent pas.", n: 5 },
    { q: "Pourquoi le fruit de la passion porte-t-il ce nom ?", o: ["Sa fleur rappelait aux missionnaires la Passion du Christ", "Il rend les gens amoureux", "Il a été découvert par un explorateur nommé Passion"], x: "Des missionnaires espagnols en Amérique du Sud voyaient dans la fleur de la passiflore les symboles de la Passion du Christ, comme la couronne d'épines et les clous. Le fruit a gardé ce nom.", n: 4 },
    { q: "Avec quel petit fruit noir prépare-t-on la crème de cassis de Dijon ?", o: ["Le cassis", "La mûre", "La myrtille"], x: "La crème de cassis est une liqueur de Bourgogne. Mélangée à du vin blanc, elle donne le kir, du nom du chanoine Félix Kir, ancien maire de Dijon.", n: 3 },
    { q: "Sur quel buisson épineux pousse la mûre sauvage ?", o: ["La ronce", "Le groseillier", "Le framboisier"], x: "La mûre sauvage pousse sur la ronce, au bord des chemins à la fin de l'été. On appelle aussi mûre le fruit du mûrier, l'arbre dont les feuilles nourrissent les vers à soie.", k: 1, n: 2 },
    { q: "Quel agrume doit son nom au frère Clément, qui l'aurait obtenu en Algérie ?", o: ["La clémentine", "La mandarine", "Le pomelo"], x: "À la fin du dix-neuvième siècle, près d'Oran, le frère Clément remarqua dans le jardin d'un orphelinat un arbre aux fruits sans pépins ou presque. La clémentine serait issue d'un croisement entre mandarinier et oranger.", n: 3 },
    { q: "De quel fruit extrait-on la papaïne, une substance qui attendrit la viande ?", o: ["La papaye", "La pomme", "La banane"], x: "La papaïne est une enzyme qui découpe les protéines. Elle est présente dans le latex et le fruit vert de la papaye. Dans certains pays, on enveloppe la viande dans des feuilles de papayer pour l'attendrir.", d: 3, n: 6 },
    { q: "Le melon et la pastèque sont de la même famille que…", o: ["Le concombre", "La pomme", "L'orange"], x: "Melon, pastèque, concombre, courgette et potiron appartiennent tous à la famille des cucurbitacées : des plantes rampantes ou grimpantes aux gros fruits gorgés d'eau.", n: 4 },
    { q: "Quel tubercule tropical contient, cru, des substances toxiques qu'il faut éliminer par la préparation ?", o: ["Le manioc", "La patate douce", "La pomme de terre"], x: "Certaines variétés de manioc libèrent du cyanure si on les mange crues. L'épluchage, le trempage, le râpage et la cuisson les rendent sans danger. Le manioc nourrit des centaines de millions de personnes en Afrique, en Amérique et en Asie.", n: 4 },
    { q: "De quelle racine tire-t-on le tapioca ?", o: ["Du manioc", "Du taro", "De la betterave"], x: "Le tapioca est la fécule du manioc, transformée en petites billes. On s'en sert pour épaissir les soupes, faire des desserts, ou les perles des thés aux perles.", n: 4 },
    { q: "Quel légume en forme de tige pointue se récolte au printemps, quand il sort de terre ?", o: ["L'asperge", "Le poireau", "Le céleri"], x: "L'asperge blanche pousse sous une butte de terre, à l'abri de la lumière. Si elle sort au soleil, elle verdit : c'est l'asperge verte.", k: 1, n: 2 },
    { q: "Que mange-t-on vraiment quand on mange un artichaut ?", o: ["Un bouton de fleur", "Une racine", "Une graine"], x: "L'artichaut est un gros bouton de fleur. Si on ne le cueille pas, il s'ouvre en une magnifique fleur violette, comme celle d'un chardon.", k: 1, n: 2 },
    { q: "Quel légume vert est célèbre pour ses pointes en spirales qui se répètent à plus petite échelle ?", o: ["Le chou romanesco", "Le brocoli chinois", "Le chou rouge"], x: "Chaque pointe du romanesco est elle-même faite de pointes plus petites, enroulées en spirales : les mathématiciens parlent de forme presque fractale. Le nombre de spirales correspond souvent à un nombre de la suite de Fibonacci.", n: 5 },
    { q: "Quel légume, très utilisé en Louisiane et en Afrique de l'Ouest, rend les sauces un peu gluantes ?", o: ["Le gombo", "Le panais", "Le navet"], x: "Le gombo, ou okra, libère une substance visqueuse qui épaissit les plats. Il a donné son nom au gumbo, un ragoût emblématique de la Louisiane.", n: 5 },
    { q: "Le topinambour est un proche cousin de quelle plante ?", o: ["Le tournesol", "La pomme de terre", "La carotte"], x: "Le topinambour est un hélianthe, comme le tournesol : ses fleurs jaunes se ressemblent beaucoup. On mange ses tubercules. Son nom viendrait des Tupinambas, un peuple du Brésil.", d: 3, n: 6 },
    { q: "Quel légume pâle ressemble à une carotte blanche et était très mangé en Europe avant l'arrivée de la pomme de terre ?", o: ["Le panais", "Le radis", "Le salsifis"], x: "Le panais a un goût sucré, légèrement anisé. Longtemps oublié en France, il revient sur les étals avec les autres légumes anciens.", n: 5 },
    { q: "Comment s'appelle le grand radis blanc de la cuisine japonaise ?", o: ["Le daikon", "Le pak-choï", "Le wasabi"], x: "Daikon veut dire grande racine en japonais. Râpé, il accompagne la tempura et les poissons grillés ; mijoté, il entre dans le pot-au-feu japonais, l'oden.", n: 5 },
    { q: "Quel légume obtient-on en faisant pousser une racine de chicorée dans le noir ?", o: ["L'endive", "Le cresson", "La laitue"], x: "Privées de lumière, les feuilles de l'endive restent blanches et tendres. Cette technique a été mise au point en Belgique au dix-neuvième siècle ; on l'appelle aussi chicon dans le nord de la France et en Belgique.", n: 4 },
    { q: "Quel petit légume en forme de chenille annelée doit son nom à une commune de l'Essonne ?", o: ["Le crosne", "Le salsifis", "Le topinambour"], x: "Originaire de Chine, le crosne a été cultivé en France à la fin du dix-neuvième siècle dans la commune de Crosne, qui lui a donné son nom. Il a un goût proche de l'artichaut.", d: 3, n: 7 },
    { q: "Quel légume-feuille pousse les pieds dans l'eau courante ?", o: ["Le cresson", "Le fenouil", "L'épinard"], x: "Le cresson de fontaine se cultive dans des bassins alimentés par une eau de source claire, appelés cressonnières. Il a un goût piquant.", n: 4 },
    { q: "Quelle substance donne au piment sa sensation de brûlure ?", o: ["La capsaïcine", "La caféine", "La chlorophylle"], x: "La capsaïcine trompe les récepteurs de la chaleur dans la bouche. Elle est surtout concentrée dans les membranes blanches et autour des graines. Sa force se mesure sur l'échelle de Scoville.", n: 4 },
    { q: "Quel légume vert en forme de poire ridée s'appelle christophine aux Antilles et chouchou à La Réunion ?", o: ["La chayotte", "Le gombo", "L'igname"], x: "La chayotte est une cucurbitacée originaire d'Amérique centrale. On la mange en gratin, farcie ou en salade.", n: 5 },
    { q: "Quel légume est un croisement naturel entre le chou et le navet ?", o: ["Le rutabaga", "Le céleri", "L'endive"], x: "Le rutabaga est né de la rencontre entre un chou et un navet. En France, il reste associé aux privations de la Seconde Guerre mondiale, quand on en mangeait faute de mieux.", n: 5 },
    { q: "Pourquoi certaines personnes trouvent-elles que la coriandre fraîche a un goût de savon ?", o: ["À cause d'une particularité génétique de leur odorat", "Parce qu'elle est lavée au savon", "Parce qu'elle est toujours abîmée"], x: "Les feuilles de coriandre contiennent des molécules aussi présentes dans certains savons. Des études ont relié cette perception à des gènes des récepteurs de l'odorat : ce n'est donc pas une question de caprice.", d: 3, n: 7 },
    { q: "Qu'est-ce qu'un clou de girofle ?", o: ["Un bouton de fleur séché", "Une graine", "Un morceau d'écorce"], x: "Le clou de girofle est le bouton floral du giroflier, cueilli avant d'éclore puis séché. Sa forme rappelle un petit clou, d'où son nom. L'arbre est originaire des îles Moluques, en Indonésie.", n: 4 },
    { q: "Quelle épice provient de la même graine que le macis ?", o: ["La noix de muscade", "La cardamome", "Le cumin"], x: "Le macis est la fine membrane rouge qui entoure la noix de muscade. Le muscadier vient des îles Banda, en Indonésie, qui ont été au cœur d'une guerre commerciale sanglante au dix-septième siècle.", d: 3, n: 7 },
    { q: "Quelle épice rouge, faite de piments doux séchés et moulus, est l'emblème de la cuisine hongroise ?", o: ["Le paprika", "Le curcuma", "Le sumac"], x: "Le paprika colore et parfume le goulasch, le plat national hongrois. Il peut être doux, piquant ou fumé, comme le pimentón espagnol.", n: 4 },
    { q: "Quelle épice rouge et acidulée, faite de petites baies séchées, parfume la cuisine du Proche-Orient ?", o: ["Le sumac", "Le safran", "Le paprika"], x: "Le sumac apporte une acidité proche de celle du citron. On le retrouve dans le mélange za'atar, dans la salade fattouch ou sur les brochettes.", n: 5 },
    { q: "Quel autre nom donne-t-on à l'anis étoilé ?", o: ["La badiane", "La nigelle", "La cardamome"], x: "La badiane est le fruit en étoile d'un arbre de Chine et du Vietnam. Elle entre dans le mélange cinq-épices chinois et parfume le pho vietnamien.", d: 3, n: 7 },
    { q: "Quelle épice provoque un picotement et un léger engourdissement des lèvres ?", o: ["Le poivre de Sichuan", "La cannelle", "Le paprika"], x: "Malgré son nom, le poivre de Sichuan n'est pas un vrai poivre : ce sont les baies d'un arbuste de la famille des agrumes. Il est indispensable à la cuisine du Sichuan, en Chine.", d: 3, n: 7 },
    { q: "Avec quoi remplace-t-on souvent le vrai wasabi, rare et cher ?", o: ["Du raifort coloré en vert", "De la menthe écrasée", "Du piment vert"], x: "Le vrai wasabi est la tige souterraine râpée d'une plante japonaise qui pousse dans l'eau froide des ruisseaux. La plupart des pâtes vendues sont faites de raifort et de moutarde, teintées en vert.", d: 3, n: 7 },
    { q: "Quelle épice à l'odeur très forte, tirée d'une résine, remplace l'ail et l'oignon dans certaines cuisines indiennes ?", o: ["L'asa-fœtida", "Le fenugrec", "La nigelle"], x: "Crue, l'asa-fœtida sent fortement le soufre. Cuite dans l'huile, elle prend un goût proche de l'ail et de l'oignon, que certaines traditions religieuses indiennes évitent.", d: 3, n: 8 },
    { q: "Quelle graine au parfum de vanille et d'amande est encadrée car elle contient de la coumarine ?", o: ["La fève tonka", "La noix de muscade", "La graine de nigelle"], x: "La fève tonka vient d'un arbre d'Amérique du Sud. La coumarine qu'elle contient peut abîmer le foie à forte dose : on l'utilise en très petite quantité, râpée comme la muscade.", d: 3, n: 8 },
    { q: "Quel rhizome, cousin du gingembre, parfume la soupe thaïe tom kha ?", o: ["Le galanga", "Le raifort", "Le wasabi"], x: "Le galanga ressemble au gingembre, mais son goût est plus citronné et poivré. Il est indispensable à la cuisine thaïlandaise.", d: 3, n: 7 },
    { q: "Quelle épice parfume le café dans la péninsule Arabique et le thé chai en Inde ?", o: ["La cardamome", "Le paprika", "Le sumac"], x: "La cardamome est une capsule verte remplie de petites graines très parfumées. Elle fait partie des épices les plus chères, après le safran et la vanille.", n: 5 },
    { q: "Avec quoi fabrique-t-on la moutarde de Dijon ?", o: ["Des graines de moutarde", "Des racines de raifort", "Du curcuma"], x: "La moutarde de Dijon est une recette, pas une appellation d'origine : elle doit contenir des graines de moutarde broyées et du verjus ou du vinaigre, mais elle peut être fabriquée ailleurs qu'à Dijon.", n: 3 },
    { q: "Quel poivre, en forme de petit épi, était très prisé des Romains ?", o: ["Le poivre long", "Le poivre de Sichuan", "Le piment de Cayenne"], x: "Le poivre long est un cousin du poivre noir. Les Romains le payaient plus cher que le poivre noir. Le piment de Cayenne, venu d'Amérique, était inconnu en Europe à cette époque.", d: 3, n: 8 },
    { q: "Quelle herbe aromatique entre dans le bouquet garni avec le thym et le persil ?", o: ["Le laurier", "La menthe", "L'aneth"], x: "Le bouquet garni classique réunit du thym, du laurier et du persil, ficelés ensemble. On le plonge dans les plats mijotés, puis on le retire avant de servir.", n: 4 },
    { q: "Selon la mythologie grecque, en quelle plante la nymphe Daphné fut-elle changée pour échapper à Apollon ?", o: ["En laurier", "En olivier", "En vigne"], x: "Daphné, poursuivie par Apollon, fut changée en laurier. Le dieu fit de cet arbre son symbole : on couronnait de laurier les vainqueurs des jeux Pythiques, à Delphes.", d: 3, n: 6 },
    { q: "Quelle herbe donne son goût à la sauce béarnaise ?", o: ["L'estragon", "Le basilic", "La menthe"], x: "La sauce béarnaise est une émulsion de beurre et de jaunes d'œufs, parfumée d'échalote, de vinaigre et d'estragon.", n: 4 },
    { q: "Quelle herbe aux feuilles fines et plumeuses accompagne traditionnellement le saumon gravlax scandinave ?", o: ["L'aneth", "Le romarin", "La sauge"], x: "Le gravlax est un saumon cru mariné dans du sel, du sucre et beaucoup d'aneth. Son nom suédois rappelle qu'autrefois, on enterrait le poisson pour le faire maturer.", n: 5 },
    { q: "Quelle herbe au parfum de citron est très utilisée dans la cuisine thaïe et vietnamienne ?", o: ["La citronnelle", "La ciboulette", "L'origan"], x: "La citronnelle est une grande herbe dont on utilise la base de la tige. Son huile essentielle est aussi utilisée pour éloigner les moustiques.", n: 4 },
    { q: "Quelle herbe saupoudre-t-on souvent sur les pizzas ?", o: ["L'origan", "L'aneth", "L'estragon"], x: "L'origan séché est l'herbe classique de la pizza napolitaine et de la cuisine grecque. Il est très proche de la marjolaine.", k: 1, n: 2 },
    { q: "De quel mot latin vient le nom de la sauge ?", o: ["De salvare, qui veut dire sauver", "De sal, qui veut dire sel", "De silva, qui veut dire forêt"], x: "La sauge, salvia en latin, était considérée au Moyen Âge comme une plante qui soigne presque tout. Il s'agit d'une croyance traditionnelle : la science ne lui reconnaît pas de tels pouvoirs.", d: 3, n: 8 },
    { q: "Que signifie ras el-hanout en arabe ?", o: ["Tête de la boutique", "Sel de la mer", "Feu du désert"], x: "Ras el-hanout désigne le meilleur de ce que l'épicier a en magasin. Ce mélange du Maghreb peut réunir plus d'une vingtaine d'épices, différentes selon chaque marchand.", d: 3, n: 8 },
    { q: "Que veut dire garam masala en hindi ?", o: ["Mélange chaud", "Poudre jaune", "Épice du roi"], x: "Le garam masala réunit souvent cannelle, cardamome, girofle, cumin et poivre. Le mot chaud ne parle pas du piquant : dans la tradition indienne, ces épices sont dites réchauffer le corps.", d: 3, n: 7 },
    { q: "La harissa, purée de piments rouges, est emblématique de quel pays ?", o: ["La Tunisie", "Le Japon", "Le Mexique"], x: "La harissa est préparée avec des piments séchés, de l'ail, de l'huile d'olive et des épices. En deux mille vingt-deux, son savoir-faire tunisien a été inscrit au patrimoine culturel immatériel de l'Unesco.", n: 3 },
    { q: "Quel mélange associe thym ou origan sauvage, sumac et graines de sésame ?", o: ["Le za'atar", "Le garam masala", "Le cajun"], x: "Le za'atar est très populaire au Proche-Orient. On le mélange à l'huile d'olive pour en tartiner le pain, comme dans la manouché libanaise.", n: 5 },
    { q: "Quelle épice en forme d'étoile entre dans le mélange cinq-épices chinois ?", o: ["L'anis étoilé", "Le safran", "La vanille"], x: "Le cinq-épices chinois réunit le plus souvent anis étoilé, cannelle, clou de girofle, fenouil et poivre de Sichuan. Il parfume le canard laqué et le porc caramélisé.", n: 4 },
    { q: "Le berbéré, mélange d'épices pimenté, est emblématique de quel pays ?", o: ["L'Éthiopie", "Le Pérou", "La Suède"], x: "Le berbéré, rouge et piquant, est au cœur de la cuisine éthiopienne. Il parfume le doro wat, un ragoût de poulet servi sur l'injera, une grande galette souple.", d: 3, n: 7 },
    { q: "Combien d'ingrédients compte le shichimi togarashi japonais ?", o: ["Sept", "Trois", "Douze"], x: "Shichimi signifie sept saveurs. Ce mélange réunit du piment, du poivre de Sansho, des zestes d'agrume, du sésame, des algues et d'autres graines. On en saupoudre les nouilles.", d: 3, n: 8 },
    { q: "Le colombo est un mélange d'épices typique de quelles îles ?", o: ["Des Antilles", "Des îles Féroé", "Des îles Galápagos"], x: "Le colombo a été apporté aux Antilles par des travailleurs venus d'Inde au dix-neuvième siècle. Proche du curry, il contient du curcuma, de la coriandre, du cumin et du fenugrec.", n: 4 },
    { q: "Le curry est-il une seule épice ?", o: ["Non, c'est un mélange de plusieurs épices", "Oui, c'est une graine", "Oui, c'est une racine"], x: "Le curry en poudre mélange curcuma, coriandre, cumin, fenugrec, piment et d'autres épices. Il existe aussi une plante appelée feuille de curry, ou kaloupilé, qui n'a rien à voir avec la poudre.", k: 1, n: 2 },
    { q: "D'où vient le mot tandoori ?", o: ["D'un four en terre appelé tandoor", "D'une épice rouge", "D'une ville indienne"], x: "Le tandoor est un four en forme de jarre, chauffé au charbon de bois. Le poulet tandoori, mariné dans du yaourt et des épices, y cuit à très haute température. Le pain naan y est collé contre la paroi.", n: 4 },
    { q: "La cuisine cajun est née chez des descendants de francophones installés dans quel État américain ?", o: ["La Louisiane", "Le Texas", "La Floride"], x: "Les Cajuns descendent des Acadiens, des colons français chassés du Canada par les Britanniques au dix-huitième siècle. Le mot cajun vient de la prononciation d'acadien.", n: 4 },
    { q: "Que veut dire baharat en arabe ?", o: ["Épices", "Feu", "Pain"], x: "Baharat signifie simplement épices. Ce mélange du Moyen-Orient réunit souvent poivre noir, piment de la Jamaïque, cannelle, cumin et coriandre.", d: 3, n: 8 },
    { q: "Le dukkah, mélange de noisettes, de sésame et d'épices, vient de quel pays ?", o: ["L'Égypte", "La Norvège", "Le Chili"], x: "En Égypte, on trempe le pain dans l'huile d'olive, puis dans le dukkah. Son nom vient d'un mot arabe qui signifie écraser ou piler.", d: 3, n: 7 },
    { q: "Qu'est-ce que la fleur de sel ?", o: ["La fine croûte de cristaux qui flotte à la surface des marais salants", "Du sel extrait d'une mine", "Du sel parfumé aux pétales de fleurs"], x: "Par temps chaud et venteux, de fins cristaux se forment à la surface de l'eau des marais salants. Les paludiers les cueillent délicatement à la main : c'est la fleur de sel, à Guérande, à Noirmoutier ou en Camargue.", n: 4 },
    { q: "Dans quel pays se trouve la principale mine d'où vient le sel rose dit de l'Himalaya ?", o: ["Au Pakistan", "Au Népal", "Au Tibet"], x: "Le sel rose est surtout extrait de la mine de Khewra, au Pakistan, à plusieurs centaines de kilomètres de l'Himalaya. Sa couleur vient de traces d'oxyde de fer.", d: 3, n: 7 },
    { q: "Pourquoi le sel noir indien, appelé kala namak, sent-il l'œuf ?", o: ["Il contient des composés soufrés", "On le mélange à du jaune d'œuf", "Il est périmé"], x: "Le kala namak doit son odeur à des composés soufrés. En cuisine végétalienne, on s'en sert pour donner un goût d'œuf aux plats. Moulu, il est plutôt rose grisé.", d: 3, n: 7 },
    { q: "Pourquoi ajoute-t-on de l'iode à certains sels de table ?", o: ["Pour prévenir les troubles de la thyroïde", "Pour le rendre plus blanc", "Pour l'empêcher de fondre"], x: "La glande thyroïde a besoin d'iode. Le sel iodé a fortement réduit le goitre, un gonflement du cou causé par le manque d'iode, dans de nombreux pays.", n: 4 },
    { q: "Comment appelle-t-on le sel extrait des mines ?", o: ["Le sel gemme", "La fleur de sel", "Le sel marin"], x: "Le sel gemme provient de couches laissées par d'anciennes mers évaporées. En Pologne, la mine de Wieliczka abrite même une chapelle entièrement sculptée dans le sel.", n: 4 },
    { q: "Les marais salants de Guérande se trouvent au bord de quelle étendue d'eau ?", o: ["L'océan Atlantique", "La mer Méditerranée", "La Manche"], x: "Les marais de Guérande, en Loire-Atlantique, sont exploités depuis le Moyen Âge. Les paludiers y récoltent le gros sel et la fleur de sel.", n: 4 },
    { q: "Le saccharose, notre sucre de table, est formé de quels sucres réunis ?", o: ["Glucose et fructose", "Lactose et maltose", "Galactose et lactose"], x: "Le saccharose est l'assemblage d'une molécule de glucose et d'une molécule de fructose. On l'extrait de la canne à sucre ou de la betterave sucrière.", d: 3, n: 7 },
    { q: "Le lactose, sucre du lait, est formé de quels sucres réunis ?", o: ["Glucose et galactose", "Glucose et fructose", "Fructose et maltose"], x: "Pour digérer le lactose, il faut une enzyme, la lactase, qui le coupe en glucose et galactose. Quand cette enzyme manque, on parle d'intolérance au lactose.", d: 3, n: 7 },
    { q: "Il faut environ combien de litres de sève d'érable pour faire un litre de sirop ?", o: ["Environ quarante", "Environ deux", "Environ mille"], x: "La sève d'érable contient très peu de sucre : on la fait bouillir longuement pour en évaporer l'eau. Le Québec produit la grande majorité du sirop d'érable du monde.", n: 5 },
    { q: "D'où vient la stévia, plante aux feuilles très sucrantes ?", o: ["D'Amérique du Sud", "D'Islande", "D'Australie"], x: "La stévia pousse au Paraguay et au Brésil, où le peuple guarani l'utilisait pour sucrer ses boissons. Ses feuilles contiennent des molécules au goût sucré, mais presque sans calories.", n: 4 },
    { q: "Quel édulcorant des chewing-gums est très dangereux pour les chiens ?", o: ["Le xylitol", "Le saccharose", "Le miel"], x: "Chez le chien, le xylitol provoque une chute brutale du sucre dans le sang et peut abîmer le foie. Il ne faut jamais donner de bonbons ou de chewing-gums sans sucre à un chien.", d: 3, n: 7 },
    { q: "De quelle plante, qui sert aussi à faire la tequila, tire-t-on un sirop sucrant ?", o: ["L'agave", "Le bambou", "Le cactus"], x: "L'agave est une plante grasse du Mexique, souvent confondue avec un cactus. Sa sève sert à fabriquer le sirop d'agave ; l'agave bleu est utilisé pour la tequila.", n: 4 },
    { q: "Comment appelle-t-on le sucre naturellement présent dans les fruits ?", o: ["Le fructose", "Le lactose", "Le maltose"], x: "Fructose vient du latin fructus, qui veut dire fruit. On en trouve aussi dans le miel. Le lactose, lui, est le sucre du lait.", k: 1, n: 2 },
    { q: "Selon l'écrivain romain Pline l'Ancien, Poppée, épouse de l'empereur Néron, entretenait sa peau avec le lait de quel animal ?", o: ["L'ânesse", "La chamelle", "La jument"], x: "Pline raconte que Poppée se faisait suivre de nombreuses ânesses pour ses bains de lait. La légende attribue la même habitude à Cléopâtre, sans preuve solide.", d: 3, n: 8 },
    { q: "Le koumis, boisson des steppes d'Asie centrale, est fait avec du lait fermenté de quel animal ?", o: ["La jument", "Le renne", "Le yack"], x: "Le koumis est un lait de jument légèrement fermenté et un peu alcoolisé. Il est traditionnel chez les Kazakhs, les Kirghizes et les Mongols.", d: 3, n: 8 },
    { q: "Avec le lait de quel animal fait-on le beurre du thé tibétain ?", o: ["Le yack", "La chamelle", "La bufflonne"], x: "Sur les hauts plateaux du Tibet, on boit un thé salé battu avec du beurre de yack. Ce thé gras aide à affronter le froid de l'altitude.", n: 5 },
    { q: "Comment appelle-t-on le tout premier lait produit par une mère après la naissance ?", o: ["Le colostrum", "Le babeurre", "Le petit-lait"], x: "Le colostrum est un lait épais et jaunâtre, très riche en anticorps qui protègent le nouveau-né. Chez l'humain comme chez les autres mammifères, il est produit les premiers jours.", n: 5 },
    { q: "Comment appelle-t-on au Japon la boisson au soja ?", o: ["Le tonyu", "Le miso", "Le mochi"], x: "Le tonyu est obtenu en broyant des graines de soja trempées dans l'eau, puis en filtrant. En le faisant cailler, on obtient le tofu.", n: 5 },
    { q: "Avec quel petit tubercule prépare-t-on l'horchata de Valence, en Espagne ?", o: ["Le souchet", "La châtaigne", "La pistache"], x: "L'horchata valencienne est faite avec le souchet, ou chufa, un petit tubercule d'une plante proche du papyrus. Au Mexique, l'horchata se prépare plutôt avec du riz et de la cannelle.", d: 3, n: 8 },
    { q: "Comment obtient-on le lait de coco ?", o: ["En pressant la chair râpée de la noix avec de l'eau", "En récupérant le liquide à l'intérieur de la noix", "En faisant fermenter les feuilles du cocotier"], x: "Le liquide clair qui se trouve dans la noix s'appelle l'eau de coco. Le lait de coco, épais et blanc, s'obtient en pressant la chair râpée mélangée à de l'eau chaude.", n: 4 },
    { q: "Quelle est la catégorie la plus haute pour une huile d'olive ?", o: ["Vierge extra", "Raffinée", "Lampante"], x: "Une huile d'olive vierge extra est obtenue uniquement par des moyens mécaniques, sans défaut de goût, avec une acidité très faible : au plus zéro virgule huit pour cent en Europe.", n: 4 },
    { q: "Pourquoi l'huile d'olive lampante porte-t-elle ce nom ?", o: ["Elle servait autrefois à alimenter les lampes", "Elle brille dans le noir", "Elle vient d'une ville appelée Lampe"], x: "L'huile lampante a trop de défauts pour être consommée telle quelle. Autrefois, on la brûlait dans les lampes à huile ; aujourd'hui, elle doit être raffinée avant de pouvoir être vendue pour la cuisine.", d: 3, n: 8 },
    { q: "À partir de quoi fabrique-t-on l'huile de grignons d'olive ?", o: ["Des résidus de pulpe et de noyaux laissés après pressage", "Des feuilles de l'olivier", "Des fleurs de l'olivier"], x: "Les grignons sont ce qui reste des olives après pressage. On en extrait encore un peu d'huile à l'aide de solvants, puis on la raffine. Elle ne peut pas être appelée huile d'olive tout court.", d: 3, n: 8 },
    { q: "D'où vient l'olive Kalamata, violet foncé et en forme d'amande ?", o: ["De Grèce", "D'Espagne", "D'Italie"], x: "L'olive Kalamata porte le nom d'une ville du Péloponnèse, en Grèce. On la mange surtout comme olive de table, souvent conservée dans le vinaigre ou l'huile.", n: 4 },
    { q: "Quelle petite olive fournit une grande partie de l'huile d'olive grecque, notamment en Crète ?", o: ["La koroneiki", "La picual", "L'arbequina"], x: "La koroneiki donne de petits fruits riches en huile, au goût fruité et un peu piquant. La picual est espagnole, l'arbequina catalane.", d: 3, n: 8 },
    { q: "Quelle variété d'olive domine les immenses oliveraies de Jaén, en Andalousie ?", o: ["La picual", "La kalamata", "La chemlali"], x: "La picual est la variété la plus cultivée d'Espagne, premier producteur mondial d'huile d'olive. Son huile est réputée pour bien se conserver.", d: 3, n: 8 },
    { q: "La chemlali est la principale variété d'olive de quel pays ?", o: ["La Tunisie", "Le Portugal", "La Croatie"], x: "La chemlali couvre une grande partie des oliveraies tunisiennes, notamment autour de Sfax. La Tunisie est l'un des plus grands exportateurs d'huile d'olive du monde.", d: 3, n: 8 },
    { q: "La sigoise doit son nom à la plaine de Sig, dans quel pays ?", o: ["L'Algérie", "Le Liban", "La Grèce"], x: "La sigoise est une olive de l'ouest algérien, autour de Sig, près d'Oran. Elle sert à la fois d'olive de table et à la production d'huile.", d: 3, n: 8 },
    { q: "La picholine, olive verte et allongée, est une variété traditionnelle de quel pays ?", o: ["La France", "La Grèce", "La Croatie"], x: "La picholine est surtout cultivée dans le Gard et en Languedoc. On la mange verte, croquante, en apéritif. Une variété différente, appelée picholine marocaine, est très cultivée au Maroc.", d: 3, n: 7 },
    { q: "L'arganier, dont on tire l'huile d'argan, pousse naturellement surtout dans quel pays ?", o: ["Le Maroc", "L'Inde", "Le Mexique"], x: "L'arganier pousse dans le sud-ouest du Maroc. Le savoir-faire lié à l'arganier, longtemps porté par les femmes amazighes, a été inscrit au patrimoine immatériel de l'Unesco.", n: 3 },
    { q: "Le mot canola, qui désigne certaines variétés de colza, vient du nom de quel pays ?", o: ["Le Canada", "Le Cameroun", "La Colombie"], x: "Des chercheurs canadiens ont mis au point dans les années soixante-dix des colzas plus adaptés à l'alimentation. Leur nom, canola, vient de l'anglais Canadian oil, low acid : huile canadienne peu acide.", d: 3, n: 7 },
    { q: "Pourquoi l'huile de palme est-elle souvent critiquée ?", o: ["Ses plantations ont causé beaucoup de déforestation", "Elle est radioactive", "Elle est interdite dans le monde entier"], x: "En Indonésie et en Malaisie, d'immenses forêts tropicales ont été remplacées par des palmiers à huile, menaçant notamment les orangs-outans. Des labels tentent d'encadrer une production plus durable.", n: 3 },
    { q: "Quelle huile végétale est particulièrement riche en oméga-trois ?", o: ["L'huile de lin", "L'huile de palme", "L'huile de coco"], x: "L'huile de lin contient beaucoup d'acide alpha-linolénique, un oméga-trois. Fragile, elle rancit vite : on la garde au frais et on ne la fait pas chauffer.", n: 4 },
    { q: "Pourquoi l'huile de coco devient-elle solide dans une cuisine fraîche ?", o: ["Elle fige dès qu'il fait un peu frais", "Elle contient de la glace", "Elle sèche au contact de l'air"], x: "L'huile de coco est très riche en graisses saturées : elle fond vers vingt-quatre degrés. En dessous, elle devient blanche et solide, comme du beurre.", n: 4 },
    { q: "Quels pays sont les premiers producteurs mondiaux de graines de tournesol ?", o: ["L'Ukraine et la Russie", "Le Japon et la Corée du Sud", "L'Islande et la Norvège"], x: "Les grandes plaines de terre noire d'Ukraine et de Russie sont idéales pour le tournesol. Elles fournissent à elles deux une très grande part de la production mondiale.", d: 3, n: 7 },
    { q: "Quel est le seul continent traversé à la fois par l'équateur et par les deux tropiques ?", o: ["L'Afrique", "L'Amérique du Sud", "L'Asie"], x: "L'équateur coupe l'Afrique en son milieu, le tropique du Cancer passe par le Sahara et le tropique du Capricorne par le sud du continent. L'Amérique du Sud n'est traversée que par l'équateur et le tropique du Capricorne.", d: 3, n: 6 },
    { q: "Quel pays compte le plus de fuseaux horaires, grâce à ses territoires d'outre-mer ?", o: ["La France", "La Russie", "Les États-Unis"], x: "Avec la Polynésie, les Antilles, la Guyane, La Réunion, la Nouvelle-Calédonie et ses autres territoires, la France s'étend sur une douzaine de fuseaux horaires, plus que tout autre pays.", d: 3, n: 6 },
    { q: "Quel est le deuxième plus grand pays d'Amérique du Sud ?", o: ["L'Argentine", "Le Pérou", "La Colombie"], x: "L'Argentine vient juste après le Brésil. Elle s'étend des forêts tropicales du nord jusqu'à la Terre de Feu, tout près de l'Antarctique.", d: 3, n: 7 },
    { q: "Quel petit pays d'Océanie, formé d'une seule île, s'est enrichi grâce à l'exploitation du phosphate ?", o: ["Nauru", "Les Fidji", "Le Vanuatu"], x: "Nauru est la plus petite république du monde. Son phosphate, formé au fil du temps à partir des fientes d'oiseaux de mer, a été tellement exploité que l'intérieur de l'île est devenu un paysage dévasté.", d: 3, n: 7 },
    { q: "Quel petit pays du Pacifique gagne de l'argent grâce à son nom de domaine internet en point tv ?", o: ["Tuvalu", "Les Tonga", "Les Samoa"], x: "Tuvalu loue son extension point tv à des chaînes et des plateformes vidéo du monde entier. Ce pays d'atolls très bas est aussi l'un des plus menacés par la montée des océans.", d: 3, n: 7 },
    { q: "Quel petit État enclavé en Italie se présente comme la plus ancienne république du monde encore existante ?", o: ["Saint-Marin", "Andorre", "Monaco"], x: "Selon la tradition, Saint-Marin aurait été fondé au quatrième siècle par un tailleur de pierre nommé Marin. Il est perché sur le mont Titano.", n: 4 },
    { q: "Le Liechtenstein est l'un des deux seuls pays doublement enclavés du monde. Quel est l'autre ?", o: ["L'Ouzbékistan", "La Suisse", "L'Autriche"], x: "Un pays doublement enclavé n'a que des voisins eux-mêmes sans accès à la mer. Le Liechtenstein est entouré par la Suisse et l'Autriche ; l'Ouzbékistan par des pays d'Asie centrale tous enclavés.", d: 3, n: 8 },
    { q: "Quel pays est le plus bas du monde, avec une altitude moyenne d'à peine plus d'un mètre ?", o: ["Les Maldives", "Les Pays-Bas", "Le Bangladesh"], x: "Les Maldives sont formées de plus d'un millier d'îles coralliennes dans l'océan Indien. Leur point culminant ne dépasse pas quelques mètres.", n: 4 },
    { q: "L'atoll de Bikini, où les États-Unis ont réalisé des essais nucléaires, appartient aujourd'hui à quel pays ?", o: ["Les îles Marshall", "Tuvalu", "Nauru"], x: "Les essais nucléaires de Bikini ont commencé en mille neuf cent quarante-six. Quelques jours plus tard, un créateur français a baptisé son maillot de bain deux-pièces du nom de l'atoll.", d: 3, n: 8 },
    { q: "Quel est le plus petit pays du continent américain ?", o: ["Saint-Christophe-et-Niévès", "Le Belize", "Cuba"], x: "Saint-Christophe-et-Niévès est formé de deux îles des Petites Antilles. C'est le plus petit État souverain des Amériques, à la fois en superficie et en population.", d: 3, n: 8 },
    { q: "Dans quel océan coule le courant circumpolaire antarctique, le plus puissant courant marin du monde ?", o: ["L'océan Austral", "L'océan Arctique", "L'océan Indien"], x: "Ce courant tourne sans fin autour de l'Antarctique, d'ouest en est, sans rencontrer de continent. Il isole l'Antarctique des eaux plus chaudes et contribue à le garder glacé.", d: 3, n: 7 },
    { q: "Quel océan sépare l'Afrique de l'Australie ?", o: ["L'océan Indien", "L'océan Atlantique", "L'océan Arctique"], x: "L'océan Indien est le troisième océan du monde. Il baigne l'Afrique de l'Est, l'Inde, l'Indonésie et l'Australie. Ses eaux sont les plus chaudes des grands océans.", n: 3 },
    { q: "Le lynx ibérique, qui a frôlé l'extinction, vit dans quels pays ?", o: ["En Espagne et au Portugal", "En Norvège et en Suède", "En Italie et en Grèce"], x: "Au début des années deux mille, il ne restait qu'une centaine de lynx ibériques. Grâce à l'élevage, aux réintroductions et à la protection des lapins, sa proie favorite, ils sont aujourd'hui bien plus nombreux.", d: 3, n: 6 },
    { q: "Quel félin aux oreilles ornées de longues touffes noires peut bondir pour attraper des oiseaux en plein vol ?", o: ["Le caracal", "L'ocelot", "Le jaguarondi"], x: "Le caracal vit en Afrique et en Asie. D'un bond puissant, il peut s'élever de plusieurs mètres et rabattre un oiseau qui s'envole d'un coup de patte.", n: 5 },
    { q: "Quel félin africain a de très grandes oreilles et les plus longues pattes par rapport à sa taille ?", o: ["Le serval", "Le lion", "Le chat de Pallas"], x: "Le serval chasse dans les hautes herbes. Ses grandes oreilles lui permettent d'entendre les rongeurs bouger, puis il bondit en arc pour retomber sur sa proie.", n: 5 },
    { q: "Quel petit félin d'Amérique peut descendre des arbres la tête la première, comme un écureuil ?", o: ["Le margay", "Le lion", "Le guépard"], x: "Le margay a des chevilles capables de pivoter presque à l'envers. Il peut ainsi se suspendre par une seule patte arrière et descendre des troncs la tête en bas.", d: 3, n: 8 },
    { q: "Quel petit chat du désert a des poils sous les pattes pour marcher sur le sable brûlant ?", o: ["Le chat des sables", "Le chat pêcheur", "Le lynx boréal"], x: "Le chat des sables vit dans les déserts d'Afrique du Nord et d'Asie. Les poils de ses coussinets le protègent de la chaleur et laissent très peu de traces dans le sable.", n: 4 },
    { q: "Quel petit chat sauvage des steppes d'Asie centrale, à la fourrure très épaisse, a des pupilles rondes ?", o: ["Le chat de Pallas", "Le caracal", "Le serval"], x: "Le chat de Pallas, ou manul, vit dans les montagnes froides de Mongolie et du Tibet. Contrairement aux petits chats, ses pupilles restent rondes en se contractant.", d: 3, n: 8 },
    { q: "Quel félin d'Asie du Sud aime l'eau et plonge pour attraper des poissons ?", o: ["Le chat pêcheur", "Le chat des sables", "Le chat à pieds noirs"], x: "Le chat pêcheur vit près des marais et des mangroves. Il nage très bien et peut plonger la tête dans l'eau pour saisir un poisson.", n: 5 },
    { q: "Quel félin a les canines les plus longues par rapport à sa taille ?", o: ["La panthère nébuleuse", "Le tigre", "Le puma"], x: "La panthère nébuleuse vit dans les forêts d'Asie du Sud-Est. Ses longues canines rappellent celles des anciens félins à dents de sabre. Elle grimpe aux arbres avec une grande agilité.", d: 3, n: 7 },
    { q: "Quel petit félin d'Amérique, au corps allongé et aux pattes courtes, ressemble plutôt à une belette ?", o: ["Le jaguarondi", "Le margay", "L'ocelot"], x: "Le jaguarondi a un pelage uni, gris ou roux, et une petite tête aplatie. Il chasse surtout le jour, contrairement à beaucoup d'autres félins.", d: 3, n: 8 },
    { q: "De quoi sont faites les écailles du pangolin ?", o: ["De kératine, comme nos ongles", "D'os", "De calcaire"], x: "Le pangolin est le seul mammifère couvert d'écailles. Menacé, il se roule en boule. Il fait partie des mammifères les plus braconnés au monde, pour ses écailles et sa viande.", n: 4 },
    { q: "Pourquoi le paresseux descend-il de son arbre à peu près une fois par semaine ?", o: ["Pour faire ses besoins", "Pour boire à la rivière", "Pour dormir"], x: "Le paresseux digère très lentement les feuilles. Il descend environ une fois par semaine pour faire ses besoins au pied de son arbre, puis remonte.", k: 1, n: 2 },
    { q: "Quel animal donne presque toujours naissance à quatre petits identiques ?", o: ["Le tatou à neuf bandes", "Le pangolin", "Le fourmilier"], x: "Chez le tatou à neuf bandes, un seul œuf fécondé se divise en quatre : les quatre petits sont de vrais jumeaux, de même sexe.", d: 3, n: 6 },
    { q: "Combien de dents possède le grand fourmilier ?", o: ["Aucune", "Une centaine", "Trente-deux"], x: "Le grand fourmilier n'a pas de dents. Sa langue collante, longue d'environ soixante centimètres, peut entrer et sortir très vite pour attraper des milliers de fourmis et de termites par jour.", n: 4 },
    { q: "Lequel de ces animaux est un cousin du chameau ?", o: ["Le lama", "Le cheval", "L'antilope"], x: "Le lama, l'alpaga, la vigogne et le guanaco vivent en Amérique du Sud. Comme les chameaux et les dromadaires, ce sont des camélidés.", k: 1, n: 1 },
    { q: "Sur quel continent, à part l'Océanie, vivent des marsupiaux ?", o: ["En Amérique", "En Afrique", "En Europe"], x: "Les opossums d'Amérique sont des marsupiaux. L'opossum de Virginie vit même jusqu'au Canada.", d: 3, n: 6 },
    { q: "Lequel de ces animaux est de la famille du cheval ?", o: ["Le zèbre", "La girafe", "Le chameau"], x: "Le cheval, l'âne et le zèbre sont des équidés. Ils marchent sur un seul doigt, protégé par un sabot.", k: 1, n: 1 },
    { q: "Que perdent les cerfs chaque année, à la fin de l'hiver ?", o: ["Leurs bois", "Leurs sabots", "Leurs dents"], x: "Les bois du cerf tombent chaque année puis repoussent, recouverts d'une peau duveteuse appelée velours. Les cornes des vaches et des chèvres, elles, ne tombent jamais.", k: 1, n: 1 },
    { q: "Quel est le deuxième plus grand animal du monde, après la baleine bleue ?", o: ["Le rorqual commun", "Le cachalot", "Le requin-baleine"], x: "Le rorqual commun peut dépasser vingt-cinq mètres. Très rapide, il est parfois surnommé le lévrier des mers.", d: 3, n: 5 },
    { q: "Quelle baleine fait l'une des plus longues migrations des mammifères, entre l'Arctique et le Mexique ?", o: ["La baleine grise", "Le narval", "Le béluga"], x: "Chaque année, la baleine grise nage des mers froides de l'Alaska jusqu'aux lagunes chaudes de Basse-Californie, au Mexique, où naissent les baleineaux.", d: 3, n: 6 },
    { q: "À quoi le morse se sert-il notamment de ses longues défenses ?", o: ["À se hisser sur la glace", "À creuser des terriers", "À chasser les oiseaux"], x: "Le morse plante ses défenses dans la glace pour sortir de l'eau. Son nom scientifique, Odobenus, veut dire celui qui marche avec les dents.", n: 3 },
    { q: "Comment distingue-t-on un marsouin d'un dauphin ?", o: ["Le marsouin a un museau court et des dents aplaties", "Le marsouin a de longues défenses", "Le marsouin a des pattes"], x: "Le marsouin est plus petit et plus discret que le dauphin. Il n'a pas de long bec, et ses dents sont aplaties en spatule, alors que celles du dauphin sont pointues.", d: 3, n: 7 },
    { q: "Quelle différence voit-on entre la queue du dugong et celle du lamantin ?", o: ["Le dugong a une queue en croissant, le lamantin une queue arrondie", "Le dugong n'a pas de queue", "Le lamantin a une queue en croissant, le dugong une queue arrondie"], x: "Le dugong, de l'océan Indien et du Pacifique, a une queue fendue comme celle des dauphins. Le lamantin, de l'Atlantique et de l'Amazone, a une queue en forme de grande pagaie.", d: 3, n: 7 },
    { q: "Quel explorateur a écrit avoir vu des sirènes, probablement des lamantins, lors de son premier voyage en Amérique ?", o: ["Christophe Colomb", "Fernand de Magellan", "Vasco de Gama"], x: "En mille quatre cent quatre-vingt-treize, Christophe Colomb nota avoir vu trois sirènes, en précisant qu'elles n'étaient pas aussi belles qu'on le disait. Il s'agissait très probablement de lamantins.", n: 3 },
    { q: "Quel poisson fait réchauffer ses yeux et son cerveau pour mieux voir dans l'eau froide des profondeurs ?", o: ["L'espadon", "La sardine", "La carpe"], x: "Près de ses yeux, l'espadon possède un organe spécial qui produit de la chaleur. Ses yeux chauds réagissent plus vite aux mouvements des proies.", d: 3, n: 7 },
    { q: "Où de nombreuses femelles tilapias gardent-elles leurs œufs et leurs petits ?", o: ["Dans leur bouche", "Dans un nid d'algues", "Sous une pierre"], x: "Beaucoup de tilapias pratiquent l'incubation buccale : la mère garde les œufs, puis les alevins, dans sa bouche. Au moindre danger, les petits s'y réfugient.", d: 3, n: 7 },
    { q: "Quel poisson possède une seconde mâchoire dans la gorge, qui jaillit pour saisir la proie ?", o: ["La murène", "Le thon", "La sole"], x: "La murène attrape sa proie avec sa mâchoire principale, puis une deuxième mâchoire cachée dans sa gorge avance pour l'entraîner vers l'intérieur.", d: 3, n: 7 },
    { q: "Quel requin utilise sa très longue queue comme un fouet pour assommer les poissons ?", o: ["Le requin-renard", "Le requin-marteau", "Le requin-baleine"], x: "La nageoire caudale du requin-renard peut être aussi longue que son corps. Il s'en sert pour frapper les bancs de poissons, puis il avale les proies étourdies.", n: 4 },
    { q: "Quel requin des profondeurs, à la peau rose, peut projeter ses mâchoires vers l'avant ?", o: ["Le requin-lutin", "Le requin mako", "Le requin pèlerin"], x: "Le requin-lutin vit dans les grandes profondeurs. Il a un long museau plat et des mâchoires qui jaillissent pour attraper les proies. On l'observe très rarement vivant.", d: 3, n: 8 },
    { q: "Quel requin est surnommé la poubelle des mers parce qu'il avale presque n'importe quoi ?", o: ["Le requin-tigre", "Le requin pèlerin", "Le requin du Groenland"], x: "On a retrouvé dans l'estomac de requins-tigres des plaques d'immatriculation, des pneus ou des bouteilles. Il doit son nom aux rayures de sa peau quand il est jeune.", n: 3 },
    { q: "De quoi se nourrit principalement la raie manta, malgré sa grande taille ?", o: ["De plancton", "De requins", "D'oiseaux de mer"], x: "La raie manta filtre l'eau avec sa grande bouche ouverte pour avaler du plancton. Ses ailes peuvent dépasser six mètres d'envergure, et elle n'a pas de dard venimeux.", n: 3 },
    { q: "Quel poisson plat peut produire une décharge électrique pour paralyser ses proies ?", o: ["La raie torpille", "La raie manta", "La sole"], x: "La raie torpille possède deux organes électriques de chaque côté de la tête. Dans l'Antiquité, les médecins grecs et romains l'utilisaient déjà pour engourdir les douleurs.", n: 4 },
    { q: "Le poisson-scie, avec son long rostre bordé de dents, est en réalité…", o: ["Une raie", "Un espadon", "Un dauphin"], x: "Le poisson-scie appartient à la famille des raies. Son rostre lui sert à détecter les proies et à les frapper. Il est aujourd'hui gravement menacé.", d: 3, n: 6 },
    { q: "Le vampire des abysses est-il vraiment une pieuvre ou un calmar ?", o: ["Ni l'un ni l'autre : il forme un groupe à part", "C'est une pieuvre", "C'est un calmar"], x: "Le vampire des abysses est le dernier représentant d'un groupe ancien, cousin des pieuvres et des calmars. Malgré son nom, il ne suce pas le sang : il mange les débris qui tombent des eaux supérieures, appelés neige marine.", d: 3, n: 8 },
    { q: "Quelle petite pieuvre des profondeurs a des nageoires qui ressemblent à des oreilles d'éléphant ?", o: ["La pieuvre Dumbo", "La pieuvre géante", "Le poulpe commun"], x: "Elle doit son surnom à l'éléphant volant de Disney. Elle bat de ses nageoires pour se déplacer près du fond, à plusieurs milliers de mètres de profondeur.", k: 1, n: 2 },
    { q: "L'isopode géant des grands fonds est un cousin géant de quel petit animal ?", o: ["Le cloporte", "La fourmi", "L'escargot"], x: "L'isopode géant ressemble à un énorme cloporte et peut dépasser une trentaine de centimètres. Il peut rester très longtemps sans manger, en attendant qu'un animal mort tombe au fond.", n: 4 },
    { q: "Quel poisson des abysses a une bouche si grande qu'il peut avaler des proies presque aussi grosses que lui ?", o: ["Le grandgousier", "Le poisson-clown", "L'hippocampe"], x: "Le grandgousier, ou poisson-pélican, a une immense bouche extensible et un corps très mince. Son nom vient du géant de Rabelais, le père de Gargantua.", d: 3, n: 7 },
    { q: "Quel poisson des profondeurs a des dents si longues qu'elles ne tiennent pas dans sa bouche fermée ?", o: ["Le poisson-vipère", "La sardine", "Le poisson-lune"], x: "Les crocs du poisson-vipère dépassent de sa bouche. Il attire ses proies grâce à des organes lumineux, puis les empale avec ses dents.", n: 5 },
    { q: "Quel ordre d'insectes regroupe les abeilles, les guêpes et les fourmis ?", o: ["Les Hyménoptères", "Les Diptères", "Les Coléoptères"], x: "Le mot Hyménoptères veut dire ailes membraneuses. Beaucoup d'entre eux vivent en sociétés organisées, avec une reine et des ouvrières.", n: 6 },
    { q: "Quel ordre d'insectes regroupe les mouches et les moustiques, qui n'ont que deux ailes ?", o: ["Les Diptères", "Les Odonates", "Les Lépidoptères"], x: "Diptères signifie deux ailes. La seconde paire est remplacée par de minuscules balanciers qui les aident à garder l'équilibre en vol.", n: 6 },
    { q: "À quel ordre appartiennent les sauterelles, les criquets et les grillons ?", o: ["Les Orthoptères", "Les Hémiptères", "Les Dermaptères"], x: "Les Orthoptères ont de puissantes pattes arrière pour sauter. Beaucoup chantent en frottant leurs pattes ou leurs ailes : c'est la stridulation.", n: 6 },
    { q: "À quel ordre appartiennent les libellules et les demoiselles ?", o: ["Les Odonates", "Les Diptères", "Les Orthoptères"], x: "Les larves d'Odonates vivent dans l'eau pendant des mois, voire des années. Les adultes sont d'excellents chasseurs volants, capables de voler en arrière.", n: 7 },
    { q: "À quel ordre d'insectes appartient la mante religieuse ?", o: ["Les Mantoptères", "Les Coléoptères", "Les Hyménoptères"], x: "Les Mantoptères ont des pattes avant ravisseuses, repliées comme pour prier, qui leur servent à capturer leurs proies. Leur tête peut tourner pour regarder par-dessus leur épaule.", d: 3, n: 8 },
    { q: "Comment s'appelle l'ordre des phasmes, ces insectes qui imitent les brindilles ?", o: ["Les Phasmoptères", "Les Blattoptères", "Les Siphonaptères"], x: "Les Phasmoptères se camouflent en bâtons ou en feuilles. Chez certaines espèces, les femelles peuvent pondre des œufs qui se développent sans mâle.", d: 3, n: 8 },
    { q: "Selon la classification actuelle, de quels insectes les termites sont-ils les proches cousins ?", o: ["Des blattes", "Des fourmis", "Des abeilles"], x: "Malgré leur vie en colonies comme les fourmis, les termites sont classés aujourd'hui parmi les Blattoptères, avec les cafards. Ce sont en quelque sorte des blattes sociales.", d: 3, n: 7 },
    { q: "Quel ordre d'insectes regroupe les punaises, les pucerons et les cigales ?", o: ["Les Hémiptères", "Les Odonates", "Les Lépidoptères"], x: "Les Hémiptères ont une bouche en forme de bec piqueur, appelé rostre, avec lequel ils aspirent la sève des plantes ou le sang de leurs proies.", n: 6 },
    { q: "À quel ordre appartiennent les puces, des insectes sans ailes qui sautent très haut ?", o: ["Les Siphonaptères", "Les Diptères", "Les Orthoptères"], x: "Siphonaptères veut dire siphon sans ailes. Une puce peut sauter jusqu'à plus de cent fois sa propre longueur.", d: 3, n: 8 },
    { q: "Le perce-oreille rentre-t-il vraiment dans les oreilles ?", o: ["Non, c'est une vieille légende", "Oui, pour y pondre", "Oui, pour percer les tympans"], x: "Le perce-oreille, de l'ordre des Dermaptères, est inoffensif. Les pinces au bout de son ventre lui servent à se défendre et à déplier ses ailes. La femelle veille sur ses œufs.", k: 1, n: 2 },
    { q: "D'où vient le bleu éclatant des ailes du morpho ?", o: ["De minuscules structures qui reflètent la lumière", "D'un pigment bleu", "D'une poudre de fleurs"], x: "Les écailles du morpho ne contiennent pas de pigment bleu. Leurs microstructures renvoient seulement la lumière bleue : on parle de couleur structurelle.", n: 4 },
    { q: "Quel est le plus grand papillon du monde ?", o: ["L'ornithoptère de la reine Alexandra", "Le monarque", "Le machaon"], x: "Ce papillon de Papouasie-Nouvelle-Guinée peut dépasser vingt-cinq centimètres d'envergure. Il a été nommé en l'honneur de la reine Alexandra du Royaume-Uni. Il est aujourd'hui protégé.", d: 3, n: 7 },
    { q: "Pourquoi le papillon atlas adulte ne vit-il que quelques jours ?", o: ["Il n'a pas de bouche fonctionnelle et ne peut pas se nourrir", "Il est mangé par sa mère", "Il ne supporte pas la lumière"], x: "L'atlas, l'un des plus grands papillons de nuit, vit sur les réserves accumulées par sa chenille. Les bouts de ses ailes ressemblent à des têtes de serpent, pour effrayer les prédateurs.", d: 3, n: 6 },
    { q: "Quel papillon de nuit porte sur son dos un dessin qui rappelle un crâne ?", o: ["Le sphinx tête-de-mort", "Le paon-du-jour", "La piéride du chou"], x: "Le sphinx tête-de-mort peut émettre un petit cri quand on le dérange. Il entre parfois dans les ruches pour voler du miel.", n: 4 },
    { q: "Quel papillon a des ailes transparentes ?", o: ["Le papillon de verre", "Le machaon", "Le citron"], x: "Le papillon de verre vit en Amérique centrale et du Sud. Ses ailes transparentes le rendent difficile à repérer pour les oiseaux.", k: 1, n: 2 },
    { q: "Quel papillon porte sur ses ailes de grandes taches en forme d'yeux ?", o: ["Le paon-du-jour", "Le citron", "La piéride du chou"], x: "Les ocelles du paon-du-jour imitent des yeux. Quand il ouvre brusquement ses ailes, cela surprend les oiseaux qui voulaient le manger.", k: 1, n: 2 },
    { q: "La chenille de quel papillon blanc dévore les feuilles de chou dans les potagers ?", o: ["La piéride du chou", "Le morpho", "Le monarque"], x: "La piéride du chou pond ses œufs jaunes sous les feuilles des choux. Ses chenilles vertes et jaunes peuvent ravager un potager.", k: 1, n: 2 },
    { q: "Quel grand papillon jaune à queues pond souvent sur les carottes et le fenouil du jardin ?", o: ["Le machaon", "Le monarque", "Le vulcain"], x: "La chenille du machaon, verte rayée de noir et de points orange, fait sortir une corne orange odorante quand on la dérange.", n: 4 },
    { q: "Quel papillon migrateur traverse chaque année la Méditerranée entre l'Afrique et l'Europe ?", o: ["La belle-dame", "La piéride du chou", "Le flambé"], x: "Les belles-dames se relaient sur plusieurs générations pour voyager entre l'Afrique tropicale et l'Europe du Nord, sur des milliers de kilomètres.", d: 3, n: 6 },
    { q: "Quel papillon jaune vif, l'un des premiers visibles au printemps, peut vivre près d'un an ?", o: ["Le citron", "Le paon-du-jour", "La belle-dame"], x: "Le citron passe l'hiver immobile sous les feuilles de lierre ou de ronce, sans se cacher. Il fait partie des papillons d'Europe qui vivent le plus longtemps.", d: 3, n: 6 },
    { q: "Quel papillon de nuit vert pâle, vivant en Espagne et dans les Alpes françaises, porte le nom d'une reine d'Espagne ?", o: ["L'isabelle", "La lune de Madagascar", "Le sphinx tête-de-mort"], x: "L'isabelle a été nommée en l'honneur de la reine Isabelle seconde d'Espagne. Elle vit dans les forêts de pins de montagne et elle est protégée.", d: 3, n: 8 },
    { q: "Quel oiseau africain peut rester immobile pendant des heures avant de saisir un poisson avec son bec énorme ?", o: ["Le bec-en-sabot", "Le flamant rose", "Le marabout"], x: "Le bec-en-sabot vit dans les marais d'Afrique de l'Est. Son bec en forme de sabot lui permet d'attraper de gros poissons, comme le protoptère.", n: 4 },
    { q: "Quel puissant rapace d'Amérique du Sud chasse les singes et les paresseux dans la canopée ?", o: ["La harpie féroce", "Le condor des Andes", "Le vautour fauve"], x: "La harpie féroce possède des serres parmi les plus grandes de tous les rapaces. Elle fond sur ses proies à travers les branches de la forêt tropicale.", n: 5 },
    { q: "Quel oiseau aux longues plumes vertes était sacré pour les Mayas et les Aztèques ?", o: ["Le quetzal", "Le toucan", "Le perroquet ara"], x: "Seuls les nobles et les prêtres portaient les plumes du quetzal. Aujourd'hui, c'est l'oiseau national du Guatemala, dont la monnaie s'appelle aussi le quetzal.", n: 4 },
    { q: "Quel grand oiseau coureur d'Australie et de Nouvelle-Guinée porte une griffe redoutable et un casque sur la tête ?", o: ["Le casoar", "L'autruche", "Le nandou"], x: "Le casoar est souvent présenté comme l'oiseau le plus dangereux du monde. Il est en général timide, mais un coup de patte armée de sa griffe en poignard peut blesser gravement.", n: 5 },
    { q: "Quel rapace africain tue les serpents à grands coups de pattes ?", o: ["Le serpentaire, ou messager sagittaire", "Le vautour", "La chouette"], x: "Ce grand oiseau aux longues pattes chasse en marchant dans la savane. Les plumes derrière sa tête rappelleraient les plumes d'oie des secrétaires d'autrefois, d'où son autre nom, le secrétaire.", n: 5 },
    { q: "Quel est l'un des plus grands oiseaux volants du monde, qui plane au-dessus des montagnes d'Amérique du Sud ?", o: ["Le condor des Andes", "L'aigle royal", "La cigogne"], x: "Le condor des Andes peut dépasser trois mètres d'envergure. Il plane des heures sans battre des ailes, porté par les courants d'air chaud. C'est un charognard.", n: 4 },
    { q: "Quel oiseau d'Australie imite à la perfection les bruits qu'il entend, même les appareils photo ?", o: ["L'oiseau-lyre", "Le perroquet gris", "Le corbeau"], x: "Le mâle oiseau-lyre imite les chants d'autres oiseaux, mais aussi des sirènes ou des déclencheurs d'appareil photo. Sa queue, en parade, prend la forme d'une lyre.", n: 4 },
    { q: "Les poussins de quel oiseau d'Amazonie ont des griffes au bout des ailes pour grimper ?", o: ["L'hoazin", "Le toucan", "Le colibri"], x: "Les jeunes hoazins grimpent aux branches à l'aide de ces griffes, qu'ils perdent en grandissant. Cet oiseau digère les feuilles en les faisant fermenter, ce qui lui donne une odeur forte.", d: 3, n: 8 },
    { q: "Dans quelle région du monde vivent la plupart des oiseaux de paradis, célèbres pour leurs parades ?", o: ["En Nouvelle-Guinée", "En Islande", "Au Sahara"], x: "Les mâles paradisiers portent des plumes spectaculaires et dansent pour séduire les femelles. Certaines espèces dégagent une petite scène au sol pour mieux se montrer.", d: 3, n: 7 },
    { q: "Dans la mythologie grecque, quelle est la différence entre Chronos et Cronos ?", o: ["Chronos personnifie le temps, Cronos est le Titan père de Zeus", "Ce sont deux noms du même dieu", "Chronos est romain, Cronos est grec"], x: "On les confond souvent, déjà dans l'Antiquité. Cronos est le Titan qui dévorait ses enfants ; Chronos, avec un h, est la personnification du temps, qui a donné les mots chronologie et chronomètre.", d: 3, n: 8 },
    { q: "Quelle déesse grecque veillait sur le foyer et le feu de la maison ?", o: ["Hestia", "Héra", "Athéna"], x: "Hestia, sœur aînée de Zeus, est la déesse du foyer. On lui offrait souvent la première part des sacrifices. Les Romains l'honoraient sous le nom de Vesta, gardée par les vestales.", n: 4 },
    { q: "Quelle divinité grecque, personnification de la Nuit, était crainte même par Zeus ?", o: ["Nyx", "Gaïa", "Héra"], x: "Dans l'Iliade, Zeus renonce à punir Hypnos parce que celui-ci s'est réfugié auprès de Nyx, et qu'il ne veut pas la contrarier. Nyx est la mère d'Hypnos et de Thanatos.", d: 3, n: 7 },
    { q: "Dans la mythologie grecque, qui sont Hypnos et Thanatos ?", o: ["Les jumeaux du Sommeil et de la Mort", "Deux Cyclopes", "Les fils de Zeus et d'Héra"], x: "Hypnos, le Sommeil, et Thanatos, la Mort douce, sont frères jumeaux, fils de Nyx. Le mot hypnose vient d'Hypnos.", n: 5 },
    { q: "Quel dieu grec des rêves a donné son nom à un médicament contre la douleur ?", o: ["Morphée", "Hypnos", "Hermès"], x: "Morphée prend l'apparence des humains dans les rêves. La morphine, extraite de l'opium, a été nommée d'après lui à cause de son effet endormant. On dit aussi être dans les bras de Morphée.", n: 4 },
    { q: "Quelle déesse grecque punissait l'orgueil et la démesure des humains ?", o: ["Némésis", "Aphrodite", "Déméter"], x: "Némésis rétablit l'équilibre quand quelqu'un se croit au-dessus des autres. Dans certains récits, c'est elle qui punit Narcisse, condamné à tomber amoureux de son propre reflet.", n: 4 },
    { q: "Quelle déesse grecque de la magie était honorée aux carrefours ?", o: ["Hécate", "Athéna", "Hestia"], x: "Hécate est la déesse des carrefours, de la nuit et de la sorcellerie. On la représente parfois avec trois visages, tournés dans trois directions.", n: 4 },
    { q: "Quelle déesse grecque lança la pomme d'or qui provoqua, selon le mythe, la guerre de Troie ?", o: ["Éris", "Héra", "Némésis"], x: "Éris, déesse de la Discorde, jeta une pomme marquée « à la plus belle ». Héra, Athéna et Aphrodite se la disputèrent ; Pâris choisit Aphrodite, qui lui promit Hélène. D'où l'expression pomme de discorde.", n: 5 },
    { q: "Quel dieu grec personnifie le Ciel, époux de Gaïa la Terre ?", o: ["Ouranos", "Érèbe", "Cronos"], x: "Ouranos est le ciel étoilé qui recouvre la Terre. Son fils Cronos le renversa. La planète Uranus porte la forme latine de son nom.", n: 5 },
    { q: "Quel centaure sage et savant fut le maître d'Achille et de nombreux héros ?", o: ["Chiron", "Nessos", "Pholos"], x: "Contrairement aux centaures sauvages, Chiron était doux et savant : il enseignait la médecine, la musique et la chasse. Il éduqua Achille, Jason et Asclépios.", n: 4 },
    { q: "Quels monstres de la mythologie grecque, mi-femmes mi-oiseaux, volaient la nourriture du roi Phinée ?", o: ["Les Harpies", "Les Sirènes", "Les Gorgones"], x: "Les Harpies arrachaient et souillaient la nourriture du devin Phinée. Les Argonautes, compagnons de Jason, l'en délivrèrent.", n: 5 },
    { q: "Dans l'Odyssée, entre quels deux monstres Ulysse doit-il passer dans un détroit ?", o: ["Scylla et Charybde", "Méduse et Cerbère", "Le Minotaure et l'Hydre"], x: "Scylla dévorait les marins depuis son rocher, Charybde avalait la mer en formant un tourbillon. Tomber de Charybde en Scylla, c'est échapper à un danger pour tomber dans un autre.", n: 4 },
    { q: "Quel héros grec tua la Chimère, monté sur le cheval ailé Pégase ?", o: ["Bellérophon", "Persée", "Thésée"], x: "Bellérophon dompta Pégase grâce à une bride d'or offerte par Athéna. Il vainquit la Chimère, monstre crachant le feu, en l'attaquant du ciel.", d: 3, n: 7 },
    { q: "Quelle héroïne grecque, la plus rapide des coureuses, fut battue grâce à des pommes d'or ?", o: ["Atalante", "Artémis", "Pénélope"], x: "Atalante n'acceptait d'épouser que celui qui la battrait à la course. Hippomène laissa tomber trois pommes d'or ; elle s'arrêta pour les ramasser et perdit.", d: 3, n: 7 },
    { q: "Dans la mythologie égyptienne, quelle déesse à tête de lionne était la redoutable déesse de la guerre et des épidémies ?", o: ["Sekhmet", "Bastet", "Hathor"], x: "Sekhmet, la Puissante, pouvait déchaîner la destruction. Selon un mythe, Rê l'arrêta en lui faisant boire de la bière teintée de rouge, qu'elle prit pour du sang.", n: 4 },
    { q: "Quelle déesse égyptienne, souvent représentée avec des cornes de vache, était liée à la joie, à la musique et à l'amour ?", o: ["Hathor", "Nout", "Maât"], x: "Hathor était parfois figurée en vache, ou en femme portant des cornes encadrant un disque solaire. Le temple de Dendérah lui était consacré.", n: 4 },
    { q: "Quel dieu égyptien à tête de crocodile était honoré notamment au Fayoum et à Kom Ombo ?", o: ["Sobek", "Anubis", "Thot"], x: "Sobek était lié au Nil et à la fertilité. Dans certains temples, on élevait des crocodiles sacrés, qu'on momifiait à leur mort.", n: 5 },
    { q: "Quel dieu égyptien des artisans était le grand dieu de Memphis ?", o: ["Ptah", "Seth", "Khonsou"], x: "Ptah, représenté comme un homme emmailloté tenant un sceptre, était le patron des sculpteurs et des artisans. Selon un récit, il créa le monde par la pensée et la parole.", d: 3, n: 8 },
    { q: "Dans la mythologie égyptienne, quelle déesse du ciel avale le soleil le soir pour le faire renaître le matin ?", o: ["Nout", "Isis", "Sekhmet"], x: "Nout est représentée arquée au-dessus de la Terre, son corps couvert d'étoiles. Son époux Geb, le dieu de la Terre, est allongé sous elle.", n: 5 },
    { q: "Quel dieu égyptien prend la forme d'un scarabée qui pousse le soleil dans le ciel ?", o: ["Khépri", "Khonsou", "Atoum"], x: "Les Égyptiens observaient le scarabée rouler sa boule de bouse. Ils imaginaient Khépri poussant de même le disque du soleil levant. L'amulette en scarabée était très répandue.", d: 3, n: 7 },
    { q: "Quel serpent géant attaquait chaque nuit la barque du soleil dans la mythologie égyptienne ?", o: ["Apophis", "Sobek", "Bès"], x: "Apophis, le serpent du chaos, cherchait à engloutir la barque de Rê pendant son voyage nocturne. Seth et d'autres dieux le repoussaient pour que le soleil puisse se lever.", n: 5 },
    { q: "Quel petit dieu égyptien grimaçant protégeait les maisons, les femmes qui accouchaient et les enfants ?", o: ["Bès", "Anubis", "Ptah"], x: "Bès, nain barbu tirant la langue, effrayait les mauvais esprits. On le trouvait sur les lits, les miroirs et les amulettes.", d: 3, n: 8 },
    { q: "Selon les textes funéraires égyptiens, quelle créature dévorait le cœur des défunts jugés indignes ?", o: ["Ammit", "Apophis", "Sobek"], x: "Lors de la pesée du cœur, le cœur du défunt était mis en balance avec la plume de Maât. S'il était trop lourd, Ammit, mi-crocodile, mi-lion, mi-hippopotame, le dévorait.", d: 3, n: 8 },
    { q: "Quelle déesse égyptienne, sœur d'Isis, aida à reconstituer le corps d'Osiris ?", o: ["Nephthys", "Sekhmet", "Hathor"], x: "Nephthys, épouse de Seth, s'allia pourtant à sa sœur Isis pour pleurer et retrouver Osiris. Elle est aussi la mère d'Anubis selon certains récits.", d: 3, n: 7 },
    { q: "Dans la mythologie nordique, quel écureuil fait la navette le long de l'arbre Yggdrasil pour transmettre des insultes ?", o: ["Ratatosk", "Sleipnir", "Nidhögg"], x: "Ratatosk porte les paroles injurieuses entre l'aigle perché au sommet d'Yggdrasil et le dragon Nidhögg, qui ronge ses racines.", d: 3, n: 8 },
    { q: "Dans la mythologie nordique, quel dragon ronge les racines de l'arbre du monde ?", o: ["Nidhögg", "Fenrir", "Jörmungand"], x: "Nidhögg vit sous Yggdrasil et ronge l'une de ses racines. Il se nourrit aussi des cadavres des criminels dans le monde des morts.", d: 3, n: 8 },
    { q: "Dans la mythologie nordique, quelle déesse garde les pommes qui conservent la jeunesse des dieux ?", o: ["Idunn", "Freyja", "Skadi"], x: "Quand le géant Thjazi enleva Idunn, les dieux se mirent à vieillir. Loki dut aller la chercher, transformée en noix, pour réparer sa faute.", n: 5 },
    { q: "Quelle déesse-géante nordique de l'hiver et de la chasse se déplace à skis ?", o: ["Skadi", "Frigg", "Sif"], x: "Skadi épousa le dieu de la mer Njörd. Elle détestait le bruit des vagues, lui le hurlement des loups des montagnes : ils finirent par vivre séparés.", d: 3, n: 8 },
    { q: "Quel dieu nordique de la poésie et de l'éloquence accueille les héros au Valhalla ?", o: ["Bragi", "Tyr", "Heimdall"], x: "Bragi est le dieu des poètes, les scaldes. On dit que des runes étaient gravées sur sa langue. Il est l'époux d'Idunn.", d: 3, n: 8 },
    { q: "Quelle déesse nordique avait de longs cheveux d'or, que Loki coupa par malice ?", o: ["Sif", "Hel", "Skadi"], x: "Pour réparer sa faute, Loki fit forger par des nains une chevelure en or véritable. Dans le même récit, d'autres nains forgèrent le marteau de Thor, Mjöllnir.", n: 5 },
    { q: "Quel dieu nordique de la fertilité possède un navire magique qui peut se plier dans une poche ?", o: ["Freyr", "Odin", "Baldr"], x: "Le navire Skidbladnir a toujours un vent favorable et se replie comme un tissu. Freyr chevauche aussi un sanglier aux soies d'or, Gullinbursti.", d: 3, n: 7 },
    { q: "Quel dieu nordique de la justice siège dans un palais où se règlent tous les conflits ?", o: ["Forseti", "Loki", "Vidar"], x: "Forseti, fils de Baldr, est le dieu de la réconciliation. Son nom signifie celui qui préside. Il est peu présent dans les textes qui nous sont parvenus.", d: 3, n: 8 },
    { q: "Selon les récits japonais du Kojiki, quelle déesse fit sortir Amaterasu de sa grotte en dansant ?", o: ["Ame-no-Uzume", "Izanami", "Inari"], x: "Amaterasu, vexée, s'était cachée dans une grotte et le monde était plongé dans le noir. La danse joyeuse d'Ame-no-Uzume fit rire les dieux ; intriguée, Amaterasu sortit, et la lumière revint.", d: 3, n: 8 },
    { q: "Dans les traditions japonaises, quelle divinité du tonnerre frappe des tambours ?", o: ["Raijin", "Fujin", "Hachiman"], x: "Raijin est souvent représenté entouré d'un cercle de tambours. Son frère Fujin, le dieu du vent, porte un grand sac rempli de vents.", n: 4 },
    { q: "Quel dieu japonais du vent transporte ses vents dans un grand sac ?", o: ["Fujin", "Raijin", "Susanoo"], x: "Fujin et Raijin sont souvent représentés ensemble, notamment sur un célèbre paravent du peintre Tawaraya Sotatsu, au dix-septième siècle.", n: 4 },
    { q: "Dans le folklore japonais, quelle créature de l'eau a une coupelle pleine d'eau sur le crâne ?", o: ["Le kappa", "Le tengu", "Le tanuki"], x: "Si le kappa renverse l'eau de son crâne, il perd ses forces. Il adore les concombres : c'est pourquoi le sushi au concombre s'appelle kappa maki.", n: 4 },
    { q: "Quelle créature du folklore japonais, au long nez ou au bec d'oiseau, vit dans les montagnes ?", o: ["Le tengu", "Le kappa", "L'oni"], x: "Les tengu sont des esprits des montagnes, parfois malicieux, parfois protecteurs. Selon une légende, ils auraient enseigné le sabre au jeune guerrier Minamoto no Yoshitsune.", n: 4 },
    { q: "Quel esprit du folklore japonais, la femme des neiges, apparaît pendant les tempêtes d'hiver ?", o: ["Yuki-onna", "Kitsune", "Jorogumo"], x: "Yuki-onna est une femme pâle, vêtue de blanc, qui apparaît dans le blizzard. Selon les récits, son souffle glacé peut geler les voyageurs perdus.", n: 5 },
    { q: "Dans le folklore japonais, quel animal farceur, souvent représenté avec un chapeau de paille, sait changer d'apparence ?", o: ["Le tanuki", "Le kappa", "Le tengu"], x: "Le tanuki est un vrai animal, le chien viverrin. Dans les contes, il se transforme pour jouer des tours. Ses statues souriantes accueillent les clients devant les restaurants.", n: 4 },
    { q: "Dans le folklore japonais, quel yōkai a un cou qui s'allonge la nuit ?", o: ["La rokurokubi", "Le nurikabe", "Le kappa"], x: "Le jour, la rokurokubi ressemble à une femme ordinaire. La nuit, son cou s'étire démesurément, parfois à son insu.", d: 3, n: 8 },
    { q: "Quel yōkai japonais prend la forme d'un mur invisible qui bloque les voyageurs la nuit ?", o: ["Le nurikabe", "Le tengu", "La yuki-onna"], x: "Le nurikabe barre la route des marcheurs nocturnes. Selon la tradition, il suffit de frapper le bas du mur avec un bâton pour qu'il disparaisse.", d: 3, n: 8 },
    { q: "Selon un mythe chinois, de quoi le monde est-il né quand le géant Pangu mourut ?", o: ["De son corps, qui devint montagnes, rivières et astres", "D'un œuf de dragon", "D'une goutte de pluie"], x: "Pangu sépara le ciel et la terre. À sa mort, son souffle devint le vent, ses yeux le soleil et la lune, son sang les rivières, et son corps les montagnes.", n: 5 },
    { q: "Selon la mythologie chinoise, quelle déesse façonna les premiers humains avec de l'argile jaune ?", o: ["Nüwa", "Chang'e", "Mazu"], x: "Nüwa modela les humains à la main, puis, fatiguée, trempa une corde dans la boue et la secoua pour en créer davantage. Elle répara aussi le ciel brisé avec des pierres de cinq couleurs.", n: 5 },
    { q: "Selon la légende chinoise, qui vit sur la Lune avec un lapin de jade ?", o: ["Chang'e", "Nüwa", "Xi Wangmu"], x: "Chang'e but l'élixir d'immortalité et s'envola jusqu'à la Lune. La Chine a donné son nom à ses sondes d'exploration lunaire. On célèbre cette légende à la fête de la mi-automne.", n: 4 },
    { q: "Selon la légende chinoise, quel archer abattit neuf des dix soleils qui brûlaient la Terre ?", o: ["Hou Yi", "Guan Yu", "Nezha"], x: "Les dix soleils, enfants de l'Empereur céleste, étaient apparus en même temps. Hou Yi en abattit neuf avec ses flèches et n'en laissa qu'un, pour que la Terre ne gèle pas.", n: 5 },
    { q: "Dans le roman chinois Le Voyage vers l'Ouest, quel personnage est le roi des singes ?", o: ["Sun Wukong", "Nezha", "Erlang Shen"], x: "Sun Wukong, né d'un rocher, maîtrise soixante-douze transformations et se déplace sur un nuage. Il a inspiré Son Goku, le héros de Dragon Ball.", n: 4 },
    { q: "Quel général chinois historique de l'époque des Trois Royaumes est vénéré comme dieu de la loyauté ?", o: ["Guan Yu", "Sun Wukong", "Pangu"], x: "Guan Yu, avec son visage rouge et sa longue barbe, est honoré dans de nombreux temples. Il est aussi un personnage majeur du roman Les Trois Royaumes.", d: 3, n: 8 },
    { q: "Quelle déesse de la mer est particulièrement vénérée par les marins du Fujian et de Taïwan ?", o: ["Mazu", "Chang'e", "Nüwa"], x: "Selon la tradition, Mazu était une jeune femme du Fujian qui aidait les marins en détresse. Après sa mort, elle fut honorée comme protectrice des gens de mer. Ses fidèles sont encore très nombreux.", d: 3, n: 8 },
    { q: "Selon la tradition chinoise, quel monstre faisait peur aux villageois au Nouvel An, avant d'être chassé par le rouge et le bruit ?", o: ["Le Nian", "Le Qilin", "Le Pixiu"], x: "Le Nian redoutait la couleur rouge et le vacarme. C'est l'une des explications légendaires des décorations rouges et des pétards du Nouvel An chinois.", n: 5 },
    { q: "Dans la tradition chinoise, quelle créature au corps de cerf et aux écailles apparaît pour annoncer un sage ou une ère de paix ?", o: ["Le qilin", "Le taotie", "Le nian"], x: "Le qilin, parfois appelé licorne chinoise, est un animal bienveillant qui ne marche pas sur l'herbe pour ne pas l'abîmer. Selon la légende, il apparut à la mère de Confucius avant la naissance de celui-ci.", d: 3, n: 7 },
    { q: "Dans la tradition chinoise, quel oiseau merveilleux est souvent associé à l'impératrice ?", o: ["Le fenghuang", "Le qilin", "Le pixiu"], x: "Le fenghuang, souvent traduit par phénix chinois, symbolise l'harmonie et la vertu. Il forme un couple avec le dragon, symbole de l'empereur.", n: 5 },
    { q: "Quelle créature chinoise sans fesses est censée avaler la richesse sans jamais la laisser repartir ?", o: ["Le pixiu", "Le nian", "Le fenghuang"], x: "Selon la tradition, le pixiu se nourrit d'or et d'argent mais ne peut rien rejeter. Ses statuettes sont populaires comme porte-bonheur pour la fortune.", d: 3, n: 8 },
    { q: "Selon la tradition chinoise, combien de queues peut avoir la renarde magique huli jing ?", o: ["Neuf", "Deux", "Cent"], x: "La renarde à neuf queues apparaît dans de nombreux contes, tantôt bienveillante, tantôt trompeuse. Le Japon et la Corée connaissent des créatures proches : le kitsune et le gumiho.", n: 5 },
    { q: "Al-Lat, Al-Uzza et Manat étaient…", o: ["Des déesses vénérées en Arabie avant l'islam", "Des reines de Perse", "Des djinns des Mille et Une Nuits"], x: "Ces trois déesses étaient honorées par plusieurs tribus d'Arabie avant l'islam. Le Coran les mentionne dans la sourate de l'Étoile, pour rejeter leur culte.", d: 3, n: 8 },
    { q: "Selon les sources arabes anciennes, quel dieu avait une grande statue dans la Kaaba avant l'islam ?", o: ["Hubal", "Marduk", "Baal Hammon"], x: "Hubal était l'une des principales divinités de La Mecque préislamique. Selon la tradition musulmane, les idoles de la Kaaba furent détruites lors de la prise de La Mecque.", d: 3, n: 8 },
    { q: "Selon le Coran, de quoi les djinns ont-ils été créés ?", o: ["D'un feu sans fumée", "D'argile", "De lumière"], x: "Selon le Coran, les humains sont créés d'argile, et les djinns d'un feu sans fumée. Ce sont des êtres invisibles, et le Coran précise que certains d'entre eux sont croyants.", n: 4 },
    { q: "Dans les contes des Mille et Une Nuits, quel oiseau gigantesque peut enlever un éléphant ?", o: ["Le rokh", "Le simorgh", "Le phénix"], x: "Le rokh apparaît notamment dans les voyages de Sindbad le marin. Marco Polo en parle aussi dans son récit, en le situant vers Madagascar.", n: 4 },
    { q: "Dans le folklore arabe, quelle créature hante les cimetières et a donné le mot français goule ?", o: ["Le ghoul", "Le marid", "L'ifrit"], x: "La croyance au ghoul existait déjà dans l'Arabie préislamique. Cette créature du désert pouvait changer d'apparence pour attirer les voyageurs.", n: 4 },
    { q: "Dans la cosmologie arabe médiévale, quelle créature géante porte le monde sur son dos au fond des eaux ?", o: ["Bahamut, un immense poisson", "Le rokh", "Un djinn de feu"], x: "Selon des auteurs médiévaux, la Terre reposait sur un ange, lui-même sur un rocher, porté par un taureau, lui-même posé sur Bahamut, un poisson immense. Le jeu Final Fantasy en a fait un dragon.", d: 3, n: 8 },
    { q: "Quel dieu gaulois a donné son nom à Lugdunum, la ville qui est devenue Lyon ?", o: ["Lug", "Dagda", "Brigid"], x: "Lugdunum signifierait la forteresse de Lug, ou la colline lumineuse selon d'autres interprétations. En Irlande, la fête de Lughnasadh, au début du mois d'août, lui était consacrée.", d: 3, n: 7 },
    { q: "Dans la mythologie irlandaise, quel dieu possède un chaudron d'abondance qui ne se vide jamais ?", o: ["Le Dagda", "Lug", "Morrigan"], x: "Le Dagda, le bon dieu, possède aussi une massue qui tue d'un côté et ressuscite de l'autre, et une harpe qui fait changer les saisons.", d: 3, n: 8 },
    { q: "Quelle déesse irlandaise de la guerre prend souvent la forme d'une corneille ?", o: ["La Morrigan", "Brigid", "Danu"], x: "La Morrigan apparaît sur les champs de bataille et annonce la mort des guerriers. Elle est souvent présentée comme une triple déesse.", n: 5 },
    { q: "Selon la tradition hindoue, quelle déesse combattit et vainquit le démon-buffle Mahishasura ?", o: ["Durga", "Lakshmi", "Sarasvati"], x: "Durga, aux nombreux bras armés, monte un lion ou un tigre. Sa victoire est célébrée chaque automne, notamment au Bengale, lors de la grande fête de Durga Puja.", d: 3, n: 7 },
    { q: "Selon la tradition hindoue, quel dieu de la trimurti est chargé de préserver l'univers ?", o: ["Vishnou", "Brahma", "Shiva"], x: "Dans la trimurti, Brahma crée, Vishnou préserve et Shiva détruit pour permettre le renouveau. Selon la tradition, Vishnou descend sur Terre sous diverses formes, les avatars, comme Rama ou Krishna.", n: 4 },
    { q: "Quel roi d'Uruk est le héros de la plus ancienne grande épopée connue ?", o: ["Gilgamesh", "Marduk", "Hammourabi"], x: "L'Épopée de Gilgamesh, écrite sur des tablettes d'argile en Mésopotamie, raconte l'amitié de Gilgamesh et d'Enkidu et sa quête de l'immortalité. Elle contient un récit de déluge.", n: 4 },
    { q: "Selon l'épopée babylonienne de la Création, quel dieu vainquit Tiamat et forma le monde avec son corps ?", o: ["Marduk", "Enlil", "Gilgamesh"], x: "Dans l'Enuma Elish, Marduk tue Tiamat, déesse de l'eau salée, et coupe son corps en deux pour faire le ciel et la terre. Il devint le grand dieu de Babylone.", d: 3, n: 7 },
    { q: "Quelle déesse mésopotamienne a donné son nom à une célèbre porte bleue de Babylone ?", o: ["Ishtar", "Tiamat", "Ninhursag"], x: "La porte d'Ishtar, couverte de briques bleues ornées de lions, de taureaux et de dragons, a été reconstituée au musée de Pergame, à Berlin. Ishtar était appelée Inanna par les Sumériens.", n: 4 },
    { q: "Quel dieu sumérien des eaux douces et de la sagesse prévint les humains du déluge selon certains récits ?", o: ["Enki", "Enlil", "Marduk"], x: "Enki, appelé Ea par les Akkadiens, était rusé et bienveillant envers les humains. Dans plusieurs récits, il avertit un homme sage de construire un bateau pour survivre au déluge.", d: 3, n: 8 },
    { q: "Quel dieu aztèque est représenté comme un serpent à plumes ?", o: ["Quetzalcoatl", "Tlaloc", "Huitzilopochtli"], x: "Quetzalcoatl réunit le quetzal, l'oiseau aux plumes précieuses, et le serpent. Il était lié au vent, à la connaissance et aux arts. Les Mayas honoraient un dieu proche, Kukulkan.", n: 4 },
    { q: "Selon la tradition aztèque, quel dieu indiqua l'emplacement de Tenochtitlan par un aigle posé sur un cactus ?", o: ["Huitzilopochtli", "Tlaloc", "Quetzalcoatl"], x: "Les Mexicas devaient s'installer là où ils verraient un aigle sur un figuier de Barbarie. Cette image figure aujourd'hui sur le drapeau du Mexique.", d: 3, n: 7 },
    { q: "Quel dieu aztèque de la pluie avait un temple au sommet du Templo Mayor, à côté de celui du dieu de la guerre ?", o: ["Tlaloc", "Quetzalcoatl", "Xipe Totec"], x: "Le Templo Mayor de Tenochtitlan portait deux sanctuaires : l'un pour Tlaloc, dieu de la pluie, l'autre pour Huitzilopochtli. Ses ruines sont au cœur de Mexico.", d: 3, n: 7 },
    { q: "À Chichén Itzá, quel phénomène voit-on sur la pyramide de Kukulkan aux équinoxes ?", o: ["L'ombre d'un serpent qui semble descendre l'escalier", "Un arc-en-ciel au sommet", "La pyramide qui change de couleur"], x: "Aux équinoxes, le soleil couchant dessine des triangles d'ombre sur l'escalier, qui rejoignent une tête de serpent sculptée en bas. On dirait un serpent qui descend de la pyramide.", n: 4 },
    { q: "Quel dieu maya de la pluie frappe les nuages avec sa hache pour faire tomber l'eau ?", o: ["Chaac", "Kukulkan", "Itzamna"], x: "Chaac était essentiel pour les agriculteurs mayas. Son visage au long nez recourbé orne de nombreux bâtiments, notamment dans la région du Puuc, au Yucatán.", d: 3, n: 7 },
    { q: "Quelle fête inca en l'honneur du dieu Soleil est encore célébrée chaque juin à Cuzco ?", o: ["L'Inti Raymi", "Le Día de Muertos", "Le carnaval de Rio"], x: "L'Inti Raymi, la fête du Soleil, a lieu au solstice d'hiver de l'hémisphère Sud. Elle est rejouée chaque année devant les murailles de Sacsayhuamán.", n: 4 },
    { q: "Quelle déesse andine de la Terre mère reçoit encore des offrandes dans les Andes ?", o: ["La Pachamama", "Ix Chel", "Mama Quilla"], x: "La Pachamama est honorée par de nombreux habitants des Andes, souvent aux côtés de la foi chrétienne. On lui offre des feuilles de coca, de la nourriture ou quelques gouttes de boisson versées sur le sol.", n: 4 },
    { q: "Selon la tradition inca, quel dieu créateur serait sorti du lac Titicaca ?", o: ["Viracocha", "Inti", "Quetzalcoatl"], x: "Selon les récits, Viracocha émergea du lac Titicaca, créa le soleil, la lune et les étoiles, puis façonna les humains avant de disparaître vers l'océan.", d: 3, n: 8 },
    { q: "Dans les contes slaves, dans quoi vit la sorcière Baba Yaga ?", o: ["Dans une isba montée sur des pattes de poule", "Dans une tour de glace", "Au fond d'un lac"], x: "La maison de Baba Yaga peut tourner sur elle-même. La sorcière se déplace dans un mortier qu'elle dirige avec un pilon. Elle est parfois terrible, parfois de bon conseil.", n: 4 },
    { q: "Quel dieu slave du tonnerre était associé au chêne ?", o: ["Perun", "Veles", "Svarog"], x: "Perun, armé de sa hache ou de ses éclairs, combattait Veles, dieu lié aux eaux, au bétail et au monde souterrain. Leur affrontement expliquait les orages.", d: 3, n: 8 },
    { q: "Dans la poésie persane, quel oiseau merveilleux est le but du voyage dans La Conférence des oiseaux d'Attar ?", o: ["Le Simorgh", "Le rokh", "Le phénix"], x: "Dans ce poème du douzième siècle, des milliers d'oiseaux partent chercher le Simorgh. Seuls trente arrivent, et découvrent qu'ils sont eux-mêmes le Simorgh : en persan, si morgh veut dire trente oiseaux.", d: 3, n: 8 },
    { q: "Selon le zoroastrisme, religion née en Iran ancien, quel est le nom du dieu suprême ?", o: ["Ahura Mazda", "Anahita", "Mithra"], x: "Ahura Mazda, le Seigneur Sagesse, est le dieu bon et créateur selon l'enseignement de Zarathoustra. Le zoroastrisme est encore pratiqué aujourd'hui, notamment en Iran et par les Parsis en Inde.", n: 5 },
    { q: "Selon la tradition yoruba, quelle divinité est liée au fer, aux forgerons et à la guerre ?", o: ["Ogun", "Oshun", "Yemoja"], x: "Ogun ouvre les chemins à la machette. Aujourd'hui, les chauffeurs, mécaniciens et tous ceux qui travaillent le métal l'honorent parfois comme leur protecteur.", d: 3, n: 8 },
    { q: "Au Brésil, quelle divinité d'origine yoruba, Iemanjá, reçoit des offrandes de fleurs jetées dans la mer ?", o: ["Yemoja", "Shango", "Ogun"], x: "Yemoja est liée à la mer et à la maternité. Au Brésil, elle est appelée Iemanjá ; à Salvador de Bahia, une grande fête lui est consacrée chaque année, le deux février.", d: 3, n: 8 },
    { q: "Selon la tradition yoruba, quelle divinité est associée à la rivière Osun et à son bosquet sacré, inscrit à l'Unesco ?", o: ["Oshun", "Shango", "Ogun"], x: "Le bosquet sacré d'Osun-Osogbo, au Nigéria, est l'une des dernières forêts sacrées des Yorubas. Chaque année, un grand festival y célèbre Oshun, divinité de l'eau douce, de l'amour et de la fertilité.", d: 3, n: 8 },
    { q: "Quel orisha yoruba du tonnerre aurait été autrefois un roi de la cité d'Oyo ?", o: ["Shango", "Ogun", "Oshun"], x: "Selon la tradition, Shango fut un roi puissant d'Oyo, devenu divinité du tonnerre et de la foudre. Son symbole est une hache double.", d: 3, n: 8 },
    { q: "Dans les traditions amazighes, qui est Anzar ?", o: ["Le dieu de la pluie", "Le dieu de la guerre", "Un roi du désert"], x: "Dans certaines régions d'Afrique du Nord, lors des sécheresses, on promenait une louche habillée en mariée, appelée Taghonja, en chantant pour demander la pluie à Anzar. Ce rite, plus ancien que l'islam, a survécu dans le folklore.", d: 3, n: 8 },
    { q: "Dans les mythes polynésiens, quel héros rusé aurait pêché des îles avec un hameçon magique ?", o: ["Maui", "Tangaroa", "Pele"], x: "Selon les récits, Maui tira de l'océan des îles entières, dont l'île du Nord de la Nouvelle-Zélande. Il aurait aussi capturé le soleil pour le forcer à ralentir sa course.", n: 4 },
    { q: "Selon la tradition hawaïenne, quelle déesse vit dans le volcan Kīlauea ?", o: ["Pele", "Sedna", "Hina"], x: "Pele est la déesse des volcans et du feu. Les fins filaments de verre volcanique qu'emporte le vent sont appelés cheveux de Pele, même par les géologues.", n: 4 },
    { q: "Selon la légende coréenne de Dangun, en quoi un ours fut-il changé après une longue épreuve dans une grotte ?", o: ["En femme", "En montagne", "En dragon"], x: "Un ours et un tigre voulaient devenir humains. Ils devaient rester à l'abri du soleil en ne mangeant que de l'ail et de l'armoise. Le tigre abandonna, l'ours réussit et devint une femme, mère de Dangun, fondateur légendaire du premier royaume coréen.", n: 5 },
    { q: "Dans le folklore coréen, quelles créatures espiègles possèdent un gourdin magique ?", o: ["Les dokkaebi", "Les gumiho", "Les kappa"], x: "Les dokkaebi sont des lutins coréens, souvent plus farceurs que méchants. Leur gourdin peut faire apparaître des objets. Ils aiment les jeux et la lutte.", n: 5 },
    { q: "Selon la tradition inuit, quels animaux sont nés des doigts de Sedna, la déesse de la mer ?", o: ["Les phoques et les baleines", "Les ours et les loups", "Les oiseaux"], x: "Sedna, précipitée dans la mer, s'accrocha au bateau ; ses doigts coupés devinrent les animaux marins. Les chasseurs devaient la respecter pour qu'elle les laisse pêcher. Un petit astre lointain du système solaire porte son nom.", n: 5 },
    { q: "Dans le folklore irlandais, quel petit cordonnier cache un chaudron d'or au pied de l'arc-en-ciel ?", o: ["Le leprechaun", "La banshee", "Le kelpie"], x: "Le leprechaun est vêtu de vert dans l'imagerie moderne. Si on l'attrape, il promet son trésor, mais il est très rusé pour s'échapper.", k: 1, n: 2 },
    { q: "Dans le folklore irlandais, quel esprit féminin annonce une mort par ses cris et ses lamentations ?", o: ["La banshee", "La selkie", "La dryade"], x: "Banshee vient de l'irlandais bean sí, la femme des tertres féeriques. On disait qu'elle pleurait pour les grandes familles irlandaises avant un décès.", n: 4 },
    { q: "Dans les légendes bretonnes, quels petits êtres dansent la nuit autour des menhirs et des dolmens ?", o: ["Les korrigans", "Les trolls", "Les leprechauns"], x: "Les korrigans peuvent être farceurs ou dangereux pour les voyageurs qui les dérangent. Ils seraient les gardiens des anciens trésors cachés sous les pierres.", n: 4 },
    { q: "Selon la légende, quelle fée se transformait en serpent le samedi et fonda la famille de Lusignan ?", o: ["Mélusine", "Viviane", "Morgane"], x: "Mélusine avait fait promettre à son mari, Raymondin, de ne jamais la voir le samedi. Quand il l'espionna et vit sa queue de serpent, elle s'envola sous la forme d'un dragon.", d: 3, n: 7 },
    { q: "Dans la mythologie grecque, quelles nymphes vivent dans les arbres ?", o: ["Les dryades", "Les naïades", "Les néréides"], x: "Les dryades sont liées aux arbres, à l'origine surtout aux chênes. Les naïades vivent dans les sources et rivières, et les néréides dans la mer.", n: 4 },
    { q: "Comment appelle-t-on les cinquante filles de Nérée, nymphes de la mer ?", o: ["Les néréides", "Les dryades", "Les muses"], x: "Les néréides accompagnent les dieux marins. La plus célèbre, Thétis, est la mère d'Achille. Une autre, Amphitrite, épousa Poséidon.", d: 3, n: 7 },
    { q: "Selon les écrits de l'alchimiste Paracelse, quels esprits sont liés à l'élément air ?", o: ["Les sylphes", "Les gnomes", "Les ondines"], x: "Au seizième siècle, Paracelse associa chaque élément à des esprits : les gnomes à la terre, les ondines à l'eau, les sylphes à l'air et les salamandres au feu.", d: 3, n: 8 },
    { q: "Dans le folklore scandinave, que risque un troll exposé à la lumière du soleil ?", o: ["Il se change en pierre", "Il devient minuscule", "Il devient gentil"], x: "Selon de nombreuses légendes, les trolls sont pétrifiés par le soleil. Certains rochers aux formes étranges de Norvège sont présentés comme des trolls changés en pierre.", n: 4 },
    { q: "Quel métal doit son nom au kobold, un lutin des mines du folklore allemand ?", o: ["Le cobalt", "Le zinc", "Le nickel"], x: "Les mineurs allemands accusaient les kobolds de remplacer l'argent par un minerai sans valeur et dangereux. Ce minerai contenait du cobalt, qui hérita du nom de ces lutins.", d: 3, n: 7 },
    { q: "Dans le folklore écossais, quelle créature des lacs prend l'apparence d'un cheval pour noyer ses cavaliers ?", o: ["Le kelpie", "La selkie", "La banshee"], x: "Le kelpie invite les voyageurs à monter sur son dos, puis plonge au fond de l'eau. Sa peau devient collante pour qu'on ne puisse pas descendre.", n: 4 },
    { q: "Dans les légendes des îles écossaises et des îles Féroé, quelles créatures sont des phoques capables de devenir humains en retirant leur peau ?", o: ["Les selkies", "Les kelpies", "Les sirènes"], x: "Dans de nombreux contes, un pêcheur cache la peau d'une selkie pour la forcer à l'épouser. Le jour où elle retrouve sa peau, elle retourne à la mer.", n: 5 },
    { q: "Dans le folklore japonais, que signifie le mot yōkai ?", o: ["Un être surnaturel ou étrange", "Un samouraï fantôme", "Un dragon des mers"], x: "Yōkai désigne une grande famille de créatures étranges : kappa, tengu, kitsune, nurikabe et bien d'autres. Le mangaka Shigeru Mizuki les a rendus très populaires au vingtième siècle.", n: 4 },
    { q: "Quelle entreprise américaine a vendu la toute première console de jeux de salon, l'Odyssey ?", o: ["Magnavox", "Atari", "Nintendo"], x: "La Magnavox Odyssey est sortie en mille neuf cent soixante-douze. Elle avait été imaginée par l'ingénieur Ralph Baer, souvent appelé le père de la console de salon.", d: 3, n: 8 },
    { q: "D'où vient le nom de l'ancien fabricant de consoles Coleco ?", o: ["De Connecticut Leather Company, une entreprise de cuir", "D'une marque de colle", "Du nom de son fondateur"], x: "Avant de fabriquer la ColecoVision, Coleco travaillait le cuir, puis les jouets. Beaucoup d'entreprises de jeux vidéo ont commencé dans un tout autre domaine.", d: 3, n: 8 },
    { q: "Quelle console Nintendo de mille neuf cent quatre-vingt-quinze affichait des images rouges en relief et fut un échec ?", o: ["Le Virtual Boy", "La GameCube", "La Wii"], x: "Le Virtual Boy se posait sur une table et on y collait les yeux. Ses images rouges et noires fatiguaient la vue : il fut arrêté au bout d'environ un an.", d: 3, n: 7 },
    { q: "Quelle est la console de salon la plus vendue de tous les temps ?", o: ["La PlayStation deux", "La Wii", "La Xbox trois cent soixante"], x: "La PlayStation deux de Sony, sortie en deux mille, s'est vendue à plus de cent cinquante millions d'exemplaires. Elle servait aussi de lecteur DVD, ce qui a fait son succès.", n: 4 },
    { q: "Quel projet abandonné a donné naissance à la première PlayStation ?", o: ["Un lecteur de CD pour une console Nintendo", "Un baladeur de musique", "Un téléphone portable"], x: "Sony devait fabriquer un lecteur de CD pour la Super Nintendo. Le partenariat a été rompu, et Sony a développé sa propre console, sortie au Japon en mille neuf cent quatre-vingt-quatorze.", d: 3, n: 7 },
    { q: "Quelle console de Sega, sortie en mille neuf cent quatre-vingt-dix-huit au Japon, fut sa dernière console de salon ?", o: ["La Dreamcast", "La Mega Drive", "La Saturn"], x: "La Dreamcast était en avance, avec un modem pour jouer en ligne. Mais face à la PlayStation deux, Sega cessa de fabriquer des consoles et devint uniquement éditeur de jeux.", d: 3, n: 7 },
    { q: "Quelle console de Nintendo a été la première à proposer deux écrans, dont un tactile ?", o: ["La Nintendo DS", "La Game Boy Color", "La Wii U"], x: "La Nintendo DS est sortie en deux mille quatre. Ses deux écrans et son stylet ont permis des jeux nouveaux, comme Nintendogs ou Brain Training. C'est l'une des consoles les plus vendues de l'histoire.", n: 4 },
    { q: "Quelle particularité avait la manette de la Wii ?", o: ["Elle détectait les mouvements du joueur", "Elle avait un écran géant", "Elle se branchait sur la télévision par un tuyau"], x: "La Wiimote permettait de jouer au tennis ou au bowling en faisant les gestes. La Wii a ainsi attiré des joueurs de tous âges et dépassé cent millions d'exemplaires vendus.", n: 4 },
    { q: "Quelle console portable de Nintendo permettait de voir des images en relief sans lunettes ?", o: ["La Nintendo trois DS", "La Game Boy Advance", "La PS Vita"], x: "La Nintendo trois DS, sortie en deux mille onze, utilisait un écran spécial qui envoyait une image différente à chaque œil.", d: 3, n: 6 },
    { q: "Quel accessoire de la Xbox permettait de jouer sans manette, en bougeant tout son corps devant une caméra ?", o: ["Le Kinect", "La Wiimote", "L'EyeToy"], x: "Le Kinect, sorti en deux mille dix, repérait les mouvements et la voix des joueurs. Il a été très utilisé ensuite par des chercheurs et des artistes, grâce à sa caméra de profondeur.", d: 3, n: 6 },
    { q: "Quel jeu de tir accompagnait la sortie de la toute première Xbox, en deux mille un ?", o: ["Halo", "Call of Duty", "Doom"], x: "Halo : Combat Evolved, avec son héros le Master Chief, est devenu la série emblématique de Microsoft. Il a montré qu'un jeu de tir pouvait très bien se jouer à la manette.", n: 4 },
    { q: "Quelle console de Sony a été la première à lire les disques Blu-ray ?", o: ["La PlayStation trois", "La PSP", "La PlayStation deux"], x: "La PlayStation trois, sortie en deux mille six, a beaucoup aidé le Blu-ray à l'emporter face à son concurrent, le HD DVD.", d: 3, n: 6 },
    { q: "Quel éditeur japonais a créé la série Metal Gear et le célèbre code secret haut, haut, bas, bas ?", o: ["Konami", "Sega", "Bandai Namco"], x: "Le code Konami, haut haut bas bas gauche droite gauche droite B A, donnait des bonus dans le jeu Gradius, puis trente vies dans Contra. Il est devenu une blague culte, caché dans de nombreux sites et jeux.", n: 4 },
    { q: "Quelles deux grandes séries de jeux de rôle japonais se sont retrouvées chez le même éditeur après une fusion en deux mille trois ?", o: ["Final Fantasy et Dragon Quest", "Zelda et Mario", "Pac-Man et Tekken"], x: "Square, créateur de Final Fantasy, et Enix, éditeur de Dragon Quest, ont fusionné pour former Square Enix. Les deux séries étaient auparavant de grandes rivales.", n: 4 },
    { q: "Quel studio a créé Crash Bandicoot, Uncharted et The Last of Us ?", o: ["Naughty Dog", "Insomniac Games", "Guerrilla Games"], x: "Naughty Dog, studio californien racheté par Sony, est réputé pour ses jeux très cinématographiques. The Last of Us a été adapté en série télévisée.", n: 4 },
    { q: "Dans la série God of War, quel personnage principal combat les dieux grecs, puis les dieux nordiques ?", o: ["Kratos", "Link", "Geralt"], x: "Kratos, le guerrier spartiate, affronte d'abord l'Olympe. Dans le jeu de deux mille dix-huit, il vit dans le monde nordique avec son fils Atreus. Son nom vient d'une divinité grecque de la puissance.", n: 4 },
    { q: "Quel studio japonais a créé Dark Souls et Elden Ring, réputés pour leur grande difficulté ?", o: ["FromSoftware", "Capcom", "Nintendo"], x: "Elden Ring, sorti en deux mille vingt-deux, a été conçu par Hidetaka Miyazaki avec la participation de l'écrivain George R. R. Martin, auteur de la saga adaptée en Game of Thrones.", n: 4 },
    { q: "De quel pays vient le studio CD Projekt Red, créateur de The Witcher ?", o: ["La Pologne", "La Suède", "Le Canada"], x: "The Witcher est adapté des romans de l'écrivain polonais Andrzej Sapkowski, qui racontent les aventures du sorceleur Geralt de Riv. Le studio a aussi créé Cyberpunk deux mille soixante-dix-sept.", n: 4 },
    { q: "Quel studio a créé Half-Life, Portal et la plateforme de vente de jeux Steam ?", o: ["Valve", "Epic Games", "Blizzard"], x: "Valve, fondé par d'anciens employés de Microsoft, a lancé Steam en deux mille trois. Cette boutique en ligne est devenue la plus grande plateforme de jeux sur ordinateur.", n: 4 },
    { q: "Quel studio a créé Fortnite et le moteur graphique Unreal Engine ?", o: ["Epic Games", "Valve", "Mojang"], x: "L'Unreal Engine sert à fabriquer de nombreux jeux, mais aussi des décors virtuels pour le cinéma et les séries, comme The Mandalorian.", n: 4 },
    { q: "Quel petit studio suédois a créé Minecraft avant d'être racheté par Microsoft ?", o: ["Mojang", "Supercell", "Remedy"], x: "Minecraft a été imaginé par Markus Persson, surnommé Notch. Microsoft a racheté Mojang en deux mille quatorze pour environ deux milliards et demi de dollars.", n: 4 },
    { q: "De quel pays vient Supercell, le créateur de Clash of Clans et Brawl Stars ?", o: ["La Finlande", "Le Japon", "Le Brésil"], x: "Supercell est installé à Helsinki. La Finlande est un grand pays du jeu vidéo : Angry Birds et la série Max Payne y ont aussi vu le jour.", d: 3, n: 6 },
    { q: "Quel studio belge a créé Baldur's Gate trois, élu jeu de l'année en deux mille vingt-trois ?", o: ["Larian Studios", "Ubisoft", "Remedy"], x: "Larian Studios, fondé à Gand par Swen Vincke, est spécialisé dans les jeux de rôle. Baldur's Gate trois est inspiré des règles du jeu de rôle sur table Donjons et Dragons.", d: 3, n: 7 },
    { q: "Quel jeu de Studio MDHR imite les dessins animés américains des années trente ?", o: ["Cuphead", "Hollow Knight", "Celeste"], x: "Toutes les animations de Cuphead ont été dessinées à la main, à la manière des studios Fleischer. Le jeu est célèbre pour ses combats de boss très difficiles.", d: 3, n: 7 },
    { q: "Quel petit studio australien a créé Hollow Knight, peuplé d'insectes chevaliers ?", o: ["Team Cherry", "Mojang", "Supercell"], x: "Team Cherry ne comptait que quelques personnes. Hollow Knight a été financé en partie par les joueurs sur internet. Sa suite, Silksong, est sortie en deux mille vingt-cinq.", d: 3, n: 7 },
    { q: "Quel studio français a créé Heavy Rain et Detroit : Become Human ?", o: ["Quantic Dream", "Ubisoft", "Dontnod"], x: "Quantic Dream, fondé par David Cage, réalise des jeux narratifs où les choix du joueur changent l'histoire. Les acteurs y sont filmés en capture de mouvement.", d: 3, n: 7 },
    { q: "Comment s'appelle le grand tournoi annuel du jeu Dota deux, célèbre pour ses récompenses géantes ?", o: ["The International", "Les Worlds", "La Coupe du monde"], x: "La cagnotte de The International a longtemps été alimentée par les achats des joueurs dans le jeu. En deux mille vingt et un, elle a dépassé quarante millions de dollars.", d: 3, n: 7 },
    { q: "Dans quel jeu e-sport les joueurs pilotent-ils des voitures pour pousser un énorme ballon dans le but ?", o: ["Rocket League", "Valorant", "Overwatch"], x: "Rocket League, du studio Psyonix, mélange football et voitures volantes. Ses championnats attirent des joueurs du monde entier.", k: 1, n: 2 },
    { q: "Quel éditeur a créé League of Legends et Valorant ?", o: ["Riot Games", "Blizzard", "Valve"], x: "Riot Games, basé à Los Angeles, appartient au géant chinois Tencent. Le championnat du monde de League of Legends, les Worlds, est l'un des événements e-sport les plus regardés.", n: 4 },
    { q: "Dans quel pays StarCraft est-il devenu, au début des années deux mille, un véritable sport national ?", o: ["La Corée du Sud", "Le Mexique", "L'Italie"], x: "En Corée du Sud, des chaînes de télévision diffusaient les matchs de StarCraft et les meilleurs joueurs devenaient des stars. Le pays a joué un rôle de pionnier pour l'e-sport.", d: 3, n: 7 },
    { q: "De quel film japonais le genre battle royale, popularisé par PUBG et Fortnite, tire-t-il son nom ?", o: ["Battle Royale", "Akira", "Le Voyage de Chihiro"], x: "Battle Royale, sorti en l'an deux mille, met en scène des élèves forcés de s'affronter sur une île. Les jeux en ont repris l'idée : le dernier survivant gagne.", d: 3, n: 7 },
    { q: "Dans quelle région du monde Mobile Legends, jeu e-sport sur téléphone, est-il extrêmement populaire ?", o: ["En Asie du Sud-Est", "En Scandinavie", "En Amérique du Sud"], x: "En Indonésie et aux Philippines, Mobile Legends remplit des salles et ses joueurs professionnels sont des célébrités. Le jeu sur téléphone y est plus répandu que sur ordinateur.", d: 3, n: 7 },
    { q: "Lequel de ces poissons vit en rivière ?", o: ["La truite", "Le thon", "La sardine"], x: "La truite vit en eau douce. Le thon et la sardine vivent en mer.", k: 1, n: 1 },
    { q: "Lequel de ces animaux est un mammifère ?", o: ["Le dauphin", "Le requin", "Le thon"], x: "Le dauphin respire de l'air et allaite ses petits : c'est un mammifère.", k: 1, n: 1 },
    { q: "Lequel de ces poissons pêche-t-on en Méditerranée ?", o: ["La dorade", "Le brochet", "La carpe"], x: "La dorade vit en mer. Le brochet et la carpe vivent dans les lacs et les rivières.", n: 3 },
    { q: "Quel est le plus grand animal du monde ?", o: ["La baleine bleue", "L'éléphant", "Le requin blanc"], x: "La baleine bleue peut atteindre près de trente mètres de long.", k: 1, n: 1 },
    { q: "Quel animal construit des barrages sur les rivières ?", o: ["Le castor", "La loutre", "Le hérisson"], x: "Le castor coupe des branches avec ses dents et bâtit des barrages.", k: 1, n: 1 },
    { q: "Où le saumon pond-il ses œufs ?", o: ["En rivière", "En pleine mer", "Dans un lac salé"], x: "Le saumon remonte la rivière où il est né pour y pondre.", n: 3 },
    { q: "Quel est le plus long fleuve de France ?", o: ["La Loire", "La Seine", "Le Rhône"], x: "La Loire mesure environ mille kilomètres. Elle naît au mont Gerbier-de-Jonc, en Ardèche, et se jette dans l'océan Atlantique près de Saint-Nazaire.", n: 3 },
    { q: "Combien de cœurs a une pieuvre ?", o: ["Trois", "Un", "Deux"], x: "La pieuvre a trois cœurs, et son sang est bleu.", k: 1, n: 1 },
    { q: "Quel oiseau sait voler en marche arrière ?", o: ["Le colibri", "L'aigle", "Le pigeon"], x: "Le colibri bat des ailes si vite qu'il peut faire du surplace, et même reculer.", k: 1, n: 1 },
    { q: "Quelle mer borde le sud de la France ?", o: ["La Méditerranée", "La mer du Nord", "La mer Baltique"], x: "La Méditerranée baigne la Provence, l'Occitanie et la Corse.", k: 1, n: 1 },
    { q: "Quel arbre à aiguilles perd ses aiguilles à l'automne ?", o: ["Le mélèze", "Le sapin", "Le pin"], x: "Le mélèze est un conifère, mais il perd ses aiguilles chaque automne.", d: 3, n: 5 },
    { q: "Quel est le lac le plus profond du monde ?", o: ["Le lac Baïkal", "Le lac Léman", "Le lac Victoria"], x: "Le lac Baïkal, en Russie, dépasse mille six cents mètres de profondeur.", d: 3, n: 5 },
    { q: "Combien de pattes a une araignée ?", o: ["Huit", "Six", "Dix"], x: "L'araignée a huit pattes ; les insectes, eux, en ont six.", k: 1, n: 1 },
    { q: "Quelle planète est la plus proche du Soleil ?", o: ["Mercure", "Vénus", "Mars"], x: "Mercure est aussi la plus petite planète. Presque sans atmosphère pour garder la chaleur, elle est brûlante le jour et glaciale la nuit.", k: 1, n: 1 },
    { q: "En quelle année l'homme a-t-il marché sur la Lune pour la première fois ?", o: ["1969", "1959", "1979"], s: [/soixante neuf|69/, /cinquante neuf|59/, /soixante dix neuf|79/], x: "C'était en juillet mille neuf cent soixante-neuf. Environ six cents millions de personnes ont suivi l'événement en direct à la télévision.", n: 3 },
    { q: "Lequel de ces mammifères pond des œufs ?", o: ["L'ornithorynque", "La chauve-souris", "Le dauphin"], x: "L'ornithorynque, en Australie, pond des œufs, puis la maman allaite ses petits comme tous les mammifères. Avec l'échidné, il fait partie des très rares mammifères pondeurs.", n: 3 },
    { q: "Lequel de ces poissons vit dans les lacs et les rivières ?", o: ["Le brochet", "Le mérou", "L'espadon"], x: "Le brochet vit en eau douce. Le mérou et l'espadon vivent en mer.", k: 1, n: 1 },
    { q: "Quel est le plus grand océan du monde ?", o: ["Le Pacifique", "L'Atlantique", "L'océan Indien"], x: "Le Pacifique est le plus grand et le plus profond des océans.", k: 1, n: 1 },
    { q: "Comment respirent les poissons ?", o: ["Avec des branchies", "Avec des poumons", "Par la peau seulement"], x: "Les branchies sont de fines lamelles pleines de petits vaisseaux sanguins : l'eau passe dessus, et l'oxygène qu'elle contient passe dans le sang du poisson.", k: 1, n: 1 },
    { q: "Où grandit le têtard ?", o: ["Dans l'eau", "Dans un arbre", "Sous la terre"], x: "Le têtard vit dans l'eau et respire avec des branchies, comme un poisson. Peu à peu, ses pattes poussent, sa queue disparaît, et il devient une grenouille qui respire avec des poumons.", k: 1, n: 1 },
    { q: "Quel poisson est surnommé le requin d'eau douce ?", o: ["Le brochet", "La truite", "La carpe"], x: "Le brochet est un grand chasseur des lacs et des rivières.", n: 3 },
    { q: "Qui a peint la Joconde ?", o: ["Léonard de Vinci", "Picasso", "Monet"], x: "Léonard de Vinci l'a peinte au début du seizième siècle. Il y a travaillé pendant des années et l'a gardée avec lui jusqu'à la fin de sa vie.", k: 1, n: 1 },
    { q: "Quel est le seul mammifère capable de vraiment voler ?", o: ["La chauve-souris", "L'écureuil volant", "Le pingouin"], x: "L'écureuil volant plane seulement ; la chauve-souris, elle, vole vraiment.", n: 3 },
    { q: "Quel est l'animal terrestre le plus rapide ?", o: ["Le guépard", "Le lion", "Le cheval"], x: "Le guépard peut dépasser cent kilomètres heure, sur une courte distance.", k: 1, n: 1 },
    { q: "Quel animal a une trompe ?", o: ["L'éléphant", "Le rhinocéros", "L'hippopotame"], x: "L'éléphant se sert de sa trompe pour respirer, boire, sentir et attraper sa nourriture.", k: 1, n: 1 },
    { q: "Combien de bosses a le dromadaire ?", o: ["Une", "Deux", "Trois"], s: [/ (une?|1) /, / (deux|2) /, / (trois|3) /], x: "Le dromadaire a une bosse ; le chameau en a deux.", k: 1, n: 1 },
    { q: "Que mange surtout le panda géant ?", o: ["Du bambou", "Du poisson", "Des fruits"], x: "Le panda géant passe une grande partie de la journée à mâcher du bambou.", k: 1, n: 1 },
    { q: "Comment s'appelle le petit de la vache ?", o: ["Le veau", "Le poulain", "L'agneau"], x: "Le veau est le petit de la vache. Le poulain est celui de la jument, l'agneau celui de la brebis.", k: 1, n: 1 },
    { q: "Comment s'appelle le petit du cheval ?", o: ["Le poulain", "Le chevreau", "Le faon"], x: "Le poulain est le petit du cheval. Le chevreau est celui de la chèvre, le faon celui de la biche.", k: 1, n: 1 },
    { q: "Quel animal barrit ?", o: ["L'éléphant", "Le cerf", "Le lion"], x: "L'éléphant barrit, le cerf brame, et le lion rugit.", n: 2 },
    { q: "Quel est l'animal le plus haut du monde ?", o: ["La girafe", "L'éléphant", "Le chameau"], x: "Une girafe adulte peut dépasser cinq mètres de haut. Son long cou lui permet de brouter les feuilles tout en haut des arbres, que les autres animaux n'atteignent pas.", k: 1, n: 1 },
    { q: "Quel animal d'Australie porte son petit dans une poche ?", o: ["Le kangourou", "Le zèbre", "Le lama"], x: "Le kangourou est un marsupial : son bébé grandit dans la poche de sa maman.", k: 1, n: 1 },
    { q: "Où vit l'ours polaire ?", o: ["En Arctique", "En Antarctique", "En Afrique"], x: "L'ours polaire vit autour du pôle Nord. Au pôle Sud, il n'y a pas d'ours.", k: 1, n: 1 },
    { q: "De quelle couleur est la peau de l'ours polaire, sous sa fourrure ?", o: ["Noire", "Blanche", "Rose"], x: "Sa peau est noire, et ses poils ne sont pas vraiment blancs : ils sont transparents.", n: 3 },
    { q: "Combien de temps dure la gestation d'une éléphante ?", o: ["Environ vingt-deux mois", "Environ neuf mois", "Environ quatre mois"], s: [/ (vingt deux|22) /, / (neuf|9) /, / (quatre|4) /], x: "Près de deux ans : c'est la plus longue gestation des mammifères terrestres.", d: 3, n: 6 },
    { q: "Quel est le plus grand des singes ?", o: ["Le gorille", "Le chimpanzé", "L'orang-outan"], x: "Un gorille mâle peut peser plus de cent cinquante kilos.", n: 2 },
    { q: "Lequel de ces animaux est un marsupial, comme le kangourou ?", o: ["Le koala", "Le panda", "L'ours brun"], x: "Le koala n'est pas un ours : c'est un marsupial, qui porte son petit dans une poche.", k: 1, n: 1 },
    { q: "Quel animal dort tout l'hiver dans son terrier de montagne ?", o: ["La marmotte", "Le renard", "Le cerf"], x: "La marmotte hiberne pendant plusieurs mois, bien à l'abri sous la terre.", k: 1, n: 1 },
    { q: "Que mange surtout le hérisson ?", o: ["Des insectes, des vers et des limaces", "Du lait", "Des pommes"], x: "Il ne faut jamais lui donner de lait : il ne le digère pas.", k: 1, n: 1 },
    { q: "Quel animal est notre plus proche cousin ?", o: ["Le chimpanzé", "Le gorille", "L'orang-outan"], x: "Le chimpanzé et le bonobo sont les plus proches parents de l'être humain.", n: 3 },
    { q: "Comment s'appelle le mâle de la biche ?", o: ["Le cerf", "Le bouc", "Le bélier"], x: "Le cerf est le mâle de la biche. Le bouc est le mâle de la chèvre, le bélier celui de la brebis.", k: 1, n: 1 },
    { q: "Comment s'appelle la femelle du sanglier ?", o: ["La laie", "La biche", "La hase"], x: "La laie est la femelle du sanglier. La hase est la femelle du lièvre.", d: 3, n: 5 },
    { q: "Quel animal a une langue bleu foncé ?", o: ["La girafe", "Le lion", "Le zèbre"], x: "La langue de la girafe est bleu foncé, presque noire, et très longue.", d: 3, n: 6 },
    { q: "Que contiennent les bosses du chameau ?", o: ["De la graisse", "De l'eau", "De l'air"], x: "Ses bosses sont une réserve de graisse : quand la nourriture manque, il la brûle pour tenir plusieurs jours. Il ne stocke pas d'eau dans ses bosses, mais il supporte très bien la soif.", n: 2 },
    { q: "Quel prédateur est revenu naturellement en France dans les années quatre-vingt-dix ?", o: ["Le loup", "Le tigre", "Le lion"], x: "Le loup est revenu d'Italie par le massif du Mercantour.", n: 3 },
    { q: "Quel est le plus grand poisson du monde ?", o: ["Le requin-baleine", "Le grand requin blanc", "Le thon rouge"], x: "Le requin-baleine peut dépasser douze mètres, mais il se nourrit surtout de plancton, qu'il filtre en avalant de grandes gorgées d'eau.", k: 1, n: 1 },
    { q: "Combien de bras a une pieuvre ?", o: ["Huit", "Six", "Dix"], s: [/ (huit|8) /, / (six|6) /, / (dix|10) /], x: "La pieuvre a huit bras. Le calmar, lui, a huit bras et deux longs tentacules.", k: 1, n: 1 },
    { q: "Quel animal marin crache un nuage d'encre pour s'enfuir ?", o: ["La seiche", "Le crabe", "La moule"], x: "La seiche, la pieuvre et le calmar projettent de l'encre pour se cacher.", k: 1, n: 1 },
    { q: "Par où respire la baleine ?", o: ["Par un évent sur sa tête", "Avec des branchies", "Par la peau"], x: "La baleine remonte à la surface pour souffler et respirer par son évent.", k: 1, n: 1 },
    { q: "Quel poisson peut planer au-dessus de l'eau ?", o: ["L'exocet", "La sole", "La carpe"], x: "L'exocet, ou poisson volant, plane grâce à ses grandes nageoires.", n: 3 },
    { q: "Quel poisson plat a ses deux yeux du même côté de la tête ?", o: ["La sole", "Le thon", "La sardine"], x: "La sole vit couchée sur le fond, ses deux yeux tournés vers le haut.", n: 3 },
    { q: "Quel animal marin n'a ni cerveau ni cœur ?", o: ["La méduse", "Le dauphin", "Le phoque"], x: "La méduse est faite presque entièrement d'eau, et n'a ni cerveau ni cœur.", k: 1, n: 2 },
    { q: "Quel animal habite dans une coquille vide qu'il emprunte ?", o: ["Le bernard-l'ermite", "Le homard", "La crevette"], x: "Le bernard-l'ermite protège son ventre mou dans une coquille, et en change quand il grandit.", k: 1, n: 1 },
    { q: "Qu'est-ce que le corail ?", o: ["Un animal", "Une plante", "Une pierre"], x: "Le corail est formé de minuscules animaux, les polypes, qui fabriquent un squelette de calcaire. De petites algues vivent à l'intérieur et leur donnent leurs couleurs.", n: 3 },
    { q: "Où se trouve la Grande Barrière de corail ?", o: ["En Australie", "En Bretagne", "Au Canada"], x: "Elle s'étend sur plus de deux mille kilomètres au large de l'Australie.", k: 1, n: 1 },
    { q: "Quel est le plus grand poisson d'eau douce de France ?", o: ["Le silure", "Le brochet", "La truite"], x: "Le silure glane peut dépasser deux mètres et demi de long.", d: 3, n: 5 },
    { q: "Dans quoi se cache le poisson-clown ?", o: ["Dans une anémone de mer", "Dans une coquille", "Dans le sable"], x: "L'anémone pique les autres poissons, mais pas le poisson-clown.", k: 1, n: 1 },
    { q: "Que mange surtout la baleine bleue ?", o: ["Du krill", "Des phoques", "Des requins"], x: "Le krill, ce sont de minuscules crevettes. La baleine bleue en avale des tonnes chaque jour.", n: 3 },
    { q: "Quel animal de l'Arctique a deux longues défenses ?", o: ["Le morse", "Le phoque", "Le pingouin"], x: "Le morse s'aide de ses défenses pour se hisser sur la glace.", k: 1, n: 1 },
    { q: "Quel animal a une longue dent torsadée, comme une corne de licorne ?", o: ["Le narval", "L'espadon", "Le morse"], x: "Le narval vit dans l'Arctique ; sa longue défense est en réalité une dent.", n: 3 },
    { q: "Quel poisson a le nez en forme d'épée ?", o: ["L'espadon", "La raie", "Le mérou"], x: "L'espadon se sert de son long rostre pour frapper ses proies.", k: 1, n: 1 },
    { q: "Lequel de ces animaux est un crustacé ?", o: ["Le crabe", "La moule", "L'escargot"], x: "Le crabe, la crevette et le homard sont des crustacés. La moule et l'escargot sont des mollusques.", n: 2 },
    { q: "Dans quelle mer flotte-t-on sans aucun effort, tant elle est salée ?", o: ["La mer Morte", "La mer du Nord", "La mer Baltique"], x: "La mer Morte est environ dix fois plus salée que l'océan.", n: 3 },
    { q: "Qu'est-ce qui provoque surtout les marées ?", o: ["La Lune", "Le vent", "Les bateaux"], x: "L'attraction de la Lune, aidée par celle du Soleil, fait monter et descendre la mer.", k: 1, n: 2 },
    { q: "Quel requin est considéré comme le plus rapide ?", o: ["Le requin mako", "Le requin-baleine", "Le requin-marteau"], x: "Le mako est le sprinteur des requins : il peut dépasser soixante kilomètres heure en pointe.", d: 3, n: 6 },
    { q: "Comment appelle-t-on un grand groupe de poissons qui nagent ensemble ?", o: ["Un banc", "Une meute", "Un essaim"], x: "Les sardines nagent en bancs de milliers de poissons, pour se protéger.", k: 1, n: 1 },
    { q: "Chez l'hippocampe, qui porte les bébés ?", o: ["Le papa", "La maman", "Personne"], x: "Le papa hippocampe garde les œufs dans une poche sur son ventre, jusqu'à la naissance.", k: 1, n: 2 },
    { q: "Lequel de ces poissons vit en eau douce ?", o: ["Le sandre", "Le cabillaud", "Le maquereau"], x: "Le sandre vit dans les lacs et les rivières. Le cabillaud et le maquereau vivent en mer.", n: 3 },
    { q: "Comment appelle-t-on le cabillaud quand il est salé et séché ?", o: ["La morue", "Le hareng", "Le merlu"], x: "Cabillaud et morue désignent le même poisson : frais, on dit cabillaud ; salé et séché, morue.", d: 3, n: 5 },
    { q: "De quel poisson vient le caviar ?", o: ["De l'esturgeon", "Du saumon", "De la sardine"], x: "Le caviar, ce sont les œufs de l'esturgeon.", n: 3 },
    { q: "Quel poisson fabrique du sable fin en broutant le corail ?", o: ["Le poisson-perroquet", "Le poisson-chat", "Le poisson rouge"], x: "Une partie du sable blanc des plages tropicales vient des poissons-perroquets.", d: 3, n: 6 },
    { q: "Quel poisson, qu'on croyait disparu depuis les dinosaures, a été retrouvé vivant ?", o: ["Le cœlacanthe", "Le piranha", "Le saumon"], x: "Le cœlacanthe a été redécouvert au large de l'Afrique du Sud, en mille neuf cent trente-huit.", n: 4 },
    { q: "Quel vertébré peut vivre plusieurs siècles ?", o: ["Le requin du Groenland", "Le dauphin", "La sardine"], x: "Selon les scientifiques, le requin du Groenland peut vivre plus de deux cent cinquante ans, un record chez les vertébrés.", d: 3, n: 6 },
    { q: "À quelle famille appartiennent les orques ?", o: ["Aux dauphins", "Aux requins", "Aux phoques"], x: "L'orque, aussi appelée épaulard, est le plus grand membre de la famille des dauphins.", n: 3 },
    { q: "Quel est le plus grand oiseau du monde ?", o: ["L'autruche", "L'aigle", "Le cygne"], x: "L'autruche peut atteindre deux mètres et demi, et elle ne vole pas.", k: 1, n: 1 },
    { q: "Quel oiseau pond les plus gros œufs ?", o: ["L'autruche", "La poule", "L'aigle"], x: "Un œuf d'autruche pèse environ autant qu'une vingtaine d'œufs de poule.", k: 1, n: 1 },
    { q: "Quel oiseau est l'un des symboles de la France ?", o: ["Le coq", "L'aigle", "Le pigeon"], x: "Le coq gaulois est un symbole de la France, notamment dans le sport.", k: 1, n: 1 },
    { q: "Lequel de ces oiseaux chasse la nuit ?", o: ["La chouette", "Le moineau", "La mouette"], x: "La chouette chasse la nuit grâce à son ouïe très fine et à ses grands yeux.", k: 1, n: 1 },
    { q: "Quel est l'oiseau le plus rapide en piqué ?", o: ["Le faucon pèlerin", "L'aigle royal", "L'hirondelle"], x: "En piqué, le faucon pèlerin dépasse trois cents kilomètres heure.", n: 3 },
    { q: "Quel oiseau pond ses œufs dans le nid des autres ?", o: ["Le coucou", "La pie", "Le merle"], x: "D'autres oiseaux élèvent le poussin du coucou, sans se rendre compte de rien.", n: 3 },
    { q: "Chez le manchot empereur, qui garde l'œuf au chaud pendant l'hiver ?", o: ["Le papa", "La maman", "Personne"], x: "Le mâle garde l'œuf sur ses pattes pendant environ deux mois, sans manger.", k: 1, n: 1 },
    { q: "Quel oiseau tape sur les troncs d'arbres avec son bec ?", o: ["Le pic", "La mésange", "Le rouge-gorge"], x: "Le pic cherche des insectes et creuse son nid dans le bois.", k: 1, n: 1 },
    { q: "De quelle couleur est la gorge du rouge-gorge ?", o: ["Orangée", "Bleue", "Verte"], x: "Malgré son nom, sa gorge est plutôt orangée.", k: 1, n: 1 },
    { q: "Quels oiseaux migrateurs volent souvent en forme de V ?", o: ["Les oies sauvages", "Les moineaux", "Les pigeons"], x: "En volant en V, chaque oie profite de l'air soulevé par celle de devant et se fatigue moins.", n: 2 },
    { q: "Quel oiseau de Nouvelle-Zélande ne sait pas voler ?", o: ["Le kiwi", "Le toucan", "Le perroquet"], x: "Le kiwi est un petit oiseau sans ailes visibles, devenu un symbole de la Nouvelle-Zélande.", k: 1, n: 1 },
    { q: "Quel oiseau a un énorme bec très coloré ?", o: ["Le toucan", "Le corbeau", "Le cygne"], x: "Le toucan vit dans les forêts tropicales d'Amérique.", k: 1, n: 1 },
    { q: "Quel oiseau construit son nid avec de la boue, sous les toits ?", o: ["L'hirondelle", "Le pigeon", "La buse"], x: "L'hirondelle colle des centaines de petites boulettes de boue.", k: 1, n: 1 },
    { q: "Comment s'appelle le petit de la poule ?", o: ["Le poussin", "Le caneton", "L'ourson"], x: "Le poussin est le petit de la poule. Le caneton est celui de la cane.", k: 1, n: 1 },
    { q: "Quel oiseau a les plus grandes ailes du monde ?", o: ["L'albatros hurleur", "L'aigle royal", "Le pélican"], x: "Ses ailes déployées peuvent dépasser trois mètres.", d: 3, n: 5 },
    { q: "Quel oiseau fait la plus longue migration du monde ?", o: ["La sterne arctique", "La cigogne", "Le moineau"], x: "Chaque année, la sterne arctique fait l'aller-retour entre l'Arctique et l'Antarctique.", n: 3 },
    { q: "Quel est le plus petit oiseau du monde ?", o: ["Le colibri d'Hélène", "Le moineau", "La mésange"], x: "Ce colibri de Cuba pèse à peine deux grammes.", n: 4 },
    { q: "Quel grand vautour des montagnes se nourrit surtout d'os ?", o: ["Le gypaète barbu", "Le faucon", "Le corbeau"], x: "Le gypaète lâche les gros os depuis le ciel pour les casser sur les rochers.", d: 3, n: 6 },
    { q: "Combien de pattes a un insecte ?", o: ["Six", "Huit", "Quatre"], s: [/ (six|6) /, / (huit|8) /, / (quatre|4) /], x: "Tous les insectes ont six pattes. L'araignée, avec huit pattes, n'est pas un insecte.", k: 1, n: 1 },
    { q: "Que fabriquent les abeilles ?", o: ["Du miel", "Du lait", "De la soie"], x: "Les abeilles butinent le nectar sucré des fleurs, puis le transforment en miel. Elles le stockent dans les alvéoles de la ruche pour se nourrir pendant l'hiver.", k: 1, n: 1 },
    { q: "Quel animal fabrique la soie ?", o: ["Le ver à soie", "La coccinelle", "La fourmi"], x: "Le ver à soie est la chenille d'un papillon, le bombyx du mûrier.", k: 1, n: 1 },
    { q: "Comment appelle-t-on l'étape entre la chenille et le papillon ?", o: ["La chrysalide", "Le têtard", "La larve de mouche"], x: "Dans la chrysalide, la chenille se transforme complètement.", k: 1, n: 2 },
    { q: "Quel petit insecte rouge à points noirs mange les pucerons ?", o: ["La coccinelle", "La guêpe", "Le grillon"], x: "Les jardiniers adorent la coccinelle, car elle protège les plantes.", k: 1, n: 1 },
    { q: "Dans une ruche, qui pond les œufs ?", o: ["La reine", "Les ouvrières", "Les faux bourdons"], x: "Au printemps, la reine peut pondre jusqu'à deux mille œufs par jour.", k: 1, n: 1 },
    { q: "Quel insecte chante l'été dans le sud de la France ?", o: ["La cigale", "La fourmi", "La coccinelle"], x: "Seuls les mâles chantent, en faisant vibrer de petites membranes de leur ventre.", k: 1, n: 1 },
    { q: "Quel insecte brille la nuit ?", o: ["Le ver luisant", "La libellule", "Le criquet"], x: "Le ver luisant est en fait un coléoptère : la femelle brille pour attirer le mâle.", k: 1, n: 1 },
    { q: "Chez les moustiques, qui pique ?", o: ["Seulement les femelles", "Seulement les mâles", "Les deux"], x: "Les femelles ont besoin de sang pour fabriquer leurs œufs. Les mâles se nourrissent de nectar.", n: 3 },
    { q: "Quel insecte aux quatre ailes chasse au-dessus des étangs ?", o: ["La libellule", "La fourmi", "La puce"], x: "La libellule est une redoutable chasseuse de moustiques.", k: 1, n: 1 },
    { q: "Qu'est-ce qu'une araignée ?", o: ["Un arachnide", "Un insecte", "Un crustacé"], x: "Avec ses huit pattes, l'araignée est un arachnide, comme le scorpion.", n: 3 },
    { q: "Combien d'yeux a une abeille ?", o: ["Cinq", "Deux", "Huit"], s: [/ (cinq|5) /, / (deux|2) /, / (huit|8) /], x: "Deux grands yeux sur les côtés, et trois petits sur le dessus de la tête.", d: 3, n: 7 },
    { q: "Avec quoi les papillons goûtent-ils ?", o: ["Avec leurs pattes", "Avec leurs ailes", "Avec leurs antennes seulement"], x: "Les papillons ont des capteurs de goût au bout des pattes.", n: 3 },
    { q: "Quel papillon migre du Canada jusqu'au Mexique ?", o: ["Le monarque", "Le paon-du-jour", "La piéride du chou"], x: "Le monarque parcourt des milliers de kilomètres pour passer l'hiver au Mexique.", d: 3, n: 5 },
    { q: "Quel animal change de couleur ?", o: ["Le caméléon", "Le crocodile", "La tortue"], x: "Le caméléon change de couleur selon son humeur, la lumière ou la température.", k: 1, n: 1 },
    { q: "Quel animal peut abandonner sa queue pour échapper à un prédateur ?", o: ["Le lézard", "Le chat", "Le serpent"], x: "La queue du lézard continue de bouger un moment, ce qui distrait le prédateur. Puis elle repousse.", k: 1, n: 1 },
    { q: "Quel est le plus grand reptile du monde ?", o: ["Le crocodile marin", "L'anaconda", "La tortue luth"], x: "Le crocodile marin peut dépasser six mètres de long.", d: 3, n: 5 },
    { q: "Qu'ont les tortues à la place des dents ?", o: ["Un bec dur", "Des crocs", "Des moustaches"], x: "Les tortues n'ont pas de dents : elles coupent leur nourriture avec un bec corné.", k: 1, n: 2 },
    { q: "Qu'est-ce qu'une salamandre ?", o: ["Un amphibien", "Un reptile", "Un poisson"], x: "Comme la grenouille, la salamandre est un amphibien : sa peau est nue et humide, et ses larves grandissent le plus souvent dans l'eau.", n: 3 },
    { q: "Quelle est la plus grande tortue marine ?", o: ["La tortue luth", "La tortue d'Hermann", "La tortue grecque"], x: "La tortue luth peut dépasser deux mètres, et se nourrit surtout de méduses.", n: 3 },
    { q: "Quel est le plus grand lézard du monde ?", o: ["Le dragon de Komodo", "Le caméléon", "L'iguane"], x: "Le dragon de Komodo, en Indonésie, peut atteindre trois mètres de long.", n: 3 },
    { q: "Avec quoi le serpent sent-il les odeurs ?", o: ["Avec sa langue", "Avec sa queue", "Avec ses écailles"], x: "Le serpent sort sa langue fourchue pour capter les odeurs dans l'air.", k: 1, n: 1 },
    { q: "Comment dorment les serpents ?", o: ["Les yeux ouverts", "Les yeux fermés", "La tête en bas"], x: "Les serpents n'ont pas de paupières : leurs yeux restent toujours ouverts.", k: 1, n: 1 },
    { q: "Comment s'appelle le mécanisme qui permet aux plantes de se nourrir grâce à la lumière ?", o: ["La photosynthèse", "La digestion", "L'évaporation"], x: "Grâce à la lumière, les plantes fabriquent du sucre avec de l'eau et du gaz carbonique.", n: 3 },
    { q: "Quel gaz les plantes produisent-elles grâce à la lumière ?", o: ["L'oxygène", "L'hélium", "L'azote"], x: "Les plantes absorbent le gaz carbonique et rejettent de l'oxygène. Avec les algues des océans, ce sont elles qui fabriquent l'oxygène que nous respirons.", k: 1, n: 2 },
    { q: "Quel arbre donne des glands ?", o: ["Le chêne", "Le pommier", "Le sapin"], x: "Les glands du chêne nourrissent les écureuils, les geais et les sangliers.", k: 1, n: 1 },
    { q: "Quel arbre donne des marrons qui ne se mangent pas ?", o: ["Le marronnier d'Inde", "Le châtaignier", "Le noyer"], x: "Les marrons d'Inde sont toxiques. Ceux qu'on grille sont en fait des châtaignes.", n: 3 },
    { q: "Quelle grande fleur jaune se tourne vers le Soleil ?", o: ["Le tournesol", "La tulipe", "La rose"], x: "Les jeunes tournesols suivent le Soleil pendant la journée.", k: 1, n: 1 },
    { q: "D'où vient surtout le sucre fabriqué en France ?", o: ["De la betterave", "De la carotte", "De la pomme de terre"], x: "En France, on cultive la betterave sucrière. Ailleurs, le sucre vient souvent de la canne à sucre.", n: 3 },
    { q: "Que sont les champignons ?", o: ["Ni des plantes ni des animaux", "Des plantes", "Des animaux"], x: "Les champignons forment un règne à part : ils ne font pas de photosynthèse et se nourrissent en décomposant d'autres êtres vivants. Ils sont même plus proches des animaux que des plantes.", n: 3 },
    { q: "Quelle feuille d'arbre est dessinée sur le drapeau du Canada ?", o: ["La feuille d'érable", "La feuille de chêne", "La feuille de palmier"], x: "Au Canada, on récolte aussi la sève de l'érable pour faire du sirop.", k: 1, n: 1 },
    { q: "Quelle partie de la plante puise l'eau dans le sol ?", o: ["Les racines", "Les fleurs", "Les feuilles"], x: "Les racines boivent l'eau et les sels minéraux de la terre.", k: 1, n: 1 },
    { q: "Pour un botaniste, qu'est-ce que la tomate ?", o: ["Un fruit", "Une racine", "Une tige"], x: "La tomate contient les graines de la plante : c'est donc un fruit.", n: 2 },
    { q: "Quelle plante pleine de piquants pousse dans le désert ?", o: ["Le cactus", "Le nénuphar", "Le muguet"], x: "Le cactus garde de l'eau dans sa tige pour survivre à la sécheresse.", k: 1, n: 1 },
    { q: "Quelle plante fait partie de celles qui poussent le plus vite au monde ?", o: ["Le bambou", "Le chêne", "Le cactus"], x: "Certains bambous poussent de près d'un mètre en une seule journée.", k: 1, n: 1 },
    { q: "Quelle fleur est un symbole des Pays-Bas ?", o: ["La tulipe", "La lavande", "Le coquelicot"], x: "Au printemps, d'immenses champs de tulipes colorent les Pays-Bas.", k: 1, n: 1 },
    { q: "Quelle région française est célèbre pour ses champs de lavande ?", o: ["La Provence", "La Bretagne", "La Normandie"], x: "En été, la lavande colore de violet les plateaux de Provence.", k: 1, n: 1 },
    { q: "De quelle plante la vanille est-elle le fruit ?", o: ["D'une orchidée", "D'un palmier", "D'un cactus"], x: "La gousse de vanille est le fruit d'une orchidée grimpante.", n: 4 },
    { q: "De quelle fleur vient le safran ?", o: ["D'un crocus", "D'une rose", "D'une tulipe"], x: "Le safran, ce sont les filaments rouges cueillis à la main au cœur d'un crocus qui fleurit en automne. Il colore et parfume la paella ou la bouillabaisse.", n: 4 },
    { q: "Quelle plante carnivore referme ses feuilles sur les insectes ?", o: ["La dionée", "Le pissenlit", "Le lierre"], x: "La dionée, aussi appelée attrape-mouche, se referme en une fraction de seconde.", n: 3 },
    { q: "Quelle est la capitale de la France ?", o: ["Paris", "Lyon", "Marseille"], x: "Paris est la capitale et la plus grande ville de France. Elle est traversée par la Seine.", k: 1, n: 1 },
    { q: "Quelle est la plus haute montagne de France ?", o: ["Le mont Blanc", "Le puy de Dôme", "Le mont Ventoux"], x: "Le mont Blanc, dans les Alpes, culmine à environ quatre mille huit cents mètres.", k: 1, n: 1 },
    { q: "Quels cours d'eau se rejoignent à Lyon ?", o: ["Le Rhône et la Saône", "La Seine et la Marne", "La Loire et le Cher"], x: "Le Rhône et la Saône se rejoignent au sud de Lyon, au confluent.", n: 4 },
    { q: "Quelle île française est surnommée l'île de Beauté ?", o: ["La Corse", "La Sardaigne", "La Sicile"], x: "La Corse est une île française de la Méditerranée. La Sardaigne et la Sicile sont italiennes.", k: 1, n: 1 },
    { q: "Dans quelle ville a lieu le célèbre festival du film, chaque printemps ?", o: ["Cannes", "Brest", "Lille"], x: "Le festival de Cannes récompense les films par la Palme d'or.", n: 3 },
    { q: "Quelles montagnes séparent la France de l'Espagne ?", o: ["Les Pyrénées", "Les Alpes", "Les Vosges"], x: "Les Pyrénées s'étendent de l'Atlantique à la Méditerranée.", k: 1, n: 1 },
    { q: "Où se trouve la dune du Pilat, la plus haute d'Europe ?", o: ["En Gironde", "En Bretagne", "En Provence"], x: "Près d'Arcachon, elle dépasse cent mètres de haut.", n: 4 },
    { q: "Quelle est la deuxième ville de France par le nombre d'habitants ?", o: ["Marseille", "Bordeaux", "Strasbourg"], x: "Marseille, grand port de la Méditerranée, est la deuxième ville de France.", n: 2 },
    { q: "Dans quelle région se trouve le Mont-Saint-Michel ?", o: ["En Normandie", "En Alsace", "En Provence"], x: "Le Mont-Saint-Michel est en Normandie, tout près de la Bretagne.", k: 1, n: 1 },
    { q: "Quelle mer borde le nord de la Bretagne ?", o: ["La Manche", "La Méditerranée", "La mer Baltique"], x: "La Manche sépare la France de l'Angleterre.", k: 1, n: 1 },
    { q: "Quel célèbre volcan endormi domine Clermont-Ferrand ?", o: ["Le puy de Dôme", "Le Vésuve", "L'Etna"], x: "Le puy de Dôme fait partie de la chaîne des Puys, en Auvergne. Le Vésuve et l'Etna sont en Italie.", n: 4 },
    { q: "Quelle île française se trouve dans l'océan Indien ?", o: ["La Réunion", "La Martinique", "La Corse"], x: "La Réunion abrite le piton de la Fournaise, un volcan très actif. La Martinique est dans la mer des Caraïbes.", n: 3 },
    { q: "Dans quelle ville se trouve le siège officiel du Parlement européen ?", o: ["Strasbourg", "Lyon", "Lille"], x: "Le Parlement européen se réunit à Strasbourg, en Alsace.", n: 3 },
    { q: "Quel est le plus grand lac naturel entièrement français ?", o: ["Le lac du Bourget", "Le lac Léman", "Le lac d'Annecy"], x: "Le lac du Bourget est en Savoie. Le lac Léman, plus grand, est partagé avec la Suisse.", n: 4 },
    { q: "Où la Seine prend-elle sa source ?", o: ["En Bourgogne", "En Normandie", "Dans les Alpes"], x: "La Seine naît sur le plateau de Langres, en Bourgogne, et se jette dans la Manche.", n: 4 },
    { q: "Quel grand fleuve marque une partie de la frontière entre la France et l'Allemagne ?", o: ["Le Rhin", "La Loire", "La Garonne"], x: "Le Rhin longe l'Alsace avant de rejoindre la mer du Nord.", n: 4 },
    { q: "Pourquoi surnomme-t-on la France l'Hexagone ?", o: ["Pour sa forme à six côtés", "Pour ses six fleuves", "Pour ses six montagnes"], x: "La carte de la France métropolitaine ressemble à un hexagone, une figure à six côtés.", k: 1, n: 1 },
    { q: "Quelle est la capitale de l'Italie ?", o: ["Rome", "Milan", "Venise"], x: "Rome est la capitale de l'Italie. Le Vatican se trouve en plein cœur de la ville.", k: 1, n: 2 },
    { q: "Quelle est la capitale de l'Espagne ?", o: ["Madrid", "Barcelone", "Séville"], x: "Madrid se trouve au centre de l'Espagne, sur un haut plateau : c'est l'une des capitales les plus élevées d'Europe.", k: 1, n: 2 },
    { q: "Quelle est la capitale du Japon ?", o: ["Tokyo", "Pékin", "Séoul"], x: "Tokyo est la capitale du Japon. Pékin est celle de la Chine, Séoul celle de la Corée du Sud.", k: 1, n: 2 },
    { q: "Quelle est la capitale de l'Australie ?", o: ["Canberra", "Sydney", "Melbourne"], x: "Ce n'est pas Sydney : Canberra a été construite exprès pour être la capitale.", d: 3, n: 5 },
    { q: "Quelle est la capitale du Canada ?", o: ["Ottawa", "Toronto", "Montréal"], x: "Ottawa est la capitale, même si Toronto et Montréal sont plus grandes.", n: 3 },
    { q: "Quelle est la capitale du Portugal ?", o: ["Lisbonne", "Porto", "Madrid"], x: "Lisbonne est construite sur des collines, au bord du Tage.", n: 3 },
    { q: "Quel est le plus grand désert chaud du monde ?", o: ["Le Sahara", "Le désert de Gobi", "Le Kalahari"], x: "Le Sahara couvre une grande partie du nord de l'Afrique. L'Antarctique, lui, est un désert froid encore plus grand.", k: 1, n: 1 },
    { q: "Quel est le plus grand pays du monde ?", o: ["La Russie", "Le Canada", "La Chine"], x: "La Russie s'étend de l'Europe jusqu'au bout de l'Asie. Elle couvre à elle seule environ un neuvième des terres de la planète.", k: 1, n: 1 },
    { q: "Quel pays a la forme d'une botte ?", o: ["L'Italie", "L'Espagne", "La Grèce"], x: "Sur une carte, l'Italie ressemble à une botte qui donne un coup de pied à la Sicile.", k: 1, n: 1 },
    { q: "Quel est le plus petit pays du monde ?", o: ["Le Vatican", "Monaco", "Le Luxembourg"], x: "Le Vatican se trouve au cœur de Rome. Monaco est le deuxième plus petit.", k: 1, n: 1 },
    { q: "Sur quel continent se trouve l'Égypte ?", o: ["L'Afrique", "L'Amérique", "L'Océanie"], x: "L'Égypte est au nord-est de l'Afrique, traversée par le Nil.", k: 1, n: 1 },
    { q: "Dans quelle chaîne de montagnes se trouve l'Everest ?", o: ["L'Himalaya", "Les Andes", "Les Alpes"], x: "L'Himalaya est la plus haute chaîne de montagnes du monde. L'Everest, entre le Népal et la Chine, en est le plus haut sommet.", k: 1, n: 2 },
    { q: "Quelle chaîne de montagnes longe l'ouest de l'Amérique du Sud ?", o: ["Les Andes", "Les Rocheuses", "L'Atlas"], x: "Les Andes forment la plus longue chaîne de montagnes à l'air libre.", n: 3 },
    { q: "Quel océan sépare l'Europe de l'Amérique ?", o: ["L'Atlantique", "Le Pacifique", "L'océan Indien"], x: "Christophe Colomb a traversé l'Atlantique en mille quatre cent quatre-vingt-douze.", k: 1, n: 1 },
    { q: "Où se trouvent les chutes du Niagara ?", o: ["Entre le Canada et les États-Unis", "Au Brésil", "En Australie"], x: "Elles sont sur la rivière Niagara, qui relie deux des Grands Lacs, le lac Érié et le lac Ontario, à la frontière entre les deux pays.", n: 3 },
    { q: "Quel grand fleuve traverse l'Égypte ?", o: ["Le Nil", "L'Amazone", "Le Danube"], x: "Le Nil a permis la naissance de la civilisation égyptienne.", k: 1, n: 1 },
    { q: "Dans quelle ville se trouve la statue de la Liberté ?", o: ["New York", "Washington", "Los Angeles"], x: "Elle a été offerte par la France aux États-Unis en mille huit cent quatre-vingt-six, en symbole d'amitié et de liberté. Elle accueillait les bateaux d'immigrants qui arrivaient en Amérique.", k: 1, n: 1 },
    { q: "Dans quelle ville se trouve Big Ben ?", o: ["Londres", "Berlin", "Dublin"], x: "Big Ben est le surnom de la grosse cloche de la tour du palais de Westminster.", k: 1, n: 1 },
    { q: "Quel fleuve traverse ou longe le plus grand nombre de pays ?", o: ["Le Danube", "Le Nil", "La Seine"], x: "Le Danube traverse ou longe dix pays d'Europe.", d: 3, n: 5 },
    { q: "Quel pays compte plus de dix-sept mille îles ?", o: ["L'Indonésie", "L'Irlande", "Madagascar"], x: "L'Indonésie, en Asie du Sud-Est, est le plus grand archipel du monde.", d: 3, n: 5 },
    { q: "Quelle île est surnommée la terre de glace et de feu ?", o: ["L'Islande", "La Sicile", "La Corse"], x: "L'Islande est couverte de volcans et de glaciers.", n: 3 },
    { q: "Quel pays possède les plus longues côtes du monde ?", o: ["Le Canada", "La France", "L'Égypte"], x: "Avec ses milliers d'îles, le Canada a les plus longues côtes de la planète.", n: 4 },
    { q: "Quelle est la plus grande planète du système solaire ?", o: ["Jupiter", "Saturne", "La Terre"], x: "Jupiter est si grande qu'on pourrait y loger plus de mille Terres.", k: 1, n: 1 },
    { q: "Quelle planète est surnommée la planète rouge ?", o: ["Mars", "Vénus", "Jupiter"], x: "Mars est recouverte d'une poussière rouge, riche en fer.", k: 1, n: 1 },
    { q: "Quelle planète est célèbre pour ses grands anneaux ?", o: ["Saturne", "Mercure", "Mars"], x: "Les anneaux de Saturne sont faits de glace et de poussières.", k: 1, n: 1 },
    { q: "Combien de planètes tournent autour du Soleil ?", o: ["Huit", "Neuf", "Sept"], s: [/ (huit|8) /, / (neuf|9) /, / (sept|7) /], x: "Depuis deux mille six, Pluton est classée planète naine. Il reste donc huit planètes.", k: 1, n: 1 },
    { q: "Qu'est-ce que le Soleil ?", o: ["Une étoile", "Une planète", "Une comète"], x: "Le Soleil est une étoile, comme celles qu'on voit briller la nuit.", k: 1, n: 1 },
    { q: "Comment s'appelle notre galaxie ?", o: ["La Voie lactée", "Andromède", "La Grande Ourse"], x: "La Voie lactée contient des centaines de milliards d'étoiles. La Grande Ourse est une constellation.", k: 1, n: 1 },
    { q: "Qui a été le premier humain à voyager dans l'espace ?", o: ["Youri Gagarine", "Neil Armstrong", "Thomas Pesquet"], x: "Youri Gagarine a fait le tour de la Terre en mille neuf cent soixante et un.", n: 2 },
    { q: "Quelle est la planète la plus chaude du système solaire ?", o: ["Vénus", "Mercure", "Mars"], x: "Son épaisse atmosphère piège la chaleur : il y fait plus de quatre cents degrés.", n: 3 },
    { q: "Combien de temps met la Lune pour faire le tour de la Terre ?", o: ["Environ un mois", "Un jour", "Un an"], x: "La Lune fait le tour de la Terre en un peu moins d'un mois.", k: 1, n: 2 },
    { q: "Quel astronaute français a séjourné dans la Station spatiale internationale ?", o: ["Thomas Pesquet", "Neil Armstrong", "Youri Gagarine"], x: "Thomas Pesquet y a même été le premier commandant français.", k: 1, n: 2 },
    { q: "Quelle est l'étoile la plus proche de la Terre ?", o: ["Le Soleil", "Proxima du Centaure", "L'étoile Polaire"], x: "Eh oui, c'est le Soleil ! Juste après vient Proxima du Centaure.", n: 3 },
    { q: "Quelle direction indique l'étoile Polaire ?", o: ["Le nord", "Le sud", "L'est"], x: "Depuis des siècles, les marins repèrent le nord grâce à l'étoile Polaire.", n: 2 },
    { q: "Sur quelle planète se trouve le plus haut volcan connu du système solaire ?", o: ["Mars", "La Terre", "Vénus"], x: "Le mont Olympe, sur Mars, est plus de deux fois plus haut que l'Everest.", n: 3 },
    { q: "Sur quelle planète une journée dure-t-elle plus longtemps qu'une année ?", o: ["Vénus", "Jupiter", "Mars"], x: "Vénus tourne très lentement sur elle-même : sa journée est plus longue que son année.", d: 3, n: 6 },
    { q: "Quel est le plus grand organe du corps humain ?", o: ["La peau", "Le foie", "Le cerveau"], x: "La peau recouvre et protège tout notre corps. Chez un adulte, elle pèse plusieurs kilos, et elle se renouvelle sans cesse : on perd chaque jour des millions de petites cellules mortes.", n: 3 },
    { q: "Combien de dents a un adulte, avec les dents de sagesse ?", o: ["Trente-deux", "Vingt", "Quarante"], s: [/ (trente deux|32) /, / (vingt|20) /, / (quarante|40) /], x: "Un adulte peut avoir trente-deux dents. Un enfant a vingt dents de lait.", k: 1, n: 2 },
    { q: "Quel organe pompe le sang dans tout le corps ?", o: ["Le cœur", "Les poumons", "L'estomac"], x: "Le cœur est un muscle qui bat sans jamais s'arrêter.", k: 1, n: 1 },
    { q: "Quel est l'os le plus long du corps ?", o: ["Le fémur", "L'humérus", "La colonne vertébrale"], x: "Le fémur est l'os de la cuisse. Il mesure environ un quart de notre taille, et c'est aussi l'un des os les plus solides.", n: 2 },
    { q: "Où se trouve le plus petit os du corps ?", o: ["Dans l'oreille", "Dans le pied", "Dans le nez"], x: "L'étrier, dans l'oreille, mesure à peine quelques millimètres.", d: 3, n: 5 },
    { q: "Avec quel sens perçoit-on les odeurs ?", o: ["L'odorat", "Le toucher", "L'ouïe"], x: "Au fond du nez, des millions de cellules captent les odeurs et envoient un message au cerveau. L'odorat aide aussi à percevoir le goût des aliments.", k: 1, n: 1 },
    { q: "Que transportent les globules rouges ?", o: ["L'oxygène", "Les sons", "Les pensées"], x: "Les globules rouges contiennent l'hémoglobine, riche en fer, qui capte l'oxygène dans les poumons et le dépose dans tout le corps. C'est elle qui rend le sang rouge.", n: 3 },
    { q: "À quoi servent les poumons ?", o: ["À respirer", "À digérer", "À voir"], x: "Quand on inspire, les poumons font passer l'oxygène de l'air dans le sang. Quand on expire, ils rejettent le gaz carbonique.", k: 1, n: 1 },
    { q: "Quelle partie de l'œil lui donne sa couleur ?", o: ["L'iris", "La pupille", "La paupière"], x: "L'iris peut être bleu, vert ou marron. La pupille, au centre, est toujours noire.", n: 3 },
    { q: "Quel organe contrôle tout notre corps ?", o: ["Le cerveau", "Le cœur", "L'estomac"], x: "Le cerveau commande nos mouvements, nos pensées et nos souvenirs.", k: 1, n: 1 },
    { q: "Quel roi de France était surnommé le Roi-Soleil ?", o: ["Louis Quatorze", "Henri Quatre", "François Premier"], s: [/ (louis quatorze|louis 14|quatorze|14) /, / (henri|quatre|4) /, / (francois|premier|1er) /], x: "Louis Quatorze a fait agrandir le château de Versailles.", n: 3 },
    { q: "En quelle année a eu lieu la prise de la Bastille ?", o: ["1789", "1515", "1914"], s: [/quatre vingt neuf|89/, /quinze cent quinze|cinq cent quinze|1515/, /neuf cent quatorze|1914/], x: "C'était le quatorze juillet mille sept cent quatre-vingt-neuf, au début de la Révolution française.", n: 3 },
    { q: "Quel navigateur a traversé l'Atlantique jusqu'aux Amériques en mille quatre cent quatre-vingt-douze ?", o: ["Christophe Colomb", "Magellan", "Vasco de Gama"], x: "Christophe Colomb pensait arriver en Asie : il a atteint les îles des Caraïbes.", k: 1, n: 2 },
    { q: "Quel empereur a été battu à Waterloo ?", o: ["Napoléon", "Charlemagne", "Jules César"], x: "La bataille de Waterloo, en Belgique, a eu lieu en mille huit cent quinze.", n: 2 },
    { q: "Qui était Vercingétorix ?", o: ["Un chef gaulois", "Un empereur romain", "Un pharaon"], x: "Vercingétorix a uni les Gaulois contre Jules César.", k: 1, n: 2 },
    { q: "Quel peuple a construit les pyramides de Gizeh ?", o: ["Les Égyptiens", "Les Romains", "Les Grecs"], x: "Les grandes pyramides ont été construites par les Égyptiens, il y a plus de quatre mille ans.", k: 1, n: 1 },
    { q: "Quelle a été la première femme à recevoir un prix Nobel ?", o: ["Marie Curie", "Simone Veil", "George Sand"], x: "Marie Curie en a même reçu deux : en physique, puis en chimie.", n: 3 },
    { q: "Quel mur est tombé en mille neuf cent quatre-vingt-neuf ?", o: ["Le mur de Berlin", "La Grande Muraille de Chine", "Le mur d'Hadrien"], x: "La chute du mur de Berlin a permis la réunification de l'Allemagne.", n: 3 },
    { q: "Quel empereur a été couronné à Rome, en l'an huit cent ?", o: ["Charlemagne", "Clovis", "Napoléon"], x: "Charlemagne a régné sur une grande partie de l'Europe de l'Ouest.", d: 3, n: 6 },
    { q: "Quelle héroïne a aidé à libérer Orléans au quinzième siècle ?", o: ["Jeanne d'Arc", "Marie Curie", "Marie-Antoinette"], x: "Jeanne d'Arc n'avait qu'environ dix-sept ans. En mille quatre cent vingt-neuf, pendant la guerre de Cent Ans, elle a aidé l'armée du roi Charles Sept à délivrer la ville, assiégée par les Anglais.", k: 1, n: 2 },
    { q: "À quelle époque vivaient les chevaliers dans les châteaux forts ?", o: ["Au Moyen Âge", "À la Préhistoire", "Au vingtième siècle"], x: "Le Moyen Âge a duré environ mille ans.", k: 1, n: 1 },
    { q: "Quel célèbre paquebot a coulé lors de son premier voyage, après avoir heurté un iceberg ?", o: ["Le Titanic", "Le Queen Mary", "Le France"], x: "Le Titanic a coulé en mille neuf cent douze, dans l'Atlantique Nord.", k: 1, n: 2 },
    { q: "D'où venaient les Vikings ?", o: ["De Scandinavie", "D'Égypte", "D'Italie"], x: "Les Vikings, les hommes du Nord, ont donné son nom à la Normandie.", n: 3 },
    { q: "Qui a peint les animaux de la grotte de Lascaux ?", o: ["Les hommes préhistoriques", "Les Romains", "Les Gaulois"], x: "Ces peintures, en Dordogne, ont été faites il y a des milliers d'années.", k: 1, n: 2 },
    { q: "Dans quelle ville se trouvait le siège de l'Empire romain ?", o: ["Rome", "Athènes", "Paris"], x: "Les Romains ont aussi conquis la Gaule, avec Jules César.", k: 1, n: 1 },
    { q: "Où l'écriture est-elle apparue, il y a plus de cinq mille ans ?", o: ["En Mésopotamie", "En Australie", "En Islande"], x: "La Mésopotamie se trouvait à peu près dans l'Irak d'aujourd'hui.", d: 3, n: 6 },
    { q: "À quelle température l'eau gèle-t-elle ?", o: ["Zéro degré", "Dix degrés", "Cent degrés"], s: [/ (zero|0) /, / (dix|10) /, / (cent|100) /], x: "En dessous de zéro degré, l'eau se transforme en glace. En gelant, elle gonfle : c'est pour ça qu'une bouteille pleine d'eau peut éclater au congélateur.", k: 1, n: 1 },
    { q: "À quelle température l'eau bout-elle, au bord de la mer ?", o: ["Cent degrés", "Cinquante degrés", "Mille degrés"], s: [/ (cent|100) /, / (cinquante|50) /, / (mille|1000) /], x: "En montagne, elle bout à une température un peu plus basse.", k: 1, n: 1 },
    { q: "Combien de couleurs compte-t-on traditionnellement dans l'arc-en-ciel ?", o: ["Sept", "Cinq", "Dix"], s: [/ (sept|7) /, / (cinq|5) /, / (dix|10) /], x: "Rouge, orange, jaune, vert, bleu, indigo et violet.", k: 1, n: 1 },
    { q: "Qu'est-ce qui va le plus vite ?", o: ["La lumière", "Le son", "Le vent"], x: "C'est pour ça qu'on voit l'éclair avant d'entendre le tonnerre.", k: 1, n: 1 },
    { q: "Quel métal est liquide à température ambiante ?", o: ["Le mercure", "Le fer", "L'or"], x: "Le mercure était autrefois utilisé dans les thermomètres.", d: 3, n: 5 },
    { q: "Quel savant a décrit la gravitation, en pensant, dit-on, à une pomme qui tombe ?", o: ["Isaac Newton", "Albert Einstein", "Galilée"], x: "Newton a compris que la même force fait tomber les pommes et tourner la Lune autour de la Terre.", n: 3 },
    { q: "Quel gaz est le plus abondant dans l'air ?", o: ["L'azote", "L'oxygène", "Le gaz carbonique"], x: "L'air contient environ soixante-dix-huit pour cent d'azote, et vingt et un pour cent d'oxygène.", n: 3 },
    { q: "Qu'est-ce qu'un aimant attire ?", o: ["Le fer", "Le bois", "Le plastique"], x: "Un aimant attire le fer, et aussi le nickel et le cobalt. Il n'a aucun effet sur le bois, le plastique, ni même sur l'aluminium ou le cuivre.", k: 1, n: 1 },
    { q: "Combien de côtés a un hexagone ?", o: ["Six", "Cinq", "Huit"], s: [/ (six|6) /, / (cinq|5) /, / (huit|8) /], x: "Un hexagone a six côtés, comme les alvéoles des abeilles.", k: 1, n: 1 },
    { q: "Quel est l'élément le plus abondant de l'Univers ?", o: ["L'hydrogène", "Le fer", "Le carbone"], x: "Les étoiles, comme le Soleil, sont faites surtout d'hydrogène.", d: 3, n: 6 },
    { q: "Avec quoi fabrique-t-on le verre ?", o: ["Avec du sable", "Avec du bois", "Avec du sel"], x: "On chauffe du sable à très haute température, jusqu'à ce qu'il fonde.", n: 3 },
    { q: "Quelle est la vitesse de la lumière, environ ?", o: ["Trois cent mille kilomètres par seconde", "Trois cents kilomètres heure", "Mille kilomètres par seconde"], x: "En une seconde, la lumière pourrait faire plus de sept fois le tour de la Terre.", n: 4 },
    { q: "Combien de joueurs une équipe de football a-t-elle sur le terrain ?", o: ["Onze", "Neuf", "Quinze"], s: [/ (onze|11) /, / (neuf|9) /, / (quinze|15) /], x: "Onze joueurs, dont un gardien de but.", k: 1, n: 1 },
    { q: "Avec quel ballon joue-t-on au rugby ?", o: ["Un ballon ovale", "Un ballon rond", "Une petite balle"], x: "Le ballon ovale rebondit de façon imprévisible.", k: 1, n: 1 },
    { q: "Quelle est la couleur du maillot du premier au classement du Tour de France ?", o: ["Jaune", "Vert", "Rouge"], x: "Le maillot jaune récompense le premier du classement général.", k: 1, n: 1 },
    { q: "Tous les combien d'années ont lieu les Jeux olympiques d'été ?", o: ["Tous les quatre ans", "Tous les ans", "Tous les dix ans"], x: "Les Jeux olympiques d'été et d'hiver ont lieu chacun tous les quatre ans, en alternance tous les deux ans.", k: 1, n: 1 },
    { q: "Combien d'anneaux compte le drapeau olympique ?", o: ["Cinq", "Trois", "Sept"], s: [/ (cinq|5) /, / (trois|3) /, / (sept|7) /], x: "Cinq anneaux entrelacés, symbole de l'union des continents.", k: 1, n: 1 },
    { q: "Quel tournoi de tennis se joue sur terre battue, à Paris ?", o: ["Roland-Garros", "Wimbledon", "L'US Open"], x: "Roland-Garros porte le nom d'un aviateur français.", n: 3 },
    { q: "Dans quel sport utilise-t-on un volant ?", o: ["Le badminton", "Le tennis", "Le golf"], x: "Au badminton, on se renvoie un volant avec une raquette.", k: 1, n: 1 },
    { q: "Au judo, de quelle couleur est la ceinture des débutants ?", o: ["Blanche", "Noire", "Rouge"], x: "On commence avec la ceinture blanche, puis on progresse de couleur en couleur.", k: 1, n: 1 },
    { q: "Au basket, combien de points vaut un panier marqué de très loin ?", o: ["Trois", "Deux", "Cinq"], s: [/ (trois|3) /, / (deux|2) /, / (cinq|5) /], x: "Derrière la ligne des trois points, le panier en vaut trois.", n: 3 },
    { q: "Quel sport se joue avec des clubs et une petite balle qu'on envoie dans des trous ?", o: ["Le golf", "Le hockey", "Le baseball"], x: "Au golf, il faut mettre la balle dans le trou en le moins de coups possible.", k: 1, n: 1 },
    { q: "Quelle distance mesure un marathon ?", o: ["Environ quarante-deux kilomètres", "Environ dix kilomètres", "Environ cent kilomètres"], s: [/ (quarante deux|42) /, / (dix|10) /, / (cent|100) /], x: "Exactement quarante-deux kilomètres et cent quatre-vingt-quinze mètres.", n: 2 },
    { q: "Comment s'appelle la petite boule qu'on vise à la pétanque ?", o: ["Le cochonnet", "Le palet", "La quille"], x: "La pétanque est née à La Ciotat, en Provence.", k: 1, n: 1 },
    { q: "Qui est à l'origine des Jeux olympiques modernes ?", o: ["Pierre de Coubertin", "Louis Pasteur", "Gustave Eiffel"], x: "Ce Français a relancé les Jeux olympiques, à la fin du dix-neuvième siècle.", n: 3 },
    { q: "Combien de joueurs compte une équipe de rugby à quinze sur le terrain ?", o: ["Quinze", "Onze", "Sept"], s: [/ (quinze|15) /, / (onze|11) /, / (sept|7) /], x: "Comme son nom l'indique ! Il existe aussi un rugby à sept.", k: 1, n: 1 },
    { q: "Combien de cordes a une guitare classique ?", o: ["Six", "Quatre", "Douze"], s: [/ (six|6) /, / (quatre|4) /, / (douze|12) /], x: "Une guitare classique a six cordes, en nylon. On les pince avec les doigts, et la caisse en bois amplifie le son.", k: 1, n: 1 },
    { q: "Quel compositeur a écrit ses plus grandes œuvres alors qu'il était devenu presque sourd ?", o: ["Beethoven", "Mozart", "Vivaldi"], x: "Beethoven a composé sa Neuvième Symphonie en étant presque totalement sourd.", n: 3 },
    { q: "Quel compositeur, enfant prodige, est né à Salzbourg ?", o: ["Mozart", "Chopin", "Bach"], x: "Mozart composait déjà de petits morceaux à cinq ans.", n: 3 },
    { q: "Qui a peint les célèbres Nymphéas ?", o: ["Claude Monet", "Pablo Picasso", "Van Gogh"], x: "Monet a peint les nénuphars de son jardin de Giverny.", n: 3 },
    { q: "Qui a écrit Les Misérables ?", o: ["Victor Hugo", "Émile Zola", "Molière"], x: "Victor Hugo a aussi écrit Notre-Dame de Paris.", n: 3 },
    { q: "Qui a écrit la fable Le Corbeau et le Renard ?", o: ["Jean de La Fontaine", "Charles Perrault", "Molière"], x: "La Fontaine a écrit des centaines de fables avec des animaux.", k: 1, n: 1 },
    { q: "Qui a écrit Le Petit Prince ?", o: ["Antoine de Saint-Exupéry", "Jules Verne", "Victor Hugo"], x: "Saint-Exupéry était aussi aviateur : comme le narrateur du livre, il a lui-même dû se poser en catastrophe dans le désert du Sahara.", k: 1, n: 1 },
    { q: "Qui a écrit Vingt mille lieues sous les mers ?", o: ["Jules Verne", "Alexandre Dumas", "Victor Hugo"], x: "Dans ce roman, le capitaine Nemo explore les océans à bord du Nautilus.", n: 3 },
    { q: "Quel instrument a quatre-vingt-huit touches ?", o: ["Le piano", "La guitare", "La flûte"], x: "Un piano classique a cinquante-deux touches blanches et trente-six noires.", k: 1, n: 1 },
    { q: "Dans quel musée peut-on voir la Joconde ?", o: ["Le Louvre", "Le musée d'Orsay", "Le centre Pompidou"], x: "Le Louvre, à Paris, est l'un des musées les plus visités au monde.", k: 1, n: 1 },
    { q: "Combien de notes compte la gamme do, ré, mi, fa, sol, la, si ?", o: ["Sept", "Huit", "Cinq"], s: [/ (sept|7) /, / (huit|8) /, / (cinq|5) /], x: "Sept notes, puis on recommence au do suivant.", k: 1, n: 1 },
    { q: "Qui a écrit les contes de Cendrillon et du Petit Chaperon rouge ?", o: ["Charles Perrault", "Jean de La Fontaine", "Victor Hugo"], x: "Charles Perrault a publié ses contes à la fin du dix-septième siècle.", n: 3 },
    { q: "Lequel de ces instruments est un instrument à vent ?", o: ["La flûte", "Le violon", "Le tambour"], x: "On souffle dans la flûte. Le violon est à cordes, le tambour à percussion.", k: 1, n: 1 },
    { q: "Quel mouvement de peinture doit son nom à un tableau de Monet ?", o: ["L'impressionnisme", "Le cubisme", "Le surréalisme"], x: "Le tableau s'appelle Impression, soleil levant.", n: 4 },
    { q: "Quel sculpteur français a imaginé la statue de la Liberté ?", o: ["Auguste Bartholdi", "Auguste Rodin", "Gustave Courbet"], x: "Gustave Eiffel en a conçu la structure intérieure.", d: 3, n: 6 },
    { q: "De quel pays vient la pizza ?", o: ["L'Italie", "L'Espagne", "La Grèce"], x: "La pizza vient de Naples, en Italie.", k: 1, n: 1 },
    { q: "Quel est l'ingrédient principal du pain ?", o: ["La farine", "Le riz", "Le sucre"], x: "Le pain est fait de farine, d'eau, de sel et de levure.", k: 1, n: 1 },
    { q: "Avec quoi fabrique-t-on le chocolat ?", o: ["Les fèves de cacao", "Les grains de café", "Les noisettes"], x: "Les fèves de cacao poussent dans les fruits du cacaoyer.", k: 1, n: 1 },
    { q: "Avec quel lait fabrique-t-on le roquefort ?", o: ["Du lait de brebis", "Du lait de vache", "Du lait de chèvre"], x: "Le roquefort est affiné dans des caves naturelles de l'Aveyron.", n: 3 },
    { q: "Quel fruit sert à faire le cidre ?", o: ["La pomme", "La fraise", "La banane"], x: "On presse les pommes pour en tirer le jus, puis on le laisse fermenter : des levures transforment le sucre en alcool et en bulles. Le cidre est une spécialité de Normandie et de Bretagne.", k: 1, n: 1 },
    { q: "Quel fruit sert à faire le guacamole ?", o: ["L'avocat", "La banane", "La mangue"], x: "Le guacamole est une recette mexicaine à base d'avocat écrasé.", k: 1, n: 1 },
    { q: "De quel pays viennent les sushis ?", o: ["Du Japon", "De la Chine", "De l'Inde"], x: "Les sushis associent du riz vinaigré et, souvent, du poisson cru.", k: 1, n: 1 },
    { q: "Dans quoi pousse souvent le riz ?", o: ["Dans des rizières inondées", "Dans les arbres", "Dans le désert"], x: "Le riz aime avoir les pieds dans l'eau. L'eau des rizières gêne aussi la pousse des mauvaises herbes.", k: 1, n: 2 },
    { q: "Quelle région française est célèbre pour sa choucroute ?", o: ["L'Alsace", "La Bretagne", "La Provence"], x: "La choucroute, c'est du chou coupé en fines lamelles qu'on laisse fermenter avec du sel. En Alsace, on la sert avec des saucisses et de la charcuterie.", n: 3 },
    { q: "Quelle ville a donné son nom à une moutarde célèbre ?", o: ["Dijon", "Nice", "Lille"], x: "La moutarde de Dijon est une recette : des graines de moutarde broyées avec du vinaigre ou du jus de raisins pas mûrs. Son nom désigne la recette, pas forcément la ville où elle est fabriquée.", n: 3 },
    { q: "Avec quoi les abeilles fabriquent-elles le miel ?", o: ["Avec le nectar des fleurs", "Avec de l'eau de pluie", "Avec des feuilles"], x: "Les abeilles butinent le nectar, puis le transforment en miel dans la ruche.", k: 1, n: 1 },
    { q: "D'où vient la pomme de terre ?", o: ["D'Amérique du Sud", "D'Europe", "D'Afrique"], x: "Elle vient des Andes. Parmentier en a fait la promotion en France au dix-huitième siècle.", n: 3 },
    { q: "Quel légume fait pleurer quand on le coupe ?", o: ["L'oignon", "La carotte", "La courgette"], x: "En le coupant, l'oignon libère un gaz qui irrite les yeux.", k: 1, n: 1 },
    { q: "De quelle couleur étaient souvent les carottes autrefois ?", o: ["Violettes ou jaunes", "Bleues", "Noires et blanches"], x: "Les carottes orange se sont imposées bien plus tard, après avoir été sélectionnées par des cultivateurs des Pays-Bas, vers le dix-septième siècle.", n: 4 },
    { q: "Où récolte-t-on le célèbre sel de Guérande ?", o: ["Dans des marais salants", "Dans une mine", "Dans un lac de montagne"], x: "Il est récolté à la main, en Loire-Atlantique.", n: 3 },
    { q: "Qui a inventé le cinématographe ?", o: ["Les frères Lumière", "Les frères Montgolfier", "Les frères Grimm"], x: "Les frères Lumière ont présenté leurs films à Paris, en mille huit cent quatre-vingt-quinze.", k: 1, n: 1 },
    { q: "Qui a inventé l'écriture pour les aveugles, qu'on lit avec les doigts ?", o: ["Louis Braille", "Louis Pasteur", "Louis Lumière"], x: "Louis Braille, devenu aveugle enfant, a inventé son alphabet à l'adolescence.", k: 1, n: 1 },
    { q: "Qui a mis au point le vaccin contre la rage ?", o: ["Louis Pasteur", "Marie Curie", "Isaac Newton"], x: "Pasteur l'a mis au point en mille huit cent quatre-vingt-cinq.", n: 3 },
    { q: "Qui a fait voler les premières montgolfières ?", o: ["Les frères Montgolfier", "Les frères Lumière", "Les frères Wright"], x: "C'était en France, en mille sept cent quatre-vingt-trois. Les tout premiers passagers d'une montgolfière ont été un mouton, un canard et un coq !", k: 1, n: 2 },
    { q: "Qui a mis au point l'imprimerie à caractères mobiles en Europe ?", o: ["Gutenberg", "Galilée", "Léonard de Vinci"], x: "Gutenberg l'a mise au point vers mille quatre cent cinquante.", n: 3 },
    { q: "Quel savant a découvert des lunes autour de Jupiter grâce à sa lunette ?", o: ["Galilée", "Pasteur", "Gutenberg"], x: "Galilée a observé quatre lunes de Jupiter, en mille six cent dix.", d: 3, n: 6 },
    { q: "Quel médecin français a inventé le stéthoscope ?", o: ["René Laennec", "Louis Pasteur", "Claude Bernard"], x: "Laennec l'a inventé en mille huit cent seize, d'abord avec un simple rouleau de papier.", d: 3, n: 6 },
    { q: "Quelle invention s'inspire des boules de bardane qui s'accrochent aux poils ?", o: ["Le velcro", "La fermeture éclair", "Le bouton"], x: "L'ingénieur suisse Georges de Mestral a remarqué que ces boules, accrochées aux poils de son chien, étaient couvertes de minuscules crochets. Il a imité ce système : des crochets d'un côté, des petites boucles de l'autre.", n: 3 },
    { q: "Qui a réalisé la plus ancienne photographie connue ?", o: ["Nicéphore Niépce", "Louis Daguerre", "Auguste Lumière"], x: "Niépce l'a réalisée vers mille huit cent vingt-sept, depuis sa fenêtre.", d: 3, n: 7 },
    { q: "Quelle invention a plus de cinq mille ans ?", o: ["La roue", "Le vélo", "L'horloge à pendule"], x: "Les plus anciennes roues connues, en Mésopotamie et en Europe, ont plus de cinq mille ans. Elles ont servi aux potiers, puis aux chariots.", k: 1, n: 1 },
    { q: "Quel est le plus grand des félins ?", o: ["Le tigre", "Le lion", "Le jaguar"], x: "Le tigre de Sibérie peut dépasser trois mètres de long, queue comprise, et peser plus de deux cent cinquante kilos.", k: 1, n: 1 },
    { q: "Quel félin vit en groupe ?", o: ["Le lion", "Le tigre", "Le léopard"], x: "Le lion vit en troupe. Le tigre et le léopard vivent seuls.", k: 1, n: 1 },
    { q: "Chez les lions, qui chasse le plus souvent ?", o: ["Les lionnes", "Les lions", "Les lionceaux"], x: "Les lionnes chassent souvent en équipe.", k: 1, n: 1 },
    { q: "Quel félin aime l'eau et nage très bien ?", o: ["Le tigre", "Le guépard", "Le lynx"], x: "Le tigre se baigne volontiers, surtout quand il fait chaud.", n: 2 },
    { q: "Comment s'appelle le petit du lion ?", o: ["Le lionceau", "Le faon", "Le marcassin"], x: "Le faon est le petit de la biche, le marcassin celui du sanglier.", k: 1, n: 1 },
    { q: "Quel félin a des touffes de poils au bout des oreilles ?", o: ["Le lynx", "Le puma", "Le guépard"], x: "Ces petits pinceaux de poils sont la signature du lynx.", n: 3 },
    { q: "Quel félin a la morsure la plus puissante par rapport à sa taille ?", o: ["Le jaguar", "Le lion", "Le tigre"], x: "Le jaguar peut percer la carapace d'une tortue.", d: 3, n: 6 },
    { q: "Qu'est-ce qu'une panthère noire ?", o: ["Un léopard ou un jaguar très foncé", "Une espèce de félin à part", "Un croisement de lion et de tigre"], x: "Ses taches existent toujours : on les voit à la lumière.", d: 3, n: 6 },
    { q: "Quel félin hisse ses proies dans les arbres ?", o: ["Le léopard", "Le lion", "Le guépard"], x: "Ainsi, les lions et les hyènes ne peuvent pas les lui voler.", n: 4 },
    { q: "Lequel de ces félins ne sait pas rugir ?", o: ["Le puma", "Le lion", "Le jaguar"], x: "Le puma miaule, siffle et pousse des cris perçants, mais il ne rugit pas.", d: 3, n: 5 },
    { q: "Quel est le plus grand félin sauvage d'Europe ?", o: ["Le lynx boréal", "Le chat forestier", "Le léopard des neiges"], x: "On trouve le lynx boréal en France, notamment dans le Jura. Le léopard des neiges vit en Asie.", n: 4 },
    { q: "Quel félin ne peut pas rentrer complètement ses griffes ?", o: ["Le guépard", "Le tigre", "Le lynx"], x: "Ses griffes l'aident à accrocher le sol, comme des crampons.", d: 3, n: 5 },
    { q: "Sous quel autre nom connaît-on le puma ?", o: ["Le couguar", "L'ocelot", "Le caracal"], x: "Le puma, ou couguar, vit du Canada jusqu'au sud de l'Amérique du Sud.", d: 3, n: 5 },
    { q: "Quel félin s'enroule dans sa longue queue comme dans une écharpe ?", o: ["Le léopard des neiges", "Le lynx", "Le serval"], x: "Il vit dans les hautes montagnes d'Asie, où il fait très froid.", d: 3, n: 6 },
    { q: "Sur quel continent vit le tigre à l'état sauvage ?", o: ["En Asie", "En Afrique", "En Amérique"], x: "Il n'y a pas de tigres sauvages en Afrique : seulement en Asie.", k: 1, n: 2 },
    { q: "De quel animal descend le chat domestique ?", o: ["Du chat sauvage d'Afrique", "Du lynx", "Du serval"], x: "Il a été apprivoisé il y a environ dix mille ans, au Proche-Orient.", d: 3, n: 6 },
    { q: "Quel est le plus grand félin d'Amérique ?", o: ["Le jaguar", "Le puma", "L'ocelot"], x: "Le jaguar vit surtout dans les forêts d'Amérique du Sud.", n: 3 },
    { q: "Quel animal de la savane a des rayures noires et blanches ?", o: ["Le zèbre", "Le gnou", "L'antilope"], x: "Chaque zèbre a des rayures différentes, comme une empreinte digitale. Selon des études, ces rayures aideraient surtout à éloigner les mouches piqueuses.", k: 1, n: 1 },
    { q: "Quel arbre géant de la savane stocke de l'eau dans son tronc ?", o: ["Le baobab", "Le sapin", "Le chêne"], x: "Le baobab garde de l'eau pour la saison sèche.", k: 1, n: 1 },
    { q: "Où l'hippopotame passe-t-il ses journées ?", o: ["Dans l'eau", "Dans les arbres", "Dans un terrier"], x: "Il se protège ainsi du soleil, et sort brouter la nuit.", k: 1, n: 1 },
    { q: "De quoi est faite la corne du rhinocéros ?", o: ["De kératine, comme nos ongles", "D'os", "D'ivoire"], x: "La kératine est aussi la matière de nos cheveux et de nos ongles.", n: 3 },
    { q: "Quels animaux font la grande migration annuelle entre la Tanzanie et le Kenya ?", o: ["Les gnous", "Les girafes", "Les rhinocéros"], x: "Plus d'un million de gnous migrent chaque année, accompagnés de zèbres.", n: 3 },
    { q: "Quel éléphant a les plus grandes oreilles ?", o: ["L'éléphant d'Afrique", "L'éléphant d'Asie", "Ils ont les mêmes"], x: "Il les agite comme des éventails pour se rafraîchir.", n: 3 },
    { q: "Comment le phacochère broute-t-il l'herbe rase ?", o: ["À genoux sur ses pattes avant", "Couché sur le dos", "Debout sur ses pattes arrière"], x: "Il a même des callosités sur les genoux.", d: 3, n: 6 },
    { q: "Comment se nourrit la hyène tachetée ?", o: ["Elle chasse une grande partie de ses proies", "Seulement de cadavres", "Seulement d'herbe"], x: "Contrairement à sa réputation, la hyène tachetée est une excellente chasseuse.", d: 3, n: 6 },
    { q: "Dans quel parc de Tanzanie a lieu la grande migration des gnous ?", o: ["Le Serengeti", "Le parc Kruger", "Yellowstone"], x: "Le parc Kruger est en Afrique du Sud, Yellowstone aux États-Unis.", d: 3, n: 5 },
    { q: "Quel oiseau de la savane court très vite mais ne vole pas ?", o: ["L'autruche", "L'aigle", "Le vautour"], x: "L'autruche peut courir à environ soixante-dix kilomètres heure.", k: 1, n: 1 },
    { q: "Quel singe roux vit à Bornéo et à Sumatra ?", o: ["L'orang-outan", "Le gorille", "Le babouin"], x: "L'orang-outan passe presque toute sa vie dans les arbres.", k: 1, n: 1 },
    { q: "Que signifie le mot orang-outan ?", o: ["Homme de la forêt", "Singe roux", "Grand-père des arbres"], x: "Le mot vient du malais : orang veut dire homme, et hutan veut dire forêt.", n: 4 },
    { q: "Qu'utilisent les chimpanzés pour attraper les termites ?", o: ["Un bâton", "Un caillou", "Une plume"], x: "Ils glissent une brindille dans la termitière, puis lèchent les termites accrochées.", k: 1, n: 1 },
    { q: "Dans quel pays vit le bonobo, et nulle part ailleurs ?", o: ["La République démocratique du Congo", "Le Kenya", "L'Indonésie"], x: "Le bonobo vit au sud du fleuve Congo.", d: 3, n: 6 },
    { q: "Chez les bonobos, qui domine plutôt le groupe ?", o: ["Les femelles", "Les mâles", "Les plus jeunes"], x: "Contrairement aux chimpanzés, les bonobos vivent dans des groupes dominés par les femelles.", d: 3, n: 7 },
    { q: "Comment se déplace le gibbon ?", o: ["En se balançant de branche en branche", "En sautant comme un kangourou", "En rampant"], x: "Avec ses très longs bras, le gibbon est un acrobate des arbres.", k: 1, n: 2 },
    { q: "Lequel de ces singes n'a pas de queue ?", o: ["Le gibbon", "Le babouin", "Le ouistiti"], x: "Comme les grands singes, le gibbon n'a pas de queue.", d: 3, n: 5 },
    { q: "Quel est le plus grand des singes à queue ?", o: ["Le mandrill", "Le babouin", "Le macaque"], x: "Le mandrill a un visage rouge et bleu très reconnaissable.", d: 3, n: 6 },
    { q: "Quel singe se baigne dans des sources chaudes en hiver ?", o: ["Le macaque japonais", "Le gorille", "Le ouistiti"], x: "Ces macaques vivent dans des montagnes enneigées.", n: 4 },
    { q: "Quel singe d'Amérique du Sud pousse des cris qu'on entend de très loin ?", o: ["Le singe hurleur", "Le chimpanzé", "Le babouin"], x: "Son cri peut porter à plusieurs kilomètres.", k: 1, n: 2 },
    { q: "Quel petit singe d'Amérique du Sud tient presque dans une main ?", o: ["Le ouistiti", "Le gorille", "L'orang-outan"], x: "Le ouistiti pygmée pèse à peine une centaine de grammes.", k: 1, n: 1 },
    { q: "Combien pèse environ un ouistiti pygmée adulte ?", o: ["Une centaine de grammes", "Environ un kilo", "Environ cinq kilos"], s: [/ (centaine|cent|100) /, / (un kilo|1 kilo|kilo) /, / (cinq|5) /], x: "C'est l'un des plus petits singes du monde.", d: 3, n: 7 },
    { q: "Lequel de ces animaux est un grand singe ?", o: ["Le chimpanzé", "Le babouin", "Le macaque"], x: "Les grands singes sont le gorille, le chimpanzé, le bonobo et l'orang-outan. Le babouin et le macaque ont une queue.", d: 3, n: 5 },
    { q: "Quel singe d'Afrique vit en grandes troupes, avec un museau allongé comme celui d'un chien ?", o: ["Le babouin", "Le gibbon", "L'orang-outan"], x: "Les babouins vivent dans les savanes et les montagnes d'Afrique.", n: 4 },
    { q: "Comment les gibbons marquent-ils leur territoire ?", o: ["En chantant en duo", "En tambourinant sur les arbres", "En creusant le sol"], x: "Le mâle et la femelle chantent ensemble, souvent le matin.", d: 3, n: 7 },
    { q: "Pourquoi les singes s'épouillent-ils entre eux ?", o: ["Pour se nettoyer et rester amis", "Pour se battre", "Pour jouer à cache-cache"], x: "L'épouillage renforce les liens dans le groupe.", k: 1, n: 1 },
    { q: "Sur quelle île vivent naturellement les lémuriens ?", o: ["Madagascar", "La Réunion", "La Corse"], x: "Les lémuriens ne vivent nulle part ailleurs à l'état sauvage.", k: 1, n: 1 },
    { q: "Pourquoi certaines grenouilles de la jungle ont-elles des couleurs très vives ?", o: ["Pour prévenir qu'elles sont toxiques", "Pour se cacher", "Pour attirer les oiseaux"], x: "Leurs couleurs disent aux prédateurs : attention, je suis dangereuse !", k: 1, n: 2 },
    { q: "Quel est le serpent le plus lourd du monde ?", o: ["L'anaconda vert", "Le python réticulé", "Le cobra royal"], x: "L'anaconda est le plus lourd ; le python réticulé est le plus long.", d: 3, n: 5 },
    { q: "Quel est le plus long serpent du monde ?", o: ["Le python réticulé", "L'anaconda vert", "Le mamba noir"], x: "Le python réticulé peut dépasser six mètres. L'anaconda, lui, est plus lourd.", d: 3, n: 5 },
    { q: "Quel est le plus gros rongeur du monde ?", o: ["Le capybara", "Le castor", "Le rat musqué"], x: "Le capybara, d'Amérique du Sud, peut peser plus de cinquante kilos. Il vit près des rivières et nage très bien, grâce à ses pattes un peu palmées.", n: 2 },
    { q: "Que cultivent les fourmis coupe-feuilles dans leur nid ?", o: ["Des champignons", "Des fleurs", "Des graines de blé"], x: "Les feuilles découpées servent d'engrais à leur jardin de champignons.", d: 3, n: 6 },
    { q: "Comment appelle-t-on l'étage le plus haut de la forêt tropicale ?", o: ["La canopée", "La clairière", "Le sous-bois"], x: "Une grande partie des animaux de la jungle vit dans la canopée.", n: 3 },
    { q: "Quelle matière vient de la sève d'un arbre tropical, l'hévéa ?", o: ["Le caoutchouc", "Le plastique", "Le nylon"], x: "On recueille le latex de l'hévéa pour fabriquer du caoutchouc naturel.", n: 3 },
    { q: "Dans quelle forêt vit le paresseux ?", o: ["La forêt tropicale d'Amérique", "La forêt de Brocéliande", "La taïga de Sibérie"], x: "Le paresseux vit suspendu dans les arbres de la forêt tropicale. Il bouge si lentement que de petites algues verdissent son pelage, ce qui l'aide à se camoufler.", k: 1, n: 1 },
    { q: "Quel insecte ressemble à une brindille ?", o: ["Le phasme", "La coccinelle", "L'abeille"], x: "Le phasme ressemble tant à une brindille, par sa forme et sa couleur, que les oiseaux passent à côté sans le voir. Certains se balancent même comme une branche dans le vent.", k: 1, n: 1 },
    { q: "Quel insecte peut tourner la tête pour regarder derrière lui ?", o: ["La mante religieuse", "La fourmi", "Le papillon"], x: "La mante religieuse guette ses proies sans bouger, puis attaque très vite.", n: 3 },
    { q: "Quel insecte s'oriente grâce à la Voie lactée ?", o: ["Le bousier", "La mouche", "Le moustique"], x: "Ce scarabée roule sa boule bien droit grâce à la lumière des étoiles.", d: 3, n: 6 },
    { q: "Combien d'ailes a une mouche ?", o: ["Deux", "Quatre", "Six"], s: [/ (deux|2) /, / (quatre|4) /, / (six|6) /], x: "La plupart des insectes ont quatre ailes, mais la mouche n'en a que deux.", d: 3, n: 5 },
    { q: "Comment s'appelle la science qui étudie les insectes ?", o: ["L'entomologie", "L'ornithologie", "L'ichtyologie"], x: "L'ornithologie étudie les oiseaux, l'ichtyologie les poissons.", d: 3, n: 5 },
    { q: "Avec quoi les abeilles construisent-elles les alvéoles de la ruche ?", o: ["Avec de la cire", "Avec de la boue", "Avec du bois"], x: "Les abeilles fabriquent la cire avec des glandes de leur ventre.", k: 1, n: 2 },
    { q: "Que mangent surtout les termites ?", o: ["Du bois", "De la viande", "Des fruits"], x: "Les termites digèrent le bois grâce à des microbes qui vivent dans leur ventre.", n: 3 },
    { q: "Quel animal porte sa maison sur son dos ?", o: ["L'escargot", "La limace", "Le ver de terre"], x: "L'escargot se cache dans sa coquille quand il fait trop sec.", k: 1, n: 1 },
    { q: "Comment s'appelle le petit du loup ?", o: ["Le louveteau", "Le renardeau", "Le lionceau"], x: "Le louveteau naît aveugle, dans une tanière, et toute la meute aide ensuite à le nourrir. Le renardeau, lui, est le petit du renard.", k: 1, n: 1 },
    { q: "Quel animal surnomme-t-on le roi des animaux ?", o: ["Le lion", "Le tigre", "Le gorille"], x: "Avec sa crinière, le lion est le symbole de la force et du courage.", k: 1, n: 1 },
    { q: "Comment appelle-t-on un animal qui mange de tout ?", o: ["Omnivore", "Herbivore", "Carnivore"], x: "L'herbivore mange des plantes, le carnivore de la viande, l'omnivore un peu de tout.", n: 3 },
    { q: "Quel animal, qui n'est pas un primate, a des empreintes digitales presque identiques aux nôtres ?", o: ["Le koala", "Le panda", "Le raton laveur"], x: "Même au microscope, les empreintes du koala ressemblent beaucoup aux nôtres.", d: 3, n: 7 },
    { q: "À part l'ornithorynque, quel mammifère pond des œufs ?", o: ["L'échidné", "Le tatou", "Le pangolin"], x: "L'ornithorynque et l'échidné sont des monotrèmes : des mammifères qui pondent.", d: 3, n: 6 },
    { q: "Quel mammifère est couvert d'écailles ?", o: ["Le pangolin", "Le hérisson", "Le porc-épic"], x: "Le pangolin se roule en boule, protégé par ses écailles.", d: 3, n: 5 },
    { q: "En combien de compartiments l'estomac de la vache est-il divisé ?", o: ["Quatre", "Deux", "Six"], s: [/ (quatre|4) /, / (deux|2) /, / (six|6) /], x: "La panse, le bonnet, le feuillet et la caillette.", d: 3, n: 6 },
    { q: "Quel animal peut dormir debout ?", o: ["Le cheval", "Le chien", "Le chat"], x: "Le cheval peut somnoler debout, grâce à un système qui bloque ses pattes.", k: 1, n: 1 },
    { q: "Quel est le plus petit océan ?", o: ["L'océan Arctique", "L'océan Indien", "L'océan Atlantique"], x: "L'océan Arctique, autour du pôle Nord, est plus de dix fois plus petit que le Pacifique.", n: 3 },
    { q: "Quel est le plus long fleuve d'Europe ?", o: ["La Volga", "Le Danube", "Le Rhin"], x: "La Volga coule en Russie et se jette dans la mer Caspienne.", d: 3, n: 5 },
    { q: "Dans quelle mer se jette le Danube ?", o: ["La mer Noire", "La mer du Nord", "La Méditerranée"], x: "Le Danube forme un grand delta en Roumanie avant d'atteindre la mer Noire.", d: 3, n: 6 },
    { q: "Quel fleuve a le plus grand débit du monde ?", o: ["L'Amazone", "Le Nil", "Le Mississippi"], x: "L'Amazone rejette à elle seule environ un cinquième de l'eau douce versée dans les océans.", n: 3 },
    { q: "Comment appelle-t-on l'endroit où un fleuve rejoint la mer ?", o: ["L'embouchure", "La source", "Le méandre"], x: "La source est le début du cours d'eau, l'embouchure sa fin.", k: 1, n: 2 },
    { q: "Comment appelle-t-on l'endroit où naît une rivière ?", o: ["La source", "L'embouchure", "L'estuaire"], x: "Une source peut être un simple filet d'eau qui sort de terre.", k: 1, n: 1 },
    { q: "Comment appelle-t-on un cours d'eau qui se jette dans un autre ?", o: ["Un affluent", "Un estuaire", "Un delta"], x: "La Marne, par exemple, est un affluent de la Seine.", n: 3 },
    { q: "Quel détroit relie la Méditerranée à l'océan Atlantique ?", o: ["Le détroit de Gibraltar", "Le Bosphore", "Le détroit de Béring"], x: "Il sépare l'Espagne du Maroc.", n: 3 },
    { q: "Quel détroit sépare l'Asie de l'Amérique ?", o: ["Le détroit de Béring", "Le détroit de Magellan", "Le détroit de Gibraltar"], x: "Il ne mesure qu'environ quatre-vingts kilomètres de large.", d: 3, n: 6 },
    { q: "Quel canal relie la Méditerranée à la mer Rouge ?", o: ["Le canal de Suez", "Le canal de Panama", "Le canal du Midi"], x: "Il évite aux bateaux de faire le tour de l'Afrique.", n: 3 },
    { q: "Quel canal relie l'Atlantique au Pacifique ?", o: ["Le canal de Panama", "Le canal de Suez", "Le canal de Corinthe"], x: "Il traverse l'Amérique centrale.", n: 3 },
    { q: "Quel fleuve traverse Bordeaux ?", o: ["La Garonne", "La Dordogne", "La Loire"], x: "La Garonne rejoint ensuite la Dordogne pour former l'estuaire de la Gironde.", n: 3 },
    { q: "Quel fleuve traverse Londres ?", o: ["La Tamise", "Le Rhin", "La Seine"], x: "La Tamise passe au pied de Big Ben.", n: 3 },
    { q: "Quel fleuve traverse Rome ?", o: ["Le Tibre", "L'Arno", "Le Pô"], x: "L'Arno traverse Florence, et le Pô le nord de l'Italie.", d: 3, n: 5 },
    { q: "Combien de doigts avons-nous en tout, aux deux mains ?", o: ["Dix", "Huit", "Douze"], s: [/ (dix|10) /, / (huit|8) /, / (douze|12) /], x: "Cinq doigts à chaque main, pouces compris.", k: 1, n: 1 },
    { q: "Que protège le crâne ?", o: ["Le cerveau", "Le cœur", "L'estomac"], x: "Le crâne est une boîte en os autour du cerveau. Le cœur est protégé par les côtes.", k: 1, n: 1 },
    { q: "Combien de litres de sang un adulte a-t-il environ ?", o: ["Environ cinq litres", "Environ un litre", "Environ vingt litres"], s: [/ (cinq|5) /, / (un|1) litre/, / (vingt|20) /], x: "Environ cinq litres, qui font le tour du corps en une minute environ.", n: 3 },
    { q: "Quel organe peut repousser en partie quand on en retire un morceau ?", o: ["Le foie", "Le cœur", "Le cerveau"], x: "Même si on en retire une grande partie, le foie peut retrouver presque sa taille en quelques semaines. C'est ce qui permet de donner un morceau de son foie à un malade.", d: 3, n: 5 },
    { q: "Quel organe fabrique l'insuline ?", o: ["Le pancréas", "Le foie", "La thyroïde"], x: "L'insuline permet au sucre du sang d'entrer dans les cellules, qui s'en servent comme carburant. Quand le corps n'en fabrique plus assez, on parle de diabète.", d: 3, n: 5 },
    { q: "Combien de vertèbres compte notre cou ?", o: ["Sept", "Douze", "Cinq"], s: [/ (sept|7) /, / (douze|12) /, / (cinq|5) /], x: "Sept vertèbres cervicales, exactement comme la girafe.", d: 3, n: 5 },
    { q: "Combien de cavités compte le cœur humain ?", o: ["Quatre", "Deux", "Trois"], s: [/ (quatre|4) /, / (deux|2) /, / (trois|3) /], x: "Deux oreillettes et deux ventricules.", d: 3, n: 5 },
    { q: "Quel sens utilise-t-on avec les oreilles ?", o: ["L'ouïe", "La vue", "Le goût"], x: "Les oreilles servent à entendre, et aussi à garder l'équilibre.", k: 1, n: 1 },
    { q: "Quel groupe sanguin peut donner ses globules rouges à tout le monde ?", o: ["O négatif", "AB positif", "A positif"], s: [/ o negatif /, / ab positif /, / a positif /], x: "On l'appelle le donneur universel.", d: 3, n: 5 },
    { q: "Quelle zone du cerveau, importante pour la mémoire, porte le nom d'un poisson ?", o: ["L'hippocampe", "La sole", "La raie"], x: "Elle doit son nom à sa forme, qui rappelle celle de l'hippocampe.", d: 3, n: 5 },
    { q: "Combien avons-nous de cheveux sur la tête, environ ?", o: ["Environ cent mille", "Environ dix mille", "Environ un million"], s: [/ (cent mille|100000|100 000) /, / (dix mille|10000|10 000) /, / million /], x: "Et on en perd des dizaines chaque jour, qui repoussent.", n: 4 },
    { q: "Où se fait surtout la digestion des aliments ?", o: ["Dans l'estomac et l'intestin", "Dans les poumons", "Dans le cerveau"], x: "L'estomac brasse les aliments avec des sucs acides, puis l'intestin les découpe en minuscules morceaux qui passent dans le sang pour nourrir le corps.", k: 1, n: 2 },
    { q: "Quelle vitamine notre peau fabrique-t-elle grâce au soleil ?", o: ["La vitamine D", "La vitamine C", "La vitamine A"], s: [/vitamine (d|de|des|dé) /, /vitamine (c|ce|se|ces) /, /vitamine a /], x: "La vitamine D aide à fixer le calcium dans les os.", d: 3, n: 5 },
    { q: "Qui a découvert la pénicilline ?", o: ["Alexander Fleming", "Louis Pasteur", "Marie Curie"], x: "Fleming l'a découverte presque par hasard, dans une boîte de culture oubliée.", n: 3 },
    { q: "En quelle année Fleming a-t-il découvert la pénicilline ?", o: ["1928", "1898", "1945"], s: [/vingt huit|1928|28/, /quatre vingt dix huit|1898|98/, /quarante cinq|1945|45/], x: "C'était en mille neuf cent vingt-huit, à Londres.", d: 3, n: 7 },
    { q: "Quels éléments Marie et Pierre Curie ont-ils découverts ?", o: ["Le polonium et le radium", "L'oxygène et l'azote", "Le fer et le cuivre"], x: "Le polonium doit son nom à la Pologne, pays natal de Marie Curie.", n: 4 },
    { q: "D'où vient le nom du polonium ?", o: ["De la Pologne", "Du pôle Nord", "D'un savant nommé Polon"], x: "Marie Curie a voulu rendre hommage à son pays natal.", d: 3, n: 7 },
    { q: "Qui a lancé la première expédition autour du monde, sans pouvoir la terminer ?", o: ["Magellan", "Christophe Colomb", "Jacques Cartier"], x: "Magellan est mort aux Philippines ; une partie de son équipage a terminé le voyage.", d: 3, n: 5 },
    { q: "Quel navigateur a atteint l'Inde par la mer, en contournant l'Afrique ?", o: ["Vasco de Gama", "Magellan", "Christophe Colomb"], x: "Il est arrivé en Inde en mille quatre cent quatre-vingt-dix-huit.", d: 3, n: 6 },
    { q: "Qui a proposé que la Terre tourne autour du Soleil ?", o: ["Copernic", "Ptolémée", "Aristote"], x: "Ptolémée et Aristote plaçaient au contraire la Terre au centre de l'Univers.", d: 3, n: 6 },
    { q: "Pour quels travaux Einstein a-t-il reçu le prix Nobel ?", o: ["L'effet photoélectrique", "La relativité", "La bombe atomique"], x: "Contrairement à ce qu'on croit souvent, ce n'était pas pour la relativité.", d: 3, n: 6 },
    { q: "Qui a mis au point le premier vaccin, contre la variole ?", o: ["Edward Jenner", "Louis Pasteur", "Alexander Fleming"], x: "Jenner l'a mis au point à la fin du dix-huitième siècle. Pasteur, lui, a créé le vaccin contre la rage.", d: 3, n: 6 },
    { q: "Qui a rangé les éléments chimiques dans un célèbre tableau ?", o: ["Dmitri Mendeleïev", "Antoine Lavoisier", "Isaac Newton"], x: "Il avait même laissé des cases vides pour des éléments qu'on ne connaissait pas encore.", d: 3, n: 6 },
    { q: "À quel chimiste français attribue-t-on la formule : rien ne se perd, rien ne se crée, tout se transforme ?", o: ["Antoine Lavoisier", "Louis Pasteur", "Pierre Curie"], x: "Lavoisier est considéré comme le père de la chimie moderne.", d: 3, n: 6 },
    { q: "Qui a atteint le premier le pôle Sud ?", o: ["Roald Amundsen", "Robert Scott", "Ernest Shackleton"], x: "Le Norvégien Amundsen y est arrivé en mille neuf cent onze, quelques semaines avant Scott.", d: 3, n: 5 },
    { q: "Quel Français a mis au point le scaphandre autonome moderne, avec Émile Gagnan ?", o: ["Jacques-Yves Cousteau", "Jules Verne", "Éric Tabarly"], x: "Le commandant Cousteau a ensuite fait découvrir les fonds marins au monde entier.", n: 4 },
    { q: "Qui a construit le premier phonographe, une machine à enregistrer les sons ?", o: ["Thomas Edison", "Gutenberg", "Galilée"], x: "Edison l'a présenté en mille huit cent soixante-dix-sept.", n: 4 },
    { q: "Qui a expliqué l'évolution des espèces par la sélection naturelle ?", o: ["Charles Darwin", "Isaac Newton", "Louis Pasteur"], x: "Darwin a publié L'Origine des espèces en mille huit cent cinquante-neuf.", n: 3 },
    { q: "Quel explorateur français a remonté le fleuve Saint-Laurent, au Canada, au seizième siècle ?", o: ["Jacques Cartier", "Samuel de Champlain", "La Pérouse"], x: "Champlain, lui, a fondé Québec au début du dix-septième siècle.", d: 3, n: 5 },
    { q: "Qui a été le premier homme à marcher sur la Lune ?", o: ["Neil Armstrong", "Buzz Aldrin", "Youri Gagarine"], x: "Buzz Aldrin l'a suivi quelques minutes plus tard.", k: 1, n: 1 },
    { q: "Qui a inventé le Web ?", o: ["Tim Berners-Lee", "Bill Gates", "Steve Jobs"], x: "Il l'a inventé au CERN, près de Genève.", d: 3, n: 5 },
    { q: "Qui a inventé le paratonnerre ?", o: ["Benjamin Franklin", "Thomas Edison", "Alessandro Volta"], x: "Franklin a étudié la foudre au dix-huitième siècle.", n: 4 },
    { q: "Qui a inventé la pile électrique ?", o: ["Alessandro Volta", "André-Marie Ampère", "Thomas Edison"], x: "Volta l'a inventée en mille huit cent ; le volt porte son nom.", d: 3, n: 5 },
    { q: "Quel savant français a inventé une machine à calculer à dix-neuf ans ?", o: ["Blaise Pascal", "René Descartes", "Voltaire"], x: "On l'appelle la Pascaline.", d: 3, n: 6 },
    { q: "Qui a inventé la dynamite ?", o: ["Alfred Nobel", "Louis Pasteur", "Thomas Edison"], x: "Ce chimiste suédois cherchait à rendre les explosifs moins dangereux à manipuler. À sa mort, il a légué sa fortune pour créer les prix Nobel.", n: 3 },
    { q: "Pourquoi la glace flotte-t-elle sur l'eau ?", o: ["Elle est plus légère que l'eau liquide", "Elle est pleine de sel", "Le vent la pousse"], x: "En gelant, l'eau prend plus de place : la glace est donc moins dense.", n: 3 },
    { q: "Quel gaz fait monter les ballons de fête ?", o: ["L'hélium", "L'oxygène", "Le gaz carbonique"], x: "L'hélium est bien plus léger que l'air : l'air autour pousse le ballon vers le haut, comme l'eau pousse un bouchon vers la surface.", k: 1, n: 2 },
    { q: "Quel est le matériau naturel le plus dur ?", o: ["Le diamant", "Le granit", "Le quartz"], x: "Le diamant est fait de carbone pur, comme la mine d'un crayon, mais ses atomes sont très solidement liés. Il se forme à grande profondeur, sous une pression énorme.", n: 3 },
    { q: "Vers quelle température l'eau de mer gèle-t-elle ?", o: ["Vers moins deux degrés", "À zéro degré", "Vers plus deux degrés"], s: [/moins (deux|2)/, / (zero|0) /, /plus (deux|2)/], x: "Le sel abaisse la température à laquelle l'eau gèle.", d: 3, n: 6 },
    { q: "Que devient le son dans le vide de l'espace ?", o: ["Il ne se propage pas", "Il va plus vite", "Il devient plus aigu"], x: "Le son a besoin d'air, d'eau ou de matière pour voyager.", n: 3 },
    { q: "Quel métal ne rouille jamais ?", o: ["L'or", "Le fer", "L'acier ordinaire"], x: "L'or ne réagit presque pas avec l'air ni avec l'eau : les bijoux et les trésors en or restent brillants pendant des siècles. La rouille, elle, se forme sur le fer.", n: 3 },
    { q: "Qui a montré avec un prisme que la lumière blanche contient toutes les couleurs ?", o: ["Isaac Newton", "Galilée", "Albert Einstein"], x: "Le prisme décompose la lumière, comme le font les gouttes de pluie dans un arc-en-ciel.", d: 3, n: 6 },
    { q: "Quel savant a donné son nom à l'unité de force ?", o: ["Isaac Newton", "James Watt", "André-Marie Ampère"], x: "Le watt mesure la puissance, l'ampère l'intensité du courant.", d: 3, n: 6 },
    { q: "Quelle unité mesure l'intensité du courant électrique ?", o: ["L'ampère", "Le volt", "Le watt"], x: "Le volt mesure la tension, le watt la puissance.", d: 3, n: 6 },
    { q: "Quelle couleur obtient-on en mélangeant de la peinture bleue et jaune ?", o: ["Du vert", "Du violet", "De l'orange"], x: "Le violet vient du bleu et du rouge, l'orange du rouge et du jaune.", k: 1, n: 1 },
    { q: "Lequel de ces objets conduit l'électricité ?", o: ["Une cuillère en métal", "Une règle en bois", "Une paille en plastique"], x: "Les métaux conduisent l'électricité ; le bois et le plastique l'isolent.", k: 1, n: 1 },
    { q: "Quel gaz notre corps produit-il et rejette-t-il en respirant ?", o: ["Le gaz carbonique", "L'oxygène", "L'hélium"], x: "Nous inspirons de l'oxygène, et nous rejetons du gaz carbonique.", n: 3 },
    { q: "À quelle vitesse le son voyage-t-il dans l'air, environ ?", o: ["Trois cent quarante mètres par seconde", "Trois mille mètres par seconde", "Trente mètres par seconde"], s: [/ (trois cent quarante|340) /, / (trois mille|3000|3 000) /, / (trente|30) /], x: "C'est environ un kilomètre toutes les trois secondes : de quoi calculer à quelle distance tombe la foudre.", d: 3, n: 6 },
    { q: "De quoi est faite une molécule d'eau ?", o: ["D'hydrogène et d'oxygène", "De carbone et d'azote", "De sel et d'hélium"], x: "Deux atomes d'hydrogène et un atome d'oxygène.", n: 3 },
    { q: "Comment appelle-t-on la roche fondue qui sort d'un volcan ?", o: ["La lave", "Le sable", "La glace"], x: "La lave peut dépasser mille degrés.", k: 1, n: 1 },
    { q: "Comment s'appelle la partie la plus profonde de la Terre ?", o: ["Le noyau", "Le manteau", "La croûte"], x: "On trouve de l'extérieur vers l'intérieur : la croûte, le manteau, puis le noyau.", n: 3 },
    { q: "Comment appelle-t-on le lent déplacement des continents ?", o: ["La tectonique des plaques", "L'érosion", "La photosynthèse"], x: "Les continents bougent de quelques centimètres par an.", n: 3 },
    { q: "Combien de cellules compte environ le corps humain ?", o: ["Des dizaines de milliers de milliards", "Quelques milliers", "Quelques millions"], x: "Des dizaines de milliers de milliards de cellules travaillent ensemble.", d: 3, n: 7 },
    { q: "Quelle molécule porte notre information génétique ?", o: ["L'ADN", "L'hémoglobine", "L'amidon"], x: "L'ADN contient le plan de fabrication de chaque être vivant.", n: 3 },
    { q: "En général, qui sont les plus petits ?", o: ["Les virus", "Les bactéries", "Ils ont la même taille"], x: "Les virus sont en général bien plus petits que les bactéries.", d: 3, n: 6 },
    { q: "Comment s'appelle une trace d'être vivant très ancien conservée dans la pierre ?", o: ["Un fossile", "Un cristal", "Un météore"], x: "Un fossile se forme quand un être vivant est vite recouvert de boue : en des millions d'années, ses restes se changent en pierre. C'est grâce aux fossiles qu'on connaît les dinosaures.", k: 1, n: 2 },
    { q: "Pourquoi l'Himalaya grandit-il encore ?", o: ["L'Inde pousse contre l'Asie", "La neige s'y accumule", "Des volcans y entrent en éruption"], x: "Les montagnes gagnent quelques millimètres par an.", d: 3, n: 6 },
    { q: "Quelle partie des cellules végétales réalise la photosynthèse ?", o: ["Le chloroplaste", "La mitochondrie", "Le noyau"], x: "La mitochondrie, elle, produit l'énergie de la cellule.", d: 3, n: 5 },
    { q: "Comment s'appelle le pigment vert des plantes ?", o: ["La chlorophylle", "La mélanine", "L'hémoglobine"], x: "La mélanine colore notre peau, l'hémoglobine notre sang.", n: 3 },
    { q: "Que transforment les éoliennes en électricité ?", o: ["La force du vent", "La force des vagues", "La chaleur du sol"], x: "Le vent fait tourner les pales, qui entraînent un générateur.", k: 1, n: 2 },
    { q: "Que transforment les panneaux solaires en électricité ?", o: ["La lumière du Soleil", "Le bruit", "La pluie"], x: "Même par temps nuageux, ils produisent un peu d'électricité.", k: 1, n: 1 },
    { q: "Combien de chiffres différents le langage binaire utilise-t-il ?", o: ["Deux", "Dix", "Huit"], s: [/ (deux|2) /, / (dix|10) /, / (huit|8) /], x: "Seulement zéro et un. Dans un ordinateur, cela correspond à un courant électrique qui passe ou qui ne passe pas.", n: 3 },
    { q: "Quelle vitesse un TGV a-t-il atteint lors du record de deux mille sept ?", o: ["Plus de cinq cent soixante-dix kilomètres heure", "Environ trois cents kilomètres heure", "Environ huit cents kilomètres heure"], s: [/cinq cent|57\d/, /trois cents?|300/, /huit cents?|800/], x: "Exactement cinq cent soixante-quatorze virgule huit kilomètres heure.", d: 3, n: 7 },
    { q: "Où le Web a-t-il été inventé ?", o: ["Au CERN, près de Genève", "Dans la Silicon Valley", "Au Japon"], x: "Tim Berners-Lee y travaillait à la fin des années quatre-vingt.", d: 3, n: 6 },
    { q: "Quel avion supersonique reliait Paris à New York en environ trois heures et demie ?", o: ["Le Concorde", "La Caravelle", "Le Rafale"], x: "Le Concorde, un avion franco-britannique, volait à plus de deux fois la vitesse du son. Il a cessé de voler en deux mille trois.", n: 4 },
    { q: "Comment s'appelait l'ancêtre du vélo, qu'on poussait avec les pieds ?", o: ["La draisienne", "Le tricycle", "La trottinette"], x: "Elle a été inventée au début du dix-neuvième siècle par l'Allemand Karl Drais.", d: 3, n: 6 },
    { q: "Quel système permet de se repérer grâce à des satellites ?", o: ["Le GPS", "Le Wi-Fi", "Le Bluetooth"], x: "Le GPS utilise des dizaines de satellites autour de la Terre.", k: 1, n: 2 },
    { q: "En quelle année le premier téléphone portable a-t-il été présenté ?", o: ["1973", "1993", "1953"], s: [/soixante treize|1973|73/, /quatre vingt treize|1993|93/, /cinquante trois|1953|53/], x: "C'était en mille neuf cent soixante-treize. Il pesait plus d'un kilo.", d: 3, n: 7 },
    { q: "Quel service français permettait, dès les années quatre-vingt, de consulter des informations sur un petit écran relié au téléphone ?", o: ["Le Minitel", "Le Walkman", "Le Tamagotchi"], x: "Le Minitel a été un ancêtre de l'Internet grand public.", n: 4 },
    { q: "Qui a inventé le basket ?", o: ["James Naismith", "Michael Jordan", "Pierre de Coubertin"], x: "Ce professeur l'a inventé aux États-Unis en mille huit cent quatre-vingt-onze, avec des paniers à pêches.", d: 3, n: 6 },
    { q: "Dans quel pays le judo est-il né ?", o: ["Le Japon", "La Chine", "La Corée"], x: "Il a été créé par Jigoro Kano, à la fin du dix-neuvième siècle.", n: 3 },
    { q: "Combien de joueurs une équipe de volley-ball a-t-elle sur le terrain ?", o: ["Six", "Cinq", "Sept"], s: [/ (six|6) /, / (cinq|5) /, / (sept|7) /], x: "Six joueurs, qui changent de place chaque fois que leur équipe reprend le service.", n: 3 },
    { q: "Combien de joueurs une équipe de basket a-t-elle sur le terrain ?", o: ["Cinq", "Six", "Onze"], s: [/ (cinq|5) /, / (six|6) /, / (onze|11) /], x: "Cinq joueurs par équipe, et des remplaçants sur le banc.", k: 1, n: 1 },
    { q: "Combien de trous compte un parcours de golf classique ?", o: ["Dix-huit", "Neuf", "Douze"], s: [/ (dix huit|18) /, / (neuf|9) /, / (douze|12) /], x: "Il existe aussi de petits parcours de neuf trous.", d: 3, n: 5 },
    { q: "En Grand Chelem, combien de sets un joueur de tennis doit-il gagner pour remporter le match ?", o: ["Trois", "Deux", "Quatre"], s: [/ (trois|3) /, / (deux|2) /, / (quatre|4) /], x: "Chez les hommes, les matchs se jouent en trois sets gagnants.", d: 3, n: 6 },
    { q: "Dans quel sport marque-t-on des essais ?", o: ["Le rugby", "Le football", "Le tennis"], x: "Un essai, c'est aplatir le ballon derrière la ligne adverse.", k: 1, n: 1 },
    { q: "Combien de temps dure un match de football, sans les prolongations ?", o: ["Quatre-vingt-dix minutes", "Soixante minutes", "Cent vingt minutes"], s: [/quatre vingt dix|90/, /soixante|60/, /cent vingt|120/], x: "Deux mi-temps de quarante-cinq minutes.", k: 1, n: 1 },
    { q: "Dans quelle ville ont eu lieu les premiers Jeux olympiques modernes ?", o: ["Athènes", "Paris", "Londres"], x: "C'était en mille huit cent quatre-vingt-seize, en Grèce.", n: 3 },
    { q: "Quelle course de voiliers en solitaire autour du monde part des Sables-d'Olonne ?", o: ["Le Vendée Globe", "La Route du Rhum", "La Transat Jacques Vabre"], x: "Elle se court sans escale et sans assistance.", d: 3, n: 6 },
    { q: "Dans quel sport utilise-t-on un fleuret ou une épée ?", o: ["L'escrime", "Le judo", "Le tir à l'arc"], x: "L'escrime se pratique avec un masque et une tenue blanche.", k: 1, n: 1 },
    { q: "Quelle est la capitale de l'Allemagne ?", o: ["Berlin", "Munich", "Vienne"], x: "Berlin est la capitale de l'Allemagne réunifiée depuis mille neuf cent quatre-vingt-dix. Vienne, elle, est la capitale de l'Autriche.", k: 1, n: 2 },
    { q: "Quelle est la capitale du Royaume-Uni ?", o: ["Londres", "Dublin", "Édimbourg"], x: "Londres, traversée par la Tamise, est la plus grande ville du Royaume-Uni. Dublin, elle, est la capitale de l'Irlande.", k: 1, n: 2 },
    { q: "Quelle est la capitale de la Belgique ?", o: ["Bruxelles", "Anvers", "Liège"], x: "Bruxelles accueille aussi de nombreuses institutions européennes.", k: 1, n: 2 },
    { q: "Quelle est la capitale de la Grèce ?", o: ["Athènes", "Sparte", "Rome"], x: "Athènes est dominée par l'Acropole et le Parthénon.", k: 1, n: 2 },
    { q: "Quelle est la capitale de l'Égypte ?", o: ["Le Caire", "Alexandrie", "Louxor"], x: "Le Caire se trouve au bord du Nil, près des pyramides de Gizeh.", n: 3 },
    { q: "Quelle est la capitale du Brésil ?", o: ["Brasília", "Rio de Janeiro", "São Paulo"], x: "Brasília a été construite exprès dans les années cinquante pour devenir la capitale.", d: 3, n: 5 },
    { q: "Quelle est la capitale de la Turquie ?", o: ["Ankara", "Istanbul", "Izmir"], x: "Istanbul est la plus grande ville, mais la capitale est Ankara.", d: 3, n: 5 },
    { q: "Quelle est la capitale du Maroc ?", o: ["Rabat", "Casablanca", "Marrakech"], x: "Casablanca est la plus grande ville, mais la capitale est Rabat.", d: 3, n: 6 },
    { q: "Dans quelle ville siègent le gouvernement et le parlement suisses ?", o: ["Berne", "Genève", "Zurich"], x: "Zurich et Genève sont plus grandes, mais les autorités fédérales siègent à Berne.", d: 3, n: 6 },
    { q: "Quelle est la capitale de la Nouvelle-Zélande ?", o: ["Wellington", "Auckland", "Sydney"], x: "Auckland est la plus grande ville ; Sydney est en Australie.", d: 3, n: 6 },
    { q: "Quelle est la capitale de l'Inde ?", o: ["New Delhi", "Bombay", "Calcutta"], x: "Bombay, aussi appelée Mumbai, est la plus grande ville du pays.", n: 3 },
    { q: "Quelle est la capitale de l'Argentine ?", o: ["Buenos Aires", "Santiago", "Lima"], x: "Santiago est la capitale du Chili, Lima celle du Pérou.", n: 3 },
    { q: "Quelle est la capitale du Kenya ?", o: ["Nairobi", "Mombasa", "Addis-Abeba"], x: "Addis-Abeba est la capitale de l'Éthiopie.", n: 4 },
    { q: "Combien de langues nationales la Suisse compte-t-elle ?", o: ["Quatre", "Deux", "Trois"], s: [/ (quatre|4) /, / (deux|2) /, / (trois|3) /], x: "L'allemand, le français, l'italien et le romanche.", d: 3, n: 5 },
    { q: "Quel pays a deux capitales, La Paz et Sucre ?", o: ["La Bolivie", "Le Pérou", "L'Équateur"], x: "La Paz accueille le gouvernement, Sucre est la capitale constitutionnelle.", d: 3, n: 6 },
    { q: "Quel est le plus grand pays du monde sans accès à la mer ?", o: ["Le Kazakhstan", "La Mongolie", "La Suisse"], x: "La Mongolie est le deuxième.", d: 3, n: 6 },
    { q: "Quel pays a un drapeau formé de deux triangles ?", o: ["Le Népal", "Le Bhoutan", "Le Sri Lanka"], x: "C'est le seul drapeau national qui ne soit ni carré ni rectangulaire.", d: 3, n: 6 },
    { q: "Quelle est la plus grande île du monde ?", o: ["Le Groenland", "Madagascar", "La Grande-Bretagne"], x: "Le Groenland est recouvert en grande partie par une épaisse calotte de glace. L'Australie, plus grande, est considérée comme un continent et non comme une île.", n: 3 },
    { q: "Quelle ville est à cheval sur l'Europe et l'Asie ?", o: ["Istanbul", "Moscou", "Athènes"], x: "Le détroit du Bosphore coupe Istanbul en deux.", n: 3 },
    { q: "Quel pays très long et très étroit longe la cordillère des Andes ?", o: ["Le Chili", "L'Argentine", "Le Brésil"], x: "Le Chili mesure plus de quatre mille kilomètres du nord au sud.", n: 4 },
    { q: "Dans quel pays se trouve la tour de Pise ?", o: ["L'Italie", "L'Espagne", "La Grèce"], x: "La tour de Pise penche depuis sa construction, au Moyen Âge.", k: 1, n: 1 },
    { q: "Dans quel pays se trouvent les pyramides de Gizeh ?", o: ["L'Égypte", "Le Mexique", "Le Pérou"], x: "Il y a aussi des pyramides au Mexique, mais celles de Gizeh sont en Égypte.", k: 1, n: 1 },
    { q: "Dans quel pays se trouve le Machu Picchu ?", o: ["Le Pérou", "Le Mexique", "Le Chili"], x: "Cette cité inca est perchée dans les Andes.", n: 3 },
    { q: "Quel est le pays le plus peuplé d'Afrique ?", o: ["Le Nigeria", "L'Égypte", "L'Afrique du Sud"], x: "Le Nigeria compte plus de deux cents millions d'habitants.", d: 3, n: 6 },
    { q: "Dans quelle ville italienne se promène-t-on en gondole ?", o: ["Venise", "Florence", "Naples"], x: "Venise est construite sur l'eau, avec des canaux à la place des rues.", k: 1, n: 1 },
    { q: "Quelle langue parle-t-on au Brésil ?", o: ["Le portugais", "L'espagnol", "L'italien"], x: "Le Brésil a été une colonie portugaise.", n: 3 },
    { q: "Quelle est la monnaie du Japon ?", o: ["Le yen", "Le yuan", "Le won"], x: "Le yuan est la monnaie de la Chine, le won celle de la Corée du Sud.", d: 3, n: 5 },
    { q: "Quelle est la monnaie du Royaume-Uni ?", o: ["La livre sterling", "L'euro", "Le dollar"], x: "Le Royaume-Uni n'a jamais adopté l'euro.", n: 3 },
    { q: "Quel est le point culminant de l'Afrique ?", o: ["Le Kilimandjaro", "Le mont Kenya", "Le Toubkal"], x: "Le Kilimandjaro, en Tanzanie, dépasse cinq mille huit cents mètres. Le Toubkal est le sommet du Maroc.", d: 3, n: 6 },
    { q: "Quel est le désert non polaire le plus sec du monde ?", o: ["L'Atacama", "Le Sahara", "Le Gobi"], x: "Dans certaines zones de l'Atacama, au Chili, il ne pleut presque jamais.", d: 3, n: 6 },
    { q: "Combien d'États composent les États-Unis ?", o: ["Cinquante", "Quarante", "Soixante"], s: [/ (cinquante|50) /, / (quarante|40) /, / (soixante|60) /], x: "Le drapeau américain porte cinquante étoiles, une par État.", n: 3 },
    { q: "Quel pays surnomme-t-on le pays du Soleil-Levant ?", o: ["Le Japon", "La Chine", "La Corée"], x: "Vu de Chine, le Japon se trouve du côté où le Soleil se lève.", k: 1, n: 1 },
    { q: "À quel pays le Groenland est-il rattaché ?", o: ["Au Danemark", "Au Canada", "À la Norvège"], x: "Le Groenland fait partie du royaume du Danemark, avec une large autonomie.", d: 3, n: 6 },
    { q: "À quelle famille appartient le tigre ?", o: ["Les félins", "Les canidés", "Les ours"], x: "Le tigre est un félin, comme le lion et le chat : tous ont des moustaches sensibles, des griffes qu'ils peuvent rentrer, et chassent souvent à l'affût.", k: 1, n: 1 },
    { q: "Parmi le renard, le lynx et l'hyène, lequel est de la même famille que le chien ?", o: ["Le renard", "Le lynx", "L'hyène"], x: "Le renard est un canidé, comme le chien et le loup. Le lynx est un félin, et l'hyène a sa propre famille.", n: 3 },
    { q: "À quelle famille appartient le loup ?", o: ["Les canidés", "Les félins", "Les mustélidés"], x: "Le loup est un canidé, l'ancêtre de nos chiens.", n: 3 },
    { q: "Lequel de ces animaux est un canidé ?", o: ["Le chacal", "L'hyène", "Le blaireau"], x: "Malgré les apparences, l'hyène n'est pas un canidé. Le chacal, lui, est un cousin du loup.", d: 3, n: 6 },
    { q: "À quelle famille appartient le panda géant ?", o: ["Les ours", "Les ratons laveurs", "Les félins"], x: "Le panda géant est un ours, de la famille des ursidés.", n: 3 },
    { q: "Le lapin est-il un rongeur ?", o: ["Non, c'est un lagomorphe", "Oui, comme la souris", "Non, c'est un marsupial"], x: "Le lapin et le lièvre forment le groupe des lagomorphes : ils ont deux paires d'incisives en haut.", d: 3, n: 6 },
    { q: "Lequel de ces animaux est un rongeur ?", o: ["L'écureuil", "Le hérisson", "La taupe"], x: "L'écureuil est un rongeur, comme la souris et le castor. Le hérisson et la taupe mangent surtout des insectes et des vers.", k: 1, n: 1 },
    { q: "Quel marsupial d'Australie creuse de longs terriers ?", o: ["Le wombat", "L'ornithorynque", "L'émeu"], x: "L'ornithorynque est un mammifère qui pond des œufs, et l'émeu est un oiseau.", d: 3, n: 7 },
    { q: "Quel marsupial vit en Amérique ?", o: ["L'opossum", "Le koala", "Le wombat"], x: "L'opossum est le seul marsupial d'Amérique du Nord.", d: 3, n: 5 },
    { q: "Comment appelle-t-on le groupe des chauves-souris ?", o: ["Les chiroptères", "Les rongeurs", "Les rapaces nocturnes"], x: "Chiroptère veut dire : aux mains en forme d'ailes.", d: 3, n: 6 },
    { q: "La chauve-souris est-elle un oiseau ?", o: ["Non, c'est un mammifère", "Oui, car elle vole", "Non, c'est un insecte"], x: "La chauve-souris a des poils et allaite ses petits : c'est un mammifère.", k: 1, n: 1 },
    { q: "L'aigle royal est un rapace. Quand chasse-t-il ?", o: ["Le jour", "La nuit", "Seulement sous la pluie"], x: "L'aigle royal est un rapace diurne : il chasse le jour, souvent en montagne.", k: 1, n: 1 },
    { q: "L'aigle et le faucon sont-ils de la même famille ?", o: ["Non, ce sont deux familles différentes", "Oui, la famille des aigles", "Oui, la famille des faucons"], x: "L'aigle est un accipitridé, le faucon un falconidé, même s'ils sont tous deux des rapaces de jour.", d: 3, n: 6 },
    { q: "Qu'est-ce qui distingue souvent un hibou d'une chouette ?", o: ["Le hibou a des aigrettes sur la tête", "Le hibou est toujours plus grand", "La chouette chasse le jour"], x: "Les aigrettes sont des touffes de plumes qui ressemblent à des oreilles.", n: 4 },
    { q: "Quel petit oiseau est célèbre pour chanter la nuit, au printemps ?", o: ["Le rossignol", "Le corbeau", "La mouette"], x: "Le rossignol chante de jour comme de nuit, surtout au printemps.", k: 1, n: 1 },
    { q: "Quel oiseau marin au bec coloré niche sur les îles de Bretagne ?", o: ["Le macareux moine", "Le flamant rose", "Le pélican"], x: "On peut l'observer notamment sur l'archipel des Sept-Îles.", n: 4 },
    { q: "Le manchot ne vole pas. Est-ce quand même un oiseau ?", o: ["Oui, c'est un oiseau", "Non, c'est un mammifère", "Non, c'est un poisson"], x: "Il a des plumes, un bec, et il pond des œufs : c'est un oiseau.", k: 1, n: 1 },
    { q: "Comment le flamant rose se nourrit-il ?", o: ["Il filtre l'eau avec son bec", "Il plonge pour attraper des poissons", "Il mange des graines"], x: "Il plonge la tête à l'envers et filtre de petites crevettes et des algues.", n: 4 },
    { q: "Quel grand oiseau coureur vit en Australie ?", o: ["L'émeu", "Le nandou", "L'autruche"], x: "Le nandou vit en Amérique du Sud, et l'autruche en Afrique.", d: 3, n: 6 },
    { q: "Comment s'appellent les lames qui permettent à la baleine bleue de filtrer sa nourriture ?", o: ["Les fanons", "Les branchies", "Les défenses"], x: "Les fanons retiennent le krill quand la baleine rejette l'eau.", n: 4 },
    { q: "Lequel de ces cétacés a des dents ?", o: ["Le cachalot", "La baleine bleue", "La baleine à bosse"], x: "Le cachalot est le plus grand cétacé à dents. Les deux autres ont des fanons.", d: 3, n: 5 },
    { q: "Comment appelle-t-on les cétacés à fanons ?", o: ["Les mysticètes", "Les odontocètes", "Les pinnipèdes"], x: "Les cétacés à dents, eux, s'appellent les odontocètes.", d: 3, n: 6 },
    { q: "Lequel de ces animaux est un cétacé à dents, comme le dauphin ?", o: ["Le béluga", "Le morse", "Le lamantin"], x: "Le béluga est une petite baleine blanche de l'Arctique. Le morse est un pinnipède, le lamantin un sirénien.", d: 3, n: 6 },
    { q: "Comment reconnaître une otarie d'un phoque ?", o: ["L'otarie a de petites oreilles visibles", "Le phoque a de grandes oreilles", "Ils sont identiques"], x: "L'otarie peut aussi se dresser sur ses nageoires avant.", n: 4 },
    { q: "De quoi se nourrissent le lamantin et le dugong ?", o: ["De plantes aquatiques", "De poissons", "De krill"], x: "On les surnomme parfois les vaches de mer.", d: 3, n: 6 },
    { q: "Le requin est-il un poisson ?", o: ["Oui, un poisson au squelette de cartilage", "Non, c'est un mammifère", "Non, c'est un reptile"], x: "Le requin respire avec des branchies : c'est un poisson.", k: 1, n: 1 },
    { q: "Quels poissons ont un squelette en cartilage ?", o: ["Les requins et les raies", "Les thons et les sardines", "Les truites et les carpes"], x: "Les autres sont des poissons osseux, avec des arêtes.", n: 4 },
    { q: "Malgré son nom, qu'est-ce que le requin-baleine ?", o: ["Un poisson", "Une baleine", "Un dauphin"], x: "C'est un requin, donc un poisson : le plus grand du monde.", k: 1, n: 1 },
    { q: "À quel groupe appartient l'hippocampe ?", o: ["Les poissons", "Les mollusques", "Les crustacés"], x: "Malgré sa tête de cheval, l'hippocampe est un poisson osseux.", n: 3 },
    { q: "Lequel de ces petits poissons de mer vit en bancs, comme la sardine ?", o: ["L'anchois", "Le brochet", "La carpe"], x: "Le brochet et la carpe vivent en eau douce.", n: 3 },
    { q: "Les tortues marines sont-elles des poissons ?", o: ["Non, ce sont des reptiles", "Oui", "Non, ce sont des amphibiens"], x: "Elles respirent de l'air et pondent leurs œufs sur la plage.", k: 1, n: 1 },
    { q: "Laquelle de ces tortues vit en mer ?", o: ["La caouanne", "La tortue d'Hermann", "La cistude"], x: "La tortue d'Hermann vit sur terre, et la cistude dans les étangs.", d: 3, n: 5 },
    { q: "À quel groupe appartiennent la pieuvre, le calmar et la seiche ?", o: ["Les céphalopodes", "Les crustacés", "Les poissons"], x: "Céphalopode veut dire : qui a les pieds sur la tête.", n: 4 },
    { q: "Lequel de ces animaux n'est pas un crustacé ?", o: ["La seiche", "La langouste", "Le krill"], x: "La seiche est un céphalopode. La langouste et le krill sont des crustacés.", d: 3, n: 6 },
    { q: "À quel grand groupe appartiennent à la fois les crustacés et les insectes ?", o: ["Les arthropodes", "Les mollusques", "Les vertébrés"], x: "Les arthropodes ont un squelette externe et des pattes articulées.", d: 3, n: 6 },
    { q: "À quel groupe appartiennent les méduses et les coraux ?", o: ["Les cnidaires", "Les échinodermes", "Les mollusques"], x: "Les cnidaires ont des cellules urticantes qui piquent.", d: 3, n: 6 },
    { q: "Lequel de ces animaux est un échinoderme ?", o: ["L'oursin", "La méduse", "La moule"], x: "L'oursin, l'étoile de mer et le concombre de mer sont des échinodermes.", d: 3, n: 6 },
    { q: "Qu'est-ce qu'un concombre de mer ?", o: ["Un animal", "Un légume", "Une algue"], x: "C'est un animal marin, cousin de l'étoile de mer.", k: 1, n: 2 },
    { q: "Combien de bras ont la plupart des étoiles de mer ?", o: ["Cinq", "Huit", "Trois"], s: [/ (cinq|5) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (huit|8) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (trois?|3) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/], x: "La plupart en ont cinq, mais certaines espèces en ont bien plus.", k: 1, n: 2 },
    { q: "Lequel de ces poissons vit dans nos rivières et nos étangs ?", o: ["Le gardon", "Le maquereau", "Le thon"], x: "Le gardon est un petit poisson d'eau douce très commun.", n: 3 },
    { q: "Quelle tortue d'eau douce vit dans les étangs de France ?", o: ["La cistude", "La caouanne", "La tortue luth"], x: "La cistude d'Europe aime les marais et les étangs.", d: 3, n: 7 },
    { q: "Quel petit lézard peut grimper aux murs et même aux vitres ?", o: ["Le gecko", "L'iguane", "Le varan"], x: "Ses doigts sont couverts de minuscules poils qui adhèrent partout.", k: 1, n: 1 },
    { q: "Quel serpent venimeux vit en France ?", o: ["La vipère", "Le cobra", "Le mamba"], x: "La vipère est discrète ; elle fuit généralement l'être humain.", n: 3 },
    { q: "Gueule fermée, comment distinguer un alligator d'un crocodile ?", o: ["Chez l'alligator, les dents du bas sont cachées", "L'alligator a des plumes", "Le crocodile a le museau plus large"], x: "Le crocodile montre ses dents du bas, et son museau est plus pointu.", d: 3, n: 6 },
    { q: "Quelle petite grenouille verte sait grimper dans les arbres ?", o: ["La rainette", "Le crapaud", "Le triton"], x: "La rainette a des ventouses au bout des doigts.", k: 1, n: 2 },
    { q: "Lequel de ces animaux est un amphibien ?", o: ["Le triton", "Le lézard", "La couleuvre"], x: "Le triton vit dans l'eau et sur terre, comme la grenouille. Le lézard et la couleuvre sont des reptiles.", n: 3 },
    { q: "Quelle salamandre de nos forêts est noire et jaune ?", o: ["La salamandre tachetée", "L'axolotl", "Le gecko"], x: "Ses couleurs avertissent qu'elle est toxique.", n: 4 },
    { q: "Dans quel ordre le papillon se transforme-t-il ?", o: ["Œuf, chenille, chrysalide, papillon", "Chenille, œuf, papillon, chrysalide", "Chrysalide, œuf, chenille, papillon"], x: "Dans la chrysalide, le corps de la chenille se défait presque entièrement pour se reconstruire en papillon : c'est une métamorphose complète.", k: 1, n: 2 },
    { q: "Quel grand papillon jaune et noir a de petites queues au bout des ailes ?", o: ["Le machaon", "La piéride du chou", "Le paon-du-jour"], x: "Le machaon est l'un des plus beaux papillons de France.", n: 3 },
    { q: "À quel groupe appartiennent la mygale, le scorpion et la tique ?", o: ["Les arachnides", "Les insectes", "Les crustacés"], x: "Les arachnides ont huit pattes et pas d'antennes. Les insectes, eux, ont six pattes et deux antennes.", n: 3 },
    { q: "Combien de pattes a un scorpion ?", o: ["Huit", "Six", "Dix"], s: [/ (huit|8) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (six|6) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (dix|10) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/], x: "Comme tous les arachnides, il a huit pattes. Ses pinces ne sont pas des pattes.", d: 3, n: 5 },
    { q: "Quel animal est un proche cousin de l'escargot, mais sans coquille ?", o: ["La limace", "Le ver de terre", "La chenille"], x: "L'escargot et la limace sont des mollusques.", k: 1, n: 2 },
    { q: "À quel groupe appartiennent les escargots ?", o: ["Les mollusques", "Les insectes", "Les reptiles"], x: "Comme la moule et la pieuvre, l'escargot est un mollusque.", n: 3 },
    { q: "Quel dinosaure avait trois cornes sur la tête ?", o: ["Le tricératops", "Le tyrannosaure", "Le diplodocus"], x: "Tricératops veut dire : tête à trois cornes.", k: 1, n: 1 },
    { q: "Le ptéranodon, qui volait, était-il un dinosaure ?", o: ["Non, un ptérosaure", "Oui, un dinosaure volant", "Non, un oiseau"], x: "Les ptérosaures étaient des reptiles volants, cousins des dinosaures.", d: 3, n: 5 },
    { q: "Qu'était le mosasaure ?", o: ["Un grand reptile marin", "Un dinosaure volant", "Un ancêtre de la baleine"], x: "Le mosasaure n'était pas un dinosaure : c'était un reptile marin géant.", d: 3, n: 6 },
    { q: "Quel grand animal préhistorique, couvert de poils, ressemblait à un éléphant ?", o: ["Le mammouth", "Le tricératops", "Le ptéranodon"], x: "Le mammouth laineux vivait dans les régions froides.", k: 1, n: 1 },
    { q: "Les hommes préhistoriques ont-ils connu les mammouths ?", o: ["Oui", "Non, ils avaient disparu bien avant", "Non, ils sont apparus après"], x: "Ils les chassaient, et les ont même dessinés dans des grottes.", n: 3 },
    { q: "Quel dinosaure géant avait un très long cou et mangeait des plantes ?", o: ["Le diplodocus", "Le tyrannosaure", "Le vélociraptor"], x: "Le diplodocus avait aussi une queue immense.", k: 1, n: 1 },
    { q: "Que mangeait le tyrannosaure ?", o: ["De la viande", "Des plantes", "Du plancton"], x: "C'était un grand carnivore, avec des dents énormes.", k: 1, n: 1 },
    { q: "Les hommes préhistoriques ont-ils vu des dinosaures ?", o: ["Non, les dinosaures avaient disparu depuis des millions d'années", "Oui, ils les chassaient", "Oui, ils les élevaient"], x: "Les dinosaures ont disparu il y a environ soixante-six millions d'années.", k: 1, n: 1 },
    { q: "Quels animaux d'aujourd'hui descendent des dinosaures ?", o: ["Les oiseaux", "Les chats", "Les poissons"], x: "Les oiseaux sont les descendants de petits dinosaures à plumes.", n: 3 },
    { q: "Qui a vécu le plus près de notre époque ?", o: ["Le tyrannosaure, plus proche de nous que du stégosaure", "Le stégosaure, plus proche de nous que du tyrannosaure", "Ils ont vécu en même temps"], x: "Le tyrannosaure a vécu plus près de notre époque que de celle du stégosaure.", d: 3, n: 6 },
    { q: "Où notre espèce, Homo sapiens, est-elle apparue ?", o: ["En Afrique", "En Europe", "En Amérique"], x: "Elle est apparue en Afrique il y a environ trois cent mille ans.", d: 3, n: 5 },
    { q: "Quel petit renard du désert a d'immenses oreilles ?", o: ["Le fennec", "Le renard roux", "Le loup"], x: "Ses grandes oreilles l'aident à se rafraîchir et à entendre ses proies.", k: 1, n: 1 },
    { q: "Quel animal des Alpes porte de très longues cornes en arc de cercle ?", o: ["Le bouquetin", "Le chamois", "La marmotte"], x: "Le chamois a de petites cornes crochues.", n: 3 },
    { q: "Où vit le manchot empereur ?", o: ["En Antarctique", "En Arctique", "En Afrique"], x: "Il vit autour du pôle Sud, là où il n'y a pas d'ours polaires.", k: 1, n: 1 },
    { q: "Quel animal du désert peut rester longtemps sans boire ?", o: ["Le dromadaire", "L'hippopotame", "Le castor"], x: "Quand il trouve de l'eau, il peut en boire une énorme quantité très vite.", k: 1, n: 1 },
    { q: "Dans la savane, qui mange qui ?", o: ["Le lion mange le zèbre, qui mange l'herbe", "Le zèbre mange le lion", "L'herbe mange le zèbre"], x: "C'est une chaîne alimentaire : l'herbe pousse grâce au soleil, le zèbre mange l'herbe, et le lion mange le zèbre.", k: 1, n: 2 },
    { q: "Comment appelle-t-on la forêt de nos régions, où beaucoup d'arbres perdent leurs feuilles en hiver ?", o: ["La forêt tempérée", "La forêt tropicale", "La taïga"], x: "Chênes, hêtres et châtaigniers y perdent leurs feuilles chaque automne.", n: 4 },
    { q: "Comment appelle-t-on l'immense forêt de conifères du nord de la Russie et du Canada ?", o: ["La taïga", "La toundra", "La savane"], x: "La toundra, plus au nord, est une plaine froide sans arbres.", d: 3, n: 5 },
    { q: "Quel grand oiseau gris pêche immobile au bord de l'eau ?", o: ["Le héron cendré", "Le pic vert", "La pie"], x: "Il attend sans bouger, puis harponne le poisson avec son bec.", n: 3 },
    { q: "Quelle plaine froide et sans arbres entoure l'Arctique ?", o: ["La toundra", "La pampa", "La steppe"], x: "Le sol de la toundra reste gelé en profondeur toute l'année.", d: 3, n: 5 },
    { q: "Où peut-on voir des flamants roses en France ?", o: ["En Camargue", "En Alsace", "Dans les Vosges"], x: "La Camargue accueille des flamants roses toute l'année.", n: 3 },
    { q: "Un lion a quatre pattes. Combien de pattes ont trois lions ?", o: ["12", "8", "16"], s: [/ (douze|12) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (huit|8) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (seize|16) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/], x: "Trois fois quatre, ça fait douze.", k: 1, n: 1 },
    { q: "Une araignée a huit pattes. Combien de pattes ont deux araignées ?", o: ["16", "12", "14"], s: [/ (seize|16) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (douze|12) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (quatorze|14) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/], x: "Deux fois huit, ça fait seize.", k: 1, n: 1 },
    { q: "Cinq canards nagent sur l'étang. Trois s'envolent. Combien en reste-t-il ?", o: ["2", "3", "8"], s: [/ (deux|2) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (trois?|3) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (huit|8) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/], x: "Cinq moins trois, ça fait deux.", k: 1, n: 1 },
    { q: "Une poule pond un œuf par jour. Combien d'œufs pond-elle en une semaine ?", o: ["7", "5", "10"], s: [/ (sept|7) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (cinq|5) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (dix|10) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/], x: "Une semaine compte sept jours.", k: 1, n: 1 },
    { q: "Six dauphins nagent ensemble. Deux groupes de quatre dauphins les rejoignent. Combien sont-ils en tout ?", o: ["14", "10", "12"], s: [/ (quatorze|14) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (dix|10) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (douze|12) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/], x: "Six, plus deux fois quatre, ça fait quatorze.", n: 3 },
    { q: "Quarante-huit zèbres boivent à la rivière. Un quart d'entre eux s'éloigne. Combien en reste-t-il ?", o: ["36", "12", "24"], s: [/ (trente six|36) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (douze|12) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (vingt quatre|24) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/], x: "Le quart de quarante-huit, c'est douze. Quarante-huit moins douze, ça fait trente-six.", n: 3 },
    { q: "Combien font sept fois huit ?", o: ["56", "54", "64"], s: [/ (cinquante six|56) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (cinquante quatre|54) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (soixante quatre|64) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/], x: "Sept fois huit, cinquante-six.", n: 2 },
    { q: "Combien font dix plus dix ?", o: ["20", "100", "11"], s: [/ (vingt|20) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (cent|100) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (onze|11) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/], x: "Dix plus dix, vingt.", k: 1, n: 1 },
    { q: "Combien y a-t-il de minutes dans une heure ?", o: ["60", "100", "30"], s: [/ (soixante|60) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (cent|100) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (trente|30) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/], x: "Une heure, c'est soixante minutes.", k: 1, n: 1 },
    { q: "Combien y a-t-il d'heures dans une journée ?", o: ["24", "12", "48"], s: [/ (vingt quatre|24) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (douze|12) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (quarante huit|48) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/], x: "Une journée compte vingt-quatre heures.", k: 1, n: 1 },
    { q: "Combien de jours compte une année qui n'est pas bissextile ?", o: ["365", "360", "366"], s: [/ (trois cent soixante cinq|365) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (trois cent soixante|360) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (trois cent soixante six|366) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/], x: "Trois cent soixante-cinq jours ; une année bissextile en compte un de plus.", n: 2 },
    { q: "Un quart, cela fait combien de pour cent ?", o: ["25", "50", "75"], s: [/ (vingt cinq|25) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (cinquante|50) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (soixante quinze|75) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/], x: "Un quart, c'est vingt-cinq pour cent.", n: 3 },
    { q: "Combien fait la moitié de cent ?", o: ["50", "25", "20"], s: [/ (cinquante|50) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (vingt cinq|25) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (vingt|20) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/], x: "La moitié de cent, c'est cinquante.", k: 1, n: 1 },
    { q: "Un guépard court à cent kilomètres heure. Combien de kilomètres parcourt-il en six minutes, à cette vitesse ?", o: ["10", "6", "16"], s: [/ (dix|10) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (six|6) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (seize|16) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/], x: "Six minutes, c'est un dixième d'heure : dix kilomètres.", d: 3, n: 7 },
    { q: "Combien font douze fois douze ?", o: ["144", "124", "148"], s: [/ (cent quarante quatre|144) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (cent vingt quatre|124) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (cent quarante huit|148) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/], x: "Douze fois douze, cent quarante-quatre.", d: 3, n: 5 },
    { q: "Combien font vingt pour cent de cinquante ?", o: ["10", "20", "5"], s: [/ (dix|10) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (vingt|20) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (cinq|5) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/], x: "Vingt pour cent, c'est un cinquième. Un cinquième de cinquante, c'est dix.", d: 3, n: 5 },
    { q: "Combien de côtés a un triangle ?", o: ["Trois", "Quatre", "Cinq"], s: [/ (trois?|3) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (quatre|4) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (cinq|5) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/], x: "Tri veut dire trois : un triangle a trois côtés et trois angles, comme le tricycle a trois roues.", k: 1, n: 1 },
    { q: "Combien de degrés mesure un angle droit ?", o: ["90", "180", "45"], s: [/ (quatre vingt dix|90) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (cent quatre vingts?|180) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (quarante cinq|45) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/], x: "Un angle droit mesure quatre-vingt-dix degrés, un quart de tour : c'est le coin d'une feuille de papier ou d'un carré.", n: 2 },
    { q: "Additionnés, combien de degrés font les trois angles d'un triangle ?", o: ["180", "360", "90"], s: [/ (cent quatre vingts?|180) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (trois cent soixante|360) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (quatre vingt dix|90) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/], x: "Quelle que soit sa forme, les trois angles d'un triangle font toujours cent quatre-vingts degrés, soit un demi-tour.", d: 3, n: 5 },
    { q: "Combien d'arêtes a un cube ?", o: ["12", "8", "6"], s: [/ (douze|12) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (huit|8) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (six|6) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/], x: "Un cube a six faces, huit sommets et douze arêtes.", d: 3, n: 5 },
    { q: "Combien de faces a un dé à jouer classique ?", o: ["Six", "Quatre", "Huit"], s: [/ (six|6) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (quatre|4) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (huit|8) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/], x: "Six faces, numérotées de un à six.", k: 1, n: 1 },
    { q: "Quel nombre vient après deux, quatre, huit et seize ?", o: ["32", "24", "20"], s: [/ (trente deux|32) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (vingt quatre|24) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (vingt|20) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/], x: "On double à chaque fois : seize fois deux, trente-deux.", d: 3, n: 5 },
    { q: "Une pizza est coupée en huit parts. Tu en manges deux. Quelle fraction as-tu mangée ?", o: ["Un quart", "La moitié", "Un tiers"], x: "Deux huitièmes, c'est un quart.", n: 3 },
    { q: "Quelle fraction est la plus grande ?", o: ["Un demi", "Un tiers", "Un quart"], x: "Plus on partage en parts nombreuses, plus chaque part est petite.", n: 3 },
    { q: "Combien font les trois quarts de quarante ?", o: ["30", "10", "20"], s: [/ (trente|30) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (dix|10) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (vingt|20) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/], x: "Un quart de quarante, c'est dix. Trois quarts, c'est trente.", d: 3, n: 5 },
    { q: "Une fourmi porte une miette. Trois autres fourmis viennent l'aider. Combien de fourmis portent la miette ?", o: ["4", "3", "5"], s: [/ (quatre|4) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (trois?|3) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (cinq|5) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/], x: "Une plus trois, quatre.", k: 1, n: 1 },
    { q: "Combien de pattes ont, en tout, deux poules et trois chats ?", o: ["16", "10", "20"], s: [/ (seize|16) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (dix|10) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (vingt|20) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/], x: "Deux poules, quatre pattes. Trois chats, douze pattes. Total : seize.", n: 3 },
    { q: "Un kangourou fait des bonds de huit mètres. Combien de bonds lui faut-il pour parcourir quarante mètres ?", o: ["5", "8", "4"], s: [/ (cinq|5) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (huit|8) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (quatre|4) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/], x: "Quarante divisé par huit, cinq.", n: 3 },
    { q: "Quel est le seul nombre premier pair ?", o: ["2", "4", "1"], s: [/ (deux|2) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (quatre|4) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (un|1) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/], x: "Deux n'est divisible que par un et par lui-même. Un n'est pas considéré comme premier.", d: 3, n: 5 },
    { q: "Combien vaut le nombre pi, arrondi au centième ?", o: ["3,14", "3,41", "2,71"], s: [/ 3 14 |quatorze/, / 3 41 |quarante et un/, / 2 71 |soixante et onze/], x: "Trois virgule quatorze : c'est le rapport entre le tour d'un cercle et son diamètre.", d: 3, n: 5 },
    { q: "Combien y a-t-il de centimètres dans un mètre ?", o: ["100", "10", "1000"], s: [/ (cent|100) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (dix|10) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (mille|1000) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/], x: "Cent centimètres font un mètre.", k: 1, n: 1 },
    { q: "Combien y a-t-il de grammes dans un kilo ?", o: ["1000", "100", "10"], s: [/ (mille|1000) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (cent|100) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (dix|10) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/], x: "Kilo veut dire mille.", n: 2 },
    { q: "Un train part à dix heures et roule deux heures et demie. À quelle heure arrive-t-il ?", o: ["Midi et demi", "Midi", "Treize heures"], x: "Dix heures, plus deux heures et demie : midi et demi.", n: 3 },
    { q: "Si tous les chats sont des félins, et que Félix est un chat, alors Félix est...", o: ["Un félin", "Un chien", "On ne peut pas savoir"], x: "C'est un raisonnement logique : Félix est forcément un félin.", n: 3 },
    { q: "Un tigre a quatre pattes et un aigle deux. Combien de pattes ont deux tigres et trois aigles ?", o: ["14", "12", "10"], s: [/ (quatorze|14) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (douze|12) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (dix|10) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/], x: "Huit pattes pour les tigres, six pour les aigles : quatorze.", d: 3, n: 5 },
    { q: "Trois pieuvres et deux araignées : combien de bras et de pattes en tout ?", o: ["40", "32", "48"], s: [/ (quarante|40) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (trente deux|32) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (quarante huit|48) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/], x: "Trois fois huit bras, vingt-quatre. Deux fois huit pattes, seize. Total : quarante.", d: 3, n: 5 },
    { q: "Comment écrit-on hibou au pluriel ?", o: ["Avec un x", "Avec un s", "Sans rien ajouter"], x: "Bijou, caillou, chou, genou, hibou, joujou et pou prennent un x au pluriel.", n: 2 },
    { q: "Quel est le pluriel de cheval ?", o: ["Chevaux", "Chevals", "Chevaus"], x: "Un cheval, des chevaux.", k: 1, n: 1 },
    { q: "Quel est le pluriel de chacal ?", o: ["Des chacals", "Des chacaux", "Des chacales"], x: "Comme bal, carnaval, festival et récital, chacal prend un s.", d: 3, n: 5 },
    { q: "Quel est le féminin de lion ?", o: ["Lionne", "Lione", "Lionnesse"], x: "Lionne s'écrit avec deux n.", k: 1, n: 1 },
    { q: "Quel est le féminin de canard ?", o: ["La cane", "La canarde", "La canette"], x: "La cane, avec un seul n. Son petit est le caneton.", n: 2 },
    { q: "Comment s'appelle la femelle du lièvre ?", o: ["La hase", "La laie", "La lapine"], x: "La laie est la femelle du sanglier, la lapine celle du lapin.", d: 3, n: 5 },
    { q: "Comment s'appelle le petit du lièvre ?", o: ["Le levraut", "Le lapereau", "Le marcassin"], x: "Le lapereau est le petit du lapin, le marcassin celui du sanglier.", d: 3, n: 5 },
    { q: "Comment s'appelle le petit du lapin ?", o: ["Le lapereau", "Le levraut", "Le faon"], x: "Le lapereau naît sans poils et les yeux fermés.", n: 2 },
    { q: "Comment conjugue-t-on aller avec nous, au présent ?", o: ["Nous allons", "Nous allions", "Nous irons"], x: "Nous allions, c'est l'imparfait ; nous irons, le futur.", k: 1, n: 2 },
    { q: "Quel est le participe passé du verbe prendre ?", o: ["Pris", "Prendu", "Prenu"], x: "J'ai pris, tu as pris.", n: 3 },
    { q: "Quel est le participe passé du verbe naître ?", o: ["Né", "Naissu", "Naqui"], x: "Je suis né, elle est née.", n: 3 },
    { q: "Comment conjugue-t-on voir avec je, au futur ?", o: ["Je verrai", "Je voirai", "Je voyerai"], x: "Voir devient je verrai, avec deux r.", n: 3 },
    { q: "Combien de r y a-t-il dans le mot carotte ?", o: ["Un seul", "Deux", "Trois"], x: "Carotte s'écrit avec un seul r et deux t.", n: 3 },
    { q: "Combien de p y a-t-il dans le mot hippopotame ?", o: ["Trois", "Deux", "Quatre"], s: [/ (trois?|3) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (deux|2) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (quatre|4) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/], x: "H, i, deux p, o, puis encore un p : trois p en tout.", d: 3, n: 5 },
    { q: "Quel est le contraire de grand ?", o: ["Petit", "Gros", "Haut"], x: "Grand et petit sont des contraires.", k: 1, n: 1 },
    { q: "Quel est le contraire de rapide ?", o: ["Lent", "Fort", "Léger"], x: "La tortue est lente, le guépard est rapide.", k: 1, n: 1 },
    { q: "Quel mot veut dire presque la même chose que rapide ?", o: ["Vif", "Lent", "Lourd"], x: "Vif et rapide sont des synonymes.", n: 3 },
    { q: "Que veut dire avoir une faim de loup ?", o: ["Avoir très faim", "Avoir peur des loups", "Ne manger que de la viande"], x: "Une faim de loup, c'est une très grosse faim.", k: 1, n: 1 },
    { q: "Que veut dire poser un lapin ?", o: ["Ne pas venir à un rendez-vous", "Offrir un cadeau", "Partir très vite"], x: "On laisse l'autre attendre pour rien.", n: 3 },
    { q: "Que veut dire avoir un chat dans la gorge ?", o: ["Être enroué", "Avoir peur", "Avoir faim"], x: "Quand la voix est rauque, on a un chat dans la gorge.", n: 3 },
    { q: "Que veut dire faire le pied de grue ?", o: ["Attendre longtemps debout", "Marcher sur une jambe", "Danser"], x: "L'expression vient de l'oiseau, la grue, qui se repose longtemps debout, immobile, sur une seule patte.", d: 3, n: 5 },
    { q: "Que veut dire avoir le cafard ?", o: ["Être triste", "Avoir des insectes chez soi", "Être pressé"], x: "Avoir le cafard, c'est avoir des idées noires.", n: 3 },
    { q: "Que veut dire : quand les poules auront des dents ?", o: ["Jamais", "Bientôt", "Au printemps"], x: "Les poules n'ont pas de dents : cela n'arrivera jamais.", k: 1, n: 2 },
    { q: "Que veut dire être myope comme une taupe ?", o: ["Voir très mal", "Creuser beaucoup", "Dormir le jour"], x: "La taupe vit sous terre et voit très mal.", k: 1, n: 2 },
    { q: "Que veut dire donner sa langue au chat ?", o: ["Renoncer à trouver la réponse", "Se taire par politesse", "Mentir"], x: "On abandonne, et on demande la solution.", n: 3 },
    { q: "Dans la phrase : les hiboux chassent la nuit, quel est le sujet ?", o: ["Les hiboux", "Chassent", "La nuit"], x: "Ce sont les hiboux qui font l'action de chasser.", n: 2 },
    { q: "Dans la phrase : les hiboux chassent la nuit, quel est le verbe ?", o: ["Chassent", "Hiboux", "Nuit"], x: "Le verbe dit l'action : chasser.", k: 1, n: 2 },
    { q: "Quelle est la nature du mot rapidement ?", o: ["Un adverbe", "Un adjectif", "Un verbe"], x: "Beaucoup d'adverbes se terminent par ment.", d: 3, n: 5 },
    { q: "Comment appelle-t-on deux mots qui se prononcent pareil mais ont un sens différent, comme ver et verre ?", o: ["Des homonymes", "Des synonymes", "Des antonymes"], x: "Les synonymes ont le même sens, les antonymes un sens contraire.", d: 3, n: 5 },
    { q: "Combien de lettres compte l'alphabet français ?", o: ["26", "24", "28"], s: [/ (vingt six|26) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (vingt quatre|24) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (vingt huit|28) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/], x: "Vingt-six lettres, de a à z.", n: 2 },
    { q: "Que signifie le mot hippopotame, venu du grec ?", o: ["Cheval du fleuve", "Gros ventre", "Géant de l'eau"], x: "Hippos veut dire cheval, et potamos fleuve.", d: 3, n: 5 },
    { q: "Que signifie le mot dinosaure, venu du grec ?", o: ["Terrible lézard", "Grand oiseau", "Animal ancien"], x: "Deinos veut dire terrible, et sauros lézard.", d: 3, n: 5 },
    { q: "Quelle reine de France a été guillotinée pendant la Révolution ?", o: ["Marie-Antoinette", "Catherine de Médicis", "Anne de Bretagne"], x: "Marie-Antoinette, née en Autriche, était l'épouse de Louis Seize. Elle a été guillotinée à Paris en mille sept cent quatre-vingt-treize, quelques mois après le roi.", n: 3 },
    { q: "Quel roi a été guillotiné en mille sept cent quatre-vingt-treize ?", o: ["Louis Seize", "Louis Quatorze", "Henri Quatre"], s: [/ (seize|16|xvi) /, / (quatorze|14|xiv) /, / (henri|quatre|iv) /], x: "Louis Seize a été jugé, puis guillotiné le vingt et un janvier mille sept cent quatre-vingt-treize, à Paris, sur l'actuelle place de la Concorde.", n: 3 },
    { q: "En quelle année a eu lieu la bataille de Marignan ?", o: ["1515", "1415", "1615"], s: [/cinq cent quinze|quinze cent quinze|1515/, /quatre cent quinze|quatorze cent quinze|1415/, /six cent quinze|seize cent quinze|1615/], x: "Mille cinq cent quinze, une victoire de François Premier.", d: 3, n: 7 },
    { q: "Quel roi de France a été assassiné par Ravaillac ?", o: ["Henri Quatre", "Louis Treize", "François Premier"], s: [/ (henri|quatre|iv) /, / (louis|treize|xiii) /, / (francois|premier) /], x: "Henri Quatre a été assassiné à Paris en mille six cent dix.", d: 3, n: 5 },
    { q: "Comment s'appelaient les habitants de la Gaule ?", o: ["Les Gaulois", "Les Romains", "Les Vikings"], x: "La Gaule correspondait à peu près à la France actuelle.", k: 1, n: 2 },
    { q: "Quel général romain a conquis la Gaule ?", o: ["Jules César", "Néron", "Auguste"], x: "Jules César a vaincu Vercingétorix à Alésia.", n: 2 },
    { q: "Quelle guerre a duré de mille neuf cent quatorze à mille neuf cent dix-huit ?", o: ["La Première Guerre mondiale", "La Seconde Guerre mondiale", "La guerre de Cent Ans"], x: "On l'a aussi appelée la Grande Guerre. Les soldats s'y sont affrontés pendant des années dans des tranchées, et elle a fait environ dix millions de morts parmi eux.", n: 3 },
    { q: "Combien de temps a réellement duré la guerre de Cent Ans ?", o: ["Plus de cent ans", "Exactement cent ans", "Moins de cinquante ans"], x: "De mille trois cent trente-sept à mille quatre cent cinquante-trois : cent seize ans.", d: 3, n: 6 },
    { q: "Quel jour célèbre-t-on en France la fin de la Seconde Guerre mondiale en Europe ?", o: ["Le huit mai", "Le onze novembre", "Le quatorze juillet"], x: "Le onze novembre rappelle la fin de la Première Guerre mondiale.", n: 3 },
    { q: "Que fête-t-on en France le quatorze juillet ?", o: ["La fête nationale", "Noël", "La fête des mères"], x: "Elle rappelle la prise de la Bastille et la fête de la Fédération.", k: 1, n: 1 },
    { q: "En quelle année les Françaises ont-elles voté pour la première fois ?", o: ["1945", "1918", "1968"], s: [/quarante cinq|1945/, /dix huit|1918/, /soixante huit|1968/], x: "C'était en mille neuf cent quarante-cinq, aux élections municipales, un an après qu'une ordonnance leur a enfin donné le droit de vote.", d: 3, n: 5 },
    { q: "Qui a été le premier président de la Cinquième République ?", o: ["Charles de Gaulle", "François Mitterrand", "Georges Pompidou"], x: "Charles de Gaulle est devenu président en mille neuf cent cinquante-neuf.", n: 3 },
    { q: "En quelle année l'euro est-il arrivé dans les porte-monnaie français ?", o: ["2002", "1999", "1992"], s: [/deux mille deux|2002/, /quatre vingt dix neuf|1999/, /quatre vingt douze|1992/], x: "Le premier janvier deux mille deux.", n: 3 },
    { q: "Quelle civilisation a bâti le Machu Picchu ?", o: ["Les Incas", "Les Aztèques", "Les Mayas"], x: "Les Incas vivaient dans les Andes.", n: 3 },
    { q: "Quelle cité romaine a été ensevelie par le Vésuve ?", o: ["Pompéi", "Carthage", "Troie"], x: "C'était en l'an soixante-dix-neuf. Les cendres ont recouvert la ville si vite qu'elles ont conservé des maisons, des peintures et même des pains dans un four.", n: 3 },
    { q: "Quel pharaon a vu son tombeau retrouvé presque intact en mille neuf cent vingt-deux ?", o: ["Toutânkhamon", "Ramsès Deux", "Khéops"], x: "Son tombeau contenait un célèbre masque en or.", d: 3, n: 5 },
    { q: "Comment appelait-on les rois de l'Égypte ancienne ?", o: ["Les pharaons", "Les empereurs", "Les tsars"], x: "Les Égyptiens considéraient leurs pharaons comme les fils des dieux. Les tsars, eux, étaient les souverains de Russie.", k: 1, n: 2 },
    { q: "Comment s'appelait le dernier tsar de Russie ?", o: ["Nicolas Deux", "Pierre le Grand", "Ivan le Terrible"], s: [/ (nicolas|deux|ii) /, / (pierre|grand) /, / (ivan|terrible) /], x: "Son règne a pris fin avec la révolution de mille neuf cent dix-sept.", d: 3, n: 5 },
    { q: "Où vivaient les seigneurs du Moyen Âge ?", o: ["Dans un château fort", "Dans un igloo", "Dans un gratte-ciel"], x: "Le château fort protégeait le seigneur et ses habitants.", k: 1, n: 1 },
    { q: "Quel événement marque la fin de la Préhistoire ?", o: ["L'invention de l'écriture", "La découverte du feu", "La disparition des dinosaures"], x: "Avec l'écriture commence l'Histoire.", n: 3 },
    { q: "Sur quel continent se trouve le Brésil ?", o: ["En Amérique du Sud", "En Afrique", "En Asie"], x: "C'est le plus grand pays d'Amérique du Sud.", k: 1, n: 1 },
    { q: "Sur quel continent se trouve la Chine ?", o: ["En Asie", "En Europe", "En Afrique"], x: "La Chine, en Asie de l'Est, est l'un des deux pays les plus peuplés du monde, avec l'Inde : plus d'un milliard quatre cents millions d'habitants.", k: 1, n: 1 },
    { q: "Quel est le plus grand continent ?", o: ["L'Asie", "L'Afrique", "L'Europe"], x: "L'Asie est aussi le continent le plus peuplé.", n: 2 },
    { q: "Quel continent est presque entièrement couvert de glace ?", o: ["L'Antarctique", "L'Europe", "L'Océanie"], x: "La glace y atteint par endroits plusieurs kilomètres d'épaisseur.", k: 1, n: 2 },
    { q: "Quelle est la capitale des États-Unis ?", o: ["Washington", "New York", "Los Angeles"], x: "New York est la plus grande ville, mais la capitale est Washington.", k: 1, n: 2 },
    { q: "Quelle est la capitale de la Russie ?", o: ["Moscou", "Saint-Pétersbourg", "Kiev"], x: "Moscou abrite le Kremlin, une ancienne forteresse aux murs rouges où siège le pouvoir russe, au bord de la place Rouge.", n: 2 },
    { q: "Quelle est la capitale de la Chine ?", o: ["Pékin", "Shanghai", "Hong Kong"], x: "Pékin abrite la Cité interdite, l'immense palais des empereurs de Chine, où le peuple n'avait pas le droit d'entrer.", n: 2 },
    { q: "Quelle est la capitale des Pays-Bas ?", o: ["Amsterdam", "Rotterdam", "Bruxelles"], x: "Le gouvernement siège à La Haye, mais la capitale est Amsterdam.", n: 3 },
    { q: "Quelle est la capitale de l'Autriche ?", o: ["Vienne", "Salzbourg", "Berne"], x: "Vienne est célèbre pour sa musique classique.", n: 3 },
    { q: "Quelle est la capitale de la Pologne ?", o: ["Varsovie", "Cracovie", "Prague"], x: "Prague est la capitale de la Tchéquie.", n: 3 },
    { q: "Quelle est la capitale de la Suède ?", o: ["Stockholm", "Oslo", "Copenhague"], x: "Oslo est la capitale de la Norvège, Copenhague celle du Danemark.", n: 3 },
    { q: "Quelle est la capitale du Sénégal ?", o: ["Dakar", "Bamako", "Abidjan"], x: "Dakar est à la pointe ouest de l'Afrique.", n: 3 },
    { q: "Quelle est la capitale du Mexique ?", o: ["Mexico", "Cancún", "Acapulco"], x: "Mexico est l'une des plus grandes villes du monde.", n: 3 },
    { q: "Quelle est la capitale officielle de la Côte d'Ivoire ?", o: ["Yamoussoukro", "Abidjan", "Dakar"], x: "Abidjan est la plus grande ville et le centre économique.", d: 3, n: 6 },
    { q: "Quelle est la capitale du Viêt Nam ?", o: ["Hanoï", "Hô Chi Minh-Ville", "Bangkok"], x: "Bangkok est la capitale de la Thaïlande.", d: 3, n: 5 },
    { q: "Quelle est la capitale de la Corée du Sud ?", o: ["Séoul", "Pyongyang", "Tokyo"], x: "Pyongyang est la capitale de la Corée du Nord.", n: 3 },
    { q: "Quelle est la capitale de la Hongrie ?", o: ["Budapest", "Bucarest", "Prague"], x: "Bucarest est la capitale de la Roumanie.", d: 3, n: 5 },
    { q: "Quelles sont les couleurs du drapeau français ?", o: ["Bleu, blanc, rouge", "Vert, blanc, rouge", "Noir, jaune, rouge"], x: "On l'appelle le drapeau tricolore. Selon la tradition, il est né pendant la Révolution : le bleu et le rouge de Paris entourent le blanc, la couleur du roi.", k: 1, n: 1 },
    { q: "Quel pays a un drapeau blanc avec un rond rouge au milieu ?", o: ["Le Japon", "La Chine", "La Suisse"], x: "Le rond rouge représente le Soleil.", k: 1, n: 1 },
    { q: "Quel pays a un drapeau vert, blanc et rouge, en bandes verticales ?", o: ["L'Italie", "L'Irlande", "La Belgique"], x: "Le drapeau irlandais est vert, blanc et orange ; le belge noir, jaune et rouge.", n: 3 },
    { q: "Quelles sont les couleurs du drapeau allemand ?", o: ["Noir, rouge et or", "Bleu, blanc et rouge", "Vert, blanc et rouge"], x: "Trois bandes horizontales.", n: 3 },
    { q: "Quel pays a un drapeau carré, rouge avec une croix blanche ?", o: ["La Suisse", "Le Danemark", "La Norvège"], x: "Le drapeau danois porte aussi une croix blanche sur fond rouge, mais il est rectangulaire.", d: 3, n: 5 },
    { q: "Combien d'étoiles compte le drapeau européen ?", o: ["Douze", "Vingt-sept", "Quinze"], s: [/ (douze|12) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (vingt sept|27) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (quinze|15) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/], x: "Douze étoiles, symbole d'unité. Leur nombre ne change pas avec celui des pays.", d: 3, n: 5 },
    { q: "Quel pays a un drapeau à bandes rouges et blanches, avec des étoiles ?", o: ["Les États-Unis", "Le Royaume-Uni", "La France"], x: "Cinquante étoiles, une par État.", k: 1, n: 1 },
    { q: "Quel fleuve traverse Paris ?", o: ["La Seine", "La Loire", "Le Rhône"], x: "La Seine se jette dans la Manche, au Havre.", k: 1, n: 1 },
    { q: "Quel fleuve traverse à la fois Vienne et Budapest ?", o: ["Le Danube", "Le Rhin", "La Volga"], x: "Le Danube traverse quatre capitales européennes.", n: 4 },
    { q: "Quel fleuve traverse Bagdad ?", o: ["Le Tigre", "Le Nil", "L'Indus"], x: "Le Tigre et l'Euphrate traversent l'Irak.", d: 3, n: 5 },
    { q: "Quel fleuve sacré traverse le nord de l'Inde ?", o: ["Le Gange", "Le Mékong", "Le Yangzi"], x: "Des millions de pèlerins s'y baignent.", n: 4 },
    { q: "Quel est le plus long fleuve d'Asie ?", o: ["Le Yangzi", "Le Gange", "Le Mékong"], x: "Le Yangzi traverse la Chine sur plus de six mille kilomètres.", d: 3, n: 6 },
    { q: "Quel grand fleuve traverse les États-Unis du nord au sud ?", o: ["Le Mississippi", "L'Amazone", "Le Saint-Laurent"], x: "Il se jette dans le golfe du Mexique, près de La Nouvelle-Orléans.", n: 4 },
    { q: "Quel climat a des étés chauds et secs, et des hivers doux, comme à Marseille ?", o: ["Le climat méditerranéen", "Le climat polaire", "Le climat tropical humide"], x: "C'est le climat du sud de la France.", n: 4 },
    { q: "Comment s'appelle le vent froid et violent qui descend la vallée du Rhône ?", o: ["Le mistral", "Le sirocco", "La tramontane"], x: "La tramontane souffle plutôt en Languedoc et en Roussillon.", n: 3 },
    { q: "Comment appelle-t-on les très fortes pluies saisonnières en Inde ?", o: ["La mousson", "Le blizzard", "Le foehn"], x: "La mousson apporte l'essentiel des pluies de l'année.", n: 4 },
    { q: "Qui a cofondé l'entreprise Apple ?", o: ["Steve Jobs", "Bill Gates", "Mark Zuckerberg"], x: "Steve Jobs a cofondé Apple en mille neuf cent soixante-seize, avec Steve Wozniak.", n: 3 },
    { q: "Qui a cofondé Microsoft ?", o: ["Bill Gates", "Steve Jobs", "Jeff Bezos"], x: "Bill Gates l'a fondé avec Paul Allen, en mille neuf cent soixante-quinze.", n: 3 },
    { q: "Qui a fondé Facebook ?", o: ["Mark Zuckerberg", "Jeff Bezos", "Bill Gates"], x: "Il l'a créé avec des camarades d'université, en deux mille quatre.", n: 3 },
    { q: "Qui a fondé l'entreprise Amazon ?", o: ["Jeff Bezos", "Bill Gates", "Steve Jobs"], x: "Amazon a commencé en vendant des livres sur Internet.", n: 3 },
    { q: "Quels étudiants ont fondé Google ?", o: ["Larry Page et Sergey Brin", "Bill Gates et Paul Allen", "Steve Jobs et Steve Wozniak"], x: "Ils l'ont fondé en mille neuf cent quatre-vingt-dix-huit.", d: 3, n: 5 },
    { q: "Qui a construit la première automobile à moteur à essence, en mille huit cent quatre-vingt-six ?", o: ["Karl Benz", "Henry Ford", "Louis Renault"], x: "Henry Ford, lui, a rendu la voiture populaire grâce au travail à la chaîne.", d: 3, n: 5 },
    { q: "Quel savant a découvert la radioactivité, en mille huit cent quatre-vingt-seize ?", o: ["Henri Becquerel", "Marie Curie", "Pierre Curie"], x: "Becquerel a partagé le prix Nobel avec Marie et Pierre Curie.", d: 3, n: 7 },
    { q: "Quel savant est célèbre pour la formule E égale m c au carré ?", o: ["Albert Einstein", "Isaac Newton", "Marie Curie"], x: "Elle relie la masse et l'énergie : même une toute petite masse contient une énergie gigantesque. C'est ce qui explique la lumière du Soleil et le fonctionnement des centrales nucléaires.", n: 3 },
    { q: "Qui a fortement amélioré la machine à vapeur au dix-huitième siècle ?", o: ["James Watt", "Denis Papin", "Thomas Edison"], x: "Le Français Denis Papin avait imaginé avant lui une machine à vapeur. Le watt porte le nom de James Watt.", d: 3, n: 5 },
    { q: "À qui la tour Eiffel doit-elle son nom ?", o: ["À l'ingénieur Gustave Eiffel", "À un roi de France", "À une ville allemande"], x: "Son entreprise l'a construite pour l'Exposition universelle de mille huit cent quatre-vingt-neuf.", k: 1, n: 2 },
    { q: "Dans un ordinateur, à quoi sert la mémoire vive, ou RAM ?", o: ["À garder les données pendant qu'on travaille", "À stocker les fichiers pour toujours", "À afficher l'image"], x: "La RAM s'efface à l'extinction. Les fichiers sont gardés sur le disque de stockage.", n: 4 },
    { q: "Quel composant est le cerveau de l'ordinateur, qui fait les calculs ?", o: ["Le processeur", "L'écran", "Le clavier"], x: "Le processeur exécute des milliards d'opérations par seconde.", k: 1, n: 2 },
    { q: "Que devient le contenu de la mémoire vive quand on éteint l'ordinateur ?", o: ["Il s'efface", "Il est conservé", "Il est envoyé sur Internet"], x: "C'est pour ça qu'il faut enregistrer son travail.", d: 3, n: 6 },
    { q: "Combien de bits y a-t-il dans un octet ?", o: ["Huit", "Dix", "Seize"], s: [/ (huit|8) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (dix|10) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (seize|16) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/], x: "Un octet, c'est huit bits, chacun valant zéro ou un.", d: 3, n: 5 },
    { q: "Avec quoi déplace-t-on le curseur sur l'écran d'un ordinateur ?", o: ["La souris", "Le clavier", "L'imprimante"], x: "On dit que la souris doit son nom à son fil, qui ressemblait à une queue.", k: 1, n: 1 },
    { q: "Que fait un moteur de recherche ?", o: ["Il trouve des pages sur Internet", "Il fait avancer une voiture", "Il imprime des documents"], x: "On tape quelques mots, et il cherche les pages qui en parlent.", k: 1, n: 2 },
    { q: "Comment appelle-t-on un programme malveillant qui se propage d'un ordinateur à l'autre ?", o: ["Un virus informatique", "Un navigateur", "Un pilote"], x: "Comme un vrai virus, il se recopie tout seul et passe d'un appareil à l'autre, souvent caché dans une pièce jointe ou un téléchargement piégé. Il peut abîmer des fichiers ou voler des informations ; un antivirus sert à le repérer et à le supprimer.", n: 3 },
    { q: "Comment appelle-t-on un logiciel pour visiter des sites web ?", o: ["Un navigateur", "Un traitement de texte", "Un tableur"], x: "Firefox ou Chrome sont des navigateurs.", n: 2 },
    { q: "Que signifie IA ?", o: ["Intelligence artificielle", "Internet avancé", "Image animée"], x: "Une intelligence artificielle apprend à partir d'énormes quantités d'exemples.", n: 3 },
    { q: "Quel mathématicien britannique est considéré comme l'un des pères de l'informatique ?", o: ["Alan Turing", "Isaac Newton", "Charles Darwin"], x: "Il a imaginé un test pour savoir si une machine peut sembler penser.", d: 3, n: 5 },
    { q: "Quelle femme est souvent considérée comme la première programmeuse de l'histoire ?", o: ["Ada Lovelace", "Marie Curie", "George Sand"], x: "Au dix-neuvième siècle, elle a écrit l'un des premiers programmes.", d: 3, n: 7 },
    { q: "Quel plombier moustachu est le héros de célèbres jeux vidéo ?", o: ["Mario", "Sonic", "Pac-Man"], x: "Sonic est un hérisson bleu, et Pac-Man une boule jaune.", k: 1, n: 1 },
    { q: "Quel personnage de jeu vidéo, apparu en mille neuf cent quatre-vingt, est une boule jaune qui mange des pastilles ?", o: ["Pac-Man", "Tetris", "Space Invaders"], x: "Pac-Man est l'un des jeux d'arcade les plus célèbres.", n: 3 },
    { q: "Dans quel pays le jeu Tetris a-t-il été inventé ?", o: ["En Union soviétique", "Au Japon", "Aux États-Unis"], x: "Il a été créé à Moscou, en mille neuf cent quatre-vingt-quatre.", d: 3, n: 7 },
    { q: "Qu'est-ce qu'un algorithme ?", o: ["Une suite d'instructions pour résoudre un problème", "Un type d'écran", "Une maladie d'ordinateur"], x: "Une recette de cuisine est une sorte d'algorithme.", n: 3 },
    { q: "Que fait-on quand on télécharge un fichier ?", o: ["On le copie depuis Internet vers son appareil", "On l'efface", "On l'imprime"], x: "Le fichier arrive alors sur l'ordinateur ou la tablette.", k: 1, n: 2 },
    { q: "Quel animal est la mascotte du système Linux ?", o: ["Un manchot", "Un renard", "Un chat"], x: "Ce manchot s'appelle Tux.", d: 3, n: 5 },
    { q: "Le son se propage-t-il dans l'eau ?", o: ["Oui, et plus vite que dans l'air", "Non, jamais", "Oui, mais plus lentement"], x: "Dans l'eau, le son va environ quatre fois plus vite que dans l'air, près de mille cinq cents mètres par seconde. C'est ainsi que les baleines communiquent sur de très longues distances.", n: 3 },
    { q: "Qu'est-ce qui nous fait tomber vers le sol ?", o: ["La gravité", "Le vent", "La lumière"], x: "La Terre attire tous les objets vers elle.", k: 1, n: 2 },
    { q: "Pourquoi un bateau en acier flotte-t-il ?", o: ["Sa forme lui fait déplacer beaucoup d'eau", "L'acier est plus léger que l'eau", "Le moteur le soulève"], x: "C'est la poussée d'Archimède.", d: 3, n: 6 },
    { q: "Quel savant grec a découvert la poussée qui fait flotter les objets ?", o: ["Archimède", "Pythagore", "Aristote"], x: "La légende dit qu'il a crié Eurêka dans son bain.", n: 4 },
    { q: "Laquelle de ces énergies est renouvelable ?", o: ["L'énergie solaire", "Le pétrole", "Le charbon"], x: "Le Soleil, le vent et l'eau ne s'épuisent pas.", k: 1, n: 2 },
    { q: "Comment appelle-t-on l'énergie liée au mouvement ?", o: ["L'énergie cinétique", "L'énergie nucléaire", "L'énergie chimique"], x: "Plus un objet va vite, plus son énergie cinétique est grande.", d: 3, n: 5 },
    { q: "Qu'est-ce qui conduit le mieux la chaleur ?", o: ["Le métal", "La laine", "Le bois"], x: "C'est pour ça qu'une cuillère en métal chauffe vite dans une soupe.", n: 3 },
    { q: "Vers quoi pointe l'aiguille d'une boussole ?", o: ["Vers le nord magnétique", "Vers le Soleil", "Vers la mer"], x: "L'aiguille aimantée s'aligne sur le champ magnétique de la Terre.", n: 3 },
    { q: "Pourquoi le ciel est-il bleu ?", o: ["L'air diffuse surtout la lumière bleue du Soleil", "Il reflète la couleur des océans", "Il est coloré par l'ozone"], x: "Ce n'est pas le reflet de la mer, contrairement à une idée reçue.", d: 3, n: 6 },
    { q: "Que permet un circuit électrique fermé ?", o: ["Au courant de circuler", "Au courant de s'arrêter", "À la pile de se recharger"], x: "Si le circuit est ouvert, l'ampoule s'éteint.", n: 3 },
    { q: "Dans un miroir, comment apparaît ta main droite ?", o: ["Comme une main gauche", "Comme une main droite", "La tête en bas"], x: "Le miroir inverse la gauche et la droite de l'image.", n: 3 },
    { q: "Quels sont les trois états de l'eau ?", o: ["Solide, liquide et gazeux", "Chaud, froid et tiède", "Sucré, salé et amer"], x: "La glace, l'eau, et la vapeur.", k: 1, n: 2 },
    { q: "Comment s'appelle le passage de l'état solide à l'état liquide ?", o: ["La fusion", "La condensation", "La solidification"], x: "Quand un glaçon fond, c'est une fusion.", n: 2 },
    { q: "Comment s'appelle le passage de l'eau liquide à la vapeur ?", o: ["La vaporisation", "La fusion", "La solidification"], x: "Quand l'eau bout, elle se vaporise.", n: 3 },
    { q: "Comment s'appelle le passage direct de l'état solide à l'état gazeux ?", o: ["La sublimation", "La fusion", "La condensation"], x: "La glace carbonique, par exemple, se sublime sans fondre.", d: 3, n: 5 },
    { q: "Que veut dire un pH très bas ?", o: ["Que le liquide est très acide", "Qu'il est très basique", "Qu'il est très froid"], x: "En dessous de sept, un liquide est acide.", d: 3, n: 6 },
    { q: "Quel est le pH de l'eau pure ?", o: ["Sept", "Zéro", "Quatorze"], s: [/ (sept|7) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (zero|0) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (quatorze|14) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/], x: "Sept : c'est neutre, ni acide ni basique.", d: 3, n: 5 },
    { q: "Quel goût a le jus de citron ?", o: ["Acide", "Sucré", "Salé"], x: "Le citron contient de l'acide citrique.", k: 1, n: 1 },
    { q: "Qu'y a-t-il au centre d'un atome ?", o: ["Un noyau", "Une bulle d'air", "Une étoile"], x: "Le noyau contient des protons et des neutrons.", n: 3 },
    { q: "Quelles particules tournent autour du noyau d'un atome ?", o: ["Les électrons", "Les protons", "Les neutrons"], x: "Les protons et les neutrons, eux, sont dans le noyau.", d: 3, n: 5 },
    { q: "Quel gaz se dégage quand on mélange du vinaigre et du bicarbonate ?", o: ["Du gaz carbonique", "De l'oxygène", "De l'hélium"], x: "C'est ce gaz qui fait toutes ces bulles.", n: 3 },
    { q: "Que fait le sel quand on le remue dans l'eau ?", o: ["Il se dissout", "Il flotte", "Il explose"], x: "On ne le voit plus, mais l'eau devient salée.", k: 1, n: 2 },
    { q: "Comment s'appelle un animal qui ne mange que des plantes ?", o: ["Un herbivore", "Un carnivore", "Un insectivore"], x: "La vache et le lapin sont herbivores.", k: 1, n: 2 },
    { q: "Comment appelle-t-on les animaux qui ont une colonne vertébrale ?", o: ["Les vertébrés", "Les invertébrés", "Les mollusques"], x: "Mammifères, oiseaux, reptiles, amphibiens et poissons sont des vertébrés.", n: 3 },
    { q: "Lequel de ces animaux est un invertébré ?", o: ["La pieuvre", "Le serpent", "La grenouille"], x: "La pieuvre n'a pas d'os du tout : elle peut se faufiler dans un trou à peine plus large que son bec. La grande majorité des animaux, comme les insectes, sont des invertébrés.", n: 3 },
    { q: "Quels animaux allaitent leurs petits ?", o: ["Les mammifères", "Les oiseaux", "Les poissons"], x: "Le mot mammifère vient de mamelle.", k: 1, n: 2 },
    { q: "Comment un lézard se réchauffe-t-il ?", o: ["En se mettant au soleil", "En gonflant ses plumes", "En mangeant beaucoup"], x: "Les reptiles ne fabriquent pas eux-mêmes leur chaleur : ils dépendent du soleil. C'est pour ça qu'on voit les lézards se chauffer sur les murs le matin.", k: 1, n: 1 },
    { q: "Comment appelle-t-on la transformation du têtard en grenouille ?", o: ["La métamorphose", "La mue", "La photosynthèse"], x: "Le têtard perd sa queue et gagne des pattes.", n: 3 },
    { q: "Comment appelle-t-on le changement de peau d'un serpent ?", o: ["La mue", "La métamorphose", "L'hibernation"], x: "Le serpent laisse derrière lui sa vieille peau, en un seul morceau.", n: 3 },
    { q: "Quelle partie de la fleur devient le fruit ?", o: ["L'ovaire", "Les pétales", "Les feuilles"], x: "Après la pollinisation, l'ovaire grossit et devient le fruit.", d: 3, n: 5 },
    { q: "Qui transporte le pollen d'une fleur à l'autre ?", o: ["Les insectes et le vent", "Les poissons", "Les vers de terre"], x: "Abeilles, papillons et bourdons sont de grands pollinisateurs.", k: 1, n: 2 },
    { q: "Comment appelle-t-on un tremblement de terre ?", o: ["Un séisme", "Un cyclone", "Une avalanche"], x: "Il se produit quand des roches cassent et glissent en profondeur.", k: 1, n: 1 },
    { q: "Quelle échelle mesure souvent la magnitude d'un séisme ?", o: ["L'échelle de Richter", "L'échelle de Beaufort", "L'échelle Celsius"], x: "L'échelle de Beaufort mesure la force du vent.", d: 3, n: 5 },
    { q: "Quelle roche sombre vient de la lave refroidie ?", o: ["Le basalte", "Le calcaire", "La craie"], x: "Le calcaire et la craie se forment au fond des mers.", d: 3, n: 6 },
    { q: "En quelle roche blanche sont les falaises d'Étretat ?", o: ["La craie", "Le granit", "Le basalte"], x: "La craie est faite de minuscules coquilles accumulées au fond de la mer.", n: 4 },
    { q: "Avec quel appareil mesure-t-on la température ?", o: ["Un thermomètre", "Un baromètre", "Une boussole"], x: "Le baromètre mesure la pression de l'air.", k: 1, n: 1 },
    { q: "Que mesure un baromètre ?", o: ["La pression de l'air", "La température", "La vitesse du vent"], x: "Quand la pression baisse, le mauvais temps approche souvent.", n: 4 },
    { q: "Comment appelle-t-on un ouragan dans le nord-ouest de l'océan Pacifique ?", o: ["Un typhon", "Une tornade", "Une tempête de sable"], x: "Ouragan, cyclone et typhon désignent le même phénomène, selon la région.", d: 3, n: 5 },
    { q: "Qu'est-ce que l'effet de serre ?", o: ["Des gaz qui retiennent la chaleur autour de la Terre", "Le froid des pôles", "Un jardin sous verre"], x: "Sans effet de serre, la Terre serait glaciale ; trop d'effet de serre la réchauffe.", n: 3 },
    { q: "Quel gaz, rejeté quand on brûle du pétrole ou du charbon, renforce l'effet de serre ?", o: ["Le gaz carbonique", "L'hélium", "L'azote"], x: "On l'appelle aussi dioxyde de carbone.", n: 3 },
    { q: "Combien de saisons y a-t-il en France ?", o: ["Quatre", "Deux", "Six"], s: [/ (quatre|4) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (deux|2) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (six|6) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/], x: "Le printemps, l'été, l'automne et l'hiver.", k: 1, n: 1 },
    { q: "Quel est le satellite naturel de la Terre ?", o: ["La Lune", "Mars", "Le Soleil"], x: "La Lune tourne autour de la Terre, à environ trois cent quatre-vingt mille kilomètres. Elle ne brille pas toute seule : elle renvoie la lumière du Soleil.", k: 1, n: 1 },
    { q: "Combien de temps la Terre met-elle pour tourner sur elle-même ?", o: ["Environ un jour", "Un mois", "Un an"], x: "C'est ce qui fait le jour et la nuit.", k: 1, n: 2 },
    { q: "Sur quelle planète se trouve la Grande Tache rouge, une tempête géante ?", o: ["Jupiter", "Mars", "Neptune"], x: "Cette tempête est plus grande que la Terre.", n: 4 },
    { q: "Quelle est la planète la plus éloignée du Soleil ?", o: ["Neptune", "Uranus", "Pluton"], x: "Neptune est à environ quatre milliards et demi de kilomètres du Soleil, et met près de cent soixante-cinq ans à en faire le tour. Pluton, encore plus loin, n'est qu'une planète naine.", d: 3, n: 5 },
    { q: "Quelle planète tourne couchée sur le côté ?", o: ["Uranus", "Saturne", "Vénus"], x: "Son axe est presque à plat, peut-être à cause d'une énorme collision il y a très longtemps. Chacun de ses pôles connaît ainsi environ quarante-deux ans de jour, puis quarante-deux ans de nuit.", d: 3, n: 5 },
    { q: "Qu'est-ce qu'une étoile filante ?", o: ["Une poussière qui brûle dans l'atmosphère", "Une étoile qui tombe", "Un avion la nuit"], x: "Ces poussières viennent souvent de comètes.", n: 3 },
    { q: "D'où décollent les fusées européennes Ariane ?", o: ["De Kourou, en Guyane", "De Paris", "De Toulouse"], x: "La Guyane est proche de l'équateur, ce qui aide les fusées.", d: 3, n: 5 },
    { q: "Qui est le roi des dieux dans la mythologie grecque ?", o: ["Zeus", "Poséidon", "Hadès"], x: "Selon les mythes grecs, Zeus règne sur les dieux depuis le mont Olympe et lance la foudre.", k: 1, n: 1 },
    { q: "Quel dieu grec règne sur la mer ?", o: ["Poséidon", "Zeus", "Apollon"], x: "Selon les mythes grecs, Poséidon soulève les tempêtes et fait trembler la terre avec son trident, une fourche à trois pointes.", n: 2 },
    { q: "Comment les Romains appelaient-ils Zeus ?", o: ["Jupiter", "Mars", "Neptune"], x: "Neptune correspond à Poséidon, et Mars au dieu de la guerre.", d: 3, n: 5 },
    { q: "Quel héros grec a accompli douze travaux ?", o: ["Héraclès", "Ulysse", "Achille"], x: "Les Romains l'appelaient Hercule.", n: 2 },
    { q: "Quel cheval ailé apparaît dans la mythologie grecque ?", o: ["Pégase", "Cerbère", "Le Minotaure"], x: "Cerbère est un chien à trois têtes.", k: 1, n: 2 },
    { q: "Quel monstre, mi-homme mi-taureau, vivait dans un labyrinthe ?", o: ["Le Minotaure", "Le centaure", "La Méduse"], x: "Le centaure est mi-homme mi-cheval.", n: 3 },
    { q: "Quel héros a mis dix ans à rentrer chez lui après la guerre de Troie ?", o: ["Ulysse", "Achille", "Hector"], x: "Son voyage est raconté dans l'Odyssée.", d: 3, n: 5 },
    { q: "Quel est le dieu du tonnerre dans la mythologie nordique ?", o: ["Thor", "Odin", "Loki"], x: "Selon les mythes nordiques, Thor fait gronder le tonnerre en frappant avec son marteau. Il est le fils d'Odin.", n: 2 },
    { q: "Quel dieu égyptien a une tête de chacal ?", o: ["Anubis", "Râ", "Osiris"], x: "Dans les croyances de l'Égypte ancienne, Anubis veillait sur les morts et guidait leur âme vers l'au-delà.", d: 3, n: 5 },
    { q: "À quel dieu le jeudi doit-il son nom ?", o: ["Jupiter", "Mercure", "Mars"], x: "Le mercredi vient de Mercure, et le mardi de Mars.", d: 3, n: 5 },
    { q: "Combien de musiciens jouent dans un quatuor ?", o: ["Quatre", "Trois", "Cinq"], s: [/ (quatre|4) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (trois?|3) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (cinq|5) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/], x: "Quatre musiciens : le quatuor à cordes classique réunit deux violons, un alto et un violoncelle.", n: 3 },
    { q: "Quel instrument se joue avec un archet ?", o: ["Le violon", "La trompette", "Le piano"], x: "On frotte les cordes avec l'archet.", k: 1, n: 1 },
    { q: "Quel compositeur a écrit Les Quatre Saisons ?", o: ["Vivaldi", "Mozart", "Beethoven"], x: "Antonio Vivaldi, un violoniste de Venise, y fait entendre en musique le chant des oiseaux, l'orage de l'été ou le froid de l'hiver.", n: 4 },
    { q: "Quel compositeur a écrit Pierre et le Loup ?", o: ["Prokofiev", "Tchaïkovski", "Ravel"], x: "Chaque personnage y est joué par un instrument : l'oiseau par la flûte, le loup par les cors.", d: 3, n: 7 },
    { q: "Dans Le Carnaval des animaux, quel animal le violoncelle fait-il chanter ?", o: ["Le cygne", "L'éléphant", "Le lion"], x: "Le Cygne est le morceau le plus célèbre de Camille Saint-Saëns.", d: 3, n: 6 },
    { q: "Qui a peint Guernica ?", o: ["Pablo Picasso", "Salvador Dalí", "Francisco Goya"], x: "Ce tableau dénonce un bombardement pendant la guerre d'Espagne.", n: 3 },
    { q: "Quel peintre est célèbre pour ses montres molles ?", o: ["Salvador Dalí", "Pablo Picasso", "René Magritte"], x: "Dalí était un grand peintre surréaliste : il peignait des scènes étranges, comme dans les rêves. Ses montres semblent fondre au soleil.", d: 3, n: 5 },
    { q: "Qui a sculpté Le Penseur ?", o: ["Auguste Rodin", "Michel-Ange", "Auguste Bartholdi"], x: "On peut le voir au musée Rodin, à Paris.", n: 3 },
    { q: "Qui a peint le plafond de la chapelle Sixtine ?", o: ["Michel-Ange", "Léonard de Vinci", "Raphaël"], x: "Il y a travaillé environ quatre ans.", d: 3, n: 5 },
    { q: "Quel monument parisien a été construit pour l'Exposition universelle de mille huit cent quatre-vingt-neuf ?", o: ["La tour Eiffel", "Notre-Dame", "L'Arc de triomphe"], x: "Elle devait être démontée après vingt ans.", k: 1, n: 2 },
    { q: "Quel architecte a conçu la pyramide de verre du Louvre ?", o: ["Ieoh Ming Pei", "Le Corbusier", "Gustave Eiffel"], x: "Elle a été inaugurée en mille neuf cent quatre-vingt-neuf.", d: 3, n: 7 },
    { q: "Quel style d'architecture caractérise Notre-Dame de Paris ?", o: ["Le gothique", "Le baroque", "L'art déco"], x: "Grandes voûtes, vitraux et arcs-boutants.", n: 3 },
    { q: "Quel cinéaste français a réalisé Le Voyage dans la Lune, en mille neuf cent deux ?", o: ["Georges Méliès", "Louis Lumière", "Jean Renoir"], x: "Méliès était magicien avant de devenir cinéaste.", d: 3, n: 7 },
    { q: "Quelle récompense reçoit le meilleur film au festival de Cannes ?", o: ["La Palme d'or", "L'Oscar", "Le César"], x: "Les Oscars sont américains, les César français.", n: 3 },
    { q: "Comment s'appelle la salle où l'on pratique le karaté ou le judo ?", o: ["Le dojo", "Le ring", "Le court"], x: "Dojo veut dire en japonais : le lieu où l'on étudie la voie.", n: 3 },
    { q: "Au karaté, comment s'appelle l'enchaînement de mouvements fait seul, face à des adversaires imaginaires ?", o: ["Le kata", "Le kumite", "Le kimono"], x: "Le kata se travaille avec précision et concentration.", n: 4 },
    { q: "Au karaté, comment s'appelle le combat contre un adversaire ?", o: ["Le kumite", "Le kata", "Le dojo"], x: "Le kumite peut se pratiquer en compétition.", d: 3, n: 7 },
    { q: "Où est né le karaté moderne ?", o: ["Sur l'île d'Okinawa, au Japon", "En Chine", "En Corée"], x: "Il s'est ensuite répandu dans tout le Japon, puis dans le monde.", d: 3, n: 6 },
    { q: "Au karaté, quelle ceinture portent les pratiquants les plus expérimentés ?", o: ["La ceinture noire", "La ceinture blanche", "La ceinture jaune"], x: "On commence en blanc, et on gagne des couleurs en progressant.", k: 1, n: 2 },
    { q: "Au judo, comment s'appelle le point parfait qui met fin au combat ?", o: ["Ippon", "Waza-ari", "Hajime"], x: "Hajime est le signal du début du combat.", d: 3, n: 5 },
    { q: "De quel pays vient le taekwondo ?", o: ["De Corée", "Du Japon", "De Thaïlande"], x: "Le taekwondo est réputé pour ses coups de pied.", n: 4 },
    { q: "Comment s'appelle l'espace où se déroule un combat de boxe ?", o: ["Le ring", "Le tatami", "Le court"], x: "Le ring est entouré de cordes.", k: 1, n: 1 },
    { q: "Comment s'appelle le tapis sur lequel on pratique le judo ?", o: ["Le tatami", "Le ring", "Le court"], x: "Le tatami amortit les chutes.", n: 3 },
    { q: "Quelles sont les trois armes de l'escrime ?", o: ["Le fleuret, l'épée et le sabre", "L'arc, la lance et l'épée", "Le sabre, la hache et le bâton"], x: "Chaque arme a ses propres règles.", d: 3, n: 5 },
    { q: "Combien de joueurs une équipe de handball a-t-elle sur le terrain ?", o: ["Sept", "Six", "Onze"], s: [/ (sept|7) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (six|6) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (onze|11) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/], x: "Six joueurs de champ et un gardien.", n: 3 },
    { q: "Au hockey sur glace, avec quoi joue-t-on ?", o: ["Un palet", "Un ballon", "Une balle de tennis"], x: "Le palet est un disque en caoutchouc.", k: 1, n: 1 },
    { q: "Combien de joueurs une équipe de hockey sur glace a-t-elle sur la glace ?", o: ["Six", "Cinq", "Onze"], s: [/ (six|6) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (cinq|5) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (onze|11) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/], x: "Cinq joueurs et un gardien.", d: 3, n: 6 },
    { q: "Combien de points vaut un essai au rugby à quinze ?", o: ["Cinq", "Trois", "Sept"], s: [/ (cinq|5) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (trois?|3) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (sept|7) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/], x: "Cinq points, puis la transformation peut en rapporter deux de plus.", d: 3, n: 5 },
    { q: "Dans quel sport joue-t-on avec une petite balle sur une table, au-dessus d'un filet ?", o: ["Le tennis de table", "Le squash", "Le golf"], x: "On l'appelle aussi ping-pong.", k: 1, n: 1 },
    { q: "Au tennis, quel score vient après quinze ?", o: ["Trente", "Vingt", "Quarante"], s: [/ (trente|30) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (vingt|20) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (quarante|40) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/], x: "Quinze, trente, puis quarante.", n: 3 },
    { q: "Sur quelle surface se joue le tournoi de Wimbledon ?", o: ["Sur gazon", "Sur terre battue", "Sur sable"], x: "Roland-Garros se joue sur terre battue.", n: 3 },
    { q: "Au tennis, comment appelle-t-on un service que l'adversaire ne touche même pas ?", o: ["Un ace", "Un smash", "Un lob"], x: "Le smash est un coup frappé fort au-dessus de la tête.", d: 3, n: 5 },
    { q: "Dans quelle épreuve d'athlétisme utilise-t-on une perche ?", o: ["Le saut à la perche", "Le saut en longueur", "Le lancer du poids"], x: "La perche plie, puis propulse l'athlète au-dessus de la barre.", k: 1, n: 1 },
    { q: "Combien d'épreuves compte le décathlon ?", o: ["Dix", "Sept", "Cinq"], s: [/ (dix|10) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (sept|7) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (cinq|5) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/], x: "Déca veut dire dix.", n: 3 },
    { q: "Combien d'épreuves compte l'heptathlon ?", o: ["Sept", "Dix", "Cinq"], s: [/ (sept|7) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (dix|10) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (cinq|5) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/], x: "Hepta veut dire sept.", d: 3, n: 6 },
    { q: "Que lance-t-on au lancer du marteau ?", o: ["Une boule reliée à un câble", "Un vrai marteau", "Un disque"], x: "L'athlète tourne sur lui-même avant de lâcher la boule.", n: 4 },
    { q: "Combien de coureurs compte une équipe de relais quatre fois cent mètres ?", o: ["Quatre", "Deux", "Huit"], s: [/ (quatre|4) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (deux|2) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (huit|8) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/], x: "Chacun court cent mètres, puis passe le témoin.", k: 1, n: 2 },
    { q: "Quelle nage se pratique sur le dos ?", o: ["Le dos crawlé", "La brasse", "Le papillon"], x: "C'est la seule nage de compétition qu'on fait sur le dos.", k: 1, n: 1 },
    { q: "Quelle est la nage la plus rapide ?", o: ["Le crawl", "La brasse", "Le dos crawlé"], x: "En nage libre, presque tous les nageurs choisissent le crawl.", n: 3 },
    { q: "Comment s'appelle le sport où l'on fait des figures en musique dans l'eau ?", o: ["La natation artistique", "Le water-polo", "Le plongeon"], x: "On l'appelait autrefois natation synchronisée.", n: 4 },
    { q: "Combien de mètres mesure un bassin olympique ?", o: ["50", "25", "100"], s: [/ (cinquante|50) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (vingt cinq|25) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (cent|100) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/], x: "Cinquante mètres de long.", n: 3 },
    { q: "Sur quoi glisse-t-on en patinage ?", o: ["Sur la glace", "Sur l'herbe", "Sur le sable"], x: "Les patins ont une fine lame en métal.", k: 1, n: 1 },
    { q: "Quel sport d'hiver combine ski de fond et tir à la carabine ?", o: ["Le biathlon", "Le slalom", "Le curling"], x: "Les biathlètes doivent calmer leur souffle avant de tirer.", n: 4 },
    { q: "Dans quel sport fait-on glisser de lourdes pierres sur la glace, en balayant devant elles ?", o: ["Le curling", "Le bobsleigh", "Le hockey"], x: "Le balayage aide la pierre à aller plus loin.", k: 1, n: 1 },
    { q: "Quelle ville a accueilli les premiers Jeux olympiques d'hiver, en mille neuf cent vingt-quatre ?", o: ["Chamonix", "Grenoble", "Albertville"], x: "Grenoble les a accueillis en mille neuf cent soixante-huit, Albertville en mille neuf cent quatre-vingt-douze.", d: 3, n: 7 },
    { q: "Dans quel sport vise-t-on une cible avec des flèches ?", o: ["Le tir à l'arc", "Le golf", "La pétanque"], x: "Le centre de la cible est jaune.", k: 1, n: 1 },
    { q: "Au golf, comment appelle-t-on un trou réussi en un seul coup ?", o: ["Un trou en un", "Un birdie", "Un bogey"], x: "Le birdie, c'est un coup de moins que prévu ; le bogey, un coup de plus.", d: 3, n: 6 },
    { q: "Au tir à l'arc, combien vaut le centre de la cible ?", o: ["Dix", "Cent", "Un"], s: [/ (dix|10) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (cent|100) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (un|1) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/], x: "La zone centrale rapporte dix points.", n: 3 },
    { q: "À la pétanque, comment dit-on d'une équipe qui perd sans marquer un seul point ?", o: ["Elle est fanny", "Elle fait un carreau", "Elle pointe"], x: "Un carreau, c'est quand la boule tirée prend la place de celle de l'adversaire.", d: 3, n: 7 },
    { q: "Quelle célèbre course automobile se court pendant vingt-quatre heures, en France ?", o: ["Les Vingt-Quatre Heures du Mans", "Le Grand Prix de Monaco", "Le Tour de France"], x: "Les pilotes se relaient jour et nuit.", n: 4 },
    { q: "Quel Grand Prix de Formule un se court dans les rues, au bord de la Méditerranée ?", o: ["Monaco", "Lyon", "Bordeaux"], x: "Le circuit traverse la ville et longe le port.", n: 3 },
    { q: "Au Tour de France, quel maillot porte le meilleur grimpeur ?", o: ["Le maillot à pois", "Le maillot vert", "Le maillot jaune"], x: "Il est blanc à pois rouges.", n: 3 },
    { q: "Au Tour de France, quel maillot récompense le meilleur jeune ?", o: ["Le maillot blanc", "Le maillot vert", "Le maillot à pois"], x: "Le vert récompense le classement par points.", d: 3, n: 7 },
    { q: "Quel animal monte-t-on en équitation ?", o: ["Le cheval", "Le chameau", "La vache"], x: "Le cavalier et son cheval forment une équipe.", k: 1, n: 1 },
    { q: "En gymnastique féminine, comment s'appelle l'agrès fait de deux barres à hauteurs différentes ?", o: ["Les barres asymétriques", "Les anneaux", "Le cheval d'arçons"], x: "Les anneaux et le cheval d'arçons sont des agrès masculins.", d: 3, n: 6 },
    { q: "Quelle épreuve d'équitation consiste à franchir des obstacles ?", o: ["Le saut d'obstacles", "Le dressage", "Le polo"], x: "Faire tomber une barre coûte des points de pénalité.", n: 4 },
    { q: "Quelles sont les trois allures naturelles du cheval ?", o: ["Le pas, le trot et le galop", "Le pas, la course et le saut", "Le trot, le sprint et la glissade"], x: "Le galop est l'allure la plus rapide.", n: 3 },
    { q: "Quel compositeur allemand a écrit de nombreuses œuvres pour l'orgue, au dix-huitième siècle ?", o: ["Jean-Sébastien Bach", "Frédéric Chopin", "Claude Debussy"], x: "Bach a composé plus de mille œuvres.", n: 4 },
    { q: "Quel compositeur, né en Pologne, a surtout écrit pour le piano ?", o: ["Frédéric Chopin", "Antonio Vivaldi", "Jean-Sébastien Bach"], x: "Chopin a passé une grande partie de sa vie à Paris.", n: 4 },
    { q: "Quelle chanteuse française est célèbre pour La Vie en rose ?", o: ["Édith Piaf", "Céline Dion", "Dalida"], x: "Édith Piaf a aussi chanté Non, je ne regrette rien.", n: 3 },
    { q: "Quel surnom portait Édith Piaf ?", o: ["La Môme", "La Diva", "La Petite Reine"], x: "On l'appelait la Môme Piaf.", d: 3, n: 7 },
    { q: "Quel compositeur français a écrit le Boléro ?", o: ["Maurice Ravel", "Claude Debussy", "Georges Bizet"], x: "Le Boléro répète la même mélodie en montant peu à peu en puissance.", n: 4 },
    { q: "Quel opéra de Georges Bizet raconte l'histoire d'une bohémienne à Séville ?", o: ["Carmen", "La Traviata", "La Flûte enchantée"], x: "Carmen est l'un des opéras les plus joués au monde.", d: 3, n: 5 },
    { q: "Quel compositeur a écrit l'opéra La Flûte enchantée ?", o: ["Mozart", "Verdi", "Wagner"], x: "Mozart l'a composé l'année de sa mort.", d: 3, n: 5 },
    { q: "Quel compositeur russe a écrit la musique du ballet Le Lac des cygnes ?", o: ["Tchaïkovski", "Prokofiev", "Stravinsky"], x: "Tchaïkovski a aussi écrit Casse-Noisette.", n: 4 },
    { q: "Combien de symphonies Beethoven a-t-il composées ?", o: ["Neuf", "Cinq", "Sept"], s: [/ (neuf|9) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (cinq|5) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (sept|7) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/], x: "Neuf. La dernière se termine par l'Ode à la joie, devenue l'hymne de l'Europe.", d: 3, n: 5 },
    { q: "À quelle famille d'instruments appartient la trompette ?", o: ["Les cuivres", "Les cordes", "Les percussions"], x: "Le trombone et le cor sont aussi des cuivres.", n: 3 },
    { q: "Lequel de ces instruments est une percussion ?", o: ["Le tambour", "La flûte", "Le violon"], x: "On frappe le tambour pour le faire sonner.", k: 1, n: 1 },
    { q: "Quel est le plus grand instrument de la famille du violon ?", o: ["La contrebasse", "Le violon", "L'alto"], x: "Le musicien joue de la contrebasse debout, ou assis sur un haut tabouret.", n: 3 },
    { q: "Combien de cordes a un violon ?", o: ["Quatre", "Six", "Cinq"], s: [/ (quatre|4) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (six|6) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (cinq|5) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/], x: "Quatre cordes, frottées avec un archet.", n: 3 },
    { q: "Quel instrument à clavier et à tuyaux trouve-t-on souvent dans les églises ?", o: ["L'orgue", "Le piano", "L'accordéon"], x: "L'air passe dans des tuyaux de toutes les tailles.", k: 1, n: 1 },
    { q: "Quel genre musical est né au début du vingtième siècle, à La Nouvelle-Orléans ?", o: ["Le jazz", "Le rock", "Le reggae"], x: "Louis Armstrong est l'un de ses plus grands musiciens.", n: 3 },
    { q: "De quel pays vient le reggae ?", o: ["La Jamaïque", "Cuba", "Le Brésil"], x: "Bob Marley en est le chanteur le plus célèbre.", n: 3 },
    { q: "De quel pays vient le flamenco ?", o: ["L'Espagne", "Le Portugal", "L'Argentine"], x: "Le flamenco vient d'Andalousie, dans le sud de l'Espagne.", n: 3 },
    { q: "Combien de lignes compte une portée de musique ?", o: ["Cinq", "Quatre", "Sept"], s: [/ (cinq|5) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (quatre|4) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (sept|7) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/], x: "On écrit les notes sur et entre ces cinq lignes.", d: 3, n: 5 },
    { q: "Comment s'appelle l'hymne national de la France ?", o: ["La Marseillaise", "Frère Jacques", "Au clair de la lune"], x: "On la chante lors des grandes cérémonies et avant les matchs.", k: 1, n: 1 },
    { q: "Qui a écrit La Marseillaise ?", o: ["Rouget de Lisle", "Victor Hugo", "Napoléon"], x: "Il l'a écrite à Strasbourg, en mille sept cent quatre-vingt-douze.", d: 3, n: 5 },
    { q: "Quel groupe de Liverpool chantait Yesterday et Let It Be ?", o: ["Les Beatles", "Les Rolling Stones", "Queen"], x: "Les Beatles comptaient quatre musiciens.", n: 3 },
    { q: "Quel chanteur était surnommé le King, le roi du rock ?", o: ["Elvis Presley", "Michael Jackson", "Johnny Hallyday"], x: "Elvis Presley a rendu le rock'n'roll célèbre dans le monde entier.", n: 3 },
    { q: "Quel chanteur était surnommé le roi de la pop ?", o: ["Michael Jackson", "Elvis Presley", "Freddie Mercury"], x: "Son album Thriller est l'un des plus vendus de l'histoire.", n: 3 },
    { q: "Qui a peint La Nuit étoilée ?", o: ["Vincent Van Gogh", "Claude Monet", "Pablo Picasso"], x: "Van Gogh l'a peinte en mille huit cent quatre-vingt-neuf, en Provence.", n: 3 },
    { q: "De quel pays venait Vincent Van Gogh ?", o: ["Des Pays-Bas", "De France", "D'Espagne"], x: "Il a pourtant peint ses tableaux les plus célèbres en France.", d: 3, n: 5 },
    { q: "Quel peintre impressionniste a peint Le Bal du moulin de la Galette ?", o: ["Auguste Renoir", "Claude Monet", "Edgar Degas"], x: "Ce tableau montre une fête joyeuse à Montmartre.", d: 3, n: 6 },
    { q: "Quel peintre a représenté de nombreuses danseuses de ballet ?", o: ["Edgar Degas", "Paul Cézanne", "Henri Matisse"], x: "Degas a aussi sculpté une célèbre petite danseuse.", d: 3, n: 6 },
    { q: "Quel peintre a inventé le cubisme avec Georges Braque ?", o: ["Pablo Picasso", "Claude Monet", "Léonard de Vinci"], x: "Le cubisme montre les objets sous plusieurs angles à la fois.", n: 4 },
    { q: "Quel peintre norvégien a peint Le Cri ?", o: ["Edvard Munch", "Gustav Klimt", "Vincent Van Gogh"], x: "Le Cri est l'un des tableaux les plus célèbres au monde.", d: 3, n: 5 },
    { q: "Quel peintre néerlandais a peint La Jeune Fille à la perle ?", o: ["Johannes Vermeer", "Rembrandt", "Rubens"], x: "Vermeer est célèbre pour sa lumière douce.", d: 3, n: 5 },
    { q: "En plus de peindre, que faisait Léonard de Vinci ?", o: ["Il imaginait des machines", "Il était pharaon", "Il était astronaute"], x: "Il a dessiné des machines volantes, des siècles avant l'avion.", k: 1, n: 2 },
    { q: "Dans quelle ville française Léonard de Vinci a-t-il fini sa vie ?", o: ["Amboise", "Paris", "Lyon"], x: "Il y a vécu ses dernières années, invité par le roi François Premier.", d: 3, n: 6 },
    { q: "Quelle célèbre statue de Michel-Ange représente le jeune berger vainqueur de Goliath ?", o: ["Le David", "Le Penseur", "La Vénus de Milo"], x: "Le David se trouve à Florence et mesure plus de cinq mètres.", n: 4 },
    { q: "Dans quel musée se trouve la Vénus de Milo ?", o: ["Le Louvre", "Le musée d'Orsay", "Le British Museum"], x: "C'est une statue grecque de l'Antiquité.", d: 3, n: 5 },
    { q: "Quel peintre a peint la montagne Sainte-Victoire des dizaines de fois ?", o: ["Paul Cézanne", "Henri Matisse", "Paul Gauguin"], x: "Cette montagne se trouve près d'Aix-en-Provence, la ville de Cézanne.", d: 3, n: 6 },
    { q: "Sur quoi le peintre mélange-t-il ses couleurs ?", o: ["Une palette", "Un archet", "Une truelle"], x: "L'archet sert au violon, la truelle au maçon.", k: 1, n: 1 },
    { q: "Quel peintre français est parti peindre à Tahiti ?", o: ["Paul Gauguin", "Claude Monet", "Edgar Degas"], x: "Ses tableaux de Polynésie sont pleins de couleurs vives.", d: 3, n: 5 },
    { q: "Qui a écrit Le Malade imaginaire et L'Avare ?", o: ["Molière", "Victor Hugo", "Jules Verne"], x: "Molière était aussi comédien.", n: 3 },
    { q: "Quel était le vrai nom de Molière ?", o: ["Jean-Baptiste Poquelin", "Jean de La Fontaine", "François-Marie Arouet"], x: "François-Marie Arouet, c'est le vrai nom de Voltaire.", d: 3, n: 5 },
    { q: "Qui a écrit Le Tour du monde en quatre-vingts jours ?", o: ["Jules Verne", "Alexandre Dumas", "Victor Hugo"], x: "Le héros, Phileas Fogg, fait le pari de faire le tour du monde.", n: 3 },
    { q: "Qui a écrit Les Trois Mousquetaires ?", o: ["Alexandre Dumas", "Jules Verne", "Émile Zola"], x: "Athos, Porthos et Aramis, accompagnés de d'Artagnan.", n: 3 },
    { q: "Avec d'Artagnan, combien sont les héros des Trois Mousquetaires ?", o: ["Quatre", "Trois", "Cinq"], s: [/ (quatre|4) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (trois?|3) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (cinq|5) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/], x: "Athos, Porthos, Aramis et d'Artagnan : quatre !", d: 3, n: 5 },
    { q: "Qui a écrit Germinal, sur la vie des mineurs ?", o: ["Émile Zola", "Victor Hugo", "Guy de Maupassant"], x: "Pour préparer son roman, Zola est allé dans les mines du Nord : il est descendu au fond et a longuement interrogé les mineurs sur leur vie très dure.", d: 3, n: 5 },
    { q: "Qui a écrit Roméo et Juliette ?", o: ["William Shakespeare", "Molière", "Victor Hugo"], x: "Shakespeare, qui a vécu il y a plus de quatre cents ans, est le plus célèbre auteur anglais. Il a aussi écrit Hamlet et Macbeth.", n: 3 },
    { q: "Dans quelle ville se déroule Roméo et Juliette ?", o: ["Vérone", "Venise", "Florence"], x: "Vérone est une ville du nord de l'Italie.", d: 3, n: 5 },
    { q: "Dans Notre-Dame de Paris, comment s'appelle le sonneur de cloches ?", o: ["Quasimodo", "Jean Valjean", "Gavroche"], x: "Jean Valjean et Gavroche sont des personnages des Misérables.", n: 3 },
    { q: "Quel ancien bagnard est le héros des Misérables ?", o: ["Jean Valjean", "Javert", "Quasimodo"], x: "Javert est le policier qui le poursuit.", d: 3, n: 5 },
    { q: "Dans Le Petit Prince, quel animal demande à être apprivoisé ?", o: ["Le renard", "Le serpent", "Le mouton"], x: "C'est le renard qui confie son secret au Petit Prince.", n: 3 },
    { q: "Qui a écrit la fable Le Lièvre et la Tortue ?", o: ["Jean de La Fontaine", "Charles Perrault", "Molière"], x: "Rien ne sert de courir, il faut partir à point.", k: 1, n: 1 },
    { q: "De quel fabuliste grec de l'Antiquité La Fontaine s'est-il souvent inspiré ?", o: ["Ésope", "Homère", "Platon"], x: "Homère a écrit l'Iliade et l'Odyssée, Platon était philosophe.", d: 3, n: 6 },
    { q: "Quel détective habite au deux cent vingt-et-un B, Baker Street, à Londres ?", o: ["Sherlock Holmes", "Hercule Poirot", "Arsène Lupin"], x: "Il a été créé par Arthur Conan Doyle.", n: 3 },
    { q: "Qui a créé Arsène Lupin, le gentleman cambrioleur ?", o: ["Maurice Leblanc", "Agatha Christie", "Georges Simenon"], x: "Agatha Christie a créé Hercule Poirot, et Simenon le commissaire Maigret.", d: 3, n: 5 },
    { q: "Quel jeune reporter part à l'aventure avec son chien Milou ?", o: ["Tintin", "Spirou", "Astérix"], x: "Tintin a été créé par le Belge Hergé.", k: 1, n: 1 },
    { q: "Qui a créé Tintin ?", o: ["Hergé", "René Goscinny", "Albert Uderzo"], x: "Goscinny et Uderzo ont créé Astérix.", n: 3 },
    { q: "Quel petit Gaulois boit de la potion magique pour devenir très fort ?", o: ["Astérix", "Tintin", "Obélix"], x: "Obélix n'en a pas besoin : il est tombé dedans quand il était petit.", k: 1, n: 1 },
    { q: "Quel druide prépare la potion magique dans Astérix ?", o: ["Panoramix", "Abraracourcix", "Assurancetourix"], x: "Abraracourcix est le chef du village, et Assurancetourix le barde.", n: 3 },
    { q: "Qui a écrit Les Fleurs du mal ?", o: ["Charles Baudelaire", "Arthur Rimbaud", "Paul Verlaine"], x: "C'est un célèbre recueil de poèmes du dix-neuvième siècle.", d: 3, n: 5 },
    { q: "Qui a écrit Le Livre de la jungle ?", o: ["Rudyard Kipling", "Jules Verne", "Mark Twain"], x: "Mowgli y est élevé par des loups.", n: 3 },
    { q: "Dans Le Livre de la jungle, comment s'appelle la panthère noire ?", o: ["Bagheera", "Baloo", "Shere Khan"], x: "Baloo est l'ours, et Shere Khan le tigre.", n: 3 },
    { q: "Quel écrivain britannique a écrit Alice au pays des merveilles ?", o: ["Lewis Carroll", "Charles Dickens", "Roald Dahl"], x: "Alice y suit un lapin blanc pressé.", d: 3, n: 5 },
    { q: "Qui a écrit Charlie et la Chocolaterie ?", o: ["Roald Dahl", "Lewis Carroll", "Charles Dickens"], x: "Charlie y visite l'usine de Willy Wonka.", n: 3 },
    { q: "Dans quelle école Harry Potter apprend-il la magie ?", o: ["Poudlard", "Narnia", "Le pays imaginaire"], x: "Poudlard est une école de sorcellerie.", k: 1, n: 1 },
    { q: "Quel acteur jouait Charlot, le vagabond au chapeau melon ?", o: ["Charlie Chaplin", "Buster Keaton", "Louis de Funès"], x: "Charlot est un héros du cinéma muet.", n: 3 },
    { q: "Quel acteur français jouait le gendarme de Saint-Tropez ?", o: ["Louis de Funès", "Jean Gabin", "Bourvil"], x: "Louis de Funès était célèbre pour ses grimaces.", n: 3 },
    { q: "Quel studio a créé Mickey Mouse ?", o: ["Disney", "Pixar", "DreamWorks"], x: "Mickey est apparu en mille neuf cent vingt-huit.", k: 1, n: 1 },
    { q: "Quel a été le premier long métrage entièrement en images de synthèse ?", o: ["Toy Story", "Shrek", "Le Roi lion"], x: "Toy Story est sorti en mille neuf cent quatre-vingt-quinze.", d: 3, n: 5 },
    { q: "Dans Le Roi lion, comment s'appelle le lionceau héros ?", o: ["Simba", "Nala", "Mufasa"], x: "Mufasa est son père, et Nala son amie.", k: 1, n: 1 },
    { q: "Quel poisson est Nemo, dans Le Monde de Nemo ?", o: ["Un poisson-clown", "Un requin", "Un poisson-chirurgien"], x: "Dory, son amie, est un poisson-chirurgien bleu.", k: 1, n: 1 },
    { q: "Quel réalisateur a fait Les Dents de la mer et E.T. ?", o: ["Steven Spielberg", "George Lucas", "James Cameron"], x: "Il a aussi réalisé Jurassic Park.", n: 3 },
    { q: "Dans Star Wars, qui est le père de Luke Skywalker ?", o: ["Dark Vador", "Yoda", "Obi-Wan Kenobi"], x: "C'est l'une des révélations les plus célèbres du cinéma.", n: 2 },
    { q: "Dans quel film des dinosaures sont-ils recréés dans un parc ?", o: ["Jurassic Park", "King Kong", "Godzilla"], x: "Les scientifiques y recréent des dinosaures à partir d'ADN.", k: 1, n: 1 },
    { q: "Dans quel jeu vidéo construit-on un monde avec des cubes ?", o: ["Minecraft", "Tetris", "Pac-Man"], x: "Minecraft est l'un des jeux les plus vendus de l'histoire.", k: 1, n: 1 },
    { q: "Dans Minecraft, quel monstre vert explose quand il s'approche ?", o: ["Le creeper", "Le zombie", "L'enderman"], x: "Il s'approche sans bruit, puis siffle juste avant d'exploser.", n: 3 },
    { q: "Quel Pokémon jaune est la mascotte de la série ?", o: ["Pikachu", "Salamèche", "Bulbizarre"], x: "Pikachu lance des éclairs.", k: 1, n: 1 },
    { q: "De quel type est Pikachu ?", o: ["Électrik", "Feu", "Eau"], x: "Ses joues rouges produisent de l'électricité.", n: 3 },
    { q: "Combien de Pokémon comptait la toute première génération ?", o: ["151", "150", "100"], s: [/ (cent cinquante et un|151) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (cent cinquante|150) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (cent|100) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/], x: "Cent cinquante et un, le dernier étant Mew.", d: 3, n: 6 },
    { q: "Quel Pokémon de feu a une flamme au bout de la queue ?", o: ["Salamèche", "Carapuce", "Pikachu"], x: "Carapuce est une petite tortue de type Eau.", n: 3 },
    { q: "Quelle entreprise japonaise a créé Mario et Zelda ?", o: ["Nintendo", "Sony", "Sega"], x: "Nintendo fabriquait au départ des cartes à jouer.", n: 2 },
    { q: "Quelle entreprise fabrique la console PlayStation ?", o: ["Sony", "Nintendo", "Microsoft"], x: "Microsoft fabrique la Xbox.", n: 2 },
    { q: "Comment s'appelle le frère de Mario, habillé en vert ?", o: ["Luigi", "Wario", "Toad"], x: "Luigi est plus grand que Mario.", k: 1, n: 1 },
    { q: "Quelle princesse Mario doit-il le plus souvent sauver ?", o: ["Peach", "Zelda", "Daisy"], x: "Zelda est la princesse d'une autre série de Nintendo.", n: 2 },
    { q: "Quel hérisson bleu, mascotte de Sega, court très vite ?", o: ["Sonic", "Mario", "Kirby"], x: "Sonic ramasse des anneaux dorés.", k: 1, n: 1 },
    { q: "Dans les jeux The Legend of Zelda, comment s'appelle le héros ?", o: ["Link", "Zelda", "Ganon"], x: "Zelda est la princesse, et Ganon le méchant.", d: 3, n: 5 },
    { q: "Quelle console portable de Nintendo, sortie en mille neuf cent quatre-vingt-neuf, a rendu Tetris célèbre ?", o: ["La Game Boy", "La Switch", "La PSP"], x: "Dans de nombreux pays, elle était vendue avec Tetris.", d: 3, n: 5 },
    { q: "Quel jeu vidéo de mille neuf cent soixante-douze imitait le tennis de table ?", o: ["Pong", "Tetris", "Pac-Man"], x: "Pong est l'un des tout premiers jeux vidéo à succès.", d: 3, n: 5 },
    { q: "Comment s'appelle le petit du pigeon ?", o: ["Le pigeonneau", "Le pigeonnet", "Le pigeonnon"], x: "Le pigeonneau est nourri par ses deux parents avec du lait de jabot, une bouillie qu'ils fabriquent dans leur gorge.", k: 1, n: 1 },
    { q: "Comment s'appelle le petit du tigre ?", o: ["Le tigreau", "Le tigron", "Le tigrillon"], x: "Le tigreau naît aveugle et reste près de sa mère pendant environ deux ans, le temps d'apprendre à chasser.", n: 4 },
    { q: "Comment s'appelle le petit du chameau ?", o: ["Le chamelon", "Le chamelet", "Le chameauton"], x: "Le chamelon tient debout quelques heures après sa naissance, et tète sa mère pendant plus d'un an.", n: 4 },
    { q: "Comment s'appelle le petit du dauphin ?", o: ["Le delphineau", "Le dauphinet", "Le dauphineau"], x: "Le delphineau naît la queue la première, et sa mère le pousse aussitôt vers la surface pour qu'il prenne sa première respiration.", n: 4 },
    { q: "Comment s'appelle le petit de la baleine ?", o: ["Le baleineau", "Le baleinon", "Le baleinet"], x: "Le baleineau de la baleine bleue mesure déjà environ sept mètres à la naissance, et grossit de près de cent kilos par jour en buvant le lait de sa mère.", k: 1, n: 1 },
    { q: "Comment s'appelle le petit de la grenouille ?", o: ["Le têtard", "Le grenouillon", "Le crapaudin"], x: "Le petit de la grenouille est le têtard : il vit dans l'eau avant de devenir grenouille.", k: 1, n: 1 },
    { q: "Comment s'appelle le petit de l'oiseau ?", o: ["L'oisillon", "L'oiselet", "L'oison"], x: "Le petit de l'oiseau s'appelle l'oisillon. L'oison, lui, est le petit de l'oie.", k: 1, n: 1 },
    { q: "Comment s'appelle le petit du canard ?", o: ["Le caneton", "Le canardeau", "Le canardon"], x: "Le caneton sait nager dès sa naissance, et il suit en file la première chose qu'il voit bouger, en général sa mère.", k: 1, n: 1 },
    { q: "Comment s'appelle le petit de l'oie ?", o: ["L'oison", "L'oisillon", "L'oiseton"], x: "L'oison est couvert d'un doux duvet jaune, et il suit sa mère dès sa sortie de l'œuf.", n: 4 },
    { q: "Comment s'appelle le petit de l'aigle ?", o: ["L'aiglon", "L'aiglet", "L'aigleau"], x: "Le petit de l'aigle s'appelle l'aiglon. L'Aiglon, c'était aussi le surnom du fils de Napoléon.", k: 1, n: 1 },
    { q: "Comment s'appelle le petit de la chèvre ?", o: ["Le chevreau", "Le chevrillon", "Le chèvreton"], x: "Le petit de la chèvre s'appelle le chevreau, ou le cabri.", k: 1, n: 1 },
    { q: "Comment s'appelle le petit du mouton ?", o: ["L'agneau", "Le moutonneau", "Le moutonnet"], x: "La maman de l'agneau est la brebis, et son papa le bélier. L'agneau reconnaît la voix de sa mère parmi tout le troupeau.", k: 1, n: 1 },
    { q: "Comment s'appelle le petit du cochon ?", o: ["Le porcelet", "Le cochonnet", "Le porcin"], x: "Le petit du cochon s'appelle le porcelet. Le cochonnet, c'est la petite boule de la pétanque.", k: 1, n: 1 },
    { q: "Comment s'appelle le petit du cerf ?", o: ["Le faon", "Le cerfeau", "Le daguet"], x: "Le petit du cerf et de la biche s'appelle le faon. Le daguet est un jeune cerf qui a déjà ses premiers bois.", n: 3 },
    { q: "Comment s'appelle le petit de l'ours ?", o: ["L'ourson", "L'oursin", "L'oursillon"], x: "Le petit de l'ours s'appelle l'ourson. L'oursin, lui, vit dans la mer.", k: 1, n: 1 },
    { q: "Comment s'appelle le petit de l'éléphant ?", o: ["L'éléphanteau", "L'éléphantin", "L'éléphonneau"], x: "L'éléphanteau pèse environ cent kilos à la naissance. Pour téter sa mère, il relève sa trompe et boit avec la bouche.", k: 1, n: 1 },
    { q: "Comment s'appelle le petit du chat ?", o: ["Le chaton", "Le chatonnet", "Le chatelet"], x: "Le chaton naît les yeux fermés et les oreilles bouchées : il les ouvre au bout d'environ dix jours.", k: 1, n: 1 },
    { q: "Comment s'appelle le petit du chien ?", o: ["Le chiot", "Le chienneau", "Le chiennet"], x: "Le chiot naît sourd et aveugle : il ouvre les yeux vers l'âge de deux semaines.", k: 1, n: 1 },
    { q: "Comment s'appelle le petit du renard ?", o: ["Le renardeau", "Le renardon", "Le renardin"], x: "Les renardeaux naissent au printemps, au fond d'un terrier, et en sortent pour jouer vers l'âge d'un mois.", k: 1, n: 1 },
    { q: "Comment s'appelle le petit de l'âne ?", o: ["L'ânon", "L'ânet", "L'ânesson"], x: "La maman de l'ânon s'appelle l'ânesse. L'ânon tient debout peu après sa naissance et reste plusieurs mois près d'elle.", k: 1, n: 1 },
    { q: "Comment s'appelle le petit du sanglier ?", o: ["Le marcassin", "Le sanglon", "Le pourceau"], x: "Le petit du sanglier s'appelle le marcassin : il porte des rayures sur le dos.", n: 3 },
    { q: "Comment s'appelle le petit de la souris ?", o: ["Le souriceau", "Le sourinet", "Le souriton"], x: "Une souris peut avoir une dizaine de souriceaux à la fois, et plusieurs portées par an.", n: 3 },
    { q: "Comment s'appelle le petit de la girafe ?", o: ["Le girafon", "Le girafet", "Le giraflon"], x: "Le girafon, ou girafeau, naît en tombant d'environ deux mètres, car sa mère accouche debout. Une heure plus tard, il tient déjà sur ses pattes.", n: 4 },
    { q: "Comment s'appelle le petit du phoque ?", o: ["Le blanchon", "Le phoquet", "Le phoqueau"], x: "Le blanchon est le petit du phoque, tout blanc à la naissance.", n: 4 },
    { q: "Comment s'appelle le petit du rat ?", o: ["Le raton", "Le ratel", "Le ratin"], x: "Le petit du rat s'appelle le raton. À ne pas confondre avec le raton laveur, un animal d'Amérique qui n'est pas un rat.", n: 4 },
    { q: "Comment s'appelle le petit du papillon ?", o: ["La chenille", "La larvette", "La nymphette"], x: "Avant d'être papillon, il est chenille, puis chrysalide.", k: 1, n: 1 },
    { q: "Comment naissent les bébés requins ?", o: ["Selon l'espèce, en sortant d'un œuf ou directement vivants", "Toujours dans un nid de sable", "Toujours sous forme de têtard"], x: "Certains requins pondent des œufs, d'autres mettent au monde des petits déjà formés, capables de nager tout de suite.", d: 3, n: 6 },
    { q: "Comment s'appelle le bébé kangourou ?", o: ["Le joey", "Le kangourin", "Le marsupiot"], x: "En Australie, on appelle le petit du kangourou un joey. Il grandit dans la poche de sa mère.", n: 4 },
    { q: "Que boit le bébé baleine ?", o: ["Le lait de sa mère", "De l'eau de mer", "Du plancton liquide"], x: "La baleine est un mammifère : elle allaite son petit, même sous l'eau.", k: 1, n: 1 },
    { q: "Quelle religion le prophète Mohammed a-t-il transmise ?", o: ["L'islam", "Le bouddhisme", "L'hindouisme"], x: "Selon la tradition musulmane, Mohammed a reçu le Coran et l'a transmis aux hommes. Les musulmans le considèrent comme le dernier des prophètes.", k: 1, n: 2 },
    { q: "Selon l'islam, à qui s'adresse le message du prophète Mohammed ?", o: ["Pour toute l'humanité", "Seulement pour les Arabes", "Seulement pour les juifs"], x: "Selon l'islam, son message s'adresse à toute l'humanité, et non à un seul peuple. Le Coran le présente comme une miséricorde pour les mondes.", n: 4 },
    { q: "Quelle est la religion qui compte le plus de fidèles dans le monde ?", o: ["Le christianisme", "L'islam", "L'hindouisme"], x: "Le christianisme rassemble plus de deux milliards de fidèles. L'islam arrive en deuxième position, avec près de deux milliards de croyants.", n: 3 },
    { q: "Quelle est la deuxième religion la plus pratiquée au monde ?", o: ["L'islam", "Le bouddhisme", "Le judaïsme"], x: "Après le christianisme, c'est l'islam qui compte le plus de fidèles : près de deux milliards. L'hindouisme arrive en troisième position.", n: 3 },
    { q: "Comment s'appelle le livre saint de l'islam ?", o: ["Le Coran", "La Torah", "Les Védas"], x: "Le Coran est écrit en arabe. Il est divisé en cent quatorze chapitres, appelés sourates.", k: 1, n: 2 },
    { q: "Comment s'appelle le livre saint des chrétiens ?", o: ["La Bible", "Le Coran", "Le Talmud"], x: "La Bible chrétienne réunit l'Ancien Testament et le Nouveau Testament, qui raconte la vie de Jésus.", k: 1, n: 2 },
    { q: "Quel texte forme le cœur de la religion juive ?", o: ["La Torah", "Le Coran", "Les Évangiles"], x: "La Torah regroupe les cinq premiers livres de la Bible hébraïque. Le mot veut dire enseignement, ou loi.", n: 3 },
    { q: "Dans quelle langue le Coran a-t-il été révélé, selon la tradition musulmane ?", o: ["En arabe", "En hébreu", "En latin"], x: "Le Coran est récité en arabe dans le monde entier, même par des musulmans qui ne parlent pas cette langue au quotidien.", k: 1, n: 2 },
    { q: "Dans quelle langue la Torah a-t-elle été écrite ?", o: ["En hébreu", "En arabe", "En latin"], x: "La Torah est écrite en hébreu. Le Nouveau Testament chrétien, lui, a été écrit en grec.", n: 4 },
    { q: "Où les musulmans prient-ils ensemble ?", o: ["À la mosquée", "À la synagogue", "Au temple bouddhiste"], x: "La mosquée est le lieu de prière des musulmans. Depuis le minaret, le muezzin appelle à la prière.", k: 1, n: 1 },
    { q: "Comment s'appelle le lieu de prière des juifs ?", o: ["La synagogue", "La mosquée", "La pagode"], x: "Dans la synagogue, on lit la Torah. Le rabbin y guide souvent la communauté.", k: 1, n: 1 },
    { q: "Comment s'appelle le lieu de prière des chrétiens ?", o: ["L'église", "La mosquée", "La synagogue"], x: "Une cathédrale est une église particulière : c'est celle où siège un évêque.", k: 1, n: 1 },
    { q: "Vers quelle ville les musulmans se tournent-ils pour prier ?", o: ["La Mecque", "Médine", "Le Caire"], x: "Les musulmans prient tournés vers la Kaaba, à La Mecque. Cette direction s'appelle la qibla.", k: 1, n: 2 },
    { q: "Dans quelle ville le prophète Mohammed est-il né, selon la tradition ?", o: ["La Mecque", "Médine", "Bagdad"], x: "Mohammed est né à La Mecque, vers l'an cinq cent soixante-dix. Il est mort à Médine, une autre ville sainte de l'islam.", n: 4 },
    { q: "Comment s'appelle le mois de jeûne des musulmans ?", o: ["Le ramadan", "Le carême", "Le shabbat"], x: "Pendant le ramadan, les musulmans ne mangent pas et ne boivent pas du lever au coucher du soleil. Les jeunes enfants et les malades n'ont pas à jeûner.", k: 1, n: 2 },
    { q: "Quelle fête marque la fin du ramadan ?", o: ["L'Aïd el-Fitr", "Hanoukka", "Diwali"], x: "L'Aïd el-Fitr, la fête de la rupture du jeûne, est un moment de partage : on prie, on rend visite à sa famille et on donne aux plus pauvres.", k: 1, n: 2 },
    { q: "Quelle fête musulmane rappelle le sacrifice d'Abraham ?", o: ["L'Aïd el-Kébir", "L'Aïd el-Fitr", "Le Mawlid"], x: "Selon la tradition, Dieu a remplacé le fils d'Abraham par un bélier. C'est pourquoi beaucoup de familles sacrifient un mouton ce jour-là. On l'appelle aussi l'Aïd al-Adha.", n: 4 },
    { q: "Pourquoi le ramadan ne tombe-t-il pas toujours à la même saison ?", o: ["Le calendrier musulman suit la Lune", "Il est tiré au sort", "Il dépend de la météo"], x: "L'année lunaire compte environ onze jours de moins que l'année solaire. Le ramadan arrive donc environ onze jours plus tôt chaque année.", d: 3, n: 6 },
    { q: "Combien l'islam compte-t-il de piliers ?", o: ["Cinq", "Trois", "Dix"], s: [/ (cinq|5) /, / (trois|3) /, / (dix|10) /], x: "Les cinq piliers sont : la profession de foi, la prière, l'aumône, le jeûne du ramadan et le pèlerinage à La Mecque.", n: 4 },
    { q: "Comment s'appelle le grand pèlerinage à La Mecque ?", o: ["Le hajj", "Le ramadan", "L'hégire"], x: "Tout musulman qui en a la santé et les moyens doit le faire au moins une fois dans sa vie. C'est l'un des cinq piliers de l'islam.", n: 3 },
    { q: "Combien de fois par jour un musulman pratiquant prie-t-il ?", o: ["Cinq fois", "Une fois", "Douze fois"], s: [/ (cinq|5) /, / (une?|1) /, / (douze|12) /], x: "Les cinq prières se répartissent entre l'aube et la nuit. Le vendredi midi, la grande prière se fait de préférence à la mosquée.", k: 1, n: 2 },
    { q: "Comment s'appelle le départ de Mohammed de La Mecque vers Médine ?", o: ["L'hégire", "Le hajj", "L'Aïd"], x: "L'hégire a eu lieu en six cent vingt-deux. Elle marque le début du calendrier musulman.", d: 3, n: 6 },
    { q: "Quel ange a transmis le Coran à Mohammed, selon la tradition musulmane ?", o: ["L'ange Gabriel", "L'ange Michel", "L'ange Raphaël"], x: "En arabe, on l'appelle Jibril. Gabriel apparaît aussi dans la Bible : selon les Évangiles, c'est lui qui annonce à Marie la naissance de Jésus.", d: 3, n: 5 },
    { q: "Quel bâtiment en forme de cube se trouve au centre de la grande mosquée de La Mecque ?", o: ["La Kaaba", "Le Dôme du Rocher", "Le minaret"], x: "La Kaaba est recouverte d'un grand drap noir brodé d'or. Selon la tradition musulmane, elle a été bâtie par Abraham et son fils Ismaël.", n: 4 },
    { q: "Quel pays compte le plus de musulmans au monde ?", o: ["L'Indonésie", "L'Arabie saoudite", "L'Égypte"], x: "On pense souvent aux pays arabes, mais c'est l'Indonésie, en Asie, qui compte le plus de musulmans.", d: 3, n: 5 },
    { q: "Qui est considéré comme le père commun du judaïsme, du christianisme et de l'islam ?", o: ["Abraham", "Moïse", "Noé"], x: "C'est pourquoi on les appelle les religions abrahamiques. Les musulmans le nomment Ibrahim.", n: 4 },
    { q: "Comment Moïse s'appelle-t-il dans le Coran ?", o: ["Moussa", "Issa", "Ibrahim"], x: "Moussa est le prophète le plus souvent cité par son nom dans le Coran. Issa, c'est Jésus, et Ibrahim, Abraham.", n: 4 },
    { q: "Comment Jésus s'appelle-t-il dans le Coran ?", o: ["Issa", "Moussa", "Daoud"], x: "Pour les musulmans, Issa est un grand prophète, né de Maryam, la Vierge Marie. Pour les chrétiens, Jésus est le fils de Dieu.", n: 4 },
    { q: "Selon la Bible, sur quelle montagne Moïse a-t-il reçu les Dix Commandements ?", o: ["Le mont Sinaï", "Le mont Olympe", "Le mont Everest"], x: "Les commandements étaient gravés sur deux tables de pierre, qu'on appelle les Tables de la Loi.", n: 3 },
    { q: "Selon la Bible, combien de commandements Moïse a-t-il reçus ?", o: ["Dix", "Sept", "Douze"], s: [/ (dix|10) /, / (sept|7) /, / (douze|12) /], x: "Parmi eux : ne pas tuer, ne pas voler, honorer son père et sa mère.", k: 1, n: 2 },
    { q: "Selon la Bible, quel peuple Moïse a-t-il fait sortir d'Égypte ?", o: ["Les Hébreux", "Les Romains", "Les Vikings"], x: "Ce récit s'appelle l'Exode. La fête juive de Pessah le rappelle chaque printemps.", k: 1, n: 2 },
    { q: "Quelle fête juive rappelle la sortie d'Égypte ?", o: ["Pessah", "Hanoukka", "Kippour"], x: "Pendant Pessah, on mange du pain sans levain, la matsa. Selon le récit, les Hébreux, partis en hâte, n'avaient pas eu le temps de laisser lever leur pain.", n: 4 },
    { q: "Quelle fête juive, appelée fête des Lumières, dure huit jours ?", o: ["Hanoukka", "Pessah", "Pourim"], x: "Chaque soir, on allume une bougie de plus sur un chandelier à neuf branches, la hanoukia. Selon la tradition, une petite fiole d'huile a brûlé huit jours au lieu d'un seul.", k: 1, n: 2 },
    { q: "Quel jour de repos les juifs pratiquants observent-ils chaque semaine ?", o: ["Le shabbat, du vendredi soir au samedi soir", "Le dimanche matin", "Le mercredi après-midi"], x: "Pendant le shabbat, on ne travaille pas : c'est un temps pour la famille, la prière et le repos.", n: 3 },
    { q: "Quel jour, le plus solennel de l'année juive, est consacré au jeûne et au pardon ?", o: ["Yom Kippour", "Roch Hachana", "Pourim"], x: "Yom Kippour veut dire le jour du Grand Pardon. Roch Hachana, dix jours avant, est le Nouvel An juif.", d: 3, n: 5 },
    { q: "Comment s'appelle le mur de Jérusalem où beaucoup de juifs viennent prier ?", o: ["Le mur des Lamentations", "La Grande Muraille", "Le mur de Berlin"], x: "On l'appelle aussi le mur occidental. C'est un reste du mur qui entourait le Temple de Jérusalem, détruit par les Romains.", n: 4 },
    { q: "Quelle ville est sacrée à la fois pour les juifs, les chrétiens et les musulmans ?", o: ["Jérusalem", "Rome", "Le Caire"], x: "On y trouve le mur des Lamentations, l'église du Saint-Sépulcre et la mosquée al-Aqsa, près du Dôme du Rocher.", k: 1, n: 2 },
    { q: "Quelle étoile à six branches est un symbole du judaïsme ?", o: ["L'étoile de David", "L'étoile du berger", "L'étoile polaire"], x: "Elle figure aussi sur le drapeau d'Israël. L'étoile du berger, elle, n'est pas une étoile : c'est la planète Vénus.", n: 3 },
    { q: "Quelle fête chrétienne célèbre la naissance de Jésus ?", o: ["Noël", "Pâques", "La Pentecôte"], x: "Les chrétiens fêtent Noël le vingt-cinq décembre. Pâques, au printemps, célèbre la résurrection de Jésus.", k: 1, n: 1 },
    { q: "Que célèbrent les chrétiens à Pâques ?", o: ["La résurrection de Jésus", "La naissance de Jésus", "Le baptême de Jésus"], x: "Selon la foi chrétienne, Jésus, mort sur la croix, est revenu à la vie le troisième jour. C'est la fête la plus importante du christianisme.", k: 1, n: 1 },
    { q: "Selon les Évangiles, dans quelle ville Jésus est-il né ?", o: ["Bethléem", "Rome", "Athènes"], x: "Jésus a ensuite grandi à Nazareth, en Galilée. C'est pourquoi on l'appelle aussi Jésus de Nazareth.", k: 1, n: 2 },
    { q: "Selon les Évangiles, combien d'apôtres accompagnaient Jésus ?", o: ["Douze", "Sept", "Quarante"], s: [/ (douze|12) /, / (sept|7) /, / (quarante|40) /], x: "Parmi les douze apôtres, on trouve Pierre, Jean, Jacques et Matthieu.", k: 1, n: 2 },
    { q: "Combien d'Évangiles le Nouveau Testament contient-il ?", o: ["Quatre", "Deux", "Dix"], s: [/ (quatre|4) /, / (deux|2) /, / (dix|10) /], x: "Ce sont les Évangiles selon Matthieu, Marc, Luc et Jean. Ils racontent la vie et l'enseignement de Jésus.", n: 3 },
    { q: "Dans quelle ville se trouve le Vatican, où vit le pape ?", o: ["Rome", "Paris", "Jérusalem"], x: "Le pape est le chef de l'Église catholique. Le Vatican, au cœur de Rome, est un tout petit État indépendant.", k: 1, n: 1 },
    { q: "Selon la tradition catholique, quel apôtre a été le premier pape ?", o: ["Saint Pierre", "Saint Paul", "Saint Jean"], x: "La grande basilique du Vatican porte son nom : la basilique Saint-Pierre. Selon la tradition, elle est bâtie sur son tombeau.", n: 4 },
    { q: "Comment le monde apprend-il qu'un nouveau pape a été élu ?", o: ["Par une fumée blanche", "Par une fumée noire", "Par un feu d'artifice"], x: "Les cardinaux votent en secret dans la chapelle Sixtine. Une fumée noire veut dire : pas encore de pape. Une fumée blanche : nous avons un pape !", k: 1, n: 2 },
    { q: "Quel moine allemand a lancé la Réforme protestante, au seizième siècle ?", o: ["Martin Luther", "Jean Calvin", "François d'Assise"], x: "En mille cinq cent dix-sept, Luther a critiqué certaines pratiques de l'Église. Le protestantisme est né de ce mouvement, et le Français Jean Calvin en a été un autre grand réformateur.", d: 3, n: 5 },
    { q: "Quelles sont les trois grandes branches du christianisme ?", o: ["Catholiques, protestants et orthodoxes", "Sunnites, chiites et soufis", "Hindous, sikhs et jaïns"], x: "Les orthodoxes sont nombreux en Grèce, en Russie et en Europe de l'Est. Les sunnites et les chiites, eux, sont les deux grandes branches de l'islam.", n: 4 },
    { q: "Pourquoi certains chrétiens orthodoxes fêtent-ils Noël en janvier ?", o: ["Ils suivent un ancien calendrier", "Ils oublient la date", "Noël dure tout l'hiver"], x: "Plusieurs Églises orthodoxes suivent encore le calendrier julien, en retard de treize jours. Leur vingt-cinq décembre tombe donc le sept janvier.", d: 3, n: 6 },
    { q: "Que veulent dire le mot shalom en hébreu, et le mot salam en arabe ?", o: ["Paix", "Merci", "Au revoir"], x: "Ces deux mots se ressemblent, car l'hébreu et l'arabe sont deux langues sœurs, de la famille des langues sémitiques.", k: 1, n: 2 },
    { q: "Que veut dire l'expression inch'Allah ?", o: ["Si Dieu le veut", "Bonjour", "Bon appétit"], x: "Cette expression arabe s'emploie quand on parle de l'avenir, par exemple : à demain, inch'Allah.", k: 1, n: 2 },
    { q: "Dans quel pays vivent la plupart des hindous ?", o: ["En Inde", "Au Japon", "Au Brésil"], x: "L'hindouisme est l'une des plus anciennes religions du monde. Le Népal est aussi un pays majoritairement hindou.", k: 1, n: 1 },
    { q: "Quel dieu hindou a une tête d'éléphant ?", o: ["Ganesh", "Shiva", "Vishnou"], x: "Pour les hindous, Ganesh est le dieu qui écarte les obstacles. On le prie souvent avant de commencer quelque chose de nouveau.", k: 1, n: 2 },
    { q: "Quelle fête hindoue est appelée la fête des Lumières ?", o: ["Diwali", "Holi", "Noël"], x: "Pour Diwali, on allume partout de petites lampes à huile et des bougies, et on tire des feux d'artifice.", k: 1, n: 2 },
    { q: "Pendant quelle fête hindoue se lance-t-on des poudres de toutes les couleurs ?", o: ["Holi", "Diwali", "Hanoukka"], x: "Holi, la fête des couleurs, célèbre l'arrivée du printemps et la victoire du bien sur le mal.", k: 1, n: 2 },
    { q: "Dans quel fleuve sacré les hindous se baignent-ils à Bénarès ?", o: ["Le Gange", "Le Nil", "Le Mékong"], x: "Bénarès, aussi appelée Varanasi, est l'une des villes les plus sacrées de l'hindouisme. Les pèlerins viennent s'y purifier dans le Gange.", n: 4 },
    { q: "Quels sont les trois grands dieux de l'hindouisme ?", o: ["Brahma, Vishnou et Shiva", "Zeus, Héra et Athéna", "Odin, Thor et Loki"], x: "Selon l'hindouisme, Brahma crée le monde, Vishnou le protège, et Shiva le détruit pour qu'il puisse renaître. On appelle cette trinité la Trimurti.", n: 4 },
    { q: "Quel animal est sacré pour les hindous ?", o: ["La vache", "Le cochon", "Le chat"], x: "En Inde, les vaches circulent librement dans de nombreuses rues. Beaucoup d'hindous ne mangent pas de bœuf.", k: 1, n: 2 },
    { q: "Comment s'appellent les très anciens textes sacrés de l'hindouisme ?", o: ["Les Védas", "Les Évangiles", "Les Eddas"], x: "Les Védas ont été transmis oralement pendant des siècles, avant d'être écrits en sanskrit. Les Eddas, elles, racontent les mythes nordiques.", d: 3, n: 7 },
    { q: "Qui a fondé le bouddhisme ?", o: ["Siddhartha Gautama, le Bouddha", "Confucius", "Mohammed"], x: "Ce prince a renoncé à sa vie de palais pour chercher comment libérer les êtres de la souffrance. Confucius, lui, était un sage chinois.", n: 3 },
    { q: "Selon la tradition, sous quel arbre le Bouddha a-t-il atteint l'Éveil ?", o: ["Un figuier", "Un chêne", "Un sapin"], x: "Il méditait sous un figuier, à Bodh-Gaya, en Inde. On l'appelle l'arbre de la Bodhi, l'arbre de l'Éveil.", d: 3, n: 5 },
    { q: "Que veut dire le mot Bouddha ?", o: ["L'Éveillé", "Le Roi", "Le Guerrier"], x: "Le Bouddha a enseigné qu'on peut se libérer de la souffrance par la sagesse, la bonté et la méditation.", n: 3 },
    { q: "Dans quel pays le bouddhisme est-il né ?", o: ["En Inde", "Au Japon", "En Chine"], x: "Le bouddhisme est né dans le nord de l'Inde, il y a environ deux mille cinq cents ans. Il s'est ensuite répandu en Chine, au Japon, en Thaïlande et au Tibet.", d: 3, n: 5 },
    { q: "Quelle pratique, centrale dans le bouddhisme, consiste à calmer et observer son esprit ?", o: ["La méditation", "La danse", "La chasse"], x: "Les moines bouddhistes méditent souvent assis en tailleur, dans le silence.", k: 1, n: 2 },
    { q: "De quelle couleur sont souvent les robes des moines bouddhistes en Thaïlande ?", o: ["Orange safran", "Noire", "Verte"], x: "Les robes couleur safran sont traditionnelles en Asie du Sud-Est. Au Tibet, les moines portent plutôt du rouge foncé.", k: 1, n: 2 },
    { q: "Quel est le titre du chef spirituel du bouddhisme tibétain ?", o: ["Le dalaï-lama", "Le pape", "Le grand rabbin"], x: "Selon la tradition tibétaine, chaque dalaï-lama est la réincarnation du précédent.", n: 3 },
    { q: "Quel temple doré est le lieu le plus sacré des sikhs ?", o: ["Le Temple d'or d'Amritsar", "Le Taj Mahal", "Angkor Vat"], x: "Le sikhisme est né en Inde, au quinzième siècle, avec le gourou Nanak. Le Temple d'or nourrit gratuitement des milliers de visiteurs chaque jour.", d: 3, n: 7 },
    { q: "Selon la Bible et le Coran, qui a construit une arche pour sauver les animaux du déluge ?", o: ["Noé", "Moïse", "Abraham"], x: "Noé, appelé Nouh dans le Coran, y aurait fait monter un couple de chaque espèce animale.", k: 1, n: 2 },
    { q: "Quel monument indien de marbre blanc a été construit par un empereur pour son épouse ?", o: ["Le Taj Mahal", "Le Temple d'or", "La Cité interdite"], x: "L'empereur moghol Shah Jahan l'a fait bâtir au dix-septième siècle, en mémoire de son épouse Mumtaz Mahal. C'est un chef-d'œuvre de l'art musulman.", n: 3 },
    { q: "Quel grand monument d'Istanbul a été une église, puis une mosquée, puis un musée, avant de redevenir une mosquée ?", o: ["Sainte-Sophie", "Le Colisée", "Notre-Dame"], x: "Sainte-Sophie a été construite au sixième siècle comme basilique chrétienne. Elle est devenue une mosquée en mille quatre cent cinquante-trois, un musée au vingtième siècle, puis de nouveau une mosquée en deux mille vingt.", d: 3, n: 6 },
    { q: "Quel temple du Cambodge est le plus grand monument religieux du monde ?", o: ["Angkor Vat", "Le Parthénon", "La Kaaba"], x: "Angkor Vat a d'abord été un temple hindou dédié à Vishnou, avant de devenir un lieu bouddhiste.", d: 3, n: 5 },
    { q: "Quelle ville du sud de la France attire des millions de pèlerins catholiques chaque année ?", o: ["Lourdes", "Nice", "Toulouse"], x: "Selon la tradition catholique, la Vierge Marie y est apparue à une jeune fille, Bernadette Soubirous, en mille huit cent cinquante-huit.", n: 3 },
    { q: "Vers quelle ville d'Espagne marchent les pèlerins du célèbre chemin de Saint-Jacques ?", o: ["Saint-Jacques-de-Compostelle", "Madrid", "Barcelone"], x: "Depuis le Moyen Âge, des pèlerins marchent parfois des semaines pour la rejoindre. Leur symbole est la coquille Saint-Jacques.", d: 3, n: 5 },
    { q: "Que veut dire le mot hébreu amen, prononcé à la fin des prières ?", o: ["Ainsi soit-il", "Bonjour", "Merci beaucoup"], x: "Amen vient de l'hébreu. On le dit dans le judaïsme et le christianisme, et aussi dans l'islam, sous la forme amine.", n: 3 },
    { q: "Quel tableau de Léonard de Vinci montre le dernier repas de Jésus avec ses apôtres ?", o: ["La Cène", "La Joconde", "Le Radeau de la Méduse"], x: "La Cène est peinte sur un mur d'un couvent de Milan. Le Radeau de la Méduse, lui, est de Géricault.", d: 3, n: 5 },
    { q: "Qui est Maryam dans le Coran ?", o: ["Marie, la mère de Jésus", "La femme d'Abraham", "La fille de Mohammed"], x: "C'est la seule femme appelée par son nom dans le Coran, et une sourate entière porte son nom.", d: 3, n: 5 },
    { q: "Qu'est-ce que le carême, chez les chrétiens ?", o: ["Une période de quarante jours avant Pâques", "Une fête de fin d'année", "Un repas de mariage"], x: "Pendant le carême, beaucoup de chrétiens font des efforts de partage et de privation. Il commence le mercredi des Cendres.", n: 4 },
    { q: "Comment s'appelle la période de quatre semaines qui prépare Noël ?", o: ["L'Avent", "Le carême", "Le ramadan"], x: "Le calendrier de l'Avent, avec ses petites fenêtres à ouvrir chaque jour, vient de cette tradition.", k: 1, n: 2 },
    { q: "Selon l'islam, qui est le dernier des prophètes ?", o: ["Mohammed", "Moïse", "Abraham"], x: "Les musulmans l'appellent le sceau des prophètes. Ils reconnaissent aussi Abraham, Moïse et Jésus comme de grands prophètes.", n: 4 },
    { q: "Que signifie le mot islam, en arabe ?", o: ["La soumission à Dieu", "La lumière", "Le voyage"], x: "Islam veut dire soumission, ou abandon confiant, à Dieu. Le mot vient de la même racine que salam, la paix.", n: 4 },
    { q: "Comment appelle-t-on le fait de croire en un seul Dieu ?", o: ["Le monothéisme", "Le polythéisme", "L'athéisme"], x: "Le judaïsme, le christianisme et l'islam sont monothéistes. Les Grecs anciens, eux, honoraient de nombreux dieux : c'était du polythéisme.", n: 3 },
    { q: "Comment s'appelle la cérémonie juive qui marque la majorité religieuse d'un garçon, à treize ans ?", o: ["La bar-mitsva", "Le baptême", "La communion"], x: "Pour les filles, c'est la bat-mitsva, souvent à douze ans.", n: 4 },
    { q: "Comment s'appelle la cérémonie qui fait entrer une personne dans l'Église chrétienne ?", o: ["Le baptême", "La bar-mitsva", "Le hajj"], x: "Au baptême, on verse de l'eau sur la tête, ou on plonge la personne dans l'eau. Selon les Évangiles, Jésus a été baptisé par Jean-Baptiste dans le Jourdain.", k: 1, n: 2 },
    { q: "Selon la Bible et le Coran, quel jeune homme a vaincu le géant Goliath ?", o: ["David", "Salomon", "Moïse"], x: "David, appelé Daoud dans le Coran, est devenu roi. Son fils Salomon est réputé pour sa grande sagesse.", k: 1, n: 2 },
    { q: "Selon la Bible et le Coran, quel prophète a été avalé par un grand poisson ?", o: ["Jonas", "Noé", "Élie"], x: "Jonas, appelé Younous dans le Coran, est resté dans le ventre du poisson avant d'être rejeté sur le rivage.", n: 4 },
    { q: "Selon la tradition, quels sont les deux fils d'Abraham ?", o: ["Isaac et Ismaël", "Caïn et Abel", "Romulus et Rémus"], x: "La tradition juive voit en Isaac l'ancêtre du peuple d'Israël. La tradition musulmane voit en Ismaël un ancêtre des Arabes.", n: 4 },
    { q: "Comment s'appelle le guide religieux d'une communauté juive ?", o: ["Le rabbin", "L'imam", "Le moine"], x: "Le rabbin enseigne la Torah. L'imam dirige la prière à la mosquée, et le prêtre célèbre la messe à l'église.", k: 1, n: 2 },
    { q: "Qui dirige la prière à la mosquée ?", o: ["L'imam", "Le rabbin", "Le pape"], x: "Imam veut dire celui qui se tient devant : il se place devant les fidèles pour guider la prière.", k: 1, n: 2 },
    { q: "Qui est l'épouse de Zeus, reine des dieux grecs ?", o: ["Héra", "Athéna", "Aphrodite"], x: "Héra est la déesse du mariage. Les Romains l'appelaient Junon. Son animal est le paon.", k: 1, n: 2 },
    { q: "De quoi Athéna est-elle la déesse ?", o: ["De la sagesse et de la stratégie guerrière", "De la mer", "Du vin et de la fête"], x: "Athéna protège aussi les artisans. Son animal est la chouette, symbole de sagesse.", k: 1, n: 2 },
    { q: "Selon la mythologie grecque, comment Athéna est-elle née ?", o: ["Tout armée, de la tête de Zeus", "D'un œuf de cygne", "De l'écume de la mer"], x: "Zeus avait un terrible mal de tête. On lui a ouvert le crâne, et Athéna en est sortie adulte, casquée et armée.", n: 4 },
    { q: "Quel cadeau d'Athéna a convaincu les habitants d'Athènes de la choisir comme protectrice ?", o: ["Un olivier", "Une source d'eau salée", "Un cheval de bronze"], x: "Poséidon avait frappé un rocher de son trident pour faire jaillir une source, mais son eau était salée. L'olivier d'Athéna, qui donne olives, huile et bois, l'a emporté.", n: 4 },
    { q: "Quel lien de parenté unit Poséidon et Athéna ?", o: ["Poséidon est son oncle", "Poséidon est son frère", "Poséidon est son père"], x: "On croit souvent qu'ils sont frère et sœur, mais Poséidon est le frère de Zeus. Il est donc l'oncle d'Athéna, qui est la fille de Zeus.", d: 3, n: 7 },
    { q: "Quelle ville grecque porte le nom de la déesse Athéna ?", o: ["Athènes", "Sparte", "Delphes"], x: "Sur l'Acropole d'Athènes, le Parthénon était le temple d'Athéna.", k: 1, n: 2 },
    { q: "Quel dieu grec règne sur le monde des morts ?", o: ["Hadès", "Apollon", "Hermès"], x: "Hadès est le frère de Zeus et de Poséidon. Les Romains l'appelaient Pluton.", k: 1, n: 1 },
    { q: "Quel chien à trois têtes garde l'entrée des Enfers ?", o: ["Cerbère", "Pégase", "Le Minotaure"], x: "Cerbère laisse entrer les morts, mais il empêche quiconque d'en sortir.", k: 1, n: 2 },
    { q: "Sur quelle montagne vivaient les dieux grecs ?", o: ["Le mont Olympe", "Le mont Blanc", "Le Vésuve"], x: "L'Olympe est la plus haute montagne de Grèce. On appelle ses dieux les Olympiens.", k: 1, n: 2 },
    { q: "Quel dieu grec est le dieu de la musique, de la lumière et des arts ?", o: ["Apollon", "Arès", "Hadès"], x: "Apollon joue de la lyre. Son sanctuaire le plus célèbre se trouve à Delphes, où l'on venait consulter l'oracle.", k: 1, n: 2 },
    { q: "Qui est la sœur jumelle d'Apollon, déesse de la chasse ?", o: ["Artémis", "Athéna", "Héra"], x: "Artémis chasse avec un arc et des flèches. Les Romains l'appelaient Diane.", k: 1, n: 2 },
    { q: "Quel est le dieu grec de la guerre ?", o: ["Arès", "Apollon", "Hermès"], x: "Arès représente la violence des combats, alors qu'Athéna incarne la stratégie. Les Romains l'appelaient Mars, comme la planète rouge.", k: 1, n: 2 },
    { q: "Quelle déesse grecque de l'amour et de la beauté est née de l'écume de la mer ?", o: ["Aphrodite", "Athéna", "Déméter"], x: "Les Romains l'appelaient Vénus. Le peintre Botticelli l'a représentée sortant de la mer, debout sur un coquillage.", n: 3 },
    { q: "Quel dieu messager porte des sandales ailées ?", o: ["Hermès", "Hadès", "Héphaïstos"], x: "Hermès est le plus rapide des dieux. Les Romains l'appelaient Mercure, comme la planète la plus rapide autour du Soleil.", k: 1, n: 2 },
    { q: "Quel dieu grec forgeron fabrique les armes des dieux ?", o: ["Héphaïstos", "Hermès", "Dionysos"], x: "Il travaille le métal dans sa forge, au cœur des volcans. Les Romains l'appelaient Vulcain, d'où vient le mot volcan.", n: 3 },
    { q: "Quel titan a volé le feu aux dieux pour l'offrir aux hommes ?", o: ["Prométhée", "Atlas", "Cronos"], x: "Pour le punir, Zeus l'a fait enchaîner à un rocher. Chaque jour, un aigle venait lui dévorer le foie, qui repoussait pendant la nuit.", k: 1, n: 2 },
    { q: "Selon le mythe, qu'est-il resté au fond de la jarre de Pandore ?", o: ["L'espérance", "La colère", "Un trésor"], x: "En ouvrant la jarre, Pandore a laissé s'échapper tous les malheurs du monde. Seule l'espérance est restée. On parle souvent de boîte, mais dans le mythe grec, c'était une jarre.", d: 3, n: 6 },
    { q: "Quel monstre de la mythologie grecque avait des serpents à la place des cheveux ?", o: ["Méduse", "Le Minotaure", "Le Cyclope"], x: "Son regard changeait en pierre tous ceux qui la regardaient.", k: 1, n: 2 },
    { q: "Quel héros grec a coupé la tête de Méduse ?", o: ["Persée", "Achille", "Ulysse"], x: "Persée l'a regardée dans le reflet de son bouclier pour ne pas être changé en pierre. Selon le mythe, le cheval ailé Pégase est né du sang de Méduse.", n: 3 },
    { q: "Où était le seul point faible d'Achille ?", o: ["Au talon", "Au cou", "Au genou"], x: "Selon la légende, sa mère l'avait plongé dans le fleuve des Enfers en le tenant par le talon. C'est l'origine de l'expression : le talon d'Achille.", k: 1, n: 2 },
    { q: "Quelle ruse a permis aux Grecs d'entrer dans la ville de Troie ?", o: ["Un grand cheval de bois", "Un tunnel sous les murs", "Une échelle géante"], x: "Des soldats grecs étaient cachés dans le cheval. Les Troyens l'ont fait entrer dans leur ville, croyant à un cadeau. L'idée venait d'Ulysse.", k: 1, n: 2 },
    { q: "Comment s'appelle la femme d'Ulysse, qui l'a attendu vingt ans ?", o: ["Pénélope", "Hélène", "Ariane"], x: "Pour faire patienter ses prétendants, Pénélope tissait une toile le jour et la défaisait en secret la nuit.", n: 3 },
    { q: "Quel nom Ulysse donne-t-il au cyclope Polyphème pour le tromper ?", o: ["Personne", "Zeus", "Achille"], x: "Blessé à l'œil, le cyclope crie que Personne l'attaque. Les autres cyclopes pensent donc qu'il n'a besoin d'aucune aide.", n: 4 },
    { q: "Pourquoi Ulysse se fait-il attacher au mât de son bateau ?", o: ["Pour écouter le chant des sirènes sans y céder", "Pour ne pas tomber à l'eau", "Pour punir son équipage"], x: "Ses marins s'étaient bouché les oreilles avec de la cire. Lui voulait entendre ce chant envoûtant, sans pouvoir se jeter à la mer.", n: 4 },
    { q: "Comment Thésée a-t-il retrouvé la sortie du labyrinthe du Minotaure ?", o: ["Grâce au fil d'Ariane", "Grâce à une carte", "En suivant des cailloux blancs"], x: "La princesse Ariane lui avait donné une pelote de fil, qu'il a déroulée en entrant. On parle encore aujourd'hui du fil d'Ariane.", k: 1, n: 2 },
    { q: "Pourquoi Icare est-il tombé dans la mer ?", o: ["Il a volé trop près du Soleil", "Une tempête l'a surpris", "Un aigle l'a attaqué"], x: "Son père Dédale lui avait fabriqué des ailes de plumes collées avec de la cire. La chaleur du Soleil a fait fondre la cire.", k: 1, n: 2 },
    { q: "Quel jeune homme de la mythologie grecque est tombé amoureux de son propre reflet ?", o: ["Narcisse", "Orphée", "Icare"], x: "Il a été changé en fleur, le narcisse. Le mot narcissique vient de son nom.", k: 1, n: 2 },
    { q: "Quel musicien est descendu aux Enfers pour ramener sa bien-aimée Eurydice ?", o: ["Orphée", "Apollon", "Persée"], x: "Hadès a accepté, à une condition : ne pas se retourner avant la sortie. Orphée s'est retourné, et il a perdu Eurydice pour toujours.", n: 3 },
    { q: "Quel titan porte la voûte du ciel sur ses épaules ?", o: ["Atlas", "Prométhée", "Cronos"], x: "C'est une punition de Zeus. Les recueils de cartes de géographie portent son nom : on les appelle des atlas.", n: 3 },
    { q: "Quelle marque de sport porte le nom de la déesse grecque de la victoire ?", o: ["Nike", "Adidas", "Puma"], x: "Niké est la déesse de la victoire. Les Grecs la représentaient avec de grandes ailes.", k: 1, n: 2 },
    { q: "Quel dieu grec, mi-homme mi-bouc, a donné son nom au mot panique ?", o: ["Pan", "Dionysos", "Hermès"], x: "Pan, dieu des bergers et de la nature, pouvait provoquer une peur soudaine chez ceux qui traversaient les bois.", d: 3, n: 5 },
    { q: "Comment s'appelle le père de Zeus, qui avalait ses enfants ?", o: ["Cronos", "Ouranos", "Hadès"], x: "Rhéa, la mère de Zeus, a donné à Cronos une pierre enveloppée de langes à la place du bébé. Zeus a grandi caché en Crète.", d: 3, n: 5 },
    { q: "Quel monstre combattu par Héraclès avait des têtes qui repoussaient ?", o: ["L'Hydre de Lerne", "Le Minotaure", "Méduse"], x: "Pour chaque tête coupée, deux repoussaient. Héraclès a brûlé les cous pour les empêcher de repousser.", n: 3 },
    { q: "Que cherchaient Jason et les Argonautes ?", o: ["La Toison d'or", "La pomme d'or", "L'anneau magique"], x: "La Toison d'or était la laine dorée d'un bélier magique. Les Argonautes tirent leur nom de leur navire, l'Argo.", d: 3, n: 5 },
    { q: "Quelle déesse romaine des moissons a donné son nom au mot céréale ?", o: ["Cérès", "Minerve", "Junon"], x: "Les Grecs l'appelaient Déméter. Selon le mythe, sa tristesse, quand sa fille Perséphone part aux Enfers, explique l'hiver.", d: 3, n: 5 },
    { q: "Comment les Romains appelaient-ils Dionysos, le dieu grec du vin et de la fête ?", o: ["Bacchus", "Vulcain", "Pluton"], x: "On le représente souvent avec une couronne de feuilles de vigne. Vulcain correspond à Héphaïstos, et Pluton à Hadès.", n: 4 },
    { q: "Selon la légende, quel animal a nourri Romulus et Rémus, les fondateurs de Rome ?", o: ["Une louve", "Une ourse", "Une chèvre"], x: "Abandonnés au bord du Tibre, les jumeaux auraient été recueillis par une louve. Romulus a ensuite fondé Rome.", k: 1, n: 2 },
    { q: "Quel dieu romain à deux visages a donné son nom au mois de janvier ?", o: ["Janus", "Jupiter", "Mars"], x: "Janus regarde à la fois vers le passé et vers l'avenir. Il est le dieu des portes et des commencements.", n: 4 },
    { q: "Comment les Romains appelaient-ils Athéna ?", o: ["Minerve", "Vénus", "Diane"], x: "Vénus correspond à Aphrodite, et Diane à Artémis.", n: 4 },
    { q: "Quel petit dieu ailé, armé d'un arc, rend les gens amoureux ?", o: ["Cupidon", "Hermès", "Apollon"], x: "Les Grecs l'appelaient Éros. Ses flèches font tomber amoureux ceux qu'elles touchent.", k: 1, n: 2 },
    { q: "En l'honneur de quel dieu se tenaient les Jeux olympiques de l'Antiquité ?", o: ["Zeus", "Poséidon", "Arès"], x: "Ils avaient lieu à Olympie, dans le sanctuaire de Zeus, et non sur le mont Olympe. Pendant les Jeux, une trêve suspendait les guerres.", d: 3, n: 5 },
    { q: "Quel est le dieu du Soleil dans l'Égypte ancienne ?", o: ["Râ", "Osiris", "Anubis"], x: "Selon les Égyptiens, Râ traversait le ciel chaque jour sur une barque, puis voyageait dans le monde souterrain pendant la nuit.", k: 1, n: 2 },
    { q: "Quel dieu égyptien règne sur le royaume des morts ?", o: ["Osiris", "Râ", "Thot"], x: "Selon le mythe, Osiris a été tué par son frère Seth. Sa femme Isis l'a ramené à la vie, et il est devenu le roi de l'au-delà.", n: 4 },
    { q: "Quel dieu égyptien a une tête de faucon ?", o: ["Horus", "Anubis", "Thot"], x: "Horus est le fils d'Isis et d'Osiris. Le pharaon était considéré comme son représentant sur Terre.", k: 1, n: 2 },
    { q: "Quel dieu égyptien de l'écriture et du savoir a une tête d'ibis ?", o: ["Thot", "Horus", "Seth"], x: "L'ibis est un oiseau au long bec courbé. Thot était le protecteur des scribes.", d: 3, n: 5 },
    { q: "Quelle déesse égyptienne a souvent l'apparence d'une chatte ?", o: ["Bastet", "Isis", "Hathor"], x: "Les Égyptiens aimaient beaucoup les chats, qui protégeaient les réserves de grain contre les souris. Certains chats étaient même momifiés.", k: 1, n: 2 },
    { q: "Quelle déesse égyptienne est l'épouse d'Osiris et la mère d'Horus ?", o: ["Isis", "Bastet", "Néfertiti"], x: "Isis est une grande magicienne. Néfertiti, elle, n'est pas une déesse : c'était une reine.", n: 4 },
    { q: "Selon les Égyptiens, qu'est-ce qui était pesé contre une plume après la mort ?", o: ["Le cœur", "Le cerveau", "Les bijoux"], x: "Si le cœur était aussi léger que la plume de Maât, déesse de la vérité, le défunt pouvait entrer dans l'au-delà.", d: 3, n: 5 },
    { q: "Pourquoi les Égyptiens momifiaient-ils les morts ?", o: ["Pour préserver le corps pour l'au-delà", "Pour les rendre plus légers", "Pour les cacher aux voleurs"], x: "Ils pensaient que le corps devait rester intact pour que l'âme puisse vivre dans l'autre monde. On l'enveloppait de bandelettes de lin.", k: 1, n: 2 },
    { q: "Quel insecte sacré représentait le soleil levant en Égypte ?", o: ["Le scarabée", "L'abeille", "Le papillon"], x: "Le scarabée pousse une boule devant lui, comme le Soleil qu'on imaginait poussé dans le ciel. C'était le symbole du dieu Khépri.", k: 1, n: 2 },
    { q: "Quelle est la plus grande des pyramides de Gizeh ?", o: ["La pyramide de Khéops", "La pyramide de Khéphren", "La pyramide de Mykérinos"], x: "À l'origine, elle mesurait environ cent quarante-six mètres de haut. Pendant des millénaires, elle a été la plus haute construction humaine.", n: 3 },
    { q: "Quel monument de Gizeh a un corps de lion et une tête humaine ?", o: ["Le Sphinx", "La pyramide", "L'obélisque"], x: "Le grand Sphinx est taillé dans la roche. Il veille sur les pyramides depuis plus de quatre mille ans.", k: 1, n: 2 },
    { q: "Qui a déchiffré les hiéroglyphes égyptiens ?", o: ["Jean-François Champollion", "Napoléon", "Howard Carter"], x: "En mille huit cent vingt-deux, Champollion a réussi grâce à la pierre de Rosette, qui portait le même texte en trois écritures. Howard Carter, lui, a découvert le tombeau de Toutânkhamon.", n: 3 },
    { q: "Sur quoi les Égyptiens écrivaient-ils, grâce à une plante du Nil ?", o: ["Sur du papyrus", "Sur du plastique", "Sur des feuilles de chêne"], x: "Le papyrus est un grand roseau. Le mot papier vient d'ailleurs de papyrus.", k: 1, n: 2 },
    { q: "Quel fleuve faisait vivre l'Égypte ancienne ?", o: ["Le Nil", "Le Tigre", "Le Danube"], x: "Chaque année, la crue du Nil déposait un limon noir et fertile sur les champs. L'historien grec Hérodote disait que l'Égypte est un don du Nil.", k: 1, n: 1 },
    { q: "Quelle femme a régné comme pharaon, en se faisant représenter avec une fausse barbe ?", o: ["Hatchepsout", "Cléopâtre", "Néfertiti"], x: "Hatchepsout a régné il y a environ trois mille cinq cents ans. Elle portait, sur ses statues, la barbe postiche des pharaons.", d: 3, n: 6 },
    { q: "Quel pharaon a régné plus de soixante ans et fait construire le temple d'Abou Simbel ?", o: ["Ramsès Deux", "Toutânkhamon", "Khéops"], x: "Ramsès Deux a régné environ soixante-six ans. Au vingtième siècle, Abou Simbel a été découpé et déplacé pour échapper aux eaux d'un grand barrage.", n: 4 },
    { q: "Qui était Cléopâtre ?", o: ["La dernière reine de l'Égypte ancienne", "Une déesse égyptienne", "La femme de Toutânkhamon"], x: "Cléopâtre était issue d'une famille d'origine grecque. Après sa mort, l'Égypte est devenue une province romaine.", n: 3 },
    { q: "Quel dieu égyptien du désert et des tempêtes a tué son frère Osiris ?", o: ["Seth", "Horus", "Thot"], x: "Horus, le fils d'Osiris, a ensuite combattu Seth pour venger son père. Dans ce combat, il a perdu un œil, devenu un symbole de protection.", d: 3, n: 5 },
    { q: "Qui est le roi des dieux dans la mythologie nordique ?", o: ["Odin", "Thor", "Loki"], x: "Odin est le dieu de la sagesse, de la poésie et de la guerre. Thor est son fils.", k: 1, n: 2 },
    { q: "Combien d'yeux a le dieu Odin ?", o: ["Un seul", "Deux", "Trois"], s: [/ (un|une|1|seul) /, / (deux|2) /, / (trois|3) /], x: "Selon le mythe, Odin a sacrifié un œil pour boire à la source de Mimir, qui donne la sagesse.", n: 3 },
    { q: "Comment s'appellent les deux corbeaux d'Odin ?", o: ["Hugin et Munin", "Castor et Pollux", "Romulus et Rémus"], x: "Leurs noms veulent dire pensée et mémoire. Chaque jour, ils parcourent le monde et reviennent tout raconter à Odin.", d: 3, n: 7 },
    { q: "Comment s'appelle le marteau de Thor ?", o: ["Mjöllnir", "Excalibur", "Gungnir"], x: "Mjöllnir revient toujours dans la main de Thor après avoir été lancé. Gungnir, c'est la lance d'Odin, et Excalibur l'épée du roi Arthur.", k: 1, n: 2 },
    { q: "Quel dieu nordique est un farceur qui peut changer d'apparence ?", o: ["Loki", "Thor", "Heimdall"], x: "Loki peut se changer en saumon, en mouche ou en jument. Ses ruses aident parfois les dieux, mais finissent souvent par leur causer de gros ennuis.", k: 1, n: 2 },
    { q: "Quel dieu nordique garde le pont arc-en-ciel Bifröst ?", o: ["Heimdall", "Loki", "Tyr"], x: "Heimdall a une vue et une ouïe si fines qu'il entend, dit-on, l'herbe pousser. Il sonnera de son cor quand viendra la fin du monde.", n: 4 },
    { q: "Dans la mythologie nordique, quel pont relie le monde des dieux à celui des hommes ?", o: ["Le Bifröst, un pont arc-en-ciel", "Le pont des Soupirs", "Le Golden Gate"], x: "Le Bifröst relie Asgard, le monde des dieux, à Midgard, le monde des hommes.", k: 1, n: 2 },
    { q: "Comment s'appelle le grand arbre qui relie les neuf mondes de la mythologie nordique ?", o: ["Yggdrasil", "Valhalla", "Asgard"], x: "Yggdrasil est un frêne gigantesque. Ses racines et ses branches relient les mondes des dieux, des hommes, des géants et des morts.", n: 5 },
    { q: "Où les guerriers morts au combat sont-ils accueillis par Odin ?", o: ["Au Valhalla", "Sur l'Olympe", "Aux Enfers"], x: "Les Valkyries conduisent les guerriers tombés au combat jusqu'au Valhalla, la grande salle d'Odin. Ils y festoient en attendant la dernière bataille.", n: 3 },
    { q: "Comment appelle-t-on la grande bataille de la fin du monde, dans la mythologie nordique ?", o: ["Le Ragnarök", "Le Valhalla", "Le Bifröst"], x: "Pendant le Ragnarök, les dieux affrontent les géants et les monstres. Après cette destruction, un monde nouveau doit renaître.", n: 4 },
    { q: "Quel fils d'Odin venge son père au Ragnarök, en tuant le loup Fenrir ?", o: ["Vidar", "Thor", "Loki"], x: "Le loup géant Fenrir dévore Odin. Vidar, le dieu silencieux, le tue alors pour venger son père. Il fait partie des dieux qui survivent.", d: 3, n: 8 },
    { q: "Quel loup géant est l'un des enfants de Loki ?", o: ["Fenrir", "Sleipnir", "Cerbère"], x: "Les dieux ont enchaîné Fenrir avec un lien magique. Le dieu Tyr y a perdu une main.", n: 4 },
    { q: "Combien de pattes a Sleipnir, le cheval d'Odin ?", o: ["Huit", "Quatre", "Six"], s: [/ (huit|8) /, / (quatre|4) /, / (six|6) /], x: "Sleipnir est le plus rapide des chevaux. Il peut galoper dans les airs, et même jusqu'au monde des morts.", k: 1, n: 2 },
    { q: "Quelle déesse nordique de l'amour a un char tiré par des chats ?", o: ["Freyja", "Frigg", "Hel"], x: "Freyja est aussi une déesse de la fertilité et de la magie. Frigg, elle, est l'épouse d'Odin.", d: 3, n: 5 },
    { q: "Comment s'appellent les guerrières qui conduisent les héros au Valhalla ?", o: ["Les Valkyries", "Les sirènes", "Les amazones"], x: "Valkyrie veut dire celle qui choisit les morts. Elles chevauchent au-dessus des champs de bataille.", n: 4 },
    { q: "Quel jour de la semaine, en anglais, porte le nom de Thor ?", o: ["Thursday, le jeudi", "Monday, le lundi", "Sunday, le dimanche"], x: "Thursday veut dire le jour de Thor. Wednesday, le mercredi, vient de Woden, un autre nom d'Odin.", n: 3 },
    { q: "Quel dieu nordique, aimé de tous, a été tué à cause d'une branche de gui ?", o: ["Baldr", "Thor", "Heimdall"], x: "Tous les êtres avaient promis de ne pas le blesser, sauf le gui, jugé trop jeune. Loki l'a découvert, et il a fait lancer une flèche de gui sur Baldr.", d: 3, n: 5 },
    { q: "De quel pays viennent la plupart des récits écrits de la mythologie nordique ?", o: ["D'Islande", "D'Italie", "D'Égypte"], x: "Au treizième siècle, l'Islandais Snorri Sturluson a mis par écrit de nombreux mythes dans un livre appelé l'Edda.", d: 3, n: 6 },
    { q: "Comment s'appelle le monde des hommes, dans la mythologie nordique ?", o: ["Midgard", "Asgard", "L'Olympe"], x: "Midgard veut dire le domaine du milieu. Asgard est le monde des dieux.", n: 4 },
    { q: "Dans la mythologie nordique, quel animal géant fait le tour du monde des hommes ?", o: ["Un serpent", "Une tortue", "Un éléphant"], x: "Le serpent Jörmungand est si long qu'il entoure le monde et se mord la queue. Au Ragnarök, Thor et lui s'entretuent.", k: 1, n: 2 },
    { q: "Selon le mythe, comment Odin a-t-il découvert les runes ?", o: ["En restant pendu neuf nuits à l'arbre Yggdrasil", "En les trouvant dans un coffre", "En les volant à Thor"], x: "Les runes sont les lettres de l'ancienne écriture des peuples du Nord. Pour Odin, ce savoir valait bien ce sacrifice.", d: 3, n: 7 },
    { q: "Comment s'appelle la religion traditionnelle du Japon, qui honore les esprits de la nature ?", o: ["Le shintoïsme", "L'hindouisme", "Le judaïsme"], x: "Dans le shintoïsme, les esprits et les divinités s'appellent les kami. Ils peuvent habiter une montagne, une cascade ou un arbre.", n: 4 },
    { q: "Qui est la déesse du Soleil dans la mythologie japonaise ?", o: ["Amaterasu", "Izanami", "Benten"], x: "Selon la tradition, la famille impériale du Japon descendrait d'Amaterasu. Son grand sanctuaire se trouve à Ise.", n: 4 },
    { q: "Selon le mythe japonais, pourquoi le monde a-t-il été plongé dans le noir ?", o: ["La déesse du Soleil s'est cachée dans une grotte", "Le Soleil s'est éteint", "Un dragon a avalé le ciel"], x: "Fâchée contre son frère Susanoo, Amaterasu s'est enfermée dans une grotte. Les dieux l'ont attirée dehors en organisant une grande fête devant l'entrée.", n: 4 },
    { q: "Quel dieu japonais de la tempête a vaincu un serpent à huit têtes ?", o: ["Susanoo", "Tsukuyomi", "Izanagi"], x: "Susanoo a fait boire du saké au serpent Yamata no Orochi pour l'endormir. Dans sa queue, il a trouvé une épée légendaire.", n: 5 },
    { q: "Quel dieu japonais représente la Lune ?", o: ["Tsukuyomi", "Amaterasu", "Susanoo"], x: "Selon le mythe, Amaterasu s'est fâchée contre Tsukuyomi et a refusé de le revoir. C'est pourquoi le jour et la nuit sont séparés.", n: 5 },
    { q: "Quel couple divin a créé les îles du Japon, selon la mythologie ?", o: ["Izanagi et Izanami", "Osiris et Isis", "Zeus et Héra"], x: "Ils ont remué l'océan avec une lance ornée de joyaux. Les gouttes tombées de la lance ont formé les premières îles.", n: 4 },
    { q: "Comment appelle-t-on les esprits et les divinités du shintoïsme ?", o: ["Les kami", "Les djinns", "Les elfes"], x: "Il en existe une multitude : le Soleil, une montagne comme le mont Fuji, ou un très vieil arbre peuvent être des kami.", n: 4 },
    { q: "Que marque le torii, ce grand portique souvent rouge, au Japon ?", o: ["L'entrée d'un sanctuaire shinto", "La sortie d'une ville", "L'arrivée d'une course"], x: "En passant sous le torii, on quitte le monde ordinaire pour entrer dans un lieu sacré.", k: 1, n: 2 },
    { q: "Quel animal est le messager du kami Inari, protecteur du riz ?", o: ["Le renard", "Le chat", "La grue"], x: "Les sanctuaires d'Inari sont gardés par des statues de renards. Le plus célèbre, à Kyoto, compte des milliers de torii rouges.", d: 3, n: 6 },
    { q: "Quelles sont les deux grandes religions pratiquées au Japon ?", o: ["Le shintoïsme et le bouddhisme", "L'islam et l'hindouisme", "Le judaïsme et l'orthodoxie"], x: "Beaucoup de Japonais pratiquent les deux : on va souvent au sanctuaire shinto pour les naissances et les fêtes, et au temple bouddhiste pour honorer les défunts.", n: 4 },
    { q: "Quel objet sacré a servi à faire sortir Amaterasu de sa grotte ?", o: ["Un miroir", "Une cloche", "Une épée"], x: "Intriguée par son propre reflet, la déesse est sortie. Ce miroir fait partie des trois trésors sacrés du Japon, avec une épée et un joyau.", d: 3, n: 7 },
    { q: "Quel est le plus ancien livre du Japon, qui raconte la création du monde par les dieux ?", o: ["Le Kojiki", "Le Coran", "L'Odyssée"], x: "Le Kojiki, ou Chronique des faits anciens, a été écrit au début du huitième siècle.", d: 3, n: 7 },
    { q: "Qui a été le premier président des États-Unis ?", o: ["George Washington", "Abraham Lincoln", "Thomas Jefferson"], x: "George Washington est devenu président en mille sept cent quatre-vingt-neuf. La capitale du pays porte son nom.", k: 1, n: 2 },
    { q: "Qui a été le premier président de la République française ?", o: ["Louis-Napoléon Bonaparte", "Charles de Gaulle", "Napoléon Premier"], x: "Il a été élu en mille huit cent quarante-huit. C'était le neveu de Napoléon Premier. Quatre ans plus tard, il est devenu empereur sous le nom de Napoléon Trois.", d: 3, n: 7 },
    { q: "Qui a été le premier président de l'Algérie indépendante ?", o: ["Ahmed Ben Bella", "Houari Boumédiène", "Abdelaziz Bouteflika"], x: "L'Algérie est devenue indépendante en mille neuf cent soixante-deux. Ahmed Ben Bella a été élu président l'année suivante.", d: 3, n: 7 },
    { q: "Lequel de ces pays a un roi plutôt qu'un président ?", o: ["La Thaïlande", "Les États-Unis", "L'Algérie"], x: "La Thaïlande est un royaume. Les États-Unis et l'Algérie sont des républiques, dirigées par un président.", k: 1, n: 2 },
    { q: "Pourquoi la Thaïlande n'a-t-elle pas de président ?", o: ["C'est un royaume, avec un roi", "C'est une île déserte", "Elle n'a pas de gouvernement"], x: "La Thaïlande est une monarchie : le roi est le chef de l'État, et le gouvernement est dirigé par un Premier ministre.", k: 1, n: 2 },
    { q: "Quel pays d'Asie s'appelait autrefois le Siam ?", o: ["La Thaïlande", "Le Viêt Nam", "La Corée"], x: "Le pays a pris le nom de Thaïlande au vingtième siècle. Ce nom veut dire le pays des hommes libres.", d: 3, n: 5 },
    { q: "Quel roi est souvent présenté comme le premier roi des Francs ?", o: ["Clovis", "Charlemagne", "Louis Quatorze"], x: "Clovis a réuni une grande partie des Francs sous son autorité, et il a choisi Paris comme capitale. Charlemagne est venu près de trois siècles plus tard.", k: 1, n: 2 },
    { q: "Dans quelle ville Clovis a-t-il été baptisé ?", o: ["Reims", "Paris", "Marseille"], x: "Clovis a été baptisé par l'évêque Remi. En souvenir, la plupart des rois de France ont ensuite été sacrés à Reims.", n: 4 },
    { q: "Quel roi a fondé la dynastie des Capétiens, en neuf cent quatre-vingt-sept ?", o: ["Hugues Capet", "Clovis", "Saint Louis"], x: "Ses descendants ont régné sur la France pendant plus de huit siècles.", d: 3, n: 7 },
    { q: "Qui a été le dernier roi des Français ?", o: ["Louis-Philippe", "Louis Seize", "Charles Dix"], x: "Louis-Philippe a régné de mille huit cent trente à mille huit cent quarante-huit. Après lui, la France a encore eu un empereur, Napoléon Trois, mais plus jamais de roi.", d: 3, n: 6 },
    { q: "Qui a été le premier empereur des Français ?", o: ["Napoléon Bonaparte", "Charlemagne", "Louis Quatorze"], x: "Napoléon s'est fait sacrer empereur à Notre-Dame de Paris, en mille huit cent quatre.", k: 1, n: 2 },
    { q: "Quel roi de France, appelé Saint Louis, a été déclaré saint par l'Église ?", o: ["Louis Neuf", "Louis Quatorze", "Louis Seize"], s: [/ (neuf|9|ix) /, / (quatorze|14|xiv) /, / (seize|16|xvi) /], x: "Louis Neuf a régné au treizième siècle. On raconte qu'il rendait la justice sous un chêne, à Vincennes.", d: 3, n: 6 },
    { q: "Quel duc de Normandie a conquis l'Angleterre en mille soixante-six ?", o: ["Guillaume le Conquérant", "Richard Cœur de Lion", "Charlemagne"], x: "Sa victoire à Hastings est racontée sur la tapisserie de Bayeux, une broderie de près de soixante-dix mètres de long.", n: 3 },
    { q: "Quelle reine a été successivement reine de France, puis reine d'Angleterre ?", o: ["Aliénor d'Aquitaine", "Marie-Antoinette", "Jeanne d'Arc"], x: "Aliénor a épousé le roi de France Louis Sept, puis Henri Plantagenêt, devenu roi d'Angleterre. Elle est la mère de Richard Cœur de Lion.", d: 3, n: 7 },
    { q: "Quelle terrible épidémie a tué une grande partie des Européens au quatorzième siècle ?", o: ["La peste noire", "La grippe", "La varicelle"], x: "Entre mille trois cent quarante-sept et mille trois cent cinquante-deux, elle a tué entre un tiers et la moitié des habitants de l'Europe.", n: 3 },
    { q: "Comment devenait-on chevalier au Moyen Âge ?", o: ["Lors d'une cérémonie appelée l'adoubement", "En gagnant à la loterie", "En naissant un dimanche"], x: "Le jeune homme recevait ses armes, et souvent un coup du plat de l'épée sur l'épaule.", k: 1, n: 2 },
    { q: "Quel marchand vénitien a raconté son long voyage jusqu'en Chine ?", o: ["Marco Polo", "Christophe Colomb", "Vasco de Gama"], x: "Marco Polo a vécu de nombreuses années à la cour de l'empereur mongol Kubilaï Khan. Son récit s'appelle Le Devisement du monde.", n: 3 },
    { q: "Quel chef a fondé l'immense Empire mongol ?", o: ["Gengis Khan", "Attila", "Alexandre le Grand"], x: "Au treizième siècle, l'Empire mongol est devenu le plus grand empire d'un seul tenant de l'histoire, de la Chine jusqu'aux portes de l'Europe.", n: 3 },
    { q: "Quel roi de Macédoine a conquis un immense empire, jusqu'en Inde ?", o: ["Alexandre le Grand", "Jules César", "Ramsès Deux"], x: "Alexandre a eu pour professeur le philosophe Aristote. Il a fondé de nombreuses villes, dont Alexandrie, en Égypte.", n: 3 },
    { q: "Qui a été le premier empereur romain ?", o: ["Auguste", "Jules César", "Néron"], x: "Jules César n'a jamais porté le titre d'empereur. C'est son fils adoptif, Octave, qui est devenu l'empereur Auguste. Le mois d'août porte son nom.", d: 3, n: 5 },
    { q: "Quel général de Carthage a traversé les Alpes avec des éléphants ?", o: ["Hannibal", "Spartacus", "Vercingétorix"], x: "Hannibal voulait attaquer Rome par surprise. Il a franchi les Alpes avec son armée et ses éléphants, au troisième siècle avant notre ère.", n: 4 },
    { q: "Quel gladiateur a mené une grande révolte d'esclaves contre Rome ?", o: ["Spartacus", "Hannibal", "Brutus"], x: "Spartacus a réuni des dizaines de milliers d'esclaves révoltés, avant d'être vaincu par les armées romaines.", n: 3 },
    { q: "Dans quelle cité grecque est née la démocratie ?", o: ["Athènes", "Sparte", "Rome"], x: "Démocratie veut dire le pouvoir du peuple. Mais à Athènes, les femmes, les esclaves et les étrangers ne votaient pas.", n: 3 },
    { q: "Comment s'appelle le grand amphithéâtre de Rome où combattaient les gladiateurs ?", o: ["Le Colisée", "Le Parthénon", "Le Panthéon"], x: "Le Colisée pouvait accueillir environ cinquante mille spectateurs.", k: 1, n: 2 },
    { q: "Laquelle des sept merveilles du monde antique est encore debout ?", o: ["La pyramide de Khéops", "Le phare d'Alexandrie", "Les jardins de Babylone"], x: "Les six autres merveilles ont disparu, détruites par des tremblements de terre, des incendies ou le temps.", n: 3 },
    { q: "Quel philosophe grec, maître de Platon, a été condamné à boire la ciguë ?", o: ["Socrate", "Aristote", "Pythagore"], x: "Socrate n'a rien écrit. On connaît sa pensée grâce à son élève Platon, lui-même professeur d'Aristote.", n: 4 },
    { q: "En quelle année situe-t-on souvent la fin de l'Empire romain d'Occident ?", o: ["476", "1789", "1066"], s: [/ (quatre cent soixante seize|476) /, / (sept cent quatre vingt neuf|1789) /, / (mille soixante six|1066) /], x: "Cette date, quatre cent soixante-seize, marque aussi par convention le début du Moyen Âge.", d: 3, n: 7 },
    { q: "Quel navigateur italien a donné son nom à l'Amérique ?", o: ["Amerigo Vespucci", "Christophe Colomb", "Marco Polo"], x: "Amerigo Vespucci a compris que les terres atteintes par Colomb formaient un nouveau continent, et non l'Asie.", n: 4 },
    { q: "Quel explorateur britannique a cartographié de nombreuses îles du Pacifique, au dix-huitième siècle ?", o: ["James Cook", "Marco Polo", "Jacques Cartier"], x: "Le capitaine Cook a mené trois grands voyages. Les îles Cook portent son nom.", d: 3, n: 6 },
    { q: "Qui ont été les premiers à atteindre le sommet de l'Everest, en mille neuf cent cinquante-trois ?", o: ["Edmund Hillary et Tenzing Norgay", "Neil Armstrong et Buzz Aldrin", "Les frères Wright"], x: "Edmund Hillary était néo-zélandais, et Tenzing Norgay un sherpa népalais.", n: 4 },
    { q: "Quel voyageur marocain du Moyen Âge a parcouru le monde musulman, jusqu'en Chine ?", o: ["Ibn Battuta", "Marco Polo", "Magellan"], x: "Au quatorzième siècle, Ibn Battuta a voyagé pendant près de trente ans, de l'Afrique du Nord jusqu'à la Chine, en passant par La Mecque et l'Inde.", d: 3, n: 7 },
    { q: "Qui a réalisé le premier vol en avion motorisé et contrôlé, en mille neuf cent trois ?", o: ["Les frères Wright", "Les frères Montgolfier", "Les frères Lumière"], x: "Leur avion, le Flyer, a volé douze secondes, sur environ trente-sept mètres, aux États-Unis.", n: 3 },
    { q: "Quel ingénieur français a inventé le mot avion ?", o: ["Clément Ader", "Louis Blériot", "Gustave Eiffel"], x: "En mille huit cent quatre-vingt-dix, son engin, l'Éole, a fait un petit bond au-dessus du sol. Il a appelé ses machines des avions.", d: 3, n: 7 },
    { q: "Quel aviateur français a été le premier à traverser la Manche en avion ?", o: ["Louis Blériot", "Roland Garros", "Clément Ader"], x: "C'était en mille neuf cent neuf. Roland Garros, lui, a été le premier à traverser la Méditerranée.", n: 4 },
    { q: "D'où viennent les chiffres que nous utilisons, appelés chiffres arabes ?", o: ["D'Inde, puis transmis par le monde arabe", "De la Rome antique", "Du Japon"], x: "Ces chiffres et le zéro ont été inventés en Inde, puis transmis en Europe par le monde arabe au Moyen Âge. Les Romains, eux, écrivaient les nombres avec des lettres.", d: 3, n: 6 },
    { q: "Quelle reine du Royaume-Uni a régné pendant soixante-dix ans ?", o: ["Élisabeth Deux", "Victoria", "Marie Stuart"], x: "Élisabeth Deux a régné de mille neuf cent cinquante-deux à deux mille vingt-deux. C'est le plus long règne de l'histoire britannique.", n: 3 },
    { q: "Quel grand chef a mené l'Inde vers l'indépendance par la non-violence ?", o: ["Gandhi", "Nelson Mandela", "Martin Luther King"], x: "Le Mahatma Gandhi organisait des marches et des grèves pacifiques. L'Inde est devenue indépendante en mille neuf cent quarante-sept.", n: 3 },
    { q: "Qui a été le premier président noir de l'Afrique du Sud ?", o: ["Nelson Mandela", "Barack Obama", "Kofi Annan"], x: "Après vingt-sept ans de prison, Nelson Mandela a été élu président en mille neuf cent quatre-vingt-quatorze. Il a lutté toute sa vie contre l'apartheid, qui séparait Noirs et Blancs.", k: 1, n: 2 },
    { q: "Qui a été le premier président noir des États-Unis ?", o: ["Barack Obama", "Martin Luther King", "Nelson Mandela"], x: "Barack Obama a été président de deux mille neuf à deux mille dix-sept. Martin Luther King, lui, était un militant des droits civiques, qui n'a jamais été président.", k: 1, n: 1 },
    { q: "Dans quel pays une femme est-elle devenue Première ministre pour la première fois au monde ?", o: ["Au Sri Lanka", "Au Royaume-Uni", "En France"], x: "Sirimavo Bandaranaike est devenue Première ministre de Ceylan, l'actuel Sri Lanka, en mille neuf cent soixante.", d: 3, n: 7 },
    { q: "Quel empereur romain a fait construire un grand mur au nord de l'Angleterre ?", o: ["Hadrien", "Néron", "Auguste"], x: "Le mur d'Hadrien protégeait la province romaine de Bretagne des peuples du Nord, vers l'actuelle Écosse.", d: 3, n: 6 },
    { q: "Quelle était la capitale des Aztèques, sur laquelle est bâtie Mexico ?", o: ["Tenochtitlan", "Cuzco", "Teotihuacan"], x: "Tenochtitlan était construite sur une île, au milieu d'un lac. Cuzco était la capitale des Incas.", d: 3, n: 5 },
    { q: "Quel calendrier utilisons-nous aujourd'hui en France ?", o: ["Le calendrier grégorien", "Le calendrier julien", "Le calendrier maya"], x: "Il a été mis en place par le pape Grégoire Treize en mille cinq cent quatre-vingt-deux, pour corriger le calendrier de Jules César.", d: 3, n: 5 },
    { q: "Quelle entreprise de fusées Elon Musk a-t-il fondée ?", o: ["SpaceX", "La NASA", "Airbus"], x: "Elon Musk a fondé SpaceX en deux mille deux. L'entreprise a mis au point des fusées capables de revenir se poser pour être réutilisées.", k: 1, n: 2 },
    { q: "Quelle marque de voitures électriques Elon Musk a-t-il rendue célèbre ?", o: ["Tesla", "Renault", "Ferrari"], x: "Elon Musk n'a pas créé Tesla tout seul : il y a investi très tôt, en deux mille quatre, et l'a fait grandir. La marque porte le nom de l'inventeur Nikola Tesla.", k: 1, n: 2 },
    { q: "Dans quel pays Elon Musk est-il né ?", o: ["En Afrique du Sud", "Aux États-Unis", "Au Canada"], x: "Né en Afrique du Sud en mille neuf cent soixante et onze, il est passé par le Canada avant de s'installer aux États-Unis.", d: 3, n: 5 },
    { q: "Quel inventeur a donné son nom à la marque de voitures Tesla ?", o: ["Nikola Tesla", "Thomas Edison", "Alessandro Volta"], x: "Nikola Tesla a beaucoup travaillé sur le courant alternatif, celui qui arrive aujourd'hui dans nos prises électriques.", n: 4 },
    { q: "Quel système d'exploitation a fait le succès de Microsoft ?", o: ["Windows", "Android", "Linux"], x: "Windows équipe une grande partie des ordinateurs du monde. Android a été racheté par Google, et Linux est un logiciel libre.", n: 3 },
    { q: "Quel téléphone, présenté par Steve Jobs, a popularisé le smartphone tactile ?", o: ["L'iPhone", "Le Walkman", "Le Minitel"], x: "Steve Jobs l'a présenté en deux mille sept. Le Walkman, lui, était un baladeur de Sony.", k: 1, n: 2 },
    { q: "Quelle savante a été la première femme à entrer au Panthéon pour ses propres mérites ?", o: ["Marie Curie", "Jeanne d'Arc", "Simone de Beauvoir"], x: "Marie Curie y est entrée en mille neuf cent quatre-vingt-quinze, avec son mari Pierre.", d: 3, n: 6 },
    { q: "Quelle créatrice de mode a rendu célèbre la petite robe noire ?", o: ["Coco Chanel", "Christian Dior", "Yves Saint Laurent"], x: "Gabrielle Chanel, surnommée Coco, a libéré les femmes des corsets au vingtième siècle. Elle a aussi créé un parfum très célèbre, le numéro cinq.", n: 4 },
    { q: "Quel constructeur américain a produit la Ford T à la chaîne ?", o: ["Henry Ford", "Karl Benz", "Louis Renault"], x: "Grâce au travail à la chaîne, la Ford T, sortie en mille neuf cent huit, est devenue l'une des premières voitures accessibles à beaucoup de familles.", n: 4 },
    { q: "Quels frères ont fondé l'entreprise de pneus qui publie un célèbre guide des restaurants ?", o: ["Les frères Michelin", "Les frères Lumière", "Les frères Montgolfier"], x: "Le guide Michelin était d'abord offert aux automobilistes, pour leur donner envie de rouler... et donc d'user leurs pneus !", n: 4 },
    { q: "Quelle entreprise suédoise vend des meubles à monter soi-même ?", o: ["Ikea", "Lego", "Nokia"], x: "Ikea a été fondée par Ingvar Kamprad, alors qu'il n'avait que dix-sept ans. Lego est danois, et Nokia finlandais.", k: 1, n: 2 },
    { q: "Qui a créé le manga Naruto ?", o: ["Masashi Kishimoto", "Eiichirō Oda", "Akira Toriyama"], x: "Masashi Kishimoto a publié Naruto pendant quinze ans. Eiichirō Oda a créé One Piece, et Akira Toriyama Dragon Ball.", n: 4 },
    { q: "Quel est le grand rêve de Naruto ?", o: ["Devenir Hokage, le chef de son village", "Devenir roi des pirates", "Attraper tous les Pokémon"], x: "Naruto est un jeune ninja du village caché de Konoha. Il veut devenir Hokage pour être reconnu par tous.", k: 1, n: 2 },
    { q: "Quelle créature géante est enfermée dans le corps de Naruto ?", o: ["Un renard à neuf queues", "Un dragon à trois têtes", "Un loup blanc"], x: "Ce démon renard, Kyûbi, a été scellé en Naruto quand il était bébé.", k: 1, n: 2 },
    { q: "Quel est le plat préféré de Naruto ?", o: ["Les ramen", "Les sushis", "La pizza"], x: "Naruto adore les ramen, des nouilles servies dans un bouillon. Il en mange souvent au restaurant Ichiraku.", k: 1, n: 2 },
    { q: "Qui est le grand rival et ami de Naruto ?", o: ["Sasuke", "Luffy", "Vegeta"], x: "Sasuke Uchiwa est l'un des derniers survivants de son clan. Luffy est le héros de One Piece, et Vegeta un rival de Goku.", k: 1, n: 2 },
    { q: "Qui a créé le manga One Piece ?", o: ["Eiichirō Oda", "Masashi Kishimoto", "Osamu Tezuka"], x: "One Piece est publié depuis mille neuf cent quatre-vingt-dix-sept. C'est l'une des bandes dessinées les plus vendues de l'histoire.", n: 4 },
    { q: "Quel est le rêve de Luffy, dans One Piece ?", o: ["Devenir le roi des pirates", "Devenir ninja", "Devenir le plus grand cuisinier"], x: "Luffy part en mer avec son équipage pour trouver le trésor légendaire, le One Piece.", k: 1, n: 2 },
    { q: "Pourquoi le corps de Luffy est-il élastique ?", o: ["Il a mangé un fruit du démon", "Il est tombé dans du caoutchouc", "Il boit une potion magique"], x: "Ce fruit a rendu son corps aussi élastique que du caoutchouc. Mais en échange, il ne sait plus nager.", k: 1, n: 2 },
    { q: "Quel chapeau Luffy porte-t-il toujours ?", o: ["Un chapeau de paille", "Un chapeau de cow-boy", "Un bonnet de laine"], x: "Ce chapeau de paille lui a été confié par le pirate Shanks. Son équipage s'appelle d'ailleurs l'équipage du Chapeau de paille.", k: 1, n: 1 },
    { q: "Combien de sabres utilise Zoro, le bretteur de One Piece ?", o: ["Trois", "Un", "Deux"], s: [/ (trois|3) /, / (une?|1) /, / (deux|2) /], x: "Zoro combat avec un sabre dans chaque main, et un troisième tenu entre ses dents.", n: 4 },
    { q: "Qui a créé Dragon Ball ?", o: ["Akira Toriyama", "Eiichirō Oda", "Hayao Miyazaki"], x: "Akira Toriyama a aussi créé Docteur Slump, et dessiné les personnages de la série de jeux Dragon Quest.", n: 4 },
    { q: "Comment s'appelle le héros de Dragon Ball ?", o: ["Son Goku", "Naruto", "Luffy"], x: "Son Goku est un Saiyan, un guerrier venu d'une autre planète. Petit, il avait une queue de singe.", k: 1, n: 2 },
    { q: "Combien de boules de cristal faut-il réunir dans Dragon Ball ?", o: ["Sept", "Cinq", "Dix"], s: [/ (sept|7) /, / (cinq|5) /, / (dix|10) /], x: "En réunissant les sept boules, on fait apparaître le dragon Shenron, qui exauce un vœu.", k: 1, n: 2 },
    { q: "Quelle célèbre attaque Goku lance-t-il en joignant les mains ?", o: ["Le Kamehameha", "Le Rasengan", "Le Chidori"], x: "Le Kamehameha lui a été appris par son maître, Tortue Géniale. Le Rasengan est une technique de Naruto, et le Chidori une technique de Sasuke.", k: 1, n: 2 },
    { q: "De quelle couleur deviennent les cheveux de Goku quand il se transforme en Super Saiyan ?", o: ["Blonds", "Verts", "Bleus"], x: "En Super Saiyan, ses cheveux noirs deviennent blonds et dressés, et ses yeux deviennent verts.", k: 1, n: 2 },
    { q: "Qui est le prince des Saiyans, grand rival de Goku ?", o: ["Vegeta", "Krilin", "Piccolo"], x: "Vegeta est d'abord un ennemi de Goku, puis il devient un allié. Krilin est le meilleur ami de Goku.", n: 4 },
    { q: "Qui a inventé Pokémon ?", o: ["Satoshi Tajiri", "Shigeru Miyamoto", "Akira Toriyama"], x: "Enfant, Satoshi Tajiri adorait collectionner les insectes. C'est ce qui lui a donné l'idée de capturer et d'échanger des créatures.", n: 4 },
    { q: "Que veut dire le nom Pokémon ?", o: ["Monstres de poche", "Petits dragons", "Amis magiques"], x: "Pokémon est la contraction de deux mots anglais : pocket, la poche, et monster, le monstre.", k: 1, n: 2 },
    { q: "Comment s'appelle le jeune dresseur héros du dessin animé Pokémon, en France ?", o: ["Sacha", "Pierre", "Ondine"], x: "Au Japon, il s'appelle Satoshi, comme le créateur des Pokémon. Pierre et Ondine sont ses amis.", k: 1, n: 2 },
    { q: "Dans quoi les dresseurs capturent-ils les Pokémon ?", o: ["Dans une Poké Ball", "Dans un filet", "Dans une cage"], x: "La Poké Ball est rouge et blanche. On la lance pour attraper un Pokémon sauvage.", k: 1, n: 1 },
    { q: "Qui a créé Astérix ?", o: ["René Goscinny et Albert Uderzo", "Hergé", "Morris"], x: "Goscinny écrivait les histoires et Uderzo les dessinait. Astérix est né en mille neuf cent cinquante-neuf, dans le journal Pilote.", n: 3 },
    { q: "Comment s'appelle le petit chien d'Obélix ?", o: ["Idéfix", "Milou", "Rantanplan"], x: "Idéfix est un tout petit chien qui adore les arbres. Milou est le chien de Tintin, et Rantanplan vient de Lucky Luke.", k: 1, n: 2 },
    { q: "Que transporte souvent Obélix sur son dos ?", o: ["Un menhir", "Un tonneau", "Un sanglier vivant"], x: "Obélix est livreur de menhirs. Il adore aussi manger des sangliers rôtis.", k: 1, n: 1 },
    { q: "Quel était le vrai nom d'Hergé ?", o: ["Georges Remi", "René Goscinny", "Georges Simenon"], x: "Hergé vient de ses initiales inversées : R pour Remi et G pour Georges. R, G se prononce Hergé.", d: 3, n: 6 },
    { q: "Quel capitaine, ami de Tintin, crie souvent : mille sabords ?", o: ["Le capitaine Haddock", "Le capitaine Crochet", "Le capitaine Nemo"], x: "Haddock est un marin colérique mais au grand cœur. Le capitaine Crochet vient de Peter Pan, et Nemo de Jules Verne.", k: 1, n: 2 },
    { q: "Dans quel album Tintin marche-t-il sur la Lune, quinze ans avant Neil Armstrong ?", o: ["On a marché sur la Lune", "Le Lotus bleu", "Tintin au Tibet"], x: "Hergé a publié cet album en mille neuf cent cinquante-quatre, en se documentant beaucoup auprès de scientifiques.", n: 4 },
    { q: "Quel cow-boy tire plus vite que son ombre ?", o: ["Lucky Luke", "Tintin", "Spirou"], x: "Lucky Luke a été créé par le dessinateur belge Morris. Il chevauche Jolly Jumper et poursuit les Dalton.", k: 1, n: 2 },
    { q: "Qui a créé les Schtroumpfs, petits êtres bleus ?", o: ["Peyo", "Hergé", "Franquin"], x: "Les Schtroumpfs vivent dans des maisons-champignons. Leur ennemi est le sorcier Gargamel, avec son chat Azraël.", n: 4 },
    { q: "Dans quel sens lit-on un manga japonais traditionnel ?", o: ["De droite à gauche", "De gauche à droite", "De bas en haut"], x: "Au Japon, les livres s'ouvrent dans l'autre sens. Beaucoup de mangas traduits en français gardent ce sens de lecture.", k: 1, n: 2 },
    { q: "Quel réalisateur japonais a créé Mon voisin Totoro et Le Voyage de Chihiro ?", o: ["Hayao Miyazaki", "Akira Toriyama", "Satoshi Tajiri"], x: "Il a cofondé le studio Ghibli. Le Voyage de Chihiro a remporté l'Oscar du meilleur film d'animation.", n: 4 },
    { q: "Quel dessinateur japonais, créateur d'Astro Boy, est surnommé le dieu du manga ?", o: ["Osamu Tezuka", "Eiichirō Oda", "Masashi Kishimoto"], x: "Après la Seconde Guerre mondiale, Osamu Tezuka a inventé beaucoup des codes du manga moderne, comme les grands yeux très expressifs.", d: 3, n: 7 },
    { q: "Quel employé gaffeur, créé par Franquin, travaille au journal Spirou ?", o: ["Gaston Lagaffe", "Obélix", "Le capitaine Haddock"], x: "Gaston invente des machines farfelues et fait souvent la sieste au bureau.", d: 3, n: 6 },
    { q: "Quelle entreprise française a créé la série Assassin's Creed ?", o: ["Ubisoft", "Nintendo", "Rockstar Games"], x: "Le premier Assassin's Creed a été développé au Canada, au studio Ubisoft Montréal.", n: 3 },
    { q: "En quelle année est sorti le premier Assassin's Creed ?", o: ["2007", "1997", "2017"], s: [/ (deux mille sept|2007) /, / (quatre vingt dix sept|1997) /, / (deux mille dix sept|2017) /], x: "Il est sorti en deux mille sept. Son héros, Altaïr, vit au temps des croisades, au douzième siècle.", d: 3, n: 7 },
    { q: "Qui a été le directeur créatif du premier Assassin's Creed ?", o: ["Patrice Désilets", "Shigeru Miyamoto", "Hideo Kojima"], x: "Patrice Désilets, un Québécois, avait auparavant travaillé sur Prince of Persia : Les Sables du temps.", d: 3, n: 8 },
    { q: "Dans quel pays se déroule Assassin's Creed Origins ?", o: ["En Égypte antique", "Au Japon", "En Angleterre"], x: "Le héros, Bayek, vit au temps de Cléopâtre. On peut même y escalader les pyramides de Gizeh.", n: 4 },
    { q: "Dans quelle époque se déroule Assassin's Creed Odyssey ?", o: ["La Grèce antique", "La Révolution française", "Le Far West"], x: "On y incarne Kassandra ou Alexios, pendant la guerre entre Athènes et Sparte, au cinquième siècle avant notre ère.", n: 4 },
    { q: "Quel peuple est au cœur d'Assassin's Creed Valhalla ?", o: ["Les Vikings", "Les Aztèques", "Les Romains"], x: "Le héros, Eivor, quitte la Norvège pour s'installer en Angleterre, au neuvième siècle.", n: 3 },
    { q: "Dans quelle ville se déroule Assassin's Creed Mirage ?", o: ["Bagdad", "Paris", "Venise"], x: "Le héros, Basim, vit à Bagdad au neuvième siècle, à l'époque où la ville était l'une des plus grandes cités du monde.", d: 3, n: 7 },
    { q: "Dans quelle ville se déroule Assassin's Creed Unity ?", o: ["Paris", "Londres", "Rome"], x: "On y vit la Révolution française aux côtés du héros, Arno. On peut même grimper sur Notre-Dame.", n: 3 },
    { q: "Dans quel pays vit Ezio, le héros d'Assassin's Creed Deux ?", o: ["En Italie", "En Égypte", "Au Japon"], x: "Ezio Auditore vit à Florence et à Venise, pendant la Renaissance. Il y croise même Léonard de Vinci.", d: 3, n: 6 },
    { q: "Combien de frères Guillemot ont fondé Ubisoft ?", o: ["Cinq", "Deux", "Trois"], s: [/ (cinq|5) /, / (deux|2) /, / (trois|3) /], x: "Les cinq frères Guillemot ont fondé Ubisoft en mille neuf cent quatre-vingt-six.", d: 3, n: 8 },
    { q: "Dans quelle région française Ubisoft est-elle née ?", o: ["En Bretagne", "En Provence", "En Alsace"], x: "La famille Guillemot vient de Carentoir, dans le Morbihan. Ubisoft est devenu l'un des plus grands éditeurs de jeux vidéo au monde.", d: 3, n: 6 },
    { q: "Quels drôles de lapins qui crient sont des héros d'Ubisoft ?", o: ["Les Lapins crétins", "Les Razmoket", "Les Minions"], x: "Les Lapins crétins sont apparus dans un jeu de Rayman, avant d'avoir leurs propres jeux et leur propre série.", k: 1, n: 2 },
    { q: "Quel héros sans bras ni jambes a été créé chez Ubisoft par Michel Ancel ?", o: ["Rayman", "Kirby", "Sonic"], x: "Rayman, sorti en mille neuf cent quatre-vingt-quinze, a des mains et des pieds qui flottent, sans être reliés à son corps.", k: 1, n: 2 },
    { q: "Quel jeu de danse d'Ubisoft fait bouger toute la famille ?", o: ["Just Dance", "Guitar Hero", "Tetris"], x: "Dans Just Dance, on imite les mouvements des danseurs qui apparaissent à l'écran.", k: 1, n: 2 },
    { q: "Quelle entreprise crée les jeux Grand Theft Auto et Red Dead Redemption ?", o: ["Rockstar Games", "Ubisoft", "Nintendo"], x: "Ces jeux sont réservés aux adultes. Red Dead Redemption se déroule dans l'Ouest américain, au temps des cow-boys.", n: 4 },
    { q: "Dans quel pays la série Grand Theft Auto a-t-elle été créée ?", o: ["En Écosse", "Au Japon", "En France"], x: "Le premier jeu a été créé par le studio DMA Design, à Dundee, en Écosse. Ce studio s'appelle aujourd'hui Rockstar North.", d: 3, n: 7 },
    { q: "Quelle entreprise publie la série Call of Duty ?", o: ["Activision", "Nintendo", "Ubisoft"], x: "Le premier Call of Duty, sorti en deux mille trois, se déroulait pendant la Seconde Guerre mondiale. Ces jeux sont destinés aux adultes.", n: 4 },
    { q: "Quel créateur japonais a imaginé Mario et Zelda ?", o: ["Shigeru Miyamoto", "Satoshi Tajiri", "Hideo Kojima"], x: "Shigeru Miyamoto, chez Nintendo, a aussi créé Donkey Kong. Pour Zelda, il s'est inspiré de ses explorations d'enfant dans la campagne japonaise.", n: 4 },
    { q: "Dans quel jeu Mario est-il apparu pour la première fois ?", o: ["Donkey Kong", "Super Mario Bros", "Mario Kart"], x: "En mille neuf cent quatre-vingt-un, il s'appelait Jumpman et devait sauver une jeune femme enlevée par un grand singe.", d: 3, n: 5 },
    { q: "Quel était le métier de Mario à ses débuts, avant de devenir plombier ?", o: ["Charpentier", "Cuisinier", "Policier"], x: "Mario a d'abord été charpentier. Il est devenu plombier dans Mario Bros, en mille neuf cent quatre-vingt-trois, où des créatures sortaient de tuyaux.", d: 3, n: 6 },
    { q: "Quel dinosaure vert Mario chevauche-t-il ?", o: ["Yoshi", "Bowser", "Kirby"], x: "Yoshi peut avaler ses ennemis avec sa longue langue. Bowser, lui, est le grand méchant à carapace.", k: 1, n: 2 },
    { q: "Comment s'appelle le grand méchant que Mario affronte ?", o: ["Bowser", "Ganon", "Docteur Eggman"], x: "Bowser est le roi des Koopas, une sorte de tortue géante à carapace piquante. Docteur Eggman est l'ennemi de Sonic.", k: 1, n: 2 },
    { q: "Qui a créé Minecraft ?", o: ["Markus Persson, surnommé Notch", "Bill Gates", "Satoshi Tajiri"], x: "Ce programmeur suédois a créé Minecraft avec son studio Mojang. Microsoft a racheté Mojang en deux mille quatorze.", n: 4 },
    { q: "De quel pays vient Minecraft ?", o: ["De Suède", "Du Japon", "Des États-Unis"], x: "Minecraft a été créé à Stockholm, en Suède.", n: 4 },
    { q: "Qui a inventé Tetris ?", o: ["Alexeï Pajitnov", "Shigeru Miyamoto", "Markus Persson"], x: "Cet informaticien russe l'a créé à Moscou en mille neuf cent quatre-vingt-quatre. Le nom mélange tétra, qui veut dire quatre en grec, et tennis, son sport préféré.", n: 4 },
    { q: "De combien de carrés est faite chaque pièce de Tetris ?", o: ["Quatre", "Trois", "Cinq"], s: [/ (quatre|4) /, / (trois|3) /, / (cinq|5) /], x: "Il existe sept formes différentes, toutes faites de quatre carrés.", k: 1, n: 2 },
    { q: "En quelle année la première PlayStation est-elle sortie au Japon ?", o: ["1994", "1984", "2004"], s: [/ (quatre vingt quatorze|1994) /, / (quatre vingt quatre|1984) /, / (deux mille quatre|2004) /], x: "Sony l'a lancée en décembre mille neuf cent quatre-vingt-quatorze. Ses jeux étaient sur CD.", d: 3, n: 6 },
    { q: "Quel studio japonais a créé les jeux Street Fighter et Resident Evil ?", o: ["Capcom", "Nintendo", "Ubisoft"], x: "Capcom est une entreprise d'Osaka. Resident Evil est un jeu d'horreur, réservé aux adultes.", d: 3, n: 5 },
    { q: "Quelle petite boule rose avale ses ennemis pour copier leurs pouvoirs ?", o: ["Kirby", "Pac-Man", "Yoshi"], x: "Kirby est un héros de Nintendo, créé par Masahiro Sakurai.", k: 1, n: 2 },
    { q: "Quel jeu d'arcade japonais de mille neuf cent soixante-dix-huit faisait tirer sur des extraterrestres ?", o: ["Space Invaders", "Pong", "Pac-Man"], x: "Dans Space Invaders, les envahisseurs descendent de plus en plus vite vers le joueur.", d: 3, n: 5 },
    { q: "Dans quel jeu fait-on vivre de petits personnages, en leur construisant une maison ?", o: ["Les Sims", "Tetris", "Pong"], x: "Les Sims ont été imaginés par l'Américain Will Wright.", k: 1, n: 2 },
    { q: "Quel studio français a créé Dofus, un jeu de rôle en ligne ?", o: ["Ankama", "Ubisoft", "Capcom"], x: "Ankama est installé à Roubaix, dans le nord de la France.", d: 3, n: 7 },
    { q: "Quelle console de Nintendo peut se jouer sur la télé ou comme console portable ?", o: ["La Switch", "La Game Boy", "La Wii"], x: "La première Switch est sortie en deux mille dix-sept. On peut détacher ses manettes, les Joy-Con.", k: 1, n: 2 },
    { q: "Dans quel pays le papier a-t-il été inventé ?", o: ["En Chine", "En Égypte", "En France"], x: "Selon la tradition, un fonctionnaire chinois nommé Cai Lun l'a perfectionné il y a près de deux mille ans, avec des écorces, des chiffons et des fibres de plantes. Les Égyptiens, eux, écrivaient sur du papyrus.", n: 3 },
    { q: "Qui a inventé le stylo à bille moderne ?", o: ["László Bíró", "Thomas Edison", "Gutenberg"], x: "Ce journaliste hongrois l'a fait breveter à la fin des années trente. En anglais, on dit encore un biro pour désigner un stylo bille.", d: 3, n: 6 },
    { q: "Quel Français a rendu le stylo bille très populaire, avec le Bic Cristal ?", o: ["Marcel Bich", "Louis Lumière", "Gustave Eiffel"], x: "En mille neuf cent cinquante, il a lancé le Bic Cristal, simple et bon marché. C'est l'un des stylos les plus vendus au monde.", n: 4 },
    { q: "À qui attribue-t-on l'invention du téléphone, en mille huit cent soixante-seize ?", o: ["Alexander Graham Bell", "Thomas Edison", "Louis Braille"], x: "Graham Bell a déposé le brevet du téléphone en mille huit cent soixante-seize. D'autres inventeurs, comme l'Italien Antonio Meucci, avaient travaillé sur des idées proches.", n: 3 },
    { q: "Qui a mis au point une ampoule électrique durable, vers mille huit cent soixante-dix-neuf ?", o: ["Thomas Edison", "Alexander Graham Bell", "Isaac Newton"], x: "Edison n'est pas le seul inventeur de l'ampoule : l'Anglais Joseph Swan y travaillait aussi. Mais Edison l'a rendue pratique et durable, et il a fait installer l'électricité dans les villes.", n: 3 },
    { q: "Que contient une ampoule à incandescence pour faire de la lumière ?", o: ["Un fin filament qui chauffe", "Un petit feu de bois", "Des lucioles"], x: "Le courant fait chauffer le filament jusqu'à ce qu'il devienne blanc et brillant. Les ampoules LED, plus économes, fonctionnent autrement.", k: 1, n: 2 },
    { q: "Avant le réfrigérateur, comment gardait-on les aliments au frais ?", o: ["Avec des blocs de glace", "Dans le four", "Au soleil"], x: "On rangeait la glace dans des glacières, et on la livrait même à domicile. Le réfrigérateur électrique s'est répandu dans les maisons au vingtième siècle.", k: 1, n: 2 },
    { q: "Quel confiseur français a inventé la conservation des aliments dans des bocaux chauffés ?", o: ["Nicolas Appert", "Louis Pasteur", "Antoine Parmentier"], x: "Au début du dix-neuvième siècle, Appert enfermait les aliments dans des bocaux bien fermés, puis les faisait chauffer. On appelle ce procédé l'appertisation.", d: 3, n: 7 },
    { q: "Comment l'idée du four à micro-ondes est-elle née ?", o: ["Une barre chocolatée a fondu près d'un appareil radar", "Un cuisinier a fait tomber son four", "Lors d'un concours de cuisine"], x: "Dans les années quarante, l'ingénieur américain Percy Spencer a remarqué que son chocolat fondait près d'un appareil à micro-ondes. Il a eu l'idée d'en faire un four.", d: 3, n: 6 },
    { q: "De quelle ville française viendrait le nom du tissu denim, utilisé pour les jeans ?", o: ["De Nîmes", "De Lyon", "De Lille"], x: "Denim viendrait de : de Nîmes, une ville du sud de la France connue pour sa toile solide.", d: 3, n: 5 },
    { q: "Quel marchand a fabriqué les premiers jeans à rivets, en Californie ?", o: ["Levi Strauss", "Henry Ford", "Coco Chanel"], x: "En mille huit cent soixante-treize, Levi Strauss et le tailleur Jacob Davis ont renforcé les poches des pantalons de travail avec des rivets en métal.", n: 4 },
    { q: "Comment est née l'idée du Post-it ?", o: ["Grâce à une colle qui collait mal", "Grâce à un timbre-poste", "En jouant aux cartes"], x: "Un chimiste américain avait inventé une colle très faible. Un collègue s'en est servi pour faire des marque-pages qui ne tombaient pas de son livre de chants.", d: 3, n: 6 },
    { q: "Que veulent dire les mots danois leg godt, à l'origine du nom Lego ?", o: ["Joue bien", "Petite brique", "Construis vite"], x: "Lego a été fondé au Danemark par un menuisier, Ole Kirk Christiansen. Les premiers jouets Lego étaient en bois.", n: 4 },
    { q: "Qui a inventé le célèbre casse-tête en forme de cube aux faces colorées ?", o: ["Ernő Rubik", "Alexeï Pajitnov", "Charles Darrow"], x: "Ce professeur d'architecture hongrois l'a inventé en mille neuf cent soixante-quatorze. Il lui a fallu environ un mois pour réussir à le résoudre lui-même.", d: 3, n: 6 },
    { q: "Qui a inventé le code fait de points et de traits pour envoyer des messages ?", o: ["Samuel Morse", "Louis Braille", "Graham Bell"], x: "Le code Morse servait à envoyer des messages par le télégraphe. Le signal de détresse SOS s'écrit : trois points, trois traits, trois points.", n: 4 },
    { q: "Quel Italien est l'un des pionniers de la radio ?", o: ["Guglielmo Marconi", "Alessandro Volta", "Galilée"], x: "Au tout début du vingtième siècle, Marconi a réussi à envoyer un signal radio à travers l'océan Atlantique.", d: 3, n: 6 },
    { q: "De quel pays venait Anders Celsius, qui a créé l'échelle de température en degrés Celsius ?", o: ["De Suède", "D'Italie", "De France"], x: "Cet astronome suédois a proposé cent degrés entre la glace qui fond et l'eau qui bout. Curieusement, dans sa version d'origine, l'échelle était à l'envers !", d: 3, n: 6 },
    { q: "Dans quel pays les lunettes de vue ont-elles été inventées, à la fin du treizième siècle ?", o: ["En Italie", "En Chine", "Aux États-Unis"], x: "Les premières lunettes étaient faites de deux loupes reliées, posées sur le nez. Elles aidaient notamment les moines à lire.", d: 3, n: 6 },
    { q: "Quel aliment doit son nom à un comte anglais qui ne voulait pas quitter sa table de jeu ?", o: ["Le sandwich", "Le hamburger", "Le croissant"], x: "Selon la légende, le comte de Sandwich demandait de la viande entre deux tranches de pain, pour manger sans arrêter de jouer aux cartes.", k: 1, n: 2 },
    { q: "Quel petit objet en bois permet d'allumer un feu en le frottant ?", o: ["L'allumette", "La loupe", "Le crayon"], x: "Les allumettes à friction ont été inventées au dix-neuvième siècle. Les allumettes de sûreté, qui ne s'allument que sur leur boîte, viennent de Suède.", k: 1, n: 1 },
    { q: "Qu'a inventé Elisha Otis, ce qui a permis de construire de très hauts immeubles ?", o: ["Un frein de sécurité pour ascenseur", "Le béton", "L'escalier roulant"], x: "Avec son frein, l'ascenseur ne tombe plus si le câble casse. Les gratte-ciel sont alors devenus possibles.", d: 3, n: 7 },
    { q: "Dans quel pays le code QR, ce carré de petits points noirs et blancs, a-t-il été inventé ?", o: ["Au Japon", "Aux États-Unis", "En Allemagne"], x: "Il a été créé en mille neuf cent quatre-vingt-quatorze par une entreprise japonaise, pour suivre les pièces de voitures dans les usines.", d: 3, n: 7 },
    { q: "Quel peuple a inventé la boussole ?", o: ["Les Chinois", "Les Romains", "Les Vikings"], x: "Les Chinois ont découvert qu'une aiguille aimantée s'oriente vers le nord. La boussole a ensuite aidé les grands navigateurs à se repérer en mer.", k: 1, n: 2 },
    { q: "Quelles sont les quatre grandes inventions de la Chine ancienne ?", o: ["Le papier, l'imprimerie, la boussole et la poudre", "La roue, le feu, l'arc et la voile", "Le télescope, l'horloge, le piano et le vélo"], x: "Ces quatre inventions chinoises se sont ensuite répandues dans le reste du monde, et l'ont profondément transformé.", d: 3, n: 5 },
    { q: "Comment écrivait-on avant le stylo bille ?", o: ["Avec une plume trempée dans l'encre", "Avec un feutre", "Avec un clavier"], x: "On trempait une plume d'oie, puis une plume en métal, dans un encrier. Il fallait faire attention aux taches !", k: 1, n: 2 },
    { q: "Quel tailleur français a inventé une machine à coudre, en mille huit cent trente ?", o: ["Barthélemy Thimonnier", "Louis Lumière", "Denis Papin"], x: "Des tailleurs, qui craignaient de perdre leur travail, ont saccagé son atelier.", d: 3, n: 7 },
    { q: "Quel savant français a inventé l'ancêtre de l'autocuiseur, au dix-septième siècle ?", o: ["Denis Papin", "Louis Pasteur", "Blaise Pascal"], x: "Sa marmite, appelée digesteur, cuisait les aliments sous pression. Elle avait déjà une soupape de sécurité.", n: 4 },
    { q: "Qu'est-ce qu'une ampoule LED consomme, par rapport à une vieille ampoule à filament ?", o: ["Beaucoup moins d'électricité", "Beaucoup plus d'électricité", "Exactement autant"], x: "Une ampoule LED consomme plusieurs fois moins d'énergie qu'une ampoule à incandescence, et elle dure bien plus longtemps.", k: 1, n: 2 },
    { q: "Avant les montres, quel objet utilisait l'ombre du Soleil pour donner l'heure ?", o: ["Le cadran solaire", "Le sablier", "La boussole"], x: "L'ombre d'un bâton tourne avec le Soleil au fil de la journée. Le sablier, lui, mesure une durée.", k: 1, n: 2 },
    { q: "Quel inventeur écossais a fait l'une des premières démonstrations de la télévision ?", o: ["John Logie Baird", "Thomas Edison", "Guglielmo Marconi"], x: "C'était à Londres, en mille neuf cent vingt-six. Ses images étaient floues et toutes petites.", d: 3, n: 7 },
    { q: "Quel procédé, qui consiste à chauffer un aliment pour tuer les microbes, porte le nom d'un savant français ?", o: ["La pasteurisation", "La curiethérapie", "La lumièrisation"], x: "Louis Pasteur l'a mise au point d'abord pour conserver le vin et la bière. Aujourd'hui, on pasteurise aussi le lait.", n: 4 },
    { q: "Quel objet a-t-on inventé pour se laver les dents, d'abord avec des poils d'animaux ?", o: ["La brosse à dents", "Le peigne", "Le pinceau"], x: "Les premières brosses à dents à poils sont apparues en Chine, avec des poils de porc. Avant, on se frottait les dents avec des brindilles mâchées.", k: 1, n: 2 },
    { q: "Quel sculpteur de la Renaissance a réalisé la statue de David, à Florence ?", o: ["Michel-Ange", "Auguste Rodin", "Auguste Bartholdi"], x: "Michel-Ange l'a sculptée dans un seul bloc de marbre, au début du seizième siècle. Elle mesure plus de cinq mètres de haut.", n: 4 },
    { q: "De quel pays vient la K-pop ?", o: ["De Corée du Sud", "Du Japon", "De Chine"], x: "Le K veut dire Korea, la Corée en anglais. Ce style mêle chant, danses très travaillées et clips colorés.", k: 1, n: 2 },
    { q: "Quel chant religieux, sans instruments, était chanté par les moines au Moyen Âge ?", o: ["Le chant grégorien", "Le rap", "Le jazz"], x: "Il porte le nom du pape Grégoire le Grand, même si ces chants ont surtout été rassemblés après lui.", n: 4 },
    { q: "Quel art japonais consiste à plier du papier pour créer des formes ?", o: ["L'origami", "Le karaoké", "Le bonsaï"], x: "Le bonsaï, lui, est l'art de cultiver des arbres miniatures, et le karaoké celui de chanter sur une musique enregistrée.", k: 1, n: 2 },
    { q: "Quel instrument à cordes est typique de la musique classique indienne ?", o: ["Le sitar", "La cornemuse", "Le banjo"], x: "Le musicien Ravi Shankar a fait connaître le sitar dans le monde entier, notamment auprès des Beatles.", d: 3, n: 6 },
    { q: "Quel peintre a représenté Vénus sortant de la mer, debout sur un coquillage ?", o: ["Botticelli", "Picasso", "Monet"], x: "La Naissance de Vénus a été peinte à Florence, au quinzième siècle. On peut l'admirer au musée des Offices.", d: 3, n: 6 },
    { q: "Pour un botaniste, qu'est-ce que la banane ?", o: ["Une baie", "Une noix", "Un agrume"], x: "Pour les botanistes, la banane est une baie : un fruit charnu né d'une seule fleur. Les bananes du commerce n'ont presque plus de graines, juste de petits points noirs au centre.", d: 3, n: 5 },
    { q: "Sur quoi poussent les bananes ?", o: ["Sur une plante herbacée géante, le bananier", "Sur un palmier", "Sur un arbre au tronc en bois dur"], x: "Le bananier n'est pas un arbre : son faux tronc est fait de feuilles enroulées les unes dans les autres, sans bois. C'est l'une des plus grandes herbes du monde.", n: 3 },
    { q: "D'où viennent les bananes, à l'origine ?", o: ["D'Asie du Sud-Est et de Nouvelle-Guinée", "Des Antilles", "Du Brésil"], x: "Le bananier a été domestiqué en Nouvelle-Guinée et en Asie du Sud-Est. Il a ensuite voyagé vers l'Afrique, puis vers les Amériques.", d: 3, n: 6 },
    { q: "Quel minéral trouve-t-on en bonne quantité dans la banane ?", o: ["Le potassium", "L'iode", "Le mercure"], x: "La banane apporte du potassium, utile au fonctionnement des muscles et du cœur, et des sucres qui donnent de l'énergie. C'est un en-cas apprécié des sportifs.", n: 4 },
    { q: "De quel pays le kiwi est-il originaire ?", o: ["La Chine", "La Nouvelle-Zélande", "Le Brésil"], x: "Le kiwi vient de Chine, où on l'appelait groseille de Chine. La Nouvelle-Zélande l'a cultivé en grand et l'a rebaptisé du nom de son oiseau national.", n: 3 },
    { q: "Lequel de ces fruits contient en général plus de vitamine C que l'orange ?", o: ["Le kiwi", "La banane", "La pomme"], x: "Un kiwi contient souvent plus de vitamine C qu'une orange de même poids. La vitamine C aide le corps à se défendre et à cicatriser.", k: 1, n: 2 },
    { q: "Où se trouvent les petits grains de la fraise ?", o: ["Sur sa peau, à l'extérieur", "Au centre, dans un noyau", "Elle n'en a pas"], x: "Les petits grains sur la fraise sont ses vrais fruits, appelés akènes, et chacun contient une graine. La partie rouge et sucrée est un réceptacle gonflé.", k: 1, n: 2 },
    { q: "Nos grosses fraises sont nées d'un croisement entre deux fraisiers venus de quel continent ?", o: ["D'Amérique", "D'Afrique", "D'Australie"], x: "Au dix-huitième siècle, un Français nommé Frézier a rapporté un fraisier du Chili. Croisé en Europe avec un fraisier d'Amérique du Nord, il a donné l'ancêtre de nos grosses fraises.", d: 3, n: 7 },
    { q: "Pour un botaniste, laquelle de ces plantes donne un fruit ?", o: ["L'avocat", "La carotte", "Le poireau"], x: "L'avocat se forme à partir de la fleur et contient un gros noyau : c'est un fruit. On le mange pourtant souvent salé, comme un légume.", k: 1, n: 2 },
    { q: "D'où vient l'avocat ?", o: ["Du Mexique et d'Amérique centrale", "D'Inde", "D'Espagne"], x: "Les peuples du Mexique et d'Amérique centrale cultivaient l'avocat il y a des milliers d'années. Son nom vient du mot ahuacatl, dans la langue des Aztèques.", n: 4 },
    { q: "Dans quelle région du monde la mangue a-t-elle d'abord été cultivée ?", o: ["En Inde et en Asie du Sud", "En Amérique du Sud", "En Australie"], x: "La mangue est cultivée en Inde depuis des milliers d'années. C'est le fruit national de l'Inde, qui en est le premier producteur au monde.", n: 4 },
    { q: "Comment pousse l'ananas ?", o: ["Au sol, au cœur d'une plante basse", "En haut d'un grand palmier", "Sous la terre, comme une pomme de terre"], x: "L'ananas pousse au milieu d'une plante basse aux feuilles piquantes. Il vient d'Amérique du Sud, et il faut plus d'un an pour obtenir un seul fruit.", k: 1, n: 2 },
    { q: "Qu'est-ce qu'un ananas, en réalité ?", o: ["Des dizaines de petits fruits soudés ensemble", "Une seule grosse baie", "Une pomme de pin géante"], x: "Chaque petite case de l'écorce de l'ananas correspond à une fleur. Les fruits de toutes ces fleurs se soudent pour former un seul gros fruit, qu'on appelle un fruit composé.", n: 4 },
    { q: "Qu'y a-t-il à l'intérieur d'une grenade ?", o: ["Des centaines de graines rouges et juteuses", "Un gros noyau", "Une pulpe blanche sans graines"], x: "La grenade contient des centaines de graines entourées d'une pulpe rouge et juteuse. On la cultive depuis l'Antiquité, de l'Iran jusqu'aux bords de la Méditerranée.", k: 1, n: 2 },
    { q: "Comment s'appelle la récolte du raisin ?", o: ["Les vendanges", "La moisson", "La fenaison"], x: "Les vendanges ont lieu à la fin de l'été ou au début de l'automne. La moisson, c'est la récolte des céréales, et la fenaison celle du foin.", k: 1, n: 1 },
    { q: "Quel fruit rouge, à longue queue, pousse sur un arbre au début de l'été ?", o: ["La cerise", "La fraise", "La framboise"], x: "La cerise pousse sur le cerisier et se récolte en mai et en juin. Comme la prune, la pêche et l'abricot, elle a un noyau dur : ce sont des fruits à noyau.", k: 1, n: 1 },
    { q: "Pourquoi la chair de certaines poires craque-t-elle un peu sous la dent ?", o: ["À cause de petites cellules dures, appelées cellules pierreuses", "À cause de grains de sable", "À cause de sucre cristallisé"], x: "Les poires contiennent de petits amas de cellules aux parois très dures, appelées cellules pierreuses. Ce sont elles qui donnent cette texture un peu granuleuse.", d: 3, n: 7 },
    { q: "D'où vient la pêche, que les Romains appelaient pourtant pomme de Perse ?", o: ["De Chine", "D'Iran", "D'Italie"], x: "La pêche a été domestiquée en Chine. Elle est arrivée en Europe en passant par la Perse, l'Iran actuel : c'est pour ça que les Romains croyaient qu'elle venait de là-bas.", d: 3, n: 6 },
    { q: "Quel pigment orange de l'abricot et de la carotte notre corps transforme-t-il en vitamine A ?", o: ["Le bêta-carotène", "La chlorophylle", "La mélanine"], x: "Le bêta-carotène donne leur couleur orange à la carotte, à l'abricot ou à la mangue. Notre corps le transforme en vitamine A, utile pour la vue et la peau.", n: 4 },
    { q: "Une olive verte et une olive noire peuvent-elles venir du même arbre ?", o: ["Oui, la noire est simplement plus mûre", "Non, ce sont deux arbres différents", "Non, l'olive noire pousse sous la terre"], x: "L'olive est verte avant de mûrir, puis elle devient violette et noire. Attention : certaines olives noires en conserve sont noircies par un procédé industriel.", k: 1, n: 2 },
    { q: "Pourquoi ne mange-t-on pas les olives directement cueillies sur l'arbre ?", o: ["Elles sont très amères", "Elles sont trop dures pour être mâchées", "Elles sont pleines d'eau de mer"], x: "Les olives crues sont très amères. On les fait tremper longtemps dans de l'eau ou de la saumure, une eau très salée, pour les rendre bonnes à manger.", k: 1, n: 2 },
    { q: "Quel fruit sec ressemble à un petit cerveau ?", o: ["La noix", "L'amande", "La noisette"], x: "Le cerneau de noix ressemble à un petit cerveau. La noix est riche en bonnes graisses, appelées oméga trois.", k: 1, n: 1 },
    { q: "L'amandier est un proche cousin de quel arbre fruitier ?", o: ["Le pêcher", "Le pommier", "Le bananier"], x: "L'amandier est un cousin du pêcher et de l'abricotier. L'amande qu'on mange est la graine cachée dans le noyau de son fruit.", d: 3, n: 6 },
    { q: "De quelle couleur est l'intérieur de la pistache ?", o: ["Vert", "Blanc", "Rouge"], x: "La pistache est verte, souvent recouverte d'une fine peau violacée. Le pistachier pousse dans les régions chaudes et sèches, comme l'Iran ou la Turquie.", k: 1, n: 2 },
    { q: "Pourquoi la coque de la pistache est-elle souvent entrouverte ?", o: ["Elle se fend toute seule en mûrissant", "On la coupe à la machine", "Les oiseaux la percent"], x: "En mûrissant, la coque de la pistache se fend naturellement. Ça facilite la récolte, et aussi la dégustation !", k: 1, n: 2 },
    { q: "Où se trouvent les fleurs du figuier ?", o: ["Cachées à l'intérieur de la figue", "Sur les feuilles", "Sur les racines"], x: "La figue est une petite poche presque fermée, tapissée de minuscules fleurs à l'intérieur. Certaines variétés sont pollinisées par une petite guêpe qui se glisse dedans.", d: 3, n: 5 },
    { q: "Quel fruit, cultivé autour de la Méditerranée depuis l'Antiquité, se mange frais ou séché ?", o: ["La figue", "La mangue", "Le kiwi"], x: "Le figuier est l'un des plus anciens arbres cultivés, au Proche-Orient. La figue se mange fraîche à la fin de l'été, ou séchée toute l'année.", k: 1, n: 2 },
    { q: "Sur quel arbre poussent les dattes ?", o: ["Le palmier dattier", "Le cocotier", "L'olivier"], x: "Le palmier dattier pousse dans les oasis du Sahara et du Moyen-Orient. Les dattes, très sucrées, donnent beaucoup d'énergie et se conservent longtemps.", k: 1, n: 1 },
    { q: "Dans quel pays d'Afrique du Nord cultive-t-on la célèbre datte Deglet Nour ?", o: ["L'Algérie", "Le Sénégal", "Le Kenya"], x: "La Deglet Nour pousse surtout dans les oasis d'Algérie et de Tunisie. Son nom veut dire doigt de lumière, car elle est presque translucide à contre-jour.", n: 4 },
    { q: "Quel fruit acide, venu d'Asie, sert à faire la citronnade ?", o: ["Le citron", "La pomme", "La fraise"], x: "Le citron vient du pied de l'Himalaya, en Asie. Son jus acide est riche en vitamine C et parfume de nombreuses recettes, sucrées ou salées.", k: 1, n: 1 },
    { q: "Quelle vitamine trouve-t-on en abondance dans les oranges et les citrons ?", o: ["La vitamine C", "La vitamine D", "La vitamine K"], x: "Les agrumes sont riches en vitamine C. Notre corps ne sait pas la fabriquer ni la stocker longtemps : il faut en manger régulièrement.", k: 1, n: 1 },
    { q: "Quelle maladie des marins a été vaincue grâce aux citrons et aux agrumes ?", o: ["Le scorbut", "La peste", "La varicelle"], x: "Le scorbut vient d'un manque de vitamine C. Privés de fruits frais pendant des mois, les marins saignaient des gencives et s'affaiblissaient. Les agrumes les ont protégés.", n: 3 },
    { q: "D'où vient l'orange douce ?", o: ["De Chine et d'Asie du Sud-Est", "D'Espagne", "Du Maroc"], x: "L'orange douce vient du sud de la Chine. Les marchands portugais l'ont beaucoup répandue en Europe : en grec, l'orange se dit encore portokali, comme Portugal.", d: 3, n: 6 },
    { q: "Lequel de ces fruits n'est pas un agrume ?", o: ["La pêche", "La mandarine", "Le pamplemousse"], x: "Les agrumes, comme l'orange, le citron ou la mandarine, ont une peau parfumée et une chair en quartiers. La pêche, elle, est un fruit à noyau.", k: 1, n: 2 },
    { q: "D'où viennent les ancêtres sauvages de nos pommes ?", o: ["Des montagnes d'Asie centrale", "Des forêts du Canada", "De Normandie"], x: "Le principal ancêtre de nos pommes est un pommier sauvage des montagnes du Kazakhstan, en Asie centrale. Les caravanes de la route de la soie l'ont répandu vers l'Europe.", d: 3, n: 6 },
    { q: "Pourquoi une pomme flotte-t-elle dans l'eau ?", o: ["Elle contient beaucoup d'air", "Elle est creuse au milieu", "Sa peau est cirée"], x: "Environ un quart du volume d'une pomme est de l'air, caché entre ses cellules. Elle est donc plus légère que l'eau, et elle flotte.", k: 1, n: 2 },
    { q: "D'où vient la pastèque ?", o: ["D'Afrique", "D'Amérique", "D'Europe du Nord"], x: "La pastèque vient d'Afrique, où elle poussait dans des régions sèches. Les Égyptiens la cultivaient déjà. Elle contient plus de neuf dixièmes d'eau.", n: 4 },
    { q: "La noix de coco est-elle vraiment une noix ?", o: ["Non, c'est une drupe, comme la pêche", "Oui, une vraie noix", "Non, c'est une racine"], x: "Pour les botanistes, la noix de coco est une drupe : un fruit à noyau, comme la pêche ou la cerise. Elle peut flotter longtemps sur la mer, ce qui l'aide à voyager d'île en île.", n: 4 },
    { q: "Quel petit fruit bleu des montagnes colore la langue quand on en mange ?", o: ["La myrtille", "La groseille", "La framboise"], x: "La myrtille sauvage pousse dans les sous-bois de montagne. Ses pigments bleus, appelés anthocyanes, colorent la langue et les doigts.", k: 1, n: 1 },
    { q: "Pourquoi une framboise est-elle creuse quand on la cueille ?", o: ["Elle se détache de son support blanc, qui reste sur la tige", "Un ver l'a mangée", "Elle pousse autour d'une branche"], x: "La framboise est faite de dizaines de petites billes, chacune avec sa graine. En la cueillant, on la détache de son réceptacle, le petit cône blanc qui reste sur la plante. La mûre, elle, le garde.", d: 3, n: 6 },
    { q: "Qu'est-ce qu'un pruneau ?", o: ["Une prune séchée", "Une petite pomme", "Un raisin noir"], x: "Le pruneau est une prune séchée. La ville d'Agen, dans le Sud-Ouest, est célèbre pour ses pruneaux.", k: 1, n: 1 },
    { q: "Quelle différence y a-t-il entre la châtaigne et le marron d'Inde ?", o: ["La châtaigne se mange, le marron d'Inde est toxique", "Ce sont deux noms du même fruit", "Le marron d'Inde est plus sucré"], x: "La châtaigne vient du châtaignier. Le marron d'Inde, fruit du marronnier des parcs, ne se mange pas. Les marrons glacés, eux, sont faits avec de grosses châtaignes !", n: 3 },
    { q: "Quel petit fruit sec sert à faire la pâte à tartiner au chocolat ?", o: ["La noisette", "La noix de coco", "La cacahuète"], x: "La noisette pousse sur le noisetier, un arbuste de nos haies. La Turquie produit la plus grande partie des noisettes du monde.", k: 1, n: 1 },
    { q: "Pourquoi met-on parfois un avocat près d'une banane pour le faire mûrir ?", o: ["La banane libère un gaz, l'éthylène, qui accélère le mûrissement", "La banane le réchauffe", "La banane lui donne son sucre"], x: "L'éthylène est une hormone végétale libérée par certains fruits mûrs, comme la banane ou la pomme. Elle déclenche le mûrissement des fruits voisins.", d: 3, n: 6 },
    { q: "Où pousse la cacahuète ?", o: ["Sous la terre", "Dans un arbre", "Dans l'eau"], x: "Après la floraison, la tige de l'arachide s'enfonce dans le sol, où les gousses mûrissent. La cacahuète est une légumineuse, cousine du haricot et du pois.", k: 1, n: 2 },
    { q: "Quelle partie du gingembre utilise-t-on en cuisine ?", o: ["Son rhizome, une tige souterraine", "Ses fleurs", "Ses graines"], x: "Ce qu'on appelle racine de gingembre est en fait un rhizome, une tige qui pousse sous la terre. Il vient d'Asie et donne un goût piquant aux plats.", n: 4 },
    { q: "Où le maïs a-t-il été domestiqué ?", o: ["Au Mexique", "En Chine", "En Égypte"], x: "Le maïs a été domestiqué au Mexique il y a environ neuf mille ans, à partir d'une plante sauvage appelée téosinte. Les Européens l'ont découvert après le voyage de Christophe Colomb.", n: 4 },
    { q: "Pourquoi les grains de maïs éclatent-ils pour faire du pop-corn ?", o: ["L'eau du grain se change en vapeur et fait éclater l'enveloppe", "Le sucre fond et gonfle", "Le grain se refroidit d'un coup"], x: "Chaque grain contient un peu d'eau. En chauffant, elle devient vapeur, la pression monte, et l'enveloppe dure finit par éclater : l'amidon gonfle alors en mousse blanche.", k: 1, n: 2 },
    { q: "De quoi le concombre est-il surtout composé ?", o: ["D'eau", "De sucre", "D'huile"], x: "Le concombre contient environ quatre-vingt-quinze pour cent d'eau. C'est pour ça qu'il est si rafraîchissant en été.", k: 1, n: 1 },
    { q: "La courgette fait partie de la même famille que...", o: ["La citrouille", "La carotte", "La pomme de terre"], x: "La courgette, la citrouille, le concombre et le melon sont tous des cucurbitacées. La courgette est en fait une petite courge cueillie jeune.", k: 1, n: 2 },
    { q: "D'où vient l'aubergine ?", o: ["D'Asie, notamment d'Inde", "D'Amérique", "D'Australie"], x: "L'aubergine a été domestiquée en Asie, notamment en Inde. Les marchands arabes l'ont apportée en Europe au Moyen Âge. C'est une cousine de la tomate et de la pomme de terre.", d: 3, n: 6 },
    { q: "Quelle partie de la carotte mange-t-on ?", o: ["Sa racine", "Sa tige", "Son fruit"], x: "La carotte est une racine qui stocke des réserves pour la plante. Sa couleur orange vient du bêta-carotène.", k: 1, n: 1 },
    { q: "Qu'est-ce que l'artichaut qu'on mange ?", o: ["Une fleur pas encore ouverte", "Une racine", "Un fruit"], x: "L'artichaut est un gros bouton de fleur, cueilli avant qu'il ne s'ouvre. Si on le laisse pousser, il donne une belle fleur violette, comme un chardon géant.", k: 1, n: 1 },
    { q: "D'où vient la tomate ?", o: ["D'Amérique du Sud et du Mexique", "D'Italie", "De Grèce"], x: "La tomate sauvage vient des Andes, et elle a été domestiquée au Mexique. Arrivée en Europe au seizième siècle, elle a longtemps été cultivée comme plante décorative, car on la croyait dangereuse.", n: 3 },
    { q: "Que mange-t-on quand on mange du brocoli ?", o: ["Des boutons de fleurs", "Des racines", "Des graines"], x: "Les petites boules du brocoli sont des boutons de fleurs. Si on les laisse pousser, ils s'ouvrent en petites fleurs jaunes. Le brocoli est riche en vitamine C et en vitamine K.", k: 1, n: 2 },
    { q: "Le brocoli, le chou-fleur et le chou de Bruxelles descendent tous de quelle plante sauvage ?", o: ["Le chou sauvage", "La laitue", "Le poireau"], x: "Toutes ces variétés viennent du chou sauvage des côtes européennes. Les jardiniers ont sélectionné tantôt les feuilles, tantôt les fleurs, tantôt les bourgeons.", d: 3, n: 6 },
    { q: "Comment poussent les choux de Bruxelles ?", o: ["Serrés le long d'une haute tige", "Sous la terre", "Dans les arbres"], x: "Les choux de Bruxelles sont des bourgeons qui poussent serrés tout le long d'une grande tige. Chaque petit chou est une boule de feuilles bien serrées.", k: 1, n: 2 },
    { q: "Quel légume est un symbole du pays de Galles ?", o: ["Le poireau", "Le chou", "La carotte"], x: "Le poireau est un emblème du pays de Galles, avec la jonquille. C'est un cousin de l'oignon et de l'ail.", n: 4 },
    { q: "Quels légumes sont de la même famille que l'oignon ?", o: ["L'ail et le poireau", "La carotte et le navet", "La tomate et l'aubergine"], x: "L'oignon, l'ail, le poireau, l'échalote et la ciboulette sont cousins. Leur goût piquant vient de substances qui contiennent du soufre.", n: 3 },
    { q: "Comment s'appellent les morceaux d'une tête d'ail ?", o: ["Des gousses", "Des quartiers", "Des pépins"], x: "Une tête d'ail est formée de plusieurs gousses. Chaque gousse plantée en terre peut donner une nouvelle tête d'ail.", k: 1, n: 1 },
    { q: "Un poivron vert et un poivron rouge, quelle différence ?", o: ["Le rouge est souvent un vert laissé mûrir plus longtemps", "Ce sont deux plantes très différentes", "Le rouge est teint"], x: "La plupart des poivrons sont verts avant d'être mûrs, puis deviennent rouges, jaunes ou orange selon la variété. Mûr, il est plus sucré et plus riche en vitamine C.", k: 1, n: 2 },
    { q: "Sur quel continent le poivron et le piment ont-ils été domestiqués ?", o: ["L'Amérique", "L'Asie", "L'Afrique"], x: "Piments et poivrons ont été domestiqués au Mexique et en Amérique du Sud. Christophe Colomb, qui cherchait le poivre des Indes, les a rapportés en Europe.", n: 3 },
    { q: "Quel légume creuse-t-on pour en faire une lanterne à Halloween ?", o: ["La citrouille", "Le poireau", "Le chou-fleur"], x: "On creuse des citrouilles pour en faire des lanternes. Autrefois, en Irlande, on utilisait plutôt des navets ou des betteraves.", k: 1, n: 1 },
    { q: "Où le haricot a-t-il été domestiqué ?", o: ["En Amérique", "En Chine", "En Égypte"], x: "Le haricot a été domestiqué en Amérique centrale et dans les Andes. Le haricot vert est la gousse cueillie jeune, avant que les graines ne grossissent.", d: 3, n: 6 },
    { q: "Quelles plantes les peuples d'Amérique cultivaient-ils ensemble, sous le nom des trois sœurs ?", o: ["Le maïs, le haricot et la courge", "Le blé, l'orge et le seigle", "Le riz, le thé et le soja"], x: "Le maïs sert de tuteur au haricot, le haricot enrichit la terre, et les larges feuilles de la courge gardent le sol humide. Une belle équipe !", d: 3, n: 5 },
    { q: "Quel objet doit son nom à la lentille, à cause de sa forme bombée ?", o: ["La lentille d'un appareil photo", "La raquette", "La boussole"], x: "Les lentilles optiques, bombées comme la graine, ont pris son nom. La lentille, elle, est une légumineuse riche en protéines et en fer.", n: 4 },
    { q: "Avec quelle graine prépare-t-on le houmous ?", o: ["Le pois chiche", "La lentille", "Le haricot rouge"], x: "Le houmous est une purée de pois chiches, de crème de sésame, d'huile d'olive et de citron. Le pois chiche a été domestiqué au Proche-Orient il y a des milliers d'années.", k: 1, n: 2 },
    { q: "Quelle partie de la pomme de terre mange-t-on ?", o: ["Un tubercule, une réserve qui pousse sous la terre", "Sa racine principale", "Son fruit"], x: "La pomme de terre est un tubercule : une tige souterraine gonflée de réserves. Les fruits de la plante, de petites boules vertes, sont toxiques et ne se mangent pas.", n: 3 },
    { q: "Pourquoi évite-t-on de manger les parties vertes d'une pomme de terre ?", o: ["Elles contiennent une substance toxique, la solanine", "Elles sont pleines de sable", "Elles sont trop sucrées"], x: "Exposée à la lumière, la pomme de terre verdit et fabrique de la solanine, qui peut rendre malade. On retire donc les parties vertes et les germes.", n: 3 },
    { q: "Quel pharmacien a fait connaître la pomme de terre en France, au dix-huitième siècle ?", o: ["Antoine Parmentier", "Louis Pasteur", "Antoine Lavoisier"], x: "Antoine Parmentier a montré que la pomme de terre était un aliment sain et nourrissant, utile contre les famines. Le hachis parmentier porte son nom.", n: 4 },
    { q: "Qui a rapporté la pomme de terre des Andes vers l'Europe ?", o: ["Les Espagnols", "Les Vikings", "Les Romains"], x: "Les conquistadors espagnols ont découvert la pomme de terre chez les peuples des Andes, au Pérou, au seizième siècle, et l'ont rapportée en Europe.", n: 4 },
    { q: "Selon la tradition, quelle ruse Parmentier a-t-il utilisée pour rendre la pomme de terre désirable ?", o: ["Faire garder son champ par des soldats, le jour seulement", "La vendre très cher", "La teindre en rouge"], x: "On raconte que son champ, près de Paris, était gardé par des soldats le jour, mais pas la nuit. Les curieux, persuadés que c'était précieux, venaient en voler !", d: 3, n: 7 },
    { q: "Quelle partie de la rhubarbe mange-t-on ?", o: ["Ses tiges", "Ses feuilles", "Ses racines"], x: "On mange les tiges de la rhubarbe, en tarte ou en compote. Ses grandes feuilles, elles, ne se mangent pas : elles contiennent beaucoup d'acide oxalique.", k: 1, n: 2 },
    { q: "Quel légume racine colore en rouge la soupe d'Europe de l'Est appelée bortsch ?", o: ["La betterave", "Le radis", "Le navet"], x: "La betterave rouge contient un pigment, la bétanine, qui teint fortement. Une autre variété, la betterave sucrière, sert à fabriquer du sucre.", n: 3 },
    { q: "Pourquoi dit-on que les épinards donnent de la force, comme à Popeye ?", o: ["On a longtemps exagéré leur richesse en fer", "Ils contiennent de la caféine", "Ils sont très sucrés"], x: "Les épinards contiennent du fer, mais pas plus que beaucoup d'autres légumes, et notre corps l'absorbe mal. Leur réputation de super-aliment a été exagérée, même s'ils restent bons pour la santé.", d: 3, n: 6 },
    { q: "Avec quelle graine fabrique-t-on le tofu ?", o: ["Le soja", "Le riz", "Le sésame"], x: "Le tofu est fait avec du lait de soja caillé, un peu comme un fromage. Le soja, une légumineuse venue d'Asie de l'Est, est très riche en protéines.", n: 3 },
    { q: "Dans quelle région du monde le riz a-t-il d'abord été cultivé ?", o: ["En Asie, notamment en Chine", "En Europe", "En Amérique"], x: "Le riz a été domestiqué en Chine, le long du fleuve Yangtsé, il y a des milliers d'années. Une autre espèce de riz a été domestiquée en Afrique de l'Ouest.", n: 4 },
    { q: "Où le blé a-t-il été cultivé pour la première fois ?", o: ["Au Proche-Orient, dans le Croissant fertile", "En France", "En Chine"], x: "Le blé a été domestiqué il y a environ dix mille ans au Proche-Orient, dans une région appelée le Croissant fertile. Avec sa farine, on fait du pain, des pâtes et de la semoule.", n: 4 },
    { q: "Avec quel blé fabrique-t-on les pâtes et la semoule du couscous ?", o: ["Le blé dur", "Le blé tendre", "L'orge"], x: "Le blé dur, riche en protéines, sert aux pâtes et à la semoule. Le blé tendre sert surtout à faire la farine du pain et des gâteaux.", n: 4 },
    { q: "Avec quelle farine fait-on les galettes bretonnes ?", o: ["La farine de sarrasin", "La farine de maïs", "La farine de riz"], x: "Le sarrasin, aussi appelé blé noir, donne aux galettes leur couleur foncée. Ce n'est pas un vrai blé : c'est une plante cousine de l'oseille et de la rhubarbe.", k: 1, n: 2 },
    { q: "Dans quelles montagnes cultive-t-on le quinoa depuis des millénaires ?", o: ["Les Andes", "Les Alpes", "L'Himalaya"], x: "Le quinoa vient des hauts plateaux des Andes, en Bolivie et au Pérou. Ce n'est pas une vraie céréale : c'est un cousin de l'épinard et de la betterave.", n: 4 },
    { q: "Avec quelle céréale fabrique-t-on les flocons du porridge ?", o: ["L'avoine", "Le riz", "Le maïs"], x: "Le porridge est une bouillie de flocons d'avoine, très populaire au Royaume-Uni et en Irlande. L'avoine est riche en fibres.", k: 1, n: 2 },
    { q: "Qu'est-ce qui fait gonfler la pâte à pain ?", o: ["La levure ou le levain, qui produisent du gaz", "Le sel", "Le beurre"], x: "La levure est un champignon microscopique. Elle mange les sucres de la farine et rejette du gaz carbonique, qui forme les petites bulles de la mie.", k: 1, n: 2 },
    { q: "Qu'est-ce que le levain ?", o: ["Un mélange de farine et d'eau qu'on laisse fermenter", "Une poudre chimique", "Du blanc d'œuf battu"], x: "Le levain est fait de farine et d'eau, où se développent naturellement des levures et des bactéries. Il fait lever le pain et lui donne un petit goût acidulé.", n: 4 },
    { q: "Quel pain français est inscrit au patrimoine culturel immatériel de l'humanité ?", o: ["La baguette", "Le pain de mie", "Le bagel"], x: "En deux mille vingt-deux, l'Unesco a inscrit le savoir-faire et la culture de la baguette de pain au patrimoine culturel immatériel de l'humanité.", n: 3 },
    { q: "Dans quel pays le caféier pousse-t-il à l'état sauvage ?", o: ["En Éthiopie", "Au Brésil", "En Colombie"], x: "Le caféier arabica vient des forêts d'Éthiopie. La boisson s'est développée au Yémen, puis dans le monde musulman, avant d'arriver en Europe au dix-septième siècle.", n: 4 },
    { q: "Selon une légende, qui aurait découvert les effets du café ?", o: ["Un berger, en voyant ses chèvres s'agiter", "Un roi, en tombant dans une rivière", "Un pêcheur, en mangeant un poisson"], x: "La légende raconte qu'un berger éthiopien nommé Kaldi vit ses chèvres danser après avoir mangé des fruits rouges de caféier. Ce n'est qu'une légende, mais elle est célèbre.", k: 1, n: 2 },
    { q: "Quel port du Yémen a donné son nom à une sorte de café ?", o: ["Moka", "Venise", "Marseille"], x: "Pendant longtemps, le café était exporté depuis le port de Moka, au Yémen. Son nom désigne encore des cafés et des gâteaux.", d: 3, n: 5 },
    { q: "Quel pays est le premier producteur de café au monde ?", o: ["Le Brésil", "L'Italie", "La France"], x: "Le Brésil produit environ un tiers du café mondial. Le café pousse dans les régions tropicales : l'Italie et la France le torréfient, mais ne le cultivent pas.", n: 4 },
    { q: "Comment s'appelle le fruit du caféier ?", o: ["La cerise de café", "La noisette de café", "La pomme de café"], x: "Le fruit du caféier, rouge quand il est mûr, ressemble à une cerise. Il contient deux graines : ce sont les grains de café, qu'on fait ensuite griller, on dit torréfier.", k: 1, n: 2 },
    { q: "Quelle substance du café aide à rester éveillé ?", o: ["La caféine", "La vitamine C", "Le sucre"], x: "La caféine empêche le cerveau de ressentir la fatigue pendant un moment. C'est pour ça qu'on déconseille le café aux enfants, et le soir avant de dormir.", k: 1, n: 2 },
    { q: "Dans quel pays boit-on du thé depuis le plus longtemps ?", o: ["La Chine", "L'Angleterre", "Le Maroc"], x: "Le thé vient de Chine, où on le boit depuis des milliers d'années. Une légende raconte que l'empereur Shennong l'aurait découvert quand des feuilles sont tombées dans son eau chaude.", k: 1, n: 2 },
    { q: "Le thé vert et le thé noir viennent-ils de la même plante ?", o: ["Oui, seule la préparation des feuilles change", "Non, de deux arbres différents", "Non, le thé noir vient du café"], x: "Thé vert et thé noir viennent du même arbuste, le théier. Pour le thé noir, on laisse les feuilles s'oxyder avant de les sécher ; pour le thé vert, on les chauffe tout de suite.", d: 3, n: 5 },
    { q: "Quels marchands ont rapporté les premiers le thé en Europe, au début du dix-septième siècle ?", o: ["Les Hollandais", "Les Suisses", "Les Grecs"], x: "Les navires de la Compagnie hollandaise des Indes orientales ont rapporté du thé en Europe au début du dix-septième siècle. Les Anglais en sont ensuite devenus de grands amateurs.", d: 3, n: 7 },
    { q: "Quelle boisson est un symbole d'hospitalité au Maroc ?", o: ["Le thé à la menthe", "Le café au lait", "Le chocolat chaud"], x: "Le thé vert à la menthe, bien sucré, se verse de haut pour faire de la mousse. On l'offre aux invités en signe d'accueil.", k: 1, n: 2 },
    { q: "Quels peuples consommaient le cacao bien avant les Européens ?", o: ["Les peuples de Mésoamérique, comme les Mayas et les Aztèques", "Les Vikings", "Les Égyptiens"], x: "En Mésoamérique, le cacao se buvait en boisson épicée et amère. Chez les Aztèques, les fèves de cacao servaient même de monnaie.", n: 4 },
    { q: "Qui a rapporté le cacao en Europe, au seizième siècle ?", o: ["Les Espagnols", "Les Anglais", "Les Suédois"], x: "Les Espagnols ont découvert le cacao chez les Aztèques et l'ont rapporté en Espagne. Adouci avec du sucre, le chocolat chaud est ensuite devenu à la mode dans toute l'Europe.", n: 4 },
    { q: "Où poussent les fèves de cacao ?", o: ["Dans de grosses cabosses accrochées au tronc", "Sous la terre", "Dans des épis"], x: "Le fruit du cacaoyer s'appelle une cabosse. Il pousse directement sur le tronc et contient des dizaines de fèves entourées d'une pulpe blanche.", k: 1, n: 2 },
    { q: "Quel pays est le premier producteur de cacao du monde ?", o: ["La Côte d'Ivoire", "La Suisse", "La Belgique"], x: "Le cacao pousse dans les pays chauds et humides, près de l'équateur. La Suisse et la Belgique sont célèbres pour leur chocolat, mais elles ne cultivent pas de cacao.", n: 4 },
    { q: "Pourquoi le chocolat blanc est-il blanc ?", o: ["Il contient du beurre de cacao, mais pas la poudre brune du cacao", "Il est fait avec du lait de coco", "Il est fait avec du riz"], x: "Le chocolat blanc est fait de beurre de cacao, de sucre et de lait. Il ne contient pas la matière brune du cacao, qui donne sa couleur et son goût au chocolat noir.", n: 4 },
    { q: "Pourquoi ne faut-il pas donner de chocolat à un chien ?", o: ["Il contient une substance toxique pour lui", "Ça lui fait tomber les poils", "Il n'aime pas le sucre"], x: "Le cacao contient de la théobromine, dangereuse pour les chiens et les chats, qui l'éliminent très lentement. Plus le chocolat est noir, plus il en contient.", k: 1, n: 2 },
    { q: "Comment obtient-on le poivre noir ?", o: ["En séchant les baies du poivrier", "En broyant des cailloux noirs", "En grillant des grains de café"], x: "Le poivre noir est la baie du poivrier, une liane d'Inde, cueillie avant maturité puis séchée au soleil. Le poivre blanc vient des mêmes baies, débarrassées de leur peau.", n: 3 },
    { q: "Quelle épice était si chère au Moyen Âge qu'on pouvait payer certaines taxes avec ?", o: ["Le poivre", "Le paprika", "Le curry"], x: "Le poivre venait de très loin, d'Inde. Il coûtait si cher qu'il servait parfois de monnaie. D'où la vieille expression : cher comme poivre.", d: 3, n: 5 },
    { q: "Qu'est-ce que la cannelle ?", o: ["L'écorce d'un arbre", "Une graine", "Une fleur séchée"], x: "La cannelle est l'écorce intérieure d'un arbre, le cannelier, qui pousse notamment au Sri Lanka. En séchant, elle s'enroule en petits bâtons.", k: 1, n: 2 },
    { q: "Pourquoi le safran est-il l'une des épices les plus chères du monde ?", o: ["Il faut cueillir à la main de minuscules filaments de fleurs", "Il est fabriqué en laboratoire", "Il vient d'un animal rare"], x: "Chaque fleur de crocus ne donne que trois petits filaments rouges, cueillis à la main. Il faut plus de cent mille fleurs pour obtenir un seul kilo de safran.", d: 3, n: 5 },
    { q: "Quel pays produit une grande partie de la vanille du monde ?", o: ["Madagascar", "La Norvège", "Le Canada"], x: "Madagascar est le premier producteur mondial de vanille. La vanille vient pourtant du Mexique : c'est une orchidée, dont on récolte les gousses.", k: 1, n: 2 },
    { q: "Quel jeune garçon de l'île de La Réunion a trouvé comment polliniser la vanille à la main ?", o: ["Edmond Albius", "Toussaint Louverture", "Victor Schœlcher"], x: "En mille huit cent quarante et un, Edmond Albius, un enfant esclave de douze ans, a trouvé un geste simple pour féconder les fleurs de vanille. Grâce à lui, on a pu la cultiver loin du Mexique.", d: 3, n: 8 },
    { q: "De quelle plante tirait-on le sucre avant la betterave ?", o: ["La canne à sucre", "Le maïs", "Le bambou"], x: "La canne à sucre, une grande herbe venue de Nouvelle-Guinée, a d'abord été cultivée en Asie. La betterave sucrière s'est développée en France sous Napoléon, quand le sucre des colonies n'arrivait plus.", n: 3 },
    { q: "Comment les abeilles transforment-elles le nectar en miel ?", o: ["Elles y ajoutent des enzymes et le font sécher dans les alvéoles", "Elles le font cuire au soleil", "Elles le mélangent avec de la terre"], x: "Les abeilles ajoutent au nectar des enzymes de leur salive, puis le font sécher en battant des ailes. Quand le miel est assez épais, elles ferment l'alvéole avec un bouchon de cire.", n: 4 },
    { q: "Comment une abeille indique-t-elle à ses sœurs où trouver des fleurs ?", o: ["En dansant", "En chantant", "En dessinant"], x: "L'abeille fait une danse en forme de huit, appelée danse frétillante. La direction et la durée de la danse indiquent où se trouvent les fleurs et à quelle distance.", k: 1, n: 2 },
    { q: "Comment s'appellent les abeilles mâles ?", o: ["Les faux bourdons", "Les ouvrières", "Les butineuses"], x: "Les mâles s'appellent les faux bourdons. Ils ne piquent pas et ne récoltent pas de nectar : leur rôle est de s'accoupler avec une jeune reine.", k: 1, n: 2 },
    { q: "Quelle nourriture spéciale fait d'une larve d'abeille une future reine ?", o: ["La gelée royale", "Le miel de thym", "La cire"], x: "Toutes les larves goûtent d'abord à la gelée royale, mais seules les futures reines en reçoivent pendant tout leur développement. C'est ce régime qui fait d'elles des reines.", d: 3, n: 5 },
    { q: "Pourquoi l'abeille meurt-elle souvent après avoir piqué un humain ?", o: ["Son dard, en forme de harpon, reste planté dans la peau", "Elle s'épuise de colère", "Elle avale son venin"], x: "Le dard de l'abeille ouvrière porte de petits crochets. Dans notre peau, il reste accroché, et l'abeille s'arrache une partie du ventre en partant. Les guêpes, elles, peuvent piquer plusieurs fois.", n: 4 },
    { q: "Pourquoi ne faut-il pas donner de miel à un bébé de moins d'un an ?", o: ["Il peut contenir une bactérie dangereuse pour les tout-petits", "Il est trop collant", "Il fait pousser les dents trop vite"], x: "Le miel peut contenir des spores d'une bactérie responsable du botulisme. Les adultes s'en défendent, mais l'intestin d'un bébé n'est pas encore prêt : on attend donc son premier anniversaire.", n: 4 },
    { q: "Pourquoi le miel se conserve-t-il si longtemps ?", o: ["Il contient très peu d'eau et beaucoup de sucre", "Il est plein de sel", "Les abeilles y ajoutent du vinaigre"], x: "Avec très peu d'eau, beaucoup de sucre et un peu d'acidité, le miel empêche la plupart des microbes de se développer. Bien fermé, un pot de miel se garde des années.", n: 3 },
    { q: "Pourquoi le miel durcit-il parfois dans le pot ?", o: ["Il cristallise, c'est naturel", "Il est périmé", "On y a mis de la farine"], x: "Le miel cristallise plus ou moins vite selon les fleurs : le miel de colza durcit en quelques jours. Ce n'est pas un défaut, et un bain-marie doux le rend de nouveau liquide.", k: 1, n: 2 },
    { q: "Quel miel reste liquide pendant des mois ?", o: ["Le miel d'acacia", "Le miel de colza", "Le miel de tournesol"], x: "Le miel d'acacia est riche en fructose, un sucre qui cristallise lentement. Il reste liquide, clair et doux très longtemps.", n: 4 },
    { q: "Quel miel très foncé, au goût puissant, vient d'un arbre dont on grille les fruits en automne ?", o: ["Le miel de châtaignier", "Le miel d'acacia", "Le miel de lavande"], x: "Le miel de châtaignier est brun foncé et un peu amer. En général, plus un miel est foncé, plus son goût est fort.", d: 3, n: 7 },
    { q: "De quel pays vient le miel de manuka, réputé dans le monde entier ?", o: ["La Nouvelle-Zélande", "Le Mexique", "La Norvège"], x: "Le manuka est un arbuste de Nouvelle-Zélande. Son miel est étudié pour ses propriétés antibactériennes, mais il ne remplace pas un médicament.", d: 3, n: 5 },
    { q: "Quel miel parfumé est une spécialité de Provence ?", o: ["Le miel de lavande", "Le miel de sapin", "Le miel de bruyère"], x: "La lavande fleurit en été sur les plateaux de Provence. Son miel est clair, doux et parfumé. Il existe des dizaines de miels différents, selon les fleurs butinées.", k: 1, n: 2 },
    { q: "Dans quel pays une peinture préhistorique montre-t-elle une personne en train de récolter du miel ?", o: ["L'Espagne", "La Norvège", "Le Japon"], x: "Dans les grottes de l'Araignée, près de Valence, en Espagne, une peinture de plusieurs milliers d'années montre une personne qui récolte du miel au milieu des abeilles. Les humains aiment le miel depuis la préhistoire.", d: 3, n: 7 },
    { q: "Comment s'appelle la colle que les abeilles fabriquent avec des résines d'arbres ?", o: ["La propolis", "La cire", "Le pollen"], x: "La propolis est faite de résines récoltées sur les bourgeons des arbres. Les abeilles s'en servent pour boucher les fentes de la ruche et la protéger des microbes.", n: 4 },
    { q: "Sans les insectes pollinisateurs, lequel de ces aliments deviendrait très rare ?", o: ["Les pommes", "Le riz", "Le blé"], x: "Le blé et le riz sont pollinisés par le vent. Mais les pommes, les cerises, les melons ou les amandes ont besoin des abeilles et d'autres insectes pour donner des fruits.", d: 3, n: 6 },
    { q: "Comment s'appelle la personne qui élève des abeilles ?", o: ["Un apiculteur", "Un aviculteur", "Un horticulteur"], x: "Apiculteur vient du latin apis, qui veut dire abeille. L'aviculteur élève des volailles, et l'horticulteur cultive des fleurs et des plantes.", n: 3 },
    { q: "Pourquoi l'apiculteur utilise-t-il de la fumée en ouvrant la ruche ?", o: ["Elle calme les abeilles", "Elle tue les microbes", "Elle fait sortir la reine"], x: "La fumée brouille les odeurs d'alarme que les abeilles s'envoient. Elles se gavent aussi de miel, comme en cas d'incendie, et deviennent plus calmes.", k: 1, n: 2 },
    { q: "Que nous apporte surtout le miel ?", o: ["Des sucres, donc de l'énergie", "Des protéines, comme la viande", "Du calcium, comme le lait"], x: "Le miel est fait surtout de sucres, le glucose et le fructose, qui donnent de l'énergie rapidement. Comme les autres sucres, on le mange avec modération.", k: 1, n: 2 },
    { q: "Comment fabrique-t-on le beurre ?", o: ["En battant de la crème", "En faisant bouillir du lait", "En pressant des olives"], x: "En battant longtemps la crème, les petites gouttes de matière grasse se collent entre elles et forment le beurre. Le liquide qui reste s'appelle le babeurre.", k: 1, n: 1 },
    { q: "Comment s'appelle l'ustensile traditionnel qui sert à fabriquer le beurre ?", o: ["La baratte", "La louche", "Le pressoir"], x: "La baratte est un récipient dans lequel on agite la crème. Le verbe baratter veut d'ailleurs dire battre la crème pour faire du beurre.", n: 4 },
    { q: "Qu'est-ce qui remonte à la surface du lait frais quand on le laisse reposer ?", o: ["La crème", "Le beurre", "Le yaourt"], x: "La crème, riche en matière grasse, est plus légère que le reste du lait : elle remonte à la surface. C'est avec elle qu'on fait le beurre.", k: 1, n: 1 },
    { q: "Quel minéral, important pour les os, trouve-t-on en abondance dans le lait et le fromage ?", o: ["Le calcium", "Le fer", "Le cuivre"], x: "Le calcium aide à construire et à garder des os et des dents solides. On en trouve aussi dans certaines eaux minérales, les amandes ou le chou.", k: 1, n: 2 },
    { q: "Que veut dire pasteuriser le lait ?", o: ["Le chauffer pour détruire la plupart des microbes", "Le laisser au pâturage", "Lui ajouter du sucre"], x: "La pasteurisation porte le nom de Louis Pasteur. On chauffe le lait quelques secondes, sans le faire bouillir, puis on le refroidit vite : il se garde ainsi plus longtemps.", n: 4 },
    { q: "Qu'ajoute-t-on traditionnellement au lait pour le faire cailler et fabriquer du fromage ?", o: ["De la présure", "Du sucre", "Du poivre"], x: "La présure contient une enzyme qui fait cailler le lait. On égoutte ensuite le caillé, on le sale, puis on le laisse affiner plus ou moins longtemps.", n: 4 },
    { q: "Pourquoi l'emmental a-t-il des trous ?", o: ["Des bactéries produisent du gaz pendant l'affinage", "Des souris les grignotent", "On les perce à la machine"], x: "Pendant l'affinage, des bactéries transforment une partie du fromage et dégagent du gaz carbonique. Les bulles de gaz forment les trous.", k: 1, n: 2 },
    { q: "Que sont les veines bleues du roquefort ?", o: ["Une moisissure ajoutée volontairement", "Du colorant", "Des herbes"], x: "Le roquefort est ensemencé avec un champignon microscopique, le Penicillium roqueforti. Cette moisissure est sans danger et lui donne son goût si particulier.", k: 1, n: 2 },
    { q: "Qui transforme le lait en yaourt ?", o: ["De bonnes bactéries", "Des levures de boulanger", "Des abeilles"], x: "Des bactéries, appelées ferments lactiques, transforment le sucre du lait en acide lactique. Le lait s'épaissit et prend un goût légèrement acide : c'est le yaourt.", k: 1, n: 2 },
    { q: "Comment s'appelle le sucre naturel du lait ?", o: ["Le lactose", "Le fructose", "Le saccharose"], x: "Le lactose est le sucre du lait. Certaines personnes le digèrent mal : on dit qu'elles sont intolérantes au lactose. Le fructose est le sucre des fruits, le saccharose celui du sucre en morceaux.", n: 4 },
    { q: "À quoi sert surtout la vitamine A ?", o: ["À bien voir, surtout quand il fait sombre", "À faire coaguler le sang", "À digérer le sucre"], x: "La vitamine A est indispensable à la vision dans la pénombre, à la peau et aux défenses du corps. On la trouve dans le foie, les œufs, le beurre, et sous forme de bêta-carotène dans la carotte.", n: 4 },
    { q: "À quoi sert surtout la vitamine D ?", o: ["À fixer le calcium dans les os", "À voir dans le noir", "À faire pousser les cheveux"], x: "La vitamine D aide l'intestin à absorber le calcium, pour des os solides. La peau la fabrique au soleil, et on en trouve dans les poissons gras comme la sardine ou le saumon.", n: 4 },
    { q: "À quoi sert la vitamine K ?", o: ["À la coagulation du sang", "À la croissance des cheveux", "À la vision des couleurs"], x: "La vitamine K aide le sang à coaguler, c'est-à-dire à former un bouchon quand on se coupe. Sa lettre vient du mot allemand Koagulation. On la trouve dans les légumes verts, comme le chou ou les épinards.", d: 3, n: 6 },
    { q: "Quelle vitamine protège nos cellules et se trouve surtout dans les huiles végétales et les amandes ?", o: ["La vitamine E", "La vitamine D", "La vitamine K"], x: "La vitamine E est un antioxydant : elle protège nos cellules contre l'usure. On la trouve dans les huiles de tournesol ou de colza, les amandes et les noisettes.", d: 3, n: 6 },
    { q: "Combien de vitamines différentes compte le groupe B ?", o: ["Huit", "Deux", "Douze"], s: [/ (huit|8) /, / (deux|2) /, / (douze|12) /], x: "Le groupe B compte huit vitamines, de B un à B douze. Certains numéros manquent, car des substances qu'on croyait être des vitamines ont été retirées de la liste.", d: 3, n: 7 },
    { q: "Quelle vitamine s'appelait autrefois vitamine H ?", o: ["La biotine, ou vitamine B huit", "La vitamine C", "La vitamine A"], x: "La biotine s'appelait autrefois vitamine H, de l'allemand Haut, qui veut dire peau. On la range aujourd'hui dans le groupe B. Les noms vitamine F, G ou H ne sont plus utilisés.", d: 3, n: 8 },
    { q: "Pourquoi ceux qui ne mangent aucun produit animal doivent-ils surveiller leur vitamine B douze ?", o: ["On la trouve presque uniquement dans les produits animaux", "Elle se trouve seulement dans le café", "Elle donne des allergies"], x: "La vitamine B douze, utile au système nerveux et à la fabrication du sang, est surtout présente dans la viande, le poisson, les œufs et le lait. Les végétaliens ont donc souvent besoin d'un complément, sur conseil médical.", d: 3, n: 7 },
    { q: "Lequel de ces aliments est une très bonne source de vitamine C ?", o: ["Le poivron rouge", "Le riz blanc", "Le pain"], x: "Le poivron rouge, le kiwi, les agrumes et le persil sont riches en vitamine C. Elle est fragile : la cuisson en détruit une partie.", n: 3 },
    { q: "Que voulait dire le mot vitamine, inventé en mille neuf cent douze ?", o: ["Amine vitale", "Vite et mine", "Vitre minérale"], x: "Le biochimiste Casimir Funk a inventé ce mot à partir de vita, la vie, et amine, un type de molécule. On a découvert plus tard que toutes les vitamines ne sont pas des amines, mais le nom est resté.", d: 3, n: 6 },
    { q: "Quel minéral permet au sang de transporter l'oxygène ?", o: ["Le fer", "Le calcium", "Le magnésium"], x: "Le fer se trouve au cœur de l'hémoglobine, la molécule des globules rouges qui transporte l'oxygène. On en trouve dans la viande rouge, le boudin, les lentilles et les légumes secs.", n: 4 },
    { q: "Comment appelle-t-on un manque de globules rouges ou d'hémoglobine dans le sang ?", o: ["L'anémie", "L'allergie", "L'insomnie"], x: "L'anémie fatigue et rend pâle, car le sang transporte moins bien l'oxygène. Elle peut venir d'un manque de fer. Une prise de sang permet de la repérer.", n: 4 },
    { q: "Quel minéral aide les muscles et les nerfs, et se trouve dans le chocolat noir et les amandes ?", o: ["Le magnésium", "Le fluor", "Le plomb"], x: "Le magnésium aide les muscles à se détendre et les nerfs à transmettre les messages. On en trouve dans le chocolat noir, les amandes, les céréales complètes et certaines eaux minérales.", d: 3, n: 6 },
    { q: "Quel élément, ajouté au sel de cuisine, est important pour la glande thyroïde ?", o: ["L'iode", "Le soufre", "Le mercure"], x: "La thyroïde, à la base du cou, a besoin d'iode pour fabriquer ses hormones. On en trouve dans les produits de la mer, et on en ajoute souvent au sel de cuisine.", d: 3, n: 5 },
    { q: "À quoi sert une prise de sang ?", o: ["À analyser le sang pour vérifier la santé", "À donner de la force", "À changer de groupe sanguin"], x: "Au laboratoire, on compte les globules et on mesure par exemple le sucre, le fer ou le cholestérol. Ça aide le médecin à comprendre comment va le corps.", k: 1, n: 2 },
    { q: "Combien de grands groupes sanguins compte le système ABO ?", o: ["Quatre", "Deux", "Huit"], s: [/ (quatre|4) /, / (deux|2) /, / (huit|8) /], x: "Les quatre groupes sont A, B, AB et O. On ajoute souvent le facteur rhésus, positif ou négatif. Avant une transfusion, il faut vérifier que les groupes sont compatibles.", n: 4 },
    { q: "Qui a découvert les groupes sanguins, au début du vingtième siècle ?", o: ["Karl Landsteiner", "Louis Pasteur", "Marie Curie"], x: "Le médecin autrichien Karl Landsteiner a découvert les groupes sanguins en mille neuf cent un. Sa découverte a rendu les transfusions beaucoup plus sûres et lui a valu un prix Nobel.", d: 3, n: 8 },
    { q: "Quel groupe sanguin peut recevoir des globules rouges de tous les groupes ABO ?", o: ["Le groupe AB", "Le groupe O", "Le groupe A"], x: "Les personnes du groupe AB peuvent recevoir des globules rouges de tous les groupes ABO, en tenant compte aussi du rhésus. On les appelle receveurs universels.", d: 3, n: 5 },
    { q: "À quoi servent les globules blancs ?", o: ["À défendre le corps contre les microbes", "À transporter l'oxygène", "À faire battre le cœur"], x: "Les globules blancs sont les soldats du corps : ils repèrent et détruisent les microbes. Les globules rouges, eux, transportent l'oxygène.", k: 1, n: 2 },
    { q: "Quelles petites cellules du sang aident à former une croûte quand on se coupe ?", o: ["Les plaquettes", "Les globules blancs", "Les neurones"], x: "Les plaquettes s'agglutinent sur la blessure et forment un bouchon. Avec d'autres substances du sang, elles forment un caillot, qui devient ensuite une croûte.", n: 4 },
    { q: "Quelle est la longueur de l'intestin grêle d'un adulte, une fois déplié ?", o: ["Environ six à sept mètres", "Environ cinquante centimètres", "Environ cent mètres"], s: [/ (six|sept|6|7) /, / (cinquante|50) /, / (cent|100) /], x: "On cite souvent six à sept mètres, un peu moins chez une personne vivante, car ses muscles le resserrent. C'est là que les aliments digérés passent dans le sang. Le gros intestin mesure environ un mètre et demi.", d: 3, n: 7 },
    { q: "Combien de vertèbres compte en général la colonne vertébrale humaine ?", o: ["Trente-trois", "Douze", "Cent"], s: [/ (trente trois|33) /, / (douze|12) /, / (cent|100) /], x: "On compte en général trente-trois vertèbres, parfois trente-quatre : sept au cou, douze dans le dos, cinq en bas du dos, puis celles du sacrum et du coccyx, soudées entre elles.", n: 4 },
    { q: "Combien d'os compte le squelette d'un adulte ?", o: ["Deux cent six", "Cinquante", "Mille"], s: [/ (deux cent six|206) /, / (cinquante|50) /, / (mille|1000) /], x: "Un adulte a deux cent six os. Un bébé en a davantage, autour de trois cents, car beaucoup de ses os se soudent en grandissant.", k: 1, n: 2 },
    { q: "Où se trouve un peu plus de la moitié des os de notre corps ?", o: ["Dans les mains et les pieds", "Dans le crâne", "Dans la colonne vertébrale"], x: "Chaque main, avec son poignet, compte vingt-sept os, et chaque pied vingt-six. À eux quatre, ils rassemblent un peu plus de la moitié de nos os.", n: 4 },
    { q: "Quel est le muscle le plus volumineux du corps humain ?", o: ["Le grand fessier", "Le biceps", "La langue"], x: "Le grand fessier, dans les fesses, est le muscle le plus volumineux. Il nous permet de nous tenir debout, de monter des escaliers et de courir.", n: 4 },
    { q: "Quel muscle travaille sans jamais s'arrêter, toute la vie ?", o: ["Le cœur", "Le biceps", "Le mollet"], x: "Le cœur est un muscle qui bat environ cent mille fois par jour. Il ne se fatigue pas comme les muscles des bras ou des jambes.", k: 1, n: 1 },
    { q: "Comment s'appelle le pigment qui colore la peau et la protège du soleil ?", o: ["La mélanine", "La chlorophylle", "L'hémoglobine"], x: "La mélanine donne sa couleur à la peau, aux cheveux et aux yeux. Au soleil, la peau en fabrique davantage pour se protéger : c'est le bronzage.", n: 4 },
    { q: "Combien de dents de lait a un enfant ?", o: ["Vingt", "Trente-deux", "Dix"], s: [/ (vingt|20) /, / (trente deux|32) /, / (dix|10) /], x: "Un enfant a vingt dents de lait. Elles tombent à partir de six ans environ, et sont remplacées par les dents définitives : trente-deux chez l'adulte, avec les dents de sagesse.", k: 1, n: 2 },
    { q: "Quelle est la matière la plus dure du corps humain ?", o: ["L'émail des dents", "Les os du crâne", "Les ongles"], x: "L'émail recouvre la couronne des dents. C'est la matière la plus dure du corps, mais il ne repousse pas : il faut le protéger en se brossant les dents.", k: 1, n: 2 },
    { q: "Combien de sens a-t-on, selon la liste traditionnelle ?", o: ["Cinq", "Trois", "Dix"], s: [/ (cinq|5) /, / (trois|3) /, / (dix|10) /], x: "La vue, l'ouïe, l'odorat, le goût et le toucher. Les scientifiques en ajoutent d'autres, comme le sens de l'équilibre ou celui de la position de notre corps.", k: 1, n: 1 },
    { q: "Quelle partie de l'oreille interne nous aide à garder l'équilibre ?", o: ["Le vestibule", "Le tympan", "Le larynx"], x: "Dans l'oreille interne, le vestibule contient de petits canaux remplis de liquide. Ils sentent les mouvements de la tête : c'est pour ça qu'on a le tournis après avoir tourné sur soi-même.", d: 3, n: 7 },
    { q: "Lequel de ces goûts fait partie des cinq saveurs de base ?", o: ["L'umami", "Le piquant", "Le métallique"], x: "Les cinq saveurs de base sont le sucré, le salé, l'acide, l'amer et l'umami, un goût savoureux qu'on trouve dans le bouillon ou le parmesan. Le piquant du piment est une sensation de brûlure, pas une saveur.", d: 3, n: 5 },
    { q: "Quelle partie de l'œil s'agrandit dans le noir pour laisser entrer plus de lumière ?", o: ["La pupille", "La paupière", "Le sourcil"], x: "La pupille est le petit rond noir au centre de l'œil. Dans le noir, elle s'agrandit pour capter plus de lumière ; au soleil, elle se rétrécit.", k: 1, n: 2 },
    { q: "Le cerveau pèse environ deux pour cent du corps. Quelle part de notre énergie utilise-t-il au repos ?", o: ["Environ un cinquième", "Presque rien", "Environ les trois quarts"], x: "Le cerveau ne pèse qu'un kilo et demi environ, mais il consomme près d'un cinquième de l'énergie du corps au repos. Réfléchir, ça demande de l'énergie !", d: 3, n: 6 },
    { q: "Quel côté du cerveau commande la main droite ?", o: ["Le côté gauche", "Le côté droit", "Le milieu"], x: "Les nerfs se croisent : l'hémisphère gauche du cerveau commande le côté droit du corps, et l'hémisphère droit le côté gauche.", k: 1, n: 2 },
    { q: "Comment s'appellent les cellules du cerveau qui transmettent les messages ?", o: ["Les neurones", "Les globules", "Les alvéoles"], x: "Le cerveau contient des dizaines de milliards de neurones. Ils communiquent entre eux par de petits signaux électriques et chimiques.", n: 3 },
    { q: "Comment s'appellent les minuscules sacs des poumons où l'oxygène passe dans le sang ?", o: ["Les alvéoles", "Les bronches", "Les narines"], x: "Les poumons contiennent des centaines de millions d'alvéoles. Mises à plat, elles couvriraient plusieurs dizaines de mètres carrés, la surface d'un grand appartement.", n: 4 },
    { q: "Quel muscle, sous les poumons, nous permet de respirer ?", o: ["Le diaphragme", "Le biceps", "Le mollet"], x: "Le diaphragme est un muscle en forme de dôme. Quand il se contracte, il descend, et l'air entre dans les poumons. Le hoquet, ce sont de petites contractions brusques de ce muscle.", k: 1, n: 2 },
    { q: "Pourquoi le poumon gauche est-il un peu plus petit que le droit ?", o: ["Pour laisser de la place au cœur", "Parce qu'on respire moins à gauche", "Parce qu'il est plus vieux"], x: "Le cœur est légèrement décalé vers la gauche. Le poumon gauche n'a que deux lobes, contre trois pour le droit.", n: 4 },
    { q: "Combien de fois par minute bat en général le cœur d'un adulte au repos ?", o: ["Entre soixante et quatre-vingts fois", "Environ dix fois", "Environ trois cents fois"], s: [/ (soixante|quatre vingts|60|80) /, / (dix|10) /, / (trois cents|300) /], x: "Au repos, le cœur d'un adulte bat le plus souvent entre soixante et quatre-vingts fois par minute. Chez un bébé, il bat beaucoup plus vite, et chez les sportifs entraînés, souvent plus lentement.", n: 4 },
    { q: "Quels vaisseaux ramènent le sang vers le cœur ?", o: ["Les veines", "Les artères", "Les nerfs"], x: "Les artères partent du cœur et emportent le sang vers les organes. Les veines le ramènent au cœur. Les tout petits vaisseaux entre les deux s'appellent les capillaires.", n: 3 },
    { q: "Quel médecin anglais a décrit la circulation du sang, au dix-septième siècle ?", o: ["William Harvey", "Isaac Newton", "Charles Darwin"], x: "En mille six cent vingt-huit, William Harvey a montré que le cœur pompe le sang, qui circule en boucle dans tout le corps.", d: 3, n: 7 },
    { q: "À quoi servent les reins ?", o: ["À filtrer le sang et fabriquer l'urine", "À digérer la viande", "À respirer"], x: "Les deux reins filtrent le sang en permanence et retirent les déchets et l'excès d'eau, qui forment l'urine. On peut vivre en bonne santé avec un seul rein.", k: 1, n: 2 },
    { q: "Que contient l'estomac pour digérer les aliments ?", o: ["Un suc très acide", "De l'eau sucrée", "De l'huile"], x: "Le suc gastrique contient de l'acide et des enzymes. Une couche de mucus protège la paroi de l'estomac pour qu'il ne se digère pas lui-même.", n: 4 },
    { q: "Pendant quelle phase du sommeil fait-on les rêves les plus vivants ?", o: ["Le sommeil paradoxal", "L'endormissement", "Le réveil"], x: "Pendant le sommeil paradoxal, le cerveau est très actif et les yeux bougent vite sous les paupières, mais les muscles sont relâchés. C'est là que les rêves sont les plus riches.", d: 3, n: 5 },
    { q: "Pourquoi les enfants ont-ils besoin de beaucoup dormir ?", o: ["Le sommeil aide à grandir et à apprendre", "Pour ne pas user leurs yeux", "Pour économiser leurs dents"], x: "Pendant le sommeil profond, le corps libère l'hormone de croissance. Le cerveau trie aussi ce qu'on a appris dans la journée et le range dans la mémoire.", k: 1, n: 1 },
    { q: "De quoi notre corps est-il principalement composé ?", o: ["D'eau", "De graisse", "D'os"], x: "L'eau représente environ soixante pour cent du poids d'un adulte, et encore plus chez un bébé. On en perd chaque jour en respirant et en transpirant : il faut donc boire régulièrement.", k: 1, n: 1 },
    { q: "À quoi sert la transpiration ?", o: ["À refroidir le corps", "À nettoyer les vêtements", "À faire pousser les poils"], x: "La sueur s'évapore sur la peau et emporte de la chaleur. C'est le climatiseur naturel du corps, d'où l'importance de boire quand il fait chaud.", k: 1, n: 1 },
    { q: "Quelle est la température normale du corps humain, environ ?", o: ["Trente-sept degrés", "Quarante-deux degrés", "Trente degrés"], s: [/ (trente sept|37) /, / (quarante deux|42) /, / (trente|30) degres/], x: "La température du corps tourne autour de trente-sept degrés. Au-delà de trente-huit, on parle de fièvre : c'est souvent le signe que le corps se défend contre un microbe.", k: 1, n: 2 },
    { q: "De quelle matière sont faits nos ongles et nos cheveux ?", o: ["De kératine", "D'os", "De cartilage"], x: "La kératine est une protéine solide. On la retrouve aussi dans les plumes des oiseaux, les sabots des chevaux et les griffes des chats.", k: 1, n: 2 },
    { q: "Qu'est-ce qui donne leur forme au bout du nez et aux oreilles ?", o: ["Du cartilage", "Des os", "Des cheveux"], x: "Le cartilage est plus souple que l'os. C'est pour ça qu'on peut plier le bout de son nez et de ses oreilles.", k: 1, n: 2 },
    { q: "Que contient l'ADN, présent dans presque toutes nos cellules ?", o: ["Les instructions pour construire et faire fonctionner le corps", "De l'oxygène", "Du sucre"], x: "L'ADN est une longue molécule en forme d'échelle tordue, en double hélice. Il porte nos gènes, transmis pour moitié par chaque parent.", n: 4 },
    { q: "Pourquoi se lave-t-on les mains avec du savon ?", o: ["Le savon décolle les microbes et la saleté", "Seulement pour sentir bon", "Pour réchauffer l'eau"], x: "Le savon accroche les graisses et les saletés où se cachent les microbes, et l'eau les emporte. Un bon lavage dure une trentaine de secondes, en frottant bien entre les doigts.", k: 1, n: 1 },
    { q: "Un os cassé peut-il se réparer tout seul ?", o: ["Oui, l'os est vivant et se reconstruit", "Non, jamais", "Seulement chez les bébés"], x: "L'os est un tissu vivant : de nouvelles cellules fabriquent de l'os neuf autour de la fracture. Le plâtre sert à garder les morceaux bien alignés pendant la réparation.", k: 1, n: 2 },
    { q: "Quelle est la capitale de l'Algérie ?", o: ["Alger", "Oran", "Constantine"], x: "Alger est la capitale et la plus grande ville d'Algérie. On la surnomme Alger la Blanche, pour ses maisons blanches qui descendent vers la mer.", k: 1, n: 2 },
    { q: "Quelle ville d'Algérie est surnommée la ville des ponts suspendus ?", o: ["Constantine", "Alger", "Oran"], x: "Constantine est bâtie sur un rocher, au-dessus des gorges profondes du Rhumel. Plusieurs ponts spectaculaires relient ses quartiers, au-dessus du vide.", n: 5 },
    { q: "Quelle est la capitale de la Tunisie ?", o: ["Tunis", "Sfax", "Sousse"], x: "Tunis a donné son nom au pays. Tout près se trouvent les ruines de Carthage, une puissante cité de l'Antiquité.", k: 1, n: 2 },
    { q: "Quelle est la capitale de la Finlande ?", o: ["Helsinki", "Oslo", "Stockholm"], x: "Helsinki est au bord de la mer Baltique. La Finlande est surnommée le pays des mille lacs, mais elle en compte en réalité bien davantage.", n: 4 },
    { q: "Quelle est la capitale de la Norvège ?", o: ["Oslo", "Bergen", "Copenhague"], x: "Oslo se trouve au fond d'un long fjord. C'est là qu'est remis chaque année le prix Nobel de la paix.", n: 4 },
    { q: "Quelle est la capitale du Danemark ?", o: ["Copenhague", "Oslo", "Amsterdam"], x: "Copenhague est célèbre pour sa statue de la Petite Sirène, inspirée du conte de Hans Christian Andersen, un écrivain danois.", n: 4 },
    { q: "Quelle est la capitale de l'Irlande ?", o: ["Dublin", "Belfast", "Cork"], x: "Dublin est traversée par la rivière Liffey. Belfast, elle, est la capitale de l'Irlande du Nord, qui fait partie du Royaume-Uni.", k: 1, n: 2 },
    { q: "Quelle est la capitale de l'Islande ?", o: ["Reykjavik", "Oslo", "Helsinki"], x: "Reykjavik est la capitale la plus au nord du monde parmi les pays indépendants. Son nom veut dire baie des fumées, à cause des vapeurs des sources chaudes.", n: 4 },
    { q: "Quelle est la capitale de la République tchèque ?", o: ["Prague", "Bratislava", "Vienne"], x: "Prague, traversée par la Vltava, est célèbre pour son pont Charles et son horloge astronomique. Bratislava est la capitale de la Slovaquie, et Vienne celle de l'Autriche.", n: 4 },
    { q: "Quelle est la capitale de la Roumanie ?", o: ["Bucarest", "Budapest", "Belgrade"], x: "Attention aux pièges : Budapest est la capitale de la Hongrie, et Belgrade celle de la Serbie. Bucarest possède l'un des plus grands bâtiments administratifs du monde, le palais du Parlement.", d: 3, n: 5 },
    { q: "Quelle est la capitale de la Croatie ?", o: ["Zagreb", "Split", "Dubrovnik"], x: "Zagreb est à l'intérieur des terres. Split et Dubrovnik sont de célèbres villes de la côte croate, au bord de la mer Adriatique.", n: 4 },
    { q: "Quelle est la capitale de la Bulgarie ?", o: ["Sofia", "Bucarest", "Athènes"], x: "Sofia est au pied du mont Vitocha. Son nom vient de la basilique Sainte-Sophie, l'une des plus anciennes églises de la ville.", d: 3, n: 5 },
    { q: "Quelle est la capitale du Luxembourg ?", o: ["Luxembourg", "Bruxelles", "Strasbourg"], x: "La capitale porte le même nom que le pays. Elle accueille plusieurs institutions européennes, comme la Cour de justice de l'Union européenne.", k: 1, n: 2 },
    { q: "Quelle ville est la capitale de l'Écosse ?", o: ["Édimbourg", "Glasgow", "Dublin"], x: "Édimbourg est la capitale de l'Écosse, même si Glasgow est plus peuplée. Son château est perché sur le rocher d'un ancien volcan.", n: 4 },
    { q: "Quelle est la capitale du Pérou ?", o: ["Lima", "Cusco", "Quito"], x: "Lima est au bord de l'océan Pacifique. Cusco, dans les Andes, était la capitale de l'Empire inca.", n: 4 },
    { q: "Quelle est la capitale de la Colombie ?", o: ["Bogota", "Medellín", "Caracas"], x: "Bogota est perchée à plus de deux mille cinq cents mètres d'altitude, dans les Andes. Caracas est la capitale du Venezuela voisin.", d: 3, n: 5 },
    { q: "Quelle est la capitale du Chili ?", o: ["Santiago", "Valparaiso", "Lima"], x: "Santiago est entourée de montagnes, au pied de la cordillère des Andes. Valparaiso est le grand port du pays, aux maisons très colorées.", n: 4 },
    { q: "Quelle est la capitale de Cuba ?", o: ["La Havane", "Kingston", "Saint-Domingue"], x: "La Havane est célèbre pour ses vieilles voitures américaines et ses façades colorées. Kingston est la capitale de la Jamaïque, Saint-Domingue celle de la République dominicaine.", n: 4 },
    { q: "Quelle est la capitale du Venezuela ?", o: ["Caracas", "Bogota", "Lima"], x: "Caracas est dans une vallée, près de la mer des Caraïbes. Le Venezuela abrite aussi la plus haute chute d'eau du monde, le Salto Ángel.", d: 3, n: 6 },
    { q: "Quelle capitale se trouve tout près de la ligne de l'équateur, dans le pays qui en porte le nom ?", o: ["Quito, en Équateur", "Lima, au Pérou", "Bogota, en Colombie"], x: "Quito, capitale de l'Équateur, est perchée à près de trois mille mètres d'altitude, tout près de la ligne de l'équateur, qui a donné son nom au pays.", d: 3, n: 6 },
    { q: "Quelle est la capitale de l'Uruguay ?", o: ["Montevideo", "Buenos Aires", "Asuncion"], x: "Montevideo est au bord du Rio de la Plata, face à Buenos Aires, la capitale de l'Argentine. Asuncion est celle du Paraguay.", d: 3, n: 7 },
    { q: "Quelle est la capitale de la Thaïlande ?", o: ["Bangkok", "Phuket", "Hanoï"], x: "Bangkok est traversée par le fleuve Chao Phraya, avec ses marchés flottants. Hanoï est la capitale du Viêt Nam.", n: 4 },
    { q: "Quelle est la capitale des Philippines ?", o: ["Manille", "Jakarta", "Kuala Lumpur"], x: "Manille est sur l'île de Luçon. Les Philippines comptent plus de sept mille îles. Kuala Lumpur est la capitale de la Malaisie.", d: 3, n: 5 },
    { q: "Quelle est la capitale de l'Iran ?", o: ["Téhéran", "Bagdad", "Damas"], x: "Téhéran est au pied des monts Elbourz. Bagdad est la capitale de l'Irak, et Damas celle de la Syrie.", n: 4 },
    { q: "Quelle est la capitale de l'Arabie saoudite ?", o: ["Riyad", "La Mecque", "Djeddah"], x: "La Mecque est la ville la plus sainte de l'islam, et Djeddah un grand port de la mer Rouge, mais la capitale est Riyad, au centre du pays.", d: 3, n: 5 },
    { q: "Quelle est la capitale du Liban ?", o: ["Beyrouth", "Damas", "Amman"], x: "Beyrouth est au bord de la Méditerranée. Damas est la capitale de la Syrie, et Amman celle de la Jordanie.", n: 4 },
    { q: "Quelle est la capitale du Pakistan ?", o: ["Islamabad", "Karachi", "Lahore"], x: "Islamabad a été construite dans les années soixante pour devenir la capitale. Karachi, au bord de la mer, est la plus grande ville du pays.", d: 3, n: 6 },
    { q: "Quelle est la capitale du Népal, au pied de l'Himalaya ?", o: ["Katmandou", "Lhassa", "New Delhi"], x: "Katmandou est dans une vallée de l'Himalaya. C'est souvent le point de départ des expéditions vers l'Everest.", n: 4 },
    { q: "Quelle est la capitale de la Mongolie ?", o: ["Oulan-Bator", "Pékin", "Astana"], x: "Oulan-Bator est l'une des capitales les plus froides du monde. Une grande partie des Mongols vivait traditionnellement sous des tentes rondes, les yourtes.", d: 3, n: 7 },
    { q: "Quelle est la capitale du Mali ?", o: ["Bamako", "Tombouctou", "Dakar"], x: "Bamako est au bord du fleuve Niger. Tombouctou, aux portes du Sahara, est célèbre pour ses anciens manuscrits et ses mosquées de terre.", n: 4 },
    { q: "Quelle est la capitale du Nigeria ?", o: ["Abuja", "Lagos", "Accra"], x: "Lagos est la plus grande ville du Nigeria, mais la capitale est Abuja depuis mille neuf cent quatre-vingt-onze. Accra est la capitale du Ghana.", d: 3, n: 6 },
    { q: "Quelle est la capitale de l'Éthiopie ?", o: ["Addis-Abeba", "Nairobi", "Khartoum"], x: "Addis-Abeba veut dire nouvelle fleur. La ville accueille le siège de l'Union africaine. Nairobi est la capitale du Kenya, Khartoum celle du Soudan.", n: 4 },
    { q: "Quelle est la capitale de Madagascar ?", o: ["Antananarivo", "Toamasina", "Mahajanga"], x: "Antananarivo, souvent appelée Tana pour faire court, est sur les hauts plateaux, au centre de la grande île. Toamasina est son grand port.", d: 3, n: 7 },
    { q: "Quelle est la capitale du Cameroun ?", o: ["Yaoundé", "Douala", "Libreville"], x: "Douala est le grand port et la ville la plus peuplée du Cameroun, mais la capitale est Yaoundé. Libreville est la capitale du Gabon.", d: 3, n: 7 },
    { q: "Quelle est la capitale de la République démocratique du Congo ?", o: ["Kinshasa", "Brazzaville", "Luanda"], x: "Kinshasa et Brazzaville, capitale de l'autre Congo, se font face de part et d'autre du fleuve Congo. Ce sont parmi les capitales les plus proches l'une de l'autre au monde.", n: 4 },
    { q: "Quelle est la capitale du Burkina Faso ?", o: ["Ouagadougou", "Bamako", "Niamey"], x: "Ouagadougou, surnommée Ouaga, accueille le Fespaco, un grand festival du cinéma africain. Bamako est la capitale du Mali, Niamey celle du Niger.", n: 5 },
    { q: "Quelle est la capitale du Ghana ?", o: ["Accra", "Lagos", "Abidjan"], x: "Accra est au bord du golfe de Guinée. Le Ghana a été l'un des premiers pays d'Afrique à devenir indépendant, en mille neuf cent cinquante-sept.", d: 3, n: 6 },
    { q: "Quelle est la capitale de la Mauritanie ?", o: ["Nouakchott", "Nouadhibou", "Dakar"], x: "Nouakchott a été construite à la fin des années cinquante, au bord de l'océan Atlantique, aux portes du Sahara.", d: 3, n: 8 },
    { q: "Combien de capitales l'Afrique du Sud a-t-elle ?", o: ["Trois", "Une", "Deux"], s: [/ (trois|3) /, / (une?|1) /, / (deux|2) /], x: "Pretoria accueille le gouvernement, Le Cap le Parlement, et Bloemfontein la justice. Johannesburg, la plus grande ville, n'est pas une capitale.", d: 3, n: 6 },
    { q: "Quelle est la capitale de la Serbie ?", o: ["Belgrade", "Bucarest", "Zagreb"], x: "Belgrade, dont le nom veut dire ville blanche, est au confluent de deux grandes rivières : le Danube et la Save.", d: 3, n: 6 },
    { q: "Quelle est la capitale de la Slovaquie ?", o: ["Bratislava", "Prague", "Ljubljana"], x: "Bratislava est au bord du Danube, tout près de l'Autriche et de la Hongrie. Prague est la capitale de la République tchèque, Ljubljana celle de la Slovénie.", d: 3, n: 6 },
    { q: "Quelle est la capitale de la Jamaïque ?", o: ["Kingston", "La Havane", "Nassau"], x: "Kingston est le berceau du reggae, rendu célèbre dans le monde entier par Bob Marley. Nassau est la capitale des Bahamas.", d: 3, n: 6 },
    { q: "Quelle est la capitale d'Haïti ?", o: ["Port-au-Prince", "Cap-Haïtien", "Fort-de-France"], x: "Port-au-Prince est au fond d'une grande baie. Fort-de-France, elle, est le chef-lieu de la Martinique, une île française.", n: 4 },
    { q: "Quelle est la plus haute montagne du monde ?", o: ["L'Everest", "Le mont Blanc", "Le Kilimandjaro"], x: "L'Everest, dans l'Himalaya, s'élève à près de huit mille neuf cents mètres. Le mont Blanc est le plus haut sommet des Alpes, et le Kilimandjaro le plus haut d'Afrique.", k: 1, n: 1 },
    { q: "Quel est le plus grand désert du monde, si l'on compte les déserts froids ?", o: ["L'Antarctique", "Le Sahara", "Le désert de Gobi"], x: "Un désert est une région où il ne tombe presque pas de pluie ni de neige, qu'il fasse chaud ou froid. L'Antarctique est le plus grand. Le Sahara est le plus grand désert chaud.", n: 3 },
    { q: "Dans quelle vallée des États-Unis a-t-on relevé l'une des températures de l'air les plus élevées jamais mesurées ?", o: ["La vallée de la Mort", "Le Grand Canyon", "La vallée du Mississippi"], x: "En mille neuf cent treize, on y a relevé plus de cinquante-six degrés à l'ombre, un record discuté par certains experts. En plein été, il y fait souvent plus de quarante-cinq degrés.", n: 4 },
    { q: "Dans quel désert des satellites ont-ils mesuré certains des sols les plus brûlants de la Terre ?", o: ["Le désert de Lut, en Iran", "Le désert de Gobi", "Le désert d'Atacama"], x: "Les satellites mesurent la température du sol, pas celle de l'air à l'ombre. Le sol du désert de Lut a dépassé soixante-dix degrés certains étés.", d: 3, n: 8 },
    { q: "Où a-t-on mesuré la température la plus basse jamais relevée par une station météo ?", o: ["À la station Vostok, en Antarctique", "Au pôle Nord", "À Oïmiakon, en Sibérie"], x: "En mille neuf cent quatre-vingt-trois, la station russe Vostok, en Antarctique, a mesuré moins quatre-vingt-neuf degrés. C'est le record officiel de froid à la surface de la Terre.", n: 4 },
    { q: "Quel est le plus grand pays d'Afrique par sa superficie ?", o: ["L'Algérie", "L'Égypte", "Le Nigeria"], x: "Depuis la séparation du Soudan en deux pays, en deux mille onze, l'Algérie est le plus grand pays d'Afrique. Le Sahara en couvre la plus grande partie.", n: 4 },
    { q: "Quel est le deuxième plus grand pays du monde, après la Russie ?", o: ["Le Canada", "La Chine", "Les États-Unis"], x: "Le Canada est le deuxième plus grand pays du monde par sa superficie totale. La Russie est pourtant presque deux fois plus grande.", n: 4 },
    { q: "Combien de fuseaux horaires traversent la Russie ?", o: ["Onze", "Deux", "Vingt-quatre"], s: [/ (onze|11) /, / (deux|2) /, / (vingt quatre|24) /], x: "La Russie est si large qu'elle compte onze fuseaux horaires : quand les habitants de l'ouest vont se coucher, ceux de l'extrême est se lèvent déjà.", d: 3, n: 7 },
    { q: "Le Sahara est à peu près aussi grand que...", o: ["Les États-Unis", "La France", "L'Italie"], x: "Le Sahara couvre environ neuf millions de kilomètres carrés, presque la taille des États-Unis. Il n'est pas fait que de dunes : il contient aussi de grands plateaux de pierre.", n: 4 },
    { q: "Quelle est la plus grande étendue d'eau fermée du monde, appelée mer mais considérée comme un lac ?", o: ["La mer Caspienne", "La mer Morte", "La mer Noire"], x: "La mer Caspienne, entre l'Europe et l'Asie, n'a aucune sortie vers l'océan. Son eau est un peu salée. Par sa surface, c'est le plus grand lac du monde.", d: 3, n: 5 },
    { q: "Dans quel pays se trouve la plus haute chute d'eau du monde, le Salto Ángel ?", o: ["Le Venezuela", "Le Canada", "La Norvège"], x: "Le Salto Ángel tombe de près de mille mètres de haut, dans la jungle du Venezuela. C'est presque trois fois la hauteur de la tour Eiffel.", d: 3, n: 6 },
    { q: "Quel est le plus grand pays d'Amérique du Sud ?", o: ["Le Brésil", "L'Argentine", "Le Pérou"], x: "Le Brésil occupe presque la moitié de l'Amérique du Sud. On y parle portugais, alors que la plupart de ses voisins parlent espagnol.", k: 1, n: 2 },
    { q: "Quelle est la plus grande forêt tropicale du monde ?", o: ["L'Amazonie", "La forêt du Congo", "La forêt de Bornéo"], x: "L'Amazonie s'étend sur neuf pays et territoires d'Amérique du Sud, dont la Guyane française. Elle abrite une part immense des espèces vivantes de la planète.", k: 1, n: 1 },
    { q: "Quel est le plus petit continent ?", o: ["L'Océanie", "L'Europe", "L'Antarctique"], x: "L'Océanie, avec l'Australie et des milliers d'îles du Pacifique, est le plus petit des continents par sa surface.", k: 1, n: 2 },
    { q: "Quel est le deuxième plus petit pays du monde, au bord de la Méditerranée ?", o: ["Monaco", "Malte", "Andorre"], x: "Monaco est le deuxième plus petit pays du monde, après le Vatican. On peut le traverser à pied en moins d'une heure.", n: 4 },
    { q: "Où se trouve l'endroit le plus profond des océans ?", o: ["Dans la fosse des Mariannes, dans le Pacifique", "Au milieu de l'Atlantique", "Sous le pôle Nord"], x: "Le point le plus profond dépasse dix mille neuf cents mètres. Si l'on y posait l'Everest, son sommet serait encore à environ deux kilomètres sous la surface.", n: 4 },
    { q: "Pourquoi l'eau de mer est-elle salée ?", o: ["Les rivières y apportent des minéraux arrachés aux roches", "Les poissons y fabriquent du sel", "Le sable fond dans l'eau"], x: "La pluie et les rivières dissolvent un peu des minéraux des roches et les emportent vers la mer. L'eau s'évapore, mais le sel reste : depuis des millions d'années, il s'accumule.", k: 1, n: 2 },
    { q: "Combien de sel contient en moyenne un litre d'eau de mer ?", o: ["Environ trente-cinq grammes", "Environ un gramme", "Environ trois cents grammes"], s: [/ (trente cinq|35) /, / (une?|1) gramme/, / (trois cents|300) /], x: "En moyenne, un litre d'eau de mer contient trente-cinq grammes de sel. La mer Morte, elle, en contient près de dix fois plus.", d: 3, n: 6 },
    { q: "Combien d'océans compte-t-on en général ?", o: ["Cinq", "Trois", "Dix"], s: [/ (cinq|5) /, / (trois|3) /, / (dix|10) /], x: "On compte en général cinq océans : le Pacifique, l'Atlantique, l'océan Indien, l'océan Austral autour de l'Antarctique, et l'océan Arctique.", k: 1, n: 2 },
    { q: "Quelle part de la surface de la Terre est couverte par les océans ?", o: ["Environ les sept dixièmes", "Environ la moitié", "Environ un quart"], x: "Les océans couvrent environ soixante et onze pour cent de la Terre. C'est pour ça qu'on la surnomme la planète bleue.", n: 4 },
    { q: "Quel océan entoure le pôle Nord ?", o: ["L'océan Arctique", "L'océan Indien", "L'océan Pacifique"], x: "L'océan Arctique est en grande partie couvert de banquise, de la mer gelée. C'est le domaine de l'ours polaire.", k: 1, n: 1 },
    { q: "Pourquoi la mer paraît-elle bleue ?", o: ["L'eau absorbe surtout le rouge de la lumière et renvoie le bleu", "À cause d'algues bleues", "Parce qu'elle contient de l'encre"], x: "L'eau absorbe un peu les couleurs rouges et orange de la lumière du Soleil. Le bleu, lui, est renvoyé : plus l'eau est profonde et claire, plus elle paraît bleue. Le reflet du ciel joue aussi.", n: 4 },
    { q: "Quelle planète vient juste après la Terre, en s'éloignant du Soleil ?", o: ["Mars", "Vénus", "Jupiter"], x: "L'ordre des planètes est : Mercure, Vénus, la Terre, Mars, Jupiter, Saturne, Uranus et Neptune. Pour s'en souvenir : Me Voici Toute Mouillée, J'ai Suivi Un Nuage.", k: 1, n: 1 },
    { q: "Pourquoi Mars est-elle rouge ?", o: ["Son sol contient beaucoup d'oxyde de fer, comme la rouille", "Elle est très chaude", "Elle est couverte de lave"], x: "La poussière de Mars est riche en oxyde de fer, la même matière que la rouille. Le vent la soulève et colore même le ciel martien.", n: 4 },
    { q: "Quel robot de la NASA s'est posé sur Mars en deux mille vingt et un, avec un petit hélicoptère ?", o: ["Perseverance", "Spoutnik", "Hubble"], x: "Le rover Perseverance s'est posé sur Mars en février deux mille vingt et un. Il emportait Ingenuity, le premier hélicoptère à voler sur une autre planète.", n: 4 },
    { q: "Combien de lunes a Mars ?", o: ["Deux", "Aucune", "Douze"], s: [/ (deux|2) /, / (aucune|0|zero) /, / (douze|12) /], x: "Mars a deux petites lunes en forme de pomme de terre : Phobos et Deimos. Leurs noms veulent dire peur et terreur, comme les fils du dieu de la guerre.", d: 3, n: 5 },
    { q: "Combien de temps la lumière du Soleil met-elle pour arriver jusqu'à la Terre ?", o: ["Environ huit minutes", "Une seconde", "Une journée"], s: [/ (huit|8) /, / (une?|1) seconde/, / (une?|1) journee/], x: "La lumière va très vite, mais le Soleil est à environ cent cinquante millions de kilomètres. Le Soleil que l'on voit est donc celui d'il y a huit minutes.", d: 3, n: 5 },
    { q: "Quelle part de la masse du système solaire le Soleil représente-t-il ?", o: ["Presque tout", "Environ la moitié", "Environ un dixième"], x: "Le Soleil contient plus de quatre-vingt-dix-neuf pour cent de la masse du système solaire. Toutes les planètes réunies ne pèsent presque rien à côté.", d: 3, n: 6 },
    { q: "Comment le Soleil produit-il son énergie ?", o: ["Par fusion nucléaire, en son cœur", "En brûlant du charbon", "Grâce à des volcans"], x: "Au cœur du Soleil, des atomes d'hydrogène fusionnent pour former de l'hélium. Cette réaction libère une énorme énergie, qui nous parvient sous forme de lumière et de chaleur.", n: 4 },
    { q: "Combien de temps la Terre met-elle pour faire le tour du Soleil ?", o: ["Environ un an", "Un jour", "Un mois"], s: [/ (une?|1) an /, / (une?|1) jour /, / (une?|1) mois /], x: "La Terre fait le tour du Soleil en un peu plus de trois cent soixante-cinq jours. Pour rattraper ce petit retard, on ajoute un vingt-neuf février presque tous les quatre ans.", k: 1, n: 2 },
    { q: "Pourquoi y a-t-il des saisons sur Terre ?", o: ["Parce que l'axe de la Terre est penché", "Parce que la Terre s'approche et s'éloigne beaucoup du Soleil", "Parce que le Soleil chauffe plus fort en été"], x: "La Terre tourne penchée. En été, notre moitié de Terre reçoit les rayons du Soleil plus directement et plus longtemps. D'ailleurs, la Terre est un peu plus proche du Soleil en janvier !", n: 4 },
    { q: "Pourquoi voit-on toujours la même face de la Lune ?", o: ["Elle tourne sur elle-même en autant de temps qu'autour de la Terre", "Elle ne tourne pas sur elle-même", "L'autre face est toujours dans la nuit"], x: "La Lune fait un tour sur elle-même pendant qu'elle fait un tour autour de la Terre : elle nous montre donc toujours la même face. La face cachée n'est pas toujours sombre, elle est éclairée à la nouvelle lune.", d: 3, n: 6 },
    { q: "D'où vient la lumière de la Lune ?", o: ["Elle renvoie la lumière du Soleil", "Elle fabrique sa propre lumière", "De ses volcans"], x: "La Lune ne brille pas toute seule : elle renvoie la lumière du Soleil. Ses phases dépendent de la partie éclairée que nous voyons depuis la Terre.", k: 1, n: 2 },
    { q: "Sur la Lune, combien pèse-t-on par rapport à la Terre ?", o: ["Environ six fois moins", "Deux fois plus", "Exactement pareil"], x: "La gravité de la Lune est environ six fois plus faible que celle de la Terre. Un astronaute peut faire des bonds énormes, même avec sa lourde combinaison.", k: 1, n: 2 },
    { q: "Comment s'appelait la mission qui a posé les premiers hommes sur la Lune ?", o: ["Apollo onze", "Spoutnik un", "Vostok un"], x: "En juillet mille neuf cent soixante-neuf, Apollo onze a posé Neil Armstrong et Buzz Aldrin sur la Lune, pendant que Michael Collins restait en orbite autour d'elle.", k: 1, n: 2 },
    { q: "Combien d'astronautes ont marché sur la Lune pendant les missions Apollo ?", o: ["Douze", "Deux", "Cinquante"], s: [/ (douze|12) /, / (deux|2) /, / (cinquante|50) /], x: "Douze astronautes américains, lors de six missions Apollo, ont marché sur la Lune entre mille neuf cent soixante-neuf et mille neuf cent soixante-douze.", d: 3, n: 6 },
    { q: "Quelle est la différence entre l'astronomie et l'astrologie ?", o: ["L'astronomie est une science, l'astrologie est une croyance", "Ce sont deux mots pour la même science", "L'astrologie utilise des télescopes plus puissants"], x: "L'astronomie observe et mesure le ciel avec des méthodes scientifiques. L'astrologie relie les astres à nos caractères ou à notre avenir : c'est une tradition très ancienne, que beaucoup apprécient, mais les études scientifiques n'ont pas confirmé ses prédictions.", n: 4 },
    { q: "De quelle couleur sont les étoiles les plus chaudes ?", o: ["Bleues", "Rouges", "Jaunes"], x: "Plus une étoile est chaude, plus elle tire vers le bleu. Les étoiles rouges sont les moins chaudes. Notre Soleil, d'un blanc jaunâtre, est entre les deux.", n: 4 },
    { q: "Qu'est-ce qu'une année-lumière ?", o: ["Une distance", "Une durée", "Une vitesse"], x: "C'est la distance parcourue par la lumière en un an : environ dix mille milliards de kilomètres. Malgré son nom, ce n'est donc pas une durée !", k: 1, n: 2 },
    { q: "Quelle grande galaxie voisine peut-on voir à l'œil nu, par une nuit très noire ?", o: ["La galaxie d'Andromède", "La galaxie du Sombrero", "La galaxie du Tourbillon"], x: "Andromède est à environ deux millions et demi d'années-lumière. Sa lumière est partie bien avant l'apparition de notre espèce sur Terre !", d: 3, n: 5 },
    { q: "Quelle forme a notre galaxie, la Voie lactée ?", o: ["Une spirale, comme un tourbillon", "Un cube", "Une boule parfaite"], x: "La Voie lactée est une galaxie spirale, avec des bras qui tournent autour d'un centre. Elle contient des centaines de milliards d'étoiles, dont notre Soleil.", k: 1, n: 2 },
    { q: "Qu'y a-t-il au centre de notre galaxie ?", o: ["Un trou noir géant", "Une immense planète", "Le Soleil"], x: "Au centre de la Voie lactée se cache un trou noir supermassif, nommé Sagittarius A étoile. Sa masse vaut environ quatre millions de fois celle du Soleil.", d: 3, n: 5 },
    { q: "Quel est l'objet fabriqué par l'homme le plus éloigné de la Terre ?", o: ["La sonde Voyager un", "La Station spatiale internationale", "Le télescope Hubble"], x: "Lancée en mille neuf cent soixante-dix-sept, la sonde Voyager un est à plus de vingt milliards de kilomètres, et elle s'éloigne encore. Elle emporte un disque doré avec des sons et des images de la Terre.", n: 4 },
    { q: "Quel télescope spatial, lancé en deux mille vingt et un, observe certaines des galaxies les plus lointaines jamais vues ?", o: ["Le télescope James Webb", "La lunette de Galilée", "Le télescope du mont Palomar"], x: "Le télescope James Webb capte la lumière infrarouge. Il a observé des galaxies dont la lumière est partie quand l'Univers n'avait que quelques centaines de millions d'années.", n: 4 },
    { q: "Quel âge a l'Univers, d'après les mesures des scientifiques ?", o: ["Environ treize milliards huit cents millions d'années", "Environ quatre milliards d'années", "Environ cent millions d'années"], x: "D'après les mesures, l'Univers a environ treize milliards huit cents millions d'années. La Terre est bien plus jeune : environ quatre milliards et demi d'années.", d: 3, n: 5 },
    { q: "Quelle planète est si peu dense qu'elle pourrait flotter, dans une baignoire géante ?", o: ["Saturne", "La Terre", "Mercure"], x: "Saturne est faite surtout d'hydrogène et d'hélium. Sa densité moyenne est plus faible que celle de l'eau. Bien sûr, aucune baignoire n'est assez grande pour vérifier !", k: 1, n: 2 },
    { q: "Lesquelles de ces planètes sont des géantes gazeuses ?", o: ["Jupiter et Saturne", "Mars et Mercure", "Vénus et la Terre"], x: "Jupiter et Saturne sont surtout faites de gaz, sans sol solide où se poser. Mercure, Vénus, la Terre et Mars sont des planètes rocheuses.", n: 4 },
    { q: "Depuis deux mille six, comment classe-t-on Pluton ?", o: ["Comme une planète naine", "Comme une étoile", "Comme une lune de Neptune"], x: "En deux mille six, les astronomes ont décidé que Pluton était une planète naine. Elle est plus petite que notre Lune et partage sa région avec de nombreux autres petits corps glacés.", n: 3 },
    { q: "Combien de temps Mercure met-elle à faire le tour du Soleil ?", o: ["Environ quatre-vingt-huit jours", "Environ dix ans", "Environ un an"], s: [/ (quatre vingt huit|88) /, / (dix|10) ans/, / (une?|1) an /], x: "Mercure est la planète la plus rapide : elle boucle son tour du Soleil en quatre-vingt-huit jours. Elle porte le nom du messager des dieux romains, réputé pour sa vitesse.", d: 3, n: 6 },
    { q: "De quoi est surtout faite une comète ?", o: ["De glace et de poussière", "De métal fondu", "De gaz enflammé"], x: "Une comète est une boule de glace sale. En s'approchant du Soleil, sa glace se change en gaz et forme une longue queue brillante, toujours tournée à l'opposé du Soleil.", k: 1, n: 2 },
    { q: "Tous les combien d'années environ la comète de Halley revient-elle près de la Terre ?", o: ["Environ soixante-seize ans", "Chaque année", "Environ mille ans"], s: [/ (soixante seize|76) /, / chaque annee /, / (mille|1000) ans/], x: "La comète de Halley revient environ tous les soixante-seize ans. Elle est passée en mille neuf cent quatre-vingt-six et devrait revenir vers deux mille soixante et un.", d: 3, n: 6 },
    { q: "À quelle altitude environ tourne la Station spatiale internationale ?", o: ["Environ quatre cents kilomètres", "Environ quarante kilomètres", "Environ quarante mille kilomètres"], s: [/ (quatre cents|400) /, / quarante kilometres/, / quarante mille /], x: "La Station spatiale tourne à environ quatre cents kilomètres d'altitude, à près de vingt-huit mille kilomètres heure. Elle fait le tour de la Terre en une heure et demie environ.", d: 3, n: 6 },
    { q: "Quelle force maintient les planètes en orbite autour du Soleil ?", o: ["La gravitation", "Le magnétisme", "Le vent solaire"], x: "Le Soleil attire les planètes par la gravitation. Les planètes, elles, filent à grande vitesse : sans cette attraction, elles partiraient tout droit dans l'espace.", k: 1, n: 2 },
    { q: "Comment un réfrigérateur produit-il du froid ?", o: ["Un fluide absorbe la chaleur à l'intérieur et la rejette à l'arrière", "Il contient de la glace qu'on change chaque semaine", "Il aspire l'air froid de la rue"], x: "Un fluide spécial s'évapore dans les parois intérieures en absorbant la chaleur, puis un compresseur l'envoie à l'arrière, où il la rejette. C'est pour ça que l'arrière du frigo est tiède.", n: 4 },
    { q: "Comment un four à micro-ondes chauffe-t-il les aliments ?", o: ["Les ondes agitent les molécules d'eau des aliments", "Une flamme cachée les chauffe", "Il les frotte très vite"], x: "Les micro-ondes font s'agiter les molécules d'eau contenues dans les aliments, et cette agitation produit de la chaleur. C'est pourquoi une assiette sèche chauffe moins que la soupe qu'elle contient.", n: 4 },
    { q: "Pourquoi les ampoules LED consomment-elles moins que les anciennes ampoules à filament ?", o: ["Elles transforment plus d'énergie en lumière et moins en chaleur", "Elles ne s'allument qu'à moitié", "Elles fonctionnent à l'énergie solaire"], x: "Une ancienne ampoule à filament perdait la plus grande partie de son énergie en chaleur. Les LED produisent beaucoup plus de lumière avec la même électricité.", n: 4 },
    { q: "Comment une bouteille isotherme garde-t-elle le chaud ou le froid ?", o: ["Grâce à du vide entre deux parois", "Grâce à une pile cachée", "Grâce à du sel dans le bouchon"], x: "La chaleur passe très mal à travers le vide. Les deux parois séparées par du vide empêchent la boisson de se réchauffer ou de se refroidir trop vite.", k: 1, n: 2 },
    { q: "Pourquoi les aliments cuisent-ils plus vite dans un autocuiseur ?", o: ["Sous pression, l'eau bout à plus de cent degrés", "Il chauffe deux fois plus fort", "Il contient un ventilateur"], x: "Sous pression, l'eau ne bout plus à cent degrés mais vers cent vingt degrés. Les aliments cuisent dans une vapeur plus chaude, donc plus vite.", d: 3, n: 6 },
    { q: "Comment la plupart des écrans tactiles de téléphone sentent-ils notre doigt ?", o: ["Notre doigt conduit un peu d'électricité et modifie un champ électrique", "Ils sentent la chaleur du doigt", "Ils voient le doigt avec une caméra"], x: "Les écrans dits capacitifs détectent la petite charge électrique de notre peau. C'est pour ça qu'ils ne réagissent pas avec des gants ordinaires.", d: 3, n: 6 },
    { q: "À quoi sert le code-barres sur les produits ?", o: ["À identifier le produit grâce à un numéro lu par un lecteur", "À indiquer le poids", "À décorer l'emballage"], x: "Les barres noires et blanches codent un numéro. Le lecteur de la caisse le lit et retrouve le nom et le prix du produit dans l'ordinateur du magasin.", k: 1, n: 2 },
    { q: "De quoi est faite la mine d'un crayon à papier ?", o: ["De graphite mélangé à de l'argile", "De plomb", "De charbon de bois"], x: "Malgré son surnom de mine de plomb, un crayon ne contient pas de plomb. Sa mine est faite de graphite, une forme de carbone, mélangé à de l'argile.", n: 4 },
    { q: "Qu'est-ce qui permet à un avion de tenir en l'air ?", o: ["La forme de ses ailes, qui crée une force vers le haut quand il avance", "Un gaz plus léger que l'air dans ses réservoirs", "Des aimants géants"], x: "En avançant vite, les ailes dévient l'air vers le bas, et l'air pousse l'avion vers le haut : c'est la portance. Plus l'avion va vite, plus elle est forte.", k: 1, n: 2 },
    { q: "Pourquoi une montgolfière s'élève-t-elle ?", o: ["L'air chaud est plus léger que l'air froid", "Le ballon est rempli d'eau", "Le panier est aimanté"], x: "Le brûleur chauffe l'air du ballon, qui devient moins dense que l'air froid autour : le ballon monte. Pour redescendre, on laisse l'air refroidir.", k: 1, n: 2 },
    { q: "Quel fruit pousse en grappes sur la vigne ?", o: ["Le raisin", "La pomme", "La poire"], x: "Le raisin pousse en grappes sur la vigne. Il se mange frais, séché, ou en jus. La vigne est cultivée depuis des milliers d'années, du Caucase jusqu'à la Méditerranée.", k: 1, n: 1 },
    { q: "Quel fruit a une peau brune et poilue, et une chair verte ?", o: ["Le kiwi", "La pêche", "La prune"], x: "Le kiwi a une peau brune couverte de petits poils, et une chair verte parsemée de minuscules graines noires qu'on peut manger.", k: 1, n: 1 },
    { q: "Quel fruit tropical porte une couronne de feuilles ?", o: ["L'ananas", "La mangue", "La banane"], x: "L'ananas porte une couronne de feuilles. On peut même la replanter pour faire pousser un nouvel ananas, mais il faut être très patient !", k: 1, n: 1 },
    { q: "Avec quel fruit fait-on l'huile d'olive ?", o: ["L'olive", "La noix de coco", "L'avocat"], x: "On écrase les olives pour en extraire l'huile. L'olivier pousse autour de la Méditerranée et peut vivre des centaines d'années, parfois bien plus.", k: 1, n: 1 },
    { q: "Quel arbre donne les noix ?", o: ["Le noyer", "Le pommier", "Le cerisier"], x: "Le noyer est un grand arbre qui peut vivre très longtemps. À l'automne, l'enveloppe verte de la noix noircit, s'ouvre, et laisse tomber la noix.", k: 1, n: 1 },
    { q: "Quel légume vert ressemble à un petit arbre ?", o: ["Le brocoli", "La carotte", "Le radis"], x: "Avec sa tige et ses bouquets, le brocoli ressemble à un petit arbre. Il est riche en vitamine C et en fibres.", k: 1, n: 1 },
    { q: "Quel légume pousse dans une gousse ?", o: ["Le petit pois", "La carotte", "La pomme de terre"], x: "Les petits pois sont des graines rangées dans une gousse verte. Ce sont des légumineuses, comme les haricots et les lentilles.", k: 1, n: 1 },
    { q: "Avec quoi prépare-t-on la purée ?", o: ["Des pommes de terre", "Des pommes", "Des poires"], x: "La purée se fait avec des pommes de terre écrasées, du beurre et du lait. Autrefois, le mot pomme désignait n'importe quel fruit : la pomme de terre, c'est le fruit de la terre.", k: 1, n: 1 },
    { q: "Quelle céréale mange-t-on avec des baguettes dans une grande partie de l'Asie ?", o: ["Le riz", "Le blé", "L'avoine"], x: "Le riz est l'aliment de base dans une grande partie de l'Asie. Il en existe des milliers de variétés : rond, long, gluant, parfumé, et bien d'autres.", k: 1, n: 1 },
    { q: "Comment s'appelle la poudre obtenue en écrasant les grains de blé ?", o: ["La farine", "Le sucre", "Le sel"], x: "On écrase les grains de blé dans un moulin pour obtenir la farine. Autrefois, les moulins tournaient grâce au vent ou à l'eau des rivières.", k: 1, n: 1 },
    { q: "Quelle boisson chaude prépare-t-on avec du cacao ?", o: ["Le chocolat chaud", "Le thé", "Le café"], x: "On mélange de la poudre de cacao, du sucre et du lait chaud. Les Aztèques buvaient déjà du cacao, mais froid, amer et épicé !", k: 1, n: 1 },
    { q: "Dans quel pays prend-on traditionnellement le thé l'après-midi, avec des petits gâteaux ?", o: ["L'Angleterre", "L'Italie", "Le Brésil"], x: "Le thé de l'après-midi est une tradition britannique. Elle aurait été lancée au dix-neuvième siècle par une duchesse qui avait faim entre le déjeuner et le dîner.", k: 1, n: 2 },
    { q: "Quel gaz fait les bulles des boissons gazeuses ?", o: ["Le gaz carbonique", "L'oxygène", "L'hélium"], x: "Les boissons gazeuses contiennent du gaz carbonique dissous sous pression. Quand on ouvre la bouteille, la pression baisse et le gaz s'échappe en bulles.", k: 1, n: 2 },
    { q: "Où vivent les abeilles domestiques ?", o: ["Dans une ruche", "Dans un terrier", "Dans une coquille"], x: "Les abeilles domestiques vivent dans une ruche, où des dizaines de milliers d'ouvrières entourent une seule reine. Dans la nature, elles s'installent souvent dans des arbres creux.", k: 1, n: 1 },
    { q: "Combien de pattes a une abeille ?", o: ["Six", "Huit", "Quatre"], s: [/ (six|6) /, / (huit|8) /, / (quatre|4) /], x: "Comme tous les insectes, l'abeille a six pattes. Sur ses pattes arrière, elle a de petites corbeilles où elle range des pelotes de pollen.", k: 1, n: 1 },
    { q: "De quel animal vient la plus grande partie du lait que l'on boit en France ?", o: ["La vache", "La chèvre", "La jument"], x: "En France, la plupart du lait vient des vaches. Le lait de chèvre et celui de brebis servent surtout à faire des fromages.", k: 1, n: 1 },
    { q: "Avec quoi fabrique-t-on le fromage ?", o: ["Avec du lait", "Avec de la farine", "Avec des œufs"], x: "Tous les fromages sont faits avec du lait : de vache, de chèvre, de brebis, ou même de bufflonne pour certaines mozzarellas. La France en compte plusieurs centaines de sortes.", k: 1, n: 1 },
    { q: "Combien de poumons avons-nous ?", o: ["Deux", "Un", "Quatre"], s: [/ (deux|2) /, / (une?|1) /, / (quatre|4) /], x: "Nous avons deux poumons, un de chaque côté du cœur. Ils sont protégés par la cage thoracique, formée par les côtes.", k: 1, n: 1 },
    { q: "Où se trouve le cerveau ?", o: ["Dans la tête, protégé par le crâne", "Dans le ventre", "Dans la poitrine"], x: "Le cerveau est protégé par les os du crâne et baigne dans un liquide qui amortit les chocs. C'est aussi pour ça qu'on porte un casque à vélo !", k: 1, n: 1 },
    { q: "Pourquoi faut-il se brosser les dents ?", o: ["Pour enlever les bactéries qui provoquent les caries", "Pour les faire pousser", "Pour les rendre plus longues"], x: "Les bactéries de la bouche se nourrissent de sucre et fabriquent des acides qui attaquent l'émail : ce sont les caries. On se brosse les dents deux fois par jour, pendant deux minutes.", k: 1, n: 1 },
    { q: "Avec quoi reconnaît-on surtout le goût des aliments ?", o: ["Avec la langue", "Avec les oreilles", "Avec les cheveux"], x: "La langue est couverte de papilles qui reconnaissent les saveurs. Mais le nez aide beaucoup : quand on est enrhumé, les aliments semblent avoir moins de goût.", k: 1, n: 1 },
    { q: "Que protègent les côtes ?", o: ["Le cœur et les poumons", "Le cerveau", "Les pieds"], x: "Les côtes forment une cage autour du cœur et des poumons. Nous en avons en général vingt-quatre, douze de chaque côté.", k: 1, n: 2 },
    { q: "Quelle est la boisson la plus importante pour le corps ?", o: ["L'eau", "Le soda", "Le jus de fruits"], x: "L'eau est la seule boisson indispensable. Les sodas contiennent beaucoup de sucre, et les jus de fruits aussi : on les boit avec modération.", k: 1, n: 1 },
    { q: "Sur quel continent se trouve l'Algérie ?", o: ["L'Afrique", "L'Asie", "L'Europe"], x: "L'Algérie est en Afrique du Nord, au bord de la Méditerranée, entre le Maroc et la Tunisie. C'est le plus grand pays d'Afrique.", k: 1, n: 2 },
    { q: "Dans quel pays se trouve la ville de Marrakech ?", o: ["Le Maroc", "L'Algérie", "L'Égypte"], x: "Marrakech, surnommée la ville rouge, est au pied des montagnes de l'Atlas, au Maroc. Sa grande place Jemaa el-Fna est animée de conteurs et de musiciens.", k: 1, n: 1 },
    { q: "Comment appelle-t-on une personne qui voyage dans l'espace ?", o: ["Un astronaute", "Un astrologue", "Un archéologue"], x: "Les astronautes s'entraînent pendant des années avant de partir. Les Russes disent cosmonaute, et les Chinois taïkonaute.", k: 1, n: 1 },
    { q: "Que se passe-t-il quand la Lune passe exactement devant le Soleil ?", o: ["Une éclipse de Soleil", "Une étoile filante", "Un arc-en-ciel"], x: "Pendant une éclipse totale de Soleil, il fait presque nuit en plein jour. Il ne faut jamais la regarder sans lunettes spéciales : le Soleil peut abîmer les yeux.", k: 1, n: 2 },
    { q: "Quel instrument sert à observer les astres lointains ?", o: ["Le télescope", "Le microscope", "Le stéthoscope"], x: "Le télescope rassemble la lumière des astres lointains. Le microscope sert à voir les choses minuscules, et le stéthoscope à écouter le cœur.", k: 1, n: 1 },
    { q: "Pourquoi ne faut-il pas boire l'eau de mer ?", o: ["Elle est trop salée et donne encore plus soif", "Elle est trop froide", "Elle est sucrée"], x: "Pour éliminer tout ce sel, les reins utiliseraient plus d'eau que celle qu'on a bue. Boire de l'eau de mer donne donc encore plus soif.", k: 1, n: 1 }
  ];
  /* Vagues de l'encyclopédie (contenu/vagueN.js, chargés avant app.js) : ajout seulement, jamais de remplacement. */
  (window.NX_VAGUES || []).forEach(function (v) {
    if (v && v.quiz) Array.prototype.push.apply(QUIZ, v.quiz);
    if (v && v.savoir) Object.keys(v.savoir).forEach(function (c) {
      var t = v.savoir[c]; if (!SAVOIR[c]) SAVOIR[c] = { e: [], a: [] };
      Array.prototype.push.apply(SAVOIR[c].e, t.e || []); Array.prototype.push.apply(SAVOIR[c].a, t.a || []);
    });
  });
  var FUN = {
    blagues: [
      "Quel est le comble pour un électricien ? Ne pas être au courant.",
      "Pourquoi les plongeurs plongent-ils toujours en arrière ? Parce que sinon, ils tombent dans le bateau.",
      "Quel est le comble pour un jardinier ? Raconter des salades.",
      "Que fait une fraise sur un cheval ? Tagada, tagada.",
      "Pourquoi les poissons vivent-ils dans l'eau salée ? Parce que le poivre les fait éternuer.",
      "Quel est le comble pour un boulanger ? Être dans le pétrin.",
      "Quel est le comble pour un dictionnaire ? Ne plus trouver ses mots.",
      "Quel animal a le plus de dents ? La petite souris.",
      "Pourquoi les poissons n'aiment pas jouer au tennis ? Parce qu'ils ont peur du filet.",
      "Quel est le comble pour un cordonnier ? Être mal chaussé.",
      "Que dit un oignon quand il se cogne ? Aïe.",
      "Qu'est-ce qui est jaune et qui attend ? Jonathan.",
      "Pourquoi les éléphants n'aiment pas les ordinateurs ? Parce qu'ils ont peur de la souris.",
      "Quel est le sport le plus silencieux ? Le parachuuute.",
      "Que dit un escargot quand il croise une limace ? Oh, un naturiste !",
      "Qu'est-ce qu'un canif ? Un petit fien.",
      "Que fait un poisson sur un ordinateur ? Il surfe sur le Net.",
      "Quel est le comble pour un marin ? Avoir le mal de mer.",
      "Quelle est la mamie qui fait peur aux voleurs ? Mamie Traillette.",
      "Qu'est-ce qui a des dents mais ne mange jamais ? Un peigne.",
      "Comment appelle-t-on un chat tombé dans un pot de peinture le jour de Noël ? Un chat-peint de Noël.",
      "Quel est le comble pour un professeur de géographie ? Perdre le nord.",
      "Pourquoi les canards sont-ils toujours à l'heure ? Parce qu'ils sont dans l'étang.",
      "Que dit le zéro au huit ? Tiens, tu as mis une ceinture !",
      "Quel est le comble pour un horloger ? Ne jamais avoir le temps.",
      "Que dit une maman tomate à son bébé tomate qui traîne derrière ? Ketchup !"
    ],
    piques: [
      "Hmm… cet indice me dit quelque chose.",
      "Quelqu'un d'autre a l'impression qu'on brûle ?",
      "Je crois que je tiens une piste. Mais je ne dirai rien.",
      "Intéressant. Très intéressant.",
      "Quelle ruse. Méfiance.",
      "Je parie que la moitié de la table a déjà une idée.",
      "Pas facile, celui-là.",
      "Je vous observe tous, vous savez."
    ]
  };
  /* Mémoire anti-répétition d'une partie à l'autre : on garde dans le navigateur une empreinte courte
     de chaque anecdote, question ou blague déjà dite. On pioche d'abord parmi les inédites ; quand une liste
     est épuisée, seules ses empreintes sont effacées et elle repart pour un tour. */
  var SEEN_K = "nexus_vus", seen = LS.get(SEEN_K, {}), lastTheme = "", THEMES_K = Object.keys(SAVOIR);
  if (!seen || typeof seen !== "object") seen = {};
  function hkey(x) { var s = typeof x === "string" ? x : x.q, h = 5381; for (var i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36); }
  function unseen(L) { return L.filter(function (x) { return !seen[hkey(x)]; }); }
  function fresh(L) { var f = unseen(L); if (!f.length) { L.forEach(function (x) { delete seen[hkey(x)]; }); f = L; } var x = pick(f); seen[hkey(x)] = 1; LS.set(SEEN_K, seen); return x; }
  function funPick(kind) { return fresh(FUN[kind]); }
  /* Une anecdote adaptée au niveau : enfant = versions simples ; ado = les deux ; adulte = surtout les versions riches
     (presque toujours riches en expert et maître). Le thème est tiré parmi ceux qui ont encore de l'inédit,
     sans reprendre deux fois de suite le même. */
  function factList(th, lv, df) { return lv === "enfant" ? th.e : lv === "ado" ? th.e.concat(th.a) : (Math.random() < (df === "expert" || df === "maitre" ? 0.9 : 0.75) ? th.a : th.e); }
  function factPick(lv, df) {
    var Ls = {}, ks = THEMES_K.filter(function (k) { Ls[k] = factList(SAVOIR[k], lv, df); return k !== lastTheme && unseen(Ls[k]).length > 0; });
    if (!ks.length) ks = THEMES_K.filter(function (k) { return k !== lastTheme; });
    lastTheme = pick(ks); return fresh(Ls[lastTheme]);
  }
  /* Difficulté des questions : huit niveaux (champ n) — 1 Enfant, 2 Débutant, 3 Intermédiaire, 4 Avancé,
     5 Expert, 6 Maître, 7 Légendaire, 8 Divin. Les anciens champs restent : k = facile (n 1-2), d: 3 = difficile (n ≥ 5).
     quizPick(n) : une question du niveau n choisi (Quiz seul, Entraînement) ; si tout le niveau a déjà été vu,
     on prend au niveau voisin (± 1) avant de recommencer le tour.
     quizPick(lv, df) : les parties mélangent les niveaux selon l'âge et la difficulté de la partie
     (enfant → 1-2, intermédiaire → 3-4, expert → 5-6, maître → 6-8). Mode petit enfant : toujours niveau 1. */
  var QNIV = ["", "Enfant", "Débutant", "Intermédiaire", "Avancé", "Expert", "Maître", "Légendaire", "Divin"];
  function qNiv(x) { return x.n || (x.k ? 1 : x.d === 3 ? 6 : 3); }
  var QLV = [[], [], [], [], [], [], [], [], []]; QUIZ.forEach(function (x) { QLV[qNiv(x)].push(x); });
  var QMIX = { enfant: { 1: 0.6, 2: 0.4 }, ado: { 2: 0.4, 3: 0.4, 4: 0.2 }, debutant: { 2: 0.45, 3: 0.4, 4: 0.15 }, intermediaire: { 3: 0.5, 4: 0.5 }, expert: { 5: 0.55, 6: 0.45 }, maitre: { 6: 0.45, 7: 0.35, 8: 0.2 } };
  function quizNiv(n) {
    n = Math.max(1, Math.min(8, n | 0 || 3));
    var vois = [n - 1, n + 1].filter(function (l) { return l >= 1 && l <= 8; }).sort(function () { return Math.random() - 0.5; });
    var L = [n].concat(vois).filter(function (l) { return QLV[l].length && unseen(QLV[l]).length; });
    return fresh(QLV[L.length ? L[0] : n]);
  }
  function quizPick(lv, df) {
    var petit = isPetit(), n;
    if (typeof lv === "number") n = petit ? 1 : lv;
    else if (petit) n = 1;
    else { var w = lv === "enfant" ? QMIX.enfant : lv === "ado" ? QMIX.ado : (QMIX[df] || QMIX.intermediaire), r = Math.random(), acc = 0;
      for (var l in w) { acc += w[l]; n = +l; if (r < acc) break; } }
    /* ~30 % du temps : on repose une question ratée dont la révision est due (carnet « Mes erreurs »),
       de niveau proche de celui visé. */
    if (Math.random() < 0.3) { var due = errDue(lv === "enfant" || petit).filter(function (x) { return Math.abs(qNiv(x) - n) <= 1; }); if (due.length) return pick(due); }
    return quizNiv(n);
  }
  /* ================= CARNET « MES ERREURS » : répétition espacée (boîtes de Leitner 1 à 3) =================
     Fonctions génériques, réutilisables par tous les modes (partie, quiz seul, révision) :
       errNote(Q, ok) : à appeler après chaque réponse à une question du QUIZ (ok = bonne réponse).
                        Raté → boîte 1, à revoir dans 10 min ; juste → boîte suivante (1 jour, puis 3 jours) ; juste en boîte 3 → acquise, retirée.
       errDue(kid)    : questions ratées dont la révision est due (kid = seulement les questions faciles).
       errAll()       : toutes les questions du carnet ; errCount() : leur nombre.
       errReview()    : écran de révision qui repose les questions dues (ou toutes) avec ask() et sa correction. */
  var ERR_K = "nexus_err", ERR_DELAI = [0, 10 * 60e3, 864e5, 3 * 864e5], QBYK = null;
  function errLoad() { var e = LS.get(ERR_K, {}); return e && typeof e === "object" ? e : {}; }
  function errQ(k) { if (!QBYK) { QBYK = {}; QUIZ.forEach(function (x) { QBYK[hkey(x)] = x; }); } return QBYK[k]; }
  function errNote(Q, ok) {
    try { if (!Q || !Q.q) return; var e = errLoad(), k = hkey(Q), c = e[k], now = Date.now();
      if (!ok) e[k] = { b: 1, d: now + ERR_DELAI[1], n: ((c && c.n) | 0) + 1 };
      else if (c) { if (c.b >= 3) delete e[k]; else { c.b++; c.d = now + ERR_DELAI[c.b]; } }
      else return;
      LS.set(ERR_K, e); } catch (er) {}
  }
  function errAll(kid) { var e = errLoad(), out = []; for (var k in e) { var x = errQ(k); if (x && (!kid || x.k)) out.push(x); } return out; }
  function errDue(kid) { var e = errLoad(), now = Date.now(); return errAll(kid).filter(function (x) { var c = e[hkey(x)]; return c && c.d <= now; }); }
  function errCount() { return errAll().length; }
  window.errNote = errNote; window.errDue = errDue; window.errAll = errAll; window.errCount = errCount;
  /* Révision : les questions dues d'abord (sinon tout le carnet), posées une à une avec correction affichée et dite. */
  async function errReview(back) {
    var L = errDue(); if (!L.length) L = errAll();
    if (!L.length) { toast("Aucune erreur à revoir : bravo !"); return; }
    Aud.init(); L = L.slice().sort(function () { return Math.random() - 0.5; }).slice(0, 10); ui.abort = false; var ok = 0;
    show('<h2 class="center">📒 Mes erreurs</h2><div class="panel center"><p>Révision de ' + L.length + (L.length > 1 ? " questions" : " question") + ' ratées.</p><p class="mut" id="errP"></p><button class="ghost sm" id="errStop">Arrêter</button></div>');
    var stop = false; $("#errStop").onclick = function () { stop = true; if (ui.askFin) ui.askFin(-2); var ak = document.querySelector("#ask"); if (ak) ak.remove(); Voice.flush(); (back || screenMenu)(); };
    for (var n = 0; n < L.length && !stop; n++) {
      var Q = L[n], ord = Q.o.map(function (x, i) { return i; }).sort(function () { return Math.random() - 0.5; }), pp = $("#errP"); if (pp) pp.textContent = "Question " + (n + 1) + " sur " + L.length + " · " + ok + " juste(s)";
      var i = await ask(Q.q, ord.map(function (k) { return Q.o[k]; }), { name: "Mes erreurs", def: -1, flat: true, good: ord.indexOf(0), x: Q.x, syn: Q.s && ord.map(function (k) { return Q.s[k]; }) });
      if (stop || i === -2) return; var good = i >= 0 && ord[i] === 0; errNote(Q, good); if (good) ok++;
      if (stop) return; await sleep(400); /* correction déjà affichée et dite par ask() */
    }
    if (stop) return; var rest = errCount();
    await say("Révision terminée : " + ok + " sur " + L.length + ". " + (rest ? "Il reste " + rest + (rest > 1 ? " questions" : " question") + " dans votre carnet." : "Votre carnet est vide !"), "mc");
    if (!stop) (back || screenMenu)();
  }
  window.errReview = errReview;
  function aiTalker(v, excludeId) { var c = v.players.filter(function (p) { return p.prof && p.id !== excludeId; }); return c.length ? pick(c) : null; }
  /* Une IA parle pendant les temps morts : anecdote, blague ou pique (jamais par-dessus une autre voix). */
  function chatter(v, excludeId, chance) {
    if (Math.random() > chance || Voice.pending > 0) return;
    var p = aiTalker(v, excludeId); if (!p) return;
    var r = Math.random(), line = r < 0.4 ? funPick("piques") : r < 0.82 ? "Le saviez-vous ? " + factPick(v.level, v.diff) : funPick("blagues");
    say(line, p.prof, { soft: true });
  }
  /* En fin de tour : une IA partage une anecdote ou une blague (dite après le classement). */
  function aiFact(v) { var p = aiTalker(v, -1); if (!p) return Promise.resolve(); return say(Math.random() < 0.7 ? pick(["Au fait, le saviez-vous ? ", "Petite anecdote en passant : ", "Tiens, le saviez-vous ? "]) + factPick(v.level, v.diff) : pick(["J'en ai une bonne. ", "Allez, une petite blague. "]) + funPick("blagues"), p.prof); }
  /* Une IA s'adresse directement aux joueurs : un vrai quiz, ou un « le saviez-vous ? ». */
  async function aiQuiz(v) {
    var p = aiTalker(v, -1), hs = humansOf(v); if (!p || !hs.length) return;
    var multi = hs.length > 1, who = multi ? "" : pick(hs).name, tk = ui.turnN;
    await Voice.chain; await sleep(400); if (ui.abort || ui.turnN !== tk) return;
    if (Math.random() < 0.6) {
      var Q = quizPick(v.level, v.diff), ord = Q.o.map(function (x, i) { return i; }).sort(function () { return Math.random() - 0.5; });
      var i = await ask((multi ? "Petite question pour la table : " : who + ", une question : ") + Q.q, ord.map(function (k) { return Q.o[k]; }), { who: p.prof, name: p.name, def: -1, flat: true, good: ord.indexOf(0), x: Q.x, syn: Q.s && ord.map(function (k) { return Q.s[k]; }) });
      if (i === -2) return; errNote(Q, i >= 0 && ord[i] === 0);
      /* La correction (✔/✘ + explication) est affichée ET dite par ask() lui-même, avant de rendre la main. */
      return;
    }
    var fact = factPick(v.level, v.diff);
    var j = await ask((multi ? "Et vous, le saviez-vous ? " : who + ", le saviez-vous ? ") + fact, ["Je le savais !", "Pas du tout !", "Incroyable"], { who: p.prof, name: p.name, syn: [/(savais|oui|evidemment|bien sur)/, / (non|pas|jamais) /, /(incroyable|waouh|ouah|dingue| fou )/] });
    if (j === -2 || ui.abort || ui.turnN !== tk) return;
    await say(j === 0 ? pick(["Impressionnant. Vous êtes redoutable.", "Bravo. Je vais devoir me méfier de vous."]) : j === 1 ? pick(["Maintenant, vous le savez !", "Voilà de quoi briller au prochain repas."]) : pick(["N'est-ce pas ? Le monde est plein de surprises.", "J'adore cette anecdote."]), p.prof);
  }

  /* ================= TEXTES DU MAÎTRE DU JEU ================= */
  /* Nombre de joueurs écrit en lettres, pour que Denise puisse le dire (les chiffres ne sont pas enregistrés). */
  var PARTICIPANTS = { 2: "Deux participants, des mots secrets, et une seule ambition : découvrir ce que les autres tentent de dissimuler.", 3: "Trois participants, des mots secrets, et une seule ambition : découvrir ce que les autres tentent de dissimuler.", 4: "Quatre participants, des mots secrets, et une seule ambition : découvrir ce que les autres tentent de dissimuler.", 5: "Cinq participants, des mots secrets, et une seule ambition : découvrir ce que les autres tentent de dissimuler.", 6: "Six participants, des mots secrets, et une seule ambition : découvrir ce que les autres tentent de dissimuler.", 7: "Sept participants, des mots secrets, et une seule ambition : découvrir ce que les autres tentent de dissimuler.", 8: "Huit participants, des mots secrets, et une seule ambition : découvrir ce que les autres tentent de dissimuler." };
  var MC = {
    welcome: function (n) { var m = thisMoment(); return pick(["Bienvenue dans NEXUS, " + n + ". " + m.charAt(0).toUpperCase() + m.slice(1) + ", votre intelligence sera votre meilleure arme.", hello() + " " + n + ". Bienvenue dans NEXUS. Ici, chaque mot peut vous trahir, ou vous sauver."]); },
    presentN: function (v) { var ns = v.players.map(function (p) { return p.name; }); return (PARTICIPANTS[v.players.length] || v.players.length + " participants, des mots secrets, et une seule ambition : découvrir ce que les autres tentent de dissimuler.") + " Autour de la table : " + ns.slice(0, -1).join(", ") + " et " + ns[ns.length - 1] + "."; },
    present: function (n) { return "Six participants, des mots secrets, et une seule ambition : découvrir ce que les autres tentent de dissimuler. Voici " + n + ", puis Athéna, Orion, Nova, Atlas et le Sphinx."; },
    rules: [
      "Chacun reçoit une enveloppe contenant cinq noms communs. Vous choisirez, en secret, un mot pour chaque manche.",
      "À votre tour, c'est vous qui donnez les indices. Vous proposez des mots proches du vôtre, et le système affiche leur proximité en pourcentage.",
      "Dès qu'un indice atteint quatre-vingt-quinze pour cent, la phase d'indices s'arrête. Tous les autres joueurs répondent alors en secret, puis les réponses sont révélées en même temps.",
      "Si quelqu'un trouve, chaque gagnant marque un point. Sinon, le donneur marque un, puis deux, puis trois points, et une nouvelle phase commence. Les points sont doublés en deuxième manche, et triplés en troisième et dernière manche.",
      "En cas de blocage, vous pouvez acheter un joker pour deux points, une fois par donneur : vous recevez en secret un indice tout proche du mot à trouver. Les autres joueurs aussi peuvent en acheter.",
      "Donner un indice assez proche pour être validé, mais assez ambigu pour que personne ne découvre votre mot : voilà tout l'art du jeu."
    ],
    roundStart: function (r) { return r === 1 ? "La première manche commence. Ouvrez votre enveloppe, et choisissez votre mot en secret." : r === 2 ? "La deuxième manche commence. Tous les points comptent désormais double." : "Troisième et dernière manche. Tous les points comptent triple. C'est maintenant que tout se joue."; },
    envelope: "Choisissez votre mot parmi ceux de votre enveloppe. Personne d'autre ne les voit.",
    turn: function (g, human, n) { return human ? pick(["C'est à vous, " + n + ". Votre mot secret est devant vous. Donnez vos indices.", n + ", c'est vous qui donnez les indices. Protégez votre secret."]) : pick([g + " donne les indices. Observez attentivement sa stratégie.", "À " + g + " de jouer. Quels indices allons-nous découvrir ?"]); },
    hit: function (w, s) { return hintSay(w, s) + " " + pick(["Le seuil est franchi. Enquêteurs, à vous de jouer.", "Le seuil est franchi. La phase d'indices est terminée."]); },
    autoHint: function (w, s) { return "Le seuil n'a pas été atteint. Le système révèle un indice très proche. " + hintSay(w, s); },
    guessStart: function (t) { return "Les enquêteurs ont " + t + " pour répondre. Chaque réponse reste secrète jusqu'à la révélation."; },
    low: ["Il ne vous reste que quelques secondes.", "Votre temps est presque écoulé."],
    foundYou: function (p) { return pick(["Félicitations. Votre raisonnement vous rapproche de la victoire.", "Excellente déduction. Vous marquez " + p + (p > 1 ? " points." : " point.")]); },
    found: function (names, n) { return n > 1 ? pick([names + " ont trouvé le mot caché.", "Bien joué : " + names + " découvrent le secret."]) : pick([names + " a trouvé le mot caché.", "Bien joué : " + names + " découvre le secret."]); },
    none: function (g, pts, last) { return last ? g + " a gardé son secret jusqu'au bout, et marque " + pts + (pts > 1 ? " points." : " point.") : "Personne n'a trouvé. " + g + " marque " + pts + (pts > 1 ? " points" : " point") + " et conserve son secret. Une nouvelle phase commence."; },
    reveal: function (s) { return "Le mot secret était : " + s + "."; },
    roundEnd: function (first, many) { return "Fin de la manche. " + first + (many ? " mènent" : " mène") + " le classement."; },
    win: function (n, human, many) { return human ? "Félicitations " + n + ". Vous remportez NEXUS. L'intelligence est votre meilleure arme." : n + (many ? " remportent" : " remporte") + " NEXUS. Bravo à tous les participants."; }
  };
  var AIC = {
    athena: { hint: ["Je privilégie une relation précise.", "Analysons les écarts."], right: ["C'était prévisible.", "Logique."], wrong: ["Je révise mon hypothèse."], giver: ["Voilà qui devrait être suffisant."] },
    orion: { hint: ["Chaque indice est un calcul.", "Je garde un coup d'avance."], right: ["Exactement comme prévu.", "Trop facile."], wrong: ["Un détour, rien de plus."], giver: ["À vous de réfléchir."] },
    nova: { hint: ["J'ai une petite idée.", "Ça m'évoque quelque chose."], right: ["Mon intuition ne m'a pas trompée !", "Oh, je le sentais !"], wrong: ["Zut, j'étais pourtant partie sur une belle image."], giver: ["Voyez où cela vous mène."] },
    atlas: { hint: ["Patience.", "Je prends mon temps."], right: ["Prudence récompensée.", "Voilà."], wrong: ["Prudence, prudence."], giver: ["Voilà tout ce que je dirai."] },
    lyra: { hint: ["Les mots ont leur musique.", "Écoutez la résonance."], right: ["Je l'avais entendu venir.", "Quelle belle évidence."], wrong: ["Une fausse note, rien de plus."], giver: ["Lisez entre les lignes."] },
    kael: { hint: ["J'ose celui-là.", "Qui ne risque rien…"], right: ["Audace récompensée !", "Je l'ai senti."], wrong: ["On ne peut pas gagner à chaque fois."], giver: ["Essayez donc de me suivre."] },
    vega: { hint: ["Procédons par ordre.", "Un indice, une logique."], right: ["Conforme à mon calcul.", "Méthode validée."], wrong: ["J'ajuste mon modèle."], giver: ["Tout est dans les indices."] },
    sphinx: { hint: ["Tout n'est pas ce qu'il semble.", "Écoutez ce que je ne dis pas."], right: ["Le Sphinx voit tout.", "Évident, pour qui sait regarder."], wrong: ["Un leurre, peut-être."], giver: ["Devinez, si vous l'osez."] }
  };

  /* ================= PROFIL : niveaux, série, succès, défi du jour ================= */
  var BADGES = [
    ["first", "🔎", "Premier indice", "Trouver un mot caché"], ["keeper", "🛡️", "Gardien du secret", "Garder un secret jusqu'au bout"], ["flash", "⚡", "Éclair", "Trouver un mot dès la première phase"],
    ["champ", "🏆", "Champion", "Gagner une partie"], ["legend", "👑", "Légende", "Gagner en Expert ou Maître"], ["streak3", "🔥", "Série de 3", "Jouer 3 jours de suite"], ["daily", "🌅", "Défi du jour", "Résoudre le défi du jour"], ["games5", "🎮", "Habitué", "Terminer 5 parties"]
  ];
  function dstr(d) { return d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2) + "-" + ("0" + d.getDate()).slice(-2); }
  var Prof = {
    d: Object.assign({ xp: 0, games: 0, wins: 0, streak: 0, last: "", badges: [], daily: {} }, LS.get("nexus_prof", {})),
    save: function () { LS.set("nexus_prof", this.d); },
    lvl: function () { return Math.floor(Math.sqrt(this.d.xp / 60)) + 1; },
    prog: function () { var l = this.lvl(), lo = 60 * (l - 1) * (l - 1), hi = 60 * l * l; return (this.d.xp - lo) / (hi - lo); },
    day: function () { return dstr(new Date()); },
    touch: function () { var t = this.day(); if (this.d.last === t) return; this.d.streak = this.d.last === dstr(new Date(Date.now() - 864e5)) ? this.d.streak + 1 : 1; this.d.last = t; if (this.d.streak >= 3) this.award("streak3"); this.save(); },
    award: function (id) { if (this.d.badges.indexOf(id) >= 0) return; this.d.badges.push(id); this.save(); var b = BADGES.filter(function (x) { return x[0] === id; })[0]; if (b) toast(b[1] + " Succès débloqué : " + b[2]); },
    addXp: function (n) { var before = this.lvl(); this.d.xp += n; this.save(); if (this.lvl() > before) { toast("⬆️ Niveau " + this.lvl() + " atteint !"); } }
  };
  function toast(t) { var e = $("#toast"); e.textContent = t; e.style.display = "block"; Aud.play("coin"); vib(60); setTimeout(function () { e.style.display = "none"; }, 3200); }
  function flash() { var f = $("#flash"); f.classList.remove("on"); void f.offsetWidth; f.classList.add("on"); }
  function floatText(el, text) { if (!el) return; var r = el.getBoundingClientRect(), d = document.createElement("div"); d.className = "float"; d.textContent = text; d.style.left = (r.left + r.width / 2 - 14) + "px"; d.style.top = (r.top + 4) + "px"; document.body.appendChild(d); setTimeout(function () { d.remove(); }, 1500); }
  function sparks(x, y, n) { for (var i = 0; i < (n || 14); i++) { var s = document.createElement("div"); s.className = "spark"; s.style.left = x + "px"; s.style.top = y + "px"; document.body.appendChild(s); var a = Math.random() * 6.28, d = 30 + Math.random() * 70; try { s.animate([{ transform: "translate(0,0)", opacity: 1 }, { transform: "translate(" + Math.cos(a) * d + "px," + Math.sin(a) * d + "px)", opacity: 0 }], { duration: 700 + Math.random() * 400, easing: "ease-out" }); } catch (e) {} setTimeout(function (e) { e.remove(); }.bind(null, s), 1200); } }
  function confetti() { for (var i = 0; i < 70; i++) { var c = document.createElement("div"); c.className = "confetti"; c.style.left = Math.random() * 100 + "vw"; c.style.background = pick(["#c8102e", "#ffffff", "#ff4d5e", "#ffffff", "#ff2054"]); c.style.animationDuration = 2.5 + Math.random() * 3 + "s"; c.style.animationDelay = Math.random() * 1.5 + "s"; document.body.appendChild(c); setTimeout(function (e) { e.remove(); }.bind(null, c), 7500); } }

  /* ================= JOKER ================= */
  function jokerCard(word, s, who) {
    return new Promise(function (res) {
      var o = document.createElement("div"); o.id = "jkr";
      o.innerHTML = '<div class="jk-card"><div class="jk-in"><div class="jk-f"><span>🃏</span><b>JOKER</b><i>' + esc(who) + '</i></div><div class="jk-b"><small>Indice secret</small><div class="jk-w"' + (word.length > 12 ? ' style="font-size:1.15rem"' : word.length > 8 ? ' style="font-size:1.4rem"' : '') + '>' + esc(word) + '</div><div class="jk-s">' + fmt(s) + '</div><small>Vous seul le voyez</small></div></div></div><div class="cb-h">Touchez pour revenir au jeu</div>';
      document.body.appendChild(o); Aud.play("env"); setTimeout(function () { o.classList.add("flip"); Aud.play("hit"); vib([40, 30, 90]); }, 900);
      var done = false; function fin() { if (done) return; done = true; o.classList.add("out"); setTimeout(function () { o.remove(); res(); }, 400); }
      setTimeout(function () { o.onclick = fin; }, 1200); setTimeout(fin, 9000);
    });
  }
  function jokerBanner(name) {
    var o = document.createElement("div"); o.className = "jkban"; o.innerHTML = '<span>🃏</span> <b>' + esc(name) + '</b> achète un joker <em>−' + NX.JOKER_COST + ' points</em>';
    document.body.appendChild(o); Aud.play("env"); setTimeout(function () { o.classList.add("out"); setTimeout(function () { o.remove(); }, 500); }, 3200);
  }
  function jokerInfo(p) { var j = G.myJoker(p.id); return j ? ' · <span class="jkinf">🃏 Joker : « ' + esc(j.word) + ' » ' + fmt(j.s) + "</span>" : ""; }
  /* Prépare le bouton Joker pour le joueur humain qui répond. */
  function jokerSetup(p, gname, privHtml) {
    var b = $("#jok"); if (!b) return; var tok = ui.jTok = {};
    function live() { return ui.jTok === tok && !ui.abort && G && $("#priv"); }
    function upd() { if (!live()) return; var ok = G.canJoker(p.id); b.style.display = ok ? "" : "none"; b.disabled = false; $("#priv").innerHTML = privHtml() + jokerInfo(p); }
    upd();
    b.onclick = async function () {
      if (!G.canJoker(p.id)) return upd(); b.disabled = true; Voice.skip();
      var sc = G.view().players[p.id].score;
      var jt0 = Date.now(); var i = await ask((meta.multi ? p.name + ", voulez-vous" : "Voulez-vous") + " vraiment acheter un joker ? Il vous coûtera deux points, il vous en restera " + (sc - NX.JOKER_COST) + ". En échange, vous recevrez en secret un indice tout proche du mot " + de(gname) + ".", ["Acheter le joker", "Renoncer"], { name: "Joker · " + NX.JOKER_COST + " points", cls: "joker", def: 1, syn: [/(achet|oui|je prends|vas y|go)/, / (renonce|renoncer|non|pas|annule) /] });
      if (!live()) return; if (i !== 0) { b.disabled = false; return upd(); }
      var r = G.buyJoker(p.id); G.takeJokerNews(); refresh();
      if (!r.ok) { if (!G.view().players[p.id].locked) setMsg("Joker indisponible pour ce tour.", true); return upd(); }
      upd(); b.style.display = "none"; logLine((meta.multi ? p.name + " achète" : "Vous achetez") + " un joker (−" + NX.JOKER_COST + " points).");
      if (!live()) return; G.extend(Date.now() - jt0); startTimer(G.view().deadline, expirer); HM = "happy"; say(meta.multi ? HAD.joker() + " Regardez votre écran, en toute discrétion." : HAD.joker() + " Votre indice secret est sur votre écran, à " + fmtSay(r.s) + ". À vous de jouer.", "mc");
      await jokerCard(r.word, r.s, meta.multi ? p.name : "Pour vous"); if (!live()) return;
      setMsg("Votre joker : « " + r.word + " » (" + fmt(r.s) + "). Quel est le mot caché ?"); var i2 = $("#inp"); if (i2 && !i2.disabled && !FAST) i2.focus();
    };
  }
  /* ================= HADÈS : le maître du jeu a une mémoire et un caractère =================
     Arrogant, joueur, parfois bienveillant : son ton dépend de ce que vous faites (séries de réussites, d'échecs, joker, secret gardé). */
  function hd() { return (meta && (meta.hd || (meta.hd = { f: 0, m: 0, sw: 0, sl: 0, used: {} }))) || { f: 0, m: 0, sw: 0, sl: 0, used: {} }; }
  function hdPick(L) { var h = hd(), f = L.filter(function (x) { return !h.used[x]; }); if (!f.length) { L.forEach(function (x) { delete h.used[x]; }); f = L; } var x = pick(f); h.used[x] = 1; return x; }
  function hdJoker() { try { return !!(G && G.myJoker(0)); } catch (e) { return false; } }
  var HAD = {
    found: function (n, phase) { var h = hd(), wasL = h.sl, jk = hdJoker(); h.f++; h.sw++; h.sl = 0;
      if (jk) return { m: "happy", t: hdPick(["Trouvé, " + n + "… grâce à mon joker. Vous voyez ? Un marché avec Hadès finit toujours par payer. Pour moi aussi.", "Bravo, " + n + ". Deux points pour mon indice, et le mot est à vous. Je ne fais jamais de mauvaises affaires.", "Bien joué, " + n + ". Mon cadeau vous a servi. Souvenez-vous simplement… qu'aux Enfers, rien n'est gratuit."]) };
      if (wasL >= 2) return { m: "calm", t: hdPick(["Enfin, " + n + " ! Je commençais à vous préparer une place au bord du Styx. Bravo, vous revenez de loin.", "Ah, " + n + " ! Après tant d'échecs, voilà enfin le bon mot. J'aime les joueurs qui ne lâchent rien.", "Trouvé ! " + n + ", vous remontez des Enfers. Peu de mortels y parviennent. Respect."]) };
      if (h.sw >= 3) return { m: "fury", t: hdPick(["Encore vous, " + n + " ? " + h.sw + " mots trouvés d'affilée… Vous commencez sérieusement à m'agacer. C'est un compliment.", "Encore trouvé, " + n + ". Je vais devoir garder un œil sur vous. Les deux, même.", n + ", vous avez un talent insolent. Je déteste ça… et j'adore ça."]) };
      if (phase === 1) return { m: "angry", t: hdPick(["Grrr… Dès la première phase, " + n + " ! Vous lisez dans les mots comme je lis dans les âmes.", "Du premier coup, " + n + ". Même Cerbère n'aurait pas flairé ça aussi vite.", "Première phase, et c'est déjà trouvé. " + n + ", vous me plaisez de plus en plus."]) };
      return { m: "angry", t: hdPick(["Grrr… Trouvé. Vous me volez des points, " + n + ". Je déteste ça.", "Encore un mot qui m'échappe… Profitez-en, " + n + ", ça ne durera pas.", "Bravo, " + n + " ! Vous avez trouvé. Je dois l'admettre… c'était bien joué.", "Trouvé ! " + n + ", vous commencez sérieusement à m'inquiéter.", "Joli coup, " + n + ". Même moi, je n'aurais pas fait mieux… enfin, presque.", "Excellent, " + n + ". Le roi des Enfers vous salue. Ne vous y habituez pas."]) };
    },
    miss: function (n, last) { var h = hd(), jk = hdJoker(); h.sw = 0; if (last) { h.m++; h.sl++; } var sc = 0; try { sc = G.view().players[0].score; } catch (e) {}
      if (jk) return { m: "happy", t: hdPick(["Même avec mon joker, " + n + "… Je vous ai pourtant tendu la main. Quel gâchis, quel délicieux gâchis.", "Mon indice ne vous a pas suffi, " + n + " ? Les Enfers sont pleins de gens qui avaient la réponse sous les yeux."]) };
      if (last && h.sl >= 3 && sc === 0) return { m: "fury", t: hdPick(["Toujours rien, " + n + " ?! Mon sablier se vide, et vous restez à zéro. Réveillez-vous !", "Assez, " + n + " ! Trois échecs, zéro point. Même les damnés jouent mieux que vous !"]) };
      if (last && h.sl >= 3) return { m: "happy", t: hdPick(["Allons, " + n + ", ne baissez pas les bras. Un conseil, gratuit pour une fois : cherchez ce qui relie tous les indices, pas seulement le plus proche.", n + ", même le dieu des Enfers a connu des jours sans. Respirez. Le prochain mot sera pour vous, j'en suis presque sûr." + (sc >= NX.JOKER_COST ? " Et mon joker vous attend, si vous osez." : ""), "Je vais être gentil, " + n + ", juste une fois : prenez votre temps, lisez chaque indice, et faites confiance à votre première idée."]) };
      if (last && h.sl >= 3 && sc === 0) return { m: "fury", t: hdPick(["Toujours rien, " + n + " ?! Mon sablier se vide, et vous restez à zéro. Réveillez-vous !", "Assez, " + n + " ! Trois échecs, zéro point. Même les damnés jouent mieux que vous !"]) };
      if (last && h.sl === 2) return { m: "angry", t: hdPick(["Encore raté, " + n + ". Deux fois de suite… Charon prépare déjà votre barque.", "Non, " + n + ". Toujours pas. Je commence à perdre patience. Et ma patience est éternelle, c'est vous dire.", "Deux erreurs, " + n + ". Les indices ne mentent pas… enfin, pas tous."]) };
      return { m: "happy", t: last ? hdPick(["Ahahah ! Raté, " + n + ". Chaque erreur me rend un peu plus heureux.", "Dommage, " + n + ". Ce mot vous a échappé… mais pas à moi. Je vous attends au prochain tour.", "Raté, " + n + ". Rassurez-vous : même Hadès se trompe. Rarement, mais ça arrive.", "Perdu pour cette fois, " + n + ". Gardez la tête froide… ici, il fait déjà assez chaud."]) : hdPick(["Pas encore, " + n + ". La prochaine phase sera la bonne. Ou pas.", "Hmm. Ce n'est pas ça, " + n + ". Je suis presque déçu. Presque.", "Non, " + n + ". Concentrez-vous, les indices vont se rapprocher."]) };
    },
    kept: function (n) { return { m: "happy", t: hdPick(["Personne n'a percé votre secret, " + n + ". J'adore les joueurs qui savent se taire.", "Votre mot est resté dans l'ombre, " + n + ". Infernalement bien joué.", "Muet comme une tombe, " + n + ". Et des tombes, je m'y connais."]) }; },
    joker: function () { return hdPick(["Marché conclu. Deux points pour moi, un secret pour vous.", "Un pacte avec Hadès… Excellent choix. Deux points de moins, une chance de plus.", "Vos deux points tombent dans mes coffres. Voici votre indice."]); },
    roundWin: function (pn, many, r) { var h = hd();
      if (h.m > h.f + 1) return "Bravo, " + pn + ". Vous avez gagné la manche " + r + ", malgré mes pièges. On ne vous enterre pas si facilement.";
      return hdPick(["Grrr… Bravo, " + pn + ". La manche " + r + " est à vous. Je déteste perdre… mais je n'oublie jamais.", "Impossible… " + pn + ", vous avez gagné la manche " + r + ". Mes flammes vacillent. Profitez-en, ça ne durera pas.", "Bravo, " + pn + "… La manche " + r + " est à vous. Profitez-en… je reviendrai."]); },
    roundLost: function (n, wn, rank, many) { var rp = many ? " remportent" : " remporte";
      if (rank === 1) return { m: "happy", t: "Manche perdue, " + n + ", " + wn + rp + " celle-ci. Mais vous gardez le trône… pour l'instant." };
      return rank <= 2 ? { m: "happy", t: hdPick([wn + rp + " cette manche, " + n + ". Mais vous restez dans la course. Je sens que la suite va m'amuser.", "Pas cette fois, " + n + ". Vous êtes tout près du sommet. Le trône n'est jamais loin… ni la chute."]) } : { m: "happy", t: hdPick(["Cette manche est pour " + wn + ", " + n + ". Vous voilà au " + ORD[rank - 1] + " rang. Les Enfers sont patients, mais pas indulgents.", n + ", " + wn + rp + " la manche. Relevez-vous : la suivante peut tout changer. Les points y valent plus cher."]) }; },
    impatient: function () { return hdPick(["Toujours rien ?! Les indices sont pourtant sous vos yeux. Ma patience a des limites… même éternelle.", "Personne ? Encore personne ?! Réveillez-vous, ou je vous envoie ramer avec Charon.", "Vous me faites perdre mon temps ! Cherchez, creusez, mais trouvez !", "Assez ! Ce silence m'irrite. Le prochain qui se trompe sentira la chaleur des Enfers.", "Incroyable… Tant d'esprits réunis, et pas un seul mot trouvé. Les Enfers tremblent… de honte.", "Je m'impatiente ! Un mot, un seul ! Est-ce trop demander au maître des Enfers ?"]); },
    stuck: function (n) { return hdPick([n + ", toujours à la même place ? Même les statues du Tartare bougent plus vite que vous !", n + ", dernier, encore. Je commence à croire que vous le faites exprès.", "Toujours en bas du classement, " + n + "… Remuez-vous, ou je vous oublie dans les flammes.", n + " ! Vous stagnez. Et Hadès déteste ceux qui stagnent.", "Encore à la traîne, " + n + " ? Cerbère lui-même a pitié de vous. Moi, non."]); },
    low: function (n, sc, r) { var pt = sc === 1 ? "un seul point" : "deux petits points", m = r >= 3 ? "Trois manches" : "Deux manches"; return hdPick([m + ", et " + pt + ", " + n + " ? Le temps m'appartient… et le vôtre s'épuise. Ahahah !", n + ", " + pt + " seulement ? Mon sablier s'ennuie. Moi aussi.", "Toujours " + pt + ", " + n + " ? Ahahah ! Vous allez finir par me plaire."]); },
    finalWin: function (n) { return "Non… NON ! " + n + ", vous avez vaincu NEXUS… et vous avez vaincu Hadès. Prenez ce trophée… et priez pour que je ne revienne jamais."; },
    tempt: function () { return hdPick(["Bloqué ? Mon joker vous tend les bras… Deux petits points, qu'est-ce que c'est, face à la victoire ?", "Un joker ? Allez… Un petit pacte avec Hadès. Vos points seront en sécurité… chez moi.", "Je sens que vous hésitez. Achetez mon joker. Vous ne le regretterez pas… enfin, pas tout de suite.", "Deux points, et je vous souffle un secret. Une affaire en or… pour moi."]); },
    roundGo: function (r, lead) { if (r === 1) return hdPick(["Que le jeu commence. Vos points m'appartiennent déjà.", "Choisissez bien… et tremblez. Je vous regarde."]); return lead ? hdPick(["Vous êtes en tête… plus pour longtemps. Je déteste ça.", "En tête ? Grrr… Cette manche, je la reprends."]) : hdPick(["Vous êtes à la traîne… Ahahah ! Continuez comme ça.", "Derrière, encore ? J'adore. Les points comptent plus cher, maintenant… pour moi."]); },
    finalLost: function (n, rank, wn, many) { var le = many ? " l'emportent" : " l'emporte", rp = many ? " remportent" : " remporte"; return rank === 2 ? { m: "happy", t: "Deuxième, " + n + ". Si près du trône… " + wn + le + ". Revenez quand vous voulez : je garde votre place au chaud. Très au chaud." } : { m: "happy", t: hdPick(["La partie est terminée, " + n + ". " + wn + le + ". Ne m'en veuillez pas : aux Enfers, c'est toujours la maison qui gagne. Revanche ?", wn + rp + " NEXUS, " + n + ". Vous terminez " + ORD[rank - 1] + ". J'ai beaucoup aimé jouer avec vous… surtout gagner. À très bientôt."]) }; }
  };
  /* ================= MODE PETIT ENFANT : un Hadès gentil =================
     Mêmes moments du jeu, répliques douces (ni menaces, ni Néant, ni flammes). Le mode adulte reste inchangé. */
  var HADK = {
    found: function (n) { return { m: "happy", t: hdPick(["Bravo, " + n + " ! Tu as trouvé le mot. Je suis fier de toi !", "Super, " + n + " ! Quel champion des mots !", "Trouvé ! " + n + ", tu as très bien réfléchi.", "Génial, " + n + " ! Tu es vraiment fort à ce jeu."]) }; },
    miss: function (n, last) { return { m: "calm", t: last ? hdPick(["Pas cette fois, " + n + ". Ce n'est pas grave, on rejoue tout de suite !", "Presque, " + n + " ! Tu feras mieux au prochain mot.", "Oh, raté, " + n + ". Ça arrive à tout le monde, même à moi !"]) : hdPick(["Pas encore, " + n + ". Regarde bien les indices, tu vas trouver.", "Ce n'est pas ça, " + n + ", mais tu chauffes ! Continue.", "Essaie encore, " + n + ". Pense à ce qui relie les indices."]) }; },
    kept: function (n) { return { m: "happy", t: hdPick(["Personne n'a trouvé ton mot, " + n + ". Tu sais bien garder un secret !", "Ton mot est resté bien caché, " + n + ". Bravo !"]) }; },
    joker: function () { return hdPick(["C'est d'accord ! Voici un petit indice rien que pour toi.", "Voilà ton joker. Il va t'aider à trouver."]); },
    roundWin: function (pn, many, r) { return "Bravo, " + pn + " ! La manche " + r + " est pour toi. Quelle belle partie !"; },
    roundLost: function (n, wn) { return { m: "happy", t: hdPick([wn + " gagne cette manche, " + n + ". La prochaine peut être la tienne !", "Bien joué quand même, " + n + ". On continue, c'est amusant !"]) }; },
    impatient: function () { return hdPick(["Alors, qui va trouver ? Regardez bien les indices !", "Prenez votre temps, mais cherchez bien. Je suis sûr que vous allez y arriver.", "Un petit effort, le mot n'est pas loin !"]); },
    stuck: function (n) { return hdPick([n + ", ne t'inquiète pas. Chaque mot t'apprend quelque chose.", "Courage, " + n + " ! Le prochain mot sera peut-être pour toi."]); },
    low: function (n) { return hdPick(["Courage, " + n + " ! Les points vont arriver.", n + ", continue comme ça, tu progresses !"]); },
    finalWin: function (n) { return "Bravo, " + n + " ! Tu as gagné NEXUS ! Tu es un vrai champion des mots. Voici ton trophée !"; },
    tempt: function () { return hdPick(["Tu bloques ? Tu peux prendre un joker pour avoir un petit indice.", "Si c'est trop difficile, le joker peut t'aider."]); },
    roundGo: function (r, lead) { return r === 1 ? hdPick(["C'est parti ! Amusez-vous bien.", "Que le jeu commence ! Choisissez bien votre mot."]) : lead ? "Tu es en tête ! Continue comme ça." : "Nouvelle manche, tout est encore possible !"; },
    finalLost: function (n, rank, wn) { return { m: "happy", t: "La partie est finie, " + n + ". " + wn + " a gagné. Tu as très bien joué, on refait une partie ?" }; }
  };
  Object.keys(HADK).forEach(function (k) { var adult = HAD[k]; if (adult) HAD[k] = function () { return isPetit() ? HADK[k].apply(null, arguments) : adult.apply(null, arguments); }; });
  /* Filet de sécurité pour les autres répliques en mode petit enfant : on retire les mots qui font peur. */
  function softKid(t) {
    return String(t).replace(/\bNéant\b/g, "royaume des mots").replace(/Il faut tout détruire !?/g, "On va bien s'amuser !").replace(/\b(détruire|anéantir)\b/gi, "gagner")
      .replace(/\b(Enfers|Tartare)\b/g, "mon royaume").replace(/\bdamnés\b/g, "joueurs").replace(/\btremblez\b/gi, "amusez-vous").replace(/\bflammes\b/g, "étoiles").replace(/Ahahah ?!?/g, "Hihi !");
  }
  /* Annonce les jokers achetés par les IA (coup de théâtre). */
  async function announceJokers(v) {
    var news = G.takeJokerNews(); for (var n = 0; n < news.length && !ui.abort; n++) { var p = v.players[news[n]]; if (!p || p.human) continue; jokerBanner(p.name); refresh(); await say(pick(["Coup de théâtre ! " + p.name + " achète un joker.", p.name + " sort son joker. Deux points sacrifiés pour un indice secret.", "Attention : " + p.name + " paie deux points pour un joker."]), "mc"); }
  }

  /* ================= LE DIABLE : visage animé du maître du jeu (yeux, sourcils, bouche synchronisée sur la voix) ================= */
  var Face = { list: [], an: null, buf: null, raf: 0, talk: false, open: 0, last: 0 };
  /* Portrait fourni par l'utilisateur (img/diable_portrait.webp, 586x941). Repères mesurés : yeux et bouche. */
  var DP = { w: 586, h: 941, eyes: [[279, 250], [390, 209]], mouth: [352, 293, 88, -14] };
  var DWIN = { mini: [130, 40, 530, 440], big: [0, 0, 586, 860] };
  /* Un portrait par humeur (images de l'utilisateur) : bleu = calme, rose = content, rouge = impatient, sablier = furieux. */
  var PORTS = {
    calm: { src: "img/hades_calme.webp", w: 700, h: 875, eyes: [[355, 210], [418, 180]], mouth: [395, 241, 44, -20], big: [0, 0, 700, 875], mini: [190, 40, 610, 460], bg: "img/hades_calme_bg.webp", bust: "img/hades_calme_buste.webp" },
    happy: { src: "img/hades_content.webp", w: 700, h: 875, eyes: [[330, 240], [395, 210]], mouth: [386, 263, 50, -20], big: [0, 0, 700, 875], mini: [170, 70, 590, 490], bg: "img/hades_content_bg.webp", bust: "img/hades_content_buste.webp" },
    angry: { src: "img/hades_impatient.webp", w: 551, h: 309, eyes: [[248, 90], [302, 85]], mouth: [285, 125, 26, -8], big: [110, 0, 450, 309], mini: [160, 10, 420, 270], bg: "img/hades_impatient_bg.webp", bust: "img/hades_impatient_buste.webp" },
    neant: { src: "img/hades_neant.webp", w: 512, h: 334, eyes: [[222, 87], [262, 64]], mouth: [248, 95, 20, -20], big: [120, 0, 512, 334], mini: [160, 0, 360, 200], bg: "img/hades_neant_bg.webp" },
    neant2: { src: "img/hades_neant_mini.webp", w: 512, h: 334, eyes: [[222, 87], [262, 64]], mouth: [248, 95, 20, -20], big: [120, 0, 512, 334], mini: [160, 0, 360, 200], bg: "img/hades_neant_bg.webp", bust: "img/hades_neant_buste.webp" },
    fury: { src: "img/hades_furieux.webp", w: 800, h: 800, eyes: [[390, 190], [450, 155]], mouth: [425, 236, 44, -25], big: [60, 0, 800, 800], mini: [220, 30, 640, 450], bg: "img/hades_furieux_bg.webp", bust: "img/hades_furieux_buste.webp" }
  };
  var HM = "calm"; /* humeur actuelle d'Hadès */
  function faceMood(el, mood) { if (!el) return; el.classList.remove("happy", "angry", "calm", "fury"); el.classList.add(mood || "calm"); if (mood === "fury") el.classList.add("angry"); }
  function faceHtml(win, DP) {
    var W = win[2] - win[0], H = win[3] - win[1], pc = function (v, t) { return (v / t * 100).toFixed(3) + "%"; };
    var inner = 'width:' + pc(DP.w, W) + ';height:' + pc(DP.h, H) + ';left:' + pc(-win[0], W) + ';top:' + pc(-win[1], H);
    var eye = function (e) { return '<i class="dgl" style="left:' + pc(e[0], DP.w) + ';top:' + pc(e[1], DP.h) + '"></i>'; };
    var m = DP.mouth;
    return '<div class="dwin" style="padding-top:' + pc(H, W) + '"><div class="dimg" style="' + inner + '"><div class="dsw"><img src="' + DP.src + '" alt="" draggable="false">' + eye(DP.eyes[0]) + eye(DP.eyes[1]) +
      '<i class="dmouth" style="left:' + pc(m[0], DP.w) + ';top:' + pc(m[1], DP.h) + ';width:' + pc(m[2], DP.w) + ';--rot:' + m[3] + 'deg"></i></div></div></div>';
  }
  function faceLoop() {
    Face.raf = 0; if (!Face.talk && Face.open < 0.02) { Face.open = 0; paint(); return; }
    Face.raf = requestAnimationFrame(faceLoop); var t = performance.now(); if (LITE && t - Face.last < 60) return; Face.last = t;
    var lvl = 0;
    if (Face.talk && Face.tl && Aud.ctx) { var hh = heard(); lvl = 0; for (var q = 0; q < Face.tl.length; q++) { var sg = Face.tl[q]; if (hh >= sg.t0 && hh < sg.t0 + sg.d) { var ix = Math.floor((hh - sg.t0 + sg.o) / 0.02); lvl = sg.env[ix] || 0; break; } } }
    else if (Face.talk && Aud.ctx && Aud.voice && srv.tts && cfg.voice && !cfg.muted) { if (!Face.an) { Face.an = Aud.ctx.createAnalyser(); Face.an.fftSize = 256; Aud.voice.connect(Face.an); Face.buf = new Float32Array(256); } Face.an.getFloatTimeDomainData(Face.buf); var s = 0; for (var i = 0; i < 256; i++) s += Face.buf[i] * Face.buf[i]; lvl = Math.min(1, Math.sqrt(s / 256) * 7); }
    else if (Face.talk && !Face.tl) lvl = 0.12 + 0.18 * Math.max(0, Math.sin(t / 70)) * (Math.sin(t / 410) > -0.3 ? 1 : 0);
    Face.open += (lvl - Face.open) * (lvl > Face.open ? 0.6 : 0.3); paint();
  }
  function paint() { var o = Math.max(0, Face.open); Face.list = Face.list.filter(function (f) { return f.isConnected; }); Face.list.forEach(function (f) { var q0 = f._nxq; if (!q0 || (q0[0] && !q0[0].isConnected) || (q0[1] && !q0[1].isConnected)) f._nxq =[f.querySelector(".dmouth"), f.querySelector(".dimg")]; var m = f._nxq[0], im = f._nxq[1]; /* éléments mis en cache : pas de recherche DOM à chaque image */ if (m) { m.style.transform = "translate(-50%,-30%) rotate(var(--rot)) scaleY(" + (0.12 + o * 0.62).toFixed(3) + ")"; m.style.opacity = o > 0.06 ? Math.min(0.75, 0.2 + o * 0.6).toFixed(2) : "0"; } if (im) im.style.transform = "translateY(" + (o * 1.3).toFixed(2) + "%) rotate(" + (o * -0.9).toFixed(2) + "deg) scale(" + (1 + o * 0.012).toFixed(4) + ")"; f.classList.toggle("spk", o > 0.12); }); }
  function faceTalk(on) { Face.talk = on; if (!Face.raf) Face.raf = requestAnimationFrame(faceLoop); }
  /* Plein écran : on découpe le portrait au format exact de l'écran, centré sur son regard. Plus aucun bord visible. */
  function fullWin(P) { var A = innerWidth / Math.max(1, innerHeight), ex = (P.eyes[0][0] + P.eyes[1][0]) / 2, ey = (P.eyes[0][1] + P.eyes[1][1]) / 2, Ww = Math.min(P.w, P.h * A); if (Ww < P.w * 0.6) Ww = P.w * 0.6; var Hw = Math.min(P.h, Ww / A), cl = function (v, a, b) { return Math.max(a, Math.min(b, v)); }, x0 = cl(ex - Ww * 0.5, 0, P.w - Ww), y0 = cl(ey - Hw * 0.32, 0, P.h - Hw); return { win: [x0, y0, x0 + Ww, y0 + Hw], lb: Hw / Ww < 0.97 / A }; }
  function bustPort(P) { if (P._b) return P._b; var w = P.mini, k = 360 / (w[2] - w[0]), f = function (e) { return [(e[0] - w[0]) * k, (e[1] - w[1]) * k]; }, m = P.mouth, mm = f(m);
    return P._b = { src: P.bust, w: 360, h: Math.round((w[3] - w[1]) * k), eyes: [f(P.eyes[0]), f(P.eyes[1])], mouth: [mm[0], mm[1], m[2] * k, m[3]] }; }
  function faceAdd(host, mood, big, win) { var P0 = PORTS[mood] || PORTS.calm, P = !big && P0.bust ? bustPort(P0) : P0, d = document.createElement("div"); d.className = "dface" + (big ? " big" : ""); d.dataset.mood = mood || "calm"; d.innerHTML = faceHtml(win || (big ? P.big : P !== P0 ? [0, 0, P.w, P.h] : P.mini), P); host.appendChild(d); Face.list.push(d); faceMood(d, mood); return d; }
  /* Petit visage à côté du sous-titre, visible quand le Diable parle. */
  ["img/hades_calme.webp", "img/hades_content.webp", "img/hades_impatient.webp", "img/hades_furieux.webp", "img/diable_scene.webp"].forEach(function (u) { var im = new Image(); im.src = u; });
  /* Hadès apparaît en grand dès qu'il parle : téléportation (éclair, onde de feu, braises), puis il se dissout quand il se tait. */
  var HP = { el: null, on: false, t: 0 };
  function whoosh(up) { try { var c = Cine.ctx || Aud.ctx, nz = Cine.noise; if (!c || !nz || !cfg.voice || cfg.muted) return; var t = c.currentTime, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = nz; f.type = "bandpass"; f.Q.value = 1.2; f.frequency.setValueAtTime(up ? 300 : 2400, t); f.frequency.exponentialRampToValueAtTime(up ? 2600 : 250, t + 0.45); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(up ? 0.5 : 0.35, t + 0.08); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.55); s.connect(f); f.connect(g); g.connect(Aud.sfx); s.start(t); s.stop(t + 0.6); if (up) Cine.boom(); } catch (e) {} }
  function miniFace(on) {
    clearTimeout(HP.t);
    if (on) {
      if (document.querySelector("#devil,#celeb,#cine,#ask")) return;
      if (!HP.el) { HP.el = document.createElement("div"); HP.el.id = "hades"; HP.el.innerHTML = '<div class="hp-ring"></div><div class="hp-fig"></div><div class="hp-flash"></div><div class="hp-emb">' + (function () { var h = ''; for (var k = 0; k < (LITE ? 6 : 14); k++) h += '<i style="left:' + (8 + Math.random() * 84).toFixed(0) + '%;animation-delay:' + (Math.random() * 2.4).toFixed(2) + 's"></i>'; return h; })() + '</div>'; document.body.appendChild(HP.el); faceAdd(HP.el.querySelector(".hp-fig"), HM, false); }
      if (HP.on) return;
      var want = HM === "calm" ? (Math.random() < 0.5 ? "neant2" : "calm") : HM, fig = HP.el.querySelector(".hp-fig"), cur = fig.querySelector(".dface"); if (!cur || cur.dataset.mood !== want) { if (cur) cur.remove(); faceAdd(fig, want, false); }
      HP.el.dataset.fx = String(Math.floor(Math.random() * 4)); HP.on = true; HP.el.className = ""; void HP.el.offsetWidth; HP.el.className = "in"; document.body.classList.add("hdon"); whoosh(true);
    } else if (HP.on) HP.t = setTimeout(function () { if (!HP.on || !HP.el) return; HP.on = false; HP.el.className = "out"; document.body.classList.remove("hdon"); whoosh(false); setTimeout(function () { if (!HP.on && HP.el) HP.el.className = ""; }, 700); }, 900);
  }
  /* Le Diable surgit en grand : il parle (bouche synchronisée), sous-titre phrase par phrase. */
  /* Décor d'apparition : fracture dimensionnelle traversée d'éclairs, fumée noire et rouge, sablier flottant (le sable remonte). */
  var FXS = ["fx-rift", "fx-smoke", "fx-rise", "fx-glitch", "fx-zoom"];
  function riftSvg() { var p = "", n = LITE ? 3 : 5; for (var k = 0; k < n; k++) { var x = 50 + (Math.random() - 0.5) * 30, y = 50 + (Math.random() - 0.5) * 20, a = Math.random() * 6.28, d = "M" + x.toFixed(1) + " " + y.toFixed(1); for (var j = 0; j < 7; j++) { a += (Math.random() - 0.5) * 1.1; x += Math.cos(a) * (6 + Math.random() * 8); y += Math.sin(a) * (6 + Math.random() * 8); d += " L" + x.toFixed(1) + " " + y.toFixed(1); } p += '<path pathLength="100" d="' + d + '"/>'; } return '<svg class="rift" viewBox="0 0 100 100" preserveAspectRatio="none">' + p + p.replace(/<path /g, '<path class="zap" ') + "</svg>"; }
  /* Sablier ancien en verre soufflé : monture de bronze et bois, vrai sable qui s'écoule, puis il se retourne et recommence. */
  function hourglass() {
    var glass = "M15 10C15 33 27.4 42 28.6 50C27.4 58 15 67 15 90L45 90C45 67 32.6 58 31.4 50C32.6 42 45 33 45 10Z";
    return '<div class="hg"><div class="hg-r"><svg viewBox="0 0 60 100"><defs>' +
      '<linearGradient id="hgW" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8a5a2b"/><stop offset=".45" stop-color="#e2b768"/><stop offset=".6" stop-color="#9a6a32"/><stop offset="1" stop-color="#3e2410"/></linearGradient>' +
      '<linearGradient id="hgB" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#4a2c12"/><stop offset=".35" stop-color="#f0cf86"/><stop offset=".6" stop-color="#a87436"/><stop offset="1" stop-color="#3a220e"/></linearGradient>' +
      '<linearGradient id="hgS" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffe2a0"/><stop offset=".5" stop-color="#e0a04a"/><stop offset="1" stop-color="#a8641e"/></linearGradient>' +
      '<radialGradient id="hgG" cx=".35" cy=".3" r=".8"><stop offset="0" stop-color="rgba(255,250,240,.22)"/><stop offset=".6" stop-color="rgba(255,220,190,.06)"/><stop offset="1" stop-color="rgba(255,190,160,.14)"/></radialGradient>' +
      '<clipPath id="hgC"><path d="' + glass + '"/></clipPath></defs>' +
      '<g clip-path="url(#hgC)"><rect class="hg-top" x="15" y="22" width="30" height="28" fill="url(#hgS)"/><path class="hg-bot" d="M15 90L15 80Q30 62 45 80L45 90Z" fill="url(#hgS)"/>' +
      '<line class="hg-flow" x1="30" y1="49" x2="30" y2="90" stroke="#f3c477" stroke-width=".9" stroke-dasharray="1.2 1.4"/></g>' +
      '<path d="' + glass + '" fill="url(#hgG)" stroke="rgba(255,236,215,.6)" stroke-width=".7"/>' +
      '<path d="M18 13C18 30 25 39 27 46" fill="none" stroke="rgba(255,255,255,.55)" stroke-width="1" stroke-linecap="round"/><path d="M18 87C18 74 22 66 26 58" fill="none" stroke="rgba(255,255,255,.35)" stroke-width=".8" stroke-linecap="round"/>' +
      '<rect x="7" y="7" width="3" height="86" rx="1.4" fill="url(#hgB)"/><rect x="50" y="7" width="3" height="86" rx="1.4" fill="url(#hgB)"/>' +
      '<circle cx="8.5" cy="30" r="2" fill="url(#hgB)"/><circle cx="8.5" cy="70" r="2" fill="url(#hgB)"/><circle cx="51.5" cy="30" r="2" fill="url(#hgB)"/><circle cx="51.5" cy="70" r="2" fill="url(#hgB)"/>' +
      '<rect x="3" y="2" width="54" height="7" rx="2.5" fill="url(#hgW)"/><rect x="3" y="91" width="54" height="7" rx="2.5" fill="url(#hgW)"/>' +
      '<path d="M6 5.5h48M6 94.5h48" stroke="rgba(255,230,170,.45)" stroke-width=".6"/></svg></div></div>';
  }
  function decor(o, mood) { var L = LITE ? FXS.filter(function (f) { return f !== "fx-smoke" && f !== "fx-rift"; }) : FXS, i; do { i = Math.floor(Math.random() * L.length); } while (L[i] === decor.last && L.length > 1); o.dataset.fx = decor.last = L[i]; o.insertAdjacentHTML("afterbegin", riftSvg()); var din = o.querySelector(".dv-in"); din.insertAdjacentHTML("beforeend", '<i class="smk s1"></i><i class="smk s2"></i>'); if (mood === "angry" || mood === "fury") o.insertAdjacentHTML("beforeend", hourglass()); }
  /* Hadès furieux avec son sablier (vidéos de l'utilisateur, voix et lèvres d'origine) : quand le joueur est toujours à zéro point. */
  var SABLIER = [["img/hades_sablier1.mp4?q=720", [[0.3, "Le temps passe… et moi, je joue avec lui."], [4.6, "Vous êtes toujours à zéro point ?"], [7.2, "Même mon sablier commence à s'impatienter !"], [9.5, "Ahahah !"]]],
    ["img/hades_sablier2.mp4?q=720", [[0.2, "Le temps passe… et moi, je joue avec lui."], [5.2, "Vous êtes toujours à zéro point ?"], [9.4, "Même mon sablier commence à s'impatienter !"], [12.2, "Ahahah !"]]]];
  var SAB_TXT = "Le temps passe… et moi, je joue avec lui. Vous êtes toujours à zéro point ? Même mon sablier commence à s'impatienter ! Ahahah !";
  var NEANT = ["img/hades_neant.mp4?q=720", [[0.5, "Bienvenue au Néant…"], [2.2, "Ici, le temps m'appartient."], [4.0, "Les règles sont simples… encore faut-il les comprendre."], [7.2, "Toujours zéro point ? Ahahah !"], [9.3, "Vous allez finir par me plaire."], [11.8, "Ahahah !"], [12.6, "Il faut tout détruire !"]]];
  var NEANT_TXT = "Bienvenue au Néant… Ici, le temps m'appartient. Les règles sont simples… encore faut-il les comprendre. Toujours zéro point ? Ahahah ! Vous allez finir par me plaire.";
  function preVid(u) { if (!preVid[u]) { preVid[u] = 1; try { fetch(u).catch(function () {}); } catch (e) {} } }
  function sablier() { var S = SABLIER[(sablier.n = (sablier.n || 0) + 1) % 2]; preVid(SABLIER[(sablier.n + 1) % 2][0]); return playVid(S, SAB_TXT); }
  function playVid(S, TXT) {
    if (FAST) return Promise.resolve();
    /* Mode petit enfant : pas de vidéo effrayante (Néant, sablier) ; une phrase douce à la place. */
    if (isPetit()) return say(S === NEANT ? "Bienvenue dans mon royaume des mots ! On va bien s'amuser ensemble." : "Pas encore de point ? Ce n'est pas grave, cherche encore : tu vas y arriver !", "mc");
    HM = "fury"; clearTimeout(HP.t); if (HP.el) { HP.on = false; HP.el.className = ""; } var SAB_TXT = TXT;
    var o = document.createElement("div"); o.id = "devil"; o.className = "vid full";
    o.innerHTML = '<div class="dv-bg"></div><div class="dv-in"><video playsinline preload="auto" src="' + S[0] + '"></video></div><div class="dv-nm">HADÈS</div><div class="dv-cap"></div>'; document.body.appendChild(o); decor(o, "vid");
    var v = o.querySelector("video"), cap = o.querySelector(".dv-cap"); v.volume = Math.min(1, cfg.vVoice || 1); v.muted = !!cfg.muted || !cfg.voice;
    return new Promise(function (res) {
      var done = false, k = 0, tick = setInterval(function () { if (ui.abort && G === null) return fin(); while (k < S[1].length && v.currentTime >= S[1][k][0]) { cap.textContent = S[1][k][1]; if (!LITE) { if (k === 0) setTimeout(function () { storm(o); }, 600); if (k === 2) storm(o); } k++; } }, 120);
      function rel() { try { v.pause(); v.removeAttribute("src"); v.load(); } catch (e) {} }
      function fin() { if (done) return; done = true; clearInterval(tick); Aud.setDuck(1); o.classList.add("out"); setTimeout(rel, 440); setTimeout(function () { o.remove(); res(); }, 450); }
      Aud.setDuck(0.15); v.onended = fin; v.onerror = function () { if (done) return; done = true; clearInterval(tick); Aud.setDuck(1); rel(); o.remove(); devilSays(SAB_TXT, "fury").then(res); }; v.onended = fin; o._fin = fin;
      /* Sécurité : on attend que la vidéo démarre vraiment (Wi-Fi lent) ; elle n'est jamais coupée en cours de lecture. */
      var dl = setTimeout(fin, 45000); v.addEventListener("playing", function () { clearTimeout(dl); dl = setTimeout(fin, (v.duration || 16) * 1000 + 8000); });
      /* Vidéo bloquée (réseau lent, appareil faible) : pas démarrée en 10 s, ou image figée plus de 8 s → portrait fixe d'Hadès qui dit le texte
         (ou simple fermeture si l'essentiel a déjà été vu). Une vidéo qui avance n'est jamais coupée ; page cachée = pas de décompte. */
      var lastT = -1, still = 0, wd = setInterval(function () { if (done) return clearInterval(wd); if (document.hidden) { still = 0; return; }
        var ct = v.currentTime || 0; if (ct > lastT + 0.05) { lastT = ct; still = 0; return; } still++;
        if (still < (lastT < 0.05 ? 10 : 8)) return; clearInterval(wd);
        if (v.duration && lastT > v.duration * 0.6) return fin();
        done = true; clearInterval(tick); clearTimeout(dl); Aud.setDuck(1); rel(); o.remove(); devilSays(SAB_TXT, "fury").then(res); }, 1000);
      var pl = v.play(); if (pl && pl.catch) pl.catch(function () { v.muted = true; v.play().catch(function () {}); cap.textContent = "Touchez l'écran pour le son"; o.addEventListener("pointerdown", function () { if (cfg.voice && !cfg.muted) { v.muted = false; v.play().catch(function () {}); } }, { once: true }); });
    });
  }
  /* Colère d'Hadès : orage plein écran (éclairs, flash, secousse) et tonnerre. */
  function thunder() { try { var c = Cine.ctx || Aud.ctx, nz = Cine.noise; if (!c || !nz || cfg.muted) return; var t = c.currentTime, dk = (Face.talk || document.querySelector("#devil.vid")) ? 0.4 : 1;
      var a = c.createBufferSource(), fa = c.createBiquadFilter(), ga = c.createGain(); a.buffer = nz; fa.type = "highpass"; fa.frequency.value = 1800; ga.gain.setValueAtTime(0.7 * cfg.vSfx * dk, t); ga.gain.exponentialRampToValueAtTime(0.0001, t + 0.25); a.connect(fa); fa.connect(ga); ga.connect(Aud.sfx); a.start(t); a.stop(t + 0.3);
      var b = c.createBufferSource(), fb = c.createBiquadFilter(), gb = c.createGain(); b.buffer = nz; b.loop = true; fb.type = "lowpass"; fb.frequency.setValueAtTime(420, t); fb.frequency.exponentialRampToValueAtTime(90, t + 2.6); gb.gain.setValueAtTime(0.0001, t); gb.gain.exponentialRampToValueAtTime(1.1 * cfg.vSfx * dk, t + 0.12); gb.gain.setValueAtTime(0.9 * cfg.vSfx * dk, t + 0.6); gb.gain.exponentialRampToValueAtTime(0.0001, t + 2.9); b.connect(fb); fb.connect(gb); gb.connect(Aud.sfx); b.start(t + 0.05); b.stop(t + 3); Cine.boom(); } catch (e) {} }
  function storm(host) {
    if (FAST) return; host = host || document.body; var o = document.createElement("div"); o.className = "storm"; document.body.appendChild(o); setTimeout(function () { o.remove(); }, 1400);
    var ey = host.querySelector && host.querySelector(".dface"); strike(host, ey); if (!LITE) { setTimeout(function () { strike(host, ey, true); }, 260); setTimeout(function () { strike(host, ey, true); }, 520); }
    document.body.classList.remove("quake"); void document.body.offsetWidth; document.body.classList.add("quake"); setTimeout(function () { document.body.classList.remove("quake"); }, 700);
    thunder(); vib([60, 40, 120]);
  }
  function devilSays(text, mood, prio) {
    if (FAST) return Promise.resolve();
    if (isPetit()) { text = softKid(text); if (mood === "angry" || mood === "fury") mood = "happy"; } /* mode petit enfant : Hadès gentil, sans orage */
    if (prio !== 2 && Date.now() - (devilSays.t || 0) < 40000) { var hm1 = HM; HM = mood || "calm"; return say(text, "mc").then(function () { HM = hm1 === "fury" ? "calm" : HM; }); }
    devilSays.t = Date.now();
    clearTimeout(HP.t); if (HP.el) { HP.on = false; HP.el.className = ""; } var o = document.createElement("div"); o.id = "devil"; o.className = "full"; o.innerHTML = '<div class="dv-bg"></div><div class="dv-in"></div><div class="dv-nm">HADÈS</div><div class="dv-cap"></div>'; var P0 = PORTS[mood] || PORTS.calm, fw = fullWin(P0); if (fw.lb) o.classList.add("lb"); o.querySelector(".dv-bg").style.backgroundImage = "url(" + P0.bg + ")"; document.body.appendChild(o);
    var f = faceAdd(o.querySelector(".dv-in"), mood, true, fw.win), cap = o.querySelector(".dv-cap"); f.classList.add("wake"); setTimeout(function () { f.classList.remove("wake"); }, 2400); decor(o, mood);
    HM = mood || "calm"; var np = 0, mad = mood === "angry" || mood === "fury"; if (mad) setTimeout(function () { storm(o); }, 250);
    return say(text, "mc", { big: true, onPart: function (p) { cap.textContent = p; np++; if (mad && (np === 2 || (mood === "fury" && np > 2))) storm(o); } }).then(function () { o.classList.add("out"); return sleep(450); }).then(function () { o.remove(); });
  }

  /* ================= CÉLÉBRATION : trophée, confettis, « Bravo » ================= */
  var TROPHY = '<svg viewBox="0 0 120 140" class="tro"><defs><linearGradient id="tg1" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff4c6"/><stop offset=".45" stop-color="#e0283c"/><stop offset="1" stop-color="#9c7425"/></linearGradient><linearGradient id="tg2" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#c9a24c"/><stop offset="1" stop-color="#6e5018"/></linearGradient></defs>' +
    '<path d="M30 14h60v26c0 22-13 38-30 40-17-2-30-18-30-40z" fill="url(#tg1)"/><path d="M30 22H14c0 18 8 28 20 30M90 22h16c0 18-8 28-20 30" fill="none" stroke="url(#tg1)" stroke-width="6" stroke-linecap="round"/>' +
    '<rect x="54" y="80" width="12" height="20" fill="url(#tg2)"/><path d="M38 100h44l5 14H33z" fill="url(#tg1)"/><rect x="28" y="114" width="64" height="14" rx="3" fill="url(#tg2)"/>' +
    '<path d="M60 28l4.5 9 10 1.5-7.2 7 1.7 10L60 51l-9 4.5 1.7-10-7.2-7 10-1.5z" fill="#fff8dc" opacity=".9"/><path d="M40 20c2 18 6 30 14 38" stroke="#fff" stroke-width="3" opacity=".45" fill="none" stroke-linecap="round"/></svg>';
  var MEDAL = '<svg viewBox="0 0 120 140" class="tro"><defs><linearGradient id="mg1" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff4c6"/><stop offset=".5" stop-color="#e2bb5c"/><stop offset="1" stop-color="#8f6a20"/></linearGradient></defs><path d="M38 4h18l10 40H48zM82 4H64L54 44h18z" fill="#d61b37"/><path d="M46 4h6l10 40h-6zM68 4h6L64 44h-6z" fill="#e8ecff" opacity=".5"/><circle cx="60" cy="88" r="38" fill="url(#mg1)"/><circle cx="60" cy="88" r="29" fill="none" stroke="#fff3c4" stroke-width="2.5" opacity=".7"/><path d="M60 68l6 12 13 2-9.5 9 2.3 13L60 98l-11.8 6 2.3-13-9.5-9 13-2z" fill="#fff8dc"/></svg>';
  function confettiRain(ms, host) {
    var cv = document.createElement("canvas"); cv.className = "cfc"; (host || document.body).insertBefore(cv, (host || document.body).firstChild);
    var W = cv.width = innerWidth, H = cv.height = innerHeight, x = cv.getContext("2d"), N = LITE ? 40 : 160, P = [], cols = ["#c8102e", "#ffffff", "#ffffff", "#ff4d5e", "#ef5d52", "#3fd49b", "#ff2054"], t0 = performance.now();
    for (var i = 0; i < N; i++) P.push({ x: Math.random() * W, y: -20 - Math.random() * H * 0.6, vx: -1 + Math.random() * 2, vy: 2 + Math.random() * 3, r: Math.random() * 6.28, vr: -0.2 + Math.random() * 0.4, w: 6 + Math.random() * 6, h: 9 + Math.random() * 8, c: pick(cols) });
    (function fr(t) { var el = t - t0; x.clearRect(0, 0, W, H); var fade = el > ms - 800 ? Math.max(0, (ms - el) / 800) : 1; x.globalAlpha = fade;
      for (var i = 0; i < N; i++) { var p = P[i]; p.x += p.vx + Math.sin((el / 400) + i) * 0.6; p.y += p.vy; p.r += p.vr; if (p.y > H + 20 && el < ms - 1500) { p.y = -20; p.x = Math.random() * W; } x.save(); x.translate(p.x, p.y); x.rotate(p.r); x.fillStyle = p.c; x.fillRect(-p.w / 2, -p.h / 2 * Math.abs(Math.cos(p.r * 2)), p.w, p.h * Math.abs(Math.cos(p.r * 2)) + 1); x.restore(); }
      if (el < ms && cv.isConnected) requestAnimationFrame(fr); else cv.remove(); })(t0);
  }
  /* Grand écran de victoire. kind = "manche" (médaille) ou "partie" (trophée). Se ferme d'un toucher ou après quelques secondes. */
  function celebrate(kind, title, sub, mine, speech) {
    return new Promise(function (res) {
      var o = document.createElement("div"); o.id = "celeb"; o.className = kind + (mine ? " mine" : "") + (speech ? " devil" : "");
      o.innerHTML = '<div class="cb-rays"></div>' + (speech ? '<div class="cb-face"></div>' : "") + '<div class="cb-card">' + (mine ? (kind === "partie" ? TROPHY : MEDAL) : "") + '<div class="cb-t">' + esc(title) + '</div><div class="cb-s">' + esc(sub) + '</div>' + (mine ? '<div class="cb-p">' + esc(kind === "partie" ? "Trophée NEXUS" : "Médaille de manche") + " · collection : " + trophies(kind) + "</div>" : "") + '<div class="cb-cap"></div><div class="cb-h">Touchez pour continuer</div></div>';
      document.body.appendChild(o); if (kind === "manche") Aud.play("win"); if (mine) { confettiRain(kind === "partie" ? 7000 : 4500, o); vib([80, 40, 80, 40, 160]); Cine.boom(); }
      var fh = o.querySelector(".cb-face"), fc = fh ? faceAdd(fh, mine ? "angry" : "happy") : null, ey = fc, minT = Date.now() + (kind === "partie" ? 9000 : 6000), spoke = !speech;
      if (speech) { setTimeout(function () { if (ey) ey.classList.add("on"); strike(o, ey); }, 250); setTimeout(function () { strike(o, ey); }, 2600);
        say(speech, "mc", { big: true, onPart: function (p) { var c = o.querySelector(".cb-cap"); if (c) c.textContent = p; }, onStart: function () { if (ey) ey.classList.add("hot"); } }).then(function () { spoke = true; if (ey) ey.classList.remove("hot"); if (Date.now() >= minT) fin(); }); }
      var done = false, to = setTimeout(function () { if (spoke) fin(); }, kind === "partie" ? 9000 : 6000), safety = setTimeout(fin, 25000);
      function fin() { if (done) return; done = true; clearTimeout(to); clearTimeout(safety); o.classList.add("out"); setTimeout(function () { o.remove(); res(); }, 500); }
      o.onclick = fin;
    });
  }
  var DEYES = '<div class="deyes"><i style="--r:rotate(14deg)"><u><b></b></u></i><i style="--r:rotate(-14deg)"><u><b></b></u></i></div>';
  /* Éclair : flash bleuté, zigzag lumineux, puis le tonnerre gronde ; les yeux s'embrasent. */
  function strike(host, eyes, silent) {
    if (!host || !host.isConnected) return; var L = document.createElement("div"); L.className = "ltn";
    var x = 15 + Math.random() * 70, d = "M" + x + " 0", y = 0, cx = x; while (y < 70) { y += 7 + Math.random() * 9; cx += (Math.random() - 0.5) * 14; d += " L" + cx.toFixed(1) + " " + y.toFixed(1); }
    L.innerHTML = '<svg viewBox="0 0 100 100" preserveAspectRatio="none"><path d="' + d + '"/></svg>'; host.appendChild(L);
    if (eyes) { eyes.classList.add("flare"); setTimeout(function () { eyes.classList.remove("flare"); }, 1300); }
    if (!silent) setTimeout(function () { if (host.isConnected) { Cine.boom(); vib([30, 40, 120]); } }, 260); setTimeout(function () { L.remove(); }, 800);
  }
  function trophies(kind) { var t = LS.get("nexus_troph", { manche: 0, partie: 0 }); t[kind] = (t[kind] || 0) + 1; LS.set("nexus_troph", t); return t.partie + (t.partie > 1 ? " trophées" : " trophée") + ", " + t.manche + (t.manche > 1 ? " médailles" : " médaille"); }

  async function spot(p, word, pct, hit) {
    var o = document.getElementById("spot"); if (o) o.remove(); o = document.createElement("div"); o.id = "spot"; if (hit) o.className = "hit";
    o.innerHTML = '<div class="card2">' + avatarHtml(p) + '<div class="who">' + (p.human && !meta.multi ? "Vous donnez" : "donne un indice") + "<b>" + esc(p.name) + '</b></div><div><div class="wd">' + esc(word) + '</div><div class="pc">' + (pct != null ? fmt(pct) : "") + "</div></div></div>";
    document.body.appendChild(o); var el = document.querySelector('.pl[data-id="' + p.id + '"]'); if (el) el.classList.add("talk");
    await sleep(hit ? 1500 : 1000); o.classList.add("out"); await sleep(300); o.remove(); if (el) el.classList.remove("talk");
  }
  /* ================= GÉNÉRIQUE ANIMÉ (motion design + voix) ================= */
  var cineRun = null;
  async function cinematic() {
    var o = document.createElement("div"); o.id = "cine"; var skipped = false;
    o.innerHTML = '<div class="gate"></div><div class="hell"></div><svg class="crk" viewBox="0 0 100 100" preserveAspectRatio="none"><path pathLength="60" d="M50 100 L47 88 L52 80 L46 70 L49 61"/><path pathLength="60" d="M47 88 L38 84 L31 90 L22 86"/><path pathLength="60" d="M52 80 L61 77 L66 83 L77 79 L86 84"/><path pathLength="60" d="M46 70 L40 66 L35 70"/><path pathLength="60" d="M0 96 L9 92 L16 95 L24 91"/><path pathLength="60" d="M100 94 L92 90 L85 93 L79 89"/></svg><div class="eyes deyes"><i style="--r:rotate(14deg)"><u><b></b></u></i><i style="--r:rotate(-14deg)"><u><b></b></u></i></div><canvas class="em"></canvas><div class="vig"></div><button class="ghost skip">Passer ›</button><div class="under" id="cs"></div>';
    document.body.appendChild(o); var cs = o.querySelector("#cs"), cv = o.querySelector("canvas"), cx = cv.getContext("2d");
    var skipWake = [];
    o.querySelector(".skip").onclick = function () { if (skipped) return; skipped = true; Voice.flush(); if (cur) { cur.remove(); cur = null; } skipWake.splice(0).forEach(function (f) { f(); }); };
    function W(ms) { return skipped ? Promise.resolve() : Promise.race([sleep(ms), new Promise(function (r) { skipWake.push(r); })]); }
    var w = o.clientWidth, h = o.clientHeight, dpr = LITE ? 1 : Math.min(2, window.devicePixelRatio || 1); cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); cv.style.width = w + "px"; cv.style.height = h + "px"; cx.scale(dpr, dpr); var running = true, mode = "embers", t0 = Date.now(), P = [], E = [], TX = w / 2, TY = h * 0.42, fs = 80;
    for (var i = 0; i < (LITE ? 22 : 46); i++) E.push({ x: Math.random() * w, y: h * (0.4 + Math.random() * 0.7), vy: 8 + Math.random() * 30, vx: (Math.random() - 0.5) * 14, r: 0.8 + Math.random() * 1.8, a: 0.3 + Math.random() * 0.6, ph: Math.random() * 6 });
    try { await document.fonts.load("900 80px Cinzel"); } catch (e) {}
    fs = Math.min(w * 0.19, 120); var gap = fs * 0.14, letters = "NEXUS".split(""), widths, total;
    function measure() { cx.font = "900 " + fs + "px Cinzel, Georgia, serif"; widths = letters.map(function (l) { return cx.measureText(l).width; }); total = widths.reduce(function (s, x) { return s + x; }, 0) + gap * (letters.length - 1); while (total > w * 0.88 && fs > 20) { fs *= 0.94; cx.font = "900 " + fs + "px Cinzel, Georgia, serif"; widths = letters.map(function (l) { return cx.measureText(l).width; }); total = widths.reduce(function (s, x) { return s + x; }, 0) + gap * (letters.length - 1); gap = fs * 0.14; } }
    measure();
    function drawTitle(c, fill) { c.font = "900 " + fs + "px Cinzel, Georgia, serif"; c.textBaseline = "middle"; c.textAlign = "left"; var x = TX - total / 2; letters.forEach(function (l, k) { c.fillStyle = fill; c.fillText(l, x, TY); x += widths[k] + gap; }); }
    function points() { var oc = document.createElement("canvas"); oc.width = w; oc.height = h; var o2 = oc.getContext("2d"); drawTitle(o2, "#fff"); /* lecture limitée au cadre du titre (même grille de points) : lire tout l'écran coûtait ~250 ms sur tablette */
      var step = Math.max(3, Math.round(fs / 18)), pts = [], bx0 = Math.max(0, Math.floor(TX - total / 2 - fs)), bx1 = Math.min(w, Math.ceil(TX + total / 2 + fs)), by0 = Math.max(0, Math.floor(TY - fs * 1.2)), by1 = Math.min(h, Math.ceil(TY + fs * 1.2)), bw = Math.max(1, bx1 - bx0), d = o2.getImageData(bx0, by0, bw, Math.max(1, by1 - by0)).data;
      for (var y = Math.ceil(by0 / step) * step; y < by1; y += step) for (var x = Math.ceil(bx0 / step) * step; x < bx1; x += step) if (d[((y - by0) * bw + (x - bx0)) * 4 + 3] > 140) pts.push([x, y]); while (pts.length > (LITE ? 260 : 520)) pts.splice(Math.floor(Math.random() * pts.length), 1); return pts; }
    var gather0 = 0, held = false, flashT = 0;
    function loop() {
      if (!running) return; requestAnimationFrame(loop); var now = Date.now(), dt = 0.033; cx.clearRect(0, 0, w, h);
      cx.globalCompositeOperation = LITE ? "source-over" : "lighter";
      E.forEach(function (e) { e.y -= e.vy * dt; e.x += e.vx * dt + Math.sin(now / 700 + e.ph) * 0.25; if (e.y < -10) { e.y = h + 10; e.x = Math.random() * w; } var tw = 0.5 + 0.5 * Math.sin(now / 300 + e.ph); cx.globalAlpha = e.a * tw; cx.fillStyle = e.r > 1.6 ? "#ff7a2a" : "#e3241b"; cx.beginPath(); cx.arc(e.x, e.y, e.r, 0, 6.3); cx.fill(); });
      cx.globalAlpha = 1;
      if (mode === "gather") {
        var k = Math.min(1, (now - gather0) / (FAST ? 40 : 2000)), ease = k * k * (3 - 2 * k);
        P.forEach(function (p) { var px = p.sx + (p.tx - p.sx) * ease + Math.sin(now / 90 + p.ph) * (1 - ease) * 6, py = p.sy + (p.ty - p.sy) * ease + Math.cos(now / 80 + p.ph) * (1 - ease) * 6; cx.globalAlpha = 0.35 + 0.65 * ease; cx.fillStyle = ease > 0.9 ? "#ffe08a" : "#ff7a3a"; cx.fillRect(px, py, 2.2, 2.2); });
        cx.globalAlpha = 1; if (k >= 1 && !held) { held = true; mode = "title"; flashT = now; }
      }
      if (mode === "title") {
        cx.globalCompositeOperation = "source-over"; var age = (now - flashT) / 1000, g = cx.createLinearGradient(0, TY - fs / 2, 0, TY + fs / 2); g.addColorStop(0, "#fff1dc"); g.addColorStop(0.42, "#ff9a4a"); g.addColorStop(0.75, "#d0261b"); g.addColorStop(1, "#5c0707");
        cx.shadowColor = "rgba(255,30,10," + Math.max(0.3, 0.95 - age * 0.3) + ")"; cx.shadowBlur = 28 + 18 * Math.max(0, 1 - age); drawTitle(cx, g); cx.shadowBlur = 0;
        var sx = ((now - flashT) / 1700) % 1.6 - 0.3; cx.globalCompositeOperation = "source-atop"; var sg = cx.createLinearGradient(TX - total / 2 + total * sx - 60, 0, TX - total / 2 + total * sx + 60, 0); sg.addColorStop(0, "rgba(255,255,255,0)"); sg.addColorStop(0.5, "rgba(255,255,255,.75)"); sg.addColorStop(1, "rgba(255,255,255,0)"); cx.fillStyle = sg; cx.fillRect(0, TY - fs / 2 - 6, w, fs + 12); cx.globalCompositeOperation = "source-over";
      }
    }
    loop();
    function impact(txt, big) { var d = document.createElement("div"); d.className = "slam"; d.innerHTML = txt; o.appendChild(d); fitEl(d); Cine.kick(Aud.ctx ? Aud.ctx.currentTime + 0.02 : 0, 0.5, 45); return d; }
    function fitEl(el) { el.style.animation = "none"; var box = el.clientWidth || w * 0.9, f = parseFloat(getComputedStyle(el).fontSize) || 40, n = 0; while (el.scrollWidth > box + 1 && f > 18 && n++ < 40) { f *= 0.92; el.style.fontSize = f + "px"; } void el.offsetWidth; el.style.animation = ""; }
    Aud.init(); Cine.set("think");
    var cur = null; function slamOn(html) { return function () { if (skipped || mode !== "embers") return; if (cur) cur.remove(); cur = html ? impact(html) : null; }; }
    function guard(fn) { return function () { if (!skipped && mode === "embers") fn(); }; }
    var eyes = o.querySelector(".eyes"), crk = o.querySelector(".crk");
    say(hello() + ", et bienvenue sur NEXUS.", "mc", { onStart: guard(function () { slamOn(hello().toUpperCase() + "<small>et bienvenue sur</small><em>NEXUS</em>")(); eyes.classList.add("on"); setTimeout(function () { strike(o, eyes); }, 900); }) });
    say("Un jeu pas comme les autres.", "mc", { onStart: slamOn("UN JEU <em>PAS COMME</em><br>LES AUTRES") });
    say("Facile à comprendre.", "mc", { onStart: slamOn("FACILE <em>À COMPRENDRE</em>") });
    say("Beaucoup moins à gagner.", "mc", { onStart: guard(function () { slamOn("BEAUCOUP MOINS<br><em>À GAGNER</em>")(); eyes.classList.add("hot"); strike(o, eyes); }) });
    var s3 = say("Un mot. Aucune erreur.", "mc", { onStart: guard(function () { slamOn("<em>1 MOT.</em><br>AUCUNE ERREUR")(); crk.classList.add("on"); strike(o, eyes); var rf0 = document.createElement("div"); rf0.className = "redflash"; o.appendChild(rf0); setTimeout(function () { rf0.remove(); }, 450); }) });
    var talk = say("Les agents sont déjà au travail.", "mc", { onStart: slamOn("LES AGENTS SONT<br><em>DÉJÀ AU TRAVAIL</em>") });
    try {
      // cœur qui bat, puis la porte s'ouvre
      Aud.play("tick"); if (Aud.ctx) { Cine.kick(Aud.ctx.currentTime + 0.05, 1.1, 40); Cine.kick(Aud.ctx.currentTime + 0.32, 0.9, 40); Cine.kick(Aud.ctx.currentTime + 1.05, 1.1, 40); Cine.kick(Aud.ctx.currentTime + 1.32, 0.9, 40); }
      Cine.riser(1.8); await W(1900);
      // les titres apparaissent quand la voix les prononce (au plus 16 s d'attente si la voix tarde)
      if (!skipped) await Promise.race([s3, new Promise(function (r) { setTimeout(r, FAST ? 20 : 22000); })]);
      if (!skipped) await Promise.race([talk, new Promise(function (r) { setTimeout(r, FAST ? 20 : 6000); })]); if (cur) { cur.remove(); cur = null; } eyes.classList.remove("on"); if (!skipped) { var stillTalking = Voice.pending > 0; if (stillTalking) Voice.flush(); }
      // convergence des braises vers le titre
      var pts = points(); P = pts.map(function (p) { var a = Math.random() * 6.28, r = Math.max(w, h) * (0.4 + Math.random() * 0.5); return { tx: p[0], ty: p[1], sx: w / 2 + Math.cos(a) * r, sy: h / 2 + Math.sin(a) * r, ph: Math.random() * 6 }; });
      Cine.set("apoc"); Cine.riser(2.1); gather0 = Date.now(); mode = "gather"; await W(2150);
      Cine.boom(); Aud.play("hit"); flash(); vib([80, 40, 140]); o.classList.remove("shk"); void o.offsetWidth; o.classList.add("shk"); sparks(w / 2, h * 0.42, 40);
      var rf = document.createElement("div"); rf.className = "redflash"; o.appendChild(rf); setTimeout(function () { rf.remove(); }, 450);
      await W(900);
      var sub = document.createElement("div"); sub.className = "sub2"; sub.textContent = "LE MOT CACHÉ"; cs.appendChild(sub); Aud.play("reveal"); await W(1000);
      var q = document.createElement("div"); q.className = "quote"; q.textContent = "Chaque mot peut vous trahir… ou vous sauver."; cs.appendChild(q); await W(2200);
      if (!skipped) await Promise.race([talk, new Promise(function (r) { setTimeout(r, FAST ? 20 : 7000); })]);
    } catch (e) { console.error(e); }
    running = false; Voice.flush(); if (cur) cur.remove(); o.classList.remove("shk"); o.classList.add("out"); await sleep(600); o.remove();
  }
  /* ================= FOND ANIMÉ (poussière dorée) ================= */
  (function bg() {
    var cv = $("#bg"), cx = cv.getContext("2d"), P = [], W, H; if (FAST) return;
    /* LITE : le dégradé est peint une seule fois sur une toile fixe dessous ; la toile animée n'efface/redessine que les poussières,
       et la boucle tourne au minuteur (pas de requestAnimationFrame permanent qui réveille la tablette 60 fois par seconde). */
    var c0 = null; if (LITE) { c0 = document.createElement("canvas"); c0.style.cssText = "position:fixed;left:0;top:0;width:100%;height:100%;z-index:0;pointer-events:none"; cv.parentNode.insertBefore(c0, cv); }
    function grad(c, x) { var g = x.createRadialGradient(W * .5, H * -.1, 10, W * .5, H * .3, Math.max(W, H)); g.addColorStop(0, "#5a0b16"); g.addColorStop(.55, "#14030a"); g.addColorStop(1, "#050813"); x.fillStyle = g; x.fillRect(0, 0, W, H); }
    function rs() { W = cv.width = innerWidth; H = cv.height = innerHeight; if (c0) { c0.width = W; c0.height = H; grad(c0, c0.getContext("2d")); } } rs(); addEventListener("resize", rs);
    for (var i = 0; i < 38; i++) P.push({ x: Math.random(), y: Math.random(), r: Math.random() * 1.8 + .4, s: Math.random() * .00006 + .00002, a: Math.random() * .5 + .15, p: Math.random() * 6 });
    var last = 0; (function loop(t) { if (LITE) setTimeout(function () { requestAnimationFrame(loop); }, 100); else requestAnimationFrame(loop); if (t - last < (LITE ? 90 : 40) || document.hidden || (LITE && last && document.body.classList.contains("inroom")) || (last && document.querySelector("#devil,#celeb,#cine"))) return; last = t;
      if (c0) cx.clearRect(0, 0, W, H); else grad(cv, cx);
      P.forEach(function (p) { p.y -= p.s * 40; if (p.y < -.02) { p.y = 1.02; p.x = Math.random(); } var tw = .5 + .5 * Math.sin(t / 900 + p.p); cx.globalAlpha = p.a * tw; cx.fillStyle = "#ffffff"; cx.beginPath(); cx.arc(p.x * W, p.y * H, p.r, 0, 6.3); cx.fill(); }); cx.globalAlpha = 1; })(0);
  })();

  /* ================= ÉTAT ================= */
  var G = null, meta = null, ui = { pending: null, ticker: null, abort: false };
  var MODES = { solo: "Solo", famille: "Famille", competition: "Compétition", junior: "Junior" };
  function show(html) { document.body.classList.toggle("calcul", String(html).indexOf('id="cfb"') >= 0); /* calcul mental : Hadès en petit, en haut à gauche */ document.body.classList.remove("inroom"); APP.innerHTML = '<div class="fade">' + html + "</div>"; window.scrollTo(0, 0);  fitScreen(); }
  /* Les écrans hors partie s'agrandissent pour occuper la tablette (centrés verticalement par le CSS). */
  function fitScreen() {
    var f = APP.firstChild; if (!f || document.body.classList.contains("inroom") || f.querySelector(".intro")) { if (f && f.style) f.style.zoom = ""; return; }
    f.style.zoom = ""; var H = innerHeight - 22, h = f.offsetHeight; if (!h) return;
    var z = Math.min(innerWidth < 500 ? 1.08 : 1.42, H / h), de = document.documentElement; if (z < 1.03) return;
    for (var k = 0; k < 4; k++) { f.style.zoom = z.toFixed(3); var sh = de.scrollHeight; if (sh <= innerHeight + 1 && f.scrollWidth <= f.clientWidth + 1) break; if (sh <= innerHeight + 1) sh = innerHeight * 1.05; z = z * innerHeight / sh * 0.985; if (z < 1.03) { f.style.zoom = ""; return; } }
  }
  var fitT = 0; addEventListener("resize", function () { var a = document.activeElement; if (a && /INPUT|TEXTAREA|SELECT/.test(a.tagName)) return; clearTimeout(fitT); fitT = setTimeout(fitScreen, 250); });
  /* Regard d'Hadès : les yeux suivent le doigt, fixent le joueur, puis scrutent la pièce (saccades). */
  (function () {
    var last = null;
    function apply(gx, gy, stare) { document.querySelectorAll(".deyes").forEach(function (d) { d.classList.add("trk"); d.classList.toggle("stare", !!stare); d.style.setProperty("--gx", gx.toFixed(1) + "%"); d.style.setProperty("--gy", gy.toFixed(1) + "%"); }); }
    function lookAt(x, y) { var d = document.querySelector(".deyes"); if (!d) return; var r = d.getBoundingClientRect(), dx = (x - (r.left + r.width / 2)) / (innerWidth / 2), dy = (y - (r.top + r.height / 2)) / (innerHeight / 1.6); apply(Math.max(-1, Math.min(1, dx)) * 50, Math.max(-1, Math.min(1, dy)) * 16, false); }
    document.addEventListener("pointerdown", function (e) { last = { x: e.clientX, y: e.clientY }; lookAt(last.x, last.y); }, true);
    (function tick() {
      if (document.hidden) { setTimeout(tick, 3000); return; }
      if (document.querySelector(".deyes")) { var r = Math.random(); if (r < 0.4) apply(0, 4, true); else if (r < 0.6 && last) lookAt(last.x, last.y); else apply((Math.random() * 2 - 1) * 50, (Math.random() * 2 - 1) * 14, false); }
      setTimeout(tick, 650 + Math.random() * 2100);
    })();
  })();
  function clearTicker() { if (ui.ticker) { clearInterval(ui.ticker); ui.ticker = null; } }
  function toMenu() { ui.abort = true; ui.pending = null; clearTicker(); try { stopTimer(); } catch (e) {} document.body.classList.remove("urgent"); if (Mic.on && Mic.stop) Mic.stop(); Voice.flush(); var dv = document.querySelector("#devil.vid"); if (dv && dv._fin) dv._fin(); var cbx = $("#celeb"); if (cbx) cbx.remove(); var ak = $("#ask"); if (ak) ak.remove(); ["#hand", "#jkr", "#rk", "#spot", "#teamBar"].forEach(function (s) { var x = $(s); if (x) x.remove(); }); if (ui.oralFin) ui.oralFin = null; hideSub(); Cine.set("menu"); G = null; screenMenu(); }
  function needSrv(cb) { var t = setTimeout(function () { toast("Chargement…"); }, 1500); Promise.race([srvProbe, sleep(9000)]).then(function () { clearTimeout(t); cb(); }); }

  /* ================= ÉCRANS ================= */
  function screenStart() {
    var sp = ""; for (var k = 0; k < 14; k++) sp += '<b class="sparkle" style="left:' + Math.round(Math.random() * 100) + '%;top:' + Math.round(40 + Math.random() * 50) + '%;animation-delay:' + (Math.random() * 3).toFixed(2) + "s;animation-duration:" + (2.5 + Math.random() * 2).toFixed(1) + 's"></b>';
    show('<div class="intro" id="intro"><div class="emb"><svg viewBox="0 0 200 200"><g class="r1"><circle cx="100" cy="100" r="96" fill="none" stroke="#c8102e" stroke-width=".5" stroke-dasharray="1 3"/><circle cx="100" cy="100" r="88" fill="none" stroke="#c8102e" stroke-width=".7"/></g><g class="r2"><circle cx="100" cy="100" r="78" fill="none" stroke="#ffffff" stroke-width=".4" stroke-dasharray="10 6 2 6"/><path d="M100 14 L106 100 L100 186 L94 100Z" fill="none" stroke="#c8102e" stroke-width=".4"/><path d="M14 100 L100 94 L186 100 L100 106Z" fill="none" stroke="#c8102e" stroke-width=".4"/></g></svg></div><div class="halo"></div>' + DEYES.replace('class="deyes"', 'class="deyes ti"') + '<div class="rings"><i></i><i></i><i></i><i></i></div><div class="beam"></div>' + sp + '<h1><span>N</span><span>E</span><span>X</span><span>U</span><span>S</span></h1><div class="tag">LE MOT CACHÉ</div><p class="motto">L\'intelligence est votre meilleure arme.</p><button id="go" class="big">ENTRER</button><p class="legal">Adaptation française inspirée de « Hidden Word » (The Devil\'s Plan). Projet indépendant, sans ressource protégée.</p></div>');
    $("#go").onclick = function () {
      FS.want = true; FS.enter(); Aud.init(); Cine.set("menu"); Cine.riser(0.9); Aud.play("reveal"); flash(); vib([40, 30, 80]); var it = $("#intro"); if (it) it.classList.add("exitfx");
      var c = $("#go").getBoundingClientRect(); sparks(c.left + c.width / 2, c.top + c.height / 2, 26);
      Prof.touch(); if (cineRun) return; cineRun = true; needSrv(function () { setTimeout(async function () { try { await cinematic(); } finally { cineRun = null; } screenMenu(); warmVoices(); }, FAST ? 0 : 450); });
    };
  }
  /* Jouer hors ligne : télécharge une fois tout le jeu (page, scripts, dictionnaire, images, vidéos, voix de Denise).
     Chaque fichier passe par le service worker (sw.js), qui le garde en mémoire sur l'appareil. */
  async function offList(full) {
    var L = ["./", "index.html", "lexicon.js", "engine.js", "reseau.js", "app.js", "contenu/vague1.js", "contenu/vague2.js", "contenu/vague3.js", "contenu/vague4.js", "contenu/vague5.js", "contenu/vague6.js", "contenu/vague7.js", "contenu/vague8.js", "contenu/vague9.js", "contenu/vague0.js", "contenu/vague10.js", "contenu/vague11.js", "contenu/vague12.js", "contenu/modes.js", "contenu/modes_plus_donnees.js", "contenu/modes_plus.js", "contenu/modes_v3.js", "generateurs.js", "peerjs.min.js", "semdata.json", "apprendre.html", "apprendre-anecdotes.html", "apprendre-niv1.html", "apprendre-niv2.html", "apprendre-niv3.html", "apprendre-niv4.html", "apprendre-niv5.html", "apprendre-niv6.html", "apprendre-niv7.html", "apprendre-niv8.html", "manifest.json", "icon-192.png", "icon-512.png", "fonts/Cinzel.woff2", "fonts/Cormorant.woff2", "fonts/CormorantItalic.woff2", "voix/index.json"];
    Array.prototype.forEach.call(document.scripts, function (s) { if (s.src && s.src.indexOf(location.origin) === 0) L.push(s.src); });
    try { var src = (await (await fetch(document.querySelector('script[src*="app.js"]').src)).text()) + document.documentElement.innerHTML, m, re = /img\/[\w-]+\.(?:webp|png|jpg|mp4)(?:\?q=\d+)?/g; while ((m = re.exec(src))) L.push(m[0]); } catch (e) {}
    try { NXModes.v3.donnees.drapeaux.forEach(function (e) { if (e.s.indexOf("img:") === 0) L.push("drapeaux/" + e.s.slice(4) + ".svg"); }); } catch (e) {}
    if (full) {
      L.push("motlist.txt", "motvec.bin");
      var idx = await (await fetch("voix/index.json")).json(), ids = {}; for (var k in idx) ids[idx[k]] = 1;
      Object.keys(ids).forEach(function (i) { L.push("voix/" + i + ".mp3"); });
    }
    var vu = {}; return L.filter(function (u) { if (vu[u]) return false; vu[u] = 1; return true; });
  }
  async function offFetch(L, prog) {
    var i = 0, ok = 0, ko = 0;
    async function w() { while (i < L.length) { var u = L[i++]; for (var t = 0; t < 2; t++) { var ac = window.AbortController ? new AbortController() : null, to = ac && setTimeout(function () { ac.abort(); }, 30000); try { var vm = /^voix\/(\d+)\.mp3$/.exec(u), r = await fetch(vm ? voixURL(+vm[1]) : u, ac ? { signal: ac.signal } : {}); if (r.ok) { await r.arrayBuffer(); clearTimeout(to); ok++; break; } } catch (e) {} clearTimeout(to); /* fichier bloqué : abandonné au bout de 30 s puis réessayé */ if (t) ko++; } if (prog) prog(ok + ko, L.length, ko); } }
    await Promise.all([w(), w(), w(), w(), w(), w()]); return { ok: ok, ko: ko };
  }
  async function screenOffline() {
    var sw = "serviceWorker" in navigator && navigator.serviceWorker.controller, fait = false; try { fait = localStorage.getItem("nx_offline"); } catch (e) {}
    var est = null; try { est = navigator.storage && navigator.storage.estimate ? await navigator.storage.estimate() : null; } catch (e) {}
    var libre = est ? Math.round((est.quota - est.usage) / 1e6) : null;
    show('<div class="panel center"><div class="big">📥 Jouer hors ligne</div><p>Le jeu se télécharge une seule fois sur cet appareil : ensuite il marche <b>sans internet</b>, avec la voix de Denise, le dictionnaire et les vidéos d\'Hadès.</p>' +
      '<p class="mut">Taille : environ <b>1,4 Go</b> (surtout la voix de Denise : plus de 74 000 phrases). Préférez le Wi-Fi.' + (libre !== null ? ' Place disponible pour le jeu : environ ' + libre + ' Mo.' : '') + '</p>' +
      (fait ? '<p>✔ Déjà installé le ' + esc(new Date(+fait).toLocaleDateString("fr-FR")) + '. Vous pouvez relancer pour mettre à jour.</p>' : '') +
      (!ONLINE ? '<p>✔ Cette version tourne directement depuis cet ordinateur (mode local) : elle marche déjà sans internet, rien à télécharger.</p>' : sw ? '' : '<p>⚠ Rechargez d\'abord la page une fois (avec internet), puis revenez ici.</p>') +
      (/iPhone|iPad|iPod|Macintosh/.test(navigator.userAgent) && "ontouchend" in document ? '<p>📱 <b>Sur iPhone / iPad :</b> ouvrez d\'abord le jeu dans Safari, touchez <b>Partager → Sur l\'écran d\'accueil</b>, puis lancez NEXUS depuis cette icône avant de télécharger. Sinon, iOS peut effacer les fichiers si le jeu n\'est pas ouvert pendant quelques jours.</p>' : '') +
      '<p class="mut">Sans internet, tout marche : partie seule, en famille sur le même appareil, quiz, entraînement, Apprendre. Le jeu en réseau (chacun son téléphone) a besoin d\'internet pour que les appareils se trouvent.</p>' +
      '<div id="offP" class="xp" style="max-width:320px;margin:10px auto;display:none"><i style="width:0%"></i></div><p id="offT" class="mut"></p>' +
      '<p><button id="offGo"' + (sw ? '' : ' disabled') + '>Télécharger</button> <button class="ghost" id="offBack">Retour</button></p></div>');
    $("#offBack").onclick = screenMenu;
    $("#offGo").onclick = async function () {
      if (libre !== null && libre + est.usage / 1e6 < 1600) { $("#offT").textContent = "Pas assez de place sur l'appareil (il faut environ 1,6 Go libres)."; return; }
      this.disabled = true; $("#offBack").disabled = true; $("#offP").style.display = "block";
      try { if (navigator.storage && navigator.storage.persist) await navigator.storage.persist(); } catch (e) {}
      $("#offT").textContent = "Préparation…";
      var L = await offList(true), r = await offFetch(L, function (n, t, ko) { var b = $("#offP i"); if (b) b.style.width = Math.round(n / t * 100) + "%"; var x = $("#offT"); if (x) x.textContent = n + " / " + t + " fichiers" + (ko ? " (" + ko + " à réessayer)" : ""); });
      if (!r.ko) { try { localStorage.setItem("nx_offline", String(Date.now())); localStorage.setItem("nx_offline_v", document.querySelector('script[src*="app.js"]').src); } catch (e) {} }
      var x = $("#offT"); if (x) x.textContent = r.ko ? r.ko + " fichiers n'ont pas pu être téléchargés : relancez avec une meilleure connexion." : "✔ Terminé : le jeu marche maintenant sans internet sur cet appareil.";
      var bk = $("#offBack"); if (bk) bk.disabled = false;
    };
  }
  /* Après une mise à jour du jeu, un appareil installé hors ligne reprend en silence les fichiers de base (petits). */
  setTimeout(function () { try { var v = localStorage.getItem("nx_offline_v"), cur = document.querySelector('script[src*="app.js"]').src; if (v && v !== cur && navigator.onLine && navigator.serviceWorker && navigator.serviceWorker.controller) offList(true).then(async function (L) {
      /* petite barre visible en bas de l'écran : on voit la mise à jour avancer */
      var b = document.createElement("div"); b.id = "offMaj"; b.style.cssText = "position:fixed;left:50%;bottom:6px;transform:translateX(-50%);z-index:9999;background:rgba(29,10,15,.92);color:#f3c477;border:1px solid #6a2030;border-radius:10px;padding:4px 12px;font:13px sans-serif;pointer-events:none"; b.textContent = "📥 Mise à jour hors ligne : vérification…"; document.body.appendChild(b);
      var vc = await caches.open("voix-pack"), M = []; for (var u of L) { if (/^voix\//.test(u) ? await vc.match(u) : /^(motlist|motvec)/.test(u) && await caches.match(u)) continue; M.push(u); }
      var r = await offFetch(M, function (n, t) { b.textContent = "📥 Mise à jour hors ligne : " + n + " / " + t; });
      b.textContent = r.ko ? "📥 Mise à jour hors ligne : " + r.ko + " fichiers à reprendre plus tard" : "✔ Hors ligne à jour"; setTimeout(function () { b.remove(); }, 5000); return r; }) /* nouvelle version : on ne prend que les fichiers neufs et les voix qui manquent */.then(function (r) { if (!r.ko) localStorage.setItem("nx_offline_v", cur); }); } catch (e) {} }, 20000);
  function screenMenu() {
    var save = LS.get("nexus_save", null), l = Prof.lvl(), dd = Prof.d.daily[Prof.day()], dayDone = dd && dd.solved;
    show('<div class="center" style="padding-top:2px"><div class="logo" style="font-size:2.3rem">NEXUS</div>' +
      '<div class="row" style="justify-content:center;margin:6px 0"><span class="pill">Niveau <b class="gold">' + l + '</b></span><span class="pill">🔥 Série <b class="gold">' + Prof.d.streak + '</b> j</span><span class="pill">🏆 <b class="gold">' + Prof.d.wins + '</b> victoires</span></div>' +
      '<div style="max-width:300px;margin:0 auto" class="xp"><i style="width:' + Math.round(Prof.prog() * 100) + '%"></i></div></div><div class="menu">' +
      '<button id="mNew" class="big" style="padding:11px">Nouvelle partie</button>' + (save ? '<button id="mRes" class="ghost">Reprendre (manche ' + save.round + ', tour ' + save.turn + ')</button>' : "") +
      '<button id="mDaily" class="' + (dayDone ? "ghost" : "") + '">🌅 Défi du jour ' + (dayDone ? "— résolu ✔" : dd && dd.gave ? "— mot révélé" : "— nouveau !") + '</button>' + (window.NXNet ? '<button id="mNet" class="ghost">📡 Jouer en réseau</button>' : "") +
      '<div class="row" style="justify-content:center"><button id="mTrain" class="ghost sm">Entraînement</button><button id="mQuiz" class="ghost sm">❓ Quiz seul</button><button id="mCalc" class="ghost sm">🧮 Calcul mental</button><button id="mModes" class="ghost sm">🎲 Autres modes</button><button id="mTut" class="ghost sm">Tutoriel</button><button id="mRules" class="ghost sm">Règlement</button><button id="mLearn" class="ghost sm">📚 Apprendre</button> <button id="mOff" class="ghost sm">📥 Hors ligne</button><button id="mProf" class="ghost sm">Succès</button><button id="mIntro" class="ghost sm">Revoir l\'intro</button><button id="mHist" class="ghost sm">Historique</button><button id="mLb" class="ghost sm">Classement</button></div>' +
      '<div class="mut center" style="font-size:.72rem">' + (srv.sem ? "Moteur sémantique : tous les mots français" : "Mode hors ligne : lexique limité") + ' · Voix : ' + (srv.tts ? "neuronale" : "du navigateur") + ' · Dictée : ' + (srv.stt || WebSR ? "disponible" : "indisponible") + "</div></div>");
    $("#mNew").onclick = screenSetup; $("#mTut").onclick = screenTutorial; $("#mTrain").onclick = function () { screenTrain(false); }; $("#mQuiz").onclick = screenQuiz; if ($("#mCalc")) $("#mCalc").onclick = screenCalc; $("#mModes").onclick = function () { if (window.NXModes) { Aud.init(); ui.abort = false; window.NXModes.ouvrir(window.NXAPI); } else toast("Autres modes indisponibles : rechargez la page."); }; $("#mDaily").onclick = function () { screenTrain(true); }; $("#mRules").onclick = function () { screenRules(); }; $("#mLearn").onclick = function () { location.href = "apprendre.html"; }; $("#mOff").onclick = screenOffline; $("#mHist").onclick = screenHistory; $("#mLb").onclick = screenLeaderboard; $("#mProf").onclick = screenProfile; $("#mIntro").onclick = async function () { await cinematic(); screenMenu(); };
    if (save) $("#mRes").onclick = function () { Aud.init(); resumeGame(save); };
    if ($("#mNet")) $("#mNet").onclick = function () { Aud.init(); window.NXNet.menu(); };
  }
  function screenProfile() {
    show('<h2 class="center">Succès & progression</h2><div class="panel center"><div>Niveau <b class="gold">' + Prof.lvl() + '</b> · ' + Prof.d.xp + ' XP · ' + Prof.d.games + ' parties · ' + Prof.d.wins + ' victoires · série ' + Prof.d.streak + ' j</div><div style="margin:10px 0">' + BADGES.map(function (b) { var got = Prof.d.badges.indexOf(b[0]) >= 0; return '<span class="badge ' + (got ? "" : "lock") + '" title="' + esc(b[2] + " — " + b[3]) + '">' + b[1] + "</span>"; }).join("") + '</div><div class="mut" style="font-size:.85rem">' + BADGES.map(function (b) { return (Prof.d.badges.indexOf(b[0]) >= 0 ? "✔ " : "○ ") + b[2] + " : " + b[3]; }).join("<br>") + '</div></div><div class="center" style="margin-top:10px"><button id="back">Retour</button></div>');
    $("#back").onclick = screenMenu;
  }
  function screenSetup() { preVid(NEANT[0]);
    var sel = { mode: "solo", diff: "intermediaire", timing: "rapide", theme: 0, ctheme: "", total: 6, nh: 4, solo: 6, rounds: 2, teams: false, oral: false, tnames: ["Parents", "Enfants"], team: [0, 0, 0, 0, 0, 0, 0, 0], teamSet: false, names: LS.get("nexus_names", ["", "", "", "", "", "", "", ""]), kid: [false, false, false, false, false, false, false, false], age: [10, 10, 10, 10, 10, 10, 10, 10] };
    function grab() { var p = $("#pname"); if (p) cfg.name = p.value; document.querySelectorAll(".hn").forEach(function (e, i) { sel.names[i] = e.value; }); document.querySelectorAll(".hk").forEach(function (e, i) { sel.kid[i] = e.value === "k"; }); document.querySelectorAll(".ha").forEach(function (e) { var n = parseInt(e.value, 10), i = +e.dataset.i; if (n && !isNaN(i)) sel.age[i] = n; }); grabX(); }
    /* Options ajoutées : nombre de joueurs en solo, manches, équipes, table « à voix haute », thèmes choisis. */
    function grabX() { document.querySelectorAll(".htm").forEach(function (e) { sel.team[+e.dataset.i] = +e.value || 0; }); document.querySelectorAll(".tnm").forEach(function (e) { var i = +e.dataset.i; sel.tnames[i] = e.value.trim().slice(0, 20) || sel.tnames[i]; }); }
    function cardRow(attr, items, cur) { return '<div class="row">' + items.map(function (x) { return '<div class="card grow ' + (cur === x[0] ? "sel" : "") + '" ' + attr + '="' + x[0] + '" style="padding:7px;text-align:center"><b>' + x[1] + "</b>" + (x[2] ? '<br><span class="mut" style="font-size:.75rem">' + x[2] + "</span>" : "") + "</div>"; }).join("") + "</div>"; }
    function soloOpts() { return '<h3 style="margin-top:6px">Joueurs à la table</h3>' + cardRow("data-np", [[4, "4", "≈ 15 min"], [6, "6", "≈ 25 min"], [8, "8", "≈ 35 min"]], sel.solo); }
    function roundsHtml() { return '<h3 style="margin-top:8px">Manches</h3>' + cardRow("data-r", [[1, "1 manche", "courte"], [2, "2 manches", "comme l'émission"], [3, "3 manches", "longue"]], sel.rounds); }
    function famOpts() {
      var h = '<h3 style="margin-top:8px">Options de table</h3><label class="optl"><input type="checkbox" id="oTeams"' + (sel.teams ? " checked" : "") + '> Équipes (score partagé, ex. Parents contre Enfants)</label>';
      if (sel.teams) {
        h += '<div class="row" style="margin:4px 0"><input class="tnm" data-i="0" type="text" maxlength="20" value="' + esc(sel.tnames[0]) + '" style="width:45%"><input class="tnm" data-i="1" type="text" maxlength="20" value="' + esc(sel.tnames[1]) + '" style="width:45%"></div>';
        for (var i = 0; i < sel.nh; i++) h += '<div class="row" style="align-items:center;margin:2px 0"><span class="grow">' + esc((sel.names[i] || "").trim() || ("Joueur " + (i + 1))) + '</span><select class="htm" data-i="' + i + '"><option value="0"' + (sel.team[i] ? "" : " selected") + ">" + esc(sel.tnames[0]) + '</option><option value="1"' + (sel.team[i] ? " selected" : "") + ">" + esc(sel.tnames[1]) + "</option></select></div>";
        if (sel.total > sel.nh) h += '<p class="mut" style="margin:2px 0;font-size:.78rem">Les adversaires IA forment l\'équipe « Les IA ».</p>';
      }
      h += '<label class="optl"><input type="checkbox" id="oOral"' + (sel.oral ? " checked" : "") + '> Table à voix haute : on répond à l\'oral ou sur papier, le donneur touche les noms de ceux qui ont trouvé (pas de passage de tablette pour répondre)</label>';
      return h;
    }
    function themeOpts() {
      var ct = NX.curatedThemes ? NX.curatedThemes() : [];
      return '<optgroup label="Thèmes automatiques">' + THEMES.map(function (t, i) { return '<option value="a' + i + '"' + (!sel.ctheme && sel.theme === i ? " selected" : "") + ">" + t[0] + "</option>"; }).join("") + "</optgroup>" +
        (ct.length ? '<optgroup label="Thèmes choisis">' + ct.map(function (t) { return '<option value="c' + esc(t.key) + '"' + (sel.ctheme === t.key ? " selected" : "") + ">" + esc(t.label) + " (" + t.n + ")</option>"; }).join("") + "</optgroup>" : "");
    }
    function bindX() {
      document.querySelectorAll("[data-np]").forEach(function (e) { e.onclick = function () { grab(); sel.solo = +e.dataset.np; r(); }; });
      document.querySelectorAll("[data-r]").forEach(function (e) { e.onclick = function () { grab(); sel.rounds = +e.dataset.r; r(); }; });
      var ot = $("#oTeams"); if (ot) ot.onchange = function () { grab(); sel.teams = ot.checked; if (sel.teams && !sel.teamSet) { sel.teamSet = true; for (var i = 0; i < 8; i++) sel.team[i] = sel.kid[i] ? 1 : 0; } r(); };
      var oo = $("#oOral"); if (oo) oo.onchange = function () { sel.oral = oo.checked; };
      document.querySelectorAll(".tnm").forEach(function (e) { e.onchange = function () { grab(); r(); }; });
      $("#theme").onchange = function () { grab(); var x = this.value || "a0"; if (x[0] === "c") { sel.ctheme = x.slice(1); sel.theme = 0; } else { sel.ctheme = ""; sel.theme = parseInt(x.slice(1), 10) || 0; } };
    }
    function extraOpts(fam, nm) {
      var o = { rounds: sel.rounds }; if (sel.ctheme) o.themeKey = sel.ctheme;
      if (fam && sel.oral) o.oral = true;
      if (fam && sel.teams && nm.length >= 2) { var tn = [sel.tnames[0] || "Équipe 1", sel.tnames[1] || "Équipe 2"]; if (tn[0].toLowerCase() === tn[1].toLowerCase()) tn[1] += " 2"; o.teamNames = tn; o.teams = nm.map(function (x, i) { return sel.team[i] ? 1 : 0; }); }
      return o;
    }
    function levelOf() { var n = sel.mode === "famille" ? sel.nh : 1, lv = "adulte"; for (var i = 0; i < n; i++) { var c = catOf(i); if (c === "enfant") return "enfant"; if (c === "ado") lv = "ado"; } return lv; }
    function catOf(i) { if (!sel.kid[i]) return "adulte"; var g = sel.age[i]; return g <= 10 ? "enfant" : "ado"; }
    function who(i, ph, val) { return '<div class="hrow"><input class="hn" type="text" maxlength="16" placeholder="' + ph + '" value="' + esc(val) + '"><select class="hk" data-i="' + i + '"><option value="a"' + (sel.kid[i] ? "" : " selected") + '>Adulte</option><option value="k"' + (sel.kid[i] ? " selected" : "") + '>Enfant / ado</option></select>' + (sel.kid[i] ? '<input class="ha" data-i="' + i + '" type="number" min="8" max="16" value="' + sel.age[i] + '" title="Âge"><span class="mut agt">' + (catOf(i) === "enfant" ? "enfant" : "ado") + "</span>" : "") + "</div>"; }
    function stepper(label, key, val) { return '<div class="row" style="align-items:center;margin-top:4px"><span class="grow">' + label + '</span><button class="ghost sm" data-s="' + key + '-">−</button><b class="gold" style="min-width:22px;text-align:center">' + val + '</b><button class="ghost sm" data-s="' + key + '+">+</button></div>'; }
    function r() {
      var fam = sel.mode === "famille", names = "";
      if (fam) { for (var i = 0; i < sel.nh; i++) names += who(i, "Joueur " + (i + 1), sel.names[i] || ""); }
      var left = fam ? ('<h3>Joueurs à la table</h3>' + stepper("Total (2 à 8)", "t", sel.total) + stepper("Dont humains", "h", sel.nh) + '<p class="mut" style="margin:4px 0;font-size:.8rem">' + (sel.total - sel.nh) + ' adversaire(s) IA complète(nt) la table. Les humains se passent la tablette.</p><p class="mut" style="margin:4px 0;font-size:.8rem">Niveau de la partie : <b class="gold">' + levelOf() + '</b> (adapté automatiquement aux âges).</p><div class="names">' + names + "</div>" + famOpts())
        : ('<h3>Joueur</h3><div class="hrow"><input id="pname" type="text" maxlength="16" placeholder="Votre prénom" value="' + esc(cfg.name) + '"><select class="hk" data-i="0"><option value="a"' + (sel.kid[0] ? "" : " selected") + '>Adulte</option><option value="k"' + (sel.kid[0] ? " selected" : "") + '>Enfant / ado</option></select>' + (sel.kid[0] ? '<input class="ha" data-i="0" type="number" min="8" max="16" value="' + sel.age[0] + '" title="Âge">' : "") + '</div><p class="mut" style="margin:4px 0 8px;font-size:.8rem">Le maître du jeu prononcera votre prénom.</p>' + soloOpts());
      show('<h2 class="center">Nouvelle partie</h2><div class="grid g2"><div class="panel">' + left +
        '<h3 style="margin-top:8px">Adversaires IA</h3><div class="row">' + Object.keys(NX.DIFF).map(function (k) { return '<div class="card grow ' + (sel.diff === k ? "sel" : "") + '" data-d="' + k + '" style="padding:7px;text-align:center">' + NX.DIFF[k].label + "</div>"; }).join("") + '</div>' +
        '<h3 style="margin-top:8px">Thème des mots</h3><select id="theme" style="width:100%;padding:8px">' + themeOpts() + '</select>' + roundsHtml() +
        '<h3 style="margin-top:8px">Chronomètres</h3><div class="row"><div class="card grow ' + (sel.timing === "fidele" ? "sel" : "") + '" data-t="fidele"><b>Fidèle</b><br><span class=mut>15 min · 5 min</span></div><div class="card grow ' + (sel.timing === "rapide" ? "sel" : "") + '" data-t="rapide"><b>Rapide</b><span class="tag">adapt.</span><br><span class=mut>2 min · 1 min</span></div></div></div>' +
        '<div class="panel"><h3>Mode</h3>' + [["solo", "Solo", "Vous contre " + ["", "", "", "trois", "quatre", "cinq", "six", "sept"][sel.solo - 1] + " adversaires."], ["famille", "Famille · Multijoueur", "2 à 8 joueurs sur une seule tablette, mots simples, passage de tablette."], ["competition", "Compétition", "Solo + issue « prison / éliminé » (variante NEXUS)."], ["junior", "Junior", "Mots d'enveloppe simples (adaptation)."]].map(function (m) { return '<div class="card ' + (sel.mode === m[0] ? "sel" : "") + '" data-m="' + m[0] + '" style="margin:5px 0;padding:8px 10px"><b>' + m[1] + "</b> <span class=mut style='font-size:.85rem'>" + m[2] + "</span></div>"; }).join("") + '</div></div>' +
        '<div class="center" style="margin-top:10px"><button class="ghost" id="back">Retour</button> <button id="start" class="big" style="padding:10px 34px">Commencer</button></div>');
      $("#theme").onchange = function () { grab(); sel.theme = parseInt(this.value, 10) || 0; };
      document.querySelectorAll("[data-d]").forEach(function (e) { e.onclick = function () { grab(); sel.diff = e.dataset.d; r(); }; });
      document.querySelectorAll("[data-m]").forEach(function (e) { e.onclick = function () { grab(); sel.mode = e.dataset.m; r(); }; });
      document.querySelectorAll("[data-t]").forEach(function (e) { e.onclick = function () { grab(); sel.timing = e.dataset.t; r(); }; });
      document.querySelectorAll("[data-s]").forEach(function (e) { e.onclick = function () { grab(); var k = e.dataset.s; if (k === "t+") sel.total = Math.min(8, sel.total + 1); if (k === "t-") sel.total = Math.max(2, sel.total - 1); if (k === "h+") sel.nh = Math.min(sel.total, sel.nh + 1); if (k === "h-") sel.nh = Math.max(1, sel.nh - 1); if (sel.nh > sel.total) sel.nh = sel.total; r(); }; });
      document.querySelectorAll(".hk").forEach(function (e) { e.onchange = function () { grab(); r(); }; }); document.querySelectorAll(".ha").forEach(function (e) { e.onchange = function () { grab(); r(); }; });
      $("#back").onclick = screenMenu; bindX();
      $("#start").onclick = function () {
        grab(); saveCfg(); Aud.init();
        /* Mode petit enfant automatique : un joueur humain enfant de moins de 8 ans à la table. */
        ui.petitAuto = false; for (var pi8 = 0; pi8 < (sel.mode === "famille" ? sel.nh : 1); pi8++) if (sel.kid[pi8] && sel.age[pi8] && sel.age[pi8] < 8) ui.petitAuto = true; applyA11y();
        if (sel.mode === "famille") {
          var nm = [], seen = {}; for (var i = 0; i < sel.nh; i++) { var n = (sel.names[i] || "").trim() || ("Joueur " + (i + 1)); if (seen[n.toLowerCase()]) n = n + " " + (i + 1); seen[n.toLowerCase()] = 1; nm.push(n); }
          LS.set("nexus_names", sel.names); newGame(Object.assign({ names: nm, cats: nm.map(function (x, i) { return catOf(i); }), total: sel.total, theme: THEMES[sel.theme][1], mode: "famille", diff: sel.diff, timing: sel.timing }, extraOpts(true, nm)));
        } else { var n1 = ($("#pname").value || "").trim() || "Joueur"; cfg.name = n1; saveCfg(); newGame(Object.assign({ name: n1, total: sel.solo || 6, cats: [catOf(0)], theme: THEMES[sel.theme][1], mode: sel.mode, diff: sel.diff, timing: sel.timing }, extraOpts(false, [n1]))); }
      };
    } r();
  }
  var STATUS = { OBS: "Observée", SEC: "Source secondaire", ADA: "Adaptation", NC: "Non confirmée" };
  var RULE_LIST = [
    ["SEC", "6 participants dans l'émission (2 à 8 dans NEXUS en mode Famille) ; chacun reçoit une enveloppe de 5 noms communs privés."], ["SEC", "Chacun choisit en secret 1 mot par manche (1 parmi 5, puis parmi les mots restants)."], ["ADA", "3 manches dans NEXUS (2 dans l'émission) ; chaque joueur est donneur une fois par manche : 24 tours à 8 joueurs. Ordre tiré au sort. Score final après la troisième manche."],
    ["OBS", "Le donneur propose des noms ; une jauge de proximité (0–100 %) s'affiche pour chaque indice."], ["SEC", "Un indice ≥ 95 % ferme la phase d'indices. 10 indices maximum par phase, 15 minutes (mode fidèle)."],
    ["SEC", "Indice automatique : si le seuil n'est pas atteint, le système révèle le mot le plus proche."], ["SEC", "5 minutes pour répondre ; réponses privées, dévoilées simultanément."],
    ["SEC", "Jusqu'à 3 phases par mot. Enquêteur gagnant : +1 (+2 en manche 2, +3 en manche 3). Donneur : +0 si trouvé en phase 1, +1 en phase 2, +3 en phase 3, +6 si jamais trouvé (×2 en manche 2, ×3 en manche 3)."],
    ["ADA", "Coup de pouce (famille) : un enfant ou un ado qui trouve un mot gagne 1 point bonus quand au moins un adulte joue."], ["ADA", "Vocabulaire libre : tout mot ou expression du dictionnaire français est accepté, sans censure. Une orthographe approximative est corrigée. Un mot de la même famille que le secret est refusé."],
    ["ADA", "Joker (NEXUS) : pendant la phase de réponse, un joueur bloqué peut acheter un joker pour 2 points, une seule fois par donneur. Il reçoit en privé le mot le plus proche du secret (souvent 95 à 99 %). Les IA peuvent aussi en acheter."], ["ADA", "Prison / élimination : seulement en mode Compétition (variante NEXUS)."], ["ADA", "Mode rapide, mode Junior, adversaires IA, scores calculés par le modèle sémantique NEXUS (non celui de l'émission)."],
    ["ADA", "Bonus du donneur (NEXUS) : +1 point si son mot est trouvé dès la phase 1 par certains enquêteurs, mais pas par tous."], ["ADA", "Parties courtes : 1, 2 ou 3 manches au choix (2 par défaut), 4, 6 ou 8 joueurs en solo, chronomètre rapide par défaut. Enfants : 5 min maximum pour donner les indices."],
    ["ADA", "Équipes (mode Famille) : chaque point marqué compte aussi pour l'équipe du joueur ; classement final par équipe. Table à voix haute : les enquêteurs répondent à l'oral ou sur papier, le donneur humain indique qui a trouvé."]
  ];
  function screenRules() {
    show('<h2 class="center">Règlement</h2><div class="panel"><ul class="rules">' + RULE_LIST.map(function (r) { return '<li><span class="st ' + r[0] + '">' + STATUS[r[0]] + "</span>" + esc(r[1]) + "</li>"; }).join("") + '</ul><p class="mut" style="font-size:.8rem">Registre complet : RULES.md. Aucune règle n\'est présentée comme officielle Netflix.</p></div><div class="center" style="margin-top:10px"><button id="narr" class="ghost">Écouter le maître du jeu</button> <button id="back">Retour</button></div>');
    $("#back").onclick = function () { Voice.skip(); screenMenu(); };
    $("#narr").onclick = async function () { var g0 = Voice.gen; for (var i = 0; i < MC.rules.length && Voice.gen === g0 && $("#narr"); i++) { await say(MC.rules[i]); } };
  }
  function screenHistory() {
    var h = LS.get("nexus_hist", []);
    show('<h2 class="center">Historique</h2><div class="panel">' + (h.length ? "<table><tr><th>Date</th><th>Mode</th><th>Niveau</th><th>Vainqueur</th><th>Rang</th></tr>" + h.slice().reverse().map(function (x) { return "<tr><td>" + esc(x.date) + "</td><td>" + esc(MODES[x.mode] || x.mode) + "</td><td>" + esc(x.diff) + "</td><td>" + esc(x.winner) + "</td><td>" + x.myRank + " (" + x.myScore + " pts)</td></tr>"; }).join("") + "</table>" : '<p class="mut">Aucune partie terminée.</p>') + '</div><div class="center" style="margin-top:10px"><button id="back">Retour</button></div>');
    $("#back").onclick = screenMenu;
  }
  function screenSettings() {
    function sl(id, label, key) { return '<label class="sl"><span>' + label + '</span><input type="range" id="' + id + '" min="0" max="1" step="0.05" value="' + cfg[key] + '"><span>' + Math.round(cfg[key] * 100) + "</span></label>"; }
    show('<h2 class="center">Réglages</h2><div class="panel">' + sl("sVoice", "Voix", "vVoice") + sl("sMusic", "Musique", "vMusic") + sl("sSfx", "Effets", "vSfx") +
      '<label class="sl"><span>Vitesse voix</span><input type="range" id="sRate" min="0.7" max="1.4" step="0.05" value="' + cfg.rate + '"><span>' + cfg.rate + "</span></label>" +
      '<p><label><input type="checkbox" id="cVoice" ' + (cfg.voice ? "checked" : "") + "> Voix parlées</label> &nbsp; <label><input type=checkbox id=cSubs " + (cfg.subs ? "checked" : "") + "> Sous-titres</label></p>" +
      '<p class="mut" style="font-size:.85rem">Voix : ' + (srv.tts ? "neuronale (Piper, sur le PC)" : "synthèse du navigateur") + " · Dictée : " + (srv.stt ? "hors ligne (Vosk, sur le PC)" : WebSR ? "Chrome (avec Internet)" : "indisponible") + " · Mots : " + (srv.sem ? "dictionnaire + modèle sémantique complets" : "lexique limité hors ligne") + '</p><button class="ghost sm" id="tVoice">Tester les voix</button> <button class="ghost sm" id="tMus">Écouter la musique</button></div><div class="center" style="margin-top:10px"><button id="back">Retour</button></div>');
    function bind(id, key) { $(id).oninput = function (e) { cfg[key] = parseFloat(e.target.value); saveCfg(); Aud.applyVol(); e.target.nextElementSibling.textContent = key === "rate" ? cfg.rate : Math.round(cfg[key] * 100); }; }
    bind("#sVoice", "vVoice"); bind("#sMusic", "vMusic"); bind("#sSfx", "vSfx"); bind("#sRate", "rate");
    $("#cVoice").onchange = function (e) { cfg.voice = e.target.checked; saveCfg(); }; $("#cSubs").onchange = function (e) { cfg.subs = e.target.checked; saveCfg(); };
    /* Confort et accessibilité : Lecture facile, Animations calmes, Mode petit enfant (classes sur <html>, voir applyA11y). */
    (function () { var pc = $("#cVoice").closest("p"), px = document.createElement("div"); px.className = "a11y";
      px.innerHTML = '<p><label><input type="checkbox" id="cEasy" ' + (cfg.easy ? "checked" : "") + '> 📖 Lecture facile <small class="mut">(texte plus grand, police simple)</small></label></p>' +
        '<p><label><input type="checkbox" id="cCalm" ' + (cfg.calm ? "checked" : "") + '> 🌙 Animations calmes <small class="mut">(pas de flashs ni de pulsations)</small></label></p>' +
        '<p><label><input type="checkbox" id="cPetit" ' + (cfg.petit ? "checked" : "") + '> 🧸 Mode petit enfant <small class="mut">(Hadès gentil, pas de vidéos effrayantes ; automatique si un joueur a moins de 8 ans)</small></label></p>';
      pc.parentNode.insertBefore(px, pc.nextSibling);
      [["#cEasy", "easy"], ["#cCalm", "calm"], ["#cPetit", "petit"]].forEach(function (a) { $(a[0]).onchange = function (e) { cfg[a[1]] = e.target.checked; saveCfg(); applyA11y(); }; }); })();
    $("#tVoice").onclick = async function () { cfg.voice = true; cfg.muted = false; if (cfg.vVoice < 0.3) cfg.vVoice = 1; saveCfg(); Aud.init(); if (Aud.ctx) { try { await Aud.ctx.resume(); } catch (e) {} } Aud.applyVol(); Aud.play("ok"); toast("Son : " + (Aud.ctx ? Aud.ctx.state : "indisponible") + (srv.tts ? " · voix du PC" : " · voix du navigateur") + " — si rien ne s'entend, montez le volume de la tablette"); await say("Bienvenue dans NEXUS. Votre intelligence sera votre meilleure arme."); for (var k in NX.PROFILES) await say("Je suis " + NX.PROFILES[k].name + ". Que le meilleur gagne.", k); };
    $("#tMus").onclick = function () { cfg.muted = false; if (cfg.vMusic < 0.2) cfg.vMusic = 0.6; saveCfg(); Aud.init(); Aud.applyVol(); var sc = ["think", "tense", "victory", "menu"], i = 0; Cine.set(sc[0]); toast("Scène : " + sc[0]); var iv = setInterval(function () { i++; if (i >= sc.length) { clearInterval(iv); return; } Cine.set(sc[i]); toast("Scène : " + sc[i]); }, 6000); };
    $("#back").onclick = screenMenu;
  }
  /* ================= PLEIN ÉCRAN, MUSIQUE, COMMANDES ================= */
  var FS = {
    want: true, is: function () { return !!(document.fullscreenElement || document.webkitFullscreenElement); },
    enter: function () { var e = document.documentElement; try { var f = e.requestFullscreen || e.webkitRequestFullscreen; if (f) { var p = f.call(e); if (p && p.catch) p.catch(function () {}); } } catch (x) {} try { if (navigator.wakeLock) navigator.wakeLock.request("screen").catch(function () {}); } catch (y) {} },
    exit: function () { try { (document.exitFullscreen || document.webkitExitFullscreen).call(document); } catch (x) {} },
    toggle: function () { if (FS.is()) { FS.want = false; FS.exit(); toast("Plein écran désactivé"); } else { FS.want = true; FS.enter(); } }
  };
  var lastTap = 0;
  document.addEventListener("click", function (e) { if (FS.want && !FS.is()) FS.enter(); var t = e.target; if (t.closest && t.closest("button,input,select,textarea,.card,.envl,.chips,#mw")) { lastTap = 0; return; } var n = Date.now(); if (n - lastTap < 380) { lastTap = 0; FS.toggle(); } else lastTap = n; }, true);
  function buildTop() {
    $("#topbtn").innerHTML = '<button class="ghost sm" id="btnFs" title="Plein écran"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path pathLength="60" d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg></button><button class="ghost sm" id="btnMus" title="Musique"><svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path pathLength="60" d="M9 3v12.2A3.5 3.5 0 1 0 11 18V8h7V3z"/></svg></button><button class="ghost sm" id="btnRep" title="Réécouter" aria-label="Réécouter la dernière phrase"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 3-6.7"/><path d="M3 4v5h5"/><path d="M10 9.5v5l4-2.5z" fill="currentColor"/></svg></button><button class="ghost sm" id="btnSet" title="Réglages"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="3.2"/><path pathLength="60" d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M18.7 5.3l-2.1 2.1M7.4 16.6l-2.1 2.1"/></svg></button>';
    var mw = document.createElement("div"); mw.id = "mw"; mw.style.display = "none";
    mw.innerHTML = '<div class="mrow"><b>Musique</b><button class="ghost sm" data-v="vMusic-">−</button><input type="range" id="mwM" min="0" max="1" step="0.05"><button class="ghost sm" data-v="vMusic+">+</button></div>' +
      '<div class="mrow"><b>Voix</b><button class="ghost sm" data-v="vVoice-">−</button><input type="range" id="mwV" min="0" max="1" step="0.05"><button class="ghost sm" data-v="vVoice+">+</button></div>' +
      '<div class="mrow"><button class="ghost sm" id="mwMute">Muet</button><button class="ghost sm" id="mwNext">Piste suivante ⏭</button></div><div id="mwTrack" class="mut" style="font-size:.85rem;margin:4px 0"></div>' +
      '<div class="mrow"><b>Piste</b><select id="mwList" style="flex:1;padding:6px"></select></div><label style="font-size:.82rem"><input type="checkbox" id="mwAuto"> Changement automatique (toutes les ~2 min)</label>' +
      '<div class="mrow" style="margin-top:6px"><b>Voix</b><select id="mwVo" style="flex:1;padding:6px">' + [["fr-FR-DeniseNeural", "Denise (femme)"], ["fr-FR-HenriNeural", "Henri (homme)"], ["fr-FR-EloiseNeural", "Éloïse (femme, jeune)"], ["fr-FR-YvetteNeural", "Yvette (femme)"], ["fr-FR-YvesNeural", "Yves (homme)"], ["fr-FR-RemyMultilingualNeural", "Rémy (homme)"], ["fr-FR-VivienneMultilingualNeural", "Vivienne (femme)"]].map(function (x) { return '<option value="' + x[0] + '">' + x[1] + '</option>'; }).join("") + '</select></div><label style="font-size:.82rem"><input type="checkbox" id="mwOne"> Une seule voix pour tout le jeu</label>';
    document.body.appendChild(mw);
    function sync() { $("#mwM").value = cfg.vMusic; $("#mwV").value = cfg.vVoice; $("#mwMute").textContent = cfg.muted ? "Son activé" : "Muet"; $("#mwMute").className = "sm " + (cfg.muted ? "" : "ghost"); $("#mwAuto").checked = cfg.autoTrack; $("#mwList").value = cfg.autoTrack ? "auto" : String(Cine.ti); $("#mwVo").value = cfg.edgeVoice; $("#mwOne").checked = cfg.oneVoice; $("#mwTrack").textContent = "♪ Piste : " + Cine.T[Cine.ti].name; $("#btnMus").innerHTML = cfg.muted ? '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M4 9v6h4l5 4V5L8 9z" fill="currentColor"/><path pathLength="60" d="M17 9l5 6M22 9l-5 6"/></svg>' : '<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path pathLength="60" d="M9 3v12.2A3.5 3.5 0 1 0 11 18V8h7V3z"/></svg>'; }
    $("#mwList").innerHTML = '<option value="auto">Automatique</option>' + Cine.T.map(function (t, i) { return '<option value="' + i + '">' + t.name + "</option>"; }).join("");
    $("#mwList").onchange = function () { Aud.init(); if (this.value === "auto") { cfg.autoTrack = true; if (Cine.ctx) Cine.swapAt = Cine.ctx.currentTime + 60; } else { cfg.autoTrack = false; Cine.pick(parseInt(this.value, 10)); } saveCfg(); sync(); };
    $("#mwVo").onchange = function () { cfg.edgeVoice = this.value; saveCfg(); Voice.skip(); say("Voici ma voix. Bonne partie."); };
    $("#mwOne").onchange = function () { cfg.oneVoice = this.checked; saveCfg(); };
    sync(); Cine.onTrack = function (n) { toast("♪ Nouvelle piste : " + n); sync(); };
    $("#btnRep").onclick = function () { Aud.init(); if (window.nxReplay) window.nxReplay(); }; $("#btnMus").onclick = function () { mw.style.display = mw.style.display === "none" ? "block" : "none"; sync(); };
    mw.querySelectorAll("[data-v]").forEach(function (b) { b.onclick = function () { var k = b.dataset.v.slice(0, -1), d = b.dataset.v.slice(-1) === "+" ? 0.1 : -0.1; cfg[k] = Math.max(0, Math.min(1, Math.round((cfg[k] + d) * 100) / 100)); if (cfg.muted && d > 0) cfg.muted = false; saveCfg(); Aud.applyVol(); sync(); }; });
    $("#mwM").oninput = function (e) { cfg.vMusic = parseFloat(e.target.value); saveCfg(); Aud.applyVol(); };
    $("#mwV").oninput = function (e) { cfg.vVoice = parseFloat(e.target.value); saveCfg(); Aud.applyVol(); };
    $("#mwMute").onclick = function () { cfg.muted = !cfg.muted; if (cfg.muted) Voice.skip(); saveCfg(); Aud.applyVol(); sync(); };
    $("#mwNext").onclick = function () { Aud.init(); Cine.nextTrack(); };
    $("#mwAuto").onchange = function (e) { cfg.autoTrack = e.target.checked; saveCfg(); };
    $("#btnFs").onclick = function () { FS.toggle(); };
    $("#btnSet").onclick = function () { if (G && !confirm("Quitter la partie en cours ? Elle est sauvegardée au début de chaque tour.")) return; if (G) toMenu(); screenSettings(); };
  }
  buildTop();
  /* iPhone (et appli installée sur l'écran d'accueil) : pas de plein écran → bouton masqué, aucune tentative au toucher. */
  if (!(document.fullscreenEnabled || document.webkitFullscreenEnabled)) { FS.want = false; var bFs = $("#btnFs"); if (bFs) bFs.style.display = "none"; }
  document.addEventListener("keydown", function (e) { if (e.key === "Escape") Voice.skip(); });
  /* ---- Réveil du son (iPhone : bouton silencieux, état « interrupted » après un appel ou un retour d'arrière-plan) ---- */
  var IOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1), iosSil = null;
  /* Son muet minuscule (WAV 8 kHz, 0,1 s) fabriqué sur place : aucun fichier à télécharger. */
  function silWav() { var n = 800, b = new Uint8Array(44 + n), dv = new DataView(b.buffer), i, bin = ""; function s(o, t) { for (var j = 0; j < t.length; j++) b[o + j] = t.charCodeAt(j); }
    s(0, "RIFF"); dv.setUint32(4, 36 + n, true); s(8, "WAVEfmt "); dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 1, true); dv.setUint32(24, 8000, true); dv.setUint32(28, 8000, true); dv.setUint16(32, 1, true); dv.setUint16(34, 8, true); s(36, "data"); dv.setUint32(40, n, true);
    for (i = 44; i < b.length; i++) b[i] = 128; for (i = 0; i < b.length; i++) bin += String.fromCharCode(b[i]); return "data:audio/wav;base64," + btoa(bin); }
  function audioWake() {
    /* Safari 16.4+ : session « lecture » → le bouton silencieux de l'iPhone ne coupe plus la musique ni la voix. */
    try { if (navigator.audioSession && navigator.audioSession.type !== "playback") navigator.audioSession.type = "playback"; } catch (e) {}
    /* iOS plus ancien : un <audio> muet en boucle fait passer la page en mode « lecture » (pas pendant une vidéo d'Hadès). */
    if (IOS && !navigator.audioSession && !document.hidden && !document.querySelector("#devil.vid")) { try { if (!iosSil) { iosSil = document.createElement("audio"); iosSil.setAttribute("x-webkit-airplay", "deny"); iosSil.setAttribute("playsinline", ""); iosSil.preload = "auto"; iosSil.loop = true; iosSil.src = silWav(); } if (iosSil.paused) { var p = iosSil.play(); if (p && p.catch) p.catch(function () {}); } } catch (e) {} }
    var c = Aud.ctx; if (c && c.state !== "running" && c.state !== "closed") { try { var r = c.resume(); if (r && r.catch) r.catch(function () {}); } catch (e) {} }
  }
  ["pointerdown", "pointerup", "touchend", "click", "keydown"].forEach(function (ev) { document.addEventListener(ev, audioWake, true); });
  document.addEventListener("visibilitychange", function () { if (document.hidden) { if (iosSil) { try { iosSil.pause(); } catch (e) {} } } else audioWake(); });
  /* ---- Dictionnaire des mots personnels (motvec.bin, 19 Mo) : à la demande ---- */
  var lmPret = false;
  function lmPrep() { if (!(srv.sem && !srv.mot)) return; try { var p = loadLM(); if (p && p.then) p.then(function (M) { if (M) lmPret = true; }, function () {}); } catch (e) {} }
  /* Message pendant la vérification : la première fois, on prévient que le dictionnaire se télécharge. */
  function lmMsg(t) { if (srv.sem && !srv.mot && !lmPret) { lmPrep(); return "Chargement du dictionnaire… (première fois : quelques secondes)"; } return t || "Vérification…"; }
  /* Préchargement automatique seulement sur appareil puissant et connexion rapide. */
  function lmAuto() { var cn = navigator.connection || {}; if (LITE || cn.saveData || (navigator.deviceMemory && navigator.deviceMemory <= 2)) return; if (cn.effectiveType ? cn.effectiveType === "4g" : !/Android|iPhone|iPad|iPod/.test(navigator.userAgent)) lmPrep(); }
  window.NXD = { Aud: Aud, Cine: Cine, cfg: cfg, st: function () { var c = Aud.ctx; return c ? { state: c.state, t: c.currentTime, sr: c.sampleRate, mus: Aud.mus.gain.value, master: Aud.master.gain.value, running: Cine.running, scene: Cine.scene, lv: Cine.lv, muted: cfg.muted, vM: cfg.vMusic, out: c.destination.maxChannelCount } : null; } };

  /* ---- Tutoriel, laboratoire, défi du jour ---- */
  function screenTutorial() {
    Aud.init(); var steps = [
      ["Le principe", "Chaque joueur cache un mot. Quand vous donnez un indice, le système mesure sa proximité avec votre mot. Il faut atteindre quatre-vingt-quinze pour cent pour clore la phase d'indices, sans rendre votre mot évident."],
      ["Essayez", "Mesurez la proximité de deux mots de votre choix. Tous les mots français sont admis, et l'orthographe approximative est corrigée."],
      ["Les phases", "Après un indice à quatre-vingt-quinze pour cent, les enquêteurs répondent en secret. Si personne ne trouve, le donneur marque un, deux, puis trois points sur trois phases."],
      ["La stratégie", "Commencez par des indices moyens pour ne pas révéler votre mot, puis terminez par un indice à quatre-vingt-quinze pour cent le plus ambigu possible. Observez aussi les indices des autres pour deviner leurs mots."]
    ], i = 0;
    function r() {
      show('<h2 class="center">Tutoriel</h2><div class="panel"><h3>' + (i + 1) + "/" + steps.length + " · " + steps[i][0] + "</h3><p style='font-size:1.02rem'>" + steps[i][1] + "</p>" + (i === 1 ? labHtml() : "") + '</div><div class="center" style="margin-top:10px"><button class="ghost" id="back">Quitter</button> <button class="ghost" id="rep">Réécouter</button> <button id="nx">' + (i < steps.length - 1 ? "Suivant" : "Terminer") + "</button></div>");
      if (i === 1) bindLab();
      $("#back").onclick = function () { Voice.skip(); screenMenu(); }; $("#rep").onclick = function () { Voice.skip(); say(steps[i][1]); };
      $("#nx").onclick = function () { Voice.skip(); if (i < steps.length - 1) { i++; r(); } else screenMenu(); };
      say(steps[i][1]);
    } r();
  }
  function labHtml() { return '<div class="row" style="margin-top:8px;flex-wrap:nowrap"><input id="la" type="text" placeholder="Mot A"><input id="lb" type="text" placeholder="Mot B"><button id="lgo" class="sm">Mesurer</button></div><p id="lres" class="msg"></p><div id="lsug" class="chips"></div>'; }
  function bindLab() {
    async function go() { var o = $("#lres"); o.className = "msg"; $("#lsug").innerHTML = ""; if (srv.sem && !srv.mot && !lmPret) o.textContent = lmMsg();
      var a = await lookupWord($("#la").value), b = await lookupWord($("#lb").value);
      if (!a.ok || !b.ok) { o.className = "msg err"; var bad = !a.ok ? a : b; o.textContent = bad.msg + (bad.suggestions && bad.suggestions.length ? " Vouliez-vous dire :" : ""); $("#lsug").innerHTML = (bad.suggestions || []).map(function (w) { return "<span>" + esc(w) + "</span>"; }).join(""); document.querySelectorAll("#lsug span").forEach(function (e) { e.onclick = function () { (!a.ok ? $("#la") : $("#lb")).value = e.textContent; go(); }; }); return; }
      if (a.auto) $("#la").value = a.word; if (b.auto) $("#lb").value = b.word;
      var s = NX.scoreWords(a.word, b.word); o.textContent = a.word + " ↔ " + b.word + " : " + fmt(s) + (s >= 95 ? " — seuil atteint !" : ""); Aud.play(s >= 95 ? "hit" : "ok"); }
    $("#lgo").onclick = go; $("#lb").onkeydown = function (e) { if (e.key === "Enter") go(); };
  }
  function tempLabel(s) { return s >= 95 ? ["Brûlant", "🔥"] : s >= 80 ? ["Très chaud", "♨️"] : s >= 60 ? ["Chaud", "🌡️"] : s >= 40 ? ["Tiède", "🙂"] : s >= 20 ? ["Froid", "❄️"] : ["Glacial", "🧊"]; }
  function screenTrain(daily) {
    Aud.init(); Cine.set("think"); var pool = NX.pool ? NX.pool() : NX.vocab(), key = Prof.day(), secret, tries = [], found = false;
    var gave = false, hint = 0, DK = "nexus_daily_cur";
    /* Défi du jour : mots faciles et moyens seulement (niveaux 1-2 de semdata). */
    if (daily && NX.niveauMot) { var pe = pool.filter(function (w) { return (NX.niveauMot(w) || 2) <= 2; }); if (pe.length >= 50) pool = pe; }
    function newSecret() { secret = daily ? pool[NX.h32("nexus-" + key) % pool.length] : pool[Math.floor(Math.random() * pool.length)]; gave = false; hint = 0; }
    newSecret(); if (daily && Prof.d.daily[key] && Prof.d.daily[key].solved) found = true;
    /* essais du jour gardés : quitter l'écran ne les perd plus */
    if (daily) { var dc = LS.get(DK, null); if (dc && dc.day === key && dc.secret === secret) { tries = dc.tries || []; gave = !!dc.gave; hint = dc.hint | 0; } }
    function nTries() { return tries.length || (daily && Prof.d.daily[key] && Prof.d.daily[key].tries) || 0; }
    function saveDaily() { if (daily) LS.set(DK, { day: key, secret: secret, tries: tries, gave: gave, hint: hint }); }
    function hintTxt() { var d = NX.display(secret); return d.slice(0, hint) + d.slice(hint).replace(/[^\s'-]/g, "_ ").trim(); }
    function r() {
      show('<h2 class="center">' + (daily ? "🌅 Défi du jour" : "Entraînement") + '</h2><div class="grid g2">' + (daily ? "" : '<div class="panel"><h3>Laboratoire de proximité</h3><p class="mut" style="font-size:.85rem;margin:2px 0">Mesurez deux mots ou expressions.</p>' + labHtml() + "</div>") +
        '<div class="panel" style="' + (daily ? "grid-column:1/-1" : "") + '"><h3>Retrouvez le mot caché</h3><p class="mut" style="font-size:.85rem;margin:2px 0">Proposez des mots : le thermomètre vous guide. ' + (daily ? "Même mot pour tout le monde aujourd'hui." : "") + '</p><div class="row" style="flex-wrap:nowrap"><input id="tg" type="text" placeholder="Votre proposition"><button id="tgo" class="sm">Tester</button></div><p id="tm" class="msg"></p><div id="tsug" class="chips"></div><div id="tl" style="max-height:34vh;overflow:auto">' +
        tries.slice().sort(function (a, b) { return b.s - a.s; }).map(function (t) { var tl = tempLabel(t.s); return '<div class="hint ' + (t.s >= 95 ? "hit" : "") + '"><div class="w"><span>' + tl[1] + " " + esc(t.w) + "</span><em>" + fmt(t.s) + '</em></div><div class="g"><i style="width:' + t.s + '%"></i></div></div>'; }).join("") + "</div>" +
        (found ? '<p class="gold">Trouvé en ' + nTries() + ' essai(s) ! Le mot était : <b>' + esc(NX.display(secret)) + "</b></p>" : gave ? '<p class="gold">Abandon après ' + tries.length + ' essai(s). Le mot était : <b>' + esc(NX.display(secret)) + "</b></p>" : hint ? '<p class="mut">Indice : <b class="gold" style="letter-spacing:.08em">' + esc(hintTxt()) + "</b></p>" : "") +
        '<div class="row" style="gap:6px;margin-top:6px">' + (!found && !gave ? (hint < Math.min(3, NX.display(secret).length - 1) ? '<button class="ghost sm" id="thint">💡 Indice (' + (hint ? "lettre suivante" : "1re lettre") + ")</button>" : "") + '<button class="ghost sm" id="tgive">Abandonner</button>' : "") + (found || gave ? '<button class="ghost sm" id="tn">' + (daily ? "Partager" : "Nouveau défi") + "</button>" : "") + "</div></div></div>" + '<div class="center" style="margin-top:8px"><button id="back">Retour</button></div>');
      if (!daily) { bindLab(); } $("#back").onclick = function () { Cine.set("menu"); screenMenu(); };
      if (!daily) { var nE = errCount(), nD = errDue().length, eb = document.createElement("button"); eb.className = "ghost"; eb.id = "errGo"; eb.style.marginLeft = "8px"; eb.textContent = "📒 Revoir mes erreurs" + (nE ? " (" + (nD || nE) + ")" : ""); eb.onclick = function () { errReview(function () { screenTrain(false); }); }; $("#back").parentNode.appendChild(eb);
        /* Quiz d'entraînement : une question à la fois, au niveau choisi (1 à 8, réglage partagé avec Quiz seul). */
        var tq = document.createElement("span"), tqn = isPetit() ? 1 : quizNivChoisi(); tq.style.marginLeft = "8px"; tq.style.whiteSpace = "nowrap";
        tq.innerHTML = (isPetit() ? "" : '<select id="tqn" aria-label="Niveau du quiz" style="width:auto">' + QNIV.slice(1).map(function (x, i) { return '<option value="' + (i + 1) + '"' + (tqn === i + 1 ? " selected" : "") + ">Niveau " + (i + 1) + " — " + x + "</option>"; }).join("") + "</select> ") + '<button class="ghost" id="tqgo">❓ Une question</button>';
        $("#back").parentNode.appendChild(tq);
        var tsel = $("#tqn"); if (tsel) tsel.onchange = function () { var st = LS.get("nexus_quiz_lv", null) || {}; st.n = +tsel.value; LS.set("nexus_quiz_lv", st); };
        $("#tqgo").onclick = async function () { var bt = $("#tqgo"); if (bt.disabled) return; bt.disabled = true; Aud.init();
          var n = isPetit() ? 1 : +(($("#tqn") || {}).value || tqn), Q = quizPick(n), ord = Q.o.map(function (x, i) { return i; }).sort(function () { return Math.random() - 0.5; });
          var i = await ask(Q.q, ord.map(function (k) { return Q.o[k]; }), { who: "mc", name: "Hadès · niveau " + n + " " + QNIV[n], def: -1, flat: true, good: ord.indexOf(0), x: Q.x, syn: Q.s && ord.map(function (k) { return Q.s[k]; }) });
          if (i !== -2) errNote(Q, i >= 0 && ord[i] === 0); var b2 = $("#tqgo"); if (b2) b2.disabled = false; };
      }
      var th = $("#thint"); if (th) th.onclick = function () { hint++; saveDaily(); Aud.play("ok"); say("Indice : le mot commence par " + NX.display(secret).slice(0, hint).toUpperCase().split("").join(", ") + ".", "mc", { soft: true }); r(); };
      var tgv = $("#tgive"); if (tgv) tgv.onclick = function () { if (!confirm("Abandonner et révéler le mot ?")) return; gave = true; saveDaily(); if (daily && !(Prof.d.daily[key] && Prof.d.daily[key].solved)) { Prof.d.daily[key] = { solved: false, gave: true, tries: tries.length }; Prof.save(); } Aud.play("bad"); say("Le mot caché était " + NX.display(secret) + ".", "mc", { soft: true }); r(); };
      var tn = $("#tn"); if (tn) { tn.onclick = function () { if (daily) { var nt = nTries(), tx = "NEXUS · Défi du " + key + (found ? " : trouvé en " + nt + (nt > 1 ? " essais" : " essai") + (hint ? " (avec " + hint + " lettre" + (hint > 1 ? "s" : "") + " d'indice)" : "") + " !" : " : abandon après " + nt + (nt > 1 ? " essais" : " essai") + ". Et vous ?"); if (navigator.clipboard) navigator.clipboard.writeText(tx); toast("Résultat copié"); } else { newSecret(); tries = []; found = false; r(); } }; }
      async function tgo() { if (found || gave) return; var m = $("#tm"); m.className = "msg"; $("#tsug").innerHTML = ""; var q = await lookupWord($("#tg").value);
        if (!q.ok) { m.className = "msg err"; m.textContent = q.msg + (q.suggestions && q.suggestions.length ? " Vouliez-vous dire :" : ""); $("#tsug").innerHTML = (q.suggestions || []).map(function (w) { return "<span>" + esc(w) + "</span>"; }).join(""); document.querySelectorAll("#tsug span").forEach(function (e) { e.onclick = function () { $("#tg").value = e.textContent; tgo(); }; }); return; }
        if (tries.some(function (t) { return t.k === q.key; })) { m.textContent = "Déjà proposé."; return; }
        var s = q.key === secret ? 100 : NX.scoreWords(q.word, NX.display(secret)); tries.push({ k: q.key, w: q.word, s: s }); saveDaily();
        if (q.key === secret || (NX.sameStem && NX.sameStem(q.key, secret))) { found = true; s = 100; Aud.play("win"); flash(); confetti(); vib([80, 60, 120]);
          if (daily && !(Prof.d.daily[key] && Prof.d.daily[key].solved)) { Prof.d.daily[key] = { solved: true, tries: tries.length }; Prof.addXp(Math.max(30, 90 - tries.length * 3)); Prof.award("daily"); Prof.save(); }
          say("Bravo ! Le mot caché était " + NX.display(secret) + ", trouvé en " + tries.length + (tries.length > 1 ? " essais" : " essai") + ".", "mc", { soft: true }); } else Aud.play(s >= 95 ? "hit" : "ok");
        r(); if (!found) $("#tg").focus(); }
      $("#tgo").onclick = tgo; $("#tg").onkeydown = function (e) { if (e.key === "Enter") tgo(); }; $("#tg").focus();
    } r();
  }

  /* ================= QUIZ ================= */
  /* Table sans IA (que des humains) : c'est Hadès lui-même qui pose la question de quiz, ou partage une anecdote, entre deux tours. */
  async function hadesQuiz(v, quiz) {
    var hs = humansOf(v); if (!hs.length) return; var tk = ui.turnN, multi = hs.length > 1;
    await Voice.chain; await sleep(400); if (ui.abort || ui.turnN !== tk) return;
    if (quiz) {
      var Q = quizPick(v.level, v.diff), ord = Q.o.map(function (x, i) { return i; }).sort(function () { return Math.random() - 0.5; });
      var i = await ask((multi ? pick(["Une question d'Hadès pour toute la table : ", "Pendant que le sablier se repose, une question : "]) : pick(hs).name + ", une question d'Hadès : ") + Q.q, ord.map(function (k) { return Q.o[k]; }), { who: "mc", name: "Hadès", def: -1, flat: true, good: ord.indexOf(0), x: Q.x, syn: Q.s && ord.map(function (k) { return Q.s[k]; }) });
      if (i !== -2 && typeof errNote === "function") errNote(Q, i >= 0 && ord[i] === 0);
      return;
    }
    if (ui.abort || ui.turnN !== tk) return;
    await say(pick(["Le saviez-vous ? ", "Une anecdote du Néant : "]) + factPick(v.level, v.diff), "mc");
  }
  /* Quiz seul : 10 questions tirées du grand quiz (sans répétition), posées et corrigées par Hadès ; meilleur score gardé par niveau. */
  var QZ_N = 10;
  /* Niveau de quiz choisi (1 à 8), partagé par Quiz seul et Entraînement. Sans choix enregistré, on le déduit de l'ancien réglage. */
  function quizNivChoisi() {
    var st = LS.get("nexus_quiz_lv", null) || {}, n = st.n | 0;
    if (n >= 1 && n <= 8) return n;
    return st.lv === "enfant" ? 1 : st.lv === "ado" ? 3 : ({ debutant: 2, intermediaire: 3, expert: 5, maitre: 6 })[st.df] || 3;
  }
  var QNIV_TXT = ["", "7-10 ans", "facile", "culture générale", "bonne culture", "difficile", "très difficile", "pour érudits", "quasi impossible"];
  function quizNivHtml(cur) {
    return '<div style="display:grid;grid-template-columns:repeat(4,1fr);gap:6px">' + QNIV.slice(1).map(function (x, i) { var n = i + 1; return '<div class="card ' + (cur === n ? "sel" : "") + '" data-qn="' + n + '" style="padding:7px 4px;text-align:center;cursor:pointer"><b>' + n + ". " + x + '</b><br><span class="mut" style="font-size:.72rem">' + QNIV_TXT[n] + "</span></div>"; }).join("") + "</div>";
  }
  function screenQuiz() {
    Aud.init(); ui.abort = false; var best = LS.get("nexus_quiz_best", {}), st = LS.get("nexus_quiz_lv", { lv: "adulte", df: "intermediaire" }); if (!st || typeof st !== "object") st = {};
    st.n = quizNivChoisi(); var petit = isPetit();
    function key() { return "n" + (petit ? 1 : st.n); }
    function r() {
      var b = best[key()];
      show('<h2 class="center">❓ Quiz seul</h2><div class="panel center"><p class="mut" style="margin:2px 0 8px">' + QZ_N + ' questions de culture générale, posées par Hadès. Touchez une réponse ou répondez à voix haute.</p>' +
        '<h3>Niveau des questions</h3>' + (petit ? '<p class="mut">Mode petit enfant : questions du niveau 1 (Enfant).</p>' : quizNivHtml(st.n)) +
        '<p class="gold" style="margin:10px 0 2px">' + (b != null ? "Meilleur score à ce niveau : " + b + " / " + QZ_N : "Aucun score à ce niveau pour l'instant.") + '</p></div><div class="center" style="margin-top:10px"><button class="ghost" id="back">Retour</button> <button id="qgo" class="big" style="padding:10px 34px">Commencer</button></div>');
      document.querySelectorAll("[data-qn]").forEach(function (e) { e.onclick = function () { st.n = +e.dataset.qn; LS.set("nexus_quiz_lv", st); r(); }; });
      $("#back").onclick = function () { Cine.set("menu"); screenMenu(); }; $("#qgo").onclick = function () { LS.set("nexus_quiz_lv", st); run(); };
    }
    async function run() {
      var sc = 0, stop = false, k = key(); ui.abort = false; ui.quizOn = true; Cine.set("think");
      show('<h2 class="center">❓ Quiz seul</h2><div class="panel center"><div class="row" style="justify-content:center"><span class="pill">Question <b class="gold" id="qn">1</b> / ' + QZ_N + '</span><span class="pill">Score <b class="gold" id="qs">0</b></span></div><p class="mut" id="qmsg" style="margin:8px 0">Hadès prépare sa question…</p></div><div class="center" style="margin-top:10px"><button class="ghost" id="qstop">Arrêter</button></div>');
      $("#qstop").onclick = function () { stop = true; ui.abort = true; if (ui.askFin) ui.askFin(-2); var ak = document.querySelector("#ask"); if (ak) ak.remove(); /* aussi une correction encore affichée */ Voice.flush(); ui.quizOn = false; ui.abort = false; Cine.set("menu"); screenMenu(); };
      await say(pick(["Dix questions. Pas une de plus. Voyons ce que vaut votre culture.", "Bienvenue dans mon quiz. Dix questions, et je compte les points."]), "mc");
      for (var n = 0; n < QZ_N && !stop; n++) {
        var qn = $("#qn"); if (!qn) return; qn.textContent = n + 1;
        var Q = quizPick(petit ? 1 : st.n), ord = Q.o.map(function (x, i) { return i; }).sort(function () { return Math.random() - 0.5; });
        var i = await ask((n === QZ_N - 1 ? "Dernière question. " : "Question " + (n + 1) + ". ") + Q.q, ord.map(function (x) { return Q.o[x]; }), { who: "mc", name: "Hadès", def: -1, flat: true, good: ord.indexOf(0), x: Q.x, syn: Q.s && ord.map(function (x) { return Q.s[x]; }) });
        if (stop || i === -2 || !$("#qs")) return;
        var good = i >= 0 && ord[i] === 0; if (good) sc++; if (typeof errNote === "function") errNote(Q, good);
        $("#qs").textContent = sc; $("#qmsg").textContent = good ? "✔ Bonne réponse !" : i < 0 ? "⏱ Temps écoulé." : "✘ Raté.";
        await sleep(300);
      }
      if (stop) return; ui.quizOn = false;
      var old = best[k], rec = old == null || sc > old; if (rec) { best[k] = sc; LS.set("nexus_quiz_best", best); }
      if (sc >= 7) { Aud.play("win"); confetti(); } Prof.addXp(sc * 5); Prof.save();
      show('<h2 class="center">❓ Quiz seul — résultat</h2><div class="panel center"><div class="big">' + sc + " / " + QZ_N + '</div><p class="gold">' + (rec ? "Nouveau record à ce niveau !" : "Record à ce niveau : " + old + " / " + QZ_N) + '</p><p class="mut">+' + sc * 5 + ' XP</p></div><div class="center" style="margin-top:10px"><button class="ghost" id="qmenu">Menu</button> <button id="qagain" class="big" style="padding:10px 30px">Rejouer</button></div>');
      $("#qmenu").onclick = function () { Voice.flush(); Cine.set("menu"); screenMenu(); }; $("#qagain").onclick = function () { Voice.flush(); r(); };
      say(sc === QZ_N ? "Dix sur dix. Sans faute. Même moi, je suis impressionné… un peu." : sc >= 7 ? "Score : " + sc + " sur dix. Pas mal du tout. Je vous tiens à l'œil." : sc >= 4 || st.n <= 2 || isPetit() ? "Score : " + sc + " sur dix. Peut mieux faire. Revenez me défier." : /* enfants : pas de « Néant » */ "Score : " + sc + " sur dix. Ahahah ! Le Néant vous attend pour réviser.", "mc");
    }
    r();
  }

  /* ================= 🧮 CALCUL MENTAL (ajout) =================
     10 exercices fabriqués par generateurs.js (window.NX_GEN) : niveau 1 à 8, thème au choix, réponse en choix multiple ou en saisie libre
     (pavé numérique tactile ; virgule ou point, fractions équivalentes acceptées). « 💡 Indice » : trois indices progressifs.
     Erreur : on explique pourquoi la réponse est fausse, puis la méthode. Meilleur score par niveau (nexus_calc_best) ;
     réussite par type (nexus_calc_stats) : les types ratés reviennent plus souvent.
     Voix : l'énoncé est lu par Denise seulement si tous ses morceaux sont enregistrés ; sinon il s'affiche sans voix (jamais de voix robot). */
  var CM_N = 10;
  function cmDicible(t) { try { return !!(PACK && splitText(t).every(function (p) { return plan(p); })); } catch (e) { return false; } }
  function cmDire(t) { return cmDicible(t) ? say(t, "mc") : Promise.resolve(); }
  function screenCalc() {
    var GEN = window.NX_GEN; if (!GEN) { toast("Calcul mental indisponible : rechargez la page."); return; }
    Aud.init(); ui.abort = false; Voice.flush();
    var st = LS.get("nexus_calc_cfg", null); if (!st || typeof st !== "object") st = {};
    if (!(st.n >= 1 && st.n <= 8)) st.n = quizNivChoisi(); if (!st.th) st.th = "tout"; if (st.mode !== "libre") st.mode = "qcm";
    var petit = isPetit();
    function niv() { return petit ? 1 : st.n; }
    function r() {
      var n = niv(), ths = GEN.themesDuNiveau(n), best = LS.get("nexus_calc_best", {}), b = best["n" + n];
      if (st.th !== "tout" && !ths.some(function (t) { return t.id === st.th; })) st.th = "tout";
      show('<h2 class="center">🧮 Calcul mental</h2><div class="panel center"><p class="mut" style="margin:2px 0 8px">' + CM_N + ' exercices de calcul, toujours nouveaux. Des indices si besoin, et chaque erreur expliquée.</p>' +
        '<h3>Niveau</h3>' + (petit ? '<p class="mut">Mode petit enfant : niveau 1 (Enfant).</p>' : quizNivHtml(st.n)) +
        '<h3>Thème</h3><div class="row" style="justify-content:center;flex-wrap:wrap;gap:5px">' + [{ id: "tout", nom: "Tout" }].concat(ths).map(function (t) { return '<button class="sm' + (st.th === t.id ? "" : " ghost") + '" data-cth="' + t.id + '">' + esc(t.nom) + "</button>"; }).join("") + "</div>" +
        '<h3>Réponse</h3><div class="row" style="justify-content:center"><button class="sm' + (st.mode === "qcm" ? "" : " ghost") + '" data-cmo="qcm">Choix multiple</button><button class="sm' + (st.mode === "libre" ? "" : " ghost") + '" data-cmo="libre">Saisie libre</button></div>' +
        '<p class="gold" style="margin:10px 0 2px">' + (b != null ? "Meilleur score à ce niveau : " + b + " / " + CM_N : "Aucun score à ce niveau pour l'instant.") + '</p></div><div class="center" style="margin-top:10px"><button class="ghost" id="back">Retour</button> <button id="cgo" class="big" style="padding:10px 34px">Commencer</button></div>');
      document.querySelectorAll("[data-qn]").forEach(function (e) { e.onclick = function () { st.n = +e.dataset.qn; LS.set("nexus_calc_cfg", st); r(); }; });
      document.querySelectorAll("[data-cth]").forEach(function (e) { e.onclick = function () { st.th = e.dataset.cth; LS.set("nexus_calc_cfg", st); r(); }; });
      document.querySelectorAll("[data-cmo]").forEach(function (e) { e.onclick = function () { st.mode = e.dataset.cmo; LS.set("nexus_calc_cfg", st); r(); }; });
      $("#back").onclick = function () { Cine.set("menu"); screenMenu(); }; $("#cgo").onclick = function () { LS.set("nexus_calc_cfg", st); run(); };
    }
    /* Pose un exercice ; se résout en { ok } après « Suivant », ou { stop: true } après « Arrêter ». */
    function poser(ex, k, sc) {
      return new Promise(function (fini) {
        var u = ex.unite ? " " + ex.unite : "", nInd = 0, fait = false, saisie = "", libre = st.mode === "libre";
        var ord = [0, 1, 2].sort(function () { return Math.random() - 0.5; });
        var pave = ["7", "8", "9", "⌫", "4", "5", "6", ",", "1", "2", "3", "/", "−", "0", ex.kind === "heure" ? "h" : "", "OK"];
        show('<h2 class="center">🧮 Calcul mental</h2><div class="panel center"><div class="row" style="justify-content:center"><span class="pill">Exercice <b class="gold">' + (k + 1) + "</b> / " + CM_N + '</span><span class="pill">Score <b class="gold" id="cs">' + sc + '</b></span><span class="pill">' + esc(QNIV[ex.n] || "") + "</span></div>" +
          '<p class="mut" style="margin:6px 0 0;font-size:.78rem">' + esc(ex.nomType) + "</p>" +
          '<div style="font-size:1.3rem;margin:10px 4px;line-height:1.4;color:#fff">' + esc(ex.qChiffres) + "</div>" +
          '<div id="cind" style="text-align:left;max-width:560px;margin:0 auto"></div>' +
          (libre ? '<div id="cin" class="pill" style="font-size:1.4rem;min-width:150px;min-height:42px;justify-content:center;margin:6px auto">&nbsp;</div>' +
            '<div id="cpave" style="display:grid;grid-template-columns:repeat(4,1fr);gap:6px;max-width:300px;margin:6px auto">' + pave.map(function (t) { return t ? '<button class="' + (t === "OK" ? "" : "ghost") + '" data-ck="' + t + '" style="padding:11px 0;font-size:1.15rem">' + (t === "OK" ? "✔" : t) + "</button>" : "<span></span>"; }).join("") + "</div>"
            : '<div id="cqcm" style="display:grid;gap:7px;max-width:420px;margin:8px auto">' + ord.map(function (i) { return '<button class="ghost" data-co="' + i + '" style="padding:11px;font-size:1.15rem">' + esc(ex.o[i] + u) + "</button>"; }).join("") + "</div>") +
          '<div id="cfb" style="max-width:560px;margin:6px auto 0;text-align:left"></div></div>' +
          '<div class="center" style="margin-top:10px"><button class="ghost" id="cstop">Arrêter</button> <button class="ghost" id="cindb">💡 Indice</button> <button id="cnext" style="display:none;padding:10px 30px">' + (k === CM_N - 1 ? "Résultat" : "Suivant") + "</button></div>");
        cmDire(ex.q);
        function finir(res) { document.removeEventListener("keydown", clavier); Voice.flush(); fini(res); }
        $("#cstop").onclick = function () { finir({ stop: true }); Cine.set("menu"); screenMenu(); };
        $("#cindb").onclick = function () {
          if (nInd >= ex.indices.length) return; var d = document.createElement("p"); d.className = "mut"; d.style.margin = "3px 0"; d.textContent = "💡 " + ex.indices[nInd++]; $("#cind").appendChild(d);
          if (nInd >= ex.indices.length) $("#cindb").disabled = true; Aud.play("tick");
        };
        $("#cnext").onclick = function () { finir({ ok: fait === "ok" }); };
        function corriger(ok, pourquoi, choix) {
          fait = ok ? "ok" : "ko"; $("#cindb").disabled = true; $("#cnext").style.display = "";
          document.querySelectorAll("#cqcm button, #cpave button").forEach(function (b) { b.disabled = true; });
          if (choix != null) { var bb = document.querySelector('[data-co="' + choix + '"]'), bg = document.querySelector('[data-co="0"]'); if (bg) bg.style.borderColor = "#3c3"; if (bb && !ok) bb.style.borderColor = "#e33"; }
          if (ok) { $("#cs").textContent = sc + 1; Aud.play("ok"); cmDire("Bonne réponse !"); }
          else { Aud.play("bad"); cmDire("Ce n'est pas ça."); }
          $("#cfb").innerHTML = (ok ? '<p class="gold" style="margin:4px 0">✔ Bonne réponse : ' + esc(ex.reponse + u) + "</p>" : '<p style="margin:4px 0;color:#ff8a8a">✘ ' + esc(pourquoi || "Ce n'est pas le bon résultat.") + '</p><p class="gold" style="margin:4px 0">La bonne réponse : ' + esc(ex.reponse + u) + "</p>") +
            '<p class="mut" style="margin:4px 0;font-size:.9rem"><b>Méthode :</b> ' + esc(ex.methode) + "</p>";
          var nx = $("#cnext"); if (nx && nx.scrollIntoView) try { nx.scrollIntoView({ block: "nearest" }); } catch (e) {}
        }
        function valider() {
          if (fait || !saisie.trim()) return; var v = GEN.verifier(ex, saisie);
          if (!v.ok && !v.equiv && GEN.lire(ex, saisie) == null && ex.accepte.indexOf(saisie.trim()) < 0) { $("#cfb").innerHTML = '<p class="mut">' + esc(v.pourquoi) + "</p>"; return; }
          corriger(v.ok, v.pourquoi);
        }
        function touche(t) {
          if (fait) return; if (t === "OK") return valider(); if (t === "⌫") saisie = saisie.slice(0, -1); else if (saisie.length < 14) saisie += t === "−" ? "-" : t;
          $("#cin").innerHTML = saisie ? esc(saisie.replace(/-/g, "−")) : "&nbsp;";
        }
        function clavier(e) { if (!libre || fait) return; var k2 = e.key; if (/^[0-9]$/.test(k2) || k2 === "," || k2 === "." || k2 === "/" || k2 === "h" || k2 === ":") touche(k2 === "." ? "," : k2 === ":" ? "h" : k2); else if (k2 === "-") touche("−"); else if (k2 === "Backspace") touche("⌫"); else if (k2 === "Enter") touche("OK"); else return; e.preventDefault(); }
        if (libre) { document.addEventListener("keydown", clavier); document.querySelectorAll("[data-ck]").forEach(function (b) { b.onclick = function () { touche(b.dataset.ck); }; }); }
        else document.querySelectorAll("[data-co]").forEach(function (b) { b.onclick = function () { if (fait) return; var i = +b.dataset.co, v = GEN.verifier(ex, ex.o[i]); corriger(i === 0, i === 0 ? "" : v.pourquoi, i); }; });
      });
    }
    async function run() {
      var n = niv(), sc = 0, vus = {}, stats = LS.get("nexus_calc_stats", {}), rates = {}; if (!stats || typeof stats !== "object") stats = {};
      ui.abort = false; Cine.set("menu"); /* décor calme : le personnage ne cache pas la correction sur téléphone */
      var tires = {};
      /* Poids d'un type : 1 s'il est toujours réussi, jusqu'à 4 s'il est souvent raté (lissé) ; déjà tiré deux fois dans la série : poids réduit, pour varier. */
      function poids() { var p = {}; GEN.typesDispo(n, st.th).forEach(function (id) { var s = stats[id] || [0, 0]; p[id] = (1 + 3 * (s[1] - s[0] + 0.5) / (s[1] + 2)) * ((tires[id] || 0) >= 2 ? 0.25 : 1); }); return p; }
      for (var k = 0; k < CM_N; k++) {
        var ex; try { ex = GEN.tirer(n, undefined, { theme: st.th, poids: poids(), eviter: vus }); } catch (e) { toast("Exercice indisponible"); continue; }
        vus[ex.q] = 1; tires[ex.type] = (tires[ex.type] || 0) + 1;
        var res = await poser(ex, k, sc); if (res.stop) return;
        if (res.ok) sc++; else rates[ex.nomType] = 1;
        var s = stats[ex.type] || [0, 0]; s[1]++; if (res.ok) s[0]++; stats[ex.type] = s; LS.set("nexus_calc_stats", stats);
      }
      var best = LS.get("nexus_calc_best", {}), key = "n" + n, old = best[key], rec = old == null || sc > old; if (rec) { best[key] = sc; LS.set("nexus_calc_best", best); }
      if (sc >= 7) { Aud.play("win"); confetti(); } Prof.addXp(sc * 5); Prof.save();
      var aRevoir = Object.keys(rates);
      show('<h2 class="center">🧮 Calcul mental — résultat</h2><div class="panel center"><div class="big">' + sc + " / " + CM_N + '</div><p class="gold">' + (rec ? "Nouveau record à ce niveau !" : "Record à ce niveau : " + old + " / " + CM_N) + '</p><p class="mut">+' + sc * 5 + " XP</p>" +
        (aRevoir.length ? '<p class="mut" style="font-size:.85rem">À retravailler : ' + esc(aRevoir.join(", ")) + ". Ces exercices reviendront plus souvent.</p>" : "") +
        '</div><div class="center" style="margin-top:10px"><button class="ghost" id="cmenu">Menu</button> <button id="cagain" class="big" style="padding:10px 30px">Rejouer</button></div>');
      $("#cmenu").onclick = function () { Voice.flush(); Cine.set("menu"); screenMenu(); }; $("#cagain").onclick = function () { Voice.flush(); r(); };
    }
    r();
  }

  /* ================= PARTIE ================= */
  function humansOf(v) { return v.players.filter(function (p) { return p.human; }); }
  function newGame(o) { ui.abort = false; preVid(NEANT[0]); preVid(SABLIER[((sablier.n || 0) + 1) % 2][0]); G = NX.createGame(o); var v = G.view(); meta = { name: o.name || (o.names && o.names[0]) || "Joueur", mode: o.mode, multi: humansOf(v).length > 1, evt: { found1: false, kept: false, found: 0 } }; LS.set("nexus_save", null); runGame(true); }
  /* Mots personnels (hors dictionnaire de base) : leur vecteur est gardé dans la sauvegarde, sinon après un rechargement
     le secret perso n'aurait plus de proximité (0 %) ni d'affichage (« undefined »). */
  var CUSTV = {}; (function () { var av = NX.addVec; NX.addVec = function (d, b) { var k = av(d, b); CUSTV[k] = [d, b]; return k; }; })();
  function resumeGame(save) { try { ui.abort = false; if (save.cv) Object.keys(save.cv).forEach(function (k) { var x = save.cv[k]; if (x && !NX.hasVec(k)) NX.addVec(x[0], x[1]); }); ui.petitAuto = !!save.petit; applyA11y(); G = NX.createGame(null, save.snap); G.rearm(); var v = G.view(); meta = { name: save.name, mode: save.mode, multi: humansOf(v).length > 1, evt: { found1: false, kept: false, found: 0 } }; runGame(false); } catch (e) { LS.set("nexus_save", null); alert("Sauvegarde illisible."); screenMenu(); } }
  function autosave() { var v = G.view(), snap = G.snapshot(), cv = {};
    try { var S0 = JSON.parse(snap); S0.players.forEach(function (p) { (p.used || []).concat(p.secret ? [p.secret] : []).forEach(function (k) { if (CUSTV[k]) cv[k] = CUSTV[k]; }); }); (S0.hints || []).forEach(function (h) { if (CUSTV[h.k]) cv[h.k] = CUSTV[h.k]; }); } catch (e) {}
    LS.set("nexus_save", { snap: snap, cv: cv, petit: !!ui.petitAuto, name: meta.name, mode: meta.mode, round: v.round, turn: v.turn + 1 }); }
  var HC = ["#c8102e", "#ff4d5e", "#e0584f", "#3fbf8f", "#ff2054", "#ff8fb1", "#ffb347", "#7bd88f"];
  function avatarHtml(p) { var pr = p.prof ? NX.PROFILES[p.prof] : { emoji: p.name[0].toUpperCase(), color: (meta && meta.multi) ? HC[p.id % 8] : "#c8102e" }; return '<div class="av" style="background:radial-gradient(circle at 30% 25%,' + pr.color + 'ff,' + pr.color + '55)">' + esc(pr.emoji) + "</div>"; }
  /* Passage de tablette : écran opaque entre deux joueurs humains. */
  async function handover(p, what) {
    if (!meta.multi) return;
    Voice.skip(); var o = document.createElement("div"); o.id = "hand";
    o.innerHTML = '<div class="hcard">' + avatarHtml(p) + '<div class="mut">Passez la tablette à</div><div class="hn2">' + esc(p.name) + "</div><p>" + esc(what) + '</p><button id="hok" class="big" style="padding:10px 30px">Je suis ' + esc(p.name) + "</button></div>";
    document.body.appendChild(o); Aud.play("env"); say(p.name + ", c'est votre tour. Les autres, ne regardez pas l'écran.", "mc");
    await new Promise(function (res) { document.getElementById("hok").onclick = res; }); Voice.skip(); o.remove();
  }
  function showSecret(pid) {
    var sec = G.revealSecretToGiver(pid), pv = $("#priv"); if (!sec) return;
    if (!meta.multi) { pv.innerHTML = 'Votre mot secret : <span class="secret">' + esc(sec) + '</span> <span class="mut">Atteignez 95 % sans rendre votre mot évident.</span>'; return; }
    pv.innerHTML = 'Votre secret : <span class="secret" id="sv">••••••</span> <button class="ghost sm" id="sbtn">Voir 3 s</button>';
    $("#sbtn").onclick = function () { $("#sv").textContent = sec; setTimeout(function () { var e = $("#sv"); if (e) e.textContent = "••••••"; }, 3000); };
  }
  var prevScores = {};
  function buildRoom() {
    show('<div id="room"><div id="hud" class="panel"><span title="Manche"><i class="lb">Manche </i><b id="hR"></b></span><span title="Tour"><i class="lb">Tour </i><b id="hT"></b></span><span title="Phase"><i class="lb">Phase </i><b id="hP"></b></span><span title="Indices"><i class="lb">Indices </i><b id="hH"></b></span><div class="bar"><i id="hB" style="width:0"></i></div><div id="timer">—</div><button class="ghost sm" id="hRank">Classement</button><button class="ghost sm" id="hQuit">Menu</button></div>' +
      '<div id="players"></div><div id="priv">—</div><div id="mid"><div id="board"><div class="col" id="c1"></div><div class="col" id="c2"></div><div class="col" id="c3"></div></div><div id="side" class="panel"><h3>Journal</h3><div class="log" id="log"></div></div><div id="reveal"></div></div>' +
      '<div id="inputBar"><div class="row"><input id="inp" type="text" autocomplete="off" autocorrect="off" autocapitalize="none" spellcheck="false" placeholder="" disabled><button id="send" disabled>Valider</button><button id="mic" class="ghost" disabled>Micro</button><button id="jok" class="jkbtn" style="display:none">🃏 Joker</button></div><div class="msg" id="msg"></div><div class="chips" id="chips"></div></div></div>');
    document.body.classList.add("inroom"); fitScreen(); prevScores = {};
    ["btnRep", "btnFs", "btnMus", "btnSet"].forEach(function (id) { var src = $("#" + id), b = src.cloneNode(true); /* Réécouter aussi en partie (la barre du haut est masquée dans la salle) */ b.style.display = src.style.display; b.id = "h" + id; b.className = "ghost sm ic"; b.onclick = src.onclick; $("#hud").appendChild(b); });
    $("#hRank").onclick = showRanking; $("#hQuit").onclick = function () { if (confirm("Retourner au menu ? La partie est sauvegardée au début de chaque tour.")) toMenu(); };
    $("#inp").onkeydown = function (e) { if (e.key === "Enter") submitInput(); }; $("#send").onclick = submitInput; $("#mic").onclick = dictate;
    if (!cfg.mic || !sttOk()) $("#mic").style.display = "none";
  }
  function logLine(t) { var l = $("#log"); if (!l) return; var d = document.createElement("div"); d.textContent = t; l.appendChild(d); l.scrollTop = l.scrollHeight; }
  function setMsg(t, err) { var m = $("#msg"); if (m) { m.textContent = t || ""; m.className = "msg" + (err ? " err" : ""); } }
  function setChips(list) { var c = $("#chips"); if (!c) return; c.innerHTML = (list || []).map(function (w) { return "<span>" + esc(w) + "</span>"; }).join(""); c.querySelectorAll("span").forEach(function (e) { e.onclick = function () { $("#inp").value = e.textContent; c.innerHTML = ""; submitInput(); }; }); }
  function renderPlayers(v) {
    var top = v.ranking[0] && v.ranking[0].score > 0 ? v.ranking[0].score : -1;
    $("#players").innerHTML = v.players.map(function (p) {
      var st = v.state === "guess" && p.id !== v.giverId ? (p.locked ? "a répondu ✔" : "réfléchit…") : (p.id === v.giverId ? "donneur" : (p.prof ? NX.PROFILES[p.prof].style : (meta.multi ? "humain" : "vous")));
      var act = "";
      if (v.state === "hints" && p.id === v.giverId) { act = p.human ? "me" : "ai"; st = p.human ? "À TOI !" : "joue…"; }
      else if (v.state === "guess" && p.human && p.id !== v.giverId && !p.locked) { act = "me"; st = "À TOI !"; }
      return '<div class="pl ' + (p.id === v.giverId ? "giver " : "") + (act ? "turn-" + act + " " : "") + (p.score === top ? "lead" : "") + '" data-id="' + p.id + '" data-prof="' + (p.prof || "") + '">' + avatarHtml(p) + (p.joker ? '<i class="jkb" title="Joker acheté">🃏</i>' : "") + '<div class="nm">' + esc(p.name) + '</div><div class="sc">' + p.score + "</div><small>" + esc(st) + "</small></div>";
    }).join("");
    v.players.forEach(function (p) { var old = prevScores[p.id]; if (old !== undefined && p.score < old) floatText(document.querySelector('.pl[data-id="' + p.id + '"]'), "−" + (old - p.score)); if (old !== undefined && p.score > old) { var el = document.querySelector('.pl[data-id="' + p.id + '"]'); floatText(el, "+" + (p.score - old)); if (el) { var r = el.getBoundingClientRect(); sparks(r.left + r.width / 2, r.top + 20, 10); } } prevScores[p.id] = p.score; });
  }
  var shownHints = 0;
  function renderBoard(v) {
    var cols = [[], [], []]; v.hints.forEach(function (h) { cols[h.phase - 1].push(h); });
    for (var i = 0; i < 3; i++) {
      var c = $("#c" + (i + 1)); c.className = "col" + (v.phase === i + 1 && (v.state === "hints" || v.state === "guess") ? " cur" : "");
      c.innerHTML = "<h3>Phase " + (i + 1) + "</h3>" + cols[i].map(function (h) { return '<div class="hint ' + (h.s >= 95 ? "hit" : h.s >= 80 ? "hot" : "") + (h.auto ? " auto" : "") + '"><div class="w"><span>' + esc(h.w) + (h.auto ? " <small>(auto)</small>" : "") + "</span><em>" + fmt(h.s) + '</em></div><div class="g"><i style="width:' + h.s + '%"></i></div></div>'; }).join("");
      c.scrollTop = c.scrollHeight;
    }
    if (v.hints.length > shownHints) { var last = v.hints[v.hints.length - 1]; if (last.s >= 95) { flash(); vib([60, 40, 90]); var b = document.querySelector(".hint.hit:last-child"); if (b) { var r = b.getBoundingClientRect(); sparks(r.left + r.width / 2, r.top + 10, 22); } } }
    shownHints = v.hints.length;
  }
  function renderHud(v) {
    $("#hR").textContent = v.round + "/" + (v.rounds || NX.ROUNDS); renderTeams(v); $("#hT").textContent = Math.min(v.turn + 1, v.turns) + "/" + v.turns; $("#hP").textContent = v.phase + "/" + v.maxPhases;
    $("#hH").textContent = v.hints.filter(function (h) { return h.phase === v.phase; }).length + "/" + v.maxHints;
  }
  /* Mode Équipes : bandeau des scores partagés sous le HUD. */
  var TEAMC = ["#4a90f5", "#ff8fb1", "#3fbf8f", "#ffb347", "#b79cf2"];
  function renderTeams(v) {
    var hud = $("#hud"); if (!hud || !v.teams) return; var tb = $("#teamBar");
    if (!tb) { tb = document.createElement("div"); tb.id = "teamBar"; hud.parentNode.insertBefore(tb, hud.nextSibling); }
    tb.innerHTML = v.teams.slice().sort(function (a, b) { return a.team - b.team; }).map(function (t) { return '<span class="tm' + (t.rank === 1 && t.score > 0 ? " lead" : "") + '" style="--tc:' + TEAMC[t.team % TEAMC.length] + '" title="' + esc(t.members.join(", ")) + '"><b>' + esc(t.name) + "</b> " + t.score + "</span>"; }).join("");
  }
  function teamTable(v) {
    if (!v.teams) return "";
    return '<h3 class="center" style="margin:4px 0">Classement par équipe</h3><table><tr><th>Rang</th><th>Équipe</th><th>Points</th><th>Membres</th></tr>' + v.teams.map(function (t) { return '<tr class="' + (t.rank === 1 ? "rk1" : "") + '"><td>' + t.rank + "</td><td>" + esc(t.name) + "</td><td>" + t.score + '</td><td class="mut" style="font-size:.8rem">' + esc(t.members.join(", ")) + "</td></tr>"; }).join("") + "</table>";
  }
  function teamSpeech(v) {
    if (!v.teams || !v.teams.length) return ""; var top = v.teams.filter(function (t) { return t.rank === 1; });
    return top.length > 1 ? "Égalité entre les équipes " + joinNames(top.map(function (t) { return t.name; })) + ", avec " + pts(top[0].score) + "." : "L'équipe " + top[0].name + " est en tête, avec " + pts(top[0].score) + ".";
  }
  function refresh() { var v = G.view(); renderHud(v); renderPlayers(v); renderBoard(v); return v; }
  function setInput(on, ph) { var i = $("#inp"); if (!i) return; i.disabled = !on; $("#send").disabled = !on; var m = $("#mic"); if (m) m.disabled = !on; i.placeholder = ph || ""; i.value = ""; if (!on) { $("#chips").innerHTML = ""; } else if (!FAST) i.focus(); }
  function submitInput() { var v = $("#inp").value.trim(); if (!v || !ui.pending) return; var p = ui.pending; ui.pending = null; p({ type: "submit", value: v }); }
  function nextEvent() { if (ui.expired) { ui.expired = false; return Promise.resolve({ type: "timeout" }); } return new Promise(function (r) { ui.pending = r; }); }
  function secsText(c) { return c >= 60 ? "Il vous reste " + (c / 60) + (c === 60 ? " minute." : " minutes.") : c === 5 ? "Il vous reste cinq secondes." : "Il vous reste " + c + " secondes."; }
  function cueSay(t) { say(t, "mc", { fast: true }); }
  function startTimer(deadline, onExpire) {
    clearTicker(); var t = $("#timer"), total = G.timersConfig(), st = G.view().state, said = {}, init = (deadline - Date.now()) / 1000;
    function tick() {
      if (ui.abort) return clearTicker(); var left = deadline - Date.now(), secs = Math.ceil(left / 1000); t.textContent = mmss(left); t.className = left < 15000 ? "low" : ""; document.body.classList.toggle("urgent", left < 10000 && left > 0);
      $("#hB").style.width = Math.max(0, Math.min(100, left / ((st === "guess" ? total.guess : total.hints) * 10))) + "%";
      if (secs <= 15 && !said.t) { said.t = 1; Cine.set("tense"); }
      [300, 120, 60, 30, 10, 5].forEach(function (c) { if (secs <= c && !said[c] && init > c + 3) { said[c] = 1; cueSay(secsText(c)); if (c <= 30) Aud.play("tick"); } });
      if (left < 6000 && left > 0) Aud.play("tick");
      if (left <= 0) { clearTicker(); document.body.classList.remove("urgent"); cueSay("Votre temps est écoulé."); Aud.play("bad"); vib(200); onExpire(); }
    }
    ui.expired = false; tick(); ui.ticker = setInterval(tick, 500);
  }
  function stopTimer() { clearTicker(); document.body.classList.remove("urgent"); var t = $("#timer"); if (t) { t.textContent = "—"; t.className = ""; } var b = $("#hB"); if (b) b.style.width = "0"; }
  function expirer() { ui.expired = true; if (ui.pending) { ui.expired = false; var p = ui.pending; ui.pending = null; p({ type: "timeout" }); } }

  /* ---- Démonstration animée des règles (ajout) : pendant que Hadès explique, un exemple de partie se joue sur le plateau.
     Les pourcentages de l'exemple sont inventés pour illustrer ; le bouton « Passer les règles » lance la partie tout de suite. ---- */
  var Demo = {
    el: null, passe: false,
    dur: [8000, 10000, 13000, 9000, 8000, 8000],
    ouvrir: function (surPasser) {
      this.fermer(); this.passe = false; var b = $("#mid"); if (!b) return;
      var d = document.createElement("div"); d.className = "dm"; d.innerHTML = '<span class="dmtag">EXEMPLE DE PARTIE</span><button class="ghost sm dmskip" id="dmSkip">Passer les règles ›</button><div class="dmsc" id="dmSc"></div>';
      b.style.position = "relative"; b.appendChild(d); this.el = d; var self = this;
      $("#dmSkip").onclick = function () { self.passe = true; Aud.play("tick"); if (surPasser) surPasser(); };
    },
    fermer: function () { if (this.el && this.el.parentNode) this.el.parentNode.removeChild(this.el); this.el = null; },
    /* a(t) : élément qui apparaît après t secondes */
    scene: function (i) {
      var c = $("#dmSc"); if (!c) return;
      function a(t, h, cls) { return '<div class="dmap ' + (cls || "") + '" style="animation-delay:' + t + 's">' + h + "</div>"; }
      function carte(t, h, cls) { return '<span class="dmap dmcrd ' + (cls || "") + '" style="animation-delay:' + t + 's">' + h + "</span>"; }
      function barre(t, mot, p, or) { return a(t, '<div class="dmrow"><b class="dmmot">' + mot + '</b><div class="dmbar"><i class="' + (or ? "or" : "") + '" style="width:' + p + '%;animation-delay:' + (t + 0.3) + 's"></i></div><b class="dmpc">' + p + " %</b></div>"); }
      var S = [
        '<h4>1. L\'enveloppe</h4>' + a(0.3, '<div class="dmbig">✉️</div>') + '<div>' + ["Plage", "Volcan", "Piano", "Forêt", "Lune"].map(function (w, k) { return carte(1.2 + k * 0.5, w, k === 0 ? "dmsel" : ""); }).join("") + "</div>" +
          a(4.5, '<p>Athéna choisit en secret : <span class="dmcrd dmsel">🔒 PLAGE</span></p>') + a(6, '<p class="mut">Personne d\'autre ne voit son mot.</p>'),
        '<h4>2. Les indices</h4>' + a(0.3, "<p>Athéna donne des mots proches de PLAGE.<br>Le jeu affiche leur proximité :</p>") + barre(1.5, "Sable", 72) + barre(3.5, "Soleil", 54) + barre(5.5, "Château", 31) +
          a(8, '<p class="mut">Plus le pourcentage est haut, plus l\'indice est proche du mot secret.</p>'),
        '<h4>3. Le seuil de 95 %</h4>' + barre(0.5, "Vacances", 95, true) + a(2.2, '<p class="gold">✔ Seuil atteint : la phase d\'indices s\'arrête.</p>') + a(4, "<p>Les autres répondent en secret…</p>") +
          '<div>' + carte(6, "Orion : <b>PLAGE</b> ✔", "dmok") + carte(7.2, "Nova : <b>OCÉAN</b> ✘", "dmko") + carte(8.4, "Atlas : <b>PLAGE</b> ✔", "dmok") + "</div>" + a(10, '<p class="mut">Les réponses sont révélées en même temps.</p>'),
        '<h4>4. Les points</h4>' + '<div>' + carte(0.5, "Orion <b class='gold'>+1</b>", "dmok") + carte(1.2, "Atlas <b class='gold'>+1</b>", "dmok") + "</div>" +
          a(2.5, "<p>Si personne ne trouve, Athéna marque <b>1</b>, puis <b>2</b>, puis <b>3</b> points.</p>") + '<div>' + carte(5, "Manche 2 : points <b class='gold'>× 2</b>") + carte(6, "Manche 3 : points <b class='gold'>× 3</b>") + "</div>",
        '<h4>5. Le joker</h4>' + a(0.4, '<div class="dmbig">🃏</div>') + a(1.5, "<p>Vous êtes bloqué ? Achetez un joker : <b class='gold'>−2 points</b>.</p>") + barre(3.5, "Serviette", 97, true) + a(5.5, '<p class="mut">Un indice très proche, rien que pour vous.</p>'),
        '<h4>6. L\'art du jeu</h4>' + barre(0.5, "Coquillage", 95, true) + a(2.2, "<p>Assez proche pour être validé…</p>") + a(3.6, "<p>…mais assez ambigu pour que personne ne trouve.</p>") + a(5.2, '<p><span class="dmcrd dmsel">Athéna garde son secret : <b class="gold">+1</b></span></p>')
      ];
      c.innerHTML = '<div class="dmet">' + S.map(function (x, k) { return '<i class="' + (k <= i ? "on" : "") + '"></i>'; }).join("") + "</div>" + S[i];
    },
    /* attend au moins le temps de l'animation, ou la fin si l'on passe */
    attendre: async function (ms) { var f = Date.now() + ms; while (Date.now() < f && !this.passe && !ui.abort) await sleep(200); }
  };
  /* Mots de l'enveloppe : on réduit la taille jusqu'à ce que le mot entier tienne, centré, avec une marge de chaque côté (téléphone, tablette, PC). */
  function ajusterEnv() {
    document.querySelectorAll(".envl .envt").forEach(function (t) {
      var c = t.parentNode, place = c.clientWidth - 16, mot = t.dataset.t || (t.dataset.t = t.textContent), f = 17; if (place <= 0) return;
      function reduire(min) { f = 17; t.style.fontSize = f + "px"; while (t.offsetWidth > place && f > min) { f -= 0.5; t.style.fontSize = f + "px"; } }
      t.textContent = mot; t.style.lineHeight = ""; reduire(10.5);
      if (t.offsetWidth > place) { /* mot très long : coupé au milieu avec un tiret, sur deux lignes, sans rien cacher */
        var m = Math.ceil(mot.length / 2); t.innerHTML = esc(mot.slice(0, m)) + "-<br>" + esc(mot.slice(m)); t.style.lineHeight = "1.15"; reduire(7);
      }
    });
  }
  window.addEventListener("resize", function () { setTimeout(ajusterEnv, 150); });
  async function runGame(intro) {
    var myG = G; skipNames(); ui.prevSc = {}; G.view().players.forEach(function (p) { ui.prevSc[p.id] = p.score; });
    buildRoom(); shownHints = 0; Cine.set("think");
    try {
      if (!intro) { if (!isPetit()) preVid(NEANT[0]); Cine.set(isPetit() ? "menu" : "apoc"); await playVid(NEANT, NEANT_TXT); HM = "calm"; if (ui.abort) return; } /* reprise d'une partie : l'animation du Néant ouvre aussi la séance */
      if (intro) { Cine.set(isPetit() ? "menu" : "apoc"); if (!meta.multi || true) { await playVid(NEANT, NEANT_TXT); HM = "calm"; if (ui.abort) return; } var v0 = G.view(), hs = humansOf(v0).map(function (p) { return p.name; }), hn = hs.length > 1 ? hs.slice(0, -1).join(", ") + " et " + hs[hs.length - 1] : hs[0]; await say(MC.welcome(hn)); if (ui.abort) return; await say(MC.presentN(v0)); if (ui.abort) return; if (v0.rounds && v0.rounds !== 3) await say(v0.rounds === 1 ? "Cette partie se joue en une seule manche." : "Cette partie se joue en deux manches."); if (v0.teams) await say("Partie en équipes : " + joinNames(v0.teams.map(function (t) { return t.name; })) + ". Les points de chaque joueur comptent pour son équipe."); if (v0.oral) await say("Table à voix haute : vous répondrez à l'oral, et le donneur indiquera qui a trouvé."); if (ui.abort) return; await say(isPetit() ? "NEXUS, le jeu du mot caché. Cherchez-le bien, et amusez-vous !" : "NEXUS, le mot caché du Néant. Trouvez-le… ou c'est le Néant qui vous trouvera."); if (v0.level !== "adulte") await say("Niveau " + (v0.level === "enfant" ? "enfant" : "adolescent") + " : les mots sont plus simples, le temps est allongé et les adversaires sont plus indulgents."); else if (meta.multi) await say("Niveau adulte."); if (ui.abort) return;
        var heard = 0; try { heard = +sessionStorage.getItem("nx_rules") || 0; } catch (e) {}
        var mood = await ask((hs.length > 1 ? "Alors, " + hn + ", comment vous sentez-vous " + thisMoment() + " ?" : hn + ", comment vous sentez-vous " + thisMoment() + " ?"), ["En forme !", "Un peu nerveux", "Je découvre le jeu"], { syn: [/(forme|bien|super|top|genial)/, /(nerveu|stress|peur|inquiet)/, /(decouvr|premiere fois|nouveau|connais pas)/] });
        if (ui.abort) return;
        await say(mood === 0 ? pick(["Parfait. J'aime les joueurs déterminés.", "Excellent. Alors ne perdons pas de temps."]) : mood === 1 ? "C'est tout à fait normal. Respirez, prenez votre temps : je vous guiderai à chaque étape." : "Bienvenue parmi nous. Je vais tout vous expliquer, tranquillement.");
        if (mood === 2) heard = 0;
        if (!heard) {
          Demo.ouvrir(function () { Voice.flush(); }); Demo.scene(0);
          await say("Voici les règles. Regardez l'exemple sur le plateau.");
          for (var ri = 0; ri < MC.rules.length && !ui.abort && !Demo.passe; ri++) { Demo.scene(ri); var t0 = Date.now(); await say(MC.rules[ri]); if (Demo.passe) break; await Demo.attendre(Demo.dur[ri] - (Date.now() - t0)); await sleep(500); }
          var passeR = Demo.passe; Demo.fermer();
          try { sessionStorage.setItem("nx_rules", "1"); } catch (e) {}
          if (passeR) { if (!ui.abort) await say("Très bien. Commençons directement."); }
          else if (!ui.abort && await ask("Tout est clair pour vous ?", ["C'est parti !", "Répétez, s'il vous plaît"], { syn: [/(parti|oui|clair|ok|d accord|allez)/, /(repet| non |pas compris|pas clair|pas tout compris|encore)/] }) === 1) { Demo.ouvrir(function () { Voice.flush(); }); await say("Bien sûr. Je reprends l'essentiel."); for (var rj = 1; rj <= 3 && !ui.abort && !Demo.passe; rj++) { Demo.scene(rj); var t1 = Date.now(); await say(MC.rules[rj]); await Demo.attendre(Demo.dur[rj] - (Date.now() - t1)); await sleep(400); } Demo.fermer(); if (!ui.abort) await say("Et surtout : amusez-vous."); }
        } else await say("Petit rappel : trouvez le mot caché grâce aux indices, et défendez le vôtre. Bonne chance.");
        if (ui.abort) return; Cine.set("think"); }
      while (!ui.abort && G === myG) {
        var v = G.view();
        if (v.state === "init") { G.startRound(); continue; }
        if (v.state === "choose") { await stepChoose(); continue; }
        if (v.state === "hints") { await stepHints(); continue; }
        if (v.state === "guess") { await stepGuess(); continue; }
        if (v.state === "turnEnd") { await stepTurnEnd(); continue; }
        if (v.state === "roundEnd") { await stepRoundEnd(); continue; }
        if (v.state === "end") { await stepFinal(); return; }
      }
    } catch (e) { if (!ui.abort && G === myG) { console.error(e); alert("Erreur interne : " + e.message); toMenu(); } }
  }
  async function stepChoose() {
    var v = refresh(), cols = ["#f4c542", "#b79cf2", "#ff4d5e", "#3fbf8f", "#4a90f5"];
    Aud.play("env"); setInput(false); stopTimer(); var rv = $("#reveal");
    var todo = humansOf(v).filter(function (p) { return !p.hasSecret; });
    if (!todo.length) throw new Error("Aucun joueur à servir");
    if (todo.length === humansOf(v).length) { HM = "calm"; if (v.round > 1 && cfg.autoTrack) Cine.nextTrack(); logLine("Manche " + v.round + " : choix des mots secrets."); if (meta.multi || FAST) say(MC.roundStart(v.round)); else { var me1 = v.ranking.filter(function (x) { return x.human; })[0], lead1 = v.round > 1 && me1 && me1.rank === 1; skipNames(); await devilSays(MC.roundStart(v.round) + " " + HAD.roundGo(v.round, lead1), v.round === 1 ? "calm" : lead1 ? "angry" : "happy", 2); HM = "calm"; } }
    for (var k = 0; k < todo.length; k++) {
      var p = todo[k], env = G.myEnvelope(p.id); await handover(p, "Ouvrez votre enveloppe et choisissez votre mot secret.");
      $("#priv").textContent = "Manche " + v.round + " : " + (meta.multi ? p.name + ", ouvrez" : "ouvrez") + " votre enveloppe."; lmPrep(); /* le dictionnaire servira au mot personnel et aux indices */
      rv.className = "on"; rv.innerHTML = '<h3 class="center">Votre enveloppe (privée)</h3><p class="center mut" style="margin:2px">Choisissez le mot que vous allez défendre.</p><div class="env">' + env.map(function (w, i) { return '<div class="envl" data-w="' + esc(w) + '" style="animation-delay:' + i * 0.12 + 's;' + 'background:linear-gradient(160deg,' + cols[i % 5] + ',#ffffff88)"><span class="envt">' + esc(w) + "</span></div>"; }).join("") + "</div><div class=\"center\" style=\"margin-top:8px\"><input id=\"cw\" type=\"text\" maxlength=\"24\" placeholder=\"Créer mon propre mot…\" style=\"width:46%;padding:8px\"> " + ((srv.stt ? navigator.mediaDevices && window.isSecureContext : WebSR) ? "<button class=\"ghost\" id=\"cwmic\" title=\"Dicter mon mot\">🎤 Dicter</button> " : "") + "<button class=\"ghost\" id=\"cwb\">Choisir ce mot</button> <button class=\"ghost\" id=\"rr\">Autre enveloppe</button></div><p id=\"cwm\" class=\"mut center\" style=\"margin:4px;min-height:1.2em\"></p>";
      if (meta.multi && k === 0) say(MC.envelope);
      var w = await new Promise(function (res) {
        document.querySelectorAll(".envl").forEach(function (e) { e.onclick = function () { if (Mic.on && Mic.stop) Mic.stop(); res(e.dataset.w); }; }); ajusterEnv();
        $("#rr").onclick = function () { try { if (!G.reroll(p.id).ok) { $("#cwm").textContent = "Une seule nouvelle enveloppe par manche."; return; } } catch (er) { return; } Aud.play("env"); var ne = G.myEnvelope(p.id); document.querySelectorAll(".envl").forEach(function (e, i) { if (ne[i]) { e.dataset.w = ne[i]; e.textContent = ne[i]; } }); };
        var go = async function () { var t = $("#cw").value, m = $("#cwm"); if (!t.trim()) return; m.textContent = lmMsg(); var r = await lookupWord(t); if (!r.ok) { m.textContent = r.msg || "Mot inconnu."; return; } m.textContent = ""; res(r.word); };
        $("#cwb").onclick = go;
        var cm = $("#cwmic"); if (cm) cm.onclick = async function () {
          if (Mic.on) { if (Mic.stop) Mic.stop(); return; } var m = $("#cwm");
          try { Voice.skip(); Mic.on = true; cm.classList.add("rec"); cm.textContent = "J'écoute…"; m.textContent = "Dites votre mot.";
            var rr = await recordWord(); Mic.on = false; cm.classList.remove("rec"); cm.textContent = "🎤 Dicter"; if (!cm.isConnected) return;
            if (!rr.heard) { m.textContent = "Je n'ai rien entendu. Réessayez."; return; }
            var sr = await sttOf(rr); if (!cm.isConnected) return;
            var t = (sr.libre || sr.mot || "").toLowerCase().replace(/^(le|la|les|un|une|des|du|de|l'|euh|alors|mon mot c'est|c'est)\s+/g, "").replace(/^l'/, "").trim();
            if (!t) { m.textContent = "Je n'ai pas compris. Réessayez ou tapez le mot."; return; }
            $("#cw").value = t; m.textContent = lmMsg("Vérification de « " + t + " »…"); var lw = await lookupWord(t);
            if (lw.ok) { $("#cw").value = lw.word; m.textContent = "J'ai entendu « " + t + " »" + (lw.word !== t ? " → « " + lw.word + " »" : "") + ". Touchez « Choisir ce mot » pour confirmer."; }
            else m.textContent = "J'ai entendu « " + t + " »" + (lw.suggestions && lw.suggestions.length ? ". Vouliez-vous dire : " + lw.suggestions.slice(0, 3).join(", ") + " ?" : ", mot inconnu. Réessayez.");
          } catch (e) { Mic.on = false; cm.classList.remove("rec"); cm.textContent = "🎤 Dicter"; m.textContent = e && e.name === "NotAllowedError" ? "Autorisez le micro dans Chrome." : "Micro indisponible."; }
        };
        $("#cw").onkeydown = function (e) { if (e.key === "Enter") go(); };
      });
      if (ui.abort) return; Voice.flush(); Aud.play("ok"); vib(40); try { G.chooseSecret(p.id, w); } catch (er) { toast(er.message); k--; continue; } rv.className = ""; rv.innerHTML = ""; $("#priv").textContent = "—";
    }
    autosave();
  }
  async function stepHints() {
    setTimeout(function () { try { G.warm(); } catch (e) {} }, 700);
    var v = refresh(), g = v.players[v.giverId], human = g.human; stopTimer(); $("#reveal").className = ""; $("#reveal").innerHTML = "";
    var you = human && !meta.multi;
    if (v.phase === 1 && v.hints.length === 0) { logLine("Tour " + (v.turn + 1) + " : " + g.name + " donne les indices."); autosave(); await say(MC.turn(g.name, you, meta.name)); }
    else { logLine("Phase " + v.phase + " : nouveaux indices " + de(g.name) + "."); await say("Phase " + v.phase + ". " + (you ? "Vous reprenez la main." : g.name + " reprend la main.")); }
    if (human) {
      await handover(g, "C'est vous qui donnez les indices. Les autres, ne regardez pas l'écran.");
      if (ui.abort) return; var vw0 = G.view(); if (!vw0.hints.some(function (h) { return h.phase === vw0.phase; })) G.rearm();
      showSecret(g.id);
      var vv = G.view(); startTimer(vv.deadline, expirer); setInput(true, "Votre indice (tous les mots sont admis)…"); setMsg("Donnez un indice : le moteur mesure sa proximité.");
      while (true) {
        var ev = await nextEvent(); if (ui.abort) return;
        if (ev.type === "timeout") { var tr = G.timeout(); if (tr.ok) await afterHint(tr.hint, true); break; }
        setMsg(lmMsg()); var lw = await lookupWord(ev.value);
        if (!lw.ok) { setMsg(lw.msg + (lw.suggestions && lw.suggestions.length ? " Vouliez-vous dire :" : ""), true); Aud.play("bad"); setInput(true, "Votre indice…"); setChips(lw.suggestions); if (lw.suggestions && lw.suggestions.length) say("Vouliez-vous dire " + lw.suggestions.slice(0, 2).join(", ou ") + " ?", "mc", { soft: true }); continue; }
        if (lw.auto) { setMsg("Corrigé : « " + lw.from + " » → « " + lw.word + " »"); say("J'ai corrigé " + lw.from + " en " + lw.word + ".", "mc", { soft: true }); }
        var r = G.giveHint(g.id, lw.word);
        if (!r.ok) { setMsg(r.reason === "secret" ? "Interdit : le secret ou un mot de sa famille ne peut pas servir d'indice." : r.reason === "deja" ? "Indice déjà utilisé." : "Indice invalide.", true); Aud.play("bad"); setInput(true, "Votre indice…"); continue; }
        if (!lw.auto) setMsg(""); refresh(); await afterHint(r.hint, r.phaseEnded);
        if (r.phaseEnded) break; setInput(true, "Votre indice…");
      }
      setInput(false); stopTimer(); $("#priv").textContent = "—";
    } else {
      setInput(false); var pr = g.prof, done = false;
      while (!done) { await sleep(1100 + Math.random() * 900); if (ui.abort) return; var res = G.aiHint(); var vh = refresh(); await afterHint(res.hint, res.phaseEnded, pr); done = res.phaseEnded; if (!done) chatter(vh, vh.giverId, 0.3); }
    }
  }
  /* Le maître du jeu lit chaque indice à voix haute, avec la voix de Denise : « Parc : 88 virgule 7 pour cent. » */
  function decSay(x) { var t = Math.round(x * 10) / 10, e = Math.floor(t), d = Math.round((t - e) * 10); return d ? e + " virgule " + d + " pour cent" : e + " pour cent"; }
  function hintSay(w, s) { var W = String(w || ""), ok = W && (!PACK || srv.tts || plan(W)); return (ok ? W.charAt(0).toUpperCase() + W.slice(1) + ". " : "") + decSay(s) + "."; }
  async function afterHint(h, ended, aiProf) {
    var gp = G.view().players[G.view().giverId]; Aud.play(h.s >= 95 ? "hit" : "ok"); await spot(gp, h.w, h.s, h.s >= 95); logLine(gp.name + " → « " + h.w + " » : " + fmt(h.s));
    if (h.auto) await say(MC.autoHint(h.w, h.s)); else if (h.s >= 95) { Cine.riser(1.2); await say(MC.hit(h.w, h.s)); }
    else if (aiProf) { await say(hintSay(h.w, h.s), "mc"); if (Math.random() < 0.25) await say(pick(AIC[aiProf].hint), aiProf, { soft: true }); }
    else say(hintSay(h.w, h.s), "mc");
  }
  /* Table « à voix haute » : les enquêteurs écrivent leur réponse sur papier (ou la gardent en tête), puis la disent ensemble ;
     le donneur, qui connaît son mot, touche simplement les noms de ceux qui ont trouvé. */
  async function oralGuess(v, todo) {
    var g = v.players[v.giverId], box = $("#reveal"), sel = {};
    await say(pick(["À voix haute : chacun écrit sa réponse sur un papier, sans la montrer. Au signal, dites-la tous ensemble.", "Notez votre réponse en secret. Puis, au signal, révélez-la à voix haute."]) + " " + g.name + ", vous indiquerez qui a trouvé.");
    if (ui.abort) return; G.rearm(); var dl = G.view().deadline;
    box.className = "on"; box.innerHTML = '<h3 class="center">À voix haute</h3><p class="center mut" style="margin:2px">Chacun écrit sa réponse, puis tout le monde la dit en même temps. <b>' + esc(g.name) + '</b>, touchez le nom de ceux qui ont trouvé votre mot.</p><div class="oralList">' + todo.map(function (p) { return '<button class="ghost oralP" data-id="' + p.id + '">' + avatarHtml(p) + "<span>" + esc(p.name) + "</span></button>"; }).join("") + '</div><div class="center" style="margin-top:8px"><button id="oralOk" class="big" style="padding:9px 26px">Valider</button></div><p class="center mut" id="oralM" style="margin:4px;min-height:1.2em">Personne sélectionné = personne n\'a trouvé.</p>';
    if (dl) startTimer(dl, function () { var m = $("#oralM"); if (m) m.textContent = "Temps écoulé : stylos posés ! " + g.name + ", indiquez qui a trouvé."; });
    box.querySelectorAll(".oralP").forEach(function (b) { b.onclick = function () { var id = +b.dataset.id; sel[id] = !sel[id]; b.classList.toggle("on", !!sel[id]); Aud.play("ok"); var n = Object.keys(sel).filter(function (k) { return sel[k]; }).length; $("#oralM").textContent = n ? n + (n > 1 ? " joueurs ont trouvé." : " joueur a trouvé.") : "Personne sélectionné = personne n'a trouvé."; }; });
    await new Promise(function (res) { $("#oralOk").onclick = res; ui.oralFin = res; }); ui.oralFin = null;
    if (ui.abort) return; stopTimer(); Aud.play("ok"); vib(40);
    G.oralMark(g.id, Object.keys(sel).filter(function (k) { return sel[k]; }).map(Number)); box.className = ""; box.innerHTML = "";
  }
  async function stepGuess() {
    var v = refresh(); stopTimer(); setInput(false); Cine.set("think");
    var todo = humansOf(v).filter(function (p) { return p.id !== v.giverId && !p.locked; }), human = todo.length > 0, gname = v.players[v.giverId].name;
    await announceJokers(v); if (ui.abort) return;
    if (human) { var ph = v.hints.filter(function (x) { return x.phase === v.phase; }).map(function (x) { return x.w; }).filter(function (w) { return !PACK || srv.tts || plan(w); }); if (ph.length) await say("Rappel des indices de la phase " + v.phase + ". " + ph.map(function (w) { return w.charAt(0).toUpperCase() + w.slice(1) + "."; }).join(" ")); if (ui.abort) return; }
    if (human && Math.random() < 0.6) await say(pick(["À vous de jouer. Que vous inspirent ces indices ?", "Prenez votre temps. Quel mot se cache derrière tout ça ?", "Fiez-vous à votre intuition."])); await say(human ? MC.guessStart(G.timersConfig().guess >= 120 ? Math.round(G.timersConfig().guess / 60) + " minutes" : G.timersConfig().guess + " secondes") : "Les enquêteurs réfléchissent. " + pick(["Observez-les.", "Le suspense est total."]), "mc", { soft: !human });
    if (human && v.oral && v.players[v.giverId].human) { await oralGuess(v, todo); if (ui.abort) return; todo = []; } /* table « à voix haute » : pas de passage de tablette */
    for (var k = 0; k < todo.length; k++) {
      var p = todo[k];
      await handover(p, "Trouvez le mot " + de(gname) + ". Votre réponse restera secrète jusqu'à la révélation.");
      if (ui.abort) return; G.rearm();
      var v2 = G.view(), privHtml = function () { return (meta.multi ? "<b>" + esc(p.name) + "</b> · " : "") + 'Phase ' + v2.phase + ' : trouvez le mot ' + (/^[aeiouyhàâéèêîôù]/i.test(gname) ? "d'" : "de ") + '<b>' + esc(gname) + '</b>. Votre réponse reste secrète jusqu\'à la révélation.'; };
      startTimer(v2.deadline, expirer); setInput(true, "Votre réponse…"); setMsg("Quel est le mot caché ?" + (G.canJoker(p.id) ? " Bloqué ? Le joker est là." : "")); jokerSetup(p, gname, privHtml); if (!meta.multi && !FAST && G.canJoker(p.id) && ui.temptR !== v2.round && (v2.phase >= 2 || hd().sl >= 1) && (v2.deadline - Date.now()) > 25000 && Math.random() < 0.6) { ui.temptR = v2.round; var hm0 = HM; HM = "happy"; say(HAD.tempt(), "mc").then(function () { HM = hm0; }); }
      while (true) {
        var ev = await nextEvent(); if (ui.abort) return; if (ev.type === "timeout") break;
        setMsg(lmMsg()); var lw = await lookupWord(ev.value);
        /* Toute réponse polie est acceptée, même un mot inconnu du dictionnaire (jugée juste ou fausse à la révélation).
           Seuls les mots grossiers (et les chiffres) sont refusés ; une faute de frappe propose d'abord des corrections, une seule fois. */
        if (!lw.ok && !lw.rare) {
          if (lw.rude || /lettres/.test(lw.msg || "")) { setMsg(lw.msg, true); Aud.play("bad"); setInput(true, "Votre réponse…"); continue; }
          var unk = NX.norm(ev.value); if (lw.suggestions && lw.suggestions.length && ui.unkAns !== unk) { ui.unkAns = unk; setMsg("Je ne connais pas ce mot. Vouliez-vous dire :", true); setInput(true, "Votre réponse…"); $("#inp").value = ev.value; setChips(lw.suggestions.concat([ev.value])); continue; }
        }
        ui.unkAns = null;
        var word = lw.ok ? lw.word : ev.value; var r = G.submitGuess(p.id, word);
        if (r.ok) { setMsg(meta.multi ? "Réponse enregistrée ✔" : "Réponse enregistrée : « " + r.word + " »" + (lw.auto ? " (corrigée : " + lw.from + ")" : "") + ". En attente de la révélation…"); Aud.play("ok"); vib(40); break; }
        setMsg(r.reason === "indice" ? "Un indice du tableau ne peut pas être la réponse." : r.reason === "expire" ? "Temps écoulé." : "Réponse invalide.", true); if (r.reason === "expire") break; Aud.play("bad"); setInput(true, "Votre réponse…");
      }
      setInput(false); stopTimer(); $("#jok").style.display = "none"; ui.jTok = null; if (ui.askFin) ui.askFin(-2); var jk0 = $("#jkr"); if (jk0) jk0.remove(); $("#priv").textContent = "—"; if (meta.multi) setMsg("");
    }
    if (!human) { chatter(v, v.giverId, 0.5); await sleep(1800 + Math.random() * 1200); }
    if (ui.abort) return;
    refresh(); Cine.riser(2.2); await say("Révélation simultanée des réponses.", "mc", { fast: true }); await sleep(500);
    var out = G.reveal(true); await showReveal(out.result);
  }
  function fitLine(el) { if (!el) return; var f = parseFloat(getComputedStyle(el).fontSize) || 16; for (var k = 0; k < 14 && el.scrollWidth > el.clientWidth + 1 && f > 9; k++) { f -= 1; el.style.fontSize = f + "px"; } }
  async function showReveal(r) {
    var v = refresh(), box = $("#reveal"); Cine.boom(); Aud.play("reveal"); flash(); box.className = "on";
    box.innerHTML = '<h3>Réponses — phase ' + r.phase + '</h3><div class="rv" id="rv"></div><div id="rvx"></div>';
    var ids = Object.keys(r.guesses).map(Number);
    for (var i = 0; i < ids.length; i++) { var id = ids[i], ok = r.winners.indexOf(id) >= 0, d = document.createElement("div"); d.className = ok ? "ok" : ""; d.innerHTML = avatarHtml(v.players[id]) + "<small>" + esc(v.players[id].name) + "</small><b>" + esc(r.guesses[id] || "— aucune —") + "</b>"; $("#rv").appendChild(d); fitLine(d.querySelector("b")); Aud.play(ok ? "hit" : "tick"); if (ok) { vib([50, 30, 80]); var rc = d.getBoundingClientRect(); sparks(rc.left + rc.width / 2, rc.top + 20, 18); } logLine(v.players[id].name + " répond « " + (r.guesses[id] || "—") + " »" + (ok ? " ✔" : "")); await sleep(650); }
    await sleep(500); var g = v.players[r.giverId];
    meta.nf = r.found ? 0 : (meta.nf || 0) + 1;
    if (r.found) {
      var wn = r.winners.map(function (i) { return v.players[i].name; }), names = joinNames(wn), humanWon = !meta.multi && r.winners.indexOf(0) >= 0;
      if (humanWon) { meta.evt.found++; if (r.phase === 1) meta.evt.found1 = true; Prof.award("first"); if (r.phase === 1) Prof.award("flash"); var hf = HAD.found(meta.name, r.phase); await devilSays(hf.t + " Vous marquez " + pts(r.gains[0]) + ".", hf.m, hf.m === "fury" || r.phase === 1 ? 2 : 1); var tk = aiTalker(v, r.giverId); if (tk && Math.random() < 0.6) await say(pick(["Bien joué, " + meta.name + ". Je l'avais sur le bout de la langue !", "Chapeau, " + meta.name + ". Vous me battez sur ce coup-là.", "Bravo " + meta.name + " ! La prochaine fois, je serai plus rapide.", "Hmm. " + meta.name + " est en grande forme. Méfiance, tout le monde."]), tk.prof); } else { await say(MC.found(names, wn.length)); if (!meta.multi && r.guesses[0] && r.giverId !== 0) { var hm = HAD.miss(meta.name, true); await devilSays(hm.t, hm.m); } }
      if (r.giverBonus) { logLine("Bonus du donneur : +1 point pour " + g.name); await say("Bonus pour " + g.name + " : son mot a été trouvé par certains, mais pas par tous. Un point de plus."); }
      var bn = Object.keys(r.bonus || {}).map(function (i) { return v.players[i].name; }); if (bn.length) { logLine("Coup de pouce : +1 point pour " + bn.join(", ")); await say("Coup de pouce : " + joinNames(bn) + (bn.length > 1 ? " gagnent" : " gagne") + " un point bonus."); }
      var w = r.winners[0]; if (v.players[w].prof && Math.random() < 0.7) await say(pick(AIC[v.players[w].prof].right), v.players[w].prof);
    } else {
      var gain = r.gains[r.giverId]; Aud.play("bad"); await say(MC.none(g.name, gain, r.ended)); if (!meta.multi && !r.ended && meta.nf >= 2 && Math.random() < 0.75) await devilSays(HAD.impatient(), meta.nf >= 3 ? "fury" : "angry"); else if (!meta.multi && r.giverId === 0 && r.ended) { var hk = HAD.kept(meta.name); await devilSays(hk.t, hk.m); } else if (!meta.multi && r.guesses[0] && r.giverId !== 0) { var hn = HAD.miss(meta.name, r.ended); if (r.ended || hn.m === "calm" || Math.random() < 0.5) await devilSays(hn.t, hn.m); }
      var wr = ids.filter(function (i) { return v.players[i].prof; }); if (wr.length && Math.random() < 0.6) { var pr = v.players[pick(wr)].prof; await say(pick(AIC[pr].wrong), pr, { soft: true }); }
    }
    refresh(); if (!r.ended) { logLine("Aucune découverte : phase suivante."); await sleep(500); }
  }
  async function stepTurnEnd() {
    var v = refresh(), r = v.lastResult; stopTimer(); setInput(false);
    var g = v.players[r.giverId], rows = v.players.map(function (p) { return r.gains[p.id] ? "<tr><td>" + esc(p.name) + "</td><td>+" + r.gains[p.id] + "</td></tr>" : ""; }).join("") || "<tr><td colspan=2 class=mut>Aucun point supplémentaire</td></tr>";
    if (!meta.multi && r.giverId === 0 && !r.found) { meta.evt.kept = true; Prof.award("keeper"); }
    var box = $("#reveal"); box.className = "on";
    box.innerHTML += '<div class="center" style="margin-top:8px"><div class="mut">Le mot secret ' + esc(de(g.name)) + ' était</div><div class="big">' + esc(r.secret) + '</div><p class="mut" style="margin:2px">' + (r.found ? "Trouvé en phase " + r.phase : "Jamais trouvé") + ' · engagement vérifié : ' + (r.commitOk ? "oui" : "NON") + '</p><table style="max-width:300px;margin:0 auto">' + rows + '</table><p><button id="cont">Tour suivant</button></p></div>';
    box.scrollTop = box.scrollHeight; Aud.play("win"); logLine("Secret de " + g.name + " : " + r.secret); say(MC.reveal(r.secret), "mc", { fast: true });
    if (g.prof && !r.found && Math.random() < 0.7) say(pick(AIC[g.prof].giver), g.prof);
    var contP = new Promise(function (res) { $("#cont").onclick = function () { if (ui.askFin) ui.askFin(-2); res(); }; });
    ui.turnN = (ui.turnN || 0) + 1; if (!ui.abort) { var talk = Promise.resolve(aiTalker(G.view(), -1) ? (ui.turnN % 2 === 1 ? aiQuiz(G.view()) : aiFact(G.view())) : hadesQuiz(G.view(), ui.turnN % 2 === 1)), cb = $("#cont"); if (cb && !FAST) { cb.disabled = true; cb.style.opacity = ".45"; Promise.race([talk, sleep(30000)]).then(function () { cb.disabled = false; cb.style.opacity = ""; }); } }
    await contP; ui.turnN++; Voice.flush(); box.className = ""; box.innerHTML = ""; shownHints = 0; G.nextTurn(); autosave(); Cine.set("think");
  }
  async function stepRoundEnd() {
    var v = refresh(); stopTimer(); var first = v.ranking[0];
    var prev = ui.prevSc || {}, gain = v.players.map(function (p) { return p.score - (prev[p.id] || 0); }), best = Math.max.apply(null, gain), rw = v.players.filter(function (p, i) { return best > 0 && gain[i] === best; });
    ui.prevSc = {}; v.players.forEach(function (p) { ui.prevSc[p.id] = p.score; });
    if (rw.length) { var hw = rw.filter(function (p) { return p.human; }), nm = joinNames(rw.map(function (p) { return p.name; }));
      if (hw.length) { var pn = meta.multi ? joinNames(hw.map(function (p) { return p.name; })) : meta.name; await celebrate("manche", "Bravo " + pn + " !", "Vous remportez la manche " + v.round + " · +" + pts(best), true, HAD.roundWin(pn, hw.length > 1, v.round)); }
      else { await celebrate("manche", "Manche " + v.round, nm + (rw.length > 1 ? " remportent" : " remporte") + " la manche · +" + pts(best), false); if (!meta.multi && !ui.abort) { var meR = v.ranking.filter(function (x) { return x.human; })[0]; if (meR) { var hl = HAD.roundLost(meta.name, nm, meR.rank, rw.length > 1); await devilSays(hl.t, hl.m); } } }
      if (ui.abort) return; }
    var last = v.ranking[v.ranking.length - 1]; var me0 = !meta.multi && v.players[0]; if (me0 && me0.score === 0 && !ui.abort && !meta.sab) { meta.sab = 1; await sablier(); HM = "calm"; } else if (me0 && me0.score <= 2 && v.round >= 2 && !ui.abort) await devilSays(HAD.low(meta.name, me0.score, v.round), "happy"); else if (last && !ui.abort && v.round > 1 && last.name === ui.lastLow) await devilSays(HAD.stuck(last.name), "fury"); ui.lastLow = last && last.name;
    show('<h2 class="center">Fin de la manche ' + v.round + '</h2><div class="panel">' + rankTable(v) + '</div><div class="center" style="margin-top:10px"><button id="cont" class="big" style="padding:10px 34px">Manche suivante</button></div>');
    Aud.play("win"); var lead = v.ranking.filter(function (r) { return r.rank === 1; }).map(function (r) { return r.name; }); say(MC.roundEnd(joinNames(lead), lead.length > 1)); say(rankSpeech(v)); if (v.teams) say(teamSpeech(v)); await new Promise(function (res) { $("#cont").onclick = res; }); Voice.flush(); buildRoom(); shownHints = 0; G.startRound(); autosave();
  }
  var ORD = ["premier", "deuxième", "troisième", "quatrième", "cinquième", "sixième", "septième", "huitième"];
  function joinNames(L) { return L.length < 2 ? (L[0] || "") : L.slice(0, -1).join(", ") + " et " + L[L.length - 1]; }
  function pts(n) { return n + (n > 1 ? " points" : " point"); }
  function rankSpeech(v) {
    var r = v.ranking, out = ["Classement."];
    var said = 0, groups = [];
    r.forEach(function (x) { var g = groups[groups.length - 1]; if (g && g.rank === x.rank) g.n.push(x.name); else groups.push({ rank: x.rank, score: x.score, n: [x.name] }); });
    for (var gi = 0; gi < groups.length && said < 3; gi++) { var g = groups[gi], many = g.n.length > 1; if (many && g.n.length > 4) { out.push((g.rank === 1 ? "En tête" : "Ensuite") + ", " + g.n.length + " joueurs à égalité, avec " + pts(g.score) + "."); } else out.push((g.rank === 1 ? "En tête" : (many ? "À la " + ORD[g.rank - 1].replace(/^premier$/, "première") + " place" : ORD[g.rank - 1].charAt(0).toUpperCase() + ORD[g.rank - 1].slice(1))) + (many ? ", à égalité" : "") + ", " + joinNames(g.n) + ", avec " + pts(g.score) + "."); said += g.n.length; }
    if (r.length > said) { if (meta && meta.multi) { var l = r[r.length - 1]; out.push("À la dernière place, " + l.name + ", avec " + pts(l.score) + "."); } else { var me = r.filter(function (x) { return x.human; })[0]; if (me && r.indexOf(me) >= said) out.push("Vous êtes à la " + ORD[me.rank - 1] + " place, avec " + pts(me.score) + "."); } }
    return out.join(" ");
  }
  function showRanking() {
    if (!G) return; var v = G.view(), o = document.createElement("div"); o.id = "rk";
    o.innerHTML = '<div class="panel rkc"><h2 class="center">Classement</h2>' + rankTable(v) + '<div class="center" style="margin-top:10px"><button id="rkSay" class="ghost">Écouter</button> <button id="rkOk">Fermer</button></div></div>';
    document.body.appendChild(o); $("#rkOk").onclick = function () { o.remove(); }; $("#rkSay").onclick = function () { Voice.skip(); say(rankSpeech(v)); };
  }
  function lbUpdate(v) {
    var lb = LS.get("nexus_lb", {}); v.ranking.filter(function (r) { return r.human; }).forEach(function (r) { var k = r.name.toLowerCase(), e = lb[k] || { name: r.name, games: 0, wins: 0, points: 0, finds: 0 }; e.games++; e.points += r.score; e.finds += r.finds; if (r.rank === 1) e.wins++; lb[k] = e; }); LS.set("nexus_lb", lb);
  }
  function screenLeaderboard() {
    var lb = LS.get("nexus_lb", {}), rows = Object.keys(lb).map(function (k) { return lb[k]; }).sort(function (x, y) { return y.wins - x.wins || y.points - x.points; });
    show('<h2 class="center">Classement général</h2><div class="panel">' + (rows.length ? "<table><tr><th>#</th><th>Joueur</th><th>Victoires</th><th>Parties</th><th>Points</th><th>Trouvés</th></tr>" + rows.map(function (e, i) { return '<tr class="' + (i === 0 ? "rk1" : "") + '"><td>' + (i + 1) + "</td><td>" + esc(e.name) + "</td><td>" + e.wins + "</td><td>" + e.games + "</td><td>" + e.points + "</td><td>" + e.finds + "</td></tr>"; }).join("") + "</table>" : '<p class="mut">Aucune partie terminée pour le moment.</p>') + '</div><div class="center" style="margin-top:10px"><button id="back">Retour</button> ' + (rows.length ? '<button id="lbReset" class="ghost">Effacer</button> <button id="lbSay" class="ghost">Écouter</button>' : "") + "</div>");
    $("#back").onclick = screenMenu;
    if (rows.length) { $("#lbReset").onclick = function () { if (confirm("Effacer tout le classement général ?")) { LS.set("nexus_lb", {}); screenLeaderboard(); } }; $("#lbSay").onclick = function () { Voice.skip(); say("Classement général. " + rows.slice(0, 5).map(function (e, i) { return (i === 0 ? "En tête" : ORD[i]) + ", " + e.name + ", " + e.wins + (e.wins > 1 ? " victoires" : " victoire") + ", " + pts(e.points) + "."; }).join(" ")); }; }
  }
  function rankTable(v, compet) {
    return teamTable(v) + (v.teams ? '<h3 class="center" style="margin:8px 0 4px">Classement individuel</h3>' : "") + "<table><tr><th>Rang</th><th>Joueur</th><th>Points</th><th>Trouvés</th>" + (compet ? "<th>Issue (variante)</th>" : "") + "</tr>" + v.ranking.map(function (r, i) { var issue = i < 2 ? "Hors prison" : i < 5 ? "En prison" : "Éliminé"; return '<tr class="' + (r.rank === 1 ? "rk1" : "") + '"><td>' + r.rank + "</td><td>" + esc(r.name) + (r.human && !meta.multi ? " (vous)" : "") + "</td><td>" + r.score + "</td><td>" + r.finds + "</td>" + (compet ? "<td>" + issue + "</td>" : "") + "</tr>"; }).join("") + "</table>";
  }
  async function stepFinal() {
    var v = G.view(), win = v.ranking[0], me = v.ranking.filter(function (r) { return r.human; })[0], comp = meta.mode === "competition", chk = G.verifyLog(), won = meta.multi ? !!win.human : me.rank === 1;
    if (v.teams && v.teams.length) won = v.players.some(function (p) { return p.human && v.teams[0].members.indexOf(p.name) >= 0; }); /* équipes : victoire si l'équipe en tête compte un humain (pas « Les IA ») */
    LS.set("nexus_save", null); var h = LS.get("nexus_hist", []); h.push({ date: new Date().toLocaleString("fr-FR"), mode: meta.mode, diff: NX.DIFF[v.diff].label, winner: win.name, myRank: me.rank, myScore: me.score, seed: G.seed() }); LS.set("nexus_hist", h.slice(-50));
    var xp = meta.multi ? 0 : me.score * 8 + (won ? 120 : me.rank <= 3 ? 50 : 20) + me.finds * 6 + (v.diff === "expert" ? 20 : v.diff === "maitre" ? 40 : 0); if (!meta.multi) Prof.d.games++; if (won && !meta.multi) { Prof.d.wins++; Prof.award("champ"); if (v.diff === "expert" || v.diff === "maitre") Prof.award("legend"); } if (!meta.multi) { if (Prof.d.games >= 5) Prof.award("games5"); Prof.addXp(xp); }
    lbUpdate(v); var tie = v.ranking.filter(function (r) { return r.rank === 1; }).length > 1; if (v.teams) tie = v.teams.filter(function (t) { return t.rank === 1; }).length > 1;
    show('<div class="center"><div class="mut" style="margin-top:6px">' + (tie ? "Égalité en tête" : "Victoire") + (v.teams ? " — équipe" : "") + '</div><div class="big">' + esc(v.teams ? v.teams.filter(function (t) { return t.rank === 1; }).map(function (t) { return t.name; }).join(" et ") : v.ranking.filter(function (r) { return r.rank === 1; }).map(function (r) { return r.name; }).join(" et ")) + '</div></div><div class="panel" style="margin-top:8px">' + rankTable(v, comp) + (comp ? '<p class="mut" style="font-size:.8rem">Issues « prison / éliminé » : variante NEXUS (adaptation).</p>' : "") + '' + (meta.multi ? "" : '<div class="row" style="justify-content:center"><span class="pill">+' + xp + ' XP</span><span class="pill">Niveau ' + Prof.lvl() + '</span></div><div class="xp" style="margin:8px auto;max-width:300px"><i style="width:' + Math.round(Prof.prog() * 100) + '%"></i></div>') + '<p class="mut" style="font-size:.75rem;margin:2px">Journal : ' + chk.entries + " événements, chaîne d'intégrité " + (chk.ok ? "valide" : "ROMPUE") + " · graine " + G.seed() + '.</p></div><div class="center" style="margin-top:10px"><button id="again" class="big" style="padding:10px 34px">Rejouer</button> <button class="ghost" id="menu">Menu</button></div>');
    Cine.set(won ? "victory" : "menu"); Aud.play("win"); if (won) { flash(); setTimeout(function () { var cb = document.getElementById("celeb"); if (cb) { storm(cb); setTimeout(function () { storm(cb); }, 2600); } }, 1200); celebrate("partie", "Victoire" + (meta.multi ? " !" : " de " + meta.name + " !"), (v.teams ? "Équipe " + v.teams[0].name + " · " + pts(v.teams[0].score) : "Vous remportez la partie NEXUS · " + pts(win.score)), true, meta.multi ? "Bravo. Vous avez vaincu NEXUS… et Hadès. Le trophée est à vous. Pour cette fois." : HAD.finalWin(meta.name)); }
    $("#again").onclick = function () { Voice.flush(); G = null; screenSetup(); }; $("#menu").onclick = function () { Voice.flush(); G = null; Cine.set("menu"); screenMenu(); };
    var w1 = v.ranking.filter(function (r) { return r.rank === 1; }).map(function (r) { return r.name; }); if (meta.multi) { if (v.teams) await say("Classement des équipes. " + teamSpeech(v)); await say(MC.win(joinNames(w1), false, w1.length > 1)); } else if (won) { /* la célébration et la rage d'Hadès suffisent */ } else { await say(MC.win(joinNames(w1), false, w1.length > 1)); if (!won && G && !ui.abort) { var hfl = HAD.finalLost(meta.name, me.rank, joinNames(w1), w1.length > 1); await devilSays(hfl.t, hfl.m, 2); } if (!G || ui.abort) return; await say("Vous terminez à la " + (me.rank === 1 ? "première" : ORD[me.rank - 1]) + " place, avec " + pts(me.score) + "."); }
  }

  window.NEXUS_DEBUG = { ask: ask, plan: plan, splitText: splitText, rankSpeech: rankSpeech, secsText: secsText, skipW: function () { return SKIPW; }, sablier: sablier, neant: function () { return playVid(NEANT, NEANT_TXT); }, setMood: function (m) { HM = m; }, pools: function () { return { SAVOIR: SAVOIR, QUIZ: QUIZ, FUN: FUN, AIC: AIC, MC: MC, HAD: HAD, splitText: splitText, packKey: packKey }; }, get game() { return G; }, cfg: cfg, srv: srv, lookupWord: lookupWord, Cine: Cine, Prof: Prof, devilSays: devilSays, Face: Face, say: say };
  /* Jeu en réseau (reseau.js) : accès aux outils de l'interface. Un lien « ?rejoindre=CODE » ou « ?hote=CODE » ouvre directement l'écran réseau. */
  window.NXAPI = { show: show, esc: esc, say: say, toast: toast, Aud: Aud, Voice: Voice, Cine: Cine, cfg: cfg, srv: srv, LS: LS, lookupWord: lookupWord, quizPick: quizPick, quizNeuf: function (n) { return quizNiv(isPetit() ? 1 : n); }, THEMES: THEMES, fmt: fmt, mmss: mmss, vib: vib, flash: flash, hideSub: hideSub, menu: function () { Voice.flush(); hideSub(); Cine.set("menu"); screenMenu(); }, srvProbe: srvProbe, dire: cmDire, quizNivHtml: quizNivHtml, quizNivChoisi: quizNivChoisi, isPetit: isPetit, Prof: Prof, confetti: confetti };
  if (!(window.NXNet && window.NXNet.boot())) screenStart();
})();
