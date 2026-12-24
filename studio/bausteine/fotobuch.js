// Baustein „vorlagen“, Teil Fotobuch (ab 1.4.0): Formate der Anbieter, Seitenplan, Seiten zeichnen, PDF für den Druck; ab 2.0.0 CEWE genau (46 Produkte, Rücken, Umschlag, Prüfung).
// Quelle: Repo imagicosmos/bausteine, vorlagen/fotobuch.js. In den Apps eine Kopie: NICHT VON HAND ÄNDERN. Ohne fremden Code.
// Braucht vorlagen.js (vorher laden): Stile, Schriften und Text-Hilfen kommen von dort (umgebung()).
//
// Ablauf in der App:
//   1. buch = { titel, untertitel, zeile, einleitung, schluss, titelfoto, kapitel: [{ titel, kopf, text, fotos: [{ id, text, breite, hoehe }] }],
//               hinweis: { text, adresse } }   (neutral: Imagicruise macht daraus die Reise, Tage werden Kapitel)
//   2. plan = planen(buch, { format })  →  { seiten: [...], hinweise: [...] }  (Titelseite, Kapitel, Fotoseiten, Schlussseite)
//   3. Jede Seite: zeichnen(ctx, plan.seiten[i], { format, nr: i + 1, stil, schrift, foto: id → Bild, marke: { hell, dunkel } })
//      auf eine Fläche masse(format).px (Druck, 300 dpi) oder kleiner für die Vorschau (ctx vorher mit scale() auf 1080 Einheiten Breite).
//   4. pdf(jpegs, format) → Bytes der Innenseiten-PDF (PDF 1.3, RGB, je Seite ein Bild mit Beschnitt; TrimBox = Endformat).
// Die Seite ist 1080 Einheiten breit (samt Beschnitt), die Höhe folgt dem Format. Maße im Text in mm, umgerechnet mit masse().mm.
(function (wurzel) {
  "use strict";
  var V = wurzel.ImagicosmosVorlagen || (typeof require === "function" ? require("./vorlagen.js") : null);
  if (!V) throw new Error("fotobuch.js braucht vorlagen.js");

  // ---------- Formate der Anbieter ----------
  // CEWE genau (ab 2.0.0, Karte #144): alle Maße aus dem CEWE Vorlagen-Generator für Windows (tc_fotobook.xml, tc_config.xml und die
  // Vorlagen Templates\*.fbb, gelesen am 08.12.2026; dort in 1/10 mm). Die Dateien von CEWE liegen nicht hier, nur diese Maße.
  // beschnitt: Zugabe der Innenseiten oben, unten und außen (3 mm); bundBeschnitt: Zugabe am Bund (CEWE 0: die Vorlage hat dort
  // keinen Beschnitt, die PDF-Seite ist also nur außen 3 mm breiter). sicher: Abstand für Wichtiges vom Endformat-Rand (5 mm);
  // bund: zusätzlicher Abstand an der Bindung (eigene Annahme). seiten: kleinste und größte Seitenzahl, Schritt (CEWE: 26 + 4er-Schritte).
  var CEWE_PAPIERE = [
    { id: "standard", name: "Digitaldruck Standard", foto: false },
    { id: "hochglanz", name: "Digitaldruck mit Hochglanz-Veredelung", foto: false },
    { id: "premium-matt", name: "Digitaldruck Premium-Matt", foto: false },
    { id: "fotopapier-matt", name: "Fotopapier matt", foto: true },
    { id: "fotopapier-glaenzend", name: "Fotopapier glänzend", foto: true },
    { id: "fotopapier-premium-matt", name: "Fotopapier Premium-Matt", foto: true }
  ];
  // Je Format: Endformat einer Seite (mm) und je Einband die Angaben für den Umschlag:
  //   zugabe:    Umschlagzugabe [seitlich je Buchdeckel, Höhe] in mm (Pappe größer als der Buchblock; Softcover 0)
  //   beschnitt: Umschlag-Beschnitt bzw. Einschlag [links und rechts, oben und unten] in mm
  //   strichcode: freier Platz für den Strichcode von CEWE [links, unten] in 1/10 mm, gemessen von oben links am Bogen samt Beschnitt
  //               (Größe immer 33 × 12,1 mm, auf der Rückseite; so in tc_fotobook.xml, gegen die .fbb-Vorlagen nachgemessen)
  var CEWE_FORMATE = [
    { id: "cewe-gross-panorama", name: "Groß Panorama", breite: 270, hoehe: 205,
      hardcover: { zugabe: [5, 5], beschnitt: [10, 10], strichcode: [1305, 2160] }, softcover: { zugabe: [0, 0], beschnitt: [10, 10], strichcode: [1285, 2110] } },
    { id: "cewe-gross", name: "Groß", breite: 205, hoehe: 270,
      hardcover: { zugabe: [5, 5], beschnitt: [10, 10], strichcode: [980, 2810] }, softcover: { zugabe: [0, 0], beschnitt: [10, 10], strichcode: [960, 2760] } },
    { id: "cewe-quadratisch", name: "Quadratisch", breite: 205, hoehe: 205,
      hardcover: { zugabe: [5, 5], beschnitt: [10, 10], strichcode: [980, 2160] }, softcover: { zugabe: [0, 0], beschnitt: [10, 10], strichcode: [960, 2110] } },
    { id: "cewe-compact-panorama", name: "Compact Panorama", breite: 190, hoehe: 148,
      hardcover: { zugabe: [5, 5], beschnitt: [15, 10], strichcode: [855, 1590] }, softcover: { zugabe: [0, 0], beschnitt: [10, 10], strichcode: [785, 1540] } },
    { id: "cewe-xl", name: "XL", breite: 290, hoehe: 290, hardcover: { zugabe: [6, 6], beschnitt: [10, 10], strichcode: [1410, 3020] } },
    { id: "cewe-xxl", name: "XXL", breite: 270, hoehe: 356, hardcover: { zugabe: [6, 6], beschnitt: [10, 10], strichcode: [1310, 3680] } },
    { id: "cewe-xxl-panorama", name: "XXL Panorama", breite: 382, hoehe: 290, hardcover: { zugabe: [7, 6], beschnitt: [15, 10], strichcode: [1930, 3020] } }
  ];
  // Rücken je Seitenzahl 26, 30, 34, … („70x4“ = viermal 70), aus <spine> in tc_fotobook.xml: [Breite (Attribut width) in 1/10 mm,
  // größte Schrift auf dem Rücken (Attribut maxfontheight)]. Die Einheit von maxfontheight steht nirgends; die Werte passen nur als
  // Punkt (7-mm-Rücken: 10 pt; Softcover 3,2 mm: 6 pt = Mindestschrift). Benannt nach dem ersten Produkt mit dieser Tabelle.
  // Seit 2.0.0 width statt spinetextwidth (das hatte das Leseskript der Leitstelle erwischt). Auffällig in den Daten, so übernommen –
  // bei Etappe 4 (Hochladen bei CEWE) gezielt prüfen:
  //   ALB15/ALB35 202 Seiten: 18,7 mm (schmaler als 198 Seiten mit 20,0; spinetextwidth 21,3)
  //   ALB45 186 Seiten 18,7 und 202 Seiten 20,0 mm (spinetextwidth 20,0 bzw. 21,3); 174 Seiten fehlt in den Daten → 18,7 wie 170 und 178
  //   ALB87/ALB88 66 Seiten: 15,9 mm (Nachbarn 5,9 – wohl Tippfehler bei CEWE; spinetextwidth 5,9)
  //   ALB95 34 Seiten 5,5 mm (Nachbarn 7,5) und 102 Seiten 12,2 mm (Nachbarn 13,5)
  //   ALB93 102 Seiten: 13,5 mm (schmaler als 98 Seiten mit 14,0)
  var CEWE_RUECKEN = {
    ALB15: ["70x4 83x4 96x4 109x4 122x4 135x4 148x4 161x4 174x4 187x4 200x4 187", "10x7 20x9 28x8 32x8 36x8 40x5"],
    ALB63: ["70x4 83x4 96x4 109x4 122x4 135x4 148x4 161x4 174", "10x7 20x9 28x8 32x8 36"],
    ALB41: ["90x2 105x2 120x2 135x2 150x2 165x2 180x2 195x2 210x2 225x2 240x2 255x2 270x2 285", "20x2 22x2 26 28x3 32 36 32 36x5 48x4 60x4 72x3"],
    ALB72: ["90x2 105x2 120x2 135x2 150x2 165x2 180x2 195x2 210x2 225x2 240x2 255x2 270x2 285", "20x2 24x2 26x2 28x2 32x2 36x6 48x4 60x4 72x3"],
    ALB14: ["32x4 46x4 59x4 73x4 87x4 101x4 115x3", "6x4 8x4 10x4 12x4 14x4 18x4 22x3"],
    ALB45: ["70x4 83x4 96x4 109x4 122x4 135x4 148x4 161x4 174x4 187x5 200x4", "12x8 20x8 28x8 36x8 44x9 52x4"],
    ALB71: ["90x2 105x2 120x2 135x2 150x2 165x2 180x2 195x2 210x2 225x2 240x2 255x2 270x2 285", "20x2 24x2 26x2 28x2 32x2 36x2 40x2 44x2 48x2 52x2 56x2 60x2 64x2 68"],
    ALB44: ["32x4 46x4 59x4 73", "6x8 8x4 12"],
    ALB17: ["70x4 83x4 96x4 109x4 122x4 135x4 148x4 161x4 174x4 187x4 200x4 213", "10x8 20x37"],
    ALB40: ["90x2 105x2 120x2 135x2 150x2 165x2 180x2 195x2 210x2 225x2 240x2 255x2 270x2 285", "20x2 22x2 26x2 28x2 32x2 36x6 48x6 60x5"],
    ALB16: ["32x4 46x4 59x4 73x4 87x3", "6x8 8x4 12x4 16x3"],
    ALB32: ["70x4 83x4 96x4 109x4 122x4 135x4 148x4 161x4 174x4 187x4 200x4 213", "10x7 20x9 28x8 32x8 36x8 40x5"],
    ALB42: ["90x4 103x4 116x4 129x4 142x4 155x4 168x4 181x4 194x4 207x4 220x4 223", "8x4 12x3 22 16x4 20x4 24x4 28x4 30x4 32x4 36x8 40x5"],
    ALB70: ["90x4 103x4 116x4 129x4 142x4 155x4 168x4 181x4 194", "8x4 12x4 16x4 20x4 24x4 28x4 30x4 32x4 36"],
    ALB85: ["75x4 90x4 105x4 120x4 135x4 150x4 165x4 180x4 195x4 210x4 225x4 240", "12x8 20x8 28x8 32x8 36x8 40x5"],
    ALB84: ["75x4 90x4 105x4 120x4 135x4 150x4 165x4 180x4 195x4 210x4 225x4 240", "10x7 20x9 28x8 32x8 36x8 40x5"],
    ALB67: ["70x4 83x4 96x4 109x4 122x4 135x4 148x4 161x4 174", "8x4 12x4 16x4 20x4 24x4 28x4 32x4 36x4 40"],
    ALB80: ["110x2 126x2 142x2 158x2 174x2 190x2 206x2 222x2 238x2 254x2 270", "18x2 22x2 26x2 30x2 34x2 38x2 42x2 46x2 54x2 58x2 62"],
    ALB92: ["75x4 90x4 105x4 120x4 135x4 150x4 165x4 180x4 195x4 210x4 225x4 240", "10x6 20x9 28x9 32x8 36x8 40x5"],
    ALB93: ["86x4 100x4 113x4 127x4 140x3 135 150x4 165x4 180x4 195x4 210x4 225x4 240", "8x3 12x5 16x4 20x4 24x4 28x4 32x4 36x4 40x4 44x4 48x4 52"],
    ALB66: ["70x4 83x4 96x4 109x4 122x4 135x4 148x4 161x4 174", "10x6 20x10 28x8 32x8 36"],
    ALB69: ["70x4 83x4 96x4 109x4 122x4 135x4 148x4 161x4 174", "10x6 20x9 28x9 32x8 36"],
    ALB86: ["32x4 46x4 59x4 73x4 87x3", "6x8 8x4 12x4 14x3"],
    ALB87: ["32x4 46x4 59x2 159 59 73x4 87x4 101x4 115x3", "6x4 8x4 10x4 12x4 14x4 18x4 22x3"],
    ALB89: ["90x2 105x2 120x2 135x2 150x2 165x2 180x2 195x2 210x2 225x2 240x2 255x2 270x2 285", "20x2 24x2 26x2 28x2 32x2 36x6 48x5 60x5 72"],
    ALB98: ["90x2 105x2 120x2 135x2 150x2 165x2 180x2 195x2 210x2 225x2 240x2 255x2 270x2 285", "20x2 24x2 26x2 28x2 32x2 36x6 48x4 60x6 72"],
    ALB96: ["90x2 105x2 120x2 135x2 150x2 165x2 180x2 195x2 210x2 225x2 240x2 255x2 270x2 285", "20x2 24x2 26x2 28x2 32x2 36x6 48x6 60x5"],
    ALB95: ["75x2 55 75 90x4 105x4 120x4 135x3 122 150x4 165x4 180x4 195x4 210x4 225x4 240", "10x8 20x7 28x7 36x7 44x7 52x9"]
  };
  // Die 46 Produkte: [Kennung bei CEWE, Format, Einband (h/s), Papier, Rückentabelle (CEWE_RUECKEN), höchste Seitenzahl]
  var CEWE_PRODUKTE = [
    ["ALB35", "gross-panorama", "h", "standard", "ALB15", 202], ["ALB63", "gross-panorama", "h", "hochglanz", "ALB63", 154],
    ["ALB83", "gross-panorama", "h", "premium-matt", "ALB84", 202], ["ALB41", "gross-panorama", "h", "fotopapier-matt", "ALB41", 130],
    ["ALB74", "gross-panorama", "h", "fotopapier-glaenzend", "ALB41", 130], ["ALB99", "gross-panorama", "h", "fotopapier-premium-matt", "ALB98", 130],
    ["ALB76", "gross-panorama", "s", "standard", "ALB14", 130], ["ALB88", "gross-panorama", "s", "hochglanz", "ALB87", 130],
    ["ALB15", "gross", "h", "standard", "ALB15", 202], ["ALB62", "gross", "h", "hochglanz", "ALB63", 154],
    ["ALB82", "gross", "h", "premium-matt", "ALB84", 202], ["ALB72", "gross", "h", "fotopapier-matt", "ALB72", 130],
    ["ALB73", "gross", "h", "fotopapier-glaenzend", "ALB72", 130], ["ALB98", "gross", "h", "fotopapier-premium-matt", "ALB98", 130],
    ["ALB14", "gross", "s", "standard", "ALB14", 130], ["ALB87", "gross", "s", "hochglanz", "ALB87", 130],
    ["ALB17", "quadratisch", "h", "standard", "ALB17", 202], ["ALB66", "quadratisch", "h", "hochglanz", "ALB66", 154],
    ["ALB95", "quadratisch", "h", "premium-matt", "ALB95", 202], ["ALB40", "quadratisch", "h", "fotopapier-matt", "ALB40", 130],
    ["ALB89", "quadratisch", "h", "fotopapier-glaenzend", "ALB89", 130], ["ALB97", "quadratisch", "h", "fotopapier-premium-matt", "ALB40", 130],
    ["ALB16", "quadratisch", "s", "standard", "ALB16", 98], ["ALB86", "quadratisch", "s", "hochglanz", "ALB86", 98],
    ["ALB45", "compact-panorama", "h", "standard", "ALB45", 202], ["ALB67", "compact-panorama", "h", "hochglanz", "ALB67", 154],
    ["ALB85", "compact-panorama", "h", "premium-matt", "ALB85", 202], ["ALB71", "compact-panorama", "h", "fotopapier-matt", "ALB71", 130],
    ["ALB94", "compact-panorama", "h", "fotopapier-glaenzend", "ALB96", 130], ["ALB96", "compact-panorama", "h", "fotopapier-premium-matt", "ALB96", 130],
    ["ALB44", "compact-panorama", "s", "standard", "ALB44", 74],
    ["ALB32", "xl", "h", "standard", "ALB32", 202], ["ALB64", "xl", "h", "hochglanz", "ALB63", 154], ["ALB84", "xl", "h", "premium-matt", "ALB84", 202],
    ["ALB39", "xl", "h", "fotopapier-matt", "ALB72", 130], ["ALB75", "xl", "h", "fotopapier-glaenzend", "ALB72", 130],
    ["ALB100", "xl", "h", "fotopapier-premium-matt", "ALB98", 130],
    ["ALB38", "xxl", "h", "standard", "ALB32", 202], ["ALB69", "xxl", "h", "hochglanz", "ALB69", 154], ["ALB92", "xxl", "h", "premium-matt", "ALB92", 202],
    ["ALB42", "xxl-panorama", "h", "standard", "ALB42", 202], ["ALB70", "xxl-panorama", "h", "hochglanz", "ALB70", 154],
    ["ALB93", "xxl-panorama", "h", "premium-matt", "ALB93", 202], ["ALB80", "xxl-panorama", "h", "fotopapier-matt", "ALB80", 106],
    ["ALB81", "xxl-panorama", "h", "fotopapier-glaenzend", "ALB80", 106], ["ALB101", "xxl-panorama", "h", "fotopapier-premium-matt", "ALB80", 106]
  ];
  var CEWE_ABWEICHUNG = { ALB67: { zugabe: [4, 5] } };   // so in tc_fotobook.xml (Compact Panorama Hochglanz: seitlich 4 statt 5 mm)
  var CEWE_UMSCHLAG = { falz: 9, sicher: 9, strichcode: [33, 12.1] };   // aus den .fbb-Vorlagen: Falz/Gelenk je 9 mm neben dem Rücken, Gestaltungsbereich 9 mm vom Rand
  function tabelle(s, teiler) { var out = []; s.split(" ").forEach(function (t) { var a = t.split("x"); for (var i = 0; i < (+a[1] || 1); i++) out.push(+a[0] / teiler); }); return out; }

  var ANBIETER = [
    {
      id: "cewe", name: "CEWE", beschnitt: 3, bundBeschnitt: 0, sicher: 5, bund: 10, seiten: { min: 26, max: 202, schritt: 4 }, ungefaehr: false,
      hinweis: "PDF-Upload über cewe.de: Innenseiten als eine PDF, Umschlag als zweite PDF.",
      formate: CEWE_FORMATE.map(function (f) { return { id: f.id, name: f.name, breite: f.breite, hoehe: f.hoehe }; }),
      papiere: CEWE_PAPIERE
    }
  ];
  var STANDARD = "cewe-gross-panorama", STANDARD_PRODUKT = "ALB35";
  function ceweFormat(id) { for (var i = 0; i < CEWE_FORMATE.length; i++) if (CEWE_FORMATE[i].id === id || CEWE_FORMATE[i].id === "cewe-" + id) return CEWE_FORMATE[i]; return null; }
  function cewePapier(id) { for (var i = 0; i < CEWE_PAPIERE.length; i++) if (CEWE_PAPIERE[i].id === id) return CEWE_PAPIERE[i]; return null; }
  // Liste der CEWE-Produkte, wahlweise gefiltert: produkte({ format, einband, papier }) → [{ produkt, format, formatName, einband, papier, papierName, seitenMax }]
  function produkte(filter) {
    filter = filter || {};
    return CEWE_PRODUKTE.map(function (p) {
      var f = ceweFormat(p[1]), pa = cewePapier(p[3]);
      return { produkt: p[0], format: f.id, formatName: f.name, einband: p[2] === "h" ? "hardcover" : "softcover", papier: p[3], papierName: pa.name, seitenMax: p[5] };
    }).filter(function (p) {
      return (!filter.format || p.format === filter.format || p.format === "cewe-" + filter.format) && (!filter.einband || p.einband === filter.einband) && (!filter.papier || p.papier === filter.papier);
    });
  }
  // Ein CEWE-Produkt als Format mit allen Angaben: produkt("ALB35") oder produkt({ format, einband, papier }); fehlt etwas, gilt
  // Hardcover und Digitaldruck Standard. Ungültige Kombination → null. Das Ergebnis geht überall, wo ein Format erwartet wird.
  function produkt(wahl) {
    var p = null, i;
    if (!wahl) wahl = STANDARD_PRODUKT;
    if (typeof wahl === "object" && wahl.produkt && wahl.umschlag) return wahl;
    if (typeof wahl === "string") { for (i = 0; i < CEWE_PRODUKTE.length; i++) if (CEWE_PRODUKTE[i][0] === wahl) p = CEWE_PRODUKTE[i]; if (!p && ceweFormat(wahl)) wahl = { format: wahl }; }
    if (!p && typeof wahl === "object") {
      var fw = ceweFormat(wahl.format || STANDARD), e = (wahl.einband || "hardcover").charAt(0), pa = wahl.papier || "standard";
      for (i = 0; fw && i < CEWE_PRODUKTE.length; i++) { var q = CEWE_PRODUKTE[i]; if (ceweFormat(q[1]) === fw && q[2] === e && q[3] === pa) p = q; }
    }
    if (!p) return null;
    var f = ceweFormat(p[1]), a = ANBIETER[0], papier = cewePapier(p[3]), einband = p[2] === "h" ? "hardcover" : "softcover", u = f[einband];
    var ab = CEWE_ABWEICHUNG[p[0]] || {};
    return { id: f.id, name: f.name, breite: f.breite, hoehe: f.hoehe, anbieter: a.id, anbieterName: a.name, beschnitt: a.beschnitt, bundBeschnitt: a.bundBeschnitt,
      sicher: a.sicher, bund: a.bund, seiten: { min: a.seiten.min, max: p[5], schritt: a.seiten.schritt }, ungefaehr: false,
      produkt: p[0], einband: einband, papier: papier.id, papierName: papier.name, fotopapier: papier.foto,
      produktName: f.name + " " + (einband === "hardcover" ? "Hardcover" : "Softcover") + ", " + papier.name,
      umschlag: { zugabe: (ab.zugabe || u.zugabe).slice(), beschnitt: u.beschnitt.slice(), falz: CEWE_UMSCHLAG.falz, sicher: CEWE_UMSCHLAG.sicher,
        strichcode: { links: u.strichcode[0] / 10, unten: u.strichcode[1] / 10, breite: CEWE_UMSCHLAG.strichcode[0], hoehe: CEWE_UMSCHLAG.strichcode[1] } },
      ruecken: tabelle(CEWE_RUECKEN[p[4]][0], 10).slice(0, (p[5] - a.seiten.min) / a.seiten.schritt + 1),
      rueckenSchrift: tabelle(CEWE_RUECKEN[p[4]][1], 1).slice(0, (p[5] - a.seiten.min) / a.seiten.schritt + 1) };
  }
  // Format nach Kennung (oder schon ein Format): CEWE-Formate kommen als Produkt (ohne weitere Wahl Hardcover, Digitaldruck Standard),
  // dazu die Kennungen von CEWE ("ALB35"). Andere Anbieter in ANBIETER wie bisher.
  function format(id) {
    if (id && typeof id === "object" && id.breite) return id;
    if (id && typeof id === "object") return produkt(id);
    var cw = produkt(id || STANDARD_PRODUKT);
    if (cw) return cw;
    for (var i = 0; i < ANBIETER.length; i++) for (var j = 0; j < ANBIETER[i].formate.length; j++) {
      var f = ANBIETER[i].formate[j];
      if (f.id === (id || STANDARD)) return Object.assign({ anbieter: ANBIETER[i].id, anbieterName: ANBIETER[i].name, beschnitt: ANBIETER[i].beschnitt,
        sicher: ANBIETER[i].sicher, bund: ANBIETER[i].bund, seiten: ANBIETER[i].seiten, ungefaehr: !!ANBIETER[i].ungefaehr }, f);
    }
    return null;
  }
  // Wie format(), aber mit klarer Fehlermeldung statt null (ab 2.0.0 in masse, planen, zeichnen, pdf, pruefen, umschlag, Seitenzahl)
  function formatPflicht(id) {
    var f = format(id);
    if (!f) throw new Error("Fotobuch: unbekanntes Format „" + (typeof id === "object" ? JSON.stringify(id) : id) + "“. Erlaubt sind die Kennungen aus ANBIETER " +
      "(z. B. \"cewe-gross-panorama\"), CEWE-Produkte (\"ALB35\" oder { format, einband, papier }, siehe produkte()) oder ein eigenes Format { breite, hoehe, beschnitt, … }.");
    return f;
  }
  // Maße einer Seite: Bogen samt Beschnitt in mm, Bildpunkte bei dpi, Einheiten (Breite 1080) und Einheiten je mm
  // (gezeichnet wird immer mit Beschnitt rundum; pdf() schneidet bei CEWE die Zugabe am Bund ab)
  function masse(fmt, dpi) {
    fmt = formatPflicht(fmt); dpi = dpi || 300;
    var bb = fmt.breite + 2 * fmt.beschnitt, bh = fmt.hoehe + 2 * fmt.beschnitt, mm = 1080 / bb;
    return { bogen: [bb, bh], px: [Math.round(bb / 25.4 * dpi), Math.round(bh / 25.4 * dpi)], H: Math.round(1080 * bh / bb), mm: mm,
      beschnitt: fmt.beschnitt * mm, dpi: dpi, quer: fmt.breite > fmt.hoehe * 1.1 };
  }

  // ---------- Seitenzahl, Rücken, Umschlag (ab 2.0.0) ----------
  function schritte(fmt) { return (fmt.seiten && fmt.seiten.schritt) || 2; }
  // Gilt diese Seitenzahl? (CEWE: 26, 30, 34, … bis zum Höchstwert des Produkts; Seite 1 liegt rechts allein, die letzte links)
  function seitenGueltig(fmt, n) {
    fmt = formatPflicht(fmt); var s = fmt.seiten;
    return n >= s.min && n <= s.max && (n - s.min) % schritte(fmt) === 0;
  }
  // Kleinste gültige Seitenzahl ab n (null, wenn n über dem Höchstwert liegt)
  function seitenAnzahl(fmt, n) {
    fmt = formatPflicht(fmt); var s = fmt.seiten, k = schritte(fmt), z = Math.max(s.min, s.min + Math.ceil((n - s.min) / k) * k);
    return z <= s.max ? z : null;
  }
  // Rückenbreite in mm für eine Seitenzahl (genau aus der Tabelle von CEWE); null bei ungültiger Seitenzahl oder ohne Tabelle
  function ruecken(fmt, n) {
    fmt = formatPflicht(fmt);
    if (!fmt.ruecken || !seitenGueltig(fmt, n)) return null;
    return fmt.ruecken[(n - fmt.seiten.min) / schritte(fmt)];
  }
  // Aufbau des Umschlags (eine Seite: Rückseite, Rücken, Vorderseite) in mm. x und y messen vom Endformat des Umschlags oben links.
  //   breite = 2 × (Endbreite + Zugabe seitlich) + Rücken, hoehe = Endhöhe + Zugabe Höhe; bogen = samt Beschnitt bzw. Einschlag.
  //   teile: x-Bereiche von Rückseite, Falz hinten, Rücken, Falz vorn, Vorderseite; sicher: Bereiche für Wichtiges; strichcode: frei lassen.
  //   rueckenSchrift: größte Schrift auf dem Rücken in pt (maxfontheight von CEWE; Einheit Punkt angenommen, siehe CEWE_RUECKEN).
  // o.ruecken: andere Rückenbreite (nur zum Abgleich mit einer Vorlage).
  function umschlag(fmt, n, o) {
    fmt = formatPflicht(fmt); o = o || {};
    if (!fmt.umschlag) return null;
    var r = o.ruecken != null ? o.ruecken : ruecken(fmt, n);
    if (r == null) return null;
    var rs = seitenGueltig(fmt, n) && fmt.rueckenSchrift ? fmt.rueckenSchrift[(n - fmt.seiten.min) / schritte(fmt)] : null;
    var u = fmt.umschlag, z = u.zugabe, bs = u.beschnitt, deckel = fmt.breite + z[0], falz = u.falz, si = u.sicher;
    var rund = function (x) { return Math.round(x * 100) / 100; };
    var W = rund(2 * deckel + r), H = rund(fmt.hoehe + z[1]), sc = u.strichcode;
    return {
      produkt: fmt.produkt, seiten: n, ruecken: r, rueckenSchrift: rs, breite: W, hoehe: H, beschnitt: { seite: bs[0], oben: bs[1] },
      bogen: [rund(W + 2 * bs[0]), rund(H + 2 * bs[1])],
      px: [Math.round((W + 2 * bs[0]) / 25.4 * 300), Math.round((H + 2 * bs[1]) / 25.4 * 300)], H: Math.round(1080 * (H + 2 * bs[1]) / (W + 2 * bs[0])),
      teile: { rueckseite: [0, deckel], falzHinten: [rund(deckel - falz), deckel], ruecken: [deckel, rund(deckel + r)],
        falzVorn: [rund(deckel + r), rund(deckel + r + falz)], vorderseite: [rund(deckel + r), W] },
      sicher: { rueckseite: { x0: si, y0: si, x1: rund(deckel - falz), y1: rund(H - si) }, ruecken: { x0: deckel, y0: si, x1: rund(deckel + r), y1: rund(H - si) },
        vorderseite: { x0: rund(deckel + r + falz), y0: si, x1: rund(W - si), y1: rund(H - si) } },
      strichcode: { x: rund(sc.links - bs[0]), y: rund(sc.unten - sc.hoehe - bs[1]), breite: sc.breite, hoehe: sc.hoehe }
    };
  }

  // ---------- Seitenplan ----------
  // Grobe Schätzung, wie viel Text auf eine Seite passt (Zeichen), aus Spaltenbreite und -höhe; lieber etwas zu wenig.
  function platz(fmt, art) {
    var m = masse(fmt), g = innen(m, fmt, true), s = TEXT.groesse * m.mm, zeile = s * TEXT.zeile;
    var breit = g.x1 - g.x0, hoch = g.y1 - g.y0;
    if (art === "kapitel") { var spalte = m.quer ? breit * 0.5 - 4 * m.mm : breit; return Math.floor(spalte / (s * 0.52) * (hoch * (m.quer ? 0.72 : 0.32)) / zeile * 0.8); }
    var spalten = m.quer ? 2 : 1, sb = (breit - (spalten - 1) * 8 * m.mm) / spalten;
    return Math.floor(spalten * sb / (s * 0.52) * (hoch - 14 * m.mm) / zeile * 0.8);
  }
  // Text an Satz- oder Absatzenden in Stücke von höchstens n Zeichen teilen
  function teilen(text, n) {
    text = String(text || "").trim(); var out = [];
    while (text.length > n) {
      var stueck = text.slice(0, n), cut = Math.max(stueck.lastIndexOf("\n"), stueck.search(/[.!?…]["“”»«')]*\s[^.!?…]*$/) + 1);
      if (cut < n * 0.5) cut = stueck.lastIndexOf(" ");
      if (cut <= 0) cut = n;
      out.push(text.slice(0, cut).trim()); text = text.slice(cut).trim();
    }
    if (text) out.push(text);
    return out;
  }
  function verteilen(liste, seiten) {          // n Dinge gleichmäßig auf k Seiten (Größen unterscheiden sich höchstens um 1)
    var out = [], k = Math.max(1, seiten), i = 0;
    for (var s = 0; s < k; s++) { var n = Math.round((liste.length - i) / (k - s)); out.push(liste.slice(i, i + n)); i += n; }
    return out.filter(function (x) { return x.length; });
  }
  // planen(buch, { format, proSeite }) → { seiten, hinweise }. Seite: { art: titel | text | kapitel | fotos | leer | schluss, … }
  // Die Seitenzahl wird gerade und liegt zwischen min und max des Anbieters: wenige Fotos → weniger je Seite, zur Not freie Seiten
  // vor dem Schluss; viele Fotos → bis zu 6 je Seite.
  function planen(buch, o) {
    o = o || {}; buch = buch || {};
    var fmt = formatPflicht(o.format), hinweise = [], kapitel = (buch.kapitel || []).filter(function (k) { return k && (k.titel || k.text || (k.fotos || []).length); });
    var kapPlatz = platz(fmt, "kapitel"), textPlatz = platz(fmt, "text");
    var fotoVon = function (k) { return (k.fotos || []).filter(function (f) { return f && f.id; }); };
    function bauen(proSeite) {
      var s = [];
      s.push({ art: "titel", titel: buch.titel || "", untertitel: buch.untertitel || "", zeile: buch.zeile || "", foto: buch.titelfoto || null });
      teilen(buch.einleitung, textPlatz).forEach(function (t, i) { s.push({ art: "text", text: t }); });
      kapitel.forEach(function (k, ki) {
        var fotos = fotoVon(k), oben = fotos.slice(0, k.text && k.text.length > kapPlatz * 0.6 ? 1 : Math.min(2, fotos.length));
        var texte = teilen(k.text, kapPlatz), rest = fotos.slice(oben.length);
        s.push({ art: "kapitel", kapitel: ki, titel: k.titel || "", kopf: k.kopf || "", text: texte[0] || "", fotos: oben });
        if (texte.length > 1) teilen(texte.slice(1).join("\n"), textPlatz).forEach(function (t) { s.push({ art: "text", kapitel: ki, kopf: k.kopf || "", text: t }); });
        verteilen(rest, Math.ceil(rest.length / proSeite)).forEach(function (g) { s.push({ art: "fotos", kapitel: ki, kopf: k.kopf || "", fotos: g }); });
      });
      return s;
    }
    var min = fmt.seiten.min, max = fmt.seiten.max, proSeite = o.proSeite || 0, seiten = null;
    if (proSeite) seiten = bauen(proSeite);
    else for (var n = 1; n <= 6; n++) { seiten = bauen(n); if (seiten.length + 1 <= max) break; }   // so wenige Fotos je Seite wie möglich
    // höchstens 3 je Seite, wenn es ohnehin genug Seiten sind (sonst wirkt ein Buch mit 1 Foto je Seite leer)
    if (!proSeite) for (var m = 2; m <= 3; m++) { var dichter = bauen(m); if (dichter.length + 1 >= min) seiten = dichter; else break; }
    var schluss = { art: "schluss", text: buch.schluss || "", hinweis: buch.hinweis || null };
    // Seitenzahl: gerade (Schritt 2, wie bisher) bzw. bei CEWE 26 + 4er-Schritte (wie seitenAnzahl)
    var gesamt = seiten.length + 1, schritt = schritte(fmt);
    var ziel = schritt === 2 ? Math.max(min, gesamt + (gesamt % 2)) : Math.max(min, min + Math.ceil((gesamt - min) / schritt) * schritt);
    if (gesamt > max) hinweise.push("Zu viele Fotos: Das Buch hätte " + gesamt + " Seiten, höchstens " + max + " gehen. Bitte Fotos weglassen.");
    while (seiten.length + 1 < ziel) seiten.push({ art: "leer" });
    if (ziel > gesamt + 1) hinweise.push((ziel - gesamt) + " Seiten bleiben frei (das Buch braucht mindestens " + min + " Seiten" +
      (schritt === 2 ? "" : ", die Seitenzahl geht in " + schritt + "er-Schritten") + ").");
    seiten.push(schluss);
    return { seiten: seiten, hinweise: hinweise, format: fmt };
  }

  // ---------- Seiten zeichnen ----------
  var TEXT = { groesse: 3.9, zeile: 1.5 };     // Fließtext in mm (etwa 11 Punkt) und Zeilenabstand
  // Satzspiegel: Fläche für Text und Fotos ohne Beschnitt, sicheren Rand und Bund; rechts: rechte Seite (Bund links)
  function innen(m, fmt, rechts) {
    var b = m.beschnitt, mm = m.mm, aussen = b + Math.max(fmt.sicher, 12) * mm, bund = b + (Math.max(fmt.sicher, 12) + fmt.bund) * mm;
    return { x0: rechts ? bund : aussen, x1: 1080 - (rechts ? aussen : bund), y0: b + 12 * mm, y1: m.H - b - 15 * mm };
  }
  function verlauf(ctx, p, H) {
    var g = ctx.createLinearGradient(0, 0, 1080 * 0.4, H); g.addColorStop(0, p.bg1); g.addColorStop(1, p.bg2);
    ctx.fillStyle = g; ctx.fillRect(0, 0, 1080, H);
  }
  // Foto füllend in ein Feld (Ausschnitt aus der Mitte), mit feinem Schatten auf hellem Grund
  function fotoFeld(ctx, img, x, y, w, h, mm, schatten) {
    if (!img) { ctx.save(); ctx.fillStyle = "rgba(127,127,127,.25)"; ctx.fillRect(x, y, w, h); ctx.restore(); return; }
    if (schatten) { ctx.save(); ctx.shadowColor = "rgba(0,0,0,.28)"; ctx.shadowBlur = 3 * mm; ctx.shadowOffsetY = 0.8 * mm; ctx.fillStyle = "#000"; ctx.fillRect(x, y, w, h); ctx.restore(); }
    V.cover(img, x, y, w, h, 0);
  }
  // Felder für n Fotos in der Fläche (x, y, w, h); Fotos im Querformat bekommen breite Felder, wo es geht
  function felder(n, x, y, w, h, gap, fotos) {
    var quer = function (i) { var f = fotos[i]; return !f || !f.hoehe || f.breite >= f.hoehe; };
    var r = function (a, b, c, d) { return { x: a, y: b, w: c, h: d }; };
    if (n <= 1) return [r(x, y, w, h)];
    var breit = w > h;
    if (n === 2) return breit || !quer(0) || !quer(1) ? [r(x, y, (w - gap) / 2, h), r(x + (w + gap) / 2, y, (w - gap) / 2, h)]
      : [r(x, y, w, (h - gap) / 2), r(x, y + (h + gap) / 2, w, (h - gap) / 2)];
    if (n === 3) {
      if (breit) { var gw = (w - gap) * 0.6; return [r(x, y, gw, h), r(x + gw + gap, y, w - gw - gap, (h - gap) / 2), r(x + gw + gap, y + (h + gap) / 2, w - gw - gap, (h - gap) / 2)]; }
      var gh = (h - gap) * 0.58; return [r(x, y, w, gh), r(x, y + gh + gap, (w - gap) / 2, h - gh - gap), r(x + (w + gap) / 2, y + gh + gap, (w - gap) / 2, h - gh - gap)];
    }
    var reihen = n === 4 ? [2, 2] : n === 5 ? (breit ? [2, 3] : [2, 1, 2]) : (breit ? [3, 3] : [2, 2, 2]), out = [], rh = (h - gap * (reihen.length - 1)) / reihen.length;
    reihen.forEach(function (k, ri) { var cw = (w - gap * (k - 1)) / k; for (var c = 0; c < k; c++) out.push(r(x + c * (cw + gap), y + ri * (rh + gap), cw, rh)); });
    return out;
  }
  // Ein Foto allein: Feld im Seitenverhältnis des Fotos, so groß wie möglich, mittig
  function einpassen(f, x, y, w, h) {
    var a = f && f.breite && f.hoehe ? f.breite / f.hoehe : 1.5, fw = Math.min(w, h * a), fh = fw / a;
    return { x: x + (w - fw) / 2, y: y + (h - fh) / 2, w: fw, h: fh };
  }
  function bildtext(ctx, p, f, x, y, w, mm, ink) {
    if (!f || !f.text) return;
    V.font(400, Math.round(2.9 * mm)); ctx.fillStyle = ink; ctx.globalAlpha = 0.8;
    V.clampBlock(f.text, x, y + 4.2 * mm, w, 3.9 * mm, 1); ctx.globalAlpha = 1;
  }
  function seitenzahl(ctx, nr, m, rechts, ink) {
    V.font(600, Math.round(3 * m.mm)); ctx.fillStyle = ink; ctx.globalAlpha = 0.6;
    ctx.textAlign = rechts ? "right" : "left";
    ctx.fillText(String(nr), rechts ? 1080 - m.beschnitt - 12 * m.mm : m.beschnitt + 12 * m.mm, m.H - m.beschnitt - 7 * m.mm);
    ctx.textAlign = "left"; ctx.globalAlpha = 1;
  }
  function kopfzeile(ctx, text, x, y, w, mm, farbe) {
    if (!text) return y;
    V.font(700, Math.round(3.1 * mm)); ctx.fillStyle = farbe;
    if (ctx.letterSpacing !== undefined) ctx.letterSpacing = (0.35 * mm).toFixed(2) + "px";
    V.clampBlock(String(text).toUpperCase(), x, y, w, 4.5 * mm, 1);
    if (ctx.letterSpacing !== undefined) ctx.letterSpacing = "0px";
    return y + 8 * mm;
  }
  // Fließtext in Spalten; liefert den Rest, der nicht passte (sollte leer sein: planen() teilt vorher)
  function spalten(ctx, text, x, y, w, yEnde, n, mm, ink) {
    var s = TEXT.groesse * mm, lh = s * TEXT.zeile, gap = 8 * mm, sw = (w - gap * (n - 1)) / n, rest = text;
    V.font(400, Math.round(s * 10) / 10); ctx.fillStyle = ink;
    for (var i = 0; i < n && rest; i++) {
      V.wert("moreFollows", i < n - 1);
      V.bodyBlock(rest, x + i * (sw + gap), y + s, sw, lh, Math.max(1, Math.floor((yEnde - y) / lh)));
      rest = V.wert("spill");
    }
    return rest;
  }
  function textFarbe(p) { return V.lesbar(V.mischen(p.bg1, p.bg2, 0.5)); }

  // zeichnen(ctx, seite, { format, nr, stil, schrift, foto(id) → Bild, marke: { hell, dunkel } }) → { rest }
  function zeichnen(zf, seite, o) {
    o = o || {}; var fmt = formatPflicht(o.format), m = masse(fmt), nr = o.nr || 1, rechts = nr % 2 === 1, mm = m.mm, H = m.H;
    var bild = function (f) { return f && o.foto ? o.foto(f.id) : null; };
    var g = innen(m, fmt, rechts), rest = "";
    var fotos = (seite.fotos || []).map(bild).concat(seite.foto ? [bild(seite.foto)] : []);
    return V.umgebung(zf, { hoehe: H, oben: 0, unten: 0, schrift: o.schrift, stil: o.stil, fotos: fotos }, function (p) {
      var ink = textFarbe(p), akzent = V.isDark(V.mischen(p.bg1, p.bg2, 0.5)) === V.isDark(p.acc) ? ink : p.acc;
      var art = seite.art;
      if (art === "titel") {
        var tb = bild(seite.foto);
        if (tb) {
          V.cover(tb, 0, 0, 1080, H, 0);
          var gr = zf.createLinearGradient(0, H * 0.4, 0, H); gr.addColorStop(0, "rgba(0,0,0,0)"); gr.addColorStop(1, "rgba(0,0,0,.78)");
          zf.fillStyle = gr; zf.fillRect(0, H * 0.4, 1080, H * 0.6);
        } else V.stilGrund(p);
        var tf = tb ? "#ffffff" : ink, y = H - m.beschnitt - 22 * mm;
        V.font(800, Math.round(15 * mm), "head"); var tl = V.wrap(seite.titel, g.x1 - g.x0).slice(0, 3);
        V.font(500, Math.round(5.5 * mm)); var ul = seite.untertitel ? V.wrap(seite.untertitel, g.x1 - g.x0).slice(0, 2) : [];
        y -= (seite.zeile ? 9 * mm : 0) + ul.length * 7.5 * mm + (tl.length - 1) * 16 * mm;
        zf.fillStyle = tf; V.font(800, Math.round(15 * mm), "head"); tl.forEach(function (l) { zf.fillText(l, g.x0, y); y += 16 * mm; });
        y += 1 * mm; V.font(500, Math.round(5.5 * mm)); zf.globalAlpha = 0.92; ul.forEach(function (l) { zf.fillText(l, g.x0, y); y += 7.5 * mm; }); zf.globalAlpha = 1;
        if (seite.zeile) kopfzeile(zf, seite.zeile, g.x0, y + 2 * mm, g.x1 - g.x0, mm, tb ? "#ffffffcc" : akzent);
        return { rest: "" };
      }
      if (art === "leer") { V.stilGrund(p); return { rest: "" }; }
      if (art === "schluss") {
        V.stilGrund(p);
        var sy = g.y0 + 30 * mm;
        if (seite.text) {
          V.font(400, Math.round(4.6 * mm)); zf.fillStyle = ink;
          V.wert("moreFollows", false);
          V.bodyBlock(seite.text, g.x0 + (g.x1 - g.x0) * 0.15, sy, (g.x1 - g.x0) * 0.7, 7 * mm, Math.floor((g.y1 - 50 * mm - sy) / (7 * mm)), "center");
          rest = V.wert("spill");
        }
        var h = seite.hinweis;
        if (h) {
          var dunkel = V.isDark(V.mischen(p.bg1, p.bg2, 0.5)), logo = o.marke ? (dunkel ? o.marke.dunkel : o.marke.hell) : null;
          var lw = 34 * mm, ly = g.y1 - 22 * mm, mitte = (g.x0 + g.x1) / 2;
          if (logo && logo.width) { var lh = lw * logo.height / logo.width; zf.drawImage(logo, mitte - lw / 2, ly - lh, lw, lh); }
          V.font(500, Math.round(3.2 * mm)); zf.fillStyle = ink; zf.globalAlpha = 0.85; zf.textAlign = "center";
          zf.fillText(h.text || "", mitte, ly + 6 * mm);
          if (h.adresse) { V.font(700, Math.round(3.2 * mm)); zf.fillText(h.adresse, mitte, ly + 11 * mm); }
          zf.textAlign = "left"; zf.globalAlpha = 1;
        }
        return { rest: rest };
      }
      if (art === "text") {
        V.stilGrund(p);
        var ty = kopfzeile(zf, seite.kopf, g.x0, g.y0 + 4 * mm, g.x1 - g.x0, mm, akzent);
        rest = spalten(zf, seite.text, g.x0, ty, g.x1 - g.x0, g.y1, m.quer ? 2 : 1, mm, ink);
        seitenzahl(zf, nr, m, rechts, ink);
        return { rest: rest };
      }
      if (art === "kapitel") {
        V.stilGrund(p);
        var kf = seite.fotos || [], hat = kf.length > 0, ky;
        if (m.quer && hat) {
          // Fotos auf der äußeren Hälfte bis über den Rand (Beschnitt), Text auf der Bundseite
          var fx = rechts ? 540 : 0, fw = 540, felderK = felder(kf.length, fx, 0, fw, H, 1.2 * mm, kf);
          felderK.forEach(function (r, i) { fotoFeld(zf, bild(kf[i]), r.x, r.y, r.w, r.h, mm, false); });
          var tx0 = rechts ? g.x0 : 540 + 10 * mm, tx1 = rechts ? 540 - 10 * mm : g.x1;
          ky = kopfzeile(zf, seite.kopf, tx0, g.y0 + 4 * mm, tx1 - tx0, mm, akzent);
          V.font(800, Math.round(9 * mm), "head"); zf.fillStyle = ink; ky = V.clampBlock(seite.titel, tx0, ky + 7 * mm, tx1 - tx0, 10.5 * mm, 3) + 2 * mm;
          rest = spalten(zf, seite.text, tx0, ky, tx1 - tx0, g.y1, 1, mm, ink);
        } else {
          ky = kopfzeile(zf, seite.kopf, g.x0, g.y0 + 4 * mm, g.x1 - g.x0, mm, akzent);
          V.font(800, Math.round(9 * mm), "head"); zf.fillStyle = ink; ky = V.clampBlock(seite.titel, g.x0, ky + 7 * mm, g.x1 - g.x0, 10.5 * mm, 2) + 2 * mm;
          // Fotos füllen, was der Text frei lässt (mindestens 45 % der Fläche; mehr Text als Platz läuft über planen() auf Folgeseiten)
          var frei = g.y1 - ky, ts = TEXT.groesse * mm;
          V.font(400, Math.round(ts * 10) / 10);
          var textH = seite.text ? (V.wrap(seite.text, g.x1 - g.x0).length + 0.5) * ts * TEXT.zeile + 6 * mm : 0;
          var fotoH = hat ? Math.max(frei * 0.45, frei - textH) : 0;
          if (hat) {
            felder(kf.length, g.x0, g.y1 - fotoH, g.x1 - g.x0, fotoH, 3 * mm, kf).forEach(function (r, i) { fotoFeld(zf, bild(kf[i]), r.x, r.y, r.w, r.h, mm, true); });
          }
          rest = spalten(zf, seite.text, g.x0, ky, g.x1 - g.x0, g.y1 - fotoH - (hat ? 5 * mm : 0), m.quer && !hat ? 2 : 1, mm, ink);
        }
        if (!(m.quer && hat)) seitenzahl(zf, nr, m, rechts, ink);   // liegt sonst auf dem Foto am äußeren Rand
        return { rest: rest };
      }
      // Fotoseite: 1 bis 6 Fotos im Satzspiegel, mit Bildtexten
      verlauf(zf, p, H);
      var ff = seite.fotos || [], mitText = ff.some(function (f) { return f && f.text; }), cap = mitText ? 6 * mm : 0;
      var oy = kopfzeile(zf, seite.kopf, g.x0, g.y0 + 4 * mm, g.x1 - g.x0, mm, akzent) - 2 * mm;
      if (ff.length === 1) {
        var r1 = einpassen(ff[0], g.x0, oy, g.x1 - g.x0, g.y1 - oy - cap);
        fotoFeld(zf, bild(ff[0]), r1.x, r1.y, r1.w, r1.h, mm, true); bildtext(zf, p, ff[0], r1.x, r1.y + r1.h, r1.w, mm, ink);
      } else {
        var reihen = ff.length <= 2 ? 1 : ff.length <= 3 && m.quer ? 2 : ff.length <= 4 ? 2 : m.quer ? 2 : 3;
        felder(ff.length, g.x0, oy, g.x1 - g.x0, g.y1 - oy - (cap ? cap * reihen : 0), 4 * mm + cap, ff).forEach(function (r, i) {
          fotoFeld(zf, bild(ff[i]), r.x, r.y, r.w, r.h, mm, true); bildtext(zf, p, ff[i], r.x, r.y + r.h, r.w, mm, ink);
        });
      }
      seitenzahl(zf, nr, m, rechts, ink);
      return { rest: "" };
    });
  }

  // ---------- Umschlag zeichnen (ab 2.0.0) ----------
  // umschlagZeichnen(ctx, buch, { format, seiten, stil, schrift, foto: id → Bild, marke: { hell, dunkel } }) → { umschlag, H }
  // Zeichnet den ganzen Umschlag-Bogen samt Beschnitt bzw. Einschlag auf 1080 Einheiten Breite (Höhe H): links die Rückseite, dann der
  // Rücken, rechts die Vorderseite. Für den Druck die Fläche umschlag(format, seiten).px anlegen (300 dpi) und ctx.scale(px[0] / 1080).
  // Vorderseite: Titelfoto bis in den Beschnitt, Titel, Untertitel und Zeile im sicheren Bereich. Rücken: Titel gedreht, nur wenn er
  // mindestens 6 pt groß sein kann. Rückseite: buch.rueckseite und der Hinweis (buch.hinweis); der Platz für den Strichcode bleibt weiß.
  function umschlagZeichnen(zf, buch, o) {
    o = o || {}; buch = buch || {};
    var fmt = formatPflicht(o.format), u = umschlag(fmt, o.seiten);
    if (!u) throw new Error("umschlagZeichnen: kein Umschlag für dieses Format und diese Seitenzahl");
    var k = 1080 / u.bogen[0], H = u.H, gr = u.hoehe / 210;
    var X = function (mm) { return (u.beschnitt.seite + mm) * k; }, Y = function (mm) { return (u.beschnitt.oben + mm) * k; };
    var tb = buch.titelfoto && o.foto ? o.foto(buch.titelfoto.id) : null;
    V.umgebung(zf, { hoehe: H, oben: 0, unten: 0, schrift: o.schrift, stil: o.stil, fotos: tb ? [tb] : [] }, function (p) {
      var ink = textFarbe(p), dunkel = V.isDark(V.mischen(p.bg1, p.bg2, 0.5)), akzent = dunkel === V.isDark(p.acc) ? ink : p.acc;
      V.stilGrund(p);
      // Vorderseite
      var v = u.sicher.vorderseite, vx = X(v.x0), vw = (v.x1 - v.x0) * k, x0 = X(u.teile.ruecken[1]);
      if (tb) {
        V.cover(tb, x0, 0, 1080 - x0, H, 0);
        var g = zf.createLinearGradient(0, H * 0.45, 0, H); g.addColorStop(0, "rgba(0,0,0,0)"); g.addColorStop(1, "rgba(0,0,0,.75)");
        zf.fillStyle = g; zf.fillRect(x0, H * 0.45, 1080 - x0, H * 0.55);
      }
      var tf = tb ? "#ffffff" : ink, ts = 13 * gr * k, us = 5 * gr * k;
      V.font(800, Math.round(ts), "head"); var tl = V.wrap(buch.titel || "", vw).slice(0, 3);
      V.font(500, Math.round(us)); var ul = buch.untertitel ? V.wrap(buch.untertitel, vw).slice(0, 2) : [];
      // erste Grundlinie so, dass der ganze Block (Titel, Untertitel, Zeile) unten 2 mm Luft zum sicheren Rand hat
      var y = Y(v.y1) - 2 * k - (tl.length * ts * 1.1 + 1 * k + ul.length * us * 1.35 + (buch.zeile ? 9 * k : 0));
      zf.fillStyle = tf; V.font(800, Math.round(ts), "head"); tl.forEach(function (l) { zf.fillText(l, vx, y); y += ts * 1.1; });
      y += 1 * k; V.font(500, Math.round(us)); zf.globalAlpha = 0.92; ul.forEach(function (l) { zf.fillText(l, vx, y); y += us * 1.35; }); zf.globalAlpha = 1;
      if (buch.zeile) kopfzeile(zf, buch.zeile, vx, y + 2 * k, vw, k, tb ? "#ffffffcc" : akzent);
      // Rücken: Fläche in der Akzentfarbe, Titel von oben nach unten lesbar (wie in der Vorlage von CEWE)
      var rx = X(u.teile.ruecken[0]), rw = u.ruecken * k, rs = Math.min(u.ruecken * 0.45, 6, u.rueckenSchrift ? u.rueckenSchrift * 25.4 / 72 : 6);   // mm, höchstens maxfontheight von CEWE
      zf.fillStyle = p.acc; zf.fillRect(rx, 0, rw, H);
      var rt = buch.ruecken != null ? buch.ruecken : buch.titel;
      if (rt && rs >= 25.4 / 72 * 6) {
        var lang = (u.sicher.ruecken.y1 - u.sicher.ruecken.y0 - 4) * k;
        zf.save(); zf.translate(rx + rw / 2, Y(u.sicher.ruecken.y0 + 2)); zf.rotate(Math.PI / 2);
        V.font(700, Math.round(rs * k * 10) / 10); zf.fillStyle = V.lesbar(p.acc); zf.textBaseline = "middle";
        var zeile = V.wrap(String(rt), lang)[0] || ""; zf.fillText(zeile, Math.max(0, (lang - zf.measureText(zeile).width) / 2), 0);
        zf.restore(); zf.textBaseline = "alphabetic";
      }
      // Rückseite: Text oben, Hinweis „Gestaltet mit …“ in der Mitte
      var r = u.sicher.rueckseite, bx = X(r.x0), bw = (r.x1 - r.x0) * k;
      if (buch.rueckseite) {
        V.font(400, Math.round(4.2 * gr * k * 10) / 10); zf.fillStyle = ink; V.wert("moreFollows", false);
        V.bodyBlock(buch.rueckseite, bx + bw * 0.1, Y(r.y0 + 12 * gr), bw * 0.8, 6.3 * gr * k, 6, "center");
      }
      var h = buch.hinweis;
      if (h) {
        var logo = o.marke ? (dunkel ? o.marke.dunkel : o.marke.hell) : null, mitte = bx + bw / 2, ly = Y((r.y0 + r.y1) / 2 + 8 * gr), lw = 34 * gr * k;
        if (logo && logo.width) { var lh = lw * logo.height / logo.width; zf.drawImage(logo, mitte - lw / 2, ly - lh, lw, lh); }
        V.font(500, Math.round(3.4 * gr * k * 10) / 10); zf.fillStyle = ink; zf.globalAlpha = 0.85; zf.textAlign = "center";
        zf.fillText(h.text || "", mitte, ly + 6 * gr * k);
        if (h.adresse) { V.font(700, Math.round(3.4 * gr * k * 10) / 10); zf.fillText(h.adresse, mitte, ly + 11 * gr * k); }
        zf.textAlign = "left"; zf.globalAlpha = 1;
      }
      // Platz für den Strichcode von CEWE frei lassen
      var sc = u.strichcode; zf.fillStyle = "#ffffff"; zf.fillRect(X(sc.x), Y(sc.y), sc.breite * k, sc.hoehe * k);
      return {};
    });
    return { umschlag: u, H: H };
  }

  // ---------- PDF ----------
  var pt = function (mm) { return Math.round(mm / 25.4 * 72 * 1000) / 1000; };
  var r3 = function (x) { return Math.round(x * 1000) / 1000; };
  // PDF 1.3 aus Blättern: [{ jpeg, breite, hoehe, media: [w, h], bild: [w, h, x, y], trim: [x0, y0, x1, y1] }] (alles in Punkt)
  function pdfSchreiben(blaetter) {
    var teile = [], laenge = 0, offsets = [];
    var enc = function (s) { var u = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) u[i] = s.charCodeAt(i) & 255; return u; };
    var dazu = function (x) { var u = typeof x === "string" ? enc(x) : x; teile.push(u); laenge += u.length; };
    var obj = function (nr, inhalt, strom) {
      offsets[nr] = laenge; dazu(nr + " 0 obj\n" + inhalt);
      if (strom) { dazu("\nstream\n"); dazu(strom); dazu("\nendstream"); }
      dazu("\nendobj\n");
    };
    var n = blaetter.length, kids = [];
    for (var i = 0; i < n; i++) kids.push((3 + i * 3) + " 0 R");
    dazu("%PDF-1.3\n%\xE2\xE3\xCF\xD3\n");
    obj(1, "<< /Type /Catalog /Pages 2 0 R >>");
    obj(2, "<< /Type /Pages /Count " + n + " /Kids [" + kids.join(" ") + "] >>");
    blaetter.forEach(function (s, i) {
      var p = 3 + i * 3, box = "[0 0 " + s.media[0] + " " + s.media[1] + "]";
      var inhalt = "q " + s.bild[0] + " 0 0 " + s.bild[1] + " " + s.bild[2] + " " + s.bild[3] + " cm /Bild Do Q";
      obj(p, "<< /Type /Page /Parent 2 0 R /MediaBox " + box + " /BleedBox " + box + " /TrimBox [" + s.trim.join(" ") + "]" +
        " /Resources << /XObject << /Bild " + (p + 2) + " 0 R >> /ProcSet [/PDF /ImageC] >> /Contents " + (p + 1) + " 0 R >>");
      obj(p + 1, "<< /Length " + inhalt.length + " >>", enc(inhalt));
      obj(p + 2, "<< /Type /XObject /Subtype /Image /Width " + s.breite + " /Height " + s.hoehe + " /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length " + s.jpeg.length + " >>", s.jpeg);
    });
    var xref = laenge, gesamt = 3 + n * 3;
    var x = "xref\n0 " + gesamt + "\n0000000000 65535 f \n";
    for (var k = 1; k < gesamt; k++) x += String(offsets[k]).padStart(10, "0") + " 00000 n \n";
    dazu(x + "trailer\n<< /Size " + gesamt + " /Root 1 0 R >>\nstartxref\n" + xref + "\n%%EOF\n");
    var out = new Uint8Array(laenge), pos = 0;
    teile.forEach(function (u) { out.set(u, pos); pos += u.length; });
    return out;
  }
  // pdf(seiten, format, o) → Uint8Array: Innenseiten-PDF. seiten: [{ jpeg: Uint8Array, breite, hoehe }] (Bildpunkte des JPEG), gezeichnet
  // mit Beschnitt rundum (masse().px). PDF 1.3, ohne Schriften: je Seite ein Bild in RGB. MediaBox und BleedBox = Bogen, TrimBox = Endformat.
  // Am Bund bleibt nur bundBeschnitt stehen (CEWE: 0 wie in der Vorlage; Seite 1 ist rechts, der Bund also links). o.bundBeschnitt: anders.
  // Formate ohne bundBeschnitt (eigene Formate, andere Anbieter): Beschnitt rundum wie bisher.
  function pdf(seiten, fmt, o) {
    fmt = formatPflicht(fmt); o = o || {};
    var bund = o.bundBeschnitt != null ? o.bundBeschnitt : fmt.bundBeschnitt != null ? fmt.bundBeschnitt : fmt.beschnitt;
    var bw = pt(fmt.breite + 2 * fmt.beschnitt), bh = pt(fmt.hoehe + 2 * fmt.beschnitt), b = pt(fmt.beschnitt), weg = pt(Math.max(0, fmt.beschnitt - bund));
    return pdfSchreiben(seiten.map(function (s, i) {
      var rechts = i % 2 === 0, x = rechts ? -weg : 0;
      return { jpeg: s.jpeg, breite: s.breite, hoehe: s.hoehe, media: [r3(bw - weg), bh], bild: [bw, bh, r3(x), 0],
        trim: [r3(b + x), b, r3(bw - b + x), r3(bh - b)] };
    }));
  }
  // umschlagPdf({ jpeg, breite, hoehe }, format, seiten) → Uint8Array: Umschlag als eine Seite (Bogen samt Beschnitt bzw. Einschlag),
  // TrimBox = Endformat des Umschlags. Das Bild zeichnet umschlagZeichnen() auf umschlag(format, seiten).px.
  function umschlagPdf(s, fmt, seiten, o) {
    var u = umschlag(fmt, seiten, o);
    if (!u) throw new Error("umschlagPdf: kein Umschlag für dieses Format und diese Seitenzahl");
    var w = pt(u.bogen[0]), h = pt(u.bogen[1]), bs = pt(u.beschnitt.seite), bo = pt(u.beschnitt.oben);
    return pdfSchreiben([{ jpeg: s.jpeg, breite: s.breite, hoehe: s.hoehe, media: [w, h], bild: [w, h, 0, 0], trim: [bs, bo, r3(w - bs), r3(h - bo)] }]);
  }
  // Breite und Höhe eines JPEG aus seinem Kopf (für pdf(), falls die App sie nicht kennt)
  function jpegGroesse(u) {
    for (var i = 2; i + 9 < u.length;) {
      if (u[i] !== 0xFF) return null;
      var m = u[i + 1], l = u[i + 2] << 8 | u[i + 3];
      if (m >= 0xC0 && m <= 0xCF && m !== 0xC4 && m !== 0xC8 && m !== 0xCC) return { hoehe: u[i + 5] << 8 | u[i + 6], breite: u[i + 7] << 8 | u[i + 8] };
      i += 2 + l;
    }
    return null;
  }

  // ---------- Prüfung gegen die Vorgaben von CEWE (ab 2.0.0) ----------
  // pruefen(pdfBytes, format, { art: "innen" | "umschlag", seiten, elemente }) → [{ art: "fehler" | "hinweis", regel, seite, text }]
  // Leere Liste = nichts gefunden. Geprüft wird (Vorgaben aus dem Vorlagen-Generator und seinen PDF-Einstellungen von CEWE):
  //   version (höchstens PDF 1.3), seiten (26 + 4er-Schritte bzw. eine Umschlagseite), masse (Endformat und Beschnitt), farbe (sRGB/RGB,
  //   kein CMYK, keine Sonderfarben), transparenz (gibt es in PDF 1.3 nicht), schrift (ab 6 pt, auf Fotopapier ab 8 pt), linie (ab 0,5 pt),
  //   schnittmarken, aufloesung (300 dpi empfohlen, unter 90 dpi Fehler), sicher (Text im sicheren Bereich, beim Umschlag nicht in Falz
  //   oder Strichcode), ruecken (Schrift auf dem Rücken höchstens maxfontheight). elemente: [{ seite, x, y, breite, hoehe, text, schrift (pt) }] in mm vom Endformat oben links – für Wichtiges, das als Bild in der
  //   PDF steckt (die Seiten aus pdf() enthalten nur Bilder; ihr Text liegt nach zeichnen() mindestens 12 mm vom Rand).
  // Gepackte Inhalte (FlateDecode) entpackt die Prüfung unter Node; im Browser meldet sie diese als Hinweis „nicht prüfbar“.
  var REGELN = { version: 1.3, schrift: 6, schriftFoto: 8, linie: 0.5, dpiGut: 300, dpiMin: 90 };
  function pruefen(daten, fmt, o) {
    fmt = formatPflicht(fmt); o = o || {};
    var art = o.art || "innen", liste = [], gesehen = {};
    // Gleiche Meldungen (auch auf mehreren Seiten) nur einmal, mit Anzahl; seite = erste Seite, seiten = alle
    var melde = function (a, regel, seite, text) {
      var key = a + "|" + regel + "|" + text, f = gesehen[key];
      if (!f) { f = gesehen[key] = { art: a, regel: regel, seite: seite, seiten: [], text: text, anzahl: 0 }; liste.push(f); }
      f.anzahl++; if (seite != null && f.seiten.indexOf(seite) < 0) f.seiten.push(seite);
    };
    var s = typeof daten === "string" ? daten : latin1(daten);
    var kopf = s.match(/^%PDF-(\d+)\.(\d+)/);
    if (!kopf) { melde("fehler", "version", null, "Das ist keine PDF-Datei."); return fertig(liste); }
    var objekte = pdfObjekte(s), seiten = pdfSeiten(objekte);
    // Fassung: Kopfzeile, ein /Version im Katalog geht vor, wenn sie höher ist (so steht es in der PDF-Norm)
    var ver = [+kopf[1], +kopf[2]], kat = objekte.liste.filter(function (x) { return /\/Type\s*\/Catalog/.test(x.dict); })[0];
    var kv = kat && kat.dict.match(/\/Version\s*\/(\d+)\.(\d+)/);
    if (kv && (+kv[1] > ver[0] || (+kv[1] === ver[0] && +kv[2] > ver[1]))) ver = [+kv[1], +kv[2]];
    if (ver[0] + ver[1] / 10 > REGELN.version + 1e-9) melde("fehler", "version", null, "PDF " + ver[0] + "." + ver[1] + (kv ? " (laut Katalog)" : "") + ": CEWE verlangt PDF 1.3 (z. B. Export-Vorgabe „PDF/X-3“ oder „Acrobat 4“).");
    var mmPt = 72 / 25.4, fotopapier = o.fotopapier != null ? o.fotopapier : !!fmt.fotopapier, minSchrift = fotopapier ? REGELN.schriftFoto : REGELN.schrift;
    // Seitenzahl und erwartete Maße (mm)
    var u = art === "umschlag" ? umschlag(fmt, o.seiten) : null, soll;
    if (art === "umschlag") {
      if (!u) { melde("fehler", "seiten", null, "Für " + (fmt.produktName || fmt.name) + " gibt es keinen Umschlag mit " + o.seiten + " Seiten."); return fertig(liste); }
      if (seiten.length !== 1) melde("fehler", "seiten", null, "Die Umschlag-PDF hat " + seiten.length + " Seiten, erwartet ist genau eine.");
      soll = { trim: [u.breite, u.hoehe], bogen: u.bogen };
    } else {
      if (!seitenGueltig(fmt, seiten.length)) melde("fehler", "seiten", null, seiten.length + " Seiten gehen nicht: erlaubt sind " + fmt.seiten.min + " bis " + fmt.seiten.max +
        (schritte(fmt) > 2 ? " in " + schritte(fmt) + "er-Schritten (" + fmt.seiten.min + ", " + (fmt.seiten.min + schritte(fmt)) + ", …)" : ", gerade") + ".");
      var bund = fmt.bundBeschnitt != null ? fmt.bundBeschnitt : fmt.beschnitt;
      soll = { trim: [fmt.breite, fmt.hoehe], bogen: [fmt.breite + fmt.beschnitt + bund, fmt.hoehe + 2 * fmt.beschnitt] };
    }
    // Farben und Transparenz in der ganzen Datei
    objekte.liste.forEach(function (ob) {
      var d = ob.dict;
      if (/\/DeviceCMYK\b|\/CalCMYK\b/.test(d)) melde("fehler", "farbe", null, "Die Datei enthält CMYK-Farben; CEWE verlangt sRGB.");
      if (/\/Separation\b|\/DeviceN\b/.test(d)) melde("fehler", "farbe", null, "Die Datei enthält Sonderfarben (Separation/DeviceN); CEWE verlangt sRGB.");
      if (/\/ICCBased\b/.test(d)) { var ref = d.match(/\/ICCBased\s+(\d+)\s+0\s+R/); var icc = ref && objekte.nr[ref[1]]; if (icc && /\/N\s+4\b/.test(icc.dict)) melde("fehler", "farbe", null, "Die Datei enthält ein CMYK-Farbprofil; CEWE verlangt sRGB."); }
      if (/\/Subtype\s*\/Image/.test(d) && /\/ColorSpace\s*\/DeviceGray/.test(d)) melde("hinweis", "farbe", null, "Ein Bild ist in Graustufen gespeichert; CEWE erwartet sRGB (wird meist trotzdem gedruckt).");
      if (/\/SMask\s+\d+\s+0\s+R|\/S\s*\/Transparency|\/BM\s*\/(?!Normal\b|Compatible\b)\w+|\/(CA|ca)\s+0?\.\d+/.test(d)) melde("fehler", "transparenz", null, "Die Datei enthält Transparenz; PDF 1.3 kennt keine, bitte beim Export reduzieren.");
    });
    if (/\/All\b/.test(objekte.liste.map(function (x) { return x.dict; }).join(" "))) melde("fehler", "schnittmarken", null, "Passermarken/Schnittmarken (Farbe „All“) gefunden; CEWE will keine Marken.");
    seiten.forEach(function (sd, i) {
      var nr = i + 1, mb = sd.media, tb = sd.trim || sd.media;
      var mw = (mb[2] - mb[0]) / mmPt, mh = (mb[3] - mb[1]) / mmPt, tw = (tb[2] - tb[0]) / mmPt, th = (tb[3] - tb[1]) / mmPt;
      if (!sd.trim) melde("hinweis", "masse", nr, "Keine TrimBox (Endformat) angegeben.");
      if (Math.abs(tw - soll.trim[0]) > 0.5 || Math.abs(th - soll.trim[1]) > 0.5) melde("fehler", "masse", nr, "Endformat " + mm1(tw) + " × " + mm1(th) + " mm, erwartet " + mm1(soll.trim[0]) + " × " + mm1(soll.trim[1]) + " mm.");
      if (mw < soll.bogen[0] - 0.5 || mh < soll.bogen[1] - 0.5) melde("fehler", "masse", nr, "Beschnitt fehlt: Seite " + mm1(mw) + " × " + mm1(mh) + " mm, erwartet " + mm1(soll.bogen[0]) + " × " + mm1(soll.bogen[1]) + " mm samt Beschnitt.");
      else if (mw > soll.bogen[0] + 1 || mh > soll.bogen[1] + 1) melde("fehler", "schnittmarken", nr, "Die Seite ist größer als Endformat und Beschnitt (" + mm1(mw) + " × " + mm1(mh) + " mm statt " + mm1(soll.bogen[0]) + " × " + mm1(soll.bogen[1]) + "): wohl Schnittmarken oder Rand. Ohne Marken exportieren.");
      // sicherer Bereich in Punkt (PDF-Koordinaten, unten links)
      var bereiche;
      if (u) {
        var px = function (x) { return tb[0] + x * mmPt; }, py = function (y) { return tb[3] - y * mmPt; };
        bereiche = ["rueckseite", "ruecken", "vorderseite"].map(function (t) { var r = u.sicher[t]; return [px(r.x0), py(r.y1), px(r.x1), py(r.y0)]; });
      } else { var si = (fmt.sicher || 5) * mmPt; bereiche = [[tb[0] + si, tb[1] + si, tb[2] - si, tb[3] - si]]; }
      var drin = function (x, y) { return bereiche.some(function (r) { return x >= r[0] - 0.01 && x <= r[2] + 0.01 && y >= r[1] - 0.01 && y <= r[3] + 0.01; }); };
      inhaltPruefen(objekte, sd, { tb: tb, drin: drin }, function (fund) {
        if (fund.art === "schrift" && fund.groesse < minSchrift - 0.01) melde("fehler", "schrift", nr, "Schrift " + mm1(fund.groesse) + " pt; mindestens " + minSchrift + " pt" + (fotopapier ? " (Fotopapier)" : "") + ".");
        if (fund.art === "schrift" && !fund.drin) melde("fehler", "sicher", nr, "Text „" + String(fund.text).slice(0, 30) + "“ liegt außerhalb des sicheren Bereichs (" + (u ? "9 mm vom Rand, nicht in Falz und Rücken-Kante" : (fmt.sicher || 5) + " mm vom Endformat") + ").");
        if (fund.art === "linie" && fund.breite < REGELN.linie - 0.001) melde("fehler", "linie", nr, "Linie " + mm1(fund.breite) + " pt; mindestens " + REGELN.linie + " pt.");
        if (fund.art === "marke") melde("fehler", "schnittmarken", nr, "Linien außerhalb des Endformats gefunden (wohl Schnittmarken); CEWE will keine Marken.");
        if (fund.art === "cmyk") melde("fehler", "farbe", nr, "CMYK-Farbe im Seiteninhalt; CEWE verlangt sRGB.");
        if (fund.art === "bild" && fund.dpi < REGELN.dpiMin) melde("fehler", "aufloesung", nr, "Bild mit nur " + Math.round(fund.dpi) + " dpi; unter " + REGELN.dpiMin + " dpi wird es unscharf.");
        else if (fund.art === "bild" && fund.dpi < REGELN.dpiGut - 0.5) melde("hinweis", "aufloesung", nr, "Bild mit " + Math.round(fund.dpi) + " dpi; empfohlen sind " + REGELN.dpiGut + " dpi.");
        if (fund.art === "gepackt") melde("hinweis", "nicht-pruefbar", nr, "Seiteninhalt ist gepackt (" + fund.filter + ") und hier nicht prüfbar: Schrift, Linien und Bilder ungeprüft.");
      });
    });
    // Wichtiges, das als Bild in der PDF steckt (Angaben der App)
    (o.elemente || []).forEach(function (e) {
      var x1 = e.x + e.breite, y1 = e.y + e.hoehe, eps = 0.05, name = (e.text ? "„" + String(e.text).slice(0, 30) + "“" : "Ein Element") +
        " (x " + mm1(e.x) + "–" + mm1(x1) + " mm, y " + mm1(e.y) + "–" + mm1(y1) + " mm)";
      if (u) {
        var ok = ["rueckseite", "ruecken", "vorderseite"].some(function (t) { var r = u.sicher[t]; return e.x >= r.x0 - eps && x1 <= r.x1 + eps && e.y >= r.y0 - eps && y1 <= r.y1 + eps; });
        if (!ok) melde("fehler", "sicher", e.seite || 1, name + " liegt nicht im sicheren Bereich des Umschlags (9 mm vom Rand, nicht in Falz und über den Rücken).");
        var sc = u.strichcode;
        if (e.x < sc.x + sc.breite && x1 > sc.x && e.y < sc.y + sc.hoehe && y1 > sc.y) melde("fehler", "sicher", e.seite || 1, name + " liegt auf dem Platz für den Strichcode.");
        // Schrift auf dem Rücken höchstens maxfontheight von CEWE (Element mit Angabe schrift in pt, ganz im Rücken)
        var rr = u.teile.ruecken;
        if (e.schrift != null && u.rueckenSchrift && e.x >= rr[0] - eps && x1 <= rr[1] + eps && e.schrift > u.rueckenSchrift + 0.05)
          melde("fehler", "ruecken", e.seite || 1, name + ": Schrift " + mm1(e.schrift) + " pt auf dem Rücken, CEWE erlaubt bei " + u.seiten + " Seiten höchstens " + u.rueckenSchrift + " pt.");
      }
      if (e.schrift != null && e.schrift < minSchrift - 0.01) melde("fehler", "schrift", e.seite || null, name + ": Schrift " + mm1(e.schrift) + " pt; mindestens " + minSchrift + " pt" + (fotopapier ? " (Fotopapier)" : "") + ".");
      if (!u) {
        var si2 = fmt.sicher || 5;
        if (e.x < si2 || e.y < si2 || x1 > fmt.breite - si2 || y1 > fmt.hoehe - si2) melde("fehler", "sicher", e.seite || null, name + " liegt näher als " + si2 + " mm am Rand.");
      }
    });
    return fertig(liste);
  }
  function fertig(liste) {
    return liste.map(function (f) {
      var dazu = f.seiten.length > 1 ? " (auf " + f.seiten.length + " Seiten)" : f.anzahl > 1 ? " (" + f.anzahl + "×)" : "";
      return { art: f.art, regel: f.regel, seite: f.seite, seiten: f.seiten, text: f.text + dazu };
    });
  }
  function mm1(x) { return String(Math.round(x * 10) / 10).replace(".", ","); }
  function latin1(u) { var s = "", n = 8192; for (var i = 0; i < u.length; i += n) s += String.fromCharCode.apply(null, Array.prototype.slice.call(u.subarray ? u.subarray(i, i + n) : u.slice(i, i + n))); return s; }
  // Objekte einer PDF: { nr: { n: { dict, strom } }, liste } (strom als Text, Zeichen = Byte)
  function pdfObjekte(s) {
    var nr = {}, liste = [], re = /(\d+)\s+(\d+)\s+obj\b/g, m;
    while ((m = re.exec(s))) {
      var start = re.lastIndex, ende = s.indexOf("endobj", start); if (ende < 0) ende = s.length;
      var teil = s.slice(start, ende), si = teil.search(/\bstream\r?\n/), dict = si >= 0 ? teil.slice(0, si) : teil, strom = null;
      if (si >= 0) {
        var ab = si + (teil.charAt(si + 6) === "\r" ? 8 : 7), lm = dict.match(/\/Length\s+(\d+)(?!\s+\d+\s+R)/);
        strom = lm ? teil.substr(ab, +lm[1]) : teil.slice(ab, teil.lastIndexOf("endstream")).replace(/\r?\n$/, "");
      }
      var ob = { n: +m[1], dict: dict, strom: strom }; nr[m[1]] = ob; liste.push(ob); re.lastIndex = ende;
    }
    return { nr: nr, liste: liste };
  }
  function pdfZahlen(d, key) { var m = d.match(new RegExp("\\/" + key + "\\s*\\[([^\\]]*)\\]")); return m ? m[1].trim().split(/\s+/).map(Number) : null; }
  function pdfRef(d, key) { var m = d.match(new RegExp("\\/" + key + "\\s+(\\d+)\\s+\\d+\\s+R")); return m ? m[1] : null; }
  // Teil-Wörterbuch hinter einem Schlüssel (direkt << … >> oder über einen Verweis)
  function pdfDict(objekte, d, key) {
    var i = d.search(new RegExp("\\/" + key + "\\b\\s*(<<|\\d+\\s+\\d+\\s+R)")); if (i < 0) return null;
    var rest = d.slice(i + key.length + 1).replace(/^\s+/, "");
    if (rest.slice(0, 2) !== "<<") { var r = rest.match(/^(\d+)/); return r && objekte.nr[r[1]] ? objekte.nr[r[1]].dict : null; }
    for (var t = 0, j = 0; j < rest.length; j++) { if (rest.substr(j, 2) === "<<") { t++; j++; } else if (rest.substr(j, 2) === ">>") { t--; j++; if (!t) return rest.slice(0, j + 1); } }
    return rest;
  }
  // Seiten in Lesereihenfolge (Seitenbaum ab dem Katalog), mit geerbten Angaben
  function pdfSeiten(objekte) {
    var out = [], kat = objekte.liste.filter(function (o) { return /\/Type\s*\/Catalog/.test(o.dict); })[0];
    var gehe = function (n, erbe, tiefe) {
      var ob = objekte.nr[n]; if (!ob || tiefe > 20) return;
      var d = ob.dict, e = { media: pdfZahlen(d, "MediaBox") || erbe.media, res: pdfDict(objekte, d, "Resources") || erbe.res };
      if (/\/Type\s*\/Pages/.test(d)) { var k = d.match(/\/Kids\s*\[([^\]]*)\]/); (k ? k[1].match(/\d+\s+\d+\s+R/g) || [] : []).forEach(function (r) { gehe(r.split(/\s+/)[0], e, tiefe + 1); }); }
      else if (/\/Type\s*\/Page\b/.test(d)) {
        var inhalt = [], c = d.match(/\/Contents\s*(\[[^\]]*\]|\d+\s+\d+\s+R)/);
        if (c) (c[1].match(/\d+\s+\d+\s+R/g) || []).forEach(function (r) { inhalt.push(r.split(/\s+/)[0]); });
        out.push({ media: e.media || [0, 0, 612, 792], trim: pdfZahlen(d, "TrimBox"), res: e.res || "", inhalt: inhalt });
      }
    };
    if (kat) gehe(pdfRef(kat.dict, "Pages"), {}, 0);
    if (!out.length) objekte.liste.forEach(function (o) { if (/\/Type\s*\/Page\b/.test(o.dict)) out.push({ media: pdfZahlen(o.dict, "MediaBox") || [0, 0, 612, 792], trim: pdfZahlen(o.dict, "TrimBox"), res: pdfDict(objekte, o.dict, "Resources") || "", inhalt: [] }); });
    return out;
  }
  function stromText(ob, fund) {
    var f = (ob.dict.match(/\/Filter\s*\[?\s*\/(\w+)/) || [])[1];
    if (!f) return ob.strom || "";
    if (f === "FlateDecode" && typeof require === "function") {
      try { var z = require("zlib"); return latin1(z.inflateSync(Buffer.from(ob.strom, "latin1"))); } catch (e) { /* unten melden */ }
    }
    fund({ art: "gepackt", filter: f }); return "";
  }
  // Bausteine eines Inhaltsstroms: Zahlen, Namen, Texte, Operatoren
  function zerlegen(s) {
    var out = [], i = 0, n = s.length, ws = /[\s\0]/, trenn = /[\s\0()<>\[\]{}\/%]/;
    while (i < n) {
      var c = s.charAt(i);
      if (ws.test(c)) { i++; continue; }
      if (c === "%") { while (i < n && s.charAt(i) !== "\n" && s.charAt(i) !== "\r") i++; continue; }
      if (c === "(") { var t = 1, j = i + 1, txt = ""; while (j < n && t) { var d = s.charAt(j); if (d === "\\") { txt += s.charAt(j + 1); j += 2; continue; } if (d === "(") t++; if (d === ")") t--; if (t) txt += d; j++; } out.push({ s: txt }); i = j; continue; }
      if (c === "<" && s.charAt(i + 1) === "<") { out.push({ op: "<<" }); i += 2; continue; }
      if (c === ">" && s.charAt(i + 1) === ">") { out.push({ op: ">>" }); i += 2; continue; }
      if (c === "<") { var e = s.indexOf(">", i); out.push({ s: s.slice(i + 1, e < 0 ? n : e) }); i = e < 0 ? n : e + 1; continue; }
      if ("[]{}".indexOf(c) >= 0) { out.push({ op: c }); i++; continue; }
      var k = i + 1; while (k < n && !trenn.test(s.charAt(k))) k++;
      var w = s.slice(c === "/" ? i + 1 : i, k);
      if (c === "/") out.push({ n: w }); else if (/^[+-]?(\d+\.?\d*|\.\d+)$/.test(w)) out.push(+w); else out.push({ op: w });
      i = k;
      if (w === "ID") { var ei = s.indexOf("EI", i); i = ei < 0 ? n : ei + 2; }   // eingebettetes Bild überspringen
    }
    return out;
  }
  function mal(a, b) { return [a[0] * b[0] + a[1] * b[2], a[0] * b[1] + a[1] * b[3], a[2] * b[0] + a[3] * b[2], a[2] * b[1] + a[3] * b[3], a[4] * b[0] + a[5] * b[2] + b[4], a[4] * b[1] + a[5] * b[3] + b[5]]; }
  // Inhalt einer Seite (oder eines Formulars) durchgehen und Funde melden: schrift, linie, marke, bild, cmyk, gepackt
  function inhaltPruefen(objekte, seite, g, fund, ctm0, tiefe) {
    tiefe = tiefe || 0; if (tiefe > 5) return;
    var res = seite.res || "", xo = pdfDict(objekte, res, "XObject") || "";
    var text = seite.strom != null ? seite.strom : seite.inhalt.map(function (n) { return objekte.nr[n] ? stromText(objekte.nr[n], fund) : ""; }).join("\n");
    var st = { ctm: ctm0 || [1, 0, 0, 1, 0, 0], lw: 1 }, stapel = [], ops = [], tm = [1, 0, 0, 1, 0, 0], tlm = tm, groesse = 0, fuehrung = 0, pfad = [];
    var punkt = function (x, y) { var m = st.ctm; pfad.push([x * m[0] + y * m[2] + m[4], x * m[1] + y * m[3] + m[5]]); };
    var zeigen = function (t) {
      if (!String(t).trim()) return;
      var m = mal(tm, st.ctm), sk = Math.sqrt(m[2] * m[2] + m[3] * m[3]);
      fund({ art: "schrift", groesse: groesse * sk, text: t, drin: g.drin(m[4], m[5]) });
    };
    zerlegen(text).forEach(function (t) {
      if (typeof t === "number" || t.s != null || t.n != null || t.op === "[" || t.op === "]") { ops.push(t); return; }
      var o = t.op, z = ops.filter(function (x) { return typeof x === "number"; });
      switch (o) {
        case "q": stapel.push({ ctm: st.ctm.slice(), lw: st.lw }); break;
        case "Q": st = stapel.pop() || st; break;
        case "cm": st.ctm = mal(z.slice(-6), st.ctm); break;
        case "w": st.lw = z[z.length - 1]; break;
        case "BT": tm = tlm = [1, 0, 0, 1, 0, 0]; break;
        case "Tf": groesse = z[z.length - 1]; break;
        case "TL": fuehrung = z[0]; break;
        case "Tm": tm = tlm = z.slice(-6); break;
        case "Td": case "TD": tm = tlm = mal([1, 0, 0, 1, z[0], z[1]], tlm); if (o === "TD") fuehrung = -z[1]; break;
        case "T*": tm = tlm = mal([1, 0, 0, 1, 0, -fuehrung], tlm); break;
        case "Tj": case "'": case "\"": if (o !== "Tj") tm = tlm = mal([1, 0, 0, 1, 0, -fuehrung], tlm); zeigen(ops.filter(function (x) { return x.s != null; }).map(function (x) { return x.s; }).join("")); break;
        case "TJ": zeigen(ops.filter(function (x) { return x.s != null; }).map(function (x) { return x.s; }).join("")); break;
        case "m": case "l": punkt(z[0], z[1]); break;
        case "c": punkt(z[4], z[5]); break;
        case "v": case "y": punkt(z[2], z[3]); break;
        case "re": punkt(z[0], z[1]); punkt(z[0] + z[2], z[1] + z[3]); break;
        case "S": case "s": case "B": case "B*": case "b": case "b*": case "f": case "F": case "f*": case "n":
          if ("SsBb".indexOf(o.charAt(0)) >= 0 && pfad.length) {
            var m = st.ctm, lw = st.lw * Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2]));
            fund({ art: "linie", breite: lw });
            var tb = g.tb, aussen = pfad.every(function (p) { return p[0] < tb[0] - 0.01 || p[0] > tb[2] + 0.01 || p[1] < tb[1] - 0.01 || p[1] > tb[3] + 0.01; });
            if (aussen) fund({ art: "marke" });
          }
          pfad = []; break;
        case "k": case "K": fund({ art: "cmyk" }); break;
        case "cs": case "CS":   // Farbraum direkt mit Namen (/DeviceCMYK cs); benannte Farbräume prüft der Blick auf die Ressourcen
          var cs = (ops.filter(function (x) { return x.n != null; }).pop() || {}).n;
          if (cs === "DeviceCMYK" || cs === "CalCMYK") fund({ art: "cmyk" });
          break;
        case "Do":
          var name = (ops.filter(function (x) { return x.n != null; }).pop() || {}).n, ref = name && xo.match(new RegExp("\\/" + name.replace(/[^\w.-]/g, "") + "\\s+(\\d+)\\s+\\d+\\s+R"));
          var ob = ref && objekte.nr[ref[1]];
          if (ob && /\/Subtype\s*\/Image/.test(ob.dict)) {
            var w = +(ob.dict.match(/\/Width\s+(\d+)/) || [])[1], h = +(ob.dict.match(/\/Height\s+(\d+)/) || [])[1], c = st.ctm;
            var bw = Math.sqrt(c[0] * c[0] + c[1] * c[1]), bh = Math.sqrt(c[2] * c[2] + c[3] * c[3]);
            if (w && h && bw && bh) fund({ art: "bild", dpi: Math.min(w / (bw / 72), h / (bh / 72)) });
          } else if (ob && /\/Subtype\s*\/Form/.test(ob.dict)) {
            var fm = pdfZahlen(ob.dict, "Matrix") || [1, 0, 0, 1, 0, 0];
            inhaltPruefen(objekte, { res: pdfDict(objekte, ob.dict, "Resources") || res, strom: stromText(ob, fund) }, g, fund, mal(fm, st.ctm), tiefe + 1);
          }
          break;
      }
      ops = [];
    });
  }

  var api = { VERSION: V.VERSION, ANBIETER: ANBIETER, STANDARD: STANDARD, STANDARD_PRODUKT: STANDARD_PRODUKT, format: format, masse: masse, planen: planen, teilen: teilen,
    platz: platz, zeichnen: zeichnen, pdf: pdf, jpegGroesse: jpegGroesse,
    produkte: produkte, produkt: produkt, PAPIERE: CEWE_PAPIERE, seitenGueltig: seitenGueltig, seitenAnzahl: seitenAnzahl, ruecken: ruecken,
    umschlag: umschlag, umschlagZeichnen: umschlagZeichnen, umschlagPdf: umschlagPdf, pruefen: pruefen, REGELN: REGELN };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  wurzel.ImagicosmosFotobuch = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
