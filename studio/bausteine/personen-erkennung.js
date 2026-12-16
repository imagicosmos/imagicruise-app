// Baustein „personenerkennung“ – findet im Browser heraus, OB auf einem Foto Personen sind und wo Gesichter liegen (nie WER).
// Für das Studio am PC und die Web-Apps; auf dem Handy liefert Imagicoll dasselbe (Karte #112, #166). Alles läuft lokal:
// Modelle und Programmteile liegen neben dieser Datei, nichts geht ins Internet, kein Bild verlässt das Gerät.
//
// Ergebnis im Format von Imagicoll (content://de.imagicosmos.imagicoll.erkennung/fotos):
//   { personen: 2, gesichter: [{ x: 0.41, y: 0.18, b: 0.12, h: 0.16, sicher: 0.93 }], geprueft: "…Z", fassung: "browser-2" }
//   Rechtecke als Anteile des Bilds (0…1, links oben 0,0). personen: null = Foto nicht lesbar.
//   Seit 1.1.0 (Fassung browser-2, „Genauer suchen + Kopf“, Karte #166): Für jede Person, zu der im ersten Lauf kein Gesicht
//   gehört, wird im vergrößerten oberen Teil ihres Kastens noch einmal nach einem Gesicht gesucht (findet Kinder und weiter
//   entfernte Personen besser). Findet auch das nichts, kommt ein geschätzter Kopfbereich als zusätzlicher Eintrag in
//   gesichter: { x, y, b, h, sicher (Wert der Person), kopf: true }. Alte Leser behandeln ihn so wie ein Gesicht.
//   erkennen() liefert null, wenn die Erkennung hier nicht verfügbar ist (dann gilt das Foto als „vielleicht mit Personen“).
//
// Erkenner: Google MediaPipe Tasks Vision 0.10.35 (Apache 2.0) mit denselben Modellen und Schwellen wie Imagicoll
// (ErkennungLauf.java): ObjectDetector mit efficientdet_lite0.tflite zählt die Klasse „person“ (ab 0,4, höchstens 25 Treffer),
// FaceDetector mit blaze_face_short_range.tflite findet Gesichter (ab 0,5). Prüfsumme SHA-256 der Modelle wird vor dem Laden geprüft.
// Dateien (relativ zu dieser Datei): modelle/*.tflite, mediapipe/vision_bundle.js, mediapipe/wasm/vision_wasm_internal.{js,wasm}.
//
// Im Browser: window.ImagicosmosPersonenErkennung. Unter Node (Tests): require(), dort gehen die Rechenteile und erstellen()
// mit gestellten Teilen (mediapipe, holen).
(function (wurzel) {
  "use strict";
  var VERSION = "1.1.0";
  var FASSUNG = "browser-2";          // Stand von Modellen, Schwellen und Ablauf; ändert sich mit ihnen (browser-2: zweiter Lauf + Kopf)
  var SCHWELLEN = { personen: 0.4, gesichter: 0.5, hoechstens: 25 };
  // Zweiter Lauf (seit 1.1.0, Werte gleich in Imagicoll): Ausschnitt = obere Hälfte des Personenkastens, links, rechts und oben
  // je 15 % der Kastenbreite Rand dazu, am Bildrand gekürzt; aus dem Originalbild geschnitten und so skaliert, dass die längere
  // Seite ziel (320) Pixel hat. Gesichter darin ab derselben Schwelle wie oben (0,5). Doppelt ist ein neues Gesicht, wenn es
  // ein vorhandenes um mehr als 30 % überlappt (Schnitt durch Vereinigung) oder seine Mitte in einem vorhandenen liegt.
  // Kopf: volle Breite des Personenkastens, oberes Drittel seiner Höhe (großzügig für Kinder und Sitzende), im Bild begrenzt.
  var ZWEITER_LAUF = { oben: 0.5, rand: 0.15, ziel: 320, doppelt: 0.3, kopfHoehe: 1 / 3 };
  var MAX_SEITE = 640;                // wie Imagicoll (Vorschaubild mit höchstens 640 Pixeln); die Modelle rechnen mit 320 bzw. 128
  var MODELLE = {
    dinge: { datei: "modelle/efficientdet_lite0.tflite", sha: "0720bf247bd76e6594ea28fa9c6f7c5242be774818997dbbeffc4da460c723bb" },
    gesichter: { datei: "modelle/blaze_face_short_range.tflite", sha: "b4578f35940bf5a1a655214a1cce5cab13eba73c1297cd78e1a04c2380b0152f" }
  };
  var MEDIAPIPE = { bundle: "mediapipe/vision_bundle.js", lader: "mediapipe/wasm/vision_wasm_internal.js", wasm: "mediapipe/wasm/vision_wasm_internal.wasm" };
  var TEXTE = {
    fehlt: "Die Personen-Erkennung ist hier nicht verfügbar. Fotos gelten deshalb als „vielleicht mit Personen“.",
    kaputt: "Die Personen-Erkennung ist beschädigt (Prüfsumme stimmt nicht). Fotos gelten deshalb als „vielleicht mit Personen“.",
    pruefen: "Personen werden geprüft …"
  };

  // Ordner dieser Datei (beim Laden gemerkt), damit Modelle und MediaPipe daneben gefunden werden
  var eigenerOrdner = (function () {
    try { var s = wurzel.document && wurzel.document.currentScript; if (s && s.src) return s.src.replace(/[^/]*([?#].*)?$/, ""); } catch (e) { /* egal */ }
    return "";
  })();

  function klemmen(v) { return Math.max(0, Math.min(1, v)); }
  function rund(v) { return Math.round(v * 1000) / 1000; }

  // ---------- Rechenteile (auch unter Node) ----------
  // Ergebnisse von MediaPipe (detect() der beiden Erkenner) → { personen, gesichter } im Format von Imagicoll.
  // breite, hoehe: Größe des Bilds, das die Erkenner bekommen haben (die Kästen kommen in Pixeln).
  function ergebnisAus(dinge, gesichter, breite, hoehe) {
    var personen = 0, liste = [];
    ((dinge && dinge.detections) || []).slice(0, SCHWELLEN.hoechstens).forEach(function (d) {
      var k = d && d.categories && d.categories[0];
      if (!k || String(k.categoryName || "").toLowerCase() !== "person") return;
      if (typeof k.score === "number" && k.score < SCHWELLEN.personen) return;
      personen++;
    });
    liste = gesichterAus(gesichter, breite, hoehe).map(gerundet);
    return { personen: personen, gesichter: liste };
  }

  // Gesichter eines detect()-Ergebnisses → [{ x, y, b, h, sicher }] als Anteile (breite × hoehe = Größe des Bilds für detect)
  function gesichterAus(gesichter, breite, hoehe) {
    var liste = [];
    ((gesichter && gesichter.detections) || []).forEach(function (d) {
      var k = d && d.boundingBox;
      if (!k || !(breite > 0) || !(hoehe > 0)) return;
      var sicher = d.categories && d.categories[0] && typeof d.categories[0].score === "number" ? d.categories[0].score : 0;
      if (sicher < SCHWELLEN.gesichter) return;
      var x = klemmen(k.originX / breite), y = klemmen(k.originY / hoehe);
      var b = klemmen((k.originX + k.width) / breite) - x, h = klemmen((k.originY + k.height) / hoehe) - y;
      if (!(b > 0) || !(h > 0)) return;
      liste.push({ x: x, y: y, b: b, h: h, sicher: sicher });
    });
    return liste;
  }
  // Personenkästen (dieselben, die gezählt werden) → [{ x, y, b, h, sicher }] als Anteile, ungerundet
  function personenKaesten(dinge, breite, hoehe) {
    var aus = [];
    ((dinge && dinge.detections) || []).slice(0, SCHWELLEN.hoechstens).forEach(function (d) {
      var k = d && d.categories && d.categories[0];
      if (!k || String(k.categoryName || "").toLowerCase() !== "person") return;
      if (typeof k.score === "number" && k.score < SCHWELLEN.personen) return;
      var q = d.boundingBox, x = 0, y = 0, b = 0, h = 0;
      if (q && breite > 0 && hoehe > 0 && [q.originX, q.originY, q.width, q.height].every(function (v) { return typeof v === "number" && isFinite(v); })) {
        x = klemmen(q.originX / breite); y = klemmen(q.originY / hoehe);
        b = klemmen((q.originX + q.width) / breite) - x; h = klemmen((q.originY + q.height) / hoehe) - y;
      }
      aus.push({ x: x, y: y, b: b, h: h, sicher: typeof k.score === "number" ? k.score : 0 });
    });
    return aus;
  }
  function mitte(r) { return { x: r.x + r.b / 2, y: r.y + r.h / 2 }; }
  function drin(p, r) { return p.x >= r.x && p.x <= r.x + r.b && p.y >= r.y && p.y <= r.y + r.h; }
  // Gehört ein Gesicht zu einem Personenkasten? Seine Mitte liegt im Kasten.
  function gesichtImKasten(g, k) { return drin(mitte(g), k); }
  // Schnitt durch Vereinigung zweier Rechtecke (0…1)
  function ueberlappung(a, c) {
    var b = Math.max(0, Math.min(a.x + a.b, c.x + c.b) - Math.max(a.x, c.x)), h = Math.max(0, Math.min(a.y + a.h, c.y + c.h) - Math.max(a.y, c.y));
    var s = b * h, v = a.b * a.h + c.b * c.h - s;
    return v > 0 ? s / v : 0;
  }
  // Ist das neue Gesicht schon da? (Überlappung über ZWEITER_LAUF.doppelt oder Mitte des einen im anderen)
  function doppelt(neu, liste) {
    return (liste || []).some(function (g) { return ueberlappung(neu, g) > ZWEITER_LAUF.doppelt || drin(mitte(neu), g) || drin(mitte(g), neu); });
  }
  // Ausschnitt für den zweiten Lauf: kasten in Anteilen, breite × hoehe = Größe des Originalbilds in Pixeln
  // → { x, y, b, h (Anteile), breite, hoehe (Pixel des vergrößerten Ausschnitts) } oder null (leer)
  function ausschnittFuer(kasten, breite, hoehe) {
    if (!kasten || !(kasten.b > 0) || !(kasten.h > 0) || !(breite > 0) || !(hoehe > 0)) return null;
    var rx = ZWEITER_LAUF.rand * kasten.b, ry = ZWEITER_LAUF.rand * kasten.b * breite / hoehe;   // Rand in gleichen Pixeln
    var x0 = klemmen(kasten.x - rx), x1 = klemmen(kasten.x + kasten.b + rx);
    var y0 = klemmen(kasten.y - ry), y1 = klemmen(kasten.y + kasten.h * ZWEITER_LAUF.oben);
    if (!(x1 > x0) || !(y1 > y0)) return null;
    var pb = (x1 - x0) * breite, ph = (y1 - y0) * hoehe, k = ZWEITER_LAUF.ziel / Math.max(pb, ph);
    return { x: x0, y: y0, b: x1 - x0, h: y1 - y0, breite: Math.max(1, Math.round(pb * k)), hoehe: Math.max(1, Math.round(ph * k)) };
  }
  // Gesicht im Ausschnitt (Anteile des Ausschnitts) → Anteile des ganzen Bilds
  function zurueckrechnen(g, a) {
    return { x: a.x + g.x * a.b, y: a.y + g.y * a.h, b: g.b * a.b, h: g.h * a.h, sicher: g.sicher };
  }
  // geschätzter Kopfbereich eines Personenkastens (Anteile), mit kopf: true
  function kopfSchaetzen(k) {
    var y = klemmen(k.y), h = Math.min(1 - y, k.h * ZWEITER_LAUF.kopfHoehe), x = klemmen(k.x), b = Math.min(1 - x, k.b);
    if (!(b > 0) || !(h > 0)) return null;
    return { x: x, y: y, b: b, h: h, sicher: k.sicher, kopf: true };
  }
  function gerundet(g) {
    var r = { x: rund(g.x), y: rund(g.y), b: rund(g.b), h: rund(g.h), sicher: rund(g.sicher) };
    if (g.kopf) r.kopf = true;
    return r;
  }
  // Zweiter Lauf: gesichter (erster Lauf, Anteile), kaesten (Personen), suchen(ausschnitt) → Gesichter im Ausschnitt (Anteile
  // des Ausschnitts) oder wirft. Jedes Gesicht gehört höchstens zu einer Person; kleinere Kästen (oft Kinder) wählen zuerst.
  // Kästen ohne Gesicht: suchen; neue Gesichter ohne Doppelte dazu; sonst (oder bei Fehler) Kopfbereich.
  // → vollständige Liste (erst die alten, dann die neuen Einträge), ungerundet
  function ergaenzen(gesichter, kaesten, suchen, breite, hoehe) {
    var liste = (gesichter || []).slice(), vergeben = liste.map(function () { return false; });
    var reihe = (kaesten || []).filter(function (k) { return k && k.b > 0 && k.h > 0; })
      .sort(function (a, c) { return a.b * a.h - c.b * c.h; });
    var offen = [];
    reihe.forEach(function (k) {
      for (var i = 0; i < liste.length; i++) if (!vergeben[i] && gesichtImKasten(liste[i], k)) { vergeben[i] = true; return; }
      offen.push(k);
    });
    offen.forEach(function (k) {
      var neu = [];
      try {
        var a = ausschnittFuer(k, breite, hoehe);
        if (a) (suchen(a) || []).forEach(function (g) { var z = zurueckrechnen(g, a); if (!doppelt(z, liste.concat(neu))) neu.push(z); });
      } catch (e) { neu = []; }
      if (neu.length) { liste = liste.concat(neu); return; }
      var kopf = kopfSchaetzen(k);
      if (kopf) liste.push(kopf);
    });
    return liste;
  }

  // SHA-256 als Hex-Text (Web Crypto; im Browser nur auf https oder localhost/127.0.0.1, unter Node immer)
  function sha256(bytes) {
    var c = wurzel.crypto && wurzel.crypto.subtle;
    if (!c) return Promise.reject(new Error("Prüfsumme geht hier nicht (kein Web Crypto)."));
    return c.digest("SHA-256", bytes).then(function (h) {
      return Array.prototype.map.call(new Uint8Array(h), function (b) { return (b < 16 ? "0" : "") + b.toString(16); }).join("");
    });
  }

  // Bild für die Erkenner: Zeichenfläche mit höchstens MAX_SEITE Pixeln. Blob/File, <img>, <canvas>, ImageBitmap.
  // Das Originalbild bleibt als quelle daran hängen (für die Ausschnitte des zweiten Laufs); fertig() gibt es frei.
  function bildVorbereiten(bild) {
    var d = wurzel.document;
    var weg = (typeof Blob !== "undefined" && bild instanceof Blob) ? wurzel.createImageBitmap(bild) : Promise.resolve(bild);
    return weg.then(function (q) {
      var w = q.naturalWidth || q.videoWidth || q.width, h = q.naturalHeight || q.videoHeight || q.height;
      if (!(w > 0) || !(h > 0)) throw new Error("Bild ohne Größe");
      var k = Math.min(1, MAX_SEITE / Math.max(w, h));
      var c = d.createElement("canvas"); c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
      var x = c.getContext("2d"); x.imageSmoothingQuality = "high"; x.drawImage(q, 0, 0, c.width, c.height);
      c.quelle = q; c.quelleBreite = w; c.quelleHoehe = h;
      c.fertig = function () { c.quelle = null; if (q !== bild && q.close) { try { q.close(); } catch (e) { /* egal */ } } };
      return c;
    });
  }

  // Ausschnitt a (aus ausschnittFuer) aus dem Originalbild, vergrößert auf a.breite × a.hoehe
  function ausschnittMachen(c, a) {
    var q = c.quelle || c, w = c.quelleBreite || c.width, h = c.quelleHoehe || c.height;
    var z = wurzel.document.createElement("canvas"); z.width = a.breite; z.height = a.hoehe;
    var x = z.getContext("2d"); x.imageSmoothingQuality = "high";
    x.drawImage(q, a.x * w, a.y * h, a.b * w, a.h * h, 0, 0, a.breite, a.hoehe);
    return z;
  }

  // ---------- Erkenner ----------
  // o = { ordner (Vorgabe: Ordner dieser Datei), holen (fetch), mediapipe (fertiges Modul, für Tests),
  //       bildVorbereiten (für Tests: bild → { width, height, … } für detect), ausschnittMachen (für Tests: (bild, a) → { width, height, … }) }
  function erstellen(o) {
    o = o || {};
    var ordner = o.ordner != null ? String(o.ordner).replace(/([^/])$/, "$1/") : eigenerOrdner;
    var holen = o.holen || (typeof wurzel.fetch === "function" ? wurzel.fetch.bind(wurzel) : null);
    var bereit = null, dinge = null, gesichter = null, zu = false;

    function modell(m) {
      if (!holen) return Promise.reject(Object.assign(new Error("kein fetch"), { art: "fehlt" }));
      return Promise.resolve(holen(ordner + m.datei)).then(function (r) {
        if (!r || !r.ok) throw Object.assign(new Error("Modell fehlt: " + m.datei), { art: "fehlt" });
        return r.arrayBuffer();
      }).then(function (puffer) {
        var bytes = new Uint8Array(puffer);
        return sha256(bytes).then(function (h) {
          if (h !== m.sha) throw Object.assign(new Error("Modell " + m.datei + " ist beschädigt (Prüfsumme stimmt nicht)"), { art: "kaputt" });
          return bytes;
        });
      });
    }
    function laden() {
      if (bereit) return bereit;
      bereit = Promise.all([
        o.mediapipe ? Promise.resolve(o.mediapipe) : import(ordner + MEDIAPIPE.bundle),
        modell(MODELLE.dinge), modell(MODELLE.gesichter)
      ]).catch(function (e) { if (!e.art) e.art = "fehlt"; throw e; }).then(function (teile) {
        var mp = teile[0];
        // Fester Pfad zu den Programmteilen: nie aus dem Internet (FilesetResolver würde sonst selbst wählen)
        var dateien = { wasmLoaderPath: ordner + MEDIAPIPE.lader, wasmBinaryPath: ordner + MEDIAPIPE.wasm };
        return Promise.all([
          mp.ObjectDetector.createFromOptions(dateien, { baseOptions: { modelAssetBuffer: teile[1], delegate: "CPU" }, runningMode: "IMAGE",
            maxResults: SCHWELLEN.hoechstens, scoreThreshold: SCHWELLEN.personen }),
          mp.FaceDetector.createFromOptions(dateien, { baseOptions: { modelAssetBuffer: teile[2], delegate: "CPU" }, runningMode: "IMAGE",
            minDetectionConfidence: SCHWELLEN.gesichter })
        ]).catch(function (e) { if (!e.art) e.art = "fehlt"; throw e; });
      }).then(function (zwei) {
        dinge = zwei[0]; gesichter = zwei[1];
        if (zu) schliessen();
        return true;
      });
      bereit.catch(function (e) { if (wurzel.console) wurzel.console.warn("Personen-Erkennung nicht verfügbar: " + (e && e.message)); });
      return bereit;
    }
    // → Promise<{ verfuegbar, meldung }>; lädt beim ersten Aufruf (danach gemerkt bis zum Neuladen der Seite)
    function verfuegbar() {
      return laden().then(function () { return { verfuegbar: true, meldung: "" }; },
        function (e) { return { verfuegbar: false, meldung: e && e.art === "kaputt" ? TEXTE.kaputt : TEXTE.fehlt }; });
    }
    // bild → Promise<{ personen, gesichter, geprueft, fassung }> oder null (nicht verfügbar). Unlesbares Bild: personen null.
    function erkennen(bild) {
      return laden().then(function () {
        if (zu) return null;
        return Promise.resolve().then(function () { return (o.bildVorbereiten || bildVorbereiten)(bild); }).then(function (c) {
          try {
            var dErg = dinge.detect(c), gErg = gesichter.detect(c);
            var r = ergebnisAus(dErg, gErg, c.width, c.height);
            // zweiter Lauf und Kopfbereiche (seit 1.1.0)
            var liste = ergaenzen(gesichterAus(gErg, c.width, c.height), personenKaesten(dErg, c.width, c.height), function (a) {
              var t = (o.ausschnittMachen || ausschnittMachen)(c, a);
              return gesichterAus(gesichter.detect(t), t.width, t.height);
            }, c.quelleBreite || c.width, c.quelleHoehe || c.height);
            return { personen: r.personen, gesichter: liste.map(gerundet), geprueft: new Date().toISOString(), fassung: FASSUNG };
          } finally { if (typeof c.fertig === "function") c.fertig(); }
        }).catch(function () {
          // Bild nicht lesbar oder Erkenner gescheitert: wie Imagicoll NULL („nicht lesbar“, nie „keine Personen“)
          return { personen: null, gesichter: [], geprueft: new Date().toISOString(), fassung: FASSUNG };
        });
      }, function () { return null; });
    }
    function schliessen() {
      zu = true;
      try { if (dinge && dinge.close) dinge.close(); } catch (e) { /* egal */ }
      try { if (gesichter && gesichter.close) gesichter.close(); } catch (e) { /* egal */ }
      dinge = gesichter = null;
    }
    return { FASSUNG: FASSUNG, verfuegbar: verfuegbar, erkennen: erkennen, schliessen: schliessen };
  }

  // Ein gemeinsamer Erkenner für die ganze Seite (lädt erst beim ersten Aufruf)
  var standard = null;
  function std() { return standard || (standard = erstellen()); }

  var api = {
    VERSION: VERSION, FASSUNG: FASSUNG, SCHWELLEN: SCHWELLEN, MAX_SEITE: MAX_SEITE, MODELLE: MODELLE, MEDIAPIPE: MEDIAPIPE, TEXTE: TEXTE,
    ZWEITER_LAUF: ZWEITER_LAUF, ergebnisAus: ergebnisAus, gesichterAus: gesichterAus, personenKaesten: personenKaesten,
    gesichtImKasten: gesichtImKasten, ueberlappung: ueberlappung, doppelt: doppelt, ausschnittFuer: ausschnittFuer,
    zurueckrechnen: zurueckrechnen, kopfSchaetzen: kopfSchaetzen, ergaenzen: ergaenzen, sha256: sha256, erstellen: erstellen,
    verfuegbar: function () { return std().verfuegbar(); },
    erkennen: function (bild) { return std().erkennen(bild); }
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  wurzel.ImagicosmosPersonenErkennung = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
