// „Als Status teilen“: ein Ereignis oder einen Tag der Reise als Statusbild (WhatsApp, Instagram) zeichnen, teilen oder speichern.
// Gezeichnet wird mit dem Baustein „vorlagen“ (bausteine/vorlagen.js: dieselben Vorlagen, Stile, Schriften und dasselbe Wasserzeichen
// wie in Imagiclique). Das Bild entsteht neu auf einer Zeichenfläche: Aufnahmeort und Kameradaten der Fotos sind nicht darin.
// Wasserzeichen wie in Imagiclique: der Schriftzug „Imagicruise“ mit imagicruise.de; ausblenden erst, wenn an 7 verschiedenen Tagen
// geteilt oder gespeichert wurde (gemerkt unter imagicruise.teiltage).
// Aufruf aus studio.js: ImagicruiseStatus.oeffnen({ titel, text, fusszeile, fotos: [{ datei, text }], bild(datei) → Promise<Adresse>,
//   teilen(blob, name) → Promise, speichern(blob, name) → Promise, melden(text, art), name,
//   direkt(blob, name) → Promise (nur Android-App: direkt an den WhatsApp-Status; dann ist das der Hauptknopf oben rechts),
//   weiter(fotos, angaben) → Promise (seit 20.11.2026: die gewählten Fotos samt Titel und Text an Imagiclique, „In Imagiclique gestalten“;
//   angaben = dieses o mit titel, text, datum, ort, damit beim Tag jede Gruppe ihre eigenen Texte mitgibt, Karte #77),
//   weiterHinweis (Text, wenn Imagiclique nicht erreichbar ist), gemerkt, merken(stand | null) }).
// Bedienung seit Auftrag 55 (28.11.2026) wie in Imagiclique: Baustein „arbeitsflaeche“ (Kopf mit ✕, ↶ ↷ und Hauptknopf, Bild, ein Feld,
// Themen Vorlage · Stil · Fotos · Text · Sticker · Teilen; Tablet und PC: Feld neben dem Bild), Inhalt der Themen aus dem Baustein
// „gestalten“, Antippen im Bild mit der festen Leiste von „vorschau“ (fest: true: ein Tipp wählt, was oben liegt; Text antippen öffnet
// das Thema „Text“), ↶ ↷ mit dem Baustein „verlauf“, solange das Fenster offen ist.
// Fotos im Bild: Ausschnitt ziehen, Zoom, „Tauschen“, „Anordnen“ (Sofortbild, Pinwand, Album; vorlagen ab 1.8.0). Sticker (Baustein
// „sticker“) liegen obenauf; im JPEG in Ruhe-Stellung. Hier bleiben Reihenfolge (reihe), Ausschnitte (aus), freie Lagen (lagen), Sticker.
// Merken (seit Auftrag 42): Vorlage, gewählte Fotos samt Reihenfolge, Ausschnitte, freie Lagen und Sticker bleiben je Ereignis bzw. Tag
// erhalten, seit Auftrag 55 auch Schrift, Foto-Darstellung und eigene Texte (Titel, Text, Fußzeile nur fürs Statusbild; das Ereignis
// bzw. der Tag im Reisebericht bleibt unverändert). Gerufen beim Schließen, wenn sich etwas geändert hat (null = wieder wie am Anfang).
// Fotos stehen darin mit ihrem Namen (`original`, sonst `datei`). Form: docs/DATENFORMAT.md (`status`).
// Stil, Ziel (WhatsApp/Instagram) und Logo gelten für alle Statusbilder (gemerkt unter imagicruise.status).
// Gruppen (seit Auftrag 58, statusgruppen.js): mit o.eingebettet läuft das Gestalten im schon offenen Fenster und endet mit
// d.statusEnde(erg) bzw. den Knöpfen; mit o.gruppe = { name } zeigt der Kopf ‹ Zurück, den Namen, ↶ ↷, ✓ (fertig) und ➤ (fertig und senden).
// o.alle: alle Fotos sind gewählt (eine Gruppe aus der Fotoauswahl). Ergebnis dann: "zurueck", "fertig", "senden", "gesendet",
// "gespeichert", "ja" (an Imagiclique) oder "zu" (Fenster geschlossen). ImagicruiseStatus.zeichnen/bild zeichnen ein Bild aus einem
// gemerkten Stand ohne Fenster (Bildchen der Gruppen, Senden mehrerer Gruppen).
(function (wurzel) {
  "use strict";
  var V = wurzel.ImagicosmosVorlagen, ST = wurzel.ImagicosmosSticker, VS = wurzel.ImagicosmosVorschau;
  var G = wurzel.ImagicosmosGestalten, AF = wurzel.ImagicosmosArbeitsflaeche, VL = wurzel.ImagicosmosVerlauf;
  var STICKER_MAX = 8, STICKER_GROESSE = 320, EMOJI_ZULETZT = "imagicruise.emoji";
  // Sticker: bewegter Sticker { a: Kennung } aus dem Baustein sticker oder Emoji { e: "🌴" } (seit Karte #121), dazu x, y, g, r
  function stickerGueltig(s) {
    if (!s || typeof s !== "object") return false;
    if (typeof s.a === "string") return !!(ST && ST.angaben(s.a));
    return !!(G && G.emojiGueltig && G.emojiGueltig(s.e));
  }
  // einen Sticker an seiner Stelle zeichnen (bewegte in Ruhe-Stellung, Emoji mit der Schrift des Systems)
  function stickerMalen(ctx, s) {
    if (!stickerGueltig(s)) return;
    ctx.save(); ctx.translate(s.x, s.y); ctx.rotate((s.r || 0) * Math.PI / 180);
    if (typeof s.a === "string") {
      ctx.shadowColor = "rgba(0,0,0,.35)"; ctx.shadowBlur = s.g * 0.05; ctx.shadowOffsetY = s.g * 0.02;
      ST.zeichnen(ctx, s.a, s.g, null);
    } else G.emojiZeichnen(ctx, s.e, s.g);
    ctx.restore();
  }
  function mitBewegten(liste) { return Array.isArray(liste) && liste.some(function (s) { return s && typeof s.a === "string"; }); }
  // Anlass, der gerade passt: 27.12.–6.1. Silvester, Nov./Dez. Weihnachten, Jan.–März Winter, Sept./Okt. Herbst
  function anlassJetzt(heute) {
    var m = heute.getMonth() + 1, t = heute.getDate();
    if ((m === 12 && t >= 27) || (m === 1 && t <= 6)) return "silvester";
    if (m >= 11) return "weihnachten";
    if (m <= 3) return "winter";
    if (m >= 9) return "herbst";
    return null;
  }
  var STIL_SCHLUESSEL = "imagicruise.status", FREI_AB = V.FREE_AFTER;
  var TEILTAGE = V.teiltage("imagicruise.teiltage");   // Regel fürs Wasserzeichen aus dem Baustein vorlagen, gleich wie in Imagiclique
  var VORLAGEN = ["photo", "collage", "pinboard", "scrapbook", "polaroid", "postcard", "minimal", "film", "magazine", "shapes", "report", "quote"];
  var NAMEN = { photo: "Foto + Text", collage: "Collage", pinboard: "Pinwand", scrapbook: "Album", polaroid: "Sofortbild", postcard: "Postkarte",
    minimal: "Weißrand", film: "Filmstreifen", magazine: "Magazin", shapes: "Formen", report: "Bericht", quote: "Zitat" };
  var MARKE = null;
  function marke() {
    if (MARKE) return MARKE;
    var hell = new Image(), dunkel = new Image();
    hell.src = "marke/zauber-auf-hell.png"; dunkel.src = "marke/zauber-auf-dunkel.png";
    MARKE = { hell: hell, dunkel: dunkel, adresse: "imagicruise.de" };
    return MARKE;
  }
  function lesen(k, d) { try { var v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (e) { return d; } }
  function schreiben(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* dann eben nicht gemerkt */ } }
  function esc(s) { return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }
  function bildLaden(url) {
    return new Promise(function (ok) {
      if (!url) return ok(null);
      var im = new Image(); im.onload = function () { ok(im); }; im.onerror = function () { ok(null); }; im.src = url;
    });
  }

  // Stile: eingebaute sofort, die aus dem Katalog bei Bedarf (Datei erst beim Wählen)
  var katalog = null;
  function katalogLaden() {
    if (!katalog) katalog = fetch(V.ORDNER + "stile/katalog.json").then(function (r) { return r.json(); }).then(function (k) {
      return k.stile.filter(function (e) { return !e.eingebaut; });
    }).catch(function () { return []; });
    return katalog;
  }
  var stilDateien = {};
  function stilHolen(id) {
    var eingebaut = V.STYLES.filter(function (s) { return s.id === id; })[0];
    if (eingebaut) return Promise.resolve(eingebaut);
    if (!stilDateien[id]) stilDateien[id] = fetch(V.ORDNER + "stile/" + id + ".imagistil").then(function (r) { return r.json(); }).then(function (o) { return V.cleanStyle(o); });
    return stilDateien[id];
  }


  var THEMEN = [
    // Symbole wie in Imagiclique (i-layout, i-style, i-photo, i-text, i-sticker), als Pfade im 24er-Feld.
    // Reihenfolge wie in Imagiclique: erst die Inhalte, dann das Aussehen (Mario, Karte #125/#132)
    { id: "vorlage", name: "Vorlage", symbol: "M6 3.5h12a2.5 2.5 0 0 1 2.5 2.5v12a2.5 2.5 0 0 1-2.5 2.5H6A2.5 2.5 0 0 1 3.5 18V6A2.5 2.5 0 0 1 6 3.5zM3.5 10h17M10.5 10v10.5" },
    { id: "fotos", name: "Fotos", symbol: "M5.5 5h13A2.5 2.5 0 0 1 21 7.5v9a2.5 2.5 0 0 1-2.5 2.5h-13A2.5 2.5 0 0 1 3 16.5v-9A2.5 2.5 0 0 1 5.5 5zM6.9 10a1.6 1.6 0 1 0 3.2 0a1.6 1.6 0 1 0-3.2 0zM21 15.5l-4.5-4.5L8 19" },
    { id: "text", name: "Text", symbol: "M5 7V5h14v2M12 5v14M9 19h6" },
    { id: "stil", name: "Stil", symbol: "M12 3.5s6 6.3 6 10.6a6 6 0 0 1-12 0C6 9.8 12 3.5 12 3.5z" },
    { id: "sticker", name: "Sticker", symbol: "M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0zM8.5 14.5a4.5 4.5 0 0 0 7 0M9 9.5v.1M15 9.5v.1" },
    { id: "teilen", name: "Teilen", symbol: "M18 8a3 3 0 1 0-3-3M6 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM18 22a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM8.6 13.5l6.8 4M15.4 6.5l-6.8 4" }
  ];
  var TEXT_MAX = { titel: 200, text: 2000, fusszeile: 200 };
  var CHECK = "M5 12.5l4.5 4.5L19 7.5", SENDEN = "M20.5 3.5L3.5 10.5l6.5 3 3 6.5zM20.5 3.5L10 13.5";
  function ic(pfad) { return '<svg class="st-ic" viewBox="0 0 24 24" aria-hidden="true"><path d="' + pfad + '"/></svg>'; }

  // fn, sobald der Browser das bisher Geänderte gezeigt hat (im Hintergrund zeichnet er nicht: dann nach kurzer Zeit trotzdem)
  // Beim Antippen in einer Liste bleibt sie an ihrer Stelle (Mario, Handy-Test 0.1.306, Karte #170). Hängt eine Liste ihre Teile neu ein,
  // verliert das angetippte den Fokus, und der Browser rollt sie nach oben. teil: Bereich mit den Knöpfen, rolle: was rollt (auch als
  // Funktion), gleich (freiwillig): liefert z. B. das offene Thema; ändert es sich beim Antippen, wird nicht zurückgerollt.
  // nach (freiwillig): wo erst nach dem Antippen nachgesehen wird, wenn die Arbeit am Dokument hängt (studio.js: window).
  function rollenHalten(teil, rolle, gleich, nach) {
    function r() { return typeof rolle === "function" ? rolle() : rolle; }
    var y = null, art;
    teil.addEventListener("click", function () { var x = r(); y = x ? x.scrollTop : null; art = gleich ? gleich() : null; }, true);
    (nach || teil).addEventListener("click", function () { var x = r(); if (x && y != null && (gleich ? gleich() : null) === art && x.scrollTop !== y) x.scrollTop = y; y = null; });
  }
  function nachDemZeichnen(fn) {
    var da = false, los = function () { if (!da) { da = true; fn(); } };
    requestAnimationFrame(function () { requestAnimationFrame(los); });
    setTimeout(los, 300);
  }
  // ---- Bild aus einem gemerkten Stand zeichnen, ohne Fenster (Auftrag 58: Bildchen der Gruppen, mehrere Gruppen senden) ----
  // Dieselben Regeln wie im Fenster (angaben() in oeffnen): gewählte Fotos in ihrer Reihenfolge (ohne Stand: alle bei o.alle, sonst die
  // ersten vier), Vorlage passend zur Zahl, eigene Texte vor denen des Tages bzw. Ereignisses, Stil, Ziel und Logo wie zuletzt gewählt.
  // ---- Fotozahl je Bild und Aufteilung in mehrere Bilder (Karte #182, wie Imagiclique entries()/fitEntry) ----
  // je: gewählte Zahl der Fotos je Bild (null = so viele wie die Vorlage zeigt), n: Zahl der gewählten Fotos.
  // Ergebnis: Liste der Bilder { vorlage, n: Fotos laut Vorlage, von, anz: Fotos dieses Bilds, lay: gewählte Anordnung oder undefined }.
  var MAX_COLLAGE = 12;
  function fotosJeBild(vorlage, je, n) {
    var mehr = V.MULTI[vorlage];
    if (mehr) return Math.max(1, Math.min(mehr, je ? Math.min(je, n || 1) : n || 1));
    if (vorlage === "collage") return Math.max(2, Math.min(MAX_COLLAGE, je ? Math.min(je, Math.max(2, n)) : n || 4));
    return 1;
  }
  function passt(vorlage, k, links) {
    if (V.need(vorlage, k) <= links) return { vorlage: vorlage, n: k };
    if (links < 1) return { vorlage: "quote", n: k };
    if (vorlage === "collage" && links >= 2) return { vorlage: vorlage, n: links };
    if (V.MULTI[vorlage]) return { vorlage: vorlage, n: links };
    return { vorlage: "photo", n: k };
  }
  function bilderPlan(vorlage, je, n, lay) {
    var k = fotosJeBild(vorlage, je, n), je1 = V.need(vorlage, k);
    if (!je1 || n <= je1) return [{ vorlage: vorlage, n: k, von: 0, anz: n, lay: lay != null ? lay : undefined }];
    var aus = [];
    for (var benutzt = 0; benutzt < n;) {
      var e = passt(vorlage, k, n - benutzt), an = Math.max(1, V.need(e.vorlage, e.n));
      aus.push({ vorlage: e.vorlage, n: e.n, von: benutzt, anz: Math.min(an, n - benutzt), lay: e.vorlage === vorlage && e.n === k && lay != null ? lay : undefined });
      benutzt += an;
    }
    return aus;
  }
  var bildSpeicher = {};
  function bildHolen(o, datei) {
    // Je Foto nur das Bild zur jetzigen Adresse: Wählt jemand danach Gesichter (Karte #178), darf hier nicht das alte, scharfe stehen
    return Promise.resolve(o.bild(datei)).then(function (url) {
      var alt = bildSpeicher[datei];
      if (!alt || alt.url !== url) alt = bildSpeicher[datei] = { url: url, bild: bildLaden(url) };
      return alt.bild;
    });
  }
  function zeichnenAus(o, s, ctx, mitMarke, bildNr) {
    s = s && typeof s === "object" ? s : {};
    var fotos = (o.fotos || []).filter(function (f) { return f && f.datei; }).slice(0, 12);
    var name = function (f) { return f.original || f.datei; };
    var nrVon = {}; fotos.forEach(function (f, i) { if (!(name(f) in nrVon)) nrVon[name(f)] = i; });
    var liste = Array.isArray(s.fotos) && s.fotos.length ? s.fotos.map(function (k) { return nrVon[k]; }).filter(function (i, p, a) { return i != null && a.indexOf(i) === p; })
      : fotos.map(function (f, i) { return i; }).filter(function (i) { return o.alle || i < 4; });
    var gesamt = liste.length, vorlage0 = VORLAGEN.indexOf(s.vorlage) >= 0 && !(gesamt && V.need(s.vorlage, gesamt) === 0) ? s.vorlage : V.vorlageFuer(gesamt);
    var je = Math.round(+s.je) >= 1 ? Math.round(+s.je) : null;
    var plan = bilderPlan(vorlage0, je, gesamt, typeof s.lay === "number" ? s.lay : null), stufe = plan[Math.max(0, Math.min(bildNr || 0, plan.length - 1))];
    var vorlage = stufe.vorlage, ganz = liste;
    liste = ganz.slice(stufe.von, stufe.von + stufe.anz);
    var n = liste.length;
    var allg = lesen(STIL_SCHLUESSEL, {}) || {}, logo = !(TEILTAGE.frei() && allg.logo === false), stil = null;
    var tx = function (k) { return typeof s[k] === "string" ? s[k] : o[k] || ""; };
    return stilHolen(allg.stil || "urlaub").catch(function () { return null; }).then(function (st) {
      stil = st || V.STYLES[0];
      var schrift = typeof s.schrift === "string" ? s.schrift : stil.font || "sans";
      return Promise.all([V.schriftenLaden(schrift)].concat(mitBewegten(s.sticker) ? ["schreibschrift", "hand", "retro"].map(function (x) { return V.schriftenLaden(x); }) : [])
        .concat(liste.map(function (i) { return bildHolen(o, fotos[i].datei); }))).then(function (erg) {
        var bilder = erg.slice(erg.length - liste.length), m = (s.lagen && s.lagen[vorlage]) || {}, aus = s.aus || {};
        V.seite(ctx, { vorlage: vorlage, fotosJeBild: stufe.n, anordnung: stufe.lay, fotos: bilder, titel: tx("titel"), text: tx("text"), fusszeile: tx("fusszeile"), stil: stil, schrift: schrift,
          ziel: allg.ziel === "ig" ? "ig" : "wa", marke: mitMarke !== false && logo ? marke() : null, einpassen: s.einpassen === "ganz" ? "ganz" : undefined,
          ausschnitte: liste.map(function (i) { return aus[name(fotos[i])] || null; }),
          lagen: { fotos: liste.map(function (i) { return m[name(fotos[i])] || null; }), titel: m.titel || null, text: m.text || null } });
        if (Array.isArray(s.sticker)) s.sticker.forEach(function (k) { stickerMalen(ctx, k); });
        return { vorlage: vorlage, anzahl: n, bilder: plan.length };
      });
    });
  }
  // kleines Bild in eine Zeichenfläche (beliebige Größe, 9 : 16); ohne Logo
  function zeichnen(o, s, canvas) {
    var x = canvas.getContext("2d"); x.save(); x.scale(canvas.width / 1080, canvas.height / 1920);
    return zeichnenAus(o, s, x, false, 0).then(function (r) { x.restore(); return r; }, function (e) { x.restore(); throw e; });
  }
  // fertiges JPEG wie beim Teilen im Fenster
  // zählt, wie viele Bilder aus einem Stand werden (ohne zu zeichnen); gleiche Regeln wie beim Zeichnen
  function bilderZahl(o, s) {
    s = s && typeof s === "object" ? s : {};
    var fotos = (o.fotos || []).filter(function (f) { return f && f.datei; }).slice(0, 12), name = function (f) { return f.original || f.datei; };
    var nrVon = {}; fotos.forEach(function (f, i) { if (!(name(f) in nrVon)) nrVon[name(f)] = i; });
    var n = Array.isArray(s.fotos) && s.fotos.length ? s.fotos.map(function (k) { return nrVon[k]; }).filter(function (i, p, a) { return i != null && a.indexOf(i) === p; }).length
      : fotos.filter(function (f, i) { return o.alle || i < 4; }).length;
    var v = VORLAGEN.indexOf(s.vorlage) >= 0 && !(n && V.need(s.vorlage, n) === 0) ? s.vorlage : V.vorlageFuer(n);
    return bilderPlan(v, Math.round(+s.je) >= 1 ? Math.round(+s.je) : null, n, typeof s.lay === "number" ? s.lay : null).length;
  }
  // fertige JPEGs wie beim Teilen im Fenster, eins je Bild (Liste)
  function bilder(o, s) {
    var mk = marke(), da = function (im) { return new Promise(function (ok) { if (im.complete) ok(); else { im.onload = im.onerror = ok; } }); };
    var blobs = [], k = 0, zahl = bilderZahl(o, s);
    function weiter() {
      if (k >= zahl) return Promise.resolve(blobs);
      var c = document.createElement("canvas"); c.width = 1080; c.height = 1920;
      return zeichnenAus(o, s, c.getContext("2d"), true, k).then(function () { return new Promise(function (ok) { c.toBlob(ok, "image/jpeg", .9); }); })
        .then(function (b) { blobs.push(b); k++; return weiter(); });
    }
    return Promise.all([da(mk.hell), da(mk.dunkel)]).then(weiter);
  }
  function bild(o, s) { return bilder(o, s).then(function (l) { return l[0]; }); }
  // k: Nummer des Bilds (ab 1), nur wenn es mehrere gibt
  function dateiname(o, k) {
    return "imagicruise-" + String(o.name || o.titel || "status").toLowerCase().replace(/[^a-z0-9äöüß]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) + (k ? "-" + k : "") + ".jpg";
  }

  function oeffnen(o) {
    var d = wurzel.document.getElementById("status");
    var fotos = (o.fotos || []).filter(function (f) { return f && f.datei; }).slice(0, 12);
    var gemerkt = lesen(STIL_SCHLUESSEL, {}) || {};
    var wahl = {
      vorlage: null, stil: gemerkt.stil || "urlaub", ziel: gemerkt.ziel === "ig" ? "ig" : "wa",
      fotos: fotos.map(function (f, i) { return o.alle || i < 4; }), logo: true, schrift: null, einpassen: "fuellen",
      je: null, lay: null   // Fotos je Bild (null = so viele wie die Vorlage zeigt) und gewählte Anordnung der Collage (Karte #182)
    };
    var bildNr = 0;   // welches Bild der Gruppe gerade im Fenster steht (Bild x von n); wird nicht gemerkt
    // eigene Texte nur fürs Statusbild (null = der Text des Ereignisses bzw. Tages)
    var eigen = { titel: null, text: null, fusszeile: null }, vorgabe = { titel: o.titel || "", text: o.text || "", fusszeile: o.fusszeile || "" };
    function texte() {
      return { titel: eigen.titel == null ? vorgabe.titel : eigen.titel, text: eigen.text == null ? vorgabe.text : eigen.text,
        fusszeile: eigen.fusszeile == null ? vorgabe.fusszeile : eigen.fusszeile };
    }
    var tage = TEILTAGE.anzahl, frei = TEILTAGE.frei();
    if (frei && gemerkt.logo === false) wahl.logo = false;
    var bilder = [], stil = null, zu = false, zeichnenLaeuft = null, nochmal = false;
    var sticker = [], sauber = false;   // sticker: [{ a: Kennung, x, y (Mitte im Bild 1080 × 1920), g: Breite, r: Grad }], hinten zuerst; sauber = ohne Auswahlrahmen (fürs Bild)
    // reihe = Reihenfolge aller Fotos (Nummern in fotos; die gewählten zuerst), aus = Ausschnitt je Foto { fx, fy, zoom },
    // felder/felderNr = wo die Vorlage zuletzt welches Foto gezeichnet hat; textOrte = wo welcher Text steht (zum Antippen)
    var reihe = fotos.map(function (f, i) { return i; }), aus = {}, felder = [], felderNr = [], bedienung = null, textOrte = [], themaZuletzt = {}, themaPlan = 0;
    var lagen = {}, teile = [], gezeichnet = null;
    function lageVon(nr) { var m = lagen[gezeichnet]; return (m && m[nr]) || null; }
    function lageSetzen(nr, l) { var m = lagen[gezeichnet] || (lagen[gezeichnet] = {}); if (l) m[nr] = l; else delete m[nr]; }
    function plan(vorlage) { return bilderPlan(vorlage || wahl.vorlage, wahl.je, anzahl(), wahl.lay); }
    function bildZahl() { return plan().length; }
    // die Fotos des Bilds, das im Fenster steht (die Vorlagen-Bildchen zeigen immer das erste)
    function auswahl(vorlage, erstes) {
      var p = plan(vorlage), st = p[erstes ? 0 : Math.max(0, Math.min(bildNr, p.length - 1))];
      return gewaehlt().slice(st.von, st.von + st.anz).filter(function (i) { return bilder[i]; });
    }
    function gewaehlt() { return reihe.filter(function (i) { return wahl.fotos[i]; }); }
    function anzahl() { return wahl.fotos.filter(Boolean).length; }
    function vorlageGesperrt(id, n) { return n === 0 ? V.need(id, 1) > 0 : V.need(id, n) === 0; }
    wahl.vorlage = V.vorlageFuer(anzahl());

    // ---- Stand je Ereignis/Tag (Auftrag 42, erweitert in Auftrag 55) ----
    function schluessel(i) { var f = fotos[i]; return f.original || f.datei; }
    function kopie(x) { return JSON.parse(JSON.stringify(x)); }
    function stand() {
      var s = { vorlage: wahl.vorlage, fotos: gewaehlt().map(schluessel), aus: {}, lagen: {}, sticker: kopie(sticker) };
      if (wahl.je) s.je = wahl.je;
      if (wahl.lay != null) s.lay = wahl.lay;
      Object.keys(aus).forEach(function (i) { if (fotos[+i]) s.aus[schluessel(+i)] = kopie(aus[i]); });
      Object.keys(lagen).forEach(function (v) {
        var m = {};
        Object.keys(lagen[v]).forEach(function (n) { var k = n === "titel" || n === "text" ? n : fotos[+n] ? schluessel(+n) : null; if (k) m[k] = kopie(lagen[v][n]); });
        if (Object.keys(m).length) s.lagen[v] = m;
      });
      if (wahl.schrift) s.schrift = wahl.schrift;
      if (wahl.einpassen === "ganz") s.einpassen = "ganz";
      ["titel", "text", "fusszeile"].forEach(function (k) { if (eigen[k] != null) s[k] = eigen[k]; });
      return s;
    }
    function zuruecksetzen() {
      wahl.fotos = fotos.map(function (f, i) { return o.alle || i < 4; }); reihe = fotos.map(function (f, i) { return i; });
      aus = {}; lagen = {}; sticker.length = 0; wahl.vorlage = V.vorlageFuer(anzahl()); wahl.je = null; wahl.lay = null; bildNr = 0;
      wahl.schrift = null; wahl.einpassen = "fuellen"; eigen = { titel: null, text: null, fusszeile: null };
    }
    // einen gespeicherten Stand übernehmen (beim Öffnen und für ↶ ↷)
    function anwenden(g) {
      zuruecksetzen();
      if (!g || typeof g !== "object") return;
      var nrVon = {};
      fotos.forEach(function (f, i) { if (!(schluessel(i) in nrVon)) nrVon[schluessel(i)] = i; });
      if (Array.isArray(g.fotos) && g.fotos.length) {   // ohne Fotos (z. B. nur eigene Texte einer neuen Gruppe): Auswahl wie am Anfang
        var gew = [];
        g.fotos.forEach(function (k) { var i = nrVon[k]; if (i != null && gew.indexOf(i) < 0) gew.push(i); });
        wahl.fotos = fotos.map(function (f, i) { return gew.indexOf(i) >= 0; });
        reihe = gew.concat(reihe.filter(function (i) { return gew.indexOf(i) < 0; }));
      }
      var g0 = g.aus && typeof g.aus === "object" ? g.aus : {};
      Object.keys(g0).forEach(function (k) { if (k in nrVon) aus[nrVon[k]] = kopie(g0[k]); });
      var l0 = g.lagen && typeof g.lagen === "object" ? g.lagen : {};
      Object.keys(l0).forEach(function (v) {
        if (VORLAGEN.indexOf(v) < 0 || !l0[v] || typeof l0[v] !== "object") return;
        var m = {};
        Object.keys(l0[v]).forEach(function (k) { if (k === "titel" || k === "text") m[k] = kopie(l0[v][k]); else if (k in nrVon) m[nrVon[k]] = kopie(l0[v][k]); });
        lagen[v] = m;
      });
      if (Array.isArray(g.sticker)) g.sticker.forEach(function (s) { if (stickerGueltig(s) && sticker.length < STICKER_MAX) sticker.push(kopie(s)); });
      var n0 = anzahl();
      wahl.vorlage = VORLAGEN.indexOf(g.vorlage) >= 0 && !(n0 && V.need(g.vorlage, n0) === 0) ? g.vorlage : V.vorlageFuer(n0);
      if (typeof g.schrift === "string" && V.FONTS.some(function (f) { return f.id === g.schrift; })) wahl.schrift = g.schrift;
      if (g.einpassen === "ganz") wahl.einpassen = "ganz";
      if (Math.round(+g.je) >= 1) wahl.je = Math.min(12, Math.round(+g.je));
      if (typeof g.lay === "number" && g.lay >= 0) wahl.lay = Math.round(g.lay);
      ["titel", "text", "fusszeile"].forEach(function (k) { if (typeof g[k] === "string") eigen[k] = g[k].slice(0, TEXT_MAX[k]); });
    }
    var standardStand = JSON.stringify(stand()), gemerkt0 = o.gemerkt && typeof o.gemerkt === "object" ? o.gemerkt : null;
    if (gemerkt0) anwenden(gemerkt0);
    var anfangStand = JSON.stringify(stand());

    // ---- Aufbau: Kopf, Bild, feste Leiste, Themen (Bausteine arbeitsflaeche und gestalten) ----
    // Kopf wie in Imagiclique: runde Knöpfe mit Zeichen, Titel links, Hauptknopf als gefüllter Kreis (dort der Haken)
    var eingebettet = !!o.eingebettet, gruppe = o.gruppe || null;
    var haupt = gruppe ? '<button type="button" class="st-ibtn st-haupt" id="st-fertig" aria-label="Fertig" title="Fertig: Gruppe abschließen">' + ic(CHECK) + "</button>" +
        '<button type="button" class="st-ibtn" id="st-senden" aria-label="Fertig und senden" title="Fertig und senden">' + ic(SENDEN) + "</button>"
      : o.direkt ? '<button type="button" class="st-ibtn st-haupt" id="st-direkt" aria-label="WhatsApp-Status" title="An den WhatsApp-Status schicken">' + ic(SENDEN) + "</button>"
      : '<button type="button" class="st-ibtn st-haupt" id="st-teilen" aria-label="Teilen" title="Teilen">' + ic(SENDEN) + "</button>";
    d.classList.add("st-fenster");
    d.innerHTML = '<div class="st-flaeche" id="st-flaeche"></div>' +
      '<div class="st-vorrat">' +
      '<header class="st-kopf" id="st-kopf"><button type="button" class="st-ibtn" id="st-nein" aria-label="' + (gruppe ? "Zurück zur Fotoauswahl" : "Zurück") + '" title="Zurück">' + ic("M15 5l-7 7 7 7") + "</button>" +
      '<h2 id="status-titel" tabindex="-1" autofocus>' + esc(gruppe ? gruppe.name : "Als Status teilen") + "</h2>" +
      '<button type="button" class="st-ibtn" id="st-zurueck" aria-label="Rückgängig" title="Rückgängig" disabled>' + ic("M9 14L4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 0 11H11") + "</button>" +
      '<button type="button" class="st-ibtn" id="st-vor" aria-label="Wiederholen" title="Wiederholen" disabled>' + ic("M15 14l5-5-5-5M20 9H9.5a5.5 5.5 0 0 0 0 11H13") + "</button>" + haupt + "</header>" +
      '<div class="st-buehne" id="st-buehne"><canvas id="st-bild" width="1080" height="1920" aria-label="Vorschau des Statusbilds"></canvas></div>' +
      '<div class="st-leiste" id="st-foto-wahl"></div>' +
      '<div class="st-thema" id="st-t-vorlage"><div id="st-vorlagen"></div>' +
      '<div class="gs-teil st-je" id="st-je" hidden><p class="gs-titel" id="st-je-titel">Fotos je Bild</p><div class="gs-reiter" id="st-je-knoepfe" role="group" aria-label="Fotos je Bild"></div>' +
      '<p class="gs-hinweis" id="st-je-hinweis" aria-live="polite"></p>' +
      '<div id="st-lay-teil" hidden><p class="gs-titel">Anordnung</p><div class="gs-reiter st-lay" id="st-lay" role="group" aria-label="Anordnung"></div></div></div></div>' +
      '<div class="st-thema" id="st-t-stil"><div id="st-stile"></div><div id="st-schriften"></div><div id="st-logo"></div></div>' +
      '<div class="st-thema" id="st-t-fotos"><div id="st-darstellung"></div><div id="st-fotos"></div>' +
      (fotos.length ? "" : '<p class="gs-hinweis">Hier gibt es keine Fotos. Die Vorlage „Zitat“ braucht keine.</p>') + "</div>" +
      '<div class="st-thema" id="st-t-text"><div id="st-texte"></div><p class="gs-hinweis">Gilt nur für dieses Statusbild. Im Reisebericht bleibt der Text, wie er ist.</p>' +
      '<button type="button" class="ds-knopf ds-zweit ds-klein" id="st-text-zurueck">↺ Text vom Ereignis</button></div>' +
      '<div class="st-thema" id="st-t-sticker"><div id="st-sticker"></div></div>' +
      '<div class="st-thema" id="st-t-teilen">' +
      '<div class="gs-teil"><div class="gs-titel">Für</div><div class="gs-umschalter" id="st-ziel" role="group" aria-label="Für">' + V.TARGETS.map(function (t) {
        return '<button type="button" class="gs-knopf" data-z="' + t.id + '">' + esc(t.name) + "</button>"; }).join("") + "</div></div>" +
      '<div class="st-knoepfe">' + (o.direkt ? '<button type="button" class="ds-knopf ds-zweit" id="st-teilen">Teilen …</button>' : gruppe ? '<button type="button" class="ds-knopf" id="st-teilen">Teilen</button>' : "") +
      (gruppe && o.direkt ? '<button type="button" class="ds-knopf" id="st-direkt">WhatsApp-Status</button>' : "") +
      '<button type="button" class="ds-knopf ds-zweit" id="st-speichern">Speichern</button></div>' +
      (o.weiter ? '<div class="st-weiter"><p class="klein-text">Mehr Möglichkeiten – Collage mit bis zu 12 Fotos, Diashow mit Musik, mehrere Beiträge, bewegte Sticker im Video – bietet Imagiclique. ' +
        "Die gewählten Fotos, Titel und Text gehen dorthin.</p>" +
        '<button type="button" class="ds-knopf ds-zweit ds-klein" id="st-imagiclique">In Imagiclique gestalten</button></div>'
        : o.weiterHinweis ? '<p class="klein-text leise st-weiter">' + esc(o.weiterHinweis) + "</p>" : "") +
      '<div class="st-gemerkt" id="st-gemerkt"' + (anfangStand !== standardStand ? "" : " hidden") + '><p class="klein-text leise">Deine Gestaltung von hier bleibt gespeichert, auch für das nächste Mal.</p>' +
      '<button type="button" class="ds-knopf ds-klein ds-zweit" id="st-vergessen">↺ Neu beginnen</button></div>' +
      '<p class="klein-text leise">Das Bild wird neu gezeichnet: Aufnahmeort und Kameradaten der Fotos sind nicht darin.</p>' +
      "</div></div>";
    var $ = function (s) { return d.querySelector(s); };
    var flaeche = null, teil = {}, verlauf = null;
    // für Tests und Fehlersuche: der Zustand der Fotos im Bild (nur lesen)
    d.statusZustand = function () {
      var b = bedienung ? bedienung.zustand() : { aktiv: null, tauschen: false };
      return { felder: felder, felderNr: felderNr.slice(), reihe: reihe.slice(), aus: kopie(aus), fotoAktiv: b.aktiv == null || b.was === "sticker" ? -1 : b.aktiv, tauschen: b.tauschen,
        modus: b.modus, was: b.was, aktiv: b.aktiv, teile: teile, lagen: kopie(lagen), sticker: kopie(sticker), textOrte: textOrte, stand: stand(),
        bildNr: bildNr, bilderZahl: bildZahl(), je: wahl.je, thema: flaeche ? flaeche.stand().thema : null, zu: flaeche ? !!flaeche.stand().zu : null, texte: texte() };
    };

    // zeichnen: immer nur einmal gleichzeitig, der letzte Wunsch gewinnt
    function schriftJetzt() { return wahl.schrift || (stil && stil.font) || "sans"; }
    function angaben(vorlage, mitMarke, erstes) {
      var p = plan(vorlage), st = p[erstes ? 0 : Math.max(0, Math.min(bildNr, p.length - 1))];
      var liste = auswahl(vorlage, erstes), m = lagen[st.vorlage] || {}, t = texte();
      return { vorlage: st.vorlage, fotosJeBild: st.n, anordnung: st.lay, fotos: liste.map(function (i) { return bilder[i]; }), titel: t.titel, text: t.text, fusszeile: t.fusszeile,
        stil: stil || V.STYLES[0], schrift: schriftJetzt(), ziel: wahl.ziel, marke: mitMarke && wahl.logo ? marke() : null,
        einpassen: wahl.einpassen === "ganz" ? "ganz" : undefined,
        ausschnitte: liste.map(function (i) { return aus[i] || null; }),
        lagen: { fotos: liste.map(function (i) { return m[i] || null; }), titel: m.titel || null, text: m.text || null } };
    }
    function zeichnen() {
      if (zu) return Promise.resolve();
      if (zeichnenLaeuft) { nochmal = true; return zeichnenLaeuft; }
      zeichnenLaeuft = stilHolen(wahl.stil).catch(function () { return null; }).then(function (st) {
        stil = st || V.STYLES[0];
        return V.schriftenLaden(schriftJetzt());
      }).then(function () {
        // Die Schriftzug-Sticker brauchen Great Vibes, Caveat und Pacifico aus dem Baustein vorlagen
        if (mitBewegten(sticker)) return Promise.all(["schreibschrift", "hand", "retro"].map(function (s) { return V.schriftenLaden(s); }));
      }).then(function () {
        if (zu) return;
        var cv = $("#st-bild"), x = cv.getContext("2d"), liste, erg = null;
        if (bildNr >= bildZahl()) bildNr = Math.max(0, bildZahl() - 1);
        liste = auswahl();
        var stufe = plan()[Math.max(0, Math.min(bildNr, bildZahl() - 1))];
        textOrte = G.textStellen(x, texte(), function () { erg = V.seite(x, angaben(wahl.vorlage, true)); });
        felder = (erg && erg.felder) || []; teile = (erg && erg.teile) || []; felderNr = liste; gezeichnet = stufe.vorlage;
        blattZeigen();
        if (ST) stickerZeichnen(x);
        if (bedienung) { bedienung.pruefen(); bedienung.anzeigen(); if (!sauber) bedienung.rahmen(x); }
        if (verlauf && !sauber) verlauf.merken();
        var gm = $("#st-gemerkt"); if (gm) gm.hidden = JSON.stringify(stand()) === standardStand;
      }).catch(function (e) { if (o.melden) o.melden("Das Statusbild ließ sich nicht zeichnen: " + (e && e.message || e), "fehler"); })
        .then(function () { zeichnenLaeuft = null; if (nochmal) { nochmal = false; return zeichnen(); } });
      return zeichnenLaeuft;
    }
    // die Bildchen der Vorlagen ziehen nach, kurz nach der letzten Änderung
    var bildchenUhr = 0;
    function bildchenBald() { clearTimeout(bildchenUhr); bildchenUhr = setTimeout(function () { if (!zu && teil.vorlagen) teil.vorlagen.neu(); }, 180); }
    function stickerZeichnen(x) { sticker.forEach(function (s) { stickerMalen(x, s); }); }
    // Sticker als lose Teile für den Baustein vorschau: Feld um die Mitte, 1,16-mal so breit wie der Sticker
    function stickerTeile() {
      var cv = $("#st-bild"), W = cv.width, H = cv.height;
      return sticker.map(function (s, i) {
        var a = s.g * 1.16, h = a / 2, w = (s.r || 0) * Math.PI / 180, c = Math.cos(w), n = Math.sin(w);
        var q = function (u, v) { return [s.x + u * c - v * n, s.y + u * n + v * c]; };
        return { id: i, ecken: [q(-h, -h), q(h, -h), q(h, h), q(-h, h)], mitte: [s.x, s.y], w: a, h: a, seite: { w: W, h: H }, lage: { x: s.x / W, y: s.y / H, s: s.g / W, r: s.r || 0 } };
      });
    }
    function stickerGrenze() { if (teil.sticker) teil.sticker.sperren(sticker.length >= STICKER_MAX); }
    // w: Wahl aus dem Baustein gestalten, { a: Kennung } oder { e: Emoji }
    function stickerSetzen(w) {
      if (sticker.length >= STICKER_MAX) { if (o.melden) o.melden("Höchstens " + STICKER_MAX + " Sticker je Bild.", ""); return; }
      var n = sticker.length, s = { x: 540 + [0, 300, -300][n % 3], y: 760 + Math.floor(n / 3) % 3 * 340, g: STICKER_GROESSE, r: 0 };
      if (w && typeof w.a === "string") s.a = w.a; else if (w && G.emojiGueltig(w.e)) s.e = w.e; else return;
      if (!stickerGueltig(s)) return;
      sticker.push(s);
      bedienung.ziel("sticker"); bedienung.waehlen(sticker.length - 1);
      stickerGrenze(); schritt(); zeichnen();
    }
    // ein eigener Schritt für ↶ ↷ (Tipp auf eine Einstellung); Ziehen und Tippen fasst verlauf von selbst zusammen
    function schritt() { if (verlauf) verlauf.merken({ neu: true }); }
    function merkenAllgemein() { schreiben(STIL_SCHLUESSEL, { stil: wahl.stil, ziel: wahl.ziel, logo: wahl.logo }); }

    // ---- Themen füllen (Baustein gestalten) ----
    function stilListe(katalogListe) {
      return V.STYLES.map(function (s) { return { id: s.id, name: s.name, icon: s.icon, farben: s.colors }; })
        .concat((katalogListe || []).map(function (e) { return { id: e.id, name: e.name, icon: e.icon, farben: e.farben }; }));
    }
    teil.vorlagen = G.vorlagen($("#st-vorlagen"), { wisch: true, rand: 12,   // Wischleisten aus design 1.4.0 (Karte #132)
      liste: VORLAGEN.map(function (id) { return { id: id, name: NAMEN[id] }; }), wert: wahl.vorlage,
      zeichnen: function (ctx, id) { if (stil) V.seite(ctx, angaben(id, false, true)); },
      gesperrt: function (id) { return vorlageGesperrt(id, anzahl()); },
      wahl: function (id) { wahl.vorlage = id; wahl.lay = null; bildNr = 0; jeZeigen(); schritt(); zeichnen(); }
    });
    teil.stile = G.stile($("#st-stile"), { wisch: true, rand: 12, stile: stilListe([]), wert: wahl.stil, wahl: function (id) {
      wahl.stil = id; merkenAllgemein(); schritt();
      // wie in Imagiclique: ein Stil mit eigener Schrift bringt sie mit
      stilHolen(id).then(function (st) { if (st && st.font) { wahl.schrift = null; teil.schriften.setzen(st.font); } }, function () {})
        .then(function () { zeichnen(); bildchenBald(); });
    } });
    katalogLaden().then(function (liste) { if (!zu) { teil.stile.liste(stilListe(liste)); teil.stile.setzen(wahl.stil); } });
    teil.schriften = G.schriften($("#st-schriften"), { wisch: true, rand: 12, schriften: V.FONTS, wert: schriftJetzt(), probe: texte().titel || "Aa",
      laden: function (id) { return V.schriftenLaden(id); },
      wahl: function (id) { wahl.schrift = id; schritt(); zeichnen(); bildchenBald(); } });
    teil.logo = G.logo($("#st-logo"), { an: wahl.logo, frei: frei, tage: tage, ab: FREI_AB, wahl: function (an) { wahl.logo = an; merkenAllgemein(); schritt(); zeichnen(); } });
    teil.darstellung = G.darstellung($("#st-darstellung"), { wert: wahl.einpassen, wahl: function (w) {
      wahl.einpassen = w; schritt(); zeichnen(); bildchenBald(); } });
    if (fotos.length) teil.fotoreihe = G.fotoreihe($("#st-fotos"), {
      fotos: fotos.map(function (f, i) { return { bild: "", name: f.text || "Foto " + (i + 1) }; }), reihe: gewaehlt(), max: 12,
      wahl: function (r) {
        wahl.fotos = fotos.map(function (f, i) { return r.indexOf(i) >= 0; });
        reihe = r.concat(reihe.filter(function (i) { return r.indexOf(i) < 0; }));
        if (bedienung && bedienung.ziel() !== "sticker" && bedienung.aktiv() != null && !wahl.fotos[bedienung.aktiv()]) bedienung.waehlen(null);
        var n = anzahl(); if (vorlageGesperrt(wahl.vorlage, n)) { wahl.vorlage = V.vorlageFuer(n); teil.vorlagen.setzen(wahl.vorlage); }
        teil.vorlagen.pruefen(); jeZeigen(); schritt(); zeichnen(); bildchenBald();
      }
    });
    teil.texte = G.texte($("#st-texte"), { kennung: "st", felder: [
      { id: "titel", name: "Titel", wert: texte().titel },
      { id: "text", name: "Text", wert: texte().text, mehrzeilig: true, zeilen: 3 },
      { id: "fusszeile", name: "Fußzeile", wert: texte().fusszeile, diktat: false }
    ], aenderung: function (id, w) {
      w = String(w).slice(0, TEXT_MAX[id]);
      eigen[id] = w === vorgabe[id] ? null : w;
      if (id === "titel") schriftProbe(w);
      textKnopf(); zeichnen(); bildchenBald();
    } });
    // Probe der Schriften = eigener Titel; die Wischleiste zeichnet sie ins Bildchen, data-probe sagt sie den Tests
    function schriftProbe(x) { x = x || "Aa"; teil.schriften.probe(x); $("#st-schriften").dataset.probe = x; }
    schriftProbe(texte().titel);
    function textKnopf() { $("#st-text-zurueck").disabled = eigen.titel == null && eigen.text == null && eigen.fusszeile == null; }
    textKnopf();
    $("#st-text-zurueck").onclick = function () {
      eigen = { titel: null, text: null, fusszeile: null }; teil.texte.setzen(texte()); schriftProbe(vorgabe.titel);
      textKnopf(); schritt(); zeichnen(); bildchenBald();
    };
    if (ST) teil.sticker = G.stickerwahl($("#st-sticker"), { anlass: anlassJetzt(new Date()) || ST.KATALOG[0].anlass, emoji: true, zuletzt: EMOJI_ZULETZT, wisch: true, rand: 12, sticker: stickerSetzen });   // Gruppen als Streifen zum Wischen (Mario, Handy-Test 0.1.170), Wischleiste (Karte #132)
    stickerGrenze();
    function zielZeigen() {
      Array.prototype.forEach.call(d.querySelectorAll("#st-ziel button"), function (b) { var an = b.dataset.z === wahl.ziel; b.classList.toggle("gs-an", an); b.setAttribute("aria-pressed", an); });
    }
    $("#st-ziel").onclick = function (ev) { var b = ev.target.closest("button"); if (!b) return; wahl.ziel = b.dataset.z; merkenAllgemein(); zielZeigen(); schritt(); zeichnen(); };
    zielZeigen();
    // alle Teile auf den Stand bringen (nach ↶ ↷ und „Neu beginnen“); setzen() meldet nichts zurück
    function teileZeigen() {
      teil.vorlagen.setzen(wahl.vorlage); teil.vorlagen.pruefen(); jeZeigen();
      teil.stile.setzen(wahl.stil); teil.schriften.setzen(schriftJetzt()); teil.logo.setzen(wahl.logo); teil.darstellung.setzen(wahl.einpassen);
      if (teil.fotoreihe) teil.fotoreihe.setzen(gewaehlt());
      teil.texte.setzen(texte()); schriftProbe(texte().titel); textKnopf(); zielZeigen(); stickerGrenze();
    }

    // ---- „Fotos je Bild“ und „Anordnung“ (Thema Vorlage, wie Imagiclique), Bild x von n (Karte #182) ----
    function jeZeigen() {
      var n = anzahl(), v = wahl.vorlage, mehr = V.MULTI[v], zeigen = n > 1 && (v === "collage" || !!mehr), box = $("#st-je");
      if (!box) return;
      box.hidden = !zeigen; if (!zeigen) return;
      var k = fotosJeBild(v, wahl.je, n), von = mehr ? 1 : 2, bis = mehr ? Math.min(mehr, n) : Math.min(MAX_COLLAGE, n), knoepfe = $("#st-je-knoepfe");
      knoepfe.textContent = "";
      for (var i = von; i <= bis; i++) (function (zahl) {
        var b = d.ownerDocument.createElement("button");
        b.type = "button"; b.className = "gs-knopf" + (zahl === k ? " gs-an" : ""); b.textContent = String(zahl);
        b.setAttribute("aria-label", zahl === 1 ? "1 Foto" : zahl + " Fotos"); b.setAttribute("aria-pressed", zahl === k ? "true" : "false"); b.dataset.je = String(zahl);
        b.onclick = function () { wahl.je = zahl; wahl.lay = null; bildNr = 0; jeZeigen(); schritt(); zeichnen(); bildchenBald(); };
        knoepfe.appendChild(b);
      })(i);
      var z = bildZahl();
      $("#st-je-hinweis").textContent = z > 1 ? n + " Fotos ergeben " + z + " Bilder. Blättern mit ‹ und › im Bild." : "Alle " + n + " Fotos kommen auf ein Bild.";
      // Anordnung der Collage (kleine Schemabilder wie in Imagiclique)
      var lis = v === "collage" ? V.COLLAGES[k] : null, lt = $("#st-lay-teil"), lb = $("#st-lay");
      lt.hidden = !(lis && lis.length > 1); lb.textContent = "";
      if (lt.hidden) return;
      var aktuell = wahl.lay != null && wahl.lay < lis.length ? wahl.lay : 0;
      lis.forEach(function (l, i) {
        var b = d.ownerDocument.createElement("button"), kasten = d.ownerDocument.createElement("span");
        b.type = "button"; b.className = "gs-knopf st-layknopf" + (i === aktuell ? " gs-an" : ""); b.title = l.n; b.setAttribute("aria-label", l.n); b.setAttribute("aria-pressed", i === aktuell ? "true" : "false");
        kasten.className = "st-laykasten";
        l.c.forEach(function (c) {
          var zelle = d.ownerDocument.createElement("i");
          zelle.style.cssText = "left:" + c[0] * 100 + "%;top:" + c[1] * 100 + "%;width:" + c[2] * 100 + "%;height:" + c[3] * 100 + "%";
          kasten.appendChild(zelle);
        });
        b.appendChild(kasten);
        b.onclick = function () { wahl.lay = i; jeZeigen(); schritt(); zeichnen(); bildchenBald(); };
        lb.appendChild(b);
      });
    }
    // Pfeile ‹ › und „Bild x von n“ (arbeitsflaeche blaettern/seite)
    function blattZeigen() { if (flaeche && flaeche.seite) flaeche.seite(bildNr + 1, bildZahl()); }
    function bildWechseln(r) {
      var n = bildZahl(); if (n < 2) return;
      bildNr = ((bildNr + r) % n + n) % n;
      if (bedienung) bedienung.waehlen(null);
      zeichnen();
    }
    function platzTauschen(a, b) {
      var ia = reihe.indexOf(a), ib = reihe.indexOf(b); if (ia < 0 || ib < 0) return;
      reihe[ia] = b; reihe[ib] = a;
      var la = lageVon(a), lb = lageVon(b);   // frei angeordnet: die Plätze tauschen mit
      if (la || lb) { lageSetzen(a, lb); lageSetzen(b, la); }
      if (teil.fotoreihe) teil.fotoreihe.setzen(gewaehlt());
      schritt();
    }

    // ---- Arbeitsfläche: Kopf, Bild, Leiste, Themen ----
    // Handy hochkant: Leiste grau mit Hinweis „Tippe oben auf …“ und nur die gewählte Art unten (vorschau 1.7.1, Karten #180 und #181); sonst wie bisher
    function anordnungGewechselt(s) {
      if (!bedienung) return;
      if (bedienung.ohneAuswahl) bedienung.ohneAuswahl(s.stufe === "handy" && !s.quer ? "hinweis" : "grau");
      if (bedienung.nurArt) bedienung.nurArt(s.stufe === "handy");
    }
    flaeche = AF.aufbauen($("#st-flaeche"), {
      kopf: $("#st-kopf"), bild: $("#st-buehne"), verhaeltnis: 9 / 16, leiste: $("#st-foto-wahl"),
      themen: { bild: THEMEN.map(function (t) { return { id: t.id, name: t.name, symbol: t.symbol, element: $("#st-t-" + t.id) }; }) },
      zustand: "bild", thema: fotos.length ? "vorlage" : "text",
      feld: { hoehe: 214 }, pc: "reiter",   // festes Feld am Handy (das Bild springt nicht), Reiter am PC (Karte #132, wie Imagiclique #125)
      blaettern: { zurueck: function () { bildWechseln(-1); }, weiter: function () { bildWechseln(1); } },   // Bild x von n (Karte #182)
      klappen: "dreieck", imBild: true,   // Dreieck oben rechts im Bild, Pfeile ‹ › und „Bild x von n“ im Bild (arbeitsflaeche 1.6.1, Karte #180)
      anordnung: function (s) { anordnungGewechselt(s); },
      texte: { werkzeuge: "Einstellungen des Statusbilds", feld: "Einstellungen" },
      wechsel: function (s) {
        // erst umschalten, die gewählte Kachel erst nach dem nächsten Bild in die Mitte holen; ein reiner Themenwechsel zeichnet nichts neu (Lehre aus #125)
        var nr = ++themaPlan;
        requestAnimationFrame(function () { requestAnimationFrame(function () {
          if (nr !== themaPlan || zu) return;
          if (s.thema === "vorlage") teil.vorlagen.zeigen(); else if (s.thema === "stil") { teil.stile.zeigen && teil.stile.zeigen(); teil.schriften.zeigen(); }
        }); });
        // wie Imagiclique: ein Thema öffnen (anderes Thema oder wieder aufgeklappt) hebt die Auswahl im Bild auf, das Feld zeigt seine Einstellungen
        if (s.stufe !== "pc" && !s.zu && (s.thema !== themaZuletzt.thema || themaZuletzt.zu) && bedienung && (bedienung.aktiv() != null || bedienung.ziel() !== "fotos")) {
          bedienung.ziel("fotos"); if (bedienung.aktiv() != null) bedienung.waehlen(null);
        }
        themaZuletzt = { thema: s.thema, zu: s.zu };
      }
    });

    // ---- Im Bild antippen und ziehen (Baustein vorschau, feste Leiste) ----
    var cv = $("#st-bild");
    bedienung = VS.bedienen(cv, {
      vorlagen: V,
      felder: function () { return felder; },
      nr: function (f) { return felderNr[f.i]; },
      bild: function (nr) { return bilder[nr]; },
      ausschnitt: function (nr) { return aus[nr] || null; },
      ausschnittSetzen: function (nr, a) { if (a) aus[nr] = a; else delete aus[nr]; },
      ausschnittAn: function () { return wahl.einpassen !== "ganz"; },
      ausschnittEigen: function (nr) { return !!aus[nr]; },
      tauschen: platzTauschen,
      neuZeichnen: function () { zeichnen(); bildchenBald(); },
      fest: true, nurArt: true, ohneAuswahl: "grau",
      text: { bei: function (p) { return G.textBei(textOrte, p); }, waehlen: function (art) { flaeche.zu(false); flaeche.zustand("bild", "text"); teil.texte.fokus(art); } },
      sticker: ST ? {
        teile: stickerTeile,
        setzen: function (i, l) { var s = sticker[i]; if (s) { s.x = l.x * cv.width; s.y = l.y * cv.height; s.g = l.s * cv.width; s.r = l.r; } },
        ebene: function (i, vorn) {
          var s = sticker.splice(i, 1)[0]; if (!s) return;
          if (vorn) sticker.push(s); else sticker.unshift(s);
          return vorn ? sticker.length - 1 : 0;
        },
        entfernen: function (i) { sticker.splice(i, 1); stickerGrenze(); }
      } : null,
      teile: function () { return teile; },
      lage: lageVon,
      lageSetzen: lageSetzen,
      leiste: $("#st-foto-wahl"),
      texte: { festKeins: "Tippe auf ein Foto, einen Sticker, eine Karte oder den Text." }
    });
    anordnungGewechselt(flaeche.stand());
    var feld = $("#st-flaeche .af-feld"); if (feld) rollenHalten(feld, feld, function () { return flaeche.stand().thema; });
    jeZeigen(); blattZeigen();

    // ---- ↶ ↷ (Baustein verlauf), je Ereignis bzw. Tag, solange das Fenster offen ist ----
    verlauf = VL.erstellen({
      lesen: function () { return { s: stand(), stil: wahl.stil, ziel: wahl.ziel, logo: wahl.logo }; },
      schreiben: function (x) {
        anwenden(x.s); wahl.stil = x.stil; wahl.ziel = x.ziel; wahl.logo = x.logo; merkenAllgemein();
        if (bedienung) bedienung.waehlen(null);
        teileZeigen(); zeichnen(); bildchenBald();
      },
      aenderung: function (z) { $("#st-zurueck").disabled = !z.zurueck; $("#st-vor").disabled = !z.vor; }
    });
    if (eingebettet) d.statusVerlauf = verlauf; else verlauf.tasten(d);   // eingebettet: die Gruppen-Ansicht hört einmal für alle
    $("#st-zurueck").onclick = function () { verlauf.zurueck(); };
    $("#st-vor").onclick = function () { verlauf.vor(); };

    // alle Bilder der Gruppe als JPEG (eins je Bild), ohne Auswahlrahmen; danach steht wieder das Bild von vorher im Fenster
    function bildBlobs() {
      sauber = true;
      var vor = bildNr, zahl = bildZahl(), liste = [], k = 0;
      function weiter() {
        if (k >= zahl) return Promise.resolve();
        bildNr = k;
        return zeichnen().then(function () { return new Promise(function (ok) { $("#st-bild").toBlob(ok, "image/jpeg", .9); }); }).then(function (b) { liste.push(b); k++; return weiter(); });
      }
      function zurueck() { sauber = false; bildNr = vor; return zeichnen(); }
      return weiter().then(function () { return zurueck().then(function () { return liste; }); }, function (e) { return zurueck().then(function () { throw e; }); });
    }
    var name = dateiname(o);
    // teilen, direkt senden oder speichern: ein Bild wie bisher, mehrere über die Sammel-Wege der App (sonst nacheinander)
    function ausgeben(art, bl) {
      var einzel = { teilen: o.teilen, direkt: o.direkt, speichern: o.speichern }[art], alle = { teilen: o.teilenAlle, direkt: o.direktAlle, speichern: o.speichernAlle }[art];
      var nm = bl.map(function (b, i) { return bl.length > 1 ? dateiname(o, i + 1) : name; });
      if (bl.length === 1) return Promise.resolve(einzel(bl[0], nm[0]));
      if (alle) return Promise.resolve(alle(bl, nm));
      return bl.reduce(function (kette, b, i) { return kette.then(function (r) { return r === "abgebrochen" ? r : einzel(b, nm[i]); }); }, Promise.resolve());
    }
    var fertigOk = null, beendet = false, fremd = false;   // fremd: das Fenster gehört schon einer neuen Sitzung
    function schliessen(erg) { if (eingebettet) aufraeumen(erg); else d.close(erg); }
    // Sofort zeigen, dass etwas passiert: Die Bilder in voller Größe zu zeichnen dauert am Handy einige Sekunden (Karte #170, B21).
    // Ein zweiter Tipp währenddessen tut nichts.
    var amAusgeben = false;
    function vorbereiten(art) {
      if (amAusgeben) return new Promise(function () { /* der erste Tipp läuft noch */ });
      var D = wurzel.ImagicosmosDesign, ende = function () { amAusgeben = false; if (D) D.arbeitEnde(); };
      amAusgeben = true;
      if (D) D.arbeit(bildZahl() > 1 ? "Die Statusbilder werden vorbereitet …" : "Das Statusbild wird vorbereitet …");
      return new Promise(nachDemZeichnen).then(bildBlobs).then(function (bl) { return ausgeben(art, bl); })
        .then(function (r) { ende(); return r; }, function (e) { ende(); throw e; });
    }
    $("#st-teilen").onclick = function () {
      vorbereiten("teilen").then(function (r) { if (r !== "abgebrochen") { TEILTAGE.merken(); schliessen(gruppe ? "gesendet" : "ja"); } })
        .catch(function (e) { if (o.melden) o.melden((e && e.message) || "Teilen hat nicht geklappt.", "fehler"); });
    };
    if (o.direkt) $("#st-direkt").onclick = function () {
      vorbereiten("direkt").then(function () { TEILTAGE.merken(); schliessen(gruppe ? "gesendet" : "ja"); })
        .catch(function (e) { if (o.melden) o.melden((e && e.message) || "Teilen hat nicht geklappt.", "fehler"); });
    };
    if (o.weiter) $("#st-imagiclique").onclick = function () {
      var gew = gewaehlt().map(function (i) { return fotos[i]; });
      // Titel und Text wie im Bild, auch selbst geänderte (Mario, 3.12.2026, Handy-Test 0.1.141)
      var t = texte();
      o.weiter(gew.length ? gew : fotos, Object.assign({}, o, { titel: t.titel, text: t.text })).then(function (r) { if (r !== "abgebrochen") schliessen("ja"); })
        .catch(function (e) { if (o.melden) o.melden((e && e.message) || "Die Übergabe an Imagiclique hat nicht geklappt.", "fehler"); });
    };
    $("#st-speichern").onclick = function () {
      vorbereiten("speichern").then(function () { TEILTAGE.merken(); schliessen(gruppe ? "gespeichert" : "ja"); })
        .catch(function (e) { if (o.melden) o.melden((e && e.message) || "Speichern hat nicht geklappt.", "fehler"); });
    };
    $("#st-nein").onclick = function () { schliessen(gruppe ? "zurueck" : "nein"); };
    if (gruppe) {
      $("#st-fertig").onclick = function () { schliessen("fertig"); };
      $("#st-senden").onclick = function () {   // die Anzeige beendet statusgruppen.js, sobald „Senden“ zu sehen ist
        if (amAusgeben) return;
        amAusgeben = true;
        if (wurzel.ImagicosmosDesign) wurzel.ImagicosmosDesign.arbeit("Senden wird geöffnet …");
        nachDemZeichnen(function () { schliessen("senden"); });
      };
    }
    $("#st-vergessen").onclick = function () {
      if (bedienung) bedienung.waehlen(null);
      zuruecksetzen(); teileZeigen(); $("#st-gemerkt").hidden = true; schritt(); zeichnen(); bildchenBald();
    };

    function aufraeumen(erg) {
      if (beendet) return; beendet = true;
      zu = true; clearTimeout(bildchenUhr);
      var jetzt = JSON.stringify(stand());
      if (o.merken && jetzt !== anfangStand) { try { o.merken(jetzt === standardStand ? null : JSON.parse(jetzt)); } catch (e) { /* Merken ist nur ein Zusatz */ } }
      try { if (bedienung) bedienung.loesen(); if (flaeche) flaeche.loesen(); } catch (e) { /* schon weg */ }
      if (!fremd) {
        d.statusZustand = null; d.statusEnde = null; d.statusVerlauf = null; d.innerHTML = "";
        if (!eingebettet) d.classList.remove("st-fenster");
      }
      fertigOk(erg);
    }
    return new Promise(function (ok) {
      fertigOk = ok;
      if (eingebettet) d.statusEnde = aufraeumen;
      else {
        // „close“ kommt erst einen Augenblick nach close(); gehört das Fenster dann schon einer neuen Sitzung, nur noch merken (Auftrag 58)
        var sitzung = {}; d.statusSitzung = sitzung; d.returnValue = "nein"; d.onclose = null;
        var beimSchliessen = function () {
          if (d.open && d.statusSitzung === sitzung) return;
          d.removeEventListener("close", beimSchliessen);
          fremd = d.statusSitzung !== sitzung; aufraeumen(d.returnValue);
        };
        d.addEventListener("close", beimSchliessen);
      }
      if (!d.open) d.showModal();
      if (o.rundgang) setTimeout(o.rundgang, 0);
      // erst jetzt ist das Fenster sichtbar: Arbeitsfläche messen und das erste Thema zeigen
      flaeche.messen(); flaeche.zustand("bild", fotos.length ? "vorlage" : "text");
      // Fotos laden, dann die Fotoreihe mit Bildchen füllen und zeichnen
      var adressen = [];
      Promise.all(fotos.map(function (f, i) {
        return Promise.resolve(o.bild(f.datei)).then(function (url) { adressen[i] = url || ""; return bildLaden(url); }).then(function (im) { bilder[i] = im; });
      })).then(function () {
        if (zu) return;
        if (teil.fotoreihe) teil.fotoreihe.fotos(fotos.map(function (f, i) { return { bild: adressen[i], name: f.text || "Foto " + (i + 1) }; }), gewaehlt());
        return zeichnen();
      }).then(function () { if (!zu) { teil.vorlagen.neu(); verlauf.neu(); } });
      zeichnen().then(function () { if (!zu) verlauf.neu(); });
    });
  }

  wurzel.ImagicruiseStatus = { oeffnen: oeffnen, nachDemZeichnen: nachDemZeichnen, rollenHalten: rollenHalten, zeichnen: zeichnen, bild: bild, bilder: bilder, bilderZahl: bilderZahl, bilderPlan: bilderPlan, dateiname: dateiname, NAMEN: NAMEN, geteilt: function () { TEILTAGE.merken(); }, FREI_AB: FREI_AB, VORLAGEN: VORLAGEN, STICKER_MAX: STICKER_MAX, anlassJetzt: anlassJetzt, THEMEN: THEMEN };
})(typeof globalThis !== "undefined" ? globalThis : this);
