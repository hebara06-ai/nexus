/* NEXUS — 📡 Jouer en réseau : chaque joueur sur son propre téléphone, dans la même pièce ou à distance (2 à 20 joueurs).
   Architecture : l'appareil ADMINISTRATEUR (ex. la tablette) fait tourner le moteur (engine.js) et fait autorité ;
   les téléphones envoient seulement leurs actions (choix du mot, indice, réponse, joker, quiz) et reçoivent une vue filtrée :
   le mot secret n'est envoyé qu'à son donneur, les réponses des autres restent cachées jusqu'à la révélation.
   Transport : WebRTC via PeerJS (peerjs.min.js, chargé seulement à l'ouverture du mode réseau) et son service public de mise en relation.
   Ce fichier ne change rien aux modes sur une seule tablette. */
(function () {
  "use strict";
  var A = null; /* outils de l'interface (window.NXAPI, posé par app.js) */
  var SUFFIXE = "-nx7q2m"; /* suffixe fixe propre à NEXUS : évite les collisions d'identifiants avec d'autres applications PeerJS */
  var LETTRES = "ABCDEFGHJKMNPQRSTUVWXYZ"; /* sans I, L, O : pas de confusion avec 1 et 0 */
  var MAXJ = 20, CLE_HOTE = "nexus_net_host", CLE_CLI = "nexus_net_client", CLE_TURN = "nexus_net_turn";
  var MSG_RESEAU = "Connexion impossible sur ce réseau… Certains réseaux stricts (entreprise, école, hôtel, certains opérateurs mobiles) bloquent les connexions directes entre appareils. Essayez un autre Wi-Fi ou la 4G/5G, ou ajoutez un serveur relais (TURN) dans « Réglages avancés ».";
  var SR = window.SpeechRecognition || window.webkitSpeechRecognition;

  function $(s, r) { return (r || document).querySelector(s); }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function lsGet(k, d) { try { var v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } }
  function lsSet(k, v) { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  function ssGet(k) { try { return JSON.parse(sessionStorage.getItem(k) || "null"); } catch (e) { return null; } }
  function ssSet(k, v) { try { if (v == null) sessionStorage.removeItem(k); else sessionStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  function idPair(code) { return "nexus-" + String(code).toLowerCase() + SUFFIXE; }
  function nouveauCode() { var c = ""; for (var i = 0; i < 4; i++) c += LETTRES.charAt(Math.floor(Math.random() * LETTRES.length)); return c; }
  function propreCode(c) { return String(c || "").toUpperCase().replace(/[^A-Z]/g, "").slice(0, 4); }
  function propreNom(n) { return String(n || "").replace(/[<>"&]/g, "").replace(/\s+/g, " ").trim().slice(0, 16); }
  function cleNom(n) { return String(n || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ").trim(); }
  function lien(code) { var o = RELAIS_INFO && RELAIS_INFO.ip && /^(127\.|localhost$|\[?::1)/.test(location.hostname) ? "http://" + RELAIS_INFO.ip + ":" + RELAIS_INFO.port : location.origin; return o + location.pathname + "?rejoindre=" + code; }
  function setUrl(q) { try { history.replaceState(null, "", location.pathname + (q ? "?" + q : "")); } catch (e) {} }
  function pct(x) { return (Math.round(x * 10) / 10).toFixed(1).replace(".", ",") + " %"; }
  function pctDit(x) { var t = Math.round(x * 10) / 10, e = Math.floor(t), d = Math.round((t - e) * 10); return d ? e + " virgule " + d + " pour cent" : e + " pour cent"; }
  function maj(w) { w = String(w || ""); return w.charAt(0).toUpperCase() + w.slice(1); }
  function mmss(ms) { ms = Math.max(0, Math.ceil(ms / 1000)); return Math.floor(ms / 60) + ":" + ("0" + (ms % 60)).slice(-2); }
  function dire(t) { try { if (A && t) return A.say(t, "mc"); } catch (e) {} return Promise.resolve(); }
  function toast(t) { try { A.toast(t); } catch (e) {} }
  function noms(a) { return a.length <= 1 ? (a[0] || "") : a.slice(0, -1).join(", ") + " et " + a[a.length - 1]; }
  /* Écran : show() d'app.js une seule fois, puis mise à jour par zones (sans clignotement ni perte de saisie). */
  var ZONES = {};
  function ecran(html) { ZONES = {}; A.show(html); var f = $("#app").firstChild; if (f && f.style) f.style.zoom = ""; }
  function zone(id, html) { var e = document.getElementById(id); if (!e) return; if (ZONES[id] === html && e.getAttribute("data-z") === "1") return; ZONES[id] = html; e.innerHTML = html; e.setAttribute("data-z", "1"); }
  addEventListener("resize", function () { if (!document.getElementById("nxScr")) return; setTimeout(function () { var f = $("#app").firstChild; if (f && f.style) f.style.zoom = ""; }, 320); });

  /* ---------- PeerJS (chargé à la demande) ---------- */
  var peerCharge = null;
  /* ---------- Relais local : le jeu est servi par le PC (serveur.py), sans internet ----------
     Même interface que PeerJS (Peer, connect, on("open"/"connection"/"data"/"close"/"error"…)), mais chaque message
     passe par le PC sur le Wi-Fi de la maison. Ainsi aucune connexion directe entre appareils n'est nécessaire. */
  var RELAIS_INFO = null;
  function rpPost(m) { return fetch("/relais", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(m), cache: "no-store" }).then(function (r) { return r.json(); }); }
  function rpEmit(o, k, a) { (o._ev[k] || []).slice().forEach(function (f) { try { f(a); } catch (e) { setTimeout(function () { throw e; }); } }); }
  function rpOn(k, f) { (this._ev[k] = this._ev[k] || []).push(f); return this; }
  function rpOnce(k, f) { var o = this; function g(a) { o._ev[k] = (o._ev[k] || []).filter(function (x) { return x !== g; }); f(a); } return o.on(k, g); }
  function RelaisConn(p, cid, autre) { this._ev = {}; this._p = p; this.cid = cid; this.peer = autre; this.open = false; this._q = Promise.resolve(); }
  RelaisConn.prototype.on = rpOn; RelaisConn.prototype.once = rpOnce;
  RelaisConn.prototype.send = function (d) {
    var c = this, p = c._p; if (!c.open) return;
    c._q = c._q.then(function () { return rpPost({ op: "send", from: p.id, jeton: p.jeton, cid: c.cid, d: d }); }).catch(function () {}); // un à la fois : l'ordre est gardé
  };
  RelaisConn.prototype.close = function () { var c = this, p = c._p; if (c._fini) return; c._fini = true; c.open = false; delete p._conns[c.cid]; rpPost({ op: "close", from: p.id, jeton: p.jeton, cid: c.cid }).catch(function () {}); rpEmit(c, "close"); };
  function RelaisPeer(id) {
    this._ev = {}; this._conns = {}; this.destroyed = false; this.disconnected = true; this.s = -1; this.id = null; this.jeton = null;
    this._veut = typeof id === "string" ? id : null; var p = this; setTimeout(function () { p._ouvrir(); });
  }
  RelaisPeer.prototype.on = rpOn; RelaisPeer.prototype.once = rpOnce;
  RelaisPeer.prototype._ouvrir = function () {
    var p = this; if (p.destroyed) return;
    rpPost({ op: "open", id: p.id || p._veut, jeton: p.jeton }).then(function (r) {
      if (p.destroyed) return; if (r.error) return rpEmit(p, "error", { type: r.error });
      p.id = r.id; p.jeton = r.jeton; if (p.s < 0) p.s = r.s; p.disconnected = false; rpEmit(p, "open", r.id); p._poll();
    }).catch(function () { rpEmit(p, "error", { type: "network" }); });
  };
  RelaisPeer.prototype._perdu = function () { var p = this; if (p.disconnected || p.destroyed) return; p.disconnected = true; rpEmit(p, "disconnected"); };
  RelaisPeer.prototype._poll = function () {
    var p = this; if (p.destroyed || p.disconnected) return;
    fetch("/relais?id=" + encodeURIComponent(p.id) + "&j=" + p.jeton + "&s=" + p.s, { cache: "no-store" }).then(function (r) { return r.json(); }).then(function (r) {
      if (p.destroyed) return; if (r.error) return p._perdu();
      (r.ev || []).forEach(function (e) {
        if (e.s <= p.s) return; p.s = e.s; var c = p._conns[e.cid];
        if (e.k === "conn") { c = p._conns[e.cid] = new RelaisConn(p, e.cid, e.from); rpEmit(p, "connection", c); setTimeout(function () { if (!c._fini) { c.open = true; rpEmit(c, "open"); } }); }
        else if (e.k === "open" && c) { c.open = true; rpEmit(c, "open"); }
        else if (e.k === "data" && c) rpEmit(c, "data", e.d);
        else if (e.k === "close" && c && !c._fini) { c._fini = true; c.open = false; delete p._conns[e.cid]; rpEmit(c, "close"); }
      });
      p._poll();
    }).catch(function () { p._perdu(); });
  };
  RelaisPeer.prototype.reconnect = function () { var p = this; if (p.destroyed) return; p.disconnected = true; p._ouvrir(); };
  RelaisPeer.prototype.connect = function (vers) {
    var p = this, cid = "c" + Math.random().toString(36).slice(2, 10), c = p._conns[cid] = new RelaisConn(p, cid, vers);
    rpPost({ op: "connect", from: p.id, jeton: p.jeton, to: vers, cid: cid }).then(function (r) { if (r.error) { delete p._conns[cid]; c._fini = true; rpEmit(p, "error", { type: r.error }); rpEmit(c, "error", { type: r.error }); } }).catch(function () { rpEmit(p, "error", { type: "network" }); });
    return c;
  };
  RelaisPeer.prototype.destroy = function () { var p = this; if (p.destroyed) return; p.destroyed = true; p.disconnected = true; if (p.id) rpPost({ op: "destroy", from: p.id, jeton: p.jeton }).catch(function () {}); };
  /* ---------- Relais internet ouvert (sans compte) : quand la connexion directe entre appareils est bloquée ----------
     Les messages passent par un serveur public MQTT (EMQX, HiveMQ ou Mosquitto, en secours l'un de l'autre), chiffrés
     de bout en bout (AES-GCM, clé tirée du code de la partie). Ni le PC ni un compte ne sont nécessaires : Marseille ↔ Montpellier. */
  var MQ_BROKERS = ["wss://broker.emqx.io:8084/mqtt", "wss://broker.hivemq.com:8884/mqtt", "wss://test.mosquitto.org:8081/mqtt"], MQ_TOPIC = "nexus-mot-cache/v1/";
  var TE = window.TextEncoder ? new TextEncoder() : null, TD = window.TextDecoder ? new TextDecoder() : null;
  function mqLen(n) { var o = []; do { var b = n % 128; n = Math.floor(n / 128); if (n) b |= 128; o.push(b); } while (n); return o; }
  function mqStr(s) { var b = TE.encode(s); return [b.length >> 8, b.length & 255].concat(Array.prototype.slice.call(b)); }
  function mqPaquet(t, corps) { var a = new Uint8Array(1 + mqLen(corps.length).length + corps.length), l = mqLen(corps.length); a[0] = t; a.set(l, 1); a.set(corps, 1 + l.length); return a; }
  function mqCle(code) {
    return crypto.subtle.importKey("raw", TE.encode("NEXUS-" + code), "PBKDF2", false, ["deriveKey"]).then(function (k) {
      return crypto.subtle.deriveKey({ name: "PBKDF2", salt: TE.encode("nexus-mot-cache-relais"), iterations: 20000, hash: "SHA-256" }, k, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
    });
  }
  function MqttPeer(id, code) {
    this._ev = {}; this._conns = {}; this.destroyed = false; this.disconnected = true; this._code = code; this._b = 0; this._file = Promise.resolve();
    this.id = id || "nx-" + Math.random().toString(36).slice(2, 12); var p = this;
    if (!TE || !window.crypto || !crypto.subtle || !window.WebSocket) { setTimeout(function () { rpEmit(p, "error", { type: "browser-incompatible" }); }); return; }
    mqCle(code).then(function (k) { p._cle = k; p._ouvrir(); }).catch(function () { rpEmit(p, "error", { type: "browser-incompatible" }); });
  }
  MqttPeer.prototype.on = rpOn; MqttPeer.prototype.once = rpOnce;
  MqttPeer.prototype._ouvrir = function () {
    var p = this; if (p.destroyed) return;
    var w; try { w = p._ws = new WebSocket(MQ_BROKERS[p._b % MQ_BROKERS.length], "mqtt"); } catch (e) { return p._perdu(); }
    w.binaryType = "arraybuffer"; var tampon = new Uint8Array(0), ok = false;
    var garde = setTimeout(function () { if (!ok) { try { w.close(); } catch (e) {} } }, 8000);
    w.onopen = function () { var cid = "nx" + Math.random().toString(36).slice(2, 14); w.send(mqPaquet(16, [0, 4, 77, 81, 84, 84, 4, 2, 0, 30].concat(mqStr(cid)))); };
    w.onmessage = function (e) {
      var n = new Uint8Array(e.data), t = new Uint8Array(tampon.length + n.length); t.set(tampon); t.set(n, tampon.length); tampon = t;
      while (tampon.length >= 2) {
        var mult = 1, len = 0, i = 1, b; do { if (i >= tampon.length) return; b = tampon[i++]; len += (b & 127) * mult; mult *= 128; } while (b & 128);
        if (tampon.length < i + len) return; var type = tampon[0] >> 4, corps = tampon.slice(i, i + len); tampon = tampon.slice(i + len);
        if (type === 2) { if (corps[1] !== 0) { try { w.close(); } catch (x) {} return; } ok = true; clearTimeout(garde); w.send(mqPaquet(130, [0, 1].concat(mqStr(MQ_TOPIC + p.id), [0]))); }
        else if (type === 9) { p.disconnected = false; rpEmit(p, "open", p.id); p._ping = setInterval(function () { try { w.send(new Uint8Array([192, 0])); } catch (x) {} }, 20000); }
        else if (type === 3) { var tl = (corps[0] << 8) | corps[1]; p._recu(corps.slice(2 + tl)); }
      }
    };
    w.onclose = w.onerror = function () { clearTimeout(garde); clearInterval(p._ping); if (p._ws !== w) return; p._ws = null; if (!ok) p._b++; p._perdu(); };
  };
  MqttPeer.prototype._perdu = function () { var p = this; if (p.destroyed) return; var etait = !p.disconnected; p.disconnected = true; if (etait) rpEmit(p, "disconnected"); setTimeout(function () { if (!p.destroyed && !p._ws) p._ouvrir(); }, 2500); };
  MqttPeer.prototype.reconnect = function () { if (!this._ws && !this.destroyed) this._ouvrir(); };
  MqttPeer.prototype._pub = function (vers, m) {
    var p = this;
    p._file = p._file.then(function () {
      var iv = crypto.getRandomValues(new Uint8Array(12));
      return crypto.subtle.encrypt({ name: "AES-GCM", iv: iv }, p._cle, TE.encode(JSON.stringify(m))).then(function (c) {
        var ch = new Uint8Array(12 + c.byteLength); ch.set(iv); ch.set(new Uint8Array(c), 12);
        if (p._ws && p._ws.readyState === 1) p._ws.send(mqPaquet(48, mqStr(MQ_TOPIC + vers).concat(Array.prototype.slice.call(ch))));
      });
    }).catch(function () {}); // un à la fois : l'ordre des messages est gardé
  };
  MqttPeer.prototype._recu = function (ch) {
    var p = this; if (ch.length < 13) return;
    crypto.subtle.decrypt({ name: "AES-GCM", iv: ch.slice(0, 12) }, p._cle, ch.slice(12)).then(function (b) {
      var m = JSON.parse(TD.decode(b)), c = p._conns[m.cid];
      if (m.k === "conn") { if (c) return p._pub(m.from, { k: "open", cid: m.cid, from: p.id }); c = p._conns[m.cid] = new MqttConn(p, m.cid, m.from); p._pub(m.from, { k: "open", cid: m.cid, from: p.id }); rpEmit(p, "connection", c); setTimeout(function () { if (!c._fini) { c.open = true; rpEmit(c, "open"); } }); }
      else if (m.k === "open" && c && !c.open) { clearTimeout(c._garde); c.open = true; rpEmit(c, "open"); }
      else if (m.k === "data" && c) rpEmit(c, "data", m.d);
      else if (m.k === "close" && c && !c._fini) { c._fini = true; c.open = false; delete p._conns[m.cid]; rpEmit(c, "close"); }
    }).catch(function () {}); // message d'une autre partie ou abîmé : ignoré
  };
  MqttPeer.prototype.connect = function (vers) {
    var p = this, cid = "c" + Math.random().toString(36).slice(2, 10), c = p._conns[cid] = new MqttConn(p, cid, vers);
    p._pub(vers, { k: "conn", cid: cid, from: p.id });
    c._garde = setTimeout(function () { if (c.open || c._fini) return; c._fini = true; delete p._conns[cid]; rpEmit(p, "error", { type: "peer-unavailable" }); }, 9000);
    return c;
  };
  MqttPeer.prototype.destroy = function () { var p = this; if (p.destroyed) return; p.destroyed = true; p.disconnected = true; clearInterval(p._ping); Object.keys(p._conns).forEach(function (k) { try { p._conns[k].close(); } catch (e) {} }); var w = p._ws; p._ws = null; setTimeout(function () { try { w && w.close(); } catch (e) {} }, 300); };
  function MqttConn(p, cid, autre) { this._ev = {}; this._p = p; this.cid = cid; this.peer = autre; this.open = false; }
  MqttConn.prototype.on = rpOn; MqttConn.prototype.once = rpOnce;
  MqttConn.prototype.send = function (d) { if (this.open) this._p._pub(this.peer, { k: "data", cid: this.cid, d: d }); };
  MqttConn.prototype.close = function () { var c = this; if (c._fini) return; c._fini = true; c.open = false; delete c._p._conns[c.cid]; c._p._pub(c.peer, { k: "close", cid: c.cid }); rpEmit(c, "close"); };
  function chargerPeer() {
    if (window.Peer) return Promise.resolve();
    if (!/github\.io$/.test(location.hostname) && RELAIS_INFO === null) // servi par le PC ? alors relais local (marche sans internet)
      return fetch("/health", { cache: "no-store" }).then(function (r) { return r.json(); }).then(function (h) { RELAIS_INFO = h && h.relais ? h : false; }).catch(function () { RELAIS_INFO = false; })
        .then(function () { if (RELAIS_INFO) { window.Peer = RelaisPeer; return; } return chargerPeerJs(); });
    return chargerPeerJs();
  }
  function chargerPeerJs() {
    if (window.Peer) return Promise.resolve();
    if (peerCharge) return peerCharge;
    peerCharge = new Promise(function (ok, ko) {
      var s = document.createElement("script"); s.src = "peerjs.min.js";
      s.onload = function () { if (window.Peer) ok(); else { peerCharge = null; ko(new Error("PeerJS absent")); } };
      s.onerror = function () { peerCharge = null; ko(new Error("Chargement de la bibliothèque réseau impossible.")); };
      document.head.appendChild(s);
    });
    return peerCharge;
  }
  /* Serveurs ICE : STUN public + relais publics de PeerJS (réglages par défaut de PeerJS), + un relais TURN personnel facultatif. */
  function optsPeer() {
    var ice = [{ urls: "stun:stun.l.google.com:19302" }, { urls: ["turn:eu-0.turn.peerjs.com:3478", "turn:us-0.turn.peerjs.com:3478"], username: "peerjs", credential: "peerjsp" }];
    var t = lsGet(CLE_TURN, null); if (t && t.url) { var x = { urls: t.url }; if (t.user) x.username = t.user; if (t.pass) x.credential = t.pass; ice.push(x); }
    return { debug: 0, config: { iceServers: ice, sdpSemantics: "unified-plan" } };
  }
  function texteErreur(e) {
    var t = e && e.type;
    if (t === "peer-unavailable") return "Partie introuvable : vérifiez le code, ou l'appareil administrateur n'est pas (ou plus) connecté.";
    if (t === "network" || t === "server-error" || t === "socket-error" || t === "socket-closed") return "Impossible de joindre le service de mise en relation. Vérifiez la connexion Internet, puis réessayez.";
    if (t === "browser-incompatible") return "Ce navigateur ne permet pas le jeu en réseau. Essayez Chrome, Safari, Edge ou Firefox à jour.";
    if (t === "unavailable-id") return "Ce code de partie est déjà utilisé.";
    if (t === "webrtc" || t === "negotiation-failed") return MSG_RESEAU;
    return (e && e.message) || "Erreur réseau.";
  }
  function reglagesAvances() {
    var t = lsGet(CLE_TURN, {}) || {};
    return '<details style="margin-top:10px"><summary class="mut" style="cursor:pointer">Réglages avancés</summary><p class="mut" style="font-size:.8rem;margin:6px 0">Relais TURN facultatif (pour les réseaux qui bloquent les connexions directes). Laisser vide en temps normal.</p>' +
      '<input type="text" id="nxTurnU" placeholder="turn:mon-serveur.fr:3478" value="' + esc(t.url || "") + '" autocomplete="off"><div class="row" style="margin-top:6px"><input type="text" id="nxTurnN" class="grow" placeholder="Utilisateur" value="' + esc(t.user || "") + '" autocomplete="off" style="width:auto"><input type="text" id="nxTurnP" class="grow" placeholder="Mot de passe" value="' + esc(t.pass || "") + '" autocomplete="off" style="width:auto"></div></details>';
  }
  function lireAvances() { var u = $("#nxTurnU"); if (!u) return; var v = u.value.trim(); lsSet(CLE_TURN, v ? { url: v, user: ($("#nxTurnN").value || "").trim(), pass: ($("#nxTurnP").value || "").trim() } : null); }

  /* ======================================================================
     MENU RÉSEAU
     ====================================================================== */
  function menu() {
    var h = lsGet(CLE_HOTE, null);
    ecran('<div id="nxScr" class="menu" style="max-width:520px"><h2 class="center">📡 Jouer en réseau</h2><div class="panel"><p style="margin:0 0 8px">Chaque joueur joue <b>sur son propre téléphone</b>, en privé — dans la même pièce ou à distance (Paris, Marseille, Montréal…). De 2 à 20 joueurs.</p>' +
      '<p class="mut" style="font-size:.85rem;margin:0">L\'<b>administrateur</b> crée la partie sur l\'appareil qui affiche la table (ex. la tablette) : il reçoit un code de 4 lettres à donner aux joueurs. La voix de Denise parle sur cet appareil.</p></div>' +
      '<button id="nxCreer" class="big" style="padding:11px">Créer une partie (administrateur)</button>' +
      (h && h.code ? '<button id="nxRepr" class="ghost">Reprendre la partie en réseau ' + esc(h.code) + "</button>" : "") +
      '<button id="nxJoin">Rejoindre une partie</button>' + reglagesAvances() +
      '<div class="center" style="margin-top:6px"><button class="ghost" id="nxRet">Retour</button></div></div>');
    $("#nxCreer").onclick = function () { lireAvances(); if (h && h.code && h.stage !== "lobby" && !confirm("Une partie en réseau (" + h.code + ") est en cours. La remplacer par une nouvelle ?")) return; hoteCreer(); };
    if ($("#nxRepr")) $("#nxRepr").onclick = function () { lireAvances(); hoteReprendre(h); };
    $("#nxJoin").onclick = function () { lireAvances(); cliEcranRejoindre(""); };
    $("#nxRet").onclick = function () { lireAvances(); A.menu(); };
  }

  /* ======================================================================
     ADMINISTRATEUR (HÔTE) : seule autorité de la partie
     ====================================================================== */
  var H = null, G = null, peer = null, conns = {}, vu = {}, parti = {}, T0 = 0, prochIA = 0, occupe = {}, tickT = null, pingT = null, sauveT = null, syncT = null, chronoT = null, hoteFin = false, essaisId = 0, etatRes = "";
  function hoteNeuf(code) {
    return { v: 1, code: code, stage: "lobby", seq: 0, seats: [], snap: null, perso: {}, pause: 0, reveal: null, quiz: null, quizDone: {}, guesses: {}, chosen: {}, rer: {},
      opts: { diff: "intermediaire", rounds: 2, theme: 0, ctheme: "", timing: "rapide", ai: 0, quiz: true, auto: false } };
  }
  var mqPeer = null;
  function hoteCreer() { hoteStop(); H = hoteNeuf(nouveauCode()); G = null; hoteDemarrer(false); }
  function hoteReprendre(h) {
    hoteStop(); H = h; H.opts = H.opts || hoteNeuf("").opts; G = null; ecran('<div id="nxScr" class="center"><h2>Reprise de la partie ' + esc(H.code) + '…</h2><p class="mut">Chargement du moteur de mots…</p></div>');
    A.srvProbe.then(function () {
      if (H.snap) { try { G = NX.createGame(null, H.snap); } catch (e) { toast("Partie illisible : retour au salon."); G = null; H.stage = "lobby"; H.snap = null; } }
      /* mots personnels (hors dictionnaire de base) : leurs vecteurs sont recalculés avant de reprendre */
      var ks = Object.keys(H.perso || {});
      return Promise.all(ks.map(function (k) { return NX.hasVec(k) ? null : A.lookupWord(H.perso[k]).catch(function () {}); }));
    }).then(function () { if (G) { try { G.rearm(); } catch (e) {} } hoteDemarrer(true); });
  }
  function hoteStop() {
    [tickT, pingT, chronoT].forEach(function (t) { if (t) clearInterval(t); }); tickT = pingT = chronoT = null;
    if (peer) { try { peer.destroy(); } catch (e) {} } peer = null; if (mqPeer) { try { mqPeer.destroy(); } catch (e) {} } mqPeer = null; conns = {}; vu = {}; parti = {}; occupe = {}; hoteFin = false;
  }
  function hoteDemarrer(reprise) {
    T0 = Date.now(); setUrl("hote=" + H.code); sauver();
    if (H.stage === "lobby" || !G) { H.stage = "lobby"; ecranSalon(); } else ecranTable();
    hoteConnecter(reprise);
    tickT = setInterval(tick, 1000); chronoT = setInterval(majChrono, 500);
    pingT = setInterval(function () { var chg = false; H.seats.forEach(function (s) { var c = conns[s.sid]; if (c && c.open) { try { c.send({ t: "ping" }); } catch (e) {} } var on = estLa(s.sid); if (on !== s._on) { s._on = on; chg = true; if (!on) parti[s.sid] = Math.max(parti[s.sid] || 0, vu[s.sid] || 0) || Date.now(); } }); if (chg) sync(); }, 4000);
  }
  function etatReseau(t, err) { etatRes = t; var e = $("#nxNet"); if (e) { e.textContent = t; e.style.color = err ? "#ff9d92" : ""; } }
  function hoteConnecter(reprise) {
    etatReseau("Connexion au service de mise en relation…");
    chargerPeer().then(function () {
      if (hoteFin) return;
      var p = peer = new window.Peer(idPair(H.code), optsPeer());
      if (mqPeer) { try { mqPeer.destroy(); } catch (e) {} mqPeer = null; }
      if (!RELAIS_INFO) { mqPeer = new MqttPeer(idPair(H.code), H.code); mqPeer.on("connection", hoteNouvelleConnexion); mqPeer.on("error", function () {}); } // relais internet en plus
      p.on("open", function () { essaisId = 0; etatReseau("En ligne ✔ — les joueurs peuvent rejoindre avec le code " + H.code); });
      p.on("connection", hoteNouvelleConnexion);
      p.on("disconnected", function () { if (hoteFin || p !== peer || p.destroyed) return; etatReseau("Service de mise en relation perdu : reconnexion…", true); setTimeout(function () { if (p === peer && !p.destroyed && p.disconnected) try { p.reconnect(); } catch (e) {} }, 2500); });
      p.on("error", function (e) {
        if (p !== peer) return;
        if (e.type === "unavailable-id") {
          if (!reprise && H.stage === "lobby" && !H.seats.length) { H.code = nouveauCode(); setUrl("hote=" + H.code); sauver(); try { p.destroy(); } catch (x) {} peer = null; ecranSalon(); return hoteConnecter(false); }
          /* rechargement de la page : l'ancien identifiant met parfois quelques secondes à se libérer */
          essaisId++; etatReseau("Reprise du code " + H.code + " : identifiant encore occupé, nouvel essai… (" + essaisId + ")", true);
          try { p.destroy(); } catch (x) {} peer = null; if (essaisId < 60) setTimeout(function () { if (!hoteFin) hoteConnecter(true); }, 3000); else etatReseau("Le code " + H.code + " reste occupé. Fermez les autres onglets NEXUS administrateur puis rechargez la page.", true);
          return;
        }
        if (e.type === "network" || e.type === "server-error" || e.type === "socket-error" || e.type === "socket-closed") { etatReseau(texteErreur(e) + " Nouvel essai…", true); setTimeout(function () { if (p === peer && !p.destroyed && p.disconnected) try { p.reconnect(); } catch (x) {} else if (p === peer && p.destroyed) hoteConnecter(true); }, 5000); return; }
        if (e.type === "browser-incompatible") { etatReseau(texteErreur(e), true); return; }
      });
    }).catch(function (e) { etatReseau((e && e.message) || "Bibliothèque réseau indisponible.", true); setTimeout(function () { if (!hoteFin && !peer) hoteConnecter(reprise); }, 6000); });
  }
  function hoteNouvelleConnexion(c) {
    c.on("data", function (m) { try { hoteRecoit(c, m); } catch (e) { envoyer(c, { t: "msg", text: (e && e.message) || "Action impossible.", err: true }); } });
    c.on("close", function () { if (c.sid && conns[c.sid] === c) { delete conns[c.sid]; parti[c.sid] = Date.now(); sync(); } });
    c.on("error", function () {});
  }
  function envoyer(c, m) { try { if (c && c.open) c.send(m); } catch (e) {} }
  function siege(sid) { for (var i = 0; i < H.seats.length; i++) if (H.seats[i].sid === sid) return H.seats[i]; return null; }
  function siegeDe(pid) { for (var i = 0; i < H.seats.length; i++) if (H.seats[i].pid === pid) return H.seats[i]; return null; }
  function estLa(sid) { var c = conns[sid]; return !!(c && c.open && Date.now() - (vu[sid] || 0) < 20000); }
  function absentDepuis(sid) { if (estLa(sid)) return 0; return Date.now() - Math.max(parti[sid] || T0, T0); }
  function hoteRecoit(c, m) {
    if (!m || typeof m !== "object" || typeof m.t !== "string") return;
    if (c.sid) vu[c.sid] = Date.now();
    if (m.t === "hello") return accueil(c, m);
    if (m.t === "ping") return;
    var s = c.sid ? siege(c.sid) : null; if (!s || conns[s.sid] !== c) return;
    if (m.t === "bye") { delete conns[s.sid]; parti[s.sid] = Date.now(); sync(); return; }
    if (H.stage !== "game" || !G || s.pid == null) return;
    if (occupe[s.sid]) return envoyer(c, { t: "msg", text: "Un instant, vérification en cours…" });
    var w = String(m.w || "").slice(0, 80);
    if (m.t === "choose") return actChoisir(s, c, w);
    if (m.t === "reroll") return actRelancer(s, c);
    if (m.t === "hint") return actIndice(s, c, w);
    if (m.t === "guess") return actReponse(s, c, w);
    if (m.t === "joker") return actJoker(s, c);
    if (m.t === "quiz") return actQuiz(s, c, m);
  }
  function accueil(c, m) {
    var nom = propreNom(m.name), pin = String(m.pin || "").replace(/\D/g, "").slice(0, 4);
    if (!nom) return refuser(c, "Indiquez votre prénom.");
    if (pin.length !== 4) return refuser(c, "Le code personnel doit comporter 4 chiffres.");
    var k = cleNom(nom), s = null; H.seats.forEach(function (x) { if (cleNom(x.name) === k) s = x; });
    if (s) {
      if (s.pin !== pin) return refuser(c, "Le prénom « " + s.name + " » est déjà pris. Si c'est vous, entrez votre code à 4 chiffres habituel ; sinon choisissez un autre prénom (ex. « " + nom.slice(0, 13) + " B »).");
    } else {
      if (H.stage !== "lobby") return refuser(c, "La partie a déjà commencé : seuls les joueurs inscrits peuvent revenir (même prénom et même code à 4 chiffres).");
      if (H.seats.length >= MAXJ) return refuser(c, "La partie est complète (" + MAXJ + " joueurs au maximum).");
      s = { sid: ++H.seq, name: nom, pin: pin, ok: !!H.opts.auto, cat: "adulte", pid: null }; H.seats.push(s);
      toast(nom + (s.ok ? " a rejoint la partie" : " demande à rejoindre")); try { A.Aud.play("coin"); } catch (e) {}
      if (H.opts.auto) dire(nom + " a rejoint la partie.");
    }
    var old = conns[s.sid]; if (old && old !== c) { envoyer(old, { t: "kick", msg: "Votre place a été reprise depuis un autre appareil." }); setTimeout(function () { try { old.close(); } catch (e) {} }, 300); }
    c.sid = s.sid; conns[s.sid] = c; vu[s.sid] = Date.now(); delete parti[s.sid]; s._on = true;
    envoyer(c, { t: "welcome", sid: s.sid, name: s.name, code: H.code });
    sync(true);
  }
  function refuser(c, msg) { envoyer(c, { t: "refuse", msg: msg }); setTimeout(function () { try { c.close(); } catch (e) {} }, 800); }

  /* ---------- actions des joueurs ---------- */
  function msg(c, text, err, sugg, quoi) { envoyer(c, { t: "msg", text: text, err: !!err, sugg: sugg || null, quoi: quoi || null }); }
  function verifier(s, c, w) {
    occupe[s.sid] = true; msg(c, "Vérification de « " + w + " »…");
    return A.lookupWord(w).then(function (r) { occupe[s.sid] = false; return r; }, function () { occupe[s.sid] = false; return { ok: false, msg: "Vérification impossible." }; });
  }
  function actChoisir(s, c, w) {
    var v = G.view(), p = v.players[s.pid]; if (v.state !== "choose") return msg(c, "Ce n'est pas le moment de choisir un mot.", true); if (p.hasSecret) return;
    if (!w) return;
    var env = G.myEnvelope(s.pid), k = NX.norm(w), dedans = env.filter(function (x) { return NX.norm(x) === k; })[0];
    function fini(mot) { H.chosen[s.pid] = mot; msg(c, "Mot choisi ✔ : « " + mot + " »"); try { A.Aud.play("ok"); } catch (e) {} apresChoix(); }
    if (dedans) { G.chooseSecret(s.pid, dedans); return fini(dedans); }
    verifier(s, c, w).then(function (lw) {
      if (!G || G.view().state !== "choose" || G.view().players[s.pid].hasSecret) return;
      if (!lw.ok) return msg(c, (lw.msg || "Mot refusé.") + (lw.suggestions && lw.suggestions.length ? " Vouliez-vous dire :" : ""), true, lw.suggestions, "choose");
      try { G.chooseSecret(s.pid, lw.word); } catch (e) { return msg(c, e.message, true); }
      H.perso[lw.key] = lw.word; fini(lw.word);
    });
  }
  function apresChoix() { var v = G.view(); if (v.state === "hints") annonceTour(); sync(); }
  function actRelancer(s, c) {
    var v = G.view(); if (v.state !== "choose" || v.players[s.pid].hasSecret) return;
    if (H.rer[s.pid] === v.round) return msg(c, "Une seule nouvelle enveloppe par manche.", true);
    var r = G.reroll(s.pid); H.rer[s.pid] = v.round; msg(c, r.ok ? "Nouvelle enveloppe ✔" : "Une seule nouvelle enveloppe par manche.", !r.ok); sync();
  }
  function actIndice(s, c, w) {
    var v = G.view(); if (v.state !== "hints" || v.giverId !== s.pid) return msg(c, "Ce n'est pas à vous de donner un indice.", true);
    if (!w) return;
    verifier(s, c, w).then(function (lw) {
      if (!G) return; var v2 = G.view(); if (v2.state !== "hints" || v2.giverId !== s.pid) return msg(c, "Trop tard : la phase d'indices est terminée.", true);
      if (!lw.ok) return msg(c, (lw.msg || "Mot refusé.") + (lw.suggestions && lw.suggestions.length ? " Vouliez-vous dire :" : ""), true, lw.suggestions, "hint");
      var r; try { r = G.giveHint(s.pid, lw.word); } catch (e) { return msg(c, e.message, true); }
      if (!r.ok && !r.hint) return msg(c, r.reason === "secret" ? "Interdit : le secret ou un mot de sa famille ne peut pas servir d'indice." : r.reason === "deja" ? "Indice déjà utilisé." : "Indice invalide.", true);
      msg(c, lw.auto ? "Corrigé : « " + lw.from + " » → « " + lw.word + " »" : "");
      apresIndice(r);
    });
  }
  function actReponse(s, c, w) {
    var v = G.view(), p = v.players[s.pid]; if (v.state !== "guess" || v.giverId === s.pid) return msg(c, "Ce n'est pas le moment de répondre.", true);
    if (p.locked) return msg(c, "Votre réponse est déjà enregistrée.");
    if (!w) return;
    verifier(s, c, w).then(function (lw) {
      if (!G) return; var v2 = G.view(); if (v2.state !== "guess") return msg(c, "Trop tard : les réponses sont closes.", true);
      /* Toute réponse polie est acceptée, même inconnue du dictionnaire ; seuls les mots grossiers (et les chiffres) sont refusés.
         Une faute de frappe propose d'abord des corrections ; renvoyer le même mot le garde tel quel. */
      if (!lw.ok && !lw.rare) {
        if (lw.rude || /lettres/.test(lw.msg || "")) return msg(c, lw.msg || "Mot refusé.", true);
        var unk = NX.norm(w); if (lw.suggestions && lw.suggestions.length && s.unkAns !== unk) { s.unkAns = unk; return msg(c, "Je ne connais pas ce mot. Vouliez-vous dire :", true, lw.suggestions.concat([w]), "guess"); }
      }
      s.unkAns = null;
      var r; try { r = G.submitGuess(s.pid, lw.ok ? lw.word : w); } catch (e) { return msg(c, e.message, true); }
      if (!r.ok) return msg(c, r.reason === "indice" ? "Un indice du tableau ne peut pas être la réponse." : r.reason === "expire" ? "Temps écoulé." : r.reason === "verrouille" ? "Votre réponse est déjà enregistrée." : "Réponse invalide.", true);
      H.guesses[s.pid] = r.word; msg(c, "Réponse enregistrée ✔ : « " + r.word + " »" + (lw.auto ? " (corrigée)" : "") + ". En attente de la révélation…");
      try { A.Aud.play("ok"); } catch (e) {} sync(); tick();
    });
  }
  function actJoker(s, c) {
    var r = G.buyJoker(s.pid); if (!r.ok) return msg(c, "Joker impossible maintenant (2 points nécessaires, un seul par donneur).", true);
    G.takeJokerNews(); envoyer(c, { t: "joker", word: r.word, s: r.s });
    dire(s.name + " achète un joker !"); toast("🃏 " + s.name + " achète un joker"); sync();
  }
  function actQuiz(s, c, m) {
    var q = H.quiz; if (!q || q.done || q.id !== m.id || q.ans[s.sid] != null) return;
    var i = m.i | 0; if (i < 0 || i >= q.o.length) return; q.ans[s.sid] = i; sync(); tick();
  }

  /* ---------- déroulement (boucle de l'administrateur) ---------- */
  function annonceTour() {
    var v = G.view(), g = v.players[v.giverId]; H.guesses = {}; H.reveal = null; prochIA = Date.now() + 3500;
    dire("Tour " + (v.turn + 1) + " sur " + v.turns + ". " + g.name + " donne les indices." + (g.human ? " Les autres, regardez les indices arriver sur votre téléphone." : "")); sync();
  }
  function apresIndice(r) {
    if (!r) return; var h = r.hint;
    if (h) { try { A.Aud.play(h.s >= 95 ? "hit" : "ok"); } catch (e) {} dire(h.auto ? "Indice automatique : " + maj(h.w) + ". " + pctDit(h.s) + "." : maj(h.w) + ". " + pctDit(h.s) + "." + (h.s >= 95 ? " Seuil atteint !" : "")); }
    if (r.result) return apresRevelation(r.result);
    if (r.phaseEnded) { var v = G.view(), t = G.timersConfig().guess; dire("Place aux réponses ! Répondez sur votre téléphone. Vous avez " + (t >= 120 ? Math.round(t / 60) + " minutes." : t + " secondes.")); }
    sync();
  }
  function reveler() { var out = G.reveal(true); apresRevelation(out.result); }
  function apresRevelation(res) {
    var v = G.view(), nm = function (id) { return v.players[id] ? v.players[id].name : "?"; }, g = nm(res.giverId);
    H.reveal = res; H.guesses = {}; H.pause = Date.now() + (res.ended ? 11000 : 8000);
    try { A.Aud.play(res.found ? "hit" : "reveal"); if (res.found) A.flash(); } catch (e) {}
    var t = "Révélation des réponses. ";
    if (res.found) t += noms(res.winners.map(nm)) + (res.winners.length > 1 ? " ont trouvé" : " a trouvé") + " le mot de " + g + " !";
    else t += "Personne n'a trouvé le mot de " + g + (res.ended ? "." : ". Phase suivante : " + g + " donne de nouveaux indices.");
    if (res.ended) t += " Le mot secret était : " + res.secret + ".";
    dire(t); sync();
  }
  function finPause() {
    H.pause = 0;
    if (H.quiz && H.quiz.done) { H.quizDone[H.quiz.round] = 1; H.quiz = null; }
    H.reveal = null; var st = G.view().state;
    if (st === "hints" || st === "guess") { try { G.rearm(); } catch (e) {} prochIA = Date.now() + 2500; }
    if (st === "turnEnd") {
      var v = G.nextTurn();
      if (v.state === "hints") annonceTour();
      else if (v.state === "roundEnd") { var r1 = v.ranking[0]; dire("Fin de la manche " + v.round + ". En tête : " + r1.name + ", " + r1.score + " point" + (r1.score > 1 ? "s" : "") + "."); H.pause = Date.now() + 6000; }
      else if (v.state === "end") finPartie();
    }
    sync();
  }
  function finPartie() {
    var v = G.view(), w = v.ranking.filter(function (r) { return r.rank === 1; }).map(function (r) { return r.name; });
    H.stage = "end"; try { A.Aud.play("win"); A.flash(); } catch (e) {}
    dire("Partie terminée ! " + (w.length > 1 ? "Égalité en tête : " + noms(w) + "." : "Victoire de " + w[0] + " avec " + v.ranking[0].score + " points. Bravo !"));
    ecranTable(); sync();
  }
  function choixAuto(pid) { var env = G.myEnvelope(pid); if (!env.length) return; G.chooseSecret(pid, env[0]); H.chosen[pid] = env[0]; var s = siegeDe(pid), c = s && conns[s.sid]; if (c) msg(c, "Mot choisi automatiquement : « " + env[0] + " »"); }
  function lancerQuiz(v) {
    var Q = null; try { Q = A.quizPick(v.level, v.diff); } catch (e) {}
    if (!Q || !Q.o || !Q.o.length) { H.quizDone[v.round] = 1; return; }
    var ord = Q.o.map(function (x, i) { return i; }).sort(function () { return Math.random() - 0.5; });
    H.quiz = { id: ++H.seq, round: v.round, q: Q.q, o: ord.map(function (k) { return Q.o[k]; }), good: ord.indexOf(0), x: Q.x || "", ans: {}, until: Date.now() + 40000, done: false };
    dire("Petite question pour toute la table, à répondre sur votre téléphone. " + Q.q); sync();
  }
  function fermerQuiz() {
    var q = H.quiz; q.done = true; var bons = H.seats.filter(function (s) { return q.ans[s.sid] === q.good; }).map(function (s) { return s.name; });
    dire("La bonne réponse était : " + q.o[q.good] + ". " + (bons.length ? "Bravo à " + noms(bons) + " !" : "Personne n'a trouvé.") + (q.x ? " " + q.x : ""));
    H.pause = Date.now() + 9000; sync();
  }
  function tick() {
    if (!G || !H || H.stage !== "game") return;
    var t = Date.now();
    try {
      if (H.pause) { if (t < H.pause) return; finPause(); return; }
      var v = G.view(), st = v.state;
      if (st === "init" || st === "roundEnd") {
        if (st === "roundEnd" && H.opts.quiz && !H.quizDone[v.round]) {
          if (!H.quiz) return lancerQuiz(v);
          var att = H.seats.filter(function (s) { return estLa(s.sid) && H.quiz.ans[s.sid] == null; }).length;
          if (!H.quiz.done && (!att || t > H.quiz.until)) fermerQuiz();
          return;
        }
        G.startRound(); H.chosen = {}; H.reveal = null; var v1 = G.view();
        dire("Manche " + v1.round + " sur " + v1.rounds + (v1.round > 1 ? ", les points comptent " + (v1.round === 2 ? "double" : "triple") : "") + ". Chacun choisit son mot secret sur son téléphone, parmi les mots de son enveloppe.");
        if (v1.state === "hints") annonceTour(); sync(); return;
      }
      if (st === "choose") {
        v.players.forEach(function (p) { if (!p.human || p.hasSecret) return; var s = siegeDe(p.id); if (!s || absentDepuis(s.sid) > 30000) choixAuto(p.id); });
        if (G.view().state === "hints") apresChoix(); return;
      }
      if (st === "hints") {
        var g = v.players[v.giverId];
        if (!g.human) { if (t >= prochIA) { prochIA = t + 3200; apresIndice(G.aiHint()); } return; }
        var sg = siegeDe(g.id);
        if (v.deadline && t >= v.deadline) { apresIndice(G.timeout()); return; }
        if (!sg || absentDepuis(sg.sid) > 40000) { dire(g.name + " semble déconnecté : indice automatique."); G.expire(); apresIndice(G.timeout()); }
        return;
      }
      if (st === "guess") {
        if (G.canReveal()) return reveler();
        var att2 = v.players.filter(function (p) { return p.human && p.id !== v.giverId && !p.locked; });
        if (att2.length && att2.every(function (p) { var s = siegeDe(p.id); return !s || absentDepuis(s.sid) > 30000; })) { G.expire(); return reveler(); }
        return;
      }
      if (st === "turnEnd") { H.pause = 1; return; }
      if (st === "end") { finPartie(); }
    } catch (e) { try { console.warn("NEXUS réseau :", e); } catch (x) {} }
  }
  /* Bouton de l'administrateur : faire avancer la partie (joueur trop lent, pause trop longue…). */
  function forcer() {
    if (!G || H.stage !== "game") return;
    try {
      if (H.pause) { H.pause = 1; return tick(); }
      var v = G.view();
      if (H.quiz && !H.quiz.done) { fermerQuiz(); return; }
      if (v.state === "choose") { v.players.forEach(function (p) { if (p.human && !p.hasSecret) choixAuto(p.id); }); if (G.view().state === "hints") apresChoix(); return; }
      if (v.state === "hints" && v.players[v.giverId].human) { G.expire(); apresIndice(G.timeout()); return; }
      if (v.state === "guess") { G.expire(); reveler(); return; }
      tick();
    } catch (e) { toast(e.message); }
  }

  /* ---------- envoi des vues filtrées ---------- */
  function vuePour(s, pub) {
    var o = { t: "state", code: H.code, stage: H.stage, me: { sid: s.sid, name: s.name, ok: s.ok, pid: s.pid },
      roster: H.seats.map(function (x) { return { n: x.name, ok: x.ok, on: estLa(x.sid), pid: x.pid }; }),
      opts: { rounds: H.opts.rounds, diff: H.opts.diff, ai: H.opts.ai }, pause: !!H.pause };
    if (pub && s.pid != null) {
      o.g = pub; var pid = s.pid, p = pub.players[pid], pr = {};
      if (pub.state === "choose") { if (!p.hasSecret) { pr.env = G.myEnvelope(pid); pr.reroll = H.rer[pid] !== pub.round; } else pr.chosen = H.chosen[pid] || null; }
      if (pub.giverId === pid && (pub.state === "hints" || pub.state === "guess")) pr.secret = G.revealSecretToGiver(pid);
      if (pub.state === "guess") { pr.canJoker = G.canJoker(pid); if (p.locked) pr.guess = H.guesses[pid] || null; }
      pr.joker = G.myJoker(pid);
      o.priv = pr;
    }
    if (H.reveal) o.reveal = H.reveal;
    if (H.quiz) { var q = H.quiz; o.quiz = { id: q.id, q: q.q, o: q.o, mine: q.ans[s.sid] != null ? q.ans[s.sid] : null, done: q.done, good: q.done ? q.good : null, x: q.done ? q.x : "" }; }
    return o;
  }
  function vuePublique() {
    if (!G) return null; var v = G.view();
    /* La vue du moteur ne contient jamais le secret avant la révélation ; on retire en plus ce qui ne sert pas aux téléphones. */
    delete v.commit; return v;
  }
  function diffuser() {
    var pub = (H.stage === "game" || H.stage === "end") ? vuePublique() : null;
    H.seats.forEach(function (s) { var c = conns[s.sid]; if (c && c.open) envoyer(c, vuePour(s, pub)); });
  }
  function sync(vite) {
    if (!H) return;
    if (syncT) { if (!vite) return; clearTimeout(syncT); }
    syncT = setTimeout(function () { syncT = null; if (!H) return; diffuser(); rendreHote(); sauverBientot(); }, vite ? 0 : 80);
  }
  function sauver() { if (!H) return; try { H.snap = G ? G.snapshot() : null; var copie = JSON.parse(JSON.stringify(H, function (k, v) { return k === "_on" ? undefined : v; })); lsSet(CLE_HOTE, copie); } catch (e) {} }
  function sauverBientot() { if (sauveT) return; sauveT = setTimeout(function () { sauveT = null; sauver(); }, 700); }
  addEventListener("pagehide", function () { if (H && !hoteFin) sauver(); });

  /* ---------- écrans de l'administrateur ---------- */
  function rendreHote() { if (!H) return; if ($("#nxSalon")) rendreSalon(); else if ($("#nxTable")) rendreTable(); }
  function themeOptions() {
    var ct = NX.curatedThemes ? NX.curatedThemes() : [];
    return '<optgroup label="Thèmes automatiques">' + A.THEMES.map(function (t, i) { return '<option value="a' + i + '"' + (!H.opts.ctheme && H.opts.theme === i ? " selected" : "") + ">" + esc(t[0]) + "</option>"; }).join("") + "</optgroup>" +
      (ct.length ? '<optgroup label="Thèmes choisis">' + ct.map(function (t) { return '<option value="c' + esc(t.key) + '"' + (H.opts.ctheme === t.key ? " selected" : "") + ">" + esc(t.label) + " (" + t.n + ")</option>"; }).join("") + "</optgroup>" : "");
  }
  function ecranSalon() {
    var url = lien(H.code), o = H.opts;
    function sel(id, items, cur) { return '<select id="' + id + '" class="htm" style="width:100%">' + items.map(function (x) { return '<option value="' + x[0] + '"' + (String(cur) === String(x[0]) ? " selected" : "") + ">" + esc(x[1]) + "</option>"; }).join("") + "</select>"; }
    var ia = []; for (var i = 0; i <= 8; i++) ia.push([i, i ? i + " IA" : "Aucune IA"]);
    ecran('<div id="nxScr"><div id="nxSalon"><h2 class="center" style="margin:2px 0">📡 Partie en réseau — administrateur</h2>' +
      '<div class="grid g2"><div class="panel center"><div class="mut">Code de la partie</div><div class="big" id="nxCode" style="letter-spacing:.3em">' + esc(H.code) + '</div>' +
      '<div class="row" style="margin-top:6px;flex-wrap:nowrap"><input type="text" id="nxLien" readonly value="' + esc(url) + '" style="font-size:.85rem"><button class="sm" id="nxCopie">Copier</button>' + (navigator.share ? '<button class="sm ghost" id="nxPart">Partager</button>' : "") + '</div>' +
      '<p class="mut" style="font-size:.8rem;margin:6px 0 0">Les joueurs ouvrent ce lien (ou le jeu → « 📡 Jouer en réseau » → « Rejoindre ») puis entrent le code, leur prénom et un code à 4 chiffres de leur choix. L\'administrateur qui veut jouer rejoint aussi avec son téléphone.</p>' +
      '<p id="nxNet" class="mut" style="font-size:.8rem;margin:6px 0 0"></p></div>' +
      '<div class="panel"><h3 style="margin:0 0 4px">Joueurs <span id="nxNb" class="tag"></span></h3><div id="nxSieges"></div></div></div>' +
      '<div class="panel" style="margin-top:8px"><h3 style="margin:0 0 4px">Options</h3><div class="grid g2" style="gap:6px">' +
      '<label class="mut" style="font-size:.85rem">Niveau' + sel("nxDiff", Object.keys(NX.DIFF).map(function (k) { return [k, NX.DIFF[k].label]; }), o.diff) + "</label>" +
      '<label class="mut" style="font-size:.85rem">Manches' + sel("nxRounds", [[1, "1 manche (courte)"], [2, "2 manches"], [3, "3 manches (longue)"]], o.rounds) + "</label>" +
      '<label class="mut" style="font-size:.85rem">Thème des mots<select id="nxTheme" class="htm" style="width:100%">' + themeOptions() + "</select></label>" +
      '<label class="mut" style="font-size:.85rem">Chronomètres' + sel("nxTiming", [["rapide", "Rapide (2 min · 4 min)"], ["fidele", "Fidèle (15 min · 15 min)"]], o.timing) + "</label>" +
      '<label class="mut" style="font-size:.85rem">Adversaires IA en plus (facultatif)' + sel("nxIA", ia, o.ai) + "</label><div>" +
      '<label class="optl"><input type="checkbox" id="nxQuiz"' + (o.quiz ? " checked" : "") + "> Petite question de quiz entre les manches</label>" +
      '<label class="optl"><input type="checkbox" id="nxAuto"' + (o.auto ? " checked" : "") + "> Accepter automatiquement les nouveaux joueurs</label></div></div></div>" +
      '<div class="center" style="margin-top:10px"><button class="ghost" id="nxAnn">Annuler la partie</button> <button class="ghost" id="nxMenu">Menu (garder la partie)</button> <button class="big" id="nxGo" style="padding:10px 30px">Commencer</button></div></div></div>');
    etatReseau(etatRes || "Connexion…");
    $("#nxCopie").onclick = function () { copier(url); };
    if ($("#nxPart")) $("#nxPart").onclick = function () { try { navigator.share({ title: "NEXUS — Le Mot Caché", text: "Rejoins ma partie NEXUS ! Code : " + H.code, url: url }).catch(function () {}); } catch (e) {} };
    function opt(id, f) { $(id).onchange = function () { f(this); sauver(); sync(); }; }
    opt("#nxDiff", function (e) { o.diff = e.value; }); opt("#nxRounds", function (e) { o.rounds = +e.value || 2; }); opt("#nxTiming", function (e) { o.timing = e.value; });
    opt("#nxIA", function (e) { o.ai = +e.value || 0; }); opt("#nxQuiz", function (e) { o.quiz = e.checked; }); opt("#nxAuto", function (e) { o.auto = e.checked; });
    opt("#nxTheme", function (e) { var x = e.value || "a0"; if (x[0] === "c") { o.ctheme = x.slice(1); o.theme = 0; } else { o.ctheme = ""; o.theme = parseInt(x.slice(1), 10) || 0; } });
    $("#nxAnn").onclick = function () { if (confirm("Annuler la partie en réseau ? Les joueurs seront prévenus.")) hoteTerminer(); };
    $("#nxMenu").onclick = function () { sauver(); A.menu(); };
    $("#nxGo").onclick = commencer;
    rendreSalon();
  }
  function copier(t) {
    var ok = function () { toast("Lien copié"); };
    try { if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(t).then(ok, function () { copieVieux(t) && ok(); }); } catch (e) {}
    if (copieVieux(t)) ok();
  }
  function copieVieux(t) { var i = $("#nxLien"); if (!i) return false; i.value = t; i.select(); try { return document.execCommand("copy"); } catch (e) { return false; } }
  function rendreSalon() {
    var acc = H.seats.filter(function (s) { return s.ok; }).length;
    zone("nxNb", acc + " / " + MAXJ);
    zone("nxSieges", H.seats.length ? H.seats.map(function (s) {
      var on = estLa(s.sid);
      return '<div class="row" style="flex-wrap:nowrap;margin:3px 0;padding:4px 6px;border:1px solid var(--line);border-radius:9px"><span title="' + (on ? "connecté" : "hors ligne") + '">' + (on ? "🟢" : "⚪") + '</span><b class="grow" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + esc(s.name) + "</b>" +
        '<select class="htm" data-cat="' + s.sid + '"><option value="adulte"' + (s.cat === "adulte" ? " selected" : "") + '>Adulte</option><option value="ado"' + (s.cat === "ado" ? " selected" : "") + '>Ado</option><option value="enfant"' + (s.cat === "enfant" ? " selected" : "") + ">Enfant</option></select>" +
        (s.ok ? '<span class="gold" style="font-size:.85rem">✔</span>' : '<button class="sm" data-ok="' + s.sid + '">Accepter</button>') + '<button class="sm ghost" data-rm="' + s.sid + '" title="Retirer">✕</button></div>';
    }).join("") : '<p class="mut" style="font-size:.85rem">En attente des joueurs… Donnez-leur le code <b class="gold">' + esc(H.code) + "</b>.</p>");
    document.querySelectorAll("[data-ok]").forEach(function (b) { b.onclick = function () { var s = siege(+b.dataset.ok); if (s) { s.ok = true; dire(s.name + " a rejoint la partie."); sauver(); sync(true); } }; });
    document.querySelectorAll("[data-rm]").forEach(function (b) { b.onclick = function () { retirer(+b.dataset.rm, "L'administrateur vous a retiré de la partie."); }; });
    document.querySelectorAll("[data-cat]").forEach(function (e) { e.onchange = function () { var s = siege(+e.dataset.cat); if (s) { s.cat = e.value; sauver(); } }; });
  }
  function retirer(sid, raison) {
    var c = conns[sid]; if (c) { envoyer(c, { t: "kick", msg: raison }); setTimeout(function () { try { c.close(); } catch (e) {} }, 400); }
    delete conns[sid]; H.seats = H.seats.filter(function (s) { return s.sid !== sid; }); sauver(); sync(true);
  }
  function commencer() {
    var acc = H.seats.filter(function (s) { return s.ok; });
    if (!acc.length) return toast("Acceptez au moins un joueur.");
    if (acc.length + H.opts.ai < 2) return toast("Il faut au moins 2 joueurs (ou ajoutez une IA).");
    if (!NX.semMode()) { toast("Chargement du moteur de mots…"); A.srvProbe.then(function () { if (H && H.stage === "lobby") commencer(); }); return; }
    H.seats.filter(function (s) { return !s.ok; }).forEach(function (s) { retirer(s.sid, "La partie a commencé sans vous. Demandez à l'administrateur."); });
    H.seats = acc; acc.forEach(function (s, i) { s.pid = i; });
    var o = { names: acc.map(function (s) { return s.name; }), cats: acc.map(function (s) { return s.cat; }), total: acc.length + H.opts.ai, mode: "reseau", reseau: true, diff: H.opts.diff, timing: H.opts.timing, rounds: H.opts.rounds, theme: (A.THEMES[H.opts.theme] || A.THEMES[0])[1] };
    if (H.opts.ctheme) o.themeKey = H.opts.ctheme;
    try { G = NX.createGame(o); } catch (e) { G = null; return toast("Impossible de lancer : " + e.message); }
    H.stage = "game"; H.reveal = null; H.quiz = null; H.quizDone = {}; H.guesses = {}; H.chosen = {}; H.rer = {}; H.perso = {}; H.pause = 0;
    try { A.Aud.init(); A.Cine.riser(1); } catch (e) {}
    dire("La partie en réseau commence ! Chacun joue sur son téléphone, en secret.");
    ecranTable(); sauver(); sync(true); setTimeout(tick, 300);
  }
  function hoteTerminer() {
    hoteFin = true; if (H) H.seats.forEach(function (s) { envoyer(conns[s.sid], { t: "cancel" }); });
    lsSet(CLE_HOTE, null); setUrl("");
    setTimeout(function () { hoteStop(); H = null; G = null; }, 600); A.menu();
  }
  function ecranTable() {
    ecran('<div id="nxScr"><div id="nxTable"><div class="row" id="nxHud" style="justify-content:center;gap:6px"></div>' +
      '<div id="nxJoueurs" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(92px,1fr));gap:5px;margin:6px 0"></div>' +
      '<div id="nxRev"></div><div id="nxQz"></div><div class="panel" style="padding:8px"><div id="nxInd"></div></div>' +
      '<div class="center" style="margin-top:8px"><span id="nxNet" class="mut" style="font-size:.75rem"></span><br><button class="ghost sm" id="nxSon">🔊 Activer la voix</button> <button class="sm" id="nxForce">Forcer la suite ▸</button> <button class="ghost sm" id="nxCodeB">Code : ' + esc(H.code) + '</button> <button class="ghost sm" id="nxStop">Terminer la partie</button></div><div id="nxFin"></div></div></div>');
    etatReseau(etatRes || "Connexion…");
    $("#nxSon").onclick = function () { try { A.Aud.init(); } catch (e) {} this.style.display = "none"; dire("La voix est activée."); };
    if (A.Aud.ctx && A.Aud.ctx.state === "running") $("#nxSon").style.display = "none";
    var arm = 0; $("#nxForce").onclick = function () { var b = this; if (Date.now() - arm > 3000) { arm = Date.now(); b.textContent = "Confirmer ?"; setTimeout(function () { b.textContent = "Forcer la suite ▸"; }, 3000); return; } arm = 0; b.textContent = "Forcer la suite ▸"; forcer(); };
    $("#nxCodeB").onclick = function () { toast("Code " + H.code + " — " + lien(H.code)); copier(lien(H.code)); };
    $("#nxStop").onclick = function () { if (confirm("Terminer la partie en réseau pour tout le monde ?")) hoteTerminer(); };
    rendreTable();
  }
  function htmlIndices(v, cur) {
    var h = '<div style="display:grid;grid-template-columns:repeat(' + v.maxPhases + ',1fr);gap:6px">';
    for (var ph = 1; ph <= v.maxPhases; ph++) {
      var L = v.hints.filter(function (x) { return x.phase === ph; });
      h += '<div class="col' + (ph === cur ? " cur" : "") + '" style="min-height:60px"><h3>Phase ' + ph + "</h3>" + L.map(function (x, i) { return '<div class="hint' + (x.s >= 95 ? " hit" : x.s >= 85 ? " hot" : "") + (x.auto ? " auto" : "") + '" data-lire="' + esc(x.w) + "|" + x.s + '" style="cursor:pointer;animation:none"><div class="w"><span>' + (i + 1) + ". " + esc(x.w) + (x.auto ? " <small class=mut>(auto)</small>" : "") + "</span><em>" + pct(x.s) + '</em></div><div class="g"><i style="width:' + Math.max(2, Math.min(100, x.s)) + '%;animation:none"></i></div></div>'; }).join("") + "</div>";
    }
    return h + "</div>";
  }
  function htmlRevelation(r, v, me) {
    var nm = function (id) { return v.players[id] ? v.players[id].name : "?"; };
    var h = '<div class="panel center" style="margin:6px 0"><h3 style="margin:0">Révélation — mot de ' + esc(nm(r.giverId)) + " (phase " + r.phase + ")</h3>" + (r.ended ? '<div style="margin:6px 0">Le mot secret était <span class="secret">' + esc(r.secret) + "</span></div>" : '<p class="mut" style="margin:4px">Personne n\'a trouvé : phase suivante.</p>') + '<div class="rv">';
    Object.keys(r.guesses).forEach(function (id) { var g = r.guesses[id], ok = r.winners.indexOf(+id) >= 0, gain = r.gains[id] || 0; h += '<div class="' + (ok ? "ok" : "") + '"' + (+id === me ? ' style="outline:2px solid var(--gold2)"' : "") + "><small>" + esc(nm(+id)) + "</small><b>" + (g ? esc(g) : "—") + "</b>" + (ok ? "✔ +" + gain : g ? "✘" : "pas de réponse") + "</div>"; });
    var gg = r.gains[r.giverId] || 0; h += "</div>" + (gg ? '<p class="mut" style="margin:6px 0 0">' + esc(nm(r.giverId)) + " (donneur) : +" + gg + "</p>" : "") + "</div>";
    return h;
  }
  function htmlClassement(v) {
    return '<div class="panel" style="margin-top:8px"><h3 class="center" style="margin:0 0 6px">Classement final</h3>' + v.ranking.map(function (r) { return '<div class="row" style="flex-wrap:nowrap;padding:4px 8px;border-bottom:1px solid var(--line)"><b class="gold" style="min-width:28px">' + r.rank + '.</b><span class="grow">' + esc(r.name) + (r.human ? "" : " 🤖") + '</span><b class="gold">' + r.score + " pt" + (r.score > 1 ? "s" : "") + "</b></div>"; }).join("") + "</div>";
  }
  function etatTexte(v, pour) {
    var g = v.players[v.giverId];
    if (v.state === "choose") { var n = v.players.filter(function (p) { return p.human && !p.hasSecret; }).length; return "Choix des mots secrets — encore " + n + " joueur" + (n > 1 ? "s" : "") + " à choisir."; }
    if (v.state === "hints") return "<b>" + esc(g.name) + "</b> donne les indices (" + v.hints.filter(function (h) { return h.phase === v.phase; }).length + "/" + v.maxHints + ").";
    if (v.state === "guess") { var a = v.players.filter(function (p) { return p.id !== v.giverId && !p.locked; }).length; return "Réponses en cours — " + (a ? a + " joueur" + (a > 1 ? "s" : "") + " n'" + (a > 1 ? "ont" : "a") + " pas encore répondu." : "tout le monde a répondu."); }
    if (v.state === "roundEnd") return "Fin de la manche " + v.round + ".";
    if (v.state === "end") return "Partie terminée.";
    return "…";
  }
  function rendreTable() {
    if (!G) return; var v = G.view(), on = {};
    H.seats.forEach(function (s) { if (s.pid != null) on[s.pid] = estLa(s.sid); });
    zone("nxHud", '<span class="pill">Manche <b class="gold">' + v.round + "/" + v.rounds + '</b></span><span class="pill">Tour <b class="gold">' + Math.min(v.turn + 1, v.turns || 1) + "/" + (v.turns || "–") + '</b></span><span class="pill">Phase <b class="gold">' + v.phase + "/" + v.maxPhases + '</b></span><span class="pill">⏱ <b class="gold" id="nxChrono">–</b></span><span class="pill" style="max-width:100%">' + etatTexte(v) + "</span>");
    var lead = v.ranking[0] ? v.ranking[0].score : 0;
    zone("nxJoueurs", v.players.map(function (p) {
      var st = p.id === v.giverId && (v.state === "hints" || v.state === "guess") ? "🎙 donne" : v.state === "guess" ? (p.locked ? "✔ a répondu" : "réfléchit…") : v.state === "choose" ? (p.hasSecret ? "✔ mot choisi" : "choisit…") : "";
      return '<div class="pl' + (p.id === v.giverId && v.state !== "choose" ? " giver" : "") + (p.score === lead && lead > 0 ? " lead" : "") + '"><div class="nm">' + (p.human ? "" : "🤖 ") + esc(p.name) + (p.joker ? " 🃏" : "") + '</div><div class="sc">' + p.score + "</div><small>" + (p.human && !on[p.id] ? "⚠ hors ligne" : st) + "</small></div>";
    }).join(""));
    zone("nxInd", v.hints.length || v.state === "hints" ? htmlIndices(v, v.phase) : '<p class="mut center" style="margin:4px">Les indices apparaîtront ici.</p>');
    zone("nxRev", H.reveal ? htmlRevelation(H.reveal, v, -1) : "");
    var q = H.quiz; zone("nxQz", q ? '<div class="panel center" style="margin:6px 0"><h3 style="margin:0 0 4px">❓ Quiz</h3><p style="margin:4px">' + esc(q.q) + '</p><div class="row" style="justify-content:center">' + q.o.map(function (x, i) { return '<span class="pill"' + (q.done && i === q.good ? ' style="border-color:var(--ok)"' : "") + ">" + (q.done && i === q.good ? "✔ " : "") + esc(x) + "</span>"; }).join("") + '</div><p class="mut" style="margin:4px">' + Object.keys(q.ans).length + " réponse(s)" + (q.done && q.x ? " — " + esc(q.x) : "") + "</p></div>" : "");
    zone("nxFin", H.stage === "end" ? htmlClassement(v) + '<div class="center" style="margin-top:8px"><button id="nxRejouer" class="big" style="padding:9px 24px">Rejouer avec les mêmes joueurs</button></div>' : "");
    var rj = $("#nxRejouer"); if (rj) rj.onclick = function () { G = null; H.stage = "lobby"; H.snap = null; H.reveal = null; H.quiz = null; H.seats.forEach(function (s) { s.pid = null; }); ecranSalon(); sauver(); sync(true); };
    document.querySelectorAll("#nxInd [data-lire]").forEach(function (e) { e.onclick = function () { var a = e.getAttribute("data-lire").split("|"); dire(maj(a[0]) + ". " + pctDit(+a[1]) + "."); }; });
  }
  function majChrono() {
    var e = document.getElementById("nxChrono"); if (!e || !G) return; var v = G.view();
    var dl = (v.state === "hints" || v.state === "guess") && v.deadline && !H.pause ? v.deadline - Date.now() : null;
    e.textContent = dl == null ? "–" : mmss(dl);
  }

  /* ======================================================================
     JOUEUR (TÉLÉPHONE)
     ====================================================================== */
  var C = null;
  function cliEcranRejoindre(code, err) {
    var m = lsGet(CLE_CLI, {}) || {};
    ecran('<div id="nxScr" class="menu" style="max-width:460px"><h2 class="center">📡 Rejoindre une partie</h2><div class="panel">' +
      '<label class="mut" style="font-size:.85rem">Code de la partie (4 lettres)</label><input type="text" id="cCode" maxlength="4" autocomplete="off" autocapitalize="characters" spellcheck="false" style="text-transform:uppercase;letter-spacing:.3em;font-size:1.4rem;text-align:center" value="' + esc(code || m.code || "") + '">' +
      '<label class="mut" style="font-size:.85rem;display:block;margin-top:8px">Votre prénom</label><input type="text" id="cNom" maxlength="16" autocomplete="given-name" value="' + esc(m.name || "") + '">' +
      '<label class="mut" style="font-size:.85rem;display:block;margin-top:8px">Code à 4 chiffres de votre choix (par ex. les 4 derniers chiffres de votre téléphone)</label><input type="text" id="cPin" maxlength="4" inputmode="numeric" pattern="[0-9]*" autocomplete="off" style="letter-spacing:.3em;text-align:center" value="' + esc(m.pin || "") + '">' +
      '<p class="mut" style="font-size:.75rem;margin:6px 0 0">Ce code sert seulement à retrouver votre place si vous êtes déconnecté. Il reste sur l\'appareil de l\'administrateur.</p>' +
      '<p id="cErr" class="msg err" style="margin-top:8px">' + esc(err || "") + "</p>" +
      '<button id="cGo" class="big" style="width:100%;padding:11px;margin-top:4px">Rejoindre</button>' + reglagesAvances() + '</div><div class="center"><button class="ghost" id="cRet">Retour au menu</button></div></div>');
    $("#cRet").onclick = function () { cliStop(); setUrl(""); A.menu(); };
    $("#cGo").onclick = function () {
      lireAvances(); try { A.Aud.init(); } catch (e) {}
      var cd = propreCode($("#cCode").value), nm = propreNom($("#cNom").value), pin = String($("#cPin").value || "").replace(/\D/g, "");
      if (cd.length !== 4) return erreurJoin("Le code de la partie comporte 4 lettres.");
      if (!nm) return erreurJoin("Indiquez votre prénom.");
      if (pin.length !== 4) return erreurJoin("Choisissez un code de 4 chiffres.");
      var id = { code: cd, name: nm, pin: pin }; lsSet(CLE_CLI, id); ssSet(CLE_CLI, id); setUrl("rejoindre=" + cd);
      cliDemarrer(id);
    };
    ["#cCode", "#cNom", "#cPin"].forEach(function (s) { $(s).onkeydown = function (e) { if (e.key === "Enter") $("#cGo").click(); }; });
  }
  function erreurJoin(t) { var e = $("#cErr"); if (e) e.textContent = t; else cliEcranRejoindre(C && C.id ? C.id.code : "", t); }
  function cliStop() { if (!C) return; C.fin = true; [C.pingT, C.chronoT, C.retryT, C.wdT].forEach(function (t) { if (t) { clearInterval(t); clearTimeout(t); } }); try { if (C.conn) C.conn.close(); } catch (e) {} try { if (C.peer) C.peer.destroy(); } catch (e) {} C = null; }
  function cliDemarrer(id) {
    cliStop(); C = { id: id, st: null, accueilli: false, essais: 0, son: false, cle: "", off: 0, fb: null, joker: null };
    ecranJoueur(); cliConnecter();
    C.pingT = setInterval(function () { if (!C) return; if (C.conn && C.conn.open) { try { C.conn.send({ t: "ping" }); } catch (e) {} } if (C.accueilli && C.conn && Date.now() - (C.vu || 0) > 20000) { try { C.conn.close(); } catch (e) {} C.conn = null; cliPerdu(); } }, 5000);
    C.chronoT = setInterval(cliChrono, 500);
  }
  function cliEtat(t, err) { var e = $("#cNet"); if (e) { e.textContent = t; e.style.color = err ? "#ff9d92" : ""; } }
  function cliConnecter() {
    var me = C; if (!me || me.fin) return; me.essais++;
    cliEtat(me.accueilli ? "Reconnexion à la partie…" : "Connexion à la partie " + me.id.code + "…");
    chargerPeer().then(function () {
      if (C !== me || me.fin) return;
      function ouvrir() {
        if (C !== me || me.fin) return;
        var c = me.conn = me.peer.connect(idPair(me.id.code), { reliable: true, serialization: "json" }), ouvert = false;
        if (me.wdT) clearTimeout(me.wdT);
        me.wdT = setTimeout(function () { if (ouvert || C !== me || me.conn !== c) return; try { c.close(); } catch (e) {} me.conn = null; cliEchec({ type: "webrtc" }); }, me.mq ? 20000 : 10000);
        c.on("open", function () { ouvert = true; clearTimeout(me.wdT); me.vu = Date.now(); c.send({ t: "hello", name: me.id.name, pin: me.id.pin, v: 1 }); });
        c.on("data", function (m) { if (C !== me || me.conn !== c) return; me.vu = Date.now(); cliRecoit(m); });
        c.on("close", function () { if (C !== me || me.conn !== c) return; me.conn = null; if (!me.fin) cliPerdu(); });
        c.on("error", function () {});
      }
      if (me.peer && !me.peer.destroyed) { if (me.peer.disconnected) { try { me.peer.reconnect(); } catch (e) {} me.peer.once ? me.peer.once("open", ouvrir) : setTimeout(ouvrir, 1500); } else ouvrir(); return; }
      var p = me.peer = me.mq ? new MqttPeer(null, me.id.code) : new window.Peer(optsPeer());
      if (me.mq) cliEtat("Connexion par le relais internet…");
      p.on("open", ouvrir);
      p.on("disconnected", function () { if (C === me && !me.fin && !p.destroyed) setTimeout(function () { if (C === me && p.disconnected && !p.destroyed) try { p.reconnect(); } catch (e) {} }, 2000); });
      p.on("error", function (e) { if (C !== me || me.peer !== p) return; if (e.type === "peer-unavailable" || e.type === "webrtc" || e.type === "negotiation-failed") { me.conn = null; cliEchec(e); } else if (e.type === "network" || e.type === "server-error" || e.type === "socket-error" || e.type === "socket-closed" || e.type === "unavailable-id") { try { p.destroy(); } catch (x) {} me.peer = null; cliEchec(e); } else cliEchec(e); });
    }).catch(function (e) { cliEchec({ message: (e && e.message) || "Bibliothèque réseau indisponible." }); });
  }
  /* Échec : avant la première entrée → message et bouton « Réessayer » ; ensuite → nouvel essai automatique (reconnexion à la même place). */
  function cliEchec(e) {
    var me = C; if (!me || me.fin) return; if (me.wdT) clearTimeout(me.wdT);
    var t = texteErreur(e);
    if (!me.mq && !RELAIS_INFO && (e.type !== "peer-unavailable" || me.essais >= 2)) { me.mq = true; me.essais = 0; try { me.peer && me.peer.destroy(); } catch (x) {} me.peer = null; me.conn = null; cliEtat("Connexion directe bloquée : passage par le relais internet…", true); clearTimeout(me.retryT); me.retryT = setTimeout(function () { me.retryT = null; cliConnecter(); }, 300); return; }
    if (me.accueilli) { cliEtat(t + " Nouvel essai dans quelques secondes…", true); cliPerdu(); return; }
    if (me.essais < 3 && e.type === "peer-unavailable") { cliEtat("Partie pas encore trouvée, nouvel essai…", true); clearTimeout(me.retryT); me.retryT = setTimeout(cliConnecter, 3000); return; }
    zone("cAct", '<div class="panel center"><p class="msg err">' + esc(t) + '</p><button id="cRe" class="big" style="padding:9px 26px">Réessayer</button> <button class="ghost" id="cMod">Modifier</button></div>'); C.cle = "";
    cliEtat("Non connecté", true);
    $("#cRe").onclick = function () { me.essais = 0; zone("cAct", '<p class="center mut">Connexion…</p>'); cliConnecter(); };
    $("#cMod").onclick = function () { var cd = me.id.code; cliStop(); cliEcranRejoindre(cd); };
  }
  function cliPerdu() {
    var me = C; if (!me || me.fin || me.retryT) return;
    cliEtat("Connexion perdue : reconnexion…", true);
    me.retryT = setTimeout(function () { me.retryT = null; if (C === me && !me.fin && !(me.conn && me.conn.open)) cliConnecter(); }, Math.min(10000, 2000 + me.essais * 1000));
  }
  function cliRecoit(m) {
    if (!m || typeof m !== "object") return;
    if (m.t === "ping") return;
    if (m.t === "welcome") { C.accueilli = true; C.essais = 0; cliEtat("Connecté ✔ à la partie " + C.id.code); return; }
    if (m.t === "refuse") { var cd = C.id.code; ssSet(CLE_CLI, null); cliStop(); cliEcranRejoindre(cd, m.msg); return; }
    if (m.t === "kick" || m.t === "cancel") {
      var t = m.t === "cancel" ? "L'administrateur a terminé la partie." : m.msg || "Vous avez été retiré de la partie."; ssSet(CLE_CLI, null); cliStop(); setUrl("");
      ecran('<div id="nxScr" class="menu center"><h2>📡 Partie terminée</h2><div class="panel"><p>' + esc(t) + '</p></div><button id="cMenu">Menu</button></div>'); $("#cMenu").onclick = function () { A.menu(); }; return;
    }
    if (m.t === "msg") { C.fb = m; rendreFb(); return; }
    if (m.t === "joker") { C.joker = m; try { A.Aud.play("reveal"); A.vib([40, 30, 80]); } catch (e) {} if (C.son) dire("Votre joker : " + m.word + ". " + pctDit(m.s) + "."); rendreJoueur(); return; }
    if (m.t === "state") { if (m.g) C.off = m.g.now - Date.now(); var avant = C.st; C.st = m; if (avant && m.g && avant.g && (avant.g.turn !== m.g.turn || avant.g.round !== m.g.round)) C.joker = null; rendreJoueur(); }
  }
  function ecranJoueur() {
    ecran('<div id="nxScr" style="max-width:640px;margin:0 auto"><div class="row" style="flex-wrap:nowrap;margin-right:96px"><b class="grow gold" id="cMoi" style="font-size:1.1rem">' + esc(C.id.name) + '</b><span class="pill">⏱ <b class="gold" id="cChrono">–</b></span></div>' +
      '<div id="cNet" class="mut" style="font-size:.75rem;margin:2px 0"></div><div id="cHaut"></div><div id="cRev"></div><div id="cQz"></div><div id="cAct"></div><div id="cFb" class="msg" style="min-height:1.3em;margin:4px 2px"></div><div id="cJk"></div><div id="cInd"></div><div id="cJou"></div>' +
      '<div class="center" style="margin-top:10px"><button class="ghost sm" id="cSon">🔇 Son coupé</button> <button class="ghost sm" id="cQuit">Quitter</button></div></div>');
    $("#cSon").onclick = function () { C.son = !C.son; this.textContent = C.son ? "🔊 Son activé (touchez un indice pour l'entendre)" : "🔇 Son coupé"; if (C.son) { try { A.Aud.init(); } catch (e) {} } else { try { A.Voice.flush(); } catch (e) {} } };
    $("#cQuit").onclick = function () { if (!confirm("Quitter la partie ? Vous pourrez revenir avec le même prénom et le même code.")) return; try { if (C.conn) C.conn.send({ t: "bye" }); } catch (e) {} var cd = C.id.code; ssSet(CLE_CLI, null); setTimeout(function () { cliStop(); setUrl(""); A.menu(); }, 200); void cd; };
    zone("cAct", '<p class="center mut">Connexion…</p>');
  }
  function envoyerAct(t, w) { if (!C || !C.conn || !C.conn.open) { C && (C.fb = { text: "Pas de connexion : nouvel essai en cours…", err: true }); rendreFb(); return false; } C.conn.send({ t: t, w: w }); C.dernier = t; return true; }
  function rendreFb() {
    var e = $("#cFb"); if (!e || !C) return; var m = C.fb || {};
    e.className = "msg" + (m.err ? " err" : ""); e.innerHTML = esc(m.text || "") + (m.sugg && m.sugg.length ? '<div class="row" style="margin-top:4px">' + m.sugg.slice(0, 4).map(function (s) { return '<button class="sm ghost" data-sg="' + esc(s) + '">' + esc(s) + "</button>"; }).join("") + "</div>" : "");
    e.querySelectorAll("[data-sg]").forEach(function (b) { b.onclick = function () { var w = b.getAttribute("data-sg"), i = $("#cIn"); if (i) i.value = w; envoyerAct(m.quoi || C.dernier || "guess", w); }; });
    if (m.err) { try { A.Aud.play("bad"); A.vib(80); } catch (x) {} }
  }
  function champ(ph, bouton, quoi) {
    return '<div class="row" style="flex-wrap:nowrap;margin-top:6px"><input type="text" id="cIn" placeholder="' + esc(ph) + '" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="60">' + (SR ? '<button class="ghost" id="cMic" style="min-width:52px" aria-label="Dicter">🎤</button>' : "") + '<button id="cEnv" data-q="' + quoi + '">' + bouton + "</button></div>";
  }
  function brancherChamp() {
    var i = $("#cIn"), b = $("#cEnv"); if (!i || !b) return;
    function go() { var w = i.value.trim(); if (!w) return; if (envoyerAct(b.dataset.q, w)) { i.value = ""; } }
    b.onclick = go; i.onkeydown = function (e) { if (e.key === "Enter") go(); };
    var mc = $("#cMic"); if (mc) mc.onclick = function () { dicter(i, mc); };
  }
  function dicter(inp, btn) {
    if (!SR) return; var r; try { r = new SR(); } catch (e) { return; }
    r.lang = "fr-FR"; r.interimResults = false; r.maxAlternatives = 1; btn.textContent = "🎙…"; btn.classList.add("rec");
    r.onresult = function (e) { var t = ((e.results[0] && e.results[0][0] && e.results[0][0].transcript) || "").toLowerCase().replace(/^(le|la|les|un|une|des|du|de|euh|c'est|mon mot c'est)\s+/, "").replace(/^l['’]/, "").replace(/[.!?,]+$/, "").trim(); inp.value = t; if (t) { C.fb = { text: "J'ai entendu « " + t + " ». Touchez le bouton pour envoyer." }; rendreFb(); } };
    r.onend = function () { btn.textContent = "🎤"; btn.classList.remove("rec"); };
    r.onerror = function (e) { btn.textContent = "🎤"; btn.classList.remove("rec"); C.fb = { text: e && e.error === "not-allowed" ? "Autorisez le micro dans le navigateur." : "Je n'ai rien entendu. Réessayez ou tapez le mot.", err: true }; rendreFb(); };
    try { r.start(); } catch (e) { btn.textContent = "🎤"; }
  }
  function cliChrono() {
    var e = document.getElementById("cChrono"); if (!e || !C || !C.st || !C.st.g) { if (e) e.textContent = "–"; return; }
    var v = C.st.g, dl = (v.state === "hints" || v.state === "guess") && v.deadline && !C.st.pause ? v.deadline - (Date.now() + C.off) : null;
    e.textContent = dl == null ? "–" : mmss(dl); e.style.color = dl != null && dl < 20000 ? "#ff5b5b" : "";
  }
  function rendreJoueur() {
    var s = C.st; if (!s) return; var me = s.me, v = s.g, pr = s.priv || {}, pid = me.pid;
    if (s.stage === "lobby" || !v) {
      zone("cHaut", '<div class="panel center"><div class="mut">Partie</div><div class="big" style="font-size:2rem;letter-spacing:.3em">' + esc(s.code) + '</div><p style="margin:6px 0 0">' + (me.ok ? "Vous êtes inscrit ✔ — en attente du lancement par l'administrateur." : "Demande envoyée : en attente d'acceptation par l'administrateur…") + "</p></div>");
      zone("cJou", '<div class="panel" style="margin-top:8px"><h3 style="margin:0 0 4px">Joueurs</h3>' + s.roster.map(function (r) { return '<div>' + (r.on ? "🟢" : "⚪") + " " + esc(r.n) + (r.ok ? "" : ' <span class="mut">(en attente)</span>') + "</div>"; }).join("") + (s.opts.ai ? '<div class="mut">+ ' + s.opts.ai + " adversaire(s) IA</div>" : "") + "</div>");
      zone("cAct", ""); zone("cRev", ""); zone("cQz", ""); zone("cInd", ""); zone("cJk", ""); C.cle = ""; return;
    }
    var moi = v.players[pid], g = v.players[v.giverId], giver = v.giverId === pid;
    $("#cMoi").textContent = me.name + " · " + moi.score + " pt" + (moi.score > 1 ? "s" : "");
    zone("cHaut", '<div class="row" style="gap:5px;margin:2px 0"><span class="pill">Manche <b class="gold">' + v.round + "/" + v.rounds + '</b></span><span class="pill">Tour <b class="gold">' + Math.min(v.turn + 1, v.turns || 1) + "/" + (v.turns || "–") + '</b></span><span class="pill">Phase <b class="gold">' + v.phase + "/" + v.maxPhases + "</b></span></div>");
    zone("cRev", s.reveal ? htmlRevelation(s.reveal, v, pid) : "");
    /* quiz entre les manches */
    var q = s.quiz;
    zone("cQz", q ? '<div class="panel" style="margin:6px 0"><h3 style="margin:0 0 4px">❓ Quiz</h3><p style="margin:4px 0">' + esc(q.q) + '</p><div style="display:grid;gap:6px">' + q.o.map(function (x, i) { var cl = q.done ? (i === q.good ? "" : "ghost") : q.mine === i ? "" : "ghost"; return '<button class="' + cl + '" data-qz="' + i + '"' + (q.mine != null || q.done ? " disabled" : "") + ">" + (q.done && i === q.good ? "✔ " : q.done && q.mine === i ? "✘ " : "") + esc(x) + "</button>"; }).join("") + "</div>" + (q.done ? '<p class="mut" style="margin:6px 0 0">' + (q.mine === q.good ? "Bonne réponse ! " : "") + esc(q.x || "") + "</p>" : q.mine != null ? '<p class="mut" style="margin:6px 0 0">Réponse envoyée ✔</p>' : "") + "</div>" : "");
    document.querySelectorAll("[data-qz]").forEach(function (b) { b.onclick = function () { if (C.conn && C.conn.open) C.conn.send({ t: "quiz", id: q.id, i: +b.dataset.qz }); }; });
    /* zone d'action : redessinée seulement quand l'action change (la saisie en cours est conservée) */
    var cle = "", html = "";
    if (s.stage === "end") { cle = "fin"; html = htmlClassement(v) + '<div class="center" style="margin-top:8px"><button id="cFin">Menu</button></div>'; }
    else if (v.state === "choose") {
      if (pr.env) { cle = "env:" + v.round + ":" + pr.env.join(","); html = '<div class="panel"><h3 style="margin:0 0 4px">Choisissez votre mot secret</h3><p class="mut" style="margin:0 0 6px;font-size:.85rem">Votre enveloppe (personne d\'autre ne la voit) :</p><div class="env">' + pr.env.map(function (w) { return '<button class="ghost" data-mot="' + esc(w) + '" style="padding:14px 4px;font-weight:700">' + esc(w) + "</button>"; }).join("") + "</div>" + (pr.reroll ? '<div class="center" style="margin-top:6px"><button class="ghost sm" id="cRer">🔄 Changer d\'enveloppe (1 fois)</button></div>' : "") + '<p class="mut" style="margin:8px 0 0;font-size:.8rem">Ou votre propre mot :</p>' + champ("Mon mot secret…", "Choisir", "choose") + "</div>"; }
      else { cle = "choisi:" + v.round; html = '<div class="panel center">Mot choisi ✔' + (pr.chosen ? ' : <span class="secret">' + esc(pr.chosen) + "</span>" : "") + '<p class="mut" style="margin:6px 0 0">En attente des autres joueurs…</p></div>'; }
    } else if (v.state === "hints") {
      if (giver) { cle = "donne:" + v.round + ":" + v.turn; html = '<div class="panel"><div class="center">Votre mot secret : <span class="secret">' + esc(pr.secret || "?") + '</span></div><p style="margin:6px 0 0">À vous de donner des indices ! Le moteur mesure leur proximité ; à 95 % la phase se termine.</p>' + champ("Votre indice…", "Envoyer", "hint") + "</div>"; }
      else { cle = "attInd:" + v.giverId + ":" + v.phase; html = '<div class="panel center"><b>' + esc(g.name) + "</b> donne les indices (phase " + v.phase + "). Regardez-les arriver ci-dessous.</div>"; }
    } else if (v.state === "guess") {
      if (giver) { cle = "attRep:" + v.turn + ":" + v.phase; html = '<div class="panel center">Les autres cherchent votre mot <span class="secret">' + esc(pr.secret || "") + "</span>.<br><span class=\"mut\">Patience…</span></div>"; }
      else if (!moi.locked) { cle = "rep:" + v.round + ":" + v.turn + ":" + v.phase; html = '<div class="panel"><b>Quel est le mot de ' + esc(g.name) + " ?</b><p class=\"mut\" style=\"margin:2px 0;font-size:.85rem\">Votre réponse reste secrète jusqu'à la révélation. Une seule réponse par phase.</p>" + champ("Votre réponse…", "Valider", "guess") + "</div>"; }
      else { cle = "repOk:" + v.turn + ":" + v.phase + ":" + (pr.guess || ""); html = '<div class="panel center">Réponse enregistrée ✔' + (pr.guess ? " : « " + esc(pr.guess) + " »" : "") + '<br><span class="mut">En attente de la révélation…</span></div>'; }
    } else if (v.state === "roundEnd") { cle = "finM:" + v.round; html = '<div class="panel center">Fin de la manche ' + v.round + ". La suite arrive…</div>"; }
    else { cle = "att:" + v.state; html = '<div class="panel center mut">Un instant…</div>'; }
    if (cle !== C.cle) { C.cle = cle; zone("cAct", html); if (C.fb && !C.fb.err) { C.fb = null; rendreFb(); } brancherChamp();
      document.querySelectorAll("[data-mot]").forEach(function (b) { b.onclick = function () { envoyerAct("choose", b.getAttribute("data-mot")); }; });
      var rr = $("#cRer"); if (rr) rr.onclick = function () { if (C.conn && C.conn.open) C.conn.send({ t: "reroll" }); };
      var cf = $("#cFin"); if (cf) cf.onclick = function () { ssSet(CLE_CLI, null); cliStop(); setUrl(""); A.menu(); };
    }
    /* joker (pendant les réponses) */
    var jk = C.joker || pr.joker;
    zone("cJk", jk && v.state === "guess" && !giver ? '<div class="panel center" style="margin:4px 0">🃏 Votre joker : <b class="gold">' + esc(jk.word) + "</b> (" + pct(jk.s) + ")</div>" : pr.canJoker ? '<div class="center" style="margin:4px 0"><button class="jkbtn sm" id="cJoker">🃏 Joker : un indice secret très proche (−2 points)</button></div>' : "");
    var jb = $("#cJoker"); if (jb) jb.onclick = function () { if (confirm("Acheter un joker pour 2 points ?")) { if (C.conn && C.conn.open) C.conn.send({ t: "joker" }); } };
    /* indices : phase en cours en premier ; toucher un indice le fait lire (si le son est activé) */
    var ind = "";
    for (var ph = v.phase; ph >= 1; ph--) { var L = v.hints.filter(function (x) { return x.phase === ph; }); if (!L.length && ph !== v.phase) continue;
      ind += '<div class="col' + (ph === v.phase ? " cur" : "") + '" style="margin-top:6px"><h3>Indices — phase ' + ph + (ph === v.phase ? " (en cours)" : "") + "</h3>" + (L.length ? L.map(function (x) { return '<div class="hint' + (x.s >= 95 ? " hit" : x.s >= 85 ? " hot" : "") + (x.auto ? " auto" : "") + '" data-lire="' + esc(x.w) + "|" + x.s + '" style="cursor:pointer;animation:none"><div class="w"><span>' + esc(x.w) + '</span><em>' + pct(x.s) + '</em></div><div class="g"><i style="width:' + Math.max(2, Math.min(100, x.s)) + '%;animation:none"></i></div></div>'; }).join("") : '<p class="mut" style="margin:2px">Aucun indice pour l\'instant.</p>') + "</div>"; }
    zone("cInd", ind);
    document.querySelectorAll("#cInd [data-lire]").forEach(function (e) { e.onclick = function () { if (!C.son) { C.fb = { text: "Activez le son (bouton en bas) pour entendre les indices." }; rendreFb(); return; } var a = e.getAttribute("data-lire").split("|"); dire(maj(a[0]) + ". " + pctDit(+a[1]) + "."); }; });
    var on = {}; s.roster.forEach(function (r) { if (r.pid != null) on[r.pid] = r.on; });
    zone("cJou", '<div class="panel" style="margin-top:8px;padding:8px"><div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(110px,1fr));gap:4px">' + v.ranking.map(function (r) { var p = v.players[r.id]; return '<div style="font-size:.85rem' + (r.id === pid ? ";color:var(--gold2);font-weight:700" : "") + '">' + r.rank + ". " + (p.human ? "" : "🤖 ") + esc(r.name) + " — " + r.score + (r.id === v.giverId && (v.state === "hints" || v.state === "guess") ? " 🎙" : v.state === "guess" && p.locked ? " ✔" : "") + (p.human && on[r.id] === false ? " ⚠" : "") + "</div>"; }).join("") + "</div></div>");
  }

  /* ---------- démarrage ---------- */
  function cliDepuisLien(code) {
    var id = ssGet(CLE_CLI);
    if (id && id.code === code && id.name && id.pin) { cliDemarrer(id); return; } /* rechargement de la page : même place, automatiquement */
    cliEcranRejoindre(code);
  }
  window.NXNet = {
    menu: function () { A = A || window.NXAPI; menu(); },
    /* Appelé par app.js au chargement : true si un lien réseau a ouvert directement son écran. */
    boot: function () {
      A = window.NXAPI; if (!A) return false;
      var q = /[?&]rejoindre=([A-Za-z]{4})/.exec(location.search), h = /[?&]hote=([A-Za-z]{4})/.exec(location.search);
      if (q) { cliDepuisLien(propreCode(q[1])); return true; }
      if (h) { var st = lsGet(CLE_HOTE, null); if (st && st.code === propreCode(h[1])) { hoteReprendre(st); return true; } setUrl(""); }
      return false;
    },
    /* tests / diagnostic */
    _etat: function () { return { hote: H ? { code: H.code, stage: H.stage, seats: H.seats.map(function (s) { return { sid: s.sid, name: s.name, ok: s.ok, pid: s.pid, on: estLa(s.sid) }; }), state: G ? G.view().state : null, pause: H.pause } : null, joueur: C ? { id: C.id, accueilli: C.accueilli, st: C.st } : null }; },
    _tick: function () { tick(); }
  };
})();
