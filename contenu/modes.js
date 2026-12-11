/* NEXUS — « 🎲 Autres modes » (ajout, d'après la base V3) : vrai ou faux, intrus, qui suis-je, devinettes, chronologie,
   classement, plus ou moins, associations, survie, contre-la-montre. Chargé avant app.js ; ouvert par le menu avec window.NXAPI.
   Vrai ou faux, survie et contre-la-montre utilisent toutes les questions du jeu ; les autres modes utilisent les données ci-dessous.
   Voix : Denise lit seulement ce qui est enregistré (A.dire), jamais de voix robot. */
(function () {
  "use strict";
  /* ---------- Données. Premier nombre = niveau (1 à 8). ---------- */
  /* niveau | intrus | trois autres | explication */
  var INTRUS = `
1|La carotte|La pomme, La banane, La fraise|La carotte est une racine, un légume. Les trois autres sont des fruits.
1|Le requin|Le chat, Le chien, Le lapin|Le requin est un poisson. Les trois autres sont des mammifères à poils.
1|Le rouge|Le rond, Le carré, Le triangle|Le rouge est une couleur. Les trois autres sont des formes.
1|La poule|La vache, La chèvre, La brebis|La poule pond des œufs. Les trois autres donnent du lait.
2|La chauve-souris|Le moineau, Le pigeon, La mésange|La chauve-souris vole, mais c'est un mammifère, pas un oiseau.
2|L'araignée|La fourmi, L'abeille, La coccinelle|L'araignée a huit pattes : c'est un arachnide. Les trois autres sont des insectes à six pattes.
2|La Lune|Mars, Vénus, Saturne|La Lune est un satellite de la Terre. Les trois autres sont des planètes.
2|Le dauphin|Le thon, La sardine, Le saumon|Le dauphin est un mammifère qui respire de l'air. Les trois autres sont des poissons.
2|Le violon|La flûte, La trompette, La clarinette|Le violon est un instrument à cordes. Dans les trois autres, on souffle.
3|Lyon|Madrid, Rome, Berlin|Lyon n'est pas une capitale. Les trois autres le sont.
3|Le manchot|L'aigle, La mouette, Le canard|Le manchot est le seul de ces oiseaux qui ne vole pas.
3|La baleine|L'ornithorynque, La poule, Le crocodile|La baleine ne pond pas d'œufs. Les trois autres en pondent, même l'ornithorynque.
3|L'Égypte|Le Brésil, L'Argentine, Le Pérou|L'Égypte est en Afrique. Les trois autres pays sont en Amérique du Sud.
3|Le pingouin|Le lion, La girafe, Le zèbre|Les trois autres vivent dans les savanes d'Afrique.
3|La tomate|La pomme de terre, La patate douce, Le manioc|La tomate est un fruit. Les trois autres poussent sous la terre.
4|Picasso|Mozart, Beethoven, Chopin|Picasso était peintre. Les trois autres étaient compositeurs.
4|Le fer|L'oxygène, L'azote, L'hélium|À température ordinaire, le fer est un solide. Les trois autres sont des gaz.
4|L'Amazone|Le Sahara, Le Gobi, L'Atacama|L'Amazone est un fleuve. Les trois autres sont des déserts.
4|Marie Curie|Frida Kahlo, Claude Monet, Vincent van Gogh|Marie Curie était une scientifique. Les trois autres étaient des peintres.
4|Osiris|Zeus, Apollon, Athéna|Osiris est égyptien. Les trois autres sont des divinités grecques.
5|La Suisse|La France, L'Italie, L'Espagne|La Suisse n'est pas membre de l'Union européenne.
5|Le corail|L'algue, La posidonie, Le nénuphar|Le corail est un animal. Aucun des trois autres n'en est un.
5|Le granite|Le calcaire, Le grès, L'argile|Le granite vient d'un magma refroidi. Les trois autres sont des roches sédimentaires.
5|Le sarrasin|Le blé, Le riz, L'orge|Le sarrasin n'est pas une graminée, mais un cousin de la rhubarbe.
5|Victor Hugo|Molière, Racine, Corneille|Victor Hugo est du dix-neuvième siècle. Les trois autres ont écrit au dix-septième.
6|Le bronze|Le cuivre, L'étain, Le zinc|Le bronze est un alliage. Les trois autres sont des éléments purs.
6|L'hippocampe|Le fémur, Le tibia, Le radius|Dans le corps, l'hippocampe est une zone du cerveau. Les trois autres sont des os.
6|Loki|Horus, Anubis, Sobek|Loki est nordique. Les trois autres sont des dieux égyptiens à tête d'animal.
6|Pluton|Titan, Europe, Encelade|Pluton est une planète naine. Les trois autres sont des lunes.
6|Le finnois|Le français, L'espagnol, Le roumain|Le finnois n'est pas une langue latine.
7|Le hongrois|Le polonais, Le tchèque, Le bulgare|Le hongrois est une langue ouralienne. Les trois autres sont des langues slaves.
7|L'insuline|L'amylase, La pepsine, La lipase|L'insuline est une hormone. Les trois autres sont des enzymes de la digestion.
7|Le pangolin|L'ornithorynque, L'échidné à nez court, L'échidné à nez long|Le pangolin ne pond pas. Les trois autres sont des monotrèmes, des mammifères qui pondent.
8|Le neutron|L'électron, Le muon, Le neutrino|Le neutron est composé de quarks. Les trois autres sont des leptons, des particules élémentaires.
8|Le basque|Le breton, Le gallois, L'irlandais|Le basque n'a aucune parenté connue avec une autre langue vivante. Les trois autres sont celtiques.
8|Enlil|Baal, Anat, Mot|Enlil est mésopotamien. Les trois autres sont des divinités cananéennes connues par les textes d'Ougarit.`;
  /* niveau | réponse | trois leurres | quatre indices séparés par / , du plus difficile au plus facile */
  var QUI = `
1|L'escargot|Le lapin, Le poisson rouge, Le papillon|J'aime la pluie et les salades. / Je n'ai pas de pattes. / Je laisse une trace brillante derrière moi. / Je porte ma maison sur mon dos.
1|L'abeille|La mouche, Le papillon, La fourmi|Je danse pour parler à mes sœurs. / Je vis dans une grande famille avec une reine. / Je visite les fleurs. / Je fabrique le miel.
1|La girafe|L'éléphant, Le zèbre, Le lion|Je dors très peu. / Ma langue est longue et sombre. / Je mange les feuilles en haut des arbres. / J'ai un très long cou.
1|Le parapluie|Le chapeau, La lampe, Le vélo|On m'oublie souvent dans le bus. / J'ai un manche. / Je m'ouvre et je me ferme. / Je vous protège quand il pleut.
2|Le caméléon|La grenouille, Le serpent, La tortue|Mes yeux bougent chacun de leur côté. / Ma langue est plus longue que mon corps. / Je marche très lentement sur les branches. / Je peux changer de couleur.
2|La Lune|Le Soleil, Mars, Une étoile filante|Des humains ont marché sur moi. / Je montre toujours la même face. / Je joue un grand rôle dans les marées. / Je suis parfois ronde, parfois en croissant, dans le ciel de la nuit.
2|La pieuvre|Le crabe, La méduse, Le requin|J'ai trois cœurs. / Mon sang est bleu. / Je crache de l'encre pour m'enfuir. / J'ai huit bras couverts de ventouses.
2|La tour Eiffel|L'Arc de triomphe, La tour de Pise, La statue de la Liberté|Je grandis un peu quand il fait chaud. / On devait me démonter au bout de vingt ans. / Je suis faite de fer. / Je suis le monument le plus célèbre de Paris.
3|Cléopâtre|Néfertiti, Jeanne d'Arc, Hélène de Troie|Je parlais plusieurs langues. / Ma famille venait de Macédoine. / J'ai aimé Jules César, puis Marc Antoine. / Je fus la dernière reine de l'Égypte antique.
3|Le Sahara|La forêt amazonienne, Le Gobi, L'océan Indien|J'ai été vert, avec des lacs et des hippopotames. / Il peut geler chez moi la nuit. / Je traverse l'Algérie, le Mali et l'Égypte. / Je suis le plus grand désert chaud du monde.
3|Saturne|Jupiter, Mars, Neptune|Je suis moins dense que l'eau. / Ma plus grande lune s'appelle Titan. / Je porte le nom d'un dieu romain. / Je suis célèbre pour mes grands anneaux.
3|Jeanne d'Arc|Catherine de Médicis, Marie-Antoinette, Olympe de Gouges|Je suis née à Domrémy. / J'ai dit entendre des voix. / J'ai aidé à délivrer Orléans. / On m'appelle la Pucelle d'Orléans.
3|Le cœur|Le foie, Le poumon, L'estomac|Je suis gros comme un poing. / J'ai quatre cavités. / Je bats environ cent mille fois par jour. / Je pompe le sang dans tout le corps.
4|Léonard de Vinci|Michel-Ange, Raphaël, Galilée|J'écrivais à l'envers, de droite à gauche. / J'ai dessiné des machines volantes. / J'ai fini ma vie à Amboise. / J'ai peint la Joconde.
4|Marie Curie|Ada Lovelace, Rosalind Franklin, Hypatie|Je suis née à Varsovie. / J'ai conduit des voitures de radiologie pendant la guerre. / J'ai reçu deux prix Nobel. / J'ai découvert le radium avec mon mari Pierre.
4|Le Nil|L'Amazone, Le Danube, Le Gange|Je coule du sud vers le nord. / J'ai une source bleue et une source blanche. / Mes crues rendaient les champs fertiles. / Je traverse l'Égypte.
4|Méduse|Athéna, Circé, Pandore|J'avais deux sœurs immortelles. / Le cheval Pégase est né de mon sang. / Persée m'a vaincue avec un bouclier poli. / J'avais des serpents à la place des cheveux.
4|Le tardigrade|L'amibe, La puce, Le cafard|Je mesure moins d'un millimètre. / J'ai huit petites pattes. / J'ai survécu à un séjour dans le vide de l'espace. / On me surnomme l'ourson d'eau.
4|Le chocolat|Le café, La vanille, Le caramel|Les Aztèques me buvaient avec des épices. / Je suis dangereux pour les chiens. / Mes fèves viennent d'un arbre tropical. / On me trouve en tablettes, noir, au lait ou blanc.
5|Ibn Battûta|Marco Polo, Christophe Colomb, Vasco de Gama|J'ai été juge aux Maldives. / J'ai voyagé pendant presque trente ans. / Je suis né à Tanger. / Je suis le plus célèbre voyageur du monde musulman du Moyen Âge.
5|Ada Lovelace|Marie Curie, Hedy Lamarr, Grace Hopper|Mon père était le poète Lord Byron. / J'ai travaillé avec Charles Babbage. / J'ai imaginé qu'une machine pourrait composer de la musique. / On me considère souvent comme la première programmeuse.
5|Le mercure|Le plomb, L'argent, L'aluminium|Mon symbole vient d'un mot qui veut dire argent liquide. / Je porte le nom d'une planète. / On m'a longtemps mis dans les thermomètres. / Je suis un métal liquide à température ordinaire.
5|Constantinople|Athènes, Alexandrie, Carthage|J'ai d'abord porté le nom de Byzance. / Je suis entre l'Europe et l'Asie. / Les Ottomans m'ont prise au quinzième siècle. / Je m'appelle aujourd'hui Istanbul.
5|L'axolotl|La salamandre, Le triton, Le têtard|Je garde toute ma vie un air de bébé. / Je peux faire repousser mes pattes. / Je viens d'un lac près de Mexico. / J'ai des branchies en plumes autour de la tête.
6|Alan Turing|Bill Gates, Isaac Newton, John von Neumann|J'étais aussi un très bon coureur de fond. / J'ai aidé à déchiffrer la machine Enigma. / Un test sur les machines pensantes porte mon nom. / Je suis l'un des pères de l'informatique.
6|Mansa Moussa|Soundiata Keïta, Saladin, Askia Mohammed|Mon pèlerinage passa par Le Caire. / J'y ai donné tant d'or que son prix a baissé. / J'ai fait construire une mosquée à Tombouctou. / J'étais l'empereur très riche du Mali.
6|Hypatie|Sappho, Aspasie, Cléopâtre|Mon père, Théon, était savant. / J'enseignais la philosophie et les mathématiques. / J'ai été tuée par une foule au début du cinquième siècle. / J'étais la grande savante d'Alexandrie.
6|Le cœlacanthe|L'esturgeon, La lamproie, Le poisson-lune|Je vis dans des grottes profondes de l'océan Indien. / Mes nageoires ressemblent à des pattes. / On me croyait disparu avec les dinosaures. / On m'a retrouvé vivant en Afrique du Sud, au vingtième siècle.
7|Ibn al-Haytham|Ibn Sina, Al-Khwârizmî, Averroès|Je suis né à Bassora. / On m'appelait Alhazen en Europe. / J'ai étudié la chambre noire. / J'ai écrit un grand traité d'optique expliquant la vision.
7|Le gallium|Le lithium, Le cobalt, Le tungstène|Mendeleïev avait prévu mon existence. / Mon nom rappelle la Gaule. / Je sers dans des diodes lumineuses. / Je suis un métal qui fond dans la main.
7|Gilgamesh|Hammurabi, Achille, Sargon|J'étais roi d'Ourouk. / Mon ami s'appelait Enkidu. / J'ai cherché la plante de la vie éternelle. / Je suis le héros d'une des plus anciennes épopées du monde.
8|Émilie du Châtelet|Sophie Germain, Madame de Staël, Caroline Herschel|J'aimais les mathématiques et les jeux d'argent. / J'ai vécu avec Voltaire à Cirey. / J'ai défendu une idée proche de l'énergie cinétique. / J'ai traduit en français le grand livre de Newton.
8|Surtsey|Tristan da Cunha, Jan Mayen, Bouvet|Je porte le nom d'un géant du feu. / Presque personne n'a le droit de me visiter. / Les scientifiques y observent l'arrivée de la vie. / Je suis une île née d'un volcan près de l'Islande, au vingtième siècle.
8|Ératosthène|Ptolémée, Hipparque, Aristarque|J'ai dirigé la bibliothèque d'Alexandrie. / Mon crible sert à trouver les nombres premiers. / J'ai utilisé l'ombre d'un bâton et un puits. / J'ai calculé la taille de la Terre dans l'Antiquité.`;
  /* niveau | devinette | réponse | deux leurres | explication */
  var DEVIN = `
1|J'ai des dents, mais je ne mords jamais. Qui suis-je ?|Le peigne|Le loup, La brosse à dents|Les pointes d'un peigne s'appellent des dents.
1|J'ai des aiguilles, mais je ne sais pas coudre. Qui suis-je ?|L'horloge|La machine à coudre, Le bouton|Les aiguilles de l'horloge montrent l'heure.
1|Plus je sèche, plus je suis mouillée. Qui suis-je ?|La serviette|L'éponge de mer, La pluie|La serviette vous sèche et prend l'eau pour elle.
1|J'ai quatre pieds, mais je ne marche pas. Qui suis-je ?|La table|Le chien, La chaussure|Les pieds d'une table ne servent qu'à la porter.
1|J'ai un chapeau, mais pas de tête. Qui suis-je ?|Le champignon|Le magicien, Le bonnet|La partie haute du champignon s'appelle le chapeau.
2|Je monte et je descends sans jamais bouger. Qui suis-je ?|L'escalier|L'ascenseur, L'oiseau|Il monte à l'étage et descend à la cave, mais il reste en place.
2|On me casse avant de se servir de moi. Qui suis-je ?|L'œuf|Le verre, Le crayon|Il faut casser la coquille pour cuisiner l'œuf.
2|J'ai des feuilles, mais je ne suis pas un arbre. Qui suis-je ?|Le livre|La forêt, La branche|Les pages d'un livre sont imprimées sur des feuilles.
2|Je fais le tour de la maison sans bouger. Qui suis-je ?|Le mur|Le chat, Le facteur|Les murs entourent la maison.
2|Je parle toutes les langues sans en avoir appris une seule. Qui suis-je ?|L'écho|Le perroquet, Le dictionnaire|L'écho répète tout ce qu'on lui crie.
3|Plus on m'en enlève, plus je deviens grand. Qui suis-je ?|Le trou|Le gâteau, Le ballon|Quand on enlève de la terre, le trou s'agrandit.
3|J'ai des villes, mais pas de maisons, et des rivières sans eau. Qui suis-je ?|La carte|Le désert, Le rêve|Une carte montre les villes et les rivières sous forme de dessins.
3|Je vous suis partout, mais je disparais dans le noir. Qui suis-je ?|L'ombre|Le chien, Le vent|Sans lumière, il n'y a pas d'ombre.
3|Tout le monde peut m'ouvrir, mais personne ne peut me refermer. Qui suis-je ?|L'œuf|La porte, Le livre|Une coquille cassée ne se referme pas.
3|Je suis à vous, mais les autres s'en servent plus que vous. Qui suis-je ?|Votre prénom|Votre lit, Votre ombre|Ce sont surtout les autres qui prononcent votre prénom.
3|Plus j'ai de gardiens, moins je suis gardé. Qui suis-je ?|Le secret|Le trésor, Le château|Un secret connu de beaucoup de monde n'en est plus un.
4|On me donne, mais il faut quand même me tenir. Qui suis-je ?|La promesse|Le cadeau, La main|On donne sa parole, puis on tient sa promesse.
4|Je meurs dès que l'on me nomme. Qui suis-je ?|Le silence|La peur, La bougie|Dire le mot « silence », c'est déjà le rompre.
4|Je cours sans jambes et j'ai un lit sans y dormir. Qui suis-je ?|La rivière|Le vent, L'enfant|La rivière coule dans son lit.
4|Plus je suis chaud, plus je suis frais. Qui suis-je ?|Le pain|Le glaçon, Le café|Le pain frais est celui qui sort du four.
4|Je commence la nuit et je termine le matin. Qui suis-je ?|La lettre N|La Lune, Le réveil|Le mot « nuit » commence par un N et le mot « matin » finit par un N.
5|Je suis toujours devant vous, mais vous ne me voyez jamais. Qui suis-je ?|L'avenir|Votre ombre, Le passé|L'avenir est devant nous, mais personne ne peut le voir.
5|Je vole sans ailes et je pleure sans yeux. Qui suis-je ?|Le nuage|Le fantôme, L'avion|Le nuage se déplace dans le ciel et laisse tomber la pluie.
5|Je nais grande et je meurs petite. Qui suis-je ?|La bougie|La montagne, La vague|En brûlant, la bougie raccourcit.
5|Celui qui me fabrique me vend, celui qui m'achète ne s'en sert pas, celui qui s'en sert ne le sait pas. Qui suis-je ?|Le cercueil|Le cadeau, Le masque|C'est une très vieille énigme, connue dans beaucoup de pays.
6|Quel être marche à quatre pattes le matin, à deux à midi et à trois le soir ?|L'être humain|Le singe, Le Sphinx|C'est l'énigme du Sphinx résolue par Œdipe : le bébé, l'adulte, puis la personne âgée avec sa canne.
6|Deux sœurs : l'une donne naissance à l'autre, et la seconde à la première. Qui sont-elles ?|Le jour et la nuit|La Lune et le Soleil, L'eau et la glace|En grec ancien, le jour et la nuit sont deux mots féminins. Cette énigme est aussi attribuée au Sphinx.
7|Je dévore tout : oiseaux, arbres et fleurs, rois et montagnes. Qui suis-je ?|Le temps|Le feu, La mer|Avec le temps, tout s'use et disparaît, même les montagnes.`;
  /* niveau | année | événement */
  var DATES = `
1|-2560|Construction de la grande pyramide de Khéops
4|-776|Premiers Jeux olympiques antiques connus
3|-753|Fondation légendaire de Rome
5|-490|Bataille de Marathon
6|-331|Fondation d'Alexandrie par Alexandre le Grand
6|-221|La Chine est unie par Qin Shi Huang
3|-52|Siège d'Alésia
4|-44|Assassinat de Jules César
3|79|Le Vésuve ensevelit Pompéi
4|476|Fin de l'Empire romain d'Occident
5|622|L'Hégire, départ de Mahomet pour Médine
3|800|Charlemagne devient empereur
5|1066|Bataille de Hastings
7|1206|Gengis Khan prend la tête des Mongols
7|1215|La Grande Charte en Angleterre
8|1324|Pèlerinage de Mansa Moussa à La Mecque
4|1431|Mort de Jeanne d'Arc
5|1453|Prise de Constantinople par les Ottomans
2|1492|Christophe Colomb atteint l'Amérique
3|1515|Bataille de Marignan
6|1522|Fin du premier tour du monde, lancé par Magellan
7|1543|Copernic publie son système autour du Soleil
5|1598|Édit de Nantes
6|1610|Galilée observe des lunes de Jupiter
5|1682|Louis XIV s'installe à Versailles
7|1687|Newton publie la loi de la gravitation
4|1776|Déclaration d'indépendance des États-Unis
4|1783|Premier vol humain en montgolfière
1|1789|Prise de la Bastille
6|1796|Edward Jenner teste le vaccin contre la variole
7|1800|Volta présente la pile électrique
3|1804|Napoléon devient empereur
4|1815|Bataille de Waterloo
5|1848|Abolition définitive de l'esclavage en France
6|1859|Darwin publie « L'Origine des espèces »
6|1869|Ouverture du canal de Suez
5|1876|Brevet du téléphone d'Alexander Graham Bell
5|1885|Pasteur utilise le vaccin contre la rage
2|1889|Inauguration de la tour Eiffel
4|1895|Première séance publique payante des frères Lumière
5|1896|Premiers Jeux olympiques modernes à Athènes
4|1903|Premier vol motorisé des frères Wright
2|1912|Naufrage du Titanic
2|1914|Début de la Première Guerre mondiale
5|1917|Révolution russe
5|1922|Découverte de la tombe de Toutânkhamon
6|1928|Fleming découvre la pénicilline
5|1930|Première Coupe du monde de football
3|1944|Débarquement en Normandie
5|1953|Première ascension réussie de l'Everest
5|1957|Lancement de Spoutnik, premier satellite
4|1961|Youri Gagarine va dans l'espace
5|1962|Indépendance de l'Algérie
1|1969|Premiers pas sur la Lune
7|1977|Lancement de la sonde Voyager un
5|1981|Abolition de la peine de mort en France
3|1989|Chute du mur de Berlin
6|1991|Le premier site web devient public
5|1994|Nelson Mandela devient président
6|1996|Naissance de la brebis clonée Dolly
3|1998|La France gagne sa première Coupe du monde de football
4|2002|Arrivée des pièces et billets en euros
4|2007|Sortie du premier iPhone
6|2012|Le robot Curiosity se pose sur Mars
2|2024|Jeux olympiques d'été de Paris`;
  /* niveau | titre (du plus petit au plus grand) | question « plus ou moins » | unité | élément=valeur ; ... (ordres de grandeur) */
  var LISTES = `
1|Du plus léger au plus lourd|Lequel est le plus lourd ?|kg|La souris=0,02;Le chat=4;Le loup=40;Le lion=190;Le cheval=500;La girafe=1000;L'éléphant d'Afrique=6000;La baleine bleue=150000
1|Du moins de pattes au plus de pattes|Lequel a le plus de pattes ?|pattes|Le serpent=0;La poule=2;Le chien=4;La fourmi=6;L'araignée=8;Le crabe=10;Le cloporte=14
2|Du plus lent au plus rapide|Lequel est le plus rapide ?|km/h|L'escargot=0,05;La poule=14;Le meilleur sprinteur humain=44;Le lièvre=70;Le springbok=88;Le guépard=110;Le faucon pèlerin en piqué=320
2|Du plus petit au plus grand nombre de joueurs par équipe|Quel sport a le plus de joueurs par équipe sur le terrain ?|joueurs|Le tennis en simple=1;Le beach-volley=2;Le basket=5;Le volley=6;Le handball=7;Le football=11;Le rugby à quinze=15
3|De la plus petite à la plus grande planète|Quelle planète est la plus grande ?|km de diamètre|Mercure=4879;Mars=6779;Vénus=12104;La Terre=12742;Neptune=49244;Uranus=50724;Saturne=116460;Jupiter=139820
3|De la plus proche à la plus éloignée du Soleil|Quelle planète est la plus éloignée du Soleil ?|fois la distance Terre-Soleil|Mercure=0,39;Vénus=0,72;La Terre=1;Mars=1,52;Jupiter=5,2;Saturne=9,5;Uranus=19,2;Neptune=30,1
3|Du plus bas au plus haut monument|Quel monument est le plus haut ?|m|L'Arc de triomphe=50;La statue de la Liberté avec son socle=93;La pyramide de Khéops=139;La tour Eiffel=330;L'Empire State Building avec antenne=443;Le Burj Khalifa=828
3|Du plus froid au plus chaud|Lequel est le plus chaud ?|°C|L'azote liquide=-196;La glace qui fond=0;Le corps humain=37;L'eau qui bout=100;Le plomb qui fond=327;L'or qui fond=1064;Le fer qui fond=1538;La surface du Soleil=5500
4|Du plus petit au plus grand pays|Quel pays est le plus grand ?|km²|Monaco=2;Le Luxembourg=2586;La Belgique=30700;L'Espagne=506000;L'Algérie=2382000;L'Inde=3287000;L'Australie=7690000;Le Brésil=8510000;Le Canada=9985000;La Russie=17100000
4|De la plus basse à la plus haute montagne|Quelle montagne est la plus haute ?|m|Le puy de Dôme=1465;Le mont Olympe=2918;Le Toubkal=4167;Le mont Blanc=4806;Le Kilimandjaro=5895;L'Aconcagua=6961;Le K2=8611;L'Everest=8849
4|Du plus court au plus long fleuve|Quel fleuve est le plus long ?|km|La Seine=777;La Loire=1006;Le Rhin=1230;Le Danube=2850;Le Yangzi=6300;Le Nil=6650
5|De la plus courte à la plus longue gestation|Quelle gestation est la plus longue ?|jours|Le hamster=16;Le lapin=31;Le chat=64;La chèvre=150;La vache=283;La girafe=450;L'éléphant d'Afrique=660
5|Du plus petit au plus grand océan|Quel océan est le plus grand ?|millions de km²|L'océan Arctique=14;L'océan Austral=20;L'océan Indien=70;L'océan Atlantique=85;L'océan Pacifique=165
6|Du cœur le plus lent au cœur le plus rapide|Quel cœur bat le plus vite ?|battements par minute, au plus courant|L'éléphant=30;L'être humain=70;Le chat=150;Le lapin=200;La souris=600;Le colibri en vol=1200
7|Du plus petit au plus grand numéro atomique|Quel élément a le plus grand numéro atomique ?|protons|L'hydrogène=1;L'hélium=2;Le carbone=6;L'azote=7;L'oxygène=8;Le fer=26;Le cuivre=29;L'argent=47;L'or=79;Le plomb=82;L'uranium=92`;
  /* niveau | consigne | gauche=droite ; ... */
  var PAIRES = `
1|Chaque animal et son petit|La vache=Le veau;La poule=Le poussin;Le cheval=Le poulain;La chèvre=Le chevreau;Le cochon=Le porcelet;Le lion=Le lionceau;Le canard=Le caneton;Le loup=Le louveteau
1|Chaque animal et son cri|Le chien=aboie;Le chat=miaule;La vache=meugle;Le mouton=bêle;Le cheval=hennit;Le loup=hurle;Le corbeau=croasse;La grenouille=coasse
1|Chaque métier et son outil|Le coiffeur=Les ciseaux;Le boulanger=Le four;Le peintre=Le pinceau;Le menuisier=Le rabot;Le médecin=Le stéthoscope;Le pêcheur=La canne;L'astronome=Le télescope
2|Chaque pays et sa capitale|L'Espagne=Madrid;L'Italie=Rome;Le Portugal=Lisbonne;L'Algérie=Alger;Le Maroc=Rabat;L'Égypte=Le Caire;Le Japon=Tokyo;La Grèce=Athènes
3|Chaque monument et son pays|Le Colisée=L'Italie;Le Taj Mahal=L'Inde;Le Machu Picchu=Le Pérou;Pétra=La Jordanie;Angkor Vat=Le Cambodge;Le Parthénon=La Grèce;La Sagrada Família=L'Espagne;Big Ben=Le Royaume-Uni
3|Chaque dieu grec et son domaine|Poséidon=La mer;Arès=La guerre;Aphrodite=L'amour;Déméter=Les moissons;Héphaïstos=La forge;Dionysos=Le vin;Artémis=La chasse;Hadès=Les Enfers
3|Chaque organe et son rôle|Le cœur=Pompe le sang;Les poumons=Prennent l'oxygène;Les reins=Filtrent le sang;L'estomac=Commence à digérer les protéines;L'œil=Capte la lumière;Les muscles=Font bouger les os
4|Chaque inventeur et son invention|Gutenberg=L'imprimerie en Europe;Louis Braille=L'écriture en relief;Alexander Graham Bell=Le téléphone;Les frères Montgolfier=Le ballon à air chaud;Alessandro Volta=La pile;Tim Berners-Lee=Le Web;Rudolf Diesel=Le moteur à compression
4|Chaque auteur et son œuvre|Victor Hugo=Les Misérables;Molière=L'Avare;Jules Verne=Vingt Mille Lieues sous les mers;Antoine de Saint-Exupéry=Le Petit Prince;Alexandre Dumas=Les Trois Mousquetaires;Émile Zola=Germinal;Albert Camus=L'Étranger
5|Chaque dieu grec et son nom romain|Zeus=Jupiter;Héra=Junon;Poséidon=Neptune;Arès=Mars;Aphrodite=Vénus;Hermès=Mercure;Athéna=Minerve;Artémis=Diane
5|Chaque pays et sa monnaie|Le Japon=Le yen;La Chine=Le yuan;L'Inde=La roupie;Le Royaume-Uni=La livre sterling;La Suisse=Le franc;Le Maroc=Le dirham;La Pologne=Le zloty;Le Brésil=Le réal
5|Chaque peintre et son tableau|Léonard de Vinci=La Joconde;Vincent van Gogh=La Nuit étoilée;Pablo Picasso=Guernica;Edvard Munch=Le Cri;Johannes Vermeer=La Jeune Fille à la perle;Eugène Delacroix=La Liberté guidant le peuple;Claude Monet=Impression, soleil levant
6|Chaque élément et son symbole|L'or=Au;L'argent=Ag;Le fer=Fe;Le sodium=Na;Le potassium=K;Le plomb=Pb;Le mercure=Hg;L'étain=Sn
6|Chaque pays et sa capitale, niveau difficile|L'Australie=Canberra;Le Kazakhstan=Astana;La Mongolie=Oulan-Bator;Le Bhoutan=Thimphou;Le Suriname=Paramaribo;Le Vanuatu=Port-Vila;Le Lesotho=Maseru;Les Comores=Moroni
7|Chaque lune et sa planète|Phobos=Mars;Europe=Jupiter;Encelade=Saturne;Titania=Uranus;Triton=Neptune;La Lune=La Terre
8|Chaque divinité et sa tradition|Seshat=Égypte;Enki=Mésopotamie;Skadi=Pays nordiques;Xingtian=Chine;Okuninushi=Japon;Héméra=Grèce;Quetzalcoatl=Aztèques;Ganesh=Inde`;
  function lignes(t) { return t.trim().split("\n").map(function (l) { return l.split("|"); }); }
  function vg(t) { return t.split(", "); }
  var D = {
    intrus: lignes(INTRUS).map(function (c) { return { n: +c[0], o: [c[1]].concat(vg(c[2])), x: c[3] }; }),
    qui: lignes(QUI).map(function (c) { return { n: +c[0], o: [c[1]].concat(vg(c[2])), ind: c[3].split(" / ") }; }),
    devin: lignes(DEVIN).map(function (c) { return { n: +c[0], q: c[1], o: [c[2]].concat(vg(c[3])), x: c[4] }; }),
    dates: lignes(DATES).map(function (c) { return { n: +c[0], v: +c[1], t: c[2] }; }),
    listes: lignes(LISTES).map(function (c) { return { n: +c[0], t: c[1], q: c[2], u: c[3], e: c[4].split(";").map(function (p) { var k = p.split("="); return { t: k[0], v: parseFloat(k[1].replace(",", ".")), s: k[1] }; }) }; }),
    paires: lignes(PAIRES).map(function (c) { return { n: +c[0], t: c[1], p: c[2].split(";").map(function (p) { return p.split("="); }) }; })
  };
  var PHRASES = ["Vrai ou faux ?", "Trouvez l'intrus.", "Qui suis-je ?", "Remettez ces événements dans l'ordre, du plus ancien au plus récent.", "Remettez la liste dans l'ordre.", "Associez chaque élément à son partenaire.", "Bonne réponse !", "Ce n'est pas ça.", "Une seule erreur, et tout s'arrête.", "Soixante secondes. Répondez au plus vite."];
  /* ---------- Modes ---------- */
  var MODES = [
    { id: "vf", ic: "✅", nom: "Vrai ou faux", d: "La réponse proposée est-elle la bonne ?" },
    { id: "intrus", ic: "🕵️", nom: "L'intrus", d: "Un seul ne va pas avec les autres." },
    { id: "qui", ic: "🎭", nom: "Qui suis-je ?", d: "Quatre indices : moins vous en demandez, plus vous gagnez." },
    { id: "devin", ic: "🧩", nom: "Devinettes", d: "Des énigmes pour petits et grands." },
    { id: "chrono", ic: "📜", nom: "Chronologie", d: "Du plus ancien au plus récent." },
    { id: "class", ic: "📏", nom: "Classement", d: "Du plus petit au plus grand." },
    { id: "pm", ic: "⚖️", nom: "Plus ou moins", d: "Lequel des deux l'emporte ?" },
    { id: "assoc", ic: "🔗", nom: "Associations", d: "Reliez les paires." },
    { id: "survie", ic: "💀", nom: "Survie", d: "Une seule erreur, et tout s'arrête." },
    { id: "clm", ic: "⏱️", nom: "Contre-la-montre", d: "Le plus de bonnes réponses en 60 secondes." }
  ];
  var N = 10;
  function mel(a) { a = a.slice(); for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)), t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
  /* Choisit k éléments proches du niveau, en évitant ceux vus récemment (gardés dans nexus_modes_vus). */
  function tirer(A, cle, L, n, k) {
    var tous = A.LS.get("nexus_modes_vus", {}); if (!tous || typeof tous !== "object") tous = {};
    /* Le niveau choisi d'abord. Quand tout y a déjà été vu, on élargit aux niveaux voisins, jamais à plus de deux niveaux d'écart.
       Ce qui n'a pas encore été vu passe avant, puis ce qui a été vu il y a le plus longtemps. */
    var vus = tous[cle] || [], w = 0, ok = function (i) { return Math.abs(L[i].n - n) <= w; }, tout = L.map(function (x, i) { return i; }), pool;
    while (true) { pool = tout.filter(ok); var neufs = pool.filter(function (i) { return vus.indexOf(i) < 0; }).length; if (w >= 7 || pool.length >= k && (neufs >= k || w >= 2)) break; w++; }
    if (pool.length < k) pool = tout;
    var l = mel(pool).sort(function (a, b) { return score(a) - score(b); });
    function score(i) { var v = vus.indexOf(i); return (v >= 0 ? 1 + (v + 1) / vus.length : 0) + Math.abs(L[i].n - n) * 0.3; }
    var r = l.slice(0, k); tous[cle] = vus.filter(function (i) { return r.indexOf(i) < 0; }).concat(r).slice(-Math.floor(L.length * 0.7)); A.LS.set("nexus_modes_vus", tous);
    return mel(r.map(function (i) { return L[i]; }));
  }
  /* Quatre événements assez espacés : plus le niveau monte, plus les dates sont proches. */
  function quatreDates(n) {
    var ec = [0, 150, 80, 40, 25, 15, 10, 6, 3][n], L = D.dates.filter(function (d) { return d.n <= Math.max(3, n + 1); });
    for (var e = 0; e < 300; e++) {
      var c = mel(L)[0], zone = n >= 5 ? L.filter(function (d) { return Math.abs(d.v - c.v) <= ec * 14; }) : L, r = [];
      mel(zone).forEach(function (d) { if (r.length < 4 && r.every(function (x) { return Math.abs(x.v - d.v) >= ec; })) r.push(d); });
      if (r.length === 4) return r;
    }
    return mel(D.dates.filter(function (d) { return [-2560, 800, 1492, 1969].indexOf(d.v) >= 0; }));
  }
  function an(v) { return v < 0 ? (v < -1000 ? "vers " : "") + -v + " avant notre ère" : String(v); }

  function ouvrir(A) {
    var $ = function (s) { return document.querySelector(s); }, esc = A.esc, fin = null, session = 0;
    var st = A.LS.get("nexus_modes_cfg", null); if (!st || typeof st !== "object") st = {};
    if (!(st.n >= 1 && st.n <= 8)) st.n = A.quizNivChoisi();
    function niv() { return A.isPetit() ? 1 : st.n; }
    function sortir() { session++; A.Voice.flush(); A.menu(); }
    function record(id) { var b = A.LS.get("nexus_modes_best", {}) || {}; return b[id + niv()]; }
    function accueil() {
      session++; A.Voice.flush();
      A.show('<h2 class="center">🎲 Autres modes</h2><div class="panel center"><h3>Niveau</h3>' + (A.isPetit() ? '<p class="mut">Mode petit enfant : niveau 1 (Enfant).</p>' : A.quizNivHtml(st.n)) +
        '<h3>Choisissez un mode</h3><div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:7px">' + tousModes().map(function (m) { var b = record(m.id); return '<div class="card" data-mode="' + m.id + '" role="button" tabindex="0" style="padding:9px 6px;text-align:center;cursor:pointer"><b>' + m.ic + " " + esc(m.nom) + '</b><br><span class="mut" style="font-size:.78rem">' + esc(m.d) + "</span>" + (b != null ? '<br><span class="gold" style="font-size:.78rem">Record : ' + b + "</span>" : "") + "</div>"; }).join("") +
        '</div></div><div class="center" style="margin-top:10px"><button class="ghost" id="back">Retour</button></div>');
      document.querySelectorAll("[data-qn]").forEach(function (e) { e.onclick = function () { st.n = +e.dataset.qn; A.LS.set("nexus_modes_cfg", st); accueil(); }; });
      document.querySelectorAll("[data-mode]").forEach(function (e) { e.onclick = function () { jouer(e.dataset.mode); }; e.onkeydown = function (k) { if (k.key === "Enter" || k.key === " ") { k.preventDefault(); jouer(e.dataset.mode); } }; });
      $("#back").onclick = sortir;
    }
    /* Cadre commun d'une manche. Le bloc #mfb reçoit la correction ; « cfb » place Hadès en petit dans le coin. */
    function cadre(m, tete, corps) {
      A.show('<h2 class="center">' + m.ic + " " + esc(m.nom) + '</h2><div class="panel center"><div class="row" style="justify-content:center">' + tete + "</div>" + corps + '<div id="cfb" style="max-width:560px;margin:8px auto 0;text-align:left"></div></div>' +
        '<div class="center" style="margin-top:10px"><button class="ghost" id="mstop">Arrêter</button> <button id="mnext" style="display:none;padding:10px 30px">Suivant</button></div>');
      $("#mstop").onclick = function () { accueil(); };
    }
    function pil(t, v) { return '<span class="pill">' + t + ' <b class="gold">' + v + "</b></span>"; }
    function txt(t) { return '<div style="font-size:1.25rem;margin:10px 4px;line-height:1.4;color:#fff">' + t + "</div>"; }
    function choix(L) { return '<div id="mch" style="display:grid;gap:7px;max-width:460px;margin:8px auto">' + L.map(function (c) { return '<button class="ghost" data-c="' + c.i + '" style="padding:11px;font-size:1.1rem">' + esc(c.t) + "</button>"; }).join("") + "</div>"; }
    function bloquer(bon, pris) { document.querySelectorAll("[data-c]").forEach(function (b) { b.disabled = true; if (+b.dataset.c === bon) b.style.borderColor = "#3c3"; else if (+b.dataset.c === pris) b.style.borderColor = "#e33"; }); }
    function verdict(ok, bonne, x, muet) {
      A.Aud.play(ok ? "ok" : "bad"); if (!muet) A.dire(ok ? "Bonne réponse !" : "Ce n'est pas ça.");
      $("#cfb").innerHTML = (ok ? '<p class="gold" style="margin:4px 0">✔ Bonne réponse !</p>' : '<p style="margin:4px 0;color:#ff8a8a">✘ Ce n\'est pas ça.</p>') + (bonne ? '<p class="gold" style="margin:4px 0">' + esc(bonne) + "</p>" : "") + (x ? '<p class="mut" style="margin:4px 0;font-size:.92rem">' + x + "</p>" : "");
    }
    function suite(f, der) { var b = $("#mnext"); b.style.display = ""; if (der) b.textContent = "Résultat"; b.onclick = function () { A.Voice.flush(); f(); }; try { b.scrollIntoView({ block: "nearest" }); } catch (e) {} }
    function melange(o) { return mel(o.map(function (t, i) { return { t: t, i: i }; })); }
    /* Denise lit les réponses affichées, dans l'ordre de l'écran (ou la liste donnée) ; elle s'arrête dès qu'on a répondu. */
    function lireChoix(s, sel, liste) {
      sel = sel || "[data-c]"; var L = liste || [].slice.call(document.querySelectorAll(sel)).map(function (b) { return b.textContent.trim(); }), i = 0;
      return (function suiv() { var b = document.querySelector(sel); if (s !== session || i >= L.length || !b || b.disabled) return Promise.resolve(); return Promise.resolve(A.dire(L[i++])).then(suiv); })();
    }

    function jouer(id) {
      if (window.NXModes.v3 && !MODES.some(function (x) { return x.id === id; })) { var s3 = ++session; A.Aud.init(); A.Voice.flush(); A.Cine.set("menu"); return window.NXModes.v3.jouer(id, { A: A, $: $, s: s3, n: niv(), session: function () { return session; }, cadre: cadre, pil: pil, txt: txt, choix: choix, bloquer: bloquer, verdict: verdict, suite: suite, melange: melange, lire: lireChoix, bilan: bilan, tirer: tirer, accueil: accueil, rejouer: jouer }); }
      var m = MODES.filter(function (x) { return x.id === id; })[0], s = ++session, n = niv(), k = 0, pts = 0, max = N, pile = null;
      A.Aud.init(); A.Voice.flush(); A.Cine.set("menu");
      if (id === "survie") return survie(m, s, n); if (id === "clm") return clm(m, s, n);
      if (id === "intrus") pile = tirer(A, id, D.intrus, n, N); if (id === "devin") pile = tirer(A, id, D.devin, n, N);
      if (id === "qui") { pile = tirer(A, id, D.qui, n, 5); max = 20; } if (id === "assoc") { pile = tirer(A, id, D.paires, n, 4); max = 16; }
      var total = id === "qui" ? 5 : id === "assoc" ? 4 : id === "chrono" || id === "class" ? 5 : N; if (id === "chrono" || id === "class") max = 5;
      function tete() { return pil("Manche", (k + 1) + " / " + total) + pil("Score", pts + " / " + max); }
      function apres() { if (s !== session) return; k++; if (k >= total) bilan(m, pts, " / " + max, pts / max, n); else tour(); }
      function qcm(titre, o, x, dit, bonne) {
        cadre(m, tete(), txt(titre) + choix(melange(o))); Promise.resolve(A.dire(dit)).then(function () { return lireChoix(s); });
        document.querySelectorAll("[data-c]").forEach(function (b) { b.onclick = function () { var c = +b.dataset.c, ok = c === 0; if (ok) pts++; A.Voice.flush(); bloquer(0, c); verdict(ok, bonne || (ok ? "" : "Réponse : " + o[0]), esc(x || "")); suite(apres, k === total - 1); }; });
      }
      function tour() {
        if (s !== session) return; var e;
        if (id === "intrus") { e = pile[k]; qcm("Trouvez l'intrus.", e.o, e.x, "Trouvez l'intrus."); }
        else if (id === "devin") { e = pile[k]; qcm(esc(e.q), e.o, e.x, e.q); }
        else if (id === "vf") vf(); else if (id === "qui") qui(pile[k]); else if (id === "pm") pm(); else if (id === "assoc") assoc(pile[k]);
        else if (id === "chrono") { var q4 = quatreDates(n); ordre("Du plus ancien au plus récent", q4, function (d) { return an(d.v); }, PHRASES[3]); }
        else if (id === "class") { var L = tirer(A, "class", D.listes, n, 1)[0], c4 = mel(L.e).slice(0, 4); ordre(L.t, c4, function (d) { return d.s.replace(/\B(?=(\d{3})+(?!\d))/g, /,/.test(d.s) ? "" : " ") + " " + L.u; }, PHRASES[4]); }
      }
      function vf() {
        var Q = (A.quizNeuf || A.quizPick)(n), vrai = Math.random() < 0.5, p = vrai ? 0 : 1 + Math.floor(Math.random() * (Q.o.length - 1));
        cadre(m, tete(), txt(esc(Q.q)) + '<p class="mut" style="margin:4px 0 0;font-size:.85rem">Réponse proposée :</p><p class="gold" style="font-size:1.2rem;margin:2px 0 6px">« ' + esc(Q.o[p]) + ' »</p>' + '<div class="row" style="justify-content:center;gap:10px;margin:10px 0"><button data-c="1" style="padding:12px 30px;font-size:1.1rem">Vrai</button><button class="ghost" data-c="0" style="padding:12px 30px;font-size:1.1rem">Faux</button></div>');
        var enJeu = function () { return s === session && $("[data-c]") && !$("[data-c]").disabled; };
        Promise.resolve(A.dire(Q.q)).then(function () { if (enJeu()) return A.dire(Q.o[p]); }).then(function () { if (enJeu()) A.dire("Vrai ou faux ?"); });
        document.querySelectorAll("[data-c]").forEach(function (b) { b.onclick = function () { var c = +b.dataset.c, ok = (c === 1) === vrai; if (ok) pts++; A.Voice.flush(); bloquer(vrai ? 1 : 0, c); verdict(ok, "Réponse : " + Q.o[0], esc(Q.x || "")); suite(apres, k === total - 1); }; });
      }
      function qui(e) {
        var vu = 1, o = melange(e.o);
        cadre(m, tete(), '<div id="mind"></div><button class="ghost sm" id="mplus" style="margin:6px 0">💡 Indice suivant</button>' + choix(o));
        function aff() { $("#mind").innerHTML = e.ind.slice(0, vu).map(function (t, i) { return '<p style="margin:6px 4px;font-size:1.12rem;color:' + (i === vu - 1 ? "#fff" : "#cbb") + '">' + (i + 1) + ". " + esc(t) + "</p>"; }).join("") + '<p class="mut" style="margin:4px 0;font-size:.85rem">Bonne réponse maintenant : ' + (5 - vu) + (vu < 4 ? " points" : " point") + "</p>"; if (vu === 4) $("#mplus").style.display = "none"; A.Voice.flush(); var lu = vu; Promise.resolve(A.dire(e.ind[vu - 1])).then(function () { if (lu === 1 && vu === 1) return lireChoix(s); }); }
        aff(); $("#mplus").onclick = function () { if (vu < 4) { vu++; aff(); } };
        document.querySelectorAll("[data-c]").forEach(function (b) { b.onclick = function () { var c = +b.dataset.c, ok = c === 0, g = 5 - vu; if (ok) pts += g; A.Voice.flush(); bloquer(0, c); $("#mplus").style.display = "none"; verdict(ok, (ok ? "+" + g + (g > 1 ? " points" : " point") + " : " : "Réponse : ") + e.o[0], e.ind.slice(vu).map(esc).join(" ")); suite(apres, k === total - 1); }; });
      }
      function pm() {
        var L = tirer(A, "pm", D.listes, n, 1)[0], d = mel(L.e).slice(0, 2).sort(function (a, b) { return b.v - a.v; }), f = function (z) { return z.t + " : " + z.s.replace(/\B(?=(\d{3})+(?!\d))/g, /,/.test(z.s) ? "" : " ") + " " + L.u; };
        qcm(esc(L.q), [d[0].t, d[1].t], f(d[0]) + " — " + f(d[1]) + " (ordres de grandeur).", L.q);
      }
      /* Ranger quatre éléments : on les touche dans l'ordre ; toucher un élément choisi l'enlève. */
      function ordre(titre, L, val, dit) {
        var pris = [], bon = L.slice().sort(function (a, b) { return a.v - b.v; }), aff = mel(L);
        cadre(m, tete(), txt(esc(titre)) + '<p class="mut" style="margin:2px 0 6px;font-size:.88rem">Touchez-les dans l\'ordre. Touchez de nouveau pour annuler.</p><div id="mor" style="display:grid;gap:7px;max-width:500px;margin:0 auto">' + aff.map(function (d, i) { return '<button class="ghost" data-or="' + i + '" style="padding:11px;font-size:1.05rem;text-align:left"><b class="gold" style="display:inline-block;min-width:1.6em"></b>' + esc(d.t) + "</button>"; }).join("") + '</div><button id="mval" style="margin-top:10px;padding:10px 26px" disabled>Valider</button>');
        Promise.resolve(A.dire(dit)).then(function () { return lireChoix(s, "[data-or]"); }); var B = [].slice.call(document.querySelectorAll("[data-or]"));
        function maj() { B.forEach(function (b, i) { var r = pris.indexOf(i); b.querySelector("b").textContent = r >= 0 ? r + 1 : ""; b.style.borderColor = r >= 0 ? "#e9c46a" : ""; }); $("#mval").disabled = pris.length !== L.length; }
        B.forEach(function (b, i) { b.onclick = function () { var r = pris.indexOf(i); if (r >= 0) pris.splice(r, 1); else pris.push(i); A.Aud.play("tick"); maj(); }; });
        $("#mval").onclick = function () {
          var ok = pris.every(function (p, r) { return aff[p].v === bon[r].v; }); if (ok) pts++; B.forEach(function (b) { b.disabled = true; }); $("#mval").style.display = "none"; A.Voice.flush();
          pris.forEach(function (p, r) { B[p].style.borderColor = aff[p].v === bon[r].v ? "#3c3" : "#e33"; });
          verdict(ok, ok ? "" : "Le bon ordre :", bon.map(function (d, i) { return (i + 1) + ". " + esc(d.t) + " — <b>" + esc(val(d)) + "</b>"; }).join("<br>")); suite(apres, k === total - 1);
        };
      }
      /* Quatre paires à relier ; un point par paire trouvée du premier coup. */
      function assoc(e) {
        var P = mel(e.p).slice(0, 4), G = mel([0, 1, 2, 3]), R = mel([0, 1, 2, 3]), sel = -1, fait = 0, rate = {};
        function col(L, c) { return '<div style="display:grid;gap:7px;flex:1">' + L.map(function (i) { return '<button class="ghost" data-' + c + '="' + i + '" style="padding:11px 6px;font-size:1rem">' + esc(P[i][c === "g" ? 0 : 1]) + "</button>"; }).join("") + "</div>"; }
        cadre(m, tete(), txt(esc(e.t)) + '<p class="mut" style="margin:2px 0 6px;font-size:.88rem">Touchez à gauche, puis son partenaire à droite.</p><div style="display:flex;gap:10px;max-width:560px;margin:0 auto">' + col(G, "g") + col(R, "d") + "</div>");
        A.dire(PHRASES[5]);
        document.querySelectorAll("[data-g]").forEach(function (b) { b.onclick = function () { document.querySelectorAll("[data-g]").forEach(function (x) { if (!x.disabled) x.style.borderColor = ""; }); sel = +b.dataset.g; b.style.borderColor = "#e9c46a"; A.Aud.play("tick"); }; });
        document.querySelectorAll("[data-d]").forEach(function (b) { b.onclick = function () {
          if (sel < 0) { A.toast("Touchez d'abord un élément à gauche."); return; } var g = $('[data-g="' + sel + '"]');
          if (+b.dataset.d === sel) { g.disabled = b.disabled = true; g.style.borderColor = b.style.borderColor = "#3c3"; if (!rate[sel]) pts++; fait++; sel = -1; A.Aud.play("ok"); if (fait === 4) { var f = Object.keys(rate).length; $("#cfb").innerHTML = '<p class="gold" style="margin:4px 0">' + (f ? "Trouvées du premier coup : " + (4 - f) + " sur 4." : "✔ Sans faute !") + "</p>"; suite(apres, k === total - 1); } }
          else { rate[sel] = 1; g.style.borderColor = ""; sel = -1; A.Aud.play("bad"); A.vib(60); }
        }; });
      }
      tour();
    }
    function survie(m, s, n) {
      var pts = 0;
      function tour() {
        if (s !== session) return; var niveau = Math.min(8, n + Math.floor(pts / 5)), Q = (A.quizNeuf || A.quizPick)(niveau);
        cadre(m, pil("Série", pts) + pil("Niveau", niveau), txt(esc(Q.q)) + choix(melange(Q.o))); Promise.resolve(A.dire(pts ? Q.q : "Une seule erreur, et tout s'arrête. " + Q.q)).then(function () { return lireChoix(s); });
        document.querySelectorAll("[data-c]").forEach(function (b) { b.onclick = function () { var c = +b.dataset.c, ok = c === 0; if (ok) pts++; A.Voice.flush(); bloquer(0, c); verdict(ok, ok ? "" : "Réponse : " + Q.o[0], esc(Q.x || "")); suite(function () { if (s !== session) return; if (ok) tour(); else bilan(m, pts, pts > 1 ? " bonnes réponses" : " bonne réponse", Math.min(1, pts / 10), n); }, !ok); }; });
      }
      tour();
    }
    function clm(m, s, n) {
      var pts = 0, faux = 0, t0 = Date.now(), duree = 60000, h;
      function reste() { return Math.max(0, Math.ceil((t0 + duree - Date.now()) / 1000)); }
      function tour() {
        if (s !== session) return; var Q = (A.quizNeuf || A.quizPick)(n), fige = false;
        cadre(m, '<span class="pill">⏱️ <b class="gold" id="mt">' + reste() + "</b> s</span>" + pil("Score", pts), txt(esc(Q.q)) + choix(melange(Q.o)));
        document.querySelectorAll("[data-c]").forEach(function (b) { b.onclick = function () { if (fige || !reste()) return; fige = true; var ok = +b.dataset.c === 0; if (ok) pts++; else faux++; bloquer(0, +b.dataset.c); A.Aud.play(ok ? "ok" : "bad"); setTimeout(tour, ok ? 350 : 1300); }; });
      }
      A.dire("Soixante secondes. Répondez au plus vite."); tour();
      h = setInterval(function () { var e = $("#mt"); if (s !== session || !e) { clearInterval(h); return; } e.textContent = reste(); if (!reste()) { clearInterval(h); bilan(m, pts, (pts > 1 ? " bonnes réponses" : " bonne réponse") + (faux ? ", " + faux + (faux > 1 ? " erreurs" : " erreur") : ""), Math.min(1, pts / 10), n); } }, 250);
    }
    function bilan(m, pts, suffixe, part, n) {
      var s = ++session, B = A.LS.get("nexus_modes_best", {}) || {}, c = m.id + n, old = B[c], rec = pts > (old || 0), xp = Math.round(part * 50); if (rec) { B[c] = pts; A.LS.set("nexus_modes_best", B); }
      A.Voice.flush(); if (part >= 0.7) { A.Aud.play("win"); A.confetti(); } if (xp) { A.Prof.addXp(xp); A.Prof.save(); }
      A.show('<h2 class="center">' + m.ic + " " + esc(m.nom) + ' — résultat</h2><div class="panel center"><div class="big">' + pts + esc(suffixe) + '</div><p class="gold">' + (rec ? "Nouveau record à ce niveau !" : old ? "Record à ce niveau : " + old : "Pas encore de record : réessayez !") + '</p><p class="mut">+' + xp + ' XP</p></div><div class="center" style="margin-top:10px"><button class="ghost" id="mmenu">Autres modes</button> <button id="magain" class="big" style="padding:10px 30px">Rejouer</button></div>');
      $("#mmenu").onclick = accueil; $("#magain").onclick = function () { jouer(m.id); };
    }
    accueil();
  }
  /* Textes lus par Denise, pour fabriquer_quiz_voix.js. */
  /* Modes de modes_v3.js ajoutés à la suite, s'il est chargé. */
  function tousModes() { var v = window.NXModes && window.NXModes.v3; return v ? MODES.concat(v.modes) : MODES; }
  function textes() { var t = PHRASES.slice(); if (window.NXModes.v3) t = t.concat(window.NXModes.v3.textes());
    /* réponses lues à voix haute */ D.intrus.concat(D.qui).concat(D.devin).forEach(function (e) { t = t.concat(e.o); }); D.dates.forEach(function (e) { t.push(e.t); }); D.listes.forEach(function (e) { e.e.forEach(function (x) { t.push(x.t); }); }); D.qui.forEach(function (e) { t = t.concat(e.ind); }); D.devin.forEach(function (e) { t.push(e.q); }); D.listes.forEach(function (e) { t.push(e.q); }); return t; }
  window.NXModes = { ouvrir: ouvrir, donnees: D, modes: MODES, textes: textes, quatreDates: quatreDates };
})();
