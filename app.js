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
  function getJSON(u) { return fetch(u).then(function (r) { return r.json(); }); }
  function reprobe() { if (srv.solo || (srv.tts && srv.sem)) return; getJSON("/health").then(function (h) { var was = srv.tts; srv.tts = !!h.tts; srv.stt = !!h.stt; srv.mot = !!h.sem; if (h.sem && !NX.semMode()) return getJSON("/semdata").then(function (d) { if (d && d.words) { NX.enableSem(d); srv.sem = true; } }); if (!was && srv.tts) toast("Voix du maître du jeu connectée"); }).catch(function () {}); }
  var reprobeT = setInterval(function () { if (srv.solo) return clearInterval(reprobeT); reprobe(); }, 4000);
  var ONLINE = /github\.io$/.test(location.hostname);
  if (ONLINE && "serviceWorker" in navigator) addEventListener("load", function () { try { navigator.serviceWorker.register("sw.js"); if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) {} });
  var srvProbe = (ONLINE ? (srv.sem = true, srv.solo = true, loadPack(), Promise.resolve()) : location.protocol.indexOf("http") === 0 ? Promise.race([getJSON("/health"), new Promise(function (_, j) { setTimeout(j, 3000); })]).then(function (h) { srv.tts = !!h.tts; srv.stt = !!h.stt; srv.sem = !!h.sem; srv.mot = !!h.sem; loadPack(); }).catch(function () { srv.sem = true; srv.solo = true; loadPack(); }) : Promise.resolve())
    .then(function () { if (!srv.sem) return; return getJSON(srv.solo ? "semdata.json" : "/semdata").catch(function () { return getJSON("semdata.json"); }).then(function (d) { if (d && d.words) { NX.enableSem(d); } else srv.sem = false; }).catch(function () { srv.sem = false; }); })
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
  function sansAccent(s) { return String(s).toLowerCase().replace(/œ/g, "oe").replace(/æ/g, "ae").normalize("NFD").replace(/[̀-ͯ]/g, ""); }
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
  function loadPack(n) { if (PACK || (PACKP && !n)) return PACKP; PACKP = fetch("voix/index.json", { cache: "no-cache" }).then(function (r) { if (!r.ok) throw 0; return r.json(); }).then(function (j) { PACK = j; NORM = null; }).catch(function () { if ((n | 0) < 5) setTimeout(function () { loadPack((n | 0) + 1); }, 3000); }); return PACKP; }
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
  function getBuf(id) { if (BUFC[id]) return BUFC[id]; var p = Promise.race([fetch("voix/" + id + ".mp3"), new Promise(function (_, j) { setTimeout(function () { j(new Error("lent")); }, 9000); })]).then(function (r) { if (!r.ok) throw new Error("pack"); return r.arrayBuffer(); }).then(function (ab) { return new Promise(function (res, rej) { Aud.ctx.decodeAudioData(ab, res, rej); }); }).then(trimB);
    BUFC[id] = p; BUFN.push(id); if (BUFN.length > 70) delete BUFC[BUFN.shift()]; p.catch(function () { delete BUFC[id]; }); return p; }
  function prefetch(text) { try { if (!PACK || !Aud.ctx || !cfg.voice || cfg.muted || FAST) return; splitText(text).slice(0, 2).forEach(function (pt) { var ids = plan(pt); if (ids) ids.forEach(getBuf); }); } catch (e) {} }
  function heard() { var c = Aud.ctx; try { var o = c.getOutputTimestamp && c.getOutputTimestamp(); if (o && o.contextTime > 0) return o.contextTime; } catch (e) {} return c.currentTime - (c.baseLatency || 0.05) - (LITE ? 0.08 : 0.03); }
  function fetchBuf(who, text) {
    if (!srv.tts) { var id = PACK && PACK[packKey(text)]; if (id == null) return Promise.reject(new Error("hors pack")); return fetch("voix/" + id + ".mp3").then(function (r) { if (!r.ok) throw new Error("pack"); return r.arrayBuffer(); }).then(function (ab) { return new Promise(function (res, rej) { Aud.ctx.decodeAudioData(ab, res, rej); }); }); }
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
          if (!buf) { begin(parts[i]); Voice.src = null; await webSpeak(parts[i], who); continue; }
          if (Aud.ctx.state !== "running") { try { await Promise.race([Aud.ctx.resume(), new Promise(function (r) { setTimeout(r, 800); })]); } catch (e) {} }
          var t0 = Aud.ctx.currentTime + 0.06; await new Promise(function (res) { var s = Aud.ctx.createBufferSource(), done = false; function fin() { if (!done) { done = true; res(); } } s.buffer = buf; s.connect(Aud.voice); Voice.src = s; s.onended = fin; setTimeout(fin, buf.duration * 1000 + 1500); s.start(t0); if (who === "mc") Face.tl = [{ t0: t0, o: 0, d: buf.duration, env: envOf(buf) }]; var pi = parts[i]; sleep(Math.max(0, (t0 - heard()) * 1000)).then(function () { if (!done && !Voice.skipFlag) begin(pi); }); }); if (!started) begin(parts[i]); Face.tl = null;
          if (i < parts.length - 1 && !Voice.skipFlag) await new Promise(function (r) { setTimeout(r, opt.fast ? 150 : 380); });
        }
      } else if (window.speechSynthesis) { if (!Voice.ready) Voice.load();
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
      if (!segs) { begin(parts[i]); started = true; if (cfg.robot || opt.robot) await webSpeak(parts[i], who); else await sleep(Math.max(1200, parts[i].length * 65)); continue; }
      var c = Aud.ctx, t = c.currentTime + 0.06, tl = [];
      segs.forEach(function (sg, k) { var x = c.createBufferSource(); x.buffer = sg.b; x.connect(Aud.voice); x.start(t, sg.o, sg.d); Voice.srcs.push(x); tl.push({ t0: t, o: sg.o, d: sg.d, env: sg.env }); t += sg.d + (k < segs.length - 1 ? 0.03 : 0); });
      Face.tl = tl; var t0 = tl[0].t0, pi = parts[i];
      await sleep(Math.max(0, (t0 - heard()) * 1000)); if (Voice.skipFlag) break; begin(pi); started = true; if (devil) faceTalk(true);
      while (!Voice.skipFlag && heard() < t - 0.02) await sleep(60);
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
    bebes: { e: [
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
      "La baleine bleue est le plus grand animal qui ait jamais vécu sur Terre. Plus grand que tous les dinosaures !",
      "Les dauphins dorment avec une moitié du cerveau seulement. L'autre moitié reste éveillée pour penser à respirer.",
      "L'eau de la mer est salée, alors que l'eau des rivières et des lacs est douce.",
      "Les étoiles de mer n'ont pas de cerveau, et elles peuvent faire repousser un bras perdu.",
      "Le poisson-clown se cache dans une anémone de mer, qui le protège de ses ennemis.",
      "Les tortues de mer reviennent pondre sur la plage où elles sont nées.",
      "La pieuvre peut changer de couleur en un instant pour se cacher.",
      "Certaines méduses brillent dans le noir, comme de petites lampes.",
      "Le crabe marche le plus souvent de côté.",
      "Les orques sont en réalité de très grands dauphins.",
      "Les coquillages sont les maisons d'animaux à corps mou, comme les escargots de mer.",
      "Le bernard-l'ermite habite dans une coquille vide, et il déménage quand il devient trop grand.",
      "L'océan Arctique est le plus petit des océans."
    ], a: [
      "Les baleines à bosse chantent. Leurs chants peuvent durer des heures, et ils changent d'une année à l'autre.",
      "Les océans couvrent environ soixante et onze pour cent de la surface de la Terre.",
      "La fosse des Mariannes, dans le Pacifique, descend à près de onze mille mètres de profondeur.",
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
      "La truite aime les rivières fraîches et claires, avec beaucoup d'oxygène.",
      "Le requin n'a pas d'os : son squelette est fait de cartilage, comme le bout de notre nez.",
      "Les poissons respirent grâce à leurs branchies, qui prennent l'oxygène dans l'eau.",
      "Le poisson-globe peut se gonfler comme un ballon pour faire peur à ses ennemis.",
      "Le dauphin et la baleine ne sont pas des poissons : ce sont des mammifères, ils viennent respirer l'air à la surface.",
      "L'hippocampe est un poisson. Et chez lui, c'est le papa qui porte les bébés dans une poche !",
      "Le poisson rouge a une bien meilleure mémoire qu'on le croit : il peut se souvenir de choses pendant des mois.",
      "Les requins ont plusieurs rangées de dents. Quand une dent tombe, une autre prend sa place.",
      "La plupart des poissons n'ont pas de paupières : ils dorment les yeux ouverts.",
      "Le requin-baleine est le plus grand poisson du monde, et pourtant il ne mange que du plancton.",
      "Le poisson-chat a des barbillons autour de la bouche, comme des moustaches, pour trouver sa nourriture.",
      "La raie manta est un poisson plat et immense, qui semble voler sous l'eau.",
      "Les sardines nagent en bancs de milliers de poissons, pour se protéger des prédateurs."
    ], a: [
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
      "Les abeilles dansent pour montrer aux autres où se trouvent les fleurs.",
      "Le cerf perd ses bois chaque année, et de nouveaux bois repoussent.",
      "La plupart des sapins gardent leurs aiguilles vertes tout l'hiver.",
      "Le chêne donne des glands, que mangent les écureuils et les sangliers.",
      "Le pic, la chouette et l'écureuil font souvent leur maison dans les trous des vieux arbres.",
      "Le bouleau est facile à reconnaître grâce à son écorce blanche."
    ], a: [
      "La forêt amazonienne est la plus grande forêt tropicale du monde.",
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
      "La Terre met un an pour faire le tour du Soleil.",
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
      "Notre cœur bat environ cent mille fois par jour.",
      "Les bébés naissent avec plus d'os que les adultes : certains se soudent en grandissant.",
      "On cligne des yeux environ quinze fois par minute, sans même y penser.",
      "Nos empreintes digitales sont uniques : même des vrais jumeaux n'ont pas les mêmes.",
      "Les cheveux et les ongles poussent tout le temps, même pendant qu'on dort.",
      "Le cœur est un muscle, à peu près gros comme notre poing.",
      "Un enfant a vingt dents de lait. Un adulte peut avoir jusqu'à trente-deux dents.",
      "Quand on respire, l'air entre dans nos deux poumons.",
      "Nous avons environ cent mille cheveux sur la tête.",
      "Le crâne est une boîte en os qui protège notre cerveau."
    ], a: [
      "Le corps d'un adulte compte deux cent six os.",
      "Notre cerveau consomme à lui seul environ un cinquième de l'énergie du corps.",
      "L'os le plus long du corps est le fémur, dans la cuisse. Le plus petit, l'étrier, se trouve dans l'oreille.",
      "La peau est le plus grand organe du corps humain.",
      "Le corps humain compte plus de six cents muscles.",
      "Le sang fait le tour complet du corps en environ une minute.",
      "Les globules rouges transportent l'oxygène dans tout le corps.",
      "L'intestin grêle d'un adulte mesure plusieurs mètres de long.",
      "C'est l'iris qui donne sa couleur à l'œil. La pupille, au centre, est un simple trou qui laisse entrer la lumière.",
      "Le foie est capable de repousser en partie quand on en retire un morceau.",
      "Un adulte a environ cinq litres de sang dans le corps.",
      "Notre cou compte sept vertèbres, exactement comme celui de la girafe.",
      "Le cœur humain a quatre cavités : deux oreillettes et deux ventricules.",
      "C'est le pancréas qui fabrique l'insuline, qui régule le sucre dans le sang.",
      "Notre peau fabrique de la vitamine D grâce à la lumière du Soleil."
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
      "Le mont Everest est la plus haute montagne du monde.",
      "L'Australie est à la fois un pays et un continent.",
      "On surnomme la France l'Hexagone, à cause de sa forme à six côtés.",
      "L'Antarctique est le continent le plus froid du monde.",
      "Le Sahara est le plus grand désert chaud du monde.",
      "La Corse est une île française de la Méditerranée, surnommée l'île de Beauté.",
      "Le Vatican est le plus petit pays du monde. Il se trouve au cœur de la ville de Rome.",
      "L'Italie a la forme d'une botte."
    ], a: [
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
      "Les insectes ont six pattes, et leur corps est en trois parties : la tête, le thorax et l'abdomen.",
      "La coccinelle mange les pucerons : c'est l'amie des jardiniers.",
      "Les fourmis vivent en colonies. La reine pond les œufs, et les ouvrières font tout le reste.",
      "La chenille se transforme en papillon à l'abri d'une chrysalide.",
      "En butinant, les abeilles transportent le pollen de fleur en fleur, et aident les fruits à pousser.",
      "Chez les moustiques, seules les femelles piquent.",
      "L'été, dans le sud de la France, ce sont les cigales mâles qui chantent.",
      "Le phasme ressemble à une petite brindille, ce qui le rend presque invisible.",
      "La mante religieuse peut tourner la tête pour regarder derrière elle.",
      "Le bourdon est plus gros et plus poilu que l'abeille."
    ], a: [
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
      "La fraise porte ses petites graines à l'extérieur.",
      "Quand on souffle sur un pissenlit, ses graines s'envolent avec de petits parachutes.",
      "Les racines boivent l'eau dans la terre pour nourrir toute la plante.",
      "La lavande colore de violet les champs de Provence en été."
    ], a: [
      "Certains bambous poussent de près d'un mètre en une seule journée.",
      "La vanille est le fruit d'une orchidée.",
      "La rafflésie a l'une des plus grandes fleurs du monde : elle peut atteindre près d'un mètre de large, et elle sent la viande pourrie.",
      "La dionée, ou attrape-mouche, est une plante carnivore qui referme ses feuilles sur les insectes.",
      "Le safran, l'une des épices les plus chères du monde, est fait des filaments d'une fleur de crocus.",
      "Les jeunes tournesols suivent le Soleil dans la journée. Une fois en fleur, ils restent tournés vers l'est.",
      "Le pommier est originaire d'Asie centrale, notamment du Kazakhstan.",
      "Pour un botaniste, la tomate est un fruit, puisqu'elle contient les graines de la plante.",
      "Les champignons ne sont ni des plantes ni des animaux : ils forment un règne à part."
    ] },
    espace: { e: [
      "La Lune ne brille pas toute seule : elle renvoie la lumière du Soleil.",
      "Le Soleil est une étoile, bien plus grande que la Terre.",
      "Jupiter est la plus grande planète du système solaire.",
      "Saturne a de magnifiques anneaux faits de glace et de poussières.",
      "Il y a huit planètes qui tournent autour du Soleil.",
      "Mars est surnommée la planète rouge, à cause de la poussière rouge qui la recouvre.",
      "La Terre tourne sur elle-même en un jour environ : c'est ce qui fait le jour et la nuit."
    ], a: [
      "Sur Vénus, une journée dure plus longtemps qu'une année.",
      "Sur Mars se dresse le plus haut volcan connu du système solaire, le mont Olympe, plus de deux fois plus haut que l'Everest.",
      "Les traces de pas laissées sur la Lune peuvent y rester très longtemps, car il n'y a ni vent ni pluie.",
      "Le Soleil représente à lui seul plus de quatre-vingt-dix-neuf pour cent de la masse du système solaire.",
      "La Station spatiale internationale fait le tour de la Terre en environ une heure et demie.",
      "Thomas Pesquet est le premier Français à avoir commandé la Station spatiale internationale.",
      "Pluton est classée planète naine depuis deux mille six.",
      "La lumière de Proxima du Centaure, l'étoile la plus proche après le Soleil, met plus de quatre ans à nous parvenir.",
      "Youri Gagarine a été le premier humain à voyager dans l'espace, en mille neuf cent soixante et un.",
      "Neptune est la planète la plus éloignée du Soleil.",
      "Uranus tourne couchée sur le côté.",
      "La Grande Tache rouge de Jupiter est une tempête plus grande que la Terre.",
      "Les fusées européennes Ariane décollent de Kourou, en Guyane.",
      "Les saisons existent parce que l'axe de la Terre est penché, et non parce que la Terre s'éloigne du Soleil."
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
      "La moutarde de Dijon est connue dans le monde entier."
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
      "Le velcro a été inventé par un ingénieur suisse, inspiré par les fleurs de bardane accrochées aux poils de son chien.",
      "Le Minitel, lancé en France au début des années quatre-vingt, permettait déjà de consulter des services en ligne.",
      "Galilée a été l'un des premiers à observer le ciel avec une lunette. Il a découvert quatre lunes autour de Jupiter."
    ] },
    felins: { e: [
      "Le tigre est le plus grand de tous les félins.",
      "Contrairement à la plupart des chats, le tigre aime l'eau et nage très bien.",
      "Chaque tigre a des rayures uniques, et elles sont même dessinées sur sa peau.",
      "Le lion est le félin le plus sociable : il vit en groupe, avec plusieurs lionnes et leurs petits.",
      "Chez les lions, ce sont surtout les lionnes qui chassent.",
      "Le rugissement du lion peut s'entendre à plusieurs kilomètres.",
      "Le petit du lion s'appelle le lionceau."
    ], a: [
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
      "Le Brésil est le plus grand pays d'Amérique du Sud.",
      "Le Canada a deux langues officielles : l'anglais et le français.",
      "La Grande Muraille se trouve en Chine.",
      "La Suisse est célèbre pour ses montagnes, son chocolat et ses montres.",
      "Au Japon, on mange souvent avec des baguettes.",
      "Le drapeau du Japon est blanc, avec un rond rouge qui représente le Soleil."
    ], a: [
      "La Suisse a quatre langues nationales : l'allemand, le français, l'italien et le romanche.",
      "La Bolivie a deux capitales : La Paz, siège du gouvernement, et Sucre, la capitale constitutionnelle.",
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
      "Les chiffres que nous utilisons sont appelés chiffres arabes, mais ils sont nés en Inde.",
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
      "Mickey Mouse a été créé par Walt Disney.",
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
    { q: "Lequel de ces poissons vit en rivière ?", o: ["La truite", "Le thon", "La sardine"], x: "La truite vit en eau douce. Le thon et la sardine vivent en mer.", k: 1 },
    { q: "Lequel de ces animaux est un mammifère ?", o: ["Le dauphin", "Le requin", "Le thon"], x: "Le dauphin respire de l'air et allaite ses petits : c'est un mammifère.", k: 1 },
    { q: "Lequel de ces poissons pêche-t-on en Méditerranée ?", o: ["La dorade", "Le brochet", "La carpe"], x: "La dorade vit en mer. Le brochet et la carpe vivent dans les lacs et les rivières." },
    { q: "Quel est le plus grand animal du monde ?", o: ["La baleine bleue", "L'éléphant", "Le requin blanc"], x: "La baleine bleue peut atteindre près de trente mètres de long.", k: 1 },
    { q: "Quel animal construit des barrages sur les rivières ?", o: ["Le castor", "La loutre", "Le hérisson"], x: "Le castor coupe des branches avec ses dents et bâtit des barrages.", k: 1 },
    { q: "Où le saumon pond-il ses œufs ?", o: ["En rivière", "En pleine mer", "Dans un lac salé"], x: "Le saumon remonte la rivière où il est né pour y pondre." },
    { q: "Quel est le plus long fleuve de France ?", o: ["La Loire", "La Seine", "Le Rhône"], x: "La Loire mesure environ mille kilomètres." },
    { q: "Combien de cœurs a une pieuvre ?", o: ["Trois", "Un", "Deux"], x: "La pieuvre a trois cœurs, et son sang est bleu.", k: 1 },
    { q: "Quel oiseau sait voler en marche arrière ?", o: ["Le colibri", "L'aigle", "Le pigeon"], x: "Le colibri bat des ailes si vite qu'il peut faire du surplace, et même reculer.", k: 1 },
    { q: "Quelle mer borde le sud de la France ?", o: ["La Méditerranée", "La mer du Nord", "La mer Baltique"], x: "La Méditerranée baigne la Provence, l'Occitanie et la Corse.", k: 1 },
    { q: "Quel arbre à aiguilles perd ses aiguilles à l'automne ?", o: ["Le mélèze", "Le sapin", "Le pin"], x: "Le mélèze est un conifère, mais il perd ses aiguilles chaque automne.", d: 3 },
    { q: "Quel est le lac le plus profond du monde ?", o: ["Le lac Baïkal", "Le lac Léman", "Le lac Victoria"], x: "Le lac Baïkal, en Russie, dépasse mille six cents mètres de profondeur.", d: 3 },
    { q: "Combien de pattes a une araignée ?", o: ["Huit", "Six", "Dix"], x: "L'araignée a huit pattes ; les insectes, eux, en ont six.", k: 1 },
    { q: "Quelle planète est la plus proche du Soleil ?", o: ["Mercure", "Vénus", "Mars"], x: "Mercure est la planète la plus proche du Soleil.", k: 1 },
    { q: "En quelle année l'homme a-t-il marché sur la Lune pour la première fois ?", o: ["1969", "1959", "1979"], s: [/soixante neuf|69/, /cinquante neuf|59/, /soixante dix neuf|79/], x: "C'était en mille neuf cent soixante-neuf, avec Neil Armstrong." },
    { q: "Lequel de ces mammifères pond des œufs ?", o: ["L'ornithorynque", "La chauve-souris", "Le dauphin"], x: "L'ornithorynque, en Australie, est un mammifère qui pond des œufs." },
    { q: "Lequel de ces poissons vit dans les lacs et les rivières ?", o: ["Le brochet", "Le mérou", "L'espadon"], x: "Le brochet vit en eau douce. Le mérou et l'espadon vivent en mer.", k: 1 },
    { q: "Quel est le plus grand océan du monde ?", o: ["Le Pacifique", "L'Atlantique", "L'océan Indien"], x: "Le Pacifique est le plus grand et le plus profond des océans.", k: 1 },
    { q: "Comment respirent les poissons ?", o: ["Avec des branchies", "Avec des poumons", "Par la peau seulement"], x: "Les branchies prennent l'oxygène dissous dans l'eau.", k: 1 },
    { q: "Où grandit le têtard ?", o: ["Dans l'eau", "Dans un arbre", "Sous la terre"], x: "Le têtard vit dans l'eau avant de devenir une grenouille.", k: 1 },
    { q: "Quel poisson est surnommé le requin d'eau douce ?", o: ["Le brochet", "La truite", "La carpe"], x: "Le brochet est un grand chasseur des lacs et des rivières." },
    { q: "Qui a peint la Joconde ?", o: ["Léonard de Vinci", "Picasso", "Monet"], x: "Léonard de Vinci l'a peinte au début du seizième siècle.", k: 1 },
    { q: "Quel est le seul mammifère capable de vraiment voler ?", o: ["La chauve-souris", "L'écureuil volant", "Le pingouin"], x: "L'écureuil volant plane seulement ; la chauve-souris, elle, vole vraiment." },
    { q: "Quel est l'animal terrestre le plus rapide ?", o: ["Le guépard", "Le lion", "Le cheval"], x: "Le guépard peut dépasser cent kilomètres heure, sur une courte distance.", k: 1 },
    { q: "Quel animal a une trompe ?", o: ["L'éléphant", "Le rhinocéros", "L'hippopotame"], x: "L'éléphant se sert de sa trompe pour respirer, boire, sentir et attraper sa nourriture.", k: 1 },
    { q: "Combien de bosses a le dromadaire ?", o: ["Une", "Deux", "Trois"], s: [/ (une?|1) /, / (deux|2) /, / (trois|3) /], x: "Le dromadaire a une bosse ; le chameau en a deux.", k: 1 },
    { q: "Que mange surtout le panda géant ?", o: ["Du bambou", "Du poisson", "Des fruits"], x: "Le panda géant passe une grande partie de la journée à mâcher du bambou.", k: 1 },
    { q: "Comment s'appelle le petit de la vache ?", o: ["Le veau", "Le poulain", "L'agneau"], x: "Le veau est le petit de la vache. Le poulain est celui de la jument, l'agneau celui de la brebis.", k: 1 },
    { q: "Comment s'appelle le petit du cheval ?", o: ["Le poulain", "Le chevreau", "Le faon"], x: "Le poulain est le petit du cheval. Le chevreau est celui de la chèvre, le faon celui de la biche.", k: 1 },
    { q: "Quel animal barrit ?", o: ["L'éléphant", "Le cerf", "Le lion"], x: "L'éléphant barrit, le cerf brame, et le lion rugit." },
    { q: "Quel est l'animal le plus haut du monde ?", o: ["La girafe", "L'éléphant", "Le chameau"], x: "Une girafe adulte peut dépasser cinq mètres de haut.", k: 1 },
    { q: "Quel animal d'Australie porte son petit dans une poche ?", o: ["Le kangourou", "Le zèbre", "Le lama"], x: "Le kangourou est un marsupial : son bébé grandit dans la poche de sa maman.", k: 1 },
    { q: "Où vit l'ours polaire ?", o: ["En Arctique", "En Antarctique", "En Afrique"], x: "L'ours polaire vit autour du pôle Nord. Au pôle Sud, il n'y a pas d'ours.", k: 1 },
    { q: "De quelle couleur est la peau de l'ours polaire, sous sa fourrure ?", o: ["Noire", "Blanche", "Rose"], x: "Sa peau est noire, et ses poils ne sont pas vraiment blancs : ils sont transparents." },
    { q: "Combien de temps dure la gestation d'une éléphante ?", o: ["Environ vingt-deux mois", "Environ neuf mois", "Environ quatre mois"], s: [/ (vingt deux|22) /, / (neuf|9) /, / (quatre|4) /], x: "Près de deux ans : c'est la plus longue gestation des mammifères terrestres.", d: 3 },
    { q: "Quel est le plus grand des singes ?", o: ["Le gorille", "Le chimpanzé", "L'orang-outan"], x: "Un gorille mâle peut peser plus de cent cinquante kilos." },
    { q: "Lequel de ces animaux est un marsupial, comme le kangourou ?", o: ["Le koala", "Le panda", "L'ours brun"], x: "Le koala n'est pas un ours : c'est un marsupial, qui porte son petit dans une poche.", k: 1 },
    { q: "Quel animal dort tout l'hiver dans son terrier de montagne ?", o: ["La marmotte", "Le renard", "Le cerf"], x: "La marmotte hiberne pendant plusieurs mois, bien à l'abri sous la terre.", k: 1 },
    { q: "Que mange surtout le hérisson ?", o: ["Des insectes, des vers et des limaces", "Du lait", "Des pommes"], x: "Il ne faut jamais lui donner de lait : il ne le digère pas.", k: 1 },
    { q: "Quel animal est notre plus proche cousin ?", o: ["Le chimpanzé", "Le gorille", "L'orang-outan"], x: "Le chimpanzé et le bonobo sont les plus proches parents de l'être humain." },
    { q: "Comment s'appelle le mâle de la biche ?", o: ["Le cerf", "Le bouc", "Le bélier"], x: "Le cerf est le mâle de la biche. Le bouc est le mâle de la chèvre, le bélier celui de la brebis.", k: 1 },
    { q: "Comment s'appelle la femelle du sanglier ?", o: ["La laie", "La biche", "La hase"], x: "La laie est la femelle du sanglier. La hase est la femelle du lièvre.", d: 3 },
    { q: "Quel animal a une langue bleu foncé ?", o: ["La girafe", "Le lion", "Le zèbre"], x: "La langue de la girafe est bleu foncé, presque noire, et très longue.", d: 3 },
    { q: "Que contiennent les bosses du chameau ?", o: ["De la graisse", "De l'eau", "De l'air"], x: "Ses bosses sont une réserve de graisse, qui lui donne de l'énergie." },
    { q: "Quel prédateur est revenu naturellement en France dans les années quatre-vingt-dix ?", o: ["Le loup", "Le tigre", "Le lion"], x: "Le loup est revenu d'Italie par le massif du Mercantour." },
    { q: "Quel est le plus grand poisson du monde ?", o: ["Le requin-baleine", "Le grand requin blanc", "Le thon rouge"], x: "Le requin-baleine peut dépasser douze mètres, mais il ne mange que du plancton.", k: 1 },
    { q: "Combien de bras a une pieuvre ?", o: ["Huit", "Six", "Dix"], s: [/ (huit|8) /, / (six|6) /, / (dix|10) /], x: "La pieuvre a huit bras. Le calmar, lui, a huit bras et deux longs tentacules.", k: 1 },
    { q: "Quel animal marin crache un nuage d'encre pour s'enfuir ?", o: ["La seiche", "Le crabe", "La moule"], x: "La seiche, la pieuvre et le calmar projettent de l'encre pour se cacher.", k: 1 },
    { q: "Par où respire la baleine ?", o: ["Par un évent sur sa tête", "Avec des branchies", "Par la peau"], x: "La baleine remonte à la surface pour souffler et respirer par son évent.", k: 1 },
    { q: "Quel poisson peut planer au-dessus de l'eau ?", o: ["L'exocet", "La sole", "La carpe"], x: "L'exocet, ou poisson volant, plane grâce à ses grandes nageoires." },
    { q: "Quel poisson plat a ses deux yeux du même côté de la tête ?", o: ["La sole", "Le thon", "La sardine"], x: "La sole vit couchée sur le fond, ses deux yeux tournés vers le haut." },
    { q: "Quel animal marin n'a ni cerveau ni cœur ?", o: ["La méduse", "Le dauphin", "Le phoque"], x: "La méduse est faite presque entièrement d'eau, et n'a ni cerveau ni cœur.", k: 1 },
    { q: "Quel animal habite dans une coquille vide qu'il emprunte ?", o: ["Le bernard-l'ermite", "Le homard", "La crevette"], x: "Le bernard-l'ermite protège son ventre mou dans une coquille, et en change quand il grandit.", k: 1 },
    { q: "Qu'est-ce que le corail ?", o: ["Un animal", "Une plante", "Une pierre"], x: "Le corail est formé de minuscules animaux, les polypes." },
    { q: "Où se trouve la Grande Barrière de corail ?", o: ["En Australie", "En Bretagne", "Au Canada"], x: "Elle s'étend sur plus de deux mille kilomètres au large de l'Australie.", k: 1 },
    { q: "Quel est le plus grand poisson d'eau douce de France ?", o: ["Le silure", "Le brochet", "La truite"], x: "Le silure glane peut dépasser deux mètres et demi de long.", d: 3 },
    { q: "Dans quoi se cache le poisson-clown ?", o: ["Dans une anémone de mer", "Dans une coquille", "Dans le sable"], x: "L'anémone pique les autres poissons, mais pas le poisson-clown.", k: 1 },
    { q: "Que mange surtout la baleine bleue ?", o: ["Du krill", "Des phoques", "Des requins"], x: "Le krill, ce sont de minuscules crevettes. La baleine bleue en avale des tonnes chaque jour." },
    { q: "Quel animal de l'Arctique a deux longues défenses ?", o: ["Le morse", "Le phoque", "Le pingouin"], x: "Le morse s'aide de ses défenses pour se hisser sur la glace.", k: 1 },
    { q: "Quel animal a une longue dent torsadée, comme une corne de licorne ?", o: ["Le narval", "L'espadon", "Le morse"], x: "Le narval vit dans l'Arctique ; sa longue défense est en réalité une dent." },
    { q: "Quel poisson a le nez en forme d'épée ?", o: ["L'espadon", "La raie", "Le mérou"], x: "L'espadon se sert de son long rostre pour frapper ses proies.", k: 1 },
    { q: "Lequel de ces animaux est un crustacé ?", o: ["Le crabe", "La moule", "L'escargot"], x: "Le crabe, la crevette et le homard sont des crustacés. La moule et l'escargot sont des mollusques." },
    { q: "Dans quelle mer flotte-t-on sans aucun effort, tant elle est salée ?", o: ["La mer Morte", "La mer du Nord", "La mer Baltique"], x: "La mer Morte est environ dix fois plus salée que l'océan." },
    { q: "Qu'est-ce qui provoque surtout les marées ?", o: ["La Lune", "Le vent", "Les bateaux"], x: "L'attraction de la Lune, aidée par celle du Soleil, fait monter et descendre la mer.", k: 1 },
    { q: "Quel requin est considéré comme le plus rapide ?", o: ["Le requin mako", "Le requin-baleine", "Le requin-marteau"], x: "Le mako est le sprinteur des requins : il peut dépasser soixante kilomètres heure en pointe.", d: 3 },
    { q: "Comment appelle-t-on un grand groupe de poissons qui nagent ensemble ?", o: ["Un banc", "Une meute", "Un essaim"], x: "Les sardines nagent en bancs de milliers de poissons, pour se protéger.", k: 1 },
    { q: "Chez l'hippocampe, qui porte les bébés ?", o: ["Le papa", "La maman", "Personne"], x: "Le papa hippocampe garde les œufs dans une poche sur son ventre, jusqu'à la naissance.", k: 1 },
    { q: "Lequel de ces poissons vit en eau douce ?", o: ["Le sandre", "Le cabillaud", "Le maquereau"], x: "Le sandre vit dans les lacs et les rivières. Le cabillaud et le maquereau vivent en mer." },
    { q: "Comment appelle-t-on le cabillaud quand il est salé et séché ?", o: ["La morue", "Le hareng", "Le merlu"], x: "Cabillaud et morue désignent le même poisson : frais, on dit cabillaud ; salé et séché, morue.", d: 3 },
    { q: "De quel poisson vient le caviar ?", o: ["De l'esturgeon", "Du saumon", "De la sardine"], x: "Le caviar, ce sont les œufs de l'esturgeon." },
    { q: "Quel poisson fabrique du sable fin en broutant le corail ?", o: ["Le poisson-perroquet", "Le poisson-chat", "Le poisson rouge"], x: "Une partie du sable blanc des plages tropicales vient des poissons-perroquets.", d: 3 },
    { q: "Quel poisson, qu'on croyait disparu depuis les dinosaures, a été retrouvé vivant ?", o: ["Le cœlacanthe", "Le piranha", "Le saumon"], x: "Le cœlacanthe a été redécouvert au large de l'Afrique du Sud, en mille neuf cent trente-huit." },
    { q: "Quel vertébré peut vivre plusieurs siècles ?", o: ["Le requin du Groenland", "Le dauphin", "La sardine"], x: "Selon les scientifiques, le requin du Groenland peut vivre plus de deux cent cinquante ans, un record chez les vertébrés.", d: 3 },
    { q: "À quelle famille appartiennent les orques ?", o: ["Aux dauphins", "Aux requins", "Aux phoques"], x: "L'orque, aussi appelée épaulard, est le plus grand membre de la famille des dauphins." },
    { q: "Quel est le plus grand oiseau du monde ?", o: ["L'autruche", "L'aigle", "Le cygne"], x: "L'autruche peut atteindre deux mètres et demi, et elle ne vole pas.", k: 1 },
    { q: "Quel oiseau pond les plus gros œufs ?", o: ["L'autruche", "La poule", "L'aigle"], x: "Un œuf d'autruche pèse environ autant qu'une vingtaine d'œufs de poule.", k: 1 },
    { q: "Quel oiseau est l'un des symboles de la France ?", o: ["Le coq", "L'aigle", "Le pigeon"], x: "Le coq gaulois est un symbole de la France, notamment dans le sport.", k: 1 },
    { q: "Lequel de ces oiseaux chasse la nuit ?", o: ["La chouette", "Le moineau", "La mouette"], x: "La chouette chasse la nuit grâce à son ouïe très fine et à ses grands yeux.", k: 1 },
    { q: "Quel est l'oiseau le plus rapide en piqué ?", o: ["Le faucon pèlerin", "L'aigle royal", "L'hirondelle"], x: "En piqué, le faucon pèlerin dépasse trois cents kilomètres heure." },
    { q: "Quel oiseau pond ses œufs dans le nid des autres ?", o: ["Le coucou", "La pie", "Le merle"], x: "D'autres oiseaux élèvent le poussin du coucou, sans se rendre compte de rien." },
    { q: "Chez le manchot empereur, qui garde l'œuf au chaud pendant l'hiver ?", o: ["Le papa", "La maman", "Personne"], x: "Le mâle garde l'œuf sur ses pattes pendant environ deux mois, sans manger.", k: 1 },
    { q: "Quel oiseau tape sur les troncs d'arbres avec son bec ?", o: ["Le pic", "La mésange", "Le rouge-gorge"], x: "Le pic cherche des insectes et creuse son nid dans le bois.", k: 1 },
    { q: "De quelle couleur est la gorge du rouge-gorge ?", o: ["Orangée", "Bleue", "Verte"], x: "Malgré son nom, sa gorge est plutôt orangée.", k: 1 },
    { q: "Quels oiseaux migrateurs volent souvent en forme de V ?", o: ["Les oies sauvages", "Les moineaux", "Les pigeons"], x: "En volant en V, chaque oie profite de l'air soulevé par celle de devant et se fatigue moins." },
    { q: "Quel oiseau de Nouvelle-Zélande ne sait pas voler ?", o: ["Le kiwi", "Le toucan", "Le perroquet"], x: "Le kiwi est un petit oiseau sans ailes visibles, devenu un symbole de la Nouvelle-Zélande.", k: 1 },
    { q: "Quel oiseau a un énorme bec très coloré ?", o: ["Le toucan", "Le corbeau", "Le cygne"], x: "Le toucan vit dans les forêts tropicales d'Amérique.", k: 1 },
    { q: "Quel oiseau construit son nid avec de la boue, sous les toits ?", o: ["L'hirondelle", "Le pigeon", "La buse"], x: "L'hirondelle colle des centaines de petites boulettes de boue.", k: 1 },
    { q: "Comment s'appelle le petit de la poule ?", o: ["Le poussin", "Le caneton", "L'ourson"], x: "Le poussin est le petit de la poule. Le caneton est celui de la cane.", k: 1 },
    { q: "Quel oiseau a les plus grandes ailes du monde ?", o: ["L'albatros hurleur", "L'aigle royal", "Le pélican"], x: "Ses ailes déployées peuvent dépasser trois mètres.", d: 3 },
    { q: "Quel oiseau fait la plus longue migration du monde ?", o: ["La sterne arctique", "La cigogne", "Le moineau"], x: "Chaque année, la sterne arctique fait l'aller-retour entre l'Arctique et l'Antarctique." },
    { q: "Quel est le plus petit oiseau du monde ?", o: ["Le colibri d'Hélène", "Le moineau", "La mésange"], x: "Ce colibri de Cuba pèse à peine deux grammes." },
    { q: "Quel grand vautour des montagnes se nourrit surtout d'os ?", o: ["Le gypaète barbu", "Le faucon", "Le corbeau"], x: "Le gypaète lâche les gros os depuis le ciel pour les casser sur les rochers.", d: 3 },
    { q: "Combien de pattes a un insecte ?", o: ["Six", "Huit", "Quatre"], s: [/ (six|6) /, / (huit|8) /, / (quatre|4) /], x: "Tous les insectes ont six pattes. L'araignée, avec huit pattes, n'est pas un insecte.", k: 1 },
    { q: "Que fabriquent les abeilles ?", o: ["Du miel", "Du lait", "De la soie"], x: "Les abeilles transforment le nectar des fleurs en miel.", k: 1 },
    { q: "Quel animal fabrique la soie ?", o: ["Le ver à soie", "La coccinelle", "La fourmi"], x: "Le ver à soie est la chenille d'un papillon, le bombyx du mûrier.", k: 1 },
    { q: "Comment appelle-t-on l'étape entre la chenille et le papillon ?", o: ["La chrysalide", "Le têtard", "La larve de mouche"], x: "Dans la chrysalide, la chenille se transforme complètement.", k: 1 },
    { q: "Quel petit insecte rouge à points noirs mange les pucerons ?", o: ["La coccinelle", "La guêpe", "Le grillon"], x: "Les jardiniers adorent la coccinelle, car elle protège les plantes.", k: 1 },
    { q: "Dans une ruche, qui pond les œufs ?", o: ["La reine", "Les ouvrières", "Les faux bourdons"], x: "Au printemps, la reine peut pondre jusqu'à deux mille œufs par jour.", k: 1 },
    { q: "Quel insecte chante l'été dans le sud de la France ?", o: ["La cigale", "La fourmi", "La coccinelle"], x: "Seuls les mâles chantent, en faisant vibrer de petites membranes de leur ventre.", k: 1 },
    { q: "Quel insecte brille la nuit ?", o: ["Le ver luisant", "La libellule", "Le criquet"], x: "Le ver luisant est en fait un coléoptère : la femelle brille pour attirer le mâle.", k: 1 },
    { q: "Chez les moustiques, qui pique ?", o: ["Seulement les femelles", "Seulement les mâles", "Les deux"], x: "Les femelles ont besoin de sang pour fabriquer leurs œufs. Les mâles se nourrissent de nectar." },
    { q: "Quel insecte aux quatre ailes chasse au-dessus des étangs ?", o: ["La libellule", "La fourmi", "La puce"], x: "La libellule est une redoutable chasseuse de moustiques.", k: 1 },
    { q: "Qu'est-ce qu'une araignée ?", o: ["Un arachnide", "Un insecte", "Un crustacé"], x: "Avec ses huit pattes, l'araignée est un arachnide, comme le scorpion." },
    { q: "Combien d'yeux a une abeille ?", o: ["Cinq", "Deux", "Huit"], s: [/ (cinq|5) /, / (deux|2) /, / (huit|8) /], x: "Deux grands yeux sur les côtés, et trois petits sur le dessus de la tête.", d: 3 },
    { q: "Avec quoi les papillons goûtent-ils ?", o: ["Avec leurs pattes", "Avec leurs ailes", "Avec leurs antennes seulement"], x: "Les papillons ont des capteurs de goût au bout des pattes." },
    { q: "Quel papillon migre du Canada jusqu'au Mexique ?", o: ["Le monarque", "Le paon-du-jour", "La piéride du chou"], x: "Le monarque parcourt des milliers de kilomètres pour passer l'hiver au Mexique.", d: 3 },
    { q: "Quel animal change de couleur ?", o: ["Le caméléon", "Le crocodile", "La tortue"], x: "Le caméléon change de couleur selon son humeur, la lumière ou la température.", k: 1 },
    { q: "Quel animal peut abandonner sa queue pour échapper à un prédateur ?", o: ["Le lézard", "Le chat", "Le serpent"], x: "La queue du lézard continue de bouger un moment, ce qui distrait le prédateur. Puis elle repousse.", k: 1 },
    { q: "Quel est le plus grand reptile du monde ?", o: ["Le crocodile marin", "L'anaconda", "La tortue luth"], x: "Le crocodile marin peut dépasser six mètres de long.", d: 3 },
    { q: "Qu'ont les tortues à la place des dents ?", o: ["Un bec dur", "Des crocs", "Des moustaches"], x: "Les tortues n'ont pas de dents : elles coupent leur nourriture avec un bec corné.", k: 1 },
    { q: "Qu'est-ce qu'une salamandre ?", o: ["Un amphibien", "Un reptile", "Un poisson"], x: "Comme la grenouille, la salamandre est un amphibien : ses petits naissent dans l'eau." },
    { q: "Quelle est la plus grande tortue marine ?", o: ["La tortue luth", "La tortue d'Hermann", "La tortue grecque"], x: "La tortue luth peut dépasser deux mètres, et se nourrit surtout de méduses." },
    { q: "Quel est le plus grand lézard du monde ?", o: ["Le dragon de Komodo", "Le caméléon", "L'iguane"], x: "Le dragon de Komodo, en Indonésie, peut atteindre trois mètres de long." },
    { q: "Avec quoi le serpent sent-il les odeurs ?", o: ["Avec sa langue", "Avec sa queue", "Avec ses écailles"], x: "Le serpent sort sa langue fourchue pour capter les odeurs dans l'air.", k: 1 },
    { q: "Comment dorment les serpents ?", o: ["Les yeux ouverts", "Les yeux fermés", "La tête en bas"], x: "Les serpents n'ont pas de paupières : leurs yeux restent toujours ouverts.", k: 1 },
    { q: "Comment s'appelle le mécanisme qui permet aux plantes de se nourrir grâce à la lumière ?", o: ["La photosynthèse", "La digestion", "L'évaporation"], x: "Grâce à la lumière, les plantes fabriquent du sucre avec de l'eau et du gaz carbonique." },
    { q: "Quel gaz les plantes produisent-elles grâce à la lumière ?", o: ["L'oxygène", "L'hélium", "L'azote"], x: "C'est en partie grâce aux plantes que nous avons de l'oxygène à respirer.", k: 1 },
    { q: "Quel arbre donne des glands ?", o: ["Le chêne", "Le pommier", "Le sapin"], x: "Les glands du chêne nourrissent les écureuils, les geais et les sangliers.", k: 1 },
    { q: "Quel arbre donne des marrons qui ne se mangent pas ?", o: ["Le marronnier d'Inde", "Le châtaignier", "Le noyer"], x: "Les marrons d'Inde sont toxiques. Ceux qu'on grille sont en fait des châtaignes." },
    { q: "Quelle grande fleur jaune se tourne vers le Soleil ?", o: ["Le tournesol", "La tulipe", "La rose"], x: "Les jeunes tournesols suivent le Soleil pendant la journée.", k: 1 },
    { q: "D'où vient surtout le sucre fabriqué en France ?", o: ["De la betterave", "De la carotte", "De la pomme de terre"], x: "En France, on cultive la betterave sucrière. Ailleurs, le sucre vient souvent de la canne à sucre." },
    { q: "Que sont les champignons ?", o: ["Ni des plantes ni des animaux", "Des plantes", "Des animaux"], x: "Les champignons forment un règne à part du monde vivant." },
    { q: "Quelle feuille d'arbre est dessinée sur le drapeau du Canada ?", o: ["La feuille d'érable", "La feuille de chêne", "La feuille de palmier"], x: "Au Canada, on récolte aussi la sève de l'érable pour faire du sirop.", k: 1 },
    { q: "Quelle partie de la plante puise l'eau dans le sol ?", o: ["Les racines", "Les fleurs", "Les feuilles"], x: "Les racines boivent l'eau et les sels minéraux de la terre.", k: 1 },
    { q: "Pour un botaniste, qu'est-ce que la tomate ?", o: ["Un fruit", "Une racine", "Une tige"], x: "La tomate contient les graines de la plante : c'est donc un fruit." },
    { q: "Quelle plante pleine de piquants pousse dans le désert ?", o: ["Le cactus", "Le nénuphar", "Le muguet"], x: "Le cactus garde de l'eau dans sa tige pour survivre à la sécheresse.", k: 1 },
    { q: "Quelle plante fait partie de celles qui poussent le plus vite au monde ?", o: ["Le bambou", "Le chêne", "Le cactus"], x: "Certains bambous poussent de près d'un mètre en une seule journée.", k: 1 },
    { q: "Quelle fleur est un symbole des Pays-Bas ?", o: ["La tulipe", "La lavande", "Le coquelicot"], x: "Au printemps, d'immenses champs de tulipes colorent les Pays-Bas.", k: 1 },
    { q: "Quelle région française est célèbre pour ses champs de lavande ?", o: ["La Provence", "La Bretagne", "La Normandie"], x: "En été, la lavande colore de violet les plateaux de Provence.", k: 1 },
    { q: "De quelle plante la vanille est-elle le fruit ?", o: ["D'une orchidée", "D'un palmier", "D'un cactus"], x: "La gousse de vanille est le fruit d'une orchidée grimpante." },
    { q: "De quelle fleur vient le safran ?", o: ["D'un crocus", "D'une rose", "D'une tulipe"], x: "Il faut des milliers de fleurs de crocus pour obtenir un peu de safran." },
    { q: "Quelle plante carnivore referme ses feuilles sur les insectes ?", o: ["La dionée", "Le pissenlit", "Le lierre"], x: "La dionée, aussi appelée attrape-mouche, se referme en une fraction de seconde." },
    { q: "Quelle est la capitale de la France ?", o: ["Paris", "Lyon", "Marseille"], x: "Paris est la capitale et la plus grande ville de France.", k: 1 },
    { q: "Quelle est la plus haute montagne de France ?", o: ["Le mont Blanc", "Le puy de Dôme", "Le mont Ventoux"], x: "Le mont Blanc, dans les Alpes, culmine à environ quatre mille huit cents mètres.", k: 1 },
    { q: "Quels cours d'eau se rejoignent à Lyon ?", o: ["Le Rhône et la Saône", "La Seine et la Marne", "La Loire et le Cher"], x: "Le Rhône et la Saône se rejoignent au sud de Lyon, au confluent." },
    { q: "Quelle île française est surnommée l'île de Beauté ?", o: ["La Corse", "La Sardaigne", "La Sicile"], x: "La Corse est une île française de la Méditerranée. La Sardaigne et la Sicile sont italiennes.", k: 1 },
    { q: "Dans quelle ville a lieu le célèbre festival du film, chaque printemps ?", o: ["Cannes", "Brest", "Lille"], x: "Le festival de Cannes récompense les films par la Palme d'or." },
    { q: "Quelles montagnes séparent la France de l'Espagne ?", o: ["Les Pyrénées", "Les Alpes", "Les Vosges"], x: "Les Pyrénées s'étendent de l'Atlantique à la Méditerranée.", k: 1 },
    { q: "Où se trouve la dune du Pilat, la plus haute d'Europe ?", o: ["En Gironde", "En Bretagne", "En Provence"], x: "Près d'Arcachon, elle dépasse cent mètres de haut." },
    { q: "Quelle est la deuxième ville de France par le nombre d'habitants ?", o: ["Marseille", "Bordeaux", "Strasbourg"], x: "Marseille, grand port de la Méditerranée, est la deuxième ville de France." },
    { q: "Dans quelle région se trouve le Mont-Saint-Michel ?", o: ["En Normandie", "En Alsace", "En Provence"], x: "Le Mont-Saint-Michel est en Normandie, tout près de la Bretagne.", k: 1 },
    { q: "Quelle mer borde le nord de la Bretagne ?", o: ["La Manche", "La Méditerranée", "La mer Baltique"], x: "La Manche sépare la France de l'Angleterre.", k: 1 },
    { q: "Quel célèbre volcan endormi domine Clermont-Ferrand ?", o: ["Le puy de Dôme", "Le Vésuve", "L'Etna"], x: "Le puy de Dôme fait partie de la chaîne des Puys, en Auvergne. Le Vésuve et l'Etna sont en Italie." },
    { q: "Quelle île française se trouve dans l'océan Indien ?", o: ["La Réunion", "La Martinique", "La Corse"], x: "La Réunion abrite le piton de la Fournaise, un volcan très actif. La Martinique est dans la mer des Caraïbes." },
    { q: "Dans quelle ville se trouve le siège officiel du Parlement européen ?", o: ["Strasbourg", "Lyon", "Lille"], x: "Le Parlement européen se réunit à Strasbourg, en Alsace." },
    { q: "Quel est le plus grand lac naturel entièrement français ?", o: ["Le lac du Bourget", "Le lac Léman", "Le lac d'Annecy"], x: "Le lac du Bourget est en Savoie. Le lac Léman, plus grand, est partagé avec la Suisse." },
    { q: "Où la Seine prend-elle sa source ?", o: ["En Bourgogne", "En Normandie", "Dans les Alpes"], x: "La Seine naît sur le plateau de Langres, en Bourgogne, et se jette dans la Manche." },
    { q: "Quel grand fleuve marque une partie de la frontière entre la France et l'Allemagne ?", o: ["Le Rhin", "La Loire", "La Garonne"], x: "Le Rhin longe l'Alsace avant de rejoindre la mer du Nord." },
    { q: "Pourquoi surnomme-t-on la France l'Hexagone ?", o: ["Pour sa forme à six côtés", "Pour ses six fleuves", "Pour ses six montagnes"], x: "La carte de la France métropolitaine ressemble à un hexagone, une figure à six côtés.", k: 1 },
    { q: "Quelle est la capitale de l'Italie ?", o: ["Rome", "Milan", "Venise"], x: "Rome est la capitale de l'Italie. Le Vatican se trouve en plein cœur de la ville.", k: 1 },
    { q: "Quelle est la capitale de l'Espagne ?", o: ["Madrid", "Barcelone", "Séville"], x: "Madrid se trouve au centre de l'Espagne.", k: 1 },
    { q: "Quelle est la capitale du Japon ?", o: ["Tokyo", "Pékin", "Séoul"], x: "Tokyo est la capitale du Japon. Pékin est celle de la Chine, Séoul celle de la Corée du Sud.", k: 1 },
    { q: "Quelle est la capitale de l'Australie ?", o: ["Canberra", "Sydney", "Melbourne"], x: "Ce n'est pas Sydney : Canberra a été construite exprès pour être la capitale.", d: 3 },
    { q: "Quelle est la capitale du Canada ?", o: ["Ottawa", "Toronto", "Montréal"], x: "Ottawa est la capitale, même si Toronto et Montréal sont plus grandes." },
    { q: "Quelle est la capitale du Portugal ?", o: ["Lisbonne", "Porto", "Madrid"], x: "Lisbonne est construite sur des collines, au bord du Tage." },
    { q: "Quel est le plus grand désert chaud du monde ?", o: ["Le Sahara", "Le désert de Gobi", "Le Kalahari"], x: "Le Sahara couvre une grande partie du nord de l'Afrique. L'Antarctique, lui, est un désert froid encore plus grand.", k: 1 },
    { q: "Quel est le plus grand pays du monde ?", o: ["La Russie", "Le Canada", "La Chine"], x: "La Russie s'étend de l'Europe jusqu'au bout de l'Asie.", k: 1 },
    { q: "Quel pays a la forme d'une botte ?", o: ["L'Italie", "L'Espagne", "La Grèce"], x: "Sur une carte, l'Italie ressemble à une botte qui donne un coup de pied à la Sicile.", k: 1 },
    { q: "Quel est le plus petit pays du monde ?", o: ["Le Vatican", "Monaco", "Le Luxembourg"], x: "Le Vatican se trouve au cœur de Rome. Monaco est le deuxième plus petit.", k: 1 },
    { q: "Sur quel continent se trouve l'Égypte ?", o: ["L'Afrique", "L'Amérique", "L'Océanie"], x: "L'Égypte est au nord-est de l'Afrique, traversée par le Nil.", k: 1 },
    { q: "Dans quelle chaîne de montagnes se trouve l'Everest ?", o: ["L'Himalaya", "Les Andes", "Les Alpes"], x: "L'Himalaya est la plus haute chaîne de montagnes du monde.", k: 1 },
    { q: "Quelle chaîne de montagnes longe l'ouest de l'Amérique du Sud ?", o: ["Les Andes", "Les Rocheuses", "L'Atlas"], x: "Les Andes forment la plus longue chaîne de montagnes à l'air libre." },
    { q: "Quel océan sépare l'Europe de l'Amérique ?", o: ["L'Atlantique", "Le Pacifique", "L'océan Indien"], x: "Christophe Colomb a traversé l'Atlantique en mille quatre cent quatre-vingt-douze.", k: 1 },
    { q: "Où se trouvent les chutes du Niagara ?", o: ["Entre le Canada et les États-Unis", "Au Brésil", "En Australie"], x: "Les chutes du Niagara sont à la frontière entre le Canada et les États-Unis." },
    { q: "Quel grand fleuve traverse l'Égypte ?", o: ["Le Nil", "L'Amazone", "Le Danube"], x: "Le Nil a permis la naissance de la civilisation égyptienne.", k: 1 },
    { q: "Dans quelle ville se trouve la statue de la Liberté ?", o: ["New York", "Washington", "Los Angeles"], x: "Elle a été offerte par la France aux États-Unis.", k: 1 },
    { q: "Dans quelle ville se trouve Big Ben ?", o: ["Londres", "Berlin", "Dublin"], x: "Big Ben est le surnom de la grosse cloche de la tour du palais de Westminster.", k: 1 },
    { q: "Quel fleuve traverse ou longe le plus grand nombre de pays ?", o: ["Le Danube", "Le Nil", "La Seine"], x: "Le Danube traverse ou longe dix pays d'Europe.", d: 3 },
    { q: "Quel pays compte plus de dix-sept mille îles ?", o: ["L'Indonésie", "L'Irlande", "Madagascar"], x: "L'Indonésie, en Asie du Sud-Est, est le plus grand archipel du monde.", d: 3 },
    { q: "Quelle île est surnommée la terre de glace et de feu ?", o: ["L'Islande", "La Sicile", "La Corse"], x: "L'Islande est couverte de volcans et de glaciers." },
    { q: "Quel pays possède les plus longues côtes du monde ?", o: ["Le Canada", "La France", "L'Égypte"], x: "Avec ses milliers d'îles, le Canada a les plus longues côtes de la planète." },
    { q: "Quelle est la plus grande planète du système solaire ?", o: ["Jupiter", "Saturne", "La Terre"], x: "Jupiter est si grande qu'on pourrait y loger plus de mille Terres.", k: 1 },
    { q: "Quelle planète est surnommée la planète rouge ?", o: ["Mars", "Vénus", "Jupiter"], x: "Mars est recouverte d'une poussière rouge, riche en fer.", k: 1 },
    { q: "Quelle planète est célèbre pour ses grands anneaux ?", o: ["Saturne", "Mercure", "Mars"], x: "Les anneaux de Saturne sont faits de glace et de poussières.", k: 1 },
    { q: "Combien de planètes tournent autour du Soleil ?", o: ["Huit", "Neuf", "Sept"], s: [/ (huit|8) /, / (neuf|9) /, / (sept|7) /], x: "Depuis deux mille six, Pluton est classée planète naine. Il reste donc huit planètes.", k: 1 },
    { q: "Qu'est-ce que le Soleil ?", o: ["Une étoile", "Une planète", "Une comète"], x: "Le Soleil est une étoile, comme celles qu'on voit briller la nuit.", k: 1 },
    { q: "Comment s'appelle notre galaxie ?", o: ["La Voie lactée", "Andromède", "La Grande Ourse"], x: "La Voie lactée contient des centaines de milliards d'étoiles. La Grande Ourse est une constellation.", k: 1 },
    { q: "Qui a été le premier humain à voyager dans l'espace ?", o: ["Youri Gagarine", "Neil Armstrong", "Thomas Pesquet"], x: "Youri Gagarine a fait le tour de la Terre en mille neuf cent soixante et un." },
    { q: "Quelle est la planète la plus chaude du système solaire ?", o: ["Vénus", "Mercure", "Mars"], x: "Son épaisse atmosphère piège la chaleur : il y fait plus de quatre cents degrés." },
    { q: "Combien de temps met la Lune pour faire le tour de la Terre ?", o: ["Environ un mois", "Un jour", "Un an"], x: "La Lune fait le tour de la Terre en un peu moins d'un mois.", k: 1 },
    { q: "Quel astronaute français a séjourné dans la Station spatiale internationale ?", o: ["Thomas Pesquet", "Neil Armstrong", "Youri Gagarine"], x: "Thomas Pesquet y a même été le premier commandant français.", k: 1 },
    { q: "Quelle est l'étoile la plus proche de la Terre ?", o: ["Le Soleil", "Proxima du Centaure", "L'étoile Polaire"], x: "Eh oui, c'est le Soleil ! Juste après vient Proxima du Centaure." },
    { q: "Quelle direction indique l'étoile Polaire ?", o: ["Le nord", "Le sud", "L'est"], x: "Depuis des siècles, les marins repèrent le nord grâce à l'étoile Polaire." },
    { q: "Sur quelle planète se trouve le plus haut volcan connu du système solaire ?", o: ["Mars", "La Terre", "Vénus"], x: "Le mont Olympe, sur Mars, est plus de deux fois plus haut que l'Everest." },
    { q: "Sur quelle planète une journée dure-t-elle plus longtemps qu'une année ?", o: ["Vénus", "Jupiter", "Mars"], x: "Vénus tourne très lentement sur elle-même : sa journée est plus longue que son année.", d: 3 },
    { q: "Quel est le plus grand organe du corps humain ?", o: ["La peau", "Le foie", "Le cerveau"], x: "La peau recouvre et protège tout notre corps." },
    { q: "Combien de dents a un adulte, avec les dents de sagesse ?", o: ["Trente-deux", "Vingt", "Quarante"], s: [/ (trente deux|32) /, / (vingt|20) /, / (quarante|40) /], x: "Un adulte peut avoir trente-deux dents. Un enfant a vingt dents de lait.", k: 1 },
    { q: "Quel organe pompe le sang dans tout le corps ?", o: ["Le cœur", "Les poumons", "L'estomac"], x: "Le cœur est un muscle qui bat sans jamais s'arrêter.", k: 1 },
    { q: "Quel est l'os le plus long du corps ?", o: ["Le fémur", "L'humérus", "La colonne vertébrale"], x: "Le fémur se trouve dans la cuisse." },
    { q: "Où se trouve le plus petit os du corps ?", o: ["Dans l'oreille", "Dans le pied", "Dans le nez"], x: "L'étrier, dans l'oreille, mesure à peine quelques millimètres.", d: 3 },
    { q: "Avec quel sens perçoit-on les odeurs ?", o: ["L'odorat", "Le toucher", "L'ouïe"], x: "Le nez nous permet de sentir les odeurs : c'est l'odorat.", k: 1 },
    { q: "Que transportent les globules rouges ?", o: ["L'oxygène", "Les sons", "Les pensées"], x: "Les globules rouges apportent l'oxygène à tout le corps." },
    { q: "À quoi servent les poumons ?", o: ["À respirer", "À digérer", "À voir"], x: "Les poumons font entrer l'oxygène dans le sang.", k: 1 },
    { q: "Quelle partie de l'œil lui donne sa couleur ?", o: ["L'iris", "La pupille", "La paupière"], x: "L'iris peut être bleu, vert ou marron. La pupille, au centre, est toujours noire." },
    { q: "Quel organe contrôle tout notre corps ?", o: ["Le cerveau", "Le cœur", "L'estomac"], x: "Le cerveau commande nos mouvements, nos pensées et nos souvenirs.", k: 1 },
    { q: "Quel roi de France était surnommé le Roi-Soleil ?", o: ["Louis Quatorze", "Henri Quatre", "François Premier"], s: [/ (louis quatorze|louis 14|quatorze|14) /, / (henri|quatre|4) /, / (francois|premier|1er) /], x: "Louis Quatorze a fait agrandir le château de Versailles." },
    { q: "En quelle année a eu lieu la prise de la Bastille ?", o: ["1789", "1515", "1914"], s: [/quatre vingt neuf|89/, /quinze cent quinze|cinq cent quinze|1515/, /neuf cent quatorze|1914/], x: "C'était le quatorze juillet mille sept cent quatre-vingt-neuf, au début de la Révolution française." },
    { q: "Quel navigateur a traversé l'Atlantique jusqu'aux Amériques en mille quatre cent quatre-vingt-douze ?", o: ["Christophe Colomb", "Magellan", "Vasco de Gama"], x: "Christophe Colomb pensait arriver en Asie : il a atteint les îles des Caraïbes.", k: 1 },
    { q: "Quel empereur a été battu à Waterloo ?", o: ["Napoléon", "Charlemagne", "Jules César"], x: "La bataille de Waterloo, en Belgique, a eu lieu en mille huit cent quinze." },
    { q: "Qui était Vercingétorix ?", o: ["Un chef gaulois", "Un empereur romain", "Un pharaon"], x: "Vercingétorix a uni les Gaulois contre Jules César.", k: 1 },
    { q: "Quel peuple a construit les pyramides de Gizeh ?", o: ["Les Égyptiens", "Les Romains", "Les Grecs"], x: "Les grandes pyramides ont été construites par les Égyptiens, il y a plus de quatre mille ans.", k: 1 },
    { q: "Quelle a été la première femme à recevoir un prix Nobel ?", o: ["Marie Curie", "Simone Veil", "George Sand"], x: "Marie Curie en a même reçu deux : en physique, puis en chimie." },
    { q: "Quel mur est tombé en mille neuf cent quatre-vingt-neuf ?", o: ["Le mur de Berlin", "La Grande Muraille de Chine", "Le mur d'Hadrien"], x: "La chute du mur de Berlin a permis la réunification de l'Allemagne." },
    { q: "Quel empereur a été couronné à Rome, en l'an huit cent ?", o: ["Charlemagne", "Clovis", "Napoléon"], x: "Charlemagne a régné sur une grande partie de l'Europe de l'Ouest.", d: 3 },
    { q: "Quelle héroïne a aidé à libérer Orléans au quinzième siècle ?", o: ["Jeanne d'Arc", "Marie Curie", "Marie-Antoinette"], x: "Jeanne d'Arc n'avait que dix-sept ans environ.", k: 1 },
    { q: "À quelle époque vivaient les chevaliers dans les châteaux forts ?", o: ["Au Moyen Âge", "À la Préhistoire", "Au vingtième siècle"], x: "Le Moyen Âge a duré environ mille ans.", k: 1 },
    { q: "Quel célèbre paquebot a coulé lors de son premier voyage, après avoir heurté un iceberg ?", o: ["Le Titanic", "Le Queen Mary", "Le France"], x: "Le Titanic a coulé en mille neuf cent douze, dans l'Atlantique Nord.", k: 1 },
    { q: "D'où venaient les Vikings ?", o: ["De Scandinavie", "D'Égypte", "D'Italie"], x: "Les Vikings, les hommes du Nord, ont donné son nom à la Normandie." },
    { q: "Qui a peint les animaux de la grotte de Lascaux ?", o: ["Les hommes préhistoriques", "Les Romains", "Les Gaulois"], x: "Ces peintures, en Dordogne, ont été faites il y a des milliers d'années.", k: 1 },
    { q: "Dans quelle ville se trouvait le siège de l'Empire romain ?", o: ["Rome", "Athènes", "Paris"], x: "Les Romains ont aussi conquis la Gaule, avec Jules César.", k: 1 },
    { q: "Où l'écriture est-elle apparue, il y a plus de cinq mille ans ?", o: ["En Mésopotamie", "En Australie", "En Islande"], x: "La Mésopotamie se trouvait à peu près dans l'Irak d'aujourd'hui.", d: 3 },
    { q: "À quelle température l'eau gèle-t-elle ?", o: ["Zéro degré", "Dix degrés", "Cent degrés"], s: [/ (zero|0) /, / (dix|10) /, / (cent|100) /], x: "En dessous de zéro degré, l'eau se transforme en glace.", k: 1 },
    { q: "À quelle température l'eau bout-elle, au bord de la mer ?", o: ["Cent degrés", "Cinquante degrés", "Mille degrés"], s: [/ (cent|100) /, / (cinquante|50) /, / (mille|1000) /], x: "En montagne, elle bout à une température un peu plus basse.", k: 1 },
    { q: "Combien de couleurs compte-t-on traditionnellement dans l'arc-en-ciel ?", o: ["Sept", "Cinq", "Dix"], s: [/ (sept|7) /, / (cinq|5) /, / (dix|10) /], x: "Rouge, orange, jaune, vert, bleu, indigo et violet.", k: 1 },
    { q: "Qu'est-ce qui va le plus vite ?", o: ["La lumière", "Le son", "Le vent"], x: "C'est pour ça qu'on voit l'éclair avant d'entendre le tonnerre.", k: 1 },
    { q: "Quel métal est liquide à température ambiante ?", o: ["Le mercure", "Le fer", "L'or"], x: "Le mercure était autrefois utilisé dans les thermomètres.", d: 3 },
    { q: "Quel savant a décrit la gravitation, en pensant, dit-on, à une pomme qui tombe ?", o: ["Isaac Newton", "Albert Einstein", "Galilée"], x: "Newton a compris que la même force fait tomber les pommes et tourner la Lune autour de la Terre." },
    { q: "Quel gaz est le plus abondant dans l'air ?", o: ["L'azote", "L'oxygène", "Le gaz carbonique"], x: "L'air contient environ soixante-dix-huit pour cent d'azote, et vingt et un pour cent d'oxygène." },
    { q: "Qu'est-ce qu'un aimant attire ?", o: ["Le fer", "Le bois", "Le plastique"], x: "Un aimant attire le fer, mais pas le bois ni le plastique.", k: 1 },
    { q: "Combien de côtés a un hexagone ?", o: ["Six", "Cinq", "Huit"], s: [/ (six|6) /, / (cinq|5) /, / (huit|8) /], x: "Un hexagone a six côtés, comme les alvéoles des abeilles.", k: 1 },
    { q: "Quel est l'élément le plus abondant de l'Univers ?", o: ["L'hydrogène", "Le fer", "Le carbone"], x: "Les étoiles, comme le Soleil, sont faites surtout d'hydrogène.", d: 3 },
    { q: "Avec quoi fabrique-t-on le verre ?", o: ["Avec du sable", "Avec du bois", "Avec du sel"], x: "On chauffe du sable à très haute température, jusqu'à ce qu'il fonde." },
    { q: "Quelle est la vitesse de la lumière, environ ?", o: ["Trois cent mille kilomètres par seconde", "Trois cents kilomètres heure", "Mille kilomètres par seconde"], x: "En une seconde, la lumière pourrait faire plus de sept fois le tour de la Terre." },
    { q: "Combien de joueurs une équipe de football a-t-elle sur le terrain ?", o: ["Onze", "Neuf", "Quinze"], s: [/ (onze|11) /, / (neuf|9) /, / (quinze|15) /], x: "Onze joueurs, dont un gardien de but.", k: 1 },
    { q: "Avec quel ballon joue-t-on au rugby ?", o: ["Un ballon ovale", "Un ballon rond", "Une petite balle"], x: "Le ballon ovale rebondit de façon imprévisible.", k: 1 },
    { q: "Quelle est la couleur du maillot du premier au classement du Tour de France ?", o: ["Jaune", "Vert", "Rouge"], x: "Le maillot jaune récompense le premier du classement général.", k: 1 },
    { q: "Tous les combien d'années ont lieu les Jeux olympiques d'été ?", o: ["Tous les quatre ans", "Tous les ans", "Tous les dix ans"], x: "Les Jeux olympiques d'été et d'hiver ont lieu chacun tous les quatre ans, en alternance tous les deux ans.", k: 1 },
    { q: "Combien d'anneaux compte le drapeau olympique ?", o: ["Cinq", "Trois", "Sept"], s: [/ (cinq|5) /, / (trois|3) /, / (sept|7) /], x: "Cinq anneaux entrelacés, symbole de l'union des continents.", k: 1 },
    { q: "Quel tournoi de tennis se joue sur terre battue, à Paris ?", o: ["Roland-Garros", "Wimbledon", "L'US Open"], x: "Roland-Garros porte le nom d'un aviateur français." },
    { q: "Dans quel sport utilise-t-on un volant ?", o: ["Le badminton", "Le tennis", "Le golf"], x: "Au badminton, on se renvoie un volant avec une raquette.", k: 1 },
    { q: "Au judo, de quelle couleur est la ceinture des débutants ?", o: ["Blanche", "Noire", "Rouge"], x: "On commence avec la ceinture blanche, puis on progresse de couleur en couleur.", k: 1 },
    { q: "Au basket, combien de points vaut un panier marqué de très loin ?", o: ["Trois", "Deux", "Cinq"], s: [/ (trois|3) /, / (deux|2) /, / (cinq|5) /], x: "Derrière la ligne des trois points, le panier en vaut trois." },
    { q: "Quel sport se joue avec des clubs et une petite balle qu'on envoie dans des trous ?", o: ["Le golf", "Le hockey", "Le baseball"], x: "Au golf, il faut mettre la balle dans le trou en le moins de coups possible.", k: 1 },
    { q: "Quelle distance mesure un marathon ?", o: ["Environ quarante-deux kilomètres", "Environ dix kilomètres", "Environ cent kilomètres"], s: [/ (quarante deux|42) /, / (dix|10) /, / (cent|100) /], x: "Exactement quarante-deux kilomètres et cent quatre-vingt-quinze mètres." },
    { q: "Comment s'appelle la petite boule qu'on vise à la pétanque ?", o: ["Le cochonnet", "Le palet", "La quille"], x: "La pétanque est née à La Ciotat, en Provence.", k: 1 },
    { q: "Qui est à l'origine des Jeux olympiques modernes ?", o: ["Pierre de Coubertin", "Louis Pasteur", "Gustave Eiffel"], x: "Ce Français a relancé les Jeux olympiques, à la fin du dix-neuvième siècle." },
    { q: "Combien de joueurs compte une équipe de rugby à quinze sur le terrain ?", o: ["Quinze", "Onze", "Sept"], s: [/ (quinze|15) /, / (onze|11) /, / (sept|7) /], x: "Comme son nom l'indique ! Il existe aussi un rugby à sept.", k: 1 },
    { q: "Combien de cordes a une guitare classique ?", o: ["Six", "Quatre", "Douze"], s: [/ (six|6) /, / (quatre|4) /, / (douze|12) /], x: "Une guitare classique a six cordes.", k: 1 },
    { q: "Quel compositeur a écrit ses plus grandes œuvres alors qu'il était devenu presque sourd ?", o: ["Beethoven", "Mozart", "Vivaldi"], x: "Beethoven a composé sa Neuvième Symphonie en étant presque totalement sourd." },
    { q: "Quel compositeur, enfant prodige, est né à Salzbourg ?", o: ["Mozart", "Chopin", "Bach"], x: "Mozart composait déjà de petits morceaux à cinq ans." },
    { q: "Qui a peint les célèbres Nymphéas ?", o: ["Claude Monet", "Pablo Picasso", "Van Gogh"], x: "Monet a peint les nénuphars de son jardin de Giverny." },
    { q: "Qui a écrit Les Misérables ?", o: ["Victor Hugo", "Émile Zola", "Molière"], x: "Victor Hugo a aussi écrit Notre-Dame de Paris." },
    { q: "Qui a écrit la fable Le Corbeau et le Renard ?", o: ["Jean de La Fontaine", "Charles Perrault", "Molière"], x: "La Fontaine a écrit des centaines de fables avec des animaux.", k: 1 },
    { q: "Qui a écrit Le Petit Prince ?", o: ["Antoine de Saint-Exupéry", "Jules Verne", "Victor Hugo"], x: "Saint-Exupéry était aussi aviateur.", k: 1 },
    { q: "Qui a écrit Vingt mille lieues sous les mers ?", o: ["Jules Verne", "Alexandre Dumas", "Victor Hugo"], x: "Dans ce roman, le capitaine Nemo explore les océans à bord du Nautilus." },
    { q: "Quel instrument a quatre-vingt-huit touches ?", o: ["Le piano", "La guitare", "La flûte"], x: "Un piano classique a cinquante-deux touches blanches et trente-six noires.", k: 1 },
    { q: "Dans quel musée peut-on voir la Joconde ?", o: ["Le Louvre", "Le musée d'Orsay", "Le centre Pompidou"], x: "Le Louvre, à Paris, est l'un des musées les plus visités au monde.", k: 1 },
    { q: "Combien de notes compte la gamme do, ré, mi, fa, sol, la, si ?", o: ["Sept", "Huit", "Cinq"], s: [/ (sept|7) /, / (huit|8) /, / (cinq|5) /], x: "Sept notes, puis on recommence au do suivant.", k: 1 },
    { q: "Qui a écrit les contes de Cendrillon et du Petit Chaperon rouge ?", o: ["Charles Perrault", "Jean de La Fontaine", "Victor Hugo"], x: "Charles Perrault a publié ses contes à la fin du dix-septième siècle." },
    { q: "Lequel de ces instruments est un instrument à vent ?", o: ["La flûte", "Le violon", "Le tambour"], x: "On souffle dans la flûte. Le violon est à cordes, le tambour à percussion.", k: 1 },
    { q: "Quel mouvement de peinture doit son nom à un tableau de Monet ?", o: ["L'impressionnisme", "Le cubisme", "Le surréalisme"], x: "Le tableau s'appelle Impression, soleil levant." },
    { q: "Quel sculpteur français a imaginé la statue de la Liberté ?", o: ["Auguste Bartholdi", "Auguste Rodin", "Gustave Courbet"], x: "Gustave Eiffel en a conçu la structure intérieure.", d: 3 },
    { q: "De quel pays vient la pizza ?", o: ["L'Italie", "L'Espagne", "La Grèce"], x: "La pizza vient de Naples, en Italie.", k: 1 },
    { q: "Quel est l'ingrédient principal du pain ?", o: ["La farine", "Le riz", "Le sucre"], x: "Le pain est fait de farine, d'eau, de sel et de levure.", k: 1 },
    { q: "Avec quoi fabrique-t-on le chocolat ?", o: ["Les fèves de cacao", "Les grains de café", "Les noisettes"], x: "Les fèves de cacao poussent dans les fruits du cacaoyer.", k: 1 },
    { q: "Avec quel lait fabrique-t-on le roquefort ?", o: ["Du lait de brebis", "Du lait de vache", "Du lait de chèvre"], x: "Le roquefort est affiné dans des caves naturelles de l'Aveyron." },
    { q: "Quel fruit sert à faire le cidre ?", o: ["La pomme", "La fraise", "La banane"], x: "Le cidre est une spécialité de Normandie et de Bretagne.", k: 1 },
    { q: "Quel fruit sert à faire le guacamole ?", o: ["L'avocat", "La banane", "La mangue"], x: "Le guacamole est une recette mexicaine à base d'avocat écrasé.", k: 1 },
    { q: "De quel pays viennent les sushis ?", o: ["Du Japon", "De la Chine", "De l'Inde"], x: "Les sushis associent du riz vinaigré et, souvent, du poisson cru.", k: 1 },
    { q: "Dans quoi pousse souvent le riz ?", o: ["Dans des rizières inondées", "Dans les arbres", "Dans le désert"], x: "Le riz aime avoir les pieds dans l'eau.", k: 1 },
    { q: "Quelle région française est célèbre pour sa choucroute ?", o: ["L'Alsace", "La Bretagne", "La Provence"], x: "La choucroute est faite de chou fermenté." },
    { q: "Quelle ville a donné son nom à une moutarde célèbre ?", o: ["Dijon", "Nice", "Lille"], x: "La moutarde de Dijon est connue dans le monde entier." },
    { q: "Avec quoi les abeilles fabriquent-elles le miel ?", o: ["Avec le nectar des fleurs", "Avec de l'eau de pluie", "Avec des feuilles"], x: "Les abeilles butinent le nectar, puis le transforment en miel dans la ruche.", k: 1 },
    { q: "D'où vient la pomme de terre ?", o: ["D'Amérique du Sud", "D'Europe", "D'Afrique"], x: "Elle vient des Andes. Parmentier en a fait la promotion en France au dix-huitième siècle." },
    { q: "Quel légume fait pleurer quand on le coupe ?", o: ["L'oignon", "La carotte", "La courgette"], x: "En le coupant, l'oignon libère un gaz qui irrite les yeux.", k: 1 },
    { q: "De quelle couleur étaient souvent les carottes autrefois ?", o: ["Violettes ou jaunes", "Bleues", "Noires et blanches"], x: "Les carottes orange se sont imposées bien plus tard." },
    { q: "Où récolte-t-on le célèbre sel de Guérande ?", o: ["Dans des marais salants", "Dans une mine", "Dans un lac de montagne"], x: "Il est récolté à la main, en Loire-Atlantique." },
    { q: "Qui a inventé le cinématographe ?", o: ["Les frères Lumière", "Les frères Montgolfier", "Les frères Grimm"], x: "Les frères Lumière ont présenté leurs films à Paris, en mille huit cent quatre-vingt-quinze.", k: 1 },
    { q: "Qui a inventé l'écriture pour les aveugles, qu'on lit avec les doigts ?", o: ["Louis Braille", "Louis Pasteur", "Louis Lumière"], x: "Louis Braille, devenu aveugle enfant, a inventé son alphabet à l'adolescence.", k: 1 },
    { q: "Qui a mis au point le vaccin contre la rage ?", o: ["Louis Pasteur", "Marie Curie", "Isaac Newton"], x: "Pasteur l'a mis au point en mille huit cent quatre-vingt-cinq." },
    { q: "Qui a fait voler les premières montgolfières ?", o: ["Les frères Montgolfier", "Les frères Lumière", "Les frères Wright"], x: "C'était en France, en mille sept cent quatre-vingt-trois.", k: 1 },
    { q: "Qui a mis au point l'imprimerie à caractères mobiles en Europe ?", o: ["Gutenberg", "Galilée", "Léonard de Vinci"], x: "Gutenberg l'a mise au point vers mille quatre cent cinquante." },
    { q: "Quel savant a découvert des lunes autour de Jupiter grâce à sa lunette ?", o: ["Galilée", "Pasteur", "Gutenberg"], x: "Galilée a observé quatre lunes de Jupiter, en mille six cent dix.", d: 3 },
    { q: "Quel médecin français a inventé le stéthoscope ?", o: ["René Laennec", "Louis Pasteur", "Claude Bernard"], x: "Laennec l'a inventé en mille huit cent seize, d'abord avec un simple rouleau de papier.", d: 3 },
    { q: "Quelle invention s'inspire des fleurs de bardane qui s'accrochent aux poils ?", o: ["Le velcro", "La fermeture éclair", "Le bouton"], x: "Un ingénieur suisse a eu l'idée en observant les poils de son chien." },
    { q: "Qui a réalisé la plus ancienne photographie connue ?", o: ["Nicéphore Niépce", "Louis Daguerre", "Auguste Lumière"], x: "Niépce l'a réalisée vers mille huit cent vingt-sept, depuis sa fenêtre.", d: 3 },
    { q: "Quelle invention a plus de cinq mille ans ?", o: ["La roue", "Le vélo", "L'horloge à pendule"], x: "La roue a été inventée il y a plus de cinq mille ans.", k: 1 },
    { q: "Quel est le plus grand des félins ?", o: ["Le tigre", "Le lion", "Le jaguar"], x: "Le tigre est le plus grand de tous les félins.", k: 1 },
    { q: "Quel félin vit en groupe ?", o: ["Le lion", "Le tigre", "Le léopard"], x: "Le lion vit en troupe. Le tigre et le léopard vivent seuls.", k: 1 },
    { q: "Chez les lions, qui chasse le plus souvent ?", o: ["Les lionnes", "Les lions", "Les lionceaux"], x: "Les lionnes chassent souvent en équipe.", k: 1 },
    { q: "Quel félin aime l'eau et nage très bien ?", o: ["Le tigre", "Le guépard", "Le lynx"], x: "Le tigre se baigne volontiers, surtout quand il fait chaud." },
    { q: "Comment s'appelle le petit du lion ?", o: ["Le lionceau", "Le faon", "Le marcassin"], x: "Le faon est le petit de la biche, le marcassin celui du sanglier.", k: 1 },
    { q: "Quel félin a des touffes de poils au bout des oreilles ?", o: ["Le lynx", "Le puma", "Le guépard"], x: "Ces petits pinceaux de poils sont la signature du lynx." },
    { q: "Quel félin a la morsure la plus puissante par rapport à sa taille ?", o: ["Le jaguar", "Le lion", "Le tigre"], x: "Le jaguar peut percer la carapace d'une tortue.", d: 3 },
    { q: "Qu'est-ce qu'une panthère noire ?", o: ["Un léopard ou un jaguar très foncé", "Une espèce de félin à part", "Un croisement de lion et de tigre"], x: "Ses taches existent toujours : on les voit à la lumière.", d: 3 },
    { q: "Quel félin hisse ses proies dans les arbres ?", o: ["Le léopard", "Le lion", "Le guépard"], x: "Ainsi, les lions et les hyènes ne peuvent pas les lui voler." },
    { q: "Lequel de ces félins ne sait pas rugir ?", o: ["Le puma", "Le lion", "Le jaguar"], x: "Le puma miaule, siffle et pousse des cris perçants, mais il ne rugit pas.", d: 3 },
    { q: "Quel est le plus grand félin sauvage d'Europe ?", o: ["Le lynx boréal", "Le chat forestier", "Le léopard des neiges"], x: "On trouve le lynx boréal en France, notamment dans le Jura. Le léopard des neiges vit en Asie." },
    { q: "Quel félin ne peut pas rentrer complètement ses griffes ?", o: ["Le guépard", "Le tigre", "Le lynx"], x: "Ses griffes l'aident à accrocher le sol, comme des crampons.", d: 3 },
    { q: "Sous quel autre nom connaît-on le puma ?", o: ["Le couguar", "L'ocelot", "Le caracal"], x: "Le puma, ou couguar, vit du Canada jusqu'au sud de l'Amérique du Sud.", d: 3 },
    { q: "Quel félin s'enroule dans sa longue queue comme dans une écharpe ?", o: ["Le léopard des neiges", "Le lynx", "Le serval"], x: "Il vit dans les hautes montagnes d'Asie, où il fait très froid.", d: 3 },
    { q: "Sur quel continent vit le tigre à l'état sauvage ?", o: ["En Asie", "En Afrique", "En Amérique"], x: "Il n'y a pas de tigres sauvages en Afrique : seulement en Asie.", k: 1 },
    { q: "De quel animal descend le chat domestique ?", o: ["Du chat sauvage d'Afrique", "Du lynx", "Du serval"], x: "Il a été apprivoisé il y a environ dix mille ans, au Proche-Orient.", d: 3 },
    { q: "Quel est le plus grand félin d'Amérique ?", o: ["Le jaguar", "Le puma", "L'ocelot"], x: "Le jaguar vit surtout dans les forêts d'Amérique du Sud." },
    { q: "Quel animal de la savane a des rayures noires et blanches ?", o: ["Le zèbre", "Le gnou", "L'antilope"], x: "Chaque zèbre a des rayures différentes.", k: 1 },
    { q: "Quel arbre géant de la savane stocke de l'eau dans son tronc ?", o: ["Le baobab", "Le sapin", "Le chêne"], x: "Le baobab garde de l'eau pour la saison sèche.", k: 1 },
    { q: "Où l'hippopotame passe-t-il ses journées ?", o: ["Dans l'eau", "Dans les arbres", "Dans un terrier"], x: "Il se protège ainsi du soleil, et sort brouter la nuit.", k: 1 },
    { q: "De quoi est faite la corne du rhinocéros ?", o: ["De kératine, comme nos ongles", "D'os", "D'ivoire"], x: "La kératine est aussi la matière de nos cheveux et de nos ongles." },
    { q: "Quels animaux font la grande migration annuelle entre la Tanzanie et le Kenya ?", o: ["Les gnous", "Les girafes", "Les rhinocéros"], x: "Plus d'un million de gnous migrent chaque année, accompagnés de zèbres." },
    { q: "Quel éléphant a les plus grandes oreilles ?", o: ["L'éléphant d'Afrique", "L'éléphant d'Asie", "Ils ont les mêmes"], x: "Il les agite comme des éventails pour se rafraîchir." },
    { q: "Comment le phacochère broute-t-il l'herbe rase ?", o: ["À genoux sur ses pattes avant", "Couché sur le dos", "Debout sur ses pattes arrière"], x: "Il a même des callosités sur les genoux.", d: 3 },
    { q: "Comment se nourrit la hyène tachetée ?", o: ["Elle chasse une grande partie de ses proies", "Seulement de cadavres", "Seulement d'herbe"], x: "Contrairement à sa réputation, la hyène tachetée est une excellente chasseuse.", d: 3 },
    { q: "Dans quel parc de Tanzanie a lieu la grande migration des gnous ?", o: ["Le Serengeti", "Le parc Kruger", "Yellowstone"], x: "Le parc Kruger est en Afrique du Sud, Yellowstone aux États-Unis.", d: 3 },
    { q: "Quel oiseau de la savane court très vite mais ne vole pas ?", o: ["L'autruche", "L'aigle", "Le vautour"], x: "L'autruche peut courir à environ soixante-dix kilomètres heure.", k: 1 },
    { q: "Quel singe roux vit à Bornéo et à Sumatra ?", o: ["L'orang-outan", "Le gorille", "Le babouin"], x: "L'orang-outan passe presque toute sa vie dans les arbres.", k: 1 },
    { q: "Que signifie le mot orang-outan ?", o: ["Homme de la forêt", "Singe roux", "Grand-père des arbres"], x: "Le mot vient du malais." },
    { q: "Qu'utilisent les chimpanzés pour attraper les termites ?", o: ["Un bâton", "Un caillou", "Une plume"], x: "Ils glissent une brindille dans la termitière, puis lèchent les termites accrochées.", k: 1 },
    { q: "Dans quel pays vit le bonobo, et nulle part ailleurs ?", o: ["La République démocratique du Congo", "Le Kenya", "L'Indonésie"], x: "Le bonobo vit au sud du fleuve Congo.", d: 3 },
    { q: "Chez les bonobos, qui domine plutôt le groupe ?", o: ["Les femelles", "Les mâles", "Les plus jeunes"], x: "Contrairement aux chimpanzés, les bonobos vivent dans des groupes dominés par les femelles.", d: 3 },
    { q: "Comment se déplace le gibbon ?", o: ["En se balançant de branche en branche", "En sautant comme un kangourou", "En rampant"], x: "Avec ses très longs bras, le gibbon est un acrobate des arbres.", k: 1 },
    { q: "Lequel de ces singes n'a pas de queue ?", o: ["Le gibbon", "Le babouin", "Le ouistiti"], x: "Comme les grands singes, le gibbon n'a pas de queue.", d: 3 },
    { q: "Quel est le plus grand des singes à queue ?", o: ["Le mandrill", "Le babouin", "Le macaque"], x: "Le mandrill a un visage rouge et bleu très reconnaissable.", d: 3 },
    { q: "Quel singe se baigne dans des sources chaudes en hiver ?", o: ["Le macaque japonais", "Le gorille", "Le ouistiti"], x: "Ces macaques vivent dans des montagnes enneigées." },
    { q: "Quel singe d'Amérique du Sud pousse des cris qu'on entend de très loin ?", o: ["Le singe hurleur", "Le chimpanzé", "Le babouin"], x: "Son cri peut porter à plusieurs kilomètres.", k: 1 },
    { q: "Quel petit singe d'Amérique du Sud tient presque dans une main ?", o: ["Le ouistiti", "Le gorille", "L'orang-outan"], x: "Le ouistiti pygmée pèse à peine une centaine de grammes.", k: 1 },
    { q: "Combien pèse environ un ouistiti pygmée adulte ?", o: ["Une centaine de grammes", "Environ un kilo", "Environ cinq kilos"], s: [/ (centaine|cent|100) /, / (un kilo|1 kilo|kilo) /, / (cinq|5) /], x: "C'est l'un des plus petits singes du monde.", d: 3 },
    { q: "Lequel de ces animaux est un grand singe ?", o: ["Le chimpanzé", "Le babouin", "Le macaque"], x: "Les grands singes sont le gorille, le chimpanzé, le bonobo et l'orang-outan. Le babouin et le macaque ont une queue.", d: 3 },
    { q: "Quel singe d'Afrique vit en grandes troupes, avec un museau allongé comme celui d'un chien ?", o: ["Le babouin", "Le gibbon", "L'orang-outan"], x: "Les babouins vivent dans les savanes et les montagnes d'Afrique." },
    { q: "Comment les gibbons marquent-ils leur territoire ?", o: ["En chantant en duo", "En tambourinant sur les arbres", "En creusant le sol"], x: "Le mâle et la femelle chantent ensemble, souvent le matin.", d: 3 },
    { q: "Pourquoi les singes s'épouillent-ils entre eux ?", o: ["Pour se nettoyer et rester amis", "Pour se battre", "Pour jouer à cache-cache"], x: "L'épouillage renforce les liens dans le groupe.", k: 1 },
    { q: "Sur quelle île vivent naturellement les lémuriens ?", o: ["Madagascar", "La Réunion", "La Corse"], x: "Les lémuriens ne vivent nulle part ailleurs à l'état sauvage.", k: 1 },
    { q: "Pourquoi certaines grenouilles de la jungle ont-elles des couleurs très vives ?", o: ["Pour prévenir qu'elles sont toxiques", "Pour se cacher", "Pour attirer les oiseaux"], x: "Leurs couleurs disent aux prédateurs : attention, je suis dangereuse !", k: 1 },
    { q: "Quel est le serpent le plus lourd du monde ?", o: ["L'anaconda vert", "Le python réticulé", "Le cobra royal"], x: "L'anaconda est le plus lourd ; le python réticulé est le plus long.", d: 3 },
    { q: "Quel est le plus long serpent du monde ?", o: ["Le python réticulé", "L'anaconda vert", "Le mamba noir"], x: "Le python réticulé peut dépasser six mètres. L'anaconda, lui, est plus lourd.", d: 3 },
    { q: "Quel est le plus gros rongeur du monde ?", o: ["Le capybara", "Le castor", "Le rat musqué"], x: "Le capybara vit près des rivières d'Amérique du Sud." },
    { q: "Que cultivent les fourmis coupe-feuilles dans leur nid ?", o: ["Des champignons", "Des fleurs", "Des graines de blé"], x: "Les feuilles découpées servent d'engrais à leur jardin de champignons.", d: 3 },
    { q: "Comment appelle-t-on l'étage le plus haut de la forêt tropicale ?", o: ["La canopée", "La clairière", "Le sous-bois"], x: "Une grande partie des animaux de la jungle vit dans la canopée." },
    { q: "Quelle matière vient de la sève d'un arbre tropical, l'hévéa ?", o: ["Le caoutchouc", "Le plastique", "Le nylon"], x: "On recueille le latex de l'hévéa pour fabriquer du caoutchouc naturel." },
    { q: "Dans quelle forêt vit le paresseux ?", o: ["La forêt tropicale d'Amérique", "La forêt de Brocéliande", "La taïga de Sibérie"], x: "Le paresseux vit dans les arbres de la forêt tropicale.", k: 1 },
    { q: "Quel insecte ressemble à une brindille ?", o: ["Le phasme", "La coccinelle", "L'abeille"], x: "Le phasme est un champion du camouflage.", k: 1 },
    { q: "Quel insecte peut tourner la tête pour regarder derrière lui ?", o: ["La mante religieuse", "La fourmi", "Le papillon"], x: "La mante religieuse guette ses proies sans bouger, puis attaque très vite." },
    { q: "Quel insecte s'oriente grâce à la Voie lactée ?", o: ["Le bousier", "La mouche", "Le moustique"], x: "Ce scarabée roule sa boule bien droit grâce à la lumière des étoiles.", d: 3 },
    { q: "Combien d'ailes a une mouche ?", o: ["Deux", "Quatre", "Six"], s: [/ (deux|2) /, / (quatre|4) /, / (six|6) /], x: "La plupart des insectes ont quatre ailes, mais la mouche n'en a que deux.", d: 3 },
    { q: "Comment s'appelle la science qui étudie les insectes ?", o: ["L'entomologie", "L'ornithologie", "L'ichtyologie"], x: "L'ornithologie étudie les oiseaux, l'ichtyologie les poissons.", d: 3 },
    { q: "Avec quoi les abeilles construisent-elles les alvéoles de la ruche ?", o: ["Avec de la cire", "Avec de la boue", "Avec du bois"], x: "Les abeilles fabriquent la cire avec des glandes de leur ventre.", k: 1 },
    { q: "Que mangent surtout les termites ?", o: ["Du bois", "De la viande", "Des fruits"], x: "Les termites digèrent le bois grâce à des microbes qui vivent dans leur ventre." },
    { q: "Quel animal porte sa maison sur son dos ?", o: ["L'escargot", "La limace", "Le ver de terre"], x: "L'escargot se cache dans sa coquille quand il fait trop sec.", k: 1 },
    { q: "Comment s'appelle le petit du loup ?", o: ["Le louveteau", "Le renardeau", "Le lionceau"], x: "Le renardeau est le petit du renard.", k: 1 },
    { q: "Quel animal surnomme-t-on le roi des animaux ?", o: ["Le lion", "Le tigre", "Le gorille"], x: "Avec sa crinière, le lion est le symbole de la force et du courage.", k: 1 },
    { q: "Comment appelle-t-on un animal qui mange de tout ?", o: ["Omnivore", "Herbivore", "Carnivore"], x: "L'herbivore mange des plantes, le carnivore de la viande, l'omnivore un peu de tout." },
    { q: "Quel animal, qui n'est pas un primate, a des empreintes digitales presque identiques aux nôtres ?", o: ["Le koala", "Le panda", "Le raton laveur"], x: "Même au microscope, les empreintes du koala ressemblent beaucoup aux nôtres.", d: 3 },
    { q: "À part l'ornithorynque, quel mammifère pond des œufs ?", o: ["L'échidné", "Le tatou", "Le pangolin"], x: "L'ornithorynque et l'échidné sont des monotrèmes : des mammifères qui pondent.", d: 3 },
    { q: "Quel mammifère est couvert d'écailles ?", o: ["Le pangolin", "Le hérisson", "Le porc-épic"], x: "Le pangolin se roule en boule, protégé par ses écailles.", d: 3 },
    { q: "En combien de compartiments l'estomac de la vache est-il divisé ?", o: ["Quatre", "Deux", "Six"], s: [/ (quatre|4) /, / (deux|2) /, / (six|6) /], x: "La panse, le bonnet, le feuillet et la caillette.", d: 3 },
    { q: "Quel animal peut dormir debout ?", o: ["Le cheval", "Le chien", "Le chat"], x: "Le cheval peut somnoler debout, grâce à un système qui bloque ses pattes.", k: 1 },
    { q: "Quel est le plus petit océan ?", o: ["L'océan Arctique", "L'océan Indien", "L'océan Atlantique"], x: "L'océan Arctique entoure le pôle Nord." },
    { q: "Quel est le plus long fleuve d'Europe ?", o: ["La Volga", "Le Danube", "Le Rhin"], x: "La Volga coule en Russie et se jette dans la mer Caspienne.", d: 3 },
    { q: "Dans quelle mer se jette le Danube ?", o: ["La mer Noire", "La mer du Nord", "La Méditerranée"], x: "Le Danube forme un grand delta en Roumanie avant d'atteindre la mer Noire.", d: 3 },
    { q: "Quel fleuve a le plus grand débit du monde ?", o: ["L'Amazone", "Le Nil", "Le Mississippi"], x: "L'Amazone rejette à elle seule environ un cinquième de l'eau douce versée dans les océans." },
    { q: "Comment appelle-t-on l'endroit où un fleuve rejoint la mer ?", o: ["L'embouchure", "La source", "Le méandre"], x: "La source est le début du cours d'eau, l'embouchure sa fin.", k: 1 },
    { q: "Comment appelle-t-on l'endroit où naît une rivière ?", o: ["La source", "L'embouchure", "L'estuaire"], x: "Une source peut être un simple filet d'eau qui sort de terre.", k: 1 },
    { q: "Comment appelle-t-on un cours d'eau qui se jette dans un autre ?", o: ["Un affluent", "Un estuaire", "Un delta"], x: "La Marne, par exemple, est un affluent de la Seine." },
    { q: "Quel détroit relie la Méditerranée à l'océan Atlantique ?", o: ["Le détroit de Gibraltar", "Le Bosphore", "Le détroit de Béring"], x: "Il sépare l'Espagne du Maroc." },
    { q: "Quel détroit sépare l'Asie de l'Amérique ?", o: ["Le détroit de Béring", "Le détroit de Magellan", "Le détroit de Gibraltar"], x: "Il ne mesure qu'environ quatre-vingts kilomètres de large.", d: 3 },
    { q: "Quel canal relie la Méditerranée à la mer Rouge ?", o: ["Le canal de Suez", "Le canal de Panama", "Le canal du Midi"], x: "Il évite aux bateaux de faire le tour de l'Afrique." },
    { q: "Quel canal relie l'Atlantique au Pacifique ?", o: ["Le canal de Panama", "Le canal de Suez", "Le canal de Corinthe"], x: "Il traverse l'Amérique centrale." },
    { q: "Quel fleuve traverse Bordeaux ?", o: ["La Garonne", "La Dordogne", "La Loire"], x: "La Garonne rejoint ensuite la Dordogne pour former l'estuaire de la Gironde." },
    { q: "Quel fleuve traverse Londres ?", o: ["La Tamise", "Le Rhin", "La Seine"], x: "La Tamise passe au pied de Big Ben." },
    { q: "Quel fleuve traverse Rome ?", o: ["Le Tibre", "L'Arno", "Le Pô"], x: "L'Arno traverse Florence, et le Pô le nord de l'Italie.", d: 3 },
    { q: "Combien de doigts avons-nous en tout, aux deux mains ?", o: ["Dix", "Huit", "Douze"], s: [/ (dix|10) /, / (huit|8) /, / (douze|12) /], x: "Cinq doigts à chaque main, pouces compris.", k: 1 },
    { q: "Que protège le crâne ?", o: ["Le cerveau", "Le cœur", "L'estomac"], x: "Le crâne est une boîte en os autour du cerveau. Le cœur est protégé par les côtes.", k: 1 },
    { q: "Combien de litres de sang un adulte a-t-il environ ?", o: ["Environ cinq litres", "Environ un litre", "Environ vingt litres"], s: [/ (cinq|5) /, / (un|1) litre/, / (vingt|20) /], x: "Environ cinq litres, qui font le tour du corps en une minute environ." },
    { q: "Quel organe peut repousser en partie quand on en retire un morceau ?", o: ["Le foie", "Le cœur", "Le cerveau"], x: "Le foie a une capacité de régénération étonnante.", d: 3 },
    { q: "Quel organe fabrique l'insuline ?", o: ["Le pancréas", "Le foie", "La thyroïde"], x: "L'insuline régule le sucre dans le sang.", d: 3 },
    { q: "Combien de vertèbres compte notre cou ?", o: ["Sept", "Douze", "Cinq"], s: [/ (sept|7) /, / (douze|12) /, / (cinq|5) /], x: "Sept vertèbres cervicales, exactement comme la girafe.", d: 3 },
    { q: "Combien de cavités compte le cœur humain ?", o: ["Quatre", "Deux", "Trois"], s: [/ (quatre|4) /, / (deux|2) /, / (trois|3) /], x: "Deux oreillettes et deux ventricules.", d: 3 },
    { q: "Quel sens utilise-t-on avec les oreilles ?", o: ["L'ouïe", "La vue", "Le goût"], x: "Les oreilles servent à entendre, et aussi à garder l'équilibre.", k: 1 },
    { q: "Quel groupe sanguin peut donner ses globules rouges à tout le monde ?", o: ["O négatif", "AB positif", "A positif"], s: [/ o negatif /, / ab positif /, / a positif /], x: "On l'appelle le donneur universel.", d: 3 },
    { q: "Quelle zone du cerveau, importante pour la mémoire, porte le nom d'un poisson ?", o: ["L'hippocampe", "La sole", "La raie"], x: "Elle doit son nom à sa forme, qui rappelle celle de l'hippocampe.", d: 3 },
    { q: "Combien avons-nous de cheveux sur la tête, environ ?", o: ["Environ cent mille", "Environ dix mille", "Environ un million"], s: [/ (cent mille|100000|100 000) /, / (dix mille|10000|10 000) /, / million /], x: "Et on en perd des dizaines chaque jour, qui repoussent." },
    { q: "Où se fait surtout la digestion des aliments ?", o: ["Dans l'estomac et l'intestin", "Dans les poumons", "Dans le cerveau"], x: "Les aliments sont transformés pour que le corps puisse s'en nourrir.", k: 1 },
    { q: "Quelle vitamine notre peau fabrique-t-elle grâce au soleil ?", o: ["La vitamine D", "La vitamine C", "La vitamine A"], s: [/vitamine (d|de|des|dé) /, /vitamine (c|ce|se|ces) /, /vitamine a /], x: "La vitamine D aide à fixer le calcium dans les os.", d: 3 },
    { q: "Qui a découvert la pénicilline ?", o: ["Alexander Fleming", "Louis Pasteur", "Marie Curie"], x: "Fleming l'a découverte presque par hasard, dans une boîte de culture oubliée." },
    { q: "En quelle année Fleming a-t-il découvert la pénicilline ?", o: ["1928", "1898", "1945"], s: [/vingt huit|1928|28/, /quatre vingt dix huit|1898|98/, /quarante cinq|1945|45/], x: "C'était en mille neuf cent vingt-huit, à Londres.", d: 3 },
    { q: "Quels éléments Marie et Pierre Curie ont-ils découverts ?", o: ["Le polonium et le radium", "L'oxygène et l'azote", "Le fer et le cuivre"], x: "Le polonium doit son nom à la Pologne, pays natal de Marie Curie." },
    { q: "D'où vient le nom du polonium ?", o: ["De la Pologne", "Du pôle Nord", "D'un savant nommé Polon"], x: "Marie Curie a voulu rendre hommage à son pays natal.", d: 3 },
    { q: "Qui a lancé la première expédition autour du monde, sans pouvoir la terminer ?", o: ["Magellan", "Christophe Colomb", "Jacques Cartier"], x: "Magellan est mort aux Philippines ; une partie de son équipage a terminé le voyage.", d: 3 },
    { q: "Quel navigateur a atteint l'Inde par la mer, en contournant l'Afrique ?", o: ["Vasco de Gama", "Magellan", "Christophe Colomb"], x: "Il est arrivé en Inde en mille quatre cent quatre-vingt-dix-huit.", d: 3 },
    { q: "Qui a proposé que la Terre tourne autour du Soleil ?", o: ["Copernic", "Ptolémée", "Aristote"], x: "Ptolémée et Aristote plaçaient au contraire la Terre au centre de l'Univers.", d: 3 },
    { q: "Pour quels travaux Einstein a-t-il reçu le prix Nobel ?", o: ["L'effet photoélectrique", "La relativité", "La bombe atomique"], x: "Contrairement à ce qu'on croit souvent, ce n'était pas pour la relativité.", d: 3 },
    { q: "Qui a mis au point le premier vaccin, contre la variole ?", o: ["Edward Jenner", "Louis Pasteur", "Alexander Fleming"], x: "Jenner l'a mis au point à la fin du dix-huitième siècle. Pasteur, lui, a créé le vaccin contre la rage.", d: 3 },
    { q: "Qui a rangé les éléments chimiques dans un célèbre tableau ?", o: ["Dmitri Mendeleïev", "Antoine Lavoisier", "Isaac Newton"], x: "Il avait même laissé des cases vides pour des éléments qu'on ne connaissait pas encore.", d: 3 },
    { q: "À quel chimiste français attribue-t-on la formule : rien ne se perd, rien ne se crée, tout se transforme ?", o: ["Antoine Lavoisier", "Louis Pasteur", "Pierre Curie"], x: "Lavoisier est considéré comme le père de la chimie moderne.", d: 3 },
    { q: "Qui a atteint le premier le pôle Sud ?", o: ["Roald Amundsen", "Robert Scott", "Ernest Shackleton"], x: "Le Norvégien Amundsen y est arrivé en mille neuf cent onze, quelques semaines avant Scott.", d: 3 },
    { q: "Quel Français a mis au point le scaphandre autonome moderne, avec Émile Gagnan ?", o: ["Jacques-Yves Cousteau", "Jules Verne", "Éric Tabarly"], x: "Le commandant Cousteau a ensuite fait découvrir les fonds marins au monde entier." },
    { q: "Qui a construit le premier phonographe, une machine à enregistrer les sons ?", o: ["Thomas Edison", "Gutenberg", "Galilée"], x: "Edison l'a présenté en mille huit cent soixante-dix-sept." },
    { q: "Qui a expliqué l'évolution des espèces par la sélection naturelle ?", o: ["Charles Darwin", "Isaac Newton", "Louis Pasteur"], x: "Darwin a publié L'Origine des espèces en mille huit cent cinquante-neuf." },
    { q: "Quel explorateur français a remonté le fleuve Saint-Laurent, au Canada, au seizième siècle ?", o: ["Jacques Cartier", "Samuel de Champlain", "La Pérouse"], x: "Champlain, lui, a fondé Québec au début du dix-septième siècle.", d: 3 },
    { q: "Qui a été le premier homme à marcher sur la Lune ?", o: ["Neil Armstrong", "Buzz Aldrin", "Youri Gagarine"], x: "Buzz Aldrin l'a suivi quelques minutes plus tard.", k: 1 },
    { q: "Qui a inventé le Web ?", o: ["Tim Berners-Lee", "Bill Gates", "Steve Jobs"], x: "Il l'a inventé au CERN, près de Genève.", d: 3 },
    { q: "Qui a inventé le paratonnerre ?", o: ["Benjamin Franklin", "Thomas Edison", "Alessandro Volta"], x: "Franklin a étudié la foudre au dix-huitième siècle." },
    { q: "Qui a inventé la pile électrique ?", o: ["Alessandro Volta", "André-Marie Ampère", "Thomas Edison"], x: "Volta l'a inventée en mille huit cent ; le volt porte son nom.", d: 3 },
    { q: "Quel savant français a inventé une machine à calculer à dix-neuf ans ?", o: ["Blaise Pascal", "René Descartes", "Voltaire"], x: "On l'appelle la Pascaline.", d: 3 },
    { q: "Qui a inventé la dynamite ?", o: ["Alfred Nobel", "Louis Pasteur", "Thomas Edison"], x: "Sa fortune a servi à créer les prix Nobel." },
    { q: "Pourquoi la glace flotte-t-elle sur l'eau ?", o: ["Elle est plus légère que l'eau liquide", "Elle est pleine de sel", "Le vent la pousse"], x: "En gelant, l'eau prend plus de place : la glace est donc moins dense." },
    { q: "Quel gaz fait monter les ballons de fête ?", o: ["L'hélium", "L'oxygène", "Le gaz carbonique"], x: "L'hélium est plus léger que l'air.", k: 1 },
    { q: "Quel est le matériau naturel le plus dur ?", o: ["Le diamant", "Le granit", "Le quartz"], x: "Le diamant est fait de carbone pur." },
    { q: "Vers quelle température l'eau de mer gèle-t-elle ?", o: ["Vers moins deux degrés", "À zéro degré", "Vers plus deux degrés"], s: [/moins (deux|2)/, / (zero|0) /, /plus (deux|2)/], x: "Le sel abaisse la température à laquelle l'eau gèle.", d: 3 },
    { q: "Que devient le son dans le vide de l'espace ?", o: ["Il ne se propage pas", "Il va plus vite", "Il devient plus aigu"], x: "Le son a besoin d'air, d'eau ou de matière pour voyager." },
    { q: "Quel métal ne rouille jamais ?", o: ["L'or", "Le fer", "L'acier ordinaire"], x: "C'est pour ça que les bijoux en or restent brillants." },
    { q: "Qui a montré avec un prisme que la lumière blanche contient toutes les couleurs ?", o: ["Isaac Newton", "Galilée", "Albert Einstein"], x: "Le prisme décompose la lumière, comme le font les gouttes de pluie dans un arc-en-ciel.", d: 3 },
    { q: "Quel savant a donné son nom à l'unité de force ?", o: ["Isaac Newton", "James Watt", "André-Marie Ampère"], x: "Le watt mesure la puissance, l'ampère l'intensité du courant.", d: 3 },
    { q: "Quelle unité mesure l'intensité du courant électrique ?", o: ["L'ampère", "Le volt", "Le watt"], x: "Le volt mesure la tension, le watt la puissance.", d: 3 },
    { q: "Quelle couleur obtient-on en mélangeant de la peinture bleue et jaune ?", o: ["Du vert", "Du violet", "De l'orange"], x: "Le violet vient du bleu et du rouge, l'orange du rouge et du jaune.", k: 1 },
    { q: "Lequel de ces objets conduit l'électricité ?", o: ["Une cuillère en métal", "Une règle en bois", "Une paille en plastique"], x: "Les métaux conduisent l'électricité ; le bois et le plastique l'isolent.", k: 1 },
    { q: "Quel gaz notre corps produit-il et rejette-t-il en respirant ?", o: ["Le gaz carbonique", "L'oxygène", "L'hélium"], x: "Nous inspirons de l'oxygène, et nous rejetons du gaz carbonique." },
    { q: "À quelle vitesse le son voyage-t-il dans l'air, environ ?", o: ["Trois cent quarante mètres par seconde", "Trois mille mètres par seconde", "Trente mètres par seconde"], s: [/ (trois cent quarante|340) /, / (trois mille|3000|3 000) /, / (trente|30) /], x: "C'est environ un kilomètre toutes les trois secondes : de quoi calculer à quelle distance tombe la foudre.", d: 3 },
    { q: "De quoi est faite une molécule d'eau ?", o: ["D'hydrogène et d'oxygène", "De carbone et d'azote", "De sel et d'hélium"], x: "Deux atomes d'hydrogène et un atome d'oxygène." },
    { q: "Comment appelle-t-on la roche fondue qui sort d'un volcan ?", o: ["La lave", "Le sable", "La glace"], x: "La lave peut dépasser mille degrés.", k: 1 },
    { q: "Comment s'appelle la partie la plus profonde de la Terre ?", o: ["Le noyau", "Le manteau", "La croûte"], x: "On trouve de l'extérieur vers l'intérieur : la croûte, le manteau, puis le noyau." },
    { q: "Comment appelle-t-on le lent déplacement des continents ?", o: ["La tectonique des plaques", "L'érosion", "La photosynthèse"], x: "Les continents bougent de quelques centimètres par an." },
    { q: "Combien de cellules compte environ le corps humain ?", o: ["Des dizaines de milliers de milliards", "Quelques milliers", "Quelques millions"], x: "Des dizaines de milliers de milliards de cellules travaillent ensemble.", d: 3 },
    { q: "Quelle molécule porte notre information génétique ?", o: ["L'ADN", "L'hémoglobine", "L'amidon"], x: "L'ADN contient le plan de fabrication de chaque être vivant." },
    { q: "En général, qui sont les plus petits ?", o: ["Les virus", "Les bactéries", "Ils ont la même taille"], x: "Les virus sont en général bien plus petits que les bactéries.", d: 3 },
    { q: "Comment s'appelle une trace d'être vivant très ancien conservée dans la pierre ?", o: ["Un fossile", "Un cristal", "Un météore"], x: "Les fossiles nous font connaître les dinosaures.", k: 1 },
    { q: "Pourquoi l'Himalaya grandit-il encore ?", o: ["L'Inde pousse contre l'Asie", "La neige s'y accumule", "Des volcans y entrent en éruption"], x: "Les montagnes gagnent quelques millimètres par an.", d: 3 },
    { q: "Quelle partie des cellules végétales réalise la photosynthèse ?", o: ["Le chloroplaste", "La mitochondrie", "Le noyau"], x: "La mitochondrie, elle, produit l'énergie de la cellule.", d: 3 },
    { q: "Comment s'appelle le pigment vert des plantes ?", o: ["La chlorophylle", "La mélanine", "L'hémoglobine"], x: "La mélanine colore notre peau, l'hémoglobine notre sang." },
    { q: "Que transforment les éoliennes en électricité ?", o: ["La force du vent", "La force des vagues", "La chaleur du sol"], x: "Le vent fait tourner les pales, qui entraînent un générateur.", k: 1 },
    { q: "Que transforment les panneaux solaires en électricité ?", o: ["La lumière du Soleil", "Le bruit", "La pluie"], x: "Même par temps nuageux, ils produisent un peu d'électricité.", k: 1 },
    { q: "Combien de chiffres différents le langage binaire utilise-t-il ?", o: ["Deux", "Dix", "Huit"], s: [/ (deux|2) /, / (dix|10) /, / (huit|8) /], x: "Seulement zéro et un." },
    { q: "Quelle vitesse un TGV a-t-il atteint lors du record de deux mille sept ?", o: ["Plus de cinq cent soixante-dix kilomètres heure", "Environ trois cents kilomètres heure", "Environ huit cents kilomètres heure"], s: [/cinq cent|57\d/, /trois cents?|300/, /huit cents?|800/], x: "Exactement cinq cent soixante-quatorze virgule huit kilomètres heure.", d: 3 },
    { q: "Où le Web a-t-il été inventé ?", o: ["Au CERN, près de Genève", "Dans la Silicon Valley", "Au Japon"], x: "Tim Berners-Lee y travaillait à la fin des années quatre-vingt.", d: 3 },
    { q: "Quel avion supersonique reliait Paris à New York en environ trois heures et demie ?", o: ["Le Concorde", "La Caravelle", "Le Rafale"], x: "Le Concorde était un avion franco-britannique." },
    { q: "Comment s'appelait l'ancêtre du vélo, qu'on poussait avec les pieds ?", o: ["La draisienne", "Le tricycle", "La trottinette"], x: "Elle a été inventée au début du dix-neuvième siècle par l'Allemand Karl Drais.", d: 3 },
    { q: "Quel système permet de se repérer grâce à des satellites ?", o: ["Le GPS", "Le Wi-Fi", "Le Bluetooth"], x: "Le GPS utilise des dizaines de satellites autour de la Terre.", k: 1 },
    { q: "En quelle année le premier téléphone portable a-t-il été présenté ?", o: ["1973", "1993", "1953"], s: [/soixante treize|1973|73/, /quatre vingt treize|1993|93/, /cinquante trois|1953|53/], x: "C'était en mille neuf cent soixante-treize. Il pesait plus d'un kilo.", d: 3 },
    { q: "Quel service français permettait, dès les années quatre-vingt, de consulter des informations sur un petit écran relié au téléphone ?", o: ["Le Minitel", "Le Walkman", "Le Tamagotchi"], x: "Le Minitel a été un ancêtre de l'Internet grand public." },
    { q: "Qui a inventé le basket ?", o: ["James Naismith", "Michael Jordan", "Pierre de Coubertin"], x: "Ce professeur l'a inventé aux États-Unis en mille huit cent quatre-vingt-onze, avec des paniers à pêches.", d: 3 },
    { q: "Dans quel pays le judo est-il né ?", o: ["Le Japon", "La Chine", "La Corée"], x: "Il a été créé par Jigoro Kano, à la fin du dix-neuvième siècle." },
    { q: "Combien de joueurs une équipe de volley-ball a-t-elle sur le terrain ?", o: ["Six", "Cinq", "Sept"], s: [/ (six|6) /, / (cinq|5) /, / (sept|7) /], x: "Six joueurs, qui changent de place chaque fois que leur équipe reprend le service." },
    { q: "Combien de joueurs une équipe de basket a-t-elle sur le terrain ?", o: ["Cinq", "Six", "Onze"], s: [/ (cinq|5) /, / (six|6) /, / (onze|11) /], x: "Cinq joueurs par équipe, et des remplaçants sur le banc.", k: 1 },
    { q: "Combien de trous compte un parcours de golf classique ?", o: ["Dix-huit", "Neuf", "Douze"], s: [/ (dix huit|18) /, / (neuf|9) /, / (douze|12) /], x: "Il existe aussi de petits parcours de neuf trous.", d: 3 },
    { q: "En Grand Chelem, combien de sets un joueur de tennis doit-il gagner pour remporter le match ?", o: ["Trois", "Deux", "Quatre"], s: [/ (trois|3) /, / (deux|2) /, / (quatre|4) /], x: "Chez les hommes, les matchs se jouent en trois sets gagnants.", d: 3 },
    { q: "Dans quel sport marque-t-on des essais ?", o: ["Le rugby", "Le football", "Le tennis"], x: "Un essai, c'est aplatir le ballon derrière la ligne adverse.", k: 1 },
    { q: "Combien de temps dure un match de football, sans les prolongations ?", o: ["Quatre-vingt-dix minutes", "Soixante minutes", "Cent vingt minutes"], s: [/quatre vingt dix|90/, /soixante|60/, /cent vingt|120/], x: "Deux mi-temps de quarante-cinq minutes.", k: 1 },
    { q: "Dans quelle ville ont eu lieu les premiers Jeux olympiques modernes ?", o: ["Athènes", "Paris", "Londres"], x: "C'était en mille huit cent quatre-vingt-seize, en Grèce." },
    { q: "Quelle course de voiliers en solitaire autour du monde part des Sables-d'Olonne ?", o: ["Le Vendée Globe", "La Route du Rhum", "La Transat Jacques Vabre"], x: "Elle se court sans escale et sans assistance.", d: 3 },
    { q: "Dans quel sport utilise-t-on un fleuret ou une épée ?", o: ["L'escrime", "Le judo", "Le tir à l'arc"], x: "L'escrime se pratique avec un masque et une tenue blanche.", k: 1 },
    { q: "Quelle est la capitale de l'Allemagne ?", o: ["Berlin", "Munich", "Vienne"], x: "Vienne est la capitale de l'Autriche.", k: 1 },
    { q: "Quelle est la capitale du Royaume-Uni ?", o: ["Londres", "Dublin", "Édimbourg"], x: "Dublin est la capitale de l'Irlande.", k: 1 },
    { q: "Quelle est la capitale de la Belgique ?", o: ["Bruxelles", "Anvers", "Liège"], x: "Bruxelles accueille aussi de nombreuses institutions européennes.", k: 1 },
    { q: "Quelle est la capitale de la Grèce ?", o: ["Athènes", "Sparte", "Rome"], x: "Athènes est dominée par l'Acropole et le Parthénon.", k: 1 },
    { q: "Quelle est la capitale de l'Égypte ?", o: ["Le Caire", "Alexandrie", "Louxor"], x: "Le Caire se trouve au bord du Nil, près des pyramides de Gizeh." },
    { q: "Quelle est la capitale du Brésil ?", o: ["Brasília", "Rio de Janeiro", "São Paulo"], x: "Brasília a été construite exprès dans les années cinquante pour devenir la capitale.", d: 3 },
    { q: "Quelle est la capitale de la Turquie ?", o: ["Ankara", "Istanbul", "Izmir"], x: "Istanbul est la plus grande ville, mais la capitale est Ankara.", d: 3 },
    { q: "Quelle est la capitale du Maroc ?", o: ["Rabat", "Casablanca", "Marrakech"], x: "Casablanca est la plus grande ville, mais la capitale est Rabat.", d: 3 },
    { q: "Dans quelle ville siègent le gouvernement et le parlement suisses ?", o: ["Berne", "Genève", "Zurich"], x: "Zurich et Genève sont plus grandes, mais les autorités fédérales siègent à Berne.", d: 3 },
    { q: "Quelle est la capitale de la Nouvelle-Zélande ?", o: ["Wellington", "Auckland", "Sydney"], x: "Auckland est la plus grande ville ; Sydney est en Australie.", d: 3 },
    { q: "Quelle est la capitale de l'Inde ?", o: ["New Delhi", "Bombay", "Calcutta"], x: "Bombay, aussi appelée Mumbai, est la plus grande ville du pays." },
    { q: "Quelle est la capitale de l'Argentine ?", o: ["Buenos Aires", "Santiago", "Lima"], x: "Santiago est la capitale du Chili, Lima celle du Pérou." },
    { q: "Quelle est la capitale du Kenya ?", o: ["Nairobi", "Mombasa", "Addis-Abeba"], x: "Addis-Abeba est la capitale de l'Éthiopie." },
    { q: "Combien de langues nationales la Suisse compte-t-elle ?", o: ["Quatre", "Deux", "Trois"], s: [/ (quatre|4) /, / (deux|2) /, / (trois|3) /], x: "L'allemand, le français, l'italien et le romanche.", d: 3 },
    { q: "Quel pays a deux capitales, La Paz et Sucre ?", o: ["La Bolivie", "Le Pérou", "L'Équateur"], x: "La Paz accueille le gouvernement, Sucre est la capitale constitutionnelle.", d: 3 },
    { q: "Quel est le plus grand pays du monde sans accès à la mer ?", o: ["Le Kazakhstan", "La Mongolie", "La Suisse"], x: "La Mongolie est le deuxième.", d: 3 },
    { q: "Quel pays a un drapeau formé de deux triangles ?", o: ["Le Népal", "Le Bhoutan", "Le Sri Lanka"], x: "C'est le seul drapeau national qui ne soit ni carré ni rectangulaire.", d: 3 },
    { q: "Quelle est la plus grande île du monde ?", o: ["Le Groenland", "Madagascar", "La Grande-Bretagne"], x: "Le Groenland fait partie du royaume du Danemark." },
    { q: "Quelle ville est à cheval sur l'Europe et l'Asie ?", o: ["Istanbul", "Moscou", "Athènes"], x: "Le détroit du Bosphore coupe Istanbul en deux." },
    { q: "Quel pays très long et très étroit longe la cordillère des Andes ?", o: ["Le Chili", "L'Argentine", "Le Brésil"], x: "Le Chili mesure plus de quatre mille kilomètres du nord au sud." },
    { q: "Dans quel pays se trouve la tour de Pise ?", o: ["L'Italie", "L'Espagne", "La Grèce"], x: "La tour de Pise penche depuis sa construction, au Moyen Âge.", k: 1 },
    { q: "Dans quel pays se trouvent les pyramides de Gizeh ?", o: ["L'Égypte", "Le Mexique", "Le Pérou"], x: "Il y a aussi des pyramides au Mexique, mais celles de Gizeh sont en Égypte.", k: 1 },
    { q: "Dans quel pays se trouve le Machu Picchu ?", o: ["Le Pérou", "Le Mexique", "Le Chili"], x: "Cette cité inca est perchée dans les Andes." },
    { q: "Quel est le pays le plus peuplé d'Afrique ?", o: ["Le Nigeria", "L'Égypte", "L'Afrique du Sud"], x: "Le Nigeria compte plus de deux cents millions d'habitants.", d: 3 },
    { q: "Dans quelle ville italienne se promène-t-on en gondole ?", o: ["Venise", "Florence", "Naples"], x: "Venise est construite sur l'eau, avec des canaux à la place des rues.", k: 1 },
    { q: "Quelle langue parle-t-on au Brésil ?", o: ["Le portugais", "L'espagnol", "L'italien"], x: "Le Brésil a été une colonie portugaise." },
    { q: "Quelle est la monnaie du Japon ?", o: ["Le yen", "Le yuan", "Le won"], x: "Le yuan est la monnaie de la Chine, le won celle de la Corée du Sud.", d: 3 },
    { q: "Quelle est la monnaie du Royaume-Uni ?", o: ["La livre sterling", "L'euro", "Le dollar"], x: "Le Royaume-Uni n'a jamais adopté l'euro." },
    { q: "Quel est le point culminant de l'Afrique ?", o: ["Le Kilimandjaro", "Le mont Kenya", "Le Toubkal"], x: "Le Kilimandjaro, en Tanzanie, dépasse cinq mille huit cents mètres. Le Toubkal est le sommet du Maroc.", d: 3 },
    { q: "Quel est le désert non polaire le plus sec du monde ?", o: ["L'Atacama", "Le Sahara", "Le Gobi"], x: "Dans certaines zones de l'Atacama, au Chili, il ne pleut presque jamais.", d: 3 },
    { q: "Combien d'États composent les États-Unis ?", o: ["Cinquante", "Quarante", "Soixante"], s: [/ (cinquante|50) /, / (quarante|40) /, / (soixante|60) /], x: "Le drapeau américain porte cinquante étoiles, une par État." },
    { q: "Quel pays surnomme-t-on le pays du Soleil-Levant ?", o: ["Le Japon", "La Chine", "La Corée"], x: "Vu de Chine, le Japon se trouve du côté où le Soleil se lève.", k: 1 },
    { q: "À quel pays le Groenland est-il rattaché ?", o: ["Au Danemark", "Au Canada", "À la Norvège"], x: "Le Groenland fait partie du royaume du Danemark, avec une large autonomie.", d: 3 },
    { q: "À quelle famille appartient le tigre ?", o: ["Les félins", "Les canidés", "Les ours"], x: "Le tigre est un félin, comme le lion et le chat.", k: 1 },
    { q: "Parmi le renard, le lynx et l'hyène, lequel est de la même famille que le chien ?", o: ["Le renard", "Le lynx", "L'hyène"], x: "Le renard est un canidé, comme le chien et le loup. Le lynx est un félin, et l'hyène a sa propre famille." },
    { q: "À quelle famille appartient le loup ?", o: ["Les canidés", "Les félins", "Les mustélidés"], x: "Le loup est un canidé, l'ancêtre de nos chiens." },
    { q: "Lequel de ces animaux est un canidé ?", o: ["Le chacal", "L'hyène", "Le blaireau"], x: "Malgré les apparences, l'hyène n'est pas un canidé. Le chacal, lui, est un cousin du loup.", d: 3 },
    { q: "À quelle famille appartient le panda géant ?", o: ["Les ours", "Les ratons laveurs", "Les félins"], x: "Le panda géant est un ours, de la famille des ursidés." },
    { q: "Le lapin est-il un rongeur ?", o: ["Non, c'est un lagomorphe", "Oui, comme la souris", "Non, c'est un marsupial"], x: "Le lapin et le lièvre forment le groupe des lagomorphes : ils ont deux paires d'incisives en haut.", d: 3 },
    { q: "Lequel de ces animaux est un rongeur ?", o: ["L'écureuil", "Le hérisson", "La taupe"], x: "L'écureuil est un rongeur, comme la souris et le castor. Le hérisson et la taupe mangent surtout des insectes et des vers.", k: 1 },
    { q: "Quel marsupial d'Australie creuse de longs terriers ?", o: ["Le wombat", "L'ornithorynque", "L'émeu"], x: "L'ornithorynque est un mammifère qui pond des œufs, et l'émeu est un oiseau.", d: 3 },
    { q: "Quel marsupial vit en Amérique ?", o: ["L'opossum", "Le koala", "Le wombat"], x: "L'opossum est le seul marsupial d'Amérique du Nord.", d: 3 },
    { q: "Comment appelle-t-on le groupe des chauves-souris ?", o: ["Les chiroptères", "Les rongeurs", "Les rapaces nocturnes"], x: "Chiroptère veut dire : aux mains en forme d'ailes.", d: 3 },
    { q: "La chauve-souris est-elle un oiseau ?", o: ["Non, c'est un mammifère", "Oui, car elle vole", "Non, c'est un insecte"], x: "La chauve-souris a des poils et allaite ses petits : c'est un mammifère.", k: 1 },
    { q: "L'aigle royal est un rapace. Quand chasse-t-il ?", o: ["Le jour", "La nuit", "Seulement sous la pluie"], x: "L'aigle royal est un rapace diurne : il chasse le jour, souvent en montagne.", k: 1 },
    { q: "L'aigle et le faucon sont-ils de la même famille ?", o: ["Non, ce sont deux familles différentes", "Oui, la famille des aigles", "Oui, la famille des faucons"], x: "L'aigle est un accipitridé, le faucon un falconidé, même s'ils sont tous deux des rapaces de jour.", d: 3 },
    { q: "Qu'est-ce qui distingue souvent un hibou d'une chouette ?", o: ["Le hibou a des aigrettes sur la tête", "Le hibou est toujours plus grand", "La chouette chasse le jour"], x: "Les aigrettes sont des touffes de plumes qui ressemblent à des oreilles." },
    { q: "Quel petit oiseau est célèbre pour chanter la nuit, au printemps ?", o: ["Le rossignol", "Le corbeau", "La mouette"], x: "Le rossignol chante de jour comme de nuit, surtout au printemps.", k: 1 },
    { q: "Quel oiseau marin au bec coloré niche sur les îles de Bretagne ?", o: ["Le macareux moine", "Le flamant rose", "Le pélican"], x: "On peut l'observer notamment sur l'archipel des Sept-Îles." },
    { q: "Le manchot ne vole pas. Est-ce quand même un oiseau ?", o: ["Oui, c'est un oiseau", "Non, c'est un mammifère", "Non, c'est un poisson"], x: "Il a des plumes, un bec, et il pond des œufs : c'est un oiseau.", k: 1 },
    { q: "Comment le flamant rose se nourrit-il ?", o: ["Il filtre l'eau avec son bec", "Il plonge pour attraper des poissons", "Il mange des graines"], x: "Il plonge la tête à l'envers et filtre de petites crevettes et des algues." },
    { q: "Quel grand oiseau coureur vit en Australie ?", o: ["L'émeu", "Le nandou", "L'autruche"], x: "Le nandou vit en Amérique du Sud, et l'autruche en Afrique.", d: 3 },
    { q: "Comment s'appellent les lames qui permettent à la baleine bleue de filtrer sa nourriture ?", o: ["Les fanons", "Les branchies", "Les défenses"], x: "Les fanons retiennent le krill quand la baleine rejette l'eau." },
    { q: "Lequel de ces cétacés a des dents ?", o: ["Le cachalot", "La baleine bleue", "La baleine à bosse"], x: "Le cachalot est le plus grand cétacé à dents. Les deux autres ont des fanons.", d: 3 },
    { q: "Comment appelle-t-on les cétacés à fanons ?", o: ["Les mysticètes", "Les odontocètes", "Les pinnipèdes"], x: "Les cétacés à dents, eux, s'appellent les odontocètes.", d: 3 },
    { q: "Lequel de ces animaux est un cétacé à dents, comme le dauphin ?", o: ["Le béluga", "Le morse", "Le lamantin"], x: "Le béluga est une petite baleine blanche de l'Arctique. Le morse est un pinnipède, le lamantin un sirénien.", d: 3 },
    { q: "Comment reconnaître une otarie d'un phoque ?", o: ["L'otarie a de petites oreilles visibles", "Le phoque a de grandes oreilles", "Ils sont identiques"], x: "L'otarie peut aussi se dresser sur ses nageoires avant." },
    { q: "De quoi se nourrissent le lamantin et le dugong ?", o: ["De plantes aquatiques", "De poissons", "De krill"], x: "On les surnomme parfois les vaches de mer.", d: 3 },
    { q: "Le requin est-il un poisson ?", o: ["Oui, un poisson au squelette de cartilage", "Non, c'est un mammifère", "Non, c'est un reptile"], x: "Le requin respire avec des branchies : c'est un poisson.", k: 1 },
    { q: "Quels poissons ont un squelette en cartilage ?", o: ["Les requins et les raies", "Les thons et les sardines", "Les truites et les carpes"], x: "Les autres sont des poissons osseux, avec des arêtes." },
    { q: "Malgré son nom, qu'est-ce que le requin-baleine ?", o: ["Un poisson", "Une baleine", "Un dauphin"], x: "C'est un requin, donc un poisson : le plus grand du monde.", k: 1 },
    { q: "À quel groupe appartient l'hippocampe ?", o: ["Les poissons", "Les mollusques", "Les crustacés"], x: "Malgré sa tête de cheval, l'hippocampe est un poisson osseux." },
    { q: "Lequel de ces petits poissons de mer vit en bancs, comme la sardine ?", o: ["L'anchois", "Le brochet", "La carpe"], x: "Le brochet et la carpe vivent en eau douce." },
    { q: "Les tortues marines sont-elles des poissons ?", o: ["Non, ce sont des reptiles", "Oui", "Non, ce sont des amphibiens"], x: "Elles respirent de l'air et pondent leurs œufs sur la plage.", k: 1 },
    { q: "Laquelle de ces tortues vit en mer ?", o: ["La caouanne", "La tortue d'Hermann", "La cistude"], x: "La tortue d'Hermann vit sur terre, et la cistude dans les étangs.", d: 3 },
    { q: "À quel groupe appartiennent la pieuvre, le calmar et la seiche ?", o: ["Les céphalopodes", "Les crustacés", "Les poissons"], x: "Céphalopode veut dire : qui a les pieds sur la tête." },
    { q: "Lequel de ces animaux n'est pas un crustacé ?", o: ["La seiche", "La langouste", "Le krill"], x: "La seiche est un céphalopode. La langouste et le krill sont des crustacés.", d: 3 },
    { q: "À quel grand groupe appartiennent à la fois les crustacés et les insectes ?", o: ["Les arthropodes", "Les mollusques", "Les vertébrés"], x: "Les arthropodes ont un squelette externe et des pattes articulées.", d: 3 },
    { q: "À quel groupe appartiennent les méduses et les coraux ?", o: ["Les cnidaires", "Les échinodermes", "Les mollusques"], x: "Les cnidaires ont des cellules urticantes qui piquent.", d: 3 },
    { q: "Lequel de ces animaux est un échinoderme ?", o: ["L'oursin", "La méduse", "La moule"], x: "L'oursin, l'étoile de mer et le concombre de mer sont des échinodermes.", d: 3 },
    { q: "Qu'est-ce qu'un concombre de mer ?", o: ["Un animal", "Un légume", "Une algue"], x: "C'est un animal marin, cousin de l'étoile de mer.", k: 1 },
    { q: "Combien de bras ont la plupart des étoiles de mer ?", o: ["Cinq", "Huit", "Trois"], s: [/ (cinq|5) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (huit|8) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (trois?|3) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/], x: "La plupart en ont cinq, mais certaines espèces en ont bien plus.", k: 1 },
    { q: "Lequel de ces poissons vit dans nos rivières et nos étangs ?", o: ["Le gardon", "Le maquereau", "Le thon"], x: "Le gardon est un petit poisson d'eau douce très commun." },
    { q: "Quelle tortue d'eau douce vit dans les étangs de France ?", o: ["La cistude", "La caouanne", "La tortue luth"], x: "La cistude d'Europe aime les marais et les étangs.", d: 3 },
    { q: "Quel petit lézard peut grimper aux murs et même aux vitres ?", o: ["Le gecko", "L'iguane", "Le varan"], x: "Ses doigts sont couverts de minuscules poils qui adhèrent partout.", k: 1 },
    { q: "Quel serpent venimeux vit en France ?", o: ["La vipère", "Le cobra", "Le mamba"], x: "La vipère est discrète ; elle fuit généralement l'être humain." },
    { q: "Gueule fermée, comment distinguer un alligator d'un crocodile ?", o: ["Chez l'alligator, les dents du bas sont cachées", "L'alligator a des plumes", "Le crocodile a le museau plus large"], x: "Le crocodile montre ses dents du bas, et son museau est plus pointu.", d: 3 },
    { q: "Quelle petite grenouille verte sait grimper dans les arbres ?", o: ["La rainette", "Le crapaud", "Le triton"], x: "La rainette a des ventouses au bout des doigts.", k: 1 },
    { q: "Lequel de ces animaux est un amphibien ?", o: ["Le triton", "Le lézard", "La couleuvre"], x: "Le triton vit dans l'eau et sur terre, comme la grenouille. Le lézard et la couleuvre sont des reptiles." },
    { q: "Quelle salamandre de nos forêts est noire et jaune ?", o: ["La salamandre tachetée", "L'axolotl", "Le gecko"], x: "Ses couleurs avertissent qu'elle est toxique." },
    { q: "Dans quel ordre le papillon se transforme-t-il ?", o: ["Œuf, chenille, chrysalide, papillon", "Chenille, œuf, papillon, chrysalide", "Chrysalide, œuf, chenille, papillon"], x: "C'est une métamorphose complète.", k: 1 },
    { q: "Quel grand papillon jaune et noir a de petites queues au bout des ailes ?", o: ["Le machaon", "La piéride du chou", "Le paon-du-jour"], x: "Le machaon est l'un des plus beaux papillons de France." },
    { q: "À quel groupe appartiennent la mygale, le scorpion et la tique ?", o: ["Les arachnides", "Les insectes", "Les crustacés"], x: "Les arachnides ont huit pattes." },
    { q: "Combien de pattes a un scorpion ?", o: ["Huit", "Six", "Dix"], s: [/ (huit|8) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (six|6) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (dix|10) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/], x: "Comme toutes les arachnides, il a huit pattes. Ses pinces ne sont pas des pattes.", d: 3 },
    { q: "Quel animal est un proche cousin de l'escargot, mais sans coquille ?", o: ["La limace", "Le ver de terre", "La chenille"], x: "L'escargot et la limace sont des mollusques.", k: 1 },
    { q: "À quel groupe appartiennent les escargots ?", o: ["Les mollusques", "Les insectes", "Les reptiles"], x: "Comme la moule et la pieuvre, l'escargot est un mollusque." },
    { q: "Quel dinosaure avait trois cornes sur la tête ?", o: ["Le tricératops", "Le tyrannosaure", "Le diplodocus"], x: "Tricératops veut dire : tête à trois cornes.", k: 1 },
    { q: "Le ptéranodon, qui volait, était-il un dinosaure ?", o: ["Non, un ptérosaure", "Oui, un dinosaure volant", "Non, un oiseau"], x: "Les ptérosaures étaient des reptiles volants, cousins des dinosaures.", d: 3 },
    { q: "Qu'était le mosasaure ?", o: ["Un grand reptile marin", "Un dinosaure volant", "Un ancêtre de la baleine"], x: "Le mosasaure n'était pas un dinosaure : c'était un reptile marin géant.", d: 3 },
    { q: "Quel grand animal préhistorique, couvert de poils, ressemblait à un éléphant ?", o: ["Le mammouth", "Le tricératops", "Le ptéranodon"], x: "Le mammouth laineux vivait dans les régions froides.", k: 1 },
    { q: "Les hommes préhistoriques ont-ils connu les mammouths ?", o: ["Oui", "Non, ils avaient disparu bien avant", "Non, ils sont apparus après"], x: "Ils les chassaient, et les ont même dessinés dans des grottes." },
    { q: "Quel dinosaure géant avait un très long cou et mangeait des plantes ?", o: ["Le diplodocus", "Le tyrannosaure", "Le vélociraptor"], x: "Le diplodocus avait aussi une queue immense.", k: 1 },
    { q: "Que mangeait le tyrannosaure ?", o: ["De la viande", "Des plantes", "Du plancton"], x: "C'était un grand carnivore, avec des dents énormes.", k: 1 },
    { q: "Les hommes préhistoriques ont-ils vu des dinosaures ?", o: ["Non, les dinosaures avaient disparu depuis des millions d'années", "Oui, ils les chassaient", "Oui, ils les élevaient"], x: "Les dinosaures ont disparu il y a environ soixante-six millions d'années.", k: 1 },
    { q: "Quels animaux d'aujourd'hui descendent des dinosaures ?", o: ["Les oiseaux", "Les chats", "Les poissons"], x: "Les oiseaux sont les descendants de petits dinosaures à plumes." },
    { q: "Qui a vécu le plus près de notre époque ?", o: ["Le tyrannosaure, plus proche de nous que du stégosaure", "Le stégosaure, plus proche de nous que du tyrannosaure", "Ils ont vécu en même temps"], x: "Le tyrannosaure a vécu plus près de notre époque que de celle du stégosaure.", d: 3 },
    { q: "Où notre espèce, Homo sapiens, est-elle apparue ?", o: ["En Afrique", "En Europe", "En Amérique"], x: "Elle est apparue en Afrique il y a environ trois cent mille ans.", d: 3 },
    { q: "Quel petit renard du désert a d'immenses oreilles ?", o: ["Le fennec", "Le renard roux", "Le loup"], x: "Ses grandes oreilles l'aident à se rafraîchir et à entendre ses proies.", k: 1 },
    { q: "Quel animal des Alpes porte de très longues cornes en arc de cercle ?", o: ["Le bouquetin", "Le chamois", "La marmotte"], x: "Le chamois a de petites cornes crochues." },
    { q: "Où vit le manchot empereur ?", o: ["En Antarctique", "En Arctique", "En Afrique"], x: "Il vit autour du pôle Sud, là où il n'y a pas d'ours polaires.", k: 1 },
    { q: "Quel animal du désert peut rester longtemps sans boire ?", o: ["Le dromadaire", "L'hippopotame", "Le castor"], x: "Quand il trouve de l'eau, il peut en boire une énorme quantité très vite.", k: 1 },
    { q: "Dans la savane, qui mange qui ?", o: ["Le lion mange le zèbre, qui mange l'herbe", "Le zèbre mange le lion", "L'herbe mange le zèbre"], x: "C'est une chaîne alimentaire.", k: 1 },
    { q: "Comment appelle-t-on la forêt de nos régions, où beaucoup d'arbres perdent leurs feuilles en hiver ?", o: ["La forêt tempérée", "La forêt tropicale", "La taïga"], x: "Chênes, hêtres et châtaigniers y perdent leurs feuilles chaque automne." },
    { q: "Comment appelle-t-on l'immense forêt de conifères du nord de la Russie et du Canada ?", o: ["La taïga", "La toundra", "La savane"], x: "La toundra, plus au nord, est une plaine froide sans arbres.", d: 3 },
    { q: "Quel grand oiseau gris pêche immobile au bord de l'eau ?", o: ["Le héron cendré", "Le pic vert", "La pie"], x: "Il attend sans bouger, puis harponne le poisson avec son bec." },
    { q: "Quelle plaine froide et sans arbres entoure l'Arctique ?", o: ["La toundra", "La pampa", "La steppe"], x: "Le sol de la toundra reste gelé en profondeur toute l'année.", d: 3 },
    { q: "Où peut-on voir des flamants roses en France ?", o: ["En Camargue", "En Alsace", "Dans les Vosges"], x: "La Camargue accueille des flamants roses toute l'année." },
    { q: "Un lion a quatre pattes. Combien de pattes ont trois lions ?", o: ["12", "8", "16"], s: [/ (douze|12) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (huit|8) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (seize|16) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/], x: "Trois fois quatre, ça fait douze.", k: 1 },
    { q: "Une araignée a huit pattes. Combien de pattes ont deux araignées ?", o: ["16", "12", "14"], s: [/ (seize|16) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (douze|12) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (quatorze|14) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/], x: "Deux fois huit, ça fait seize.", k: 1 },
    { q: "Cinq canards nagent sur l'étang. Trois s'envolent. Combien en reste-t-il ?", o: ["2", "3", "8"], s: [/ (deux|2) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (trois?|3) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (huit|8) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/], x: "Cinq moins trois, ça fait deux.", k: 1 },
    { q: "Une poule pond un œuf par jour. Combien d'œufs pond-elle en une semaine ?", o: ["7", "5", "10"], s: [/ (sept|7) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (cinq|5) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (dix|10) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/], x: "Une semaine compte sept jours.", k: 1 },
    { q: "Six dauphins nagent ensemble. Deux groupes de quatre dauphins les rejoignent. Combien sont-ils en tout ?", o: ["14", "10", "12"], s: [/ (quatorze|14) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (dix|10) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (douze|12) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/], x: "Six, plus deux fois quatre, ça fait quatorze." },
    { q: "Quarante-huit zèbres boivent à la rivière. Un quart d'entre eux s'éloigne. Combien en reste-t-il ?", o: ["36", "12", "24"], s: [/ (trente six|36) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (douze|12) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (vingt quatre|24) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/], x: "Le quart de quarante-huit, c'est douze. Quarante-huit moins douze, ça fait trente-six." },
    { q: "Combien font sept fois huit ?", o: ["56", "54", "64"], s: [/ (cinquante six|56) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (cinquante quatre|54) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (soixante quatre|64) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/], x: "Sept fois huit, cinquante-six." },
    { q: "Combien font dix plus dix ?", o: ["20", "100", "11"], s: [/ (vingt|20) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (cent|100) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (onze|11) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/], x: "Dix plus dix, vingt.", k: 1 },
    { q: "Combien y a-t-il de minutes dans une heure ?", o: ["60", "100", "30"], s: [/ (soixante|60) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (cent|100) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (trente|30) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/], x: "Une heure, c'est soixante minutes.", k: 1 },
    { q: "Combien y a-t-il d'heures dans une journée ?", o: ["24", "12", "48"], s: [/ (vingt quatre|24) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (douze|12) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (quarante huit|48) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/], x: "Une journée compte vingt-quatre heures.", k: 1 },
    { q: "Combien de jours compte une année qui n'est pas bissextile ?", o: ["365", "360", "366"], s: [/ (trois cent soixante cinq|365) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (trois cent soixante|360) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (trois cent soixante six|366) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/], x: "Trois cent soixante-cinq jours ; une année bissextile en compte un de plus." },
    { q: "Un quart, cela fait combien de pour cent ?", o: ["25", "50", "75"], s: [/ (vingt cinq|25) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (cinquante|50) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (soixante quinze|75) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/], x: "Un quart, c'est vingt-cinq pour cent." },
    { q: "Combien fait la moitié de cent ?", o: ["50", "25", "20"], s: [/ (cinquante|50) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (vingt cinq|25) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (vingt|20) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/], x: "La moitié de cent, c'est cinquante.", k: 1 },
    { q: "Un guépard court à cent kilomètres heure. Combien de kilomètres parcourt-il en six minutes, à cette vitesse ?", o: ["10", "6", "16"], s: [/ (dix|10) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (six|6) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (seize|16) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/], x: "Six minutes, c'est un dixième d'heure : dix kilomètres.", d: 3 },
    { q: "Combien font douze fois douze ?", o: ["144", "124", "148"], s: [/ (cent quarante quatre|144) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (cent vingt quatre|124) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (cent quarante huit|148) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/], x: "Douze fois douze, cent quarante-quatre.", d: 3 },
    { q: "Combien font vingt pour cent de cinquante ?", o: ["10", "20", "5"], s: [/ (dix|10) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (vingt|20) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (cinq|5) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/], x: "Vingt pour cent, c'est un cinquième. Un cinquième de cinquante, c'est dix.", d: 3 },
    { q: "Combien de côtés a un triangle ?", o: ["Trois", "Quatre", "Cinq"], s: [/ (trois?|3) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (quatre|4) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (cinq|5) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/], x: "Tri veut dire trois.", k: 1 },
    { q: "Combien de degrés mesure un angle droit ?", o: ["90", "180", "45"], s: [/ (quatre vingt dix|90) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (cent quatre vingts?|180) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (quarante cinq|45) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/], x: "Un angle droit mesure quatre-vingt-dix degrés." },
    { q: "Additionnés, combien de degrés font les trois angles d'un triangle ?", o: ["180", "360", "90"], s: [/ (cent quatre vingts?|180) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (trois cent soixante|360) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (quatre vingt dix|90) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/], x: "Toujours cent quatre-vingts degrés.", d: 3 },
    { q: "Combien d'arêtes a un cube ?", o: ["12", "8", "6"], s: [/ (douze|12) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (huit|8) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (six|6) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/], x: "Un cube a six faces, huit sommets et douze arêtes.", d: 3 },
    { q: "Combien de faces a un dé à jouer classique ?", o: ["Six", "Quatre", "Huit"], s: [/ (six|6) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (quatre|4) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (huit|8) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/], x: "Six faces, numérotées de un à six.", k: 1 },
    { q: "Quel nombre vient après deux, quatre, huit et seize ?", o: ["32", "24", "20"], s: [/ (trente deux|32) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (vingt quatre|24) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (vingt|20) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/], x: "On double à chaque fois : seize fois deux, trente-deux.", d: 3 },
    { q: "Une pizza est coupée en huit parts. Tu en manges deux. Quelle fraction as-tu mangée ?", o: ["Un quart", "La moitié", "Un tiers"], x: "Deux huitièmes, c'est un quart." },
    { q: "Quelle fraction est la plus grande ?", o: ["Un demi", "Un tiers", "Un quart"], x: "Plus on partage en parts nombreuses, plus chaque part est petite." },
    { q: "Combien font les trois quarts de quarante ?", o: ["30", "10", "20"], s: [/ (trente|30) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (dix|10) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (vingt|20) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/], x: "Un quart de quarante, c'est dix. Trois quarts, c'est trente.", d: 3 },
    { q: "Une fourmi porte une miette. Trois autres fourmis viennent l'aider. Combien de fourmis portent la miette ?", o: ["4", "3", "5"], s: [/ (quatre|4) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (trois?|3) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (cinq|5) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/], x: "Une plus trois, quatre.", k: 1 },
    { q: "Combien de pattes ont, en tout, deux poules et trois chats ?", o: ["16", "10", "20"], s: [/ (seize|16) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (dix|10) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (vingt|20) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/], x: "Deux poules, quatre pattes. Trois chats, douze pattes. Total : seize." },
    { q: "Un kangourou fait des bonds de huit mètres. Combien de bonds lui faut-il pour parcourir quarante mètres ?", o: ["5", "8", "4"], s: [/ (cinq|5) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (huit|8) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (quatre|4) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/], x: "Quarante divisé par huit, cinq." },
    { q: "Quel est le seul nombre premier pair ?", o: ["2", "4", "1"], s: [/ (deux|2) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (quatre|4) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (un|1) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/], x: "Deux n'est divisible que par un et par lui-même. Un n'est pas considéré comme premier.", d: 3 },
    { q: "Combien vaut le nombre pi, arrondi au centième ?", o: ["3,14", "3,41", "2,71"], s: [/ 3 14 |quatorze/, / 3 41 |quarante et un/, / 2 71 |soixante et onze/], x: "Trois virgule quatorze : c'est le rapport entre le tour d'un cercle et son diamètre.", d: 3 },
    { q: "Combien y a-t-il de centimètres dans un mètre ?", o: ["100", "10", "1000"], s: [/ (cent|100) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (dix|10) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (mille|1000) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/], x: "Cent centimètres font un mètre.", k: 1 },
    { q: "Combien y a-t-il de grammes dans un kilo ?", o: ["1000", "100", "10"], s: [/ (mille|1000) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (cent|100) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (dix|10) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/], x: "Kilo veut dire mille." },
    { q: "Un train part à dix heures et roule deux heures et demie. À quelle heure arrive-t-il ?", o: ["Midi et demi", "Midi", "Treize heures"], x: "Dix heures, plus deux heures et demie : midi et demi." },
    { q: "Si tous les chats sont des félins, et que Félix est un chat, alors Félix est...", o: ["Un félin", "Un chien", "On ne peut pas savoir"], x: "C'est un raisonnement logique : Félix est forcément un félin." },
    { q: "Un tigre a quatre pattes et un aigle deux. Combien de pattes ont deux tigres et trois aigles ?", o: ["14", "12", "10"], s: [/ (quatorze|14) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (douze|12) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (dix|10) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/], x: "Huit pattes pour les tigres, six pour les aigles : quatorze.", d: 3 },
    { q: "Trois pieuvres et deux araignées : combien de bras et de pattes en tout ?", o: ["40", "32", "48"], s: [/ (quarante|40) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (trente deux|32) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (quarante huit|48) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/], x: "Trois fois huit bras, vingt-quatre. Deux fois huit pattes, seize. Total : quarante.", d: 3 },
    { q: "Comment écrit-on hibou au pluriel ?", o: ["Avec un x", "Avec un s", "Sans rien ajouter"], x: "Bijou, caillou, chou, genou, hibou, joujou et pou prennent un x au pluriel." },
    { q: "Quel est le pluriel de cheval ?", o: ["Chevaux", "Chevals", "Chevaus"], x: "Un cheval, des chevaux.", k: 1 },
    { q: "Quel est le pluriel de chacal ?", o: ["Des chacals", "Des chacaux", "Des chacales"], x: "Comme bal, carnaval, festival et récital, chacal prend un s.", d: 3 },
    { q: "Quel est le féminin de lion ?", o: ["Lionne", "Lione", "Lionnesse"], x: "Lionne s'écrit avec deux n.", k: 1 },
    { q: "Quel est le féminin de canard ?", o: ["La cane", "La canarde", "La canette"], x: "La cane, avec un seul n. Son petit est le caneton." },
    { q: "Comment s'appelle la femelle du lièvre ?", o: ["La hase", "La laie", "La lapine"], x: "La laie est la femelle du sanglier, la lapine celle du lapin.", d: 3 },
    { q: "Comment s'appelle le petit du lièvre ?", o: ["Le levraut", "Le lapereau", "Le marcassin"], x: "Le lapereau est le petit du lapin, le marcassin celui du sanglier.", d: 3 },
    { q: "Comment s'appelle le petit du lapin ?", o: ["Le lapereau", "Le levraut", "Le faon"], x: "Le lapereau naît sans poils et les yeux fermés." },
    { q: "Comment conjugue-t-on aller avec nous, au présent ?", o: ["Nous allons", "Nous allions", "Nous irons"], x: "Nous allions, c'est l'imparfait ; nous irons, le futur.", k: 1 },
    { q: "Quel est le participe passé du verbe prendre ?", o: ["Pris", "Prendu", "Prenu"], x: "J'ai pris, tu as pris." },
    { q: "Quel est le participe passé du verbe naître ?", o: ["Né", "Naissu", "Naqui"], x: "Je suis né, elle est née.", d: 3 },
    { q: "Comment conjugue-t-on voir avec je, au futur ?", o: ["Je verrai", "Je voirai", "Je voyerai"], x: "Voir devient je verrai, avec deux r.", d: 3 },
    { q: "Combien de r y a-t-il dans le mot carotte ?", o: ["Un seul", "Deux", "Trois"], x: "Carotte s'écrit avec un seul r et deux t." },
    { q: "Combien de p y a-t-il dans le mot hippopotame ?", o: ["Trois", "Deux", "Quatre"], s: [/ (trois?|3) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (deux|2) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (quatre|4) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/], x: "H, i, deux p, o, puis encore un p : trois p en tout.", d: 3 },
    { q: "Quel est le contraire de grand ?", o: ["Petit", "Gros", "Haut"], x: "Grand et petit sont des contraires.", k: 1 },
    { q: "Quel est le contraire de rapide ?", o: ["Lent", "Fort", "Léger"], x: "La tortue est lente, le guépard est rapide.", k: 1 },
    { q: "Quel mot veut dire presque la même chose que rapide ?", o: ["Vif", "Lent", "Lourd"], x: "Vif et rapide sont des synonymes." },
    { q: "Que veut dire avoir une faim de loup ?", o: ["Avoir très faim", "Avoir peur des loups", "Ne manger que de la viande"], x: "Une faim de loup, c'est une très grosse faim.", k: 1 },
    { q: "Que veut dire poser un lapin ?", o: ["Ne pas venir à un rendez-vous", "Offrir un cadeau", "Partir très vite"], x: "On laisse l'autre attendre pour rien." },
    { q: "Que veut dire avoir un chat dans la gorge ?", o: ["Être enroué", "Avoir peur", "Avoir faim"], x: "Quand la voix est rauque, on a un chat dans la gorge." },
    { q: "Que veut dire faire le pied de grue ?", o: ["Attendre longtemps debout", "Marcher sur une jambe", "Danser"], x: "Comme la grue, qui reste longtemps immobile.", d: 3 },
    { q: "Que veut dire avoir le cafard ?", o: ["Être triste", "Avoir des insectes chez soi", "Être pressé"], x: "Avoir le cafard, c'est avoir des idées noires." },
    { q: "Que veut dire : quand les poules auront des dents ?", o: ["Jamais", "Bientôt", "Au printemps"], x: "Les poules n'ont pas de dents : cela n'arrivera jamais.", k: 1 },
    { q: "Que veut dire être myope comme une taupe ?", o: ["Voir très mal", "Creuser beaucoup", "Dormir le jour"], x: "La taupe vit sous terre et voit très mal.", k: 1 },
    { q: "Que veut dire donner sa langue au chat ?", o: ["Renoncer à trouver la réponse", "Se taire par politesse", "Mentir"], x: "On abandonne, et on demande la solution." },
    { q: "Dans la phrase : les hiboux chassent la nuit, quel est le sujet ?", o: ["Les hiboux", "Chassent", "La nuit"], x: "Ce sont les hiboux qui font l'action de chasser." },
    { q: "Dans la phrase : les hiboux chassent la nuit, quel est le verbe ?", o: ["Chassent", "Hiboux", "Nuit"], x: "Le verbe dit l'action : chasser.", k: 1 },
    { q: "Quelle est la nature du mot rapidement ?", o: ["Un adverbe", "Un adjectif", "Un verbe"], x: "Beaucoup d'adverbes se terminent par ment.", d: 3 },
    { q: "Comment appelle-t-on deux mots qui se prononcent pareil mais ont un sens différent, comme ver et verre ?", o: ["Des homonymes", "Des synonymes", "Des antonymes"], x: "Les synonymes ont le même sens, les antonymes un sens contraire.", d: 3 },
    { q: "Combien de lettres compte l'alphabet français ?", o: ["26", "24", "28"], s: [/ (vingt six|26) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (vingt quatre|24) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (vingt huit|28) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/], x: "Vingt-six lettres, de a à z." },
    { q: "Que signifie le mot hippopotame, venu du grec ?", o: ["Cheval du fleuve", "Gros ventre", "Géant de l'eau"], x: "Hippos veut dire cheval, et potamos fleuve.", d: 3 },
    { q: "Que signifie le mot dinosaure, venu du grec ?", o: ["Terrible lézard", "Grand oiseau", "Animal ancien"], x: "Deinos veut dire terrible, et sauros lézard.", d: 3 },
    { q: "Quelle reine de France a été guillotinée pendant la Révolution ?", o: ["Marie-Antoinette", "Catherine de Médicis", "Anne de Bretagne"], x: "Marie-Antoinette était l'épouse de Louis Seize." },
    { q: "Quel roi a été guillotiné en mille sept cent quatre-vingt-treize ?", o: ["Louis Seize", "Louis Quatorze", "Henri Quatre"], s: [/ (seize|16|xvi) /, / (quatorze|14|xiv) /, / (henri|quatre|iv) /], x: "Louis Seize a été exécuté pendant la Révolution française." },
    { q: "En quelle année a eu lieu la bataille de Marignan ?", o: ["1515", "1415", "1615"], s: [/cinq cent quinze|quinze cent quinze|1515/, /quatre cent quinze|quatorze cent quinze|1415/, /six cent quinze|seize cent quinze|1615/], x: "Mille cinq cent quinze, une victoire de François Premier.", d: 3 },
    { q: "Quel roi de France a été assassiné par Ravaillac ?", o: ["Henri Quatre", "Louis Treize", "François Premier"], s: [/ (henri|quatre|iv) /, / (louis|treize|xiii) /, / (francois|premier) /], x: "Henri Quatre a été assassiné à Paris en mille six cent dix.", d: 3 },
    { q: "Comment s'appelaient les habitants de la Gaule ?", o: ["Les Gaulois", "Les Romains", "Les Vikings"], x: "La Gaule correspondait à peu près à la France actuelle.", k: 1 },
    { q: "Quel général romain a conquis la Gaule ?", o: ["Jules César", "Néron", "Auguste"], x: "Jules César a vaincu Vercingétorix à Alésia." },
    { q: "Quelle guerre a duré de mille neuf cent quatorze à mille neuf cent dix-huit ?", o: ["La Première Guerre mondiale", "La Seconde Guerre mondiale", "La guerre de Cent Ans"], x: "On l'a aussi appelée la Grande Guerre." },
    { q: "Combien de temps a réellement duré la guerre de Cent Ans ?", o: ["Plus de cent ans", "Exactement cent ans", "Moins de cinquante ans"], x: "De mille trois cent trente-sept à mille quatre cent cinquante-trois : cent seize ans.", d: 3 },
    { q: "Quel jour célèbre-t-on en France la fin de la Seconde Guerre mondiale en Europe ?", o: ["Le huit mai", "Le onze novembre", "Le quatorze juillet"], x: "Le onze novembre rappelle la fin de la Première Guerre mondiale." },
    { q: "Que fête-t-on en France le quatorze juillet ?", o: ["La fête nationale", "Noël", "La fête des mères"], x: "Elle rappelle la prise de la Bastille et la fête de la Fédération.", k: 1 },
    { q: "En quelle année les Françaises ont-elles voté pour la première fois ?", o: ["1945", "1918", "1968"], s: [/quarante cinq|1945/, /dix huit|1918/, /soixante huit|1968/], x: "C'était en mille neuf cent quarante-cinq.", d: 3 },
    { q: "Qui a été le premier président de la Cinquième République ?", o: ["Charles de Gaulle", "François Mitterrand", "Georges Pompidou"], x: "Charles de Gaulle est devenu président en mille neuf cent cinquante-neuf." },
    { q: "En quelle année l'euro est-il arrivé dans les porte-monnaie français ?", o: ["2002", "1999", "1992"], s: [/deux mille deux|2002/, /quatre vingt dix neuf|1999/, /quatre vingt douze|1992/], x: "Le premier janvier deux mille deux.", d: 3 },
    { q: "Quelle civilisation a bâti le Machu Picchu ?", o: ["Les Incas", "Les Aztèques", "Les Mayas"], x: "Les Incas vivaient dans les Andes." },
    { q: "Quelle cité romaine a été ensevelie par le Vésuve ?", o: ["Pompéi", "Carthage", "Troie"], x: "C'était en l'an soixante-dix-neuf." },
    { q: "Quel pharaon a vu son tombeau retrouvé presque intact en mille neuf cent vingt-deux ?", o: ["Toutânkhamon", "Ramsès Deux", "Khéops"], x: "Son tombeau contenait un célèbre masque en or.", d: 3 },
    { q: "Comment appelait-on les rois de l'Égypte ancienne ?", o: ["Les pharaons", "Les empereurs", "Les tsars"], x: "Les tsars étaient les souverains de Russie.", k: 1 },
    { q: "Comment s'appelait le dernier tsar de Russie ?", o: ["Nicolas Deux", "Pierre le Grand", "Ivan le Terrible"], s: [/ (nicolas|deux|ii) /, / (pierre|grand) /, / (ivan|terrible) /], x: "Son règne a pris fin avec la révolution de mille neuf cent dix-sept.", d: 3 },
    { q: "Où vivaient les seigneurs du Moyen Âge ?", o: ["Dans un château fort", "Dans un igloo", "Dans un gratte-ciel"], x: "Le château fort protégeait le seigneur et ses habitants.", k: 1 },
    { q: "Quel événement marque la fin de la Préhistoire ?", o: ["L'invention de l'écriture", "La découverte du feu", "La disparition des dinosaures"], x: "Avec l'écriture commence l'Histoire." },
    { q: "Sur quel continent se trouve le Brésil ?", o: ["En Amérique du Sud", "En Afrique", "En Asie"], x: "C'est le plus grand pays d'Amérique du Sud.", k: 1 },
    { q: "Sur quel continent se trouve la Chine ?", o: ["En Asie", "En Europe", "En Afrique"], x: "La Chine est en Asie de l'Est.", k: 1 },
    { q: "Quel est le plus grand continent ?", o: ["L'Asie", "L'Afrique", "L'Europe"], x: "L'Asie est aussi le continent le plus peuplé." },
    { q: "Quel continent est presque entièrement couvert de glace ?", o: ["L'Antarctique", "L'Europe", "L'Océanie"], x: "La glace y atteint par endroits plusieurs kilomètres d'épaisseur.", k: 1 },
    { q: "Quelle est la capitale des États-Unis ?", o: ["Washington", "New York", "Los Angeles"], x: "New York est la plus grande ville, mais la capitale est Washington.", k: 1 },
    { q: "Quelle est la capitale de la Russie ?", o: ["Moscou", "Saint-Pétersbourg", "Kiev"], x: "Moscou abrite le Kremlin." },
    { q: "Quelle est la capitale de la Chine ?", o: ["Pékin", "Shanghai", "Hong Kong"], x: "Pékin abrite la Cité interdite." },
    { q: "Quelle est la capitale des Pays-Bas ?", o: ["Amsterdam", "Rotterdam", "Bruxelles"], x: "Le gouvernement siège à La Haye, mais la capitale est Amsterdam." },
    { q: "Quelle est la capitale de l'Autriche ?", o: ["Vienne", "Salzbourg", "Berne"], x: "Vienne est célèbre pour sa musique classique." },
    { q: "Quelle est la capitale de la Pologne ?", o: ["Varsovie", "Cracovie", "Prague"], x: "Prague est la capitale de la Tchéquie." },
    { q: "Quelle est la capitale de la Suède ?", o: ["Stockholm", "Oslo", "Copenhague"], x: "Oslo est la capitale de la Norvège, Copenhague celle du Danemark." },
    { q: "Quelle est la capitale du Sénégal ?", o: ["Dakar", "Bamako", "Abidjan"], x: "Dakar est à la pointe ouest de l'Afrique." },
    { q: "Quelle est la capitale du Mexique ?", o: ["Mexico", "Cancún", "Acapulco"], x: "Mexico est l'une des plus grandes villes du monde." },
    { q: "Quelle est la capitale officielle de la Côte d'Ivoire ?", o: ["Yamoussoukro", "Abidjan", "Dakar"], x: "Abidjan est la plus grande ville et le centre économique.", d: 3 },
    { q: "Quelle est la capitale du Viêt Nam ?", o: ["Hanoï", "Hô Chi Minh-Ville", "Bangkok"], x: "Bangkok est la capitale de la Thaïlande.", d: 3 },
    { q: "Quelle est la capitale de la Corée du Sud ?", o: ["Séoul", "Pyongyang", "Tokyo"], x: "Pyongyang est la capitale de la Corée du Nord." },
    { q: "Quelle est la capitale de la Hongrie ?", o: ["Budapest", "Bucarest", "Prague"], x: "Bucarest est la capitale de la Roumanie.", d: 3 },
    { q: "Quelles sont les couleurs du drapeau français ?", o: ["Bleu, blanc, rouge", "Vert, blanc, rouge", "Noir, jaune, rouge"], x: "On l'appelle le drapeau tricolore.", k: 1 },
    { q: "Quel pays a un drapeau blanc avec un rond rouge au milieu ?", o: ["Le Japon", "La Chine", "La Suisse"], x: "Le rond rouge représente le Soleil.", k: 1 },
    { q: "Quel pays a un drapeau vert, blanc et rouge, en bandes verticales ?", o: ["L'Italie", "L'Irlande", "La Belgique"], x: "Le drapeau irlandais est vert, blanc et orange ; le belge noir, jaune et rouge." },
    { q: "Quelles sont les couleurs du drapeau allemand ?", o: ["Noir, rouge et or", "Bleu, blanc et rouge", "Vert, blanc et rouge"], x: "Trois bandes horizontales." },
    { q: "Quel pays a un drapeau carré, rouge avec une croix blanche ?", o: ["La Suisse", "Le Danemark", "La Norvège"], x: "Le drapeau danois porte aussi une croix blanche sur fond rouge, mais il est rectangulaire.", d: 3 },
    { q: "Combien d'étoiles compte le drapeau européen ?", o: ["Douze", "Vingt-sept", "Quinze"], s: [/ (douze|12) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (vingt sept|27) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (quinze|15) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/], x: "Douze étoiles, symbole d'unité. Leur nombre ne change pas avec celui des pays.", d: 3 },
    { q: "Quel pays a un drapeau à bandes rouges et blanches, avec des étoiles ?", o: ["Les États-Unis", "Le Royaume-Uni", "La France"], x: "Cinquante étoiles, une par État.", k: 1 },
    { q: "Quel fleuve traverse Paris ?", o: ["La Seine", "La Loire", "Le Rhône"], x: "La Seine se jette dans la Manche, au Havre.", k: 1 },
    { q: "Quel fleuve traverse à la fois Vienne et Budapest ?", o: ["Le Danube", "Le Rhin", "La Volga"], x: "Le Danube traverse quatre capitales européennes." },
    { q: "Quel fleuve traverse Bagdad ?", o: ["Le Tigre", "Le Nil", "L'Indus"], x: "Le Tigre et l'Euphrate traversent l'Irak.", d: 3 },
    { q: "Quel fleuve sacré traverse le nord de l'Inde ?", o: ["Le Gange", "Le Mékong", "Le Yangzi"], x: "Des millions de pèlerins s'y baignent." },
    { q: "Quel est le plus long fleuve d'Asie ?", o: ["Le Yangzi", "Le Gange", "Le Mékong"], x: "Le Yangzi traverse la Chine sur plus de six mille kilomètres.", d: 3 },
    { q: "Quel grand fleuve traverse les États-Unis du nord au sud ?", o: ["Le Mississippi", "L'Amazone", "Le Saint-Laurent"], x: "Il se jette dans le golfe du Mexique, près de La Nouvelle-Orléans." },
    { q: "Quel climat a des étés chauds et secs, et des hivers doux, comme à Marseille ?", o: ["Le climat méditerranéen", "Le climat polaire", "Le climat tropical humide"], x: "C'est le climat du sud de la France." },
    { q: "Comment s'appelle le vent froid et violent qui descend la vallée du Rhône ?", o: ["Le mistral", "Le sirocco", "La tramontane"], x: "La tramontane souffle plutôt en Languedoc et en Roussillon." },
    { q: "Comment appelle-t-on les très fortes pluies saisonnières en Inde ?", o: ["La mousson", "Le blizzard", "Le foehn"], x: "La mousson apporte l'essentiel des pluies de l'année." },
    { q: "Qui a cofondé l'entreprise Apple ?", o: ["Steve Jobs", "Bill Gates", "Mark Zuckerberg"], x: "Steve Jobs a cofondé Apple en mille neuf cent soixante-seize, avec Steve Wozniak." },
    { q: "Qui a cofondé Microsoft ?", o: ["Bill Gates", "Steve Jobs", "Jeff Bezos"], x: "Bill Gates l'a fondé avec Paul Allen, en mille neuf cent soixante-quinze." },
    { q: "Qui a fondé Facebook ?", o: ["Mark Zuckerberg", "Jeff Bezos", "Bill Gates"], x: "Il l'a créé avec des camarades d'université, en deux mille quatre." },
    { q: "Qui a fondé l'entreprise Amazon ?", o: ["Jeff Bezos", "Bill Gates", "Steve Jobs"], x: "Amazon a commencé en vendant des livres sur Internet." },
    { q: "Quels étudiants ont fondé Google ?", o: ["Larry Page et Sergey Brin", "Bill Gates et Paul Allen", "Steve Jobs et Steve Wozniak"], x: "Ils l'ont fondé en mille neuf cent quatre-vingt-dix-huit.", d: 3 },
    { q: "Qui a construit la première automobile à moteur à essence, en mille huit cent quatre-vingt-six ?", o: ["Karl Benz", "Henry Ford", "Louis Renault"], x: "Henry Ford, lui, a rendu la voiture populaire grâce au travail à la chaîne.", d: 3 },
    { q: "Quel savant a découvert la radioactivité, en mille huit cent quatre-vingt-seize ?", o: ["Henri Becquerel", "Marie Curie", "Pierre Curie"], x: "Becquerel a partagé le prix Nobel avec Marie et Pierre Curie.", d: 3 },
    { q: "Quel savant est célèbre pour la formule E égale m c au carré ?", o: ["Albert Einstein", "Isaac Newton", "Marie Curie"], x: "Elle relie la masse et l'énergie." },
    { q: "Qui a fortement amélioré la machine à vapeur au dix-huitième siècle ?", o: ["James Watt", "Denis Papin", "Thomas Edison"], x: "Le Français Denis Papin avait imaginé avant lui une machine à vapeur. Le watt porte le nom de James Watt.", d: 3 },
    { q: "À qui la tour Eiffel doit-elle son nom ?", o: ["À l'ingénieur Gustave Eiffel", "À un roi de France", "À une ville allemande"], x: "Son entreprise l'a construite pour l'Exposition universelle de mille huit cent quatre-vingt-neuf.", k: 1 },
    { q: "Dans un ordinateur, à quoi sert la mémoire vive, ou RAM ?", o: ["À garder les données pendant qu'on travaille", "À stocker les fichiers pour toujours", "À afficher l'image"], x: "La RAM s'efface à l'extinction. Les fichiers sont gardés sur le disque de stockage." },
    { q: "Quel composant est le cerveau de l'ordinateur, qui fait les calculs ?", o: ["Le processeur", "L'écran", "Le clavier"], x: "Le processeur exécute des milliards d'opérations par seconde.", k: 1 },
    { q: "Que devient le contenu de la mémoire vive quand on éteint l'ordinateur ?", o: ["Il s'efface", "Il est conservé", "Il est envoyé sur Internet"], x: "C'est pour ça qu'il faut enregistrer son travail.", d: 3 },
    { q: "Combien de bits y a-t-il dans un octet ?", o: ["Huit", "Dix", "Seize"], s: [/ (huit|8) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (dix|10) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (seize|16) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/], x: "Un octet, c'est huit bits, chacun valant zéro ou un.", d: 3 },
    { q: "Avec quoi déplace-t-on le curseur sur l'écran d'un ordinateur ?", o: ["La souris", "Le clavier", "L'imprimante"], x: "On dit que la souris doit son nom à son fil, qui ressemblait à une queue.", k: 1 },
    { q: "Que fait un moteur de recherche ?", o: ["Il trouve des pages sur Internet", "Il fait avancer une voiture", "Il imprime des documents"], x: "On tape quelques mots, et il cherche les pages qui en parlent.", k: 1 },
    { q: "Comment appelle-t-on un programme malveillant qui se propage d'un ordinateur à l'autre ?", o: ["Un virus informatique", "Un navigateur", "Un pilote"], x: "Un antivirus sert à le repérer et à le supprimer." },
    { q: "Comment appelle-t-on un logiciel pour visiter des sites web ?", o: ["Un navigateur", "Un traitement de texte", "Un tableur"], x: "Firefox ou Chrome sont des navigateurs." },
    { q: "Que signifie IA ?", o: ["Intelligence artificielle", "Internet avancé", "Image animée"], x: "Une intelligence artificielle apprend à partir d'énormes quantités d'exemples." },
    { q: "Quel mathématicien britannique est considéré comme l'un des pères de l'informatique ?", o: ["Alan Turing", "Isaac Newton", "Charles Darwin"], x: "Il a imaginé un test pour savoir si une machine peut sembler penser.", d: 3 },
    { q: "Quelle femme est souvent considérée comme la première programmeuse de l'histoire ?", o: ["Ada Lovelace", "Marie Curie", "George Sand"], x: "Au dix-neuvième siècle, elle a écrit l'un des premiers programmes.", d: 3 },
    { q: "Quel plombier moustachu est le héros de célèbres jeux vidéo ?", o: ["Mario", "Sonic", "Pac-Man"], x: "Sonic est un hérisson bleu, et Pac-Man une boule jaune.", k: 1 },
    { q: "Quel personnage de jeu vidéo, apparu en mille neuf cent quatre-vingt, est une boule jaune qui mange des pastilles ?", o: ["Pac-Man", "Tetris", "Space Invaders"], x: "Pac-Man est l'un des jeux d'arcade les plus célèbres." },
    { q: "Dans quel pays le jeu Tetris a-t-il été inventé ?", o: ["En Union soviétique", "Au Japon", "Aux États-Unis"], x: "Il a été créé à Moscou, en mille neuf cent quatre-vingt-quatre.", d: 3 },
    { q: "Qu'est-ce qu'un algorithme ?", o: ["Une suite d'instructions pour résoudre un problème", "Un type d'écran", "Une maladie d'ordinateur"], x: "Une recette de cuisine est une sorte d'algorithme." },
    { q: "Que fait-on quand on télécharge un fichier ?", o: ["On le copie depuis Internet vers son appareil", "On l'efface", "On l'imprime"], x: "Le fichier arrive alors sur l'ordinateur ou la tablette.", k: 1 },
    { q: "Quel animal est la mascotte du système Linux ?", o: ["Un manchot", "Un renard", "Un chat"], x: "Ce manchot s'appelle Tux.", d: 3 },
    { q: "Le son se propage-t-il dans l'eau ?", o: ["Oui, et plus vite que dans l'air", "Non, jamais", "Oui, mais plus lentement"], x: "Les baleines communiquent sous l'eau sur de très longues distances." },
    { q: "Qu'est-ce qui nous fait tomber vers le sol ?", o: ["La gravité", "Le vent", "La lumière"], x: "La Terre attire tous les objets vers elle.", k: 1 },
    { q: "Pourquoi un bateau en acier flotte-t-il ?", o: ["Sa forme lui fait déplacer beaucoup d'eau", "L'acier est plus léger que l'eau", "Le moteur le soulève"], x: "C'est la poussée d'Archimède.", d: 3 },
    { q: "Quel savant grec a découvert la poussée qui fait flotter les objets ?", o: ["Archimède", "Pythagore", "Aristote"], x: "La légende dit qu'il a crié Eurêka dans son bain." },
    { q: "Laquelle de ces énergies est renouvelable ?", o: ["L'énergie solaire", "Le pétrole", "Le charbon"], x: "Le Soleil, le vent et l'eau ne s'épuisent pas.", k: 1 },
    { q: "Comment appelle-t-on l'énergie liée au mouvement ?", o: ["L'énergie cinétique", "L'énergie nucléaire", "L'énergie chimique"], x: "Plus un objet va vite, plus son énergie cinétique est grande.", d: 3 },
    { q: "Qu'est-ce qui conduit le mieux la chaleur ?", o: ["Le métal", "La laine", "Le bois"], x: "C'est pour ça qu'une cuillère en métal chauffe vite dans une soupe." },
    { q: "Vers quoi pointe l'aiguille d'une boussole ?", o: ["Vers le nord magnétique", "Vers le Soleil", "Vers la mer"], x: "L'aiguille aimantée s'aligne sur le champ magnétique de la Terre." },
    { q: "Pourquoi le ciel est-il bleu ?", o: ["L'air diffuse surtout la lumière bleue du Soleil", "Il reflète la couleur des océans", "Il est coloré par l'ozone"], x: "Ce n'est pas le reflet de la mer, contrairement à une idée reçue.", d: 3 },
    { q: "Que permet un circuit électrique fermé ?", o: ["Au courant de circuler", "Au courant de s'arrêter", "À la pile de se recharger"], x: "Si le circuit est ouvert, l'ampoule s'éteint." },
    { q: "Dans un miroir, comment apparaît ta main droite ?", o: ["Comme une main gauche", "Comme une main droite", "La tête en bas"], x: "Le miroir inverse la gauche et la droite de l'image." },
    { q: "Quels sont les trois états de l'eau ?", o: ["Solide, liquide et gazeux", "Chaud, froid et tiède", "Sucré, salé et amer"], x: "La glace, l'eau, et la vapeur.", k: 1 },
    { q: "Comment s'appelle le passage de l'état solide à l'état liquide ?", o: ["La fusion", "La condensation", "La solidification"], x: "Quand un glaçon fond, c'est une fusion." },
    { q: "Comment s'appelle le passage de l'eau liquide à la vapeur ?", o: ["La vaporisation", "La fusion", "La solidification"], x: "Quand l'eau bout, elle se vaporise." },
    { q: "Comment s'appelle le passage direct de l'état solide à l'état gazeux ?", o: ["La sublimation", "La fusion", "La condensation"], x: "La glace carbonique, par exemple, se sublime sans fondre.", d: 3 },
    { q: "Que veut dire un pH très bas ?", o: ["Que le liquide est très acide", "Qu'il est très basique", "Qu'il est très froid"], x: "En dessous de sept, un liquide est acide.", d: 3 },
    { q: "Quel est le pH de l'eau pure ?", o: ["Sept", "Zero", "Quatorze"], s: [/ (sept|7) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (zero|0) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (quatorze|14) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/], x: "Sept : c'est neutre, ni acide ni basique.", d: 3 },
    { q: "Quel goût a le jus de citron ?", o: ["Acide", "Sucré", "Salé"], x: "Le citron contient de l'acide citrique.", k: 1 },
    { q: "Qu'y a-t-il au centre d'un atome ?", o: ["Un noyau", "Une bulle d'air", "Une étoile"], x: "Le noyau contient des protons et des neutrons." },
    { q: "Quelles particules tournent autour du noyau d'un atome ?", o: ["Les électrons", "Les protons", "Les neutrons"], x: "Les protons et les neutrons, eux, sont dans le noyau.", d: 3 },
    { q: "Quel gaz se dégage quand on mélange du vinaigre et du bicarbonate ?", o: ["Du gaz carbonique", "De l'oxygène", "De l'hélium"], x: "C'est ce gaz qui fait toutes ces bulles.", d: 3 },
    { q: "Que fait le sel quand on le remue dans l'eau ?", o: ["Il se dissout", "Il flotte", "Il explose"], x: "On ne le voit plus, mais l'eau devient salée.", k: 1 },
    { q: "Comment s'appelle un animal qui ne mange que des plantes ?", o: ["Un herbivore", "Un carnivore", "Un insectivore"], x: "La vache et le lapin sont herbivores.", k: 1 },
    { q: "Comment appelle-t-on les animaux qui ont une colonne vertébrale ?", o: ["Les vertébrés", "Les invertébrés", "Les mollusques"], x: "Mammifères, oiseaux, reptiles, amphibiens et poissons sont des vertébrés." },
    { q: "Lequel de ces animaux est un invertébré ?", o: ["La pieuvre", "Le serpent", "La grenouille"], x: "La pieuvre n'a pas de squelette." },
    { q: "Quels animaux allaitent leurs petits ?", o: ["Les mammifères", "Les oiseaux", "Les poissons"], x: "Le mot mammifère vient de mamelle.", k: 1 },
    { q: "Comment un lézard se réchauffe-t-il ?", o: ["En se mettant au soleil", "En gonflant ses plumes", "En mangeant beaucoup"], x: "Les reptiles dépendent de la chaleur extérieure.", k: 1 },
    { q: "Comment appelle-t-on la transformation du têtard en grenouille ?", o: ["La métamorphose", "La mue", "La photosynthèse"], x: "Le têtard perd sa queue et gagne des pattes." },
    { q: "Comment appelle-t-on le changement de peau d'un serpent ?", o: ["La mue", "La métamorphose", "L'hibernation"], x: "Le serpent laisse derrière lui sa vieille peau, en un seul morceau." },
    { q: "Quelle partie de la fleur devient le fruit ?", o: ["L'ovaire", "Les pétales", "Les feuilles"], x: "Après la pollinisation, l'ovaire grossit et devient le fruit.", d: 3 },
    { q: "Qui transporte le pollen d'une fleur à l'autre ?", o: ["Les insectes et le vent", "Les poissons", "Les vers de terre"], x: "Abeilles, papillons et bourdons sont de grands pollinisateurs.", k: 1 },
    { q: "Comment appelle-t-on un tremblement de terre ?", o: ["Un séisme", "Un cyclone", "Une avalanche"], x: "Il se produit quand des roches cassent et glissent en profondeur.", k: 1 },
    { q: "Quelle échelle mesure souvent la magnitude d'un séisme ?", o: ["L'échelle de Richter", "L'échelle de Beaufort", "L'échelle Celsius"], x: "L'échelle de Beaufort mesure la force du vent.", d: 3 },
    { q: "Quelle roche sombre vient de la lave refroidie ?", o: ["Le basalte", "Le calcaire", "La craie"], x: "Le calcaire et la craie se forment au fond des mers.", d: 3 },
    { q: "En quelle roche blanche sont les falaises d'Étretat ?", o: ["La craie", "Le granit", "Le basalte"], x: "La craie est faite de minuscules coquilles accumulées au fond de la mer." },
    { q: "Avec quel appareil mesure-t-on la température ?", o: ["Un thermomètre", "Un baromètre", "Une boussole"], x: "Le baromètre mesure la pression de l'air.", k: 1 },
    { q: "Que mesure un baromètre ?", o: ["La pression de l'air", "La température", "La vitesse du vent"], x: "Quand la pression baisse, le mauvais temps approche souvent." },
    { q: "Comment appelle-t-on un ouragan dans le nord-ouest de l'océan Pacifique ?", o: ["Un typhon", "Une tornade", "Une tempête de sable"], x: "Ouragan, cyclone et typhon désignent le même phénomène, selon la région.", d: 3 },
    { q: "Qu'est-ce que l'effet de serre ?", o: ["Des gaz qui retiennent la chaleur autour de la Terre", "Le froid des pôles", "Un jardin sous verre"], x: "Sans effet de serre, la Terre serait glaciale ; trop d'effet de serre la réchauffe." },
    { q: "Quel gaz, rejeté quand on brûle du pétrole ou du charbon, renforce l'effet de serre ?", o: ["Le gaz carbonique", "L'hélium", "L'azote"], x: "On l'appelle aussi dioxyde de carbone." },
    { q: "Combien de saisons y a-t-il en France ?", o: ["Quatre", "Deux", "Six"], s: [/ (quatre|4) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (deux|2) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (six|6) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/], x: "Le printemps, l'été, l'automne et l'hiver.", k: 1 },
    { q: "Pourquoi y a-t-il des saisons ?", o: ["L'axe de la Terre est penché", "La Terre s'éloigne du Soleil en hiver", "La Lune cache le Soleil"], x: "Ce n'est pas la distance au Soleil : quand c'est l'été au nord, c'est l'hiver au sud.", d: 3 },
    { q: "Quel est le satellite naturel de la Terre ?", o: ["La Lune", "Mars", "Le Soleil"], x: "La Lune tourne autour de la Terre.", k: 1 },
    { q: "Combien de temps la Terre met-elle pour tourner sur elle-même ?", o: ["Environ un jour", "Un mois", "Un an"], x: "C'est ce qui fait le jour et la nuit.", k: 1 },
    { q: "Sur quelle planète se trouve la Grande Tache rouge, une tempête géante ?", o: ["Jupiter", "Mars", "Neptune"], x: "Cette tempête est plus grande que la Terre." },
    { q: "Quelle est la planète la plus éloignée du Soleil ?", o: ["Neptune", "Uranus", "Pluton"], x: "Pluton est une planète naine.", d: 3 },
    { q: "Quelle planète tourne couchée sur le côté ?", o: ["Uranus", "Saturne", "Vénus"], x: "Son axe est presque à plat.", d: 3 },
    { q: "Qu'est-ce qu'une étoile filante ?", o: ["Une poussière qui brûle dans l'atmosphère", "Une étoile qui tombe", "Un avion la nuit"], x: "Ces poussières viennent souvent de comètes." },
    { q: "D'où décollent les fusées européennes Ariane ?", o: ["De Kourou, en Guyane", "De Paris", "De Toulouse"], x: "La Guyane est proche de l'équateur, ce qui aide les fusées.", d: 3 },
    { q: "Qui est le roi des dieux dans la mythologie grecque ?", o: ["Zeus", "Poséidon", "Hadès"], x: "Zeus lance la foudre depuis l'Olympe.", k: 1 },
    { q: "Quel dieu grec règne sur la mer ?", o: ["Poséidon", "Zeus", "Apollon"], x: "Poséidon porte un trident." },
    { q: "Comment les Romains appelaient-ils Zeus ?", o: ["Jupiter", "Mars", "Neptune"], x: "Neptune correspond à Poséidon, et Mars au dieu de la guerre.", d: 3 },
    { q: "Quel héros grec a accompli douze travaux ?", o: ["Héraclès", "Ulysse", "Achille"], x: "Les Romains l'appelaient Hercule." },
    { q: "Quel cheval ailé apparaît dans la mythologie grecque ?", o: ["Pégase", "Cerbère", "Le Minotaure"], x: "Cerbère est un chien à trois têtes.", k: 1 },
    { q: "Quel monstre, mi-homme mi-taureau, vivait dans un labyrinthe ?", o: ["Le Minotaure", "Le centaure", "La Méduse"], x: "Le centaure est mi-homme mi-cheval." },
    { q: "Quel héros a mis dix ans à rentrer chez lui après la guerre de Troie ?", o: ["Ulysse", "Achille", "Hector"], x: "Son voyage est raconté dans l'Odyssée.", d: 3 },
    { q: "Quel est le dieu du tonnerre dans la mythologie nordique ?", o: ["Thor", "Odin", "Loki"], x: "Thor est armé d'un marteau." },
    { q: "Quel dieu égyptien a une tête de chacal ?", o: ["Anubis", "Râ", "Osiris"], x: "Anubis veille sur les morts.", d: 3 },
    { q: "À quel dieu le jeudi doit-il son nom ?", o: ["Jupiter", "Mercure", "Mars"], x: "Le mercredi vient de Mercure, et le mardi de Mars.", d: 3 },
    { q: "Combien de musiciens jouent dans un quatuor ?", o: ["Quatre", "Trois", "Cinq"], s: [/ (quatre|4) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (trois?|3) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (cinq|5) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/], x: "Quatre, comme dans un quatuor à cordes." },
    { q: "Quel instrument se joue avec un archet ?", o: ["Le violon", "La trompette", "Le piano"], x: "On frotte les cordes avec l'archet.", k: 1 },
    { q: "Quel compositeur a écrit Les Quatre Saisons ?", o: ["Vivaldi", "Mozart", "Beethoven"], x: "Antonio Vivaldi était italien." },
    { q: "Quel compositeur a écrit Pierre et le Loup ?", o: ["Prokofiev", "Tchaïkovski", "Ravel"], x: "Chaque personnage y est joué par un instrument : l'oiseau par la flûte, le loup par les cors.", d: 3 },
    { q: "Dans Le Carnaval des animaux, quel animal le violoncelle fait-il chanter ?", o: ["Le cygne", "L'éléphant", "Le lion"], x: "Le Cygne est le morceau le plus célèbre de Camille Saint-Saëns.", d: 3 },
    { q: "Qui a peint Guernica ?", o: ["Pablo Picasso", "Salvador Dalí", "Francisco Goya"], x: "Ce tableau dénonce un bombardement pendant la guerre d'Espagne." },
    { q: "Quel peintre est célèbre pour ses montres molles ?", o: ["Salvador Dalí", "Pablo Picasso", "René Magritte"], x: "Dalí était un grand peintre surréaliste.", d: 3 },
    { q: "Qui a sculpté Le Penseur ?", o: ["Auguste Rodin", "Michel-Ange", "Auguste Bartholdi"], x: "On peut le voir au musée Rodin, à Paris." },
    { q: "Qui a peint le plafond de la chapelle Sixtine ?", o: ["Michel-Ange", "Léonard de Vinci", "Raphaël"], x: "Il y a travaillé environ quatre ans.", d: 3 },
    { q: "Quel monument parisien a été construit pour l'Exposition universelle de mille huit cent quatre-vingt-neuf ?", o: ["La tour Eiffel", "Notre-Dame", "L'Arc de triomphe"], x: "Elle devait être démontée après vingt ans.", k: 1 },
    { q: "Quel architecte a conçu la pyramide de verre du Louvre ?", o: ["Ieoh Ming Pei", "Le Corbusier", "Gustave Eiffel"], x: "Elle a été inaugurée en mille neuf cent quatre-vingt-neuf.", d: 3 },
    { q: "Quel style d'architecture caractérise Notre-Dame de Paris ?", o: ["Le gothique", "Le baroque", "L'art déco"], x: "Grandes voûtes, vitraux et arcs-boutants." },
    { q: "Quel cinéaste français a réalisé Le Voyage dans la Lune, en mille neuf cent deux ?", o: ["Georges Méliès", "Louis Lumière", "Jean Renoir"], x: "Méliès était magicien avant de devenir cinéaste.", d: 3 },
    { q: "Quelle récompense reçoit le meilleur film au festival de Cannes ?", o: ["La Palme d'or", "L'Oscar", "Le César"], x: "Les Oscars sont américains, les César français." },
    { q: "Comment s'appelle la salle où l'on pratique le karaté ou le judo ?", o: ["Le dojo", "Le ring", "Le court"], x: "Dojo veut dire en japonais : le lieu où l'on étudie la voie." },
    { q: "Au karaté, comment s'appelle l'enchaînement de mouvements fait seul, face à des adversaires imaginaires ?", o: ["Le kata", "Le kumite", "Le kimono"], x: "Le kata se travaille avec précision et concentration." },
    { q: "Au karaté, comment s'appelle le combat contre un adversaire ?", o: ["Le kumite", "Le kata", "Le dojo"], x: "Le kumite peut se pratiquer en compétition.", d: 3 },
    { q: "Où est né le karaté moderne ?", o: ["Sur l'île d'Okinawa, au Japon", "En Chine", "En Corée"], x: "Il s'est ensuite répandu dans tout le Japon, puis dans le monde.", d: 3 },
    { q: "Au karaté, quelle ceinture portent les pratiquants les plus expérimentés ?", o: ["La ceinture noire", "La ceinture blanche", "La ceinture jaune"], x: "On commence en blanc, et on gagne des couleurs en progressant.", k: 1 },
    { q: "Au judo, comment s'appelle le point parfait qui met fin au combat ?", o: ["Ippon", "Waza-ari", "Hajime"], x: "Hajime est le signal du début du combat.", d: 3 },
    { q: "De quel pays vient le taekwondo ?", o: ["De Corée", "Du Japon", "De Thaïlande"], x: "Le taekwondo est réputé pour ses coups de pied." },
    { q: "Comment s'appelle l'espace où se déroule un combat de boxe ?", o: ["Le ring", "Le tatami", "Le court"], x: "Le ring est entouré de cordes.", k: 1 },
    { q: "Comment s'appelle le tapis sur lequel on pratique le judo ?", o: ["Le tatami", "Le ring", "Le court"], x: "Le tatami amortit les chutes." },
    { q: "Quelles sont les trois armes de l'escrime ?", o: ["Le fleuret, l'épée et le sabre", "L'arc, la lance et l'épée", "Le sabre, la hache et le bâton"], x: "Chaque arme a ses propres règles.", d: 3 },
    { q: "Combien de joueurs une équipe de handball a-t-elle sur le terrain ?", o: ["Sept", "Six", "Onze"], s: [/ (sept|7) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (six|6) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (onze|11) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/], x: "Six joueurs de champ et un gardien." },
    { q: "Au hockey sur glace, avec quoi joue-t-on ?", o: ["Un palet", "Un ballon", "Une balle de tennis"], x: "Le palet est un disque en caoutchouc.", k: 1 },
    { q: "Combien de joueurs une équipe de hockey sur glace a-t-elle sur la glace ?", o: ["Six", "Cinq", "Onze"], s: [/ (six|6) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (cinq|5) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (onze|11) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/], x: "Cinq joueurs et un gardien.", d: 3 },
    { q: "Combien de points vaut un essai au rugby à quinze ?", o: ["Cinq", "Trois", "Sept"], s: [/ (cinq|5) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (trois?|3) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (sept|7) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/], x: "Cinq points, puis la transformation peut en rapporter deux de plus.", d: 3 },
    { q: "Dans quel sport joue-t-on avec une petite balle sur une table, au-dessus d'un filet ?", o: ["Le tennis de table", "Le squash", "Le golf"], x: "On l'appelle aussi ping-pong.", k: 1 },
    { q: "Au tennis, quel score vient après quinze ?", o: ["Trente", "Vingt", "Quarante"], s: [/ (trente|30) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (vingt|20) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (quarante|40) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/], x: "Quinze, trente, puis quarante." },
    { q: "Sur quelle surface se joue le tournoi de Wimbledon ?", o: ["Sur gazon", "Sur terre battue", "Sur sable"], x: "Roland-Garros se joue sur terre battue." },
    { q: "Au tennis, comment appelle-t-on un service que l'adversaire ne touche même pas ?", o: ["Un ace", "Un smash", "Un lob"], x: "Le smash est un coup frappé fort au-dessus de la tête.", d: 3 },
    { q: "Dans quelle épreuve d'athlétisme utilise-t-on une perche ?", o: ["Le saut à la perche", "Le saut en longueur", "Le lancer du poids"], x: "La perche plie, puis propulse l'athlète au-dessus de la barre.", k: 1 },
    { q: "Combien d'épreuves compte le décathlon ?", o: ["Dix", "Sept", "Cinq"], s: [/ (dix|10) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (sept|7) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (cinq|5) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/], x: "Déca veut dire dix." },
    { q: "Combien d'épreuves compte l'heptathlon ?", o: ["Sept", "Dix", "Cinq"], s: [/ (sept|7) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (dix|10) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (cinq|5) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/], x: "Hepta veut dire sept.", d: 3 },
    { q: "Que lance-t-on au lancer du marteau ?", o: ["Une boule reliée à un câble", "Un vrai marteau", "Un disque"], x: "L'athlète tourne sur lui-même avant de lâcher la boule." },
    { q: "Combien de coureurs compte une équipe de relais quatre fois cent mètres ?", o: ["Quatre", "Deux", "Huit"], s: [/ (quatre|4) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (deux|2) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (huit|8) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/], x: "Chacun court cent mètres, puis passe le témoin.", k: 1 },
    { q: "Quelle nage se pratique sur le dos ?", o: ["Le dos crawlé", "La brasse", "Le papillon"], x: "C'est la seule nage de compétition qu'on fait sur le dos.", k: 1 },
    { q: "Quelle est la nage la plus rapide ?", o: ["Le crawl", "La brasse", "Le dos crawlé"], x: "En nage libre, presque tous les nageurs choisissent le crawl." },
    { q: "Comment s'appelle le sport où l'on fait des figures en musique dans l'eau ?", o: ["La natation artistique", "Le water-polo", "Le plongeon"], x: "On l'appelait autrefois natation synchronisée." },
    { q: "Combien de mètres mesure un bassin olympique ?", o: ["50", "25", "100"], s: [/ (cinquante|50) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (vingt cinq|25) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (cent|100) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/], x: "Cinquante mètres de long." },
    { q: "Sur quoi glisse-t-on en patinage ?", o: ["Sur la glace", "Sur l'herbe", "Sur le sable"], x: "Les patins ont une fine lame en métal.", k: 1 },
    { q: "Quel sport d'hiver combine ski de fond et tir à la carabine ?", o: ["Le biathlon", "Le slalom", "Le curling"], x: "Les biathlètes doivent calmer leur souffle avant de tirer." },
    { q: "Dans quel sport fait-on glisser de lourdes pierres sur la glace, en balayant devant elles ?", o: ["Le curling", "Le bobsleigh", "Le hockey"], x: "Le balayage aide la pierre à aller plus loin.", k: 1 },
    { q: "Quelle ville a accueilli les premiers Jeux olympiques d'hiver, en mille neuf cent vingt-quatre ?", o: ["Chamonix", "Grenoble", "Albertville"], x: "Grenoble les a accueillis en mille neuf cent soixante-huit, Albertville en mille neuf cent quatre-vingt-douze.", d: 3 },
    { q: "Dans quel sport vise-t-on une cible avec des flèches ?", o: ["Le tir à l'arc", "Le golf", "La pétanque"], x: "Le centre de la cible est jaune.", k: 1 },
    { q: "Au golf, comment appelle-t-on un trou réussi en un seul coup ?", o: ["Un trou en un", "Un birdie", "Un bogey"], x: "Le birdie, c'est un coup de moins que prévu ; le bogey, un coup de plus.", d: 3 },
    { q: "Au tir à l'arc, combien vaut le centre de la cible ?", o: ["Dix", "Cent", "Un"], s: [/ (dix|10) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (cent|100) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (un|1) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/], x: "La zone centrale rapporte dix points." },
    { q: "À la pétanque, comment dit-on d'une équipe qui perd sans marquer un seul point ?", o: ["Elle est fanny", "Elle fait un carreau", "Elle pointe"], x: "Un carreau, c'est quand la boule tirée prend la place de celle de l'adversaire.", d: 3 },
    { q: "Quelle célèbre course automobile se court pendant vingt-quatre heures, en France ?", o: ["Les Vingt-Quatre Heures du Mans", "Le Grand Prix de Monaco", "Le Tour de France"], x: "Les pilotes se relaient jour et nuit." },
    { q: "Quel Grand Prix de Formule un se court dans les rues, au bord de la Méditerranée ?", o: ["Monaco", "Lyon", "Bordeaux"], x: "Le circuit traverse la ville et longe le port." },
    { q: "Au Tour de France, quel maillot porte le meilleur grimpeur ?", o: ["Le maillot à pois", "Le maillot vert", "Le maillot jaune"], x: "Il est blanc à pois rouges." },
    { q: "Au Tour de France, quel maillot récompense le meilleur jeune ?", o: ["Le maillot blanc", "Le maillot vert", "Le maillot à pois"], x: "Le vert récompense le classement par points.", d: 3 },
    { q: "Quel animal monte-t-on en équitation ?", o: ["Le cheval", "Le chameau", "La vache"], x: "Le cavalier et son cheval forment une équipe.", k: 1 },
    { q: "En gymnastique féminine, comment s'appelle l'agrès fait de deux barres à hauteurs différentes ?", o: ["Les barres asymétriques", "Les anneaux", "Le cheval d'arçons"], x: "Les anneaux et le cheval d'arçons sont des agrès masculins.", d: 3 },
    { q: "Quelle épreuve d'équitation consiste à franchir des obstacles ?", o: ["Le saut d'obstacles", "Le dressage", "Le polo"], x: "Faire tomber une barre coûte des points de pénalité." },
    { q: "Quelles sont les trois allures naturelles du cheval ?", o: ["Le pas, le trot et le galop", "Le pas, la course et le saut", "Le trot, le sprint et la glissade"], x: "Le galop est l'allure la plus rapide." },
    { q: "Quel compositeur allemand a écrit de nombreuses œuvres pour l'orgue, au dix-huitième siècle ?", o: ["Jean-Sébastien Bach", "Frédéric Chopin", "Claude Debussy"], x: "Bach a composé plus de mille œuvres." },
    { q: "Quel compositeur, né en Pologne, a surtout écrit pour le piano ?", o: ["Frédéric Chopin", "Antonio Vivaldi", "Jean-Sébastien Bach"], x: "Chopin a passé une grande partie de sa vie à Paris." },
    { q: "Quelle chanteuse française est célèbre pour La Vie en rose ?", o: ["Édith Piaf", "Céline Dion", "Dalida"], x: "Édith Piaf a aussi chanté Non, je ne regrette rien." },
    { q: "Quel surnom portait Édith Piaf ?", o: ["La Môme", "La Diva", "La Petite Reine"], x: "On l'appelait la Môme Piaf.", d: 3 },
    { q: "Quel compositeur français a écrit le Boléro ?", o: ["Maurice Ravel", "Claude Debussy", "Georges Bizet"], x: "Le Boléro répète la même mélodie en montant peu à peu en puissance." },
    { q: "Quel opéra de Georges Bizet raconte l'histoire d'une bohémienne à Séville ?", o: ["Carmen", "La Traviata", "La Flûte enchantée"], x: "Carmen est l'un des opéras les plus joués au monde.", d: 3 },
    { q: "Quel compositeur a écrit l'opéra La Flûte enchantée ?", o: ["Mozart", "Verdi", "Wagner"], x: "Mozart l'a composé l'année de sa mort.", d: 3 },
    { q: "Quel compositeur russe a écrit la musique du ballet Le Lac des cygnes ?", o: ["Tchaïkovski", "Prokofiev", "Stravinsky"], x: "Tchaïkovski a aussi écrit Casse-Noisette." },
    { q: "Combien de symphonies Beethoven a-t-il composées ?", o: ["Neuf", "Cinq", "Sept"], s: [/ (neuf|9) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (cinq|5) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (sept|7) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/], x: "Neuf. La dernière se termine par l'Ode à la joie, devenue l'hymne de l'Europe.", d: 3 },
    { q: "À quelle famille d'instruments appartient la trompette ?", o: ["Les cuivres", "Les cordes", "Les percussions"], x: "Le trombone et le cor sont aussi des cuivres." },
    { q: "Lequel de ces instruments est une percussion ?", o: ["Le tambour", "La flûte", "Le violon"], x: "On frappe le tambour pour le faire sonner.", k: 1 },
    { q: "Quel est le plus grand instrument de la famille du violon ?", o: ["La contrebasse", "Le violon", "L'alto"], x: "Le musicien joue de la contrebasse debout, ou assis sur un haut tabouret." },
    { q: "Combien de cordes a un violon ?", o: ["Quatre", "Six", "Cinq"], s: [/ (quatre|4) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (six|6) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (cinq|5) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/], x: "Quatre cordes, frottées avec un archet." },
    { q: "Quel instrument à clavier et à tuyaux trouve-t-on souvent dans les églises ?", o: ["L'orgue", "Le piano", "L'accordéon"], x: "L'air passe dans des tuyaux de toutes les tailles.", k: 1 },
    { q: "Quel genre musical est né au début du vingtième siècle, à La Nouvelle-Orléans ?", o: ["Le jazz", "Le rock", "Le reggae"], x: "Louis Armstrong est l'un de ses plus grands musiciens." },
    { q: "De quel pays vient le reggae ?", o: ["La Jamaïque", "Cuba", "Le Brésil"], x: "Bob Marley en est le chanteur le plus célèbre." },
    { q: "De quel pays vient le flamenco ?", o: ["L'Espagne", "Le Portugal", "L'Argentine"], x: "Le flamenco vient d'Andalousie, dans le sud de l'Espagne." },
    { q: "Combien de lignes compte une portée de musique ?", o: ["Cinq", "Quatre", "Sept"], s: [/ (cinq|5) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (quatre|4) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (sept|7) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/], x: "On écrit les notes sur et entre ces cinq lignes.", d: 3 },
    { q: "Comment s'appelle l'hymne national de la France ?", o: ["La Marseillaise", "Frère Jacques", "Au clair de la lune"], x: "On la chante lors des grandes cérémonies et avant les matchs.", k: 1 },
    { q: "Qui a écrit La Marseillaise ?", o: ["Rouget de Lisle", "Victor Hugo", "Napoléon"], x: "Il l'a écrite à Strasbourg, en mille sept cent quatre-vingt-douze.", d: 3 },
    { q: "Quel groupe de Liverpool chantait Yesterday et Let It Be ?", o: ["Les Beatles", "Les Rolling Stones", "Queen"], x: "Les Beatles comptaient quatre musiciens." },
    { q: "Quel chanteur était surnommé le King, le roi du rock ?", o: ["Elvis Presley", "Michael Jackson", "Johnny Hallyday"], x: "Elvis Presley a rendu le rock'n'roll célèbre dans le monde entier." },
    { q: "Quel chanteur était surnommé le roi de la pop ?", o: ["Michael Jackson", "Elvis Presley", "Freddie Mercury"], x: "Son album Thriller est l'un des plus vendus de l'histoire." },
    { q: "Qui a peint La Nuit étoilée ?", o: ["Vincent Van Gogh", "Claude Monet", "Pablo Picasso"], x: "Van Gogh l'a peinte en mille huit cent quatre-vingt-neuf, en Provence." },
    { q: "De quel pays venait Vincent Van Gogh ?", o: ["Des Pays-Bas", "De France", "D'Espagne"], x: "Il a pourtant peint ses tableaux les plus célèbres en France.", d: 3 },
    { q: "Quel peintre impressionniste a peint Le Bal du moulin de la Galette ?", o: ["Auguste Renoir", "Claude Monet", "Edgar Degas"], x: "Ce tableau montre une fête joyeuse à Montmartre.", d: 3 },
    { q: "Quel peintre a représenté de nombreuses danseuses de ballet ?", o: ["Edgar Degas", "Paul Cézanne", "Henri Matisse"], x: "Degas a aussi sculpté une célèbre petite danseuse.", d: 3 },
    { q: "Quel peintre a inventé le cubisme avec Georges Braque ?", o: ["Pablo Picasso", "Claude Monet", "Léonard de Vinci"], x: "Le cubisme montre les objets sous plusieurs angles à la fois." },
    { q: "Quel peintre norvégien a peint Le Cri ?", o: ["Edvard Munch", "Gustav Klimt", "Vincent Van Gogh"], x: "Le Cri est l'un des tableaux les plus célèbres au monde.", d: 3 },
    { q: "Quel peintre néerlandais a peint La Jeune Fille à la perle ?", o: ["Johannes Vermeer", "Rembrandt", "Rubens"], x: "Vermeer est célèbre pour sa lumière douce.", d: 3 },
    { q: "En plus de peindre, que faisait Léonard de Vinci ?", o: ["Il imaginait des machines", "Il était pharaon", "Il était astronaute"], x: "Il a dessiné des machines volantes, des siècles avant l'avion.", k: 1 },
    { q: "Dans quelle ville française Léonard de Vinci a-t-il fini sa vie ?", o: ["Amboise", "Paris", "Lyon"], x: "Il y a vécu ses dernières années, invité par le roi François Premier.", d: 3 },
    { q: "Quelle célèbre statue de Michel-Ange représente le jeune berger vainqueur de Goliath ?", o: ["Le David", "Le Penseur", "La Vénus de Milo"], x: "Le David se trouve à Florence et mesure plus de cinq mètres." },
    { q: "Dans quel musée se trouve la Vénus de Milo ?", o: ["Le Louvre", "Le musée d'Orsay", "Le British Museum"], x: "C'est une statue grecque de l'Antiquité.", d: 3 },
    { q: "Quel peintre a peint la montagne Sainte-Victoire des dizaines de fois ?", o: ["Paul Cézanne", "Henri Matisse", "Paul Gauguin"], x: "Cette montagne se trouve près d'Aix-en-Provence, la ville de Cézanne.", d: 3 },
    { q: "Sur quoi le peintre mélange-t-il ses couleurs ?", o: ["Une palette", "Un archet", "Une truelle"], x: "L'archet sert au violon, la truelle au maçon.", k: 1 },
    { q: "Quel peintre français est parti peindre à Tahiti ?", o: ["Paul Gauguin", "Claude Monet", "Edgar Degas"], x: "Ses tableaux de Polynésie sont pleins de couleurs vives.", d: 3 },
    { q: "Qui a écrit Le Malade imaginaire et L'Avare ?", o: ["Molière", "Victor Hugo", "Jules Verne"], x: "Molière était aussi comédien." },
    { q: "Quel était le vrai nom de Molière ?", o: ["Jean-Baptiste Poquelin", "Jean de La Fontaine", "François-Marie Arouet"], x: "François-Marie Arouet, c'est le vrai nom de Voltaire.", d: 3 },
    { q: "Qui a écrit Le Tour du monde en quatre-vingts jours ?", o: ["Jules Verne", "Alexandre Dumas", "Victor Hugo"], x: "Le héros, Phileas Fogg, fait le pari de faire le tour du monde." },
    { q: "Qui a écrit Les Trois Mousquetaires ?", o: ["Alexandre Dumas", "Jules Verne", "Émile Zola"], x: "Athos, Porthos et Aramis, accompagnés de d'Artagnan." },
    { q: "Avec d'Artagnan, combien sont les héros des Trois Mousquetaires ?", o: ["Quatre", "Trois", "Cinq"], s: [/ (quatre|4) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (trois?|3) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (cinq|5) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/], x: "Athos, Porthos, Aramis et d'Artagnan : quatre !", d: 3 },
    { q: "Qui a écrit Germinal, sur la vie des mineurs ?", o: ["Émile Zola", "Victor Hugo", "Guy de Maupassant"], x: "Zola a vécu parmi les mineurs pour préparer son roman.", d: 3 },
    { q: "Qui a écrit Roméo et Juliette ?", o: ["William Shakespeare", "Molière", "Victor Hugo"], x: "Shakespeare est le plus célèbre auteur anglais." },
    { q: "Dans quelle ville se déroule Roméo et Juliette ?", o: ["Vérone", "Venise", "Florence"], x: "Vérone est une ville du nord de l'Italie.", d: 3 },
    { q: "Dans Notre-Dame de Paris, comment s'appelle le sonneur de cloches ?", o: ["Quasimodo", "Jean Valjean", "Gavroche"], x: "Jean Valjean et Gavroche sont des personnages des Misérables." },
    { q: "Quel ancien bagnard est le héros des Misérables ?", o: ["Jean Valjean", "Javert", "Quasimodo"], x: "Javert est le policier qui le poursuit.", d: 3 },
    { q: "Dans Le Petit Prince, quel animal demande à être apprivoisé ?", o: ["Le renard", "Le serpent", "Le mouton"], x: "C'est le renard qui confie son secret au Petit Prince." },
    { q: "Qui a écrit la fable Le Lièvre et la Tortue ?", o: ["Jean de La Fontaine", "Charles Perrault", "Molière"], x: "Rien ne sert de courir, il faut partir à point.", k: 1 },
    { q: "De quel fabuliste grec de l'Antiquité La Fontaine s'est-il souvent inspiré ?", o: ["Ésope", "Homère", "Platon"], x: "Homère a écrit l'Iliade et l'Odyssée, Platon était philosophe.", d: 3 },
    { q: "Quel détective habite au deux cent vingt-et-un B, Baker Street, à Londres ?", o: ["Sherlock Holmes", "Hercule Poirot", "Arsène Lupin"], x: "Il a été créé par Arthur Conan Doyle." },
    { q: "Qui a créé Arsène Lupin, le gentleman cambrioleur ?", o: ["Maurice Leblanc", "Agatha Christie", "Georges Simenon"], x: "Agatha Christie a créé Hercule Poirot, et Simenon le commissaire Maigret.", d: 3 },
    { q: "Quel jeune reporter part à l'aventure avec son chien Milou ?", o: ["Tintin", "Spirou", "Astérix"], x: "Tintin a été créé par le Belge Hergé.", k: 1 },
    { q: "Qui a créé Tintin ?", o: ["Hergé", "René Goscinny", "Albert Uderzo"], x: "Goscinny et Uderzo ont créé Astérix." },
    { q: "Quel petit Gaulois boit de la potion magique pour devenir très fort ?", o: ["Astérix", "Tintin", "Obélix"], x: "Obélix n'en a pas besoin : il est tombé dedans quand il était petit.", k: 1 },
    { q: "Quel druide prépare la potion magique dans Astérix ?", o: ["Panoramix", "Abraracourcix", "Assurancetourix"], x: "Abraracourcix est le chef du village, et Assurancetourix le barde." },
    { q: "Qui a écrit Les Fleurs du mal ?", o: ["Charles Baudelaire", "Arthur Rimbaud", "Paul Verlaine"], x: "C'est un célèbre recueil de poèmes du dix-neuvième siècle.", d: 3 },
    { q: "Qui a écrit Le Livre de la jungle ?", o: ["Rudyard Kipling", "Jules Verne", "Mark Twain"], x: "Mowgli y est élevé par des loups." },
    { q: "Dans Le Livre de la jungle, comment s'appelle la panthère noire ?", o: ["Bagheera", "Baloo", "Shere Khan"], x: "Baloo est l'ours, et Shere Khan le tigre." },
    { q: "Quel écrivain britannique a écrit Alice au pays des merveilles ?", o: ["Lewis Carroll", "Charles Dickens", "Roald Dahl"], x: "Alice y suit un lapin blanc pressé.", d: 3 },
    { q: "Qui a écrit Charlie et la Chocolaterie ?", o: ["Roald Dahl", "Lewis Carroll", "Charles Dickens"], x: "Charlie y visite l'usine de Willy Wonka." },
    { q: "Dans quelle école Harry Potter apprend-il la magie ?", o: ["Poudlard", "Narnia", "Le pays imaginaire"], x: "Poudlard est une école de sorcellerie.", k: 1 },
    { q: "Quel acteur jouait Charlot, le vagabond au chapeau melon ?", o: ["Charlie Chaplin", "Buster Keaton", "Louis de Funès"], x: "Charlot est un héros du cinéma muet." },
    { q: "Quel acteur français jouait le gendarme de Saint-Tropez ?", o: ["Louis de Funès", "Jean Gabin", "Bourvil"], x: "Louis de Funès était célèbre pour ses grimaces." },
    { q: "Quel studio a créé Mickey Mouse ?", o: ["Disney", "Pixar", "DreamWorks"], x: "Mickey est apparu en mille neuf cent vingt-huit.", k: 1 },
    { q: "Quel a été le premier long métrage entièrement en images de synthèse ?", o: ["Toy Story", "Shrek", "Le Roi lion"], x: "Toy Story est sorti en mille neuf cent quatre-vingt-quinze.", d: 3 },
    { q: "Dans Le Roi lion, comment s'appelle le lionceau héros ?", o: ["Simba", "Nala", "Mufasa"], x: "Mufasa est son père, et Nala son amie.", k: 1 },
    { q: "Quel poisson est Nemo, dans Le Monde de Nemo ?", o: ["Un poisson-clown", "Un requin", "Un poisson-chirurgien"], x: "Dory, son amie, est un poisson-chirurgien bleu.", k: 1 },
    { q: "Quel réalisateur a fait Les Dents de la mer et E.T. ?", o: ["Steven Spielberg", "George Lucas", "James Cameron"], x: "Il a aussi réalisé Jurassic Park." },
    { q: "Dans Star Wars, qui est le père de Luke Skywalker ?", o: ["Dark Vador", "Yoda", "Obi-Wan Kenobi"], x: "C'est l'une des révélations les plus célèbres du cinéma." },
    { q: "Dans quel film des dinosaures sont-ils recréés dans un parc ?", o: ["Jurassic Park", "King Kong", "Godzilla"], x: "Les scientifiques y recréent des dinosaures à partir d'ADN.", k: 1 },
    { q: "Dans quel jeu vidéo construit-on un monde avec des cubes ?", o: ["Minecraft", "Tetris", "Pac-Man"], x: "Minecraft est l'un des jeux les plus vendus de l'histoire.", k: 1 },
    { q: "Dans Minecraft, quel monstre vert explose quand il s'approche ?", o: ["Le creeper", "Le zombie", "L'enderman"], x: "Il s'approche sans bruit, puis siffle juste avant d'exploser." },
    { q: "Quel Pokémon jaune est la mascotte de la série ?", o: ["Pikachu", "Salamèche", "Bulbizarre"], x: "Pikachu lance des éclairs.", k: 1 },
    { q: "De quel type est Pikachu ?", o: ["Électrik", "Feu", "Eau"], x: "Ses joues rouges produisent de l'électricité." },
    { q: "Combien de Pokémon comptait la toute première génération ?", o: ["151", "150", "100"], s: [/ (cent cinquante et un|151) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (cent cinquante|150) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/, / (cent|100) (?!(et )?(un|une|deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingts?|trente|quarante|cinquante|soixante|cents?|mille)( |$))/], x: "Cent cinquante et un, le dernier étant Mew.", d: 3 },
    { q: "Quel Pokémon de feu a une flamme au bout de la queue ?", o: ["Salamèche", "Carapuce", "Pikachu"], x: "Carapuce est une petite tortue de type Eau." },
    { q: "Quelle entreprise japonaise a créé Mario et Zelda ?", o: ["Nintendo", "Sony", "Sega"], x: "Nintendo fabriquait au départ des cartes à jouer." },
    { q: "Quelle entreprise fabrique la console PlayStation ?", o: ["Sony", "Nintendo", "Microsoft"], x: "Microsoft fabrique la Xbox." },
    { q: "Comment s'appelle le frère de Mario, habillé en vert ?", o: ["Luigi", "Wario", "Toad"], x: "Luigi est plus grand que Mario.", k: 1 },
    { q: "Quelle princesse Mario doit-il le plus souvent sauver ?", o: ["Peach", "Zelda", "Daisy"], x: "Zelda est la princesse d'une autre série de Nintendo." },
    { q: "Quel hérisson bleu, mascotte de Sega, court très vite ?", o: ["Sonic", "Mario", "Kirby"], x: "Sonic ramasse des anneaux dorés.", k: 1 },
    { q: "Dans les jeux The Legend of Zelda, comment s'appelle le héros ?", o: ["Link", "Zelda", "Ganon"], x: "Zelda est la princesse, et Ganon le méchant.", d: 3 },
    { q: "Quelle console portable de Nintendo, sortie en mille neuf cent quatre-vingt-neuf, a rendu Tetris célèbre ?", o: ["La Game Boy", "La Switch", "La PSP"], x: "Dans de nombreux pays, elle était vendue avec Tetris.", d: 3 },
    { q: "Quel jeu vidéo de mille neuf cent soixante-douze imitait le tennis de table ?", o: ["Pong", "Tetris", "Pac-Man"], x: "Pong est l'un des tout premiers jeux vidéo à succès.", d: 3 },
    { q: "Comment s'appelle le petit du pigeon ?", o: ["Le pigeonneau", "Le pigeonnet", "Le pigeonnon"], x: "Le petit du pigeon s'appelle le pigeonneau.", k: 1 },
    { q: "Comment s'appelle le petit du tigre ?", o: ["Le tigreau", "Le tigron", "Le tigrillon"], x: "Le petit du tigre s'appelle le tigreau." },
    { q: "Comment s'appelle le petit du chameau ?", o: ["Le chamelon", "Le chamelet", "Le chameauton"], x: "Le petit du chameau s'appelle le chamelon." },
    { q: "Comment s'appelle le petit du dauphin ?", o: ["Le delphineau", "Le dauphinet", "Le dauphineau"], x: "Le petit du dauphin s'appelle le delphineau." },
    { q: "Comment s'appelle le petit de la baleine ?", o: ["Le baleineau", "Le baleinon", "Le baleinet"], x: "Le petit de la baleine s'appelle le baleineau.", k: 1 },
    { q: "Comment s'appelle le petit de la grenouille ?", o: ["Le têtard", "Le grenouillon", "Le crapaudin"], x: "Le petit de la grenouille est le têtard : il vit dans l'eau avant de devenir grenouille.", k: 1 },
    { q: "Comment s'appelle le petit de l'oiseau ?", o: ["L'oisillon", "L'oiselet", "L'oison"], x: "Le petit de l'oiseau s'appelle l'oisillon. L'oison, lui, est le petit de l'oie.", k: 1 },
    { q: "Comment s'appelle le petit du canard ?", o: ["Le caneton", "Le canardeau", "Le canardon"], x: "Le petit du canard s'appelle le caneton.", k: 1 },
    { q: "Comment s'appelle le petit de l'oie ?", o: ["L'oison", "L'oisillon", "L'oiseton"], x: "Le petit de l'oie s'appelle l'oison." },
    { q: "Comment s'appelle le petit de l'aigle ?", o: ["L'aiglon", "L'aiglet", "L'aigleau"], x: "Le petit de l'aigle s'appelle l'aiglon.", k: 1 },
    { q: "Comment s'appelle le petit de la chèvre ?", o: ["Le chevreau", "Le chevrillon", "Le chèvreton"], x: "Le petit de la chèvre s'appelle le chevreau, ou le cabri.", k: 1 },
    { q: "Comment s'appelle le petit du mouton ?", o: ["L'agneau", "Le moutonneau", "Le moutonnet"], x: "Le petit du mouton s'appelle l'agneau.", k: 1 },
    { q: "Comment s'appelle le petit du cochon ?", o: ["Le porcelet", "Le cochonnet", "Le porcin"], x: "Le petit du cochon s'appelle le porcelet. Le cochonnet, c'est la petite boule de la pétanque.", k: 1 },
    { q: "Comment s'appelle le petit du cerf ?", o: ["Le faon", "Le cerfeau", "Le daguet"], x: "Le petit du cerf et de la biche s'appelle le faon. Le daguet est un jeune cerf qui a déjà ses premiers bois." },
    { q: "Comment s'appelle le petit de l'ours ?", o: ["L'ourson", "L'oursin", "L'oursillon"], x: "Le petit de l'ours s'appelle l'ourson. L'oursin, lui, vit dans la mer.", k: 1 },
    { q: "Comment s'appelle le petit de l'éléphant ?", o: ["L'éléphanteau", "L'éléphantin", "L'éléphonneau"], x: "Le petit de l'éléphant s'appelle l'éléphanteau.", k: 1 },
    { q: "Comment s'appelle le petit du chat ?", o: ["Le chaton", "Le chatonnet", "Le chatelet"], x: "Le petit du chat s'appelle le chaton.", k: 1 },
    { q: "Comment s'appelle le petit du chien ?", o: ["Le chiot", "Le chienneau", "Le chiennet"], x: "Le petit du chien s'appelle le chiot.", k: 1 },
    { q: "Comment s'appelle le petit du renard ?", o: ["Le renardeau", "Le renardon", "Le renardin"], x: "Le petit du renard s'appelle le renardeau.", k: 1 },
    { q: "Comment s'appelle le petit de l'âne ?", o: ["L'ânon", "L'ânet", "L'ânesson"], x: "Le petit de l'âne s'appelle l'ânon.", k: 1 },
    { q: "Comment s'appelle le petit du sanglier ?", o: ["Le marcassin", "Le sanglon", "Le pourceau"], x: "Le petit du sanglier s'appelle le marcassin : il porte des rayures sur le dos." },
    { q: "Comment s'appelle le petit de la souris ?", o: ["Le souriceau", "Le sourinet", "Le souriton"], x: "Le petit de la souris s'appelle le souriceau." },
    { q: "Comment s'appelle le petit de la girafe ?", o: ["Le girafon", "Le girafet", "Le giraflon"], x: "Le petit de la girafe s'appelle le girafon, ou le girafeau." },
    { q: "Comment s'appelle le petit du phoque ?", o: ["Le blanchon", "Le phoquet", "Le phoqueau"], x: "Le blanchon est le petit du phoque, tout blanc à la naissance." },
    { q: "Comment s'appelle le petit du rat ?", o: ["Le raton", "Le ratel", "Le ratin"], x: "Le petit du rat s'appelle le raton." },
    { q: "Comment s'appelle le petit du papillon ?", o: ["La chenille", "La larvette", "La nymphette"], x: "Avant d'être papillon, il est chenille, puis chrysalide.", k: 1 },
    { q: "Comment naissent les bébés requins ?", o: ["Selon l'espèce, en sortant d'un œuf ou directement vivants", "Toujours dans un nid de sable", "Toujours sous forme de têtard"], x: "Certains requins pondent des œufs, d'autres mettent au monde des petits déjà formés, capables de nager tout de suite.", d: 3 },
    { q: "Comment s'appelle le bébé kangourou ?", o: ["Le joey", "Le kangourin", "Le marsupiot"], x: "En Australie, on appelle le petit du kangourou un joey. Il grandit dans la poche de sa mère." },
    { q: "Que boit le bébé baleine ?", o: ["Le lait de sa mère", "De l'eau de mer", "Du plancton liquide"], x: "La baleine est un mammifère : elle allaite son petit, même sous l'eau.", k: 1 }
  ];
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
  /* Difficulté des questions : k = facile (enfants), d: 3 = difficile, sinon intermédiaire.
     Enfant : uniquement des faciles. Ado : faciles et intermédiaires, un peu de difficile.
     Adulte : la part de difficiles monte avec la difficulté de la partie (débutant → maître). */
  var QTIER = [[], [], [], []]; QUIZ.forEach(function (x) { QTIER[x.k ? 1 : x.d === 3 ? 3 : 2].push(x); });
  var QMIX = { enfant: [1, 0, 0], ado: [0.45, 0.45, 0.1], debutant: [0.3, 0.5, 0.2], intermediaire: [0.15, 0.5, 0.35], expert: [0.05, 0.3, 0.65], maitre: [0, 0.2, 0.8] };
  function quizPick(lv, df) {
    var w = lv === "enfant" ? QMIX.enfant : lv === "ado" ? QMIX.ado : (QMIX[df] || QMIX.intermediaire), r = Math.random(), t = r < w[0] ? 1 : r < w[0] + w[1] ? 2 : 3;
    if (!QTIER[t].length) t = 2;
    /* ~30 % du temps : on repose une question ratée dont la révision est due (carnet « Mes erreurs »). */
    if (Math.random() < 0.3) { var due = errDue(lv === "enfant"); if (due.length) return pick(due); }
    return fresh(QTIER[t]);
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
  var MC = {
    welcome: function (n) { var m = thisMoment(); return pick(["Bienvenue dans NEXUS, " + n + ". " + m.charAt(0).toUpperCase() + m.slice(1) + ", votre intelligence sera votre meilleure arme.", hello() + " " + n + ". Bienvenue dans NEXUS. Ici, chaque mot peut vous trahir, ou vous sauver."]); },
    presentN: function (v) { var ns = v.players.map(function (p) { return p.name; }); return v.players.length + " participants, des mots secrets, et une seule ambition : découvrir ce que les autres tentent de dissimuler. Autour de la table : " + ns.slice(0, -1).join(", ") + " et " + ns[ns.length - 1] + "."; },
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
  function paint() { var o = Math.max(0, Face.open); Face.list = Face.list.filter(function (f) { return f.isConnected; }); Face.list.forEach(function (f) { var m = f.querySelector(".dmouth"), im = f.querySelector(".dimg"); if (m) { m.style.transform = "translate(-50%,-30%) rotate(var(--rot)) scaleY(" + (0.12 + o * 0.62).toFixed(3) + ")"; m.style.opacity = o > 0.06 ? Math.min(0.75, 0.2 + o * 0.6).toFixed(2) : "0"; } if (im) im.style.transform = "translateY(" + (o * 1.3).toFixed(2) + "%) rotate(" + (o * -0.9).toFixed(2) + "deg) scale(" + (1 + o * 0.012).toFixed(4) + ")"; f.classList.toggle("spk", o > 0.12); }); }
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
    function points() { var oc = document.createElement("canvas"); oc.width = w; oc.height = h; var o2 = oc.getContext("2d"); drawTitle(o2, "#fff"); var d = o2.getImageData(0, 0, w, h).data, pts = [], step = Math.max(3, Math.round(fs / 18)); for (var y = 0; y < h; y += step) for (var x = 0; x < w; x += step) if (d[(y * w + x) * 4 + 3] > 140) pts.push([x, y]); while (pts.length > (LITE ? 260 : 520)) pts.splice(Math.floor(Math.random() * pts.length), 1); return pts; }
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
    function rs() { W = cv.width = innerWidth; H = cv.height = innerHeight; } rs(); addEventListener("resize", rs);
    for (var i = 0; i < 38; i++) P.push({ x: Math.random(), y: Math.random(), r: Math.random() * 1.8 + .4, s: Math.random() * .00006 + .00002, a: Math.random() * .5 + .15, p: Math.random() * 6 });
    var last = 0; (function loop(t) { requestAnimationFrame(loop); if (t - last < (LITE ? 110 : 40) || document.hidden || (LITE && last && document.body.classList.contains("inroom")) || (last && document.querySelector("#devil,#celeb,#cine"))) return; last = t;
      var g = cx.createRadialGradient(W * .5, H * -.1, 10, W * .5, H * .3, Math.max(W, H)); g.addColorStop(0, "#5a0b16"); g.addColorStop(.55, "#14030a"); g.addColorStop(1, "#050813"); cx.fillStyle = g; cx.fillRect(0, 0, W, H);
      P.forEach(function (p) { p.y -= p.s * 40; if (p.y < -.02) { p.y = 1.02; p.x = Math.random(); } var tw = .5 + .5 * Math.sin(t / 900 + p.p); cx.globalAlpha = p.a * tw; cx.fillStyle = "#ffffff"; cx.beginPath(); cx.arc(p.x * W, p.y * H, p.r, 0, 6.3); cx.fill(); }); cx.globalAlpha = 1; })(0);
  })();

  /* ================= ÉTAT ================= */
  var G = null, meta = null, ui = { pending: null, ticker: null, abort: false };
  var MODES = { solo: "Solo", famille: "Famille", competition: "Compétition", junior: "Junior" };
  function show(html) { document.body.classList.remove("inroom"); APP.innerHTML = '<div class="fade">' + html + "</div>"; window.scrollTo(0, 0);  fitScreen(); }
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
  function toMenu() { ui.abort = true; ui.pending = null; clearTicker(); try { stopTimer(); } catch (e) {} document.body.classList.remove("urgent"); if (Mic.on && Mic.stop) Mic.stop(); Voice.flush(); var dv = document.querySelector("#devil.vid"); if (dv && dv._fin) dv._fin(); var cbx = $("#celeb"); if (cbx) cbx.remove(); var ak = $("#ask"); if (ak) ak.remove(); hideSub(); Cine.set("menu"); G = null; screenMenu(); }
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
  function screenMenu() {
    var save = LS.get("nexus_save", null), l = Prof.lvl(), dd = Prof.d.daily[Prof.day()], dayDone = dd && dd.solved;
    show('<div class="center" style="padding-top:2px"><div class="logo" style="font-size:2.3rem">NEXUS</div>' +
      '<div class="row" style="justify-content:center;margin:6px 0"><span class="pill">Niveau <b class="gold">' + l + '</b></span><span class="pill">🔥 Série <b class="gold">' + Prof.d.streak + '</b> j</span><span class="pill">🏆 <b class="gold">' + Prof.d.wins + '</b> victoires</span></div>' +
      '<div style="max-width:300px;margin:0 auto" class="xp"><i style="width:' + Math.round(Prof.prog() * 100) + '%"></i></div></div><div class="menu">' +
      '<button id="mNew" class="big" style="padding:11px">Nouvelle partie</button>' + (save ? '<button id="mRes" class="ghost">Reprendre (manche ' + save.round + ', tour ' + save.turn + ')</button>' : "") +
      '<button id="mDaily" class="' + (dayDone ? "ghost" : "") + '">🌅 Défi du jour ' + (dayDone ? "— résolu ✔" : dd && dd.gave ? "— mot révélé" : "— nouveau !") + '</button>' +
      '<div class="row" style="justify-content:center"><button id="mTrain" class="ghost sm">Entraînement</button><button id="mQuiz" class="ghost sm">❓ Quiz seul</button><button id="mTut" class="ghost sm">Tutoriel</button><button id="mRules" class="ghost sm">Règlement</button><button id="mLearn" class="ghost sm">📚 Apprendre</button><button id="mProf" class="ghost sm">Succès</button><button id="mIntro" class="ghost sm">Revoir l\'intro</button><button id="mHist" class="ghost sm">Historique</button><button id="mLb" class="ghost sm">Classement</button></div>' +
      '<div class="mut center" style="font-size:.72rem">' + (srv.sem ? "Moteur sémantique : tous les mots français" : "Mode hors ligne : lexique limité") + ' · Voix : ' + (srv.tts ? "neuronale" : "du navigateur") + ' · Dictée : ' + (srv.stt || WebSR ? "disponible" : "indisponible") + "</div></div>");
    $("#mNew").onclick = screenSetup; $("#mTut").onclick = screenTutorial; $("#mTrain").onclick = function () { screenTrain(false); }; $("#mQuiz").onclick = screenQuiz; $("#mDaily").onclick = function () { screenTrain(true); }; $("#mRules").onclick = function () { screenRules(); }; $("#mLearn").onclick = function () { location.href = "apprendre.html"; }; $("#mHist").onclick = screenHistory; $("#mLb").onclick = screenLeaderboard; $("#mProf").onclick = screenProfile; $("#mIntro").onclick = async function () { await cinematic(); screenMenu(); };
    if (save) $("#mRes").onclick = function () { Aud.init(); resumeGame(save); };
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
      if (!daily) { var nE = errCount(), nD = errDue().length, eb = document.createElement("button"); eb.className = "ghost"; eb.id = "errGo"; eb.style.marginLeft = "8px"; eb.textContent = "📒 Revoir mes erreurs" + (nE ? " (" + (nD || nE) + ")" : ""); eb.onclick = function () { errReview(function () { screenTrain(false); }); }; $("#back").parentNode.appendChild(eb); }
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
  function screenQuiz() {
    Aud.init(); ui.abort = false; var best = LS.get("nexus_quiz_best", {}), st = LS.get("nexus_quiz_lv", { lv: "adulte", df: "intermediaire" });
    var LV = [["enfant", "Enfant", "7-10 ans"], ["ado", "Ado", "11-16 ans"], ["adulte", "Adulte", "choisissez la difficulté"]];
    function key() { return st.lv === "adulte" ? "adulte-" + st.df : st.lv; }
    function r() {
      var b = best[key()];
      show('<h2 class="center">❓ Quiz seul</h2><div class="panel center"><p class="mut" style="margin:2px 0 8px">' + QZ_N + ' questions de culture générale, posées par Hadès. Touchez une réponse ou répondez à voix haute.</p>' +
        '<h3>Votre niveau</h3><div class="row">' + LV.map(function (x) { return '<div class="card grow ' + (st.lv === x[0] ? "sel" : "") + '" data-lv="' + x[0] + '" style="padding:8px;text-align:center"><b>' + x[1] + '</b><br><span class="mut" style="font-size:.75rem">' + x[2] + "</span></div>"; }).join("") + "</div>" +
        (st.lv === "adulte" ? '<h3 style="margin-top:8px">Difficulté</h3><div class="row">' + Object.keys(NX.DIFF).map(function (k) { return '<div class="card grow ' + (st.df === k ? "sel" : "") + '" data-df="' + k + '" style="padding:7px;text-align:center">' + NX.DIFF[k].label + "</div>"; }).join("") + "</div>" : "") +
        '<p class="gold" style="margin:10px 0 2px">' + (b != null ? "Meilleur score à ce niveau : " + b + " / " + QZ_N : "Aucun score à ce niveau pour l'instant.") + '</p></div><div class="center" style="margin-top:10px"><button class="ghost" id="back">Retour</button> <button id="qgo" class="big" style="padding:10px 34px">Commencer</button></div>');
      document.querySelectorAll("[data-lv]").forEach(function (e) { e.onclick = function () { st.lv = e.dataset.lv; r(); }; });
      document.querySelectorAll("[data-df]").forEach(function (e) { e.onclick = function () { st.df = e.dataset.df; r(); }; });
      $("#back").onclick = function () { Cine.set("menu"); screenMenu(); }; $("#qgo").onclick = function () { LS.set("nexus_quiz_lv", st); run(); };
    }
    async function run() {
      var sc = 0, stop = false, k = key(); ui.abort = false; ui.quizOn = true; Cine.set("think");
      show('<h2 class="center">❓ Quiz seul</h2><div class="panel center"><div class="row" style="justify-content:center"><span class="pill">Question <b class="gold" id="qn">1</b> / ' + QZ_N + '</span><span class="pill">Score <b class="gold" id="qs">0</b></span></div><p class="mut" id="qmsg" style="margin:8px 0">Hadès prépare sa question…</p></div><div class="center" style="margin-top:10px"><button class="ghost" id="qstop">Arrêter</button></div>');
      $("#qstop").onclick = function () { stop = true; ui.abort = true; if (ui.askFin) ui.askFin(-2); Voice.flush(); ui.quizOn = false; ui.abort = false; Cine.set("menu"); screenMenu(); };
      await say(pick(["Dix questions. Pas une de plus. Voyons ce que vaut votre culture.", "Bienvenue dans mon quiz. Dix questions, et je compte les points."]), "mc");
      for (var n = 0; n < QZ_N && !stop; n++) {
        var qn = $("#qn"); if (!qn) return; qn.textContent = n + 1;
        var Q = quizPick(st.lv, st.df), ord = Q.o.map(function (x, i) { return i; }).sort(function () { return Math.random() - 0.5; });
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
      say(sc === QZ_N ? "Dix sur dix. Sans faute. Même moi, je suis impressionné… un peu." : sc >= 7 ? "Score : " + sc + " sur dix. Pas mal du tout. Je vous tiens à l'œil." : sc >= 4 ? "Score : " + sc + " sur dix. Peut mieux faire. Revenez me défier." : "Score : " + sc + " sur dix. Ahahah ! Le Néant vous attend pour réviser.", "mc");
    }
    r();
  }

  /* ================= PARTIE ================= */
  function humansOf(v) { return v.players.filter(function (p) { return p.human; }); }
  function newGame(o) { ui.abort = false; preVid(NEANT[0]); preVid(SABLIER[((sablier.n || 0) + 1) % 2][0]); G = NX.createGame(o); var v = G.view(); meta = { name: o.name || (o.names && o.names[0]) || "Joueur", mode: o.mode, multi: humansOf(v).length > 1, evt: { found1: false, kept: false, found: 0 } }; LS.set("nexus_save", null); runGame(true); }
  function resumeGame(save) { try { ui.abort = false; G = NX.createGame(null, save.snap); G.rearm(); var v = G.view(); meta = { name: save.name, mode: save.mode, multi: humansOf(v).length > 1, evt: { found1: false, kept: false, found: 0 } }; runGame(false); } catch (e) { LS.set("nexus_save", null); alert("Sauvegarde illisible."); screenMenu(); } }
  function autosave() { var v = G.view(); LS.set("nexus_save", { snap: G.snapshot(), name: meta.name, mode: meta.mode, round: v.round, turn: v.turn + 1 }); }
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
    ["btnFs", "btnMus", "btnSet"].forEach(function (id) { var src = $("#" + id), b = src.cloneNode(true); b.id = "h" + id; b.className = "ghost sm ic"; b.onclick = src.onclick; $("#hud").appendChild(b); });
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
          await say("Voici les règles."); for (var ri = 0; ri < MC.rules.length && !ui.abort; ri++) { await say(MC.rules[ri]); await sleep(500); }
          try { sessionStorage.setItem("nx_rules", "1"); } catch (e) {}
          if (!ui.abort && await ask("Tout est clair pour vous ?", ["C'est parti !", "Répétez, s'il vous plaît"], { syn: [/(parti|oui|clair|ok|d accord|allez)/, /(repet| non |pas compris|pas clair|pas tout compris|encore)/] }) === 1) { await say("Bien sûr. Je reprends l'essentiel."); await say(MC.rules[1]); await sleep(400); await say(MC.rules[2]); await sleep(400); await say(MC.rules[3]); await say("Et surtout : amusez-vous."); }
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
      rv.className = "on"; rv.innerHTML = '<h3 class="center">Votre enveloppe (privée)</h3><p class="center mut" style="margin:2px">Choisissez le mot que vous allez défendre.</p><div class="env">' + env.map(function (w, i) { return '<div class="envl" data-w="' + esc(w) + '" style="animation-delay:' + i * 0.12 + 's;background:linear-gradient(160deg,' + cols[i % 5] + ',#ffffff88)">' + esc(w) + "</div>"; }).join("") + "</div><div class=\"center\" style=\"margin-top:8px\"><input id=\"cw\" type=\"text\" maxlength=\"24\" placeholder=\"Créer mon propre mot…\" style=\"width:46%;padding:8px\"> " + ((srv.stt ? navigator.mediaDevices && window.isSecureContext : WebSR) ? "<button class=\"ghost\" id=\"cwmic\" title=\"Dicter mon mot\">🎤 Dicter</button> " : "") + "<button class=\"ghost\" id=\"cwb\">Choisir ce mot</button> <button class=\"ghost\" id=\"rr\">Autre enveloppe</button></div><p id=\"cwm\" class=\"mut center\" style=\"margin:4px;min-height:1.2em\"></p>";
      if (meta.multi && k === 0) say(MC.envelope);
      var w = await new Promise(function (res) {
        document.querySelectorAll(".envl").forEach(function (e) { e.onclick = function () { if (Mic.on && Mic.stop) Mic.stop(); res(e.dataset.w); }; });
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
        if (!lw.ok && !lw.rare) { if (lw.suggestions && lw.suggestions.length) { setMsg("Je ne connais pas ce mot. Vouliez-vous dire :", true); setInput(true, "Votre réponse…"); setChips(lw.suggestions); continue; } setMsg(lw.msg, true); Aud.play("bad"); setInput(true, "Votre réponse…"); continue; }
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
    LS.set("nexus_save", null); var h = LS.get("nexus_hist", []); h.push({ date: new Date().toLocaleString("fr-FR"), mode: meta.mode, diff: NX.DIFF[v.diff].label, winner: win.name, myRank: me.rank, myScore: me.score, seed: G.seed() }); LS.set("nexus_hist", h.slice(-50));
    var xp = meta.multi ? 0 : me.score * 8 + (won ? 120 : me.rank <= 3 ? 50 : 20) + me.finds * 6 + (v.diff === "expert" ? 20 : v.diff === "maitre" ? 40 : 0); if (!meta.multi) Prof.d.games++; if (won && !meta.multi) { Prof.d.wins++; Prof.award("champ"); if (v.diff === "expert" || v.diff === "maitre") Prof.award("legend"); } if (!meta.multi) { if (Prof.d.games >= 5) Prof.award("games5"); Prof.addXp(xp); }
    lbUpdate(v); var tie = v.ranking.filter(function (r) { return r.rank === 1; }).length > 1; if (v.teams) tie = v.teams.filter(function (t) { return t.rank === 1; }).length > 1;
    show('<div class="center"><div class="mut" style="margin-top:6px">' + (tie ? "Égalité en tête" : "Victoire") + (v.teams ? " — équipe" : "") + '</div><div class="big">' + esc(v.teams ? v.teams.filter(function (t) { return t.rank === 1; }).map(function (t) { return t.name; }).join(" et ") : v.ranking.filter(function (r) { return r.rank === 1; }).map(function (r) { return r.name; }).join(" et ")) + '</div></div><div class="panel" style="margin-top:8px">' + rankTable(v, comp) + (comp ? '<p class="mut" style="font-size:.8rem">Issues « prison / éliminé » : variante NEXUS (adaptation).</p>' : "") + '' + (meta.multi ? "" : '<div class="row" style="justify-content:center"><span class="pill">+' + xp + ' XP</span><span class="pill">Niveau ' + Prof.lvl() + '</span></div><div class="xp" style="margin:8px auto;max-width:300px"><i style="width:' + Math.round(Prof.prog() * 100) + '%"></i></div>') + '<p class="mut" style="font-size:.75rem;margin:2px">Journal : ' + chk.entries + " événements, chaîne d'intégrité " + (chk.ok ? "valide" : "ROMPUE") + " · graine " + G.seed() + '.</p></div><div class="center" style="margin-top:10px"><button id="again" class="big" style="padding:10px 34px">Rejouer</button> <button class="ghost" id="menu">Menu</button></div>');
    Cine.set(won ? "victory" : "menu"); Aud.play("win"); if (won) { flash(); setTimeout(function () { var cb = document.getElementById("celeb"); if (cb) { storm(cb); setTimeout(function () { storm(cb); }, 2600); } }, 1200); celebrate("partie", "Victoire" + (meta.multi ? " !" : " de " + meta.name + " !"), (v.teams ? "Équipe " + v.teams[0].name + " · " + pts(v.teams[0].score) : "Vous remportez la partie NEXUS · " + pts(win.score)), true, meta.multi ? "Bravo. Vous avez vaincu NEXUS… et Hadès. Le trophée est à vous. Pour cette fois." : HAD.finalWin(meta.name)); }
    $("#again").onclick = function () { Voice.flush(); G = null; screenSetup(); }; $("#menu").onclick = function () { Voice.flush(); G = null; Cine.set("menu"); screenMenu(); };
    var w1 = v.ranking.filter(function (r) { return r.rank === 1; }).map(function (r) { return r.name; }); if (meta.multi) { if (v.teams) await say("Classement des équipes. " + teamSpeech(v)); await say(MC.win(joinNames(w1), false, w1.length > 1)); } else if (won) { /* la célébration et la rage d'Hadès suffisent */ } else { await say(MC.win(joinNames(w1), false, w1.length > 1)); if (!won && G && !ui.abort) { var hfl = HAD.finalLost(meta.name, me.rank, joinNames(w1), w1.length > 1); await devilSays(hfl.t, hfl.m, 2); } if (!G || ui.abort) return; await say("Vous terminez à la " + (me.rank === 1 ? "première" : ORD[me.rank - 1]) + " place, avec " + pts(me.score) + "."); }
  }

  window.NEXUS_DEBUG = { ask: ask, plan: plan, splitText: splitText, rankSpeech: rankSpeech, secsText: secsText, skipW: function () { return SKIPW; }, sablier: sablier, neant: function () { return playVid(NEANT, NEANT_TXT); }, setMood: function (m) { HM = m; }, pools: function () { return { SAVOIR: SAVOIR, QUIZ: QUIZ, FUN: FUN, AIC: AIC, MC: MC, HAD: HAD, splitText: splitText, packKey: packKey }; }, get game() { return G; }, cfg: cfg, srv: srv, lookupWord: lookupWord, Cine: Cine, Prof: Prof, devilSays: devilSays, Face: Face, say: say };
  screenStart();
})();
