// Baustein „neuigkeiten“ – was in jeder Fassung einer App neu ist, gleich in allen Apps. Auftrag #74 (Mario, 30.11.2026),
// herausgelöst aus Imagiclique (dort seit 20.11.2026). Quelle: Repo imagicosmos/bausteine, neuigkeiten/neuigkeiten.js.
// In den Apps eine Kopie: NICHT VON HAND ÄNDERN.
//
// Eine Datei je App, neuigkeiten.json (Format „imagineuigkeiten“ 1), liegt bei der App (also auch offline und in der APK).
// Der Baustein bringt mit:
//   - die Seite „Neuigkeiten“ (Menü ⋮) mit allen freigegebenen Einträgen; Texte nur per textContent,
//   - die einmalige Anzeige nach einem Update (Einträge seit der zuletzt gesehenen Fassung, Merker je App; erster Start nichts),
//   - die Prüfung der Datei, den Schritt für die Freigabe (Fassung und Datum in den Eintrag „neu“) und das HTML für die
//     Webseite. Diese drei auch als Befehl für die Werkzeuge der Projekte:
//       node bausteine/neuigkeiten.js pruefen  <neuigkeiten.json> [app]
//       node bausteine/neuigkeiten.js freigabe <neuigkeiten.json> <fassung> [JJJJ-MM-TT]
//       node bausteine/neuigkeiten.js html     <neuigkeiten.json> [ausgabe.html]
// Die Rechenteile laufen auch unter Node.js (Tests), die Seite nur im Browser. Ohne fremden Code.
(function (wurzel) {
  "use strict";

  var VERSION = "1.0.0";
  var FORMAT = "imagineuigkeiten";
  var ARTEN = { neu: "Neu", besser: "Besser", behoben: "Behoben" };
  var MONATE = ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"];
  var NOCH_NICHT = "neu";      // "version": "neu" = noch nicht freigegeben, nirgends zeigen

  // --- Rechenteile (auch unter Node.js) ----------------------------------------------------------------

  // Fassungsnummer lesen: "1.0.265", "1.0.265 · 29.11.2026 10:00 (abc1234)", "v0.1.30", { nummer | fassung | version }
  // → [1, 0, 265] oder null (Platzhalter "@@VERSION@@", lokale Testfassung, nur ein Datum, "neu", nichts)
  function fassungNr(v) {
    if (v && typeof v === "object" && !Array.isArray(v)) v = v.nummer || v.fassung || v.version;
    if (Array.isArray(v)) return v.length === 3 && v.every(function (x) { return typeof x === "number"; }) ? v.slice() : null;
    var t = String(v == null ? "" : v).trim();
    if (/^\d{1,2}\.\d{1,2}\.\d{4}(?!\d)/.test(t)) return null;   // nur ein Datum wie „29.11.2026“, keine Fassung
    var m = /^v?(\d+)\.(\d+)\.(\d+)(?![.\d])/.exec(t);
    return m ? [+m[1], +m[2], +m[3]] : null;
  }
  function vergleichen(a, b) { return a[0] - b[0] || a[1] - b[1] || a[2] - b[2]; }
  function nrText(n) { return n ? n.join(".") : ""; }

  // Nur die freigegebenen Einträge (ohne "version": "neu")
  function freigegeben(daten) {
    return ((daten && daten.eintraege) || []).filter(function (e) { return e && e.version !== NOCH_NICHT; });
  }

  // "2026-11-20" → "20. November 2026" ("" bei anderem Format)
  function datumText(iso) {
    var m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(String(iso || ""));
    if (!m || +m[2] < 1 || +m[2] > 12) return "";
    return (+m[3]) + ". " + MONATE[+m[2] - 1] + " " + m[1];
  }

  // Überschrift eines Eintrags: { titel: "Fassung 1.0.149", zusatz: "20. November 2026" }
  // titel = eigener Titel, sonst "Fassung …", ohne Nummer ohneNummer (Standard „Web-App“, wie in Imagiclique)
  function kopf(e, ohneNummer) {
    var titel = e.titel || (e.version ? "Fassung " + e.version : (ohneNummer || "Web-App"));
    var zusatz = [e.titel && e.version ? e.version : "", datumText(e.datum)].filter(Boolean).join(" · ");
    return { titel: titel, zusatz: zusatz };
  }
  function artVon(p) { return ARTEN[p && p.art] ? p.art : "neu"; }

  // Prüft die Datei (Objekt oder JSON-Text). app: erwartete Kennung (freiwillig). → Liste der Fehler (leer = in Ordnung)
  function pruefen(daten, app) {
    var f = [];
    if (typeof daten === "string") {
      try { daten = JSON.parse(daten); } catch (e) { return ["Die Datei ist kein gültiges JSON: " + e.message]; }
    }
    if (!daten || typeof daten !== "object") return ["Die Datei ist leer."];
    if (daten.format !== FORMAT || daten.version !== 1) f.push("Format muss \"" + FORMAT + "\" mit \"version\": 1 sein.");
    if (typeof daten.app !== "string" || !/^[a-z0-9-]+$/.test(daten.app)) f.push("\"app\" fehlt (kleine Buchstaben, z. B. \"imagicoll\").");
    else if (app && daten.app !== app) f.push("\"app\" ist \"" + daten.app + "\", erwartet \"" + app + "\".");
    var ein = Array.isArray(daten.eintraege) ? daten.eintraege : null;
    if (!ein || !ein.length) { f.push("Es gibt keine Einträge (\"eintraege\")."); return f; }
    var neu = ein.filter(function (e) { return e && e.version === NOCH_NICHT; }).length;
    if (neu > 1) f.push("Höchstens ein Eintrag mit \"version\": \"neu\".");
    if (neu && ein[0].version !== NOCH_NICHT) f.push("Der Eintrag \"neu\" muss ganz oben stehen.");
    ein.forEach(function (e, i) {
      var wo = "Eintrag " + (i + 1) + (e && e.version ? " (" + e.version + ")" : "");
      if (!e || typeof e !== "object") { f.push(wo + ": kein Eintrag."); return; }
      if (!(e.version === null || e.version === NOCH_NICHT || (typeof e.version === "string" && /^\d+\.\d+\.\d+$/.test(e.version))))
        f.push(wo + ": \"version\" muss eine Fassung wie \"1.0.149\", \"neu\" oder null sein.");
      if (!datumText(e.datum)) f.push(wo + ": \"datum\" muss JJJJ-MM-TT sein.");
      if (e.titel != null && typeof e.titel !== "string") f.push(wo + ": \"titel\" muss Text sein.");
      if (!Array.isArray(e.punkte) || !e.punkte.length) { f.push(wo + ": keine Punkte."); return; }
      if (e.punkte.length > 5 && fassungNr(e.version)) f.push(wo + ": höchstens fünf Punkte je Fassung.");
      e.punkte.forEach(function (p, k) {
        var pw = wo + ", Punkt " + (k + 1);
        if (!p || !ARTEN[p.art]) f.push(pw + ": \"art\" muss neu, besser oder behoben sein.");
        if (!p || typeof p.text !== "string" || p.text.trim().length < 6) { f.push(pw + ": Text fehlt oder ist zu kurz."); return; }
        if (/\.(js|json|html|css|py|cmd|mjs)\b|\w+\(\)|#\d+|Handy-Test|Baustein/.test(p.text))
          f.push(pw + ": keine Datei-, Funktions- oder Issue-Namen („" + p.text.slice(0, 50) + "…“).");
      });
    });
    var frei = freigegeben(daten), mitNr = frei.filter(function (e) { return fassungNr(e.version); });
    for (var i = 1; i < mitNr.length; i++)
      if (vergleichen(fassungNr(mitNr[i - 1].version), fassungNr(mitNr[i].version)) <= 0)
        f.push("Fassungen müssen absteigen (neueste oben): " + mitNr[i - 1].version + " vor " + mitNr[i].version + ".");
    for (var j = 1; j < frei.length; j++)
      if (String(frei[j - 1].datum) < String(frei[j].datum)) f.push("Datum muss absteigen (neueste oben): " + frei[j - 1].datum + " vor " + frei[j].datum + ".");
    return f;
  }

  // Freigabe: im Eintrag "version": "neu" die Fassung und das Datum einsetzen. Die Schreibweise der Datei bleibt erhalten.
  // text = Inhalt der Datei; → { text, gesetzt: true|false, hinweis }
  function freigeben(text, fassung, datum) {
    if (!/^\d+\.\d+\.\d+$/.test(String(fassung || ""))) throw new Error("neuigkeiten: Fassung wie 1.0.149 nötig, nicht „" + fassung + "“");
    datum = datum || heute();
    if (!datumText(datum)) throw new Error("neuigkeiten: Datum JJJJ-MM-TT nötig, nicht „" + datum + "“");
    var daten = JSON.parse(text);
    var oben = daten.eintraege && daten.eintraege[0];
    if (!oben || oben.version !== NOCH_NICHT) {
      var schon = freigegeben(daten).some(function (e) { return e.version === fassung; });
      return { text: text, gesetzt: false, hinweis: schon ? "" : "neuigkeiten.json hat keinen Eintrag für " + fassung + " (und keinen mit \"version\": \"neu\")." };
    }
    var neu = text.replace(/"version"\s*:\s*"neu"(\s*,\s*)"datum"\s*:\s*"[^"]*"/, function (g, zwischen) {
      return "\"version\": \"" + fassung + "\"" + zwischen + "\"datum\": \"" + datum + "\"";
    });
    var probe = neu !== text ? JSON.parse(neu) : null;
    if (!probe || probe.eintraege[0].version !== fassung) {   // andere Reihenfolge der Felder: neu schreiben
      oben.version = fassung; oben.datum = datum;
      neu = JSON.stringify(daten, null, 2) + "\n";
    }
    return { text: neu, gesetzt: true, hinweis: "" };
  }
  function heute() {
    var d = new Date(), z = function (n) { return (n < 10 ? "0" : "") + n; };
    return d.getFullYear() + "-" + z(d.getMonth() + 1) + "-" + z(d.getDate());
  }

  // HTML für die Webseite: je Fassung <h2 id="v…">…</h2> und die Liste, wie bisher auf imagiclique.de (Klassen neu-punkte, neu-art).
  // → { html, neueste: "1.0.149" | "", datum: "2026-11-20" | "" } (neueste und datum: für Knopf „laden“ und Sitemap)
  function webseite(daten, o) {
    o = o || {};
    var frei = freigegeben(daten);
    var bloecke = frei.map(function (e) {
      var k = kopf(e, o.ohneNummer);
      var punkte = (e.punkte || []).map(function (p) {
        var art = artVon(p);
        return "  <li><span class=\"neu-art " + art + "\">" + ARTEN[art] + "</span> " + schuetzen(p.text) + "</li>";
      }).join("\n");
      var anker = e.version ? " id=\"v" + schuetzen(e.version) + "\"" : "";
      return "<h2" + anker + ">" + schuetzen(k.titel) + " <small>" + schuetzen(k.zusatz) + "</small></h2>\n<ul class=\"neu-punkte\">\n" + punkte + "\n</ul>";
    });
    var neueste = frei.filter(function (e) { return fassungNr(e.version); })[0];
    return { html: bloecke.join("\n"), neueste: neueste ? neueste.version : "", datum: frei.length ? frei[0].datum : "" };
  }
  function schuetzen(s) {   // wie Pythons html.escape
    return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#x27;");
  }

  // Nach einem Update: was ist zu tun? jetzt = Fassung der App, gesehen = Merker, hatteStand = App wurde schon benutzt.
  // → "nichts" (lokale Testfassung, gleiche oder ältere Fassung), "merken" (erster Start: nur merken), "zeigen" (Datei laden, seit() zeigen)
  function nachUpdateEntscheiden(jetzt, gesehen, hatteStand) {
    var j = fassungNr(jetzt), g = fassungNr(gesehen);
    if (!j) return "nichts";
    if (g) return vergleichen(j, g) > 0 ? "zeigen" : "nichts";
    return hatteStand ? "zeigen" : "merken";
  }
  // Einträge, die nach einem Update gezeigt werden: alle nach „gesehen“ bis „jetzt“. Ohne Merker (alter Stand): nur der neueste bis „jetzt“.
  function seit(eintraege, jetzt, gesehen) {
    var j = fassungNr(jetzt), g = fassungNr(gesehen);
    if (!j) return [];
    var bis = (eintraege || []).filter(function (e) { var n = e && e.version !== NOCH_NICHT && fassungNr(e.version); return n && vergleichen(n, j) <= 0; });
    return g ? bis.filter(function (e) { return vergleichen(fassungNr(e.version), g) > 0; }) : bis.slice(0, 1);
  }

  // --- Im Browser ------------------------------------------------------------------------------------

  function el(art, klasse, text) {
    var e = wurzel.document.createElement(art);
    if (klasse) e.className = klasse;
    if (text != null) e.textContent = text;
    return e;
  }

  // Einträge in ein Element schreiben: je Fassung <h3 class="neu-fassung"> und <ul class="neu-punkte"> (wie in Imagiclique)
  function liste(ziel, eintraege, o) {
    o = o || {};
    ziel.textContent = "";
    (eintraege || []).forEach(function (e) {
      var k = kopf(e, o.ohneNummer);
      var h = el("h3", "neu-fassung", k.titel);
      if (k.zusatz) h.appendChild(el("small", null, " · " + k.zusatz));
      var ul = el("ul", "neu-punkte");
      (e.punkte || []).forEach(function (p) {
        var li = el("li"), art = artVon(p);
        li.appendChild(el("span", "neu-art " + art, ARTEN[art]));
        li.appendChild(el("span", null, String(p.text == null ? "" : p.text)));
        ul.appendChild(li);
      });
      ziel.appendChild(h); ziel.appendChild(ul);
    });
    return ziel;
  }

  var SVG = "http://www.w3.org/2000/svg";
  function zurueckSymbol() {
    var s = wurzel.document.createElementNS(SVG, "svg");
    s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("width", "24"); s.setAttribute("height", "24"); s.setAttribute("aria-hidden", "true");
    var p = wurzel.document.createElementNS(SVG, "path");
    p.setAttribute("d", "M15 5l-7 7 7 7"); p.setAttribute("fill", "none"); p.setAttribute("stroke", "currentColor");
    p.setAttribute("stroke-width", "2.2"); p.setAttribute("stroke-linecap", "round"); p.setAttribute("stroke-linejoin", "round");
    s.appendChild(p);
    return s;
  }

  // Eigene Seite im Aussehen der Seiten „Über“ und „Hilfe“ (Klassen des Bausteins menue: im-seite, im-kopf, im-inhalt …)
  function seiteBauen(o) {
    var d = wurzel.document;
    var s = el("section", "im-seite nk-seite");
    s.id = "nk-seite"; s.hidden = true; s.setAttribute("aria-label", "Neuigkeiten");
    var k = el("header", "im-kopf"), kw = el("div", "im-wrap");
    var zurueck = el("button", "im-ibtn"); zurueck.type = "button"; zurueck.setAttribute("aria-label", "Zurück"); zurueck.appendChild(zurueckSymbol());
    var titel = el("h2", null, "Neuigkeiten");
    kw.appendChild(zurueck); kw.appendChild(titel); k.appendChild(kw); s.appendChild(k);
    var inhalt = el("div", "im-inhalt"), innen = el("div", "im-wrap");
    var lead = el("p", "nk-lead"), box = el("div", "nk-liste");
    innen.appendChild(lead); innen.appendChild(box);
    if (o.seite) {
      var adr = String(o.seite).replace(/^https?:\/\//, "").replace(/\/$/, "");
      innen.appendChild(el("p", "nk-hinweis", "Alle Änderungen stehen auch auf " + adr + " unter „Neuigkeiten“."));
    }
    var fuss = el("div", "nk-fuss"), weiter = el("button", "ds-knopf nk-weiter", "Weiter"); weiter.type = "button";
    fuss.appendChild(weiter); innen.appendChild(fuss);
    inhalt.appendChild(innen); s.appendChild(inhalt);
    d.body.appendChild(s);
    return { seite: s, zurueck: zurueck, weiter: weiter, titel: titel, lead: lead, liste: box, inhalt: inhalt };
  }

  // Einrichten in einer App.
  // o = {
  //   app: "imagicoll",                  Kennung (Merker „<app>.neuGesehen“, Prüfung der Datei)
  //   name: "Imagicoll",                 für die Texte („Neu in Imagicoll“)
  //   fassung: FASSUNG,                  Versionsangabe der App ("@@VERSION@@" = lokale Testfassung: keine Anzeige nach Update)
  //   datei?: "neuigkeiten.json",        Adresse der Datei
  //   seite?: "https://imagicoll.de/",   Webseite (Hinweis unten auf der Seite)
  //   merker?: "imagiclique.neuGesehen", eigener Name des Merkers (Imagiclique behält seinen alten)
  //   hatteStand?: () => bool,           App wurde vor dieser Fassung schon benutzt (dann ohne Merker: nur die neueste Fassung zeigen)
  //   frei?: () => bool,                 App ist frei für die Anzeige (kein Rundgang, keine andere Seite offen); sonst wird bis 60 s gewartet
  //   ohneNummer?: "Web-App",            Überschrift für Einträge ohne Fassung
  //   anzeige?: { liste, titel, lead, oeffnen() }  eigene Seite der App statt der des Bausteins (Imagiclique)
  //   speicher?: localStorage            (Tests)
  // }
  // → { oeffnen() (alle Einträge, Menü ⋮), nachUpdate() (einmal je Start, z. B. nach der Startanimation), laden(), schliessen(), seite }
  function einrichten(o) {
    o = o || {};
    if (!/^[a-z0-9-]+$/.test(String(o.app || ""))) throw new Error("neuigkeiten: app fehlt (z. B. \"imagicoll\")");
    var name = String(o.name || o.app);
    var merker = o.merker || (o.app + ".neuGesehen");
    var speicher = o.speicher || (function () { try { return wurzel.localStorage; } catch (e) { return null; } })();
    var lies = function (k) { try { return speicher ? speicher.getItem(k) : null; } catch (e) { return null; } };
    var schreib = function (k, v) { try { if (speicher) speicher.setItem(k, v); } catch (e) { /* privater Modus */ } };
    var daten = null, geprueft = false, offen = false;

    function laden() {
      if (daten) return Promise.resolve(daten);
      return wurzel.fetch(o.datei || "neuigkeiten.json", { cache: "no-cache" }).then(function (r) {
        if (!r.ok) throw new Error("neuigkeiten.json: " + r.status);
        return r.json();
      }).then(function (d) {
        if (!d || !Array.isArray(d.eintraege)) throw new Error("neuigkeiten.json: kein Eintrag");
        daten = d; return d;
      });
    }

    var s = null;
    function seite() {
      if (s || o.anzeige) return s;
      s = seiteBauen(o);
      var zu = function () { schliessen(); };
      s.zurueck.addEventListener("click", zu); s.weiter.addEventListener("click", zu);
      wurzel.addEventListener("popstate", function () { if (offen) { s.seite.hidden = true; offen = false; } });
      return s;
    }
    function zeigen(eintraege, titel, lead) {
      if (o.anzeige) {
        liste(o.anzeige.liste, eintraege, o);
        if (o.anzeige.titel) o.anzeige.titel.textContent = titel;
        if (o.anzeige.lead) o.anzeige.lead.textContent = lead;
        o.anzeige.oeffnen();
        return;
      }
      seite();
      liste(s.liste, eintraege, o);
      s.titel.textContent = titel; s.lead.textContent = lead; s.seite.setAttribute("aria-label", titel);
      if (!offen) { offen = true; if (wurzel.history) wurzel.history.pushState({ neuigkeiten: 1 }, ""); }
      s.seite.hidden = false; s.inhalt.scrollTop = 0;
      s.weiter.focus && s.weiter.focus({ preventScroll: true });
    }
    function schliessen() { if (offen && wurzel.history) wurzel.history.back(); else if (offen) { s.seite.hidden = true; offen = false; } }

    function oeffnen() {
      return laden().then(function (d) {
        zeigen(freigegeben(d), "Neuigkeiten", "Was sich in " + name + " verändert hat – das Neueste oben.");
        return true;
      }).catch(function () {
        zeigen([], "Neuigkeiten", "Die Neuigkeiten ließen sich nicht laden. Bitte später noch einmal versuchen.");
        return false;
      });
    }

    // Einmal je Start. → Promise mit den gezeigten Einträgen ([] = nichts gezeigt)
    function nachUpdate() {
      if (geprueft) return Promise.resolve([]);
      geprueft = true;
      var jetzt = fassungNr(o.fassung), alt = lies(merker);
      var hatte = false; try { hatte = typeof o.hatteStand === "function" ? !!o.hatteStand() : false; } catch (e) { hatte = false; }
      var was = nachUpdateEntscheiden(jetzt, alt, hatte);
      var merken = function () { schreib(merker, nrText(jetzt)); };
      if (was === "nichts") return Promise.resolve([]);
      if (was === "merken") { merken(); return Promise.resolve([]); }
      return laden().then(function (d) {
        var neu = seit(d.eintraege, jetzt, alt);
        if (!neu.length) { merken(); return []; }
        return warten().then(function (ok) {
          if (!ok) return [];                    // beim nächsten Start noch einmal
          merken();
          var altNr = fassungNr(alt);
          zeigen(neu, "Neu in " + name, altNr ? "Seit deiner letzten Fassung (" + nrText(altNr) + ") ist das dazugekommen:" : "Das ist in dieser Fassung neu:");
          return neu;
        });
      }).catch(function () { return []; });      // ohne Datei: beim nächsten Start noch einmal
    }
    function warten() {
      var frei = function () { try { return typeof o.frei === "function" ? !!o.frei() : true; } catch (e) { return true; } };
      return new Promise(function (fertig) {
        var n = 0;
        (function schau() {
          if (frei()) return fertig(true);
          if (++n > (o.wartenSekunden == null ? 60 : o.wartenSekunden)) return fertig(false);
          wurzel.setTimeout(schau, 1000);
        })();
      });
    }

    return {
      oeffnen: oeffnen, nachUpdate: nachUpdate, laden: laden, schliessen: schliessen,
      get seite() { return seite() ? s.seite : null; },
      get offen() { return offen; },
      merker: merker,
    };
  }

  // --- Befehl für die Werkzeuge der Projekte (nur Node.js) ---------------------------------------------
  function befehl(argumente, aus, fehler) {
    var fs = require("fs");
    var was = argumente[0], datei = argumente[1];
    var hilfe = "Aufruf: node neuigkeiten.js pruefen <datei> [app] | freigabe <datei> <fassung> [JJJJ-MM-TT] | html <datei> [ausgabe]";
    if (!datei || ["pruefen", "freigabe", "html"].indexOf(was) < 0) { fehler(hilfe); return 2; }
    var text;
    try { text = fs.readFileSync(datei, "utf8").replace(/^﻿/, ""); } catch (e) { fehler("Datei nicht lesbar: " + datei); return 2; }
    if (was === "pruefen") {
      var f = pruefen(text, argumente[2]);
      if (f.length) { fehler(" Neuigkeiten: " + f.length + " Fehler in " + datei + ":"); f.forEach(function (x) { fehler("  - " + x); }); return 1; }
      aus(" Neuigkeiten: " + datei + " in Ordnung.");
      return 0;
    }
    if (was === "freigabe") {
      var r;
      try { r = freigeben(text, argumente[2], argumente[3]); } catch (e) { fehler(e.message); return 2; }
      if (r.gesetzt) { fs.writeFileSync(datei, r.text, "utf8"); aus(" " + datei + ": Eintrag „neu“ ist jetzt " + argumente[2] + "."); }
      else if (r.hinweis) aus(" Hinweis: " + r.hinweis);
      return 0;
    }
    var w = webseite(JSON.parse(text));
    if (argumente[2]) fs.writeFileSync(argumente[2], w.html, "utf8"); else aus(w.html);
    return 0;
  }

  var api = {
    VERSION: VERSION, FORMAT: FORMAT, ARTEN: ARTEN,
    fassungNr: fassungNr, vergleichen: vergleichen, freigegeben: freigegeben, datumText: datumText, kopf: kopf,
    pruefen: pruefen, freigeben: freigeben, webseite: webseite, nachUpdateEntscheiden: nachUpdateEntscheiden, seit: seit,
    liste: liste, einrichten: einrichten, befehl: befehl,
  };
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
    if (typeof require !== "undefined" && require.main === module) {
      process.exitCode = befehl(process.argv.slice(2), function (t) { process.stdout.write(t + "\n"); }, function (t) { process.stderr.write(t + "\n"); });
    }
  }
  wurzel.ImagicosmosNeuigkeiten = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
