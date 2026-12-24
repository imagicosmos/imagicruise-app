// Imagicruise – KI-Hilfe ohne eigenen Server (Browser und Node). Idee aus Imagiclique; Kopieren, Teilen, Einfügen und
// das Lesen der Antwort seit 18.11.2026 im gemeinsamen Baustein „ki“ (bausteine/ki-kern.js, window.ImagicosmosKi).
//
// Imagicruise schickt selbst nichts an eine KI (Ausnahme seit Karte #136 Etappe 3: im PC-Studio mit eigenem Claude-
// Schlüssel, siehe kiAktionenDirekt in studio.js). Dieser Baustein baut nur eine Frage aus den Angaben eines Ereignisses
// oder Tages; der Nutzer kopiert oder teilt sie in seine KI-App und fügt die Antwort wieder ein. Die Antwort wird hier
// gelesen (seit Karte #158 als normaler Text mit Überschrift, alte JSON-Form weiter) und als Vorschlag gezeigt – übernommen wird nur auf Knopfdruck.
(function (wurzel) {
  "use strict";
  var KI = wurzel.ImagicosmosKi || (typeof require === "function" ? require("./bausteine/ki-kern.js") : null);
  // [Kennung, Name im Studio, Anweisung in der Frage]
  var AUFGABEN = [
    ["verbessern", "Text verbessern", "Verbessere den vorhandenen Text: Rechtschreibung, Satzbau und Lesefluss. Inhalt, Länge und Ton bleiben."],
    ["ausformulieren", "Aus Stichpunkten schreiben", "Schreibe aus den Stichpunkten und Angaben einen flüssigen Text von 3 bis 6 Sätzen."],
    ["kuerzen", "Kürzen", "Kürze den vorhandenen Text auf das Wesentliche, höchstens halb so lang."],
    ["lebendig", "Lebendiger erzählen", "Erzähle den vorhandenen Text lebendiger und persönlicher, etwa gleich lang."],
    // Karte #195: nur angeboten, wenn Auszüge aus der Wikipedia im Text stehen (studio.js, kiOeffnen)
    ["sehens", "Sehenswürdigkeiten zusammenfassen", "Im vorhandenen Text stehen Auszüge aus der Wikipedia zu Sehenswürdigkeiten, die wir besucht haben. " +
      "Fasse sie zu einem flüssigen Text zusammen: je Sehenswürdigkeit ein bis zwei Sätze, in der Reihenfolge des Textes. Was wir selbst geschrieben haben, bleibt erhalten. " +
      "Nenne am Ende in einer eigenen Zeile die Quellen so: (Quellen: Wikipedia, „Titel 1“, „Titel 2“; Texte unter CC BY-SA)"]
  ];
  function zeile(name, wert) { wert = String(wert == null ? "" : wert).trim(); return wert ? name + ": " + wert + "\n" : ""; }

  // k: { was: "ereignis" | "tag", reise, reiseart, datum, ort, titel, art, zeit, text, ereignisse: [{ zeit, titel, text }] }
  function frage(k, aufgabe, wunsch) {
    var a = AUFGABEN.filter(function (x) { return x[0] === aufgabe; })[0] || AUFGABEN[0], tag = k.was === "tag";
    var s = "Du hilfst mir bei einem privaten Reisebericht. Es geht um " + (tag ? "die Zusammenfassung eines Reisetages" : "ein einzelnes Erlebnis der Reise") + ".\n\n" +
      "Aufgabe: " + a[2] + "\n" + (String(wunsch || "").trim() ? "Mein Wunsch dazu: " + String(wunsch).trim() + "\n" : "") + "\n" +
      "Regeln:\n" +
      "- Schreibe auf Deutsch, in der Wir-Form, natürlich und ohne Werbesprache.\n" +
      "- Erfinde nichts dazu. Benutze nur, was unten steht.\n" +
      "- Schlage zusätzlich eine kurze Überschrift vor (höchstens 6 Wörter).\n\n" +
      "Angaben:\n" + zeile("Reise", k.reise) + zeile("Art der Reise", k.reiseart) + zeile("Datum", k.datum) + zeile("Ort", k.ort) +
      (tag ? zeile("Bisherige Überschrift des Tages", k.titel) : zeile("Art des Erlebnisses", k.art) + zeile("Bisheriger Titel", k.titel) + zeile("Uhrzeit", k.zeit));
    if (tag && k.ereignisse && k.ereignisse.length) {
      s += "Erlebnisse des Tages:\n" + k.ereignisse.map(function (e) {
        return "- " + [e.zeit, e.titel || "ohne Titel"].filter(Boolean).join(" ") + (String(e.text || "").trim() ? ": " + String(e.text).trim().replace(/\s+/g, " ").slice(0, 600) : "");
      }).join("\n") + "\n";
    }
    s += "\n" + (String(k.text || "").trim() ? "Vorhandener Text bzw. Stichpunkte:\n" + String(k.text).trim() : "Es gibt noch keinen Text. Schreibe aus den Angaben oben einen kurzen Entwurf von 2 bis 4 Sätzen.") + "\n";
    // Karte #158: Antwort als normaler Text mit Überschrift statt JSON (Baustein ki ab 1.3.0), damit sie nicht wie Computercode aussieht
    return s + "\n" + KI.textForm() + "\n";
  }

  // Frage zu einem Foto (Karte #200 Etappe 2, neu gefasst mit Karte #206: Mario, „Es wird nicht erkannt, um welches Gebäude es sich
  // handelt“). Verlangt zuerst den Namen und bei Unsicherheit Möglichkeiten statt „rate nicht“; kurz, weil sie in der App mit im Bild steht.
  // k: { reise, datum, ort, titel, namen: [Vorschläge aus der Nähe] }; das Bild hängt die App an, der Nutzer kann die Frage vorher ändern
  function bildFrage(k) {
    var angaben = zeile("Reise", k.reise) + zeile("Datum", k.datum) + zeile("Ort", k.ort) + zeile("Erlebnis", k.titel) +
      zeile("In der Nähe liegen (muss nicht auf dem Bild sein)", (k.namen || []).join(", "));
    return "Was ist auf diesem Foto aus meinem Urlaub? Nenne den genauen Namen des Bauwerks, Ortes oder Motivs. Achte auf Bauform, Schrift und Umgebung und nutze die Hinweise. " +
      "Kannst du im Internet nachsehen, vergleiche dort.\n" +
      "Bist du nicht sicher, nenne unter „Bitte prüfen“ bis zu drei Möglichkeiten, die wahrscheinlichste zuerst.\n" +
      "Beschreibe oder benenne keine Personen. Unscharfe Gesichter sind Absicht.\n\n" +
      (angaben ? "Hinweise:\n" + angaben + "\n" : "") +
      "Antworte auf Deutsch, nur in dieser Form:\n" +
      "Überschrift: <Name, höchstens 8 Wörter>\n\n" +
      "<1 bis 3 Sätze dazu>\n\n" +
      "Bitte prüfen:\n- <woran du es erkannt hast und was unsicher ist>\n";
  }

  // Foto mit der Frage darunter, im Bild selbst (Mario, 23.12.2026): Manche KI-Apps übernehmen beim Teilen nur das Bild und lassen den
  // Text weg. So muss niemand etwas einfügen. Promise mit einem JPEG; das Foto selbst bleibt unverdeckt und wird nicht verkleinert.
  function zeilenUmbruch(text, breite, messen) {
    var aus = [];
    String(text).trim().split("\n").forEach(function (absatz) {
      var z = "";
      absatz.split(" ").forEach(function (wort) {
        while (wort.length > 1 && messen(wort) > breite) {     // Wort breiter als das Bild: teilen
          var n = wort.length;
          while (n > 1 && messen(wort.slice(0, n)) > breite) n--;
          if (z) { aus.push(z); z = ""; }
          aus.push(wort.slice(0, n)); wort = wort.slice(n);
        }
        var neu = z ? z + " " + wort : wort;
        if (z && messen(neu) > breite) { aus.push(z); z = wort; } else z = neu;
      });
      aus.push(z);
    });
    return aus;
  }
  function frageInsBild(blob, frage) {
    var url = URL.createObjectURL(blob), im = new Image();
    im.src = url;
    return im.decode().then(function () {
      var c = document.createElement("canvas"), x = c.getContext("2d"), rand = 32, schrift, hoch, zeilen;
      c.width = Math.max(im.naturalWidth, 1000);
      schrift = Math.max(26, Math.round(c.width / 56)); hoch = Math.round(schrift * 1.4);   // bei großen Fotos größer: KI-Apps verkleinern das Bild
      x.font = schrift + "px sans-serif";
      zeilen = zeilenUmbruch("Frage zum Foto oben, bitte beantworten:\n\n" + frage, c.width - 2 * rand, function (t) { return x.measureText(t).width; });
      c.height = im.naturalHeight + 2 * rand + zeilen.length * hoch;
      x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height);
      x.drawImage(im, Math.round((c.width - im.naturalWidth) / 2), 0);
      x.font = schrift + "px sans-serif"; x.fillStyle = "#111"; x.textBaseline = "top";   // die neue Größe hat die Schrift zurückgesetzt
      zeilen.forEach(function (t, i) { x.fillText(t, rand, im.naturalHeight + rand + i * hoch); });
      return new Promise(function (ok, nein) { c.toBlob(function (b) { b ? ok(b) : nein(new Error("Das Bild lässt sich nicht erstellen.")); }, "image/jpeg", 0.88); });
    }).finally(function () { URL.revokeObjectURL(url); });
  }

  // Antwort der KI → { titel, text, pruefen: [] } oder null. Gelesen wird die Textform („Überschrift: …“, Text, „Bitte prüfen:“)
  // und weiter die alte JSON-Form, auch mit Plauderei, Markdown oder Code-Rahmen drumherum (Baustein „ki“ ab 1.3.0, antwortLesen).
  function lesen(antwort) {
    var o = KI.antwortLesen(antwort, { titelMax: 120, textMax: 6000, pruefenMax: 300, anzahl: 8 });
    if (!o) return null;
    var erg = { titel: String(o.titel || "").replace(/\s+/g, " ").trim(), text: o.text || "", pruefen: o.pruefen || [] };
    return erg.titel || erg.text ? erg : null;
  }

  var api = { AUFGABEN: AUFGABEN, frage: frage, bildFrage: bildFrage, frageInsBild: frageInsBild, zeilenUmbruch: zeilenUmbruch, lesen: lesen };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  wurzel.ImagicruiseKiHilfe = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
