// Imagicruise – Reisepaket und fertiger Reisebericht als Dateiliste (Browser und Node).
//
// Reisepaket (Abgleich PC ↔ Handy): eine ZIP-Datei mit reise.json und den Fotos unter medien/.
// Reisebericht (Veröffentlichen): die Dateien des Abspielers, reise.js mit den Daten und die Fotos unter medien/.
// Mit Passwort (seit Karte #136 Etappe 2): reise.js enthält Daten und Kartenausschnitt nur verschlüsselt
// (window.IMAGICRUISE_REISE_GESCHUETZT, Paket des Bausteins krypto), jedes Foto und Video liegt verschlüsselt als
// medien/<datei>.js (lädt auch per Doppelklick auf index.html, ohne Server), Titel und Beschreibung der Seite sind neutral.
// Beides entsteht im Browser. Der PC schreibt den Reisebericht zusätzlich als Ordner (siehe speicher.js).
(function (wurzel) {
  "use strict";
  var M = wurzel.ImagicruiseModell || (typeof require !== "undefined" ? require("./modell.js") : null);
  var Z = wurzel.ImagicruiseZip || (typeof require !== "undefined" ? require("./zip.js") : null);
  var K = wurzel.ImagicruiseKarte || (typeof require !== "undefined" ? require("../abspieler/karte.js") : null);
  // Verschlüsselung (Baustein krypto, Karte #136 Etappe 2): nur für Reiseberichte mit Passwort
  function krypto() { return wurzel.ImagicosmosKrypto || (typeof require !== "undefined" ? require("./bausteine/krypto.js") : null); }
  function seeweg() { return wurzel.ImagicruiseSeeweg || (typeof require !== "undefined" ? require("../abspieler/seeweg.js") : null); }
  function weltDaten() { return wurzel.IMAGICRUISE_WELT || (typeof require !== "undefined" ? require("../abspieler/weltkarte.js") : null); }

  // Gegend der Reise für die Kartendaten im Reisebericht: alle Stationen mit reichlich Rand (mindestens 3 Grad),
  // damit man dort auch etwas herauszoomen kann. Ohne Stationen ein winziger Ausschnitt (der Bericht zeigt dann keine Karte).
  function gegend(reise) {
    var st = M.stationen(reise);
    if (!st.length) return { west: 0, sued: 0, ost: 0.01, nord: 0.01 };
    var w = 180, o = -180, s = 90, n = -90;
    st.forEach(function (p) { w = Math.min(w, p.lon); o = Math.max(o, p.lon); s = Math.min(s, p.lat); n = Math.max(n, p.lat); });
    var rx = Math.max(3, (o - w) * 0.6), ry = Math.max(3, (n - s) * 0.6);
    return { west: Math.max(-180, w - rx), ost: Math.min(180, o + rx), sued: Math.max(-85, s - ry), nord: Math.min(85, n + ry) };
  }

  // Genaue Küsten (OpenStreetMap, Karte #189 Etappe 2) im selben Kasten, in dem auch der Seeweg damit rechnet
  // (karte.js: feinGegend, Stationen mit 1 Grad Rand) → Promise<Ausschnitt oder null>. Ohne Daten (alte Fassung): null.
  function kuestenFuer(reise) {
    if (!K || !K.kuestenAusschnitt) return Promise.resolve(null);
    return K.kuestenAusschnitt(K.feinGegend(M.stationen(M.ohneGeplante(reise)))).catch(function () { return null; });
  }

  // Orte (GeoNames, Karte #198) im selben Kasten, nur bis zur gewählten Größe (dazu die Orte um die Stationen); „keine“: null
  function orteFuer(reise) {
    if (!K || !K.orteAusschnitt) return Promise.resolve(null);
    var st = M.stationen(M.ohneGeplante(reise));
    return K.orteAusschnitt(K.feinGegend(st), M.kartenorte(reise), st).catch(function () { return null; });
  }

  // Flussnetz (OpenStreetMap, Karte #189 Etappe 4) in der Gegend der Reise (wie die Kartendaten) → Ausschnitt oder null
  function flussnetzFuer(reise) {
    var S = seeweg();
    if (!S || !S.netzAusschnitt) return null;
    try { return S.netzAusschnitt(S.netzVon(null, null), gegend(reise)); } catch (e) { return null; }
  }

  // Große Straßen und Bahnlinien (OpenStreetMap, Karte #197) in der Gegend der Reise → { strassennetz, bahnnetz } (fehlt eins: weg)
  function landnetzeFuer(reise) {
    var S = seeweg(), aus = {};
    if (!S || !S.landNetzVon) return aus;
    Object.keys(S.LANDNETZE).forEach(function (art) {
      try { var n = S.netzAusschnitt(S.landNetzVon(art, null, null), gegend(reise)); if (n) aus[S.LANDNETZE[art].feld] = n; } catch (e) { /* ohne Netz: gerade Linien */ }
    });
    return aus;
  }

  // Dateien des Abspielers, die in jeden Reisebericht gehören (Pfade unter abspieler/)
  var ABSPIELER = ["index.html", "style.css", "app.js", "arten.js", "seeweg.js", "karte.js", "weltkarte.js", "modus.js", "favicon.svg", "bausteine/krypto.js", "bausteine/krypto-fenster.js", "bausteine/krypto-fenster.css",
    "schriften/josefin-sans-latin-700-normal.woff2", "schriften/OFL-josefin-sans.txt"];

  var kodierer = new TextEncoder(), dekodierer = new TextDecoder("utf-8");
  function bytes(x) {
    if (x instanceof Uint8Array) return Promise.resolve(x);
    if (x && typeof x.arrayBuffer === "function") return x.arrayBuffer().then(function (b) { return new Uint8Array(b); });
    return Promise.resolve(kodierer.encode(String(x)));
  }
  function esc(s) { return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }

  // "Westliches Mittelmeer 2026" → "westliches-mittelmeer-2026"
  function dateiname(reise) {
    var s = String(reise.titel || "reise").toLowerCase()
      .replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss")
      .normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 50);
    return s || "reise";
  }

  // der Reihe nach holen (nicht alle Fotos gleichzeitig im Speicher anfordern)
  function nacheinander(liste, tun) {
    var aus = [];
    return liste.reduce(function (p, x, i) { return p.then(function () { return tun(x, i); }).then(function (r) { aus.push(r); }); }, Promise.resolve())
      .then(function () { return aus; });
  }

  // ---- Reisepaket ----
  // holeMedium(datei) → Promise<Blob|Uint8Array|null>; fortschritt(erledigt, gesamt)
  // Blobs bleiben Blobs (Karte #192): Es liegt immer nur ein Stück eines Fotos oder Videos im Arbeitsspeicher, nicht die ganze Reise.
  // kopieren: true holt jeden Inhalt einmal ganz und legt ihn als eigenen Blob ab (Ausweg, falls der Browser die Blobs aus seinem Speicher nicht in die Datei übernimmt)
  function paketBauen(reise, holeMedium, fortschritt, kopieren) {
    var medien = M.mediendateien(reise, true), eintraege = [{ name: "reise.json", daten: kodierer.encode(JSON.stringify(reise, null, 1)) }];
    return nacheinander(medien, function (datei, i) {
      return Promise.resolve(holeMedium(datei)).then(function (m) {
        if (fortschritt) fortschritt(i + 1, medien.length);
        if (!m) return;   // fehlendes Foto: Paket trotzdem bauen
        var name = "medien/" + datei, dazu = function (e) { eintraege.push(e); };
        if (m instanceof Uint8Array) return dazu({ name: name, daten: m });
        return (kopieren ? bytes(m).then(function (b) { return new Blob([b]); }) : Promise.resolve(m)).then(function (b) { return Z.blobEintrag(name, b); }).then(dazu);
      });
    }).then(function () { return Z.schreiben(eintraege); });
  }

  // Reisepaket öffnen (Blob/Datei oder Uint8Array), ohne die Fotos zu laden; geprüft ist vorher die ganze Datei, Stück für Stück.
  // So wird aus einer beschädigten Datei nie eine halbe Reise. → Promise<{ reise, medien: { "<datei>": holen() → Promise<Uint8Array> } }>
  function paketOeffnen(datei, fortschritt) {
    return Z.oeffnen(datei).then(function (eintraege) {
      var roh = null, medien = {};
      eintraege.forEach(function (e) {
        if (e.name === "reise.json") roh = e;
        else if (/^medien\//.test(e.name) && (M.istMediendatei(e.name.slice(7)) || M.istVideodatei(e.name.slice(7)))) medien[e.name.slice(7)] = e.holen;
      });
      if (!roh) throw new Error("In dieser Datei steckt keine Reise von Imagicruise.");
      return nacheinander(eintraege, function (e, i) { return e.pruefen().then(function () { if (fortschritt) fortschritt(i + 1, eintraege.length); }); })
        .then(roh.holen).then(function (b) {
          var reise;
          try { reise = JSON.parse(dekodierer.decode(b)); } catch (f) { throw new Error("Die Reise in dieser Datei ist beschädigt."); }
          return { reise: M.pruefen(reise), medien: medien };
        });
    });
  }

  // alles auf einmal (Tests) → Promise<{ reise, medien: { "<datei>": Uint8Array } }>
  function paketLesen(zipBytes) {
    return paketOeffnen(zipBytes).then(function (p) {
      var medien = {};
      return nacheinander(Object.keys(p.medien), function (d) { return p.medien[d]().then(function (b) { medien[d] = b; }); })
        .then(function () { return { reise: p.reise, medien: medien }; });
    });
  }

  // ---- Reisebericht ----
  // Nur was Leser sehen sollen: keine Lösch-Liste, keine Zeitstempel der einzelnen Einträge.
  function oeffentlich(reise) {
    reise = M.ohneGeplante(reise);   // Reiseplan: Geplantes gehört nicht in den Bericht
    var r = {
      format: "imagicruise-bericht", version: 1, titel: reise.titel, untertitel: reise.untertitel, art: reise.art,
      von: reise.von, bis: reise.bis, reisende: reise.reisende, einleitung: reise.einleitung, schluss: reise.schluss,
      titelbild: M.istMediendatei(reise.titelbild) ? reise.titelbild : "", stand: M.jetzt().slice(0, 10), tage: []
    };
    if (M.kartenorte(reise) !== "stadt") r.kartenorte = M.kartenorte(reise);   // Orte auf der Karte (Karte #198); fehlt = Städte
    (reise.tage || []).forEach(function (t) {
      r.tage.push({
        datum: t.datum, titel: t.titel, art: t.art, ort: t.ort, text: t.text, anreise: t.anreise, route: t.route,   // route: Zwischenpunkte von Hand (Karte #189); anreise: gewähltes Verkehrsmittel (fehlt es, schätzt die Karte)
        ereignisse: M.ereignisseSortiert(t).map(function (e) {
          return { id: e.id, art: e.art, titel: e.titel, zeit: e.zeit, ende: e.ende, ort: e.ort, text: e.text, bewertung: e.bewertung, anreise: e.anreise, route: e.route,
            fotos: e.fotos.map(function (f) {
              var o = { datei: f.datei, text: f.text, breite: f.breite, hoehe: f.hoehe };
              if (f.video) { o.video = f.video; o.dauer = f.dauer; }
              return o;
            }) };
        })
      });
    });
    if (!r.titelbild) { var erstes = M.alleFotos(reise)[0]; if (erstes) r.titelbild = erstes.foto.datei; }
    return r;
  }

  function reiseJs(reise) {
    // U+2028/2029 und "</" entschärfen, damit die Datei in jedem Browser ein gültiges Skript ist
    var json = JSON.stringify(oeffentlich(reise)).replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029").replace(/<\//g, "<\\/");
    return "// Erzeugt von Imagicruise. Die Daten dieses Reiseberichts.\nwindow.IMAGICRUISE_REISE = " + json + ";\n";
  }

  // Verschlüsselter Inhalt von reise.js: Daten des Berichts und Kartenausschnitt, mit einem Passwort für die Leser (Rolle guest)
  function geschuetztJs(reise, welt, schluessel, passwort) {
    return krypto().paketErstellen({ reise: oeffentlich(reise), welt: welt }, schluessel, [{ passwort: passwort, rolle: "guest" }]).then(function (paket) {
      return "// Erzeugt von Imagicruise. Dieser Reisebericht ist mit einem Passwort geschützt.\nwindow.IMAGICRUISE_REISE_GESCHUETZT = " + JSON.stringify(paket) + ";\n";
    });
  }

  // holeAbspieler(pfad) → Promise<Blob|Uint8Array|Text>; Ergebnis: Promise<[{ name, daten: Uint8Array }]>
  // optionen.passwort: Reisebericht verschlüsseln (leer = ohne Passwort, wie bis Karte #136)
  function berichtBauen(reise, holeMedium, holeAbspieler, fortschritt, optionen) {
    var medien = M.mediendateien(M.ohneGeplante(reise)), gesamt = ABSPIELER.length + medien.length, n = 0, eintraege = [];
    var weiter = function () { n++; if (fortschritt) fortschritt(n, gesamt); };
    var passwort = optionen && optionen.passwort, KR = passwort ? krypto() : null, schluessel = null, welt = null;
    if (passwort) {
      if (!KR) return Promise.reject(new Error("Die Verschlüsselung fehlt (Baustein krypto)."));
      if (!KR.passwortNormalisieren(passwort)) return Promise.reject(new Error("Das Passwort ist leer."));
      schluessel = KR.neuerDatenschluessel();
    }
    return nacheinander(ABSPIELER, function (pfad) {
      return Promise.resolve(holeAbspieler(pfad)).then(bytes).then(function (b) {
        if (pfad === "index.html" && !passwort) {
          var html = dekodierer.decode(b), titel = esc(reise.titel || "Reisebericht");
          var kurz = esc((reise.untertitel || M.zeitraumText(reise.von, reise.bis) || "Reisebericht").slice(0, 200));
          html = html.replace(/<title>[^<]*<\/title>/, "<title>" + titel + " – Reisebericht</title>")
            .replace(/(<meta name="description" content=")[^"]*(")/, "$1" + titel + ": " + kurz + "$2");
          b = kodierer.encode(html);
        }
        // Kartendaten: nur die Gegend der Reise (statt der ganzen Welt, 3 MB), dazu die genauen Küsten, die Orte um die Stationen und das Flussnetz
        if (pfad === "weltkarte.js" && K && weltDaten()) {
          return Promise.all([kuestenFuer(reise), orteFuer(reise)]).then(function (beide) {
            var r = gegend(reise), kuesten = beide[0];
            if (kuesten) r.kuesten = kuesten;
            if (beide[1]) r.orte = beide[1];
            var netz = flussnetzFuer(reise);
            if (netz) r.flussnetz = netz;
            var land = landnetzeFuer(reise);
            Object.keys(land).forEach(function (feld) { r[feld] = land[feld]; });
            if (passwort) {   // mit Passwort: der Ausschnitt verriete die Gegend, er steckt verschlüsselt in reise.js
              welt = K.datenAusschnitt(weltDaten(), r);
              b = kodierer.encode("// Die Kartendaten dieses Reiseberichts stecken verschlüsselt in reise.js.\n");
            } else b = kodierer.encode(K.datenJs(K.datenAusschnitt(weltDaten(), r)));
            eintraege.push({ name: pfad, daten: b }); weiter();
          });
        }
        eintraege.push({ name: pfad, daten: b }); weiter();
      });
    }).then(function () {
      return passwort ? geschuetztJs(reise, welt, schluessel, passwort) : reiseJs(reise);
    }).then(function (js) {
      eintraege.push({ name: "reise.js", daten: kodierer.encode(js) });
      return nacheinander(medien, function (datei) {
        return Promise.resolve(holeMedium(datei)).then(function (m) {
          weiter();
          if (!m) return;
          return bytes(m).then(function (b) {
            if (!passwort) { eintraege.push({ name: "medien/" + datei, daten: b }); return; }
            return KR.verschluesseln(schluessel, b).then(function (g) {
              eintraege.push({ name: "medien/" + datei + ".js", daten: kodierer.encode(KR.skriptDatei(datei, g)) });
            });
          });
        });
      });
    }).then(function () { return eintraege; });
  }

  var api = { ABSPIELER: ABSPIELER, dateiname: dateiname, paketBauen: paketBauen, paketOeffnen: paketOeffnen, paketLesen: paketLesen,
    oeffentlich: oeffentlich, reiseJs: reiseJs, berichtBauen: berichtBauen, gegend: gegend, kuestenFuer: kuestenFuer, orteFuer: orteFuer, flussnetzFuer: flussnetzFuer, landnetzeFuer: landnetzeFuer };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  wurzel.ImagicruisePaket = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
