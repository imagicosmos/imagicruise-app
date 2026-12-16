// Baustein „einwilligung“ – Fotos mit Personen nicht ohne Bestätigung veröffentlichen (Karte #167, Schwester von #166).
// Bevor Fotos für andere sichtbar werden (Reisebericht, Zeitreise, Web-Album, Status), zeigt das Fenster „Personen auf X Fotos“
// alle Fotos, auf denen Personen zu sehen sind oder sein könnten. Je Foto: Gesichter unscharf machen (vorgewählt), Weglassen
// oder „Alle sind einverstanden“ (= Einwilligung bestätigt). Nur OB Personen zu sehen sind, nie WER.
// Seit 1.1.0 (Karte #173): der sichere Weg steht vorn, „Trotzdem so veröffentlichen“ unten klein mit Rückfrage, auf Wunsch
// „Fertig und teilen“ (Option teilen). Die Werte der Wahlen ("veroeffentlichen", "weichzeichnen", "weglassen") bleiben.
//
// Braucht (Abhängigkeiten): Baustein ki ab 1.5.0 (ki-personen.js: Erkennung lesen, prüfen, Nachprüfung, fertige Blobs),
// bildbearbeitung ab 1.4.0 (weiche Unschärfe ab 1.5.0), Aussehen aus design. Am PC und in der Web-App dazu personenerkennung.
// Die Logik zum Prüfen und Weichzeichnen steht nur in ki-personen.js; hier stehen Einstellung, Einwilligung und das Fenster.
//
// Grundsätze: Jeder Fehler heißt weglassen bzw. nichts veröffentlichen (Ergebnis null). Bei „Streng“ geht nichts Erkennbares ohne
// Wahl raus. Kaputte Daten (Einstellung, Bestätigungen, Wahl, Erkennung) führen nie zum Durchlass. Fotos ohne id: Schlüssel „#Platz“.
//
// Im Browser: window.ImagicosmosEinwilligung (Aussehen einwilligung.css). Unter Node (Tests): require(), dort gehen alle Rechenteile.
(function (wurzel) {
  "use strict";
  var VERSION = "1.1.0";

  // ---------- Einstellung „Fotos mit Personen veröffentlichen“ (speichern macht die App) ----------
  var TITEL = "Fotos mit Personen veröffentlichen";
  // Vorgabe je Ort (Marios Entscheidung, Karte #167): Streng für Reisebericht, Zeitreise und Web-Album, Hinweis für den Status
  var VORGABEN = { reisebericht: "streng", zeitreise: "streng", webalbum: "streng", status: "hinweis" };
  var ORTE = { reisebericht: "Reisebericht", zeitreise: "Zeitreise", webalbum: "Web-Album", status: "Status" };
  var VORGABE = "streng";          // für Orte ohne eigene Vorgabe
  var STUFEN = [
    { wert: "streng", name: "Streng", text: "Ohne deine Wahl für jedes Foto mit Personen wird nichts veröffentlicht.",
      vorgabeFuer: ["reisebericht", "zeitreise", "webalbum"] },
    { wert: "hinweis", name: "Hinweis", text: "Du siehst die Fotos mit Personen vorher und kannst trotzdem alles so veröffentlichen.",
      vorgabeFuer: ["status"] },
    { wert: "aus", name: "Aus", text: "Keine Prüfung. Fotos mit Personen werden ohne Nachfrage veröffentlicht.", vorgabeFuer: [] }
  ];
  var AUS_HINWEIS = "Ohne Prüfung werden auch Fotos, auf denen man Personen erkennt, ohne Nachfrage veröffentlicht. " +
    "Schalte das nur aus, wenn alle Personen auf deinen Fotos damit einverstanden sind.";

  var WAHLEN = ["veroeffentlichen", "weichzeichnen", "weglassen"];
  var WAHL_NAMEN = { veroeffentlichen: "Alle sind einverstanden", weichzeichnen: "Gesichter unscharf machen", weglassen: "Weglassen" };
  // Reihenfolge im Fenster (seit 1.1.0): der sichere Weg zuerst, „Alle sind einverstanden“ zuletzt
  var WAHL_REIHENFOLGE = ["weichzeichnen", "weglassen", "veroeffentlichen"];
  var STAND_TEXTE = {
    erkennbar: "Personen erkannt",
    unsicher: "Person erkannt, aber nicht jedes Gesicht gefunden",
    ungeprueft: "Vielleicht mit Personen (nicht geprüft)",
    "nicht-lesbar": "Vielleicht mit Personen (ließ sich nicht prüfen)"
  };
  var TEXTE = {
    pruefen: "Fotos werden auf Personen geprüft …",
    vorbereiten: "Fotos werden vorbereitet …",
    einleitung: "Auf diesen Fotos sind Personen zu sehen oder vielleicht zu sehen. Wähle für jedes Foto, was passieren soll.",
    erklaerung: "„Alle sind einverstanden“ heißt: Alle Personen auf dem Foto sind mit dem Veröffentlichen einverstanden. Das wird für dieses Foto gemerkt.",
    hinweisStufe: "Du kannst die Prüfung auch überspringen. Dann werden alle Fotos so veröffentlicht, wie sie sind.",
    fuerAlle: "Für alle",
    keinGesicht: "Unscharf machen geht hier nicht, weil kein Gesicht gefunden wurde.",
    nichtLesbar: "Bild nicht lesbar, wird weggelassen.",
    fertig: "Fertig",
    fertigTeilen: "Fertig und teilen",
    abbrechen: "Abbrechen",
    trotzdem: "Trotzdem so veröffentlichen",
    trotzdemFrage: "Wirklich alle Fotos so veröffentlichen, wie sie sind? Gesichter bleiben erkennbar, und es gilt nicht als Einverständnis.",
    trotzdemJa: "Ja, so veröffentlichen",
    trotzdemNein: "Nein, zurück",
    teilen: "Das Teilen-Fenster wird geöffnet …",
    teilenNochmal: "Die Fotos sind fertig. Tippe auf „Jetzt teilen“, dann öffnet sich das Teilen-Fenster.",
    jetztTeilen: "Jetzt teilen",
    keins: "Keins dieser Fotos wird veröffentlicht.",
    fehler: "Die Fotos ließen sich nicht vorbereiten. Es wurde nichts veröffentlicht.",
    datenschutz: "Geprüft wird nur, ob Personen zu sehen sind, nie wer. Die Prüfung läuft auf diesem Gerät.",
    zuruecknehmen: "Einwilligung zurücknehmen"
  };

  function eigen(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
  function stufeGueltig(s) { return STUFEN.some(function (x) { return x.wert === s; }); }
  // Vorgabe für einen Ort ("reisebericht", "zeitreise", "webalbum", "status"); unbekannt = streng
  function vorgabeFuer(ort) { return typeof ort === "string" && eigen(VORGABEN, ort) ? VORGABEN[ort] : VORGABE; }
  // Gespeicherte Stufe → gültige Stufe. Nichts gespeichert (undefined, null, "") = Vorgabe des Orts; Unbrauchbares = streng.
  function stufeSauber(s, ort) {
    if (stufeGueltig(s)) return s;
    if (s === undefined || s === null || s === "") return vorgabeFuer(ort);
    return "streng";
  }
  function stufeVon(s, ort) { s = stufeSauber(s, ort); return STUFEN.filter(function (x) { return x.wert === s; })[0]; }
  // Text für den einmaligen Hinweis beim Ausschalten, sonst null. Anzeigen macht die App (z. B. mit der Rückfrage aus design).
  function ausschaltHinweis(alt, neu) { return neu === "aus" && alt !== "aus" ? AUS_HINWEIS : null; }

  // ---------- Einwilligung je Foto (speichern macht die App, z. B. { "<id>": "2026-12-13" }) ----------
  function zwei(n) { return (n < 10 ? "0" : "") + n; }
  function datumAus(d) { return d.getFullYear() + "-" + zwei(d.getMonth() + 1) + "-" + zwei(d.getDate()); }
  // Datum → "JJJJ-MM-TT" oder null (unbrauchbar). Erlaubt: Text, der mit einem gültigen Kalendertag beginnt, oder ein gültiges Date.
  function datumSauber(d) {
    if (d instanceof Date) return isNaN(d.getTime()) ? null : datumAus(d);
    if (typeof d !== "string") return null;
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(d.trim());
    if (!m) return null;
    var j = +m[1], mo = +m[2], t = +m[3], x = new Date(j, mo - 1, t);
    if (j < 2000 || x.getFullYear() !== j || x.getMonth() !== mo - 1 || x.getDate() !== t) return null;
    return m[1] + "-" + m[2] + "-" + m[3];
  }
  function heute(o) { return datumSauber(o && o.heute) || datumAus(new Date()); }
  // Bestätigungen der App (Objekt oder JSON-Text) → sauberes Objekt { "<id>": "JJJJ-MM-TT" }; Kaputtes fällt weg (= nicht bestätigt)
  function bestaetigungenLesen(b) {
    if (typeof b === "string") { try { b = JSON.parse(b); } catch (e) { return {}; } }
    var aus = {};
    if (!b || typeof b !== "object" || Array.isArray(b)) return aus;
    Object.keys(b).forEach(function (k) { var d = datumSauber(b[k]); if (d && k !== "" && k.charAt(0) !== "#") aus[k] = d; });
    return aus;
  }
  // Datum der Einwilligung für ein Foto oder null. Nur echte ids (Fotos ohne id haben keine gespeicherte Einwilligung).
  function bestaetigtAm(b, id) {
    if (id === undefined || id === null) return null;
    var s = bestaetigungenLesen(b);
    return eigen(s, String(id)) ? s[String(id)] : null;
  }
  // Text für die Foto-Infos: „Einwilligung bestätigt am 13.12.2026“ (aus dem Datum), "" bei unbrauchbarem Datum
  function bestaetigtText(datum) {
    var d = datumSauber(datum);
    if (!d) return "";
    return "Einwilligung bestätigt am " + d.slice(8, 10) + "." + d.slice(5, 7) + "." + d.slice(0, 4);
  }
  // Einwilligung zurücknehmen: neues Objekt ohne dieses Foto (das alte bleibt unverändert)
  function zuruecknehmen(b, id) { var s = bestaetigungenLesen(b); delete s[String(id)]; return s; }
  // Alte und neue Bestätigungen zusammen (neue gewinnen)
  function zusammenfuehren(b, neu) {
    var s = bestaetigungenLesen(b), n = bestaetigungenLesen(neu);
    Object.keys(n).forEach(function (k) { s[k] = n[k]; });
    return s;
  }

  // ---------- Entscheiden (ohne Bilder, unter Node testbar) ----------
  var KI_AKTION = { unveraendert: "unveraendert", weichzeichnen: "verpixeln", weglassen: "weglassen" };
  var AKTION_VON_WAHL = { veroeffentlichen: "unveraendert", weichzeichnen: "weichzeichnen", weglassen: "weglassen" };
  // Ein Foto. stand und gesichter aus ki-personen pruefen(); o = { stufe, bestaetigtAm (Datum oder null), wahl, uebersprungen }
  // → { stand, gesichter, imFenster, moeglich, vorgabe, wahl, aktion ("unveraendert" | "weichzeichnen" | "weglassen"), grund, text, bestaetigtAm }
  function entscheiden(stand, gesichter, o) {
    o = o || {};
    gesichter = Array.isArray(gesichter) ? gesichter : [];
    var stufe = stufeSauber(o.stufe), datum = datumSauber(o.bestaetigtAm);
    var e = { stand: stand, gesichter: gesichter, imFenster: false, moeglich: [], vorgabe: null, wahl: null, aktion: "unveraendert",
      grund: stand, text: "", bestaetigtAm: datum };
    if (stufe === "aus") { e.grund = "aus"; e.text = "Ohne Prüfung veröffentlicht"; return e; }
    if (datum) { e.grund = "bestaetigt"; e.text = bestaetigtText(datum); return e; }
    if (stand === "ohne") { e.text = "Keine Personen erkannt"; return e; }
    if (stand === "nicht-erkennbar") { e.text = "Personen nicht erkennbar (sehr klein)"; return e; }
    // erkennbar, unsicher, ungeprüft, nicht lesbar und alles Unbekannte: ins Fenster
    e.imFenster = true;
    e.moeglich = gesichter.length ? ["veroeffentlichen", "weichzeichnen", "weglassen"] : ["veroeffentlichen", "weglassen"];
    // vorgewählt: weichzeichnen, wo die Erkennung sicher ist; sonst würde Weichzeichnen nicht jede Person treffen → weglassen
    e.vorgabe = stand === "erkennbar" && gesichter.length ? "weichzeichnen" : "weglassen";
    e.wahl = typeof o.wahl === "string" && e.moeglich.indexOf(o.wahl) >= 0 ? o.wahl : e.vorgabe;
    if (o.uebersprungen) { e.aktion = "unveraendert"; e.grund = "uebersprungen"; e.text = "Trotzdem so veröffentlicht"; return e; }
    e.aktion = AKTION_VON_WAHL[e.wahl];
    e.grund = "wahl";
    e.text = e.wahl === "veroeffentlichen" ? "Veröffentlicht, alle sind einverstanden" :
      e.wahl === "weichzeichnen" ? "Gesichter unscharf gemacht" : "Weggelassen";
    return e;
  }
  function wahlSauber(w) { return w && typeof w === "object" && !Array.isArray(w) ? w : {}; }
  function idVon(foto, i) { return foto && foto.id != null ? String(foto.id) : "#" + i; }
  function hatId(foto) { return !!(foto && foto.id != null); }
  // ids, die in der Liste mehr als einmal vorkommen. Solche Fotos nutzen keine gespeicherte Einwilligung und bekommen keine neue
  // (sonst gälte die Wahl für ein Foto auch für das andere). Intern wird nie über die id gerechnet, sondern über den Platz.
  function doppelteIds(fotos) {
    var zahl = {}, aus = {};
    fotos.forEach(function (f) { if (hatId(f)) { var k = String(f.id); zahl[k] = (zahl[k] || 0) + 1; if (zahl[k] > 1) aus[k] = true; } });
    return aus;
  }
  function einwilligungMoeglich(f, doppelt) { return hatId(f) && !doppelt[String(f.id)]; }

  // ---------- ki-personen.js und bildbearbeitung ----------
  function versionAb(v, mind) {
    var a = String(v || "0").split(".").map(Number), b = mind.split(".").map(Number);
    for (var i = 0; i < 3; i++) { if ((a[i] || 0) !== b[i]) return (a[i] || 0) > b[i]; }
    return true;
  }
  function kp() {
    var K = wurzel.ImagicosmosKiPersonen;
    if (!K && typeof require === "function") {
      try { K = require("./ki-personen.js"); } catch (e) { try { K = require("../ki/ki-personen.js"); } catch (e2) { K = null; } }
    }
    if (!K || typeof K.pruefen !== "function" || typeof K.vorbereiten !== "function" || typeof K.fuerKi !== "function" || !versionAb(K.VERSION, "1.5.0"))
      throw new Error("„Fotos mit Personen veröffentlichen“ braucht den Baustein ki ab 1.5.0 (ki-personen.js vor einwilligung.js laden).");
    return K;
  }
  function bb() {
    var B = wurzel.ImagicosmosBildBearbeitung;
    if (!B || typeof B.verpixeln !== "function") throw new Error("„Fotos mit Personen veröffentlichen“ braucht den Baustein bildbearbeitung ab 1.4.0 (bild-bearbeitung.js vor einwilligung.js laden).");
    return B;
  }

  // Liste ohne Bilder (unter Node testbar). fotos = [{ id, breite, hoehe, erkennung? }],
  // o = { stufe, ort, erkennungen ({ id: erkennung } oder Funktion), bestaetigungen, wahl ({ id: Wahl }), grenze, uebersprungen }
  function liste(fotos, o) {
    o = o || {};
    fotos = Array.isArray(fotos) ? fotos : [];
    var stufe = stufeSauber(o.stufe, o.ort), wahl = wahlSauber(o.wahl), b = bestaetigungenLesen(o.bestaetigungen);
    var K = stufe === "aus" ? null : kp();
    var st = K ? K.liste(fotos, { stufe: "frei", erkennungen: o.erkennungen, grenze: o.grenze }) : [];
    var doppelt = doppelteIds(fotos);
    return fotos.map(function (f, i) {
      var id = idVon(f, i), s = st[i] || { stand: "ungeprueft", gesichter: [] };
      var e = entscheiden(s.stand, s.gesichter, { stufe: stufe, bestaetigtAm: einwilligungMoeglich(f, doppelt) ? bestaetigtAm(b, id) : null, wahl: wahl[id], uebersprungen: o.uebersprungen });
      e.id = id; e.foto = f; e.doppelt = !!(hatId(f) && doppelt[id]);
      return e;
    });
  }

  // Plan aus vorbereiteten Einträgen (ki-personen vorbereiten: [{ foto, i, quelle, erkennung }])
  function masseVon(q, f) {
    return { breite: (q && (q.naturalWidth || q.width)) || (f && f.breite), hoehe: (q && (q.naturalHeight || q.height)) || (f && f.hoehe) };
  }
  // wahl ist hier nach Platz geschlüsselt ("#0", "#1" …), nicht nach der id der App (die kann doppelt sein)
  function planFuer(eintraege, K, stufe, o, wahl, b, uebersprungen) {
    var doppelt = doppelteIds(eintraege.map(function (t) { return t.foto; }));
    return eintraege.map(function (t, platz) {
      var f = t.foto, id = idVon(f, t.i), schluessel = "#" + platz;
      var p = stufe === "aus" ? { stand: "ungeprueft", gesichter: [] } : K.pruefen(t.erkennung, masseVon(t.quelle, f), { grenze: o.grenze });
      var e = entscheiden(p.stand, p.gesichter, { stufe: stufe, bestaetigtAm: einwilligungMoeglich(f, doppelt) ? bestaetigtAm(b, id) : null, wahl: wahl[schluessel], uebersprungen: uebersprungen });
      e.id = id; e.schluessel = schluessel; e.einwilligung = einwilligungMoeglich(f, doppelt);
      e.foto = f; e.i = t.i; e.quelle = t.quelle; e.erkennung = t.erkennung;
      return e;
    });
  }
  function ohneBilder(plan) {
    return plan.map(function (e) {
      return { id: e.id, foto: e.foto, stand: e.stand, imFenster: e.imFenster, wahl: e.wahl, aktion: e.aktion, grund: e.grund, text: e.text, bestaetigtAm: e.bestaetigtAm };
    });
  }
  // Fertige Bilder über ki-personen fuerKi (dieselbe Unschärfe wie für die KI). Jede Abweichung vom Plan → weglassen.
  // An fuerKi gehen die Fotos ohne id, so rechnet ki mit den Platz-Schlüsseln "#0", "#1" … (eindeutig, auch bei doppelten ids der App).
  function bilderMachen(plan, K, o, stufe, uebersprungen) {
    var kiWahl = {}, nachPlatz = {};
    var kiFotos = plan.map(function (e) {
      kiWahl[e.schluessel] = KI_AKTION[e.aktion]; nachPlatz[e.schluessel] = e;
      var f = e.foto || {};
      return { bild: f.bild, breite: f.breite, hoehe: f.hoehe, erkennung: e.erkennung || null };
    });
    var opt = { stufe: "verpixeln", wahl: kiWahl, grenze: o.grenze, maxSeite: o.maxSeite, ausgabe: o.ausgabe, qualitaet: o.qualitaet,
      art: o.art, rand: o.rand, staerke: o.staerke, auslauf: o.auslauf, bloecke: o.bloecke };
    return K.fuerKi(kiFotos, opt).then(function (r) {
      var erledigt = {}, senden = [], weggelassen = [], bestaetigt = {}, tag = heute(o);
      var fehler = function (e) { return { id: e.id, foto: e.foto, grund: "fehler", text: "Weggelassen: Fehler beim Vorbereiten", platz: e.schluessel }; };
      ((r && r.senden) || []).forEach(function (s) {
        var e = s && eigen(nachPlatz, s.id) ? nachPlatz[s.id] : null;
        if (!e || erledigt[e.schluessel]) return;
        erledigt[e.schluessel] = true;
        if (e.aktion === "weglassen" || s.aktion !== kiWahl[e.schluessel] || !s.bild) { weggelassen.push(fehler(e)); return; }
        senden.push({ id: e.id, foto: e.foto, aktion: e.aktion, wahl: e.wahl, grund: e.grund, text: e.text, bild: s.bild, breite: s.breite, hoehe: s.hoehe, platz: e.schluessel });
        if (!uebersprungen && e.imFenster && e.wahl === "veroeffentlichen" && e.einwilligung) bestaetigt[e.id] = tag;
      });
      ((r && r.weggelassen) || []).forEach(function (w) {
        var e = w && eigen(nachPlatz, w.id) ? nachPlatz[w.id] : null;
        if (!e || erledigt[e.schluessel]) return;
        erledigt[e.schluessel] = true;
        var ohneBild = w.grund === "ohne-bild";
        weggelassen.push({ id: e.id, foto: e.foto, grund: ohneBild ? "ohne-bild" : e.grund, text: ohneBild ? "Weggelassen: Bild nicht lesbar" : e.text, platz: e.schluessel });
      });
      // was fuerKi nicht zurückgab, geht nicht raus
      plan.forEach(function (e) { if (!erledigt[e.schluessel]) weggelassen.push(fehler(e)); });
      // Schlussprüfung: jedes Foto genau einmal, sonst gar nichts (Ergebnis null)
      if (senden.length + weggelassen.length !== plan.length) throw new Error("einwilligung: Zahl der Fotos stimmt nicht, es geht nichts raus.");
      var nach = function (a, c) { return +a.platz.slice(1) - +c.platz.slice(1); };
      senden.sort(nach); weggelassen.sort(nach);
      senden.concat(weggelassen).forEach(function (x) { delete x.platz; });
      return { senden: senden, weggelassen: weggelassen, bestaetigt: bestaetigt, liste: ohneBilder(plan), stufe: stufe, uebersprungen: !!uebersprungen, geteilt: false };
    });
  }

  // ---------- Prüfen vor dem Veröffentlichen ----------
  var offen = null, fensterNr = 0;
  function melden(e) { if (wurzel.console && wurzel.console.error) wurzel.console.error(e); }

  // fotos = [{ id, bild (Blob, <img>, Zeichenfläche, ImageBitmap), breite?, hoehe?, erkennung? }]
  // o = { stufe, ort, erkennungen, erkenner, bestaetigungen, maxSeite, ausgabe, qualitaet, art, staerke, auslauf, grenze, nachpruefenZeit, heute, ziel, titel, teilen }
  //     teilen (ab 1.1.0): Funktion r => …; Knopf „Fertig und teilen“, der Baustein ruft teilen(r) im Schwung des Tipps auf (nur mit Fenster)
  // → Promise<{ senden, weggelassen, bestaetigt, liste, stufe, uebersprungen, geteilt } | null>; null = nichts veröffentlichen (abgebrochen oder Fehler).
  // Das Fenster erscheint nur, wenn ein Foto eine Wahl braucht; bei „Aus“ nie. Wird nie abgelehnt.
  function pruefen(fotos, o) {
    o = Object.assign({}, o || {});
    fotos = Array.isArray(fotos) ? fotos : [];
    return new Promise(function (fertig) {
      var K, stufe;
      try { K = kp(); bb(); stufe = stufeSauber(o.stufe, o.ort); } catch (e) { melden(e); fertig(null); return; }
      var b = bestaetigungenLesen(o.bestaetigungen);
      if (offen) offen.schliessen();
      if (stufe === "aus") {
        var leer = fotos.map(function (f, i) { return { foto: f, i: i, quelle: null, erkennung: null }; });
        bilderMachen(planFuer(leer, K, stufe, o, {}, b, false), K, o, stufe, false).then(fertig, function (e) { melden(e); fertig(null); });
        return;
      }
      var fenster = null, fertigGemeldet = false, abgebrochen = false;
      function ende(r) { if (fertigGemeldet) return; fertigGemeldet = true; fertig(r); }
      // dauert das Prüfen länger als 300 ms, erscheint das Fenster schon mit „Fotos werden auf Personen geprüft …“
      var zeit = setTimeout(function () {
        try { fenster = fensterBauen(fotos, o, K, stufe, b, function (r) { abgebrochen = !r; ende(r); }); }
        catch (e) { melden(e); abgebrochen = true; ende(null); }
      }, 300);
      var kiO = { erkennungen: o.erkennungen, erkenner: o.erkenner, grenze: o.grenze, nachpruefenZeit: o.nachpruefenZeit };
      new Promise(function (ok) { ok(K.vorbereiten(fotos, kiO)); }).then(function (eintraege) {
        clearTimeout(zeit);
        if (abgebrochen || fertigGemeldet) return;
        var plan = planFuer(eintraege, K, stufe, o, {}, b, false);
        if (!plan.some(function (e) { return e.imFenster; })) {
          if (fenster) fenster.leise();
          return bilderMachen(plan, K, o, stufe, false).then(ende, function (e) { melden(e); ende(null); });
        }
        if (!fenster) fenster = fensterBauen(fotos, o, K, stufe, b, function (r) { ende(r); });
        fenster.zeigen(eintraege);
      }).catch(function (e) {
        clearTimeout(zeit); melden(e);
        if (fenster) fenster.leise();
        ende(null);
      });
    });
  }

  // ---------- Das Fenster „Personen auf X Fotos“ (Browser) ----------
  function fensterBauen(fotos, o, K, stufe, b, zurueck) {
    var d = wurzel.document;
    if (!d || !d.createElement) throw new Error("Das Fenster „Personen auf X Fotos“ gibt es nur im Browser.");
    var B = bb();
    if (offen) offen.schliessen();
    var nummer = ++fensterNr, vorher = d.activeElement, geschlossen = false, bereit = false, eintraege = [], plan = [], wahl = {};
    var klein = [], vorschauen = {};
    function el(tag, eig, kinder) {
      var e = d.createElement(tag), k;
      for (k in eig || {}) {
        if (k === "text") e.textContent = eig[k];
        else if (k === "klasse") e.className = eig[k];
        else e.setAttribute(k, eig[k]);
      }
      (kinder || []).forEach(function (c) { if (c) e.appendChild(c); });
      return e;
    }
    function knopf(text, klasse, aufTipp) {
      var k = el("button", { type: "button", klasse: "ds-knopf ew-knopf" + (klasse ? " " + klasse : ""), text: text });
      k.addEventListener("click", aufTipp);
      return k;
    }
    var titelId = "ew-titel-" + nummer;
    var dlg = el("dialog", { klasse: "ew-blatt", "aria-labelledby": titelId });
    var titel = el("h2", { id: titelId, tabindex: "-1", text: o.titel || "Fotos werden geprüft" });
    var kopf = el("div", { klasse: "ew-kopf" }, [titel]);
    var einleitung = el("p", { text: TEXTE.einleitung });
    var erklaerung = el("p", { klasse: "ew-leise", text: TEXTE.erklaerung });
    var stufeHinweis = el("p", { klasse: "ew-leise", text: TEXTE.hinweisStufe });
    if (stufe !== "hinweis") stufeHinweis.hidden = true;
    var alleKnoepfe = WAHL_REIHENFOLGE.map(function (w) {
      var k = knopf(WAHL_NAMEN[w], "ds-zweit ew-alle", function () { fuerAlle(w); });
      k.setAttribute("data-wahl", w); k.setAttribute("aria-pressed", "false");
      return k;
    });
    var alle = el("div", { klasse: "ew-gruppe ew-alle-gruppe", role: "group", "aria-label": TEXTE.fuerAlle + ":" }, [
      el("p", { klasse: "ew-frage", text: TEXTE.fuerAlle + ":", "aria-hidden": "true" }), el("div", { klasse: "ew-knoepfe" }, alleKnoepfe)]);
    var meldung = el("p", { klasse: "ew-meldung", role: "status", "aria-live": "polite" });
    var andere = el("p", { klasse: "ew-leise" });
    var raster = el("ul", { klasse: "ew-fotos" });
    var schutz = el("p", { klasse: "ew-leise ew-schutz", text: TEXTE.datenschutz });
    // „Trotzdem so veröffentlichen“ (nur Stufe Hinweis) steht seit 1.1.0 ganz unten im Inhalt, klein wie ein Verweis, und fragt
    // vorher kurz nach (Karte #173). Nicht im Fuß: so bleibt der Fuß auch am Handy mit großer Schrift klein.
    var trotzdem = knopf(TEXTE.trotzdem, "ew-trotzdem", function () { rueckfrageZeigen(true); });
    var trotzdemJa = knopf(TEXTE.trotzdemJa, "ds-gefahr ew-trotzdem-ja", function () { abschicken(true); });
    var trotzdemNein = knopf(TEXTE.trotzdemNein, "ds-zweit ew-trotzdem-nein", function () { rueckfrageZeigen(false); });
    var rueckfrage = el("div", { klasse: "ew-rueckfrage", role: "group", "aria-label": TEXTE.trotzdem }, [
      el("p", { text: TEXTE.trotzdemFrage }), el("div", { klasse: "ew-knoepfe" }, [trotzdemNein, trotzdemJa])]);
    rueckfrage.hidden = true;
    var ueberspringen = el("div", { klasse: "ew-ueberspringen" }, [stufeHinweis, trotzdem, rueckfrage]);
    ueberspringen.hidden = true;
    var oben = el("div", { klasse: "ew-oben" }, [einleitung, erklaerung, alle]);
    oben.hidden = true; alle.hidden = true;
    var inhalt = el("div", { klasse: "ew-inhalt" }, [oben, meldung, raster, andere, schutz, ueberspringen]);
    var abbrechen = knopf(TEXTE.abbrechen, "ds-zweit ew-abbrechen", function () { schliessen(null); });
    var mitTeilen = typeof o.teilen === "function";
    var zumTeilen = null;          // fertiges Ergebnis, wenn das Teilen einen zweiten Tipp braucht
    var fertigKnopf = knopf(mitTeilen ? TEXTE.fertigTeilen : TEXTE.fertig, "ew-fertig", function () {
      if (zumTeilen) jetztTeilen(); else abschicken(false);
    });
    trotzdem.hidden = stufe !== "hinweis";
    trotzdem.disabled = true; trotzdemJa.disabled = true; fertigKnopf.disabled = true;
    function sperren(an) { fertigKnopf.disabled = an; trotzdem.disabled = an; trotzdemJa.disabled = an; }
    function rueckfrageZeigen(an) {
      rueckfrage.hidden = !an; trotzdem.hidden = an;
      try { (an ? trotzdemNein : trotzdem).focus(); } catch (e) { /* egal */ }
    }
    var fuss = el("div", { klasse: "ew-fuss ew-knoepfe" }, [abbrechen, fertigKnopf]);
    dlg.appendChild(kopf); dlg.appendChild(inhalt); dlg.appendChild(fuss);

    function imFenster() { return plan.filter(function (e) { return e.imFenster; }); }
    function bild(e) {
      var i = e.i;
      if (!klein[i] || e.aktion === "weglassen") return el("span", { klasse: "ew-weg", "aria-hidden": "true" }, [el("span", { klasse: "ew-weg-zeichen", text: "🚫" })]);
      var schluessel = i + ":" + e.aktion;
      if (!vorschauen[schluessel]) {
        try {
          vorschauen[schluessel] = e.aktion === "weichzeichnen"
            ? B.verpixeln(klein[i], e.gesichter, { art: o.art, rand: o.rand, staerke: o.staerke, auslauf: o.auslauf, bloecke: o.bloecke })
            : B.verkleinern(klein[i], Math.max(klein[i].width, klein[i].height));
        } catch (x) { melden(x); return el("span", { klasse: "ew-weg", "aria-hidden": "true" }, [el("span", { klasse: "ew-weg-zeichen", text: "🚫" })]); }
        vorschauen[schluessel].className = "ew-bild"; vorschauen[schluessel].setAttribute("aria-hidden", "true");
      }
      return vorschauen[schluessel];
    }
    function zeichnen() {
      plan = planFuer(eintraege, K, stufe, o, wahl, b, false);
      var liste = imFenster(), x = liste.length;
      titel.textContent = o.titel || ("Personen auf " + x + (x === 1 ? " Foto" : " Fotos"));
      var akt = d.activeElement, fokusNr = akt && akt.getAttribute && akt.getAttribute("data-nr"), fokusWahl = akt && akt.getAttribute && akt.getAttribute("data-wahl");
      while (raster.firstChild) raster.removeChild(raster.firstChild);
      var raus = 0, weich = 0;
      liste.forEach(function (e, n) {
        var lesbar = !!klein[e.i];
        var stand = STAND_TEXTE[e.stand] || STAND_TEXTE.ungeprueft;
        var name = "Foto " + (n + 1) + " von " + x + ": " + (lesbar ? stand : TEXTE.nichtLesbar);
        var reihe = WAHL_REIHENFOLGE.filter(function (w) { return e.moeglich.indexOf(w) >= 0; });
        var knoepfe = lesbar ? reihe.map(function (w) {
          var k = knopf(WAHL_NAMEN[w], "ew-wahl" + (w === e.wahl ? "" : " ds-zweit"), function () {
            wahl[e.schluessel] = w; zeichnen();
            var neu = raster.querySelector('[data-nr="' + n + '"][data-wahl="' + w + '"]'); if (neu) neu.focus();
          });
          k.setAttribute("aria-pressed", w === e.wahl ? "true" : "false"); k.setAttribute("data-nr", String(n)); k.setAttribute("data-wahl", w);
          return k;
        }) : [];
        if (lesbar && e.aktion !== "weglassen") { raus++; if (e.aktion === "weichzeichnen") weich++; }
        var teile = [
          el("span", { klasse: "ew-rahmen" }, [bild(e)]),
          el("p", { klasse: "ew-stand", text: lesbar ? stand : TEXTE.nichtLesbar, "aria-hidden": "true" })
        ];
        if (lesbar && e.gesichter.length === 0) teile.push(el("p", { klasse: "ew-leise ew-kein-gesicht", text: TEXTE.keinGesicht }));
        if (knoepfe.length) teile.push(el("div", { klasse: "ew-knoepfe ew-wahlen", role: "group", "aria-label": name }, knoepfe));
        raster.appendChild(el("li", { klasse: "ew-foto ew-" + (lesbar ? e.aktion : "weglassen"), "data-id": e.id }, teile));
      });
      // „Für alle“: gedrückt, wenn alle Fotos, bei denen die Wahl geht, sie haben (Weichzeichnen geht nur mit gefundenem Gesicht)
      alleKnoepfe.forEach(function (k) {
        var w = k.getAttribute("data-wahl");
        var moeglich = liste.filter(function (e) { return klein[e.i] && e.moeglich.indexOf(w) >= 0; });
        var an = moeglich.length > 0 && moeglich.every(function (e) { return e.wahl === w; });
        k.setAttribute("aria-pressed", an ? "true" : "false"); k.classList.toggle("ds-zweit", !an);
        k.hidden = !moeglich.length;
      });
      meldung.textContent = raus ? raus + " von " + x + (x === 1 ? " Foto" : " Fotos") + (raus === 1 ? " wird" : " werden") + " veröffentlicht" + (weich ? ", " + weich + " davon mit unscharf gemachten Gesichtern." : ".") : TEXTE.keins;
      var ohne = plan.length - x;
      andere.textContent = ohne ? (ohne === 1 ? "Dazu kommt 1 Foto ohne erkennbare Personen." : "Dazu kommen " + ohne + " Fotos ohne erkennbare Personen.") : "";
      andere.hidden = !ohne;
      sperren(!bereit);
      if (fokusNr != null && fokusWahl) { var f = raster.querySelector('[data-nr="' + fokusNr + '"][data-wahl="' + fokusWahl + '"]'); if (f) f.focus(); }
    }
    function fuerAlle(w) {
      imFenster().forEach(function (e) { if (klein[e.i] && e.moeglich.indexOf(w) >= 0) wahl[e.schluessel] = w; });
      zeichnen();
    }
    function abschicken(uebersprungen) {
      if (!bereit) return;
      bereit = false; sperren(true); meldung.textContent = TEXTE.vorbereiten; dlg.setAttribute("aria-busy", "true");
      var p = planFuer(eintraege, K, stufe, o, wahl, b, uebersprungen);
      bilderMachen(p, K, o, stufe, uebersprungen).then(function (r) {
        if (geschlossen) return;
        if (mitTeilen) teilenVersuchen(r); else schliessen(r);
      }, function (e) {
        melden(e);
        dlg.removeAttribute("aria-busy"); bereit = true; zeichnen();
        meldung.textContent = TEXTE.fehler;
      });
    }
    // ---------- „Fertig und teilen“ (Option teilen, seit 1.1.0, Karte #173) ----------
    // Das Teilen-Fenster des Browsers (navigator.share) öffnet sich nur kurz nach einem Tipp. Darum ruft der Baustein teilen(r)
    // selbst auf, sobald die Bilder fertig sind, noch im Schwung des Tipps auf „Fertig und teilen“. Ist der Tipp schon zu lange her
    // (navigator.userActivation sagt nein oder teilen meldet NotAllowedError), bleibt das Fenster offen mit „Jetzt teilen“.
    // Sobald teilen aufgerufen wurde, ist das Ergebnis r (auch bei Abbrechen, Esc und Zurück-Taste): die Fotos sind dann schon unterwegs.
    var unterwegs = null;
    function nichtErlaubt(e) { return !!(e && e.name === "NotAllowedError"); }
    function teilenAufrufen(r) {
      unterwegs = r; r.geteilt = true;
      try { return Promise.resolve(o.teilen(r)); } catch (e) { return Promise.reject(e); }
    }
    function teilenVersuchen(r) {
      var nav = wurzel.navigator, akt = nav && nav.userActivation;
      if (akt && akt.isActive === false) { zweiterTipp(r); return; }
      meldung.textContent = TEXTE.teilen;
      teilenAufrufen(r).then(function () { schliessen(r); }, function (e) {
        if (nichtErlaubt(e) && !geschlossen) { unterwegs = null; r.geteilt = false; zweiterTipp(r); return; }
        if (!(e && e.name === "AbortError")) melden(e);       // AbortError = im Teilen-Fenster abgebrochen, das ist kein Fehler
        schliessen(r);
      });
    }
    function zweiterTipp(r) {
      zumTeilen = r;
      dlg.removeAttribute("aria-busy");
      [].forEach.call(dlg.querySelectorAll(".ew-wahl, .ew-alle, .ew-trotzdem, .ew-trotzdem-ja, .ew-trotzdem-nein"), function (k) { k.disabled = true; });
      fertigKnopf.textContent = TEXTE.jetztTeilen; fertigKnopf.disabled = false;
      meldung.textContent = TEXTE.teilenNochmal;
      try { fertigKnopf.focus(); } catch (e) { /* egal */ }
    }
    function jetztTeilen() {
      var r = zumTeilen; zumTeilen = null; fertigKnopf.disabled = true;
      teilenAufrufen(r).catch(function (e) { if (!(e && e.name === "AbortError")) melden(e); });
      schliessen(r);
    }
    function wegraeumen() {
      if (geschlossen) return false; geschlossen = true;
      if (offen === steuerung) offen = null;
      try { if (dlg.open && dlg.close) dlg.close(); } catch (e) { /* schon zu */ }
      if (dlg.parentNode) dlg.parentNode.removeChild(dlg);
      if (vorher && vorher.focus && d.contains(vorher)) { try { vorher.focus(); } catch (e) { /* egal */ } }
      return true;
    }
    function schliessen(r) { if (unterwegs) r = unterwegs; if (wegraeumen()) zurueck(r || null); }
    // Esc und Zurück-Taste = Abbrechen (nichts wird veröffentlicht)
    dlg.addEventListener("cancel", function (e) { e.preventDefault(); schliessen(null); });
    dlg.addEventListener("keydown", function (e) { if (e.key === "Escape") { e.preventDefault(); schliessen(null); } });

    var steuerung = {
      element: dlg,
      schliessen: function () { schliessen(null); },
      leise: function () { wegraeumen(); },      // ohne Rückmeldung zu (nichts zu wählen, das Ergebnis kommt anders)
      zeigen: function (t) {
        if (geschlossen) return;
        eintraege = t;
        klein = t.map(function (x) { try { return x.quelle ? B.verkleinern(x.quelle, 480) : null; } catch (e) { return null; } });
        bereit = true; dlg.removeAttribute("aria-busy"); oben.hidden = false; ueberspringen.hidden = stufe !== "hinweis";
        try { zeichnen(); } catch (e) { melden(e); bereit = false; sperren(true); meldung.textContent = TEXTE.fehler; }
        alle.hidden = imFenster().filter(function (e) { return klein[e.i]; }).length < 2;
        try { titel.focus(); } catch (e) { /* egal */ }
      }
    };
    offen = steuerung;
    (o.ziel || d.body).appendChild(dlg);
    if (dlg.showModal) dlg.showModal(); else dlg.setAttribute("open", "");
    meldung.textContent = TEXTE.pruefen; dlg.setAttribute("aria-busy", "true");
    try { titel.focus(); } catch (e) { /* egal */ }
    return steuerung;
  }
  function fensterOffen() { return !!offen; }
  // Für die Zurück-Taste der App: schließt das Fenster wie „Abbrechen“ (nichts wird veröffentlicht)
  function fensterSchliessen() { if (!offen) return false; offen.schliessen(); return true; }

  var api = {
    VERSION: VERSION, TITEL: TITEL, STUFEN: STUFEN, VORGABEN: VORGABEN, ORTE: ORTE, VORGABE: VORGABE, AUS_HINWEIS: AUS_HINWEIS,
    WAHLEN: WAHLEN, WAHL_NAMEN: WAHL_NAMEN, WAHL_REIHENFOLGE: WAHL_REIHENFOLGE, STAND_TEXTE: STAND_TEXTE, TEXTE: TEXTE,
    stufeSauber: stufeSauber, stufeVon: stufeVon, vorgabeFuer: vorgabeFuer, ausschaltHinweis: ausschaltHinweis,
    datumSauber: datumSauber, bestaetigungenLesen: bestaetigungenLesen, bestaetigtAm: bestaetigtAm, bestaetigtText: bestaetigtText,
    zuruecknehmen: zuruecknehmen, zusammenfuehren: zusammenfuehren,
    entscheiden: entscheiden, liste: liste, pruefen: pruefen, fensterOffen: fensterOffen, fensterSchliessen: fensterSchliessen
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  wurzel.ImagicosmosEinwilligung = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
