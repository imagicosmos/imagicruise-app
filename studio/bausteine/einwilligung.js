// Baustein „einwilligung“ – Fotos mit Personen nicht ohne Bestätigung veröffentlichen (Karte #167, Schwester von #166).
// Bevor Fotos für andere sichtbar werden (Reisebericht, Zeitreise, Web-Album, Status), zeigt das Fenster „Personen auf X Fotos“
// alle Fotos, auf denen Personen zu sehen sind oder sein könnten. Je Foto: Gesichter unscharf machen (vorgewählt), Weglassen
// oder „Alle sind einverstanden“ (= Einwilligung bestätigt). Nur OB Personen zu sehen sind, nie WER.
// Seit 1.1.0 (Karte #173): der sichere Weg steht vorn, „Trotzdem so veröffentlichen“ unten klein mit Rückfrage, auf Wunsch
// „Fertig und teilen“ (Option teilen). Die Werte der Wahlen ("veroeffentlichen", "weichzeichnen", "weglassen") bleiben.
// Seit 1.2.0 (Karte #178): „Gesichter einzeln wählen“ – je Foto Gesichter antippen (unscharf oder scharf), übersehene selbst
// markieren, Größe und Lage ändern. Die Wahl kann die App je Foto merken (Ergebnis gesichtswahl, Angabe gesichtswahl).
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
  var VERSION = "1.2.1";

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
    zuruecknehmen: "Einwilligung zurücknehmen",
    einzeln: "Gesichter einzeln wählen",
    selbst: "Gesicht selbst markieren",
    auchAnsehen: "Auch ansehen",
    bearbeitenTitel: "Gesichter einzeln wählen",
    bearbeitenHilfe: "Tippe auf ein Gesicht: unscharf oder scharf. Fehlt eins, tippe auf die Stelle im Foto. Mit dem Finger kannst du einen Kreis verschieben.",
    keinsUnscharf: "Kein Gesicht ist unscharf. Mit „Übernehmen“ sagst du: Alle auf dem Foto sind einverstanden.",
    nochKeins: "Noch kein Gesicht markiert. Tippe im Foto auf ein Gesicht.",
    kleiner: "Kreis kleiner", groesser: "Kreis größer", entfernen: "Kreis entfernen",
    naeher: "Foto vergrößern", weiter: "Foto verkleinern", alleUnscharf: "Alle unscharf", alleScharf: "Alle scharf",
    uebernehmen: "Übernehmen", zurueck: "Zurück"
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
    // null (seit 1.2.0): Einwilligung gilt nicht mehr
    if (neu && typeof neu === "object") Object.keys(neu).forEach(function (k) { if (neu[k] === null) delete s[k]; });
    Object.keys(n).forEach(function (k) { s[k] = n[k]; });
    return s;
  }

  // ---------- Gesichter einzeln (seit 1.2.0, Karte #178; speichern macht die App) ----------
  // Wahl für ein Foto: [{ x, y, b, h (Anteile des Bilds wie bei der Erkennung), an (true = unscharf), eigen? (selbst markiert) }].
  // Seit 1.2.1 auch an: "fragen" = nur „Gesichter unscharf machen“ gewählt, nicht einzeln: dient nur zum Vorwählen, gefragt wird weiter
  // (ältere Fassungen kennen den Wert nicht, lassen die Liste weg und fragen auch).
  // Nur Rechtecke, nie wer. Kaputtes → null (= keine Wahl, das Foto kommt wie sonst ins Fenster).
  function gesichterSauber(l) {
    if (!Array.isArray(l) || !l.length || l.length > 200) return null;
    var aus = [];
    for (var i = 0; i < l.length; i++) {
      var g = l[i];
      if (!g || typeof g !== "object" || (typeof g.an !== "boolean" && g.an !== "fragen")) return null;
      if (![g.x, g.y, g.b, g.h].every(function (v) { return typeof v === "number" && isFinite(v); })) return null;
      if (!(g.b > 0) || !(g.h > 0) || g.x < 0 || g.y < 0 || g.x + g.b > 1.0005 || g.y + g.h > 1.0005) return null;
      var n = { x: g.x, y: g.y, b: g.b, h: g.h, an: g.an }; if (g.eigen === true) n.eigen = true;
      aus.push(n);
    }
    return aus;
  }
  // Gespeichertes (Objekt oder JSON-Text) → { "<id>": Liste }; Kaputtes fällt weg
  function gesichtswahlLesen(w) {
    if (typeof w === "string") { try { w = JSON.parse(w); } catch (e) { return {}; } }
    var aus = {};
    if (!w || typeof w !== "object" || Array.isArray(w)) return aus;
    Object.keys(w).forEach(function (k) { var l = k !== "" && k.charAt(0) !== "#" ? gesichterSauber(w[k]) : null; if (l) aus[k] = l; });
    return aus;
  }
  // Alte Wahl und Ergebnis r.gesichtswahl zusammen: neue gewinnen, null heißt „nicht mehr merken“
  function gesichtswahlZusammen(alt, neu) {
    var s = gesichtswahlLesen(alt), n = gesichtswahlLesen(neu), roh = neu && typeof neu === "object" ? neu : {};
    Object.keys(roh).forEach(function (k) { if (roh[k] === null) delete s[k]; });
    Object.keys(n).forEach(function (k) { s[k] = n[k]; });
    return s;
  }
  function anzahlAn(l) { return l.filter(function (g) { return g.an; }).length; }
  // Welche gefundenen Gesichter kennt die Wahl l nicht? Jeder Eintrag steht für höchstens ein Gesicht: das ähnlichste zuerst, nie ein
  // deutlich größeres. Ein scharf
  // gelassener Eintrag kennt nur ein Gesicht etwa gleicher Größe (sonst bliebe ein Kind auf dem Arm ungefragt scharf). Was ganz in
  // einem unscharfen Eintrag liegt, ist ohnehin unscharf.
  function unbekannte(gefunden, l) {
    function mitteIn(a, r) { var x = a.x + a.b / 2, y = a.y + a.h / 2; return x >= r.x && x <= r.x + r.b && y >= r.y && y <= r.y + r.h; }
    var paare = [], fertig = {}, vergeben = {};
    gefunden.forEach(function (g, i) {
      l.forEach(function (r, j) {
        if (r.an && g.x >= r.x - 1e-3 && g.y >= r.y - 1e-3 && g.x + g.b <= r.x + r.b + 1e-3 && g.y + g.h <= r.y + r.h + 1e-3) fertig[i] = vergeben[j] = true;
        var v = Math.sqrt((g.b * g.h) / (r.b * r.h));
        if (!(mitteIn(g, r) || mitteIn(r, g)) || v > 1.6 || (!r.an && v < 1 / 1.6)) return;
        var b = Math.max(0, Math.min(g.x + g.b, r.x + r.b) - Math.max(g.x, r.x)), h = Math.max(0, Math.min(g.y + g.h, r.y + r.h) - Math.max(g.y, r.y));
        paare.push({ i: i, j: j, wert: b * h / (g.b * g.h + r.b * r.h - b * h) });
      });
    });
    paare.sort(function (p, q) { return q.wert - p.wert; }).forEach(function (p) { if (!fertig[p.i] && !vergeben[p.j]) fertig[p.i] = vergeben[p.j] = true; });
    return gefunden.filter(function (g, i) { return !fertig[i]; });
  }
  // Gilt eine gemerkte Wahl ohne neue Frage? Nur, wenn das Foto geprüft ist, mindestens ein Gesicht unscharf wird und die Wahl jedes
  // heute gefundene Gesicht kennt. Sonst kommt das Foto ins Fenster (mit der gemerkten Wahl vorbelegt).
  function gemerktGilt(l, stand, gefunden) {
    if (!l || !anzahlAn(l) || ["erkennbar", "unsicher", "ohne", "nicht-erkennbar"].indexOf(stand) < 0) return false;
    return !unbekannte(gefunden, l).length;
  }
  // gefundene Gesichter → Liste für die Wahl (alle unscharf)
  function wahlAus(gefunden) { return gefunden.map(function (g) { return { x: g.x, y: g.y, b: g.b, h: g.h, an: true }; }); }
  // Gemerktes zu einem Foto → Angaben für entscheiden. Einzeln Gewähltes gilt oder belegt vor. Nur „unscharf machen“ (an: "fragen"):
  // immer fragen, unscharf wird, was heute gefunden ist; vorgewählt nur auf einem geprüften Foto,
  // auf dem heute alle damaligen Gesichter wieder dabei sind; sonst „Weglassen“, auch bei sicherer Erkennung.
  function ausGemerktem(alt, stand, gefunden) {
    if (alt && alt.some(function (g) { return g.an === "fragen"; }))
      return { auswahl: null, gemerkt: false, fragen: true, 
        vorwahl: ["erkennbar", "unsicher", "nicht-erkennbar"].indexOf(stand) >= 0 && !unbekannte(alt, wahlAus(gefunden)).length };
    var gilt = gemerktGilt(alt, stand, gefunden);
    return { auswahl: alt ? (gilt ? alt : wahlErgaenzt(alt, gefunden)) : null, gemerkt: gilt, fragen: false, vorwahl: false };
  }
  // gemerkte Wahl plus heute neu gefundene Gesichter (unscharf)
  function wahlErgaenzt(l, gefunden) { return l.concat(wahlAus(unbekannte(gefunden, l))); }

  // ---------- Entscheiden (ohne Bilder, unter Node testbar) ----------
  var KI_AKTION = { unveraendert: "unveraendert", weichzeichnen: "verpixeln", weglassen: "weglassen" };
  var AKTION_VON_WAHL = { veroeffentlichen: "unveraendert", weichzeichnen: "weichzeichnen", weglassen: "weglassen" };
  // Ein Foto. stand und gesichter aus ki-personen pruefen(); o = { stufe, bestaetigtAm (Datum oder null), wahl, uebersprungen,
  //   seit 1.2.0: auswahl (Liste der einzelnen Gesichter oder null), gemerkt (true = auswahl gilt ohne Frage), immer (true = auf jeden Fall ins Fenster),
  //   seit 1.2.1: fragen (true = zuletzt unscharf gemacht, immer fragen), vorwahl (true = dann „unscharf machen“ vorwählen, sonst weglassen) }
  // → { stand, gesichter, imFenster, moeglich, vorgabe, wahl, aktion ("unveraendert" | "weichzeichnen" | "weglassen"), grund, text, bestaetigtAm }
  function entscheiden(stand, gesichter, o) {
    o = o || {};
    gesichter = Array.isArray(gesichter) ? gesichter : [];
    var stufe = stufeSauber(o.stufe), datum = datumSauber(o.bestaetigtAm);
    var e = { stand: stand, gesichter: gesichter, imFenster: false, moeglich: [], vorgabe: null, wahl: null, aktion: "unveraendert",
      grund: stand, text: "", bestaetigtAm: datum };
    if (stufe === "aus") { e.grund = "aus"; e.text = "Ohne Prüfung veröffentlicht"; return e; }
    var auswahl = Array.isArray(o.auswahl) && o.auswahl.length ? o.auswahl : null;
    if (auswahl) {                                    // einzeln gewählt: unscharf werden genau diese
      e.auswahl = auswahl;
      gesichter = e.gesichter = auswahl.filter(function (g) { return g.an; }).map(function (g) { return { x: g.x, y: g.y, b: g.b, h: g.h, sicher: 1 }; });
    }
    // Wahl mit unscharfen Gesichtern vor der Einwilligung: gibt es beides, gilt die Einwilligung nicht (der sichere Weg)
    if ((auswahl && gesichter.length) || o.fragen) datum = e.bestaetigtAm = null;
    if (auswahl && o.gemerkt && gesichter.length && !o.immer) { e.aktion = "weichzeichnen"; e.grund = "gemerkt"; e.text = "Gesichter unscharf gemacht (gemerkte Wahl)"; return e; }
    var frei = !o.fragen && (datum || stand === "ohne" || stand === "nicht-erkennbar");       // braucht keine Wahl
    if (frei && !o.immer) {
      if (datum) { e.grund = "bestaetigt"; e.text = bestaetigtText(datum); }
      else e.text = stand === "ohne" ? "Keine Personen erkannt" : "Personen nicht erkennbar (sehr klein)";
      return e;
    }
    // erkennbar, unsicher, ungeprüft, nicht lesbar und alles Unbekannte: ins Fenster
    e.imFenster = true;
    e.moeglich = gesichter.length ? ["veroeffentlichen", "weichzeichnen", "weglassen"] : ["veroeffentlichen", "weglassen"];
    // vorgewählt: weichzeichnen, wo die Erkennung sicher ist; sonst würde Weichzeichnen nicht jede Person treffen → weglassen
    e.vorgabe = gesichter.length && (auswahl || (o.fragen ? o.vorwahl : stand === "erkennbar" && !frei)) ? "weichzeichnen" : frei ? "veroeffentlichen" : "weglassen";
    e.frei = !!frei;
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
  // o = { stufe, ort, erkennungen ({ id: erkennung } oder Funktion), bestaetigungen, wahl ({ id: Wahl }), grenze, uebersprungen,
  //   gesichtswahl ({ id: Liste }), immerZeigen }
  function liste(fotos, o) {
    o = o || {};
    fotos = Array.isArray(fotos) ? fotos : [];
    var stufe = stufeSauber(o.stufe, o.ort), wahl = wahlSauber(o.wahl), b = bestaetigungenLesen(o.bestaetigungen), gw = gesichtswahlLesen(o.gesichtswahl);
    var K = stufe === "aus" ? null : kp();
    var st = K ? K.liste(fotos, { stufe: "frei", erkennungen: o.erkennungen, grenze: o.grenze }) : [];
    var doppelt = doppelteIds(fotos);
    return fotos.map(function (f, i) {
      var id = idVon(f, i), s = st[i] || { stand: "ungeprueft", gesichter: [] };
      var eindeutig = einwilligungMoeglich(f, doppelt), alt = eindeutig && eigen(gw, id) ? gw[id] : null, m = ausGemerktem(alt, s.stand, s.gesichter);
      var e = entscheiden(s.stand, s.gesichter, { stufe: stufe, bestaetigtAm: eindeutig ? bestaetigtAm(b, id) : null, wahl: wahl[id], uebersprungen: o.uebersprungen,
        auswahl: m.auswahl, gemerkt: m.gemerkt, fragen: m.fragen, vorwahl: m.vorwahl, immer: !!o.immerZeigen });
      e.id = id; e.foto = f; e.doppelt = !!(hatId(f) && doppelt[id]);
      return e;
    });
  }

  // Plan aus vorbereiteten Einträgen (ki-personen vorbereiten: [{ foto, i, quelle, erkennung }])
  function masseVon(q, f) {
    return { breite: (q && (q.naturalWidth || q.width)) || (f && f.breite), hoehe: (q && (q.naturalHeight || q.height)) || (f && f.hoehe) };
  }
  // wahl ist hier nach Platz geschlüsselt ("#0", "#1" …), nicht nach der id der App (die kann doppelt sein)
  // extra (seit 1.2.0) = { auswahl: { "#0": Liste } (im Fenster einzeln gewählt), alle: true (auch Fotos ohne Personen zeigen) }
  function planFuer(eintraege, K, stufe, o, wahl, b, uebersprungen, extra) {
    extra = extra || {};
    var gw = gesichtswahlLesen(o.gesichtswahl), einzeln = extra.auswahl || {};
    var doppelt = doppelteIds(eintraege.map(function (t) { return t.foto; }));
    return eintraege.map(function (t, platz) {
      var f = t.foto, id = idVon(f, t.i), schluessel = "#" + platz;
      var p = stufe === "aus" ? { stand: "ungeprueft", gesichter: [] } : K.pruefen(t.erkennung, masseVon(t.quelle, f), { grenze: o.grenze });
      var eindeutig = einwilligungMoeglich(f, doppelt), alt = eindeutig && eigen(gw, id) ? gw[id] : null, m = ausGemerktem(alt, p.stand, p.gesichter);
      var auswahl = eigen(einzeln, schluessel) ? einzeln[schluessel] : m.auswahl;
      var am = eindeutig ? bestaetigtAm(b, id) : null;
      // braucht das Foto von sich aus eine Wahl? („Auch ansehen“ und immerZeigen holen die übrigen dazu)
      var noetig = stufe !== "aus" && entscheiden(p.stand, p.gesichter, { stufe: stufe, bestaetigtAm: am, auswahl: m.fragen ? null : alt, gemerkt: m.gemerkt, fragen: m.fragen }).imFenster;
      var e = entscheiden(p.stand, p.gesichter, { stufe: stufe, bestaetigtAm: am, wahl: wahl[schluessel], uebersprungen: uebersprungen && noetig,
        auswahl: auswahl, gemerkt: m.gemerkt, fragen: m.fragen, vorwahl: m.vorwahl, immer: !!(o.immerZeigen || extra.alle) });
      e.warBestaetigt = !!am; e.noetig = noetig; e.gefunden = p.gesichter; e.gemerkt = !!alt;
      e.id = id; e.schluessel = schluessel; e.einwilligung = einwilligungMoeglich(f, doppelt);
      e.foto = f; e.i = t.i; e.quelle = t.quelle; e.erkennung = t.erkennung;
      return e;
    });
  }
  function gerundet(g) {
    function r(v) { return Math.round(v * 10000) / 10000; }
    var x = r(g.x), y = r(g.y), n = { x: x, y: y, b: Math.min(r(g.b), r(1 - x)), h: Math.min(r(g.h), r(1 - y)), an: g.an };
    if (g.eigen) n.eigen = true;
    return n;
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
      // einzeln gewählt: ki bekommt genau diese Gesichter
      var erk = e.auswahl && e.aktion === "weichzeichnen" ? { personen: e.gesichter.length, gesichter: e.gesichter } : e.erkennung || null;
      return { bild: f.bild, breite: f.breite, hoehe: f.hoehe, erkennung: erk };
    });
    var opt = { stufe: "verpixeln", wahl: kiWahl, grenze: o.grenze, maxSeite: o.maxSeite, ausgabe: o.ausgabe, qualitaet: o.qualitaet,
      art: o.art, rand: o.rand, staerke: o.staerke, auslauf: o.auslauf, bloecke: o.bloecke };
    return K.fuerKi(kiFotos, opt).then(function (r) {
      var erledigt = {}, senden = [], weggelassen = [], bestaetigt = {}, gemerkt = {}, tag = heute(o);
      var fehler = function (e) { return { id: e.id, foto: e.foto, grund: "fehler", text: "Weggelassen: Fehler beim Vorbereiten", platz: e.schluessel }; };
      ((r && r.senden) || []).forEach(function (s) {
        var e = s && eigen(nachPlatz, s.id) ? nachPlatz[s.id] : null;
        if (!e || erledigt[e.schluessel]) return;
        erledigt[e.schluessel] = true;
        if (e.aktion === "weglassen" || s.aktion !== kiWahl[e.schluessel] || !s.bild) { weggelassen.push(fehler(e)); return; }
        senden.push({ id: e.id, foto: e.foto, aktion: e.aktion, wahl: e.wahl, grund: e.grund, text: e.text, bild: s.bild, breite: s.breite, hoehe: s.hoehe, platz: e.schluessel });
        if (uebersprungen || !e.imFenster || !e.einwilligung) return;
        if (e.wahl === "veroeffentlichen" && (!e.frei || e.auswahl)) bestaetigt[e.id] = tag;
        // unscharf statt bisher „Alle sind einverstanden“: die alte Einwilligung gilt nicht mehr (zusammenfuehren nimmt sie heraus)
        if (e.wahl === "weichzeichnen" && e.warBestaetigt) bestaetigt[e.id] = null;
        // Wahl je Gesicht zum Merken; null = eine gemerkte gilt nicht mehr
        if (e.wahl === "weichzeichnen" && e.auswahl) gemerkt[e.id] = e.auswahl.map(gerundet);
        // nur „Gesichter unscharf machen“ (seit 1.2.1): merken, damit es beim Ändern vorgewählt ist; gefragt wird weiter
        else if (e.wahl === "weichzeichnen") gemerkt[e.id] = wahlAus(e.gesichter).map(function (g) { g.an = "fragen"; return gerundet(g); });
        else if (e.gemerkt) gemerkt[e.id] = null;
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
      return { senden: senden, weggelassen: weggelassen, bestaetigt: bestaetigt, gesichtswahl: gemerkt, liste: ohneBilder(plan), stufe: stufe, uebersprungen: !!uebersprungen, geteilt: false };
    });
  }

  // ---------- Prüfen vor dem Veröffentlichen ----------
  var offen = null, fensterNr = 0;
  function melden(e) { if (wurzel.console && wurzel.console.error) wurzel.console.error(e); }

  // fotos = [{ id, bild (Blob, <img>, Zeichenfläche, ImageBitmap), breite?, hoehe?, erkennung? }]
  // o = { stufe, ort, erkennungen, erkenner, bestaetigungen, maxSeite, ausgabe, qualitaet, art, staerke, auslauf, grenze, nachpruefenZeit, heute, ziel, titel, teilen }
  //     teilen (ab 1.1.0): Funktion r => …; Knopf „Fertig und teilen“, der Baustein ruft teilen(r) im Schwung des Tipps auf (nur mit Fenster)
  //     gesichtswahl (ab 1.2.0): { id: Liste } oder JSON-Text, was die App aus r.gesichtswahl gemerkt hat (gesichtswahlZusammen)
  //     immerZeigen (ab 1.2.0): true = Fenster in jedem Fall, mit allen Fotos (z. B. um eine Wahl später zu ändern); nicht bei „Aus“
  // → Promise<{ senden, weggelassen, bestaetigt, gesichtswahl, liste, stufe, uebersprungen, geteilt } | null>; null = nichts veröffentlichen (abgebrochen oder Fehler).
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
    var klein = [], vorschauen = {}, auswahl = {}, alleZeigen = false, editor = null;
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
    var auchAnsehen = knopf(TEXTE.auchAnsehen, "ds-zweit ew-auch", function () {
      var erstes = imFenster().length; alleZeigen = true; zeichnen();
      alle.hidden = imFenster().filter(function (e) { return klein[e.i]; }).length < 2;
      var f = raster.children[erstes] || raster.firstChild; if (f) { f.setAttribute("tabindex", "-1"); f.focus(); f.scrollIntoView({ block: "nearest" }); }
    });
    auchAnsehen.hidden = true;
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
    var inhalt = el("div", { klasse: "ew-inhalt" }, [oben, meldung, raster, andere, auchAnsehen, schutz, ueberspringen]);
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

    // Fotos, die von sich aus eine Wahl brauchen, zuerst; dazugeholte („Auch ansehen“) danach
    function imFenster() {
      var l = plan.filter(function (e) { return e.imFenster; });
      return l.filter(function (e) { return e.noetig; }).concat(l.filter(function (e) { return !e.noetig; }));
    }
    function bild(e) {
      var i = e.i;
      if (!klein[i] || e.aktion === "weglassen") return el("span", { klasse: "ew-weg", "aria-hidden": "true" }, [el("span", { klasse: "ew-weg-zeichen", text: "🚫" })]);
      var schluessel = i + ":" + e.aktion + (e.aktion === "weichzeichnen" && e.auswahl ? ":" + JSON.stringify(e.gesichter) : "");
      if (!vorschauen[schluessel]) {
        try {
          vorschauen[schluessel] = e.aktion === "weichzeichnen"
            ? B.verpixeln(klein[i], e.gesichter, unschaerfe())
            : B.verkleinern(klein[i], Math.max(klein[i].width, klein[i].height));
        } catch (x) { melden(x); return el("span", { klasse: "ew-weg", "aria-hidden": "true" }, [el("span", { klasse: "ew-weg-zeichen", text: "🚫" })]); }
        vorschauen[schluessel].className = "ew-bild"; vorschauen[schluessel].setAttribute("aria-hidden", "true");
      }
      return vorschauen[schluessel];
    }
    function unschaerfe() { return { art: o.art, rand: o.rand, staerke: o.staerke, auslauf: o.auslauf, bloecke: o.bloecke }; }
    function planen(uebersprungen) { return planFuer(eintraege, K, stufe, o, wahl, b, uebersprungen, { auswahl: auswahl, alle: alleZeigen }); }
    // „Gesichter unscharf machen“ auf einem Foto, auf dem einzeln alle scharf gestellt waren: wieder alle unscharf
    function waehle(e, w) {
      if (w === "weichzeichnen" && e.auswahl && !anzahlAn(e.auswahl)) auswahl[e.schluessel] = e.auswahl.map(function (g) { return Object.assign({}, g, { an: true }); });
      wahl[e.schluessel] = w;
    }
    function geht(e, w) { return e.moeglich.indexOf(w) >= 0 || (w === "weichzeichnen" && !!e.auswahl); }
    function zeichnen() {
      plan = planen(false);
      var liste = imFenster(), x = liste.length, mitPersonen = liste.filter(function (e) { return e.noetig || !e.frei; }).length;
      titel.textContent = o.titel || (mitPersonen ? "Personen auf " + mitPersonen + (mitPersonen === 1 ? " Foto" : " Fotos") : x === 1 ? "Foto ansehen" : "Fotos ansehen");
      var akt = d.activeElement, fokusNr = akt && akt.getAttribute && akt.getAttribute("data-nr"), fokusWahl = akt && akt.getAttribute && akt.getAttribute("data-wahl");
      while (raster.firstChild) raster.removeChild(raster.firstChild);
      var raus = 0, weich = 0;
      liste.forEach(function (e, n) {
        var lesbar = !!klein[e.i];
        var stand = e.auswahl && e.wahl === "weichzeichnen" ? (e.gesichter.length === e.auswahl.length ? (e.gesichter.length === 1 ? "1 Gesicht unscharf" : e.gesichter.length + " Gesichter unscharf") :
          e.gesichter.length + " von " + e.auswahl.length + " Gesichtern unscharf") :
          e.stand === "ohne" ? "Keine Personen erkannt" : e.stand === "nicht-erkennbar" ? "Personen nicht erkennbar (sehr klein)" : STAND_TEXTE[e.stand] || STAND_TEXTE.ungeprueft;
        var name = "Foto " + (n + 1) + " von " + x + ": " + (lesbar ? stand : TEXTE.nichtLesbar);
        var reihe = WAHL_REIHENFOLGE.filter(function (w) { return geht(e, w); });
        var knoepfe = lesbar ? reihe.map(function (w) {
          var k = knopf(WAHL_NAMEN[w], "ew-wahl" + (w === e.wahl ? "" : " ds-zweit"), function () {
            waehle(e, w); zeichnen();
            var neu = raster.querySelector('[data-nr="' + n + '"][data-wahl="' + w + '"]'); if (neu) neu.focus();
          });
          k.setAttribute("aria-pressed", w === e.wahl ? "true" : "false"); k.setAttribute("data-nr", String(n)); k.setAttribute("data-wahl", w);
          return k;
        }) : [];
        if (lesbar && e.aktion !== "weglassen") { raus++; if (e.aktion === "weichzeichnen") weich++; }
        var rahmen = el("span", { klasse: "ew-rahmen" }, [bild(e)]);
        // Tipp auf das Foto = einzeln wählen; für Tastatur und Vorlesen gibt es den Knopf darunter
        if (lesbar) { rahmen.classList.add("ew-antippbar"); rahmen.addEventListener("click", function () { if (bereit) bearbeiten(e, n); }); }
        var teile = [
          rahmen,
          el("p", { klasse: "ew-stand", text: lesbar ? stand : TEXTE.nichtLesbar, "aria-hidden": "true" })
        ];
        if (lesbar && !e.gefunden.length && !e.auswahl && !e.frei) teile.push(el("p", { klasse: "ew-leise ew-kein-gesicht", text: TEXTE.keinGesicht }));
        if (knoepfe.length) teile.push(el("div", { klasse: "ew-knoepfe ew-wahlen", role: "group", "aria-label": name }, knoepfe));
        if (lesbar) {
          var einzeln = knopf(e.gefunden.length || e.auswahl ? TEXTE.einzeln : TEXTE.selbst, "ds-zweit ew-einzeln", function () { if (bereit) bearbeiten(e, n); });
          einzeln.setAttribute("aria-label", einzeln.textContent + ", Foto " + (n + 1) + " von " + x);
          einzeln.setAttribute("data-nr", String(n)); einzeln.setAttribute("data-wahl", "einzeln");
          teile.push(einzeln);
        }
        raster.appendChild(el("li", { klasse: "ew-foto ew-" + (lesbar ? e.aktion : "weglassen"), "data-id": e.id }, teile));
      });
      // „Für alle“: gedrückt, wenn alle Fotos, bei denen die Wahl geht, sie haben (Weichzeichnen geht nur mit gefundenem Gesicht)
      alleKnoepfe.forEach(function (k) {
        var w = k.getAttribute("data-wahl");
        var moeglich = liste.filter(function (e) { return klein[e.i] && geht(e, w); });
        var an = moeglich.length > 0 && moeglich.every(function (e) { return e.wahl === w; });
        k.setAttribute("aria-pressed", an ? "true" : "false"); k.classList.toggle("ds-zweit", !an);
        k.hidden = !moeglich.length;
      });
      meldung.textContent = raus ? raus + " von " + x + (x === 1 ? " Foto" : " Fotos") + (raus === 1 ? " wird" : " werden") + " veröffentlicht" + (weich ? ", " + weich + " davon mit unscharf gemachten Gesichtern." : ".") : TEXTE.keins;
      var ohne = plan.length - x;
      var fertige = plan.filter(function (e) { return !e.imFenster && (e.grund === "bestaetigt" || e.grund === "gemerkt"); }).length;
      andere.textContent = !ohne ? "" : (ohne === 1 ? "Dazu kommt 1 Foto " : "Dazu kommen " + ohne + " Fotos ") + (!fertige ? "ohne erkennbare Personen." :
        fertige === ohne ? (ohne === 1 ? "mit gemerkter Wahl." : "mit gemerkter Wahl.") : "ohne erkennbare Personen oder mit gemerkter Wahl.");
      andere.hidden = !ohne;
      auchAnsehen.hidden = !ohne;
      sperren(!bereit);
      if (fokusNr != null && fokusWahl) { var f = raster.querySelector('[data-nr="' + fokusNr + '"][data-wahl="' + fokusWahl + '"]'); if (f) f.focus(); }
    }
    function fuerAlle(w) {
      imFenster().forEach(function (e) { if (klein[e.i] && geht(e, w)) waehle(e, w); });
      zeichnen();
    }
    // ---------- „Gesichter einzeln wählen“ (seit 1.2.0, Karte #178) ----------
    // Zeigt ein Foto groß im selben Fenster. Tipp auf ein Gesicht: unscharf an oder aus; Tipp daneben: neuer Kreis; Ziehen verschiebt.
    // Erst „Übernehmen“ ändert etwas, „Zurück“ (auch Esc und die Zurück-Taste) verwirft.
    function bearbeiten(e, n) {
      var quelle = eintraege[plan.indexOf(e)], grund, titelVorher = titel.textContent;
      try { grund = B.verkleinern(quelle.quelle, 1600); } catch (x) { melden(x); return; }
      var gb = grund.width, gh = grund.height, kurz = Math.min(gb, gh);
      var liste = (e.auswahl || wahlAus(e.gefunden)).map(function (g) { return Object.assign({}, g); }), aktiv = -1, nah = false, zu = false, zeichnung = null;
      var flaeche = el("div", { klasse: "ew-eb-bild" }), lupe = el("div", { klasse: "ew-eb-lupe" }, [flaeche]);
      var stand = el("p", { klasse: "ew-meldung ew-eb-stand", role: "status", "aria-live": "polite" });
      var kleiner = knopf(TEXTE.kleiner, "ds-zweit ew-eb-kleiner", function () { groesse(1 / 1.2); });
      var groesser = knopf(TEXTE.groesser, "ds-zweit ew-eb-groesser", function () { groesse(1.2); });
      var weg = knopf(TEXTE.entfernen, "ds-zweit ew-eb-weg", function () { if (aktiv < 0) return; liste.splice(aktiv, 1); aktiv = -1; allesNeu(); try { flaeche.focus(); } catch (x) { /* egal */ } });
      var lupeKnopf = knopf(TEXTE.naeher, "ds-zweit ew-eb-nah", function () { nah = !nah; lupeKnopf.textContent = nah ? TEXTE.weiter : TEXTE.naeher; masse(); });
      var alleAn = knopf(TEXTE.alleUnscharf, "ds-zweit ew-eb-alle", function () { stellen(true); }), alleAus = knopf(TEXTE.alleScharf, "ds-zweit ew-eb-keins", function () { stellen(false); });
      var seite = el("div", { klasse: "ew-inhalt ew-eb" }, [
        el("p", { klasse: "ew-leise", text: TEXTE.bearbeitenHilfe }), lupe, stand,
        el("div", { klasse: "ew-knoepfe" }, [kleiner, groesser, weg]), el("div", { klasse: "ew-knoepfe" }, [alleAn, alleAus, lupeKnopf])]);
      var zurueckKnopf = knopf(TEXTE.zurueck, "ds-zweit ew-eb-zurueck", function () { ende(false); });
      var nehmen = knopf(TEXTE.uebernehmen, "ew-eb-fertig", function () { ende(true); });
      var fussEb = el("div", { klasse: "ew-fuss ew-knoepfe" }, [zurueckKnopf, nehmen]);
      flaeche.setAttribute("tabindex", "-1");

      function stellen(an) { liste.forEach(function (g) { g.an = an; }); allesNeu(); }
      // Grundgröße eines neuen Kreises: wie die anderen Gesichter auf dem Foto (mittlere Größe), sonst 9 % der kurzen Seite
      function neueSeite() {
        var s = liste.map(function (g) { return Math.max(g.b * gb, g.h * gh); }).sort(function (a, c) { return a - c; });
        return s.length ? s[Math.floor(s.length / 2)] : 0.09 * kurz;
      }
      function setzen(g, mx, my, b, h) {               // Mitte und Größe in Pixeln, im Bild begrenzt
        b = Math.min(b, gb); h = Math.min(h, gh);
        g.b = b / gb; g.h = h / gh;
        g.x = Math.max(0, Math.min(gb - b, mx - b / 2)) / gb; g.y = Math.max(0, Math.min(gh - h, my - h / 2)) / gh;
      }
      function groesse(k) {
        var g = liste[aktiv]; if (!g) return;
        var b = g.b * gb, h = g.h * gh, gr = Math.max(b, h), neu = Math.max(0.012 * kurz, Math.min(0.9 * kurz, gr * k));
        setzen(g, (g.x + g.b / 2) * gb, (g.y + g.h / 2) * gh, b * neu / gr, h * neu / gr); g.an = true; allesNeu();
      }
      function bildNeu() {
        var neu;
        try { neu = B.verpixeln(grund, liste.filter(function (g) { return g.an; }), unschaerfe()); }
        catch (x) { melden(x); ende(false); return; }
        neu.className = "ew-eb-foto"; neu.setAttribute("aria-hidden", "true");
        if (zeichnung) flaeche.replaceChild(neu, zeichnung); else flaeche.insertBefore(neu, flaeche.firstChild);
        zeichnung = neu;
      }
      function kreisLage(k, g) {                       // Kreis = der ganz unscharfe Kern (√2 um das Rechteck)
        var b = g.b * Math.SQRT2, h = g.h * Math.SQRT2;
        k.style.left = (g.x + g.b / 2 - b / 2) * 100 + "%"; k.style.top = (g.y + g.h / 2 - h / 2) * 100 + "%"; k.style.width = b * 100 + "%"; k.style.height = h * 100 + "%";
      }
      function kreiseNeu() {
        var alte = flaeche.querySelectorAll(".ew-kreis"), i;
        for (i = alte.length; i > liste.length; i--) flaeche.removeChild(alte[i - 1]);
        liste.forEach(function (g, nr) {
          var k = alte[nr];
          if (!k) {
            k = el("button", { type: "button", klasse: "ew-kreis" });
            k.addEventListener("click", function (ev) { if (ev.detail === 0) antippen(nr); });      // Tastatur und Vorlesen; Finger und Maus siehe unten
            k.addEventListener("focus", function () { if (aktiv !== nr && !zieht) { aktiv = nr; kreiseNeu(); } });
            k.addEventListener("keydown", function (ev) {
              var s = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[ev.key], c = liste[nr]; if (!s || !c) return;
              ev.preventDefault(); setzen(c, (c.x + c.b / 2) * gb + s[0] * kurz * 0.01, (c.y + c.h / 2) * gh + s[1] * kurz * 0.01, c.b * gb, c.h * gh); allesNeu();
            });
            flaeche.appendChild(k);
          }
          kreisLage(k, g);
          k.classList.toggle("ew-an", g.an); k.classList.toggle("ew-aktiv", nr === aktiv);
          k.setAttribute("aria-pressed", g.an ? "true" : "false");
          k.setAttribute("aria-label", "Gesicht " + (nr + 1) + " von " + liste.length + (g.eigen ? ", selbst markiert" : "") + ", " + (g.an ? "unscharf" : "scharf"));
        });
        kleiner.disabled = groesser.disabled = aktiv < 0;
        weg.hidden = aktiv < 0 || !liste[aktiv].eigen;
        alleAn.hidden = alleAus.hidden = liste.length < 2;
        var an = anzahlAn(liste);
        stand.textContent = !liste.length ? TEXTE.nochKeins : !an ? TEXTE.keinsUnscharf : an + " von " + liste.length + (liste.length === 1 ? " Gesicht" : " Gesichtern") + " unscharf";
        nehmen.disabled = !liste.length;
      }
      function allesNeu() { bildNeu(); if (!zu) kreiseNeu(); }
      function antippen(nr) { aktiv = nr; liste[nr].an = !liste[nr].an; allesNeu(); }
      function masse() {
        if (zu) return;
        var breit = lupe.clientWidth, hoch = Math.max(160, (wurzel.innerHeight || 700) * 0.42), m = flaeche.offsetWidth ? { x: (lupe.scrollLeft + breit / 2) / flaeche.offsetWidth, y: (lupe.scrollTop + lupe.clientHeight / 2) / flaeche.offsetHeight } : null;
        var a = liste[aktiv]; if (nah && a) m = { x: a.x + a.b / 2, y: a.y + a.h / 2 };
                flaeche.style.width = Math.max(1, Math.floor(Math.min(breit, hoch * gb / gh) * (nah ? 2.5 : 1))) + "px";
        lupe.style.height = Math.ceil(Math.min(hoch, flaeche.offsetWidth * gh / gb)) + "px";
        if (m) { lupe.scrollLeft = m.x * flaeche.offsetWidth - breit / 2; lupe.scrollTop = m.y * flaeche.offsetHeight - lupe.clientHeight / 2; }
      }
      // Finger und Maus: der nächste Kreis zählt (mindestens 22 Pixel um seine Mitte), damit auch kleine Gesichter zu treffen sind
      var zieht = null;
      function punkt(ev) { var r = flaeche.getBoundingClientRect(); return { x: (ev.clientX - r.left) / r.width * gb, y: (ev.clientY - r.top) / r.height * gh, mass: gb / r.width }; }
      function treffer(p) {
        var best = -1, abstand = Infinity;
        liste.forEach(function (g, nr) {
          var dx = p.x - (g.x + g.b / 2) * gb, dy = p.y - (g.y + g.h / 2) * gh, rx = Math.max(22 * p.mass, g.b * gb * Math.SQRT1_2), ry = Math.max(22 * p.mass, g.h * gh * Math.SQRT1_2);
          if (dx * dx / (rx * rx) + dy * dy / (ry * ry) > 1) return;
          var d = Math.sqrt(dx * dx + dy * dy); if (d < abstand) { abstand = d; best = nr; }
        });
        return best;
      }
      flaeche.addEventListener("pointerdown", function (ev) {
        if (ev.button > 0 || ev.isPrimary === false) { zieht = null; return; }
        var p = punkt(ev), nr = treffer(p);
        zieht = { nr: nr, x: ev.clientX, y: ev.clientY, p: p, weit: false, aufKreis: !!(ev.target.classList && ev.target.classList.contains("ew-kreis")), id: ev.pointerId };
      });
      flaeche.addEventListener("pointermove", function (ev) {
        if (!zieht || ev.pointerId !== zieht.id) return;
        if (!zieht.weit && Math.hypot(ev.clientX - zieht.x, ev.clientY - zieht.y) < 8) return;
        var g = liste[zieht.nr], p = punkt(ev);
        if (!zieht.weit) { zieht.weit = true; if (g && zieht.aufKreis) { zieht.dx = (g.x + g.b / 2) * gb - zieht.p.x; zieht.dy = (g.y + g.h / 2) * gh - zieht.p.y; try { flaeche.setPointerCapture(ev.pointerId); } catch (x) { /* egal */ } } }
        if (!g || !zieht.aufKreis) return;
        aktiv = zieht.nr; setzen(g, p.x + zieht.dx, p.y + zieht.dy, g.b * gb, g.h * gh); kreiseNeu();
      });
      flaeche.addEventListener("pointerup", function (ev) {
        var z = zieht; zieht = null; if (!z || ev.pointerId !== z.id) return;
        if (z.weit) { if (liste[z.nr] && z.aufKreis) allesNeu(); return; }
        if (z.nr >= 0) { antippen(z.nr); return; }
        var s = neueSeite(), g = { x: 0, y: 0, b: 0, h: 0, an: true, eigen: true };
        setzen(g, z.p.x, z.p.y, s, s); liste.push(g); aktiv = liste.length - 1; allesNeu();
      });
      flaeche.addEventListener("pointercancel", function () { if (zieht && zieht.weit && zieht.aufKreis) allesNeu(); zieht = null; });

      function ende(uebernehmen) {
        if (zu) return; zu = true; editor = null;
        wurzel.removeEventListener("resize", masse);
        if (uebernehmen && liste.length) {
          auswahl[e.schluessel] = liste; wahl[e.schluessel] = anzahlAn(liste) ? "weichzeichnen" : "veroeffentlichen";
        }
        if (seite.parentNode) dlg.removeChild(seite); if (fussEb.parentNode) dlg.removeChild(fussEb);
        if (geschlossen) return;
        inhalt.hidden = false; fuss.hidden = false; titel.textContent = titelVorher;
        zeichnen(); inhalt.scrollTop = rollen;
        var f = raster.querySelector('[data-nr="' + n + '"][data-wahl="einzeln"]'); if (f) f.focus({ preventScroll: true });
      }
      var rollen = inhalt.scrollTop;
      inhalt.hidden = true; fuss.hidden = true; titel.textContent = TEXTE.bearbeitenTitel;
      dlg.appendChild(seite); dlg.appendChild(fussEb);
      editor = { ende: ende };
      masse(); allesNeu(); if (zu) return; masse();
      wurzel.addEventListener("resize", masse);
      try { titel.focus(); } catch (x) { /* egal */ }
    }
    function abschicken(uebersprungen) {
      if (!bereit) return;
      bereit = false; sperren(true); meldung.textContent = TEXTE.vorbereiten; dlg.setAttribute("aria-busy", "true");
      var p = planen(uebersprungen);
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
      [].forEach.call(dlg.querySelectorAll(".ew-wahl, .ew-alle, .ew-trotzdem, .ew-trotzdem-ja, .ew-trotzdem-nein, .ew-einzeln, .ew-auch"), function (k) { k.disabled = true; });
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
      if (editor) editor.ende(false);
      if (offen === steuerung) offen = null;
      try { if (dlg.open && dlg.close) dlg.close(); } catch (e) { /* schon zu */ }
      if (dlg.parentNode) dlg.parentNode.removeChild(dlg);
      if (vorher && vorher.focus && d.contains(vorher)) { try { vorher.focus(); } catch (e) { /* egal */ } }
      return true;
    }
    function schliessen(r) { if (unterwegs) r = unterwegs; if (wegraeumen()) zurueck(r || null); }
    // Esc und Zurück-Taste = Abbrechen (nichts wird veröffentlicht); beim einzelnen Wählen nur zurück zur Übersicht
    function zurueckOderZu() { if (editor) editor.ende(false); else schliessen(null); }
    dlg.addEventListener("cancel", function (e) { e.preventDefault(); if (Date.now() - escUm > 300) zurueckOderZu(); });
    // Ein Druck auf Esc meldet je nach Browser keydown und cancel: nur einmal zählen
    var escUm = 0;
    dlg.addEventListener("keydown", function (e) { if (e.key === "Escape") { e.preventDefault(); escUm = Date.now(); zurueckOderZu(); } });

    var steuerung = {
      element: dlg,
      schliessen: function () { schliessen(null); },
      zurueck: zurueckOderZu,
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
  // Für die Zurück-Taste der App: schließt das Fenster wie „Abbrechen“ (nichts wird veröffentlicht); beim einzelnen Wählen der
  // Gesichter (seit 1.2.0) geht es zuerst zurück zur Übersicht. true = die Taste ist verbraucht.
  function fensterSchliessen() { if (!offen) return false; offen.zurueck(); return true; }

  var api = {
    VERSION: VERSION, TITEL: TITEL, STUFEN: STUFEN, VORGABEN: VORGABEN, ORTE: ORTE, VORGABE: VORGABE, AUS_HINWEIS: AUS_HINWEIS,
    WAHLEN: WAHLEN, WAHL_NAMEN: WAHL_NAMEN, WAHL_REIHENFOLGE: WAHL_REIHENFOLGE, STAND_TEXTE: STAND_TEXTE, TEXTE: TEXTE,
    stufeSauber: stufeSauber, stufeVon: stufeVon, vorgabeFuer: vorgabeFuer, ausschaltHinweis: ausschaltHinweis,
    datumSauber: datumSauber, bestaetigungenLesen: bestaetigungenLesen, bestaetigtAm: bestaetigtAm, bestaetigtText: bestaetigtText,
    zuruecknehmen: zuruecknehmen, zusammenfuehren: zusammenfuehren,
    gesichtswahlLesen: gesichtswahlLesen, gesichtswahlZusammen: gesichtswahlZusammen,
    entscheiden: entscheiden, liste: liste, pruefen: pruefen, fensterOffen: fensterOffen, fensterSchliessen: fensterSchliessen
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  wurzel.ImagicosmosEinwilligung = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
