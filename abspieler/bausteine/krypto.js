// Baustein „krypto“ – Verschlüsselung für Berichte und Zeitreisen (Karte #136, Etappe 2; Mario, 08.12.2026: „#136 Etappe 2 ja bauen“).
// Quelle: Repo imagicosmos/bausteine, krypto/krypto.js. In den Apps eine Kopie: NICHT VON HAND ÄNDERN.
//
// Übernommen aus imagichron/abspieler/krypto.js. DAS VERFAHREN NICHT ÄNDERN, sonst sind alte Zeitreisen und Berichte unlesbar:
// - Ein zufälliger DATENSCHLÜSSEL (AES-256-GCM, 32 Byte) verschlüsselt Inhalt, Fotos, Videos und Aufnahmen.
// - "Slots": Der Datenschlüssel liegt je Passwort einmal verschlüsselt im Paket, zusammen mit der Rolle
//   (master = Verwalter, guest = Gäste). Schlüssel aus dem Passwort: PBKDF2-SHA-256, 250 000 Runden.
// - Datei = 12 Byte IV + verschlüsselte Daten (inkl. 16 Byte Prüfwert).
// - Paket v2: { v: 2, iter, iv, data, slots: [{ salt, iv, data }] } (alles Base64), Slots in zufälliger Reihenfolge.
// - Passwörter: Leerzeichen und Groß-/Kleinschreibung egal (werden in Großbuchstaben ohne Leerzeichen verwendet).
//
// Neu im Baustein: Laden ohne Server (Bericht per Doppelklick als file:// geöffnet, dort geht kein fetch).
// Jede verschlüsselte Datei wird zusätzlich als kleine .js-Datei geschrieben (skriptDatei), die beim Laden per <script>
// ImagicosmosKrypto.ablegen(name, base64) aufruft; skriptLaden holt sie und liefert die Bytes.
//
// Nur WebCrypto, kein fremder Code. Im Browser window.ImagicosmosKrypto, unter Node.js per require.
// Nichts hier speichert oder verschickt Schlüssel oder Passwörter.
(function (wurzel) {
  "use strict";
  var VERSION = "1.0.0";
  var ITERATIONEN = 250000;
  var IV_LAENGE = 12;

  // WebCrypto: im Browser crypto, unter Node globalThis.crypto oder require("crypto").webcrypto
  var kr = wurzel.crypto && wurzel.crypto.subtle ? wurzel.crypto : null;
  if (!kr && typeof require === "function") { try { kr = require("crypto").webcrypto; } catch (e) { kr = null; } }
  var subtle = kr && kr.subtle;

  function pruefen() {
    if (!subtle) throw new Error("WebCrypto fehlt (nur über https, localhost oder als Datei verfügbar)");
  }

  /* ---------- Hilfen ---------- */
  function zufall(n) { var a = new Uint8Array(n); kr.getRandomValues(a); return a; }
  function zuText(bytes) { return new TextDecoder().decode(bytes); }
  function vonText(s) { return new TextEncoder().encode(s); }
  var btoa_ = wurzel.btoa ? function (s) { return wurzel.btoa(s); } : function (s) { return Buffer.from(s, "binary").toString("base64"); };
  var atob_ = wurzel.atob ? function (s) { return wurzel.atob(s); } : function (s) { return Buffer.from(s, "base64").toString("binary"); };

  // Base64 in Stücken, damit auch große Inhalte (mehrere MB) nicht den Speicher sprengen
  function zuB64(bytes) {
    var teile = [], STUECK = 0x8000;
    for (var i = 0; i < bytes.length; i += STUECK) {
      teile.push(String.fromCharCode.apply(null, bytes.subarray(i, i + STUECK)));
    }
    return btoa_(teile.join(""));
  }
  function vonB64(s) {
    var b = atob_(s), a = new Uint8Array(b.length);
    for (var i = 0; i < b.length; i++) a[i] = b.charCodeAt(i);
    return a;
  }
  function alsBytes(x) { return x instanceof Uint8Array ? x : new Uint8Array(x); }

  function passwortNormalisieren(pw) { return String(pw == null ? "" : pw).replace(/\s+/g, "").toUpperCase(); }

  // Zufällige Reihenfolge (Fisher-Yates mit Zufall aus WebCrypto): die Reihenfolge der Slots verrät die Rolle nicht
  function mischen(liste) {
    var a = liste.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = new Uint32Array(zufall(4).buffer)[0] % (i + 1), t = a[i];
      a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  /* ---------- Schlüssel ---------- */
  // Datenschlüssel als 32 rohe Bytes (zum Sichern und für die Slots). Zum Rechnen wird er importiert.
  function neuerDatenschluessel() { pruefen(); return zufall(32); }

  function aesSchluessel(schluessel) {
    // nimmt rohe Bytes oder einen fertigen CryptoKey
    if (schluessel instanceof Uint8Array) {
      if (schluessel.length !== 32) return Promise.reject(new Error("Datenschlüssel muss 32 Byte lang sein"));
      return subtle.importKey("raw", schluessel, "AES-GCM", false, ["encrypt", "decrypt"]);
    }
    return Promise.resolve(schluessel);
  }

  function passwortSchluessel(passwort, salt, iter) {
    return subtle.importKey("raw", vonText(passwortNormalisieren(passwort)), "PBKDF2", false, ["deriveKey"]).then(function (km) {
      return subtle.deriveKey({ name: "PBKDF2", salt: salt, iterations: iter, hash: "SHA-256" },
        km, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
    });
  }

  /* ---------- Dateien und Daten: 12 Byte IV + Geheimtext ---------- */
  function verschluesseln(schluessel, daten) {
    pruefen();
    var iv = zufall(IV_LAENGE);
    return aesSchluessel(schluessel).then(function (k) {
      return subtle.encrypt({ name: "AES-GCM", iv: iv }, k, alsBytes(daten));
    }).then(function (geheim) {
      var g = new Uint8Array(geheim), aus = new Uint8Array(IV_LAENGE + g.length);
      aus.set(iv, 0); aus.set(g, IV_LAENGE);
      return aus;
    });
  }

  function entschluesseln(schluessel, datei) {
    pruefen();
    var d = alsBytes(datei);
    if (d.length < IV_LAENGE + 16) return Promise.reject(new Error("Datei zu kurz"));
    return aesSchluessel(schluessel).then(function (k) {
      return subtle.decrypt({ name: "AES-GCM", iv: d.subarray(0, IV_LAENGE) }, k, d.subarray(IV_LAENGE));
    }).then(function (klar) { return new Uint8Array(klar); });
  }

  /* ---------- Slots ---------- */
  function slotErstellen(passwort, rohSchluessel, rolle, iter) {
    var salt = zufall(16), iv = zufall(IV_LAENGE);
    var inhalt = vonText(JSON.stringify({ k: zuB64(rohSchluessel), role: rolle }));
    return passwortSchluessel(passwort, salt, iter).then(function (k) {
      return subtle.encrypt({ name: "AES-GCM", iv: iv }, k, inhalt);
    }).then(function (geheim) {
      return { salt: zuB64(salt), iv: zuB64(iv), data: zuB64(new Uint8Array(geheim)) };
    });
  }

  // Ergebnis: { schluessel: Uint8Array(32), rolle } oder null, wenn das Passwort nicht passt
  function slotOeffnen(passwort, slot, iter) {
    return passwortSchluessel(passwort, vonB64(slot.salt), iter).then(function (k) {
      return subtle.decrypt({ name: "AES-GCM", iv: vonB64(slot.iv) }, k, vonB64(slot.data));
    }).then(function (klar) {
      var s = JSON.parse(zuText(new Uint8Array(klar)));
      return { schluessel: vonB64(s.k), rolle: s.role };
    }).catch(function () { return null; });
  }

  /* ---------- Paket (z. B. content.enc.json) ---------- */
  // inhalt: beliebiges JSON-Objekt. zugaenge: [{ passwort, rolle: "master" | "guest" }]
  function paketErstellen(inhalt, rohSchluessel, zugaenge, optionen) {
    pruefen();
    var iter = (optionen && optionen.iterationen) || ITERATIONEN;
    var liste = (zugaenge || []).filter(function (z) { return passwortNormalisieren(z.passwort); });
    if (!liste.length) return Promise.reject(new Error("Mindestens ein Passwort nötig"));
    var iv = zufall(IV_LAENGE);
    return aesSchluessel(rohSchluessel).then(function (k) {
      return subtle.encrypt({ name: "AES-GCM", iv: iv }, k, vonText(JSON.stringify(inhalt)));
    }).then(function (geheim) {
      return Promise.all(liste.map(function (z) { return slotErstellen(z.passwort, rohSchluessel, z.rolle, iter); }))
        .then(function (slots) {
          return { v: 2, iter: iter, iv: zuB64(iv), data: zuB64(new Uint8Array(geheim)), slots: mischen(slots) };
        });
    });
  }

  // Ergebnis: { rolle, schluessel (CryptoKey zum Entschlüsseln der Dateien), roh (Uint8Array), inhalt }
  // Fehler "pw", wenn kein Slot zum Passwort passt.
  function paketOeffnen(paket, passwort) {
    pruefen();
    return Promise.all((paket.slots || []).map(function (s) { return slotOeffnen(passwort, s, paket.iter); })).then(function (res) {
      var treffer = res.filter(Boolean)[0];
      if (!treffer) throw new Error("pw");
      return aesSchluessel(treffer.schluessel).then(function (k) {
        return subtle.decrypt({ name: "AES-GCM", iv: vonB64(paket.iv) }, k, vonB64(paket.data)).then(function (klar) {
          return { rolle: treffer.rolle, schluessel: k, roh: treffer.schluessel, inhalt: JSON.parse(zuText(new Uint8Array(klar))) };
        });
      });
    });
  }

  /* ---------- Datenschlüssel sichern (bleibt über mehrere Veröffentlichungen gleich) ---------- */
  // Liegt neben der Zeitreise bzw. dem Bericht. Enthält den Datenschlüssel NUR mit dem Verwalter-Passwort verschlüsselt.
  // Das Format heißt aus Gründen der Verträglichkeit weiter "imagichron-schluessel".
  function schluesselSichern(rohSchluessel, verwalterPasswort, optionen) {
    pruefen();
    var iter = (optionen && optionen.iterationen) || ITERATIONEN;
    if (!passwortNormalisieren(verwalterPasswort)) return Promise.reject(new Error("Verwalter-Passwort fehlt"));
    return slotErstellen(verwalterPasswort, rohSchluessel, "master", iter).then(function (slot) {
      return { format: "imagichron-schluessel", version: 1, iter: iter, slot: slot };
    });
  }

  // Ergebnis: Uint8Array(32). Fehler "pw" bei falschem Passwort.
  function schluesselLaden(gesichert, verwalterPasswort) {
    pruefen();
    if (!gesichert || (gesichert.format !== "imagichron-schluessel" && gesichert.format !== "imagiter-schluessel")) return Promise.reject(new Error("Keine Schlüsseldatei"));
    return slotOeffnen(verwalterPasswort, gesichert.slot, gesichert.iter).then(function (s) {
      if (!s) throw new Error("pw");
      return s.schluessel;
    });
  }

  /* ---------- Laden ohne Server: Daten als .js-Datei ---------- */
  // Namen: nur Buchstaben a–z, A–Z, Ziffern und . _ - /, am Anfang Buchstabe oder Ziffer, höchstens 200 Zeichen, kein „..“ und kein „//“.
  // So kann ein Name nie aus der Zeichenkette in der .js-Datei ausbrechen oder auf einen anderen Ordner zeigen.
  function nameOk(name) {
    return typeof name === "string" && /^[A-Za-z0-9][A-Za-z0-9._\/-]{0,199}$/.test(name) && name.indexOf("..") < 0 && name.indexOf("//") < 0;
  }
  // Base64: nur A–Z, a–z, 0–9, + und /, am Ende höchstens zwei =, Länge durch 4 teilbar
  function base64Ok(s) { return typeof s === "string" && s.length % 4 === 0 && /^[A-Za-z0-9+\/]*={0,2}$/.test(s); }
  // Pfad für skriptLaden: nur relative Pfade aus den Zeichen der Namen, Endung .js. Damit kein Schema (data:, javascript:,
  // https:), kein Laufwerk (C:), kein „..“, kein führender „/“, kein „//“ und kein „\“ in script.src landen kann.
  function pfadOk(pfad) { return nameOk(pfad) && /\.js$/.test(pfad); }
  function nameFehler(name) { return new Error("Ungültiger Name für verschlüsselte Daten: " + JSON.stringify(String(name)).slice(0, 60)); }

  // Text einer .js-Datei. bytes: was als Bytes zurückkommen soll, gedacht ist das Ergebnis von verschluesseln()
  // (12 Byte IV + Geheimtext, also schon verschlüsselt; der Baustein verschlüsselt hier NICHT noch einmal).
  // Ein Paket (JSON) geht so: skriptDatei("paket", new TextEncoder().encode(JSON.stringify(paket))).
  function skriptDatei(name, bytes) {
    if (!nameOk(name)) throw nameFehler(name);
    // nur ASCII in der Datei: ein Browser liest .js von der Festplatte sonst evtl. mit falscher Zeichentabelle
    return "/* Verschluesselte Daten (Baustein krypto " + VERSION + "), ohne Passwort nicht lesbar. */\n" +
      "ImagicosmosKrypto.ablegen(" + JSON.stringify(name) + ", \"" + zuB64(alsBytes(bytes)) + "\");\n";
  }

  var abgelegt = {};      // name → base64 (aus geladenen .js-Dateien)
  var laeuft = {};        // pfad → Promise, solange eine .js-Datei lädt

  // wird von der .js-Datei aufgerufen
  // Ein Name gilt einmal: derselbe Wert noch einmal ist in Ordnung, ein anderer Wert ist ein Fehler (nichts wird überschrieben).
  function ablegen(name, base64) {
    if (!nameOk(name)) throw nameFehler(name);
    if (!base64Ok(base64)) throw new Error("Ungültige Daten für " + name + " (kein Base64)");
    if (Object.prototype.hasOwnProperty.call(abgelegt, name)) {
      if (abgelegt[name] === base64) return;
      throw new Error("Unter „" + name + "“ sind schon andere Daten abgelegt");
    }
    abgelegt[name] = base64;
  }

  // Lädt die .js-Datei pfad per <script> (geht auch bei file://) und liefert die Bytes, die sie unter name ablegt.
  // Schon Geladenes wird nicht noch einmal geladen. Fehler: Datei fehlt oder enthält name nicht.
  function skriptLaden(pfad, name) {
    if (!nameOk(name)) return Promise.reject(nameFehler(name));
    if (typeof pfad !== "string" || !pfad) return Promise.reject(new Error("Pfad fehlt"));
    if (!pfadOk(pfad)) return Promise.reject(new Error("Ungültiger Pfad (nur relative Pfade wie medien/foto1.js): " + JSON.stringify(pfad).slice(0, 60)));
    if (Object.prototype.hasOwnProperty.call(abgelegt, name)) return Promise.resolve(vonB64(abgelegt[name]));
    var dok = wurzel.document;
    if (!dok) return Promise.reject(new Error("skriptLaden geht nur im Browser"));
    if (!laeuft[pfad]) {
      laeuft[pfad] = new Promise(function (ok, fehler) {
        var s = dok.createElement("script");
        s.async = true;
        s.onload = function () { s.remove(); delete laeuft[pfad]; ok(); };
        s.onerror = function () { s.remove(); delete laeuft[pfad]; fehler(new Error("Datei fehlt oder ist nicht lesbar: " + pfad)); };
        s.src = pfad;
        (dok.head || dok.documentElement).appendChild(s);
      });
    }
    return laeuft[pfad].then(function () {
      if (!Object.prototype.hasOwnProperty.call(abgelegt, name)) throw new Error("In " + pfad + " stehen keine Daten „" + name + "“");
      return vonB64(abgelegt[name]);
    });
  }

  // Abgelegte Daten wieder freigeben (ohne name: alle)
  function vergessen(name) {
    if (name == null) abgelegt = {};
    else delete abgelegt[name];
  }

  var api = {
    VERSION: VERSION,
    ITERATIONEN: ITERATIONEN,
    passwortNormalisieren: passwortNormalisieren,
    neuerDatenschluessel: neuerDatenschluessel,
    verschluesseln: verschluesseln,
    entschluesseln: entschluesseln,
    paketErstellen: paketErstellen,
    paketOeffnen: paketOeffnen,
    schluesselSichern: schluesselSichern,
    schluesselLaden: schluesselLaden,
    zuB64: zuB64,
    vonB64: vonB64,
    nameOk: nameOk,
    base64Ok: base64Ok,
    pfadOk: pfadOk,
    skriptDatei: skriptDatei,
    ablegen: ablegen,
    skriptLaden: skriptLaden,
    vergessen: vergessen
  };
  if (typeof module === "object" && module.exports) module.exports = api;
  // Gibt es schon ImagicosmosKrypto (z. B. weil krypto-fenster.js früher geladen wurde), Teile übernehmen
  var alt = wurzel.ImagicosmosKrypto;
  if (alt && typeof alt === "object") for (var k in alt) if (!(k in api)) api[k] = alt[k];
  wurzel.ImagicosmosKrypto = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
