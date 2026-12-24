// Baustein „ortsinfo“ – Infos zum Ort aus der deutschsprachigen Wikipedia: Einträge in der Nähe einer Position oder
// zu einem Namen, kurz gefasst, mit Entfernung und Quelle.
//
// Datenschutz: Übertragen wird nur der Name ODER die Position – nie Fotos, Texte oder anderes. Ohne Absender-Adresse
// (kein Referrer) und ohne Cookies. Die App fragt nur auf Knopfdruck und sagt vorher, was übertragen wird.
// Die Texte der Wikipedia stehen unter CC BY-SA: Wer einen Auszug übernimmt, nennt die Quelle (alsText).
//
// Zusammengeführt am 17.11.2026 aus Imagiclique (app/index.html, „Infos zum Ort“) und Imagicruise (studio/ortsinfo.js).
// Ab 1.2.0: fertiges Blatt „📍 Infos zum Ort“ zum Einbauen (blatt, Aussehen in orts-info.css), Karte #164.
// Im Browser: window.ImagicosmosOrtsInfo. Unter Node (Tests): require(); das Blatt nur im Browser.
(function (wurzel) {
  "use strict";
  var VERSION = "1.2.0";
  var WIKI = "https://de.wikipedia.org/w/api.php?format=json&origin=*&action=query" +
    "&prop=coordinates%7Cdescription%7Cextracts&exintro=1&explaintext=1&exsentences=3&exlimit=10&colimit=10";
  var LIZENZ = "Texte: Wikipedia, Lizenz CC BY-SA.";
  var FEHLER = "Die Wikipedia ist gerade nicht erreichbar (braucht Internet).";
  // Codes an Fehlern (e.code): Störung der Wikipedia, abgebrochen (signal), weder Name noch Position
  var STOERUNG = "wikipedia-stoerung", ABGEBROCHEN = "abgebrochen", OHNE_ANGABE = "ohne-angabe";
  var STOERUNG_TEXT = "Wikipedia antwortet gerade nicht. Bitte später noch einmal versuchen.";
  var OHNE_ANGABE_TEXT = "Bitte einen Namen oder eine Position angeben.";

  function istPosition(was) { return !!was && typeof was.lat === "number" && typeof was.lon === "number" && isFinite(was.lat) && isFinite(was.lon); }
  function name(was) { return String((was && was.name) || "").replace(/\s+/g, " ").trim().slice(0, 120); }
  function zahl(v, std, min, max) { v = Math.round(+v); return isFinite(v) && v > 0 ? Math.min(max, Math.max(min, v)) : std; }

  // was: { name } oder { lat, lon } (der Name hat Vorrang); o = { radius (Meter, 1500), anzahl (8 in der Nähe, 5 beim Namen) }
  function adresse(was, o) {
    o = o || {};
    var n = name(was);
    if (!n && istPosition(was)) {
      return WIKI + "&generator=geosearch&ggsradius=" + zahl(o.radius, 1500, 10, 10000) + "&ggslimit=" + zahl(o.anzahl, 8, 1, 10) +
        "&ggscoord=" + was.lat.toFixed(5) + "%7C" + was.lon.toFixed(5);
    }
    return WIKI + "&generator=search&gsrlimit=" + zahl(o.anzahl, 5, 1, 10) + "&gsrsearch=" + encodeURIComponent(n);
  }
  // Abstand zweier Positionen in Metern (genau genug für einige Kilometer)
  function meter(a, b) {
    var r = Math.PI / 180, x = (b.lon - a.lon) * r * Math.cos((a.lat + b.lat) / 2 * r), y = (b.lat - a.lat) * r;
    return Math.sqrt(x * x + y * y) * 6371000;
  }
  function entfernung(m) { return m < 950 ? Math.round(m / 10) * 10 + " m" : (m / 1000).toFixed(1).replace(".", ",") + " km"; }
  // kürzt auf ganze Sätze (max Zeichen)
  function kuerzen(t, max) {
    max = max || 420;
    t = String(t || "").replace(/\s+/g, " ").trim();
    if (t.length <= max) return t;
    var stueck = t.slice(0, max), ende = Math.max(stueck.lastIndexOf(". "), stueck.lastIndexOf("! "), stueck.lastIndexOf("? "));
    return ende > 80 ? stueck.slice(0, ende + 1) : stueck.replace(/\s+\S*$/, "") + " …";
  }
  // Antwort der Wikipedia → [{ titel, kurz, text, abstand (Meter oder null) }]; mit Position nach Nähe sortiert,
  // sonst in der Reihenfolge der Suche. o = { max (Zeichen je Text, 420) }
  function lesen(antwort, hier, o) {
    o = o || {};
    var seiten = (antwort && antwort.query && antwort.query.pages) || {}, mitOrt = istPosition(hier);
    var liste = Object.keys(seiten).map(function (k) {
      var p = seiten[k] || {}, c = p.coordinates && p.coordinates[0];
      return { titel: String(p.title || ""), kurz: String(p.description || ""), text: kuerzen(p.extract, o.max), nr: p.index || 0,
        abstand: mitOrt && c && typeof c.lat === "number" ? meter(hier, { lat: c.lat, lon: c.lon }) : null };
    }).filter(function (p) { return p.titel && p.text; });
    liste.sort(function (a, b) { return mitOrt ? (a.abstand == null ? 1e9 : a.abstand) - (b.abstand == null ? 1e9 : b.abstand) : a.nr - b.nr; });
    return liste.map(function (p) { return { titel: p.titel, kurz: p.kurz, text: p.text, abstand: p.abstand }; });
  }
  // fragt die Wikipedia → Promise mit der Liste (siehe lesen). Echt leer → []. Bei einer Störung (kein Netz, HTTP-Fehler
  // wie 429/503, Zeitüberschreitung, kaputte Antwort, Fehlermeldung der Wikipedia) wird nach kurzer Pause einmal neu
  // gefragt; scheitert auch das: Fehler mit message FEHLER, code STOERUNG, stoerung true, ursache.
  // o = { radius, anzahl, max, weiter (zweiter Versuch mit diesem Radius, wenn in der Nähe weniger als „mindestens“
  //       Einträge sind; 0 = kein zweiter Versuch), mindestens (3), zeit (ms je Anfrage, 10000), pause (ms vor dem
  //       Neuversuch, 1000), signal (AbortSignal zum Abbrechen), abrufen (statt fetch, für Tests) }
  function suchen(was, o) {
    o = o || {};
    var abrufen = o.abrufen || (wurzel.fetch && wurzel.fetch.bind(wurzel));
    if (!name(was) && !istPosition(was)) {
      var leer = new Error(OHNE_ANGABE_TEXT); leer.code = OHNE_ANGABE; return Promise.reject(leer);
    }
    var hier = name(was) ? null : was, signal = o.signal;
    var zeit = o.zeit == null ? 10000 : Math.max(0, +o.zeit || 0), pause = o.pause == null ? 1000 : Math.max(0, +o.pause || 0);
    function abgebrochen() { var a = new Error("Abgebrochen."); a.name = "AbortError"; a.code = ABGEBROCHEN; return a; }
    function stoerung(grund, ursache) { var s = new Error(grund); s.code = STOERUNG; s.ursache = ursache; return s; }
    // eine Anfrage, mit Zeitgrenze; jede Störung wird zu einem Fehler mit code STOERUNG
    function anfrage(radius) {
      return new Promise(function (fertig, scheitern) {
        if (signal && signal.aborted) { scheitern(abgebrochen()); return; }
        var aus = false, uhr = null, steuer = typeof AbortController === "function" ? new AbortController() : null;
        function ende(f, wert) { if (aus) return; aus = true; if (uhr) clearTimeout(uhr); if (signal) signal.removeEventListener("abort", beiAbbruch); f(wert); }
        function beiAbbruch() { if (steuer) steuer.abort(); ende(scheitern, abgebrochen()); }
        if (signal) signal.addEventListener("abort", beiAbbruch);
        if (zeit > 0) uhr = setTimeout(function () { if (steuer) steuer.abort(); ende(scheitern, stoerung("Zeitüberschreitung nach " + zeit + " ms")); }, zeit);
        var optionen = { referrerPolicy: "no-referrer", credentials: "omit" };
        if (steuer) optionen.signal = steuer.signal;
        Promise.resolve()
          .then(function () { return abrufen(adresse(was, { radius: radius, anzahl: o.anzahl }), optionen); })
          .catch(function (e) { throw stoerung("Netzfehler", e); })
          .then(function (r) {
            if (!r || !r.ok) throw stoerung("HTTP " + (r && r.status));
            return Promise.resolve().then(function () { return r.json(); }).catch(function (e) { throw stoerung("Antwort ist kein JSON", e); });
          })
          .then(function (antwort) {
            if (!antwort || typeof antwort !== "object") throw stoerung("Antwort ist leer oder unbrauchbar");
            if (antwort.error) throw stoerung("Wikipedia meldet: " + (antwort.error.code || antwort.error.info || "Fehler"));
            var seiten = antwort.query && antwort.query.pages, liste = lesen(antwort, hier, o);
            // Seiten da, aber keine einzige mit Text: wahrscheinlich überlastet (Auszüge fehlen) → als Störung neu fragen
            if (!liste.length && seiten && typeof seiten === "object" && Object.keys(seiten).length) {
              var v = stoerung("Seiten ohne Text"); v.verdaechtig = true; v.liste = liste; throw v;
            }
            return liste;
          })
          .then(function (liste) { ende(fertig, liste); }, function (e) { ende(scheitern, e); });
      });
    }
    function warten(ms) {
      return new Promise(function (fertig, scheitern) {
        if (signal && signal.aborted) { scheitern(abgebrochen()); return; }
        var uhr = setTimeout(function () { if (signal) signal.removeEventListener("abort", weg); fertig(); }, ms);
        function weg() { clearTimeout(uhr); scheitern(abgebrochen()); }
        if (signal) signal.addEventListener("abort", weg);
      });
    }
    // bei einer Störung einmal neu fragen (nach kurzer Pause)
    function einmal(radius) {
      return anfrage(radius).catch(function (e1) {
        if (!e1 || e1.code !== STOERUNG) throw e1;
        return warten(pause).then(function () { return anfrage(radius); }).catch(function (e2) {
          if (e2 && e2.verdaechtig && e1.verdaechtig) return e2.liste;   // zweimal ohne Text: dann ist es wohl wirklich so
          throw e2;
        });
      });
    }
    function melden(e) {
      if (e && (e.code === ABGEBROCHEN || e.code === OHNE_ANGABE)) throw e;
      var f = new Error(FEHLER); f.code = STOERUNG; f.stoerung = true; f.ursache = (e && e.ursache) || e; f.grund = e && e.message; throw f;
    }
    return einmal(o.radius).then(function (liste) {
      if (!hier || !o.weiter || liste.length >= (o.mindestens || 3)) return liste;
      // der weitere Umkreis ist nur eine Zugabe: gestört → die ersten Treffer behalten (wenn es welche gibt)
      return einmal(o.weiter).catch(function (e) { if (liste.length && e && e.code === STOERUNG) return liste; throw e; });
    }).catch(melden);
  }
  // Ist das eine Störung der Wikipedia (nicht „nichts gefunden“)? Dann z. B. STOERUNG_TEXT und „Nochmal versuchen“ zeigen.
  function istStoerung(e) { return !!e && e.code === STOERUNG; }
  // So steht ein übernommener Auszug im Text (mit Quelle)
  function alsText(eintrag) { return eintrag.text + " (Quelle: Wikipedia, „" + eintrag.titel + "“)"; }
  // Hinweis vor dem ersten Nachschlagen: was übertragen wird
  function hinweis(was) {
    var n = name(was);
    return "„Infos zum Ort“ fragt die Wikipedia (de.wikipedia.org). Übertragen wird " +
      (n ? "nur der Name „" + n + "“" : "nur die Position") + ", keine Fotos und keine Texte.";
  }

  // ---------------------------------------------------------------------------------------------------------------------
  // Ab 1.2.0 (Karte #164): fertiges Blatt „📍 Infos zum Ort“ zum Einbauen, damit alle Apps gleich aussehen.
  // blattAblauf() ist der Ablauf ohne Anzeige (unter Node testbar), blatt() zeigt ihn im Browser als Fenster (<dialog>).
  var KNOPF_SYMBOL = "📍", KNOPF_NAME = "Infos zum Ort", KNOPF_TEXT = KNOPF_SYMBOL + " " + KNOPF_NAME;
  var LEER_TEXT = "Dazu hat die Wikipedia nichts gefunden.";
  var STANDORT = "standort";   // Code am Fehler, wenn der Standort nicht bestimmt werden konnte
  var STANDORT_VERBOTEN = "Standort nicht erlaubt. Bitte in den Einstellungen freigeben oder nach dem Namen suchen.";
  var STANDORT_FEHLER = "Der Standort konnte nicht bestimmt werden. Du kannst nach dem Namen suchen.";
  var STANDORT_FEHLT = "Dieses Gerät kann den Standort nicht bestimmen. Du kannst nach dem Namen suchen.";

  function standortFehler(text) { var e = new Error(text); e.code = STANDORT; return e; }
  // Standort über die Funktion der App (o.standort → Promise mit { lat, lon }) oder die des Browsers
  function standortHolen(o) {
    var geo = wurzel.navigator && wurzel.navigator.geolocation;
    function umwandeln(e) { return standortFehler(e && e.code === 1 ? STANDORT_VERBOTEN : STANDORT_FEHLER); }
    if (typeof o.standort === "function") {
      return Promise.resolve().then(function () { return o.standort(); }).then(function (p) {
        if (!istPosition(p)) throw standortFehler(STANDORT_FEHLER);
        return { lat: p.lat, lon: p.lon };
      }, function (e) { throw (e && e.code === STANDORT) ? e : umwandeln(e); });
    }
    if (!geo || !geo.getCurrentPosition) return Promise.reject(standortFehler(STANDORT_FEHLT));
    return new Promise(function (fertig, scheitern) {
      geo.getCurrentPosition(function (pos) { fertig({ lat: pos.coords.latitude, lon: pos.coords.longitude }); },
        function (e) { scheitern(umwandeln(e)); }, { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 });
    });
  }
  function kannStandort(o) { return typeof o.standort === "function" || !!(wurzel.navigator && wurzel.navigator.geolocation); }

  // Ablauf des Blatts ohne Anzeige. anzeigen(zustand) wird bei jeder Änderung gerufen; zustand.art ist
  // "start" | "frage" | "laden" | "treffer" | "leer" | "stoerung" | "fehler", dazu text (und liste bei "treffer").
  // o: wie bei blatt() (ort, zugestimmt, beiZustimmung, beiTreffer, standort, suche, abrufen, ortText)
  function blattAblauf(o, anzeigen) {
    o = o || {}; anzeigen = anzeigen || function () {};
    var zugestimmt = !!o.zugestimmt, wartet = null, letzte = null, steuer = null, nr = 0, zu = false;
    function zeigen(z) { if (!zu) anzeigen(z); }
    function frageText(aufgabe) {
      return hinweis(aufgabe.art === "name" ? aufgabe.was : { lat: 0, lon: 0 }) +
        (typeof o.beiZustimmung === "function" ? " Diese Frage kommt nur einmal." : "");
    }
    function optionen(was, signal) {
      var s = {}, k, mehr = o.suche || {};
      if (!name(was)) s.weiter = 10000;   // in der Nähe: zu wenig gefunden → im Umkreis von 10 km (wie Imagiclique)
      for (k in mehr) if (Object.prototype.hasOwnProperty.call(mehr, k)) s[k] = mehr[k];
      if (o.abrufen) s.abrufen = o.abrufen;
      s.signal = signal;
      return s;
    }
    function ueberschrift(aufgabe, was) {
      if (aufgabe.art === "standort") return "In deiner Nähe:";
      if (aufgabe.art === "name") return "Treffer für „" + name(was) + "“:";
      return name(was) ? "Treffer für „" + name(was) + "“:" : (o.ortText || "In der Nähe des Aufnahmeorts:");
    }
    function ausfuehren(aufgabe) {
      letzte = aufgabe;
      if (steuer) steuer.abort();
      var meins = typeof AbortController === "function" ? new AbortController() : null, id = ++nr;
      steuer = meins;
      function aktuell() { return !zu && id === nr; }
      var wo;
      if (aufgabe.art === "standort") { zeigen({ art: "laden", text: "Bestimme den Standort …" }); wo = standortHolen(o); }
      else wo = Promise.resolve(aufgabe.was);
      return wo.then(function (was) {
        if (!aktuell()) return;
        zeigen({ art: "laden", text: name(was) ? "Suche …" : "Suche Einträge in der Nähe …" });
        return suchen(was, optionen(was, meins && meins.signal)).then(function (liste) {
          if (!aktuell()) return;
          // nach jeder Antwort der Wikipedia (auch leer): die App kann die Einträge weiter nutzen (z. B. in der KI-Frage)
          try { if (typeof o.beiTreffer === "function") o.beiTreffer(liste.slice(), was); } catch (e) { if (wurzel.console) wurzel.console.error(e); }
          if (!liste.length) { zeigen({ art: "leer", text: LEER_TEXT }); return; }
          zeigen({ art: "treffer", text: ueberschrift(aufgabe, was), liste: liste,
            ansage: liste.length === 1 ? "1 Eintrag gefunden." : liste.length + " Einträge gefunden." });
        });
      }).catch(function (e) {
        if (!aktuell() || (e && e.code === ABGEBROCHEN)) return;
        if (istStoerung(e)) zeigen({ art: "stoerung", text: STOERUNG_TEXT });
        else zeigen({ art: "fehler", text: (e && e.code === STANDORT && e.message) || (e && e.message) || FEHLER });
      });
    }
    function starten(aufgabe) {
      if (zu) return Promise.resolve();
      if (!zugestimmt) { wartet = aufgabe; zeigen({ art: "frage", text: frageText(aufgabe) }); return Promise.resolve(); }
      return ausfuehren(aufgabe);
    }
    return {
      // Aufnahmeort ({ lat, lon } oder { name }) der App
      ort: function (was) { return starten({ art: name(was) ? "name" : "ort", was: was }); },
      standort: function () { return starten({ art: "standort" }); },
      name: function (text) {
        var was = { name: text };
        if (!name(was)) { zeigen({ art: "fehler", text: "Bitte einen Suchbegriff eingeben." }); return Promise.resolve(); }
        return starten({ art: "name", was: was });
      },
      zustimmen: function () {
        if (zu || !wartet) return Promise.resolve();
        zugestimmt = true;
        try { if (typeof o.beiZustimmung === "function") o.beiZustimmung(); } catch (e) { /* die App merkt es sich dann eben nicht */ }
        var a = wartet; wartet = null;
        return ausfuehren(a);
      },
      ablehnen: function () { wartet = null; zeigen({ art: "start", text: "Nichts übertragen." }); },
      nochmal: function () { return letzte && !zu ? ausfuehren(letzte) : Promise.resolve(); },
      schliessen: function () { zu = true; nr++; if (steuer) steuer.abort(); },
      kannStandort: function () { return kannStandort(o); },
      istZugestimmt: function () { return zugestimmt; }
    };
  }

  // Das Blatt im Browser. Gibt { element, schliessen, ablauf } zurück. Optionen siehe LIESMICH.md.
  var offenesBlatt = null, blattNr = 0;
  function blatt(o) {
    o = o || {};
    var d = wurzel.document;
    if (!d || !d.createElement) throw new Error("Das Blatt „Infos zum Ort“ gibt es nur im Browser.");
    if (offenesBlatt) offenesBlatt.schliessen();
    var nummer = ++blattNr, vorher = d.activeElement, geschlossen = false;
    function el(tag, eigenschaften, kinder) {
      var e = d.createElement(tag), k;
      for (k in eigenschaften || {}) {
        if (k === "text") e.textContent = eigenschaften[k];
        else if (k === "klasse") e.className = eigenschaften[k];
        else e.setAttribute(k, eigenschaften[k]);
      }
      (kinder || []).forEach(function (c) { if (c) e.appendChild(c); });
      return e;
    }
    function knopf(text, klasse, aufTipp) {
      var b = el("button", { type: "button", klasse: "ds-knopf oi-knopf" + (klasse ? " " + klasse : ""), text: text });
      b.addEventListener("click", aufTipp);
      return b;
    }
    var titelId = "oi-titel-" + nummer, feldId = "oi-feld-" + nummer;
    var dlg = el("dialog", { klasse: "oi-blatt", "aria-labelledby": titelId });
    var zuKnopf = knopf("✕", "ds-zweit oi-zu", function () { schliessen(); });
    zuKnopf.setAttribute("aria-label", "Schließen");
    var kopf = el("div", { klasse: "oi-kopf" }, [el("h2", { id: titelId, text: o.titel || KNOPF_TEXT }), zuKnopf]);
    var ohneOrt = (!o.ort && o.hinweisOhneOrt) ? el("p", { klasse: "oi-leise", text: o.hinweisOhneOrt }) : null;
    var frageText = el("p");
    var jaKnopf = knopf("Nachschlagen", "", function () { ablauf.zustimmen(); });
    var neinKnopf = knopf("Nicht jetzt", "ds-zweit", function () { ablauf.ablehnen(); });
    var frage = el("div", { klasse: "oi-frage", hidden: "" }, [frageText, el("div", { klasse: "ds-knoepfe oi-knoepfe" }, [jaKnopf, neinKnopf])]);
    var standortKnopf = knopf("Mein Standort", "ds-zweit", function () { ablauf.standort(); });
    if (!kannStandort(o)) standortKnopf.hidden = true;
    var feld = el("input", { type: "text", id: feldId, enterkeyhint: "search", autocomplete: "off", "aria-describedby": feldId + "-bsp" });
    if (o.platzhalter) feld.setAttribute("placeholder", o.platzhalter);
    if (o.ort && name(o.ort)) feld.value = name(o.ort);
    else if (o.suchbegriff) feld.value = String(o.suchbegriff);
    var suchForm = el("form", { klasse: "oi-suche", role: "search" }, [
      el("label", { "for": feldId, text: "Oder nach einem Namen suchen" }),
      el("p", { id: feldId + "-bsp", klasse: "oi-leise", text: o.beispiel || "z. B. Heidecksburg" }),
      el("div", { klasse: "oi-zeile" }, [feld, el("button", { type: "submit", klasse: "ds-knopf oi-knopf", text: "Suchen" })])
    ]);
    suchForm.addEventListener("submit", function (e) {
      e.preventDefault();
      meldung.focus();   // Fokus bleibt im Blatt (auf der Meldung); das Suchfeld verliert ihn, so geht die Tastatur am Handy zu
      ablauf.name(feld.value);
    });
    var wege = el("div", { klasse: "oi-wege" }, [el("div", { klasse: "ds-knoepfe oi-knoepfe" }, [standortKnopf]), suchForm]);
    var meldungText = el("p", { klasse: "oi-meldung-text" });
    var nochmalKnopf = knopf("Nochmal versuchen", "", function () { ablauf.nochmal(); });
    nochmalKnopf.hidden = true;
    var ansage = el("span", { klasse: "oi-ansage" });
    var meldung = el("div", { klasse: "oi-meldung", role: "status", "aria-live": "polite", tabindex: "-1" }, [ansage, meldungText]);
    var nochmalZeile = el("div", { klasse: "ds-knoepfe oi-knoepfe" }, [nochmalKnopf]);
    var liste = el("ul", { klasse: "oi-liste", "aria-label": "Einträge aus der Wikipedia" });
    var lizenz = el("p", { klasse: "oi-leise oi-lizenz", text: LIZENZ + " Bitte prüfen, ob der Eintrag wirklich euren Ort meint.", hidden: "" });
    var inhalt = el("div", { klasse: "oi-inhalt" }, [ohneOrt, frage, wege, meldung, nochmalZeile, liste, lizenz]);
    dlg.appendChild(kopf); dlg.appendChild(inhalt);

    function uebernommen(rueckruf, daten, text) {
      try { rueckruf(daten); } catch (e) { if (wurzel.console) wurzel.console.error(e); }
      if (o.offenLassen) { ansage.textContent = ""; meldungText.textContent = text; meldung.className = "oi-meldung oi-ok"; }
      else schliessen();
    }
    function eintragZeigen(p) {
      var mehr = [p.kurz, p.abstand != null ? entfernung(p.abstand) + " entfernt" : ""].filter(Boolean).join(" · ");
      var knoepfe = el("div", { klasse: "ds-knoepfe oi-knoepfe" });
      if (typeof o.beiUebernehmen === "function") knoepfe.appendChild(knopf("Titel + Text übernehmen", "", function () {
        uebernommen(o.beiUebernehmen, { titel: p.titel, text: alsText(p), eintrag: p }, "Übernommen. Quelle: Wikipedia.");
      }));
      if (typeof o.beiAnhaengen === "function") knoepfe.appendChild(knopf("Text anhängen", "ds-zweit", function () {
        uebernommen(o.beiAnhaengen, { text: alsText(p), eintrag: p }, "Angehängt. Quelle: Wikipedia.");
      }));
      return el("li", { klasse: "oi-eintrag" }, [el("h3", { text: p.titel }), mehr ? el("p", { klasse: "oi-leise oi-mehr", text: mehr }) : null,
        el("p", { klasse: "oi-text", text: p.text }), knoepfe.childNodes.length ? knoepfe : null]);
    }
    function anzeigen(z) {
      frage.hidden = z.art !== "frage";
      wege.hidden = z.art === "frage";
      if (z.art === "frage") frageText.textContent = z.text;
      meldungText.textContent = z.art === "frage" ? "" : (z.text || "");
      ansage.textContent = z.art === "treffer" && z.ansage ? z.ansage + " " : "";
      meldung.className = "oi-meldung" + (z.art === "stoerung" || z.art === "fehler" ? " oi-fehler" : "") + (z.art === "laden" ? " oi-laden" : "");
      liste.setAttribute("aria-busy", z.art === "laden" ? "true" : "false");
      nochmalKnopf.hidden = z.art !== "stoerung";
      while (liste.firstChild) liste.removeChild(liste.firstChild);
      (z.art === "treffer" ? z.liste : []).forEach(function (p) { liste.appendChild(eintragZeigen(p)); });
      lizenz.hidden = z.art !== "treffer";
      if (z.art === "frage") jaKnopf.focus();
      else if (z.art === "stoerung" && d.activeElement && !dlg.contains(d.activeElement)) nochmalKnopf.focus();
      else if (d.activeElement === jaKnopf || d.activeElement === neinKnopf || (d.activeElement && d.activeElement.hidden)) (standortKnopf.hidden ? feld : standortKnopf).focus();
    }
    var ablauf = blattAblauf(o, anzeigen);

    function schliessen() {
      if (geschlossen) return; geschlossen = true;
      ablauf.schliessen();
      if (offenesBlatt === steuerung) offenesBlatt = null;
      try { if (dlg.open && dlg.close) dlg.close(); } catch (e) { /* schon zu */ }
      if (dlg.parentNode) dlg.parentNode.removeChild(dlg);
      if (vorher && vorher.focus && d.contains(vorher)) { try { vorher.focus(); } catch (e) { /* egal */ } }
      if (typeof o.beiSchliessen === "function") o.beiSchliessen();
    }
    dlg.addEventListener("cancel", function (e) { e.preventDefault(); schliessen(); });   // Esc und Zurück-Taste
    dlg.addEventListener("keydown", function (e) { if (e.key === "Escape") { e.preventDefault(); schliessen(); } });
    dlg.addEventListener("close", function () { schliessen(); });

    var steuerung = { element: dlg, schliessen: schliessen, ablauf: ablauf };
    offenesBlatt = steuerung;
    (o.ziel || d.body).appendChild(dlg);
    if (dlg.showModal) dlg.showModal(); else dlg.setAttribute("open", "");
    if (o.ort && (istPosition(o.ort) || name(o.ort))) ablauf.ort(o.ort);
    else anzeigen({ art: "start", text: "" });
    if (!frage.hidden) jaKnopf.focus();
    else (standortKnopf.hidden ? zuKnopf : standortKnopf).focus();
    return steuerung;
  }

  // Für den Zurück-Weg der App (z. B. Android-Zurück, das die App selbst abfängt): ist ein Blatt offen? Schließen → true.
  function blattOffen() { return !!offenesBlatt; }
  function blattSchliessen() { if (!offenesBlatt) return false; offenesBlatt.schliessen(); return true; }

  var api = {
    VERSION: VERSION, LIZENZ: LIZENZ, FEHLER: FEHLER, STOERUNG: STOERUNG, STOERUNG_TEXT: STOERUNG_TEXT, ABGEBROCHEN: ABGEBROCHEN, OHNE_ANGABE: OHNE_ANGABE,
    adresse: adresse, lesen: lesen, suchen: suchen, kuerzen: kuerzen, meter: meter, entfernung: entfernung,
    alsText: alsText, hinweis: hinweis, istStoerung: istStoerung,
    KNOPF_TEXT: KNOPF_TEXT, KNOPF_SYMBOL: KNOPF_SYMBOL, KNOPF_NAME: KNOPF_NAME, LEER_TEXT: LEER_TEXT, STANDORT: STANDORT,
    blatt: blatt, blattAblauf: blattAblauf, blattOffen: blattOffen, blattSchliessen: blattSchliessen
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  wurzel.ImagicosmosOrtsInfo = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
