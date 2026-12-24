// Baustein „bildbearbeitung“ – Rechenkern der Bildbearbeitung: Foto drehen, spiegeln, zuschneiden, automatisch
// verbessern, Helligkeit, Kontrast, Farbe und Filter. Die Bedienung (Fenster, Knöpfe, Regler) steht seit 1.2.0 in bild-fenster.js; eine App darf auch eine eigene bauen.
//
// Grundsatz: Das Original bleibt erhalten. Die Bearbeitung ist nur eine Einstellung
//   { rot: 0/90/180/270, flip, crop: [x, y, b, h] als Anteile des gedrehten Bilds, auto, bri, con, sat (−100…100), fil,
//     str (Begradigen, −15…15 Grad in halben Graden), wrm (Wärme, −100…100), vig (Vignette, 0…100) }   – die letzten drei seit 1.1.0
// und daraus wird bei Bedarf ein neues Bild gerechnet. Ältere Einstellungen ohne str, wrm, vig gelten unverändert.
//
// Zusammengeführt am 17.11.2026 aus Imagiclique (app/edit.js) und Imagicruise (studio/bildbearbeitung.js).
// Seit 1.4.0 (Karte #166): Gesichter verpixeln (verpixeln, verpixelnBlob; Rechenteile verpixelnBereiche, verpixelnDaten auch unter Node).
// Seit 1.5.0: Vorgabe ist eine starke Unschärfe „wie Milchglas“ mit weichem Rand (art "weich"); art "bloecke" = altes Verhalten.
// Im Browser: window.ImagicosmosBildBearbeitung. Unter Node (Tests): require(), dort gehen nur die Rechenteile ohne Bild.
(function (wurzel) {
  "use strict";
  var VERSION = "1.6.0";

  // [Kennung, Name, Filter des Zeichenkontexts]
  var FILTER = [
    ["none", "Original", ""],
    ["vivid", "Kräftig", "saturate(1.35) contrast(1.08)"],
    ["soft", "Weich", "contrast(.9) brightness(1.06) saturate(.88)"],
    ["warm", "Warm", "sepia(.28) saturate(1.15)"],
    ["bw", "Schwarz-Weiß", "grayscale(1) contrast(1.06)"],
    ["sepia", "Sepia", "sepia(.8) saturate(.9)"]
  ];
  var MIN_RAHMEN = 0.12;          // kleinster Ausschnitt beim Ziehen (Anteil)

  function grenze(v, a, b) { return Math.min(b, Math.max(a, v)); }
  function standard() { return { rot: 0, flip: false, crop: [0, 0, 1, 1], auto: false, bri: 0, con: 0, sat: 0, fil: "none", str: 0, wrm: 0, vig: 0 }; }

  // ---------- Einstellung ----------
  // prüft eine (gespeicherte) Einstellung und liefert eine saubere Kopie; null, wenn keine da ist
  function sauber(e) {
    if (!e || typeof e !== "object") return null;
    var zahl = function (v, a, b) { return grenze(Math.round(+v || 0), a, b); };
    var c = Array.isArray(e.crop) && e.crop.length === 4 ? e.crop.map(function (v) { return grenze(+v || 0, 0, 1); }) : [0, 0, 1, 1];
    if (c[2] < .02 || c[3] < .02 || c[0] + c[2] > 1.0001 || c[1] + c[3] > 1.0001) c = [0, 0, 1, 1];
    return {
      rot: [0, 90, 180, 270].indexOf(+e.rot) >= 0 ? +e.rot : 0, flip: !!e.flip, crop: c, auto: !!e.auto,
      bri: zahl(e.bri, -100, 100), con: zahl(e.con, -100, 100), sat: zahl(e.sat, -100, 100),
      fil: FILTER.some(function (f) { return f[0] === e.fil; }) ? e.fil : "none",
      str: grenze(Math.round((+e.str || 0) * 2) / 2, -15, 15), wrm: zahl(e.wrm, -100, 100), vig: zahl(e.vig, 0, 100)
    };
  }
  // true, wenn die Einstellung nichts verändert (dann gilt das Original)
  function istStandard(e) {
    return !e || (!e.rot && !e.flip && !e.auto && !e.bri && !e.con && !e.sat && (!e.fil || e.fil === "none") && !e.str && !e.wrm && !e.vig &&
      e.crop[0] < .001 && e.crop[1] < .001 && e.crop[2] > .999 && e.crop[3] > .999);
  }
  // Breite und Höhe nach dem Drehen
  function gedreht(breite, hoehe, rot) { return rot % 180 !== 0 ? { breite: hoehe, hoehe: breite } : { breite: breite, hoehe: hoehe }; }

  // Begradigen um grad Grad: so stark vergrößern, dass das gedrehte Bild die Fläche breite × hoehe ganz füllt (keine leeren Ecken)
  function begradigenMass(breite, hoehe, grad) {
    var a = Math.abs(grad || 0) * Math.PI / 180, q = Math.max(breite / hoehe, hoehe / breite);
    return Math.cos(a) + q * Math.sin(a);
  }
  // Farben und Filter (auto, bri, con, sat, fil, wrm, vig) von einer Einstellung auf eine andere übertragen; Drehen,
  // Spiegeln, Zuschnitt und Begradigen des Ziels bleiben (die gehören zum einzelnen Foto). Liefert eine neue Einstellung.
  function uebertragen(von, auf) {
    var v = sauber(von) || standard(), n = sauber(auf) || standard();
    ["auto", "bri", "con", "sat", "fil", "wrm", "vig"].forEach(function (k) { n[k] = v[k]; });
    return n;
  }
  // Drehen nimmt den Ausschnitt mit; q = Vierteldrehungen im Uhrzeigersinn (3 = links). Liefert eine neue Einstellung.
  function drehen(e, q) {
    var n = sauber(e) || standard(), c = n.crop.slice(), i;
    q = ((Math.round(q) % 4) + 4) % 4;
    for (i = 0; i < q; i++) c = [1 - (c[1] + c[3]), c[0], c[3], c[2]];
    n.crop = c; n.rot = (n.rot + 90 * q) % 360;
    return n;
  }
  // waagerecht spiegeln, so wie das Bild gerade zu sehen ist (der Ausschnitt wandert mit)
  function spiegeln(e) {
    var n = sauber(e) || standard(), c = n.crop;
    n.crop = [1 - (c[0] + c[2]), c[1], c[2], c[3]]; n.rot = (360 - n.rot) % 360; n.flip = !n.flip; n.str = -n.str || 0;   // gespiegelt kippt das Begradigen andersherum
    return n;
  }
  // größter mittiger Ausschnitt mit dem Seitenverhältnis r (Breite : Höhe) im gedrehten Bild rw × rh
  function formatAusschnitt(r, rw, rh) {
    var k = r * rh / rw, w = 1, h = w / k;
    if (h > 1) { h = 1; w = k; }
    return [(1 - w) / 2, (1 - h) / 2, w, h];
  }
  // Rahmen ziehen: griff "move" (verschieben) oder eine Ecke "nw", "ne", "sw", "se"; dx, dy als Anteil der
  // angezeigten Breite/Höhe; r = festes Seitenverhältnis (0 = frei) im gedrehten Bild rw × rh. Liefert den neuen Ausschnitt.
  function ziehen(crop, griff, dx, dy, r, rw, rh, min) {
    min = min || MIN_RAHMEN;
    var x = crop[0], y = crop[1], w = crop[2], h = crop[3];
    if (griff === "move") return [grenze(x + dx, 0, 1 - w), grenze(y + dy, 0, 1 - h), w, h];
    var west = griff.indexOf("w") >= 0, nord = griff.indexOf("n") >= 0, x1 = x, y1 = y, x2 = x + w, y2 = y + h;
    if (west) x1 = grenze(x1 + dx, 0, x2 - min); else x2 = grenze(x2 + dx, x1 + min, 1);
    if (nord) y1 = grenze(y1 + dy, 0, y2 - min); else y2 = grenze(y2 + dy, y1 + min, 1);
    if (r) {                                       // festes Seitenverhältnis: die Breite führt, die Höhe folgt
      var k = r * rh / rw, maxH = nord ? y2 : 1 - y1, nw = x2 - x1, nh = nw / k;
      if (nh > maxH) { nh = maxH; nw = nh * k; }
      if (west) x1 = x2 - nw; else x2 = x1 + nw;
      if (nord) y1 = y2 - nh; else y2 = y1 + nh;
    }
    return [x1, y1, x2 - x1, y2 - y1];
  }

  // ---------- Farben ----------
  var kannFilterWert = null;
  // kann der Browser Farbfilter beim Zeichnen? (sonst Regler und Filter ausblenden)
  function kannFilter() {
    if (kannFilterWert === null) {
      try { kannFilterWert = !!wurzel.document && typeof wurzel.document.createElement("canvas").getContext("2d").filter === "string"; }
      catch (e) { kannFilterWert = false; }
    }
    return kannFilterWert;
  }
  // Text für ctx.filter aus Helligkeit, Kontrast, Farbe und Filter; mitFilter = false liefert ihn auch ohne Browser (Tests)
  function filterText(e, mitFilter) {
    if (mitFilter === undefined ? !kannFilter() : !mitFilter) return "";
    var f = [];
    if (e.bri) f.push("brightness(" + (1 + e.bri / 200).toFixed(3) + ")");
    if (e.con) f.push("contrast(" + (1 + e.con / 200).toFixed(3) + ")");
    if (e.sat) f.push("saturate(" + (1 + e.sat / 100).toFixed(3) + ")");
    var p = (FILTER.filter(function (x) { return x[0] === e.fil; })[0] || [])[2];
    if (p) f.push(p);
    return f.join(" ");
  }
  // „Automatisch verbessern“, Rechenteil: aus den Bildpunkten (RGBA) eine Tonwertkurve (256 Werte) oder null, wenn das
  // Bild schon gut ist. Tonwerte spreizen (dunkelste und hellste 0,5 % abschneiden) und die Mitte Richtung mittlere
  // Helligkeit ziehen – vorsichtig begrenzt, damit Abend- und Schneebilder ihren Charakter behalten.
  function tonwertKurve(d) {
    var hist = new Uint32Array(256), n = d.length / 4, sum = 0, i, l;
    if (!n) return null;
    for (i = 0; i < d.length; i += 4) { l = (d[i] * 54 + d[i + 1] * 183 + d[i + 2] * 19) >> 8; hist[l]++; sum += l; }
    var lo = 0, hi = 255, acc = 0;
    for (; lo < 255; lo++) { acc += hist[lo]; if (acc > n * .005) break; }
    for (acc = 0; hi > 0; hi--) { acc += hist[hi]; if (acc > n * .005) break; }
    lo = Math.min(lo, 60); hi = Math.max(hi, 195);
    var mitte = grenze((sum / n - lo) / (hi - lo), .05, .95), gamma = grenze(Math.log(.47) / Math.log(mitte), .78, 1.3);
    if (lo < 3 && hi > 252 && Math.abs(gamma - 1) < .03) return null;
    var lut = new Uint8ClampedArray(256);
    for (var v = 0; v < 256; v++) lut[v] = Math.round(255 * Math.pow(grenze((v - lo) / (hi - lo), 0, 1), gamma));
    return lut;
  }

  // ---------- Bilder (nur im Browser) ----------
  function leinwand(b, h) { var c = wurzel.document.createElement("canvas"); c.width = b; c.height = h; return c; }
  // wendet „Automatisch verbessern“ auf eine Zeichenfläche an (gemessen an einer kleinen Fassung)
  function verbessern(c) {
    var k = Math.min(1, 160 / Math.max(c.width, c.height));
    var s = leinwand(Math.max(1, Math.round(c.width * k)), Math.max(1, Math.round(c.height * k)));
    var sx = s.getContext("2d"); sx.drawImage(c, 0, 0, s.width, s.height);
    var lut = tonwertKurve(sx.getImageData(0, 0, s.width, s.height).data);
    if (!lut) return;
    var x = c.getContext("2d"), im = x.getImageData(0, 0, c.width, c.height), q = im.data;
    for (var i = 0; i < q.length; i += 4) { q[i] = lut[q[i]]; q[i + 1] = lut[q[i + 1]]; q[i + 2] = lut[q[i + 2]]; }
    x.putImageData(im, 0, 0);
  }
  // Wärme (Rot/Gelb mehr, Blau weniger bzw. umgekehrt) und Vignette (Ränder dunkler) direkt auf die Bildpunkte
  function farbtoene(c, e) {
    var w = (e.wrm || 0) / 100, v = (e.vig || 0) / 100;
    if (!w && !v) return;
    var x = c.getContext("2d"), im = x.getImageData(0, 0, c.width, c.height), q = im.data, B = c.width, H = c.height;
    var kr = 1 + 0.14 * w, kg = 1 + 0.03 * w, kb = 1 - 0.14 * w, i, px, py, k;
    var stufen = 512, abfall = new Float32Array(stufen + 1);       // Abdunkeln nach Abstand zur Mitte (0 Mitte … 1 Ecke)
    for (k = 0; k <= stufen; k++) abfall[k] = 1 - v * 0.62 * Math.pow(Math.max(0, (k / stufen - 0.18) / 0.82), 1.6);
    var mx = B / 2, my = H / 2;
    for (py = 0, i = 0; py < H; py++) {
      var dy = (py - my) / my, dy2 = dy * dy;
      for (px = 0; px < B; px++, i += 4) {
        var f = 1;
        if (v) { var dx = (px - mx) / mx; f = abfall[Math.min(stufen, Math.round((dx * dx + dy2) / 2 * stufen))]; }
        q[i] = q[i] * kr * f; q[i + 1] = q[i + 1] * kg * f; q[i + 2] = q[i + 2] * kb * f;
      }
    }
    x.putImageData(im, 0, 0);
  }
  // rechnet aus dem Original (Zeichenfläche oder Bild) das bearbeitete Bild; max begrenzt die längere Seite (0 = volle Größe)
  function backen(src, einstellung, max) {
    var e = sauber(einstellung) || standard();
    var g = gedreht(src.width, src.height, e.rot), rw = g.breite, rh = g.hoehe;
    var cx = e.crop[0], cy = e.crop[1], sw = Math.max(8, e.crop[2] * rw), sh = Math.max(8, e.crop[3] * rh);
    var k = max ? Math.min(1, max / Math.max(sw, sh)) : 1, f = filterText(e);
    var aus = leinwand(Math.max(1, Math.round(sw * k)), Math.max(1, Math.round(sh * k)));
    var x = aus.getContext("2d"); x.imageSmoothingQuality = "high";
    if (f && !e.auto) x.filter = f;
    x.save(); x.scale(k, k); x.translate(-cx * rw + rw / 2, -cy * rh + rh / 2);
    if (e.str) { var m = begradigenMass(rw, rh, e.str); x.rotate(e.str * Math.PI / 180); x.scale(m, m); }   // Begradigen um die Mitte
    x.rotate(e.rot * Math.PI / 180); if (e.flip) x.scale(-1, 1);
    x.drawImage(src, -src.width / 2, -src.height / 2); x.restore();
    if (!e.auto) { farbtoene(aus, e); return aus; }
    verbessern(aus);                               // erst die Tonwerte, dann die Farben
    if (!f) { farbtoene(aus, e); return aus; }
    var o2 = leinwand(aus.width, aus.height), x2 = o2.getContext("2d"); x2.filter = f; x2.drawImage(aus, 0, 0);
    farbtoene(o2, e);
    return o2;
  }
  // verkleinerte Fassung (z. B. für die Vorschau beim Bearbeiten); lange Seite höchstens max
  function verkleinern(src, max) {
    var k = Math.min(1, max / Math.max(src.width, src.height));
    var c = leinwand(Math.max(1, Math.round(src.width * k)), Math.max(1, Math.round(src.height * k)));
    var x = c.getContext("2d"); x.imageSmoothingQuality = "high"; x.drawImage(src, 0, 0, c.width, c.height);
    return c;
  }
  // Datei/Blob → Zeichenfläche in voller Größe
  function laden(blob) {
    return createImageBitmap(blob).then(function (bmp) {
      var c = leinwand(bmp.width, bmp.height);
      c.getContext("2d").drawImage(bmp, 0, 0); if (bmp.close) bmp.close();
      return c;
    });
  }
  // Zeichenfläche → JPEG-Blob
  // Leinwand → Promise<Blob (JPEG)>. Ab 1.2.2 (Karte #123) bis SCHNELL_BIS Pixel lange Seite über toDataURL: toBlob wartet in der
  // Android-WebView jedes Mal rund 4 s auf eine Leerlaufzeit der Seite, toDataURL braucht für 1280 Pixel 0,1 s, für 4000 × 3000 unter 1 s.
  // Größere Leinwände (die Seite stünde sonst zu lange) und Leinwände ohne toDataURL (OffscreenCanvas) wie bisher über toBlob.
  var SCHNELL_BIS = 4096;
  function alsJpeg(c, qualitaet) {
    var q = qualitaet || 0.85;
    if (c && c.toDataURL && Math.max(c.width, c.height) <= SCHNELL_BIS) {
      try { var b = blobAusDaten(c.toDataURL("image/jpeg", q)); if (b) return Promise.resolve(b); } catch (e) { /* dann der alte Weg */ }
    }
    return new Promise(function (ok, nein) {
      c.toBlob(function (b) { b ? ok(b) : nein(new Error("Das Bild konnte nicht gespeichert werden.")); }, "image/jpeg", q);
    });
  }
  // "data:image/jpeg;base64,…" → Blob; null, wenn der Browser kein JPEG geliefert hat (z. B. "data:," bei leerer Leinwand)
  function blobAusDaten(url) {
    var m = /^data:image\/jpeg;base64,(.+)$/.exec(url || "");
    if (!m) return null;
    var bin = atob(m[1]), n = bin.length, bytes = new Uint8Array(n);
    for (var i = 0; i < n; i++) bytes[i] = bin.charCodeAt(i);
    return new Blob([bytes], { type: "image/jpeg" });
  }
  // Blob + Einstellung → { blob (JPEG), breite, hoehe }; o = { maxSeite (0 = volle Größe), qualitaet (0,85) }
  function anwenden(blob, einstellung, o) {
    o = o || {};
    return laden(blob).then(function (src) {
      var c = backen(src, einstellung, o.maxSeite || 0);
      return alsJpeg(c, o.qualitaet).then(function (b) { return { blob: b, breite: c.width, hoehe: c.height }; });
    });
  }

  // ---------- Gesichter unkenntlich machen (verpixeln seit 1.4.0, weich seit 1.5.0, Karte #166) ----------
  // Gesichter im Format der Erkennung (Imagicoll und Baustein personenerkennung): [{ x, y, b, h, sicher, kopf? }], Anteile 0…1
  // des Bilds, links oben 0,0. Die Namen heißen aus alter Zeit „verpixeln“; seit 1.5.0 ist die Vorgabe art "weich":
  //   art "weich" (Vorgabe): starke Unschärfe „wie Milchglas“. Um das Gesicht liegt eine Ellipse (der Kern), die das Rechteck
  //     plus rand/2 je Seite ganz enthält (auch die Ecken) und auf den Achsen um mehr als rand übersteht. Im Kern ist alles
  //     unscharf; danach läuft die Unschärfe über einen Saum von `auslauf` (Anteil der Ellipse) weich aus, ohne harte Kante.
  //     Gerechnet wird erst ein Mitteln in Zellen (radius/4 Pixel), dann dreimal eine Box-Unschärfe mit radius = staerke ×
  //     längere Gesichtsseite (mindestens minRadius Pixel), getrennt waagerecht und senkrecht mit gleitender Summe. Das entspricht
  //     etwa einer Gauß-Unschärfe; durch das Mitteln vorher ist das Gesicht auch mit Rechentricks nicht zurückzuholen.
  //   art "bloecke": das alte Verhalten aus 1.4.0, grobe Farbblöcke über Rechteck plus rand.
  // Außerhalb des Bereichs (Kern plus Saum) ändert sich kein Pixel. Alles in reinem JavaScript auf den Bilddaten (geht auch
  // unter Node und ohne ctx.filter, das Android-WebView und Safari nicht sicher können).
  // Seit 1.6.0 (Karte #178) enger am Gesicht: Kern 1,4-mal, mit Saum 1,8-mal so groß wie das Rechteck (vorher 1,8 und 2,4).
  // rand gilt für "weich", randBloecke für "bloecke" (dort unverändert 0,25); eine Angabe rand der App gilt für beide.
  var VERPIXELN = { art: "weich", rand: 0, randBloecke: 0.25, staerke: 0.4, minRadius: 4, auslauf: 0.3, bloecke: 6, minBlock: 4 };
  function verpixelnBereiche(gesichter, breite, hoehe, o) {
    o = o || {};
    var art = o.art === "bloecke" ? "bloecke" : VERPIXELN.art;
    var rand = o.rand != null && isFinite(+o.rand) ? grenze(+o.rand, 0, 2) : art === "bloecke" ? VERPIXELN.randBloecke : VERPIXELN.rand;
    var bloecke = grenze(Math.round(+o.bloecke || VERPIXELN.bloecke), 3, 10);
    var minBlock = grenze(Math.round(+o.minBlock || VERPIXELN.minBlock), 1, 64);
    var staerke = o.staerke != null && isFinite(+o.staerke) ? grenze(+o.staerke, 0.2, 1) : VERPIXELN.staerke;
    var minRadius = grenze(Math.round(+o.minRadius || VERPIXELN.minRadius), 2, 64);
    var auslauf = o.auslauf != null && isFinite(+o.auslauf) ? grenze(+o.auslauf, 0, 1) : VERPIXELN.auslauf;
    var aus = [];
    (Array.isArray(gesichter) ? gesichter : []).forEach(function (g) {
      if (!g || ![g.x, g.y, g.b, g.h].every(function (v) { return typeof v === "number" && isFinite(v); }) || g.b <= 0 || g.h <= 0) return;
      var pb = g.b * breite, ph = g.h * hoehe, px = g.x * breite, py = g.y * hoehe;
      if (art === "bloecke") {
        var x0 = grenze(Math.floor(px - rand * pb), 0, breite), y0 = grenze(Math.floor(py - rand * ph), 0, hoehe);
        var x1 = grenze(Math.ceil(px + pb + rand * pb), 0, breite), y1 = grenze(Math.ceil(py + ph + rand * ph), 0, hoehe);
        if (x1 <= x0 || y1 <= y0) return;
        var block = Math.max(minBlock, Math.ceil(Math.max(x1 - x0, y1 - y0) / bloecke));
        aus.push({ x: x0, y: y0, b: x1 - x0, h: y1 - y0, block: block });
        return;
      }
      // Ellipse um das Rechteck plus rand/2: Halbachsen √2 × halbe Seite (so liegen auch die Ecken drin)
      var mx = px + pb / 2, my = py + ph / 2;
      var ax = Math.SQRT2 * (pb / 2 + rand / 2 * pb), ay = Math.SQRT2 * (ph / 2 + rand / 2 * ph);
      var ex = ax * (1 + auslauf), ey = ay * (1 + auslauf);
      var wx0 = grenze(Math.floor(mx - ex), 0, breite), wy0 = grenze(Math.floor(my - ey), 0, hoehe);
      var wx1 = grenze(Math.ceil(mx + ex), 0, breite), wy1 = grenze(Math.ceil(my + ey), 0, hoehe);
      if (wx1 <= wx0 || wy1 <= wy0) return;
      var radius = Math.max(minRadius, Math.round(staerke * Math.max(pb, ph)));
      aus.push({ x: wx0, y: wy0, b: wx1 - wx0, h: wy1 - wy0, art: "weich", mx: mx, my: my, ax: ax, ay: ay, auslauf: auslauf,
        radius: radius, block: Math.max(1, Math.round(radius / 4)) });
    });
    return aus;
  }
  // grobe Blöcke (art "bloecke") in einem Rechteck der Daten
  function bloeckeRechnen(daten, breite, hoehe, r) {
    var xe = Math.min(breite, r.x + r.b), ye = Math.min(hoehe, r.y + r.h), s = Math.max(1, r.block | 0);
    for (var by = Math.max(0, r.y); by < ye; by += s) for (var bx = Math.max(0, r.x); bx < xe; bx += s) {
      var bxe = Math.min(xe, bx + s), bye = Math.min(ye, by + s), summe = [0, 0, 0, 0], n = 0, x, y, i;
      for (y = by; y < bye; y++) for (x = bx; x < bxe; x++) { i = (y * breite + x) * 4; summe[0] += daten[i]; summe[1] += daten[i + 1]; summe[2] += daten[i + 2]; summe[3] += daten[i + 3]; n++; }
      if (!n) continue;
      var m = summe.map(function (v) { return Math.round(v / n); });
      for (y = by; y < bye; y++) for (x = bx; x < bxe; x++) { i = (y * breite + x) * 4; daten[i] = m[0]; daten[i + 1] = m[1]; daten[i + 2] = m[2]; daten[i + 3] = m[3]; }
    }
  }
  // Box-Unschärfe in einer Richtung mit gleitender Summe (Rand: nächster Pixel wird wiederholt). a → z, Float32Array mit 4 Kanälen.
  // schritt: Abstand zweier Nachbarn (4 waagerecht, 4 × b senkrecht); laenge, anzahl: Pixel je Lauf und Zahl der Läufe.
  function boxLauf(a, z, laenge, anzahl, schritt, sprung, r) {
    var n = 2 * r + 1;
    for (var l = 0; l < anzahl; l++) {
      var start = l * sprung;
      for (var k = 0; k < 4; k++) {
        var s = 0, j, e = start + k;
        for (j = -r; j <= r; j++) s += a[e + grenze(j, 0, laenge - 1) * schritt];
        for (j = 0; j < laenge; j++) {
          z[e + j * schritt] = s / n;
          s += a[e + Math.min(laenge - 1, j + r + 1) * schritt] - a[e + Math.max(0, j - r) * schritt];
        }
      }
    }
  }
  // weich (art "weich"): Rechteck r der Daten unscharf machen und mit der Maske (Kern 1, Saum weich auf 0) mischen.
  // Schnell auch bei großen Fotos: gemittelt und weichgezeichnet wird auf einem Raster aus Zellen (r.block Pixel, etwa ein
  // Viertel des Radius), danach werden die Zellen weich (bilinear) auf die Pixel verteilt.
  function weichRechnen(daten, breite, hoehe, r) {
    var x0 = Math.max(0, r.x), y0 = Math.max(0, r.y), b = Math.min(breite, r.x + r.b) - x0, h = Math.min(hoehe, r.y + r.h) - y0;
    if (b <= 0 || h <= 0) return;
    var s = Math.max(1, r.block | 0), gb = Math.ceil(b / s), gh = Math.ceil(h / s), x, y, i, j, k;
    // 1) in Zellen mitteln: nur der Mittelwert jeder Zelle bleibt, so ist nichts zurückzurechnen
    var a = new Float32Array(gb * gh * 4), z = new Float32Array(gb * gh * 4), n = new Float32Array(gb * gh);
    for (y = 0; y < h; y++) for (x = 0; x < b; x++) {
      i = ((y0 + y) * breite + x0 + x) * 4; j = ((y / s | 0) * gb + (x / s | 0));
      n[j]++; j *= 4; a[j] += daten[i]; a[j + 1] += daten[i + 1]; a[j + 2] += daten[i + 2]; a[j + 3] += daten[i + 3];
    }
    for (j = 0; j < gb * gh; j++) for (k = 0; k < 4; k++) a[j * 4 + k] /= n[j];
    // 2) dreimal waagerecht und senkrecht (≈ Gauß), Radius in Zellen
    var rad = Math.max(1, Math.round(r.radius / s));
    for (var lauf = 0; lauf < 3; lauf++) {
      boxLauf(a, z, gb, gh, 4, gb * 4, rad);
      boxLauf(z, a, gh, gb, gb * 4, 4, rad);
    }
    // 3) mischen: im Kern ganz unscharf, im Saum weich auslaufend (glatte Kurve), außerhalb unverändert
    var aus = r.auslauf > 0 ? r.auslauf : 0, wert = [0, 0, 0, 0];
    for (y = 0; y < h; y++) {
      var gy = grenze((y + 0.5) / s - 0.5, 0, gh - 1), gy0 = Math.floor(gy), gy1 = Math.min(gh - 1, gy0 + 1), fy = gy - gy0;
      for (x = 0; x < b; x++) {
        var dx = (x0 + x + 0.5 - r.mx) / r.ax, dy = (y0 + y + 0.5 - r.my) / r.ay, d = Math.sqrt(dx * dx + dy * dy), w;
        if (d <= 1) w = 1;
        else if (!aus || d >= 1 + aus) continue;
        else { var t = (d - 1) / aus; w = 1 - t * t * (3 - 2 * t); }
        var gx = grenze((x + 0.5) / s - 0.5, 0, gb - 1), gx0 = Math.floor(gx), gx1 = Math.min(gb - 1, gx0 + 1), fx = gx - gx0;
        var p00 = (gy0 * gb + gx0) * 4, p01 = (gy0 * gb + gx1) * 4, p10 = (gy1 * gb + gx0) * 4, p11 = (gy1 * gb + gx1) * 4;
        for (k = 0; k < 4; k++) wert[k] = (a[p00 + k] * (1 - fx) + a[p01 + k] * fx) * (1 - fy) + (a[p10 + k] * (1 - fx) + a[p11 + k] * fx) * fy;
        i = ((y0 + y) * breite + x0 + x) * 4;
        for (k = 0; k < 4; k++) daten[i + k] = Math.round(daten[i + k] * (1 - w) + wert[k] * w);
      }
    }
  }
  // macht RGBA-Daten (Uint8ClampedArray, breite × hoehe) an Ort und Stelle unkenntlich; bereiche aus verpixelnBereiche (Pixel).
  // Bereiche mit art "weich" werden unscharf, alle anderen (auch alte { x, y, b, h, block }) grob verpixelt.
  function verpixelnDaten(daten, breite, hoehe, bereiche) {
    (bereiche || []).forEach(function (r) {
      if (r && r.art === "weich") weichRechnen(daten, breite, hoehe, r); else if (r) bloeckeRechnen(daten, breite, hoehe, r);
    });
    return daten;
  }
  // derselbe Bereich, verschoben auf einen Ausschnitt ab (x, y)
  function verschoben(r) {
    var n = {}, k; for (k in r) n[k] = r[k];
    n.x = 0; n.y = 0; if (r.art === "weich") { n.mx = r.mx - r.x; n.my = r.my - r.y; }
    return n;
  }
  // Bild (Zeichenfläche, <img>, ImageBitmap) → neue Zeichenfläche mit unkenntlichen Gesichtern; das Original bleibt unverändert.
  // o = { art ("weich" | "bloecke"), rand, staerke, minRadius, auslauf, bloecke, minBlock, maxSeite (0 = volle Größe) }
  function verpixeln(quelle, gesichter, o) {
    o = o || {};
    var w = quelle.naturalWidth || quelle.videoWidth || quelle.width, h = quelle.naturalHeight || quelle.videoHeight || quelle.height;
    var k = o.maxSeite ? Math.min(1, o.maxSeite / Math.max(w, h)) : 1;
    var c = leinwand(Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k)));
    var x = c.getContext("2d"); x.imageSmoothingQuality = "high"; x.drawImage(quelle, 0, 0, c.width, c.height);
    verpixelnBereiche(gesichter, c.width, c.height, o).forEach(function (r) {
      var im = x.getImageData(r.x, r.y, r.b, r.h);
      verpixelnDaten(im.data, r.b, r.h, [verschoben(r)]);
      x.putImageData(im, r.x, r.y);
    });
    return c;
  }
  // Blob → { blob (JPEG), breite, hoehe } mit unkenntlichen Gesichtern; o wie verpixeln, dazu qualitaet (0,85)
  function verpixelnBlob(blob, gesichter, o) {
    o = o || {};
    return laden(blob).then(function (src) {
      var c = verpixeln(src, gesichter, o);
      return alsJpeg(c, o.qualitaet).then(function (b) { return { blob: b, breite: c.width, hoehe: c.height }; });
    });
  }

  var api = {
    VERSION: VERSION, FILTER: FILTER, MIN_RAHMEN: MIN_RAHMEN, SCHNELL_BIS: SCHNELL_BIS, blobAusDaten: blobAusDaten,
    standard: standard, sauber: sauber, istStandard: istStandard, gedreht: gedreht,
    drehen: drehen, spiegeln: spiegeln, formatAusschnitt: formatAusschnitt, ziehen: ziehen, begradigenMass: begradigenMass, uebertragen: uebertragen,
    kannFilter: kannFilter, filterText: filterText, tonwertKurve: tonwertKurve,
    verbessern: verbessern, farbtoene: farbtoene, backen: backen, verkleinern: verkleinern, laden: laden, alsJpeg: alsJpeg, anwenden: anwenden,
    VERPIXELN: VERPIXELN, verpixelnBereiche: verpixelnBereiche, verpixelnDaten: verpixelnDaten, verpixeln: verpixeln, verpixelnBlob: verpixelnBlob
  };
  if (typeof module === "object" && module.exports) module.exports = api;
  wurzel.ImagicosmosBildBearbeitung = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
