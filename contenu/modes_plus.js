/* NEXUS — contenu supplémentaire des « Autres modes » (ajout) : il s'ajoute à la suite des données de modes.js, sans rien retirer.
   Chargé après modes.js. Les formats sont les mêmes que dans modes.js. Fabriqué par fabriquer_modes_plus.js depuis les fichiers plus_*.txt. */
(function () {
  "use strict";
  var M = window.NXModes; if (!M || !M.donnees || !window.NX_MODES_PLUS) return;
  var D = M.donnees, P = window.NX_MODES_PLUS;
  function lignes(t) { return (t || "").trim() ? t.trim().split("\n").map(function (l) { return l.split("|"); }) : []; }
  function vg(t) { return t.split(", "); }
  lignes(P.intrus).forEach(function (c) { D.intrus.push({ n: +c[0], o: [c[1]].concat(vg(c[2])), x: c[3] }); });
  lignes(P.qui).forEach(function (c) { D.qui.push({ n: +c[0], o: [c[1]].concat(vg(c[2])), ind: c[3].split(" / ") }); });
  lignes(P.devin).forEach(function (c) { D.devin.push({ n: +c[0], q: c[1], o: [c[2]].concat(vg(c[3])), x: c[4] }); });
  lignes(P.dates).forEach(function (c) { D.dates.push({ n: +c[0], v: +c[1], t: c[2] }); });
  lignes(P.listes).forEach(function (c) { D.listes.push({ n: +c[0], t: c[1], q: c[2], u: c[3], e: c[4].split(";").map(function (p) { var k = p.split("="); return { t: k[0], v: parseFloat(k[1].replace(",", ".")), s: k[1] }; }) }); });
  lignes(P.paires).forEach(function (c) { D.paires.push({ n: +c[0], t: c[1], p: c[2].split(";").map(function (p) { return p.split("="); }) }); });
})();
