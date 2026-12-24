// Imagicruise – gezeichnete Karte mit Route (Reisebericht und Studio, Browser und Node).
//
// Zeichnet die Stationen einer Reise als Linie mit Ortsmarken vor den Küstenlinien aus weltkarte.js.
// Es wird nichts von fremden Servern geladen: keine Kartenbilder, kein Kartendienst.
// Ergebnis ist ein SVG als Text; Farben kommen aus dem Stylesheet (Klassen ik-…).
// Kartendaten seit 20.11.2026: Natural Earth 1:10 Mio. mit Land, Seen, Flüssen, Ländergrenzen und Orten (weltkarte.js).
// Grenzen: nur große Straßen und Bahnlinien (strassennetz.js, bahnnetz.js, Karte #197), keine Stadtpläne, und Reisen über die Datumsgrenze (180° Länge) werden nicht geteilt.
// Seit 20.11.2026: jede Strecke im Stil ihres Verkehrsmittels (Feld `anreise`, sonst geschätzt), mit kleinem Bild in der Mitte,
// und abspielen() lässt die Route im Browser Strecke für Strecke wachsen.
// Seit 21.12.2026 (Karte #189): Schiff und Fähre fahren über das Wasser (seeweg.js), auch über von Hand gesetzte Zwischenpunkte (`route`).
// Seit 21.12.2026 (Karte #189 Etappe 2): genaue Küsten aus OpenStreetMap für die Reisegebiete (abspieler/kuesten/, Abschnitt
// „Genaue Küsten“ unten): ab FEIN_AB statt Natural Earth gezeichnet, und der Seeweg rechnet um die Stationen damit.
// Seit 21.12.2026 (Karte #198): Orte aus GeoNames für dieselben Gebiete (abspieler/orte/, Abschnitt „Orte“), Auswahl der
// Ortsgröße (Option orte) und zu jeder Station der Ort, in dem sie liegt.
// Seit 21.12.2026 (Karte #189 Etappe 4): Schiffe fahren ab Flusshäfen auf dem Fluss (seeweg.js, Netz abspieler/flussnetz.js),
// Reiseart „Flusskreuzfahrt“ immer im Fluss; von nah gezeichnet die Flüsse des Netzes statt der groben Linien (Abschnitt „Flussnetz“).
(function (wurzel) {
  "use strict";

  var entschluesselt = {};
  var Arten = wurzel.ImagicruiseArten || (typeof require === "function" ? require("./arten.js") : null);
  // Seeweg (seeweg.js, Karte #189): erst beim Zeichnen nachsehen, die Datei kann nach karte.js geladen werden
  var seewegNode = null;
  function Seeweg() {
    if (wurzel.ImagicruiseSeeweg) return wurzel.ImagicruiseSeeweg;
    if (seewegNode === null) { try { seewegNode = typeof require === "function" ? require("./seeweg.js") : false; } catch (e) { seewegNode = false; } }
    return seewegNode || null;
  }
  var WEG_FRIST = 250;      // ms je Zeichnen für das Suchen von Wegen; was dann noch fehlt, kommt beim nächsten Zeichnen
  var wegeOffen = false;    // beim letzten svg() blieben Wege ungerechnet (bedienen zeichnet dann gleich noch einmal)
  // Ohne eigene Frist (o.wegFrist) teilen sich alle Male Zeichnen in derselben Aufgabe eine Frist: Beim Öffnen zeichnet die
  // Seite die Karte erst als Text (svg) und gleich danach noch einmal (bedienen); vorher hatte jedes die volle Frist (Karte #197,
  // Nachtest: zusammen über 700 ms bei gedrosseltem Rechner). Die Frist endet mit der Aufgabe (Microtask).
  var geteilt = null;
  function fristGeteilt() {
    if (geteilt) return geteilt;
    geteilt = { bis: Date.now() + WEG_FRIST };
    var weg = function () { geteilt = null; };
    if (typeof queueMicrotask === "function") queueMicrotask(weg); else if (typeof Promise === "function") Promise.resolve().then(weg); else geteilt = null;
    return geteilt || { bis: Date.now() + WEG_FRIST };
  }
  var NS = "http://www.w3.org/2000/svg", zaehler = 0;
  var MAX_MASSSTAB = 420;   // Pixel je Grad Breite, höchstens für die selbst gewählte Ansicht (etwa 1 km je 4 Pixel)
  var MAX_ZOOM = 3000;      // von Hand höchstens (etwa 37 m je Pixel); ab MAX_MASSSTAB weist die Karte auf die Ungenauigkeit hin

  // Gegenstück zu werkzeuge/kartendaten_bauen.py: Text → [x0, y0, x1, y1, …] in 1/genau Grad
  function entschluesseln(s) {
    var aus = [], i = 0, x = 0, y = 0, n = s.length;
    while (i < n) {
      for (var k = 0; k < 2; k++) {
        var wert = 0, schub = 0, b;
        do { b = s.charCodeAt(i++) - 63; wert |= (b & 0x1f) << schub; schub += 5; } while (b >= 0x20 && i < n);
        var d = wert & 1 ? ~(wert >> 1) : wert >> 1;
        if (k === 0) x += d; else y += d;
      }
      aus.push(x, y);
    }
    return aus;
  }

  // Ausschnitt so wählen, dass alle Stationen mit Rand hineinpassen. Ohne Stationen: die ganze Welt.
  // optionen.ansicht = { lon, lat, m } (Mitte und Pixel je Grad Breite) legt den Ausschnitt fest, z. B. nach dem Zoomen.
  function ausschnitt(stationen, breite, hoehe, optionen) {
    var o = optionen || {}, rand = o.rand != null ? o.rand : 0.16, mindest = o.mindest || 0.06;
    if (o.ansicht && isFinite(o.ansicht.m) && isFinite(o.ansicht.lon) && isFinite(o.ansicht.lat)) {
      var v = o.ansicht, kv = Math.max(0.2, Math.cos(v.lat * Math.PI / 180));
      return machen(breite, hoehe, v.lon - breite / (v.m * kv) / 2, v.lat + hoehe / v.m / 2, kv, v.m);
    }
    var west, ost, sued, nord;
    if (!stationen || !stationen.length) { west = -168; ost = 180; sued = -56; nord = 78; rand = 0; }
    else {
      west = ost = stationen[0].lon; sued = nord = stationen[0].lat;
      stationen.forEach(function (p) {
        west = Math.min(west, p.lon); ost = Math.max(ost, p.lon); sued = Math.min(sued, p.lat); nord = Math.max(nord, p.lat);
      });
    }
    var mitteLat = (sued + nord) / 2, mitteLon = (west + ost) / 2;
    var k = Math.max(0.2, Math.cos(mitteLat * Math.PI / 180));   // Längengrade werden zu den Polen hin schmaler
    var dLon = Math.max(ost - west, mindest / k) * (1 + 2 * rand), dLat = Math.max(nord - sued, mindest) * (1 + 2 * rand);
    var m = Math.min(breite / (dLon * k), hoehe / dLat);          // Pixel je Grad Breite
    // nicht näher heran, als die Kartendaten (1:10 Mio.) genau sind: sonst wirken Küsten eckig und Orte verrutscht
    m = Math.min(m, o.maxMassstab || MAX_MASSSTAB);
    dLon = breite / (m * k); dLat = hoehe / m;                     // Ausschnitt auf das Seitenverhältnis erweitern
    west = mitteLon - dLon / 2; nord = Math.min(89.5, mitteLat + dLat / 2);
    if (nord - dLat < -89.5) nord = -89.5 + dLat;
    return machen(breite, hoehe, west, nord, k, m);
  }
  function machen(breite, hoehe, west, nord, k, m) {
    var dLon = breite / (m * k), dLat = hoehe / m;
    return {
      breite: breite, hoehe: hoehe, west: west, ost: west + dLon, nord: nord, sued: nord - dLat, massstab: m, k: k,
      mitte: { lon: west + dLon / 2, lat: nord - dLat / 2, m: m },
      x: function (lon) { return (lon - west) * k * m; },
      y: function (lat) { return (nord - lat) * m; },
      lon: function (x) { return west + x / (k * m); },
      lat: function (y) { return nord - y / m; }
    };
  }

  // Vieleck an einem Rechteck abschneiden (Sutherland-Hodgman). p: [x0,y0,…]
  function beschneiden(p, x0, y0, x1, y1) {
    var kanten = [
      function (x, y) { return x >= x0; }, function (x, y) { return x <= x1; },
      function (x, y) { return y >= y0; }, function (x, y) { return y <= y1; }
    ];
    var schnitt = [
      function (ax, ay, bx, by) { return [x0, ay + (by - ay) * (x0 - ax) / (bx - ax)]; },
      function (ax, ay, bx, by) { return [x1, ay + (by - ay) * (x1 - ax) / (bx - ax)]; },
      function (ax, ay, bx, by) { return [ax + (bx - ax) * (y0 - ay) / (by - ay), y0]; },
      function (ax, ay, bx, by) { return [ax + (bx - ax) * (y1 - ay) / (by - ay), y1]; }
    ];
    for (var k = 0; k < 4 && p.length; k++) {
      var aus = [], innen = kanten[k], n = p.length;
      var ax = p[n - 2], ay = p[n - 1], aIn = innen(ax, ay);
      for (var i = 0; i < n; i += 2) {
        var bx = p[i], by = p[i + 1], bIn = innen(bx, by);
        if (bIn !== aIn) { var s = schnitt[k](ax, ay, bx, by); aus.push(s[0], s[1]); }
        if (bIn) aus.push(bx, by);
        ax = bx; ay = by; aIn = bIn;
      }
      p = aus;
    }
    return p;
  }

  // ---------- Kartendaten (weltkarte.js, Fassung 2: Natural Earth 1:10 Mio.) ----------
  // Ebenen: land und seen sind Flächen, fluesse und grenzen Linien; je Eintrag [west, sued, ost, nord, "Punkte", rang]
  // in 1/genau Grad. Fassung 1 (nur „umrisse“, 1:50 Mio.) wird weiter gelesen.
  var cache = typeof Map === "function" ? new Map() : null;
  function punkteVon(e) {
    if (!cache) return entschluesseln(e[4]);
    var p = cache.get(e);
    if (!p) { p = entschluesseln(e[4]); cache.set(e, p); }
    return p;
  }
  function ebene(welt, name) {
    if (!welt) return [];
    if (name === "land") return welt.land || welt.umrisse || [];
    return welt[name] || [];
  }

  // Linie an einem Rechteck abschneiden (Liang-Barsky je Strecke) → Liste von Teilstücken [x0,y0,x1,y1,…]
  function linieSchneiden(p, x0, y0, x1, y1) {
    var teile = [], teil = [];
    var dazu = function (x, y) { var n = teil.length; if (n < 2 || teil[n - 2] !== x || teil[n - 1] !== y) teil.push(x, y); };
    for (var i = 0; i + 3 < p.length; i += 2) {
      var ax = p[i], ay = p[i + 1], bx = p[i + 2], by = p[i + 3], dx = bx - ax, dy = by - ay, t0 = 0, t1 = 1, ok = true;
      [[-dx, ax - x0], [dx, x1 - ax], [-dy, ay - y0], [dy, y1 - ay]].forEach(function (q) {
        if (!ok) return;
        if (q[0] === 0) { if (q[1] < 0) ok = false; return; }
        var r = q[1] / q[0];
        if (q[0] < 0) { if (r > t1) ok = false; else if (r > t0) t0 = r; }
        else { if (r < t0) ok = false; else if (r < t1) t1 = r; }
      });
      if (!ok) { if (teil.length > 2) teile.push(teil); teil = []; continue; }
      if (t0 > 0 && teil.length) { if (teil.length > 2) teile.push(teil); teil = []; }
      dazu(Math.round(ax + t0 * dx), Math.round(ay + t0 * dy));
      dazu(Math.round(ax + t1 * dx), Math.round(ay + t1 * dy));
      if (t1 < 1) { if (teil.length > 2) teile.push(teil); teil = []; }
    }
    if (teil.length > 2) teile.push(teil);
    return teile;
  }

  // Eine Ebene als SVG-Pfad im Ausschnitt a. flaeche: geschlossene Umrisse (Z); maxRang: unwichtigere Einträge entfallen.
  // Punkte, die weniger als einen halben Pixel vom vorigen entfernt sind, entfallen (bei der ganzen Welt sonst sehr viele).
  function ebenePfad(welt, name, a, flaeche, maxRang, auslassen) {
    var liste = ebene(welt, name);
    if (!liste.length) return "";
    var g = welt.genau, d = "", randX = (a.ost - a.west) * 0.05, randY = (a.nord - a.sued) * 0.05;
    var x0 = (a.west - randX) * g, x1 = (a.ost + randX) * g, y0 = (a.sued - randY) * g, y1 = (a.nord + randY) * g;
    var tol = a.massstab < 10 ? 1.3 : 0.5, kleinste = tol / a.massstab * g;   // ganze Welt: gröber, sonst zu viele Punkte
    var zeichnen = function (p, zu) { d += pfadText(p, g, a, tol, zu); };
    liste.forEach(function (u) {
      if (u[2] < x0 || u[0] > x1 || u[3] < y0 || u[1] > y1) return;
      if (maxRang != null && (u[5] || 0) > maxRang) return;
      if (auslassen && auslassen(u)) return;
      if (flaeche && u[2] - u[0] < kleinste && u[3] - u[1] < kleinste) return;
      var p = punkteVon(u), innen = u[0] >= x0 && u[2] <= x1 && u[1] >= y0 && u[3] <= y1;
      if (flaeche) { if (!innen) p = beschneiden(p, x0, y0, x1, y1); if (p.length >= 6) zeichnen(p, true); }
      else (innen ? [p] : linieSchneiden(p, x0, y0, x1, y1)).forEach(function (t) { zeichnen(t, false); });
    });
    return d;
  }

  // Punkte [x0, y0, …] in 1/g Grad als SVG-Pfad im Ausschnitt a; Punkte näher als tol Pixel am vorigen entfallen
  function pfadText(p, g, a, tol, zu) {
    var lx = null, ly = null, teil = "", n = 0;
    for (var i = 0; i < p.length; i += 2) {
      var x = Math.round(a.x(p[i] / g) * 10) / 10, y = Math.round(a.y(p[i + 1] / g) * 10) / 10;
      if (lx != null && Math.abs(x - lx) < tol && Math.abs(y - ly) < tol && i + 2 < p.length) continue;
      teil += (teil ? "L" : "M") + x + " " + y; n++;
      lx = x; ly = y;
    }
    return n >= (zu ? 3 : 2) ? teil + (zu ? "Z" : "") : "";
  }

  // ---------- Genaue Küsten (abspieler/kuesten/, Karte #189 Etappe 2) ----------
  // Landflächen aus OpenStreetMap (© OpenStreetMap-Mitwirkende, ODbL) für die Reisegebiete, etwa 20 m genau, gebaut von
  // werkzeuge/kuesten_bauen.mjs. Kacheln von 1 × 1 Grad, in Blöcken von 5 × 5 Grad je Datei (kuesten/k<lon>_<lat>.js),
  // die das Studio erst lädt, wenn eine Reise oder der Ausschnitt dort liegt (gleiche Herkunft, nichts Fremdes).
  // Eine Kachel "lon_lat" ist 0 (Wasser), 1 (Land) oder eine Liste von Ringen (Text wie in weltkarte.js, "!" vorn = Loch).
  // Quelle der Kacheln: o.kuesten, sonst welt.kuesten (Reisebericht: nur die Gegend der Reise), sonst die geladenen Blöcke.
  var FEIN_AB = 120;     // ab so vielen Pixeln je Grad zeichnet die Karte die genauen Küsten (gröber sieht man keinen Unterschied)
  var FEIN_RAND = 1;     // Grad um die Stationen, in denen der Seeweg mit genauen Küsten rechnet (so viel bekommt auch der Reisebericht)
  var QUELLE_OSM = "© OpenStreetMap-Mitwirkende";
  function kuestenVon(o, welt) {
    if (o && o.kuesten) return o.kuesten;
    if (welt && welt.kuesten) return welt.kuesten;
    return welt && welt.ausschnitt ? null : wurzel.IMAGICRUISE_KUESTEN || null;
  }
  var feinCache = typeof Map === "function" ? new Map() : null, WASSER = { land: 0, ringe: [] }, LAND = { land: 1, ringe: [] };
  // Kachel (x, y) entschlüsselt → undefined (keine genauen Daten) oder { land: 0/1, ringe: [{ p, loch }] }
  function kachel(K, x, y) {
    var roh = K && K.kacheln ? K.kacheln[x + "_" + y] : undefined;
    if (roh === undefined || roh === null) return undefined;
    if (roh === 0) return WASSER;
    if (roh === 1) return LAND;
    var t = feinCache && feinCache.get(roh);
    if (!t) {
      t = { land: 0, ringe: roh.map(function (s) {
        var loch = s.charAt(0) === "!", p = entschluesseln(loch ? s.slice(1) : s);
        return { p: p, loch: loch, kasten: grenzenVon(p) };
      }) };
      if (feinCache) feinCache.set(roh, t);
    }
    return t;
  }
  // Kasten in ganzen Grad um die Stationen (mit FEIN_RAND) oder null
  function feinGegend(stationen) {
    var st = (stationen || []).filter(function (p) { return p && isFinite(p.lon) && isFinite(p.lat) && typeof p.lon === "number" && typeof p.lat === "number"; });
    if (!st.length) return null;
    var w = 180, o = -180, s = 90, n = -90;
    st.forEach(function (p) { w = Math.min(w, p.lon); o = Math.max(o, p.lon); s = Math.min(s, p.lat); n = Math.max(n, p.lat); });
    return { west: Math.max(-180, Math.floor(w - FEIN_RAND)), sued: Math.max(-85, Math.floor(s - FEIN_RAND)), ost: Math.min(180, Math.ceil(o + FEIN_RAND)), nord: Math.min(85, Math.ceil(n + FEIN_RAND)) };
  }
  // Gibt es im Kasten box genaue Küsten?
  function hatKacheln(K, box) {
    if (!K || !K.kacheln || !box) return false;
    for (var x = box.west; x < box.ost; x++) for (var y = box.sued; y < box.nord; y++) if (K.kacheln[x + "_" + y] !== undefined) return true;
    return false;
  }
  // Für den Seeweg: { kachel, genau, box } oder null
  function feinFuerWeg(K, box) {
    if (!K || !box) return null;
    return { genau: K.genau || 100000, box: box, kachel: function (x, y) { return kachel(K, x, y); } };
  }
  // Genaue Küsten im Ausschnitt a → { d: SVG-Teile, gedeckt (der ganze Ausschnitt hat genaue Daten), gezeigt (etwas gezeichnet) }
  function feinPfade(K, a) {
    var aus = { d: "", gedeckt: false, gezeigt: false };
    if (!K || !K.kacheln || a.massstab < FEIN_AB) return aus;
    var g = K.genau || 100000, randX = (a.ost - a.west) * 0.05, randY = (a.nord - a.sued) * 0.05;
    var vx0 = (a.west - randX) * g, vx1 = (a.ost + randX) * g, vy0 = (a.sued - randY) * g, vy1 = (a.nord + randY) * g;
    var meer = "", land = "", kueste = "", alle = true, rund = function (v) { return Math.round(v * 10) / 10; };
    var pxX = a.k * a.massstab / g, pxY = a.massstab / g, KLEIN_PX = 1.2, tol = a.massstab < 400 ? 0.8 : 0.5;
    for (var tx = Math.floor(a.west); tx <= Math.floor(a.ost); tx++) for (var ty = Math.floor(a.sued); ty <= Math.floor(a.nord); ty++) {
      var t = kachel(K, tx, ty);
      if (!t) { alle = false; continue; }
      var X0 = tx * g, X1 = (tx + 1) * g, Y0 = ty * g, Y1 = (ty + 1) * g;
      var rechteck = "M" + rund(a.x(tx)) + " " + rund(a.y(ty)) + "H" + rund(a.x(tx + 1)) + "V" + rund(a.y(ty + 1)) + "H" + rund(a.x(tx)) + "Z";
      meer += rechteck;
      if (t.land) { land += rechteck; continue; }
      t.ringe.forEach(function (r) {
        var p = r.p, kb = r.kasten;
        if (kb[2] < vx0 || kb[0] > vx1 || kb[3] < vy0 || kb[1] > vy1) return;                    // außerhalb des Ausschnitts
        if ((kb[2] - kb[0]) * pxX < KLEIN_PX && (kb[3] - kb[1]) * pxY < KLEIN_PX) return;        // kleiner als ein Pixel
        var innen = kb[0] >= vx0 && kb[2] <= vx1 && kb[1] >= vy0 && kb[3] <= vy1;
        var f = innen ? p : beschneiden(p, vx0, vy0, vx1, vy1);
        if (f.length >= 6) land += pfadText(f, g, a, tol, true);
        // Küstenlinie: der Ring ohne die Stücke auf dem Rand der Kachel (dort ist nur geschnitten, keine Küste)
        var teil = [], n = p.length / 2, teile = [];
        var randStueck = function (i, j) {
          var ax = p[2 * i], ay = p[2 * i + 1], bx = p[2 * j], by = p[2 * j + 1];
          return (ax === bx && (ax === X0 || ax === X1)) || (ay === by && (ay === Y0 || ay === Y1));
        };
        var start = 0;
        for (var s0 = 0; s0 < n; s0++) if (randStueck((s0 + n - 1) % n, s0)) { start = s0; break; }
        for (var k = 0; k <= n; k++) {
          var i0 = (start + k) % n, i1 = (start + k + 1) % n;
          if (k === n || randStueck(i0, i1)) { if (teil.length >= 4) teile.push(teil); teil = []; continue; }
          if (!teil.length) teil.push(p[2 * i0], p[2 * i0 + 1]);
          teil.push(p[2 * i1], p[2 * i1 + 1]);
        }
        teile.forEach(function (l) {
          (innen ? [l] : linieSchneiden(l, vx0, vy0, vx1, vy1)).forEach(function (q) { kueste += pfadText(q, g, a, tol, false); });
        });
      });
    }
    if (meer) aus.d = '<path class="ik-meer-fein" d="' + meer + '"/>' + (land ? '<path class="ik-land-fein" fill-rule="evenodd" d="' + land + '"/>' : "") +
      (kueste ? '<path class="ik-kueste" fill="none" d="' + kueste + '"/>' : "");
    aus.gedeckt = alle; aus.gezeigt = !!meer;
    return aus;
  }
  // Im Browser die Blöcke für den Kasten box ({ west, sued, ost, nord }) nachladen, wenn das Verzeichnis sie kennt
  // (kuesten/verzeichnis.js, nur im Studio, in Web-App und App). In Node werden sie gleich gelesen. → Promise (immer erfüllt)
  var abspielerOrdner = (function () {
    try { var s = typeof document !== "undefined" && document.currentScript && document.currentScript.src; return s ? s.replace(/[^\/]*$/, "") : null; } catch (e) { return null; }
  })();
  var laedt = {}, hoerer = [], meldenUhr = null, seewegNeu = false;
  // Nachladbare Daten in Blöcken: genaue Küsten (kuesten/k…) und Orte (orte/o…, Karte #198), gleich gebaut
  var DATEN = {
    kuesten: { ordner: "kuesten/", praefix: "k", verzeichnis: "IMAGICRUISE_KUESTEN_VERZEICHNIS", ablage: "IMAGICRUISE_KUESTEN", seeweg: true },
    orte: { ordner: "orte/", praefix: "o", verzeichnis: "IMAGICRUISE_ORTE_VERZEICHNIS", ablage: "IMAGICRUISE_ORTE", seeweg: false }
  };
  function verzeichnisVon(art) {
    var d = DATEN[art];
    if (!wurzel[d.verzeichnis] && typeof document === "undefined" && typeof require === "function") {
      try { require("./" + d.ordner + "verzeichnis.js"); } catch (e) { /* ohne diese Daten */ }   // Node (Tests, Werkzeuge)
    }
    return wurzel[d.verzeichnis] || null;
  }
  function datenLaden(art, box) {
    var V = verzeichnisVon(art), d = DATEN[art];
    if (!V || !box || !V.bloecke || !isFinite(box.west) || !isFinite(box.ost) || !isFinite(box.sued) || !isFinite(box.nord)) return Promise.resolve(false);
    var B = V.block || 5, K = wurzel[d.ablage], liste = [];
    for (var bx = Math.floor(box.west / B) * B; bx < box.ost; bx += B) for (var by = Math.floor(box.sued / B) * B; by < box.nord; by += B) {
      var name = bx + "_" + by;
      if (V.bloecke.indexOf(name) < 0 || (K && K.bloecke && K.bloecke[name])) continue;
      liste.push(blockLaden(art, name));
    }
    return liste.length ? Promise.all(liste).then(function () { return true; }) : Promise.resolve(false);
  }
  function kuestenLaden(box) { return datenLaden("kuesten", box); }
  function orteLaden(box) { return datenLaden("orte", box); }
  function blockLaden(art, name) {
    var d = DATEN[art], schluessel = art + ":" + name;
    if (laedt[schluessel]) return laedt[schluessel];
    if (typeof document === "undefined" || !document.createElement) {
      try { if (typeof require === "function") require("./" + d.ordner + d.praefix + name + ".js"); } catch (e) { /* fehlt: dann ohne */ }
      laedt[schluessel] = Promise.resolve();
      return laedt[schluessel];
    }
    laedt[schluessel] = new Promise(function (fertig) {
      if (!abspielerOrdner) { fertig(); return; }
      var el = document.createElement("script");
      el.src = abspielerOrdner + d.ordner + d.praefix + name + ".js";
      el.onload = function () { fertig(); neueDaten(d.seeweg); };
      el.onerror = function () { fertig(); };
      (document.head || document.documentElement).appendChild(el);
    });
    return laedt[schluessel];
  }
  // Neue Blöcke sind da: bei Küsten die Seewege neu rechnen, dann die Karten neu zeichnen lassen (einmal für mehrere Blöcke)
  function neueDaten(seeweg) {
    if (seeweg) seewegNeu = true;
    clearTimeout(meldenUhr);
    meldenUhr = setTimeout(function () {
      var S = Seeweg();
      if (S && seewegNeu) S.vergessen();
      seewegNeu = false;
      hoerer = hoerer.filter(function (f) { try { return f() !== false; } catch (e) { return false; } });
    }, 40);
  }
  // fn() wird nach dem Laden neuer Küsten aufgerufen; gibt sie false zurück, wird sie vergessen
  function beiKuesten(fn) { if (typeof fn === "function") hoerer.push(fn); }
  // Für den Reisebericht: die Kacheln im Kasten box (vorher laden) → { genau, quelle, box, kacheln } oder null
  function kuestenAusschnitt(box) {
    return kuestenLaden(box).then(function () {
      var K = wurzel.IMAGICRUISE_KUESTEN;
      if (!K || !K.kacheln || !box) return null;
      var aus = {}, zahl = 0;
      for (var x = box.west; x < box.ost; x++) for (var y = box.sued; y < box.nord; y++) {
        var t = K.kacheln[x + "_" + y];
        if (t !== undefined) { aus[x + "_" + y] = t; zahl++; }
      }
      return zahl ? { genau: K.genau || 100000, quelle: QUELLE_OSM + " (ODbL)", box: box, kacheln: aus } : null;
    });
  }

  // ---------- Flussnetz (abspieler/flussnetz.js, Karte #189 Etappe 4) ----------
  // Schiffbare Flüsse und Kanäle aus OpenStreetMap (© OpenStreetMap-Mitwirkende, ODbL), gebaut von werkzeuge/flussnetz_bauen.mjs.
  // Der Seeweg fährt darauf (seeweg.js). Ab FLUSS_AB zeichnet die Karte diese Linien (so breit wie ein großer Fluss) und lässt
  // die groben Flüsse aus Natural Earth weg, die daneben liegen: Die Route liegt dann im gezeichneten Fluss.
  // Quelle: o.netz, sonst welt.flussnetz (Reisebericht: Ausschnitt), sonst die geladene Datei (Studio).
  var FLUSS_AB = 120;       // Pixel je Grad
  var FLUSS_BREITE_M = 220; // so breit (Meter) wird ein Fluss des Netzes gezeichnet, mindestens 1,6 und höchstens 7 Pixel
  function netzFuer(o, welt) { var S = Seeweg(); return S && S.netzVon ? S.netzVon(o, welt) : null; }
  var gedecktCache = typeof WeakMap === "function" ? new WeakMap() : null;
  // Liegt die grobe Flusslinie u fast ganz am Netz (3/4 der Proben bis 2 km)? Dann zeichnet die Karte stattdessen das Netz.
  function vomNetzGedeckt(netz, u) {
    var c = gedecktCache && gedecktCache.get(u);
    if (c && c.netz === netz) return c.ja;
    var S = Seeweg(), p = punkteVon(u), n = p.length / 2, proben = Math.min(n, 9), nah = 0, g = 1000;
    for (var i = 0; i < proben; i++) {
      var j = Math.round(i * (n - 1) / Math.max(1, proben - 1));
      if (S.abstandZumNetz(netz, { lon: p[2 * j] / g, lat: p[2 * j + 1] / g }, 2000) < 2000) nah++;
    }
    var ja = nah >= proben * 0.75;
    if (gedecktCache) gedecktCache.set(u, { netz: netz, ja: ja });
    return ja;
  }
  // Linien des Netzes im Ausschnitt a als SVG oder ""
  function netzPfad(netz, a) {
    var S = Seeweg();
    if (!netz || !S || a.massstab < FLUSS_AB) return "";
    var d = "", box = { west: a.west - 0.05, ost: a.ost + 0.05, sued: a.sued - 0.05, nord: a.nord + 0.05 }, g = 100000, tol = 0.6;
    S.netzLinien(netz, box).forEach(function (p) {
      var q = [];
      for (var i = 0; i < p.length; i++) q.push(Math.round(p[i] * g));
      linieSchneiden(q, box.west * g, box.sued * g, box.ost * g, box.nord * g).forEach(function (t) { d += pfadText(t, g, a, tol, false); });
    });
    if (!d) return "";
    var breite = Math.max(1.6, Math.min(7, FLUSS_BREITE_M / 111320 * a.massstab));
    return '<path class="ik-fluss ik-fluss-netz" fill="none" style="stroke-width:' + breite.toFixed(1) + 'px" d="' + d + '"/>';
  }

  // ---------- Straßen und Bahnlinien (abspieler/strassennetz.js, bahnnetz.js, Karte #197) ----------
  // Große Straßen und Bahnlinien aus OpenStreetMap (© OpenStreetMap-Mitwirkende, ODbL), gebaut von werkzeuge/strassennetz_bauen.mjs.
  // Auto, Bus, Wohnmobil und Motorrad fahren darauf, die Bahn auf den Schienen (seeweg.js, Abschnitt „Landweg“). Ab LAND_AB
  // zeichnet die Karte sie dezent unter Flüssen und Strecken. Quelle wie beim Flussnetz: o, sonst die Kartendatei, sonst geladen.
  var LAND_AB = 200;        // Pixel je Grad (etwa 550 m je Pixel; bei 120 wie die Flüsse wurde die Übersicht einer Rundreise durch Westeuropa schon unruhig und die Karte um ein Viertel größer)
  function landPfad(art, klasse, o, welt, a) {
    var S = Seeweg();
    if (!S || !S.landNetzVon || a.massstab < LAND_AB) return "";
    var roh = S.landNetzVon(art, o, welt);
    if (!roh) return "";
    // je Linie nur die Stücke im Kasten (mit einem Punkt davor und danach), Punkte unter tol Pixel Abstand entfallen
    var d = "", box = { west: a.west - 0.05, ost: a.ost + 0.05, sued: a.sued - 0.05, nord: a.nord + 0.05 }, tol = 0.8;
    var drin = function (x, y) { return x >= box.west && x <= box.ost && y >= box.sued && y <= box.nord; };
    S.netzLinienLeicht(roh, box).forEach(function (p) {
      var n = p.length / 2, lx = null, ly = null, teil = "", stk = 0;
      for (var i = 0; i < n; i++) {
        var nah = drin(p[2 * i], p[2 * i + 1]) || (i > 0 && drin(p[2 * i - 2], p[2 * i - 1])) || (i + 1 < n && drin(p[2 * i + 2], p[2 * i + 3]));
        if (!nah) { if (stk >= 2) d += teil; teil = ""; stk = 0; lx = null; continue; }
        var x = Math.round(a.x(p[2 * i]) * 10) / 10, y = Math.round(a.y(p[2 * i + 1]) * 10) / 10;
        if (lx != null && Math.abs(x - lx) < tol && Math.abs(y - ly) < tol && i + 1 < n) continue;
        teil += (teil ? "L" : "M") + x + " " + y; stk++; lx = x; ly = y;
      }
      if (stk >= 2) d += teil;
    });
    return d ? '<path class="' + klasse + '" fill="none" d="' + d + '"/>' : "";
  }

  // ---------- Orte (abspieler/orte/, Karte #198) ----------
  // Städte, Kleinstädte und Dörfer aus GeoNames (© GeoNames, CC BY 4.0) für dieselben Gebiete wie die genauen Küsten, gebaut
  // von werkzeuge/orte_bauen.mjs. Kacheln von 1 × 1 Grad in Blöcken von 5 × 5 Grad (orte/o<lon>_<lat>.js), nachgeladen wie
  // die Küsten. Eine Kachel "lon_lat" ist eine Liste [x, y, "Name", rang] (x, y in 1/genau Grad ab der Südwestecke, rang in
  // Zehnteln, kleiner = wichtiger, nach Rang sortiert). Gibt es eine Kachel, gilt sie: Orte aus weltkarte.js (Natural Earth)
  // in dieser Kachel entfallen, sonst stünden sie doppelt da. Außerhalb der Gebiete bleibt Natural Earth.
  // Auswahl „Orte auf der Karte“ (reise.kartenorte): keine · gross · stadt (Vorgabe) · kleinstadt · dorf.
  var QUELLE_ORTE = "© GeoNames";
  var ORTE_AB = 50;          // ab so vielen Pixeln je Grad lädt das Studio die Orte des Ausschnitts (sonst nur um die Stationen)
  var ORTSKLASSEN = [{ id: "gross", bis: 55 }, { id: "stadt", bis: 69 }, { id: "kleinstadt", bis: 89 }, { id: "dorf", bis: 999 }];
  var ORTE_WAHL = ["keine", "gross", "stadt", "kleinstadt", "dorf"], ORTE_VORGABE = "stadt";
  // Auswahl → höchste Klasse (Index in ORTSKLASSEN), -1 = keine. false (alte Option orte: false) = keine.
  function orteStufe(wahl) {
    if (wahl === false) return -1;
    var i = ORTE_WAHL.indexOf(typeof wahl === "string" ? wahl : ORTE_VORGABE);
    return (i < 0 ? ORTE_WAHL.indexOf(ORTE_VORGABE) : i) - 1;
  }
  function klasseVon(rang) { for (var i = 0; i < ORTSKLASSEN.length; i++) if (rang <= ORTSKLASSEN[i].bis) return i; return ORTSKLASSEN.length - 1; }
  function orteVon(o, welt) {
    if (o && o.ortsKacheln) return o.ortsKacheln;
    if (welt && welt.orteFein) return welt.orteFein;
    return welt && welt.ausschnitt ? null : wurzel.IMAGICRUISE_ORTE || null;
  }
  function ortsKachel(Q, x, y) { return Q && Q.kacheln ? Q.kacheln[x + "_" + y] : undefined; }
  // Natural-Earth-Ort ort = [x, y, name, scalerank] (in 1/welt.genau Grad) als gemeinsamer Eintrag
  function neOrt(ort, g) { return { lon: ort[0] / g, lat: ort[1] / g, name: ort[2], stufe: ort[3], klasse: ort[3] <= 4 ? 0 : 1, gross: ort[3] <= 2 }; }
  function feinOrt(e, x, y, gq) { return { lon: x + e[0] / gq, lat: y + e[1] / gq, name: e[2], stufe: e[3] / 10, klasse: klasseVon(e[3]), gross: e[3] <= 40 }; }
  // Ort zu einem Punkt mit Fotos (Station): die nächste Kleinstadt oder größere Stadt bis 10 km (große Städte bis 15 km),
  // größere Orte bevorzugt (eine doppelt so große Entfernung zählt bei einem um 1,2 Ränge wichtigeren Ort gleich);
  // sonst der nächste Ort bis 5 km; liegt der Punkt mitten in einem Dorf (bis 1,5 km) und die Stadt weiter weg, das Dorf.
  // Unabhängig von der Auswahl (außer „keine“). → Eintrag oder null
  function stationsOrt(p, Q, welt) {
    var lx = Math.floor(p.lon), ly = Math.floor(p.lat), kand = [], gedeckt = false;
    for (var x = lx - 1; x <= lx + 1; x++) for (var y = ly - 1; y <= ly + 1; y++) {
      var l = ortsKachel(Q, x, y);
      if (l === undefined) continue;
      if (x === lx && y === ly) gedeckt = true;
      for (var i = 0; i < l.length; i++) kand.push(feinOrt(l[i], x, y, Q.genau || 1000));
    }
    if (!gedeckt && welt && welt.orte && welt.genau) {   // außerhalb der Gebiete: Orte aus Natural Earth (meist Städte)
      var g = welt.genau, x0 = (p.lon - 0.3) * g, x1 = (p.lon + 0.3) * g, y0 = (p.lat - 0.2) * g, y1 = (p.lat + 0.2) * g;
      welt.orte.forEach(function (ort) {
        if (ort[0] < x0 || ort[0] > x1 || ort[1] < y0 || ort[1] > y1 || ortsKachel(Q, Math.floor(ort[0] / g), Math.floor(ort[1] / g)) !== undefined) return;
        var e = neOrt(ort, g); e.stufe = 6; e.klasse = 1; kand.push(e);   // Natural Earth kennt die Größe nicht genau: wie eine Stadt
      });
    }
    var best = null, bestD = 0, wert = Infinity, nah = null, nahD = 5;
    kand.forEach(function (e) {
      var d = km(p, e);
      if (e.klasse <= 2 && d <= (e.klasse === 0 ? 15 : 10)) {
        var w = d / Math.pow(2, (8.9 - e.stufe) / 1.2);
        if (w < wert) { wert = w; best = e; bestD = d; }
      }
      if (d <= nahD) { nahD = d; nah = e; }
    });
    // mitten in einem Dorf (bis 1,5 km), die Stadt aber weiter weg: dann das Dorf (Portofino statt Rapallo)
    if (best && nah && nah !== best && nahD <= 1.5 && bestD > 3 && bestD > 3 * nahD) return nah;
    return best || nah;
  }
  // Gemerkt je Datenquelle und Zahl geladener Blöcke (sonst sucht jedes Zeichnen für jede Station neu)
  var stOrtCache = typeof WeakMap === "function" ? new WeakMap() : null, OHNE_Q = {};
  function stationsOrtGemerkt(p, Q, welt) {
    if (!stOrtCache) return stationsOrt(p, Q, welt);
    var schl = Q || OHNE_Q, stand = (Q && Q.bloecke ? Object.keys(Q.bloecke).length : 0) + "|" + (welt && welt.orte ? welt.orte.length : 0);
    var c = stOrtCache.get(schl);
    if (!c || c.stand !== stand) { c = { stand: stand, je: {} }; stOrtCache.set(schl, c); }
    var k = p.lon + "," + p.lat;
    if (!(k in c.je)) c.je[k] = stationsOrt(p, Q, welt);
    return c.je[k];
  }
  // Für den Reisebericht: die Ortskacheln im Kasten box, nur bis zur gewählten Klasse; Orte bis 15 km um eine Station
  // bleiben immer (für den Ort zur Station). → Promise<{ genau, quelle, box, kacheln } oder null>
  function orteAusschnitt(box, wahl, stationen) {
    var stufe = orteStufe(wahl);
    if (stufe < 0 || !box) return Promise.resolve(null);
    return orteLaden(box).then(function () {
      var Q = wurzel.IMAGICRUISE_ORTE;
      if (!Q || !Q.kacheln) return null;
      var aus = {}, zahl = 0, gq = Q.genau || 1000, bis = ORTSKLASSEN[stufe].bis;
      var st = (stationen || []).filter(function (p) { return p && isFinite(p.lon) && isFinite(p.lat); });
      for (var x = box.west; x < box.ost; x++) for (var y = box.sued; y < box.nord; y++) {
        var l = Q.kacheln[x + "_" + y];
        if (l === undefined) continue;
        var nahe = st.filter(function (p) { return p.lon > x - 0.3 && p.lon < x + 1.3 && p.lat > y - 0.2 && p.lat < y + 1.2; });
        aus[x + "_" + y] = l.filter(function (e) {
          if (e[3] <= bis) return true;
          var ort = { lon: x + e[0] / gq, lat: y + e[1] / gq };
          return nahe.some(function (p) { return km(p, ort) <= 15; });
        });
        zahl++;
      }
      return zahl ? { genau: gq, quelle: QUELLE_ORTE + " (CC BY 4.0)", box: box, kacheln: aus } : null;
    });
  }
  // Gleicher Name? (Groß- und Kleinschreibung, Akzente egal); enthält der Name der Station den Ort als Wort, gilt er als genannt
  function nameNorm(s) { return String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/ß/g, "ss").trim(); }
  function nenntOrt(stationsName, ortsName) {
    var a = nameNorm(stationsName), b = nameNorm(ortsName);
    if (!a || !b) return false;
    if (a === b) return true;
    var i = a.indexOf(b);
    while (i >= 0) {
      var vor = i === 0 ? "" : a.charAt(i - 1), nach = a.charAt(i + b.length);
      if (!/[a-z0-9]/.test(vor) && !/[a-z0-9]/.test(nach)) return true;
      i = a.indexOf(b, i + 1);
    }
    // andere Schreibweise desselben Namens („Pompeji“ und „Pompei“): ein Wort der Station beginnt fast gleich
    if (/[^a-z0-9]/.test(b)) return false;
    return a.split(/[^a-z0-9]+/).some(function (w) {
      var n = 0, kurz = Math.min(w.length, b.length);
      while (n < kurz && w.charAt(n) === b.charAt(n)) n++;
      return n >= 5 && n >= 0.8 * kurz && Math.abs(w.length - b.length) <= 2;
    });
  }

  // Gegenstück zu entschluesseln (für den Ausschnitt der Daten im Reisebericht)
  function verschluesseln(p) {
    var aus = "", vx = 0, vy = 0;
    for (var i = 0; i < p.length; i += 2) {
      [p[i] - vx, p[i + 1] - vy].forEach(function (d) {
        var n = d < 0 ? ~(d << 1) : d << 1;
        while (n >= 0x20) { aus += String.fromCharCode((0x20 | (n & 0x1f)) + 63); n >>= 5; }
        aus += String.fromCharCode(n + 63);
      });
      vx = p[i]; vy = p[i + 1];
    }
    return aus;
  }
  function grenzenVon(p) {
    var w = Infinity, s = Infinity, o = -Infinity, n = -Infinity;
    for (var i = 0; i < p.length; i += 2) { w = Math.min(w, p[i]); o = Math.max(o, p[i]); s = Math.min(s, p[i + 1]); n = Math.max(n, p[i + 1]); }
    return [w, s, o, n];
  }
  // Nur der Teil der Kartendaten in r = { west, sued, ost, nord } (Grad), Flächen und Linien am Rand abgeschnitten.
  // r.kuesten: dazu die genauen Küsten (Ergebnis von kuestenAusschnitt).
  // Für den Reisebericht: Er braucht nur die Gegend der Reise (statt 3 MB meist wenige hundert KB).
  function datenAusschnitt(welt, r) {
    var g = welt.genau, x0 = Math.round(r.west * g), x1 = Math.round(r.ost * g), y0 = Math.round(r.sued * g), y1 = Math.round(r.nord * g);
    var aus = { version: 2, genau: g, quelle: welt.quelle || "Natural Earth (gemeinfrei)", ausschnitt: { west: r.west, sued: r.sued, ost: r.ost, nord: r.nord } };
    ["land", "seen", "fluesse", "grenzen"].forEach(function (name) {
      var flaeche = name === "land" || name === "seen", liste = [];
      ebene(welt, name).forEach(function (u) {
        if (u[2] < x0 || u[0] > x1 || u[3] < y0 || u[1] > y1) return;
        if (u[0] >= x0 && u[2] <= x1 && u[1] >= y0 && u[3] <= y1) { liste.push(u); return; }
        var p = punkteVon(u);
        (flaeche ? [beschneiden(p, x0, y0, x1, y1)] : linieSchneiden(p, x0, y0, x1, y1)).forEach(function (t) {
          if (t.length < (flaeche ? 6 : 4)) return;
          t = t.map(Math.round);   // Schnittpunkte sind Kommazahlen; gespeichert werden ganze Tausendstel Grad
          liste.push(grenzenVon(t).concat([verschluesseln(t), u[5] || 0]));
        });
      });
      aus[name] = liste;
    });
    aus.orte = (welt.orte || []).filter(function (o) { return o[0] >= x0 && o[0] <= x1 && o[1] >= y0 && o[1] <= y1; });
    if (r.kuesten) { aus.kuesten = r.kuesten; aus.quelle += "; Küsten " + QUELLE_OSM + " (ODbL)"; }   // genaue Küsten (kuestenAusschnitt)
    if (r.orte) { aus.orteFein = r.orte; aus.quelle += "; Orte " + QUELLE_ORTE + " (CC BY 4.0)"; }      // Orte (orteAusschnitt, Karte #198)
    if (r.flussnetz) { aus.flussnetz = r.flussnetz; aus.quelle += "; Flüsse " + QUELLE_OSM + " (ODbL)"; }   // Flussnetz (Karte #189 Etappe 4)
    if (r.strassennetz || r.bahnnetz) aus.quelle += "; " + (r.strassennetz && r.bahnnetz ? "Straßen und Bahnlinien" : r.strassennetz ? "Straßen" : "Bahnlinien") + " " + QUELLE_OSM + " (ODbL)";   // Karte #197
    if (r.strassennetz) aus.strassennetz = r.strassennetz;
    if (r.bahnnetz) aus.bahnnetz = r.bahnnetz;
    return aus;
  }
  // Kartendaten als Inhalt von weltkarte.js
  function datenJs(welt) {
    return "// Kartendaten für diesen Reisebericht (Ausschnitt). Quelle: " + (welt.quelle || "Natural Earth (gemeinfrei)") + ".\n" +
      "(function (w) { w.IMAGICRUISE_WELT = " + JSON.stringify(welt) + ";\n" +
      "  if (typeof module !== \"undefined\" && module.exports) module.exports = w.IMAGICRUISE_WELT;\n" +
      "})(typeof globalThis !== \"undefined\" ? globalThis : this);\n";
  }

  // Wie viel Einzelheiten der Maßstab verträgt (m = Pixel je Grad): ganze Welt etwa 2, Europa 25, eine Region 150
  function stufe(m) { return Math.log(Math.max(1, m)) / Math.LN2; }

  // ---------- Verkehrsmittel ----------
  // Entfernung in km (Großkreis)
  function km(a, b) {
    var r = Math.PI / 180, dLat = (b.lat - a.lat) * r, dLon = (b.lon - a.lon) * r;
    var h = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
    return 12742 * Math.asin(Math.min(1, Math.sqrt(h)));
  }
  // Verkehrsmittel der Strecke von a nach b: eingetragen (b.anreise) oder geschätzt → { id, geschaetzt }
  // Schätzung: Kreuzfahrt (auch Flusskreuzfahrt) von Tag zu Tag Schiff, über 600 km Flugzeug, unter 3 km zu Fuß, Kreuzfahrt am selben Tag Bus, sonst Auto.
  function verkehrsmittel(a, b, reiseart) {
    var v = b && Arten ? Arten.verkehrsmittel(b.anreise) : null;
    if (v) return { id: v.id, geschaetzt: false };
    var d = km(a, b), gleicherTag = a.tag === b.tag, kreuz = reiseart === "kreuzfahrt" || reiseart === "flusskreuzfahrt";
    return { id: kreuz && !gleicherTag ? "schiff" : d > 600 ? "flugzeug" : d < 3 ? "zufuss" : kreuz ? "bus" : "auto", geschaetzt: true };
  }
  function linieVon(id) { var v = Arten && Arten.verkehrsmittel(id); return v || { id: id, linie: "strasse" }; }

  // Kleine Bilder der Verkehrsmittel (eigene Zeichnung, Mitte bei 0/0, etwa −10 bis 10; Löcher über evenodd)
  function ring(x, y, r, innen) {
    var k = function (rr) { return "M" + (x - rr) + " " + y + "a" + rr + " " + rr + " 0 1 0 " + 2 * rr + " 0a" + rr + " " + rr + " 0 1 0 " + -2 * rr + " 0z"; };
    return k(r) + (innen ? k(innen) : "");
  }
  var BILDER = {
    schiff: "M-10 3h20l-3.5 5h-13zM-7 -1h13v3h-13zM-3 -5h6v3.2h-6zM1 -9h2.5v3.6h-2.5z",
    faehre: "M-10 2h20l-2.5 5h-15zM-8 -5h16v6h-16zM-6 -3.5h3v2.5h-3zM-1.5 -3.5h3v2.5h-3zM3 -3.5h3v2.5h-3z",
    flugzeug: "M0 -10c1.1 0 1.7 1.3 1.7 2.8v4.4l8.3 4.6v2.2l-8.3-2.6v4.9l2.6 2v1.7l-4.3-1.1-4.3 1.1v-1.7l2.6-2v-4.9l-8.3 2.6v-2.2l8.3-4.6v-4.4c0-1.5.6-2.8 1.7-2.8z",
    bahn: "M-6 -10h12a3 3 0 0 1 3 3v10a3 3 0 0 1-3 3h-12a3 3 0 0 1-3-3v-10a3 3 0 0 1 3-3zM-6 -7v5h12v-5zM-5 1.5v2h2.5v-2zM2.5 1.5v2h2.5v-2zM-6 7l-3 4h2.6l2.4-4zM6 7l3 4h-2.6l-2.4-4z",
    bus: "M-8 -9h16a2 2 0 0 1 2 2v12h-20v-12a2 2 0 0 1 2-2zM-7 -6v5h14v-5zM-8 5h4v3h-4zM4 5h4v3h-4z",
    auto: "M-10 1.5l2.2-5.5c.3-.8 1-1.3 1.9-1.3h11.8c.9 0 1.6.5 1.9 1.3l2.2 5.5v4.5h-20zM-6.5 -3l-1.4 3.5h15.8l-1.4-3.5zM-9 6h5v3h-5zM4 6h5v3h-5z",
    wohnmobil: "M-10 -8h12v14h-12zM-8 -6v3h4v-3zM-2 -6v3h3v-3zM2 -3h4.5l3.5 4v5h-8zM-8 6h4v3h-4zM4 6h4v3h-4z",
    motorrad: ring(-6, 4, 3.6, 1.8) + ring(6, 4, 3.6, 1.8) + "M-4 2l3-5h5l2 2h3l-2 3h-5zM3 -6.5h3.5v1.6h-3.5z",
    fahrrad: ring(-6, 3, 4, 3) + ring(6, 3, 4, 3) + "M-6.6 3.5l3.6-7.5h7.6l2.4 7h-1.7l-1.8-5.3-4.9 5.8h-1.6l4.9-5.8h-3.9l-3 6zM-4 -6h3.5v1.4h-3.5z",
    zufuss: ring(1, -8, 2.3) + "M-1 -5h3l2 5 3 1.5-.7 1.5-3.6-1.8-1-2-1.2 4.5 3 3v5h-2v-4l-3-2.8-1.8 6.8h-2.1l3-12-2.4 1.6v3.4h-1.8v-4.5z",
    seilbahn: "M-11 -8l22-4v1.4l-22 4zM-.6 -9h1.2v4h-1.2zM-6 -5h12l1.5 10h-15zM-4.5 -3v4h9v-4z"
  };
  function bildSvg(id, r) {
    return '<circle r="' + r + '"/><path fill-rule="evenodd" transform="scale(' + (r / 13).toFixed(3) + ')" d="' + (BILDER[id] || BILDER.auto) + '"/>';
  }
  // Pfad einer Strecke: gerade, beim Flugzeug als Bogen nach oben → { d, mitte: [x, y], laenge }
  function strecke(p, q, bogen) {
    var dx = q.x - p.x, dy = q.y - p.y, l = Math.sqrt(dx * dx + dy * dy) || 1;
    if (!bogen) return { d: "M" + p.x + " " + p.y + "L" + q.x + " " + q.y, mitte: [(p.x + q.x) / 2, (p.y + q.y) / 2], laenge: l };
    var nx = -dy / l, ny = dx / l;
    if (ny > 0) { nx = -nx; ny = -ny; }
    var h = l * 0.2, cx = Math.round(((p.x + q.x) / 2 + nx * h) * 10) / 10, cy = Math.round(((p.y + q.y) / 2 + ny * h) * 10) / 10;
    return { d: "M" + p.x + " " + p.y + "Q" + cx + " " + cy + " " + q.x + " " + q.y, mitte: [0.25 * p.x + 0.5 * cx + 0.25 * q.x, 0.25 * p.y + 0.5 * cy + 0.25 * q.y], laenge: l * 1.1 };
  }

  // Pfad durch mehrere Punkte (Seeweg) → { d, mitte, laenge }; mitte = Hälfte des Weges, nicht der Luftlinie
  function streckeDurch(pk) {
    var d = "", laengen = [0];
    for (var i = 0; i < pk.length; i++) {
      d += (i ? "L" : "M") + pk[i][0] + " " + pk[i][1];
      if (i) laengen.push(laengen[i - 1] + Math.hypot(pk[i][0] - pk[i - 1][0], pk[i][1] - pk[i - 1][1]));
    }
    var l = laengen[laengen.length - 1] || 1, halb = l / 2, mitte = pk[0];
    for (var j = 1; j < pk.length; j++) if (laengen[j] >= halb) {
      var t = (halb - laengen[j - 1]) / ((laengen[j] - laengen[j - 1]) || 1);
      mitte = [pk[j - 1][0] + t * (pk[j][0] - pk[j - 1][0]), pk[j - 1][1] + t * (pk[j][1] - pk[j - 1][1])];
      break;
    }
    return { d: d, mitte: mitte, laenge: l };
  }
  // Weg der Strecke a → b für ihre Linienart („wasser“, seeweg.js; bei einer Flusskreuzfahrt „fluss“; seit Karte #197 auch „strasse“
  // und „schiene“ auf dem Straßen- und Bahnnetz), über die von Hand gesetzten Zwischenpunkte
  // (b.route). → [[lon, lat], …] oder null (gerade Linie). zeit = { bis } begrenzt das Rechnen je Zeichnen.
  // fein: genaue Küsten für den Seeweg (feinFuerWeg)
  function wegVon(a, b, linie, welt, zeit, fein, reiseart) {
    var S = Seeweg();
    if (!S || !S.hatWeg(linie) || !welt) return null;
    var nurGemerkt = !!(zeit && Date.now() > zeit.bis);
    var art = linie === "wasser" && reiseart === "flusskreuzfahrt" && S.hatWeg("fluss") ? "fluss" : linie;   // Flusskreuzfahrt: immer im Fluss
    var w = S.strecke(art, { lon: a.lon, lat: a.lat }, { lon: b.lon, lat: b.lat }, b.route, { welt: welt, punkte: punkteVon, nurGemerkt: nurGemerkt, fein: fein || null,
      landFrist: zeit ? Math.max(1, zeit.bis - Date.now()) : null });   // Straße und Bahn: nur die übrige Zeit, Rest beim nächsten Zeichnen
    if (!w) { wegeOffen = true; return null; }
    return w.length > 2 ? w : null;
  }

  function esc(s) { return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }

  // Schöne Länge für den Maßstab: 1, 2, 5, 10, 20, 50 … km
  function massstab(a) {
    var kmJeGrad = 111.2, ziel = a.breite / 5 / a.massstab * kmJeGrad, stufen = [1, 2, 5], km = 1, z = 1;
    for (var i = 0; i < 40; i++) {
      var w = stufen[i % 3] * Math.pow(10, Math.floor(i / 3) - 1);
      if (w > ziel) break;
      km = w; z = i;
    }
    return { km: km, px: km / kmJeGrad * a.massstab };
  }

  // optionen: { stationen: [{lat, lon, name, tag, anreise}], breite, hoehe, welt, aktiverTag (Nummer ab 0 oder null),
  //             namen (true: Ortsnamen zeigen), titel (für Vorleseprogramme), reiseart (für die Schätzung der Verkehrsmittel),
  //             ansicht ({ lon, lat, m }, siehe ausschnitt), orte ("keine" | "gross" | "stadt" (Vorgabe) | "kleinstadt" | "dorf";
//             false wie "keine"), ziehbar (Marken zum Verschieben, Studio) }
  function svg(optionen) {
    var o = optionen || {}, st = (o.stationen || []).filter(function (p) { return typeof p.lat === "number" && typeof p.lon === "number"; });
    var b = o.breite || 800, h = o.hoehe || 480, a = ausschnitt(st, b, h, o), r = Math.max(9, Math.min(13, b / 60));
    var aktiv = typeof o.aktiverTag === "number" ? o.aktiverTag : null;
    var aus = '<svg class="ik-karte" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + b + " " + h + '" role="img" aria-label="' + esc(o.titel || "Karte der Reise") + '">';
    aus += '<rect class="ik-meer" width="' + b + '" height="' + h + '"/>';
    var welt = o.welt || wurzel.IMAGICRUISE_WELT, st0 = stufe(a.massstab);
    var land = ebenePfad(welt, "land", a, true);
    if (land) aus += '<path class="ik-land" d="' + land + '"/>';
    // genaue Küsten über Natural Earth, wo es sie gibt (je Kachel erst Meer, dann Land, dann die Küstenlinie)
    var K = kuestenVon(o, welt), gegendFein = feinGegend(st), fein = feinPfade(K, a);
    aus += fein.d;
    if (!o.kuesten && !(welt && welt.ausschnitt)) {   // Studio: fehlende Blöcke nachladen (danach zeichnet bedienen neu)
      kuestenLaden(gegendFein);
      if (a.massstab >= FEIN_AB) kuestenLaden({ west: a.west, sued: a.sued, ost: a.ost, nord: a.nord });
    }
    // Orte (Karte #198): Auswahl o.orte, Daten wie bei den Küsten aus o, dem Bericht oder den geladenen Blöcken
    var orteStufeJetzt = orteStufe(o.orte);
    if (orteStufeJetzt >= 0 && !o.ortsKacheln && !(welt && welt.ausschnitt)) {   // Studio: fehlende Blöcke nachladen (in Node gleich da)
      orteLaden(gegendFein);
      if (a.massstab >= ORTE_AB) orteLaden({ west: a.west, sued: a.sued, ost: a.ost, nord: a.nord });
    }
    var Q = orteStufeJetzt >= 0 ? orteVon(o, welt) : null;
    var seen = ebenePfad(welt, "seen", a, true, st0 + 2);
    if (seen) aus += '<path class="ik-see" d="' + seen + '"/>';
    // Flussnetz (Karte #189 Etappe 4): von nah die genauen Flüsse, die groben daneben entfallen
    // Straßen und Bahnlinien (Karte #197): von nah dezent unter Flüssen und Strecken
    var landSvg = landPfad("strasse", "ik-strasse-netz", o, welt, a) + landPfad("schiene", "ik-bahn-netz", o, welt, a);
    aus += landSvg;
    var netz = a.massstab >= FLUSS_AB ? netzFuer(o, welt) : null, netzLinienSvg = netz ? netzPfad(netz, a) : "";
    var fluesse = ebenePfad(welt, "fluesse", a, false, st0 + 1, netzLinienSvg ? function (u) { return vomNetzGedeckt(netz, u); } : null);
    if (fluesse) aus += '<path class="ik-fluss" fill="none" d="' + fluesse + '"/>';
    aus += netzLinienSvg;
    var grenzen = ebenePfad(welt, "grenzen", a, false, null);
    if (grenzen) aus += '<path class="ik-grenze" fill="none" d="' + grenzen + '"/>';
    var vorne = aus; aus = "";   // Hintergrund; Orte kommen erst nach den Namen der Stationen dazu (die haben Vorrang)

    var pkt = st.map(function (p) { return { x: Math.round(a.x(p.lon) * 10) / 10, y: Math.round(a.y(p.lat) * 10) / 10, p: p }; });
    var belegt = pkt.map(function (q) { return [q.x - r, q.y - r, q.x + r, q.y + r]; }), namen = "", rs = Math.max(7, r * 0.72);
    // Strecken: je Strecke eine Gruppe im Stil ihres Verkehrsmittels; die zu einer Station des gewählten Tages hervorgehoben
    var zeit = o.wegFrist != null ? { bis: Date.now() + o.wegFrist } : fristGeteilt(), S = Seeweg(), griffe = "", feinWeg = false, flussWeg = false, landWeg = false;
    wegeOffen = false;
    for (var n = 1; n < pkt.length; n++) {
      var p0 = pkt[n - 1], p1 = pkt[n], vm = verkehrsmittel(p0.p, p1.p, o.reiseart), art = linieVon(vm.id);
      var weg = o.wege === false ? null : wegVon(p0.p, p1.p, art.linie, welt, zeit, feinFuerWeg(K, gegendFein), o.reiseart);
      if (weg) feinWeg = true;
      if (weg && weg.teile && weg.teile.some(function (t) { return t.art === "fluss"; })) flussWeg = true;
      if (weg && weg.teile && weg.teile.some(function (t) { return t.art === "strasse" || t.art === "schiene"; })) landWeg = true;   // Weg auf Straße oder Schiene (Karte #197)   // Seeweg gezeichnet: hat er genaue Küsten benutzt, nennt die Karte OpenStreetMap
      var s = weg ? streckeDurch(weg.map(function (q) { return [Math.round(a.x(q[0]) * 10) / 10, Math.round(a.y(q[1]) * 10) / 10]; })) : strecke(p0, p1, art.bogen);
      var heute = aktiv != null && p1.p.tag === aktiv;
      var kl = "ik-route ik-l-" + art.linie + (heute ? " ik-heute" : aktiv != null ? " ik-leise" : "") + (vm.geschaetzt ? " ik-geschaetzt" : "");
      aus += '<g class="ik-strecke" data-n="' + (n - 1) + '" data-v="' + vm.id + '"><path class="' + kl + '" fill="none" d="' + s.d + '"/>' +
        (art.linie === "schiene" ? '<path class="ik-schwellen" fill="none" d="' + s.d + '"/>' : "");
      // Studio (ziehbar): Strecken mit Wegsuche (Wasser, seit Karte #197 auch Straße und Schiene) lassen sich greifen; das legt einen Zwischenpunkt an (Karte #189 Etappe 3)
      if (o.ziehbar && S && S.hatWeg(art.linie)) {   // seit Karte #197 auch Straße und Schiene
        aus += '<path class="ik-griff ik-ziehbar" fill="none" data-n="' + (n - 1) + '" d="' + (weg ? s.d : "M" + p0.x + " " + p0.y + "L" + p1.x + " " + p1.y) + '"><title>Ziehen: Route über diesen Punkt</title></path>';
        (Array.isArray(p1.p.route) ? p1.p.route : []).forEach(function (q, wi) {
          if (!Array.isArray(q) || !isFinite(q[0]) || !isFinite(q[1])) return;
          griffe += '<g class="ik-wegpunkt ik-ziehbar" data-n="' + (n - 1) + '" data-w="' + wi + '" transform="translate(' + (Math.round(a.x(q[0]) * 10) / 10) + " " + (Math.round(a.y(q[1]) * 10) / 10) + ')"><title>Zwischenpunkt – ziehen zum Verschieben</title><circle r="5.5"/></g>';
        });
      }
      // kleines Bild in der Mitte, wenn die Strecke lang genug ist und nichts verdeckt
      var m = s.mitte, kasten = [m[0] - rs, m[1] - rs, m[0] + rs, m[1] + rs];
      if (s.laenge > rs * 6 && !belegt.some(function (v) { return kasten[0] < v[2] && kasten[2] > v[0] && kasten[1] < v[3] && kasten[3] > v[1]; })) {
        belegt.push(kasten);
        aus += '<g class="ik-symbol' + (aktiv != null && !heute ? " ik-leise" : "") + '" transform="translate(' + m[0].toFixed(1) + " " + m[1].toFixed(1) + ')"><title>' + esc(art.name || vm.id) + "</title>" + bildSvg(vm.id, rs) + "</g>";
      }
      aus += "</g>";
    }

    // Quelle der genauen Küsten unten rechts: Platz freihalten, damit kein Name darunter liegt
    var quelleZeigen = fein.gezeigt || flussWeg || !!netzLinienSvg || !!landSvg || landWeg || (feinWeg && K && hatKacheln(K, gegendFein));
    // Orte aus GeoNames im Ausschnitt (Kacheln, die die Karte hat): Liste der Kacheln und ob die Quelle genannt wird
    var ortsTeile = [], gq = (Q && Q.genau) || 1000;
    if (Q && Q.kacheln) Object.keys(Q.kacheln).forEach(function (key) {
      var t = key.split("_"), x = +t[0], y = +t[1];
      if (x + 1 < a.west || x > a.ost || y + 1 < a.sued || y > a.nord) return;
      ortsTeile.push({ x: x, y: y, l: Q.kacheln[key] });
    });
    if (st.length) { var msPlatz = massstab(a); belegt.push([6, h - 30, 24 + msPlatz.px + 6, h]); }   // Maßstab unten links frei halten
    var quelleText = (quelleZeigen ? [QUELLE_OSM] : []).concat(ortsTeile.some(function (t) { return t.l.length; }) ? [QUELLE_ORTE] : []).join(" · ");
    if (quelleText) belegt.push([b - quelleText.length * 4.7 - 10, h - 15, b, h]);

    // Ortsnamen: je Marke die erste Stelle (rechts, links, oben, unten), die nichts verdeckt
    if (o.namen !== false) {
      var gezeigt = {};
      pkt.forEach(function (q, qi) {
        var name = String(q.p.name || "").trim();
        if (!name || gezeigt[name.toLowerCase()]) return;
        if (name.length > 24) name = name.slice(0, 23) + "…";
        var w = name.length * 7.2 + 6, hh = 16;
        var stellen = [[q.x + r + 4, q.y - hh / 2, "start"], [q.x - r - 4 - w, q.y - hh / 2, "start"], [q.x - w / 2, q.y - r - 4 - hh, "start"], [q.x - w / 2, q.y + r + 4, "start"]];
        for (var i = 0; i < stellen.length; i++) {
          var s = stellen[i], k = [s[0], s[1], s[0] + w, s[1] + hh];
          if (k[0] < 2 || k[2] > b - 2 || k[1] < 2 || k[3] > h - 2) continue;
          if (belegt.some(function (v) { return k[0] < v[2] && k[2] > v[0] && k[1] < v[3] && k[3] > v[1]; })) continue;
          belegt.push(k); gezeigt[name.toLowerCase()] = true;
          var leise = aktiv != null && q.p.tag !== aktiv ? " ik-leise" : "";
          namen += '<text class="ik-name' + leise + '" data-i="' + qi + '" x="' + (s[0] + 3) + '" y="' + (s[1] + 12) + '">' + esc(name) + "</text>";
          break;
        }
      });
    }

    var trifft = function (k) { return belegt.some(function (v) { return k[0] < v[2] && k[2] > v[0] && k[1] < v[3] && k[3] > v[1]; }); };
    var imBild = function (k) { return k[0] >= 2 && k[2] <= b - 2 && k[1] >= 2 && k[3] <= h - 2; };
    var orte = "", stationsNamen = {}, ortGezeigt = {};
    pkt.forEach(function (q) { stationsNamen[nameNorm(q.p.name)] = true; });

    // Ort zu jedem Punkt mit Fotos (Karte #198): hervorgehoben, unabhängig von Zoom und Anzahl, jeder Ort nur einmal;
    // heißt die Station schon so, steht er nicht noch einmal da. Erscheint beim Abspielen mit der ersten Station dort.
    var stOrte = "";
    if (orteStufeJetzt >= 0) pkt.forEach(function (q, qi) {
      var e = stationsOrtGemerkt(q.p, Q, welt);
      if (!e) return;
      var schl = nameNorm(e.name);
      if (ortGezeigt[schl] || pkt.some(function (p2) { return nenntOrt(p2.p.name, e.name); })) { ortGezeigt[schl] = true; return; }
      var ox = a.x(e.lon), oy = a.y(e.lat);
      if (ox < 4 || ox > b - 4 || oy < 4 || oy > h - 4) return;
      var text = e.name.length > 28 ? e.name.slice(0, 27) + "…" : e.name, ow = text.length * 7.6 + 6, hh = 14;
      var unterMarke = Math.hypot(ox - q.x, oy - q.y) < r + 3;   // liegt der Ort fast unter der Marke: Name neben die Marke
      var mx = unterMarke ? q.x : ox, my = unterMarke ? q.y : oy, ab = unterMarke ? r + 4 : 5;
      var stellen = [[mx + ab, my - hh / 2], [mx - ab - ow, my - hh / 2], [mx - ow / 2, my - ab - hh], [mx - ow / 2, my + ab],
        [mx + ab, my - ab - hh + 2], [mx + ab, my + ab - 2], [mx - ab - ow, my - ab - hh + 2], [mx - ab - ow, my + ab - 2]];
      var frei = null;
      for (var si = 0; si < stellen.length && !frei; si++) {
        var k = [stellen[si][0], stellen[si][1], stellen[si][0] + ow, stellen[si][1] + hh];
        if (imBild(k) && !trifft(k)) frei = k;
      }
      if (!frei) return;
      // mit etwas Abstand merken: zwei Orte direkt nebeneinander läsen sich sonst wie ein Name („ROM VATIKANSTADT“)
      belegt.push([frei[0] - 10, frei[1] - 3, frei[2] + 10, frei[3] + 3]); ortGezeigt[schl] = true;
      var leise = aktiv != null && q.p.tag !== aktiv ? " ik-leise" : "";
      stOrte += '<g class="ik-ort ik-stationsort' + leise + '" data-i="' + qi + '">' + (unterMarke ? "" : '<circle cx="' + ox.toFixed(1) + '" cy="' + oy.toFixed(1) + '" r="3"/>') +
        '<text x="' + (frei[0] + 3).toFixed(1) + '" y="' + (frei[1] + 10.5).toFixed(1) + '">' + esc(text) + "</text></g>";
    });

    // Orte aus den Kartendaten: wichtige zuerst, nur so viele, wie Platz haben, und nicht doppelt zu einer Station.
    // In Kacheln mit Orten aus GeoNames gelten diese (bis zur gewählten Klasse), sonst Natural Earth wie bisher.
    var maxRang = st0 + 0.5, g = welt && welt.genau, liste = [];
    if (orteStufeJetzt >= 0) {
      ortsTeile.forEach(function (t) {
        for (var i = 0; i < t.l.length; i++) {
          var e = feinOrt(t.l[i], t.x, t.y, gq);
          if (e.stufe > maxRang || e.klasse > orteStufeJetzt) break;   // nach Rang sortiert: ab hier nur noch unwichtigere
          liste.push(e);
        }
      });
      if (welt && welt.orte) for (var oi = 0; oi < welt.orte.length; oi++) {
        var ort = welt.orte[oi];
        if (ort[3] > maxRang) break;
        if (orteStufeJetzt === 0 && ort[3] > 4) continue;              // „Nur große Städte“: aus Natural Earth die wichtigsten
        if (ortsKachel(Q, Math.floor(ort[0] / g), Math.floor(ort[1] / g)) !== undefined) continue;   // dort gelten die genauen Orte
        liste.push(neOrt(ort, g));
      }
      liste.sort(function (x, y) { return x.stufe - y.stufe; });
    }
    for (var li = 0, zahl = 0; li < liste.length && zahl < 45; li++) {
      var ort = liste[li], ox = a.x(ort.lon), oy = a.y(ort.lat), schl = nameNorm(ort.name);
      if (ox < 4 || ox > b - 4 || oy < 4 || oy > h - 4 || stationsNamen[schl] || ortGezeigt[schl]) continue;
      var ow = ort.name.length * 6.4 + 4, punkt = [ox - 3, oy - 3, ox + 3, oy + 3], frei = null;
      var stellen = [[ox + 5, oy - 7], [ox - 5 - ow, oy - 7], [ox - ow / 2, oy - 18], [ox - ow / 2, oy + 4]];
      if (trifft(punkt)) continue;
      for (var si = 0; si < stellen.length && !frei; si++) {
        var k = [stellen[si][0], stellen[si][1], stellen[si][0] + ow, stellen[si][1] + 14];
        if (imBild(k) && !trifft(k)) frei = k;
      }
      if (!frei) continue;
      belegt.push(punkt, frei); zahl++; ortGezeigt[schl] = true;
      orte += '<g class="ik-ort' + (ort.gross ? " ik-gross" : "") + '"><circle cx="' + ox.toFixed(1) + '" cy="' + oy.toFixed(1) + '" r="2.4"/><text x="' + (frei[0] + 2).toFixed(1) + '" y="' + (frei[1] + 11).toFixed(1) + '">' + esc(ort.name) + "</text></g>";
    }

    // Marken zuletzt, die des gewählten Tages obenauf
    var marken = pkt.map(function (q, i) {
      var istAktiv = aktiv != null && q.p.tag === aktiv, nr = typeof q.p.tag === "number" ? q.p.tag + 1 : i + 1;
      return { aktiv: istAktiv, text: '<g class="ik-punkt' + (istAktiv ? " ik-aktiv" : aktiv != null ? " ik-leise" : "") + (o.ziehbar ? " ik-ziehbar" : "") + '" data-i="' + i + '"' +
        (typeof q.p.tag === "number" ? ' data-tag="' + q.p.tag + '"' : "") + ' transform="translate(' + q.x + " " + q.y + ')">' +
        "<title>" + esc((typeof q.p.tag === "number" ? "Tag " + nr + ": " : "") + (q.p.name || "")) + "</title>" +
        '<circle r="' + r + '"/><text y="' + (r * 0.36).toFixed(1) + '" font-size="' + (r * (nr > 99 ? 0.8 : 1.02)).toFixed(1) + '">' + nr + "</text></g>" };
    });
    aus = vorne + orte + aus;
    aus += griffe + stOrte + namen + marken.filter(function (m) { return !m.aktiv; }).concat(marken.filter(function (m) { return m.aktiv; })).map(function (m) { return m.text; }).join("");

    if (quelleText) aus += '<text class="ik-quelle" x="' + (b - 6) + '" y="' + (h - 5) + '" text-anchor="end">' + quelleText + "</text>";
    if (a.massstab > MAX_MASSSTAB * 1.05 && !fein.gedeckt) aus += '<text class="ik-ungenau" x="' + (b - 10) + '" y="' + (h - (quelleText ? 22 : 10)) + '" text-anchor="end">Küsten und Orte hier nur ungefähr</text>';
    if (st.length) {
      var ms = massstab(a), mx = 14, my = h - 14;
      aus += '<g class="ik-massstab"><path d="M' + mx + " " + (my - 5) + "V" + my + "H" + (mx + ms.px).toFixed(1) + "V" + (my - 5) + '" fill="none"/>' +
        '<text x="' + (mx + ms.px / 2).toFixed(1) + '" y="' + (my - 7) + '">' + String(ms.km).replace(".", ",") + " km</text></g>";
    }
    return aus + "</svg>";
  }

  // ---------- Route abspielen (nur im Browser) ----------
  // Lässt die Route einer mit svg() gezeichneten Karte Strecke für Strecke wachsen: Das Bild des Verkehrsmittels fährt mit,
  // Marke und Name eines Ortes erscheinen, wenn er erreicht ist. svgEl = das <svg>-Element.
  // o = { gesamt: ms (Richtwert für alles, 24000), fertig: function () }
  // → Steuerung { pause(), weiter(), stopp(), laeuft() } oder null (keine Strecke oder kein Browser)
  function abspielen(svgEl, o) {
    o = o || {};
    if (!svgEl || typeof document === "undefined" || !svgEl.querySelectorAll) return null;
    var gruppen = Array.prototype.slice.call(svgEl.querySelectorAll(".ik-strecke"));
    if (!gruppen.length) return null;
    var defs = svgEl.querySelector("defs") || svgEl.insertBefore(document.createElementNS(NS, "defs"), svgEl.firstChild);
    var kennung = "ikm" + (++zaehler) + "-";
    var teile = gruppen.map(function (g, n) {
      var pfad = g.querySelector(".ik-route"), maske = document.createElementNS(NS, "mask"), m = document.createElementNS(NS, "path");
      maske.id = kennung + n; maske.setAttribute("maskUnits", "userSpaceOnUse");
      [["d", pfad.getAttribute("d")], ["fill", "none"], ["stroke", "#fff"], ["stroke-width", "18"], ["pathLength", "1"], ["stroke-dasharray", "1 1"], ["stroke-dashoffset", "1"]]
        .forEach(function (x) { m.setAttribute(x[0], x[1]); });
      maske.appendChild(m); defs.appendChild(maske); g.setAttribute("mask", "url(#" + maske.id + ")");
      return { g: g, m: m, pfad: pfad, laenge: pfad.getTotalLength(), v: g.getAttribute("data-v") };
    });
    var marken = Array.prototype.slice.call(svgEl.querySelectorAll(".ik-punkt[data-i], .ik-name[data-i], .ik-stationsort[data-i]"));
    var zeigen = function (i) { marken.forEach(function (el) { if (+el.getAttribute("data-i") === i) el.classList.remove("ik-verborgen"); }); };
    marken.forEach(function (el) { el.classList.add("ik-verborgen"); });
    svgEl.classList.add("ik-spielt");
    zeigen(0);
    var r = Math.max(9, Math.min(13, (svgEl.viewBox && svgEl.viewBox.baseVal ? svgEl.viewBox.baseVal.width : 800) / 60));
    var fahrzeug = document.createElementNS(NS, "g");
    fahrzeug.setAttribute("class", "ik-fahrzeug");
    svgEl.appendChild(fahrzeug);
    var jeStrecke = Math.max(600, Math.min(1600, (o.gesamt || 24000) / teile.length)), halt = 250;
    var nr = 0, zeit = 0, letzte = null, angehalten = false, aus = false, bildVon = null;
    function sanft(t) { return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; }
    function setzeFahrzeug(t) {
      var tl = teile[nr];
      if (bildVon !== tl.v) { fahrzeug.innerHTML = bildSvg(tl.v, r * 0.95); bildVon = tl.v; }
      var p = tl.pfad.getPointAtLength(tl.laenge * t), q = tl.pfad.getPointAtLength(Math.min(tl.laenge, tl.laenge * t + 1));
      var winkel = tl.v === "flugzeug" ? Math.atan2(q.y - p.y, q.x - p.x) * 180 / Math.PI + 90 : 0;
      fahrzeug.setAttribute("transform", "translate(" + p.x.toFixed(1) + " " + p.y.toFixed(1) + ")" + (winkel ? " rotate(" + winkel.toFixed(0) + ")" : ""));
    }
    function aufraeumen() {
      teile.forEach(function (tl) { tl.g.removeAttribute("mask"); });
      Array.prototype.slice.call(defs.querySelectorAll('mask[id^="' + kennung + '"]')).forEach(function (m) { m.remove(); });
      marken.forEach(function (el) { el.classList.remove("ik-verborgen"); });
      svgEl.classList.remove("ik-spielt");
      fahrzeug.remove();
    }
    function schritt(jetzt) {
      if (aus || angehalten) { letzte = null; return; }
      if (letzte != null) zeit += jetzt - letzte;
      letzte = jetzt;
      var t = Math.min(1, zeit / jeStrecke);
      teile[nr].m.setAttribute("stroke-dashoffset", String(1 - sanft(t)));
      setzeFahrzeug(sanft(t));
      if (t >= 1) zeigen(nr + 1);
      if (zeit >= jeStrecke + halt || (t >= 1 && nr === teile.length - 1)) {
        teile[nr].m.setAttribute("stroke-dashoffset", "0");
        nr++; zeit = 0;
        if (nr >= teile.length) { aus = true; aufraeumen(); if (o.fertig) o.fertig(); return; }
      }
      requestAnimationFrame(schritt);
    }
    requestAnimationFrame(schritt);
    // Zoomen oder Verschieben (bedienen) beendet das Abspielen, auch in der Pause, wie wenn es fertig wäre (Mario, 21.12.2026)
    svgEl._ikAbspielen = { beenden: function () { if (!aus) { aus = true; aufraeumen(); if (o.fertig) o.fertig(); } } };
    return {
      pause: function () { angehalten = true; },
      weiter: function () { if (angehalten && !aus) { angehalten = false; requestAnimationFrame(schritt); } },
      stopp: function () { if (!aus) { aus = true; aufraeumen(); } },
      laeuft: function () { return !aus && !angehalten; }
    };
  }

  // ---------- Zoomen und Verschieben (nur im Browser) ----------
  // Macht die Karte in huelle (Element mit einer von svg() gezeichneten Karte) beweglich: Mausrad (nach einem Klick in die
  // Karte oder mit Strg), zwei Finger, Ziehen mit Maus oder Finger (auf dem Handy erst nach einem Tippen, sonst ließe sich
  // die Seite nicht mehr blättern), Knöpfe + / − / „Ganze Route“. Während der Geste wird das Bild nur verschoben und
  // vergrößert; danach zeichnet die Karte neu, mit den Einzelheiten des neuen Maßstabs.
  // o = dieselben Optionen wie für svg(), dazu ansicht (Anfang), beiAnsicht(ansicht oder null) zum Merken,
  // sofort (true: ein Finger verschiebt ohne vorheriges Antippen – im Studio; im Reisebericht soll der Finger die Seite blättern).
  // Wer es ohne Antippen bzw. Klick versucht, bekommt einen kurzen Hinweis in der Karte.
  // Grenzen: höchstens MAX_ZOOM; hat die Kartendatei nur einen Ausschnitt (Reisebericht), bleibt man darin.
  function bedienen(huelle, o) {
    if (!huelle || typeof document === "undefined" || !huelle.querySelector) return null;
    o = Object.assign({}, o);
    var b = o.breite || 800, h = o.hoehe || 480, ansicht = o.ansicht || null, a = null, aktiv = false, zeiger = {}, geste = null, nachzeichnen = null;
    var stationenVon = function () { return (o.stationen || []).filter(function (p) { return typeof p.lat === "number" && typeof p.lon === "number"; }); };
    huelle.classList.add("ik-beweglich");
    if (o.sofort) huelle.classList.add("ik-sofort");
    var knoepfe = document.createElement("div");
    knoepfe.className = "ik-zoom";
    knoepfe.innerHTML = '<button type="button" data-zoom="rein" aria-label="Näher heran" title="Näher heran">+</button>' +
      '<button type="button" data-zoom="raus" aria-label="Weiter weg" title="Weiter weg">−</button>' +
      '<button type="button" data-zoom="ganz" aria-label="Ganze Route zeigen" title="Ganze Route zeigen">⤢</button>';
    huelle.appendChild(knoepfe);
    var tipp = document.createElement("div"), tippUhr = null;
    tipp.className = "ik-tipp"; tipp.setAttribute("role", "status"); tipp.hidden = true;
    huelle.appendChild(tipp);
    function hinweis(text) {
      tipp.textContent = text; tipp.hidden = false;
      clearTimeout(tippUhr); tippUhr = setTimeout(function () { tipp.hidden = true; }, 2200);
    }
    function bild() { return huelle.querySelector("svg.ik-karte"); }
    function faktor() { var el = bild(); return el && el.clientWidth ? el.clientWidth / b : 1; }   // Bildschirm-Pixel je Kartenpunkt
    function grenzen(v) {
      var r = (o.welt || wurzel.IMAGICRUISE_WELT || {}).ausschnitt || { west: -180, ost: 180, sued: -85, nord: 85 };
      var k = Math.max(0.2, Math.cos(v.lat * Math.PI / 180));
      var mMin = Math.max(b / ((r.ost - r.west) * k), h / (r.nord - r.sued)) * (r.ost - r.west >= 359 ? 0.6 : 1);
      var m = Math.max(mMin, Math.min(o.maxZoom || MAX_ZOOM, v.m));
      var hx = b / (2 * k * m), hy = h / (2 * m);
      var lon = r.ost - r.west < 2 * hx ? (r.west + r.ost) / 2 : Math.max(r.west + hx, Math.min(r.ost - hx, v.lon));
      var lat = r.nord - r.sued < 2 * hy ? (r.sued + r.nord) / 2 : Math.max(r.sued + hy, Math.min(r.nord - hy, v.lat));
      return { lon: lon, lat: lat, m: m };
    }
    function zeichnen(nutzer) {   // nutzer: Zoomen oder Verschieben, beendet ein laufendes Abspielen
      var alt = bild(), d = document.createElement("div");
      if (alt && alt.classList.contains("ik-spielt")) {                // Route wird abgespielt (oder ist angehalten): erst beenden
        if (!nutzer || !alt._ikAbspielen) {                             // selbst nachzeichnen: warten, bis das Abspielen vorbei ist
          if (wegeOffen && !nachzeichnen) nachzeichnen = setTimeout(function () { nachzeichnen = null; if (huelle.isConnected !== false) zeichnen(); }, 500);
          return;
        }
        alt._ikAbspielen.beenden();
      }
      d.innerHTML = svg(Object.assign({}, o, { ansicht: ansicht }));
      var neu = d.firstChild;
      if (alt) alt.parentNode.replaceChild(neu, alt); else huelle.insertBefore(neu, huelle.firstChild);
      a = ausschnitt(stationenVon(), b, h, Object.assign({}, o, { ansicht: ansicht }));
      if (o.beiAnsicht) o.beiAnsicht(ansicht);
      // noch nicht alle Seewege gerechnet (Zeit je Zeichnen begrenzt): gleich noch einmal, bis alle da sind
      if (wegeOffen && !nachzeichnen) nachzeichnen = setTimeout(function () { nachzeichnen = null; if (huelle.isConnected !== false) zeichnen(); }, 30);
    }
    // Ansicht so, dass der Ort p (lon/lat) an der Bildschirmstelle (sx, sy) liegt, mit Maßstab m
    function ansichtMit(p, sx, sy, m) {
      var f = faktor(), k = Math.max(0.2, Math.cos(p.lat * Math.PI / 180));
      return grenzen({ lon: p.lon - (sx / f - b / 2) / (k * m), lat: p.lat + (sy / f - h / 2) / m, m: m });
    }
    function ortBei(sx, sy) { var f = faktor(); return { lon: a.lon(sx / f), lat: a.lat(sy / f) }; }
    function zoomen(mal, sx, sy) {
      if (!a) a = ausschnitt(stationenVon(), b, h, Object.assign({}, o, { ansicht: ansicht }));
      var el = bild(), w = el ? el.clientWidth : b, hh = el ? el.clientHeight : h;
      if (sx == null) { sx = w / 2; sy = hh / 2; }
      ansicht = ansichtMit(ortBei(sx, sy), sx, sy, a.massstab * mal);
      zeichnen(true);
    }
    // Stelle relativ zum Bild, wie es vor der Geste lag (während der Geste ist es verschoben und vergrößert)
    var ursprung = null;
    function stelle(ev) { var r = ursprung || bild().getBoundingClientRect(); return { x: ev.clientX - r.left, y: ev.clientY - r.top }; }
    function aktivieren(an) {
      aktiv = an;
      huelle.classList.toggle("ik-aktiv-karte", an);
    }
    knoepfe.addEventListener("click", function (ev) {
      var z = ev.target.closest("[data-zoom]");
      if (!z) return;
      ev.stopPropagation();
      if (z.dataset.zoom === "ganz") { ansicht = null; zeichnen(true); return; }
      zoomen(z.dataset.zoom === "rein" ? 2 : 0.5);
    });
    huelle.addEventListener("wheel", function (ev) {
      if (!aktiv && !ev.ctrlKey) {                                     // sonst blättert das Mausrad wie gewohnt die Seite
        if (!ev.target.closest(".ik-zoom")) hinweis("Zum Zoomen in die Karte klicken – oder Strg und Mausrad");
        return;
      }
      if (!bild() || ev.target.closest(".ik-zoom")) return;
      ev.preventDefault();
      var p = stelle(ev);
      zoomen(Math.pow(1.0018, -ev.deltaY * (ev.deltaMode === 1 ? 33 : 1)), p.x, p.y);
    }, { passive: false });
    document.addEventListener("pointerdown", function (ev) { if (aktiv && !o.sofort && !huelle.contains(ev.target)) aktivieren(false); });
    // Finger ohne vorheriges Antippen: der Browser blättert die Seite und bricht den Zeiger ab – dann kurz erklären
    var fremd = null;
    huelle.addEventListener("pointercancel", function (ev) {
      if (fremd === ev.pointerId && !aktiv) hinweis("Zum Verschieben und Zoomen erst auf die Karte tippen");
      fremd = null;
    });
    huelle.addEventListener("pointerdown", function (ev) {
      if (!bild() || ev.target.closest(".ik-zoom") || ev.target.closest(".ik-ziehbar")) return;
      if (ev.pointerType === "touch" && !aktiv) { fremd = ev.pointerId; return; }   // erst antippen (siehe click)
      if (ev.pointerType === "mouse" && ev.button !== 0) return;
      // auch während des Abspielens: erst wenn wirklich verschoben wurde, beendet zeichnen(true) das Abspielen
      if (bild().classList.contains("ik-spielt") && !bild()._ikAbspielen) return;
      if (!Object.keys(zeiger).length) ursprung = bild().getBoundingClientRect();
      zeiger[ev.pointerId] = stelle(ev);
      if (!a) a = ausschnitt(stationenVon(), b, h, Object.assign({}, o, { ansicht: ansicht }));
      var ids = Object.keys(zeiger);
      if (ids.length > 2) return;
      var p1 = zeiger[ids[0]], p2 = zeiger[ids[1]] || p1;
      geste = { mitte0: { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 }, abstand0: Math.hypot(p2.x - p1.x, p2.y - p1.y) || 1, zwei: ids.length === 2,
        bewegt: geste ? geste.bewegt : false, mal: 1, mitte: null };
      geste.mitte = geste.mitte0;
      try { huelle.setPointerCapture(ev.pointerId); } catch (e) { /* egal */ }
    });
    huelle.addEventListener("pointermove", function (ev) {
      if (!geste || !zeiger[ev.pointerId]) return;
      zeiger[ev.pointerId] = stelle(ev);
      var ids = Object.keys(zeiger), p1 = zeiger[ids[0]], p2 = zeiger[ids[1]] || p1;
      var mitte = { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 }, mal = geste.zwei && ids.length === 2 ? Math.hypot(p2.x - p1.x, p2.y - p1.y) / geste.abstand0 : 1;
      if (!geste.bewegt && Math.hypot(mitte.x - geste.mitte0.x, mitte.y - geste.mitte0.y) < 6 && Math.abs(mal - 1) < 0.04) return;
      geste.bewegt = true; geste.mal = mal; geste.mitte = mitte;
      var el = bild();
      el.style.transformOrigin = "0 0";
      el.style.transform = "translate(" + (mitte.x - mal * geste.mitte0.x).toFixed(1) + "px," + (mitte.y - mal * geste.mitte0.y).toFixed(1) + "px) scale(" + mal.toFixed(4) + ")";
    });
    function ende(ev) {
      if (!zeiger[ev.pointerId]) return;
      delete zeiger[ev.pointerId];
      if (!geste) return;
      var g = geste;
      geste = null;
      if (Object.keys(zeiger).length) {                                  // ein Finger bleibt liegen: mit ihm weiter verschieben
        var rest = zeiger[Object.keys(zeiger)[0]];
        if (g.bewegt) { ansicht = ansichtMit(ortBei(g.mitte0.x, g.mitte0.y), g.mitte.x, g.mitte.y, a.massstab * g.mal); zeichnen(true); }
        ursprung = bild().getBoundingClientRect();
        rest = zeiger[Object.keys(zeiger)[0]];
        geste = { mitte0: rest, mitte: rest, abstand0: 1, zwei: false, bewegt: g.bewegt, mal: 1 };
        return;
      }
      ursprung = null;
      if (!g.bewegt) return;
      ansicht = ansichtMit(ortBei(g.mitte0.x, g.mitte0.y), g.mitte.x, g.mitte.y, a.massstab * g.mal);
      zeichnen(true);
      // der Klick am Ende einer Geste soll keine Marke öffnen
      var weg = function (e) { e.stopPropagation(); e.preventDefault(); huelle.removeEventListener("click", weg, true); };
      huelle.addEventListener("click", weg, true);
      setTimeout(function () { huelle.removeEventListener("click", weg, true); }, 400);
    }
    huelle.addEventListener("pointerup", ende);
    huelle.addEventListener("pointercancel", ende);
    huelle.addEventListener("click", function (ev) {
      if (ev.target.closest(".ik-zoom")) return;
      if (!aktiv) aktivieren(true);
    });
    if (o.sofort) aktivieren(true);
    // genaue Küsten nachgeladen: neu zeichnen, solange die Karte noch auf der Seite ist
    beiKuesten(function () { if (huelle.isConnected === false) return false; zeichnen(); });
    zeichnen();
    return {
      zeichnen: function (neueOptionen) { if (neueOptionen) Object.assign(o, neueOptionen); zeichnen(); },
      zoomen: zoomen,
      ansicht: function () { return ansicht; },
      ausschnitt: function () { return a; },
      aktiv: function () { return aktiv; }
    };
  }

  var api = { MAX_MASSSTAB: MAX_MASSSTAB, MAX_ZOOM: MAX_ZOOM, bedienen: bedienen, svg: svg, ausschnitt: ausschnitt, entschluesseln: entschluesseln, beschneiden: beschneiden, massstab: massstab,
    verkehrsmittel: verkehrsmittel, km: km, BILDER: BILDER, abspielen: abspielen, wegVon: wegVon, wegeOffen: function () { return wegeOffen; },
    linieSchneiden: linieSchneiden, verschluesseln: verschluesseln, datenAusschnitt: datenAusschnitt, datenJs: datenJs,
    FEIN_AB: FEIN_AB, FEIN_RAND: FEIN_RAND, FLUSS_AB: FLUSS_AB, feinGegend: feinGegend, feinFuerWeg: feinFuerWeg, kuestenLaden: kuestenLaden, kuestenAusschnitt: kuestenAusschnitt, beiKuesten: beiKuesten,
    ORTE_WAHL: ORTE_WAHL, ORTE_VORGABE: ORTE_VORGABE, ORTE_AB: ORTE_AB, orteStufe: orteStufe, orteLaden: orteLaden, orteAusschnitt: orteAusschnitt, stationsOrt: stationsOrt, nenntOrt: nenntOrt };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  wurzel.ImagicruiseKarte = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
