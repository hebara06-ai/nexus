/* NEXUS — Le Mot Caché : interface, maître du jeu vocal, musique cinématographique, dictée, progression. */
(function () {
  "use strict";
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var APP = $("#app");
  function setVh() { document.documentElement.style.setProperty("--vh", window.innerHeight + "px"); } setVh(); ["resize", "orientationchange", "fullscreenchange", "webkitfullscreenchange"].forEach(function (ev) { window.addEventListener(ev, function () { setVh(); setTimeout(setVh, 300); }); });
  var FAST = /[?&]fasttest/.test(location.search); /* mode test muet : jamais par une ancienne adresse ?fast */
  if (/[?&]fast(&|$)/.test(location.search) && !FAST && history.replaceState) history.replaceState(null, "", location.pathname);
  var LITE = /[?&]lite/.test(location.search) || (/Android/.test(navigator.userAgent) && (navigator.hardwareConcurrency || 4) <= 4 && !/[?&]full/.test(location.search));
  if (LITE) document.documentElement.classList.add("lite");
  var LS = { get: function (k, d) { try { var v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } }, set: function (k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} } };
  var cfg = Object.assign({ muted: false, autoTrack: true, voice: true, subs: true, mic: true, vVoice: 1, vMusic: 0.6, vSfx: 0.7, rate: 1, mcVoice: "", edgeVoice: "fr-FR-DeniseNeural", oneVoice: true, name: "" }, LS.get("nexus_cfg", {}));
  if (!cfg.v4) { cfg.v4 = true; cfg.oneVoice = true; if (!cfg.edgeVoice) cfg.edgeVoice = "fr-FR-DeniseNeural"; LS.set("nexus_cfg", cfg); }
  if (!cfg.v3) { cfg.v3 = true; cfg.voice = true; cfg.muted = false; cfg.subs = true; if (!cfg.vMusic || cfg.vMusic < 0.2) cfg.vMusic = 0.6; if (!cfg.vVoice || cfg.vVoice < 0.3) cfg.vVoice = 1; LS.set("nexus_cfg", cfg); }
  function saveCfg() { LS.set("nexus_cfg", cfg); }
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
    .then(function () { srv.ready = true; if (srv.solo) { loadPack(); setTimeout(loadLM, 8000); } });

  /* Vérifie / corrige un mot ou une expression. Aucune liste noire : tout mot du dictionnaire français est admis. */
  var THEMES = [["Tous les mots", []], ["Animaux", ["animal", "chien", "lion", "cheval", "loup"]], ["Oiseaux", ["oiseau", "aigle", "hibou", "moineau"]], ["Mer et vie marine", ["mer", "poisson", "requin", "baleine", "corail"]], ["Nature et verdure", ["forêt", "arbre", "herbe", "feuille", "jardin"]], ["Fleurs", ["fleur", "rose", "tulipe", "pétale"]], ["Architecture", ["architecture", "cathédrale", "pont", "colonne", "château"]], ["Sports", ["sport", "football", "tennis", "natation", "rugby"]], ["Musique", ["musique", "guitare", "piano", "opéra", "chanson"]], ["Religions", ["religion", "église", "mosquée", "prière", "dieu"]], ["Inventeurs et science", ["inventeur", "science", "électricité", "machine", "découverte"]], ["Peintres et art", ["peintre", "peinture", "tableau", "musée", "sculpture"]], ["Écrivains et livres", ["écrivain", "roman", "poème", "livre", "théâtre"]]];
  /* Sans le PC : vérification des mots personnels avec le pack embarqué (30 000 mots courants, mêmes vecteurs que le serveur). */
  var LM = null;
  function loadLM() {
    if (LM) return LM;
    LM = Promise.all([fetch("motlist.txt").then(function (r) { if (!r.ok) throw r.status; return r.text(); }), fetch("motvec.bin").then(function (r) { if (!r.ok) throw r.status; return r.arrayBuffer(); })]).then(function (x) {
      var words = x[0].split(/\r?\n/), n = words.length, D = 300, q = new Int8Array(x[1], 0, n * D), sc = new Float32Array(x[1].slice(n * D)), idx = {};
      for (var i = 0; i < n; i++) if (!(words[i] in idx)) idx[words[i]] = i;
      return { words: words, idx: idx, q: q, sc: sc, D: D };
    });
    LM.catch(function () { LM = null; }); return LM;
  }
  function levD(a, b) { if (Math.abs(a.length - b.length) > 1) return 9; var p = [], i, j; for (j = 0; j <= b.length; j++) p[j] = j; for (i = 1; i <= a.length; i++) { var c = [i]; for (j = 1; j <= b.length; j++) c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); p = c; } return p[b.length]; }
  var LSTOP = { le: 1, la: 1, les: 1, l: 1, de: 1, du: 1, des: 1, d: 1, un: 1, une: 1, et: 1, "à": 1, a: 1, au: 1, aux: 1, en: 1, sur: 1, sous: 1, dans: 1, par: 1, pour: 1, avec: 1, sans: 1, ce: 1, se: 1, s: 1, qu: 1, que: 1 };
  async function localMot(text) {
    var raw = text.replace(/\s+/g, " ").trim().slice(0, 80); if (/\d/.test(raw)) return { ok: false, msg: "Utilisez uniquement des lettres." };
    var toks = raw.toLowerCase().split(/[\s'’]+/).filter(Boolean); if (!toks.length) return null;
    var M = await Promise.race([loadLM(), sleep(4000).then(function () { return null; })]), fixed = [], auto = false; if (!M) return null;
    for (var t = 0; t < toks.length; t++) {
      var w = toks[t]; if (!/^[a-zàâäçéèêëîïôöùûüÿœæ-]+$/.test(w)) return { ok: false, msg: "Utilisez uniquement des lettres." };
      if (w in M.idx || w.split("-").every(function (p) { return !p || p in M.idx || LSTOP[p]; }) || LSTOP[w]) { fixed.push(w); continue; }
      var best = null; for (var i = 0; i < M.words.length && !best; i++) { var c = M.words[i]; if (c[0] === w[0] && levD(c, w) <= 1) best = c; }
      if (best) { fixed.push(best); auto = true; continue; }
      var sug = []; for (var k = 0; k < M.words.length && sug.length < 3; k++) { var c2 = M.words[k]; if (Math.abs(c2.length - w.length) <= 2 && c2.slice(0, 2) === w.slice(0, 2) && levD(c2.slice(0, w.length + 1), w) <= 2) sug.push(c2); }
      return { ok: false, suggestions: sug, msg: "Je ne connais pas ce mot." };
    }
    var use = fixed.filter(function (x) { return !LSTOP[x]; }); if (!use.length) use = fixed;
    var v = new Float32Array(M.D), cnt = 0;
    use.forEach(function (x) { x.split("-").forEach(function (p) { var id = M.idx[p]; if (id === undefined) return; var s = M.sc[id], o = id * M.D; for (var d = 0; d < M.D; d++) v[d] += M.q[o + d] * s; cnt++; }); });
    if (!cnt) return { ok: false, rare: true, msg: "Mot reconnu mais trop rare pour le moteur de proximité." };
    var nn = 0; for (var d2 = 0; d2 < M.D; d2++) nn += v[d2] * v[d2]; nn = Math.sqrt(nn) || 1;
    var i16 = new Int16Array(M.D); for (var d3 = 0; d3 < M.D; d3++) i16[d3] = Math.max(-32767, Math.min(32767, Math.round(v[d3] / nn * 16000)));
    var by = new Uint8Array(i16.buffer), bin = ""; for (var b = 0; b < by.length; b++) bin += String.fromCharCode(by[b]);
    var word = fixed.join(" "), key = NX.addVec(word, btoa(bin));
    return { ok: true, key: key, word: word, auto: auto || word !== raw.toLowerCase(), from: raw };
  }
  async function lookupWord(text) {
    text = String(text || "").trim();
    if (!text) return { ok: false, msg: "" };
    if (srv.sem && srv.mot) {
      try {
        var r = await getJSON("/mot?w=" + encodeURIComponent(text));
        if (r.ok) { var key = NX.addVec(r.word, r.vec); return { ok: true, key: key, word: r.word, auto: !!r.auto && NX.norm(r.from) !== NX.norm(r.word), from: r.from }; }
        if (r.reason === "chiffres" || r.reason === "caracteres") return { ok: false, msg: "Utilisez uniquement des lettres." };
        if (r.reason === "rare") return { ok: false, rare: true, msg: "Mot reconnu mais trop rare pour le moteur de proximité." };
        return { ok: false, suggestions: r.suggestions || [], msg: "Je ne connais pas ce mot." };
      } catch (e) { /* serveur indisponible : repli local */ }
    }
    if (srv.sem) { try { var lw = await localMot(text); if (lw) return lw; } catch (e) {} }
    var c = NX.correct(text);
    if (c.ok) return { ok: true, key: c.key, word: c.word, auto: !!c.auto, from: c.from };
    return { ok: false, suggestions: c.suggestions || [], msg: "Mot absent du lexique hors ligne." };
  }

  /* ================= AUDIO : effets ================= */
  var Aud = {
    ctx: null, master: null, mus: null, sfx: null, voice: null, duck: 1,
    init: function () {
      if (this.ctx) { if (this.ctx.state === "suspended") this.ctx.resume(); return; }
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
  function say(text, who, opt) {
    opt = opt || {}; who = who || "mc";
    if (opt.soft && Voice.pending > 0) return Promise.resolve();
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
      if (!segs) { begin(parts[i]); started = true; if (cfg.robot) await webSpeak(parts[i], who); else await sleep(Math.max(1200, parts[i].length * 65)); continue; }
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
    $("#inp").value = word; setMsg("Vérification de « " + word + " »…");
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
      var d = document.createElement("div"); d.id = "ask"; if (o.cls) d.className = o.cls; var micOk = srv.stt ? (navigator.mediaDevices && window.isSecureContext) : !!WebSR;
      d.innerHTML = '<div class="aq"><b>' + esc(o.name || "Hadès") + '</b>' + esc(q) + '</div><div class="ao">' + opts.map(function (x, i) { return '<button data-i="' + i + '"' + (i && !o.flat ? ' class="ghost"' : "") + ">" + esc(x) + "</button>"; }).join("") + "</div>" + (micOk ? '<div class="am"><button class="ghost sm" id="askMic">🎤 Répondre à voix haute</button><span id="askH"></span></div>' : "");
      document.body.appendChild(d); var done = false, to;
      function fin(i) { if (done) return; done = true; clearTimeout(to); if (ui.askFin === fin) ui.askFin = null; if (Mic.on && Mic.stop) Mic.stop(); var live = d.isConnected && !ui.abort; if (live && i !== -2) { Voice.skip(); Aud.play("ok"); } d.classList.add("out"); setTimeout(function () { d.remove(); }, 350); res(i); }
      function arm(ms) { clearTimeout(to); if (done || Mic.on) return; to = setTimeout(function () { if (!d.isConnected || ui.abort) { done = true; if (ui.askFin === fin) ui.askFin = null; d.remove(); return; } fin(def >= 0 ? def : -1); }, ms); }
      ui.askFin = fin;
      d.querySelectorAll(".ao button").forEach(function (b) { b.onclick = function () { fin(+b.dataset.i); }; });
      var mb = d.querySelector("#askMic"); if (mb) mb.onclick = async function () {
        if (Mic.on) { if (Mic.stop) Mic.stop(); return; }
        clearTimeout(to); Voice.skip(); var h = d.querySelector("#askH");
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
      say(q, o.who || "mc", { alive: function () { return !done; } }).then(function () { arm(def >= 0 ? 25000 : 30000); });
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
    mer: { e: [
      "La baleine bleue est le plus grand animal qui ait jamais vécu sur Terre. Plus grand que tous les dinosaures !",
      "Les dauphins dorment avec une moitié du cerveau seulement. L'autre moitié reste éveillée pour penser à respirer.",
      "L'eau de la mer est salée, alors que l'eau des rivières et des lacs est douce.",
      "Les étoiles de mer n'ont pas de cerveau, et elles peuvent faire repousser un bras perdu.",
      "Le poisson-clown se cache dans une anémone de mer, qui le protège de ses ennemis.",
      "Les tortues de mer reviennent pondre sur la plage où elles sont nées."
    ], a: [
      "Les baleines à bosse chantent. Leurs chants peuvent durer des heures, et ils changent d'une année à l'autre.",
      "Les océans couvrent environ soixante et onze pour cent de la surface de la Terre.",
      "La fosse des Mariannes, dans le Pacifique, descend à près de onze mille mètres de profondeur.",
      "La Méditerranée est une mer presque fermée : elle ne communique avec l'Atlantique que par le détroit de Gibraltar.",
      "Le cachalot peut plonger à plus de mille mètres de profondeur pour chasser le calmar.",
      "Environ la moitié de l'oxygène que nous respirons est produite par le plancton des océans.",
      "La posidonie, qui forme des prairies sous-marines en Méditerranée, n'est pas une algue : c'est une vraie plante à fleurs."
    ] },
    poissons: { e: [
      "La truite aime les rivières fraîches et claires, avec beaucoup d'oxygène.",
      "Le requin n'a pas d'os : son squelette est fait de cartilage, comme le bout de notre nez.",
      "Les poissons respirent grâce à leurs branchies, qui prennent l'oxygène dans l'eau.",
      "Le poisson-globe peut se gonfler comme un ballon pour faire peur à ses ennemis.",
      "Le dauphin et la baleine ne sont pas des poissons : ce sont des mammifères, ils viennent respirer l'air à la surface.",
      "L'hippocampe est un poisson. Et chez lui, c'est le papa qui porte les bébés dans une poche !"
    ], a: [
      "Le saumon naît en rivière, part grandir en mer, puis remonte la rivière où il est né pour s'y reproduire.",
      "L'anguille fait le chemin inverse du saumon : elle grandit en eau douce, puis traverse l'Atlantique pour se reproduire dans la mer des Sargasses.",
      "En Méditerranée, on trouve notamment le mérou, la dorade, le loup, qu'on appelle aussi bar, le rouget et la sardine.",
      "La carpe, le brochet, la perche et le sandre sont des poissons d'eau douce, qu'on pêche dans les lacs et les rivières.",
      "Le brochet est surnommé le requin d'eau douce : c'est un chasseur redoutable des lacs et des rivières.",
      "Le thon rouge de Méditerranée peut dépasser trois mètres de long et nager à plus de soixante kilomètres heure.",
      "Certains poissons, comme le saumon ou l'anguille, passent de l'eau douce à l'eau salée : on les appelle des poissons migrateurs."
    ] },
    mammiferes: { e: [
      "La girafe a sept vertèbres dans le cou, exactement comme nous.",
      "L'éléphant est le plus grand animal qui vit sur la terre ferme.",
      "La chauve-souris est le seul mammifère capable de vraiment voler.",
      "Le koala dort jusqu'à vingt heures par jour.",
      "Le bébé kangourou grandit bien au chaud dans la poche de sa maman."
    ], a: [
      "L'ornithorynque est un mammifère… qui pond des œufs.",
      "Les éléphants communiquent avec des sons si graves que nos oreilles ne peuvent pas les entendre.",
      "Les loutres de mer se tiennent parfois par la patte en dormant, pour ne pas dériver.",
      "Le paresseux bouge si peu que des algues poussent dans son pelage.",
      "Les baleines, les dauphins et les phoques sont des mammifères marins : ils allaitent leurs petits."
    ] },
    oiseaux: { e: [
      "Le colibri est capable de voler en marche arrière.",
      "Le manchot ne sait pas voler, mais c'est un excellent nageur.",
      "Les perroquets peuvent imiter la voix humaine.",
      "Les flamants roses sont roses parce qu'ils mangent de petites crevettes et des algues."
    ], a: [
      "Le martinet peut rester en vol pendant des mois sans jamais se poser.",
      "Les chouettes ne peuvent pas bouger leurs yeux : elles tournent la tête, jusqu'aux trois quarts d'un tour complet.",
      "Les ours polaires vivent au nord, les manchots au sud : dans la nature, ils ne se croisent jamais.",
      "Certaines cigognes qui nichent en Alsace partent l'hiver jusqu'en Afrique, à des milliers de kilomètres. D'autres s'arrêtent désormais en Espagne."
    ] },
    forets: { e: [
      "On peut connaître l'âge d'un arbre en comptant les cercles dans son tronc.",
      "L'écureuil oublie beaucoup de noisettes qu'il a cachées… et de nouveaux arbres poussent grâce à lui !",
      "En automne, les feuilles changent de couleur parce que l'arbre arrête de fabriquer le vert de ses feuilles.",
      "Les abeilles dansent pour montrer aux autres où se trouvent les fleurs."
    ], a: [
      "La forêt amazonienne est la plus grande forêt tropicale du monde.",
      "Les forêts couvrent environ un tiers des terres de la planète.",
      "Les séquoias géants de Californie font partie des plus grands êtres vivants de la Terre.",
      "Dans une forêt, les arbres peuvent s'échanger des nutriments par leurs racines, grâce à des champignons.",
      "Le chêne peut vivre plusieurs siècles. Certains ont plus de mille ans."
    ] },
    eaux: { e: [
      "Une rivière se jette dans un fleuve, et le fleuve se jette dans la mer.",
      "Le castor construit des barrages sur les rivières avec des branches et de la boue.",
      "La grenouille commence sa vie dans l'eau, sous la forme d'un têtard.",
      "La Seine traverse Paris avant de se jeter dans la Manche."
    ], a: [
      "La Loire est le plus long fleuve de France : environ mille kilomètres.",
      "Le lac Léman est le plus grand lac d'Europe de l'Ouest. Il est partagé entre la France et la Suisse.",
      "Le lac Baïkal, en Russie, est le plus profond du monde, avec plus de mille six cents mètres, et il contient environ un cinquième de l'eau douce de surface de la planète.",
      "Avant de rejoindre la Méditerranée, le Rhône se divise en deux bras et forme la Camargue.",
      "L'Amazone rejette tant d'eau douce qu'elle adoucit l'océan loin au large.",
      "Le Nil et l'Amazone se disputent toujours le titre de plus long fleuve du monde."
    ] },
    sciences: { e: [
      "La Terre met un an pour faire le tour du Soleil.",
      "Un arc-en-ciel apparaît quand la lumière du Soleil traverse des gouttes de pluie.",
      "Sur la Lune, il n'y a pas d'air. Aucun son ne peut donc s'y propager.",
      "Les pieuvres ont trois cœurs, et leur sang est bleu."
    ], a: [
      "La lumière du Soleil met environ huit minutes pour arriver jusqu'à nous.",
      "En haute montagne, l'eau bout à une température plus basse, parce que la pression de l'air y est plus faible.",
      "Un éclair est environ cinq fois plus chaud que la surface du Soleil.",
      "Le diamant et la mine d'un crayon sont faits du même élément : le carbone.",
      "Vénus tourne sur elle-même dans le sens inverse de la plupart des autres planètes."
    ] },
    vie: { e: [
      "Notre cœur bat environ cent mille fois par jour.",
      "Les bébés naissent avec plus d'os que les adultes : certains se soudent en grandissant.",
      "On cligne des yeux environ quinze fois par minute, sans même y penser."
    ], a: [
      "Le corps d'un adulte compte deux cent six os.",
      "Notre cerveau consomme à lui seul environ un cinquième de l'énergie du corps."
    ] },
    histoire: { e: [
      "Les dinosaures ont disparu il y a environ soixante-six millions d'années.",
      "Les grandes pyramides d'Égypte ont plus de quatre mille ans."
    ], a: [
      "La tour Eiffel a été construite pour l'Exposition universelle de mille huit cent quatre-vingt-neuf.",
      "Cléopâtre a vécu plus près de notre époque que de la construction des grandes pyramides.",
      "Napoléon n'était pas si petit : il mesurait environ un mètre soixante-neuf, la taille moyenne de son époque.",
      "Les premiers Jeux olympiques modernes ont eu lieu à Athènes, en mille huit cent quatre-vingt-seize.",
      "Le mot robot vient d'une pièce de théâtre tchèque."
    ] },
    geographie: { e: [
      "Le mont Everest est la plus haute montagne du monde.",
      "L'Australie est à la fois un pays et un continent."
    ], a: [
      "La Russie s'étend sur onze fuseaux horaires.",
      "Le Sahara est presque aussi grand que l'Europe tout entière.",
      "Le mont Blanc, dans les Alpes, culmine à environ quatre mille huit cents mètres."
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
    { q: "Quel arbre à aiguilles perd ses aiguilles à l'automne ?", o: ["Le mélèze", "Le sapin", "Le pin"], x: "Le mélèze est un conifère, mais il perd ses aiguilles chaque automne." },
    { q: "Quel est le lac le plus profond du monde ?", o: ["Le lac Baïkal", "Le lac Léman", "Le lac Victoria"], x: "Le lac Baïkal, en Russie, dépasse mille six cents mètres de profondeur." },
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
    { q: "Quel est le seul mammifère capable de vraiment voler ?", o: ["La chauve-souris", "L'écureuil volant", "Le pingouin"], x: "L'écureuil volant plane seulement ; la chauve-souris, elle, vole vraiment." }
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
      "Pourquoi les poissons n'aiment pas jouer au tennis ? Parce qu'ils ont peur du filet."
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
  var funUsed = {}, THEMES_K = Object.keys(SAVOIR);
  function fresh(L) { var f = L.filter(function (x) { return !funUsed[typeof x === "string" ? x : x.q]; }); if (!f.length) { L.forEach(function (x) { delete funUsed[typeof x === "string" ? x : x.q]; }); f = L; } var x = pick(f); funUsed[typeof x === "string" ? x : x.q] = 1; return x; }
  function funPick(kind) { return fresh(FUN[kind]); }
  /* Une anecdote adaptée au niveau : enfant = versions simples ; ado = les deux ; adulte = surtout les versions riches. */
  function factPick(lv) {
    var th = SAVOIR[pick(THEMES_K)], L = lv === "enfant" ? th.e : lv === "ado" ? th.e.concat(th.a) : (Math.random() < 0.75 ? th.a : th.e);
    return fresh(L);
  }
  function quizPick(lv) { return fresh(lv === "enfant" ? QUIZ.filter(function (x) { return x.k; }) : QUIZ); }
  function aiTalker(v, excludeId) { var c = v.players.filter(function (p) { return p.prof && p.id !== excludeId; }); return c.length ? pick(c) : null; }
  /* Une IA parle pendant les temps morts : anecdote, blague ou pique (jamais par-dessus une autre voix). */
  function chatter(v, excludeId, chance) {
    if (Math.random() > chance || Voice.pending > 0) return;
    var p = aiTalker(v, excludeId); if (!p) return;
    var r = Math.random(), line = r < 0.4 ? funPick("piques") : r < 0.82 ? "Le saviez-vous ? " + factPick(v.level) : funPick("blagues");
    say(line, p.prof, { soft: true });
  }
  /* En fin de tour : une IA partage une anecdote ou une blague (dite après le classement). */
  function aiFact(v) { var p = aiTalker(v, -1); if (!p) return Promise.resolve(); return say(Math.random() < 0.7 ? pick(["Au fait, le saviez-vous ? ", "Petite anecdote en passant : ", "Tiens, le saviez-vous ? "]) + factPick(v.level) : pick(["J'en ai une bonne. ", "Allez, une petite blague. "]) + funPick("blagues"), p.prof); }
  /* Une IA s'adresse directement aux joueurs : un vrai quiz, ou un « le saviez-vous ? ». */
  async function aiQuiz(v) {
    var p = aiTalker(v, -1), hs = humansOf(v); if (!p || !hs.length) return;
    var multi = hs.length > 1, who = multi ? "" : pick(hs).name, tk = ui.turnN;
    await Voice.chain; await sleep(400); if (ui.abort || ui.turnN !== tk) return;
    if (Math.random() < 0.6) {
      var Q = quizPick(v.level), ord = Q.o.map(function (x, i) { return i; }).sort(function () { return Math.random() - 0.5; });
      var i = await ask((multi ? "Petite question pour la table : " : who + ", une question : ") + Q.q, ord.map(function (k) { return Q.o[k]; }), { who: p.prof, name: p.name, def: -1, flat: true, syn: Q.s && ord.map(function (k) { return Q.s[k]; }) });
      if (i === -2 || ui.abort || ui.turnN !== tk) return; var good = i >= 0 && ord[i] === 0;
      if (i < 0) await say("Le temps est écoulé ! La bonne réponse était : " + Q.o[0] + ". " + Q.x, p.prof);
      else if (good) { Aud.play("hit"); await say(pick(["Bonne réponse !", "Exactement !", "Bravo, c'est juste !"]) + " " + Q.x, p.prof); }
      else await say(pick(["Raté ! ", "Pas tout à fait ! ", "Eh non ! "]) + "La bonne réponse était : " + Q.o[0] + ". " + Q.x, p.prof);
      return;
    }
    var fact = factPick(v.level);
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
    if (FAST) return Promise.resolve(); HM = "fury"; clearTimeout(HP.t); if (HP.el) { HP.on = false; HP.el.className = ""; } var SAB_TXT = TXT;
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
      '<button id="mDaily" class="' + (dayDone ? "ghost" : "") + '">🌅 Défi du jour ' + (dayDone ? "— résolu ✔" : "— nouveau !") + '</button>' +
      '<div class="row" style="justify-content:center"><button id="mTrain" class="ghost sm">Entraînement</button><button id="mTut" class="ghost sm">Tutoriel</button><button id="mRules" class="ghost sm">Règlement</button><button id="mProf" class="ghost sm">Succès</button><button id="mIntro" class="ghost sm">Revoir l\'intro</button><button id="mHist" class="ghost sm">Historique</button><button id="mLb" class="ghost sm">Classement</button></div>' +
      '<div class="mut center" style="font-size:.72rem">' + (srv.sem ? "Moteur sémantique : tous les mots français" : "Mode hors ligne : lexique limité") + ' · Voix : ' + (srv.tts ? "neuronale" : "du navigateur") + ' · Dictée : ' + (srv.stt || WebSR ? "disponible" : "indisponible") + "</div></div>");
    $("#mNew").onclick = screenSetup; $("#mTut").onclick = screenTutorial; $("#mTrain").onclick = function () { screenTrain(false); }; $("#mDaily").onclick = function () { screenTrain(true); }; $("#mRules").onclick = function () { screenRules(); }; $("#mHist").onclick = screenHistory; $("#mLb").onclick = screenLeaderboard; $("#mProf").onclick = screenProfile; $("#mIntro").onclick = async function () { await cinematic(); screenMenu(); };
    if (save) $("#mRes").onclick = function () { Aud.init(); resumeGame(save); };
  }
  function screenProfile() {
    show('<h2 class="center">Succès & progression</h2><div class="panel center"><div>Niveau <b class="gold">' + Prof.lvl() + '</b> · ' + Prof.d.xp + ' XP · ' + Prof.d.games + ' parties · ' + Prof.d.wins + ' victoires · série ' + Prof.d.streak + ' j</div><div style="margin:10px 0">' + BADGES.map(function (b) { var got = Prof.d.badges.indexOf(b[0]) >= 0; return '<span class="badge ' + (got ? "" : "lock") + '" title="' + esc(b[2] + " — " + b[3]) + '">' + b[1] + "</span>"; }).join("") + '</div><div class="mut" style="font-size:.85rem">' + BADGES.map(function (b) { return (Prof.d.badges.indexOf(b[0]) >= 0 ? "✔ " : "○ ") + b[2] + " : " + b[3]; }).join("<br>") + '</div></div><div class="center" style="margin-top:10px"><button id="back">Retour</button></div>');
    $("#back").onclick = screenMenu;
  }
  function screenSetup() { preVid(NEANT[0]);
    var sel = { mode: "solo", diff: "intermediaire", timing: "fidele", theme: 0, total: 8, nh: 4, names: LS.get("nexus_names", ["", "", "", "", "", "", "", ""]), kid: [false, false, false, false, false, false, false, false], age: [10, 10, 10, 10, 10, 10, 10, 10] };
    function grab() { var p = $("#pname"); if (p) cfg.name = p.value; document.querySelectorAll(".hn").forEach(function (e, i) { sel.names[i] = e.value; }); document.querySelectorAll(".hk").forEach(function (e, i) { sel.kid[i] = e.value === "k"; }); document.querySelectorAll(".ha").forEach(function (e) { var n = parseInt(e.value, 10), i = +e.dataset.i; if (n && !isNaN(i)) sel.age[i] = n; }); }
    function levelOf() { var n = sel.mode === "famille" ? sel.nh : 1, lv = "adulte"; for (var i = 0; i < n; i++) { var c = catOf(i); if (c === "enfant") return "enfant"; if (c === "ado") lv = "ado"; } return lv; }
    function catOf(i) { if (!sel.kid[i]) return "adulte"; var g = sel.age[i]; return g <= 10 ? "enfant" : "ado"; }
    function who(i, ph, val) { return '<div class="hrow"><input class="hn" type="text" maxlength="16" placeholder="' + ph + '" value="' + esc(val) + '"><select class="hk" data-i="' + i + '"><option value="a"' + (sel.kid[i] ? "" : " selected") + '>Adulte</option><option value="k"' + (sel.kid[i] ? " selected" : "") + '>Enfant / ado</option></select>' + (sel.kid[i] ? '<input class="ha" data-i="' + i + '" type="number" min="8" max="16" value="' + sel.age[i] + '" title="Âge"><span class="mut agt">' + (catOf(i) === "enfant" ? "enfant" : "ado") + "</span>" : "") + "</div>"; }
    function stepper(label, key, val) { return '<div class="row" style="align-items:center;margin-top:4px"><span class="grow">' + label + '</span><button class="ghost sm" data-s="' + key + '-">−</button><b class="gold" style="min-width:22px;text-align:center">' + val + '</b><button class="ghost sm" data-s="' + key + '+">+</button></div>'; }
    function r() {
      var fam = sel.mode === "famille", names = "";
      if (fam) { for (var i = 0; i < sel.nh; i++) names += who(i, "Joueur " + (i + 1), sel.names[i] || ""); }
      var left = fam ? ('<h3>Joueurs à la table</h3>' + stepper("Total (2 à 8)", "t", sel.total) + stepper("Dont humains", "h", sel.nh) + '<p class="mut" style="margin:4px 0;font-size:.8rem">' + (sel.total - sel.nh) + ' adversaire(s) IA complète(nt) la table. Les humains se passent la tablette.</p><p class="mut" style="margin:4px 0;font-size:.8rem">Niveau de la partie : <b class="gold">' + levelOf() + '</b> (adapté automatiquement aux âges).</p><div class="names">' + names + "</div>")
        : ('<h3>Joueur</h3><div class="hrow"><input id="pname" type="text" maxlength="16" placeholder="Votre prénom" value="' + esc(cfg.name) + '"><select class="hk" data-i="0"><option value="a"' + (sel.kid[0] ? "" : " selected") + '>Adulte</option><option value="k"' + (sel.kid[0] ? " selected" : "") + '>Enfant / ado</option></select>' + (sel.kid[0] ? '<input class="ha" data-i="0" type="number" min="8" max="16" value="' + sel.age[0] + '" title="Âge">' : "") + '</div><p class="mut" style="margin:4px 0 8px;font-size:.8rem">Le maître du jeu prononcera votre prénom.</p>');
      show('<h2 class="center">Nouvelle partie</h2><div class="grid g2"><div class="panel">' + left +
        '<h3 style="margin-top:8px">Adversaires IA</h3><div class="row">' + Object.keys(NX.DIFF).map(function (k) { return '<div class="card grow ' + (sel.diff === k ? "sel" : "") + '" data-d="' + k + '" style="padding:7px;text-align:center">' + NX.DIFF[k].label + "</div>"; }).join("") + '</div>' +
        '<h3 style="margin-top:8px">Thème des mots</h3><select id="theme" style="width:100%;padding:8px">' + THEMES.map(function (t, i) { return '<option value="' + i + '"' + (sel.theme === i ? " selected" : "") + ">" + t[0] + "</option>"; }).join("") + '</select>' +
        '<h3 style="margin-top:8px">Chronomètres</h3><div class="row"><div class="card grow ' + (sel.timing === "fidele" ? "sel" : "") + '" data-t="fidele"><b>Fidèle</b><br><span class=mut>15 min · 5 min</span></div><div class="card grow ' + (sel.timing === "rapide" ? "sel" : "") + '" data-t="rapide"><b>Rapide</b><span class="tag">adapt.</span><br><span class=mut>2 min · 1 min</span></div></div></div>' +
        '<div class="panel"><h3>Mode</h3>' + [["solo", "Solo", "Vous contre cinq adversaires."], ["famille", "Famille · Multijoueur", "2 à 8 joueurs sur une seule tablette, mots simples, passage de tablette."], ["competition", "Compétition", "Solo + issue « prison / éliminé » (variante NEXUS)."], ["junior", "Junior", "Mots d'enveloppe simples (adaptation)."]].map(function (m) { return '<div class="card ' + (sel.mode === m[0] ? "sel" : "") + '" data-m="' + m[0] + '" style="margin:5px 0;padding:8px 10px"><b>' + m[1] + "</b> <span class=mut style='font-size:.85rem'>" + m[2] + "</span></div>"; }).join("") + '</div></div>' +
        '<div class="center" style="margin-top:10px"><button class="ghost" id="back">Retour</button> <button id="start" class="big" style="padding:10px 34px">Commencer</button></div>');
      $("#theme").onchange = function () { grab(); sel.theme = parseInt(this.value, 10) || 0; };
      document.querySelectorAll("[data-d]").forEach(function (e) { e.onclick = function () { grab(); sel.diff = e.dataset.d; r(); }; });
      document.querySelectorAll("[data-m]").forEach(function (e) { e.onclick = function () { grab(); sel.mode = e.dataset.m; r(); }; });
      document.querySelectorAll("[data-t]").forEach(function (e) { e.onclick = function () { grab(); sel.timing = e.dataset.t; r(); }; });
      document.querySelectorAll("[data-s]").forEach(function (e) { e.onclick = function () { grab(); var k = e.dataset.s; if (k === "t+") sel.total = Math.min(8, sel.total + 1); if (k === "t-") sel.total = Math.max(2, sel.total - 1); if (k === "h+") sel.nh = Math.min(sel.total, sel.nh + 1); if (k === "h-") sel.nh = Math.max(1, sel.nh - 1); if (sel.nh > sel.total) sel.nh = sel.total; r(); }; });
      document.querySelectorAll(".hk").forEach(function (e) { e.onchange = function () { grab(); r(); }; }); document.querySelectorAll(".ha").forEach(function (e) { e.onchange = function () { grab(); r(); }; });
      $("#back").onclick = screenMenu;
      $("#start").onclick = function () {
        grab(); saveCfg(); Aud.init();
        if (sel.mode === "famille") {
          var nm = [], seen = {}; for (var i = 0; i < sel.nh; i++) { var n = (sel.names[i] || "").trim() || ("Joueur " + (i + 1)); if (seen[n.toLowerCase()]) n = n + " " + (i + 1); seen[n.toLowerCase()] = 1; nm.push(n); }
          LS.set("nexus_names", sel.names); newGame({ names: nm, cats: nm.map(function (x, i) { return catOf(i); }), total: sel.total, theme: THEMES[sel.theme][1], mode: "famille", diff: sel.diff, timing: sel.timing });
        } else { var n1 = ($("#pname").value || "").trim() || "Joueur"; cfg.name = n1; saveCfg(); newGame({ name: n1, total: 8, cats: [catOf(0)], theme: THEMES[sel.theme][1], mode: sel.mode, diff: sel.diff, timing: sel.timing }); }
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
    ["ADA", "Joker (NEXUS) : pendant la phase de réponse, un joueur bloqué peut acheter un joker pour 2 points, une seule fois par donneur. Il reçoit en privé le mot le plus proche du secret (souvent 95 à 99 %). Les IA peuvent aussi en acheter."], ["ADA", "Prison / élimination : seulement en mode Compétition (variante NEXUS)."], ["ADA", "Mode rapide, mode Junior, adversaires IA, scores calculés par le modèle sémantique NEXUS (non celui de l'émission)."]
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
    $("#topbtn").innerHTML = '<button class="ghost sm" id="btnFs" title="Plein écran"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path pathLength="60" d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg></button><button class="ghost sm" id="btnMus" title="Musique"><svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path pathLength="60" d="M9 3v12.2A3.5 3.5 0 1 0 11 18V8h7V3z"/></svg></button><button class="ghost sm" id="btnSet" title="Réglages"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="3.2"/><path pathLength="60" d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M18.7 5.3l-2.1 2.1M7.4 16.6l-2.1 2.1"/></svg></button>';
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
    $("#btnMus").onclick = function () { mw.style.display = mw.style.display === "none" ? "block" : "none"; sync(); };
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
  document.addEventListener("keydown", function (e) { if (e.key === "Escape") Voice.skip(); });
  document.addEventListener("click", function () { if (Aud.ctx && Aud.ctx.state === "suspended") Aud.ctx.resume(); }, true);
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
    async function go() { var o = $("#lres"); o.className = "msg"; $("#lsug").innerHTML = "";
      var a = await lookupWord($("#la").value), b = await lookupWord($("#lb").value);
      if (!a.ok || !b.ok) { o.className = "msg err"; var bad = !a.ok ? a : b; o.textContent = bad.msg + (bad.suggestions && bad.suggestions.length ? " Vouliez-vous dire :" : ""); $("#lsug").innerHTML = (bad.suggestions || []).map(function (w) { return "<span>" + esc(w) + "</span>"; }).join(""); document.querySelectorAll("#lsug span").forEach(function (e) { e.onclick = function () { (!a.ok ? $("#la") : $("#lb")).value = e.textContent; go(); }; }); return; }
      if (a.auto) $("#la").value = a.word; if (b.auto) $("#lb").value = b.word;
      var s = NX.scoreWords(a.word, b.word); o.textContent = a.word + " ↔ " + b.word + " : " + fmt(s) + (s >= 95 ? " — seuil atteint !" : ""); Aud.play(s >= 95 ? "hit" : "ok"); }
    $("#lgo").onclick = go; $("#lb").onkeydown = function (e) { if (e.key === "Enter") go(); };
  }
  function tempLabel(s) { return s >= 95 ? ["Brûlant", "🔥"] : s >= 80 ? ["Très chaud", "♨️"] : s >= 60 ? ["Chaud", "🌡️"] : s >= 40 ? ["Tiède", "🙂"] : s >= 20 ? ["Froid", "❄️"] : ["Glacial", "🧊"]; }
  function screenTrain(daily) {
    Aud.init(); Cine.set("think"); var pool = NX.pool ? NX.pool() : NX.vocab(), key = Prof.day(), secret, tries = [], found = false;
    function newSecret() { secret = daily ? pool[NX.h32("nexus-" + key) % pool.length] : pool[Math.floor(Math.random() * pool.length)]; }
    newSecret(); if (daily && Prof.d.daily[key] && Prof.d.daily[key].solved) found = true;
    function r() {
      show('<h2 class="center">' + (daily ? "🌅 Défi du jour" : "Entraînement") + '</h2><div class="grid g2">' + (daily ? "" : '<div class="panel"><h3>Laboratoire de proximité</h3><p class="mut" style="font-size:.85rem;margin:2px 0">Mesurez deux mots ou expressions.</p>' + labHtml() + "</div>") +
        '<div class="panel" style="' + (daily ? "grid-column:1/-1" : "") + '"><h3>Retrouvez le mot caché</h3><p class="mut" style="font-size:.85rem;margin:2px 0">Proposez des mots : le thermomètre vous guide. ' + (daily ? "Même mot pour tout le monde aujourd'hui." : "") + '</p><div class="row" style="flex-wrap:nowrap"><input id="tg" type="text" placeholder="Votre proposition"><button id="tgo" class="sm">Tester</button></div><p id="tm" class="msg"></p><div id="tsug" class="chips"></div><div id="tl" style="max-height:34vh;overflow:auto">' +
        tries.slice().sort(function (a, b) { return b.s - a.s; }).map(function (t) { var tl = tempLabel(t.s); return '<div class="hint ' + (t.s >= 95 ? "hit" : "") + '"><div class="w"><span>' + tl[1] + " " + esc(t.w) + "</span><em>" + fmt(t.s) + '</em></div><div class="g"><i style="width:' + t.s + '%"></i></div></div>'; }).join("") + "</div>" +
        (found ? '<p class="gold">Trouvé en ' + tries.length + ' essai(s) ! Le mot était : <b>' + esc(NX.display(secret)) + "</b></p>" : "") + '<button class="ghost sm" id="tn">' + (daily ? "Partager" : (found ? "Nouveau défi" : "Abandonner")) + "</button></div></div>" + '<div class="center" style="margin-top:8px"><button id="back">Retour</button></div>');
      if (!daily) { bindLab(); } $("#back").onclick = function () { Cine.set("menu"); screenMenu(); };
      var tn = $("#tn"); if (tn) { if (daily && !found) tn.style.display = "none"; tn.onclick = function () { if (daily) { var tx = "NEXUS · Défi du " + key + " : trouvé en " + tries.length + (tries.length > 1 ? " essais" : " essai") + " !"; if (navigator.clipboard) navigator.clipboard.writeText(tx); toast("Résultat copié"); } else { newSecret(); tries = []; found = false; r(); } }; }
      async function tgo() { if (found) return; var m = $("#tm"); m.className = "msg"; $("#tsug").innerHTML = ""; var q = await lookupWord($("#tg").value);
        if (!q.ok) { m.className = "msg err"; m.textContent = q.msg + (q.suggestions && q.suggestions.length ? " Vouliez-vous dire :" : ""); $("#tsug").innerHTML = (q.suggestions || []).map(function (w) { return "<span>" + esc(w) + "</span>"; }).join(""); document.querySelectorAll("#tsug span").forEach(function (e) { e.onclick = function () { $("#tg").value = e.textContent; tgo(); }; }); return; }
        if (tries.some(function (t) { return t.k === q.key; })) { m.textContent = "Déjà proposé."; return; }
        var s = q.key === secret ? 100 : NX.scoreWords(q.word, NX.display(secret)); tries.push({ k: q.key, w: q.word, s: s });
        if (q.key === secret || (NX.sameStem && NX.sameStem(q.key, secret))) { found = true; s = 100; Aud.play("win"); flash(); confetti(); vib([80, 60, 120]);
          if (daily && !(Prof.d.daily[key] && Prof.d.daily[key].solved)) { Prof.d.daily[key] = { solved: true, tries: tries.length }; Prof.addXp(Math.max(30, 90 - tries.length * 3)); Prof.award("daily"); Prof.save(); }
          say("Bravo ! Le mot caché était " + NX.display(secret) + ", trouvé en " + tries.length + (tries.length > 1 ? " essais" : " essai") + ".", "mc", { soft: true }); } else Aud.play(s >= 95 ? "hit" : "ok");
        r(); if (!found) $("#tg").focus(); }
      $("#tgo").onclick = tgo; $("#tg").onkeydown = function (e) { if (e.key === "Enter") tgo(); }; $("#tg").focus();
    } r();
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
    $("#hR").textContent = v.round + "/" + NX.ROUNDS; $("#hT").textContent = Math.min(v.turn + 1, v.turns) + "/" + v.turns; $("#hP").textContent = v.phase + "/" + v.maxPhases;
    $("#hH").textContent = v.hints.filter(function (h) { return h.phase === v.phase; }).length + "/" + v.maxHints;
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
      if (!intro) { preVid(NEANT[0]); Cine.set("apoc"); await playVid(NEANT, NEANT_TXT); HM = "calm"; if (ui.abort) return; } /* reprise d'une partie : l'animation du Néant ouvre aussi la séance */
      if (intro) { Cine.set("apoc"); if (!meta.multi || true) { await playVid(NEANT, NEANT_TXT); HM = "calm"; if (ui.abort) return; } var v0 = G.view(), hs = humansOf(v0).map(function (p) { return p.name; }), hn = hs.length > 1 ? hs.slice(0, -1).join(", ") + " et " + hs[hs.length - 1] : hs[0]; await say(MC.welcome(hn)); if (ui.abort) return; await say(MC.presentN(v0)); if (ui.abort) return; await say("NEXUS, le mot caché du Néant. Trouvez-le… ou c'est le Néant qui vous trouvera."); if (v0.level !== "adulte") await say("Niveau " + (v0.level === "enfant" ? "enfant" : "adolescent") + " : les mots sont plus simples, le temps est allongé et les adversaires sont plus indulgents."); else if (meta.multi) await say("Niveau adulte."); if (ui.abort) return;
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
      $("#priv").textContent = "Manche " + v.round + " : " + (meta.multi ? p.name + ", ouvrez" : "ouvrez") + " votre enveloppe.";
      rv.className = "on"; rv.innerHTML = '<h3 class="center">Votre enveloppe (privée)</h3><p class="center mut" style="margin:2px">Choisissez le mot que vous allez défendre.</p><div class="env">' + env.map(function (w, i) { return '<div class="envl" data-w="' + esc(w) + '" style="animation-delay:' + i * 0.12 + 's;background:linear-gradient(160deg,' + cols[i % 5] + ',#ffffff88)">' + esc(w) + "</div>"; }).join("") + "</div><div class=\"center\" style=\"margin-top:8px\"><input id=\"cw\" type=\"text\" maxlength=\"24\" placeholder=\"Créer mon propre mot…\" style=\"width:46%;padding:8px\"> " + ((srv.stt ? navigator.mediaDevices && window.isSecureContext : WebSR) ? "<button class=\"ghost\" id=\"cwmic\" title=\"Dicter mon mot\">🎤 Dicter</button> " : "") + "<button class=\"ghost\" id=\"cwb\">Choisir ce mot</button> <button class=\"ghost\" id=\"rr\">Autre enveloppe</button></div><p id=\"cwm\" class=\"mut center\" style=\"margin:4px;min-height:1.2em\"></p>";
      if (meta.multi && k === 0) say(MC.envelope);
      var w = await new Promise(function (res) {
        document.querySelectorAll(".envl").forEach(function (e) { e.onclick = function () { if (Mic.on && Mic.stop) Mic.stop(); res(e.dataset.w); }; });
        $("#rr").onclick = function () { try { if (!G.reroll(p.id).ok) { $("#cwm").textContent = "Une seule nouvelle enveloppe par manche."; return; } } catch (er) { return; } Aud.play("env"); var ne = G.myEnvelope(p.id); document.querySelectorAll(".envl").forEach(function (e, i) { if (ne[i]) { e.dataset.w = ne[i]; e.textContent = ne[i]; } }); };
        var go = async function () { var t = $("#cw").value, m = $("#cwm"); if (!t.trim()) return; m.textContent = "Vérification…"; var r = await lookupWord(t); if (!r.ok) { m.textContent = r.msg || "Mot inconnu."; return; } m.textContent = ""; res(r.word); };
        $("#cwb").onclick = go;
        var cm = $("#cwmic"); if (cm) cm.onclick = async function () {
          if (Mic.on) { if (Mic.stop) Mic.stop(); return; } var m = $("#cwm");
          try { Voice.skip(); Mic.on = true; cm.classList.add("rec"); cm.textContent = "J'écoute…"; m.textContent = "Dites votre mot.";
            var rr = await recordWord(); Mic.on = false; cm.classList.remove("rec"); cm.textContent = "🎤 Dicter"; if (!cm.isConnected) return;
            if (!rr.heard) { m.textContent = "Je n'ai rien entendu. Réessayez."; return; }
            var sr = await sttOf(rr); if (!cm.isConnected) return;
            var t = (sr.libre || sr.mot || "").toLowerCase().replace(/^(le|la|les|un|une|des|du|de|l'|euh|alors|mon mot c'est|c'est)\s+/g, "").replace(/^l'/, "").trim();
            if (!t) { m.textContent = "Je n'ai pas compris. Réessayez ou tapez le mot."; return; }
            $("#cw").value = t; m.textContent = "Vérification de « " + t + " »…"; var lw = await lookupWord(t);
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
        setMsg("Vérification…"); var lw = await lookupWord(ev.value);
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
  async function stepGuess() {
    var v = refresh(); stopTimer(); setInput(false); Cine.set("think");
    var todo = humansOf(v).filter(function (p) { return p.id !== v.giverId && !p.locked; }), human = todo.length > 0, gname = v.players[v.giverId].name;
    await announceJokers(v); if (ui.abort) return;
    if (human) { var ph = v.hints.filter(function (x) { return x.phase === v.phase; }).map(function (x) { return x.w; }).filter(function (w) { return !PACK || srv.tts || plan(w); }); if (ph.length) await say("Rappel des indices de la phase " + v.phase + ". " + ph.map(function (w) { return w.charAt(0).toUpperCase() + w.slice(1) + "."; }).join(" ")); if (ui.abort) return; }
    if (human && Math.random() < 0.6) await say(pick(["À vous de jouer. Que vous inspirent ces indices ?", "Prenez votre temps. Quel mot se cache derrière tout ça ?", "Fiez-vous à votre intuition."])); await say(human ? MC.guessStart(G.timersConfig().guess >= 120 ? Math.round(G.timersConfig().guess / 60) + " minutes" : G.timersConfig().guess + " secondes") : "Les enquêteurs réfléchissent. " + pick(["Observez-les.", "Le suspense est total."]), "mc", { soft: !human });
    for (var k = 0; k < todo.length; k++) {
      var p = todo[k];
      await handover(p, "Trouvez le mot " + de(gname) + ". Votre réponse restera secrète jusqu'à la révélation.");
      if (ui.abort) return; G.rearm();
      var v2 = G.view(), privHtml = function () { return (meta.multi ? "<b>" + esc(p.name) + "</b> · " : "") + 'Phase ' + v2.phase + ' : trouvez le mot ' + (/^[aeiouyhàâéèêîôù]/i.test(gname) ? "d'" : "de ") + '<b>' + esc(gname) + '</b>. Votre réponse reste secrète jusqu\'à la révélation.'; };
      startTimer(v2.deadline, expirer); setInput(true, "Votre réponse…"); setMsg("Quel est le mot caché ?" + (G.canJoker(p.id) ? " Bloqué ? Le joker est là." : "")); jokerSetup(p, gname, privHtml); if (!meta.multi && !FAST && G.canJoker(p.id) && ui.temptR !== v2.round && (v2.phase >= 2 || hd().sl >= 1) && (v2.deadline - Date.now()) > 25000 && Math.random() < 0.6) { ui.temptR = v2.round; var hm0 = HM; HM = "happy"; say(HAD.tempt(), "mc").then(function () { HM = hm0; }); }
      while (true) {
        var ev = await nextEvent(); if (ui.abort) return; if (ev.type === "timeout") break;
        setMsg("Vérification…"); var lw = await lookupWord(ev.value);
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
    ui.turnN = (ui.turnN || 0) + 1; if (!ui.abort) { var talk = Promise.resolve(ui.turnN % 2 === 1 ? aiQuiz(G.view()) : aiFact(G.view())), cb = $("#cont"); if (cb && !FAST) { cb.disabled = true; cb.style.opacity = ".45"; Promise.race([talk, sleep(30000)]).then(function () { cb.disabled = false; cb.style.opacity = ""; }); } }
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
    Aud.play("win"); var lead = v.ranking.filter(function (r) { return r.rank === 1; }).map(function (r) { return r.name; }); say(MC.roundEnd(joinNames(lead), lead.length > 1)); say(rankSpeech(v)); await new Promise(function (res) { $("#cont").onclick = res; }); Voice.flush(); buildRoom(); shownHints = 0; G.startRound(); autosave();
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
    return "<table><tr><th>Rang</th><th>Joueur</th><th>Points</th><th>Trouvés</th>" + (compet ? "<th>Issue (variante)</th>" : "") + "</tr>" + v.ranking.map(function (r, i) { var issue = i < 2 ? "Hors prison" : i < 5 ? "En prison" : "Éliminé"; return '<tr class="' + (r.rank === 1 ? "rk1" : "") + '"><td>' + r.rank + "</td><td>" + esc(r.name) + (r.human && !meta.multi ? " (vous)" : "") + "</td><td>" + r.score + "</td><td>" + r.finds + "</td>" + (compet ? "<td>" + issue + "</td>" : "") + "</tr>"; }).join("") + "</table>";
  }
  async function stepFinal() {
    var v = G.view(), win = v.ranking[0], me = v.ranking.filter(function (r) { return r.human; })[0], comp = meta.mode === "competition", chk = G.verifyLog(), won = meta.multi ? !!win.human : me.rank === 1;
    LS.set("nexus_save", null); var h = LS.get("nexus_hist", []); h.push({ date: new Date().toLocaleString("fr-FR"), mode: meta.mode, diff: NX.DIFF[v.diff].label, winner: win.name, myRank: me.rank, myScore: me.score, seed: G.seed() }); LS.set("nexus_hist", h.slice(-50));
    var xp = meta.multi ? 0 : me.score * 8 + (won ? 120 : me.rank <= 3 ? 50 : 20) + me.finds * 6 + (v.diff === "expert" ? 20 : v.diff === "maitre" ? 40 : 0); if (!meta.multi) Prof.d.games++; if (won && !meta.multi) { Prof.d.wins++; Prof.award("champ"); if (v.diff === "expert" || v.diff === "maitre") Prof.award("legend"); } if (!meta.multi) { if (Prof.d.games >= 5) Prof.award("games5"); Prof.addXp(xp); }
    lbUpdate(v); var tie = v.ranking.filter(function (r) { return r.rank === 1; }).length > 1;
    show('<div class="center"><div class="mut" style="margin-top:6px">' + (tie ? "Égalité en tête" : "Victoire") + '</div><div class="big">' + esc(v.ranking.filter(function (r) { return r.rank === 1; }).map(function (r) { return r.name; }).join(" et ")) + '</div></div><div class="panel" style="margin-top:8px">' + rankTable(v, comp) + (comp ? '<p class="mut" style="font-size:.8rem">Issues « prison / éliminé » : variante NEXUS (adaptation).</p>' : "") + '' + (meta.multi ? "" : '<div class="row" style="justify-content:center"><span class="pill">+' + xp + ' XP</span><span class="pill">Niveau ' + Prof.lvl() + '</span></div><div class="xp" style="margin:8px auto;max-width:300px"><i style="width:' + Math.round(Prof.prog() * 100) + '%"></i></div>') + '<p class="mut" style="font-size:.75rem;margin:2px">Journal : ' + chk.entries + " événements, chaîne d'intégrité " + (chk.ok ? "valide" : "ROMPUE") + " · graine " + G.seed() + '.</p></div><div class="center" style="margin-top:10px"><button id="again" class="big" style="padding:10px 34px">Rejouer</button> <button class="ghost" id="menu">Menu</button></div>');
    Cine.set(won ? "victory" : "menu"); Aud.play("win"); if (won) { flash(); setTimeout(function () { var cb = document.getElementById("celeb"); if (cb) { storm(cb); setTimeout(function () { storm(cb); }, 2600); } }, 1200); celebrate("partie", "Victoire" + (meta.multi ? " !" : " de " + meta.name + " !"), "Vous remportez la partie NEXUS · " + pts(win.score), true, meta.multi ? "Bravo. Vous avez vaincu NEXUS… et Hadès. Le trophée est à vous. Pour cette fois." : HAD.finalWin(meta.name)); }
    $("#again").onclick = function () { Voice.flush(); G = null; screenSetup(); }; $("#menu").onclick = function () { Voice.flush(); G = null; Cine.set("menu"); screenMenu(); };
    var w1 = v.ranking.filter(function (r) { return r.rank === 1; }).map(function (r) { return r.name; }); if (meta.multi) await say(MC.win(joinNames(w1), false, w1.length > 1)); else if (won) { /* la célébration et la rage d'Hadès suffisent */ } else { await say(MC.win(joinNames(w1), false, w1.length > 1)); if (!won && G && !ui.abort) { var hfl = HAD.finalLost(meta.name, me.rank, joinNames(w1), w1.length > 1); await devilSays(hfl.t, hfl.m, 2); } if (!G || ui.abort) return; await say("Vous terminez à la " + (me.rank === 1 ? "première" : ORD[me.rank - 1]) + " place, avec " + pts(me.score) + "."); }
  }

  window.NEXUS_DEBUG = { plan: plan, splitText: splitText, rankSpeech: rankSpeech, secsText: secsText, skipW: function () { return SKIPW; }, sablier: sablier, neant: function () { return playVid(NEANT, NEANT_TXT); }, setMood: function (m) { HM = m; }, pools: function () { return { SAVOIR: SAVOIR, QUIZ: QUIZ, FUN: FUN, AIC: AIC, MC: MC, HAD: HAD, splitText: splitText, packKey: packKey }; }, get game() { return G; }, cfg: cfg, srv: srv, lookupWord: lookupWord, Cine: Cine, Prof: Prof, devilSays: devilSays, Face: Face, say: say };
  screenStart();
})();
