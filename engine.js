/* NEXUS — moteur sémantique + moteur de partie + IA. Aucune dépendance. Fonctionne dans le navigateur et sous Node. */
(function (root) {
  "use strict";
  var NX = root.NX = root.NX || {};
  var SEM_VERSION = "sem-1.0", RULES_VERSION = "regles-1.0";
  NX.SEM_VERSION = SEM_VERSION; NX.RULES_VERSION = RULES_VERSION;
  NX.THRESHOLD = 95.0;

  /* ---------- utilitaires ---------- */
  function h32(s) { var h = 2166136261; for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
  function cyrb53(str, seed) {
    var h1 = 0xdeadbeef ^ (seed || 0), h2 = 0x41c6ce57 ^ (seed || 0);
    for (var i = 0, ch; i < str.length; i++) { ch = str.charCodeAt(i); h1 = Math.imul(h1 ^ ch, 2654435761); h2 = Math.imul(h2 ^ ch, 1597334677); }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16);
  }
  /* Mémoïsée : normalize("NFD") coûte ~50 µs par mot sur tablette lente (Chrome 95). */
  var NORMC = Object.create(null), NORMN = 0;
  function norm(s) {
    s = String(s || ""); var r = NORMC[s]; if (r !== undefined) return r;
    r = /^[a-z]*$/.test(s) ? s : s.toLowerCase().replace(/œ/g, "oe").replace(/æ/g, "ae").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z]/g, "");
    if (++NORMN > 40000) { NORMC = Object.create(null); NORMN = 0; }
    return (NORMC[s] = r);
  }
  NX.norm = norm;

  /* ---------- moteur sémantique ---------- */
  var DISPLAY = {}, EXPLICIT = {}, CLUS = {}, WORDCL = {};
  function pk(a, b) { return a < b ? a + "|" + b : b + "|" + a; }
  function addWord(w) { var k = norm(w); if (k && !DISPLAY[k]) DISPLAY[k] = w.trim(); return k; }
  NX.LEX_DATA.split("\n").forEach(function (line) {
    var parts = line.split("|"), main = addWord(parts[0]);
    for (var i = 1; i < parts.length; i++) {
      var t = parts[i].split(":"), base = parseInt(t[0], 10);
      t[1].split(",").forEach(function (w) {
        var k = addWord(w); if (k === main) return;
        var key = pk(main, k), prev = EXPLICIT[key];
        if (prev === undefined || base > prev) EXPLICIT[key] = base;
      });
    }
  });
  NX.CLUSTERS.split("\n").forEach(function (line) {
    var parts = line.split(":"), name = parts[0].trim();
    CLUS[name] = parts[1].split(",").map(function (w) { var k = addWord(w.trim()); (WORDCL[k] = WORDCL[k] || []).push(name); return k; });
  });
  var VOCAB = Object.keys(DISPLAY).sort();
  NX.vocabSize = function () { return VOCAB.length; };
  NX.display = function (k) { return DISPLAY[norm(k)] || k; };

  function sharedClusters(a, b) {
    var A = WORDCL[a], B = WORDCL[b], n = 0; if (!A || !B) return 0;
    for (var i = 0; i < A.length; i++) if (B.indexOf(A[i]) >= 0) n++;
    return n;
  }
  function round1(x) { return Math.round(x * 10) / 10; }
  /* Score public de proximité entre deux clés normalisées. Déterministe : même paire + même version => même score. */
  var SEMMODE = false, VEC = {};
  var CAL = [[-1, 0], [0.02, 6], [0.15, 22], [0.30, 48], [0.42, 72], [0.47, 85], [0.52, 95], [0.70, 99], [1, 100]];
  function mapCos(c) {
    for (var i = 1; i < CAL.length; i++) if (c <= CAL[i][0]) { var p = CAL[i - 1], q = CAL[i]; return round1(p[1] + (q[1] - p[1]) * (c - p[0]) / (q[0] - p[0])); }
    return 100;
  }
  function semScore(a, b) {
    var x = VEC[a], y = VEC[b]; if (!x || !y) return 0;
    /* longueur lue une fois : « x.length » d'un subarray dans la boucle rend le calcul 8× plus lent sur Chrome 95 (tablette) */
    var d = 0, n = x.length < y.length ? x.length : y.length; for (var i = 0; i < n; i++) d += x[i] * y[i];
    return mapCos(d);
  }
  function decodeVec(b64, dim) {
    var bin = atob(b64), n = bin.length >> 1, out = new Float32Array(n);
    for (var i = 0; i < n; i++) { var v = bin.charCodeAt(2 * i) | (bin.charCodeAt(2 * i + 1) << 8); if (v > 32767) v -= 65536; out[i] = v / 16000; }
    return out;
  }
  function stem(k) { return k.replace(/(es|s|x|e)$/, ""); }
  function sameStem(a, b) { var x = stem(a), y = stem(b); return x === y || (x.length >= 4 && y.length >= 4 && (x.indexOf(y) === 0 || y.indexOf(x) === 0) && Math.abs(x.length - y.length) <= 1); }
  NX.sameStem = sameStem;
  /* Active le moteur sémantique 2 (vecteurs de mots du serveur local). */
  /* Travail découpé en tranches (job(budget ms) → true quand fini) : sur tablette lente, tout d'un bloc gelait l'écran ~2,4 s.
     Les tables globales ne sont remplacées qu'à la fin, d'un seul coup : le jeu reste cohérent pendant le chargement. */
  /* petite fonction à part : optimisée par le JIT dès les premiers appels (dans la fermeture, la boucle restait 3× plus lente) */
  function decodeInto(bin, out, off) {
    var m = bin.length >> 1, lim = out.length; if (m > lim - off) m = lim - off;
    for (var j = 0; j < m; j++) { var v = bin.charCodeAt(2 * j) | (bin.charCodeAt(2 * j + 1) << 8); out[off + j] = (v > 32767 ? v - 65536 : v) / 16000; }
    return off + (m > 0 ? m : 0);
  }
  function semJob(data) {
    var dim = data.dim, W = data.words, b64 = data.vec, all = new Float32Array((Math.floor((b64.length - (b64.slice(-2) === "==" ? 2 : b64.slice(-1) === "=" ? 1 : 0)) * 3 / 4)) >> 1), V = {}, D = {}, voc = null, rude = {}, st = 0, i = 0, pos = 0, CH = 8 * 15000;
    return function (budget) {
      var t0 = Date.now();
      for (;;) {
        if (st === 0) { /* base64 → Float32Array par morceaux de 120 000 caractères (multiple de 8 : 6 octets = 3 valeurs entières) */
          i = decodeInto(atob(b64.slice(pos, pos + CH)), all, i);
          pos += CH; if (pos >= b64.length) { st = 1; i = 0; }
        } else if (st === 1) {
          for (var e1 = Math.min(W.length, i + 600); i < e1; i++) { var k = norm(W[i]); if (!V[k]) { V[k] = all.subarray(i * dim, (i + 1) * dim); D[k] = W[i]; } }
          if (i >= W.length) { voc = Object.keys(V).sort(); st = 2; i = 0; }
        } else if (st === 2) { /* Politesse : les adversaires ordinateurs ne proposent jamais un mot grossier (filtre fourni par app.js). */
          if (!NX.rude) { st = 3; continue; }
          for (var e2 = Math.min(voc.length, i + 300); i < e2; i++) if (NX.rude(D[voc[i]] || voc[i])) rude[voc[i]] = 1;
          if (i >= voc.length) st = 3;
        } else {
          VEC = V; DISPLAY = D; PHON = null;
          VOCAB = voc.filter(function (k) { return !rude[k]; }); POOL = data.pool.map(norm).filter(function (k) { return !!V[k] && !rude[k]; });
          NIV = {}; if (data.niv && data.niv.length === data.pool.length) data.pool.forEach(function (w, i) { NIV[norm(w)] = data.niv[i]; }); // 1 facile, 2 moyen, 3 difficile
          THEMES_POOL = {}; if (data.th && data.themes && data.th.length === data.pool.length) data.pool.forEach(function (w, i) { var t = data.themes[data.th[i]], k = norm(w); if (t && data.th[i] && V[k]) (THEMES_POOL[t] = THEMES_POOL[t] || []).push(k); });
          NX.poolSize = POOL.length; SEMMODE = true; SEM_VERSION = "sem-2.0"; NX.SEM_VERSION = SEM_VERSION; return true;
        }
        if (Date.now() - t0 >= budget) return false;
      }
    };
  }
  NX.enableSem = function (data) { semJob(data)(Infinity); return VOCAB.length; };
  /* Même chose sans geler l'interface : tranches de ~40 ms, rend la main entre elles. Promesse → taille du vocabulaire. */
  NX.enableSemAsync = function (data, budget) {
    var job = semJob(data);
    return new Promise(function (res, rej) { (function go() { try { if (job(budget || 40)) res(VOCAB.length); else setTimeout(go, 0); } catch (e) { rej(e); } })(); });
  };
  NX.addVec = function (display, b64) { var k = norm(display); VEC[k] = decodeVec(b64); DISPLAY[k] = display; return k; };
  NX.hasVec = function (k) { return !!VEC[norm(k)]; };
  NX.semMode = function () { return SEMMODE; };
  NX.scoreWords = function (a, b) { var ka = norm(a), kb = norm(b); return (VEC[ka] && VEC[kb]) ? (ka === kb ? 100 : semScore(ka, kb)) : null; };
  function scoreKeys(a, b) {
    if (a === b) return 100;
    if (SEMMODE) return semScore(a, b);
    var key = pk(a, b), h = h32(SEM_VERSION + ":" + key), e = EXPLICIT[key];
    if (e !== undefined) {
      if (e >= 95) return round1(95 + (h % 49) / 10);               // 95,0 – 99,8
      return round1(e + ((h % 49) / 10 - 2.4));                     // e ± 2,4  (< 94,9)
    }
    var c = sharedClusters(a, b);
    if (c >= 2) return round1(66 + (h % 50) / 10);
    if (c === 1) return round1(54 + (h % 90) / 10);
    return round1(6 + (h % 110) / 10);
  }
  function isExplicit(a, b) { return EXPLICIT[pk(a, b)] !== undefined; }
  function baseNonExplicit(a, b) {
    var h = h32(SEM_VERSION + ":" + pk(a, b)), c = sharedClusters(a, b);
    return c >= 2 ? 66 + (h % 50) / 10 : c === 1 ? 54 + (h % 90) / 10 : 6 + (h % 110) / 10;
  }
  /* Résolution d'un mot saisi : accents, casse, pluriels, petites fautes. */
  NX.resolve = function (input) {
    var k = norm(input);
    if (!k) return { ok: false, reason: "vide" };
    if (SEMMODE) return VEC[k] ? { ok: true, key: k, word: DISPLAY[k] } : { ok: false, reason: "inconnu" };
    if (DISPLAY[k]) return { ok: true, key: k, word: DISPLAY[k] };
    var st = k.replace(/(s|x)$/, "");
    if (st !== k && DISPLAY[st]) return { ok: true, key: st, word: DISPLAY[st], note: "pluriel ramené au singulier" };
    var best = null, bd = 99;
    for (var i = 0; i < VOCAB.length; i++) {
      var v = VOCAB[i]; if (Math.abs(v.length - k.length) > 1) continue;
      var d = lev(v, k, 2); if (d < bd) { bd = d; best = v; }
    }
    if (best && bd <= 1 && k.length >= 4) return { ok: false, reason: "inconnu", suggestion: DISPLAY[best], key: best };
    return { ok: false, reason: "inconnu" };
  };
  function lev(a, b, max) {
    var m = a.length, n = b.length, prev = [], cur = [], i, j;
    for (j = 0; j <= n; j++) prev[j] = j;
    for (i = 1; i <= m; i++) {
      cur[0] = i; var rowMin = i;
      for (j = 1; j <= n; j++) { cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); if (cur[j] < rowMin) rowMin = cur[j]; }
      if (rowMin > max) return max + 1; var t = prev; prev = cur; cur = t;
    }
    return prev[n];
  }
  NX.score = function (a, b) { var ra = NX.resolve(a), rb = NX.resolve(b); if (!ra.ok || !rb.ok) return null; return scoreKeys(ra.key, rb.key); };
  NX.scoreKeys = scoreKeys;
  NX.vocab = function () { return VOCAB.slice(); };
  NX.pool = function () { return POOL.slice(); };
  NX.suggest = function (prefix) { var p = norm(prefix); if (p.length < 2) return []; return VOCAB.filter(function (v) { return v.indexOf(p) === 0; }).slice(0, 8).map(function (v) { return DISPLAY[v]; }); };


  /* ---------- correction orthographique : accents, pluriels, fautes de frappe et fautes de phonétique ---------- */
  function phon(k) {
    return k.replace(/ph/g, "f").replace(/h/g, "").replace(/gn/g, "n").replace(/qu|ck|q/g, "k").replace(/c(?=[eiy])/g, "s").replace(/c/g, "k")
      .replace(/g(?=[eiy])/g, "j").replace(/eau|au/g, "o").replace(/ou/g, "u").replace(/ai|ei/g, "e").replace(/an|am|en|em/g, "a").replace(/on|om/g, "o")
      .replace(/ain|ein|in|im/g, "1").replace(/y/g, "i").replace(/w/g, "v").replace(/z/g, "s").replace(/(.)\1+/g, "$1").replace(/(s|x|t|d|e)+$/g, "");
  }
  var PHON = null;
  NX.correct = function (input) {
    var r = NX.resolve(input);
    if (r.ok) return { ok: true, auto: false, word: r.word, key: r.key, note: r.note };
    var k = norm(input); if (!k) return { ok: false, suggestions: [] };
    if (!PHON) { PHON = {}; VOCAB.forEach(function (v) { PHON[v] = phon(v); }); }
    var pk2 = phon(k), c = [];
    VOCAB.forEach(function (v) {
      if (Math.abs(v.length - k.length) > 2 && PHON[v] !== pk2) return;
      var d = lev(v, k, 3), dp = lev(PHON[v], pk2, 2), sc = Math.min(d, dp + 0.5);
      if (v[0] !== k[0]) sc += 0.3;
      var max = k.length >= 8 ? 2.5 : k.length >= 5 ? 1.8 : 1.0;
      if (sc <= max) c.push({ v: v, sc: sc });
    });
    c.sort(function (a, b) { return a.sc - b.sc || a.v.localeCompare(b.v); });
    if (!c.length) return { ok: false, suggestions: [] };
    var best = c[0], second = c[1];
    if (best.sc <= 1.5 && (!second || second.sc - best.sc >= 0.5)) return { ok: true, auto: true, from: String(input).trim(), word: DISPLAY[best.v], key: best.v };
    return { ok: false, suggestions: c.slice(0, 3).map(function (x) { return DISPLAY[x.v]; }) };
  };
  NX.h32 = h32;

  /* ---------- pool d'enveloppes ---------- */
  var POOL = [], NIV = {}, THEMES_POOL = {};
  /* Mots secrets rangés par thème (champs « th » / « themes » de semdata.json) : { "oiseaux": ["aigle", …], … } (clés normalisées). */
  NX.themesPool = function () { var o = {}; for (var t in THEMES_POOL) o[t] = THEMES_POOL[t].slice(); return o; };
  /* Mots secrets selon le niveau des joueurs et la force des IA (champ « niv » de semdata.json) :
     enfant = mots faciles (1) ; ado = faciles + moyens (1-2) ; adulte : Débutant 1-2, Intermédiaire tout, Expert 2-3, Maître 3 (rares, abstraits, spécialisés). */
  function poolNiveau(level, diff, jset, need) {
    if (!Object.keys(NIV).length) return null;
    function de(a, b) { return POOL.filter(function (w) { var n = NIV[w] || 2; return n >= a && n <= b; }); }
    var p = level === "enfant" ? de(1, 1).concat(jset.filter(function (w) { return NIV[w] !== 1; }))
      : level === "ado" ? de(1, 2)
      : diff === "debutant" ? de(1, 2) : diff === "expert" ? de(2, 3) : diff === "maitre" ? de(3, 3) : POOL.slice();
    if (p.length < need * 3 && level === "adulte" && diff === "maitre") p = de(2, 3);
    return p.length >= need ? p : null;
  }
  NX.niveauMot = function (w) { return NIV[norm(w)] || null; };
  /* Thèmes choisis à la main (semdata) pour l'écran de sélection : les « (suite) » sont fusionnés, les étiquettes internes écartées. */
  function curKey(t) { var k = String(t).replace(/\s*\(suite\)\s*$/, ""); return k === "sports" ? "sport" : k; }
  NX.curatedThemes = function () {
    var o = {}; for (var t in THEMES_POOL) { if (/^\(|voisins/.test(t)) continue; var k = curKey(t); o[k] = (o[k] || 0) + THEMES_POOL[t].length; }
    return Object.keys(o).sort(function (a, b) { return a.localeCompare(b, "fr"); }).map(function (k) { return { key: k, label: k.charAt(0).toUpperCase() + k.slice(1), n: o[k] }; });
  };
  NX.curatedWords = function (key) { var out = []; for (var t in THEMES_POOL) if (curKey(t) === key) THEMES_POOL[t].forEach(function (w) { if (out.indexOf(w) < 0) out.push(w); }); return out; };
  /* Mots faciles pour le niveau « enfant » (s'ajoutent à NX.JUNIOR ; seuls ceux présents dans le pool sont gardés). */
  var ENFANT = ("abeille araignée aquarium arrosoir astronaute baleine ballon banane bébé biscuit bougie bouteille cadeau camion canard " +
    "carotte cartable cerise chaise chameau champignon chanson chapeau chaton chaussette chaussure cheval chocolat chiot citron citrouille " +
    "clown coccinelle cochon confiture coq couronne crayon crocodile dauphin dent dinosaure doudou écureuil éléphant escargot fenêtre ferme " +
    "fourmi fraise frite gâteau grenouille guitare hamster hérisson hibou jouet lait lapin licorne lion loup luge magicien manteau melon moto " +
    "mouton nuage ours ourson panda papillon parapluie pastèque pantalon perroquet piano pingouin pirate pizza plage poire pompier poney poule " +
    "poussin poupée prince reine robot sable sandwich serpent singe ski sorcier souris tarte tigre tomate tortue tracteur trottinette vache " +
    "valise yaourt vacances balançoire bonhomme cirque dessert docteur fourchette cuillère gant lampe miroir mouche nid oreiller pyjama requin " +
    "savon seau stylo tasse téléphone bus hélicoptère gare tente piscine parc noël lutin renne traîneau cabane football tennis judo danse " +
    "cheminée chocolat clé couteau étoile fleur fromage glace jardin lit livre maison mer neige oiseau orange pain pluie pomme poisson " +
    "porte robe roi soleil lune sapin table train vélo voiture avion bateau école famille fête jeu " +
    "chat chien abricot ananas kiwi framboise sorbet cygne aigle paon phoque homard crabe crevette poulpe château chevalier " +
    "fusée planète orage tonnerre arbre forêt fleuve île désert montagne cactus tulipe rose muguet citrouille").split(" ");
  NX.LEX_DATA.split("\n").forEach(function (l) { POOL.push(norm(l.split("|")[0])); });
  NX.poolSize = POOL.length;

  /* ---------- IA ---------- */
  var PROFILES = {
    athena: { name: "Athéna", q: -0.05, probe: 2, know: 0.04, emoji: "A", color: "#4fa3ff", style: "analytique", pitch: 1.05, rate: 1.0 },
    orion: { name: "Orion", q: -0.05, probe: 3, know: 0.02, emoji: "O", color: "#e05a4f", style: "stratège", pitch: 0.8, rate: 1.0 },
    nova: { name: "Nova", q: 0.12, probe: 1, know: -0.04, emoji: "N", color: "#c06bff", style: "créative", pitch: 1.3, rate: 1.08 },
    atlas: { name: "Atlas", q: 0.0, probe: 4, know: 0.0, emoji: "T", color: "#3fbf8f", style: "prudent", pitch: 0.7, rate: 0.9 },
    lyra: { name: "Lyra", q: 0.04, probe: 2, know: 0.02, emoji: "L", color: "#ff8fb1", style: "poétique", pitch: 1.15, rate: 1.0 },
    kael: { name: "Kael", q: 0.0, probe: 3, know: 0.0, emoji: "K", color: "#7bd88f", style: "audacieux", pitch: 0.85, rate: 1.0 },
    vega: { name: "Vega", q: 0.06, probe: 2, know: 0.02, emoji: "V", color: "#ffb347", style: "méthodique", pitch: 1.0, rate: 1.0 },
    sphinx: { name: "Sphinx", q: 0.08, probe: 2, know: 0.0, emoji: "S", color: "#d8b45a", style: "imprévisible", pitch: 0.95, rate: 0.92 }
  };
  var DIFF = {
    debutant: { label: "Débutant", q: 0.6, know: 0.1, amp: 12, rivalCare: 0.1 },
    intermediaire: { label: "Intermédiaire", q: 0.35, know: 0.22, amp: 7, rivalCare: 0.4 },
    expert: { label: "Expert", q: 0.15, know: 0.34, amp: 3.5, rivalCare: 0.8 },
    maitre: { label: "Maître", q: 0.04, know: 0.45, amp: 1.5, rivalCare: 1 }
  };
  NX.PROFILES = PROFILES; NX.DIFF = DIFF; NX.ROUNDS = 3; NX.JOKER_COST = 2;
  function clamp(x, a, b) { return Math.max(a, Math.min(b, x)); }
  function aiParams(prof, diff) { var d = DIFF[diff] || DIFF.intermediaire, p = PROFILES[prof]; return { q: clamp(d.q + p.q, 0.02, 0.9), know: clamp(d.know + p.know, 0.1, 0.9), amp: d.amp, probe: p.probe, rivalCare: d.rivalCare }; }
  /* Perception propre à chaque IA : connaissance partielle et bruitée des relations (aucun accès aux secrets). */
  var WH = {};
  function wid(w) { var v = WH[w]; if (v === undefined) v = WH[w] = h32(w); return v; }
  function ph(id, a, b, salt) { var h = Math.imul(((wid(a) + wid(b)) | 0) ^ salt, 2654435761) ^ Math.imul(id + 977, 2246822507); h ^= h >>> 15; h = Math.imul(h, 3266489909); h ^= h >>> 13; return (h >>> 0) % 2001 / 2000; }
  function aiPerceived(id, P, a, b) {
    var s;
    if (SEMMODE) {
      s = scoreKeys(a, b); var sh = ph(0, a, b, 11), iv = ph(id, a, b, 23);
      if (s >= 55 && !(sh < P.know + 0.35 || iv < 0.1)) s = s * 0.6;
      return clamp(s + (ph(id, a, b, 37) * 2 - 1) * P.amp, 0, 100);
    }
    var key = pk(a, b);
    var shared = (h32("lang:" + key) % 1000) / 1000, indiv = (h32(id + ":k:" + key) % 1000) / 1000;
    if (isExplicit(a, b) && !(shared < P.know || indiv < 0.06)) s = baseNonExplicit(a, b);
    else s = scoreKeys(a, b);
    var n = ((h32(id + ":n:" + key) % 2001) / 1000 - 1) * P.amp;
    return clamp(s + n, 0, 100);
  }
  function pickRank(n, q, rnd) { var i = 0; while (i < n - 1 && rnd() < q) i++; return i; }

  var THC = {};
  /* Thème : mots du lexique les plus proches (sens) d'une liste de mots-graines. */
  /* univ (facultatif) : liste de mots où chercher (par défaut tout le vocabulaire) ; n : nombre de mots gardés (220 par défaut). */
  NX.themePool = function (seeds, univ, n) {
    var ks = seeds.map(norm).filter(function (k) { return VEC[k]; }); if (!SEMMODE || !ks.length) return null;
    var U = univ || VOCAB, N = n || 220, id = ks.join(",") + "|" + (univ ? "p" + U.length : VOCAB.length) + "|" + N; if (THC[id]) return THC[id];
    var sc = [];
    for (var i = 0; i < U.length; i++) { var w = U[i], b = 0; if (w.length < 3) continue; for (var j = 0; j < ks.length; j++) { var s = w === ks[j] ? 100 : semScore(w, ks[j]); if (s > b) b = s; } sc.push([w, b]); }
    sc.sort(function (a, b) { return b[1] - a[1]; });
    return THC[id] = sc.slice(0, N).map(function (x) { return x[0]; });
  };

  /* ---------- mémoire des mots déjà tombés : évite de revoir les mêmes mots secrets d'une partie à l'autre ---------- */
  var VUS_CLE = "nx_vus", VUS_MEM = [];
  function vusMax() { return Math.max(20, Math.min(1000, Math.round(POOL.length * 0.6))); }
  function vusLire() {
    try { var s = root.localStorage && root.localStorage.getItem(VUS_CLE); if (s) { var a = JSON.parse(s); if (Array.isArray(a)) VUS_MEM = a; } } catch (e) {}
    return VUS_MEM.slice();
  }
  /* Note des mots comme « vus » (le plus récent à la fin) et ne garde que les plus récents. */
  function vusNoter(ws) {
    var a = vusLire(), m = vusMax();
    ws.forEach(function (w) { var i = a.indexOf(w); if (i >= 0) a.splice(i, 1); a.push(w); });
    if (a.length > m) a.splice(0, a.length - m);
    VUS_MEM = a;
    try { if (root.localStorage) root.localStorage.setItem(VUS_CLE, JSON.stringify(a)); } catch (e) {}
  }
  /* Range une liste : d'abord les mots jamais vus (mélangés), puis les déjà vus, du plus ancien au plus récent. */
  function fraisDabord(liste, melange) {
    var a = vusLire(), age = {};
    for (var i = 0; i < a.length; i++) age[a[i]] = i + 1;
    var neufs = melange(liste.filter(function (w) { return !age[w]; }));
    var vus = melange(liste.filter(function (w) { return !!age[w]; })).sort(function (x, y) { return age[x] - age[y]; });
    return neufs.concat(vus);
  }
  NX.vusNoter = vusNoter;
  NX.vusEffacer = function () { VUS_MEM = []; try { if (root.localStorage) root.localStorage.removeItem(VUS_CLE); } catch (e) {} };
  NX.vus = function () { return vusLire(); };
  /* Tire un mot du pool (ou de la liste donnée) en évitant les mots récemment vus, et le note comme vu. */
  NX.tirerFrais = function (liste) {
    var L = (liste && liste.length ? liste : POOL).map(norm), w = fraisDabord(L, function (x) { x = x.slice(); for (var i = x.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)), t = x[i]; x[i] = x[j]; x[j] = t; } return x; })[0];
    if (w) vusNoter([w]); return w;
  };
  var SECC = {}, RAW = {};
  function rawRow(k, st) { var id = k + "|" + st + "|" + VOCAB.length, r = RAW[id]; if (r) return r; r = new Float32Array(VOCAB.length).fill(-1); for (var i = 0; i < VOCAB.length; i += st) r[i] = scoreKeys(VOCAB[i], k); var ks = Object.keys(RAW); if (ks.length > 40) delete RAW[ks[0]]; return RAW[id] = r; }
  function percS(id, P, a, b, s) { var sh = ph(0, a, b, 11), iv = ph(id, a, b, 23); if (s >= 55 && !(sh < P.know + 0.5 || iv < 0.15)) s = s * 0.75; return clamp(s + (ph(id, a, b, 37) * 2 - 1) * P.amp, 0, 100); }
  var AI = {
    chooseSecret: function (id, P, envelope, rnd) {
      // choisit le mot de l'enveloppe qu'elle juge le mieux défendable : peu de voisins forts partagés avec d'autres mots du lexique.
      var scored = envelope.map(function (w) {
        var c = SECC[w];
        if (!c) { var strong = 0, mid = 0, U = VOCAB; for (var i = 0; i < U.length; i += (SEMMODE ? 20 : 1)) { if (U[i] === w || sameStem(w, U[i])) continue; var s = scoreKeys(w, U[i]); if (s >= 95) strong++; else if (s >= 80) mid++; } c = SECC[w] = [strong, mid]; }
        return { w: w, v: c[0] * 2 + c[1] * 0.3 + rnd() * 1.5 };
      }).sort(function (a, b) { return b.v - a.v; });
      return scored[pickRank(scored.length, P.q, rnd)].w;
    },
    hint: function (id, P, secret, used, phase, idxInPhase, rnd) {
      var cands = [];
      var row = SEMMODE ? rawRow(secret, 1) : null;
      for (var i = 0; i < VOCAB.length; i++) {
        var w = VOCAB[i]; if (w === secret || used.indexOf(w) >= 0) continue;
        var s = row ? row[i] : scoreKeys(w, secret); if (row && s < 40) continue; if (sameStem(w, secret)) continue;
        if (used.some(function (u) { return sameStem(u, w); })) continue; // pas « poires » après « poire »
        if (secret.length >= 4 && w.indexOf(secret.slice(0, secret.length >= 6 ? -2 : -1)) === 0) continue; // pas de dérivé facile (pommier, hivernal)
        cands.push({ w: w, s: s });
      }
      var probing = phase === 1 && idxInPhase < P.probe, pool;
      if (probing) pool = cands.filter(function (c) { return c.s >= 78 && c.s < 94.9; });
      else pool = cands.filter(function (c) { return c.s >= 95; });
      if (!pool.length) pool = cands.slice().sort(function (a, b) { return b.s - a.s; }).slice(0, 8);
      if (SEMMODE) pool = pool.sort(function (a, b) { return b.s - a.s; }).slice(0, 14);
      var UNIV = SEMMODE ? POOL : VOCAB, ST = SEMMODE ? Math.max(1, Math.floor(UNIV.length / 120)) : 1; // ~120 rivaux échantillonnés : coût stable même avec un grand pool (tablette lente)
      /* Indices « humains » : on évite les simples cousins de même catégorie (poire, banane pour pomme)
         et on préfère les mots d'association (pommier, compote, tarte). Un cousin ressemble aussi
         beaucoup aux autres voisins du mot secret ; une association, beaucoup moins. */
      var top = cands.slice().sort(function (a, b) { return b.s - a.s; }).slice(0, 11).map(function (c) { return c.w; });
      pool.forEach(function (c) {
        var o = top.filter(function (t) { return t !== c.w && !sameStem(t, c.w); }), sib = 0;
        for (var k = 0; k < o.length; k++) sib += scoreKeys(c.w, o[k]); c.sib = o.length ? sib / o.length : 50;
      });
      pool.forEach(function (c) {
        var rivals = 0;
        for (var j = 0; j < UNIV.length; j += ST) { var x = UNIV[j]; if (x === secret || x === c.w) continue; if (Math.abs(aiPerceived(id, P, c.w, x) - c.s) <= 3) rivals++; }
        c.r = rivals * P.rivalCare + Math.max(0, c.sib - 40) * 0.3 + rnd() * 2;
      });
      pool.sort(function (a, b) { return a.r - b.r; });
      return pool[pickRank(pool.length, P.q, rnd)].w;
    },
    guess: function (id, P, hints, banned, rnd) {
      var used = hints.map(function (h) { return h.k; }), c = [];
      if (SEMMODE) {
        /* 1) présélection : tout le lexique, contre l'indice le plus fort (ligne de scores partagée par toutes les IA)
           2) chaque candidat est confronté à TOUS les indices, avec la perception propre à l'IA */
        var hs = hints.slice().sort(function (a, b) { return b.s - a.s; }), row = rawRow(hs[0].k, 1), tol = 3 + P.amp, pre = [];
        for (var i = 0; i < VOCAB.length; i++) { var dd = Math.abs(row[i] - hs[0].s); if (dd <= tol) pre.push([i, dd]); }
        pre.sort(function (a, b) { return a[1] - b[1]; }); if (pre.length > 400) pre.length = 400;
        for (var q = 0; q < pre.length; q++) {
          var w = VOCAB[pre[q][0]]; if (used.indexOf(w) >= 0 || banned.indexOf(w) >= 0) continue;
          var d = 0, wt = 0;
          for (var j = 0; j < hs.length; j++) { var hw = hs[j].s >= 90 ? 3 : hs[j].s >= 70 ? 2 : 1, sc = j === 0 ? row[pre[q][0]] : scoreKeys(hs[j].k, w); d += Math.abs(percS(id, P, hs[j].k, w, sc) - hs[j].s) * hw; wt += hw; }
          c.push({ w: w, d: d / wt + rnd() * 0.3 });
        }
        if (!c.length) return VOCAB[Math.floor(rnd() * VOCAB.length)];
        c.sort(function (a, b) { return a.d - b.d; });
        return c[pickRank(Math.min(c.length, 12), P.q, rnd)].w;
      }
      for (var i = 0; i < VOCAB.length; i++) {
        var w = VOCAB[i]; if (used.indexOf(w) >= 0 || banned.indexOf(w) >= 0) continue; if (SEMMODE && used.some(function (u) { return sameStem(u, w); })) continue;
        var d = 0;
        for (var j = 0; j < hints.length; j++) d += Math.abs(aiPerceived(id, P, hints[j].k, w) - hints[j].s) * (hints[j].s >= 95 ? 2 : 1);
        c.push({ w: w, d: d + rnd() * 0.5 });
      }
      c.sort(function (a, b) { return a.d - b.d; });
      return c[pickRank(Math.min(c.length, 12), P.q, rnd)].w;
    }
  };
  NX._AI = { AI: AI, params: aiParams, pool: function () { return POOL; }, score: scoreKeys };

  /* ---------- moteur de partie : seule autorité (règles, chronomètres, scores, secrets) ---------- */
  NX.createGame = function (opts, restore) {
    var S;
    function rnd() { S.rs = (S.rs + 0x6D2B79F5) | 0; var t = Math.imul(S.rs ^ (S.rs >>> 15), 1 | S.rs); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
    function shuffle(a) { a = a.slice(); for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(rnd() * (i + 1)), t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
    function log(type, data) {
      var prev = S.log.length ? S.log[S.log.length - 1].h : "genesis", e = { n: S.log.length, t: Date.now(), type: type, data: data || {}, prev: prev };
      e.h = cyrb53(prev + "|" + e.n + "|" + type + "|" + JSON.stringify(e.data)); S.log.push(e); return e;
    }
    function now() { return Date.now(); }

    if (restore) { S = JSON.parse(restore); }
    else {
      var diff = DIFF[opts.diff] ? opts.diff : "intermediaire", seed = opts.seed != null ? (opts.seed >>> 0) : (Math.random() * 4294967295) >>> 0;
      var rapid = opts.timing === "rapide", junior = opts.mode === "junior";
      S = {
        v: RULES_VERSION, sem: SEM_VERSION, seed: seed, rs: seed | 0, mode: opts.mode || "solo", diff: diff, timing: rapid ? "rapide" : "fidele",
        timers: rapid ? { hints: 120, guess: (opts.names && opts.names.length > 1 ? 240 : 60) } : (opts.names && opts.names.length > 1 ? { hints: 900, guess: 900 } : { hints: 900, guess: 300 }),
        maxHints: 10, phases: 3, round: 0, turn: 0, order: [], phase: 1, state: "init", secret: null, commit: null, nonce: null,
        hints: [], hintCount: 0, guesses: {}, locked: {}, mem: {}, deadline: null, lastResult: null, results: [], log: [], players: []
      };
      var order = ["athena", "orion", "nova", "atlas", "sphinx", "lyra", "kael", "vega"];
      var names = (opts.names && opts.names.length ? opts.names : [opts.name || "Joueur"]).map(function (n, i) { return String(n || ("Joueur " + (i + 1))).slice(0, 16); });
      var total = Math.max(2, Math.min(opts.reseau ? 20 : 8, opts.total || 8)); /* jeu en réseau : jusqu'à 20 joueurs */ if (names.length > total) names = names.slice(0, total); if (!opts.total && names.length === 1) total = 8;
      var cats = (opts.cats || []).slice(0, names.length).map(function (c) { return c === "enfant" || c === "ado" ? c : "adulte"; }); while (cats.length < names.length) cats.push("adulte");
      var level = cats.indexOf("enfant") >= 0 || junior ? "enfant" : cats.indexOf("ado") >= 0 ? "ado" : "adulte"; S.level = level;
      var tm = level === "enfant" ? 2 : level === "ado" ? 1.5 : 1; S.timers = { hints: Math.round(S.timers.hints * tm), guess: Math.round(S.timers.guess * tm) };
      // enfants / ados : temps allongé mais plafonné (5 min pour donner les indices, 10 min pour répondre) au lieu de doubler 15 min
      if (tm > 1) S.timers = { hints: Math.min(S.timers.hints, 300), guess: Math.min(S.timers.guess, 600) };
      // nombre de manches choisi (1 à 3, 3 par défaut côté moteur)
      S.rounds = Math.max(1, Math.min(NX.ROUNDS, (opts.rounds | 0) || NX.ROUNDS));
      var DO = ["debutant", "intermediaire", "expert", "maitre"], cap = level === "enfant" ? 0 : level === "ado" ? 1 : 3; S.diffAsked = S.diff; if (DO.indexOf(S.diff) > cap) S.diff = DO[cap];
      names.forEach(function (n, i) { S.players.push({ id: i, cat: cats[i], name: n, human: true, score: 0, finds: 0, envelope: [], used: [], secret: null }); });
      var nAi = Math.min(order.length, total - names.length); for (var ai = 0; ai < nAi; ai++) { var k = order[ai]; S.players.push({ id: names.length + ai, name: PROFILES[k].name, human: false, prof: k, score: 0, finds: 0, envelope: [], used: [], secret: null }); }
      // équipes (mode Famille) : opts.teamNames = noms des équipes, opts.teams = index d'équipe de chaque humain ; les IA forment l'équipe « Les IA »
      if (opts.teamNames && opts.teamNames.length >= 2 && opts.teams) {
        S.teamNames = opts.teamNames.slice(0, 4).map(function (t, i) { return String(t || ("Équipe " + (i + 1))).slice(0, 20); });
        S.players.forEach(function (p, i) { var t = p.human ? (opts.teams[i] | 0) : -1; if (p.human && (t < 0 || t >= S.teamNames.length)) t = 0; p.team = t; });
        if (S.players.some(function (p) { return p.team === -1; })) { S.teamNames.push("Les IA"); var ti = S.teamNames.length - 1; S.players.forEach(function (p) { if (p.team === -1) p.team = ti; }); }
      }
      S.oral = !!opts.oral; // table « à voix haute » : les enquêteurs répondent à l'oral, le donneur indique qui a trouvé
      var jset = NX.JUNIOR.concat(ENFANT).map(norm).filter(function (w, i, a) { return POOL.indexOf(w) >= 0 && a.indexOf(w) === i; });
      var pool = level === "enfant" ? jset : level === "ado" ? POOL.filter(function (w) { return w.length <= 8 || jset.indexOf(w) >= 0; }) : POOL.slice();
      var need = S.players.length * 5 + 2;
      if (pool.length < need) pool = POOL.slice();
      var pn = poolNiveau(level, S.diff, jset, need); if (pn) pool = pn;
      S.theme = opts.theme && opts.theme.length ? opts.theme.slice(0, 8) : null;
      if (S.theme && SEMMODE) { // thème : d'abord les mots secrets du pool proches du thème (adaptés au niveau), sinon l'ancien tirage dans tout le vocabulaire
        var tpp = NX.themePool(S.theme, POOL, 140), tpl = tpp ? tpp.filter(function (w) { return pool.indexOf(w) >= 0; }) : null;
        var tp = tpl && tpl.length >= need + 10 ? tpl : tpp && tpp.length >= need + 10 ? tpp : NX.themePool(S.theme);
        if (tp && tp.length >= need + 10) pool = tp;
      }
      if (opts.themeKey && SEMMODE) { // thème choisi à la main (semdata) : ses mots d'abord (adaptés au niveau), complétés par leurs voisins de sens si le thème est petit
        var cw = NX.curatedWords(opts.themeKey);
        if (cw.length) {
          S.themeKey = String(opts.themeKey).slice(0, 60); var cwl = cw.filter(function (w) { return pool.indexOf(w) >= 0; });
          var cp = cwl.length >= need + 10 ? cwl : cw.slice();
          if (cp.length < need + 10) { var nb = NX.themePool(cw.slice(0, 8), POOL, 160) || []; var pl = nb.filter(function (w) { return pool.indexOf(w) >= 0; }); (pl.length >= need + 10 - cp.length ? pl : nb).forEach(function (w) { if (cp.length < need + 40 && cp.indexOf(w) < 0) cp.push(w); }); }
          if (cp.length >= need) pool = cp;
        }
      }
      // mots jamais vus en premier ; une graine imposée (rejeu, tests) garde un tirage strictement reproductible
      var deck = opts.seed != null ? shuffle(pool) : fraisDabord(pool, shuffle); S.pool = pool;
      S.players.forEach(function (p, i) { p.envelope = deck.slice(i * 5, i * 5 + 5); });
      var donnes = []; S.players.forEach(function (p) { donnes = donnes.concat(p.envelope); }); vusNoter(donnes);
      S.players.forEach(function (p) { S.mem[p.id] = { wrong: [] }; });
      log("partie", { seed: seed, mode: S.mode, diff: S.diff, niveau: S.level, timing: S.timing, regles: RULES_VERSION, sem: SEM_VERSION, joueurs: S.players.map(function (p) { return p.name; }) });
    }

    function giver() { return S.players[S.order[S.turn]]; }
    function playerById(id) { return S.players[id]; }
    function hasHumanInvestigator() { return S.players.some(function (p) { return p.human && p.id !== giver().id; }); }
    function setDeadline(kind) { S.deadline = now() + S.timers[kind] * 1000; }
    function ranking() {
      var arr = S.players.map(function (p) { return { id: p.id, name: p.name, score: p.score, finds: p.finds, human: p.human }; });
      arr.sort(function (a, b) { return b.score - a.score || b.finds - a.finds; });
      var r = 0; arr.forEach(function (x, i) { if (i === 0 || x.score !== arr[i - 1].score || x.finds !== arr[i - 1].finds) r = i + 1; x.rank = r; });
      return arr;
    }
    function nRounds() { return S.rounds || NX.ROUNDS; }
    /* Classement par équipe : score partagé = somme des scores des membres. */
    function teamRanking() {
      if (!S.teamNames) return null;
      var arr = S.teamNames.map(function (n, t) { var m = S.players.filter(function (p) { return p.team === t; }); return { team: t, name: n, score: m.reduce(function (s, p) { return s + p.score; }, 0), finds: m.reduce(function (s, p) { return s + p.finds; }, 0), members: m.map(function (p) { return p.name; }) }; }).filter(function (x) { return x.members.length; });
      arr.sort(function (a, b) { return b.score - a.score || b.finds - a.finds; });
      var r = 0; arr.forEach(function (x, i) { if (i === 0 || x.score !== arr[i - 1].score || x.finds !== arr[i - 1].finds) r = i + 1; x.rank = r; });
      return arr;
    }

    var G = {};
    G.seed = function () { return S.seed; };
    G.snapshot = function () { return JSON.stringify(S); };
    G.getLog = function () { return S.log.slice(); };
    G.verifyLog = function () {
      var prev = "genesis";
      for (var i = 0; i < S.log.length; i++) { var e = S.log[i]; var h = cyrb53(prev + "|" + e.n + "|" + e.type + "|" + JSON.stringify(e.data)); if (e.prev !== prev || e.h !== h) return { ok: false, at: i }; prev = e.h; }
      return { ok: true, entries: S.log.length };
    };
    G.extend = function (ms) { if (S.deadline && ms > 0) S.deadline += ms; };
    /* Jeu en réseau : l'administrateur (ou l'absence d'un joueur) fait expirer le chronomètre en cours. */
    G.expire = function () { if (S.deadline) S.deadline = now() - 1; };
    G.rearm = function () { if (S.state === "hints" && giver().human) setDeadline("hints"); else if (S.state === "guess" && hasHumanInvestigator()) setDeadline("guess"); };
    G.timersConfig = function () { return { hints: S.timers.hints, guess: S.timers.guess }; };
    /* Vue publique : jamais de secret avant révélation. */
    G.view = function () {
      var g = S.players[S.order[S.turn]] || null;
      return {
        mode: S.mode, diff: S.diff, level: S.level || "adulte", round: S.round, rounds: nRounds(), teams: teamRanking(), oral: !!S.oral, turn: S.turn, turns: S.order.length, state: S.state, phase: S.phase, maxPhases: S.phases, maxHints: S.maxHints,
        giverId: g ? g.id : null, hints: JSON.parse(JSON.stringify(S.hints)), hintCount: S.hintCount, deadline: S.deadline, now: now(),
        commit: S.commit, lastResult: S.lastResult, ranking: ranking(), threshold: NX.THRESHOLD,
        players: S.players.map(function (p) { return { id: p.id, cat: p.cat || null, team: p.team != null ? p.team : null, name: p.name, human: p.human, prof: p.prof || null, score: p.score, finds: p.finds, hasSecret: !!p.secret, locked: !!S.locked[p.id], joker: !!(S.joker && S.joker[p.id]) }; }),
        order: S.order.slice(), results: JSON.parse(JSON.stringify(S.results))
      };
    };
    /* Enveloppe privée : accessible uniquement pour un joueur humain. */
    G.myEnvelope = function (pid) {
      var p = playerById(pid); if (!p || !p.human) throw new Error("Enveloppe privée");
      return p.envelope.filter(function (w) { return p.used.indexOf(w) < 0; }).map(function (w) { return DISPLAY[w]; });
    };
    G.reroll = function (pid) {
      var p = playerById(pid); if (S.state !== "choose" || !p.human || p.secret) throw new Error("Impossible");
      if (p.rerolled === S.round) return { ok: false };
      var taken = {}; S.players.forEach(function (q) { q.envelope.concat(q.used).forEach(function (w) { taken[w] = 1; }); });
      var free = fraisDabord((S.pool || POOL).filter(function (w) { return !taken[w]; }), shuffle), neufs = [];
      p.envelope = p.envelope.map(function (w) { if (p.used.indexOf(w) < 0 && free.length) { w = free.shift(); neufs.push(w); } return w; });
      vusNoter(neufs);
      p.rerolled = S.round; log("enveloppe_changee", { joueur: p.name }); return { ok: true };
    };
    G.warm = function () { if (SEMMODE && S.secret) rawRow(S.secret, 1); };
    G.startRound = function () {
      if (S.state !== "init" && S.state !== "roundEnd") throw new Error("État invalide");
      S.round++; S.state = "choose";
      S.players.forEach(function (p) { p.secret = null; });
      S.players.forEach(function (p) { // les IA choisissent avec leur seule enveloppe
        if (p.human) return;
        var P = aiParams(p.prof, S.diff), avail = p.envelope.filter(function (w) { return p.used.indexOf(w) < 0; });
        var w = AI.chooseSecret(p.id, P, avail, rnd); p.secret = w; p.used.push(w);
      });
      S.order = shuffle(S.players.map(function (p) { return p.id; })); S.turn = 0;
      log("manche", { manche: S.round, ordre: S.order.map(function (i) { return S.players[i].name; }) });
      return G.view();
    };
    G.chooseSecret = function (pid, word) {
      var p = playerById(pid); if (S.state !== "choose") throw new Error("Pas de choix de mot maintenant");
      var k = norm(word), avail = p.envelope.filter(function (w) { return p.used.indexOf(w) < 0; });
      var perso = avail.indexOf(k) < 0;
      if (!p.human || (perso && !(VEC[k] && SEMMODE))) throw new Error("Mot absent de l'enveloppe");
      if (perso) { var dup = S.players.some(function (q) { return q.secret === k || q.used.indexOf(k) >= 0; }); if (dup) throw new Error("Ce mot a déjà été joué"); log("secret_perso", { joueur: p.name }); }
      p.secret = k; p.used.push(k); log("secret_choisi", { joueur: p.name });
      if (S.players.some(function (q) { return !q.secret; })) return G.view();
      return G.beginTurn();
    };
    G.beginTurn = function () {
      if (S.players.some(function (p) { return !p.secret; })) throw new Error("Secrets manquants");
      var g = giver(); S.phase = 1; S.hints = []; S.hintCount = 0; S.guesses = {}; S.locked = {}; S.secret = g.secret;
      S.nonce = Math.floor(rnd() * 1e9).toString(36); S.commit = cyrb53(S.secret + ":" + S.nonce);
      S.state = "hints"; S.lastResult = null; S.deadline = g.human ? (setDeadline("hints"), S.deadline) : null; S.joker = {}; S.jokerNews = [];
      S.players.forEach(function (p) { S.mem[p.id].wrong = []; });
      log("tour", { manche: S.round, tour: S.turn + 1, donneur: g.name, engagement: S.commit });
      return G.view();
    };
    function addHint(key, auto) {
      var s = scoreKeys(key, S.secret), reached = s >= NX.THRESHOLD;
      S.hints.push({ k: key, w: DISPLAY[key], s: s, phase: S.phase, auto: !!auto }); S.hintCount++;
      log("indice", { phase: S.phase, mot: key, score: s, auto: !!auto });
      return reached;
    }
    function usedKeys() { return S.hints.map(function (h) { return h.k; }); }
    function endHints() {
      S.state = "guess"; S.guesses = {}; S.locked = {};
      var g = giver();
      S.players.forEach(function (p) { // les IA répondent en privé avec la seule information publique
        if (p.id === g.id || p.human) return;
        var P = aiParams(p.prof, S.diff), hs = S.hints.map(function (h) { return { k: h.k, s: h.s }; });
        S.joker = S.joker || {}; S.jokerNews = S.jokerNews || [];
        if (!S.joker[p.id] && SEMMODE && p.score >= NX.JOKER_COST + (p.prof === "kael" ? 0 : 1)) {
          var best = hs.reduce(function (m, h) { return Math.max(m, h.s); }, 0), urge = (S.phase >= 2 ? 0.3 : 0.08) + (best < 80 ? 0.15 : 0) + (S.round >= 2 ? 0.1 : 0) + (p.prof === "kael" ? 0.2 : p.prof === "atlas" ? -0.1 : 0);
          if (rnd() < urge) payJoker(p);
        }
        if (S.joker[p.id]) hs.unshift({ k: S.joker[p.id].k, s: S.joker[p.id].s });
        var w = AI.guess(p.id, P, hs, S.mem[p.id].wrong, rnd);
        S.guesses[p.id] = w; S.locked[p.id] = true;
      });
      S.deadline = hasHumanInvestigator() ? (setDeadline("guess"), S.deadline) : null;
      log("phase_reponses", { phase: S.phase });
    }
    function jokerWord(exclude) {
      var row = SEMMODE ? rawRow(S.secret, 1) : null, used = usedKeys().concat(exclude || []), best = null, bs = -1, sec = S.secret, pre = sec.length >= 4 ? sec.slice(0, sec.length >= 6 ? -2 : -1) : null;
      for (var i = 0; i < VOCAB.length; i++) { var w = VOCAB[i]; if (w === sec || w.length < 3 || used.indexOf(w) >= 0) continue; var s = row ? row[i] : scoreKeys(w, sec); if (s <= bs || sameStem(w, sec) || (pre && w.indexOf(pre) === 0)) continue; bs = s; best = w; }
      return best ? { k: best, s: bs } : null;
    }
    function payJoker(p) {
      var j = jokerWord(Object.keys(S.joker).map(function (id) { return S.joker[id].k; })); if (!j) return null;
      p.score -= NX.JOKER_COST; S.joker[p.id] = j; S.jokerNews.push(p.id); log("joker", { joueur: p.name, cout: NX.JOKER_COST, phase: S.phase });
      return j;
    }
    /* Joker : 2 points contre un indice privé très proche du secret. Une seule fois par joueur et par donneur. */
    G.canJoker = function (pid) { var p = playerById(pid), g = giver(); S.joker = S.joker || {}; return !!(p && g && S.state === "guess" && pid !== g.id && !S.joker[pid] && !S.locked[pid] && p.score >= NX.JOKER_COST && SEMMODE && !(S.deadline && now() >= S.deadline)); };
    G.buyJoker = function (pid) {
      var p = playerById(pid); if (!p || !p.human || !G.canJoker(pid)) return { ok: false };
      var j = payJoker(p); if (!j) return { ok: false };
      return { ok: true, word: DISPLAY[j.k] || j.k, s: j.s, score: p.score };
    };
    G.myJoker = function (pid) { var j = S.joker && S.joker[pid]; return j ? { word: DISPLAY[j.k] || j.k, s: j.s } : null; };
    G.takeJokerNews = function () { var n = (S.jokerNews || []).slice(); S.jokerNews = []; return n; };
    function autoHint() {
      var best = null, bs = -1, used = usedKeys();
      var row = SEMMODE ? rawRow(S.secret, 1) : null;
      for (var i = 0; i < VOCAB.length; i++) { var w = VOCAB[i]; if (w === S.secret || used.indexOf(w) >= 0) continue; var s = row ? row[i] : scoreKeys(w, S.secret); if (s <= bs || sameStem(w, S.secret)) continue; bs = s; best = w; }
      addHint(best, true);
    }
    function hintOutcome(reached, forceAuto) {
      if (reached) { endHints(); return { reached: true, phaseEnded: true }; }
      if (S.hintCount >= S.maxHints || forceAuto) { autoHint(); endHints(); return { reached: false, phaseEnded: true, auto: true }; }
      return { reached: false, phaseEnded: false };
    }
    function hintsInPhase() { return S.hints.filter(function (h) { return h.phase === S.phase; }).length; }
    G.giveHint = function (pid, word) {
      var g = giver(); if (S.state !== "hints" || pid !== g.id || !g.human) throw new Error("Action interdite");
      if (S.deadline && now() > S.deadline) return G.timeout();
      if (hintsInPhase() >= S.maxHints) throw new Error("Nombre maximal d'indices atteint");
      var r = NX.resolve(word); if (!r.ok) return { ok: false, reason: r.reason, suggestion: r.suggestion };
      if (r.key === S.secret || sameStem(r.key, S.secret)) return { ok: false, reason: "secret" };
      if (usedKeys().indexOf(r.key) >= 0) return { ok: false, reason: "deja" };
      var reached = addHint(r.key, false), last = S.hints[S.hints.length - 1], o;
      if (reached) o = (endHints(), { reached: true, phaseEnded: true });
      else if (hintsInPhase() >= S.maxHints) { autoHint(); endHints(); o = { reached: false, phaseEnded: true, auto: true }; }
      else o = { reached: false, phaseEnded: false };
      return { ok: true, hint: last, reached: o.reached, phaseEnded: o.phaseEnded, auto: !!o.auto, view: G.view() };
    };
    G.aiHint = function () {
      var g = giver(); if (S.state !== "hints" || g.human) throw new Error("Action interdite");
      var P = aiParams(g.prof, S.diff), idx = hintsInPhase();
      var w = AI.hint(g.id, P, S.secret, usedKeys(), S.phase, idx, rnd);
      var reached = addHint(w, false), last = S.hints[S.hints.length - 1], o;
      if (reached) o = (endHints(), { reached: true, phaseEnded: true });
      else if (hintsInPhase() >= S.maxHints) { autoHint(); endHints(); o = { reached: false, phaseEnded: true, auto: true }; }
      else o = { reached: false, phaseEnded: false };
      return { ok: true, hint: last, reached: o.reached, phaseEnded: o.phaseEnded, auto: !!o.auto, view: G.view() };
    };
    /* Chronomètre : le moteur vérifie lui-même l'échéance. */
    G.timeout = function () {
      if (!S.deadline || now() < S.deadline) return { ok: false, reason: "pas_expire" };
      if (S.state === "hints") { log("chrono_expire", { etat: "indices" }); autoHint(); endHints(); return { ok: true, hint: S.hints[S.hints.length - 1], phaseEnded: true, auto: true, view: G.view() }; }
      if (S.state === "guess") { return G.reveal(true); }
      return { ok: false };
    };
    G.submitGuess = function (pid, word) {
      var p = playerById(pid), g = giver();
      if (S.state !== "guess" || !p.human || pid === g.id) throw new Error("Action interdite");
      if (S.deadline && now() > S.deadline) return { ok: false, reason: "expire" };
      if (S.locked[pid]) return { ok: false, reason: "verrouille" };
      var r = NX.resolve(word);
      if (!r.ok) { var k = norm(word); if (!k) return { ok: false, reason: "vide" }; r = { ok: true, key: k, word: word.trim() }; }
      /* Une réponse peut être n importe quel mot, même un indice déjà au tableau (elle sera simplement jugée juste ou fausse). */
      S.guesses[pid] = r.key; S.locked[pid] = true; log("reponse_verrouillee", { joueur: p.name });
      return { ok: true, word: r.word };
    };
    /* Table « à voix haute » : le donneur humain (qui connaît son mot) indique qui l'a trouvé à l'oral ou sur papier.
       Les enquêteurs humains désignés reçoivent le mot secret comme réponse ; les autres, aucune réponse. */
    G.oralMark = function (pid, foundIds) {
      var g = giver(); if (S.state !== "guess" || !S.oral || pid !== g.id || !g.human) throw new Error("Action interdite");
      var f = (foundIds || []).map(Number);
      S.players.forEach(function (p) { if (p.id === g.id || !p.human || S.locked[p.id]) return; if (f.indexOf(p.id) >= 0) S.guesses[p.id] = S.secret; S.locked[p.id] = true; });
      log("oral_designe", { donneur: g.name, trouve: f.filter(function (id) { return S.players[id] && S.players[id].human && id !== g.id; }).map(function (id) { return S.players[id].name; }) });
      return { ok: true };
    };
    G.canReveal = function () {
      if (S.state !== "guess") return false;
      var g = giver(); return S.players.every(function (p) { return p.id === g.id || S.locked[p.id]; }) || (S.deadline && now() >= S.deadline);
    };
    G.reveal = function (force) {
      if (S.state !== "guess") throw new Error("Pas de révélation maintenant");
      if (!G.canReveal() && !(force && S.deadline && now() >= S.deadline)) throw new Error("Réponses incomplètes");
      var g = giver(), mult = Math.min(S.round, NX.ROUNDS), winners = [], shown = {};
      S.players.forEach(function (p) {
        if (p.id === g.id) return; var w = S.guesses[p.id]; shown[p.id] = w ? (DISPLAY[w] || w) : null;
        if (w && w === S.secret) winners.push(p.id); else if (w) S.mem[p.id].wrong.push(w);
      });
      var gains = {}; S.players.forEach(function (p) { gains[p.id] = 0; });
      var adultPresent = S.players.some(function (p) { return p.human && p.cat === "adulte"; }), bonus = {};
      winners.forEach(function (id) { gains[id] += 1 * mult; S.players[id].finds++; var c = S.players[id].cat; if (adultPresent && (c === "enfant" || c === "ado")) { gains[id] += 1; bonus[id] = 1; } });
      var found = winners.length > 0, giverGain = 0;
      if (!found) giverGain = S.phase * mult; // cumul 1 + 2 + 3 : paliers 1, 2, 3 par phase sans découverte
      // équilibre du donneur (NEXUS) : +1 si son mot est trouvé dès la phase 1 par certains enquêteurs, mais pas par tous
      var nInv = S.players.length - 1, giverBonus = found && S.phase === 1 && winners.length < nInv ? 1 : 0;
      giverGain += giverBonus;
      gains[g.id] += giverGain;
      S.players.forEach(function (p) { p.score += gains[p.id]; });
      var res = { round: S.round, turn: S.turn + 1, phase: S.phase, giverId: g.id, found: found, winners: winners, guesses: shown, gains: gains, bonus: bonus, giverBonus: giverBonus, mult: mult, secret: null, ended: false, hints: JSON.parse(JSON.stringify(S.hints)) };
      log("revelation", giverBonus ? { phase: S.phase, reponses: shown, gagnants: winners, gains: gains, bonus: bonus, bonus_donneur: giverBonus } : { phase: S.phase, reponses: shown, gagnants: winners, gains: gains, bonus: bonus });
      if (found || S.phase >= S.phases) {
        res.ended = true; res.secret = DISPLAY[S.secret]; res.nonce = S.nonce;
        res.commitOk = cyrb53(S.secret + ":" + S.nonce) === S.commit;
        // Le donneur marque toujours les points déjà cumulés des phases précédentes : on les a ajoutés phase par phase.
        S.state = "turnEnd"; S.results.push({ round: S.round, turn: S.turn + 1, giver: g.id, secret: res.secret, foundPhase: found ? S.phase : null, winners: winners });
        log("fin_tour", { secret: S.secret, nonce: S.nonce, phase_trouvee: found ? S.phase : null });
      } else { S.phase++; S.state = "hints"; S.deadline = g.human ? (setDeadline("hints"), S.deadline) : null; }
      S.lastResult = res; S.guesses = {}; S.locked = {};
      return { ok: true, result: res, view: G.view() };
    };
    G.nextTurn = function () {
      if (S.state !== "turnEnd") throw new Error("Pas de fin de tour");
      S.turn++;
      if (S.turn >= S.order.length) {
        if (S.round >= nRounds()) { S.state = "end"; log("fin_partie", { classement: ranking() }); return G.view(); }
        S.state = "roundEnd"; log("fin_manche", { manche: S.round, classement: ranking() }); return G.view();
      }
      return G.beginTurn();
    };
    G.revealSecretToGiver = function (pid) { var g = giver(); return g && g.id === pid && g.human ? DISPLAY[S.secret] : null; };
    return G;
  };
})(typeof window !== "undefined" ? window : globalThis);
