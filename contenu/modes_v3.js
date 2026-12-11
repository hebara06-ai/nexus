/* NEXUS — modes supplémentaires de la base V3 (ajout) : drapeaux, carte et boussole, image mystère, son mystère,
   enquête, mémoire, duel et boss final. Chargé après modes.js : il ajoute ses modes à window.NXModes sans rien retirer.
   Aucune image ni aucun son téléchargé : les drapeaux sont dessinés, les mélodies (toutes du domaine public) sont jouées par le jeu.
   Voix : Denise lit seulement ce qui est enregistré (A.dire), jamais de voix robot. */
(function () {
  "use strict";
  var M = window.NXModes; if (!M) return;
  function lignes(t) { return t.trim().split("\n").map(function (l) { return l.split("|"); }); }
  function mel(a) { a = a.slice(); for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)), t = a[i]; a[i] = a[j]; a[j] = t; } return a; }

  /* ---------- Drapeaux : niveau | pays | dessin. Seulement des drapeaux qu'on peut dessiner fidèlement sans armoiries. ----------
     v: bandes verticales ; h: bandes horizontales (*2 = bande double) ; nord: fond, croix[, liseré] ; rond: fond, disque[, position] ;
     suisse: fond, croix ; laterale: bande du mât, haut, bas, largeur de la bande du mât. */
  var DRAPEAUX = `
1|La France|v:bleu,blanc,rouge
1|Le Japon|rond:blanc,rouge
2|L'Italie|v:vert,blanc,rouge
2|L'Allemagne|h:noir,rouge,or
2|La Belgique|v:noir,jaune,rouge
2|La Suisse|suisse:rouge,blanc
3|L'Irlande|v:vert,blanc,orange
3|La Russie|h:blanc,bleu,rouge
3|Les Pays-Bas|h:rouge,blanc,bleu
3|La Suède|nord:bleu,jaune
3|Le Danemark|nord:rouge,blanc
4|La Norvège|nord:rouge,bleu,blanc
4|La Finlande|nord:blanc,bleu
4|La Pologne|h:blanc,rouge
4|L'Ukraine|h:bleu,jaune
4|L'Autriche|h:rouge,blanc,rouge
5|La Hongrie|h:rouge,blanc,vert
5|L'Islande|nord:bleu,rouge,blanc
5|La Roumanie|v:bleu,jaune,rouge
5|Le Nigeria|v:vert,blanc,vert
5|La Côte d'Ivoire|v:orange,blanc,vert
5|La Colombie|h:jaune*2,bleu,rouge
5|Le Pérou|v:rouge,blanc,rouge
6|La Bulgarie|h:blanc,vert,rouge
6|La Lituanie|h:jaune,vert,rouge
6|L'Estonie|h:bleu,noir,blanc
6|Le Mali|v:vert,jaune,rouge
6|La Guinée|v:rouge,jaune,vert
6|Le Bangladesh|rond:vertfonce,rouge,0.45
6|La Thaïlande|h:rouge,blanc,bleu*2,blanc,rouge
7|La Lettonie|h:carmin*2,blanc,carmin*2
7|L'Arménie|h:rouge,bleu,orange
7|Le Gabon|h:vert,jaune,bleu
7|La Sierra Leone|h:vert,blanc,bleu
7|Le Yémen|h:rouge,blanc,noir
7|Maurice|h:rouge,bleu,jaune,vert
8|Les Palaos|rond:bleuciel,jaune,0.45
8|Le Bénin|laterale:vert,jaune,rouge,0.4
8|Madagascar|laterale:blanc,rouge,vert,0.333`;
  var COUL = { bleu: "#0055A4", blanc: "#FFFFFF", rouge: "#D52B1E", vert: "#009246", noir: "#000000", jaune: "#FCD116", or: "#FFCE00", orange: "#FF8200", carmin: "#9E3039", vertfonce: "#006A4E", bleuciel: "#4AADD6" };
  /* Tous les autres pays du monde : niveau | code | pays. Images libres « flag-icons » (licence MIT), dans le dossier drapeaux/. */
  var MONDE = `
1|us|Les États-Unis
1|gb|Le Royaume-Uni
1|ca|Le Canada
1|es|L'Espagne
1|br|Le Brésil
2|cn|La Chine
2|pt|Le Portugal
2|gr|La Grèce
2|ma|Le Maroc
2|dz|L'Algérie
2|tn|La Tunisie
2|mx|Le Mexique
2|ar|L'Argentine
2|in|L'Inde
2|tr|La Turquie
2|kr|La Corée du Sud
2|au|L'Australie
3|sn|Le Sénégal
3|eg|L'Égypte
3|ly|La Libye
3|za|L'Afrique du Sud
3|cm|Le Cameroun
3|il|Israël
3|sa|L'Arabie saoudite
3|cl|Le Chili
3|cu|Cuba
3|jm|La Jamaïque
3|nz|La Nouvelle-Zélande
3|cz|La Tchéquie
3|hr|La Croatie
3|lu|Le Luxembourg
3|mc|Monaco
3|va|Le Vatican
3|vn|Le Viêt Nam
4|ht|Haïti
4|lb|Le Liban
4|sy|La Syrie
4|iq|L'Irak
4|ir|L'Iran
4|ps|La Palestine
4|jo|La Jordanie
4|ae|Les Émirats arabes unis
4|qa|Le Qatar
4|pk|Le Pakistan
4|af|L'Afghanistan
4|id|L'Indonésie
4|ph|Les Philippines
4|my|La Malaisie
4|sg|Singapour
4|kp|La Corée du Nord
4|gh|Le Ghana
4|ke|Le Kenya
4|et|L'Éthiopie
4|cd|La République démocratique du Congo
4|cg|Le Congo
4|bf|Le Burkina Faso
4|ne|Le Niger
4|td|Le Tchad
4|mr|La Mauritanie
4|tg|Le Togo
4|ve|Le Venezuela
4|uy|L'Uruguay
4|bo|La Bolivie
4|ec|L'Équateur
4|py|Le Paraguay
4|al|L'Albanie
4|rs|La Serbie
4|sk|La Slovaquie
4|si|La Slovénie
4|ba|La Bosnie-Herzégovine
4|cy|Chypre
4|mt|Malte
4|ad|Andorre
4|sm|Saint-Marin
4|li|Le Liechtenstein
5|np|Le Népal
5|lk|Le Sri Lanka
5|mm|Le Myanmar
5|kh|Le Cambodge
5|la|Le Laos
5|mn|La Mongolie
5|kz|Le Kazakhstan
5|uz|L'Ouzbékistan
5|ge|La Géorgie
5|az|L'Azerbaïdjan
5|by|La Biélorussie
5|md|La Moldavie
5|mk|La Macédoine du Nord
5|me|Le Monténégro
5|kw|Le Koweït
5|bh|Bahreïn
5|om|Oman
5|tz|La Tanzanie
5|ug|L'Ouganda
5|rw|Le Rwanda
5|bi|Le Burundi
5|ao|L'Angola
5|mz|Le Mozambique
5|zm|La Zambie
5|zw|Le Zimbabwe
5|na|La Namibie
5|bw|Le Botswana
5|so|La Somalie
5|sd|Le Soudan
5|ss|Le Soudan du Sud
5|cf|La République centrafricaine
5|gw|La Guinée-Bissau
5|gm|La Gambie
5|lr|Le Liberia
5|cv|Le Cap-Vert
5|pa|Le Panama
5|cr|Le Costa Rica
5|gt|Le Guatemala
5|hn|Le Honduras
5|sv|Le Salvador
5|ni|Le Nicaragua
5|do|La République dominicaine
6|bs|Les Bahamas
6|bb|La Barbade
6|tt|Trinité-et-Tobago
6|gy|Le Guyana
6|sr|Le Suriname
6|bz|Le Belize
6|dj|Djibouti
6|er|L'Érythrée
6|gq|La Guinée équatoriale
6|km|Les Comores
6|sc|Les Seychelles
6|mw|Le Malawi
6|ls|Le Lesotho
6|sz|L'Eswatini
6|tj|Le Tadjikistan
6|kg|Le Kirghizistan
6|tm|Le Turkménistan
6|bt|Le Bhoutan
6|mv|Les Maldives
6|bn|Brunei
6|tl|Le Timor oriental
6|pg|La Papouasie-Nouvelle-Guinée
6|fj|Les Fidji
7|ws|Les Samoa
7|to|Les Tonga
7|vu|Le Vanuatu
7|sb|Les Îles Salomon
7|ki|Les Kiribati
7|tv|Les Tuvalu
7|nr|Nauru
7|mh|Les Îles Marshall
7|fm|Les États fédérés de Micronésie
7|st|Sao Tomé-et-Principe
7|ag|Antigua-et-Barbuda
7|dm|La Dominique
7|gd|La Grenade
8|kn|Saint-Christophe-et-Niévès
8|lc|Sainte-Lucie
8|vc|Saint-Vincent-et-les-Grenadines
`;
  function svgDrapeau(spec) {
    if (spec.indexOf("img:") === 0) return '<img src="drapeaux/' + spec.slice(4) + '.svg" alt="" draggable="false" style="width:200px;height:150px;border:1px solid #555;border-radius:3px;display:block;margin:8px auto;background:#fff">';
    var p = spec.split(":"), t = p[0], c = p[1].split(","), W = 300, H = 200, r = [];
    function rect(x, y, w, h, k) { r.push('<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" fill="' + COUL[k] + '"/>'); }
    if (t === "v" || t === "h") {
      var b = []; c.forEach(function (k) { var m = k.split("*"); b.push({ k: m[0], p: +(m[1] || 1) }); }); var tot = b.reduce(function (s, x) { return s + x.p; }, 0), pos = 0;
      b.forEach(function (x) { var L = (t === "v" ? W : H) * x.p / tot; if (t === "v") rect(pos, 0, L + 0.5, H, x.k); else rect(0, pos, W, L + 0.5, x.k); pos += L; });
    } else if (t === "nord") {
      rect(0, 0, W, H, c[0]); var cx = W * 0.375, e = H * 0.143;
      if (c[2]) { var e2 = e * 1.9; rect(cx - e2 / 2, 0, e2, H, c[2]); rect(0, H / 2 - e2 / 2, W, e2, c[2]); }
      rect(cx - e / 2, 0, e, H, c[1]); rect(0, H / 2 - e / 2, W, e, c[1]);
    } else if (t === "rond") {
      rect(0, 0, W, H, c[0]); r.push('<circle cx="' + W * +(c[2] || 0.5) + '" cy="' + H / 2 + '" r="' + H * 0.3 + '" fill="' + COUL[c[1]] + '"/>');
    } else if (t === "suisse") {
      W = H; rect(0, 0, W, H, c[0]); rect(W * 0.41, H * 0.19, W * 0.18, H * 0.62, c[1]); rect(W * 0.19, H * 0.41, W * 0.62, H * 0.18, c[1]);
    } else if (t === "laterale") {
      var l = W * +c[3]; rect(0, 0, l + 0.5, H, c[0]); rect(l, 0, W - l, H / 2 + 0.5, c[1]); rect(l, H / 2, W - l, H / 2, c[2]);
    }
    return '<svg viewBox="0 0 ' + W + " " + H + '" style="width:' + (W === H ? 150 : 225) + 'px;height:150px;border:1px solid #555;border-radius:3px;display:block;margin:8px auto">' + r.join("") + "</svg>";
  }

  /* ---------- Carte et boussole : coordonnées (latitude, longitude) puis trajets « niveau | départ | arrivée ». ---------- */
  var VILLES = { "Paris": [48.86, 2.35], "Lille": [50.63, 3.06], "Toulouse": [43.60, 1.44], "Brest": [48.39, -4.49], "Strasbourg": [48.57, 7.75], "Nice": [43.70, 7.27],
    "Lyon": [45.76, 4.84], "Bordeaux": [44.84, -0.58], "Marseille": [43.30, 5.37], "Genève": [46.20, 6.14], "Bruxelles": [50.85, 4.35], "Londres": [51.51, -0.13],
    "Madrid": [40.42, -3.70], "Rome": [41.90, 12.50], "Berlin": [52.52, 13.40], "Lisbonne": [38.72, -9.14], "Athènes": [37.98, 23.73], "Moscou": [55.76, 37.62],
    "Oslo": [59.91, 10.75], "Stockholm": [59.33, 18.07], "Reykjavik": [64.15, -21.94], "Istanbul": [41.01, 28.98], "Le Caire": [30.04, 31.24], "Alger": [36.75, 3.06],
    "Rabat": [34.02, -6.84], "Dakar": [14.69, -17.44], "Nairobi": [-1.29, 36.82], "Le Cap": [-33.92, 18.42], "New York": [40.71, -74.01], "Montréal": [45.50, -73.57],
    "Los Angeles": [34.05, -118.24], "Mexico": [19.43, -99.13], "Lima": [-12.05, -77.04], "Rio de Janeiro": [-22.91, -43.17], "Buenos Aires": [-34.60, -58.38],
    "Tokyo": [35.68, 139.69], "Pékin": [39.90, 116.40], "New Delhi": [28.61, 77.21], "Bangkok": [13.76, 100.50], "Sydney": [-33.87, 151.21] };
  var TRAJETS = `
1|Paris|Lille
1|Paris|Toulouse
1|Paris|Brest
1|Paris|Strasbourg
1|Paris|Nice
2|Paris|Londres
2|Londres|Madrid
2|Paris|Rome
2|Londres|Berlin
2|Lyon|Bordeaux
2|Marseille|Lille
3|Madrid|Rome
3|Rome|Berlin
3|Berlin|Oslo
3|Londres|Moscou
3|Paris|Alger
3|Paris|New York
3|Lyon|Marseille
4|Le Caire|Nairobi
4|Le Caire|Le Cap
4|New York|Los Angeles
4|New York|Montréal
4|Tokyo|Pékin
4|Paris|Le Caire
4|Alger|Madrid
5|Mexico|Los Angeles
5|Rio de Janeiro|Buenos Aires
5|Lima|Buenos Aires
5|New Delhi|Bangkok
5|Stockholm|Oslo
5|Athènes|Istanbul
6|Bruxelles|Strasbourg
6|Nice|Lyon
6|Sydney|Tokyo
6|Brest|Bordeaux
6|Dakar|Rio de Janeiro
6|Reykjavik|Oslo
7|Strasbourg|Bruxelles
7|Alger|Rome
7|Montréal|Mexico
7|Le Caire|Istanbul
7|Bangkok|Tokyo
8|Londres|Reykjavik
8|Montréal|Lima
8|Mexico|Lima
8|Nairobi|New Delhi
8|Sydney|Bangkok
8|Moscou|New Delhi`;
  var DIRS = ["Au nord", "Au nord-est", "À l'est", "Au sud-est", "Au sud", "Au sud-ouest", "À l'ouest", "Au nord-ouest"];
  /* Angle sur une carte ordinaire (nord en haut), en degrés depuis le nord, dans le sens des aiguilles d'une montre. */
  function angle(a, b) { var A = VILLES[a], B = VILLES[b], dx = (B[1] - A[1]) * Math.cos((A[0] + B[0]) / 2 * Math.PI / 180), dy = B[0] - A[0]; return (Math.atan2(dx, dy) * 180 / Math.PI + 360) % 360; }
  function km(a, b) { var A = VILLES[a], B = VILLES[b], R = Math.PI / 180, h = Math.pow(Math.sin((B[0] - A[0]) * R / 2), 2) + Math.cos(A[0] * R) * Math.cos(B[0] * R) * Math.pow(Math.sin((B[1] - A[1]) * R / 2), 2); return 6371 * 2 * Math.asin(Math.sqrt(h)); }
  /* Trajets fabriqués à partir des villes : chaque paire de villes une seule fois, en gardant seulement les directions nettes
     (au moins dix degrés loin de la limite entre deux directions) et sans traverser le Pacifique, pour rester fidèle à une carte ordinaire. */
  var FR = ["Paris", "Lille", "Toulouse", "Brest", "Strasbourg", "Nice", "Lyon", "Bordeaux", "Marseille"];
  var EU = FR.concat(["Genève", "Bruxelles", "Londres", "Madrid", "Rome", "Berlin", "Lisbonne", "Athènes", "Moscou", "Oslo", "Stockholm", "Reykjavik", "Istanbul"]);
  function trajetsAuto(deja) {
    var noms = Object.keys(VILLES), r = [], vu = {};
    deja.forEach(function (t) { vu[t.a + ">" + t.b] = vu[t.b + ">" + t.a] = 1; });
    for (var i = 0; i < noms.length; i++) for (var j = i + 1; j < noms.length; j++) {
      var a = noms[(i + j) % 2 ? i : j], b = noms[(i + j) % 2 ? j : i];
      if (vu[a + ">" + b] || Math.abs(VILLES[a][1] - VILLES[b][1]) > 180) continue;
      var g = ((angle(a, b) - 22.5) % 45 + 45) % 45; if (g < 10 || g > 35) continue;
      var fa = FR.indexOf(a) >= 0, fb = FR.indexOf(b) >= 0, ea = EU.indexOf(a) >= 0, eb = EU.indexOf(b) >= 0;
      var n = fa && fb ? (a === "Paris" || b === "Paris" ? 1 : 2) : (fa || fb) && ea && eb ? 3 : ea && eb ? 4 : ea || eb ? 5 : 6;
      if (g < 14 || g > 31) n++; if (km(a, b) > 12000) n++;
      r.push({ n: Math.min(8, n), a: a, b: b });
    }
    return r;
  }
  function questionCarte(t) { return "Sur une carte, en partant de " + t.a + ", dans quelle direction se trouve " + t.b + " ?"; }

  /* ---------- Image mystère : niveau | emoji | bonne réponse | trois fausses. Emojis anciens, présents sur les vieilles tablettes. ---------- */
  var IMAGES = `
1|🐘|L'éléphant|Le rhinocéros, L'hippopotame, Le buffle
1|🐢|La tortue|L'escargot, Le hérisson, Le crabe
1|🍉|La pastèque|Le melon, La courgette, Le concombre
1|🚀|La fusée|L'avion, L'hélicoptère, Le satellite
1|🎃|La citrouille|L'orange, La pomme, La tomate
1|🐸|La grenouille|Le lézard, La tortue, Le crapaud
2|🐙|La pieuvre|La méduse, Le calmar, L'étoile de mer
2|🍍|L'ananas|La noix de coco, La mangue, La papaye
2|🌵|Le cactus|Le palmier, Le sapin, Le bambou
2|🐌|L'escargot|La limace, Le coquillage, La chenille
2|⚓|L'ancre|Le harpon, Le crochet, La boussole
2|🐝|L'abeille|La guêpe, La mouche, Le papillon
3|🌋|Le volcan|La montagne, Le désert, Le geyser
3|🎻|Le violon|La guitare, Le violoncelle, La harpe
3|🐳|La baleine|Le requin, Le dauphin, Le phoque
3|🍄|Le champignon|Le parapluie, La fleur, La noisette
3|🔔|La cloche|La trompette, Le tambour, Le gong
3|🐼|Le panda|L'ours brun, Le koala, Le raton laveur
4|🔭|Le télescope|Le microscope, Les jumelles, Le périscope
4|⌛|Le sablier|La clepsydre, Le métronome, Le cadran solaire
4|🐨|Le koala|Le panda, Le wombat, Le paresseux
4|🏰|Le château|La cathédrale, Le phare, Le moulin
4|🎡|La grande roue|Le manège, Les montagnes russes, Le moulin à vent
4|🐊|Le crocodile|Le lézard, Le serpent, L'iguane
5|🔬|Le microscope|Le télescope, La loupe, La balance
5|🐫|Le chameau|Le dromadaire, Le lama, L'alpaga
5|🐪|Le dromadaire|Le chameau, Le lama, La girafe
5|🚂|La locomotive à vapeur|Le tramway, Le métro, Le camion
5|🍆|L'aubergine|La courgette, Le poivron, La figue
5|💎|Le diamant|Le cristal de sel, La perle, L'ambre
6|🗽|La statue de la Liberté|Le Christ rédempteur, La Vénus de Milo, Le Penseur
6|🗻|Le mont Fuji|Le Kilimandjaro, Le Vésuve, Le mont Blanc
6|🎺|La trompette|Le trombone, Le saxophone, La clarinette
6|🐡|Le poisson-globe|L'oursin, Le poisson-lune, Le poisson-clown
7|🗼|La tour de Tokyo|La tour Eiffel, La tour de Pise, La tour CN
7|🎐|Le carillon à vent|La lanterne, Le cerf-volant, L'éventail
7|🎍|La décoration de bambou du Nouvel An japonais|Le bouquet de mariée, Le sapin de Noël, La couronne de l'Avent
8|🎑|La fête japonaise de la contemplation de la Lune|La fête des lanternes chinoise, La fête des cerisiers en fleurs, Le Nouvel An vietnamien
8|🗾|La carte du Japon|La carte de l'Italie, La carte du Chili, La carte de la Nouvelle-Zélande
1|🐶|Le chien|Le loup, Le renard, L'ours
1|🐱|Le chat|Le tigre, Le lion, Le lapin
1|🐷|Le cochon|Le mouton, La vache, Le sanglier
1|🍓|La fraise|La framboise, La cerise, La tomate
1|🍌|La banane|Le citron, La courgette, Le maïs
1|🚗|La voiture|Le camion, Le bus, Le tracteur
1|🐰|Le lapin|Le hamster, La souris, L'écureuil
2|🐞|La coccinelle|L'araignée, La fourmi, La punaise
2|🐬|Le dauphin|Le requin, La baleine, Le phoque
2|🐍|Le serpent|Le ver de terre, Le lézard, L'anguille
2|🍇|Le raisin|Les myrtilles, Les cerises, Les olives
2|🌻|Le tournesol|La marguerite, La rose, La tulipe
2|🚲|Le vélo|La moto, La trottinette, Le skateboard
2|🎈|Le ballon de baudruche|La bulle de savon, Le cerf-volant, La montgolfière
3|🐯|Le tigre|Le lion, Le léopard, Le lynx
3|🐒|Le singe|L'ours, Le paresseux, Le raton laveur
3|🍋|Le citron|Le pamplemousse, L'orange, La mangue
3|🎸|La guitare|Le violon, La harpe, Le piano
3|🚁|L'hélicoptère|L'avion, Le drone, Le planeur
3|🌽|Le maïs|Le blé, Le riz, L'avoine
3|🎹|Le clavier de piano|La harpe, La batterie, Le xylophone
4|🐗|Le sanglier|Le cochon, L'ours, Le blaireau
4|🐩|Le caniche|Le mouton, Le chihuahua, Le berger allemand
4|🐉|Le dragon|Le dinosaure, Le crocodile, Le serpent de mer
4|🎷|Le saxophone|La trompette, La clarinette, Le trombone
4|🚜|Le tracteur|Le bulldozer, Le camion, La moissonneuse
4|🍣|Les sushis|Les raviolis, Les crêpes, Les nems
4|🐚|Le coquillage|L'oursin, Le corail, L'étoile de mer
5|🌰|La châtaigne|La noisette, La noix, Le gland
5|🍜|Le bol de nouilles|La soupe de légumes, Le riz cantonais, Le bol de céréales
5|🎰|La machine à sous|Le distributeur de billets, Le juke-box, Le flipper
6|🗿|La statue de l'île de Pâques|Le totem amérindien, Le sphinx de Gizeh, Le menhir
6|🍙|La boule de riz japonaise|Le gâteau de riz, Le sandwich, La crêpe
6|🍱|La boîte à repas japonaise|La boîte de chocolats, La trousse, Le plateau de fromages
6|🏯|Le château japonais|Le château fort européen, Le temple grec, La mosquée
7|⛩|Le portail d'un sanctuaire japonais|L'arc de triomphe, La porte de Brandebourg, La porte d'une ville romaine
7|🀄|Une pièce du jeu de mah-jong|Une carte à jouer, Un domino, Un timbre chinois
8|🎏|Les carpes en tissu de la fête des enfants au Japon|Les lanternes de la fête de la mi-automne, Les drapeaux de prière tibétains, Les cerfs-volants du Nouvel An
8|🎎|Les poupées de la fête des filles au Japon|Les poupées russes, Les marionnettes du théâtre bunraku, Les figurines de la crèche
8|🍡|Les brochettes de boulettes de riz japonaises|Les brochettes de fruits, Les bonbons à la menthe, Les perles de tapioca
8|🎋|L'arbre à vœux de la fête des étoiles au Japon|Le sapin de Noël, Le mât de cocagne, La couronne de l'Avent
8|🍢|La brochette d'oden japonaise|La brochette de bonbons, Le kebab, Les boulettes de viande`;

  /* ---------- Son mystère : mélodies du domaine public. niveau | titre | battements par minute | notes (nom:durée en temps). ---------- */
  var MELODIES = `
1|Frère Jacques|120|C4 D4 E4 C4 C4 D4 E4 C4 E4 F4 G4:2 E4 F4 G4:2
1|Ah ! vous dirai-je, maman|110|C4 C4 G4 G4 A4 A4 G4:2 F4 F4 E4 E4 D4 D4 C4:2
1|Joyeux anniversaire|100|G4:.75 G4:.25 A4 G4 C5 B4:2 G4:.75 G4:.25 A4 G4 D5 C5:2
2|Au clair de la lune|110|C4 C4 C4 D4 E4:2 D4:2 C4 E4 D4 D4 C4:3
2|Vive le vent|150|E4 E4 E4:2 E4 E4 E4:2 E4 G4 C4:1.5 D4:.5 E4:3
3|L'Hymne à la joie, de Beethoven|120|E4 E4 F4 G4 G4 F4 E4 D4 C4 C4 D4 E4 E4:1.5 D4:.5 D4:2
3|La Marseillaise|100|D4:.75 D4:.25 G4 G4 A4 A4 D5:1.5 B4:.5 G4:2
3|Douce nuit|90|G4:1.5 A4:.5 G4 E4:3 G4:1.5 A4:.5 G4 E4:3
4|La Lettre à Élise, de Beethoven|90|E5:.5 D#5:.5 E5:.5 D#5:.5 E5:.5 B4:.5 D5:.5 C5:.5 A4:2
4|La Cucaracha|150|C4:.5 C4:.5 C4:.5 F4 A4 C4:.5 C4:.5 C4:.5 F4 A4:2
4|Mon beau sapin|100|D4 G4:.75 G4:.25 G4:1.5 A4:.5 B4:.75 B4:.25 B4:2
5|La Cinquième Symphonie de Beethoven|110|G4:.5 G4:.5 G4:.5 D#4:2.5 F4:.5 F4:.5 F4:.5 D4:2.5
5|La marche nuptiale de Lohengrin, de Wagner|80|C4 F4:.75 F4:.25 F4:2 C4 G4:.75 E4:.25 F4:2
5|La Berceuse de Brahms|100|E4:.5 E4:.5 G4:2 E4:.5 E4:.5 G4:2 E4:.5 G4:.5 C5 B4:1.5 A4:.5 A4 G4:2
6|La Marche turque, de Mozart|130|B4:.25 A4:.25 G#4:.25 A4:.25 C5 D5:.25 C5:.25 B4:.25 C5:.25 E5 F5:.25 E5:.25 D#5:.25 E5:.25 B5:.25 A5:.25 G#5:.25 A5:.25 B5:.25 A5:.25 G#5:.25 A5:.25 C6:2
6|Le Beau Danube bleu, de Strauss|150|D4 D4 F#4 A4:2 A5:.5 A5:1.5 F#5:.5 F#5:1.5 D4 D4 F#4 A4:2 A5:.5 A5:1.5 G5:.5 G5:1.5
7|Dans l'antre du roi de la montagne, de Grieg|130|B3:.5 C#4:.5 D4:.5 E4:.5 F#4:.5 D4:.5 F#4 F4:.5 C#4:.5 F4 E4:.5 C4:.5 E4
7|L'amour est un oiseau rebelle, dans Carmen de Bizet|90|D5:1.5 C#5:.5 C5 C5 B4:.67 A#4:.67 A4:.66 G#4:1.5 G4:.5 G4 F4
8|Le Printemps, de Vivaldi|110|E5 G#5 G#5 G#5 F#5:.5 E5:.5 B5:2.5 B5:.5 A5:.5 G#5 G#5 G#5 F#5:.5 E5:.5 B5:2.5
1|Alouette, gentille alouette|120|C4:.75 D4:.25 E4 E4 D4:.75 C4:.25 D4:.5 E4:.5 C4 G3 C4:.75 D4:.25 E4 E4 D4:.75 C4:.25 D4:.5 E4:.5 C4:2
1|Marie avait un petit agneau|120|E4 D4 C4 D4 E4 E4 E4:2 D4 D4 D4:2 E4 G4 G4:2
1|Dans la ferme de Mathurin|130|G4 G4 G4 D4 E4 E4 D4:2 B4 B4 A4 A4 G4:3
1|Le pont de Londres s'est effondré|120|G4:1.5 A4:.5 G4 F4 E4 F4 G4:2 D4 E4 F4:2 E4 F4 G4:2
2|Rame, rame, rame doucement|110|C4:1.5 C4:1.5 C4 D4:.5 E4:1.5 E4 D4:.5 E4 F4:.5 G4:3
2|Nous vous souhaitons un joyeux Noël|130|D4 G4 G4:.5 A4:.5 G4:.5 F#4:.5 E4 E4 E4 A4 A4:.5 B4:.5 A4:.5 G4:.5 F#4 D4:2
2|Ce n'est qu'un au revoir|90|C4 F4:1.5 F4:.5 F4 A4 G4:1.5 F4:.5 G4 A4 F4:1.5 F4:.5 A4 C5 D5:3
3|Yankee Doodle|130|C4 C4 D4 E4 C4 E4 D4 G3 C4 C4 D4 E4 C4:2 B3:2
3|Oh ! Susanna|120|C4:.5 D4:.5 E4 G4 G4:1.5 A4:.5 G4 E4 C4:1.5 D4:.5 E4 E4 D4 C4 D4:3
3|Oh ! ma chérie Clémentine|110|C4:.75 C4:.25 C4 G3 E4:.75 E4:.25 E4 C4 C4:.75 E4:.25 G4:1.5 G4:.5 F4 E4 D4:3
3|God Save the King, l'hymne britannique|90|G4 G4 A4 F#4:1.5 G4:.5 A4 B4 B4 C5 B4:1.5 A4:.5 G4 A4 G4 F#4 G4:3
3|When the Saints Go Marching In|140|C4 E4 F4 G4:4 C4 E4 F4 G4:4 C4 E4 F4 G4:2 E4:2 C4:2 E4:2 D4:4
4|Greensleeves|110|A4 C5:2 D5 E5:1.5 F5:.5 E5 D5:2 B4 G4:1.5 A4:.5 B4 C5:2 A4 A4:1.5 G#4:.5 A4 B4:2 G#4 E4:2
4|Amazing Grace|80|C4 F4:2 A4:.5 F4:.5 A4:2 G4 F4:2 D4 C4:2 C4 F4:2 A4:.5 F4:.5 A4:2 G4 C5:3
4|L'ouverture de Guillaume Tell, de Rossini|140|E4:.25 E4:.25 E4:.5 E4:.25 E4:.25 E4:.5 E4:.25 E4:.25 A4:.5 B4:.5 C#5:1 E4:.25 E4:.25 E4:.5 E4:.25 E4:.25 E4:.5 E4:.25 E4:.25 A4:.5 B4:.5 C#5:1
5|Korobeïniki, chanson populaire russe|140|E5 B4:.5 C5:.5 D5 C5:.5 B4:.5 A4 A4:.5 C5:.5 E5 D5:.5 C5:.5 B4:1.5 C5:.5 D5 E5 C5 A4 A4:2
5|Le Canon de Pachelbel|70|F#5:2 E5:2 D5:2 C#5:2 B4:2 A4:2 B4:2 C#5:2
5|Une petite musique de nuit, de Mozart|120|G4:1.5 D4:.5 G4:1.5 D4:.5 G4:.5 D4:.5 G4:.5 B4:.5 D5:2
5|La Toccata et fugue en ré mineur, de Bach|80|A5:.25 G5:.25 A5:2 G5:.25 F5:.25 E5:.25 D5:.25 C#5 D5:3
5|L'Alléluia du Messie, de Haendel|100|D5 A4:.75 B4:.25 A4:2 D5 A4:.75 B4:.25 A4:2
6|Le Matin, de Peer Gynt, de Grieg|100|G5 E5 D5 C5 D5 E5 G5 E5 D5 C5 D5:.5 E5:.5 D5:.5 E5:.5 G5 E5 G5 A5 E5 A5 G5 E5 D5 C5:3
6|La Quarantième Symphonie de Mozart|120|D#5:.5 D5:.5 D5 D#5:.5 D5:.5 D5 D#5:.5 D5:.5 D5 A#5:2
6|La Symphonie du Nouveau Monde, de Dvořák|60|E4:1.5 G4:.5 G4:2 E4:1.5 D4:.5 C4:2 D4 E4 G4 E4 D4:3
6|La Marche funèbre de Chopin|60|C4 C4:.75 C4:.25 C4 D#4:.75 D4:.25 D4:.75 C4:.25 C4:.75 B3:.25 C4:2
6|La donna è mobile, dans Rigoletto de Verdi|130|E4:.5 E4:.5 E4:.5 G4 F4:.5 D4:1.5 D4:.5 D4:.5 D4:.5 F4 E4:.5 C4:1.5
6|Sakura, chanson populaire japonaise|80|A4 A4 B4:2 A4 A4 B4:2 A4 B4 C5 B4 A4 B4:.5 A4:.5 F4:2
7|Jésus que ma joie demeure, de Bach|100|G4:.33 A4:.33 B4:.34 D5:.33 C5:.33 C5:.34 E5:.33 D5:.33 D5:.34 G5:.33 F#5:.33 G5:.34 D5:.33 B4:.33 G4:.34
7|La Première Gymnopédie, d'Érik Satie|60|F#5 A5 G5 F#5 C#5 B4 C#5 D5 A4:3
8|Le Vol du bourdon, de Rimski-Korsakov|160|E5:.25 D#5:.25 D5:.25 C#5:.25 D5:.25 C#5:.25 C5:.25 B4:.25 C5:.25 C#5:.25 D5:.25 D#5:.25 E5:.25 D#5:.25 D5:.25 C#5:.25
8|La Promenade des Tableaux d'une exposition, de Moussorgski|100|G4 F4 A#4 C5:.5 F5:.5 D5 C5:.5 F5:.5 D5 A#4 C5 G4 F4:2`;
  var NOTE = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  function hz(n) { var m = /^([A-G])(#?)(\d)$/.exec(n); return 440 * Math.pow(2, (NOTE[m[1]] + (m[2] ? 1 : 0) + 12 * (+m[3] + 1) - 69) / 12); }
  function notes(t) { return t.split(" ").map(function (x) { var k = x.split(":"); return { f: hz(k[0]), d: +(k[1] || 1) }; }); }

  /* ---------- Enquête : énigmes de logique fabriquées au hasard, avec un seul coupable possible. ---------- */
  var SUSPECTS = ["Le jardinier", "La cuisinière", "Le majordome", "La comtesse", "Le chauffeur", "La nièce"];
  var TRAITS = [
    { id: "chapeau", oui: "Le coupable porte un chapeau.", non: "Le coupable ne porte pas de chapeau.", aff: "🎩 chapeau" },
    { id: "lunettes", oui: "Le coupable porte des lunettes.", non: "Le coupable ne porte pas de lunettes.", aff: "lunettes" },
    { id: "gants", oui: "Le coupable porte des gants.", non: "Le coupable ne porte pas de gants.", aff: "gants", min: 5 },
    { id: "parapluie", oui: "Le coupable a un parapluie.", non: "Le coupable n'a pas de parapluie.", aff: "☂ parapluie", min: 7 }
  ];
  var MANTEAUX = [{ c: "rouge", h: "#d33" }, { c: "bleu", h: "#36c" }, { c: "vert", h: "#2a2" }];
  function enquete(n) {
    var nb = n <= 2 ? 3 : n <= 4 ? 4 : n <= 6 ? 5 : 6, tr = TRAITS.filter(function (t) { return !t.min || n >= t.min; });
    for (var e = 0; e < 500; e++) {
      var S = mel(SUSPECTS).slice(0, nb).map(function (nom) { var s = { nom: nom, m: Math.floor(Math.random() * 3) }; tr.forEach(function (t) { s[t.id] = Math.random() < 0.5; }); return s; });
      var sig = S.map(function (s) { return s.m + tr.map(function (t) { return s[t.id] ? 1 : 0; }).join(""); });
      if (new Set(sig).size < nb) continue;
      var cou = S[Math.floor(Math.random() * nb)], vrais = [];
      tr.forEach(function (t) { vrais.push({ t: cou[t.id] ? t.oui : t.non, f: function (s) { return s[t.id] === cou[t.id]; } }); });
      MANTEAUX.forEach(function (m, i) { if (i === cou.m) vrais.push({ t: "Le manteau du coupable est " + m.c + ".", f: function (s) { return s.m === i; } }); else vrais.push({ t: "Le manteau du coupable n'est pas " + m.c + ".", f: function (s) { return s.m !== i; } }); });
      var reste = S.slice(), ind = [];
      mel(vrais).forEach(function (v) { if (reste.length > 1) { var r = reste.filter(v.f); if (r.length < reste.length) { reste = r; ind.push(v.t); } } });
      if (reste.length === 1 && ind.length >= (n >= 5 ? 3 : 2)) return { S: S, cou: S.indexOf(cou), ind: ind, tr: tr };
    }
    return null;
  }
  function phrasesEnquete() { var t = []; TRAITS.forEach(function (x) { t.push(x.oui, x.non); }); MANTEAUX.forEach(function (m) { t.push("Le manteau du coupable est " + m.c + ".", "Le manteau du coupable n'est pas " + m.c + "."); }); return t; }

  var D = {
    drapeaux: lignes(DRAPEAUX).map(function (c) { return { n: +c[0], o: c[1], s: c[2] }; }).concat(lignes(MONDE).map(function (c) { return { n: +c[0], o: c[2], s: "img:" + c[1] }; })),
    trajets: (function () { var T = lignes(TRAJETS).map(function (c) { return { n: +c[0], a: c[1], b: c[2] }; }); return T.concat(trajetsAuto(T)); })(),
    images: lignes(IMAGES).map(function (c) { return { n: +c[0], e: c[1], o: [c[2]].concat(c[3].split(", ")) }; }),
    melodies: lignes(MELODIES).map(function (c) { return { n: +c[0], t: c[1], bpm: +c[2], notes: c[3] }; })
  };
  var PH = {
    drap: "À quel pays appartient ce drapeau ?", image: "Qu'est-ce qui se cache sous les cases ?", son: "Écoutez bien. Quelle est cette mélodie ?",
    enq: "Lisez les indices. Qui est le coupable ?", mem: "Retrouvez les paires.", j1: "Au tour du joueur un.", j2: "Au tour du joueur deux.",
    g1: "Le joueur un gagne le duel !", g2: "Le joueur deux gagne le duel !", ega: "Égalité parfaite !",
    boss: "Affrontez-moi, si vous l'osez.", touche: "Touché !", vie: "Vous perdez une vie.", vaincu: "Je suis vaincu… pour cette fois.", perdu: "Vous avez perdu. Mon royaume vous garde."
  };
  var NOUVEAUX = [
    { id: "drap", ic: "🏳️", nom: "Drapeaux", d: "À quel pays est ce drapeau ?" },
    { id: "carte", ic: "🧭", nom: "Carte et boussole", d: "Nord, sud, est ou ouest ?" },
    { id: "image", ic: "🖼️", nom: "Image mystère", d: "Devinez l'image cachée sous les cases." },
    { id: "son", ic: "🎵", nom: "Son mystère", d: "Reconnaissez la mélodie." },
    { id: "enq", ic: "🔍", nom: "Enquête", d: "Trouvez le coupable grâce aux indices." },
    { id: "mem", ic: "🃏", nom: "Mémoire", d: "Retournez les cartes et retrouvez les paires." },
    { id: "duel", ic: "⚔️", nom: "Duel", d: "Deux joueurs, un seul appareil." },
    { id: "boss", ic: "👑", nom: "Boss final", d: "Battez Hadès avant de perdre vos trois vies." }
  ];

  /* Chaque mode reçoit les outils communs de modes.js (O) : cadre, pil, txt, choix, bloquer, verdict, suite, melange, bilan, tirer. */
  function jouer(id, O) {
    var A = O.A, $ = O.$, esc = A.esc, m = NOUVEAUX.filter(function (x) { return x.id === id; })[0], s = O.s, n = O.n, k = 0, pts = 0;
    function vivant() { return s === O.session(); }
    var total = { drap: 10, carte: 10, image: 6, son: 6, enq: 5 }[id], max = id === "image" ? 24 : total, pile;
    function tete() { return O.pil("Manche", (k + 1) + " / " + total) + O.pil("Score", pts + " / " + max); }
    function apres() { if (!vivant()) return; k++; if (k >= total) O.bilan(m, pts, " / " + max, pts / max, n); else tour(); }
    function qcm(haut, o, x, dit, pre) {
      O.cadre(m, tete(), haut + O.choix(O.melange(o))); if (dit) Promise.resolve(A.dire(dit)).then(function () { return O.lire(s); }); if (pre) pre();
      document.querySelectorAll("[data-c]").forEach(function (b) { b.onclick = function () { var c = +b.dataset.c, ok = c === 0; if (ok) pts++; A.Voice.flush(); O.bloquer(0, c); O.verdict(ok, ok ? "" : "Réponse : " + o[0], esc(x || "")); O.suite(apres, k === total - 1); }; });
    }
    function proches(L, e, cle) { return mel(L.filter(function (x) { return x !== e; })).sort(function (a, b) { return Math.abs(a.n - e.n) - Math.abs(b.n - e.n); }).slice(0, 3).map(function (x) { return x[cle]; }); }
    function tour() {
      if (!vivant()) return; var e = pile ? pile[k] : null;
      if (id === "drap") qcm(svgDrapeau(e.s) + O.txt(esc(PH.drap)), [e.o].concat(proches(D.drapeaux, e, "o")), "", PH.drap);
      else if (id === "carte") {
        var a = angle(e.a, e.b), bon = Math.round(a / 45) % 8, f = [(bon + 2) % 8, (bon + 4) % 8, (bon + 6) % 8, (bon + 1) % 8, (bon + 7) % 8];
        var d = km(e.a, e.b), dk = d < 1000 ? Math.round(d / 10) * 10 : Math.round(d / 100) * 100;
        qcm(O.txt(esc(questionCarte(e))) + '<p class="mut" style="margin:2px 0;font-size:.85rem">Sur une carte ordinaire, le nord est en haut.</p>', [DIRS[bon]].concat(mel(f).slice(0, 3).map(function (i) { return DIRS[i]; })),
          e.b + " se trouve à environ " + dk.toLocaleString("fr-FR") + " km de " + e.a + ", " + DIRS[bon].toLowerCase() + ".", questionCarte(e));
      }
      else if (id === "image") image(e); else if (id === "son") son(e); else if (id === "enq") enq();
    }
    function image(e) {
      var ordre = mel([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15]), paliers = [3, 6, 10, 16], st = 0;
      O.cadre(m, tete(), '<div style="position:relative;width:200px;height:200px;margin:8px auto;background:#223;border-radius:8px;overflow:hidden"><div style="font-size:150px;line-height:200px;text-align:center">' + e.e + '</div><div id="mcases" style="position:absolute;top:0;left:0;right:0;bottom:0;display:grid;grid-template-columns:repeat(4,1fr)">' + ordre.map(function () { return '<div style="background:#3a2f55;border:1px solid #1a1428"></div>'; }).join("") + "</div></div>" +
        '<p class="mut" id="mpts" style="margin:4px 0;font-size:.85rem"></p><button class="ghost sm" id="mplus">🔍 Révéler plus</button>' + O.choix(O.melange(e.o)));
      var C = [].slice.call(document.querySelectorAll("#mcases div"));
      function aff() { for (var i = 0; i < paliers[st]; i++) C[ordre[i]].style.visibility = "hidden"; $("#mpts").textContent = "Bonne réponse maintenant : " + (4 - st) + (st < 3 ? " points" : " point"); if (st === 3) $("#mplus").style.display = "none"; }
      aff(); Promise.resolve(A.dire(PH.image)).then(function () { return O.lire(s); }); $("#mplus").onclick = function () { if (st < 3) { st++; A.Aud.play("tick"); aff(); } };
      document.querySelectorAll("[data-c]").forEach(function (b) { b.onclick = function () { var c = +b.dataset.c, ok = c === 0, g = 4 - st; if (ok) pts += g; A.Voice.flush(); O.bloquer(0, c); C.forEach(function (x) { x.style.visibility = "hidden"; }); $("#mplus").style.display = "none"; O.verdict(ok, (ok ? "+" + g + (g > 1 ? " points" : " point") + " : " : "Réponse : ") + e.o[0], ""); O.suite(apres, k === total - 1); }; });
    }
    function son(e) {
      var o = [e.t].concat(proches(D.melodies, e, "t").slice(0, 2)), fin = 0;
      function jouerAir() {
        if (!A.Aud.ctx) return; var t = 0, b = 60 / e.bpm; A.Aud.setDuck(0.1);
        notes(e.notes).forEach(function (x) { A.Aud.tone(x.f, Math.max(0.12, x.d * b * 0.92), "triangle", 0.4, 0.15 + t); t += x.d * b; });
        clearTimeout(fin); fin = setTimeout(function () { A.Aud.setDuck(1); }, (t + 0.6) * 1000); return t + 0.15;
      }
      qcm(O.txt("🎵 " + esc(PH.son)) + '<button class="ghost sm" id="mrej">🔊 Réécouter</button>', o, "", "", function () {
        $("#mrej").onclick = jouerAir; Promise.resolve(A.dire(PH.son)).then(function () { if (vivant()) { var d = jouerAir() || 0; return new Promise(function (r) { setTimeout(r, d * 1000 + 400); }); } }).then(function () { return O.lire(s); });
      });
    }
    function enq() {
      var E = enquete(n), dits = 0;
      O.cadre(m, tete(), O.txt(esc(PH.enq)) + '<div id="mind" style="max-width:520px;margin:0 auto;text-align:left">' + E.ind.map(function (t, i) { return '<p style="margin:5px 4px;font-size:1.08rem">🔎 ' + esc(t) + "</p>"; }).join("") + "</div>" +
        '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:7px;max-width:560px;margin:10px auto">' + E.S.map(function (x, i) {
          return '<button class="ghost" data-c="' + i + '" style="padding:9px 6px;text-align:center"><b>' + esc(x.nom) + '</b><br><span style="font-size:.85rem"><span style="display:inline-block;width:.8em;height:.8em;border-radius:50%;background:' + MANTEAUX[x.m].h + '"></span> manteau ' + MANTEAUX[x.m].c + "<br>" +
            E.tr.map(function (t) { return x[t.id] ? t.aff : '<span class="mut">sans ' + t.aff.replace(/^\S+ /, "") + "</span>"; }).join("<br>") + "</span></button>";
        }).join("") + "</div>");
      (function lire() { if (vivant() && dits === E.ind.length + 1) { dits++; O.lire(s, null, E.S.map(function (x) { return x.nom; })); } if (!vivant() || dits > E.ind.length) return; var t = dits ? E.ind[dits - 1] : PH.enq; dits++; Promise.resolve(A.dire(t)).then(lire); })();
      document.querySelectorAll("[data-c]").forEach(function (b) { b.onclick = function () { var c = +b.dataset.c, ok = c === E.cou; dits = 99; if (ok) pts++; A.Voice.flush(); O.bloquer(E.cou, c); O.verdict(ok, ok ? "" : "Le coupable : " + E.S[E.cou].nom, ""); O.suite(apres, k === total - 1); }; });
    }
    function memoire() {
      var P = O.tirer(A, "mem", M.donnees.paires, n, 1)[0], paires = mel(P.p).slice(0, 6), cartes = [], vu = -1, essais = 0, trouve = 0, bloque = false;
      paires.forEach(function (p, i) { cartes.push({ t: p[0], i: i }, { t: p[1], i: i }); }); cartes = mel(cartes);
      O.cadre(m, O.pil("Coups", '<span id="mco">0</span>') + O.pil("Paires", '<span id="mpa">0</span> / 6'), O.txt(esc(P.t)) +
        '<div style="display:grid;grid-template-columns:repeat(4,1fr);gap:6px;max-width:560px;margin:8px auto">' + cartes.map(function (c, i) { return '<button class="ghost" data-k="' + i + '" style="min-height:64px;padding:4px;font-size:.92rem">❔</button>'; }).join("") + "</div>");
      A.dire(PH.mem); var B = [].slice.call(document.querySelectorAll("[data-k]"));
      B.forEach(function (b, i) { b.onclick = function () {
        if (!vivant() || bloque || b.disabled || i === vu) return; b.textContent = cartes[i].t; A.Aud.play("tick");
        if (vu < 0) { vu = i; return; }
        essais++; $("#mco").textContent = essais; var j = vu; vu = -1;
        if (cartes[i].i === cartes[j].i) { b.disabled = B[j].disabled = true; b.style.borderColor = B[j].style.borderColor = "#3c3"; trouve++; $("#mpa").textContent = trouve; A.Aud.play("ok");
          if (trouve === 6) { var p = Math.max(0, 12 - (essais - 6)); setTimeout(function () { if (vivant()) O.bilan(m, p, " / 12 (" + essais + " coups)", p / 12, n); }, 900); } }
        else { bloque = true; setTimeout(function () { b.textContent = B[j].textContent = "❔"; bloque = false; }, 1100); }
      }; });
    }
    function duel() {
      var sc = [0, 0], q = 0, T = 10;
      function tourD() {
        if (!vivant()) return; var j = q % 2, Q = (A.quizNeuf || A.quizPick)(n);
        O.cadre(m, O.pil("Joueur 1", sc[0]) + O.pil("Joueur 2", sc[1]) + O.pil("Question", (q + 1) + " / " + T), '<p class="gold" style="font-size:1.2rem;margin:6px 0">' + (j ? "🔵 Joueur 2" : "🔴 Joueur 1") + ", à vous !</p>" + O.txt(esc(Q.q)) + O.choix(O.melange(Q.o)));
        Promise.resolve(A.dire(j ? PH.j2 : PH.j1)).then(function () { if (vivant() && $("[data-c]") && !$("[data-c]").disabled) return A.dire(Q.q); }).then(function () { return O.lire(s); });
        document.querySelectorAll("[data-c]").forEach(function (b) { b.onclick = function () { var c = +b.dataset.c, ok = c === 0; if (ok) sc[j]++; A.Voice.flush(); O.bloquer(0, c); O.verdict(ok, ok ? "" : "Réponse : " + Q.o[0], esc(Q.x || "")); q++; O.suite(q >= T ? finD : tourD, q >= T); }; });
      }
      function finD() {
        if (!vivant()) return; var g = sc[0] > sc[1] ? 1 : sc[1] > sc[0] ? 2 : 0; A.Voice.flush(); A.Aud.play("win"); if (g) A.confetti(); A.dire(g === 1 ? PH.g1 : g === 2 ? PH.g2 : PH.ega);
        A.show('<h2 class="center">' + m.ic + " " + esc(m.nom) + ' — résultat</h2><div class="panel center"><div class="big">' + (g ? (g === 1 ? "🔴 Joueur 1" : "🔵 Joueur 2") + " gagne !" : "Égalité parfaite !") + '</div><p class="gold">Joueur 1 : ' + sc[0] + " — Joueur 2 : " + sc[1] + '</p></div><div class="center" style="margin-top:10px"><button class="ghost" id="mmenu">Autres modes</button> <button id="magain" class="big" style="padding:10px 30px">Rejouer</button></div>');
        $("#mmenu").onclick = O.accueil; $("#magain").onclick = function () { O.rejouer("duel"); };
      }
      tourD();
    }
    function boss() {
      var pv = 10, vies = 3, coups = 0;
      function barre() { return '<div style="max-width:420px;margin:6px auto"><div class="mut" style="font-size:.85rem">👑 Hadès</div><div style="height:14px;background:#311;border-radius:7px;overflow:hidden"><div style="height:100%;width:' + pv * 10 + '%;background:linear-gradient(90deg,#b11,#f63)"></div></div></div>'; }
      function tourB() {
        if (!vivant()) return; var niveau = Math.min(8, n + Math.floor(coups / 3)), Q = (A.quizNeuf || A.quizPick)(niveau);
        O.cadre(m, O.pil("Vies", vies ? Array(vies + 1).join("❤️") : "0") + O.pil("Niveau", niveau), barre() + O.txt(esc(Q.q)) + O.choix(O.melange(Q.o)));
        Promise.resolve(coups || vies < 3 ? null : A.dire(PH.boss)).then(function () { if (vivant() && $("[data-c]") && !$("[data-c]").disabled) return A.dire(Q.q); }).then(function () { return O.lire(s); });
        document.querySelectorAll("[data-c]").forEach(function (b) { b.onclick = function () {
          var c = +b.dataset.c, ok = c === 0; A.Voice.flush(); O.bloquer(0, c); if (ok) { pv--; coups++; } else vies--;
          O.verdict(ok, ok ? "" : "Réponse : " + Q.o[0], esc(Q.x || ""), true); A.dire(ok ? (pv ? PH.touche : PH.vaincu) : (vies ? PH.vie : PH.perdu));
          var fin = !pv || !vies; O.suite(function () { if (!vivant()) return; if (!fin) tourB(); else O.bilan(m, coups, pv ? " coups portés sur 10" : " / 10 : Hadès est vaincu !", coups / 10, n); }, fin);
        }; });
      }
      tourB();
    }
    if (id === "mem") return memoire(); if (id === "duel") return duel(); if (id === "boss") return boss();
    if (id === "drap") pile = O.tirer(A, id, D.drapeaux, n, total); if (id === "carte") pile = O.tirer(A, id, D.trajets, n, total);
    if (id === "image") pile = O.tirer(A, id, D.images, n, total); if (id === "son") pile = O.tirer(A, id, D.melodies, n, total);
    tour();
  }
  function textes() { var t = []; for (var c in PH) t.push(PH[c]); D.trajets.forEach(function (e) { t.push(questionCarte(e)); }); t = t.concat(DIRS, SUSPECTS); D.drapeaux.forEach(function (e) { t.push(e.o); }); D.images.forEach(function (e) { t = t.concat(e.o); }); D.melodies.forEach(function (e) { t.push(e.t); });
    return t.concat(phrasesEnquete()); }
  M.v3 = { modes: NOUVEAUX, jouer: jouer, donnees: D, textes: textes, angle: angle, enquete: enquete, svgDrapeau: svgDrapeau, notes: notes, VILLES: VILLES };
})();
