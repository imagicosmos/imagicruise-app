// Baustein „ki“ ab 1.4.0 – Fotos mit Personen und KI (Karte #166). Gehört zum Baustein ki (Version wie ki-kern.js).
// Entscheidet je Foto, ob es unverändert, mit unscharf gemachten Gesichtern oder gar nicht an eine KI geht, und zeigt vorher
// „So geht es an die KI“. Nur OB Personen auf einem Foto sind, nie WER; die Erkennung selbst läuft auf dem Gerät
// (Handy: Imagicoll, PC und Web-App: Baustein personenerkennung) und schickt nichts weg.
//
// Erkennung je Foto im Format von Imagicoll: { personen: Zahl | null (nicht lesbar), gesichter: [{ x, y, b, h, sicher, kopf? }] }
//   (Anteile 0…1 des Bilds, links oben 0,0); null oder fehlend = noch nicht geprüft („vielleicht mit Personen“).
//   Seit 1.5.0: Einträge mit kopf: true sind geschätzte Kopfbereiche einer Person ohne gefundenes Gesicht (personenerkennung
//   ab 1.1.0, Imagicoll mit zweitem Lauf). Sie zählen genau wie Gesichter (Grenze, Zählung, Unschärfe).
//   Der Name „verpixeln“ (Stufe, Aktion) bleibt aus 1.4.0; seit 1.5.0 werden die Gesichter weich unscharf gemacht.
// Regeln: Gesicht kleiner als GRENZE (4 %) der kürzeren Bildseite = nicht erkennbar; Person ohne Gesicht (von hinten) = nicht
// erkennbar. Stufe „nie“ / „verpixeln“ (Vorgabe) / „frei“. Ein Tipp auf ein Foto ändert die Wahl nur für dieses Foto.
//
// Im Browser: window.ImagicosmosKiPersonen (Vorschau und fertige Bilder brauchen bildbearbeitung ab 1.4.0, Aussehen ki-personen.css).
// Unter Node (Tests): require(), dort gehen alle Rechenteile.
(function (wurzel) {
  "use strict";
  var VERSION = "1.7.0";

  // ---------- Einstellung „Fotos mit Personen an die KI“ (speichern macht die App) ----------
  var PERSONEN_TITEL = "Fotos mit Personen an die KI";
  var PERSONEN_STUFEN = [
    { wert: "nie", name: "Nie", text: "Fotos, auf denen man Personen erkennt, gehen nicht an die KI." },
    { wert: "verpixeln", name: "Gesichter unscharf machen", text: "Die Fotos gehen an die KI, Gesichter werden vorher unscharf gemacht.", vorgabe: true },
    { wert: "frei", name: "Unverändert", text: "Die Fotos gehen so an die KI, wie sie sind, auch mit Gesichtern." }
  ];
  var PERSONEN_VORGABE = "verpixeln";
  var GRENZE = 0.04;              // Gesicht kleiner als 4 % der kürzeren Bildseite = nicht erkennbar
  var AKTIONEN = ["unveraendert", "verpixeln", "weglassen"];
  // Was ein Tipp aus einem Foto macht (für Knopf und Vorleser)
  var WAHL_NAMEN = { unveraendert: "unverändert senden", verpixeln: "Gesichter unscharf machen", weglassen: "weglassen" };
  var TEXTE = {
    titel: "So geht es an die KI",
    hinweis: "Tippe auf ein Foto, um nur für dieses Foto etwas anderes zu wählen.",
    pruefen: "Personen werden geprüft …",
    vorbereiten: "Fotos werden vorbereitet …",
    weiter: "Weiter",
    abbrechen: "Abbrechen",
    schliessen: "Schließen",
    keins: "Kein Foto geht an die KI.",
    datenschutz: "Geprüft wird nur, ob Personen zu sehen sind, nie wer. Die Prüfung läuft auf diesem Gerät."
  };

  function stufeSauber(s) { return PERSONEN_STUFEN.some(function (x) { return x.wert === s; }) ? s : PERSONEN_VORGABE; }
  function stufeVon(s) { s = stufeSauber(s); return PERSONEN_STUFEN.filter(function (x) { return x.wert === s; })[0]; }
  function zahl(v) { return typeof v === "number" && isFinite(v); }

  // ---------- Erkennung lesen (Imagicoll-Zeilen, Browser-Baustein) ----------
  // Grundsatz: Jeder Zweifel an den Daten (kaputt, unbrauchbare Zahl, ungültiges Rechteck) macht das Foto „nicht geprüft“,
  // nie „keine Personen“ oder „von hinten“. So geht ein Foto im Zweifel nicht unverändert an die KI.
  // Zahl aus Zahl oder Zahl-Text; alles andere (null, {}, "", "abc") ist NaN
  function zahlWert(v) { return typeof v === "number" ? v : (typeof v === "string" && v.trim() !== "" ? +v : NaN); }
  // Rechtecke lesen → { gesichter (gültige, im Bild begrenzt), ok (false: keine Liste, kaputter Text oder ein ungültiger Eintrag) }
  function gesichterLesen(liste) {
    if (typeof liste === "string") { try { liste = JSON.parse(liste); } catch (e) { return { gesichter: [], ok: false }; } }
    if (!Array.isArray(liste)) return { gesichter: [], ok: false };
    var aus = [], ok = true;
    liste.forEach(function (g) {
      var x = g ? zahlWert(g.x) : NaN, y = g ? zahlWert(g.y) : NaN, b = g ? zahlWert(g.b) : NaN, h = g ? zahlWert(g.h) : NaN;
      if (![x, y, b, h].every(zahl) || !(b > 0) || !(h > 0) || x >= 1 || y >= 1 || x + b <= 0 || y + h <= 0) { ok = false; return; }
      if (x < 0) { b += x; x = 0; }
      if (y < 0) { h += y; y = 0; }
      b = Math.min(b, 1 - x); h = Math.min(h, 1 - y);
      var sicher = g ? zahlWert(g.sicher) : NaN;
      var eintrag = { x: x, y: y, b: b, h: h, sicher: zahl(sicher) ? sicher : 0 };
      if (g.kopf === true || g.kopf === 1 || g.kopf === "true") eintrag.kopf = true;   // Kopfbereich (seit 1.5.0)
      if (eintrag.kopf && g.genau === true) eintrag.genau = true;                                  // schon kopfgroß (seit 1.7.0)
      aus.push(eintrag);
    });
    return { gesichter: aus, ok: ok };
  }
  // nur die gültigen Rechtecke (wie bisher)
  function gesichterSauber(liste) { return gesichterLesen(liste).gesichter; }
  function personenGueltig(p) { var z = zahlWert(p); return zahl(z) && z >= 0 && Math.floor(z) === z; }
  // Eine Zeile (Objekt oder JSON-Text) → { id, personen (Zahl | null), gesichter, geprueft, fassung, unklar } oder null (nicht geprüft).
  // Spalten wie bei Imagicoll: media_id, personen (NULL = nicht lesbar), gesichter (JSON-Text), geprueft, fassung.
  // unklar = true: etwas war kaputt oder unbrauchbar, das Foto gilt als nicht geprüft.
  function erkennungLesen(zeile) {
    if (typeof zeile === "string") { try { zeile = JSON.parse(zeile); } catch (e) { return null; } }
    if (!zeile || typeof zeile !== "object" || Array.isArray(zeile)) return null;
    if (!("personen" in zeile) && !("gesichter" in zeile)) return null;
    var p = zeile.personen, gl = gesichterLesen(zeile.gesichter);
    var id = zeile.media_id != null ? zeile.media_id : zeile.id;
    var aus = { id: id == null ? null : String(id) };
    if (p === null) aus.personen = null;
    else if (p !== undefined) aus.personen = personenGueltig(p) ? zahlWert(p) : null;
    aus.gesichter = gl.gesichter;
    aus.geprueft = zeile.geprueft || null;
    aus.fassung = zeile.fassung == null ? null : String(zeile.fassung);
    aus.unklar = !gl.ok || (p !== undefined && p !== null && !personenGueltig(p));
    return aus;
  }
  // Viele Zeilen (JSON-Text einer Liste, Liste oder Objekt { id: zeile }) → { "<id>": erkennung }
  function erkennungenLesen(eingang) {
    if (typeof eingang === "string") { try { eingang = JSON.parse(eingang); } catch (e) { return {}; } }
    var aus = {};
    if (Array.isArray(eingang)) eingang.forEach(function (z) { var e = erkennungLesen(z); if (e && e.id != null) aus[e.id] = e; });
    else if (eingang && typeof eingang === "object") Object.keys(eingang).forEach(function (k) {
      var e = erkennungLesen(eingang[k]); if (e) { if (e.id == null) e.id = k; aus[k] = e; }
    });
    return aus;
  }

  // ---------- Prüfen und entscheiden ----------
  // Größe eines Gesichts als Anteil der kürzeren Bildseite. Unabhängig von der Ausrichtung: Die Maße aus dem MediaStore können
  // ohne die Drehung aus den Aufnahmedaten sein (Querformat), die Rechtecke aber vom gedrehten Vorschaubild (Hochformat).
  // Deshalb zählt der größere Wert aus beiden Ausrichtungen. Ohne Bildmaße die größere Seite des Rechtecks (nie kleiner).
  function gesichtGroesse(g, breite, hoehe) {
    if (zahl(breite) && zahl(hoehe) && breite > 0 && hoehe > 0) {
      var k = Math.min(breite, hoehe);
      return Math.max(Math.min(g.b * breite, g.h * hoehe), Math.min(g.b * hoehe, g.h * breite)) / k;
    }
    return Math.max(g.b, g.h);
  }
  // Alter Kopfbereich (kopf ohne genau: volle Breite der Person, oberes Drittel) → kopfgroß (seit 1.7.0, Karte #178: „nicht die
  // halbe Person“). Dieselbe Rechnung wie personenerkennung kopfSchaetzen; ohne Bildmaße oder bei breiten Kästen bleibt er, wie er ist.
  function kopfEng(g, breite, hoehe) {
    if (!g.kopf || g.genau || !(breite > 0) || !(hoehe > 0)) return g;
    var pb = g.b * breite, ph = 3 * g.h * hoehe, form = ph / pb;
    if (!(form >= 1)) return g;
    var seite = ph * Math.max(0.2, 0.4 - (form - 1) / 6), b = g.b * Math.min(1, seite / pb), h = Math.min(1 - g.y, seite / hoehe);
    return { x: g.x + (g.b - b) / 2, y: g.y, b: b, h: h, sicher: g.sicher, kopf: true, genau: true };
  }
  // erkennung (wie oben, null = nicht geprüft), masse = { breite, hoehe } in Pixeln, o = { grenze }
  // → { stand: "ungeprueft" | "nicht-lesbar" | "ohne" | "nicht-erkennbar" | "unsicher" | "erkennbar", personen, gesichter, erkennbar (Zahl) }
  // „unsicher“: mehr Personen als gefundene Gesichter (z. B. von hinten oder weiter weg), auch wenn andere Gesichter erkennbar sind. Kaputte oder unbrauchbare Angaben ergeben „ungeprueft“ (siehe Grundsatz oben).
  function pruefen(erkennung, masse, o) {
    o = o || {}; masse = masse || {};
    var grenze = zahl(o.grenze) && o.grenze >= 0 ? o.grenze : GRENZE;
    var e = erkennung && typeof erkennung === "object" && !Array.isArray(erkennung) ? erkennung : null;
    var ungeprueft = { stand: "ungeprueft", personen: null, gesichter: [], erkennbar: 0 };
    if (!e || e.unklar) return ungeprueft;
    var gl = gesichterLesen(e.gesichter), gesichter = gl.gesichter;
    var p = e.personen;
    if (!gl.ok) return p === null ? { stand: "nicht-lesbar", personen: null, gesichter: [], erkennbar: 0 } : ungeprueft;
    var erkennbar = gesichter.filter(function (g) { return gesichtGroesse(g, +masse.breite, +masse.hoehe) >= grenze - 1e-9; }).length;
    gesichter = gesichter.map(function (g) { return kopfEng(g, +masse.breite, +masse.hoehe); });   // gezählt wird mit der alten Größe
    if (p !== undefined && p !== null && !personenGueltig(p)) return ungeprueft;
    var personen = p === undefined || p === null ? null : zahlWert(p);
    // Marios Entscheidung (Karte #166): mehr Personen als gefundene Gesichter ist unsicher, auch wenn andere Gesichter erkennbar
    // sind (es könnte eine Person mit nicht gefundenem Gesicht dabei sein; BlazeFace übersieht Gesichter ab etwa 2 m)
    if (personen > gesichter.length) return { stand: "unsicher", personen: personen, gesichter: gesichter, erkennbar: erkennbar };
    if (erkennbar) return { stand: "erkennbar", personen: personen, gesichter: gesichter, erkennbar: erkennbar };
    if (p === null) return { stand: "nicht-lesbar", personen: null, gesichter: gesichter, erkennbar: 0 };
    if (p === undefined) return { stand: "ungeprueft", personen: null, gesichter: gesichter, erkennbar: 0 };   // ohne Personenzahl kein „von hinten“
    return { stand: gesichter.length ? "nicht-erkennbar" : "ohne", personen: personen, gesichter: gesichter, erkennbar: 0 };
  }
  function textFuer(aktion, stand, gewaehlt) {
    var t;
    if (aktion === "verpixeln") t = "Gesichter unscharf gemacht";
    else if (aktion === "weglassen") t = stand === "erkennbar" ? "Weggelassen: Personen" :
      stand === "unsicher" ? "Weggelassen: Person, Gesicht nicht sicher erkannt" :
      (stand === "ungeprueft" || stand === "nicht-lesbar") ? "Weggelassen: nicht auf Personen geprüft" : "Weggelassen";
    else t = stand === "ohne" ? "Keine Personen erkannt" : stand === "nicht-erkennbar" ? "Personen nicht erkennbar (Gesichter sehr klein)" :
      stand === "unsicher" ? "Person, Gesicht nicht sicher erkannt, geht unverändert" :
      stand === "erkennbar" ? "Mit Personen, geht unverändert" : "Nicht auf Personen geprüft, geht unverändert";
    return gewaehlt ? t + " (deine Wahl)" : t;
  }
  // Entscheidung für ein Foto. o = { breite, hoehe, grenze, wahl ("unveraendert" | "verpixeln" | "weglassen", Tipp für dieses Foto) }
  // → { aktion, grund, text, stand, gesichter, personen, moeglich: [Aktionen zum Durchtippen], vorgabe (Aktion ohne Tipp), gewaehlt }
  function entscheiden(erkennung, stufe, o) {
    o = o || {};
    stufe = stufeSauber(stufe);
    var p = pruefen(erkennung, { breite: o.breite, hoehe: o.hoehe }, o);
    var vorgabe;
    if (p.stand === "ohne" || p.stand === "nicht-erkennbar") vorgabe = "unveraendert";
    else if (p.stand === "erkennbar") vorgabe = stufe === "nie" ? "weglassen" : stufe === "verpixeln" ? "verpixeln" : "unveraendert";
    else vorgabe = stufe === "frei" ? "unveraendert" : "weglassen";     // nicht geprüft oder unsicher: im Zweifel weglassen
    // Reihenfolge beim Durchtippen: bei „unsicher“ mit Gesichtern erst weglassen, dann die gefundenen Gesichter verpixeln, dann unverändert
    var moeglich = !p.gesichter.length ? ["weglassen", "unveraendert"] :
      p.stand === "unsicher" ? ["weglassen", "verpixeln", "unveraendert"] : ["verpixeln", "weglassen", "unveraendert"];
    var gewaehlt = moeglich.indexOf(o.wahl) >= 0 && o.wahl !== vorgabe;
    var aktion = gewaehlt ? o.wahl : vorgabe;
    return { aktion: aktion, grund: gewaehlt ? "wahl" : p.stand, text: textFuer(aktion, p.stand, gewaehlt), stand: p.stand,
      gesichter: p.gesichter, personen: p.personen, moeglich: moeglich, vorgabe: vorgabe, gewaehlt: gewaehlt };
  }
  // Was ein Tipp auf das Foto als Nächstes wählt
  function naechsteWahl(ent) {
    var m = (ent && ent.moeglich) || ["weglassen", "unveraendert"], i = m.indexOf(ent && ent.aktion);
    return m[(i + 1) % m.length];
  }

  // ---------- Anschluss für Apps ----------
  // Schlüssel eines Fotos für Tipps und Ergebnis: seine id, ohne id "#<Platz>" (das ist keine media_id)
  function id(foto, i) { return foto && foto.id != null ? String(foto.id) : "#" + i; }
  // Erkennung eines Fotos: foto.erkennung (auch null = nicht geprüft), sonst o.erkennungen[foto.id] oder o.erkennungen(foto).
  // Fotos ohne id bekommen aus dem Objekt nichts (der Listenplatz ist keine media_id). Wirft die Funktion: nicht geprüft.
  function erkennungVon(foto, i, o) {
    if (foto && "erkennung" in foto) return foto.erkennung;
    var q = o.erkennungen;
    if (typeof q === "function") return q(foto, i);
    if (q && typeof q === "object" && foto && foto.id != null) return q[String(foto.id)] || null;
    return null;
  }
  function erkennungSicher(foto, i, o) { try { return erkennungVon(foto, i, o); } catch (e) { return null; } }
  // Liste ohne Bilder (unter Node testbar). fotos = [{ id, breite, hoehe, erkennung? }],
  // o = { stufe, erkennungen ({ id: erkennung } oder Funktion), wahl ({ id: Aktion }), grenze }
  // → [{ id, foto, aktion, grund, text, … wie entscheiden() }]
  function liste(fotos, o) {
    o = o || {};
    return (fotos || []).map(function (f, i) {
      var k = id(f, i), w = o.wahl && o.wahl[k];
      var e = entscheiden(erkennungLesenOderObjekt(erkennungSicher(f, i, o)), o.stufe, { breite: f && f.breite, hoehe: f && f.hoehe, grenze: o.grenze, wahl: w });
      e.id = k; e.foto = f;
      return e;
    });
  }
  function erkennungLesenOderObjekt(e) {
    if (e === null || e === undefined) return null;
    if (typeof e === "string") return erkennungLesen(e);
    if (typeof e === "object" && typeof e.gesichter === "string") return erkennungLesen(e);
    return e;
  }

  // ---------- Bilder (nur im Browser) ----------
  function bb() {
    var B = wurzel.ImagicosmosBildBearbeitung;
    if (!B || typeof B.verpixeln !== "function") throw new Error("„Fotos mit Personen an die KI“ braucht den Baustein bildbearbeitung ab 1.4.0 (bild-bearbeitung.js vor ki-personen.js laden).");
    return B;
  }
  // Blob, <img>, <canvas>, ImageBitmap → etwas mit width/height zum Zeichnen
  function quelleLaden(bild) {
    if (!bild) return Promise.reject(new Error("Foto ohne Bild"));
    if (typeof Blob !== "undefined" && bild instanceof Blob) return wurzel.createImageBitmap(bild);
    if (bild.tagName === "IMG" && !bild.complete) return new Promise(function (ok, nein) { bild.onload = function () { ok(bild); }; bild.onerror = nein; });
    return Promise.resolve(bild);
  }
  function masseVon(q) { return { breite: q.naturalWidth || q.width, hoehe: q.naturalHeight || q.height }; }

  // Soll der Erkenner eine gespeicherte Erkennung nachprüfen? (seit 1.5.0) Ja, wenn sie „unsicher“ ist, keinen Kopfbereich hat
  // (also aus einer Erkennung ohne zweiten Lauf stammt, z. B. Imagicoll vor dem Nachziehen) und nicht schon von genau diesem
  // Erkenner kommt (fassung gleich erkenner.FASSUNG). So werden auch Kinder unscharf gemacht, die der erste Lauf übersehen hat.
  function nachpruefenNoetig(erkennung, masse, erkenner, o) {
    if (!erkennung || typeof erkennung !== "object") return false;
    var koepfe = gesichterLesen(erkennung.gesichter).gesichter.filter(function (g) { return g.kopf; });
    // seit 1.7.0 auch bei alten, zu großen Kopfbereichen: der Erkenner findet dort oft das Gesicht selbst
    if (!koepfe.some(function (g) { return !g.genau; }) && (koepfe.length || pruefen(erkennung, masse, o).stand !== "unsicher")) return false;
    return !(erkenner && erkenner.FASSUNG && erkennung.fassung != null && String(erkennung.fassung) === String(erkenner.FASSUNG));
  }
  // Ergebnis der Nachprüfung übernehmen? Nur, wenn es lesbar ist und nicht weniger Personen zählt als die alte Erkennung
  // (die Nachprüfung darf ein Foto nur sicherer machen, nie Personen „verschwinden“ lassen). Sonst bleibt die alte (unsicher).
  function nachpruefungGilt(alt, neu) {
    if (!neu || typeof neu !== "object" || neu.unklar) return false;
    var pn = zahlWert(neu.personen), pa = zahlWert(alt && alt.personen);
    if (!personenGueltig(neu.personen) || !gesichterLesen(neu.gesichter).ok) return false;
    return !(zahl(pa) && pn < pa);
  }
  // Doppelt wie im Baustein personenerkennung: Überlappung (Schnitt durch Vereinigung) über 30 % oder Mitte des einen im anderen
  var NACHPRUEFEN_ZEIT = 15000;     // ms je Nachprüfung; danach bleibt die alte Erkennung (o.nachpruefenZeit)
  function mitteIn(a, r) { var x = a.x + a.b / 2, y = a.y + a.h / 2; return x >= r.x && x <= r.x + r.b && y >= r.y && y <= r.y + r.h; }
  function doppelt(a, c) {
    var b = Math.max(0, Math.min(a.x + a.b, c.x + c.b) - Math.max(a.x, c.x)), h = Math.max(0, Math.min(a.y + a.h, c.y + c.h) - Math.max(a.y, c.y));
    var v = a.b * a.h + c.b * c.h - b * h;
    return (v > 0 && b * h / v > 0.3) || mitteIn(a, c) || mitteIn(c, a);
  }
  // Ergebnis der Nachprüfung mit der alten Erkennung zusammenführen (Befund der Abnahme 1.5.0): Die alten Einträge bleiben alle
  // erhalten, neue kommen dazu. Ist ein neuer doppelt zu einem alten, werden beide zu ihrem umschließenden Rechteck (so wird nie
  // weniger unscharf gemacht als vorher, und dieselbe Person zählt nur einmal). personen = größere Zahl von beiden.
  function nachpruefungZusammen(alt, neu) {
    var liste = gesichterLesen(alt && alt.gesichter).gesichter.map(function (g) { var k = {}, n; for (n in g) k[n] = g[n]; return k; });
    var alleBekannt = gesichterLesen(neu.gesichter).gesichter.length >= Math.max(zahlWert(neu.personen) || 0, zahlWert(alt && alt.personen) || 0);
    var nurAlt = liste.map(function () { return true; });   // Eintrag stammt noch allein aus der alten Erkennung
    gesichterLesen(neu.gesichter).gesichter.forEach(function (g) {
      for (var i = 0; i < liste.length; i++) if (doppelt(g, liste[i])) {
        var a = liste[i];
        // geschätzt → genau (seit 1.7.0); ein winziges Gesicht ersetzt nichts, sonst gälte das Foto danach als „nicht erkennbar“
        // Ersetzt wird nur, wenn g oben in der Mitte des Bereichs liegt (dort ist der Kopf) und die neue Erkennung jede Person kennt.
        var geschaetzt = nurAlt[i] && a.kopf && !a.genau, mx = (g.x + g.b / 2 - a.x) / a.b, my = (g.y + g.h / 2 - a.y) / a.h;
        if (geschaetzt && (!g.kopf || g.genau) && Math.min(g.b, g.h) >= GRENZE && mx > 0.2 && mx < 0.8 && my < 0.7 && alleBekannt) { liste[i] = g; nurAlt[i] = false; return; }
        nurAlt[i] = false;
        if (geschaetzt) a.genau = true;            // unklar, wer wer ist: Bereich bleibt groß, pruefen verkleinert ihn nicht
        if (g.x >= a.x && g.y >= a.y && g.x + g.b <= a.x + a.b && g.y + g.h <= a.y + a.h) return;   // liegt ganz im alten: bleibt das alte
        var x0 = Math.min(a.x, g.x), y0 = Math.min(a.y, g.y);
        var u = { x: x0, y: y0, b: Math.max(a.x + a.b, g.x + g.b) - x0, h: Math.max(a.y + a.h, g.y + g.h) - y0, sicher: Math.max(a.sicher || 0, g.sicher || 0) };
        if (a.kopf && g.kopf) u.kopf = true;
        if (u.kopf && (geschaetzt || (a.genau && g.genau))) u.genau = true;
        liste[i] = u; return;
      }
      liste.push(g);
    });
    var aus = {}, k; for (k in neu) aus[k] = neu[k];
    aus.personen = Math.max(zahlWert(neu.personen), zahl(zahlWert(alt && alt.personen)) ? zahlWert(alt.personen) : 0);
    aus.gesichter = liste;
    return aus;
  }
  // Promise mit Zeitgrenze: nach ms Millisekunden gilt es als gescheitert
  function mitZeitgrenze(p, ms) {
    return new Promise(function (ok, nein) {
      var t = setTimeout(function () { nein(new Error("Zeitgrenze")); }, ms);
      p.then(function (w) { clearTimeout(t); ok(w); }, function (e) { clearTimeout(t); nein(e); });
    });
  }
  // Erkennung für Fotos ohne Ergebnis nachholen (o.erkenner: Baustein personenerkennung oder etwas mit erkennen(bild)).
  // Seit 1.5.0 prüft der Erkenner auch „unsichere“ Erkennungen ohne Kopfbereich nach (siehe nachpruefenNoetig).
  // Wird nie abgelehnt: Wirft erkennungen() oder der Erkenner, bleibt das Foto „nicht geprüft“ (also weglassen bei nie und verpixeln)
  // bzw. bei der Nachprüfung „unsicher“. Eine Nachprüfung hat eine Zeitgrenze (o.nachpruefenZeit, Vorgabe 15 s); danach bleibt
  // die alte Erkennung, die anderen Fotos laufen weiter. Die alten Gesichter bleiben beim Nachprüfen immer erhalten.
  function vorbereiten(fotos, o) {
    o = o || {};
    return Promise.all((fotos || []).map(function (f, i) {
      var eintrag = { foto: f, i: i, quelle: null, erkennung: null };
      return new Promise(function (ok) { ok(erkennungVon(f, i, o)); }).then(function (e) { eintrag.erkennung = erkennungLesenOderObjekt(e); },
        function () { eintrag.erkennung = null; })
        .then(function () { return f && f.bild ? quelleLaden(f.bild).then(function (q) { eintrag.quelle = q; }, function () { /* bleibt ohne Bild */ }) : null; })
        .then(function () {
          if (!o.erkenner || !eintrag.quelle || typeof o.erkenner.erkennen !== "function") return null;
          if (eintrag.erkennung) {
            var m = masseVon(eintrag.quelle);
            if (!nachpruefenNoetig(eintrag.erkennung, { breite: m.breite || (f && f.breite), hoehe: m.hoehe || (f && f.hoehe) }, o.erkenner, o)) return null;
            var alt = eintrag.erkennung;
            var zeit = zahl(o.nachpruefenZeit) && o.nachpruefenZeit > 0 ? Math.min(o.nachpruefenZeit, 2147483647) : NACHPRUEFEN_ZEIT;
            return mitZeitgrenze(new Promise(function (ok) { ok(o.erkenner.erkennen(eintrag.quelle)); }), zeit)
              .then(function (e) {
                var neu = e ? erkennungLesenOderObjekt(e) : null;
                if (nachpruefungGilt(alt, neu)) { eintrag.erkennung = nachpruefungZusammen(alt, neu); eintrag.nachgeprueft = true; }
              },
                function () { /* bleibt die alte Erkennung (unsicher) */ });
          }
          return new Promise(function (ok) { ok(o.erkenner.erkennen(eintrag.quelle)); })
            .then(function (e) { eintrag.erkennung = e ? erkennungLesenOderObjekt(e) : null; }, function () { eintrag.erkennung = null; });
        })
        .then(function () { return eintrag; }, function () { eintrag.erkennung = null; return eintrag; });
    }));
  }
  function entscheidenFuer(eintraege, o) {
    return eintraege.map(function (t) {
      var f = t.foto || {}, k = id(f, t.i), m = t.quelle ? masseVon(t.quelle) : {};
      var e = entscheiden(t.erkennung, o.stufe, { breite: m.breite || f.breite, hoehe: m.hoehe || f.hoehe, grenze: o.grenze, wahl: o.wahl && o.wahl[k] });
      e.id = k; e.foto = t.foto; e.quelle = t.quelle; e.erkennung = t.erkennung;
      return e;
    });
  }
  // Einstellungen für das Unkenntlichmachen (bildbearbeitung: art "weich" ab 1.5.0 als Vorgabe, "bloecke" wie 1.4.0)
  function unschaerfeOptionen(o, maxSeite) {
    return { maxSeite: maxSeite || 0, art: o.art, rand: o.rand, staerke: o.staerke, auslauf: o.auslauf, bloecke: o.bloecke };
  }
  // Fertige Bilder aus entschiedenen Einträgen. o = { maxSeite (0 = volle Größe), ausgabe: "blob" (Vorgabe) | "canvas", qualitaet,
  //   art, rand, staerke, auslauf, bloecke (für bildbearbeitung.verpixeln) }
  function bilderMachen(eintraege, o) {
    o = o || {};
    var B = null;
    var senden = [], weggelassen = [];
    return Promise.all(eintraege.map(function (e) {
      if (e.aktion === "weglassen" || !e.quelle) {
        weggelassen.push({ id: e.id, foto: e.foto, grund: e.quelle ? e.grund : "ohne-bild", text: e.quelle ? e.text : "Weggelassen: Bild nicht lesbar" });
        return null;
      }
      B = B || bb();
      var c, f = e.foto || {};
      if (e.aktion === "verpixeln") c = B.verpixeln(e.quelle, e.gesichter, unschaerfeOptionen(o, o.maxSeite));
      else if (o.ausgabe !== "canvas" && typeof Blob !== "undefined" && f.bild instanceof Blob && !o.maxSeite) {
        senden.push({ id: e.id, foto: e.foto, aktion: e.aktion, grund: e.grund, text: e.text, bild: f.bild }); return null;
      } else c = B.verkleinern(e.quelle, o.maxSeite || Math.max(e.quelle.width, e.quelle.height));
      var eintrag = { id: e.id, foto: e.foto, aktion: e.aktion, grund: e.grund, text: e.text, bild: c, breite: c.width, hoehe: c.height };
      senden.push(eintrag);
      if (o.ausgabe === "canvas") return null;
      return B.alsJpeg(c, o.qualitaet).then(function (blob) { eintrag.bild = blob; });
    })).then(function () {
      var reihe = eintraege.map(function (e) { return e.id; });
      var nach = function (a, b) { return reihe.indexOf(a.id) - reihe.indexOf(b.id); };
      senden.sort(nach); weggelassen.sort(nach);
      return { senden: senden, weggelassen: weggelassen };
    });
  }
  // Alles in einem: fotos = [{ id, bild (Blob, <img>, <canvas>, ImageBitmap), breite?, hoehe?, erkennung? }],
  // o = { stufe, erkennungen, erkenner, wahl, grenze, maxSeite, ausgabe, qualitaet }
  // → Promise<{ senden: [{ id, foto, aktion, grund, text, bild }], weggelassen: [{ id, foto, grund, text }], liste }>
  function fuerKi(fotos, o) {
    o = o || {};
    bb();
    return vorbereiten(fotos, o).then(function (eintraege) {
      var l = entscheidenFuer(eintraege, o);
      return bilderMachen(l, o).then(function (r) { r.liste = l; return r; });
    });
  }

  // ---------- Vorschau „So geht es an die KI“ (Browser) ----------
  // Braucht es die Vorschau? (seit 1.6.0, Gabi-Test #169 B16) Nein, wenn auf keinem Foto Personen erkannt sind, keins unsicher
  // oder ungeprüft ist und alle unverändert gehen: Dann gibt es nichts zu entscheiden. liste = Entscheidungen aus liste() oder der
  // Vorschau; ein Eintrag mit quelle: null (Bild nicht lesbar) braucht die Vorschau ebenfalls. Leere Liste: ja (wie bisher).
  function vorschauNoetig(liste) {
    if (!liste || !liste.length) return true;
    return liste.some(function (e) { return !e || e.stand !== "ohne" || e.aktion !== "unveraendert" || ("quelle" in e && !e.quelle); });
  }
  var ZEIGEN_NACH = 400;   // ms: so lange darf die Prüfung ohne sichtbares Fenster laufen (o.zeigenNach)
  var offeneVorschau = null, vorschauNr = 0;
  // fotos wie bei fuerKi. o zusätzlich: titel, stufeZeigen (true), beiStufe(stufe), beiFertig(ergebnis), beiAbbrechen(), weiterText, ziel,
  //   immerZeigen (seit 1.6.0; true = Fenster auch ohne Personen), zeigenNach (ms, Vorgabe 400)
  // → { element, schliessen, ergebnis: Promise<Ergebnis wie fuerKi | null (abgebrochen)> }
  // Seit 1.6.0: Braucht es die Vorschau nicht (vorschauNoetig), geht es ohne Fenster direkt weiter; das Ergebnis hat dann
  // ohneVorschau: true. Das Fenster erscheint erst, wenn die Prüfung länger als zeigenNach dauert oder Personen da sind.
  function vorschau(fotos, o) {
    o = Object.assign({}, o || {});
    var d = wurzel.document;
    if (!d || !d.createElement) throw new Error("Die Vorschau „So geht es an die KI“ gibt es nur im Browser.");
    var B = bb();
    if (offeneVorschau) offeneVorschau.schliessen();
    var nummer = ++vorschauNr, vorher = d.activeElement, geschlossen = false, bereit = false, l = [], eintraege = [];
    var stufe = stufeSauber(o.stufe), wahl = Object.assign({}, o.wahl || {});
    var fertig, ergebnis = new Promise(function (ok) { fertig = ok; });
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
      var b = el("button", { type: "button", klasse: "ds-knopf kp-knopf" + (klasse ? " " + klasse : ""), text: text });
      b.addEventListener("click", aufTipp);
      return b;
    }
    var titelId = "kp-titel-" + nummer, stufeId = "kp-stufe-" + nummer;
    var dlg = el("dialog", { klasse: "kp-blatt", "aria-labelledby": titelId });
    var zu = knopf("✕", "ds-zweit kp-zu", function () { schliessen(null); });
    zu.setAttribute("aria-label", TEXTE.schliessen);
    var kopf = el("div", { klasse: "kp-kopf" }, [el("h2", { id: titelId, text: o.titel || TEXTE.titel }), zu]);

    var stufenKnoepfe = PERSONEN_STUFEN.map(function (s) {
      var b = knopf(s.name, "ds-zweit kp-stufe", function () { stufeSetzen(s.wert); });
      b.setAttribute("aria-pressed", "false"); b.setAttribute("data-stufe", s.wert);
      return b;
    });
    var stufeText = el("p", { klasse: "kp-leise", id: stufeId });
    var stufen = el("div", { klasse: "kp-stufen", role: "group", "aria-label": PERSONEN_TITEL }, [
      el("p", { klasse: "kp-frage", text: PERSONEN_TITEL }), el("div", { klasse: "kp-knoepfe" }, stufenKnoepfe), stufeText]);
    if (o.stufeZeigen === false) stufen.hidden = true;
    var meldung = el("p", { klasse: "kp-meldung", role: "status", "aria-live": "polite" });
    var hinweis = el("p", { klasse: "kp-leise", text: TEXTE.hinweis });
    var raster = el("ul", { klasse: "kp-fotos", "aria-label": o.titel || TEXTE.titel });
    var schutz = el("p", { klasse: "kp-leise kp-schutz", text: TEXTE.datenschutz });
    var inhalt = el("div", { klasse: "kp-inhalt" }, [stufen, meldung, hinweis, raster, schutz]);
    var abbrechen = knopf(TEXTE.abbrechen, "ds-zweit", function () { schliessen(null); });
    var weiter = knopf(o.weiterText || TEXTE.weiter, "kp-weiter", function () { abschicken(); });
    weiter.disabled = true;
    var fuss = el("div", { klasse: "kp-fuss kp-knoepfe" }, [abbrechen, weiter]);
    dlg.appendChild(kopf); dlg.appendChild(inhalt); dlg.appendChild(fuss);

    // kleine Fassung je Foto für die Anzeige (einmal gerechnet)
    var klein = [];
    function zeichnen() {
      l = entscheidenFuer(eintraege, { stufe: stufe, wahl: wahl, grenze: o.grenze });
      stufenKnoepfe.forEach(function (b) { var an = b.getAttribute("data-stufe") === stufe; b.setAttribute("aria-pressed", an ? "true" : "false"); b.classList.toggle("ds-zweit", !an); });
      stufeText.textContent = stufeVon(stufe).text;
      var fokusNr = d.activeElement && d.activeElement.getAttribute && d.activeElement.getAttribute("data-nr");
      while (raster.firstChild) raster.removeChild(raster.firstChild);
      var zahlSenden = 0;
      l.forEach(function (e, i) {
        var bild;
        if (e.aktion === "weglassen" || !klein[i]) bild = el("span", { klasse: "kp-weg", "aria-hidden": "true" }, [el("span", { klasse: "kp-weg-zeichen", text: "🚫" })]);
        else {
          bild = e.aktion === "verpixeln" ? B.verpixeln(klein[i], e.gesichter, unschaerfeOptionen(o, 0)) : B.verkleinern(klein[i], Math.max(klein[i].width, klein[i].height));
          bild.className = "kp-bild"; bild.setAttribute("aria-hidden", "true");
        }
        if (e.aktion !== "weglassen" && klein[i]) zahlSenden++;
        var naechste = naechsteWahl(e);
        var name = "Foto " + (i + 1) + " von " + l.length + ": " + (klein[i] ? e.text : "Bild nicht lesbar") + ". Tippen: " + WAHL_NAMEN[naechste] + ".";
        var b = el("button", { type: "button", klasse: "kp-foto kp-" + e.aktion + (e.gewaehlt ? " kp-gewaehlt" : ""), "aria-label": name, "data-nr": String(i) }, [
          el("span", { klasse: "kp-rahmen" }, [bild]),
          el("span", { klasse: "kp-was", text: klein[i] ? e.text : "Weggelassen: Bild nicht lesbar" }),
          el("span", { klasse: "kp-tipp", "aria-hidden": "true", text: "Tippen: " + WAHL_NAMEN[naechste] })
        ]);
        if (!klein[i]) b.disabled = true;
        b.addEventListener("click", function () {
          wahl[e.id] = naechste; zeichnen();
          var neu = raster.querySelector('[data-nr="' + i + '"]'); if (neu) neu.focus();   // Fokus bleibt auf diesem Foto (auch am Handy)
        });
        raster.appendChild(el("li", {}, [b]));
      });
      meldung.textContent = zahlSenden ? zahlSenden + " von " + l.length + (l.length === 1 ? " Foto geht" : " Fotos gehen") + " an die KI." : TEXTE.keins;
      weiter.textContent = (o.weiterText || TEXTE.weiter) + (zahlSenden ? " mit " + zahlSenden + (zahlSenden === 1 ? " Foto" : " Fotos") : "");
      weiter.disabled = !bereit || !zahlSenden;
      if (fokusNr != null) { var f = raster.querySelector('[data-nr="' + fokusNr + '"]'); if (f) f.focus(); }
    }
    function stufeSetzen(s) {
      if (s === stufe) return;
      stufe = stufeSauber(s); wahl = {};
      if (typeof o.beiStufe === "function") { try { o.beiStufe(stufe); } catch (e) { if (wurzel.console) wurzel.console.error(e); } }
      if (bereit) zeichnen();
    }
    function abschicken(ohneFenster) {
      if (!bereit) return;
      bereit = false; weiter.disabled = true; meldung.textContent = TEXTE.vorbereiten; dlg.setAttribute("aria-busy", "true");
      bilderMachen(entscheidenFuer(eintraege, { stufe: stufe, wahl: wahl, grenze: o.grenze }), o).then(function (r) {
        if (geschlossen) return;
        r.liste = l; r.stufe = stufe; r.wahl = Object.assign({}, wahl);
        if (ohneFenster) r.ohneVorschau = true;
        if (typeof o.beiFertig === "function") { try { o.beiFertig(r); } catch (e) { if (wurzel.console) wurzel.console.error(e); } }
        schliessen(r);
      }, function (e) {
        if (geschlossen) return;
        zeigen();
        dlg.removeAttribute("aria-busy"); bereit = true; zeichnen();
        meldung.textContent = "Die Fotos ließen sich nicht vorbereiten. " + ((e && e.message) || "");
      });
    }
    function schliessen(r) {
      if (geschlossen) return; geschlossen = true;
      if (zeigenUhr) { clearTimeout(zeigenUhr); zeigenUhr = null; }
      if (offeneVorschau === steuerung) offeneVorschau = null;
      try { if (dlg.open && dlg.close) dlg.close(); } catch (e) { /* schon zu */ }
      if (dlg.parentNode) dlg.parentNode.removeChild(dlg);
      if (gezeigt && vorher && vorher.focus && d.contains(vorher)) { try { vorher.focus(); } catch (e) { /* egal */ } }
      if (!r && typeof o.beiAbbrechen === "function") { try { o.beiAbbrechen(); } catch (e) { /* egal */ } }
      fertig(r || null);
    }
    dlg.addEventListener("cancel", function (e) { e.preventDefault(); schliessen(null); });
    dlg.addEventListener("keydown", function (e) { if (e.key === "Escape") { e.preventDefault(); schliessen(null); } });

    var steuerung = { element: dlg, schliessen: function () { schliessen(null); }, ergebnis: ergebnis };
    offeneVorschau = steuerung;
    // Fenster zeigen (einmal). Seit 1.6.0 erst, wenn es gebraucht wird oder die Prüfung länger dauert (zeigenNach).
    var gezeigt = false, zeigenUhr = null;
    function zeigen() {
      if (gezeigt || geschlossen) return;
      gezeigt = true;
      if (zeigenUhr) { clearTimeout(zeigenUhr); zeigenUhr = null; }
      (o.ziel || d.body).appendChild(dlg);
      if (dlg.showModal) dlg.showModal(); else dlg.setAttribute("open", "");
      (o.stufeZeigen === false ? zu : stufenKnoepfe.filter(function (b) { return b.getAttribute("aria-pressed") === "true"; })[0]).focus();
    }
    meldung.textContent = TEXTE.pruefen; dlg.setAttribute("aria-busy", "true");
    stufenKnoepfe.forEach(function (b) { var an = b.getAttribute("data-stufe") === stufe; b.setAttribute("aria-pressed", an ? "true" : "false"); b.classList.toggle("ds-zweit", !an); });
    stufeText.textContent = stufeVon(stufe).text;
    var warten = zahl(o.zeigenNach) && o.zeigenNach >= 0 ? Math.min(o.zeigenNach, 60000) : ZEIGEN_NACH;
    if (o.immerZeigen === true || !warten) zeigen();
    else zeigenUhr = setTimeout(zeigen, warten);
    vorbereiten(fotos, o).then(function (t) {
      if (geschlossen) return;
      eintraege = t;
      klein = t.map(function (x) { try { return x.quelle ? B.verkleinern(x.quelle, 480) : null; } catch (e) { return null; } });
      bereit = true;
      l = entscheidenFuer(eintraege, { stufe: stufe, wahl: wahl, grenze: o.grenze });
      // Keine Personen, nichts unsicher oder ungeprüft: ohne Vorschau direkt weiter (Gabi-Test #169 B16)
      if (o.immerZeigen !== true && !vorschauNoetig(l)) { abschicken(true); return; }
      zeigen();
      dlg.removeAttribute("aria-busy");
      zeichnen();
    }).catch(function (e) {
      // Sollte nie passieren; falls doch: alles „nicht geprüft“, das Fenster bleibt bedienbar (Abbrechen, Tipp auf Fotos)
      if (wurzel.console) wurzel.console.error(e);
      if (geschlossen) return;
      eintraege = (fotos || []).map(function (f, i) { return { foto: f, i: i, quelle: null, erkennung: null }; });
      klein = eintraege.map(function () { return null; });
      zeigen();
      bereit = true; dlg.removeAttribute("aria-busy");
      try { zeichnen(); } catch (x) { meldung.textContent = TEXTE.keins; }
    });
    return steuerung;
  }
  function vorschauOffen() { return !!offeneVorschau; }
  function vorschauSchliessen() { if (!offeneVorschau) return false; offeneVorschau.schliessen(); return true; }

  var api = {
    VERSION: VERSION, PERSONEN_TITEL: PERSONEN_TITEL, PERSONEN_STUFEN: PERSONEN_STUFEN, PERSONEN_VORGABE: PERSONEN_VORGABE, GRENZE: GRENZE,
    AKTIONEN: AKTIONEN, WAHL_NAMEN: WAHL_NAMEN, TEXTE: TEXTE,
    stufeSauber: stufeSauber, gesichterSauber: gesichterSauber, gesichterLesen: gesichterLesen, erkennungLesen: erkennungLesen, erkennungenLesen: erkennungenLesen,
    gesichtGroesse: gesichtGroesse, pruefen: pruefen, entscheiden: entscheiden, naechsteWahl: naechsteWahl, liste: liste,
    nachpruefenNoetig: nachpruefenNoetig, nachpruefungGilt: nachpruefungGilt, nachpruefungZusammen: nachpruefungZusammen,
    NACHPRUEFEN_ZEIT: NACHPRUEFEN_ZEIT, vorbereiten: vorbereiten, vorschauNoetig: vorschauNoetig, ZEIGEN_NACH: ZEIGEN_NACH,
    fuerKi: fuerKi, vorschau: vorschau, vorschauOffen: vorschauOffen, vorschauSchliessen: vorschauSchliessen
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  wurzel.ImagicosmosKiPersonen = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
