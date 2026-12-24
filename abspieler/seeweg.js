// Imagicruise – Wege auf der Karte: Seeweg für Schiff und Fähre (Karte #189, seit 21.12.2026). Browser und Node, offline.
//
// Sucht zwischen zwei Häfen einen Weg über das Wasser, statt die gerade Linie quer über Land zu ziehen. Gerechnet wird
// nur aus den Landflächen der Kartendaten (weltkarte.js, Natural Earth 1:10 Mio.), nichts von fremden Servern:
//   1. Ausschnitt um beide Häfen mit Rand als Raster (höchstens ZELLEN × ZELLEN Zellen, Zellgröße nach Entfernung).
//   2. Land oder Wasser je Zelle nach ihrer Mitte (Zeilen-Füllung der Landflächen; Seen und die DURCHFAHRTEN zählen als
//      Wasser). Hat die Kartendatei nur einen Ausschnitt (Reisebericht), zählt alles außerhalb als Land.
//   3. Liegt ein Hafen an Land (die Küsten sind grob), rückt er zum nächsten Wasser.
//   4. Kürzester Weg mit A* (8 Nachbarn), danach geglättet: Abkürzungen nur, wenn sie nicht über Land gehen.
// Findet die Suche keinen Weg, wird der Rand größer; klappt es dann auch nicht, bleibt es bei der geraden Linie.
// Geht die Luftlinie nur über Wasser, bleibt sie ebenfalls gerade. Es entsteht nie ein Fehler.
// Ergebnisse werden je Strecke gemerkt, damit Zoomen und Neuzeichnen nichts neu rechnen.
//
// Genaue Küsten (Karte #189 Etappe 2): Gibt karte.js `fein` mit (Kacheln aus abspieler/kuesten/, OpenStreetMap), zählen in
// dessen Kasten (Stationen mit 1 Grad Rand) die genauen Flächen statt Natural Earth, und die Zellen dürfen bis etwa 20 m
// klein werden. Danach wird der Anschluss an jeden Hafen dort noch einmal fein gerechnet (anschluss): Die Linie beginnt
// dann am Hafen und geht nicht über die Mole. Die DURCHFAHRTEN bleiben nötig, weil lange Strecken grobe Zellen haben.
//
// Wegarten: WEGARTEN[art] ist je Art die Suche: „wasser“ (Schiff, Fähre) und seit Karte #189 Etappe 4 „fluss“
// (Flusskreuzfahrt). Beide fahren ab Häfen an einem schiffbaren Fluss auf dem Fluss (Abschnitt „Flussweg“), karte.js fragt nur strecke().
(function (wurzel) {
  "use strict";

  var ZELLEN = 300;             // höchstens so viele Zellen je Seite
  var KLEINSTE_ZELLE = 0.0008;  // Grad (etwa 90 m) – genauer sind die Kartendaten nicht
  var RAENDER = [0.35, 1, 2.5, 6]; // Rand um die beiden Häfen, als Anteil der Entfernung; der nächste, wenn kein Weg gefunden wird
  var HAFEN_WEIT = 0.6;         // so weit (Grad) darf ein Hafen höchstens zum Wasser rücken
  var FEINSTE_ZELLE = 0.0002;   // Grad (etwa 20 m), mit genauen Küsten

  // Durchfahrten, die in 1:10 Mio. geschlossen oder (bei groben Zellen) zu schmal sein können: Linienzüge [Länge, Breite]
  var DURCHFAHRTEN = [
    { name: "Bosporus", linie: [[29.13, 41.25], [29.11, 41.2], [29.06, 41.16], [29.05, 41.1], [29.035, 41.06], [29.0, 41.025], [28.985, 41.005], [28.99, 40.97]] },
    { name: "Dardanellen", linie: [[26.12, 39.98], [26.2, 40.03], [26.33, 40.1], [26.4, 40.15], [26.4, 40.22], [26.55, 40.34], [26.68, 40.41], [26.82, 40.48]] },
    { name: "Straße von Messina", linie: [[15.7, 38.32], [15.64, 38.26], [15.6, 38.2], [15.6, 38.14], [15.62, 38.08], [15.6, 37.96]] },
    { name: "Nord-Ostsee-Kanal", linie: [[9.08, 53.86], [9.15, 53.9], [9.22, 53.96], [9.3, 54.03], [9.38, 54.12], [9.52, 54.22], [9.66, 54.3], [9.8, 54.35], [9.98, 54.36], [10.16, 54.37], [10.19, 54.42]] },
    { name: "Suezkanal", linie: [[32.31, 31.4], [32.31, 31.0], [32.33, 30.6], [32.37, 30.4], [32.45, 30.25], [32.55, 30.0], [32.56, 29.85]] },
    { name: "Panamakanal", linie: [[-79.92, 9.42], [-79.92, 9.27], [-79.85, 9.15], [-79.72, 9.1], [-79.68, 9.05], [-79.6, 8.99], [-79.56, 8.93], [-79.52, 8.82]] },
    { name: "Straße von Gibraltar", linie: [[-6.1, 35.9], [-5.6, 35.96], [-5.3, 36.05]] }
  ];

  function jetzt() { return typeof performance !== "undefined" && performance.now ? performance.now() : Date.now(); }

  // Gegenstück zu werkzeuge/kartendaten_bauen.py (wie karte.js: entschluesseln), falls keine Punkte mitgegeben werden
  var eigeneCache = typeof Map === "function" ? new Map() : null;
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
  function eigenePunkte(e) {
    if (!eigeneCache) return entschluesseln(e[4]);
    var p = eigeneCache.get(e);
    if (!p) { p = entschluesseln(e[4]); eigeneCache.set(e, p); }
    return p;
  }

  // ---------- Raster ----------
  // r = { k, x0, y1, c, W, H, land } – x in Grad Länge × k (k = cos Breite), y in Grad Breite; land[y * W + x] ≠ 0 heißt Land
  // fein = { kachel(x, y) → undefined | { land: 0/1, ringe: [{ p, loch }] }, genau, box: { west, sued, ost, nord } } oder null
  function rasterBauen(a, b, rand, welt, punkte, fein) {
    var mitte = (a.lat + b.lat) / 2, k = Math.max(0.2, Math.cos(mitte * Math.PI / 180));
    var x0 = Math.min(a.lon, b.lon) * k, x1 = Math.max(a.lon, b.lon) * k, y0 = Math.min(a.lat, b.lat), y1 = Math.max(a.lat, b.lat);
    var e = Math.max(x1 - x0, y1 - y0), m = Math.max(e * rand, fein ? 0.02 : 0.12);
    x0 -= m; x1 += m; y0 = Math.max(-85, y0 - m); y1 = Math.min(85, y1 + m);
    var c = Math.max(Math.max(x1 - x0, y1 - y0) / ZELLEN, fein ? FEINSTE_ZELLE : KLEINSTE_ZELLE);
    var W = Math.max(2, Math.ceil((x1 - x0) / c)), H = Math.max(2, Math.ceil((y1 - y0) / c));
    var r = { k: k, x0: x0, y1: y1, c: c, W: W, H: H, land: new Uint8Array(W * H) };
    var g = welt.genau || 1000;
    var bx0 = x0 / k * g, bx1 = (x0 + W * c) / k * g, by0 = (y1 - H * c) * g, by1 = y1 * g;
    // Zeilen-Füllung eines Rings (gerade/ungerade): wert 1 = Land, 0 = Wasser
    function fuellen(p, wert, g) {
      var n = p.length, zeilen = null;
      for (var i = 0; i < n; i += 2) {
        var ax = p[i], ay = p[i + 1], j = i + 2 < n ? i + 2 : 0, bx = p[j], by = p[j + 1];
        var ra = (y1 - ay / g) / c - 0.5, rb = (y1 - by / g) / c - 0.5;
        if (ra === rb) continue;
        var lo = Math.max(0, Math.ceil(Math.min(ra, rb))), hi = Math.min(H - 1, Math.ceil(Math.max(ra, rb)) - 1);
        for (var z = lo; z <= hi; z++) {
          var t = (z - ra) / (rb - ra), sx = ((ax + t * (bx - ax)) / g * k - x0) / c - 0.5;
          if (!zeilen) zeilen = {};
          (zeilen[z] || (zeilen[z] = [])).push(sx);
        }
      }
      if (!zeilen) return;
      for (var zz in zeilen) {
        var xs = zeilen[zz].sort(function (u, v) { return u - v; }), basis = +zz * W;
        for (var q = 0; q + 1 < xs.length; q += 2) {
          var von = Math.max(0, Math.ceil(xs[q])), bis = Math.min(W - 1, Math.ceil(xs[q + 1]) - 1);
          for (var s = von; s <= bis; s++) r.land[basis + s] = wert;
        }
      }
    }
    function ebene(liste, wert) {
      for (var i = 0; i < (liste || []).length; i++) {
        var u = liste[i];
        if (u[2] < bx0 || u[0] > bx1 || u[3] < by0 || u[1] > by1) continue;
        fuellen(punkte(u), wert, g);
      }
    }
    ebene(welt.land || welt.umrisse, 1);
    if (fein) feinFuellen(r, fein, fuellen);
    ebene(welt.seen, 0);   // nach den genauen Flächen: in OpenStreetMap sind Seen Land
    DURCHFAHRTEN.forEach(function (d) {
      for (var i = 1; i < d.linie.length; i++) linieWasser(r, d.linie[i - 1], d.linie[i]);
    });
    // Nur ein Ausschnitt der Kartendaten (Reisebericht): außerhalb weiß niemand, wo Land ist → gilt als Land
    var aus = welt.ausschnitt;
    if (aus) for (var zy = 0; zy < H; zy++) for (var zx = 0; zx < W; zx++) {
      var lon = (x0 + (zx + 0.5) * c) / k, lat = y1 - (zy + 0.5) * c;
      if (lon < aus.west || lon > aus.ost || lat < aus.sued || lat > aus.nord) r.land[zy * W + zx] = 1;
    }
    return r;
  }
  // Genaue Kacheln im Raster: Zellen, deren Mitte in der Kachel liegt, erst ganz Wasser oder Land, dann die Ringe
  function feinFuellen(r, fein, fuellen) {
    var b = fein.box, g = fein.genau;
    var lon0 = Math.max(b.west, Math.floor(r.x0 / r.k)), lon1 = Math.min(b.ost - 1, Math.floor((r.x0 + r.W * r.c) / r.k));
    var lat0 = Math.max(b.sued, Math.floor(r.y1 - r.H * r.c)), lat1 = Math.min(b.nord - 1, Math.floor(r.y1));
    for (var tx = lon0; tx <= lon1; tx++) for (var ty = lat0; ty <= lat1; ty++) {
      var t = fein.kachel(tx, ty);
      if (!t) continue;
      var xa = Math.max(0, Math.ceil((tx * r.k - r.x0) / r.c - 0.5)), xb = Math.min(r.W - 1, Math.ceil(((tx + 1) * r.k - r.x0) / r.c - 0.5) - 1);
      var ya = Math.max(0, Math.floor((r.y1 - ty - 1) / r.c - 0.5) + 1), yb = Math.min(r.H - 1, Math.floor((r.y1 - ty) / r.c - 0.5));
      for (var zy = ya; zy <= yb; zy++) for (var zx = xa; zx <= xb; zx++) r.land[zy * r.W + zx] = t.land;
      for (var i = 0; i < t.ringe.length; i++) if (!t.ringe[i].loch) fuellen(t.ringe[i].p, 1, g);
      for (var j = 0; j < t.ringe.length; j++) if (t.ringe[j].loch) fuellen(t.ringe[j].p, 0, g);
    }
  }
  function zelle(r, lon, lat) { return { x: (lon * r.k - r.x0) / r.c - 0.5, y: (r.y1 - lat) / r.c - 0.5 }; }
  function ort(r, x, y) { return [Math.round((r.x0 + (x + 0.5) * r.c) / r.k * 1e5) / 1e5, Math.round((r.y1 - (y + 0.5) * r.c) * 1e5) / 1e5]; }
  function linieWasser(r, p, q) {
    var a = zelle(r, p[0], p[1]), b = zelle(r, q[0], q[1]), n = Math.ceil(Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y)) * 3) + 1;
    for (var i = 0; i <= n; i++) {
      var x = Math.round(a.x + (b.x - a.x) * i / n), y = Math.round(a.y + (b.y - a.y) * i / n);
      if (x >= 0 && y >= 0 && x < r.W && y < r.H) r.land[y * r.W + x] = 0;
    }
  }
  function istLand(r, x, y) { return x < 0 || y < 0 || x >= r.W || y >= r.H || r.land[y * r.W + x] !== 0; }
  // Freie Sicht von Zelle a nach Zelle b (nur Wasser dazwischen)
  function frei(r, ax, ay, bx, by) {
    var n = Math.ceil(Math.max(Math.abs(bx - ax), Math.abs(by - ay)) * 2) + 1;
    for (var i = 0; i <= n; i++) if (istLand(r, Math.round(ax + (bx - ax) * i / n), Math.round(ay + (by - ay) * i / n))) return false;
    return true;
  }
  // Nächste Wasserzelle (Ring um Ring) → { x, y, gerueckt } oder null. teil: nur Zellen dieses Gewässers (siehe gewaesser)
  function wasserBei(r, p, teil) {
    var z = zelle(r, p.lon, p.lat), x = Math.round(z.x), y = Math.round(z.y);
    var passt = function (xx, yy) { return !istLand(r, xx, yy) && (!teil || teil[yy * r.W + xx]); };
    if (passt(x, y)) return { x: x, y: y, gerueckt: false };
    var weit = Math.min(Math.max(r.W, r.H), Math.max(3, Math.ceil(HAFEN_WEIT / r.c)));
    for (var d = 1; d <= weit; d++) {
      var best = null, bd = Infinity;
      for (var dy = -d; dy <= d; dy++) for (var dx = -d; dx <= d; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== d || !passt(x + dx, y + dy)) continue;
        var dd = (x + dx - z.x) * (x + dx - z.x) + (y + dy - z.y) * (y + dy - z.y);
        if (dd < bd) { bd = dd; best = { x: x + dx, y: y + dy, gerueckt: true }; }
      }
      if (best) return best;
    }
    return null;
  }

  // Alle Wasserzellen, die von Zelle s aus erreichbar sind (8 Nachbarn) → Uint8Array, 1 = dasselbe Gewässer.
  // Damit rückt ein Hafen nicht in eine abgeschlossene Lagune, sondern in das Wasser, in dem auch das Ziel liegt.
  function gewaesser(r, s) {
    var W = r.W, teil = new Uint8Array(W * r.H), stapel = [s.y * W + s.x];
    teil[stapel[0]] = 1;
    while (stapel.length) {
      var c = stapel.pop(), cx = c % W, cy = (c / W) | 0;
      for (var k = 0; k < 8; k++) {
        var nx = cx + SCHRITTE[k][0], ny = cy + SCHRITTE[k][1], n = ny * W + nx;
        if (istLand(r, nx, ny) || teil[n]) continue;
        teil[n] = 1; stapel.push(n);
      }
    }
    return teil;
  }

  // ---------- A* mit 8 Nachbarn ----------
  var SCHRITTE = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, Math.SQRT2], [1, -1, Math.SQRT2], [-1, 1, Math.SQRT2], [-1, -1, Math.SQRT2]];
  function suchen(r, s, e) {
    var W = r.W, N = W * r.H, start = s.y * W + s.x, ziel = e.y * W + e.x;
    var kosten = new Float64Array(N), von = new Int32Array(N), zu = new Uint8Array(N);
    for (var i = 0; i < N; i++) kosten[i] = Infinity;
    var hf = [], hi = [];   // Haufen: f-Werte und Zellen
    function rein(f, idx) {
      var n = hf.length; hf.push(f); hi.push(idx);
      while (n > 0) { var o = (n - 1) >> 1; if (hf[o] <= f) break; hf[n] = hf[o]; hi[n] = hi[o]; n = o; }
      hf[n] = f; hi[n] = idx;
    }
    function raus() {
      var top = hi[0], lf = hf.pop(), li = hi.pop(), n = hf.length;
      if (n) {
        var j = 0;
        for (;;) {
          var l = 2 * j + 1, rr = l + 1, m = j, mf = lf;
          if (l < n && hf[l] < mf) { m = l; mf = hf[l]; }
          if (rr < n && hf[rr] < mf) m = rr;
          if (m === j) break;
          hf[j] = hf[m]; hi[j] = hi[m]; j = m;
        }
        hf[j] = lf; hi[j] = li;
      }
      return top;
    }
    function schaetzen(idx) {
      var dx = Math.abs(idx % W - e.x), dy = Math.abs(((idx / W) | 0) - e.y);
      return Math.max(dx, dy) + (Math.SQRT2 - 1) * Math.min(dx, dy);
    }
    kosten[start] = 0; von[start] = -1; rein(schaetzen(start), start);
    while (hf.length) {
      var c = raus();
      if (c === ziel) break;
      if (zu[c]) continue;
      zu[c] = 1;
      var cx = c % W, cy = (c / W) | 0;
      for (var k = 0; k < 8; k++) {
        var nx = cx + SCHRITTE[k][0], ny = cy + SCHRITTE[k][1];
        if (istLand(r, nx, ny)) continue;
        var n = ny * W + nx;
        if (zu[n]) continue;
        var g = kosten[c] + SCHRITTE[k][2];
        if (g < kosten[n]) { kosten[n] = g; von[n] = c; rein(g + schaetzen(n), n); }
      }
    }
    if (kosten[ziel] === Infinity) return null;
    var weg = [];
    for (var p = ziel; p !== -1; p = von[p]) weg.push(p);
    weg.reverse();
    return weg.map(function (idx) { return [idx % W, (idx / W) | 0]; });
  }
  // Glätten: von jedem Punkt so weit wie möglich geradeaus, solange es nicht über Land geht
  function glaetten(r, weg) {
    var aus = [weg[0]], i = 0;
    while (i < weg.length - 1) {
      var j = i + 1;
      while (j + 1 < weg.length && frei(r, weg[i][0], weg[i][1], weg[j + 1][0], weg[j + 1][1])) j++;
      aus.push(weg[j]); i = j;
    }
    return aus;
  }

  // Kern der Suche → { weg: [[lon, lat], …] (a am Anfang, b am Ende), c } | { gerade: true, c } | null (kein Weg)
  function kern(a, b, welt, punkte, fein, raender, ohneGerade) {
    var anfang = jetzt();
    for (var v = 0; v < raender.length; v++) {
      if (v && jetzt() - anfang > 120) return null;   // zu teuer: dann lieber die gerade Linie
      var r = rasterBauen(a, b, raender[v], welt, punkte, fein), s = wasserBei(r, a), e = wasserBei(r, b);
      if (!s || !e) return null;
      if (!ohneGerade && frei(r, s.x, s.y, e.x, e.y)) return { gerade: true, c: r.c };   // nur Wasser dazwischen: gerade
      var teilZiel = gewaesser(r, e);
      if (!teilZiel[s.y * r.W + s.x]) {                // Häfen in verschiedenen Gewässern (Lagune, See, zu kleiner Ausschnitt)
        var s2 = wasserBei(r, a, teilZiel), e2 = s2 ? null : wasserBei(r, b, gewaesser(r, s));
        if (s2) s = s2; else if (e2) e = e2; else continue;
        if (!ohneGerade && frei(r, s.x, s.y, e.x, e.y)) return { gerade: true, c: r.c };
      }
      var w = suchen(r, s, e);
      if (!w) continue;
      var glatt = glaetten(r, w), aus = [[a.lon, a.lat]];
      for (var i = 0; i < glatt.length; i++) {
        if ((i === 0 && !s.gerueckt) || (i === glatt.length - 1 && !e.gerueckt)) continue;   // der Hafen selbst liegt in dieser Zelle
        aus.push(ort(r, glatt[i][0], glatt[i][1]));
      }
      aus.push([b.lon, b.lat]);
      return { weg: aus, c: r.c };
    }
    return null;
  }
  function imKasten(box, p) { return p[0] >= box.west && p[0] <= box.ost && p[1] >= box.sued && p[1] <= box.nord; }
  // Anschluss an den Hafen weg[0] fein nachrechnen: vom Hafen bis zu einem Punkt q einige Kilometer weiter auf dem Weg
  // (je gröber die Zellen waren, desto weiter), dort geht es auf dem groben Weg weiter. Klappt es nicht, bleibt der Weg.
  function anschluss(weg, c, welt, punkte, fein) {
    var hafen = weg[0];
    if (!imKasten(fein.box, hafen)) return weg;
    var k = Math.max(0.2, Math.cos(hafen[1] * Math.PI / 180)), laengen = [0];
    for (var i = 1; i < weg.length; i++) laengen.push(laengen[i - 1] + Math.hypot((weg[i][0] - weg[i - 1][0]) * k, weg[i][1] - weg[i - 1][1]));
    var gesamt = laengen[laengen.length - 1], L = Math.min(gesamt * 0.4, Math.max(0.04, c * 6));
    if (!(L > 0)) return weg;
    var j = 1;
    while (j < weg.length - 1 && laengen[j] < L) j++;
    var t = (L - laengen[j - 1]) / ((laengen[j] - laengen[j - 1]) || 1);
    var q = [Math.round((weg[j - 1][0] + t * (weg[j][0] - weg[j - 1][0])) * 1e5) / 1e5, Math.round((weg[j - 1][1] + t * (weg[j][1] - weg[j - 1][1])) * 1e5) / 1e5];
    var nah = kern({ lon: hafen[0], lat: hafen[1] }, { lon: q[0], lat: q[1] }, welt, punkte, fein, [0.35, 1]);
    if (!nah) return weg;
    return (nah.gerade ? [hafen, q] : nah.weg).concat(weg.slice(j));
  }

  // Jedes Stück des groben Weges im Kasten der genauen Küsten noch einmal für sich suchen (feinere Zellen): Schmale
  // Durchfahrten wie bei Drøbak im Oslofjord sind in groben Zellen zu, dann führte das Stück sonst über Land.
  // Höchstens bis zur Frist (ms-Zeitpunkt); was dann noch fehlt, bleibt wie grob gerechnet.
  function nachbessern(weg, c, welt, punkte, fein, frist) {
    var aus = [weg[0]];
    for (var i = 1; i < weg.length; i++) {
      var p = weg[i - 1], q = weg[i], k = Math.max(0.2, Math.cos(p[1] * Math.PI / 180));
      var lang = Math.hypot((q[0] - p[0]) * k, q[1] - p[1]) > c * 3;
      var nah = lang && jetzt() < frist && (imKasten(fein.box, p) || imKasten(fein.box, q)) ? kern({ lon: p[0], lat: p[1] }, { lon: q[0], lat: q[1] }, welt, punkte, fein, [0.35, 1]) : null;
      if (nah && nah.weg) aus = aus.concat(nah.weg.slice(1)); else aus.push(q);
    }
    return aus;
  }

  function seewegRechnen(a, b, welt, punkte, fein) {
    var w = seewegOderFrei(a, b, welt, punkte, fein);
    return w && w.length > 2 ? w : null;
  }
  // wie seewegRechnen, aber [a, b] bei freier Sicht und null nur, wenn die Suche keinen Weg fand
  // ohneGerade: auch bei freier Sicht zwischen den (ins Wasser gerückten) Zellen den Weg über das Raster nehmen
  function seewegOderFrei(a, b, welt, punkte, fein, ohneGerade) {
    if (Math.abs(a.lon - b.lon) > 180 || (Math.abs(a.lon - b.lon) < 1e-6 && Math.abs(a.lat - b.lat) < 1e-6)) return null;   // Datumsgrenze: nicht teilen
    var hier = fein && fein.kachel && fein.box && (imKasten(fein.box, [a.lon, a.lat]) || imKasten(fein.box, [b.lon, b.lat])) ? fein : null;
    var k = kern(a, b, welt, punkte, hier, RAENDER, ohneGerade);
    if (!k) return null;
    var weg = k.gerade ? [[a.lon, a.lat], [b.lon, b.lat]] : k.weg;
    if (hier && k.c > FEINSTE_ZELLE * 3) {
      // Frist 600 ms (vorher 150): Unter Last (Sammelprüfung, langsames Handy) blieb Kiel–Oslo sonst teils über Land (3,6 %);
      // gerechnet wird je Strecke nur einmal (gemerkt), sonst dauert es meist unter 100 ms (Karte #199)
      weg = nachbessern(weg, FEINSTE_ZELLE * 10, welt, punkte, hier, jetzt() + 600);
      weg = anschluss(weg, k.c, welt, punkte, hier);
      weg = anschluss(weg.slice().reverse(), k.c, welt, punkte, hier).reverse();
    }
    return weg;
  }

  // ---------- Flussweg (Karte #189 Etappe 4) ----------
  // Netz der schiffbaren Flüsse und Kanäle (abspieler/flussnetz.js, aus OpenStreetMap, werkzeuge/flussnetz_bauen.mjs):
  // { genau, knoten: [x, y, …], kanten: [[a, b, "Punkte dazwischen", Meter, w, s, o, n]], meer: [Knoten am Meer] }.
  // Ein Hafen gehört zum Fluss, wenn er höchstens ANSCHLUSS_M vom Netz entfernt liegt und nicht im Meer (genaue Küsten).
  // Liegen beide Häfen am selben Netz, fährt das Schiff den kürzesten Weg im Netz (Dijkstra). Sonst fährt es auf dem Fluss
  // bis zum Meer (Knoten „meer“) und von dort den Seeweg; geprüft werden die günstigsten Mündungen.
  // Quelle des Netzes: o.netz, sonst welt.flussnetz (Reisebericht: nur die Gegend der Reise), sonst die geladene Datei.
  var ANSCHLUSS_M = 3000;       // so weit darf ein Hafen höchstens vom Fluss liegen
  var ANSCHLUSS_FLUSSREISE_M = 8000; // bei der Reiseart Flusskreuzfahrt: Stationen liegen oft in der Stadtmitte (Wien 3,4 km, Strasbourg 3,7 km vom Netz; Test-Fund)
  var MUENDUNG_NAH_M = 2000;    // liegt ein Hafen so nah an der Mündung, fährt das Schiff gleich den Seeweg
  var MUENDUNG_NAH_WEIT_M = 25000; // dasselbe für Stationen, die nur über ANSCHLUSS_FLUSSREISE_M zum Fluss gehören
  var MUENDUNG_UMWEG_M = 75000; // so viel weiter als die nächste Mündung darf eine andere liegen
  var MUENDUNGEN = 3;           // so viele Mündungen werden mit dem Seeweg durchgerechnet
  var GITTER = 0.05;            // Grad je Zelle des Suchgitters
  var netzNode = null;
  function netzVon(o, welt) {
    if (o && o.netz) return o.netz;
    if (welt && welt.flussnetz) return welt.flussnetz;
    if (welt && welt.ausschnitt) return null;
    if (wurzel.IMAGICRUISE_FLUSSNETZ) return wurzel.IMAGICRUISE_FLUSSNETZ;
    if (netzNode === null) { try { netzNode = typeof document === "undefined" && typeof require === "function" ? require("./flussnetz.js") : false; } catch (e) { netzNode = false; } }
    return netzNode || null;
  }
  // Netz einmal entschlüsseln: Punkte je Kante (Grad), Längen, Nachbarn, Suchgitter
  var netzCache = typeof WeakMap === "function" ? new WeakMap() : null;
  function netzBereit(roh) { return netzBereitBis(roh, Infinity); }
  // Dasselbe in Stücken (Karte #197, das Straßennetz braucht am Handy sonst eine halbe Sekunde am Stück): arbeitet bis zur
  // Zeit bis (jetzt()) und gibt dann null; beim nächsten Aufruf geht es weiter. Fertig → das Netz.
  var netzTeilweise = typeof WeakMap === "function" ? new WeakMap() : null;
  function netzBereitBis(roh, bis) {
    var N = netzCache && netzCache.get(roh);
    if (N) return N;
    var z = netzTeilweise && netzTeilweise.get(roh);
    if (!z) {
      var kn0 = roh.knoten || [], n0 = kn0.length / 2;
      z = { i: 0, g: roh.genau || 100000, kn: kn0, n: n0, nachbarn: [], kanten: [], gitter: {} };
      for (var v = 0; v < n0; v++) z.nachbarn.push([]);
      if (netzTeilweise) netzTeilweise.set(roh, z);
    }
    var g = z.g, kn = z.kn, n = z.n, nachbarn = z.nachbarn, kanten = z.kanten, gitter = z.gitter, alle = roh.kanten || [];
    for (; z.i < alle.length; z.i++) {
      if ((z.i & 255) === 255 && bis !== Infinity && jetzt() > bis) return null;
      var k = alle[z.i], a = k[0], b = k[1];
      if (!(a >= 0 && a < n && b >= 0 && b < n)) continue;
      var innen = entschluesselnAb(k[2] || "", kn[2 * a], kn[2 * a + 1]), p = [kn[2 * a] / g, kn[2 * a + 1] / g];
      for (var j = 0; j < innen.length; j += 2) p.push(innen[j] / g, innen[j + 1] / g);
      p.push(kn[2 * b] / g, kn[2 * b + 1] / g);
      var bisM = [0];
      for (var q = 2; q < p.length; q += 2) bisM.push(bisM[bisM.length - 1] + meter(p[q - 2], p[q - 1], p[q], p[q + 1]));
      // f: Gewicht für die Suche auf Straßen (Karte #197): Kanten ab roh.hauptAb sind Hauptstraßen (Verbindungsstücke) und zählen
      // roh.hauptFaktor-mal ihre Länge (ungefähr langsamer als Autobahn); sonst 1
      var e = { a: a, b: b, p: p, bis: bisM, m: bisM[bisM.length - 1], nr: kanten.length, f: roh.hauptAb != null && z.i >= roh.hauptAb ? Math.max(1, roh.hauptFaktor || 1) : 1 };
      kanten.push(e); nachbarn[a].push(e); nachbarn[b].push(e);
      // Suchgitter: je Zelle die Stücke (Kante, Index des Endpunkts), die sie berühren
      for (var r = 2; r < p.length; r += 2) {
        var gx0 = Math.floor(Math.min(p[r - 2], p[r]) / GITTER), gx1 = Math.floor(Math.max(p[r - 2], p[r]) / GITTER);
        var gy0 = Math.floor(Math.min(p[r - 1], p[r + 1]) / GITTER), gy1 = Math.floor(Math.max(p[r - 1], p[r + 1]) / GITTER);
        for (var gx = gx0; gx <= gx1; gx++) for (var gy = gy0; gy <= gy1; gy++) (gitter[gx + "_" + gy] || (gitter[gx + "_" + gy] = [])).push(e, r);
      }
    }
    var meer = new Uint8Array(n);
    (roh.meer || []).forEach(function (i) { if (i >= 0 && i < n) meer[i] = 1; });
    N = { n: n, x: function (i) { return kn[2 * i] / g; }, y: function (i) { return kn[2 * i + 1] / g; }, nachbarn: nachbarn, kanten: kanten, gitter: gitter, meer: meer };
    if (netzCache) netzCache.set(roh, N);
    if (netzTeilweise) netzTeilweise.delete(roh);
    return N;
  }
  function entschluesselnAb(s, x, y) {
    var p = entschluesseln(s);
    for (var i = 0; i < p.length; i += 2) { p[i] += x; p[i + 1] += y; }
    return p;
  }
  function meter(x0, y0, x1, y1) { var k = Math.cos((y0 + y1) / 2 * Math.PI / 180); return Math.hypot((x1 - x0) * k, y1 - y0) * 111320; }
  // Nächster Punkt des Netzes bis max Meter → { e, ab (Meter ab Knoten a), lon, lat, d } oder null
  // (passt: nur Kanten, für die passt(e) gilt; Landweg, Karte #197)
  function amNetz(N, p, max, passt) {
    var best = null, k = Math.cos(p.lat * Math.PI / 180), rand = Math.ceil(max / 111320 / Math.max(0.2, k) / GITTER);
    var gx0 = Math.floor(p.lon / GITTER), gy0 = Math.floor(p.lat / GITTER), randY = Math.ceil(max / 111320 / GITTER);
    for (var gx = gx0 - rand; gx <= gx0 + rand; gx++) for (var gy = gy0 - randY; gy <= gy0 + randY; gy++) {
      var l = N.gitter[gx + "_" + gy];
      if (!l) continue;
      for (var i = 0; i < l.length; i += 2) {
        var e = l[i], j = l[i + 1];
        if (passt && !passt(e)) continue;
        var ax = (e.p[j - 2] - p.lon) * k, ay = e.p[j - 1] - p.lat, bx = (e.p[j] - p.lon) * k, by = e.p[j + 1] - p.lat;
        var dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / ((dx * dx + dy * dy) || 1)));
        var d = Math.hypot(ax + t * dx, ay + t * dy) * 111320;
        if (d <= max && (!best || d < best.d)) {
          var lon = e.p[j - 2] + t * (e.p[j] - e.p[j - 2]), lat = e.p[j - 1] + t * (e.p[j + 1] - e.p[j - 1]);
          best = { e: e, j: j, ab: e.bis[j / 2 - 1] + t * (e.bis[j / 2] - e.bis[j / 2 - 1]), lon: lon, lat: lat, d: d };
        }
      }
    }
    return best;
  }
  // Kürzeste Wege im Netz ab dem Anschluss s (Dijkstra) → { dist: Float64Array, von: Int32Array (Kante dorthin) }
  function dijkstra(N, s) {
    var dist = new Float64Array(N.n), von = new Int32Array(N.n), zu = new Uint8Array(N.n), hf = [], hi = [];
    for (var i = 0; i < N.n; i++) { dist[i] = Infinity; von[i] = -1; }
    function rein(f, idx) {
      var n = hf.length; hf.push(f); hi.push(idx);
      while (n > 0) { var o = (n - 1) >> 1; if (hf[o] <= f) break; hf[n] = hf[o]; hi[n] = hi[o]; n = o; }
      hf[n] = f; hi[n] = idx;
    }
    function raus() {
      var top = hi[0], lf = hf.pop(), li = hi.pop(), n = hf.length;
      if (n) {
        var j = 0;
        for (;;) {
          var l = 2 * j + 1, r = l + 1, m = j, mf = lf;
          if (l < n && hf[l] < mf) { m = l; mf = hf[l]; }
          if (r < n && hf[r] < mf) m = r;
          if (m === j) break;
          hf[j] = hf[m]; hi[j] = hi[m]; j = m;
        }
        hf[j] = lf; hi[j] = li;
      }
      return top;
    }
    dist[s.e.a] = s.ab; dist[s.e.b] = Math.min(dist[s.e.b], s.e.m - s.ab);
    rein(dist[s.e.a], s.e.a); rein(dist[s.e.b], s.e.b);
    while (hf.length) {
      var c = raus();
      if (zu[c]) continue;
      zu[c] = 1;
      var l = N.nachbarn[c];
      for (var q = 0; q < l.length; q++) {
        var e = l[q], m = e.a === c ? e.b : e.a, d = dist[c] + e.m;
        if (d < dist[m]) { dist[m] = d; von[m] = e.nr; rein(d, m); }
      }
    }
    return { dist: dist, von: von, s: s };
  }
  // Punkte der Kante e vom Meter-Stand u bis v (u > v: rückwärts), als [[lon, lat], …]
  function kantenStueck(e, u, v) {
    var aus = [], vor = u <= v, lo = Math.min(u, v), hi = Math.max(u, v);
    var stelle = function (m) {
      var j = 1; while (j < e.bis.length - 1 && e.bis[j] < m) j++;
      var t = (m - e.bis[j - 1]) / ((e.bis[j] - e.bis[j - 1]) || 1);
      return [e.p[2 * j - 2] + t * (e.p[2 * j] - e.p[2 * j - 2]), e.p[2 * j - 1] + t * (e.p[2 * j + 1] - e.p[2 * j - 1])];
    };
    aus.push(stelle(lo));
    for (var j = 0; j < e.bis.length; j++) if (e.bis[j] > lo && e.bis[j] < hi) aus.push([e.p[2 * j], e.p[2 * j + 1]]);
    aus.push(stelle(hi));
    return vor ? aus : aus.reverse();
  }
  // Weg von Anschluss D.s (Dijkstra D) bis zum Knoten z → Punkte vom Anschluss bis z
  function wegZuKnoten(N, D, z) {
    var kette = [], c = z;
    while (D.von[c] >= 0) { var e = N.kanten[D.von[c]]; kette.push(e); c = e.a === c ? e.b : e.a; }
    var s = D.s, aus = kantenStueck(s.e, s.ab, c === s.e.a ? 0 : s.e.m);
    for (var i = kette.length - 1; i >= 0; i--) {
      var k = kette[i], rueck = k.b === c, st = kantenStueck(k, rueck ? k.m : 0, rueck ? 0 : k.m);
      aus = aus.concat(st.slice(1)); c = rueck ? k.a : k.b;
    }
    return aus;
  }
  // Weg zwischen zwei Anschlüssen im selben Netz → { weg, m } oder null
  function flussZwischen(N, DA, B) {
    var beste = null;
    if (DA.s.e === B.e) beste = { weg: kantenStueck(B.e, DA.s.ab, B.ab), m: Math.abs(DA.s.ab - B.ab) };
    [[B.e.a, B.ab], [B.e.b, B.e.m - B.ab]].forEach(function (z) {
      var m = DA.dist[z[0]] + z[1];
      if (!isFinite(m) || (beste && beste.m <= m)) return;
      var w = wegZuKnoten(N, DA, z[0]);
      beste = { weg: w.concat(kantenStueck(B.e, z[0] === B.e.a ? 0 : B.e.m, B.ab).slice(1)), m: m };
    });
    return beste;
  }
  function wegMeter(w) { var s = 0; for (var i = 1; i < w.length; i++) s += meter(w[i - 1][0], w[i - 1][1], w[i][0], w[i][1]); return s; }
  // Liegt (lon, lat) nach den genauen Küsten im Meer? true/false, undefined ohne Daten
  function imMeerFein(fein, lon, lat) {
    if (!fein || !fein.kachel || !fein.box || !imKasten(fein.box, [lon, lat])) return undefined;
    var t = fein.kachel(Math.floor(lon), Math.floor(lat));
    if (!t) return undefined;
    if (!t.ringe.length) return !t.land;
    var g = fein.genau, x = lon * g, y = lat * g, innen = false;
    for (var r = 0; r < t.ringe.length; r++) {
      var p = t.ringe[r].p;
      for (var a = 0, b = p.length - 2; a < p.length; b = a, a += 2) {
        if ((p[a + 1] > y) !== (p[b + 1] > y) && x < (p[b] - p[a]) * (y - p[a + 1]) / (p[b + 1] - p[a + 1]) + p[a]) innen = !innen;
      }
    }
    return !innen;
  }
  // Anschluss eines Hafens an den Fluss → { s (am Netz), D (Dijkstra), meer: [{ i, m }] nach Entfernung } oder null
  function hafenAmFluss(N, p, fein, max) {
    if (imMeerFein(fein, p.lon, p.lat) === true) return null;   // Hafen im Meer: Seeweg
    var s = amNetz(N, p, ANSCHLUSS_M), weit = false;
    if (!s && max > ANSCHLUSS_M) { s = amNetz(N, p, max); weit = true; }
    if (!s) return null;
    var D = dijkstra(N, s), meer = [];
    for (var i = 0; i < N.n; i++) if (N.meer[i] && isFinite(D.dist[i])) meer.push({ i: i, m: D.dist[i] });
    meer.sort(function (u, v) { return u.m - v.m; });
    if (meer.length && meer[0].m < MUENDUNG_NAH_M) return null;   // Hafen an der Mündung: Seeweg wie bisher
    // nur über die weitere Grenze gefunden und nah an einer Mündung (Honfleur, Küstenort): eher ein Seehafen
    if (weit && meer.length && meer[0].m < MUENDUNG_NAH_WEIT_M) return null;
    // ein Schiff verlässt den Fluss auf dem kürzesten Weg zum Meer: nur Mündungen bis MUENDUNG_UMWEG_M weiter als die nächste
    // (sonst führe es von Hamburg über den Elbe-Lübeck-Kanal in die Ostsee)
    return { s: s, D: D, meer: meer.filter(function (m) { return m.m <= meer[0].m + MUENDUNG_UMWEG_M; }) };
  }
  // Seeweg von p nach q als Punkte (bei freier Sicht gerade) oder null: Die Suche fand von dieser Mündung keinen Weg
  // (etwa wenn der Fluss dort bei groben Zellen wie ein abgeschlossenes Becken wirkt)
  // Die gerade Linie gilt nur, wenn sie nach den genauen Küsten nicht über Land geht (Mündung und Hafen rücken für die Suche
  // ins Wasser; die Linie zwischen den echten Punkten kann trotzdem über das Ufer führen, etwa Seine – Honfleur)
  function seeStueck(p, q, welt, punkte, fein) {
    try {
      var w = seewegOderFrei({ lon: p[0], lat: p[1] }, { lon: q[0], lat: q[1] }, welt, punkte, fein);
      if (w && w.length === 2 && landAnteilGerade(p, q, fein) > 0.02) w = seewegOderFrei({ lon: p[0], lat: p[1] }, { lon: q[0], lat: q[1] }, welt, punkte, fein, true) || w;
      return w;
    } catch (e) { return null; }
  }
  // Anteil der Linie p–q (ohne je 300 m an den Enden), der nach den genauen Küsten auf Land liegt; ohne Daten 0
  function landAnteilGerade(p, q, fein) {
    var n = Math.min(400, Math.ceil(km(p, q) / 0.1)), land = 0, proben = 0, rand = 0.3 / Math.max(0.3, km(p, q));
    for (var i = 1; i < n; i++) {
      var t = i / n;
      if (t < rand || t > 1 - rand) continue;
      var m = imMeerFein(fein, p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1]));
      if (m === undefined) continue;
      proben++; if (!m) land++;
    }
    return proben ? land / proben : 0;
  }
  // Ersatz, wenn die Suche ab der Mündung scheitert: der Seeweg ab dem Hafen selbst (der rückt ins nächste Wasser), vorn
  // und hinten an die Mündungen p und q angeschlossen (an seinem Punkt, der ihnen am nächsten liegt, bis 5 km) → Punkte oder null
  function seeAbHafen(von, bis, p, q, welt, punkte, fein) {
    var w = null;
    try { w = seewegRechnen({ lon: von[0], lat: von[1] }, { lon: bis[0], lat: bis[1] }, welt, punkte, fein); } catch (e) { w = null; }
    if (!w) return null;
    var naechster = function (z, von0, bis0) {
      var beste = -1, bd = 5;
      for (var i = von0; i <= bis0; i++) { var d = km(w[i], z); if (d < bd) { bd = d; beste = i; } }
      return beste;
    };
    var i0 = von === p ? 0 : naechster(p, 0, w.length - 1);
    if (i0 < 0) return null;
    var i1 = bis === q ? w.length - 1 : naechster(q, i0, w.length - 1);
    if (i1 < 0 || i1 <= i0) return null;
    return [p].concat(w.slice(i0 + 1, i1), [q]);
  }
  function km(p, q) { return meter(p[0], p[1], q[0], q[1]) / 1000; }
  // Mündungen der Seite H, die zum Ziel z am günstigsten liegen (Fluss + Luftlinie), höchstens MUENDUNGEN, mindestens 5 km auseinander
  function guensteMuendungen(N, H, z) {
    var l = H.meer.map(function (m) { var p = [N.x(m.i), N.y(m.i)]; return { i: m.i, m: m.m, p: p, schaetzung: m.m + km(p, z) * 1150 }; });
    l.sort(function (u, v) { return u.schaetzung - v.schaetzung; });
    var aus = [];
    for (var i = 0; i < l.length && aus.length < MUENDUNGEN; i++) {
      if (aus.some(function (x) { return km(x.p, l[i].p) < 5; })) continue;
      aus.push(l[i]);
    }
    return aus;
  }
  // Weg für Schiff, Fähre (art „wasser“) und Flusskreuzfahrt (nurFluss): Fluss, wo die Häfen am Fluss liegen, sonst Seeweg.
  // → Punkte mit .teile = [{ art: "fluss" | "see", von, bis }] (Indizes im Weg) oder null (gerade Linie)
  function wasserweg(a, b, welt, punkte, fein, nurFluss, o) {
    var roh = netzVon(o, welt), N = roh ? netzBereit(roh) : null;
    var max = nurFluss ? ANSCHLUSS_FLUSSREISE_M : ANSCHLUSS_M;
    var A = N ? hafenAmFluss(N, a, fein, max) : null, B = N ? hafenAmFluss(N, b, fein, max) : null;
    if (!A && !B) return seewegRechnen(a, b, welt, punkte, fein);
    var pa = [a.lon, a.lat], pb = [b.lon, b.lat], teile = [], weg = [];
    function dazu(art, w) {
      if (!w || w.length < 2) return;
      var von = weg.length ? weg.length - 1 : 0;
      weg = weg.length ? weg.concat(w.slice(1)) : w.slice();
      teile.push({ art: art, von: von, bis: weg.length - 1 });
    }
    function ergebnis() {
      weg = weg.map(function (q) { return [Math.round(q[0] * 1e5) / 1e5, Math.round(q[1] * 1e5) / 1e5]; });
      weg[0] = pa; weg[weg.length - 1] = pb;
      weg.teile = teile;
      return weg.length > 2 ? weg : null;
    }
    // beide am selben Netz: im Fluss, außer der Weg über das Meer ist viel kürzer (nur Schiff und Fähre)
    var zusammen = A && B ? flussZwischen(N, A.D, B.s) : null;
    if (zusammen) {
      var ueberMeer = !nurFluss && A.meer.length && B.meer.length ? A.meer[0].m + B.meer[0].m + km([N.x(A.meer[0].i), N.y(A.meer[0].i)], [N.x(B.meer[0].i), N.y(B.meer[0].i)]) * 1250 : Infinity;
      if (zusammen.m <= ueberMeer * 1.5) { dazu("fluss", [pa].concat(zusammen.weg, [pb])); return ergebnis(); }
    }
    // sonst: Fluss bis zum Meer, dann Seeweg (bei zwei Flusshäfen: Fluss – Meer – Fluss)
    if ((A && !A.meer.length) || (B && !B.meer.length)) {   // ein Fluss ohne Weg zum Meer (z. B. Wolga): wie bisher
      if (zusammen) { dazu("fluss", [pa].concat(zusammen.weg, [pb])); return ergebnis(); }
      return seewegRechnen(a, b, welt, punkte, fein);
    }
    var ma = A ? guensteMuendungen(N, A, B ? [b.lon, b.lat] : pb) : [null], mb = B ? guensteMuendungen(N, B, pa) : [null];
    var paare = [];
    ma.forEach(function (x) { mb.forEach(function (y) {
      var p = x ? x.p : pa, q = y ? y.p : pb;
      paare.push({ x: x, y: y, schaetzung: (x ? x.m : 0) + (y ? y.m : 0) + km(p, q) * 1150 });
    }); });
    paare.sort(function (u, v) { return u.schaetzung - v.schaetzung; });
    var beste = null, anfang = jetzt();
    for (var i = 0, gerechnet = 0; i < paare.length && gerechnet < MUENDUNGEN; i++, gerechnet++) {
      if (gerechnet && jetzt() - anfang > 400 && beste) break;
      var pr = paare[i], p = pr.x ? pr.x.p : pa, q = pr.y ? pr.y.p : pb;
      var see = seeStueck(p, q, welt, punkte, fein) || (pr.x || pr.y ? seeAbHafen(pr.x ? pa : p, pr.y ? pb : q, p, q, welt, punkte, fein) : null);
      if (!see) continue;
      var m = (pr.x ? pr.x.m : 0) + (pr.y ? pr.y.m : 0) + wegMeter(see);
      if (!beste || m < beste.m) beste = { pr: pr, see: see, m: m };
    }
    if (zusammen && (!beste || zusammen.m <= beste.m)) { dazu("fluss", [pa].concat(zusammen.weg, [pb])); return ergebnis(); }
    if (!beste) return seewegRechnen(a, b, welt, punkte, fein);
    if (beste.pr.x) dazu("fluss", [pa].concat(wegZuKnoten(N, A.D, beste.pr.x.i)));
    dazu("see", beste.see);
    if (beste.pr.y) dazu("fluss", wegZuKnoten(N, B.D, beste.pr.y.i).reverse().concat([pb]));
    return ergebnis();
  }
  // Für den Reisebericht: nur die Kanten im Kasten box (Grad) → Netz im selben Format oder null
  function netzAusschnitt(roh, box) {
    if (!roh || !roh.kanten || !box) return null;
    var g = roh.genau || 100000, x0 = box.west * g, x1 = box.ost * g, y0 = box.sued * g, y1 = box.nord * g;
    var nummer = {}, knoten = [], kanten = [], meer = [], istMeer = {}, hauptAb = 0;
    (roh.meer || []).forEach(function (i) { istMeer[i] = true; });
    var nr = function (i) {
      if (nummer[i] === undefined) { nummer[i] = knoten.length / 2; knoten.push(roh.knoten[2 * i], roh.knoten[2 * i + 1]); if (istMeer[i]) meer.push(nummer[i]); }
      return nummer[i];
    };
    roh.kanten.forEach(function (k, i) {
      var q = k.length >= 8 ? k : kanteKasten(roh, i);   // Straßen- und Bahnnetz (Karte #197): Kasten erst hier ausgerechnet
      if (q[6] < x0 || q[4] > x1 || q[7] < y0 || q[5] > y1) return;
      var a = nr(k[0]), b = nr(k[1]);
      kanten.push([a, b].concat(k.slice(2)));
      if (roh.hauptAb != null && i < roh.hauptAb) hauptAb = kanten.length;   // Reihenfolge bleibt: Hauptstraßen weiter am Ende
    });
    if (!kanten.length) return null;
    var aus = { version: roh.version || 1, genau: g, quelle: roh.quelle, box: { west: box.west, sued: box.sued, ost: box.ost, nord: box.nord }, knoten: knoten, kanten: kanten, meer: meer };
    if (roh.hauptAb != null) { aus.hauptAb = hauptAb; aus.hauptFaktor = roh.hauptFaktor; }
    return aus;
  }
  // Kanten des Netzes im Kasten (Grad) als Punkte, zum Zeichnen → [[lon, lat, lon, lat, …], …]
  function netzLinien(roh, box) {
    if (!roh) return [];
    var N = netzBereit(roh), aus = [];
    N.kanten.forEach(function (e) {
      var r = roh.kanten[e.nr];
      if (r && (r[6] / (roh.genau || 100000) < box.west || r[4] / (roh.genau || 100000) > box.ost || r[7] / (roh.genau || 100000) < box.sued || r[5] / (roh.genau || 100000) > box.nord)) return;
      aus.push(e.p);
    });
    return aus;
  }
  // Abstand (Meter) von p zum Netz, höchstens max; Infinity, wenn weiter
  function abstandZumNetz(roh, p, max) {
    if (!roh) return Infinity;
    var s = amNetz(netzBereit(roh), p, max);
    return s ? s.d : Infinity;
  }

  // ---------- Landweg: Straße und Schiene (Karte #197) ----------
  // Große Straßen (abspieler/strassennetz.js) und Bahnlinien (abspieler/bahnnetz.js) aus OpenStreetMap, gebaut von
  // werkzeuge/strassennetz_bauen.mjs, im selben Format wie das Flussnetz (ohne „meer“). Liegen beide Orte höchstens
  // LAND_ANSCHLUSS_M vom selben Netz entfernt, geht der Weg vom Ort gerade zum Netz, im Netz den kürzesten Weg (A*, höchstens
  // die Frist von karte.js, Netz in Stücken vorbereitet) und gerade zum Ziel. Sonst, bei kurzen Strecken und bei großen Umwegen bleibt es bei der geraden Linie.
  // Quelle je Netz: o.<name>, sonst welt.<name> (Reisebericht: nur die Gegend der Reise), sonst die geladene Datei.
  var LAND_ANSCHLUSS_M = 10000;  // so weit darf ein Ort höchstens vom Netz liegen
  var LAND_KURZ_M = 3000;        // kürzere Strecken bleiben gerade (Stadtrundfahrt, Fahrt zum Hafen)
  var LAND_UMWEG = 3;            // ist der Weg im Netz länger als so viel mal die Luftlinie (+ 20 km), bleibt es gerade
  var LAND_FRIST_MIN = 30;       // so viel Zeit bekommt eine Suche mindestens (auch wenn die Frist schon fast um ist)
  var LANDNETZE = {
    strasse: { feld: "strassennetz", global: "IMAGICRUISE_STRASSENNETZ", datei: "./strassennetz.js" },
    schiene: { feld: "bahnnetz", global: "IMAGICRUISE_BAHNNETZ", datei: "./bahnnetz.js" }
  };
  var landNode = {};
  function landNetzVon(art, o, welt) {
    var q = LANDNETZE[art];
    if (!q) return null;
    if (o && o[q.feld]) return o[q.feld];
    if (welt && welt[q.feld]) return welt[q.feld];
    if (welt && welt.ausschnitt) return null;
    if (wurzel[q.global]) return wurzel[q.global];
    if (landNode[art] === undefined) { try { landNode[art] = typeof document === "undefined" && typeof require === "function" ? require(q.datei) : false; } catch (e) { landNode[art] = false; } }
    return landNode[art] || null;
  }
  // Mögliche Anschlüsse eines Ortes p ans Netz: je Kante die nächste Stelle bis max Meter, die LAND_KANDIDATEN nächsten
  // → [{ e, j, ab, lon, lat, d }] nach Entfernung. Mehrere, weil die nächste Stelle oft ein Stück Straße ohne guten Anschluss
  // ist (Kopenhagen: das Ende einer Ausfallstraße im Norden statt der Autobahn nach Amager und über den Öresund)
  var LAND_KANDIDATEN = 8;
  var LAND_ANSCHLUSS_GEWICHT = 1.5;   // die gerade Linie zum Netz zählt so viel mal ihre Länge (das Netz ist der bessere Weg)
  function anschluesse(N, p, max) {
    var je = {}, k = Math.cos(p.lat * Math.PI / 180), rand = Math.ceil(max / 111320 / Math.max(0.2, k) / GITTER);
    var gx0 = Math.floor(p.lon / GITTER), gy0 = Math.floor(p.lat / GITTER), randY = Math.ceil(max / 111320 / GITTER);
    for (var gx = gx0 - rand; gx <= gx0 + rand; gx++) for (var gy = gy0 - randY; gy <= gy0 + randY; gy++) {
      var l = N.gitter[gx + "_" + gy];
      if (!l) continue;
      for (var i = 0; i < l.length; i += 2) {
        var e = l[i], j = l[i + 1];
        var ax = (e.p[j - 2] - p.lon) * k, ay = e.p[j - 1] - p.lat, bx = (e.p[j] - p.lon) * k, by = e.p[j + 1] - p.lat;
        var dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / ((dx * dx + dy * dy) || 1)));
        var d = Math.hypot(ax + t * dx, ay + t * dy) * 111320, alt = je[e.nr];
        if (d > max || (alt && alt.d <= d)) continue;
        je[e.nr] = { e: e, j: j, ab: e.bis[j / 2 - 1] + t * (e.bis[j / 2] - e.bis[j / 2 - 1]), lon: e.p[j - 2] + t * (e.p[j] - e.p[j - 2]), lat: e.p[j - 1] + t * (e.p[j + 1] - e.p[j - 1]), d: d };
      }
    }
    var aus = Object.keys(je).map(function (x) { return je[x]; });
    aus.sort(function (u, v) { return u.d - v.d; });
    return aus.slice(0, LAND_KANDIDATEN);
  }
  // Kürzester Weg von einem der Anschlüsse As zu einem der Anschlüsse Bs im Netz N (A* mit mehreren Anfängen, Schätzung =
  // Luftlinie zum Ziel (zx, zy); die geraden Stücke zum Netz zählen mit LAND_ANSCHLUSS_GEWICHT) → { weg, m (nur im Netz), A, B }
  // oder null (keine Verbindung, etwa Insel und Festland). Dauert es länger als frist ms: { frist: true }.
  function landSuchen(N, As, Bs, zx, zy, frist) {
    var G = LAND_ANSCHLUSS_GEWICHT, n = N.n, dist = new Float64Array(n), von = new Int32Array(n), quelle = new Int32Array(n), zu = new Uint8Array(n), hf = [], hi = [], anfang = jetzt();
    for (var i = 0; i < n; i++) { dist[i] = Infinity; von[i] = -1; quelle[i] = -1; }
    var kz = Math.cos(zy * Math.PI / 180) * 111320;
    var h = function (c) { var dx = (N.x(c) - zx) * kz, dy = (N.y(c) - zy) * 111320; return Math.sqrt(dx * dx + dy * dy) * 0.98; };
    function rein(f, idx) {
      var k = hf.length; hf.push(f); hi.push(idx);
      while (k > 0) { var o = (k - 1) >> 1; if (hf[o] <= f) break; hf[k] = hf[o]; hi[k] = hi[o]; k = o; }
      hf[k] = f; hi[k] = idx;
    }
    function raus() {
      var top = hi[0], lf = hf.pop(), li = hi.pop(), k = hf.length;
      if (k) {
        var j = 0;
        for (;;) {
          var l = 2 * j + 1, r = l + 1, m = j, mf = lf;
          if (l < k && hf[l] < mf) { m = l; mf = hf[l]; }
          if (r < k && hf[r] < mf) m = r;
          if (m === j) break;
          hf[j] = hf[m]; hi[j] = hi[m]; j = m;
        }
        hf[j] = lf; hi[j] = li;
      }
      return top;
    }
    var best = Infinity, bestWeg = null;
    // Anfang und Ziel auf derselben Kante: direkt
    As.forEach(function (A) { Bs.forEach(function (B) {
      if (A.e !== B.e) return;
      var m = Math.abs(A.ab - B.ab) * A.e.f + G * (A.d + B.d);
      if (m < best) { best = m; bestWeg = { a: A, b: B, kurz: true }; }
    }); });
    As.forEach(function (A, ai) {
      [[A.e.a, A.ab], [A.e.b, A.e.m - A.ab]].forEach(function (z) {
        var d = z[1] * A.e.f + G * A.d;
        if (d < dist[z[0]]) { dist[z[0]] = d; quelle[z[0]] = ai; rein(d + h(z[0]), z[0]); }
      });
    });
    var ziele = {};
    Bs.forEach(function (B, bi) {
      [[B.e.a, B.ab], [B.e.b, B.e.m - B.ab]].forEach(function (z) { (ziele[z[0]] || (ziele[z[0]] = [])).push([z[1] * B.e.f + G * B.d, bi]); });
    });
    var schritte = 0;
    while (hf.length) {
      if (hf[0] >= best) break;
      var c = raus();
      if (zu[c]) continue;
      zu[c] = 1;
      if ((++schritte & 1023) === 0 && jetzt() - anfang > frist) return { frist: true };
      var zl = ziele[c];
      if (zl) for (var q = 0; q < zl.length; q++) if (dist[c] + zl[q][0] < best) { best = dist[c] + zl[q][0]; bestWeg = { knoten: c, b: Bs[zl[q][1]] }; }
      var l = N.nachbarn[c];
      for (var r = 0; r < l.length; r++) {
        var e = l[r], m = e.a === c ? e.b : e.a, d = dist[c] + e.m * e.f;   // Gewicht f ≥ 1: die Schätzung (Luftlinie) bleibt zulässig
        if (d < dist[m]) { dist[m] = d; von[m] = e.nr; quelle[m] = quelle[c]; rein(d + h(m), m); }
      }
    }
    if (!bestWeg) return null;
    if (bestWeg.kurz) return { weg: kantenStueck(bestWeg.a.e, bestWeg.a.ab, bestWeg.b.ab), m: Math.abs(bestWeg.a.ab - bestWeg.b.ab), A: bestWeg.a, B: bestWeg.b, kanten: [bestWeg.a.e.nr] };
    // vom Ziel-Knoten zurück bis zum Anfang
    var kette = [], k = bestWeg.knoten, B = bestWeg.b;
    while (von[k] >= 0) { var ek = N.kanten[von[k]]; kette.push(ek); k = ek.a === k ? ek.b : ek.a; }
    var A = As[quelle[k]], weg = kantenStueck(A.e, A.ab, k === A.e.a ? 0 : A.e.m);
    for (var x = kette.length - 1; x >= 0; x--) {
      var kk = kette[x], rueck = kk.b === k;
      weg = weg.concat(kantenStueck(kk, rueck ? kk.m : 0, rueck ? 0 : kk.m).slice(1)); k = rueck ? kk.a : kk.b;
    }
    weg = weg.concat(kantenStueck(B.e, k === B.e.a ? 0 : B.e.m, B.ab).slice(1));
    var echt = 0;   // m: echte Länge im Netz (Meter), nicht das Gewicht
    for (var q2 = 2; q2 < 2 * weg.length; q2 += 2) echt += meter(weg[q2 / 2 - 1][0], weg[q2 / 2 - 1][1], weg[q2 / 2][0], weg[q2 / 2][1]);
    return { weg: weg, m: echt, A: A, B: B, kanten: [A.e.nr, B.e.nr].concat(kette.map(function (e) { return e.nr; })) };   // kanten: für das Bauwerkzeug
  }
  // → Weg, null (gerade Linie) oder undefined (Frist abgelaufen: nichts merken, beim nächsten Zeichnen weiter)
  function landweg(art, a, b, welt, o) {
    var roh = landNetzVon(art, o, welt);
    if (!roh) return null;
    var luft = meter(a.lon, a.lat, b.lon, b.lat);
    if (luft < LAND_KURZ_M) return null;
    var frist = o && o.landFrist != null ? o.landFrist : Infinity, start = jetzt();   // ohne Frist (Tests, Bericht): bis zum Ende
    var N = netzBereitBis(roh, frist === Infinity ? Infinity : start + frist);
    if (!N) { if (o) o.netzOffen = true; return undefined; }   // Netz noch nicht fertig vorbereitet: beim nächsten Zeichnen weiter
    var As = anschluesse(N, a, LAND_ANSCHLUSS_M), Bs = As.length ? anschluesse(N, b, LAND_ANSCHLUSS_M) : [];
    if (!As.length || !Bs.length) return null;
    var w = landSuchen(N, As, Bs, b.lon, b.lat, Math.max(LAND_FRIST_MIN, frist - (jetzt() - start)));
    if (w && w.frist) return undefined;   // zu lange: beim nächsten Zeichnen noch einmal (karte.js gibt dann wieder Zeit)
    if (!w || w.A.d + w.m + w.B.d > luft * LAND_UMWEG + 20000) return null;
    var weg = [[a.lon, a.lat]].concat(w.weg, [[b.lon, b.lat]]).map(function (q) { return [Math.round(q[0] * 1e5) / 1e5, Math.round(q[1] * 1e5) / 1e5]; });
    weg[0] = [a.lon, a.lat]; weg[weg.length - 1] = [b.lon, b.lat];
    weg.teile = [{ art: art, von: 0, bis: weg.length - 1 }];
    return weg.length > 2 ? weg : null;
  }
  // Kanten des Straßen- und Bahnnetzes sind kürzer ([a, b, "Punkte"], Karte #197): Kasten [_, _, _, _, w, s, o, n] (in 1/genau
  // Grad) und Punkte (Grad) der Kante i, beim ersten Mal ausgerechnet und gemerkt
  var kastenCache = typeof WeakMap === "function" ? new WeakMap() : null;
  function kantePunkte(roh, i) {
    var c = kastenCache && kastenCache.get(roh);
    if (!c) { c = { p: [], k: [] }; if (kastenCache) kastenCache.set(roh, c); }
    if (c.p[i]) return c.p[i];
    var g = roh.genau || 100000, kn = roh.knoten, k = roh.kanten[i], a = k[0], b = k[1], innen = entschluesselnAb(k[2] || "", kn[2 * a], kn[2 * a + 1]);
    var p = [kn[2 * a] / g, kn[2 * a + 1] / g];
    for (var j = 0; j < innen.length; j += 2) p.push(innen[j] / g, innen[j + 1] / g);
    p.push(kn[2 * b] / g, kn[2 * b + 1] / g);
    c.p[i] = p;
    return p;
  }
  function kanteKasten(roh, i) {
    var c = kastenCache && kastenCache.get(roh);
    if (c && c.k[i]) return c.k[i];
    var p = kantePunkte(roh, i), g = roh.genau || 100000, w = Infinity, s = Infinity, o = -Infinity, n = -Infinity;
    for (var j = 0; j < p.length; j += 2) { w = Math.min(w, p[j]); o = Math.max(o, p[j]); s = Math.min(s, p[j + 1]); n = Math.max(n, p[j + 1]); }
    var q = [0, 0, 0, 0, Math.floor(w * g), Math.floor(s * g), Math.ceil(o * g), Math.ceil(n * g)];
    c = kastenCache && kastenCache.get(roh);
    if (c) c.k[i] = q;
    return q;
  }
  // Linien eines Netzes im Kasten (Grad) zum Zeichnen, ohne das ganze Netz für die Suche aufzubereiten: entschlüsselt wird
  // nur, was im Kasten liegt (und gemerkt) → [[lon, lat, lon, lat, …], …]
  function netzLinienLeicht(roh, box) {
    if (!roh || !roh.kanten) return [];
    var g = roh.genau || 100000, x0 = box.west * g, x1 = box.ost * g, y0 = box.sued * g, y1 = box.nord * g, aus = [];
    for (var i = 0; i < roh.kanten.length; i++) {
      var k = roh.kanten[i], q = k.length >= 8 ? k : kanteKasten(roh, i);
      if (q[6] < x0 || q[4] > x1 || q[7] < y0 || q[5] > y1) continue;
      aus.push(kantePunkte(roh, i));
    }
    return aus;
  }

  // ---------- Wegarten und gemerkte Ergebnisse ----------
  // Je Linienart die Suche: (a, b, welt, punkte, fein) → [[lon, lat], …] oder null (dann gerade Linie)
  // wasser: Schiff und Fähre (Seeweg, ab Flusshäfen auf dem Fluss bis zum Meer); fluss: Flusskreuzfahrt (immer im Fluss, wo möglich);
  // strasse: Auto, Bus, Wohnmobil, Motorrad; schiene: Bahn (Landweg, Karte #197)
  var WEGARTEN = {
    wasser: function (a, b, welt, punkte, fein, o) { return wasserweg(a, b, welt, punkte, fein, false, o); },
    fluss: function (a, b, welt, punkte, fein, o) { return wasserweg(a, b, welt, punkte, fein, true, o); },
    strasse: function (a, b, welt, punkte, fein, o) { return landweg("strasse", a, b, welt, o); },
    schiene: function (a, b, welt, punkte, fein, o) { return landweg("schiene", a, b, welt, o); }
  };
  var merkerWelt = null, merker = {};
  function schluessel(art, a, b) { return art + ":" + [a.lon, a.lat, b.lon, b.lat].map(function (v) { return (+v).toFixed(4); }).join(","); }

  // Weg von a nach b ({ lon, lat }) für die Linienart art → [[lon, lat], …] mit a am Anfang und b am Ende.
  // Ohne Weg oder bei freier Sicht: [a, b] (gerade Linie). o = { welt, punkte (Eintrag → Punkte, wie in karte.js),
  // fein (genaue Küsten, siehe rasterBauen), nurGemerkt (true: nichts rechnen; noch nicht Gerechnetes → null) }
  function wegFuer(art, a, b, o) {
    o = o || {};
    var welt = o.welt || wurzel.IMAGICRUISE_WELT, gerade = [[a.lon, a.lat], [b.lon, b.lat]], suche = WEGARTEN[art];
    if (!suche || !welt || !isFinite(a.lon) || !isFinite(a.lat) || !isFinite(b.lon) || !isFinite(b.lat)) return gerade;
    if (merkerWelt !== welt) { merkerWelt = welt; merker = {}; }
    var fb = o.fein && o.fein.box, key = schluessel(art, a, b) + (fb ? "|" + [fb.west, fb.sued, fb.ost, fb.nord].join(",") : "");
    if (merker[key]) return merker[key];
    if (o.nurGemerkt) return null;
    var ergebnis = gerade;
    // Landweg (Karte #197) mit Frist o.landFrist (von karte.js: was vom Zeichnen übrig ist): Reicht sie nicht, kommt undefined,
    // nichts wird gemerkt, und der nächste Versuch bekommt doppelt so viel Zeit (nach LAND_VERSUCHE ohne Grenze)
    var land = art === "strasse" || art === "schiene", v = versuche[key] || 0, oo = o;
    if (land && o.landFrist != null && o.landFrist !== Infinity) {
      oo = {}; for (var x in o) oo[x] = o[x];
      oo.landFrist = v >= LAND_VERSUCHE ? Infinity : Math.max(o.landFrist, v ? LAND_FRIST_MIN * Math.pow(2, v) : 0);
    }
    try {
      var r = suche(a, b, welt, o.punkte || eigenePunkte, o.fein || null, oo);
      if (land && r === undefined) { if (!oo.netzOffen) versuche[key] = v + 1; return null; }   // mehr Zeit nur, wenn die Suche selbst nicht fertig wurde
      ergebnis = r || gerade;
    } catch (e) { ergebnis = gerade; }
    delete versuche[key];
    merker[key] = ergebnis;
    return ergebnis;
  }
  var versuche = {}, LAND_VERSUCHE = 6;
  // Ganze Strecke über die Zwischenpunkte ([[lon, lat], …], von Hand gesetzt, Karte #189 Etappe 3); zwischen den Punkten
  // wieder die Suche der Wegart. nurGemerkt: null, sobald ein Teil noch nicht gerechnet ist.
  function strecke(art, a, b, zwischen, o) {
    var punkte = [a].concat(zwischenpunkte(zwischen).map(function (p) { return { lon: p[0], lat: p[1] }; }), [b]), aus = [];
    for (var i = 1; i < punkte.length; i++) {
      var t = wegFuer(art, punkte[i - 1], punkte[i], o);
      if (!t) return null;
      aus = aus.concat(i > 1 ? t.slice(1) : t);
    }
    return aus;
  }
  function zwischenpunkte(z) {
    return (Array.isArray(z) ? z : []).filter(function (p) { return Array.isArray(p) && isFinite(p[0]) && isFinite(p[1]) && p[0] !== null && p[1] !== null; })
      .map(function (p) { return [+p[0], +p[1]]; });
  }

  var api = { WEGARTEN: WEGARTEN, DURCHFAHRTEN: DURCHFAHRTEN, ZELLEN: ZELLEN, FEINSTE_ZELLE: FEINSTE_ZELLE, ANSCHLUSS_M: ANSCHLUSS_M, wegFuer: wegFuer, strecke: strecke,
    netzVon: netzVon, netzAusschnitt: netzAusschnitt, netzLinien: netzLinien, abstandZumNetz: abstandZumNetz,
    landNetzVon: landNetzVon, netzLinienLeicht: netzLinienLeicht, LANDNETZE: LANDNETZE, LAND_ANSCHLUSS_M: LAND_ANSCHLUSS_M,
    weg: function (a, b, o) { return wegFuer("wasser", a, b, o); },
    hatWeg: function (art) { return !!WEGARTEN[art]; },
    vergessen: function () { merker = {}; merkerWelt = null; versuche = {}; },
    _intern: {   // nur für Tests
      rasterBauen: rasterBauen, wasserBei: wasserBei, gewaesser: gewaesser, suchen: suchen, frei: frei,
      netzBereit: netzBereit, amNetz: amNetz, hafenAmFluss: hafenAmFluss, imMeerFein: imMeerFein, seewegRechnen: seewegRechnen, landweg: landweg, landSuchen: landSuchen, anschluesse: anschluesse } };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  wurzel.ImagicruiseSeeweg = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
