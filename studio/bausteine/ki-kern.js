// Baustein „ki“ – kleiner Kern für die KI-Hilfe ohne eigenen Server: Auftrag kopieren oder an eine KI-App teilen,
// Antwort zurückholen (einfügen) und robust lesen (JSON, auch mit Text, Code-Rahmen, typografischen
// Anführungszeichen oder echten Zeilenumbrüchen drumherum). Seit 1.1.0 auch: Antwort per „Teilen“ aus der KI-App annehmen
// (geteiltLesen) und sich bis dahin merken, wofür die Frage war (auftragMerken, offenerAuftrag).
// Seit 1.2.0: direktSenden – Auftrag an die eigene Server-Route der App schicken (PC-Studio mit eigenem Claude-Schlüssel,
// Baustein pc-ki); Ergebnis und Fehler kommen einheitlich zurück. Der Browser schickt dabei nie selbst an eine KI.
// Seit 1.3.0: Antwort auch als normaler Text mit Überschrift (textForm, antwortLesen), Texte ohne „Zwischenablage“ (TEXTE)
// und schritte(): Schritt 3 „Antwort einfügen“ erst nach Schritt 2.
// Seit 1.4.0: Fotos mit Personen und KI (Einstellung, Prüfung „erkennbar“, Vorschau) in der eigenen Datei ki-personen.js.
// Seit 1.5.0: Gesichter werden unscharf gemacht statt verpixelt, Kopfbereiche zählen wie Gesichter, alte „unsichere“ Erkennungen prüft der Browser nach.
// Seit 1.6.0: Texte ohne Fachwörter für „Claude direkt fragen“ und die aufklappbare Frage (TEXTE), fachwoerter() zum Prüfen;
// die Vorschau „So geht es an die KI“ erscheint nur noch, wenn Personen da oder Fotos unsicher sind.
//
// Die App schickt selbst nichts an eine KI: Der Nutzer gibt den Auftrag in seine KI-App und bringt die Antwort zurück.
// Was gefragt wird, baut jede App selbst (das ist je App ganz anders); übernommen wird nur auf Knopfdruck.
//
// Zusammengeführt am 17.11.2026 aus Imagiclique (app/index.html: aiJson, Kopieren, Teilen, Einfügen),
// Imagicruise (studio/kihilfe.js: lesen, zeilenRetten) und Imagichron (studio/ki.js: jsonFinden, Code-Rahmen, Komma am Ende).
// Im Browser: window.ImagicosmosKi. Unter Node (Tests): require(), dort gehen die Teile ohne Zwischenablage.
(function (wurzel) {
  "use strict";
  var VERSION = "1.7.0";
  var KEIN_ZUGRIFF = "Das Einfügen ging nicht von selbst. Bitte lange ins Antwortfeld tippen und „Einfügen“ wählen.";

  // ---------- Antwort lesen ----------
  // Echte Zeilenumbrüche und Tabulatoren innerhalb von Zeichenketten sind in JSON nicht erlaubt, kommen beim Kopieren
  // aus einer KI-App aber vor: in die erlaubte Schreibweise bringen.
  function zeilenRetten(s) {
    var aus = "", inText = false, flucht = false;
    for (var i = 0; i < s.length; i++) {
      var c = s[i];
      if (inText && !flucht && (c === "\n" || c === "\r" || c === "\t")) { aus += c === "\n" ? "\\n" : c === "\t" ? "\\t" : ""; continue; }
      if (c === "\"" && !flucht) inText = !inText;
      flucht = inText && c === "\\" && !flucht;
      aus += c;
    }
    return aus;
  }
  function ausschnitt(t, auf, zu) { var a = t.indexOf(auf), b = t.lastIndexOf(zu); return a >= 0 && b > a ? t.slice(a, b + 1) : ""; }
  function versuchen(k) {
    var varianten = [k, zeilenRetten(k), zeilenRetten(k.replace(/[“”„]/g, "\"").replace(/,\s*([}\]])/g, "$1"))];
    for (var i = 0; i < varianten.length; i++) { try { return { ok: true, wert: JSON.parse(varianten[i]) }; } catch (e) { /* nächste Variante */ } }
    return { ok: false };
  }
  // findet das JSON in einer KI-Antwort → Objekt oder Liste, sonst null. art = "objekt" oder "liste" verlangt diese Form.
  function jsonFinden(text, art) {
    var t = String(text == null ? "" : text), kandidaten = [];
    var block = /```(?:json)?\s*([\s\S]*?)```/i.exec(t);
    if (block) kandidaten.push(block[1].trim());
    if (art !== "liste") kandidaten.push(ausschnitt(t, "{", "}"));
    if (art !== "objekt") kandidaten.push(ausschnitt(t, "[", "]"));
    for (var i = 0; i < kandidaten.length; i++) {
      if (!kandidaten[i]) continue;
      var r = versuchen(kandidaten[i]);
      if (!r.ok || !r.wert || typeof r.wert !== "object") continue;
      var liste = Array.isArray(r.wert);
      if ((art === "objekt" && liste) || (art === "liste" && !liste)) continue;
      return r.wert;
    }
    return null;
  }
  // Schlüssel in Kleinbuchstaben, Umlaute ausgeschrieben („Prüfen“ → „pruefen“), nur die oberste Ebene
  function schluessel(k) { return String(k).toLowerCase().replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss").trim(); }
  function klein(o) {
    if (!o || typeof o !== "object" || Array.isArray(o)) return null;
    var aus = {};
    Object.keys(o).forEach(function (k) { aus[schluessel(k)] = o[k]; });
    return aus;
  }
  // das Antwort-Objekt mit einheitlichen Schlüsseln, sonst null
  function objekt(text) { return klein(jsonFinden(text, "objekt")); }
  // reiner Text aus einem Wert: ohne HTML-Marken, höchstens max Zeichen (Listen werden zu Zeilen)
  function text(v, max) {
    if (Array.isArray(v)) v = v.filter(function (x) { return x != null && x !== ""; }).join("\n");
    if (v == null || typeof v === "object") return "";
    return markenWeg(String(v).replace(/\r/g, "")).trim().slice(0, max || 6000);
  }
  // HTML-Marken <…> entfernen, ohne Regex (/<[^>]*>/g braucht bei vielen „<“ ohne „>“ quadratisch lange); ein „<“ ohne „>“ bleibt
  function markenWeg(s) {
    var aus = "", i = 0;
    while (i < s.length) {
      var a = s.indexOf("<", i);
      if (a < 0) { aus += s.slice(i); break; }
      var b = s.indexOf(">", a + 1);
      if (b < 0) { aus += s.slice(i); break; }   // kein „>“ mehr: der Rest bleibt, wie er ist
      aus += s.slice(i, a); i = b + 1;
    }
    return aus;
  }
  // Liste aus einem Wert (Liste oder einzelner Text) → bis zu anzahl Texte mit höchstens max Zeichen
  function liste(v, max, anzahl) {
    var roh = Array.isArray(v) ? v : (typeof v === "string" && v.trim() ? [v] : []);
    return roh.map(function (x) { return text(x, max || 300); }).filter(Boolean).slice(0, anzahl || 8);
  }
  // Schluss des Auftrags: verlangt genau diese JSON-Form
  function antwortForm(muster) {
    return "Antworte ausschließlich mit JSON in genau dieser Form, ohne Text davor oder danach:\n" +
      (typeof muster === "string" ? muster : JSON.stringify(muster));
  }
  // Antwort ohne die verlangte Form: als reiner Text (ohne Code-Rahmen)
  function alsText(roh, max) { return String(roh == null ? "" : roh).replace(/```[a-z]*/gi, "").replace(/\r/g, "").trim().slice(0, max || 6000); }

  // ---------- Antwort als normaler Text mit Überschrift (seit 1.3.0) ----------
  // Form, die die App mit textForm() verlangt (Gabi soll keine Antwort sehen, die wie Computercode aussieht):
  //   Überschrift: Bunte Basilika
  //   (Leerzeile)
  //   Text in Absätzen …
  //   (Leerzeile)
  //   Bitte prüfen:
  //   - Baubeginn 1882
  // Gelesen wird großzügig: Plauderei davor und danach, Markdown (#, **, __, ---), Anführungszeichen um die Überschrift,
  // „Titel:“ statt „Überschrift:“, eine Überschrift ohne Wort davor (erste kurze Zeile oder „# …“), mehr Leerzeilen, Code-Rahmen.
  var MARKE_TITEL = /^(?:überschrift|ueberschrift|titel|title|headline|schlagzeile)\s*[:：]\s*(.*)$/i;
  var MARKE_TEXT = /^(?:text|haupttext|dein text|der text)\s*[:：]\s*(.*)$/i;
  var MARKE_PRUEFEN = /^(?:bitte\s+(?:nach|über|ueber)?pr(?:ü|ue)f(?:en|e)|zum\s+(?:nach|über|ueber)?pr(?:ü|ue)fen|zu\s+(?:über|ueber)?pr(?:ü|ue)fen|(?:nach|über|ueber)?pr(?:ü|ue)fen|pr(?:ü|ue)fhinweise?|bitte\s+nachsehen|please\s+(?:double[-\s]?)?check|to\s+check)\s*(?:[:：]\s*(.*))?$/i;
  // Plauderei vorn (seit Abnahme 1.3.0 nur, wenn eindeutig: lieber etwas Plauderei stehen lassen als Inhalt verschlucken)
  // Plauderei: einfache Regeln (seit 3. Abnahme 1.3.0). Grundsatz: lieber Plauderei stehen lassen als Inhalt verschlucken.
  // Vorn ohne Marke fällt nur weg: eine reine Floskel („Gerne!“, „Klar! 😊“) oder „Hier ist …:“ bzw. „Here's …:“ mit einem Wort für
  // die Antwort (Text, Version, Vorschlag, Fassung, Überarbeitung, Entwurf).
  var FLOSKEL_WORT = "(?:gerne?|sehr gerne?|klar|klar doch|natürlich|selbstverständlich|okay|ok|alles klar|super|prima|aber gerne?|sure|of course|certainly|absolutely)";
  var FLOSKEL = new RegExp("^" + FLOSKEL_WORT + "(?:[,!.]*\\s*" + FLOSKEL_WORT + ")*[,!.]*$", "i");
  var HIER_IST = new RegExp("^(?:" + FLOSKEL_WORT + "[,!.]*\\s+)?(?:hier\\s+(?:ist|sind|kommt|kommen)|here(?:'s|’s|\\s+is|\\s+are|\\s+comes))(?![A-Za-z])", "i");
  // Hinten (endgültige Regel seit 5. Abnahme): ein letzter Absatz (ein einzelner Satz, nicht in Anführungszeichen) fällt nur weg,
  // wenn (a) die KI selbst etwas anbietet („soll ich“, „kann ich“ …; „I can“, „shall I“ …) oder er mit „Sag“, „Gib mir“, „Lass mich wissen“, „Let me know“
  // beginnt (dazu am Satzanfang „Möchtest du“, „Willst du“, „Magst du“, „Would you like“) bzw. mit „sag (einfach) Bescheid“ endet, UND (b) er ein Wort für Ändern enthält. Dazu nur die festen „Ich hoffe …“-Sätze.
  var WORTANFANG = "(?:^|[^A-Za-z0-9_äöüßÄÖÜ])";   // \b kennt keine Wortgrenze vor „ä“, „ü“
  var WORTENDE = "(?![A-Za-z0-9_äöüß])";
  var ANTWORT_WORT = new RegExp(WORTANFANG + "(?:text|textes|texte|version|vorschlag|fassung|überarbeitung|entwurf|draft)" + WORTENDE, "i");
  // (a) die KI bietet selbst etwas an (seit 6. Abnahme nur diese Wendungen, nicht jedes „ich“)
  var KI_HANDELT = new RegExp(WORTANFANG + "(?:soll ich|kann ich|darf ich|ich kann|ich könnte|ich würde|ich mache|dass ich)" + WORTENDE, "i");
  var KI_HANDELT_EN = /(?:^|[^A-Za-z])(?:I can|I could|shall I|would you like me|want me to)(?![A-Za-z])/i;
  var HINTEN_ANFANG = /^(?:sag|gib mir|lass mich wissen|let me know|möchtest du|willst du|magst du|would you like)(?![A-Za-z0-9_äöüß])/i;   // nur am Satzanfang
  // (b) Wort für Ändern: Verben und Hauptwörter allein, „länger/kürzer/longer/shorter“ nur mit „Text“, „ihn“, „es“ oder „it“ im Satz
  var AENDERN = new RegExp(WORTANFANG + "(?:ändern|änderung|änderungen|anpassen|anpassung|anpassungen|kürzen|umschreiben|überarbeiten|change|changes|adjust|revise|edit)" + WORTENDE, "i");
  var VERGLEICH = new RegExp(WORTANFANG + "(?:länger|kürzer|longer|shorter)" + WORTENDE, "i");
  var OBJEKT = new RegExp(WORTANFANG + "(?:text|ihn|es|it)" + WORTENDE, "i");
  var HINTEN_ENDE = /sag\s+(?:einfach\s+|gerne?\s+)?bescheid[.!]*$/i;
  // feste Schlussfloskeln, die sonst durch die Regel fallen würden
  var SCHLUSS = /^(?:ich hoffe,?\s+(?:das|es|der text|die fassung|die version|dieser text)\s+(?:hilft|gefällt)\s+(?:dir|euch|ihnen)|i hope (?:this|that|it) helps)\b[^\n]*$/i;
  var NICHTS = /^(?:-|–|—|keine?s?|nichts|nichts zu (?:über)?prüfen|keine angaben|entfällt|n\/a|none|nothing|\(keine?\)|\(nichts\)|leer|\[\]|(?:es\s+gibt\s+)?(?:nichts|keine?s?)(?:\s+(?:weiteres|besonderes|punkte?))?\s+(?:zu|zum)\s+(?:nach|über)?prüfen)\.?$/i;
  var MAX_EINGABE = 100000;   // längere Antworten werden vorher abgeschnitten (KI-Antworten sind viel kürzer; schützt vor Hängern)
  var AUFZAEHLUNG = /^\s*(?:[-–—*•·]|\d{1,2}[.)])\s+/;
  // Markdown und Rahmen von einer Zeile entfernen (für Marken und Überschrift)
  function zeileSaeubern(z) {
    return String(z).replace(/^\s{0,3}#{1,6}\s+/, "").replace(/^\s*>\s?/, "").replace(/\*\*|__/g, "").replace(/^\*(?!\s)|(?!\s)\*$/g, "").trim();
  }
  function anfuehrungWeg(s) {
    var t = String(s).trim();
    for (var i = 0; i < 2; i++) {
      var m = /^["'„“”‚‘’»«›‹<\[]([\s\S]*)["'“”‘’«»‹›>\]]$/.exec(t);
      if (!m || /["„“”»«‹›<>\[\]]/.test(m[1])) break;   // Zitate im Text („…“, sagte er. „…“) bleiben
      t = m[1].trim();
    }
    return t;
  }
  function aufzaehlungWeg(z) { return z.replace(AUFZAEHLUNG, "").trim(); }
  // Leerraum am Zeilenende weg, ohne Regex (/\s+$/ braucht bei langen Leerzeichen-Folgen quadratisch lange)
  function rechtsKuerzen(z) { var e = z.length; while (e > 0 && /\s/.test(z.charAt(e - 1))) e--; return z.slice(0, e); }
  // Satzzeichen am Ende eines Links weg (Schleife statt /[.,;:!?)\]]+$/, das bei langen Folgen quadratisch lange braucht)
  function satzzeichenWeg(l) { var e = l.length; while (e > 0 && ".,;:!?)]".indexOf(l.charAt(e - 1)) >= 0) e--; return l.slice(0, e); }
  function ohneEmoji(s) { return s.replace(/[\ud83c-\ud83e][\udc00-\udfff]|[\u2600-\u27bf\ufe0f]/g, "").trim(); }
  // reiner Text (keine Code-Rahmen, keine Trennlinien, kein Fett) aus einem Block von Zeilen
  function blockText(zeilen) {
    return zeilen.map(function (z) { return rechtsKuerzen(z.replace(/\*\*|__/g, "").replace(/^\s{0,3}#{1,6}\s+/, "")); })
      .join("\n").replace(/\n{3,}/g, "\n\n").trim();
  }
  function plaudereiVorn(s) { return !!s && s.length <= 200 && (FLOSKEL.test(ohneEmoji(s)) || (HIER_IST.test(s) && ANTWORT_WORT.test(s) && /:$/.test(s))); }
  // ein Absatz in Anführungszeichen („Soll ich mich ändern?“, fragte Anna.) fällt nie weg
  function plaudereiHinten(s) {
    var o = s ? ohneEmoji(s) : "";
    if (!o || o.length > 300 || /^[„"»“‚'«]/.test(o)) return false;
    if (SCHLUSS.test(o)) return true;
    if (/[.!?…]\s+\S/.test(o.replace(/[.!?…]+$/, ""))) return false;   // nur ein einzelner Satz
    return (KI_HANDELT.test(o) || KI_HANDELT_EN.test(o) || HINTEN_ANFANG.test(o) || HINTEN_ENDE.test(o)) && (AENDERN.test(o) || (VERGLEICH.test(o) && OBJEKT.test(o)));
  }

  // Antwort in der Textform → { titel, text, pruefen } (roh, ungekürzt) oder null
  function textFormLesen(roh) {
    var t = String(roh == null ? "" : roh).slice(0, MAX_EINGABE).replace(/\r/g, "").replace(/\u00a0/g, " ");
    var zeilen = t.split("\n").filter(function (z) { return !/^\s*```/.test(z) && !/^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/.test(z); });
    var erste = zeilen.join("\n").trim();
    if (!erste || /^[{\[]/.test(erste)) return null;   // leer oder kaputte Code-Form: kein Text
    var titel = "", start = 0, i, z, m, s;
    // 1. Vorn mit Marke: „Überschrift:“/„Titel:“ als erste Zeile (nach Floskeln) oder nach höchstens drei Zeilen und einer Leerzeile
    //    → alles davor fällt weg
    var vorn = 0;
    while (vorn < zeilen.length && (!zeilen[vorn].trim() || plaudereiVorn(zeileSaeubern(zeilen[vorn])))) vorn++;
    var marke = -1, leer = false, n = 0;
    for (i = vorn; i < zeilen.length && n <= 3; i++) {
      s = zeileSaeubern(zeilen[i]);
      if (!s) { leer = true; continue; }
      if (MARKE_TITEL.test(s)) { if (n === 0 || leer) marke = i; break; }
      n++; leer = false;
    }
    if (marke >= 0) {
      titel = MARKE_TITEL.exec(zeileSaeubern(zeilen[marke]))[1].trim(); start = marke + 1;
      if (!titel) {   // Überschrift steht in der nächsten Zeile
        while (start < zeilen.length && !zeilen[start].trim()) start++;
        if (start < zeilen.length && !MARKE_PRUEFEN.test(zeileSaeubern(zeilen[start])) && !MARKE_TEXT.test(zeileSaeubern(zeilen[start]))) titel = zeileSaeubern(zeilen[start++]);
      }
    } else {
      // 2. Vorn ohne Marke: nur Floskel- oder „Hier ist dein …:“-Zeilen weglassen, dann „# …“, fette oder kurze erste Zeile als Überschrift
      start = vorn;
      if (start < zeilen.length) {
        z = zeilen[start].trim();
        var rest = zeilen.slice(start + 1).join("\n").trim(), sauber = zeileSaeubern(z);
        var markiert = /^#{1,6}\s+/.test(z) || /^(\*\*|__).+(\*\*|__)$/.test(z);
        var kurz = sauber.length <= 80 && sauber.split(/\s+/).length <= 12 && !/[.,;:]$/.test(sauber);
        if (rest && !HIER_IST.test(sauber) && !MARKE_PRUEFEN.test(sauber) && (markiert || kurz)) { titel = sauber; start++; }
      }
    }
    titel = anfuehrungWeg(titel.replace(/\s+/g, " ")).replace(/[:]$/, "").trim();
    // 3. Text bis „Bitte prüfen:“. Jede Zeile der Liste bleibt; sie endet an der ersten Zeile ohne Aufzählungszeichen nach einer
    //    Leerzeile. Was danach kommt, gehört wieder zum Text (Plauderei am Ende fällt in Schritt 4 weg).
    var textZeilen = [], nachListe = [], pruefen = [], stand = "text";
    for (i = start; i < zeilen.length; i++) {
      z = zeilen[i]; s = zeileSaeubern(z);
      if (stand === "text" && (m = MARKE_PRUEFEN.exec(s)) && (m[1] != null || /^(?:#|\*\*|__)/.test(z.trim()) || s.length < 30)) {
        stand = "liste";
        if (m[1] && m[1].trim()) pruefen.push(m[1].trim());
        continue;
      }
      if (stand === "liste") {
        if (!s) { if (pruefen.length) stand = "lueckeInListe"; continue; }
        pruefen.push(aufzaehlungWeg(s));
        continue;
      }
      if (stand === "lueckeInListe") {
        if (!s) continue;
        if (AUFZAEHLUNG.test(z)) { pruefen.push(aufzaehlungWeg(s)); stand = "liste"; continue; }
        stand = "nach";
      }
      if (stand === "nach") { nachListe.push(z); continue; }
      if (!textZeilen.length && !s) continue;
      if (!textZeilen.length && (m = MARKE_TEXT.exec(s))) { if (m[1].trim()) textZeilen.push(m[1]); continue; }
      textZeilen.push(z);
    }
    pruefen = pruefen.map(function (p) { return anfuehrungWeg(p.replace(/\s+/g, " ")); }).filter(function (p) { return p && !NICHTS.test(p); });
    // 4. Plauderei am Ende („Soll ich den Text noch kürzen?“) weglassen, solange davor noch Text steht
    var absaetze = blockText(textZeilen).split(/\n[ \t]*\n/);
    var nach = nachListe.length ? blockText(nachListe).split(/\n[ \t]*\n/) : [];
    while (nach.length && plaudereiHinten(zeileSaeubern(nach[nach.length - 1]))) nach.pop();
    if (!nach.length) while (absaetze.length > 1 && plaudereiHinten(zeileSaeubern(absaetze[absaetze.length - 1]))) absaetze.pop();
    var text = anfuehrungWeg(absaetze.concat(nach).join("\n\n").trim());
    if (!text && !titel) return null;
    if (!text && (plaudereiVorn(titel) || plaudereiHinten(titel))) return null;
    if (!titel && text.indexOf("\n\n") < 0 && (plaudereiVorn(text) || plaudereiHinten(text))) return null;   // nur ein Absatz Plauderei, sonst nichts
    // die ganze Antwort ist nur Floskel und eine kurze Rückfrage („Gerne! Was möchtest du ändern?“): keine Antwort
    if (!titel && text.length <= 120 && text.indexOf("\n") < 0 && /\?$/.test(ohneEmoji(text)) && new RegExp("^" + FLOSKEL_WORT + "[,!.]+\\s", "i").test(text)) return null;
    return { titel: titel, text: text, pruefen: pruefen };
  }
  // Antwort lesen in beiden Formen: zuerst die alte Code-Form (JSON mit titel/text/pruefen), sonst die Textform.
  // → { titel, text, pruefen: [], form: "json" | "text" } (gesäubert und gekürzt) oder null
  // o = { titelMax: 120, textMax: 6000, pruefenMax: 300, anzahl: 8 }
  function antwortLesen(roh, o) {
    o = o || {};
    var j = objekt(roh), erg = null;
    if (j) {
      var tt = j.titel != null ? j.titel : j.ueberschrift != null ? j.ueberschrift : j.title;
      erg = { titel: typeof tt === "string" ? tt : "", text: typeof j.text === "string" ? j.text : "", pruefen: j.pruefen, form: "json" };
      if (!erg.titel.trim() && !erg.text.trim()) erg = null;
    }
    if (!erg) {
      var f = textFormLesen(roh);
      if (f) { erg = f; erg.form = "text"; }
    }
    if (!erg) return null;
    erg = { titel: text(erg.titel, o.titelMax || 120).replace(/\s+/g, " "), text: text(erg.text, o.textMax || 6000),
      pruefen: liste(erg.pruefen, o.pruefenMax || 300, o.anzahl || 8), form: erg.form };
    return erg.titel || erg.text ? erg : null;
  }
  // Schluss des Auftrags für die Textform. o = { pruefen: true (Teil „Bitte prüfen“ verlangen), absaetze: true }
  function textForm(o) {
    o = o || {};
    return "Antworte als normaler Text in genau dieser Form, ohne Einleitung, ohne Schlusssatz und ohne Formatierung (kein Fett, keine Sternchen, kein Code):\n" +
      "Überschrift: <deine Überschrift in einer Zeile>\n" +
      "<eine Leerzeile>\n" +
      "<dein Text" + (o.absaetze === false ? "" : ", Absätze durch eine Leerzeile") + ">" +
      (o.pruefen === false ? "" : "\n<eine Leerzeile>\nBitte prüfen:\n- <je Zeile eine Sache, die ich nachprüfen sollte, zum Beispiel Jahreszahlen oder Namen>\n" +
        "Gibt es nichts zu prüfen, lass den Teil „Bitte prüfen“ ganz weg.");
  }

  // ---------- Texte und Schritte für die Bedienung (seit 1.3.0) ----------
  // Wörter wie „Zwischenablage“ kennen viele nicht: Diese Texte kann die App für Knöpfe und Hinweise nehmen.
  var TEXTE = {
    antwortEinfuegen: "Antwort einfügen",
    schrittFrage: "Frage an deine KI-App geben",
    schrittAntwort: "Antwort der KI hier einfügen",
    feldHinweis: "Lange ins Feld tippen und „Einfügen“ wählen.",
    kopiert: "Frage kopiert. Öffne jetzt deine KI-App, füge sie dort ein und komm mit der Antwort zurück.",
    vonHandKopieren: "Bitte die markierte Frage selbst kopieren: lange darauf tippen und „Kopieren“ wählen.",
    // seit 1.6.0 (Gabi-Test #169 B10): ohne Fachwörter wie „API“ oder „JSON“
    frageAnsehen: "Frage an die KI ansehen",
    direktFragen: "Claude direkt fragen",
    direktEinrichten: "Claude direkt fragen – einrichten",
    direktErklaerung: "Mit einem eigenen Zugang bei Anthropic (der Firma hinter Claude) fragt die App Claude direkt, ohne Kopieren und Teilen. Jede Frage kostet dort ein wenig Guthaben.",
    direktSchluessel: "Dein Schlüssel von Anthropic",
    direktSchluesselHinweis: "Den Schlüssel legst du auf console.anthropic.com an. Er bleibt nur auf diesem Gerät.",
    ohneSchluessel: "Ohne eigenen Schlüssel schickt die App selbst nichts an eine KI."
  };
  // Fachwörter, die in der Oberfläche nicht vorkommen sollen (seit 1.6.0). Die Frage an die KI darf sie enthalten,
  // sie ist aber nur aufgeklappt zu sehen (TEXTE.frageAnsehen).
  var FACHWOERTER = [
    /(?:^|[^A-Za-z0-9_])(API)(?![A-Za-z0-9_])/,
    /(?:^|[^A-Za-z0-9_])(JSON)(?![A-Za-z0-9_])/i,
    /(zwischenablage)/i,
    /(?:^|[^A-Za-z0-9_])(prompts?)(?![A-Za-z0-9_])/i
  ];
  // → Liste der gefundenen Fachwörter, so geschrieben wie im Text (leer = in Ordnung); z. B. für Tests der Apps über ihre Knöpfe und Hinweise
  function fachwoerter(t) {
    var s = String(t == null ? "" : t), aus = [];
    FACHWOERTER.forEach(function (f) { var m = f.exec(s); if (m) aus.push(m[1]); });
    return aus;
  }
  // Welche Schritte zu sehen sind: Schritt 3 (Antwort einfügen) erst, wenn die Frage weitergegeben ist (kopiert, geteilt,
  // KI-App geöffnet), ein Auftrag noch offen ist oder schon eine Antwort da ist (z. B. per Teilen angekommen).
  // stand = { weitergegeben, offen, antwort } → { frage: true, antwort: bool, vorschlag: bool }
  function schritte(stand) {
    stand = stand || {};
    var da = typeof stand.antwort === "string" ? !!stand.antwort.trim() : !!stand.antwort;
    return { frage: true, antwort: !!(stand.weitergegeben || stand.offen || da), vorschlag: da };
  }

  // ---------- Kopieren, Teilen, Einfügen (nur im Browser) ----------
  function nav() { return wurzel.navigator || {}; }
  function kannKopieren() { var c = nav().clipboard; return !!(c && c.writeText); }
  function kannEinfuegen() { var c = nav().clipboard; return !!(c && c.readText); }
  function kannTeilen() { return typeof nav().share === "function"; }
  // → Promise mit true (kopiert) oder false (dann die Frage markieren und von Hand kopieren lassen)
  function kopieren(t) {
    if (!kannKopieren()) return Promise.resolve(false);
    return nav().clipboard.writeText(String(t)).then(function () { return true; }, function () { return false; });
  }
  // → Promise mit "geteilt", "abgebrochen" oder "fehler" (dann „Kopieren“ anbieten)
  // o = { dateien: [File] (z. B. ein Übersichtsbild), nativ: function (text) für eine eigene Brücke der Android-App }
  function teilen(t, o) {
    o = o || {};
    if (typeof o.nativ === "function") {
      try { o.nativ(String(t)); return Promise.resolve("geteilt"); } catch (e) { return Promise.resolve("fehler"); }
    }
    if (!kannTeilen()) return Promise.resolve("fehler");
    var daten = { text: String(t) };
    if (o.dateien && o.dateien.length) daten.files = o.dateien;
    try {
      return nav().share(daten).then(function () { return "geteilt"; }, function (e) { return e && e.name === "AbortError" ? "abgebrochen" : "fehler"; });
    } catch (e) { return Promise.resolve("fehler"); }
  }
  // → Promise mit dem Text der Zwischenablage; ohne Zugriff ein Fehler mit verständlicher Meldung (KEIN_ZUGRIFF)
  function einfuegen() {
    if (!kannEinfuegen()) return Promise.reject(new Error(KEIN_ZUGRIFF));
    return nav().clipboard.readText().then(function (t) { return String(t || ""); }, function () { throw new Error(KEIN_ZUGRIFF); });
  }

  // ---------- Antwort per Teilen zurück (seit 1.1.0) ----------
  // Der Nutzer kann die Antwort in der KI-App über „Teilen“ an die App schicken, statt sie zu kopieren. Bis sie ankommt,
  // kann das Handy die App neu gestartet haben: deshalb merkt sich die App beim Kopieren oder Teilen, wofür die Frage war.
  var SCHLUESSEL = "imagicosmos.ki.auftrag";
  var NUR_LINK = "Die KI-App hat nur einen Link zum Chat geteilt, nicht die Antwort. Bitte in der KI-App die Antwort selbst lange antippen und „Kopieren“ oder „Teilen“ wählen.";
  // Betreff, den KI-Apps beim Teilen mitschicken, bzw. was von einem geteilten Chat-Link übrig bleibt
  var KI_NAMEN = /^(?:chatgpt|claude|gemini|google gemini|copilot|microsoft copilot|perplexity|mistral|le chat|deepseek|grok)$/i;
  var LEER = "Es ist kein Text angekommen. Bitte die Antwort in der KI-App kopieren und hier einfügen.";
  // Links, die KI-Apps über ihren Teilen-Knopf verschicken (nur ein Verweis auf den Chat, nicht die Antwort)
  var CHAT_LINKS = /^https?:\/\/(?:www\.)?(?:chatgpt\.com\/(?:share|s|c)\/|chat\.openai\.com\/(?:share|c)\/|claude\.ai\/(?:share|chat)\/|g\.co\/gemini\/share\/|share\.gemini\.google\/|gemini\.google\.com\/(?:share|app)\/|copilot\.microsoft\.com\/(?:shares|chats)\/|(?:www\.)?perplexity\.ai\/search\/|chat\.mistral\.ai\/chat\/|chat\.deepseek\.com\/(?:share|a\/chat)\/|grok\.com\/(?:share|chat)\/|x\.com\/i\/grok\/share\/)/i;

  // Seit 1.1.1 (28.11.2026, Handy-Test Imagiclique: Gemini teilt nur „share.gemini.google/…“): auch Links auf andere Adressen dieser
  // Anbieter gelten als Chat-Link, damit eine neue Adresse nicht als gewöhnlicher Link in einem Statustext landet. Erkannt am Namen
  // im Rechnernamen; Links mit einem anderen Rechnernamen (z. B. eine Wikipedia-Seite über „Gemini“) bleiben gewöhnliche Links.
  var KI_RECHNER = /(?:^|\.)(?:chatgpt\.com|openai\.com|claude\.ai|gemini\.google(?:\.com)?|bard\.google\.com|copilot\.microsoft\.com|perplexity\.ai|mistral\.ai|deepseek\.com|grok\.com)$/i;
  function chatLink(l) {
    var s = String(l || "");
    if (CHAT_LINKS.test(s)) return true;
    var m = /^https?:\/\/([^\/?#:\s]+)/i.exec(s);
    return !!(m && KI_RECHNER.test(m[1].toLowerCase()));
  }

  function speicherVon(o) {
    if (o && o.speicher) return o.speicher;
    try { return wurzel.localStorage || null; } catch (e) { return null; }
  }
  function schluesselVon(o) { return (o && o.schluessel) || SCHLUESSEL; }
  function jetztVon(o) { return o && typeof o.jetzt === "number" ? o.jetzt : Date.now(); }
  // merkt sich, wofür die Frage war (daten = beliebige Angaben der App, z. B. { wer: "e", tag: "…", aufgabe: "…" }) → true/false
  // o = { schluessel (Apps auf derselben Adresse: eigenen nehmen), speicher (statt localStorage), jetzt (Zeit in ms) }
  function auftragMerken(daten, o) {
    var sp = speicherVon(o);
    if (!sp) return false;
    try { sp.setItem(schluesselVon(o), JSON.stringify({ zeit: jetztVon(o), daten: daten == null ? null : daten })); return true; } catch (e) { return false; }
  }
  // → die gemerkten Angaben, solange sie nicht älter als o.maxMinuten (60) sind, sonst null (ein zu alter Auftrag wird gelöscht)
  function offenerAuftrag(o) {
    var sp = speicherVon(o), roh = null;
    if (!sp) return null;
    try { roh = JSON.parse(sp.getItem(schluesselVon(o)) || "null"); } catch (e) { roh = null; }
    if (!roh || typeof roh.zeit !== "number") return null;
    var alter = jetztVon(o) - roh.zeit, max = ((o && o.maxMinuten) || 60) * 60000;
    if (alter < 0 || alter > max) { auftragErledigt(o); return null; }
    return roh.daten;
  }
  function auftragErledigt(o) {
    var sp = speicherVon(o);
    if (sp) try { sp.removeItem(schluesselVon(o)); } catch (e) { /* egal */ }
  }

  // nimmt, was eine KI-App geteilt hat: Text oder { titel|title, text, link|url } (Teilen-Ziel im Browser, Android-Hülle)
  // → { art: "antwort" | "link" | "leer", text, objekt (Antwort-Objekt wie objekt() oder null), link, meldung }
  function geteiltLesen(eingang) {
    var e = eingang == null ? {} : typeof eingang === "object" ? eingang : { text: eingang };
    var teile = [e.titel != null ? e.titel : e.title, e.text, e.link != null ? e.link : e.url]
      .map(function (x) { return x == null ? "" : String(x).slice(0, MAX_EINGABE).replace(/\r/g, "").trim(); })   // begrenzt: schützt vor Hängern
      .filter(function (x, i) { return x && !(i === 0 && KI_NAMEN.test(x)); });   // Betreff „ChatGPT“ o. Ä. weglassen
    // ein Teil, der schon in einem anderen steht (z. B. Betreff = Anfang des Textes), zählt nicht doppelt
    teile = teile.filter(function (t, i) { return !teile.some(function (u, j) { return j !== i && u.length > t.length && u.indexOf(t) >= 0; }) && teile.indexOf(t) === i; });
    var links = [], gesamt = teile.join("\n\n");
    gesamt.replace(/https?:\/\/[^\s<>"'„“”]+/g, function (l) { links.push(satzzeichenWeg(l)); return l; });
    // Chat-Links entfernen, andere Links (z. B. Quellen in der Antwort) bleiben stehen
    var rest = gesamt.replace(/https?:\/\/[^\s<>"'„“”]+/g, function (l) { return chatLink(l) ? "" : l; })
      .split("\n").map(rechtsKuerzen).join("\n")
      .replace(/\n{3,}/g, "\n\n").trim();
    // was nach dem Entfernen nur noch aus Satzzeichen oder dem Namen der KI-App besteht, ist kein Text
    // ebenso ein kurzer Begleitsatz neben einem Chat-Link („Schau dir diesen Chat an“)
    var ohneLink = rest.replace(/https?:\/\/\S+/g, "").replace(/[\s\-–—:|·•]+/g, " ").trim();
    var mitChat = links.some(function (l) { return chatLink(l); });
    if (!ohneLink || (mitChat && ohneLink.length < 80 && !jsonFinden(rest)) || KI_NAMEN.test(ohneLink)) {
      var chat = links.filter(function (l) { return chatLink(l); })[0];
      if (links.length) return { art: "link", text: "", objekt: null, link: chat || links[0], meldung: NUR_LINK };
      return { art: "leer", text: "", objekt: null, link: "", meldung: LEER };
    }
    var t = rest.slice(0, 20000);
    return { art: "antwort", text: t, objekt: objekt(t), link: links.filter(function (l) { return chatLink(l); })[0] || "", meldung: "" };
  }

  // ---------- Direkt senden über den eigenen Server (seit 1.2.0) ----------
  // Schickt { auftrag, ...o.daten } als JSON per POST an o.adresse (Standard "/api/v1/ki/anfrage", Route aus pc-ki).
  // o = { adresse, kopf: { "X-<App>-Zeichen": … }, daten, signal (AbortController), fetch (eigene Funktion, Tests) }
  // → Promise, wird nie abgelehnt: { ok: true, text, ergebnis } oder { ok: false, fehler, status, abgebrochen }
  var NICHT_ERREICHBAR = "Das Studio antwortet nicht. Läuft es noch?";
  function direktSenden(auftrag, o) {
    o = o || {};
    var holen = o.fetch || (typeof wurzel.fetch === "function" ? wurzel.fetch.bind(wurzel) : null);
    if (!holen) return Promise.resolve({ ok: false, fehler: NICHT_ERREICHBAR, status: 0, abgebrochen: false });
    var daten = Object.assign({}, o.daten || {}, { auftrag: String(auftrag == null ? "" : auftrag) });
    var optionen = { method: "POST", headers: Object.assign({ "Content-Type": "application/json" }, o.kopf || {}), body: JSON.stringify(daten) };
    if (o.signal) optionen.signal = o.signal;
    var weg;
    try { weg = Promise.resolve(holen(o.adresse || "/api/v1/ki/anfrage", optionen)); } catch (e) { weg = Promise.reject(e); }
    return weg.then(function (r) {
      return Promise.resolve().then(function () { return r.json(); }).catch(function () { return {}; }).then(function (j) {
        j = j && typeof j === "object" ? j : {};
        if (!r.ok) return { ok: false, fehler: String(j.fehler || j.detail || ("Fehler " + r.status)), status: r.status, abgebrochen: false };
        return { ok: true, text: typeof j.text === "string" ? j.text : "", ergebnis: j };
      });
    }, function (e) {
      var ab = !!(e && e.name === "AbortError");
      return { ok: false, fehler: ab ? "Abgebrochen." : NICHT_ERREICHBAR, status: 0, abgebrochen: ab };
    });
  }

  var api = {
    VERSION: VERSION, KEIN_ZUGRIFF: KEIN_ZUGRIFF,
    jsonFinden: jsonFinden, objekt: objekt, klein: klein, text: text, liste: liste, antwortForm: antwortForm, alsText: alsText,
    zeilenRetten: zeilenRetten,
    kannKopieren: kannKopieren, kannEinfuegen: kannEinfuegen, kannTeilen: kannTeilen, kopieren: kopieren, teilen: teilen, einfuegen: einfuegen,
    NUR_LINK: NUR_LINK, LEER: LEER, auftragMerken: auftragMerken, offenerAuftrag: offenerAuftrag, auftragErledigt: auftragErledigt,
    geteiltLesen: geteiltLesen, istChatLink: chatLink, direktSenden: direktSenden,
    antwortLesen: antwortLesen, textFormLesen: textFormLesen, textForm: textForm, TEXTE: TEXTE, schritte: schritte,
    fachwoerter: fachwoerter
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  wurzel.ImagicosmosKi = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
