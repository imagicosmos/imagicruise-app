// Imagicruise – Bildbearbeitung: Foto drehen, spiegeln, zuschneiden, automatisch verbessern, Helligkeit, Kontrast,
// Farbe, Wärme, Vignette, Begradigen, Filter und „Auf andere Fotos übertragen“. Das Rechnen macht der gemeinsame Baustein
// „bildbearbeitung“ (bausteine/bild-bearbeitung.js, window.ImagicosmosBildBearbeitung), seit Karte #132 (7.12.2026) auch das
// Fenster (bausteine/bild-fenster.js, window.ImagicosmosBildFenster, Bedienkonzept „Foto bearbeiten“ wie in Imagiclique und
// Imagicoll: Abbrechen | Titel | Übernehmen, festes Feld, Werkzeuge Zuschnitt / Anpassen / Filter, lange drücken zeigt das Original).
// Hier bleiben nur die Angaben von Imagicruise (Formate, Größe der gespeicherten Fassung).
//
// Grundsatz: Das eingelesene Foto bleibt erhalten. Die Bearbeitung ist nur eine Einstellung
//   { rot: 0/90/180/270, flip, crop: [x, y, b, h] als Anteile des gedrehten Bilds, auto, bri, con, sat (−100…100), fil,
//     str (Begradigen −15…15 Grad), wrm (Wärme −100…100), vig (Vignette 0…100) }
// Daraus wird ein neues Bild gerechnet und als eigene Datei gespeichert (siehe studio.js, „foto-bearbeiten“);
// im Foto der Reise stehen dann `datei` (bearbeitet), `original` und `bearbeitung` (docs/DATENFORMAT.md).
//
//   ImagicruiseBild.oeffnen(blob, einstellung, { andere: Zahl }) → Promise<null | { einstellung | null, blob, breite, hoehe, uebertragen }>
//   (null = abgebrochen; einstellung null = wieder das Original; uebertragen: true = danach auf die anderen Fotos übertragen)
//   ImagicruiseBild.uebertragen(von, auf) → Einstellung: Farben und Filter von `von`, Zuschnitt, Drehen, Begradigen von `auf`
(function (wurzel) {
  "use strict";
  var BB = wurzel.ImagicosmosBildBearbeitung, FILTER = BB.FILTER;
  // [Kennung, Beschriftung, Breite : Höhe] – 0 = frei, -1 = wie das Foto
  var FORMATE = [["frei", "Frei", 0], ["ganz", "Ganzes Foto", -1], ["4:3", "4:3", 4 / 3], ["3:2", "3:2", 1.5], ["16:9", "16:9", 16 / 9], ["1:1", "1:1", 1], ["3:4", "3:4", .75]];
  var MAX_SEITE = 1920, QUALITAET = 0.85;

  // Blob + Einstellung → { blob, breite, hoehe } (für Tests und fürs Übertragen)
  function anwenden(blob, einstellung) { return BB.anwenden(blob, einstellung, { maxSeite: MAX_SEITE, qualitaet: QUALITAET }); }
  function oeffnen(blob, einstellung, o) {
    o = o || {};
    return wurzel.ImagicosmosBildFenster.oeffnen(blob, einstellung, { formate: FORMATE, andere: o.andere || 0, maxSeite: MAX_SEITE, qualitaet: QUALITAET });
  }
  // null: nichts mehr verändert (dann gilt wieder das Original)
  function uebertragen(von, auf) { var e = BB.sauber(BB.uebertragen(BB.sauber(von) || BB.standard(), BB.sauber(auf) || BB.standard())); return BB.istStandard(e) ? null : e; }
  // { blob, breite, hoehe }: mit Einstellung neu gerechnet, ohne das Original selbst
  function fassung(blob, einstellung) {
    if (einstellung) return anwenden(blob, einstellung);
    return BB.laden(blob).then(function (src) { return { blob: blob, breite: src.width, hoehe: src.height }; });
  }

  wurzel.ImagicruiseBild = { oeffnen: oeffnen, anwenden: anwenden, uebertragen: uebertragen, fassung: fassung, FILTER: FILTER, FORMATE: FORMATE };
})(typeof globalThis !== "undefined" ? globalThis : this);
