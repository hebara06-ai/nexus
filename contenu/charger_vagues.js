// Outil Node (non chargé par le jeu) : ajoute à QUIZ et SAVOIR le contenu des vagues nexus/contenu/vagueN.js,
// exactement comme le fait app.js dans le navigateur (ajout seulement). Utilisé par les scripts de fabrication et le vérificateur.
const fs = require("fs"), path = require("path"), vm = require("vm");
module.exports = function (QUIZ, SAVOIR, dir) {
  dir = dir || __dirname; const W = {};
  fs.readdirSync(dir).filter(f => /^vague\d+\.js$/.test(f)).sort((a, b) => parseInt(a.slice(5)) - parseInt(b.slice(5)))
    .forEach(f => vm.runInNewContext(fs.readFileSync(path.join(dir, f), "utf8"), { window: W }, { filename: f }));
  (W.NX_VAGUES || []).forEach(v => {
    if (v.quiz) QUIZ.push(...v.quiz);
    for (const c in v.savoir || {}) { const t = v.savoir[c]; if (!SAVOIR[c]) SAVOIR[c] = { e: [], a: [] }; SAVOIR[c].e.push(...(t.e || [])); SAVOIR[c].a.push(...(t.a || [])); }
  });
  return (W.NX_VAGUES || []).length;
};
