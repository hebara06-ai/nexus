/* NEXUS — Générateur d'exercices de mathématiques (mode « 🧮 Calcul mental »). Ajout seulement : chargé avant app.js.
   Reprend les 20 modèles de NEXUS_Expansion_Maths_Francais (1 385 exercices NXMF_00001…01385 ; leurs identifiants sont gardés
   dans chaque modèle pour la traçabilité) et les élargit : types variés, niveaux 1 (Enfant) à 8 (Divin), erreurs typiques expliquées.
   Calculs exacts en entiers et fractions (jamais d'eval). Énoncé q en toutes lettres (lu par Denise avec des morceaux enregistrés),
   qChiffres pour l'affichage. Utilisation : NX_GEN.tirer(niveau, graine?, { theme, poids, eviter }) ; NX_GEN.verifier(ex, saisie). */
(function () {
  "use strict";
  var G = {};

  /* ---------- Hasard reproductible (mulberry32) ---------- */
  function rng(seed) {
    var s = (seed >>> 0) || 1;
    var f = function () { s = (s + 0x6D2B79F5) >>> 0; var t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    return {
      f: f,
      i: function (a, b) { return a + Math.floor(f() * (b - a + 1)); },        // entier entre a et b inclus
      p: function (t) { return t[Math.floor(f() * t.length)]; },              // un élément au hasard
      c: function (x) { return f() < x; },                                     // vrai avec la probabilité x
      m: function (t) { t = t.slice(); for (var i = t.length - 1; i > 0; i--) { var j = Math.floor(f() * (i + 1)), x = t[i]; t[i] = t[j]; t[j] = x; } return t; }
    };
  }

  /* ---------- Fractions exactes ---------- */
  function pg(a, b) { a = Math.abs(a); b = Math.abs(b); while (b) { var t = a % b; a = b; b = t; } return a || 1; }
  function Q(n, d) { if (d == null) d = 1; if (d === 0) throw new Error("division par zéro"); if (d < 0) { n = -n; d = -d; } var g = pg(n, d); return { n: n / g, d: d / g }; }
  function qa(x, y) { return Q(x.n * y.d + y.n * x.d, x.d * y.d); }
  function qs(x, y) { return Q(x.n * y.d - y.n * x.d, x.d * y.d); }
  function qm(x, y) { return Q(x.n * y.n, x.d * y.d); }
  function qd(x, y) { return Q(x.n * y.d, x.d * y.n); }
  function qeq(x, y) { return x.n === y.n && x.d === y.d; }
  function qv(x) { return x.n / x.d; }
  function I(n) { return Q(n, 1); }
  function nbDec(q) { var d = q.d, k = 0, a = 0, b = 0; while (d % 2 === 0) { d /= 2; a++; } while (d % 5 === 0) { d /= 5; b++; } return d === 1 ? Math.max(a, b) : -1; }

  /* ---------- Écriture des nombres ---------- */
  var NBSP = " ";
  function chif(n) { var s = String(Math.abs(n)); if (s.length > 4) s = s.replace(/\B(?=(\d{3})+(?!\d))/g, NBSP); return (n < 0 ? "−" : "") + s; }
  function decStr(q, k) { // écriture décimale avec virgule (k décimales imposées, sinon le minimum)
    var nd = nbDec(q); if (nd < 0) return null; if (k == null) k = nd; var neg = q.n < 0, p = Math.pow(10, k), v = Math.abs(q.n) * p / q.d;
    v = Math.round(v); var e = Math.floor(v / p), f = String(v % p); while (f.length < k) f = "0" + f;
    return (neg ? "−" : "") + chif(e) + (k ? "," + f : "");
  }
  function fmtQ(q, mode) {
    if (mode === "eur") return q.d === 1 ? chif(q.n) : decStr(q, 2);
    if (q.d === 1) return chif(q.n);
    if (mode === "frac") return (q.n < 0 ? "−" : "") + Math.abs(q.n) + "/" + q.d;
    var nd = nbDec(q); if (nd >= 0 && nd <= 4) return decStr(q);
    return (q.n < 0 ? "−" : "") + Math.abs(q.n) + "/" + q.d;
  }
  /* Nombres en toutes lettres (orthographe traditionnelle, traits d'union) */
  var U = ["zéro", "un", "deux", "trois", "quatre", "cinq", "six", "sept", "huit", "neuf", "dix", "onze", "douze", "treize", "quatorze", "quinze", "seize"];
  var DZ = { 2: "vingt", 3: "trente", 4: "quarante", 5: "cinquante", 6: "soixante" };
  function l99(n) {
    if (n < 17) return U[n]; if (n < 20) return "dix-" + U[n - 10];
    var d = Math.floor(n / 10), u = n % 10;
    if (d === 7) return n === 71 ? "soixante et onze" : "soixante-" + l99(n - 60);
    if (d === 8) return u === 0 ? "quatre-vingts" : "quatre-vingt-" + U[u];
    if (d === 9) return "quatre-vingt-" + l99(n - 80);
    return u === 0 ? DZ[d] : u === 1 ? DZ[d] + " et un" : DZ[d] + "-" + U[u];
  }
  function l999(n) { var c = Math.floor(n / 100), r = n % 100; if (!c) return l99(r); var s = c === 1 ? "cent" : U[c] + " cent"; if (!r) return c > 1 ? s + "s" : s; return s + " " + l99(r); }
  function inv(s) { return s.replace(/(cent|vingt)s$/, "$1"); }        // « deux cents » devient « deux cent » devant « mille »
  function fem(s) { return s.replace(/(^|[ -])un$/, "$1une"); }        // « vingt et un » devient « vingt et une » devant un nom féminin
  function lettresP(n, f) { // morceaux de voix d'un entier (|n| < un million)
    n = Math.round(n); if (Math.abs(n) >= 1e6) throw new Error("nombre trop grand : " + n);
    var out = []; if (n < 0) { out.push("moins"); n = -n; }
    if (n >= 1000) { var m = Math.floor(n / 1000), r = n % 1000; if (m > 1) out.push(inv(l999(m))); out.push("mille"); if (r) out.push(f ? fem(l999(r)) : l999(r)); }
    else out.push(f ? fem(l999(n)) : l999(n));
    return out;
  }
  function lettres(n, f) { return lettresP(n, f).join(" "); }
  function ordinal(d) { // « tiers », « quart », sinon « cinquième », « douzième »…
    if (d === 2) return "demi"; if (d === 3) return "tiers"; if (d === 4) return "quart";
    var s = lettres(d);
    if (/cents$|vingts$/.test(s)) s = s.slice(0, -1);
    if (/un$/.test(s)) return s + "ième"; if (/cinq$/.test(s)) return s + "uième"; if (/neuf$/.test(s)) return s.slice(0, -1) + "vième";
    if (/e$/.test(s)) return s.slice(0, -1) + "ième"; return s + "ième";
  }
  function ordPl(d, n) { var o = ordinal(d); return Math.abs(n) >= 2 && d !== 3 ? o + "s" : o; }
  function hm(m) { var h = Math.floor(m / 60), x = m % 60; return h + " h " + (x < 10 ? "0" : "") + x; }
  function duree(m) { var h = Math.floor(m / 60), x = m % 60; return h ? h + " h" + (x ? " " + (x < 10 ? "0" : "") + x + " min" : "") : x + " min"; }

  /* ---------- Phrase : morceaux de voix (lettres) + texte affiché (chiffres) ---------- */
  function Ph() { this.v = []; this.c = []; }
  Ph.prototype.t = function (s, c) { this.v.push(s); this.c.push(c == null ? s : c); return this; };
  Ph.prototype.n = function (x, f, c) { var p = lettresP(x, f); for (var i = 0; i < p.length; i++) this.v.push(p[i]); this.c.push(c == null ? chif(x) : c); return this; };
  Ph.prototype.dec = function (q, k) { // nombre décimal (q fraction à dénominateur 10^k)
    var nd = k == null ? nbDec(q) : k, neg = q.n < 0, p = Math.pow(10, nd), v = Math.round(Math.abs(q.n) * p / q.d), e = Math.floor(v / p), f = v % p;
    if (neg) this.v.push("moins"); lettresP(e).forEach(function (w) { this.v.push(w); }, this);
    if (nd > 0 && f) { this.v.push("virgule"); var fs = String(f); while (fs.length < nd) { fs = "0" + fs; } for (var i = 0; i < fs.length - 1 && fs[i] === "0"; i++) this.v.push("zéro"); lettresP(f).forEach(function (w) { this.v.push(w); }, this); }
    this.c.push(decStr(q, f ? null : 0)); return this;
  };
  Ph.prototype.eur = function (ct) { // montant en centimes
    var e = Math.floor(ct / 100), c = ct % 100;
    if (!e) { this.n(c).v.push(c >= 2 ? "centimes" : "centime"); this.c[this.c.length - 1] = "0," + (c < 10 ? "0" : "") + c + NBSP + "€"; return this; }
    this.n(e); this.v.push(e >= 2 ? "euros" : "euro");
    if (c) { if (c < 10) { this.v.push("et"); lettresP(c).forEach(function (w) { this.v.push(w); }, this); this.v.push(c >= 2 ? "centimes" : "centime"); } else lettresP(c).forEach(function (w) { this.v.push(w); }, this); }
    this.c[this.c.length - 1] = (c ? decStr(Q(ct, 100), 2) : chif(e)) + NBSP + "€"; return this;
  };
  Ph.prototype.fr = function (n, d) { this.n(n, false, n + "/" + d); this.v.push(ordPl(d, n)); return this; };
  Ph.prototype.heure = function (m) { var h = Math.floor(m / 60), x = m % 60; this.n(h, true, hm(m)); this.v.push(h >= 2 ? "heures" : "heure"); if (x) lettresP(x).forEach(function (w) { this.v.push(w); }, this); return this; };
  Ph.prototype.duree = function (m) {
    var h = Math.floor(m / 60), x = m % 60, c = duree(m);
    if (h) { this.n(h, true, c); this.v.push(h >= 2 ? "heures" : "heure"); if (x) { this.v.push("et"); lettresP(x, true).forEach(function (w) { this.v.push(w); }, this); this.v.push(x >= 2 ? "minutes" : "minute"); } }
    else { this.n(x, true, c); this.v.push(x >= 2 ? "minutes" : "minute"); }
    return this;
  };
  /* Nombre + nom accordé : « une bille », « deux billes », « vingt et une billes » */
  Ph.prototype.nb = function (x, o) { this.n(x, o[2]); this.v.push(Math.abs(x) >= 2 ? o[1] : o[0]); this.c[this.c.length - 1] += " " + (Math.abs(x) >= 2 ? o[1] : o[0]); return this; };
  function joindre(t) { return t.join(" ").replace(/ ([,.])/g, "$1").replace(/\( /g, "(").replace(/ \)/g, ")").replace(/ \/ /g, "/").replace(/ ([²³])/g, "$1").replace(/ \^ /g, "^").replace(/√ /g, "√").replace(/(\d) x\b/g, "$1x").replace(/\s+/g, " ").trim(); }
  function pl(n, s, p) { return Math.abs(n) >= 2 ? p : s; }

  /* ---------- Contextes ---------- */
  var PRENOMS = [["Lina", 1], ["Léo", 0], ["Emma", 1], ["Hugo", 0], ["Inès", 1], ["Adam", 0], ["Jade", 1], ["Yanis", 0], ["Chloé", 1], ["Karim", 0], ["Sarah", 1], ["Nathan", 0], ["Amina", 1], ["Louis", 0], ["Zoé", 1], ["Rayan", 0], ["Nadia", 1], ["Mehdi", 0], ["Léa", 1], ["Théo", 0]];
  function qui(R, sauf) { var p; do { p = R.p(PRENOMS); } while (sauf && p[0] === sauf.nom); return { nom: p[0], f: p[1], il: p[1] ? "elle" : "il", Il: p[1] ? "Elle" : "Il" }; }
  var OBJETS = [["bille", "billes", 1], ["bonbon", "bonbons", 0], ["biscuit", "biscuits", 0], ["image", "images", 1], ["carte", "cartes", 1], ["crayon", "crayons", 0], ["perle", "perles", 1], ["timbre", "timbres", 0], ["coquillage", "coquillages", 0], ["fraise", "fraises", 1], ["livre", "livres", 0], ["autocollant", "autocollants", 0], ["châtaigne", "châtaignes", 1], ["gâteau", "gâteaux", 0]];
  var NOMS = OBJETS.concat([["enfant", "enfants", 0], ["boîte", "boîtes", 1], ["boule", "boules", 1], ["élève", "élèves", 0], ["euro", "euros", 0], ["centime", "centimes", 0], ["heure", "heures", 1], ["minute", "minutes", 1], ["seconde", "secondes", 1], ["degré", "degrés", 0], ["centimètre", "centimètres", 0], ["mètre", "mètres", 0], ["kilomètre", "kilomètres", 0], ["personne", "personnes", 1], ["gramme", "grammes", 0], ["kilo", "kilos", 0], ["litre", "litres", 0], ["page", "pages", 1], ["jour", "jours", 0]]);

  /* ---------- Aides pédagogiques ---------- */
  var RANGS = ["unités", "dizaines", "centaines", "unités de mille", "dizaines de mille", "centaines de mille"];
  function chiffres(n) { return String(Math.abs(n)).split("").reverse().map(Number); }
  function sansRetenue(a, b) { var x = chiffres(a), y = chiffres(b), r = 0, p = 1; for (var i = 0; i < Math.max(x.length, y.length); i++) { r += ((x[i] || 0) + (y[i] || 0)) % 10 * p; p *= 10; } return r; }
  function ecartsChiffres(a, b) { var x = chiffres(a), y = chiffres(b), r = 0, p = 1; for (var i = 0; i < x.length; i++) { r += Math.abs((x[i] || 0) - (y[i] || 0)) * p; p *= 10; } return r; }
  function colAdd(a, b) {
    var x = chiffres(a), y = chiffres(b), r = 0, s = [];
    for (var i = 0; i < Math.max(x.length, y.length); i++) { var t = (x[i] || 0) + (y[i] || 0) + r; s.push(RANGS[i] + " : " + (x[i] || 0) + " + " + (y[i] || 0) + (r ? " + 1 (retenue)" : "") + " = " + t + (t >= 10 ? ", on écrit " + (t % 10) + " et on retient 1" : "")); r = t >= 10 ? 1 : 0; }
    if (r) s.push("on écrit la dernière retenue 1 devant");
    return "On pose l'addition en colonnes, chiffres bien alignés, et on commence par la droite. " + s.join(" ; ") + ". Résultat : " + chif(a + b) + ".";
  }
  function colSub(a, b) {
    var x = chiffres(a), y = chiffres(b), r = 0, s = [];
    for (var i = 0; i < x.length; i++) { var h = x[i], bas = (y[i] || 0) + r; if (h < bas) { s.push(RANGS[i] + " : " + h + " est trop petit, on emprunte une dizaine : " + (h + 10) + " − " + bas + " = " + (h + 10 - bas)); r = 1; } else { s.push(RANGS[i] + " : " + h + " − " + bas + " = " + (h - bas)); r = 0; } }
    return "On pose la soustraction en colonnes, le plus grand nombre en haut, et on commence par les unités. " + s.join(" ; ") + ". Résultat : " + chif(a - b) + ".";
  }
  function encadre(v) { // troisième indice : un encadrement de la réponse
    if (v.d !== 1) { var x = qv(v), e = Math.floor(x); return "La réponse est comprise entre " + chif(e) + " et " + chif(e + 1) + "."; }
    var n = v.n, a = Math.abs(n); if (a < 10) return n < 0 ? "La réponse est un nombre négatif, plus grand que −10." : "La réponse est un nombre plus petit que 10.";
    var st = Math.pow(10, Math.max(1, String(a).length - 2)), lo = Math.floor(a / st) * st;
    return n < 0 ? "La réponse est négative, comprise entre " + chif(-(lo + st)) + " et " + chif(-lo) + "." : "La réponse est comprise entre " + chif(lo) + " et " + chif(lo + st) + ".";
  }
  function encHeure(m) { var h = Math.floor(m / 60); return "L'heure d'arrivée est entre " + h + " h et " + (h + 1) + " h."; }

  /* ---------- Modèles (les 20 du fichier d'origine + ajouts) ---------- */
  function idsDe(s) { var out = []; s.split(" ").forEach(function (r) { if (!r) return; var m = r.match(/^(\d+)\+(\d+)x(\d+)$/); if (m) { for (var i = 0; i < +m[3]; i++) out.push(+m[1] + i * +m[2]); } else out.push(+r); }); return out.map(function (n) { return "NXMF_" + ("0000" + n).slice(-5); }); }
  var MODELES = [
    { id: "addition", nom: "Addition", theme: "addition", origine: "# + # = ?", ids: "1+3x15 47+3x13 87 91+3x12 128+4x3 139+3x10 170+4x4 185+3x9 213+4x5 232+3x8 257+4x6 280+3x7 302+4x7 329+3x6 348+4x8 379+3x5 395+4x9 430+3x4 443+4x10 482+3x3 492+4x11 535 538+4x12" },
    { id: "soustraction", nom: "Soustraction", theme: "soustraction", origine: "# − # = ?", ids: "2 41 44 81 84 88 122 125+4x3 164 167+4x4 207 210+4x5 251 254+4x6 296 299+4x7 342 345+4x8 389 392+4x9 437 440+4x10 486 489+4x11 536 539+4x12" },
    { id: "multiplication", nom: "Multiplication", theme: "multiplication", origine: "# × # = ?", ids: "3 5+3x12 42+3x13 82 85 89+3x11 123 126+4x3 137+3x9 165 168+4x4 183+3x8 208 211+4x5 230+3x7 252 255+4x6 278+3x6 297 300+4x7 327+3x5 343 346+4x8 377+3x4 390 393+4x9 428+3x3 438 441+4x10 480 483 487 490+4x11 533 537 540+4x12" },
    { id: "division", nom: "Division exacte", theme: "division", origine: "# ÷ # = ?", ids: "6+3x12 46+3x12 86 90+3x11 127+4x3 138+3x9 169+4x4 184+3x8 212+4x5 231+3x7 256+4x6 279+3x6 301+4x7 328+3x5 347+4x8 378+3x4 394+4x9 429+3x3 442+4x10 481 484 491+4x11 534 541+4x12" },
    { id: "calcul_mental", nom: "Calcul mental", theme: "calcul_mental", origine: "# × # = ?", ids: "586+16x50" },
    { id: "priorites", nom: "Priorités", theme: "priorites", origine: "# + # × # = ?", ids: "587+16x50" },
    { id: "fractions", nom: "Fractions", theme: "fractions", origine: "Simplifie #/#.", ids: "588+16x50" },
    { id: "pourcentages", nom: "Pourcentages", theme: "pourcentages", origine: "Combien vaut # % de # ?", ids: "589+16x50" },
    { id: "equations", nom: "Équations", theme: "equations", origine: "Résous #x + # = #.", ids: "590+16x50" },
    { id: "geometrie", nom: "Géométrie", theme: "geometrie", origine: "Un rectangle mesure # cm sur # cm. Quelle est son aire ?", ids: "591+16x50" },
    { id: "probleme_billes", nom: "Problèmes enfants (billes)", theme: "problemes", origine: "Lina a # billes et reçoit # billes. Combien en a-t-elle ?", ids: "592+16x50" },
    { id: "probleme_partage", nom: "Problèmes enfants (partage)", theme: "problemes", origine: "On partage # biscuits entre # enfants. Combien chacun reçoit-il ?", ids: "593+16x50" },
    { id: "probleme_remise", nom: "Problèmes adultes (remise)", theme: "problemes", origine: "Un article coûte # euros. Après une remise de # %, quel est son prix ?", ids: "594+16x50" },
    { id: "probleme_vitesse", nom: "Problèmes adultes (vitesse)", theme: "problemes", origine: "Une voiture roule à # km/h pendant # minutes à vitesse constante. Quelle distance parcourt-elle ?", ids: "595+16x50" },
    { id: "proportionnalite", nom: "Proportionnalité", theme: "proportionnalite", origine: "# kg de pommes coûtent # euros. Combien coûtent # kg au même prix unitaire ?", ids: "596+16x50" },
    { id: "probabilites", nom: "Probabilités", theme: "probabilites", origine: "Un sac contient # boules rouges et # bleues. Quelle est la probabilité de tirer une rouge au hasard ?", ids: "597+16x50" },
    { id: "statistiques", nom: "Statistiques", theme: "statistiques", origine: "Quelle est la moyenne de #, # et # ?", ids: "598+16x50" },
    { id: "conversions", nom: "Conversions", theme: "conversions", origine: "Convertis # mètres en centimètres.", ids: "599+16x50" },
    { id: "suites", nom: "Suites", theme: "suites", origine: "Complète la suite arithmétique : #, #, #, #, …", ids: "600+16x50" },
    { id: "puissances", nom: "Puissances", theme: "puissances", origine: "Calcule #².", ids: "601+16x50" },
    { id: "vie_quotidienne", nom: "Vie quotidienne (monnaie, courses, recettes, horaires)", theme: "problemes", origine: "ajout", ids: "" },
    { id: "decimaux", nom: "Nombres décimaux", theme: "decimaux", origine: "ajout", ids: "" },
    { id: "negatifs", nom: "Nombres négatifs", theme: "negatifs", origine: "ajout", ids: "" }
  ];
  MODELES.forEach(function (m) { m.ids = idsDe(m.ids); m.types = []; });
  var THEMES = [["addition", "Addition"], ["soustraction", "Soustraction"], ["multiplication", "Multiplication"], ["division", "Division"], ["calcul_mental", "Calcul mental"], ["priorites", "Priorités"], ["fractions", "Fractions"], ["decimaux", "Décimaux"], ["negatifs", "Négatifs"], ["pourcentages", "Pourcentages"], ["proportionnalite", "Proportionnalité"], ["equations", "Équations"], ["geometrie", "Géométrie"], ["conversions", "Conversions"], ["suites", "Suites"], ["puissances", "Puissances"], ["statistiques", "Statistiques"], ["probabilites", "Probabilités"], ["problemes", "Problèmes"]].map(function (t) { return { id: t[0], nom: t[1] }; });
  var TYPES = {}, ORDRE = [];
  function def(id, mod, min, max, nom, gen) { var m = MODELES.filter(function (x) { return x.id === mod; })[0]; TYPES[id] = { id: id, modele: mod, theme: m.theme, min: min, max: max, nom: nom, gen: gen }; ORDRE.push(id); m.types.push(id); }

  /* ======================= ADDITION ======================= */
  function exAdd(a, b, ph, extra) {
    var s = a + b, dis = [[I(Math.abs(a - b)), "Tu as soustrait au lieu d'additionner : le mot « plus » veut dire qu'on ajoute."]];
    if (sansRetenue(a, b) !== s) dis.push([I(sansRetenue(a, b)), "Tu as oublié la retenue : quand une colonne dépasse neuf, on écrit les unités et on retient une dizaine dans la colonne suivante."]);
    dis.push([I(s + 10), "Tu as ajouté une dizaine de trop : vérifie tes retenues."], [I(s + 1), "Tu as compté un de trop."], [I(s - 1), "Il en manque un : recompte en partant du plus grand nombre."], [I(s - 10), "Il manque une dizaine : n'oublie pas la retenue."]);
    return Object.assign({ ph: ph, rep: I(s), dis: dis, d: { a: a, b: b },
      ind: [a < 10 && b < 10 ? "Pars du plus grand nombre, " + Math.max(a, b) + ", et avance de " + Math.min(a, b) + "." : "Pose l'addition en colonnes : les unités sous les unités, les dizaines sous les dizaines.",
        a < 10 && b < 10 && s > 10 ? "Passe par dix : " + Math.max(a, b) + " + " + (10 - Math.max(a, b)) + " = 10, puis ajoute ce qui reste, " + (Math.min(a, b) - (10 - Math.max(a, b))) + "." : "Commence par les unités : " + (a % 10) + " + " + (b % 10) + " = " + (a % 10 + b % 10) + (a % 10 + b % 10 >= 10 ? " ; on écrit " + ((a + b) % 10) + " et on retient 1." : "."),
        encadre(I(s))],
      met: a < 10 && b < 10 ? "On part de " + Math.max(a, b) + " et on avance de " + Math.min(a, b) + " : on arrive à " + s + ". Donc " + a + " + " + b + " = " + s + "." : colAdd(a, b) }, extra || {});
  }
  function phOp(a, mot, sym, b) { return new Ph().t("Combien font", "").n(a).t(mot, sym).n(b).t("?", "= ?"); }
  def("add_petits", "addition", 1, 2, "Additions simples", function (R, n) {
    var a, b; if (n === 1) { a = R.i(0, 10); b = R.i(1, 10); } else { a = R.i(11, 60); b = R.i(2, 9); }
    return exAdd(a, b, phOp(a, "plus", "+", b));
  });
  def("add_retenue", "addition", 2, 4, "Additions avec retenue", function (R, n) {
    var a, b, k = 0; do { if (n === 2) { a = R.i(15, 89); b = R.i(15, 89); } else if (n === 3) { a = R.i(120, 899); b = R.i(105, 899); } else { a = R.i(1200, 8999); b = R.i(150, 8999); } k++; } while (sansRetenue(a, b) === a + b && k < 50);
    return exAdd(a, b, phOp(a, "plus", "+", b));
  });
  def("add_grands", "addition", 5, 8, "Additions de grands nombres", function (R, n) {
    var a, b; do { a = n <= 6 ? R.i(10000, 89999) : R.i(100000, 499999); b = n <= 5 ? R.i(1000, 49999) : R.i(10000, 399999); } while (sansRetenue(a, b) === a + b);
    return exAdd(a, b, new Ph().t("Calcule").n(a).t("plus", "+").n(b).t(".", "= ?"));
  });
  def("add_trois", "addition", 3, 6, "Additions de trois nombres", function (R, n) {
    var m = n <= 4 ? 99 : 999, a = R.i(11, m), b = R.i(11, m), c = R.i(11, m), s = a + b + c;
    var e = exAdd(a + b, c, new Ph().t("Combien font").n(a).t("plus", "+").n(b).t("plus", "+").n(c).t("?", "= ?"));
    e.rep = I(s); e.d = { a: a, b: b, c: c };
    e.dis = [[I(a + b), "Tu as oublié le troisième nombre : il faut ajouter les trois."], [I(sansRetenue(sansRetenue(a, b), c)), "Tu as oublié les retenues."], [I(s + 10), "Une dizaine de trop : vérifie tes retenues."], [I(s - 10), "Il manque une dizaine : une retenue a été oubliée."]];
    e.ind = ["Additionne d'abord deux nombres, puis ajoute le troisième.", "Commence par " + a + " + " + b + " = " + (a + b) + ".", encadre(I(s))];
    e.met = "On additionne deux nombres, puis le troisième : " + a + " + " + b + " = " + (a + b) + ", puis " + (a + b) + " + " + c + " = " + s + ". Astuce : on peut regrouper les nombres qui font des dizaines rondes.";
    return e;
  });

  /* ======================= SOUSTRACTION ======================= */
  function exSub(a, b, ph) {
    var d = a - b, dis = [[I(a + b), "Tu as additionné au lieu de soustraire : « moins » veut dire qu'on enlève."]];
    if (ecartsChiffres(a, b) !== d) dis.push([I(ecartsChiffres(a, b)), "Dans une colonne, tu as fait « le plus grand chiffre moins le plus petit » : quand le chiffre du haut est trop petit, il faut emprunter une dizaine."]);
    dis.push([I(d + 10), "Tu as oublié de rendre la dizaine empruntée (la retenue)."], [I(d + 1), "Un de trop : recompte."], [I(d - 1), "Il en manque un : recompte."], [I(d - 10), "Une dizaine de moins que la bonne réponse : vérifie la retenue."]);
    return { ph: ph, rep: I(d), dis: dis, d: { a: a, b: b },
      ind: [a <= 20 ? "Pars de " + b + " et compte jusqu'à " + a + " : l'écart est la réponse." : "Pose la soustraction en colonnes, le plus grand nombre en haut.", a <= 20 ? "Tu peux aussi reculer de " + b + " en partant de " + a + "." : "Commence par les unités : " + (a % 10) + " − " + (b % 10) + (a % 10 < b % 10 ? " : c'est impossible, emprunte une dizaine (" + (a % 10 + 10) + " − " + (b % 10) + ")." : " = " + (a % 10 - b % 10) + "."), encadre(I(d))],
      met: a <= 20 ? "On part de " + a + " et on recule de " + b + " : on arrive à " + d + ". Vérification : " + d + " + " + b + " = " + a + "." : colSub(a, b) + " Vérification : " + chif(d) + " + " + chif(b) + " = " + chif(a) + "." };
  }
  def("sous_petits", "soustraction", 1, 2, "Soustractions simples", function (R, n) {
    var a, b; if (n === 1) { a = R.i(4, 20); b = R.i(1, a - 1); } else { a = R.i(25, 99); b = R.i(3, 9); }
    return exSub(a, b, phOp(a, "moins", "−", b));
  });
  def("sous_retenue", "soustraction", 2, 4, "Soustractions avec retenue", function (R, n) {
    var a, b; do { if (n === 2) { a = R.i(31, 99); b = R.i(12, a - 5); } else if (n === 3) { a = R.i(300, 999); b = R.i(105, a - 20); } else { a = R.i(2000, 9999); b = R.i(500, a - 100); } } while (ecartsChiffres(a, b) === a - b);
    return exSub(a, b, phOp(a, "moins", "−", b));
  });
  def("sous_grands", "soustraction", 5, 8, "Soustractions de grands nombres", function (R, n) {
    var a, b; do { a = n <= 6 ? R.i(20000, 99999) : R.i(200000, 999999); b = R.i(Math.floor(a / 10), a - 1000); } while (ecartsChiffres(a, b) === a - b);
    return exSub(a, b, new Ph().t("Calcule").n(a).t("moins", "−").n(b).t(".", "= ?"));
  });
  def("sous_trou", "soustraction", 2, 5, "Nombre manquant", function (R, n) {
    var a = n <= 2 ? R.i(12, 60) : n <= 4 ? R.i(120, 700) : R.i(1200, 7000), b = a + (n <= 2 ? R.i(8, 39) : n <= 4 ? R.i(45, 290) : R.i(450, 2900)), d = b - a;
    return { ph: new Ph().t("Combien faut-il ajouter à", "Combien faut-il ajouter à").n(a).t("pour obtenir").n(b).t("?"), rep: I(d), d: { a: a, b: b },
      dis: [[I(a + b), "Tu as additionné les deux nombres : on cherche l'écart entre eux."], [I(d + 10), "Une dizaine de trop : vérifie ta soustraction."], [I(d - 10), "Une dizaine de moins : vérifie la retenue."], [I(ecartsChiffres(b, a)), "Dans une colonne, tu as soustrait le plus petit chiffre du plus grand sans emprunter."]],
      ind: ["On cherche ce qui manque : " + chif(a) + " + ? = " + chif(b) + ".", "Calcule la soustraction " + chif(b) + " − " + chif(a) + ".", encadre(I(d))],
      met: "Le nombre manquant est l'écart entre les deux : " + chif(b) + " − " + chif(a) + " = " + chif(d) + ". Vérification : " + chif(a) + " + " + chif(d) + " = " + chif(b) + "." };
  });

  /* ======================= MULTIPLICATION ======================= */
  function exMul(a, b, ph) {
    var p = a * b, dis = [[I(a + b), "Tu as additionné au lieu de multiplier : « fois » veut dire qu'on répète."], [I(a * (b + 1)), "C'est " + a + " × " + (b + 1) + " : une fois de trop."], [I(a * (b - 1)), "C'est " + a + " × " + (b - 1) + " : une fois de moins."], [I((a + 1) * b), "C'est " + (a + 1) + " × " + b + " : tu as glissé dans la table voisine."]];
    return { ph: ph, rep: I(p), dis: dis, d: { a: a, b: b },
      ind: [b <= 5 ? a + " × " + b + ", c'est " + b + " fois " + a + " : additionne " + a + " plusieurs fois." : "Récite la table de " + a + " jusqu'à " + b + ".", a + " × " + (b - 1) + " = " + a * (b - 1) + " ; ajoute encore " + a + ".", encadre(I(p))],
      met: b <= 5 ? a + " × " + b + " = " + Array(b + 1).join(a + " + ").slice(0, -3) + " = " + p + "." : "Dans la table de " + a + " : " + a + " × " + b + " = " + p + ". Astuce : " + a + " × " + b + " = " + a + " × " + (b - 1) + " + " + a + " = " + a * (b - 1) + " + " + a + " = " + p + "." };
  }
  def("mult_tables", "multiplication", 1, 3, "Tables de multiplication", function (R, n) {
    var a, b; if (n === 1) { a = R.p([2, 5, 10]); b = R.i(2, 10); } else if (n === 2) { a = R.i(2, 9); b = R.i(2, 9); } else { a = R.i(3, 12); b = R.i(6, 12); }
    if (R.c(0.5)) { var t = a; a = b; b = t; }
    if (b < 2) { var t2 = a; a = b; b = t2; }
    return exMul(a, b, phOp(a, "fois", "×", b));
  });
  function sansRetenueMul(a, b) { var x = chiffres(a), r = 0, p = 1; for (var i = 0; i < x.length; i++) { r += (x[i] * b) % 10 * p; p *= 10; } return r; }
  def("mult_posee", "multiplication", 3, 5, "Multiplications par un chiffre", function (R, n) {
    var a, b; do { a = n === 3 ? R.i(12, 99) : n === 4 ? R.i(102, 999) : R.i(1003, 9999); b = R.i(3, 9); } while (sansRetenueMul(a, b) === a * b);
    var p = a * b, c = chiffres(a), parts = c.map(function (x, i) { return x * Math.pow(10, i); }).filter(Boolean).reverse();
    return { ph: phOp(a, "fois", "×", b), rep: I(p), d: { a: a, b: b },
      dis: [[I(sansRetenueMul(a, b)), "Tu as oublié les retenues : dans chaque colonne, on écrit les unités et on retient les dizaines."], [I(a + b), "Tu as additionné au lieu de multiplier."], [I(p + 10 * b), "Une retenue en trop : vérifie chaque colonne."], [I(p - 10), "Il manque une dizaine : une retenue oubliée."]],
      ind: ["Décompose " + chif(a) + " : " + parts.map(chif).join(" + ") + ".", "Multiplie chaque morceau par " + b + " : " + parts.map(function (x) { return chif(x) + " × " + b + " = " + chif(x * b); }).join(" ; ") + ".", encadre(I(p))],
      met: "On décompose : " + chif(a) + " × " + b + " = " + parts.map(function (x) { return chif(x) + " × " + b; }).join(" + ") + " = " + parts.map(function (x) { return chif(x * b); }).join(" + ") + " = " + chif(p) + "." };
  });
  def("mult_deux", "multiplication", 5, 8, "Multiplications à deux chiffres", function (R, n) {
    var a = n <= 6 ? R.i(12, 99) : R.i(102, 999), b = R.i(12, n <= 7 ? 99 : 999); if (a * b >= 1e6) b = R.i(12, 99); if (b % 10 === 0) b++;
    var p = a * b, bu = b % 10, bd = b - bu;
    return { ph: phOp(a, "fois", "×", b), rep: I(p), d: { a: a, b: b },
      dis: [[I(a * bu + a * (bd / 10)), "Tu as oublié de décaler la deuxième ligne : multiplier par " + bd + ", c'est multiplier par " + bd / 10 + " puis par dix (on ajoute un zéro)."], [I(a * bu), "Tu n'as multiplié que par les unités de " + b + "."], [I(p + 100), "Une centaine de trop : vérifie l'addition finale."], [I(a * bd), "Tu as oublié la ligne des unités."]],
      ind: ["Décompose " + b + " en " + bd + " + " + bu + ".", "Calcule " + chif(a) + " × " + bd + " = " + chif(a * bd) + " et " + chif(a) + " × " + bu + " = " + chif(a * bu) + ".", "Additionne les deux résultats."],
      met: chif(a) + " × " + b + " = " + chif(a) + " × " + bd + " + " + chif(a) + " × " + bu + " = " + chif(a * bd) + " + " + chif(a * bu) + " = " + chif(p) + "." };
  });

  /* ======================= DIVISION ======================= */
  def("div_tables", "division", 2, 4, "Divisions des tables", function (R, n) {
    var b = n === 2 ? R.i(2, 9) : R.i(3, 12), q = n === 2 ? R.i(2, 9) : R.i(4, 12), a = b * q;
    return { ph: phOp(a, "divisé par", "÷", b), rep: I(q), d: { a: a, b: b },
      dis: [[I(q + 1), "C'est trop : " + (q + 1) + " × " + b + " = " + (q + 1) * b + ", pas " + a + "."], [I(q - 1), "C'est trop peu : " + (q - 1) + " × " + b + " = " + (q - 1) * b + ", pas " + a + "."], [I(a - b), "Tu as soustrait au lieu de diviser."], [I(a * b), "Tu as multiplié au lieu de diviser."]],
      ind: ["Diviser, c'est chercher combien de fois " + b + " entre dans " + a + ".", "Cherche dans la table de " + b + " : " + b + " × ? = " + a + ".", encadre(I(q))],
      met: a + " ÷ " + b + " = " + q + " car " + q + " × " + b + " = " + a + ". La division est l'inverse de la multiplication." };
  });
  def("div_reste", "division", 3, 5, "Division avec reste", function (R, n) {
    var b = R.i(3, n >= 5 ? 12 : 9), q = R.i(3, n >= 4 ? 25 : 12), r = R.i(1, b - 1), a = b * q + r;
    return { ph: new Ph().t("Quel est le reste de la division de").n(a).t("par").n(b).t("?"), rep: I(r), d: { a: a, b: b },
      dis: [[I(q), "C'est le quotient (le nombre de fois), pas le reste."], [I(b - r), "Tu as calculé ce qui manque pour aller jusqu'au multiple suivant."], [I(r + 1 < b ? r + 1 : r - 1), "Presque : refais " + q + " × " + b + " puis la soustraction."]],
      ind: ["Cherche le plus grand multiple de " + b + " qui ne dépasse pas " + a + ".", q + " × " + b + " = " + q * b + ".", "Le reste est ce qu'il faut ajouter à " + q * b + " pour faire " + a + " ; il est toujours plus petit que " + b + "."],
      met: a + " = " + b + " × " + q + " + " + r + ". Le quotient est " + q + " et le reste est " + r + " (plus petit que " + b + ")." };
  });
  function sansZero(q) { return +String(q).replace(/0/g, "") || q; }
  def("div_posee", "division", 4, 7, "Divisions posées", function (R, n) {
    var b, q; if (n === 4) { b = R.i(2, 9); q = R.i(21, 199); } else if (n === 5) { b = R.i(2, 9); q = R.p([R.i(101, 109), R.i(201, 209), R.i(301, 309), R.i(1001, 1009) / 1 | 0, R.i(401, 409)]); } else { b = R.i(11, 49); q = R.i(21, n === 6 ? 99 : 999); }
    var a = b * q; if (a >= 1e6) { q = R.i(21, 99); a = b * q; }
    var dis = [[I(q * 10), "Il y a un zéro de trop au quotient : vérifie avec " + chif(q * 10) + " × " + b + "."], [I(q + 1), "Un de trop : " + chif(q + 1) + " × " + b + " = " + chif((q + 1) * b) + "."], [I(q - 1), "Un de moins : " + chif(q - 1) + " × " + b + " = " + chif((q - 1) * b) + "."], [I(a - b), "Tu as soustrait au lieu de diviser."]];
    if (sansZero(q) !== q) dis.unshift([I(sansZero(q)), "Tu as oublié un zéro au quotient : quand on abaisse un chiffre et que le diviseur n'y entre pas, on écrit 0 au quotient."]);
    return { ph: phOp(a, "divisé par", "÷", b), rep: I(q), d: { a: a, b: b }, dis: dis,
      ind: ["Pose la division : combien de fois " + b + " entre-t-il dans les premiers chiffres de " + chif(a) + " ?", "Estime : " + b + " × " + chif(Math.pow(10, String(q).length - 1)) + " = " + chif(b * Math.pow(10, String(q).length - 1)) + ", donc le quotient a " + String(q).length + " chiffres.", encadre(I(q))],
      met: chif(a) + " ÷ " + b + " = " + chif(q) + ". Vérification : " + chif(q) + " × " + b + " = " + chif(a) + "." };
  });

  /* ======================= CALCUL MENTAL ======================= */
  def("cm_x10", "calcul_mental", 2, 4, "Multiplier par 10, 100, 1 000", function (R, n) {
    var k = n === 2 ? R.p([10, 100]) : R.p([10, 100, 1000]), a = n === 2 ? R.i(2, 99) : R.i(11, 999), p = a * k, z = String(k).length - 1;
    return { ph: phOp(a, "fois", "×", k), rep: I(p), d: { a: a, k: k },
      dis: [[I(p / 10), "Il manque un zéro : multiplier par " + chif(k) + ", c'est ajouter " + z + " zéro" + (z > 1 ? "s" : "") + "."], [I(p * 10), "Un zéro de trop."], [I(a + k), "Tu as additionné au lieu de multiplier."]],
      ind: ["Multiplier par " + chif(k) + " : chaque chiffre avance de " + z + " rang" + (z > 1 ? "s" : "") + " vers la gauche.", "On écrit " + z + " zéro" + (z > 1 ? "s" : "") + " à droite de " + a + ".", encadre(I(p))],
      met: a + " × " + chif(k) + " = " + chif(p) + " : les unités deviennent des " + ["", "dizaines", "centaines", "milliers"][z] + ", on écrit " + z + " zéro" + (z > 1 ? "s" : "") + " à droite." };
  });
  def("cm_div10", "calcul_mental", 3, 5, "Diviser par 10, 100, 1 000", function (R, n) {
    var k = R.p(n === 3 ? [10, 100] : [10, 100, 1000]), q = R.i(2, n === 3 ? 99 : 999), a = q * k, z = String(k).length - 1;
    return { ph: phOp(a, "divisé par", "÷", k), rep: I(q), d: { a: a, k: k },
      dis: [[I(q * 10), "Tu as enlevé un zéro de moins que nécessaire."], [I(q / 10 === Math.floor(q / 10) ? q / 10 : a * 10), q / 10 === Math.floor(q / 10) ? "Tu as enlevé un zéro de trop." : "Tu as multiplié au lieu de diviser."], [I(a - k), "Tu as soustrait au lieu de diviser."]],
      ind: ["Diviser par " + chif(k) + ", c'est reculer chaque chiffre de " + z + " rang" + (z > 1 ? "s" : "") + ".", "Ici, on enlève " + z + " zéro" + (z > 1 ? "s" : "") + " à droite de " + chif(a) + ".", encadre(I(q))],
      met: chif(a) + " ÷ " + chif(k) + " = " + chif(q) + " : on retire " + z + " zéro" + (z > 1 ? "s" : "") + ". Vérification : " + chif(q) + " × " + chif(k) + " = " + chif(a) + "." };
  });
  def("cm_double", "calcul_mental", 1, 3, "Doubles", function (R, n) {
    var a = n === 1 ? R.i(2, 15) : n === 2 ? R.i(13, 50) : R.i(51, 499), p = 2 * a, dis = [[I(a + 2), "Tu as ajouté deux : le double, c'est ajouter le nombre à lui-même."], [I(p + 10), "Une dizaine de trop."], [I(p - 10), "Une dizaine de moins : vérifie la retenue."]];
    if (a % 2 === 0) dis.unshift([I(a / 2), "C'est la moitié, pas le double."]);
    return { ph: new Ph().t("Quel est le double de").n(a).t("?"), rep: I(p), d: { a: a }, dis: dis,
      ind: ["Le double, c'est " + a + " + " + a + ".", a >= 10 ? "Double les dizaines (" + (a - a % 10) + " → " + 2 * (a - a % 10) + "), puis les unités (" + a % 10 + " → " + 2 * (a % 10) + ")." : "Compte " + a + " de plus en partant de " + a + ".", encadre(I(p))],
      met: "Double de " + a + " = " + a + " + " + a + " = " + a + " × 2 = " + p + "." };
  });
  def("cm_moitie", "calcul_mental", 1, 3, "Moitiés", function (R, n) {
    var h = n === 1 ? R.i(1, 10) : n === 2 ? R.i(6, 50) : R.i(26, 499), a = 2 * h;
    return { ph: new Ph().t("Quelle est la moitié de").n(a).t("?"), rep: I(h), d: { a: a },
      dis: [[I(2 * a), "C'est le double, pas la moitié."], [I(a - 2), "Tu as retiré deux : la moitié, c'est partager en deux parts égales."], [I(h + 5), "Vérifie : " + (h + 5) + " + " + (h + 5) + " ne fait pas " + a + "."]],
      ind: ["La moitié de " + a + ", c'est le nombre qui, ajouté à lui-même, donne " + a + ".", a >= 20 ? "Prends la moitié des dizaines, puis la moitié de ce qui reste." : "Partage " + a + " objets en deux tas égaux.", encadre(I(h))],
      met: "Moitié de " + a + " = " + a + " ÷ 2 = " + h + ", car " + h + " + " + h + " = " + a + "." };
  });
  def("cm_complement", "calcul_mental", 2, 4, "Compléments à 100 et à 1 000", function (R, n) {
    var c = n === 4 ? 1000 : 100, a = n === 2 ? 5 * R.i(1, 19) : n === 3 ? R.i(11, 89) : R.i(105, 985), d = c - a;
    var dis = [[I(d + 10), "Une dizaine de trop : complète d'abord les unités jusqu'à la dizaine suivante."], [I(c + a), "Tu as additionné : on cherche ce qui manque pour aller jusqu'à " + chif(c) + "."]];
    if (c === 100 && a % 10) dis.unshift([I((10 - Math.floor(a / 10)) * 10 + (10 - a % 10)), "Tu as complété les dizaines à dix ET les unités à dix : une dizaine est comptée deux fois. Les unités vont à dix, les dizaines à neuf."]);
    dis.push([I(d - 10), "Une dizaine de moins : recompte."]);
    return { ph: new Ph().t("Combien faut-il ajouter à", "Combien faut-il ajouter à").n(a).t("pour obtenir").n(c).t("?"), rep: I(d), d: { a: a, c: c }, dis: dis,
      ind: ["Complète d'abord jusqu'à la dizaine suivante : " + a + " → " + (Math.ceil(a / 10) * 10) + ".", "Puis de " + (Math.ceil(a / 10) * 10) + " jusqu'à " + chif(c) + ".", encadre(I(d))],
      met: "De " + a + " à " + (Math.ceil(a / 10) * 10) + " : " + (Math.ceil(a / 10) * 10 - a) + " ; de " + (Math.ceil(a / 10) * 10) + " à " + chif(c) + " : " + (c - Math.ceil(a / 10) * 10) + ". Total : " + d + ". Vérification : " + a + " + " + d + " = " + chif(c) + "." };
  });
  def("cm_astuce", "calcul_mental", 4, 8, "Astuces de calcul (×5, ×9, ×11, ×25, ×99)", function (R, n) {
    var t = R.p(n <= 5 ? ["x5", "x9", "x11"] : n <= 6 ? ["x5", "x9", "x11", "x25"] : ["x9", "x11", "x25", "x99", "x5"]), a, b, met, err;
    if (t === "x5") { a = n <= 5 ? R.i(12, 98) : R.i(102, 998); b = 5; met = "Multiplier par 5, c'est multiplier par 10 puis diviser par 2 : " + a + " × 10 = " + chif(a * 10) + ", puis " + chif(a * 10) + " ÷ 2 = " + chif(a * 5) + "."; err = [I(a * 10), "Tu as multiplié par 10 sans diviser ensuite par 2."]; }
    else if (t === "x9") { a = n <= 5 ? R.i(12, 99) : R.i(102, 999); b = 9; met = "Multiplier par 9, c'est multiplier par 10 puis retirer le nombre : " + chif(a * 10) + " − " + a + " = " + chif(a * 9) + "."; err = [I(a * 10), "Tu as multiplié par 10 sans retirer " + a + " ensuite."]; }
    else if (t === "x11") { a = n <= 5 ? R.i(12, 99) : R.i(102, 999); b = 11; met = "Multiplier par 11, c'est multiplier par 10 puis ajouter le nombre : " + chif(a * 10) + " + " + a + " = " + chif(a * 11) + "."; err = [I(a * 10), "Tu as multiplié par 10 sans ajouter " + a + " ensuite."]; }
    else if (t === "x25") { a = R.i(5, 99) * (R.c(0.6) ? 4 : 1); if (a > 400) a = 4 * R.i(3, 99); b = 25; met = "Multiplier par 25, c'est multiplier par 100 puis diviser par 4 : " + chif(a * 100) + " ÷ 4 = " + chif(a * 25) + "."; err = [I(a * 50), "Tu as divisé par 2 au lieu de 4 après avoir multiplié par 100."]; }
    else { a = R.i(12, 999); b = 99; met = "Multiplier par 99, c'est multiplier par 100 puis retirer le nombre : " + chif(a * 100) + " − " + a + " = " + chif(a * 99) + "."; err = [I(a * 100), "Tu as multiplié par 100 sans retirer " + a + " ensuite."]; }
    var p = a * b;
    return { ph: phOp(a, "fois", "×", b), rep: I(p), d: { a: a, b: b },
      dis: [err, [I(p + a), "Tu as compté " + a + " une fois de trop."], [I(p - a), "Tu as compté " + a + " une fois de moins."], [I(a + b), "Tu as additionné au lieu de multiplier."]],
      ind: [t === "x5" ? "× 5, c'est × 10 puis ÷ 2." : t === "x9" ? "× 9, c'est × 10 moins une fois le nombre." : t === "x11" ? "× 11, c'est × 10 plus une fois le nombre." : t === "x25" ? "× 25, c'est × 100 puis ÷ 4." : "× 99, c'est × 100 moins une fois le nombre.",
        t === "x5" ? a + " × 10 = " + chif(a * 10) + "." : t === "x25" || t === "x99" ? a + " × 100 = " + chif(a * 100) + "." : a + " × 10 = " + chif(a * 10) + ".", encadre(I(p))], met: met };
  });

  /* ======================= PRIORITÉS ======================= */
  def("prio_simple", "priorites", 3, 5, "Priorité de la multiplication", function (R, n) {
    var f = R.p(n === 3 ? ["a+bc", "ab+c"] : ["a+bc", "ab+c", "a-bc", "a+b/c"]), a = R.i(2, n >= 5 ? 50 : 20), b = R.i(2, 9), c = R.i(2, 9), v, ph, gd, met;
    if (f === "a+bc") { v = a + b * c; gd = (a + b) * c; ph = new Ph().t("Combien font").n(a).t("plus", "+").n(b).t("fois", "×").n(c).t("?", "= ?"); met = "La multiplication passe avant l'addition : " + b + " × " + c + " = " + b * c + ", puis " + a + " + " + b * c + " = " + v + "."; }
    else if (f === "ab+c") { v = a * b + c; gd = a * (b + c); ph = new Ph().t("Combien font").n(a).t("fois", "×").n(b).t("plus", "+").n(c).t("?", "= ?"); met = "On fait d'abord la multiplication : " + a + " × " + b + " = " + a * b + ", puis + " + c + " = " + v + "."; }
    else if (f === "a-bc") { a = b * c + R.i(1, 40); v = a - b * c; gd = (a - b) * c; ph = new Ph().t("Combien font").n(a).t("moins", "−").n(b).t("fois", "×").n(c).t("?", "= ?"); met = "La multiplication d'abord : " + b + " × " + c + " = " + b * c + ", puis " + a + " − " + b * c + " = " + v + "."; }
    else { b = b * c; v = a + b / c; gd = (a + b) / c; ph = new Ph().t("Combien font").n(a).t("plus", "+").n(b).t("divisé par", "÷").n(c).t("?", "= ?"); met = "La division passe avant l'addition : " + b + " ÷ " + c + " = " + b / c + ", puis " + a + " + " + b / c + " = " + v + "."; }
    return { ph: ph, rep: I(v), d: { f: f, a: a, b: b, c: c },
      dis: [[Q(Math.round(gd * 1000), 1000), "Tu as calculé de gauche à droite : la multiplication et la division passent avant l'addition et la soustraction."], [I(a + b + c), "Tu as tout additionné."], [I(v + c), "Vérifie la multiplication."]],
      ind: ["Règle : multiplications et divisions d'abord, additions et soustractions ensuite.", "Calcule d'abord la partie avec « " + (f === "a+b/c" ? "divisé par" : "fois") + " ».", encadre(I(v))], met: met };
  });
  def("prio_parentheses", "priorites", 4, 6, "Parenthèses", function (R, n) {
    var f = R.p(["(a+b)c", "a(b-c)", "(a-b)c"]), a = R.i(2, 15), b = R.i(2, 12), c = R.i(2, 9), v, ph, sans, met;
    if (f === "(a+b)c") { v = (a + b) * c; sans = a + b * c; ph = new Ph().t("Combien font la somme de", "(").n(a).t("et", "+").n(b).t(", multipliée par", ") ×").n(c).t("?", "= ?"); met = "Les parenthèses d'abord : " + a + " + " + b + " = " + (a + b) + ", puis " + (a + b) + " × " + c + " = " + v + "."; }
    else if (f === "a(b-c)") { b = c + R.i(1, 12); v = a * (b - c); sans = a * b - c; ph = new Ph().t("Combien font").n(a).t("multiplié par la différence entre", "× (").n(b).t("et", "−").n(c).t("?", ") = ?"); met = "Les parenthèses d'abord : " + b + " − " + c + " = " + (b - c) + ", puis " + a + " × " + (b - c) + " = " + v + "."; }
    else { a = b + R.i(1, 12); v = (a - b) * c; sans = Math.abs(a - b * c); ph = new Ph().t("Combien font la différence entre", "(").n(a).t("et", "−").n(b).t(", multipliée par", ") ×").n(c).t("?", "= ?"); met = "Les parenthèses d'abord : " + a + " − " + b + " = " + (a - b) + ", puis " + (a - b) + " × " + c + " = " + v + "."; }
    return { ph: ph, rep: I(v), d: { f: f, a: a, b: b, c: c },
      dis: [[I(sans), "Tu as ignoré les parenthèses : on calcule d'abord ce qu'elles contiennent."], [I(a + b + c), "Tu as tout additionné."], [I(v + c), "Vérifie la multiplication finale."]],
      ind: ["Ce qui est entre parenthèses se calcule en premier.", "Calcule d'abord la somme ou la différence demandée.", encadre(I(v))], met: met };
  });
  def("prio_complexe", "priorites", 6, 8, "Expressions à plusieurs opérations", function (R, n) {
    var f = R.p(["ab+cd", "ab-cd", "(a+b)(c-d)"]), a = R.i(2, 12), b = R.i(2, 12), c = R.i(2, 12), d = R.i(2, 12), v, g, ph, met;
    if (f === "ab+cd") { v = a * b + c * d; g = (a * b + c) * d; ph = new Ph().t("Combien font").n(a).t("fois", "×").n(b).t("plus", "+").n(c).t("fois", "×").n(d).t("?", "= ?"); met = "Les deux multiplications d'abord : " + a * b + " et " + c * d + ", puis " + a * b + " + " + c * d + " = " + v + "."; }
    else if (f === "ab-cd") { if (a * b < c * d) { var t = a; a = c; c = t; t = b; b = d; d = t; } if (a * b === c * d) a++; v = a * b - c * d; g = (a * b - c) * d; ph = new Ph().t("Combien font").n(a).t("fois", "×").n(b).t("moins", "−").n(c).t("fois", "×").n(d).t("?", "= ?"); met = "Les deux multiplications d'abord : " + a * b + " et " + c * d + ", puis " + a * b + " − " + c * d + " = " + v + "."; }
    else { c = d + R.i(1, 9); v = (a + b) * (c - d); g = a + b * c - d; ph = new Ph().t("Combien font la somme de", "(").n(a).t("et", "+").n(b).t(", multipliée par la différence entre", ") × (").n(c).t("et", "−").n(d).t("?", ") = ?"); met = "Les parenthèses d'abord : " + (a + b) + " et " + (c - d) + ", puis " + (a + b) + " × " + (c - d) + " = " + v + "."; }
    return { ph: ph, rep: I(v), d: { f: f, a: a, b: b, c: c, d: d },
      dis: [[I(g), "Tu as calculé de gauche à droite sans respecter les priorités."], [I(a + b + c + d), "Tu as tout additionné."], [I(v + 10), "Une dizaine de trop : vérifie chaque produit."]],
      ind: ["Repère les multiplications et les parenthèses : elles passent en premier.", f === "(a+b)(c-d)" ? "Calcule " + a + " + " + b + " et " + c + " − " + d + "." : "Calcule " + a + " × " + b + " = " + a * b + " et " + c + " × " + d + " = " + c * d + ".", encadre(I(v))], met: met };
  });

  /* ======================= FRACTIONS ======================= */
  function irrFrac(R, dmax, impropre) { var d, p; do { d = R.i(2, dmax); p = R.i(1, impropre ? 2 * d : d - 1); } while (pg(p, d) !== 1 || p === d); return [p, d]; }
  def("frac_simplifier", "fractions", 3, 6, "Simplifier une fraction", function (R, n) {
    var f = irrFrac(R, n <= 4 ? 9 : 15, n >= 6), k = R.i(2, n <= 4 ? 6 : 12), N = f[0] * k, D = f[1] * k, dk = [];
    for (var x = 2; x <= N; x++) if (N % x === 0) dk.push(x);
    var k1 = dk.filter(function (x) { return D % x === 0 && x !== k; })[0], dis = [[Q(f[1], f[0]), "Tu as inversé : le numérateur (en haut) doit rester en haut."]];
    var autre = dk.filter(function (x) { return x !== k; }); if (autre.length) { var k2 = autre[0]; var df = D % k2 === 0 ? null : [N / k2, D]; if (df) dis.push([Q(df[0], df[1]), "Tu as divisé seulement le numérateur : il faut diviser le haut et le bas par le même nombre."]); }
    dis.push([Q(N / k, D), "Tu as divisé seulement le numérateur : il faut diviser le haut ET le bas par " + k + "."], [Q(f[0] + 1, f[1]), "Vérifie ta division du numérateur."]);
    return { ph: new Ph().t("Simplifie au maximum la fraction").n(N).t("sur", "/").n(D).t("."), rep: Q(f[0], f[1]), fmt: "frac", irr: true, d: { N: N, D: D }, dis: dis,
      ind: ["Cherche un nombre qui divise à la fois " + N + " et " + D + ".", "Essaie de diviser le haut et le bas par " + (k1 || k) + ".", "Continue jusqu'à ce qu'aucun nombre (sauf 1) ne divise les deux."],
      met: "Le plus grand diviseur commun de " + N + " et " + D + " est " + k + ". On divise le haut et le bas par " + k + " : " + N + "/" + D + " = " + f[0] + "/" + f[1] + ", qu'on ne peut plus simplifier." };
  });
  def("frac_comparer", "fractions", 4, 6, "Comparer des fractions", function (R, n) {
    var L = [], cas = n === 4 ? "den" : n === 5 ? R.p(["num", "den"]) : "diff", grand = R.c(0.5), d0 = R.p([5, 7, 8, 9, 10, 11, 12]), n0 = R.i(1, 6);
    var essais = 0; while (L.length < 3 && essais++ < 500) {
      var f = cas === "den" ? [R.i(1, d0 - 1), d0] : cas === "num" ? [n0, R.i(n0 + 1, n0 + 10)] : irrFrac(R, 12);
      if (pg(f[0], f[1]) !== 1) continue;
      if (!L.some(function (g) { return qeq(Q(g[0], g[1]), Q(f[0], f[1])); })) L.push(f);
    }
    var tri = L.slice().sort(function (x, y) { return x[0] / x[1] - y[0] / y[1]; }), bon = grand ? tri[2] : tri[0];
    var ph = new Ph().t(grand ? "Quelle est la plus grande fraction :" : "Quelle est la plus petite fraction :"); L.forEach(function (f, i) { ph.fr(f[0], f[1]); if (i === 0) ph.t(",", ","); if (i === 1) ph.t("ou", "ou"); }); ph.t("?");
    var pq = cas === "den" ? "Avec le même dénominateur, la plus " + (grand ? "grande" : "petite") + " fraction est celle qui a le plus " + (grand ? "grand" : "petit") + " numérateur." : cas === "num" ? "Avec le même numérateur, plus le dénominateur est grand, plus les parts sont petites." : "Mets les fractions au même dénominateur pour les comparer, ou calcule leur valeur décimale.";
    return { ph: ph, rep: Q(bon[0], bon[1]), fmt: "frac", d: { L: L, grand: grand }, opts: L.map(function (f) { return Q(f[0], f[1]); }),
      dis: L.filter(function (f) { return f !== bon; }).map(function (f) { return [Q(f[0], f[1]), "Ce n'est pas la plus " + (grand ? "grande" : "petite") + ". " + pq]; }),
      ind: [pq, "Valeurs approchées : " + L.map(function (f) { return f[0] + "/" + f[1] + " ≈ " + String(Math.round(f[0] / f[1] * 100) / 100).replace(".", ","); }).join(" ; ") + ".", "La réponse est celle dont la valeur est la plus " + (grand ? "grande" : "petite") + "."],
      met: pq + " Classement : " + tri.map(function (f) { return f[0] + "/" + f[1]; }).join(" < ") + "." };
  });
  def("frac_addition", "fractions", 4, 7, "Additionner des fractions", function (R, n) {
    var a, b, c, d, moins = n >= 7 && R.c(0.4);
    if (n <= 5) { b = d = R.i(3, 12); a = R.i(1, b - 1); c = R.i(1, b - 1); }
    else { do { b = R.i(2, n === 6 ? 8 : 12); d = R.i(2, n === 6 ? 8 : 12); } while (b === d); a = R.i(1, b - 1); c = R.i(1, d - 1); }
    var x = Q(a, b), y = Q(c, d); if (moins && qv(x) <= qv(y)) { var t = a; a = c; c = t; t = b; b = d; d = t; x = Q(a, b); y = Q(c, d); } if (moins && qeq(x, y)) moins = false;
    var r = moins ? qs(x, y) : qa(x, y), m = b * d / pg(b, d);
    var dis = [[Q(moins ? Math.abs(a - c) : a + c, b + d), "Tu as " + (moins ? "soustrait" : "additionné") + " les numérateurs ET les dénominateurs : il faut d'abord mettre les fractions au même dénominateur, puis on ne touche plus au dénominateur."]];
    if (b === d) dis.push([Q(moins ? a - c : a + c, 2 * b), "Le dénominateur ne s'additionne pas : quand il est le même, on le garde."]);
    else dis.push([Q(moins ? Math.abs(a - c) : a + c, m), "Tu as bien trouvé le dénominateur commun " + m + ", mais il faut aussi transformer les numérateurs."]);
    dis.push([moins ? qa(x, y) : qs(qa(x, y), Q(1, m)), moins ? "Tu as additionné au lieu de soustraire." : "Vérifie la transformation des numérateurs."]);
    var ph = new Ph().t("Combien font").fr(a, b).t(moins ? "moins" : "plus", moins ? "−" : "+").fr(c, d).t("?", "= ?");
    return { ph: ph, rep: r, fmt: "frac", d: { a: a, b: b, c: c, d: d, moins: moins }, dis: dis,
      ind: [b === d ? "Le dénominateur est le même : on " + (moins ? "soustrait" : "additionne") + " seulement les numérateurs." : "Trouve un dénominateur commun à " + b + " et " + d + " : " + m + ".", b === d ? (moins ? a - c : a + c) + "/" + b + " : peux-tu simplifier ?" : a + "/" + b + " = " + a * m / b + "/" + m + " et " + c + "/" + d + " = " + c * m / d + "/" + m + ".", "Simplifie le résultat si possible."],
      met: b === d ? a + "/" + b + (moins ? " − " : " + ") + c + "/" + d + " = " + (moins ? a - c : a + c) + "/" + b + (qeq(r, Q(moins ? a - c : a + c, b)) && r.d === b ? "." : " = " + fmtQ(r, "frac") + " après simplification.") : "Même dénominateur " + m + " : " + a * m / b + "/" + m + (moins ? " − " : " + ") + c * m / d + "/" + m + " = " + (moins ? a * m / b - c * m / d : a * m / b + c * m / d) + "/" + m + " = " + fmtQ(r, "frac") + "." };
  });
  def("frac_quantite", "fractions", 3, 6, "Fraction d'une quantité", function (R, n) {
    var b = R.i(2, n <= 3 ? 5 : 10), a = n <= 3 ? 1 : R.i(2, b + (n >= 6 ? 3 : -1)); if (a === b) a = 1; var x = b * R.i(2, n <= 4 ? 10 : 30), v = x / b * a;
    var dis = [[I(x / b), "Tu as seulement divisé par " + b + " : il faut aussi multiplier par " + a + "."], [I(x * a), "Tu as seulement multiplié par " + a + " : il faut aussi diviser par " + b + "."], [I(x - a), "Tu as retiré " + a + " au lieu de prendre une fraction."]];
    if (a === 1) dis.splice(0, 1, [I(x * b), "Tu as multiplié au lieu de diviser."]);
    return { ph: new Ph().t("Combien font").fr(a, b).t("de", "de").n(x).t("?", "?"), rep: I(v), d: { a: a, b: b, x: x }, dis: dis,
      ind: ["Prendre " + a + "/" + b + " de " + x + ", c'est partager " + x + " en " + b + " parts égales et en prendre " + a + ".", "Une part : " + x + " ÷ " + b + " = " + x / b + ".", a === 1 ? "La réponse est cette part." : "Multiplie cette part par " + a + "."],
      met: a + "/" + b + " de " + x + " = (" + x + " ÷ " + b + ") × " + a + " = " + x / b + " × " + a + " = " + v + "." };
  });
  def("frac_produit", "fractions", 7, 8, "Multiplier et diviser des fractions", function (R, n) {
    var f1 = irrFrac(R, 9), f2 = irrFrac(R, 9), div = n === 8 && R.c(0.5), x = Q(f1[0], f1[1]), y = Q(f2[0], f2[1]), r = div ? qd(x, y) : qm(x, y);
    var ph = new Ph().t("Combien font").fr(f1[0], f1[1]).t(div ? "divisé par" : "fois", div ? "÷" : "×").fr(f2[0], f2[1]).t("?", "= ?");
    return { ph: ph, rep: r, fmt: "frac", d: { a: f1[0], b: f1[1], c: f2[0], d: f2[1], div: div },
      dis: div ? [[qm(x, y), "Tu as multiplié sans inverser : diviser par une fraction, c'est multiplier par son inverse."], [qm(Q(f1[1], f1[0]), y), "Tu as inversé la mauvaise fraction : c'est la seconde qu'on retourne."]] : [[qd(x, y), "Tu as divisé au lieu de multiplier."], [Q(f1[0] + f2[0], f1[1] + f2[1]), "Tu as additionné : pour multiplier, on multiplie les numérateurs entre eux et les dénominateurs entre eux."], [Q(f1[0] * f2[0], f1[1] + f2[1]), "Les dénominateurs se multiplient aussi."]],
      ind: [div ? "Diviser par une fraction, c'est multiplier par son inverse." : "On multiplie les numérateurs entre eux, et les dénominateurs entre eux.", div ? "L'inverse de " + f2[0] + "/" + f2[1] + " est " + f2[1] + "/" + f2[0] + "." : "Numérateur : " + f1[0] + " × " + f2[0] + " = " + f1[0] * f2[0] + ".", "Simplifie le résultat."],
      met: div ? f1[0] + "/" + f1[1] + " ÷ " + f2[0] + "/" + f2[1] + " = " + f1[0] + "/" + f1[1] + " × " + f2[1] + "/" + f2[0] + " = " + f1[0] * f2[1] + "/" + f1[1] * f2[0] + " = " + fmtQ(r, "frac") + "." : f1[0] + "/" + f1[1] + " × " + f2[0] + "/" + f2[1] + " = " + f1[0] * f2[0] + "/" + f1[1] * f2[1] + " = " + fmtQ(r, "frac") + "." };
  });

  /* ======================= POURCENTAGES ======================= */
  function exPct(p, x, ph) {
    var v = Q(p * x, 100);
    return { ph: ph, rep: v, d: { p: p, x: x },
      dis: [[I(p * x), "Tu as oublié de diviser par cent : " + p + " % veut dire " + p + " sur 100."], [I(x - p), "Tu as retiré " + p + " comme un nombre : un pourcentage est une fraction de la quantité."], [Q(p * x, 10), "Tu as divisé par dix au lieu de cent."], [qs(I(x), v), "C'est ce qui reste après avoir enlevé " + p + " %, pas " + p + " % de " + x + "."]],
      ind: [p + " %, c'est " + p + "/100.", p === 50 ? "50 %, c'est la moitié." : p === 25 ? "25 %, c'est le quart." : p === 10 ? "10 %, c'est un dixième : on divise par 10." : p === 20 ? "20 %, c'est deux fois 10 %." : p === 75 ? "75 %, ce sont les trois quarts." : "Calcule d'abord 1 % de " + chif(x) + " : " + fmtQ(Q(x, 100)) + ", puis multiplie par " + p + ".", encadre(v)],
      met: p + " % de " + chif(x) + " = " + chif(x) + " × " + p + " ÷ 100 = " + fmtQ(v) + "." };
  }
  def("pct_simple", "pourcentages", 4, 5, "Pourcentages simples", function (R, n) {
    var p = R.p([10, 20, 25, 50, 75]), k = 100 / pg(p, 100), x = k * R.i(1, n === 4 ? 20 : 60); if (x < 4) x *= 4;
    return exPct(p, x, new Ph().t("Combien font").n(p).t("pour cent de", "% de").n(x).t("?"));
  });
  def("pct_varie", "pourcentages", 5, 7, "Pourcentages variés", function (R, n) {
    var p = R.p([5, 12, 15, 30, 35, 40, 45, 60, 65, 80, 90, 2, 3, 8, 120, 150]), x;
    do { x = R.i(4, n === 5 ? 400 : 2000); } while (n === 5 && (p * x) % 100);
    return exPct(p, x, new Ph().t("Combien font").n(p).t("pour cent de", "% de").n(x).t("?"));
  });
  def("pct_proportion", "pourcentages", 6, 7, "Quel pourcentage ?", function (R, n) {
    var b = R.p([4, 5, 10, 20, 25, 40, 50, 200, 300, 400, 500]), a; do { a = R.i(2, b - 1); } while ((a * 100) % b);
    var v = Q(a * 100, b), ctx = R.p([["portent des lunettes", "élèves"], ["viennent à vélo", "élèves"], ["ont choisi la musique", "élèves"]]);
    return { ph: new Ph().t("Sur").nb(b, ["élève", "élèves", 0]).t(",").n(a).t(ctx[0] + ".").t("Quel pourcentage des élèves cela représente-t-il ?"), rep: v, unite: "%", d: { a: a, b: b },
      dis: [[Q(a, b), "Tu as calculé la fraction " + a + "/" + b + " sans la multiplier par 100."], [I(a), "C'est le nombre d'élèves, pas le pourcentage."], [Q(b * 100, a), "Tu as inversé : on divise la partie (" + a + ") par le total (" + b + ")."]],
      ind: ["Un pourcentage, c'est une proportion ramenée à 100.", "Calcule " + a + " ÷ " + b + ", puis multiplie par 100.", encadre(v)],
      met: a + " sur " + b + " = " + a + " ÷ " + b + " = " + fmtQ(Q(a, b)) + ", soit " + fmtQ(v) + " %." };
  });
  def("pct_evolution", "pourcentages", 6, 8, "Augmentation en pourcentage", function (R, n) {
    var p = R.p([5, 10, 15, 20, 25, 30, 40, 50, 3, 8, 12]), obj = R.p([["Un loyer de", "Quel est le nouveau loyer ?", 40, 120], ["Un abonnement de", "Quel est son nouveau prix ?", 1, 6], ["Un salaire de", "Quel est le nouveau salaire ?", 120, 300], ["Le prix d'un billet de train, de", "Quel est le nouveau prix ?", 2, 15]]), x = R.i(obj[2], obj[3]) * (n === 6 ? 10 : 5) * (n === 6 ? 1 : 2);
    var hausse = Q(p * x * 100, 100 * 100), v = qa(I(x), Q(p * x, 100));
    return { ph: new Ph().t(obj[0]).eur(x * 100).t("augmente de").n(p).t("pour cent.", "%.").t(obj[1]), rep: v, fmt: "eur", unite: "€", d: { x: x, p: p },
      dis: [[I(x + p), "Tu as ajouté " + p + " euros au lieu de " + p + " %."], [Q(p * x, 100), "C'est seulement le montant de l'augmentation : il faut l'ajouter au prix de départ."], [qs(I(x), Q(p * x, 100)), "Tu as fait une baisse au lieu d'une hausse."]],
      ind: ["Calcule d'abord l'augmentation : " + p + " % de " + x + ".", "Augmentation : " + fmtQ(hausse, "eur") + " €.", "Ajoute-la au prix de départ."],
      met: "Augmentation : " + x + " × " + p + " ÷ 100 = " + fmtQ(hausse, "eur") + " €. Nouveau prix : " + x + " + " + fmtQ(hausse, "eur") + " = " + fmtQ(v, "eur") + " €. (Ou directement : " + x + " × " + fmtQ(Q(100 + p, 100)) + ".)" };
  });
  def("pct_avant", "pourcentages", 8, 8, "Retrouver le prix avant remise", function (R) {
    var p = R.p([10, 20, 25, 40, 50, 30]), x; do { x = R.i(4, 80) * 10; } while ((x * (100 - p)) % 100);
    var y = x * (100 - p) / 100;
    return { ph: new Ph().t("Après une remise de").n(p).t("pour cent,", "%,").t("un manteau coûte").eur(y * 100).t(".").t("Quel était son prix avant la remise ?"), rep: I(x), fmt: "eur", unite: "€", d: { y: y, p: p },
      dis: [[Q(y * (100 + p), 100), "Ajouter " + p + " % au prix soldé ne redonne pas le prix de départ : le pourcentage portait sur l'ancien prix, plus grand."], [I(y + p), "Tu as ajouté " + p + " euros au lieu de raisonner en pourcentage."], [Q(y * p, 100), "C'est " + p + " % du prix soldé, sans rapport avec le prix de départ."]],
      ind: ["Après la remise, il reste " + (100 - p) + " % du prix de départ.", (100 - p) + " % du prix de départ = " + y + " €. Combien vaut 1 % ?", "1 % = " + fmtQ(Q(y, 100 - p)) + " € ; multiplie par 100."],
      met: "Le prix soldé représente " + (100 - p) + " % du prix de départ : " + y + " ÷ " + fmtQ(Q(100 - p, 100)) + " = " + x + " €. Vérification : " + x + " − " + p + " % = " + y + " €." };
  });

  /* ======================= ÉQUATIONS ======================= */
  def("eq_simple", "equations", 4, 5, "Équations en une étape", function (R, n) {
    var f = n === 4 ? R.p(["x+a", "x-a"]) : R.p(["x+a", "ax"]), x = R.i(2, 30), a = R.i(2, 20), b, ph, dis, met;
    if (f === "x+a") { b = x + a; ph = new Ph().t("Trouve x : x plus", "Trouve x : x +").n(a).t("égale", "=").n(b).t("."); dis = [[I(b + a), "Tu as ajouté " + a + " au lieu de le retirer : pour isoler x, on fait l'opération inverse."], [I(b), "Il faut encore retirer " + a + "."]]; met = "x + " + a + " = " + b + " ; on retire " + a + " des deux côtés : x = " + b + " − " + a + " = " + x + "."; }
    else if (f === "x-a") { b = x - a; if (b < 0) { x = a + R.i(1, 20); b = x - a; } ph = new Ph().t("Trouve x : x moins", "Trouve x : x −").n(a).t("égale", "=").n(b).t("."); dis = [[I(Math.abs(b - a)), "Tu as retiré " + a + " au lieu de l'ajouter : l'inverse de « moins " + a + " » est « plus " + a + " »."], [I(b), "Il faut encore ajouter " + a + "."]]; met = "x − " + a + " = " + b + " ; on ajoute " + a + " des deux côtés : x = " + b + " + " + a + " = " + x + "."; }
    else { a = R.i(2, 12); x = R.i(2, 15); b = a * x; ph = new Ph().t("Trouve x :", "Trouve x :").n(a).t("fois x égale", "x =").n(b).t("."); dis = [[I(b - a), "Tu as soustrait " + a + " au lieu de diviser par " + a + "."], [I(b * a), "Tu as multiplié au lieu de diviser."]]; met = a + "x = " + b + " ; on divise les deux côtés par " + a + " : x = " + b + " ÷ " + a + " = " + x + "."; }
    dis.push([I(x + 1), "Presque : vérifie en remplaçant x par ta réponse."]);
    return { ph: ph, rep: I(x), d: { f: f, a: a, b: b }, dis: dis,
      ind: ["Pour isoler x, fais l'opération inverse des deux côtés.", f === "x+a" ? "L'inverse de « + " + a + " » est « − " + a + " »." : f === "x-a" ? "L'inverse de « − " + a + " » est « + " + a + " »." : "L'inverse de « × " + a + " » est « ÷ " + a + " ».", "Vérifie en remplaçant x par ta réponse."], met: met };
  });
  def("eq_affine", "equations", 5, 7, "Équations ax + b = c", function (R, n) {
    var a = R.i(2, 9), x = n === 5 ? R.i(1, 12) : R.i(-10, 15), b = n === 7 ? R.p([-1, 1]) * R.i(1, 30) : R.i(1, 30); if (x === 0) x = 3; var c = a * x + b;
    var ph = new Ph().t("Résous").n(a).t("x", "x"); if (b >= 0) ph.t("plus", "+").n(b); else ph.t("moins", "−").n(-b); ph.t("égale", "=").n(c).t(".");
    return { ph: ph, rep: I(x), d: { a: a, b: b, c: c },
      dis: [[Q(c + b, a), "Tu as mal changé le signe : on " + (b >= 0 ? "retire" : "ajoute") + " " + Math.abs(b) + " des deux côtés."], [I(c - b), "Tu as oublié de diviser par " + a + " à la fin."], [I(-x), "Attention au signe de la réponse."], [Q(c - b - a, 1), "Tu as retiré " + a + " au lieu de diviser par " + a + "."]],
      ind: ["D'abord, isole le terme en x : " + (b >= 0 ? "retire " + b : "ajoute " + (-b)) + " des deux côtés.", a + "x = " + (c - b) + ".", "Divise par " + a + "."],
      met: a + "x " + (b >= 0 ? "+ " + b : "− " + (-b)) + " = " + c + " ⇒ " + a + "x = " + c + (b >= 0 ? " − " + b : " + " + (-b)) + " = " + (c - b) + " ⇒ x = " + (c - b) + " ÷ " + a + " = " + x + ". Vérification : " + a + " × " + x + (b >= 0 ? " + " + b : " − " + (-b)) + " = " + c + "." };
  });
  def("eq_deux", "equations", 7, 8, "Équations avec x des deux côtés", function (R) {
    var c = R.i(2, 8), a = c + R.i(1, 6), x = R.i(-9, 12), b = R.i(-20, 20), d = (a - c) * x + b; if (x === 0) { x = 4; d = (a - c) * x + b; }
    var ph = new Ph().t("Résous").n(a).t("x", "x"); if (b >= 0) ph.t("plus", "+").n(b); else ph.t("moins", "−").n(-b); ph.t("égale", "=").n(c).t("x", "x");
    if (d >= 0) ph.t("plus", "+").n(d); else ph.t("moins", "−").n(-d); ph.t(".");
    return { ph: ph, rep: I(x), d: { a: a, b: b, c: c, d: d },
      dis: [[Q(d - b, a + c), "Tu as ajouté " + c + "x au lieu de le retirer des deux côtés."], [Q(d + b, a - c), "Erreur de signe en déplaçant " + Math.abs(b) + "."], [I(d - b), "Tu as oublié de diviser par " + (a - c) + "."]],
      ind: ["Regroupe les x d'un côté : retire " + c + "x des deux côtés.", (a - c) + "x " + (b >= 0 ? "+ " + b : "− " + (-b)) + " = " + d + ".", "Isole x, puis divise par " + (a - c) + "."],
      met: a + "x − " + c + "x = " + (a - c) + "x ; " + (a - c) + "x = " + d + (b >= 0 ? " − " + b : " + " + (-b)) + " = " + (d - b) + " ; x = " + (d - b) + " ÷ " + (a - c) + " = " + x + "." };
  });

  /* ======================= GÉOMÉTRIE ======================= */
  def("geo_perimetre", "geometrie", 2, 4, "Périmètre", function (R, n) {
    var carre = R.c(0.35), L = R.i(3, n === 2 ? 15 : 60), l = carre ? L : R.i(2, L - 1), v = carre ? 4 * L : 2 * (L + l), cm = ["centimètre", "centimètres", 0];
    var ph = carre ? new Ph().t("Un carré a des côtés de").nb(L, cm).t(".").t("Quel est son périmètre ?") : new Ph().t("Un rectangle mesure").nb(L, cm).t("de long et").nb(l, cm).t("de large.").t("Quel est son périmètre ?");
    ph.c = ph.c.map(function (s) { return s.replace(/centimètres?/, "cm"); });
    return { ph: ph, rep: I(v), unite: "cm", d: { L: L, l: l },
      dis: [[I(L * l), "C'est l'aire (la surface), pas le périmètre (le tour)."], [I(carre ? 2 * L : L + l), "Tu n'as compté que deux côtés : le périmètre fait tout le tour."], [I(carre ? 3 * L : 2 * L + l), "Il manque un côté."]],
      ind: ["Le périmètre, c'est la longueur du tour complet de la figure.", carre ? "Un carré a quatre côtés égaux." : "Un rectangle a deux longueurs et deux largeurs.", carre ? "Calcule 4 × " + L + "." : "Calcule 2 × (" + L + " + " + l + ")."],
      met: carre ? "Périmètre du carré = 4 × côté = 4 × " + L + " = " + v + " cm." : "Périmètre du rectangle = 2 × (longueur + largeur) = 2 × (" + L + " + " + l + ") = 2 × " + (L + l) + " = " + v + " cm." };
  });
  def("geo_aire_rect", "geometrie", 3, 5, "Aire du rectangle et du carré", function (R, n) {
    var carre = R.c(0.3), u = n === 5 && R.c(0.5) ? ["mètre", "mètres", 0, "m"] : ["centimètre", "centimètres", 0, "cm"], L = R.i(3, n === 3 ? 12 : 40), l = carre ? L : R.i(2, L - 1), v = L * l;
    var ph = carre ? new Ph().t("Un carré a des côtés de").nb(L, u).t(".").t("Quelle est son aire ?") : new Ph().t("Un rectangle mesure").nb(L, u).t("sur").nb(l, u).t(".").t("Quelle est son aire ?");
    ph.c = ph.c.map(function (s) { return s.replace(/(centi)?mètres?/, u[3]); });
    return { ph: ph, rep: I(v), unite: u[3] + "²", d: { L: L, l: l },
      dis: [[I(2 * (L + l)), "C'est le périmètre (le tour), pas l'aire (la surface)."], [I(L + l), "Tu as additionné : l'aire d'un rectangle, c'est longueur × largeur."], [I(L * l + L), "Vérifie la multiplication."]],
      ind: ["L'aire mesure la surface : combien de carrés d'un " + u[0] + " de côté tiennent dedans.", "Aire = longueur × largeur.", "Calcule " + L + " × " + l + "."],
      met: "Aire = " + L + " × " + l + " = " + v + " " + u[3] + "²." };
  });
  def("geo_triangle", "geometrie", 5, 7, "Aire du triangle rectangle", function (R, n) {
    var a = R.i(2, n === 5 ? 12 : 30), b = R.i(2, n === 5 ? 12 : 30); if ((a * b) % 2) a++;
    var v = a * b / 2, cm = ["centimètre", "centimètres", 0];
    var ph = new Ph().t("Un triangle rectangle a deux côtés de l'angle droit qui mesurent").n(a).t("et", "cm et").n(b).t("centimètres.", "cm.").t("Quelle est son aire ?");
    return { ph: ph, rep: I(v), unite: "cm²", d: { a: a, b: b },
      dis: [[I(a * b), "Tu as oublié de diviser par deux : un triangle rectangle est la moitié d'un rectangle."], [I(a + b), "Tu as additionné les côtés."], [I(2 * (a + b)), "C'est le périmètre du rectangle, pas l'aire du triangle."]],
      ind: ["Un triangle rectangle, c'est la moitié d'un rectangle.", "Aire du rectangle : " + a + " × " + b + " = " + a * b + ".", "Prends la moitié."],
      met: "Aire = (" + a + " × " + b + ") ÷ 2 = " + a * b + " ÷ 2 = " + v + " cm²." };
  });
  def("geo_volume", "geometrie", 6, 8, "Volume du pavé", function (R) {
    var L = R.i(2, 20), l = R.i(2, 15), h = R.i(2, 12), v = L * l * h;
    var ph = new Ph().t("Une boîte en forme de pavé mesure").n(L).t("centimètres de long,", "cm de long,").n(l).t("de large et", "cm de large et").n(h).t("de haut.", "cm de haut.").t("Quel est son volume ?");
    return { ph: ph, rep: I(v), unite: "cm³", d: { L: L, l: l, h: h },
      dis: [[I(L * l), "C'est seulement l'aire du fond : il faut aussi multiplier par la hauteur."], [I(L + l + h), "Tu as additionné : le volume, c'est longueur × largeur × hauteur."], [I(2 * (L * l + L * h + l * h)), "C'est la surface des six faces, pas le volume."]],
      ind: ["Volume du pavé = longueur × largeur × hauteur.", "Fond : " + L + " × " + l + " = " + L * l + ".", "Multiplie par la hauteur, " + h + "."],
      met: "Volume = " + L + " × " + l + " × " + h + " = " + L * l + " × " + h + " = " + chif(v) + " cm³." };
  });
  def("geo_composee", "geometrie", 7, 8, "Aire d'une figure composée", function (R) {
    var L = R.i(10, 40), l = R.i(8, 30), c = R.i(2, Math.min(L, l) - 2), v = L * l - c * c, m = ["mètre", "mètres", 0];
    var ph = new Ph().t("Un terrain rectangulaire de").nb(L, m).t("sur").nb(l, m).t("a perdu un coin carré de").nb(c, m).t("de côté.").t("Quelle est l'aire restante ?");
    ph.c = ph.c.map(function (s) { return s.replace(/mètres?/, "m"); });
    return { ph: ph, rep: I(v), unite: "m²", d: { L: L, l: l, c: c },
      dis: [[I(L * l), "Tu as oublié de retirer le coin carré."], [I(L * l - c), "Tu as retiré la longueur du côté au lieu de l'aire du carré (" + c + " × " + c + ")."], [I(L * l - 4 * c), "Tu as retiré le périmètre du carré au lieu de son aire."]],
      ind: ["Calcule l'aire du grand rectangle, puis retire l'aire du coin.", "Grand rectangle : " + L + " × " + l + " = " + L * l + " m².", "Coin carré : " + c + " × " + c + " = " + c * c + " m²."],
      met: "Aire = " + L + " × " + l + " − " + c + " × " + c + " = " + L * l + " − " + c * c + " = " + v + " m²." };
  });

  /* ======================= PROBLÈMES ENFANTS ======================= */
  function nomObj(R) { return R.p(OBJETS); }
  def("pb_recoit", "probleme_billes", 1, 2, "Problème : on reçoit", function (R, n) {
    var p = qui(R), o = nomObj(R), a = R.i(n === 1 ? 2 : 12, n === 1 ? 12 : 60), b = R.i(2, n === 1 ? 8 : 30), s = a + b;
    var ph = new Ph().t(p.nom).t("a").nb(a, o).t("et en reçoit").n(b, o[2]).t("de plus.").t("Combien en a-t-" + p.il + " maintenant ?");
    var e = exAdd(a, b, ph); e.d = { a: a, b: b };
    e.ind[0] = p.nom + " en avait " + a + " et en gagne " + b + " : on ajoute.";
    e.met = "Recevoir, c'est ajouter : " + a + " + " + b + " = " + s + ". " + p.nom + " a maintenant " + s + " " + pl(s, o[0], o[1]) + ".";
    return e;
  });
  def("pb_donne", "probleme_billes", 1, 3, "Problème : on donne", function (R, n) {
    var p = qui(R), o = nomObj(R), a = R.i(n === 1 ? 6 : 20, n === 1 ? 20 : n === 2 ? 80 : 500), b = R.i(2, a - 2), d = a - b;
    var ph = new Ph().t(p.nom).t("a").nb(a, o).t(".").t(p.Il + " en donne").n(b, o[2]).t("à ses amis.").t("Combien lui en reste-t-il ?");
    var e = exSub(a, b, ph);
    e.ind[0] = "Donner, c'est enlever : on part de " + a + " et on retire " + b + ".";
    e.met = "On enlève ce qui est donné : " + a + " − " + b + " = " + d + ". Il reste " + d + " " + pl(d, o[0], o[1]) + " à " + p.nom + ".";
    return e;
  });
  def("pb_compare", "probleme_billes", 2, 3, "Problème : plus ou moins que", function (R, n) {
    var p = qui(R), q = qui(R, p), o = nomObj(R), a = R.i(5, n === 2 ? 40 : 300), b = R.i(2, n === 2 ? 20 : 150), plus = R.c(0.5); if (!plus && b >= a) b = R.i(1, a - 1); if (!plus && b < 2) { plus = true; }
    var v = plus ? a + b : a - b;
    var ph = new Ph().t(p.nom).t("a").nb(a, o).t(".").t(q.nom).t("en a").n(b, o[2]).t(plus ? "de plus" : "de moins").t(p.f ? "qu'elle." : "que lui.").t("Combien " + q.nom + " en a-t-" + q.il + " ?");
    return { ph: ph, rep: I(v), d: { a: a, b: b, plus: plus },
      dis: [[I(plus ? Math.abs(a - b) : a + b), plus ? "« De plus » veut dire qu'" + q.il + " en a davantage : on ajoute." : "« De moins » veut dire qu'" + q.il + " en a moins : on enlève."], [I(b), "C'est l'écart entre eux, pas ce que possède " + q.nom + "."], [I(a), "C'est ce que possède " + p.nom + "."]],
      ind: [q.nom + " en a " + (plus ? "plus" : "moins") + " que " + p.nom + ".", "Pars de " + a + " et " + (plus ? "ajoute " : "retire ") + b + ".", encadre(I(v))],
      met: q.nom + " en a " + b + " de " + (plus ? "plus" : "moins") + " : " + a + (plus ? " + " : " − ") + b + " = " + v + "." };
  });
  def("pb_groupes", "probleme_billes", 2, 4, "Problème : paquets égaux", function (R, n) {
    var p = qui(R), o = nomObj(R), k = R.i(2, n === 2 ? 5 : 9), m = R.i(2, n <= 3 ? 10 : 25), v = k * m, bx = ["boîte", "boîtes", 1];
    var ph = new Ph().t(p.nom).t("a").nb(k, bx).t("de").nb(m, o).t("chacune.").t("Combien en a-t-" + p.il + " en tout ?");
    var e = exMul(m, k, ph); e.d = { a: m, b: k };
    e.dis[0] = [I(k + m), "Tu as additionné le nombre de boîtes et le contenu d'une boîte : il faut ajouter " + m + " autant de fois qu'il y a de boîtes."];
    e.met = k + " boîtes de " + m + " : " + m + " × " + k + " = " + v + " " + pl(v, o[0], o[1]) + ".";
    return e;
  });
  def("pb_partage", "probleme_partage", 1, 3, "Problème : partage équitable", function (R, n) {
    var o = nomObj(R), k = R.i(2, n === 1 ? 5 : 9), q = R.i(2, n === 1 ? 5 : n === 2 ? 9 : 15), a = k * q;
    var ph = new Ph().t("On partage").nb(a, o).t("entre").nb(k, ["enfant", "enfants", 0]).t(".").t("Combien chacun en reçoit-il ?");
    var e = { ph: ph, rep: I(q), d: { a: a, b: k },
      dis: [[I(a - k), "Tu as soustrait : partager, c'est diviser en parts égales."], [I(q + 1), "Vérifie : " + (q + 1) + " × " + k + " = " + (q + 1) * k + ", c'est plus que " + a + "."], [I(a * k), "Tu as multiplié au lieu de diviser."], [I(q - 1), "Vérifie : " + (q - 1) + " × " + k + " = " + (q - 1) * k + ", il en resterait."]],
      ind: ["Partager équitablement, c'est diviser : " + a + " ÷ " + k + ".", "Cherche dans la table de " + k + " : " + k + " × ? = " + a + ".", encadre(I(q))],
      met: a + " ÷ " + k + " = " + q + " car " + k + " × " + q + " = " + a + ". Chaque enfant reçoit " + q + " " + pl(q, o[0], o[1]) + "." };
    return e;
  });
  def("pb_partage_reste", "probleme_partage", 3, 4, "Problème : partage avec reste", function (R, n) {
    var o = nomObj(R), k = R.i(3, 9), q = R.i(2, n === 3 ? 9 : 20), r = R.i(1, k - 1), a = k * q + r;
    var ph = new Ph().t("On partage équitablement").nb(a, o).t("entre").nb(k, ["enfant", "enfants", 0]).t(", chacun en reçoit le plus possible.", ", chacun en reçoit le plus possible.").t("Combien en reste-t-il ?");
    return { ph: ph, rep: I(r), d: { a: a, b: k },
      dis: [[I(q), "C'est ce que reçoit chaque enfant, pas ce qui reste."], [I(k - r), "Tu as calculé ce qui manque pour faire un tour de plus."], [I(0), "Le partage ne tombe pas juste : " + k + " × " + q + " = " + k * q + ", pas " + a + "."]],
      ind: ["Cherche combien chacun peut recevoir : le plus grand multiple de " + k + " sous " + a + ".", k + " × " + q + " = " + k * q + ".", "Le reste, c'est " + a + " − " + k * q + "."],
      met: a + " = " + k + " × " + q + " + " + r + " : chaque enfant reçoit " + q + " " + pl(q, o[0], o[1]) + " et il en reste " + r + "." };
  });

  /* ======================= PROBLÈMES ADULTES ======================= */
  var ARTICLES = [["Un blouson", 0], ["Une lampe", 1], ["Un vélo", 0], ["Une montre", 1], ["Un sac", 0], ["Une veste", 1], ["Un casque audio", 0], ["Une console", 1]];
  def("pv_remise", "probleme_remise", 5, 7, "Prix après remise", function (R, n) {
    var art = R.p(ARTICLES), p = n === 5 ? R.p([10, 20, 25, 50]) : R.p([10, 15, 20, 25, 30, 35, 40, 12, 5]), x; do { x = n === 5 ? R.i(2, 50) * 10 : R.i(15, 600); } while (n === 5 && (x * (100 - p)) % 100);
    var v = Q(x * (100 - p), 100), rem = Q(x * p, 100);
    var ph = new Ph().t(art[0] + " coûte").eur(x * 100).t(".").t("Après une remise de").n(p).t("pour cent,", "%,").t("quel est son prix ?");
    return { ph: ph, rep: v, fmt: "eur", unite: "€", d: { x: x, p: p },
      dis: [[rem, "C'est le montant de la remise, pas le nouveau prix."], [I(x - p), "Tu as retiré " + p + " euros au lieu de " + p + " %."], [Q(x * (100 + p), 100), "Tu as augmenté le prix au lieu de le baisser."]],
      ind: ["Calcule d'abord la remise : " + p + " % de " + x + " €.", "Remise : " + fmtQ(rem, "eur") + " €.", "Retire la remise du prix de départ."],
      met: "Remise : " + x + " × " + p + " ÷ 100 = " + fmtQ(rem, "eur") + " €. Nouveau prix : " + x + " − " + fmtQ(rem, "eur") + " = " + fmtQ(v, "eur") + " €. (Ou : " + x + " × " + fmtQ(Q(100 - p, 100)) + ".)" };
  });
  var VEHICULES = [["Une voiture", 1, [50, 60, 70, 80, 90, 100, 110, 120, 130]], ["Un camion", 0, [50, 60, 70, 80, 90]], ["Un train", 0, [80, 100, 120, 150, 160, 200, 240, 300]], ["Une cycliste", 1, [12, 15, 18, 20, 24, 30]], ["Un car", 0, [60, 70, 80, 90]]];
  def("pv_distance", "probleme_vitesse", 5, 7, "Distance avec vitesse et durée", function (R, n) {
    var ve = R.p(VEHICULES), v, m, k = 0; do { v = R.p(ve[2]); m = n === 5 ? 30 * R.i(1, 8) : n === 6 ? 15 * R.i(1, 16) : 5 * R.i(2, 48); k++; } while (((v * m) % 60 || m % 60 === 0 && n > 5) && k < 200);
    if ((v * m) % 60) { v = 60; }
    var dist = v * m / 60, h = Math.floor(m / 60), mn = m % 60;
    var ph = new Ph().t(ve[0] + " roule à").n(v).t("kilomètres par heure", "km/h").t("pendant").duree(m).t(", à vitesse constante.", ", à vitesse constante.").t("Quelle distance parcourt-" + (ve[1] ? "elle" : "il") + " ?");
    var dis = [[I(v * h || v), "Tu n'as pas tenu compte des minutes : " + mn + " minutes, c'est " + fmtQ(Q(mn, 60), "frac") + " d'heure."]];
    if (mn) dis.unshift([Q(v * (h * 100 + mn), 100), "Tu as écrit " + duree(m) + " comme " + h + "," + (mn < 10 ? "0" : "") + mn + " heure : une heure fait soixante minutes, pas cent. " + mn + " min = " + fmtQ(Q(mn, 60)) + " h."]);
    dis.push([I(v * m), "Tu as multiplié la vitesse par des minutes : la vitesse est en kilomètres par HEURE."]);
    return { ph: ph, rep: I(dist), unite: "km", d: { v: v, m: m },
      dis: dis, ind: ["Distance = vitesse × durée, avec la durée en heures.", duree(m) + " = " + fmtQ(Q(m, 60)) + " h (" + m + " minutes ÷ 60).", "En une heure : " + v + " km ; en " + m + " minutes : " + v + " × " + m + " ÷ 60."],
      met: "Durée : " + m + " min = " + fmtQ(Q(m, 60)) + " h. Distance = " + v + " × " + fmtQ(Q(m, 60)) + " = " + chif(dist) + " km. (Ou : " + v + " km en 60 min, donc " + fmtQ(Q(v, 60)) + " km par minute, × " + m + ".)" };
  });
  def("pv_duree", "probleme_vitesse", 6, 8, "Durée d'un trajet", function (R) {
    var ve = R.p(VEHICULES), v, m, k = 0; do { v = R.p(ve[2]); m = 10 * R.i(3, 30); k++; } while ((v * m) % 60 && k < 200); if ((v * m) % 60) { v = 60; }
    var dist = v * m / 60, hdec = Q(dist, v), h = Math.floor(m / 60), mn = m % 60;
    var ph = new Ph().t(ve[0] + " parcourt").nb(dist, ["kilomètre", "kilomètres", 0]).t("à").n(v).t("kilomètres par heure.", "km/h.").t("Combien de minutes dure le trajet ?");
    ph.c = ph.c.map(function (s) { return s.replace(/kilomètres?$/, "km"); });
    var dis = [[I(Math.round(qv(hdec) * 100)), "Tu as converti les heures en minutes en multipliant par 100 : une heure fait soixante minutes."]];
    if (hdec.d !== 1 && nbDec(hdec) >= 1 && nbDec(hdec) <= 2) dis.unshift([I(h * 60 + Math.round((qv(hdec) - h) * 100)), "Tu as lu " + fmtQ(hdec) + " h comme " + h + " h " + Math.round((qv(hdec) - h) * 100) + " min : la partie décimale est une fraction d'heure (×60)."]);
    dis.push([qd(I(dist), I(v)), "C'est la durée en heures : la question demande des minutes."]);
    return { ph: ph, rep: I(m), unite: "min", d: { dist: dist, v: v },
      dis: dis, ind: ["Durée = distance ÷ vitesse (en heures).", "Durée : " + dist + " ÷ " + v + " = " + fmtQ(hdec) + " h.", "Convertis en minutes : × 60."],
      met: "Durée = " + dist + " ÷ " + v + " = " + fmtQ(hdec) + " h = " + fmtQ(hdec) + " × 60 = " + m + " min" + (h ? " (soit " + duree(m) + ")" : "") + "." };
  });
  def("pv_vitesse", "probleme_vitesse", 7, 8, "Vitesse moyenne", function (R) {
    var ve = R.p(VEHICULES), v, m, k = 0; do { v = R.p(ve[2]); m = 15 * R.i(2, 16); k++; } while (((v * m) % 60 || m % 60 === 0) && k < 200); if ((v * m) % 60) { v = 60; m = 90; }
    var dist = v * m / 60, h = Math.floor(m / 60), mn = m % 60;
    var ph = new Ph().t(ve[0] + " parcourt").nb(dist, ["kilomètre", "kilomètres", 0]).t("en").duree(m).t(".").t("Quelle est sa vitesse moyenne en kilomètres par heure ?", "Quelle est sa vitesse moyenne en km/h ?");
    ph.c = ph.c.map(function (s) { return s.replace(/kilomètres?$/, "km"); });
    var dis = [[I(dist), "C'est la distance, pas la vitesse."], [Q(dist, m), "C'est la vitesse en kilomètres par minute : multiplie par 60."]];
    if (h && mn) dis.unshift([Q(dist * 100, h * 100 + mn), "Tu as écrit " + duree(m) + " comme " + h + "," + mn + " h : " + mn + " minutes valent " + fmtQ(Q(mn, 60)) + " h."]);
    return { ph: ph, rep: I(v), unite: "km/h", d: { dist: dist, m: m },
      dis: dis, ind: ["Vitesse = distance ÷ durée (en heures).", "Durée : " + duree(m) + " = " + fmtQ(Q(m, 60)) + " h.", "Calcule " + dist + " ÷ " + fmtQ(Q(m, 60)) + "."],
      met: "Durée : " + m + " min = " + fmtQ(Q(m, 60)) + " h. Vitesse = " + dist + " ÷ " + fmtQ(Q(m, 60)) + " = " + v + " km/h." };
  });

  /* ======================= VIE QUOTIDIENNE ======================= */
  var ACHATS = [["un pain", "pains", 0, [90, 150]], ["une baguette", "baguettes", 1, [95, 130]], ["un croissant", "croissants", 0, [95, 140]], ["un cahier", "cahiers", 0, [150, 400]], ["une bouteille de jus", "bouteilles de jus", 1, [120, 350]], ["un magazine", "magazines", 0, [250, 690]], ["une glace", "glaces", 1, [200, 450]], ["un stylo", "stylos", 0, [80, 250]]];
  function prixAuHasard(R, n, a) { var c = R.i(a[3][0], a[3][1]); if (n === 2) return Math.max(1, Math.round(c / 100)) * 100; if (n === 3) return Math.round(c / 5) * 5; return c; }
  function phArticle(ph, q, a, prix) { if (q === 1) ph.t(a[0]); else ph.n(q, a[2]).t(a[1]); ph.t("à"); ph.eur(prix); if (q > 1) ph.t("pièce"); return ph; }
  def("vq_monnaie", "vie_quotidienne", 2, 5, "Rendre la monnaie", function (R, n) {
    var p = qui(R), it = R.m(ACHATS).slice(0, n === 2 ? 1 : 2).map(function (a) { return [a, R.i(1, n === 2 ? 3 : 3), prixAuHasard(R, n, a)]; }), tot = 0;
    it.forEach(function (x) { tot += x[1] * x[2]; }); var billet = [500, 1000, 2000, 5000].filter(function (b) { return b > tot; })[0] || 10000, rend = billet - tot;
    var ph = new Ph().t(p.nom).t("achète"); it.forEach(function (x, i) { if (i) ph.t("et"); phArticle(ph, x[1], x[0], x[2]); });
    ph.t(".").t(p.Il + " paie avec un billet de").eur(billet).t(".").t("Combien lui rend-on ?");
    var uni = 0; it.forEach(function (x) { uni += x[2]; });
    var dis = [[Q(tot, 100), "C'est le prix total des achats, pas la monnaie rendue."], [Q(rend + 100, 100), "Un euro de trop : vérifie la retenue dans la soustraction."], [Q(Math.max(5, rend - 100), 100), "Un euro de moins : vérifie la soustraction."]];
    if (uni !== tot) dis.unshift([Q(billet - uni, 100), "Tu as compté chaque article une seule fois : il faut multiplier par la quantité achetée."]);
    return { ph: ph, rep: Q(rend, 100), fmt: "eur", unite: "€", d: { billet: billet, it: it.map(function (x) { return [x[1], x[2]]; }) }, dis: dis,
      ind: ["Calcule d'abord le prix total des achats.", "Total : " + it.map(function (x) { return x[1] + " × " + fmtQ(Q(x[2], 100), "eur") + " €"; }).join(" + ") + " = " + fmtQ(Q(tot, 100), "eur") + " €.", "Monnaie rendue = billet − total. Complète jusqu'à " + billet / 100 + " €."],
      met: "Total : " + fmtQ(Q(tot, 100), "eur") + " €. Monnaie : " + billet / 100 + " − " + fmtQ(Q(tot, 100), "eur") + " = " + fmtQ(Q(rend, 100), "eur") + " €. Astuce : on complète, comme le fait la caissière." };
  });
  var MARCHE = [["kilos de pommes", "kilo de pommes", [150, 350]], ["kilos de tomates", "kilo de tomates", [200, 450]], ["kilos de cerises", "kilo de cerises", [500, 900]], ["litres de lait", "litre de lait", [90, 150]], ["mètres de tissu", "mètre de tissu", [400, 1200]]];
  def("vq_courses", "vie_quotidienne", 3, 6, "Faire les courses", function (R, n) {
    var p = qui(R), L = R.m(MARCHE).slice(0, n <= 4 ? 1 : 2).map(function (a) { var c = R.i(a[2][0], a[2][1]); c = n === 3 ? Math.round(c / 50) * 50 : n === 4 ? Math.round(c / 10) * 10 : c; return [a, R.i(2, 6), c]; }), tot = 0, uni = 0;
    L.forEach(function (x) { tot += x[1] * x[2]; uni += x[2]; });
    var ph = new Ph().t("Au marché,").t(p.nom).t("achète");
    L.forEach(function (x, i) { if (i) ph.t("et"); ph.n(x[1]).t(x[0][0]).t("à").eur(x[2]).t("le " + x[0][1].split(" ")[0]); });
    ph.t(".").t("Combien paie-t-" + p.il + " ?");
    var dis = [[Q(uni, 100), "Tu as oublié de multiplier chaque prix par la quantité."], [Q(tot + 100, 100), "Un euro de trop : vérifie les retenues."]];
    if (L.length > 1) dis.unshift([Q(L[0][1] * L[0][2], 100), "Tu as oublié le deuxième achat."]); else dis.push([Q(L[0][2] * (L[0][1] + 1), 100), "Une unité de trop : relis la quantité."]);
    return { ph: ph, rep: Q(tot, 100), fmt: "eur", unite: "€", d: { L: L.map(function (x) { return [x[1], x[2]]; }) }, dis: dis,
      ind: ["Pour chaque produit : quantité × prix d'une unité.", L.map(function (x) { return x[1] + " × " + fmtQ(Q(x[2], 100), "eur") + " = " + fmtQ(Q(x[1] * x[2], 100), "eur") + " €"; }).join(" ; ") + ".", L.length > 1 ? "Additionne les montants." : "C'est déjà le total."],
      met: L.map(function (x) { return x[1] + " × " + fmtQ(Q(x[2], 100), "eur") + " = " + fmtQ(Q(x[1] * x[2], 100), "eur") + " €"; }).join(" ; ") + ". Total : " + fmtQ(Q(tot, 100), "eur") + " €." };
  });
  var RECETTES = [["de farine", "g", "grammes", [100, 500]], ["de sucre", "g", "grammes", [50, 250]], ["de beurre", "g", "grammes", [40, 200]], ["de lait", "cL", "centilitres", [20, 80]], ["de chocolat", "g", "grammes", [60, 300]]];
  def("vq_recette", "vie_quotidienne", 4, 6, "Adapter une recette", function (R, n) {
    var ing = R.p(RECETTES), p1, p2, g, k = 0; do { p1 = R.p([2, 3, 4, 6, 8]); p2 = R.p([2, 3, 4, 5, 6, 8, 10, 12]); g = R.i(ing[3][0] / 10, ing[3][1] / 10) * 10; k++; } while ((p1 === p2 || (g * p2) % p1 || (n === 4 && p2 % p1 && p1 % p2)) && k < 300);
    if ((g * p2) % p1 || p1 === p2) { p1 = 4; p2 = 6; g = 200; }
    var v = g * p2 / p1, pers = ["personne", "personnes", 1];
    var ph = new Ph().t("Pour").nb(p1, pers).t(", une recette demande", ", une recette demande").n(g).t(ing[2] + " " + ing[0] + ".", ing[1] + " " + ing[0] + ".").t("Quelle quantité faut-il pour").nb(p2, pers).t("?");
    return { ph: ph, rep: I(v), unite: ing[1], d: { g: g, p1: p1, p2: p2 },
      dis: [[I(g + (p2 - p1)), "Tu as ajouté le nombre de personnes en plus : il faut garder la même quantité PAR personne."], [I(g * p2), "Tu as multiplié sans diviser par " + p1 + "."], [I(Math.round(g * p1 / p2)), "Tu as fait le rapport à l'envers."]],
      ind: ["Calcule la quantité pour une personne.", "Pour une personne : " + g + " ÷ " + p1 + " = " + fmtQ(Q(g, p1)) + " " + ing[1] + ".", "Multiplie par " + p2 + "."],
      met: "Pour une personne : " + g + " ÷ " + p1 + " = " + fmtQ(Q(g, p1)) + " " + ing[1] + ". Pour " + p2 + " : " + fmtQ(Q(g, p1)) + " × " + p2 + " = " + v + " " + ing[1] + "." };
  });
  var EVTS = [["Un film commence", "se termine-t-il", 0], ["Un match commence", "se termine-t-il", 0], ["Une randonnée commence", "se termine-t-elle", 1], ["Un spectacle commence", "se termine-t-il", 0], ["Un trajet en train part", "arrive-t-il", 0]];
  def("vq_horaire", "vie_quotidienne", 2, 6, "Horaires", function (R, n) {
    var e = R.p(EVTS), deb, du;
    if (n === 2) { deb = 60 * R.i(8, 18); du = 60 * R.i(1, 3); } else if (n === 3) { deb = 30 * R.i(16, 38); du = 30 * R.i(1, 6); } else { do { deb = 5 * R.i(96, 228); du = 5 * R.i(7, 40); } while ((deb % 60) + (du % 60) < 60 && n >= 5); }
    var fin = deb + du; if (fin >= 24 * 60) { deb -= 120; fin -= 120; }
    var ph = new Ph().t(e[0] + " à").heure(deb).t("et dure").duree(du).t(".").t("À quelle heure " + e[1] + " ?");
    var dis = [[deb + Math.floor(du / 60) * 60, "Tu as oublié d'ajouter les minutes de la durée."], [fin + 60, "Une heure de trop."], [fin - 60, "Une heure de moins : vérifie quand les minutes dépassent soixante."]];
    if ((deb % 60) + (du % 60) >= 60) dis.unshift([fin - 60, "Tu as oublié d'ajouter une heure quand les minutes ont dépassé soixante."]);
    return { ph: ph, rep: fin, k: "heure", d: { deb: deb, du: du }, dis: dis,
      ind: ["Ajoute d'abord les heures, puis les minutes.", hm(deb) + " + " + Math.floor(du / 60) + " h = " + hm(deb + Math.floor(du / 60) * 60) + ".", (du % 60 ? "Ajoute " + du % 60 + " min ; si on dépasse 60 minutes, on passe à l'heure suivante." : "Il n'y a pas de minutes à ajouter.")],
      met: hm(deb) + " + " + duree(du) + " : " + hm(deb) + " + " + Math.floor(du / 60) + " h = " + hm(deb + Math.floor(du / 60) * 60) + ", puis + " + du % 60 + " min = " + hm(fin) + ". Rappel : 60 minutes font une heure." };
  });
  def("vq_duree_entre", "vie_quotidienne", 3, 6, "Durée entre deux horaires", function (R, n) {
    var h1, h2; do { h1 = (n === 3 ? 15 : 5) * R.i(n === 3 ? 28 : 84, n === 3 ? 72 : 216); h2 = h1 + (n === 3 ? 15 : 5) * R.i(n === 3 ? 2 : 5, n === 3 ? 12 : 48); } while (h2 >= 24 * 60 || (n >= 4 && h2 % 60 >= h1 % 60));
    var d = h2 - h1, dec = (Math.floor(h2 / 60) * 100 + h2 % 60) - (Math.floor(h1 / 60) * 100 + h1 % 60);
    var ph = new Ph().t("Le car part à").heure(h1).t("et arrive à").heure(h2).t(".").t("Combien de minutes dure le voyage ?");
    var dis = [[I(d + 60), "Une heure de trop : vérifie ton calcul."], [I(d - 10), "Recompte les minutes."]]; if (dec !== d) dis.unshift([I(dec), "Tu as soustrait les horaires comme des nombres ordinaires : une heure contient soixante minutes, pas cent."]);
    return { ph: ph, rep: I(d), unite: "min", d: { h1: h1, h2: h2 }, dis: dis,
      ind: ["Va d'abord de " + hm(h1) + " jusqu'à l'heure pile suivante.", "De " + hm(h1) + " à " + hm(Math.ceil(h1 / 60) * 60) + " : " + (Math.ceil(h1 / 60) * 60 - h1) + " min.", "Puis compte les heures entières et les minutes restantes jusqu'à " + hm(h2) + "."],
      met: "De " + hm(h1) + " à " + hm(h2) + " : " + duree(d) + ", soit " + d + " minutes." };
  });

  /* ======================= PROPORTIONNALITÉ ======================= */
  var PRODUITS = [["kilos de pommes", "kilo", "kg"], ["kilos de cerises", "kilo", "kg"], ["cahiers", "cahier", ""], ["litres d'huile", "litre", "L"], ["mètres de corde", "mètre", "m"]];
  def("prop_prix", "proportionnalite", 4, 6, "Prix proportionnel", function (R, n) {
    var pr = R.p(PRODUITS), a, b, u, k = 0; do { a = R.i(2, 8); b = R.i(2, 12); u = n === 4 ? R.i(1, 9) * 100 : n === 5 ? R.i(4, 60) * 25 : R.i(30, 600) * 5; k++; } while ((a === b || (n === 6 && (a * u) % 100)) && k < 100); if (a === b) b = a + 1;
    var p = a * u, v = b * u;
    var ph = new Ph().n(a, false).t(pr[0] + " coûtent", (pr[2] ? pr[2] + " " + pr[0].replace(/^\S+ /, "") : pr[0]) + " coûtent").eur(p).t(".").t("Combien coûtent").n(b).t(pr[0].split(" ")[0] + " au même prix ?", (pr[2] || pr[0]) + " au même prix ?");
    return { ph: ph, rep: Q(v, 100), fmt: "eur", unite: "€", d: { a: a, p: p, b: b },
      dis: [[Q(p + (b - a) * 100, 100), "Tu as ajouté la différence de quantité au prix : ce n'est pas proportionnel."], [Q(p * b, 100), "Tu as multiplié par " + b + " sans diviser par " + a + "."], [Q(u, 100), "C'est le prix d'un seul : multiplie-le par " + b + "."]],
      ind: ["Cherche d'abord le prix d'une unité.", "Prix d'une unité : " + fmtQ(Q(p, 100), "eur") + " ÷ " + a + " = " + fmtQ(Q(u, 100), "eur") + " €.", "Multiplie par " + b + "."],
      met: "Prix unitaire : " + fmtQ(Q(p, 100), "eur") + " ÷ " + a + " = " + fmtQ(Q(u, 100), "eur") + " €. Pour " + b + " : " + fmtQ(Q(u, 100), "eur") + " × " + b + " = " + fmtQ(Q(v, 100), "eur") + " €." };
  });
  def("prop_regle3", "proportionnalite", 5, 7, "Règle de trois", function (R, n) {
    var c = R.p([["Une voiture consomme", "litres d'essence pour", "kilomètres", "Combien en consomme-t-elle pour", "L"], ["Une imprimante imprime", "pages en", "minutes", "Combien en imprime-t-elle en", "pages"], ["Un robinet remplit", "litres d'eau en", "minutes", "Combien en remplit-il en", "L"]]);
    var a, x, b, k = 0; do { a = c[2] === "kilomètres" ? 100 : R.i(2, 12); x = c[2] === "kilomètres" ? R.i(4, 9) : R.i(10, 90); b = c[2] === "kilomètres" ? 50 * R.i(1, 12) : R.i(2, 30); k++; } while (((x * b) % a || a === b || (n === 5 && b % a && a % b)) && k < 300);
    if ((x * b) % a) { a = 4; x = 20; b = 6; }
    var v = x * b / a;
    var ph = new Ph().t(c[0]).n(x).t(c[1]).n(a).t(c[2] + ".").t(c[3]).n(b).t(c[2] + " ?");
    return { ph: ph, rep: I(v), unite: c[4], d: { a: a, x: x, b: b },
      dis: [[I(x + b - a), "Tu as ajouté l'écart : dans une situation proportionnelle, on multiplie, on n'ajoute pas."], [I(x * b), "Tu as oublié de diviser par " + a + "."], [Q(x * a, b), "Tu as fait le rapport à l'envers."]],
      ind: ["Ramène-toi à une unité : combien pour un seul ?", "Pour une unité : " + x + " ÷ " + a + " = " + fmtQ(Q(x, a)) + ".", "Multiplie par " + b + "."],
      met: x + " pour " + a + ", donc " + fmtQ(Q(x, a)) + " pour un, donc " + fmtQ(Q(x, a)) + " × " + b + " = " + v + " pour " + b + "." };
  });
  def("prop_echelle", "proportionnalite", 6, 8, "Échelles", function (R, n) {
    var e = R.p([250, 500, 1000, 2000, 5000]), cm = R.i(2, 20), mReel = e * cm, km = Q(mReel, 1000), inverse = n === 8 && R.c(0.5);
    if (inverse) {
      var ph2 = new Ph().t("Sur une carte, un centimètre représente").nb(e, ["mètre", "mètres", 0]).t(".").t("Deux villages sont à").dec(km).t(qv(km) >= 2 ? "kilomètres l'un de l'autre." : "kilomètre l'un de l'autre.", "km l'un de l'autre.").t("Combien de centimètres les séparent sur la carte ?");
      return { ph: ph2, rep: I(cm), unite: "cm", d: { e: e, km: qv(km), inv: 1 },
        dis: [[Q(mReel, 100), "Tu as converti en mètres mais pas divisé par l'échelle."], [Q(cm * 10, 1), "Un rang de trop : vérifie la conversion kilomètres → mètres."], [Q(mReel, e * 10), "Un rang de moins : 1 km = 1 000 m."]],
        ind: ["Convertis la distance réelle en mètres.", fmtQ(km) + " km = " + chif(mReel) + " m.", "Chaque centimètre représente " + e + " m : divise par " + e + "."],
        met: fmtQ(km) + " km = " + chif(mReel) + " m ; " + chif(mReel) + " ÷ " + e + " = " + cm + " cm sur la carte." };
    }
    var ph = new Ph().t("Sur une carte, un centimètre représente").nb(e, ["mètre", "mètres", 0]).t(".").t("Deux villages sont à").nb(cm, ["centimètre", "centimètres", 0]).t("l'un de l'autre sur la carte.").t("Quelle est la distance réelle en kilomètres ?", "Quelle est la distance réelle en km ?");
    return { ph: ph, rep: km, unite: "km", d: { e: e, cm: cm },
      dis: [[I(mReel), "C'est la distance en mètres : la question demande des kilomètres (÷ 1 000)."], [Q(mReel, 100), "Pour passer des mètres aux kilomètres, on divise par 1 000, pas par 100."], [Q(mReel, 10000), "Tu as divisé par 10 000 : 1 km = 1 000 m."]],
      ind: ["Un centimètre sur la carte = " + e + " m en vrai.", cm + " cm sur la carte = " + cm + " × " + e + " = " + chif(mReel) + " m.", "Convertis en kilomètres : ÷ 1 000."],
      met: cm + " × " + e + " = " + chif(mReel) + " m = " + fmtQ(km) + " km." };
  });

  /* ======================= PROBABILITÉS ======================= */
  var COUL = [["rouge", "rouges"], ["bleue", "bleues"], ["verte", "vertes"], ["jaune", "jaunes"], ["noire", "noires"]];
  def("proba_sac", "probabilites", 5, 6, "Tirage dans un sac", function (R, n) {
    var cs = R.m(COUL).slice(0, n === 5 ? 2 : 3), nb = cs.map(function () { return R.i(1, 9); }), t = nb.reduce(function (s, x) { return s + x; }, 0), i = R.i(0, cs.length - 1), r = nb[i];
    var ph = new Ph().t("Un sac contient"); cs.forEach(function (c, j) { if (j === cs.length - 1) ph.t("et"); else if (j) ph.t(","); ph.n(nb[j], true).t(nb[j] >= 2 ? "boules " + c[1] : "boule " + c[0]); });
    ph.t(".").t("On tire une boule au hasard.").t("Quelle est la probabilité qu'elle soit " + cs[i][0] + " ?");
    var autres = t - r, dis = [[Q(1, t), "C'est la probabilité de tirer UNE boule précise : il y a " + r + " boule" + (r > 1 ? "s" : "") + " " + cs[i][1] + "."]];
    if (autres) dis.unshift([Q(r, autres), "Tu as divisé par le nombre des autres boules : il faut diviser par le nombre TOTAL de boules (" + t + ")."], [Q(autres, t), "C'est la probabilité de NE PAS tirer une boule " + cs[i][0] + "."]);
    dis.push([Q(r, t + 1), "Recompte le nombre total de boules."]);
    return { ph: ph, rep: Q(r, t), fmt: "frac", d: { r: r, t: t }, dis: dis,
      ind: ["Probabilité = nombre de cas favorables ÷ nombre de cas possibles.", "Il y a " + t + " boules en tout.", "Il y a " + r + " boule" + (r > 1 ? "s" : "") + " " + cs[i][1] + "."],
      met: "Cas favorables : " + r + ". Cas possibles : " + nb.join(" + ") + " = " + t + ". Probabilité = " + r + "/" + t + (qeq(Q(r, t), { n: r, d: t }) ? "" : " = " + fmtQ(Q(r, t), "frac")) + "." };
  });
  var EVDE = [["un nombre pair", [2, 4, 6]], ["un nombre impair", [1, 3, 5]], ["un multiple de trois", [3, 6]], ["un six", [6]], ["un nombre premier", [2, 3, 5]], ["un nombre plus grand que quatre", [5, 6]], ["un nombre plus petit que trois", [1, 2]], ["au moins deux", [2, 3, 4, 5, 6]], ["un nombre plus grand que un", [2, 3, 4, 5, 6]]];
  def("proba_de", "probabilites", 5, 7, "Lancer de dé", function (R) {
    var ev = R.p(EVDE), k = ev[1].length;
    var ph = new Ph().t("On lance un dé à six faces bien équilibré.").t("Quelle est la probabilité d'obtenir " + ev[0] + " ?");
    return { ph: ph, rep: Q(k, 6), fmt: "frac", d: { k: k, ev: ev[1] },
      dis: [[Q(1, k === 1 ? 2 : k), "Tu as mis le nombre de cas favorables au dénominateur : il faut diviser par 6 (les six faces)."], [Q(6 - k, 6), "C'est la probabilité de l'événement contraire."], [Q(k === 1 ? 2 : k - 1, 6), "Recompte les faces favorables : " + ev[1].join(", ") + "."]],
      ind: ["Il y a six faces, toutes aussi probables.", "Faces favorables : " + ev[1].join(", ") + ".", "Probabilité = favorables ÷ 6, puis simplifie."],
      met: "Faces favorables : " + ev[1].join(", ") + " (" + k + "). Probabilité = " + k + "/6" + (pg(k, 6) > 1 ? " = " + fmtQ(Q(k, 6), "frac") : "") + "." };
  });
  def("proba_deux", "probabilites", 7, 8, "Deux épreuves", function (R) {
    var t = R.p(["pieces", "des", "sac"]);
    if (t === "pieces") { var ph = new Ph().t("On lance deux pièces de monnaie.").t("Quelle est la probabilité d'obtenir deux fois pile ?");
      return { ph: ph, rep: Q(1, 4), fmt: "frac", d: { t: t }, dis: [[Q(1, 2), "C'est la probabilité pour UNE pièce : pour deux pièces, on multiplie les probabilités."], [Q(1, 3), "Il y a quatre issues, pas trois : pile-pile, pile-face, face-pile, face-face."], [Q(2, 4), "Une seule issue sur quatre donne deux fois pile."]],
        ind: ["Liste toutes les issues possibles.", "Issues : PP, PF, FP, FF.", "Une seule est favorable."], met: "Quatre issues également probables : PP, PF, FP, FF. Une seule favorable : 1/4 (= 1/2 × 1/2)." }; }
    if (t === "des") { var s = R.i(2, 12), k = 6 - Math.abs(7 - s); var ph2 = new Ph().t("On lance deux dés à six faces et on additionne les résultats.").t("Quelle est la probabilité d'obtenir").n(s).t("?");
      return { ph: ph2, rep: Q(k, 36), fmt: "frac", d: { t: t, s: s }, dis: [[Q(k, 12), "Il y a trente-six résultats possibles (6 × 6), pas douze."], [Q(1, 11), "Les sommes de 2 à 12 ne sont pas toutes aussi probables."], [Q(k === 1 ? 2 : k - 1, 36), "Recompte les couples qui donnent " + s + "."]],
        ind: ["Avec deux dés, il y a 6 × 6 = 36 couples possibles.", "Compte les couples (dé 1, dé 2) dont la somme fait " + s + ".", "Il y en a " + k + "."], met: k + " couple" + (k > 1 ? "s" : "") + " sur 36 donnent " + s + " : probabilité " + k + "/36" + (pg(k, 36) > 1 ? " = " + fmtQ(Q(k, 36), "frac") : "") + "." }; }
    var r = R.i(1, 6), b = R.i(1, 6), tt = r + b, pr = Q(r * r, tt * tt);
    var ph3 = new Ph().t("Un sac contient").n(r, true).t(r >= 2 ? "boules rouges" : "boule rouge").t("et").n(b, true).t(b >= 2 ? "boules bleues." : "boule bleue.").t("On tire une boule, on la remet, puis on en tire une deuxième.").t("Quelle est la probabilité de tirer deux boules rouges ?");
    return { ph: ph3, rep: pr, fmt: "frac", d: { t: t, r: r, b: b }, dis: [[Q(2 * r, tt), "Tu as additionné les probabilités : pour deux tirages successifs, on les multiplie."], [Q(r, tt), "C'est la probabilité pour un seul tirage."], [Q(r * r, tt * (tt - 1) || 1), "On remet la boule : le nombre total ne change pas."]],
      ind: ["Probabilité de rouge à un tirage : " + r + "/" + tt + ".", "La boule est remise : le deuxième tirage est identique.", "Multiplie les deux probabilités."], met: r + "/" + tt + " × " + r + "/" + tt + " = " + r * r + "/" + tt * tt + (pg(r * r, tt * tt) > 1 ? " = " + fmtQ(pr, "frac") : "") + "." };
  });

  /* ======================= STATISTIQUES ======================= */
  function phListe(ph, L) { L.forEach(function (x, i) { if (i === L.length - 1 && i) ph.t("et"); else if (i) ph.t(","); ph.n(x); }); return ph; }
  def("stat_moyenne", "statistiques", 3, 6, "Moyenne", function (R, n) {
    var k = n === 3 ? 3 : n === 4 ? 4 : n === 5 ? 5 : R.p([2, 4, 5]), L, s, kk = 0;
    do { L = []; for (var i = 0; i < k; i++) L.push(R.i(2, n <= 4 ? 20 : 100)); s = L.reduce(function (a, b) { return a + b; }, 0); kk++; } while (((n < 6 && s % k) || (n === 6 && s % k === 0)) && kk < 300);
    if (n < 6 && s % k) { L[0] += k - s % k; s = L.reduce(function (a, b) { return a + b; }, 0); }
    var m = Q(s, k), tri = L.slice().sort(function (a, b) { return a - b; });
    var dis = [[I(s), "C'est la somme : il faut encore la diviser par le nombre de valeurs (" + k + ")."], [Q(s, k + 1), "Tu as divisé par " + (k + 1) + " : il y a " + k + " valeurs."]];
    if (k % 2) dis.push([I(tri[(k - 1) / 2]), "C'est la médiane (la valeur du milieu), pas la moyenne."]); dis.push([Q(s, k - 1), "Tu as divisé par " + (k - 1) + " : il y a " + k + " valeurs."]);
    return { ph: phListe(new Ph().t("Quelle est la moyenne de"), L).t("?"), rep: m, d: { L: L }, dis: dis,
      ind: ["Moyenne = somme des valeurs ÷ nombre de valeurs.", "Somme : " + L.join(" + ") + " = " + s + ".", "Divise par " + k + "."],
      met: "Somme : " + L.join(" + ") + " = " + s + ". Moyenne : " + s + " ÷ " + k + " = " + fmtQ(m) + "." };
  });
  def("stat_mediane", "statistiques", 5, 7, "Médiane", function (R, n) {
    var k = n === 7 ? R.p([6, 7]) : 5, L = [], kk = 0; while (L.length < k && kk++ < 500) { var x = R.i(1, 40); if (L.indexOf(x) < 0) L.push(x); }
    var tri = L.slice().sort(function (a, b) { return a - b; }), med = k % 2 ? I(tri[(k - 1) / 2]) : Q(tri[k / 2 - 1] + tri[k / 2], 2), s = L.reduce(function (a, b) { return a + b; }, 0);
    if (tri.join() === L.join()) { L.reverse(); var t0 = L[0]; L[0] = L[1]; L[1] = t0; }
    var mil = k % 2 ? I(L[(k - 1) / 2]) : Q(L[k / 2 - 1] + L[k / 2], 2);
    var dis = [[mil, "Tu as pris la valeur du milieu sans ranger la série dans l'ordre."], [Q(s, k), "C'est la moyenne, pas la médiane."]];
    if (!(k % 2)) dis.push([I(tri[k / 2]), "Avec un nombre pair de valeurs, la médiane est entre les deux valeurs du milieu : on fait leur moyenne."]); else dis.push([I(tri[(k + 1) / 2]), "Ce n'est pas la valeur du milieu : recompte."]);
    return { ph: phListe(new Ph().t("Quelle est la médiane de la série"), L).t("?"), rep: med, d: { L: L }, dis: dis,
      ind: ["Range d'abord les valeurs dans l'ordre croissant.", "Série rangée : " + tri.join(" ; ") + ".", k % 2 ? "Prends la valeur du milieu (la " + ((k + 1) / 2) + "e)." : "Il y a " + k + " valeurs : fais la moyenne des deux valeurs du milieu."],
      met: "Série rangée : " + tri.join(" ; ") + ". " + (k % 2 ? "La valeur du milieu est " + tri[(k - 1) / 2] + "." : "Les deux valeurs du milieu sont " + tri[k / 2 - 1] + " et " + tri[k / 2] + " ; médiane = " + fmtQ(med) + ".") };
  });
  def("stat_etendue", "statistiques", 4, 6, "Étendue", function (R, n) {
    var k = R.i(4, 6), L = []; for (var i = 0; i < k; i++) L.push(R.i(n === 4 ? 2 : 10, n === 4 ? 30 : 200));
    var mx = Math.max.apply(null, L), mn = Math.min.apply(null, L); if (mx === mn) { L[0] = mx + 5; mx += 5; }
    return { ph: phListe(new Ph().t("Quelle est l'étendue de la série"), L).t("?"), rep: I(mx - mn), d: { L: L },
      dis: [[I(mx), "C'est la plus grande valeur : l'étendue est l'écart entre la plus grande et la plus petite."], [I(mx + mn), "Tu as additionné : l'étendue est une différence."], [I(L[L.length - 1] - L[0] > 0 ? L[L.length - 1] - L[0] : mx - mn + 1), "Tu as utilisé la première et la dernière valeur au lieu de la plus grande et de la plus petite."]],
      ind: ["Étendue = plus grande valeur − plus petite valeur.", "La plus grande est " + mx + ".", "La plus petite est " + mn + "."],
      met: "Étendue = " + mx + " − " + mn + " = " + (mx - mn) + "." };
  });
  def("stat_manquante", "statistiques", 7, 8, "Valeur manquante d'une moyenne", function (R) {
    var k = R.i(3, 5), m = R.i(8, 16), L, x, kk = 0; do { L = []; for (var i = 0; i < k - 1; i++) L.push(R.i(Math.max(2, m - 6), Math.min(20, m + 6))); x = m * k - L.reduce(function (a, b) { return a + b; }, 0); } while ((x < 0 || x > 20) && ++kk < 200); if (x < 0 || x > 20) { L = L.map(function () { return m; }); x = m; }
    var p = qui(R), s = L.reduce(function (a, b) { return a + b; }, 0);
    var ph = new Ph().t(p.nom).t("a eu").n(k - 1).t("notes sur vingt :", "notes sur 20 :"); phListe(ph, L).t(".").t("Quelle note doit-" + p.il + " avoir au prochain contrôle pour obtenir exactement").n(m).t("de moyenne ?");
    return { ph: ph, rep: I(x), d: { L: L, m: m }, dis: [[I(m), "Ce n'est pas la moyenne visée qu'il faut : la nouvelle note doit compenser les autres."], [Q(s, k - 1), "C'est la moyenne actuelle."], [I(x + (k - 1)), "Vérifie la somme totale nécessaire : " + m + " × " + k + "."]],
      ind: ["Avec " + k + " notes et une moyenne de " + m + ", la somme doit faire " + m + " × " + k + ".", "Somme nécessaire : " + m * k + " ; somme actuelle : " + s + ".", "La note manquante est la différence."],
      met: "Somme nécessaire : " + m + " × " + k + " = " + m * k + ". Somme actuelle : " + s + ". Note manquante : " + m * k + " − " + s + " = " + x + "." };
  });

  /* ======================= CONVERSIONS ======================= */
  var UNITES = {
    km: ["kilomètre", "kilomètres", 0, 100000], m: ["mètre", "mètres", 0, 100], dm: ["décimètre", "décimètres", 0, 10], cm: ["centimètre", "centimètres", 0, 1], mm: ["millimètre", "millimètres", 0, Q(1, 10)],
    t: ["tonne", "tonnes", 1, 1000000], kg: ["kilogramme", "kilogrammes", 0, 1000], g: ["gramme", "grammes", 0, 1],
    L: ["litre", "litres", 0, 100], dL: ["décilitre", "décilitres", 0, 10], cL: ["centilitre", "centilitres", 0, 1], mL: ["millilitre", "millilitres", 0, Q(1, 10)],
    j: ["jour", "jours", 0, 86400], h: ["heure", "heures", 1, 3600], min: ["minute", "minutes", 1, 60], s: ["seconde", "secondes", 1, 1]
  };
  function facteur(u) { var f = UNITES[u][3]; return typeof f === "number" ? I(f) : f; }
  function exConv(R, n, paires, deci) {
    var pr = R.p(paires), de = pr[0], vers = pr[1], f = qd(facteur(de), facteur(vers)), x;
    if (qv(f) >= 1) x = deci && R.c(0.5) ? Q(R.i(11, 99), 10) : I(R.i(2, n <= 3 ? 9 : 99)); else { var inv1 = qd(I(1), f); x = deci && R.c(0.5) ? qm(I(R.i(1, 99)), Q(inv1.n, 10)) : qm(I(R.i(2, n <= 3 ? 9 : 99)), inv1); }
    var v = qm(x, f), ud = UNITES[de], uv = UNITES[vers];
    var ph = new Ph().t("Convertis"); if (x.d === 1) ph.n(x.n, ud[2]); else ph.dec(x); ph.t(qv(x) >= 2 ? ud[1] : ud[0], de).t("en " + uv[1] + ".", "en " + vers + ".");
    var gros = qv(f) >= 1;
    return { ph: ph, rep: v, unite: vers, d: { x: qv(x), de: de, vers: vers },
      dis: [[qm(v, I(10)), "Un rang de trop : vérifie combien de " + uv[1] + " il y a dans un " + ud[0] + "."], [qd(v, I(10)), "Un rang de moins : vérifie combien de " + uv[1] + " il y a dans un " + ud[0] + "."], [qd(x, f), gros ? "Tu as divisé au lieu de multiplier : on passe à une unité plus petite, le nombre devient plus grand." : "Tu as multiplié au lieu de diviser : on passe à une unité plus grande, le nombre devient plus petit."]],
      ind: [gros ? "Un " + ud[0] + " = " + fmtQ(f) + " " + uv[1] + "." : "Un " + uv[0] + " = " + fmtQ(qd(I(1), f)) + " " + ud[1] + ".", gros ? "Multiplie par " + fmtQ(f) + "." : "Divise par " + fmtQ(qd(I(1), f)) + ".", encadre(v)],
      met: fmtQ(x) + " " + de + " = " + fmtQ(x) + (gros ? " × " + fmtQ(f) : " ÷ " + fmtQ(qd(I(1), f))) + " = " + fmtQ(v) + " " + vers + "." };
  }
  def("conv_longueur", "conversions", 2, 6, "Longueurs", function (R, n) {
    return exConv(R, n, n === 2 ? [["m", "cm"], ["km", "m"], ["cm", "mm"]] : n === 3 ? [["m", "cm"], ["km", "m"], ["cm", "mm"], ["cm", "m"], ["m", "km"], ["dm", "cm"]] : [["km", "m"], ["m", "cm"], ["cm", "m"], ["m", "km"], ["mm", "cm"], ["dm", "m"], ["km", "cm"]], n >= 4);
  });
  def("conv_masse", "conversions", 3, 6, "Masses", function (R, n) { return exConv(R, n, n === 3 ? [["kg", "g"], ["t", "kg"]] : [["kg", "g"], ["t", "kg"], ["g", "kg"], ["kg", "t"]], n >= 5); });
  def("conv_contenance", "conversions", 3, 6, "Contenances", function (R, n) { return exConv(R, n, n === 3 ? [["L", "cL"], ["L", "dL"], ["dL", "cL"]] : [["L", "cL"], ["L", "mL"], ["cL", "L"], ["mL", "L"], ["dL", "cL"], ["cL", "mL"]], n >= 5); });
  def("conv_duree", "conversions", 2, 6, "Durées", function (R, n) {
    var t = n === 2 ? "h" : R.p(n === 3 ? ["h", "min", "hmin"] : ["h", "min", "hmin", "j", "hs"]);
    if (t === "hmin") { var h = R.i(1, 5), m = 5 * R.i(1, 11), v = 60 * h + m; var ph = new Ph().t("Combien de minutes y a-t-il dans").duree(v).t("?");
      return { ph: ph, rep: I(v), unite: "min", d: { h: h, m: m }, dis: [[I(100 * h + m), "Une heure fait soixante minutes, pas cent."], [I(h + m), "Tu as additionné les heures et les minutes sans convertir."], [I(60 * h), "Tu as oublié d'ajouter les " + m + " minutes."]],
        ind: ["Une heure = 60 minutes.", h + " h = " + 60 * h + " min.", "Ajoute les " + m + " minutes."], met: h + " h " + m + " min = " + h + " × 60 + " + m + " = " + v + " min." }; }
    if (t === "hs") { var hh = R.i(1, 3), w = hh * 3600; var ph2 = new Ph().t("Combien de secondes y a-t-il dans").duree(hh * 60).t("?");
      return { ph: ph2, rep: I(w), unite: "s", d: { h: hh }, dis: [[I(hh * 60), "C'est le nombre de minutes : chaque minute contient encore soixante secondes."], [I(hh * 100 * 100), "Une heure fait soixante minutes, et une minute soixante secondes, pas cent."], [I(hh * 360), "Il manque un zéro : 60 × 60 = 3 600."]],
        ind: ["Une heure = 60 minutes, une minute = 60 secondes.", "Une heure = 60 × 60 = 3 600 secondes.", "Multiplie par " + hh + "."], met: hh + " h = " + hh + " × 3 600 = " + chif(w) + " s." }; }
    var pr = t === "h" ? ["h", "min"] : t === "min" ? ["min", "s"] : ["j", "h"], x = R.i(2, t === "j" ? 7 : n === 2 ? 5 : 12), f = qd(facteur(pr[0]), facteur(pr[1])), v2 = x * f.n, u0 = UNITES[pr[0]], u1 = UNITES[pr[1]];
    var de1 = /^[aeiouyhé]/.test(u1[1]) ? "d'" : "de ", ph3 = new Ph().t("Combien " + de1 + u1[1] + " y a-t-il dans").nb(x, u0).t("?");
    return { ph: ph3, rep: I(v2), unite: pr[1], d: { x: x, de: pr[0], vers: pr[1] }, dis: [[I(x * 100), "Tu as compté cent par " + u0[0] + " : il y en a " + f.n + "."], [I(x + f.n), "Tu as additionné au lieu de multiplier."], [I(x * f.n - f.n), "Il manque un " + u0[0] + "."]],
      ind: ["Un" + (u0[2] ? "e " : " ") + u0[0] + " = " + f.n + " " + u1[1] + ".", "Multiplie " + x + " par " + f.n + ".", encadre(I(v2))], met: x + " " + pr[0] + " = " + x + " × " + f.n + " = " + v2 + " " + pr[1] + "." };
  });

  /* ======================= SUITES ======================= */
  function phSuite(L) { var ph = new Ph().t("Quel nombre vient ensuite :", "Quel nombre vient ensuite :"); L.forEach(function (x, i) { if (i) ph.t(","); ph.n(x); }); ph.t("?", ", … ?"); return ph; }
  def("suite_arith", "suites", 1, 5, "Suites arithmétiques", function (R, n) {
    var r = n === 1 ? R.p([1, 2, 5, 10]) : n === 2 ? R.p([2, 3, 4, 5, -2, -3, 10]) : n === 3 ? R.p([3, 4, 6, 7, 8, 9, 11, 12, 15, -4, -5]) : R.p([7, 9, 11, 13, 15, 17, 19, 21, 25, -7, -9, -11, -12]);
    var a = R.i(n === 1 ? 0 : 1, n <= 2 ? 30 : 120); if (r < 0 && n < 5) a = Math.max(a, -4 * r + R.i(0, 20)); if (n === 5 && r < 0) a = R.i(5, 40);
    var L = [a, a + r, a + 2 * r, a + 3 * r], v = a + 4 * r;
    return { ph: phSuite(L), rep: I(v), d: { L: L },
      dis: [[I(v + 1), "Vérifie l'écart entre deux nombres : il est de " + r + "."], [I(L[3] - r), "Tu as " + (r > 0 ? "retiré" : "ajouté") + " l'écart au lieu de " + (r > 0 ? "l'ajouter" : "le retirer") + "."], [I(L[3] + 2 * r), "Tu as sauté un nombre."], [I(v - 1), "Vérifie l'écart : " + r + "."]],
      ind: ["Regarde de combien on " + (r > 0 ? "avance" : "recule") + " à chaque fois.", "L'écart entre deux nombres est " + (r > 0 ? "+" : "−") + Math.abs(r) + ".", "Calcule " + L[3] + (r > 0 ? " + " : " − ") + Math.abs(r) + "."],
      met: "Chaque nombre s'obtient en " + (r > 0 ? "ajoutant " : "retirant ") + Math.abs(r) + " au précédent : " + L[3] + (r > 0 ? " + " : " − ") + Math.abs(r) + " = " + v + "." };
  });
  def("suite_geo", "suites", 5, 7, "Suites géométriques", function (R, n) {
    var q = R.p(n === 5 ? [2, 3, 10] : [2, 3, 4, 5, 10]), a = R.i(1, n === 5 ? 5 : 9), div = n >= 6 && R.c(0.35), L, v;
    if (div) { v = a; L = [a * Math.pow(q, 4), a * Math.pow(q, 3), a * q * q, a * q]; } else { L = [a, a * q, a * q * q, a * Math.pow(q, 3)]; v = a * Math.pow(q, 4); }
    if (v >= 1e6 || L[0] >= 1e6) { q = 2; L = div ? [16 * a, 8 * a, 4 * a, 2 * a] : [a, 2 * a, 4 * a, 8 * a]; v = div ? a : 16 * a; }
    var dif = L[3] - L[2];
    return { ph: phSuite(L), rep: I(v), d: { L: L },
      dis: [[I(L[3] + dif), "Tu as ajouté la même différence : ici, on " + (div ? "divise" : "multiplie") + " par " + q + " à chaque fois."], [I(div ? L[3] - q : L[3] + q), "Tu as " + (div ? "retiré " : "ajouté ") + q + " au lieu de " + (div ? "diviser" : "multiplier") + " par " + q + "."], [I(div ? L[3] * q : L[3] * q * q), div ? "Tu as multiplié au lieu de diviser." : "Tu as multiplié deux fois par " + q + "."]],
      ind: ["Les écarts ne sont pas constants : regarde par combien on " + (div ? "divise" : "multiplie") + ".", "On " + (div ? "divise" : "multiplie") + " par " + q + " à chaque fois.", "Calcule " + L[3] + (div ? " ÷ " : " × ") + q + "."],
      met: "Chaque nombre est le précédent " + (div ? "divisé" : "multiplié") + " par " + q + " : " + L[3] + (div ? " ÷ " : " × ") + q + " = " + v + "." };
  });
  def("suite_speciale", "suites", 6, 8, "Suites particulières", function (R) {
    var t = R.p(["carres", "croissant", "fibo"]), L, v, met, ind2;
    if (t === "carres") { var k = R.i(1, 8); L = [k * k, (k + 1) * (k + 1), (k + 2) * (k + 2), (k + 3) * (k + 3)]; v = (k + 4) * (k + 4); met = "Ce sont les carrés : " + k + "², " + (k + 1) + "², " + (k + 2) + "², " + (k + 3) + "², donc ensuite " + (k + 4) + "² = " + v + "."; ind2 = "Pense aux tables : " + k + " × " + k + ", " + (k + 1) + " × " + (k + 1) + "…"; }
    else if (t === "croissant") { var a = R.i(1, 20), d = R.i(1, 4); L = [a, a + d, a + 2 * d + 1, a + 3 * d + 3]; v = a + 4 * d + 6; met = "Les écarts augmentent de 1 : +" + d + ", +" + (d + 1) + ", +" + (d + 2) + ", donc ensuite +" + (d + 3) + " : " + L[3] + " + " + (d + 3) + " = " + v + "."; ind2 = "Écarts : " + d + ", " + (d + 1) + ", " + (d + 2) + "…"; }
    else { var x = R.i(1, 5), y = R.i(x, 9); L = [x, y, x + y, x + 2 * y]; v = 2 * x + 3 * y; met = "Chaque nombre est la somme des deux précédents : " + L[2] + " + " + L[3] + " = " + v + "."; ind2 = "Regarde " + x + " + " + y + " = " + (x + y) + "."; }
    var dif = L[3] - L[2];
    return { ph: phSuite(L), rep: I(v), d: { t: t, L: L },
      dis: [[I(L[3] + dif), "Tu as gardé le même écart que le dernier : ici, les écarts changent."], [I(v + 1), "Presque : vérifie la règle sur tous les nombres."], [I(L[3] * 2), "Tu as doublé : la règle est différente."]],
      ind: ["Les écarts ne sont pas constants : cherche une autre règle.", ind2, "Applique la règle au dernier nombre."], met: met };
  });

  /* ======================= PUISSANCES ======================= */
  def("pui_carre", "puissances", 4, 6, "Carrés", function (R, n) {
    var a = R.i(2, n === 4 ? 12 : n === 5 ? 20 : 30), v = a * a;
    return { ph: new Ph().t("Combien fait", "").n(a).t("au carré ?", "² = ?"), rep: I(v), d: { a: a, k: 2 },
      dis: [[I(2 * a), "Tu as multiplié par deux : le carré, c'est le nombre multiplié par lui-même."], [I((a + 1) * (a + 1)), "C'est le carré de " + (a + 1) + "."], [I(a * a + a), "Vérifie la multiplication " + a + " × " + a + "."]],
      ind: [a + " au carré = " + a + " × " + a + ".", a >= 10 ? a + " × " + a + " = " + a + " × " + (a - a % 10) + " + " + a + " × " + a % 10 + "." : "Pense à la table de " + a + ".", encadre(I(v))], met: a + "² = " + a + " × " + a + " = " + v + "." };
  });
  def("pui_cube", "puissances", 5, 7, "Cubes", function (R, n) {
    var a = R.i(2, n === 5 ? 5 : 10), v = a * a * a;
    return { ph: new Ph().t("Combien fait", "").n(a).t("au cube ?", "³ = ?"), rep: I(v), d: { a: a, k: 3 },
      dis: [[I(3 * a), "Tu as multiplié par trois : le cube, c'est " + a + " × " + a + " × " + a + "."], [I(a * a), "C'est le carré : il faut multiplier encore une fois par " + a + "."], [I(v + a), "Vérifie la dernière multiplication."]],
      ind: [a + " au cube = " + a + " × " + a + " × " + a + ".", a + " × " + a + " = " + a * a + ".", "Multiplie " + a * a + " par " + a + "."], met: a + "³ = " + a + " × " + a + " × " + a + " = " + a * a + " × " + a + " = " + chif(v) + "." };
  });
  def("pui_puissance", "puissances", 6, 8, "Puissances", function (R) {
    var b = R.p([2, 3, 5, 10]), k = b === 2 ? R.i(3, 16) : b === 3 ? R.i(3, 8) : b === 5 ? R.i(3, 6) : R.i(2, 5), v = Math.pow(b, k);
    return { ph: new Ph().t("Combien fait", "").n(b).t("puissance", "^").n(k).t("?", "= ?"), rep: I(v), d: { a: b, k: k },
      dis: [[I(b * k), "Tu as multiplié " + b + " par " + k + " : la puissance, c'est multiplier " + b + " par lui-même " + k + " fois."], [I(Math.pow(b, k - 1)), "C'est " + b + " puissance " + (k - 1) + " : il manque une multiplication."], [I(Math.pow(b, k + 1)), "Une multiplication de trop."]],
      ind: [b + " puissance " + k + " = " + b + " multiplié par lui-même " + k + " fois.", b + "^" + (k - 1) + " = " + chif(Math.pow(b, k - 1)) + ".", "Multiplie par " + b + "."], met: b + "^" + k + " = " + Array(k + 1).join(b + " × ").slice(0, -3) + " = " + chif(v) + "." };
  });
  def("pui_racine", "puissances", 6, 8, "Racines carrées", function (R, n) {
    var a = R.i(2, n === 6 ? 12 : 25), c = a * a;
    return { ph: new Ph().t("Quelle est la racine carrée de", "√").n(c).t("?", "= ?"), rep: I(a), d: { c: c },
      dis: [[Q(c, 2), "Tu as divisé par deux : la racine carrée est le nombre qui, multiplié par lui-même, donne " + c + "."], [I(a + 1), "Vérifie : " + (a + 1) + " × " + (a + 1) + " = " + (a + 1) * (a + 1) + "."], [I(a - 1), "Vérifie : " + (a - 1) + " × " + (a - 1) + " = " + (a - 1) * (a - 1) + "."]],
      ind: ["Cherche le nombre qui, multiplié par lui-même, donne " + c + ".", (a - a % 5) + " × " + (a - a % 5) + " = " + (a - a % 5) * (a - a % 5) + ".", encadre(I(a))], met: "√" + c + " = " + a + " car " + a + " × " + a + " = " + c + "." };
  });

  /* ======================= DÉCIMAUX ======================= */
  function decAleat(R, k, max) { return Q(R.i(1, max * Math.pow(10, k)), Math.pow(10, k)); }
  def("dec_addition", "decimaux", 3, 6, "Additions et soustractions de décimaux", function (R, n) {
    var ka = n === 3 ? 1 : R.p([1, 2]), kb = n === 3 ? 1 : (ka === 1 ? 2 : R.p([1, 2])), a = decAleat(R, ka, n <= 4 ? 20 : 100), b = decAleat(R, kb, n <= 4 ? 20 : 100), moins = n >= 4 && R.c(0.45);
    if (nbDec(a) < 1) a = qa(a, Q(1, 10)); if (nbDec(b) < 1) b = qa(b, Q(1, 10));
    if (moins && qv(a) < qv(b)) { var t = a; a = b; b = t; } if (moins && qeq(a, b)) moins = false;
    var v = moins ? qs(a, b) : qa(a, b), da = nbDec(a), db = nbDec(b), mx = Math.max(da, db);
    var ia = Math.floor(qv(a)), ib = Math.floor(qv(b)), fa = Math.round((qv(a) - ia) * Math.pow(10, da)), fb = Math.round((qv(b) - ib) * Math.pow(10, db));
    var err = moins ? null : qa(I(ia + ib), Q(fa + fb, Math.pow(10, mx)));
    var dis = [[qm(v, I(10)), "La virgule est mal placée : aligne les virgules les unes sous les autres."], [moins ? qa(a, b) : (qv(a) >= qv(b) ? qs(a, b) : qs(b, a)), moins ? "Tu as additionné au lieu de soustraire." : "Tu as soustrait au lieu d'additionner."], [qa(v, Q(1, 10)), "Un dixième de trop : vérifie la retenue."]];
    if (err && !qeq(err, v)) dis.unshift([err, "Tu as additionné les parties décimales comme des nombres entiers : complète avec des zéros pour avoir autant de chiffres après la virgule (" + decStr(a, mx) + " + " + decStr(b, mx) + ")."]);
    return { ph: new Ph().t("Combien font").dec(a).t(moins ? "moins" : "plus", moins ? "−" : "+").dec(b).t("?", "= ?"), rep: v, d: { a: qv(a), b: qv(b), moins: moins }, dis: dis,
      ind: ["Pose l'opération en alignant les virgules.", "Écris les deux nombres avec le même nombre de décimales : " + decStr(a, mx) + " et " + decStr(b, mx) + ".", "Calcule comme avec des entiers, puis replace la virgule."],
      met: decStr(a, mx) + (moins ? " − " : " + ") + decStr(b, mx) + " = " + fmtQ(v) + " (virgules alignées)." };
  });
  def("dec_mult10", "decimaux", 4, 6, "Décimaux × ou ÷ 10, 100, 1 000", function (R, n) {
    var k = R.p([10, 100, 1000]), a = decAleat(R, R.p([1, 2]), 99), div = R.c(0.5); if (nbDec(a) < 1) a = qa(a, Q(1, 10));
    var v = div ? qd(a, I(k)) : qm(a, I(k)), z = String(k).length - 1;
    var dis = [[div ? qm(a, I(k)) : qd(a, I(k)), div ? "Tu as multiplié au lieu de diviser." : "Tu as divisé au lieu de multiplier."], [div ? qd(a, I(k / 10 || 1)) : qm(a, I(k / 10 || 1)), "La virgule n'a pas bougé du bon nombre de rangs : " + z + " rang" + (z > 1 ? "s" : "") + "."], [div ? qd(a, I(k * 10)) : qm(a, I(k * 10)), "Un rang de trop."]];
    if (!div) dis.unshift([qa(a, I(0)), "Ajouter des zéros à droite d'un nombre décimal ne le change pas : pour multiplier par " + chif(k) + ", on décale la virgule de " + z + " rang" + (z > 1 ? "s" : "") + " vers la droite."]);
    return { ph: new Ph().t("Combien font").dec(a).t(div ? "divisé par" : "fois", div ? "÷" : "×").n(k).t("?", "= ?"), rep: v, d: { a: qv(a), k: k, div: div }, dis: dis,
      ind: [div ? "Diviser par " + chif(k) + " : la virgule recule de " + z + " rang" + (z > 1 ? "s" : "") + " vers la gauche." : "Multiplier par " + chif(k) + " : la virgule avance de " + z + " rang" + (z > 1 ? "s" : "") + " vers la droite.", "Ajoute des zéros si besoin pour pouvoir déplacer la virgule.", encadre(v)],
      met: fmtQ(a) + (div ? " ÷ " : " × ") + chif(k) + " = " + fmtQ(v) + " : la virgule se décale de " + z + " rang" + (z > 1 ? "s" : "") + (div ? " vers la gauche." : " vers la droite.") };
  });
  def("dec_comparer", "decimaux", 3, 5, "Comparer des décimaux", function (R, n) {
    var e = R.i(0, n === 3 ? 5 : 20), L = [], kk = 0; while (L.length < 3 && kk++ < 300) { var k = R.p([1, 2, 3]), x = qa(I(e), Q(R.i(1, Math.pow(10, k) - 1), Math.pow(10, k))); if (!L.some(function (y) { return qeq(x, y); })) L.push(x); }
    var grand = R.c(0.5), tri = L.slice().sort(function (a, b) { return qv(a) - qv(b); }), bon = grand ? tri[2] : tri[0];
    var long = L.slice().sort(function (a, b) { return nbDec(b) - nbDec(a); })[0];
    var ph = new Ph().t(grand ? "Quel est le plus grand nombre :" : "Quel est le plus petit nombre :"); L.forEach(function (x, i) { if (i === 2) ph.t("ou"); else if (i) ph.t(","); ph.dec(x); }); ph.t("?");
    return { ph: ph, rep: bon, d: { L: L.map(qv), grand: grand }, opts: L,
      dis: L.filter(function (x) { return x !== bon; }).map(function (x) { return [x, x === long ? "Un nombre avec plus de chiffres après la virgule n'est pas forcément plus " + (grand ? "grand" : "petit") + " : compare chiffre par chiffre, d'abord les dixièmes." : "Compare d'abord les dixièmes, puis les centièmes, puis les millièmes."]; }),
      ind: ["Les parties entières sont égales : compare les chiffres après la virgule un par un.", "Écris-les avec autant de décimales : " + L.map(function (x) { return decStr(x, 3); }).join(" ; ") + ".", "Compare maintenant comme des nombres entiers."],
      met: "Avec trois décimales : " + L.map(function (x) { return decStr(x, 3); }).join(" ; ") + ". Ordre : " + tri.map(function (x) { return fmtQ(x); }).join(" < ") + "." };
  });
  def("dec_produit", "decimaux", 6, 8, "Multiplier des décimaux", function (R, n) {
    var a = Q(R.i(2, 99), 10), b = n === 6 ? I(R.i(2, 12)) : Q(R.i(2, 99), R.p([10, 100])); if (a.d === 1) a = Q(a.n * 10 + 3, 10); if (n > 6 && b.d === 1) b = Q(b.n * 10 + 1, 10);
    var v = qm(a, b), na = nbDec(a), nb2 = nbDec(b);
    return { ph: new Ph().t("Combien font").dec(a).t("fois", "×").dec(b).t("?", "= ?"), rep: v, d: { a: qv(a), b: qv(b) },
      dis: [[qm(v, I(10)), "La virgule est mal placée : le résultat a autant de décimales que les deux facteurs réunis (" + (na + nb2) + ")."], [qd(v, I(10)), "Une décimale de trop."], [qa(a, b), "Tu as additionné au lieu de multiplier."]],
      ind: ["Multiplie sans les virgules : " + Math.round(qv(a) * Math.pow(10, na)) + " × " + Math.round(qv(b) * Math.pow(10, nb2)) + ".", "Résultat sans virgule : " + Math.round(qv(v) * Math.pow(10, na + nb2)) + ".", "Place la virgule pour avoir " + (na + nb2) + " chiffre" + (na + nb2 > 1 ? "s" : "") + " après la virgule."],
      met: Math.round(qv(a) * Math.pow(10, na)) + " × " + Math.round(qv(b) * Math.pow(10, nb2)) + " = " + Math.round(qv(v) * Math.pow(10, na + nb2)) + " ; " + (na + nb2) + " décimale" + (na + nb2 > 1 ? "s" : "") + " au total : " + fmtQ(a) + " × " + fmtQ(b) + " = " + fmtQ(v) + "." };
  });

  /* ======================= NOMBRES NÉGATIFS ======================= */
  def("neg_somme", "negatifs", 4, 6, "Additions et soustractions de relatifs", function (R, n) {
    var a = R.i(-20, 20), b = R.i(2, n === 4 ? 20 : 50), moins = R.c(0.5); if (a === 0) a = -7; if (!moins && a > 0) a = -a; if (moins && a > b) a = a - 2 * b;
    var v = moins ? a - b : a + b;
    var ph = new Ph().t("Combien font").n(a).t(moins ? "moins" : "plus", moins ? "−" : "+").n(b).t("?", "= ?");
    return { ph: ph, rep: I(v), d: { a: a, b: b, moins: moins },
      dis: [[I(-v), "Attention au signe du résultat."], [I(moins ? a + b : a - b), moins ? "Tu as ajouté au lieu de retirer." : "Tu as retiré au lieu d'ajouter."], [I(moins ? -(Math.abs(a) - b) : Math.abs(a) + b), "Tu as oublié que " + a + " est négatif."]],
      ind: ["Imagine une droite graduée (ou un thermomètre).", "Pars de " + chif(a) + " et " + (moins ? "recule" : "avance") + " de " + b + ".", v < 0 ? "Le résultat est négatif." : v > 0 ? "Le résultat est positif." : "Le résultat est zéro."],
      met: "Sur la droite graduée : de " + chif(a) + ", on " + (moins ? "recule" : "avance") + " de " + b + " et on arrive à " + chif(v) + "." };
  });
  def("neg_temperature", "negatifs", 4, 6, "Températures", function (R, n) {
    var a = R.i(-15, 5), b = R.i(2, 15), monte = R.c(0.6); if (a === 0) a = -3; if (!monte && a - b > -1 && a > 0) a = -a;
    var v = monte ? a + b : a - b, deg = ["degré", "degrés", 0];
    var ph = new Ph().t("Le matin, il fait").nb(a, deg).t(".").t(monte ? "La température monte de" : "La température baisse de").nb(b, deg).t(".").t("Quelle température fait-il ensuite ?");
    ph.c = ph.c.map(function (s) { return s.replace(/ degrés?$/, " °C"); });
    return { ph: ph, rep: I(v), unite: "°C", d: { a: a, b: b, monte: monte },
      dis: [[I(-v), "Attention au signe : regarde si on est au-dessus ou en dessous de zéro."], [I(monte ? a - b : a + b), monte ? "La température monte : on ajoute." : "La température baisse : on retire."], [I(monte ? -(Math.abs(a) + b) : Math.abs(a) + b), "Tu as additionné les nombres sans tenir compte du signe de " + a + "."]],
      ind: ["Imagine un thermomètre.", "Pars de " + chif(a) + " °C et " + (monte ? "monte" : "descends") + " de " + b + " degrés.", v < 0 ? "On reste sous zéro." : "On passe au-dessus de zéro (ou on y arrive)."],
      met: chif(a) + (monte ? " + " : " − ") + b + " = " + chif(v) + " °C." };
  });
  def("neg_produit", "negatifs", 6, 8, "Règle des signes", function (R, n) {
    var a = R.i(2, 12) * R.p([-1, 1]), b = R.i(2, 12) * R.p([-1, 1]), div = n >= 7 && R.c(0.4); if (a > 0 && b > 0) a = -a;
    var v = a * b, ph = div ? new Ph().t("Combien font").n(v).t("divisé par", "÷").n(b).t("?", "= ?") : new Ph().t("Combien font").n(a).t("fois", "×").n(b).t("?", "= ?"), rep = div ? a : v;
    return { ph: ph, rep: I(rep), d: div ? { a: v, b: b, div: true } : { a: a, b: b, div: false },
      dis: [[I(-rep), "Règle des signes : " + (rep > 0 ? "moins par moins donne plus." : "plus par moins donne moins.")], [I(div ? v - b : a + b), div ? "Tu as soustrait au lieu de diviser." : "Tu as additionné au lieu de multiplier."], [I(rep + (rep > 0 ? 1 : -1) * Math.abs(div ? 1 : a)), "Vérifie le calcul sans les signes."]],
      ind: ["Calcule d'abord sans les signes.", div ? Math.abs(v) + " ÷ " + Math.abs(b) + " = " + Math.abs(a) + "." : Math.abs(a) + " × " + Math.abs(b) + " = " + Math.abs(v) + ".", "Règle des signes : deux signes identiques donnent plus, deux signes différents donnent moins."],
      met: div ? chif(v) + " ÷ " + chif(b) + " = " + chif(a) + " (" + ((v < 0) === (b < 0) ? "même signe : positif" : "signes différents : négatif") + ")." : chif(a) + " × " + chif(b) + " = " + chif(v) + " (" + ((a < 0) === (b < 0) ? "même signe : positif" : "signes différents : négatif") + ")." };
  });

  /* ======================= ASSEMBLAGE D'UN EXERCICE ======================= */
  function fmtVal(spec, v) { return spec.k === "heure" ? hm(v) : fmtQ(v, spec.fmt); }
  function egal(spec, x, y) { return spec.k === "heure" ? x === y : qeq(x, y); }
  function formes(spec, v) { // formes acceptées pour une valeur
    if (spec.k === "heure") { var h = Math.floor(v / 60), m = v % 60, mm = (m < 10 ? "0" : "") + m; return [hm(v), h + "h" + mm, h + ":" + mm, h + " h " + mm].concat(m ? [] : [h + " h", h + "h"]); }
    var out = [fmtVal(spec, v)], nd = nbDec(v);
    if (v.d === 1) out.push(String(v.n), lettres(v.n));
    if (v.d !== 1 && nd >= 0) out.push(decStr(v), decStr(v).replace(",", "."));
    if (v.d !== 1) { out.push(v.n + "/" + v.d); if (v.n > 0 && v.n < 20 && v.d <= 20) out.push(lettres(v.n) + " " + ordPl(v.d, v.n)); }
    if (spec.fmt === "eur" && v.d !== 1) out.push(decStr(v, 2), decStr(v, 2).replace(",", "."));
    return out.filter(function (x, i, t) { return t.indexOf(x) === i; });
  }
  var LIM = 1e6;
  function valide(spec, v) { if (spec.k === "heure") return v >= 0 && v < 24 * 60; if (!isFinite(v.n) || !isFinite(v.d) || Math.abs(qv(v)) >= LIM) return false; if (!spec.negOk && qv(v) < 0) return false; return true; }
  function construire(type, spec, n) {
    var bon = spec.rep, vus = [bon], erreurs = [];
    (spec.dis || []).forEach(function (x) { var v = x[0]; if (v == null || !valide(spec, v)) return; if (spec.k !== "heure" && spec.fmt !== "frac" && v.d !== 1 && (nbDec(v) > 4 || (nbDec(v) < 0 && v.d > 12))) return; if (vus.some(function (y) { return egal(spec, y, v); })) return; vus.push(v); erreurs.push({ r: fmtVal(spec, v), v: v, pourquoi: x[1] }); });
    var opts = erreurs.slice(0, 2), sec = 0;
    while (opts.length < 2 && sec++ < 40) { // distracteurs de secours (jamais égaux à la bonne réponse)
      var d = spec.k === "heure" ? bon + [15, -15, 30, -30, 60][sec % 5] : spec.fmt === "frac" && bon.d !== 1 ? Q(bon.n + (sec % 2 ? 1 : -1) * Math.ceil(sec / 2), bon.d) : qa(bon, I((sec % 2 ? 1 : -1) * (Math.ceil(sec / 2) <= 2 ? Math.ceil(sec / 2) : 10 * Math.ceil(sec / 2))));
      if (!valide(spec, d) || vus.some(function (y) { return egal(spec, y, d); })) continue; vus.push(d); var e = { r: fmtVal(spec, d), v: d, pourquoi: "Ce n'est pas le bon résultat : refais le calcul étape par étape." }; erreurs.push(e); opts.push(e);
    }
    var ph = spec.ph, q = joindre(ph.v), qc = joindre(ph.c);
    q = q.charAt(0).toUpperCase() + q.slice(1); qc = qc.charAt(0).toUpperCase() + qc.slice(1);
    return { q: q, qChiffres: qc.replace(/^Combien font (?=.*= \?$)/, ""), voix: ph.v.filter(function (s) { return /[A-Za-zÀ-ÿ]/.test(s); }), reponse: fmtVal(spec, bon), valeur: bon, kind: spec.k || "num", irr: !!spec.irr, fmt: spec.fmt || "",
      accepte: formes(spec, bon), o: [fmtVal(spec, bon), opts[0].r, opts[1].r], erreurs: erreurs, indices: spec.ind, methode: spec.met, unite: spec.unite || "",
      n: n, type: type.id, modele: type.modele, theme: type.theme, nomType: type.nom, d: spec.d };
  }

  /* ---------- Vérification d'une réponse (saisie libre ou QCM) ---------- */
  function normS(s) { return String(s).toLowerCase().replace(/[  ]/g, " ").replace(/[’`]/g, "'").replace(/−/g, "-").replace(/\s+/g, " ").trim(); }
  function lire(ex, s) { // renvoie la valeur lue (fraction exacte ou minutes), ou null
    var t = normS(s).replace(/ /g, "").replace(/,/g, ".");
    if (ex.kind === "heure") { var m = t.match(/^(\d{1,2})(?:h|:)(\d{0,2})(?:min)?$/); if (!m) return null; var mn = m[2] ? +m[2] : 0; if (mn > 59) return null; return +m[1] * 60 + mn; }
    t = t.replace(/(€|euros?|cm²|cm³|m²|km\/h|cm|mm|km|kg|cl|ml|dl|min|°c|%|g|l|m|s|h)$/i, "");
    var f = t.match(/^(-?\d+)\/(-?\d+)$/); if (f) { if (+f[2] === 0) return null; return Q(+f[1], +f[2]); }
    var d = t.match(/^(-?)(\d*)\.?(\d*)$/); if (d && (d[2] || d[3])) { var k = d[3].length; if (k > 9) return null; return Q((d[1] ? -1 : 1) * (+(d[2] || "0") * Math.pow(10, k) + +(d[3] || "0")), Math.pow(10, k)); }
    return null;
  }
  function expliquer(ex, v) {
    for (var i = 0; i < ex.erreurs.length; i++) if (ex.kind === "heure" ? ex.erreurs[i].v === v : qeq(ex.erreurs[i].v, v)) return ex.erreurs[i].pourquoi;
    if (ex.kind === "heure") return v > ex.valeur ? "C'est trop tard : vérifie l'addition des heures et des minutes." : "C'est trop tôt : vérifie l'addition des heures et des minutes.";
    var x = qv(v), y = qv(ex.valeur);
    if (x === -y && y !== 0) return "Attention au signe : la valeur est bonne, mais le signe est faux.";
    if (y !== 0 && (Math.abs(x / y - 10) < 1e-9 || Math.abs(x / y - 0.1) < 1e-9)) return "Erreur de rang : ta réponse est " + (x > y ? "dix fois trop grande" : "dix fois trop petite") + ". Vérifie la place de la virgule ou le nombre de zéros.";
    return "Ta réponse est trop " + (x > y ? "grande" : "petite") + ". Refais le calcul étape par étape.";
  }
  function verifier(ex, s) {
    var ns = normS(s); if (!ns) return { ok: false, pourquoi: "Écris une réponse." };
    var acc = ex.accepte.map(normS), v = lire(ex, s);
    if (acc.indexOf(ns) >= 0) return { ok: true };
    if (v == null) { var mots = acc.indexOf(ns.replace(/\s+/g, " ")) >= 0; return mots ? { ok: true } : { ok: false, pourquoi: ex.kind === "heure" ? "Écris une heure, par exemple « 14 h 05 »." : "Écris un nombre (virgule ou point acceptés) ou une fraction comme « 3/4 »." }; }
    if (ex.kind === "heure") return v === ex.valeur ? { ok: true } : { ok: false, pourquoi: expliquer(ex, v) };
    if (qeq(v, ex.valeur)) {
      if (ex.irr) { var m = normS(s).replace(/ /g, "").match(/^(-?\d+)\/(\d+)$/); if (m && pg(+m[1], +m[2]) !== 1) return { ok: false, equiv: true, pourquoi: "C'est la bonne valeur, mais la fraction n'est pas simplifiée au maximum : divise encore le haut et le bas par " + pg(+m[1], +m[2]) + "." }; }
      return { ok: true };
    }
    return { ok: false, pourquoi: expliquer(ex, v) };
  }

  /* ---------- Tirage ---------- */
  function typesDispo(niveau, theme) {
    var t = ORDRE.filter(function (id) { var T = TYPES[id]; return (!theme || theme === "tout" || T.theme === theme) && niveau >= T.min && niveau <= T.max; });
    if (t.length || !theme || theme === "tout") return t;
    var best = null, dist = 99; ORDRE.forEach(function (id) { var T = TYPES[id]; if (T.theme !== theme) return; var d = niveau < T.min ? T.min - niveau : niveau - T.max; if (d < dist) { dist = d; best = []; } if (d === dist) best.push(id); });
    return best || [];
  }
  function themesDuNiveau(niveau) { return THEMES.filter(function (t) { return typesDispo(niveau, t.id).some(function (id) { var T = TYPES[id]; return niveau >= T.min && niveau <= T.max; }); }); }
  function tirerType(id, niveau, graine) {
    var T = TYPES[id], R = rng(graine == null ? Math.floor(Math.random() * 4294967295) : graine), n = Math.max(T.min, Math.min(T.max, niveau));
    for (var essai = 0; essai < 20; essai++) { var spec = T.gen(R, n); if (spec.k !== "heure") spec.negOk = /^neg_/.test(id) || id === "eq_affine" || id === "eq_deux" || id === "suite_arith"; if (valide(spec, spec.rep)) return construire(T, spec, niveau); }
    throw new Error("générateur bloqué : " + id);
  }
  function tirer(niveau, graine, opts) {
    opts = opts || {}; niveau = Math.max(1, Math.min(8, niveau | 0 || 1));
    var R = rng(graine == null ? Math.floor(Math.random() * 4294967295) : graine), dispo = typesDispo(niveau, opts.theme);
    var poids = dispo.map(function (id) { var w = opts.poids && opts.poids[id]; return w > 0 ? w : 1; }), tot = poids.reduce(function (a, b) { return a + b; }, 0);
    for (var essai = 0; essai < 12; essai++) {
      var x = R.f() * tot, i = 0; while (i < dispo.length - 1 && x >= poids[i]) { x -= poids[i]; i++; }
      var ex = tirerType(dispo[i], niveau, Math.floor(R.f() * 4294967295));
      if (!opts.eviter || !opts.eviter[ex.q]) return ex;
    }
    return ex;
  }

  /* ---------- Morceaux de voix nécessaires (pour fabriquer_voix.py) ---------- */
  function morceaux(tirages) {
    var S = {}; function add(s) { if (s && /[A-Za-zÀ-ÿ]/.test(s)) S[s] = 1; }
    for (var i = 0; i < 1000; i++) { add(l999(i)); add(inv(l999(i))); add(fem(l999(i))); }
    ["mille", "moins", "virgule", "zéro", "et", "euro", "euros", "centime", "centimes", "heure", "heures", "minute", "minutes"].forEach(add);
    for (var d = 2; d <= 150; d++) { add(ordinal(d)); add(ordPl(d, 2)); }
    PRENOMS.forEach(function (p) { add(p[0]); }); NOMS.forEach(function (o) { add(o[0]); add(o[1]); }); for (var u in UNITES) { add(UNITES[u][0]); add(UNITES[u][1]); add("en " + UNITES[u][1] + "."); }
    var k = tirages || 150;
    ORDRE.forEach(function (id) { var T = TYPES[id]; for (var n = T.min; n <= T.max; n++) for (var j = 0; j < k; j++) tirerType(id, n, (n * 7919 + j * 104729 + id.length * 31) >>> 0).voix.forEach(add); });
    return Object.keys(S).sort();
  }

  G.version = "2026-12-09";
  G.modeles = MODELES; G.themes = THEMES; G.types = TYPES; G.ordre = ORDRE;
  G.tirer = tirer; G.tirerType = tirerType; G.typesDispo = typesDispo; G.themesDuNiveau = themesDuNiveau;
  G.verifier = verifier; G.expliquer = expliquer; G.lire = lire; G.morceaux = morceaux;
  G.lettres = lettres; G.ordinal = ordinal; G.Q = Q; G.noms = NOMS; G.prenoms = PRENOMS.map(function (p) { return p[0]; });
  G.phrasesFixes = ["Calcul mental.", "Bonne réponse !", "Ce n'est pas ça.", "Voici un indice.", "Dix exercices. À vous de jouer."];
  if (typeof window !== "undefined") window.NX_GEN = G;
  if (typeof module !== "undefined" && module.exports) module.exports = G;
})();
