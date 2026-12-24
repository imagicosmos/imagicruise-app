// Imagicruise – ZIP-Dateien schreiben und lesen, ohne fremden Code (Browser und Node).
//
// Gebraucht für das Reisepaket (Abgleich PC ↔ Handy) und für den fertigen Reisebericht zum Herunterladen.
// Geschrieben wird ohne Verdichtung ("gespeichert"): Fotos sind als JPEG schon verdichtet.
// Gelesen werden gespeicherte und verdichtete Einträge (verdichtete über DecompressionStream des Browsers).
// Große Reisen (Karte #192): Fotos und Videos können als Blob im Paket liegen und werden einzeln gelesen, nie alle zugleich.
// Grenze: Dateien bis 4 GB (kein ZIP64); darüber bricht das Schreiben mit einer Meldung ab.
(function (wurzel) {
  "use strict";

  var TABELLE = (function () {
    var t = new Uint32Array(256);
    for (var n = 0; n < 256; n++) {
      var c = n;
      for (var k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      t[n] = c >>> 0;
    }
    return t;
  })();
  function crcWeiter(c, bytes) {
    for (var i = 0; i < bytes.length; i++) c = TABELLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
    return c;
  }
  function crc32(bytes) { return (crcWeiter(0xffffffff, bytes) ^ 0xffffffff) >>> 0; }

  // Eine Quelle hat eine Größe und gibt Stücke her: Uint8Array (schon im Speicher) oder Blob/Datei (wird stückweise gelesen)
  var STUECK = 8 * 1048576, MAX = 0xffffffff;
  function quelle(x) {
    if (x instanceof Uint8Array) return { groesse: x.length, teil: function (a, b) { return Promise.resolve(x.subarray(a, b)); } };
    return { groesse: x.size, teil: function (a, b) { return x.slice(a, b).arrayBuffer().then(function (r) { return new Uint8Array(r); }); } };
  }
  // Prüfsumme eines Bereichs, ohne ihn ganz in den Speicher zu holen → Promise<Zahl>
  function crcVon(q, von, bis) {
    var c = 0xffffffff;
    function weiter(a) {
      if (a >= bis) return (c ^ 0xffffffff) >>> 0;
      var b = Math.min(bis, a + STUECK);
      return q.teil(a, b).then(function (s) {
        if (s.length !== b - a) throw new Error("Die ZIP-Datei ist unvollständig.");
        c = crcWeiter(c, s); return weiter(b);
      });
    }
    return Promise.resolve(von).then(weiter);
  }
  // Blob als Eintrag für schreiben(): Die Prüfsumme wird vorher stückweise gerechnet, der Inhalt bleibt im Blob
  function blobEintrag(name, blob) {
    return crcVon(quelle(blob), 0, blob.size).then(function (crc) { return { name: name, daten: blob, crc: crc }; });
  }

  var kodierer = new TextEncoder(), dekodierer = new TextDecoder("utf-8");

  function dosZeit(d) {
    var j = Math.max(1980, d.getFullYear());
    return { zeit: (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1), datum: ((j - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate() };
  }

  function nameErlaubt(name) {
    return typeof name === "string" && name.length > 0 && name.length < 300 && !/^\/|\\|(^|\/)\.\.(\/|$)|\0|^[a-zA-Z]:/.test(name);
  }

  // eintraege: [{ name: "ordner/datei.jpg", daten: Uint8Array }] oder aus blobEintrag() → Liste von Stücken (für new Blob(stuecke))
  function schreiben(eintraege, zeitpunkt) {
    var dz = dosZeit(zeitpunkt || new Date()), stuecke = [], zentral = [], stelle = 0;
    eintraege.forEach(function (e) {
      if (!nameErlaubt(e.name)) throw new Error("Ungültiger Dateiname im Paket: " + e.name);
      var name = kodierer.encode(e.name), daten = e.daten, laenge = e.crc == null ? daten.length : daten.size, crc = e.crc == null ? crc32(daten) : e.crc;
      var kopf = new DataView(new ArrayBuffer(30));
      kopf.setUint32(0, 0x04034b50, true); kopf.setUint16(4, 20, true); kopf.setUint16(6, 0x0800, true);   // 0x0800: Namen in UTF-8
      kopf.setUint16(8, 0, true); kopf.setUint16(10, dz.zeit, true); kopf.setUint16(12, dz.datum, true);
      kopf.setUint32(14, crc, true); kopf.setUint32(18, laenge, true); kopf.setUint32(22, laenge, true);
      kopf.setUint16(26, name.length, true); kopf.setUint16(28, 0, true);
      stuecke.push(new Uint8Array(kopf.buffer), name, daten);

      var z = new DataView(new ArrayBuffer(46));
      z.setUint32(0, 0x02014b50, true); z.setUint16(4, 20, true); z.setUint16(6, 20, true); z.setUint16(8, 0x0800, true);
      z.setUint16(10, 0, true); z.setUint16(12, dz.zeit, true); z.setUint16(14, dz.datum, true);
      z.setUint32(16, crc, true); z.setUint32(20, laenge, true); z.setUint32(24, laenge, true);
      z.setUint16(28, name.length, true); z.setUint32(42, stelle, true);
      zentral.push(new Uint8Array(z.buffer), name);
      stelle += 30 + name.length + laenge;
      if (stelle > MAX) throw new Error("Die Reise ist zu groß für eine einzelne Datei (mehr als 4 GB).");
    });
    var zLaenge = zentral.reduce(function (s, x) { return s + x.length; }, 0);
    var ende = new DataView(new ArrayBuffer(22));
    ende.setUint32(0, 0x06054b50, true); ende.setUint16(8, eintraege.length, true); ende.setUint16(10, eintraege.length, true);
    ende.setUint32(12, zLaenge, true); ende.setUint32(16, stelle, true);
    return stuecke.concat(zentral, [new Uint8Array(ende.buffer)]);
  }

  function zusammen(stuecke) {
    var n = stuecke.reduce(function (s, x) { return s + x.length; }, 0), aus = new Uint8Array(n), p = 0;
    stuecke.forEach(function (x) { aus.set(x, p); p += x.length; });
    return aus;
  }

  function entpacken(bytes) {
    if (!wurzel.DecompressionStream || !wurzel.Response) return Promise.reject(new Error("Dieses Paket ist verdichtet und kann hier nicht gelesen werden."));
    var strom = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
    return new Response(strom).arrayBuffer().then(function (b) { return new Uint8Array(b); });
  }

  // Inhaltsverzeichnis einer ZIP-Datei (Uint8Array oder Blob/Datei) lesen, ohne die Inhalte zu holen (Ordner werden ausgelassen)
  // → Promise<[{ name, pruefen(): Promise (Fehler, wenn beschädigt), holen(): Promise<Uint8Array> (geprüft) }]>
  function oeffnen(datei) {
    var q = quelle(datei), abStelle = Math.max(0, q.groesse - 22 - 65535), kaputt = function () { throw new Error("Die ZIP-Datei ist beschädigt."); };
    return q.teil(abStelle, q.groesse).then(function (schluss) {
      var v = sicht(schluss), ende = -1;
      for (var i = schluss.length - 22; i >= 0; i--) if (v.getUint32(i, true) === 0x06054b50) { ende = i; break; }
      if (ende < 0) throw new Error("Das ist keine ZIP-Datei.");
      var anzahl = v.getUint16(ende + 10, true), laenge = v.getUint32(ende + 12, true), start = v.getUint32(ende + 16, true);
      if (start + laenge > q.groesse) kaputt();
      return q.teil(start, start + laenge).then(function (b) { return { anzahl: anzahl, bytes: b }; });
    }).then(function (zentral) {
      var bytes = zentral.bytes, v = sicht(bytes), p = 0, aus = [];
      for (var n = 0; n < zentral.anzahl; n++) {
        if (p + 46 > bytes.length || v.getUint32(p, true) !== 0x02014b50) kaputt();
        var nl = v.getUint16(p + 28, true), name = dekodierer.decode(bytes.subarray(p + 46, p + 46 + nl));
        var e = { art: v.getUint16(p + 10, true), crc: v.getUint32(p + 16, true), gepackt: v.getUint32(p + 20, true), gross: v.getUint32(p + 24, true), ort: v.getUint32(p + 42, true) };
        p += 46 + nl + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
        if (/\/$/.test(name)) continue;
        if (!nameErlaubt(name)) throw new Error("Das Paket enthält einen unerlaubten Dateinamen.");
        aus.push(eintrag(q, name, e));
      }
      return aus;
    });
  }
  function sicht(b) { return new DataView(b.buffer, b.byteOffset, b.byteLength); }
  function eintrag(q, name, e) {
    var schlecht = function () { throw new Error("Die Datei „" + name + "“ im Paket ist beschädigt."); };
    function anfang() {   // wo der Inhalt beginnt, steht im Kopf des Eintrags
      if (e.ort + 30 > q.groesse) return Promise.reject(new Error("Die ZIP-Datei ist beschädigt."));
      return q.teil(e.ort, e.ort + 30).then(function (b) {
        var v = sicht(b), start = e.ort + 30 + v.getUint16(26, true) + v.getUint16(28, true);
        if (v.getUint32(0, true) !== 0x04034b50) throw new Error("Die ZIP-Datei ist beschädigt.");
        if (start + e.gepackt > q.groesse) throw new Error("Die ZIP-Datei ist unvollständig.");
        return start;
      });
    }
    function holen() {
      return anfang().then(function (start) { return q.teil(start, start + e.gepackt); }).then(function (roh) {
        if (e.art !== 0 && e.art !== 8) throw new Error("Unbekannte Verdichtung im Paket.");
        return e.art === 8 ? entpacken(roh) : roh;
      }).then(function (daten) {
        if (daten.length !== e.gross || crc32(daten) !== e.crc) schlecht();
        return daten;
      });
    }
    function pruefen() {
      if (e.art !== 0) return holen().then(function () {});
      return anfang().then(function (start) { return crcVon(q, start, start + e.gepackt); }).then(function (crc) {
        if (e.gepackt !== e.gross || crc !== e.crc) schlecht();
      });
    }
    return { name: name, holen: holen, pruefen: pruefen };
  }
  // alles auf einmal (kleine Dateien, Tests) → Promise<[{ name, daten: Uint8Array }]>
  function lesen(datei) {
    return oeffnen(datei).then(function (liste) {
      return Promise.all(liste.map(function (x) { return x.holen().then(function (d) { return { name: x.name, daten: d }; }); }));
    });
  }

  var api = { schreiben: schreiben, lesen: lesen, oeffnen: oeffnen, blobEintrag: blobEintrag, zusammen: zusammen, crc32: crc32, nameErlaubt: nameErlaubt };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  wurzel.ImagicruiseZip = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
