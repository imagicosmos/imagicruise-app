// Baustein „design“ – gemeinsame Bedienteile: Meldung unten, Rückfrage und Ladeanzeige, gleich in allen Apps von Imagicosmos.
// Quelle: Repo imagicosmos/bausteine, design/design.js. In den Apps eine Kopie: NICHT VON HAND ÄNDERN.
// Das Aussehen steht in design.css (Klassen ds-meldung, ds-frage, ds-arbeit, ds-knopf). Im Browser: window.ImagicosmosDesign.
//
//   ImagicosmosDesign.melden("Gespeichert");                     // kurze Meldung unten
//   ImagicosmosDesign.melden("Das hat nicht geklappt.", "fehler"); // rot, bleibt länger; "ok" = grün
//   const ja = await ImagicosmosDesign.fragen("Die 3 Fotos löschen?", { ja: "Löschen", gefahr: true });
//   const name = await ImagicosmosDesign.fragen("Name der Reise?", { ja: "Anlegen", eingabe: "z. B. Rom", wert: "" }); // Text oder null
//   ImagicosmosDesign.arbeit("Fotos werden vorbereitet …", 3, 20);   // Ladeanzeige (ohne Zahlen nur der Kreisel)
//   ImagicosmosDesign.arbeitEnde();
//   // ab 1.3.0 (Karte #124): Wischleiste (Kacheln oder Chips), Einzelregler (ein Schieber für viele Werte), langes Drücken
//   ImagicosmosDesign.wischleiste(ort, { eintraege: [{ id, name, bild }], gewaehlt, wahl: id => …, umbruchAmPc, label });
//   ImagicosmosDesign.einzelregler(ort, { regler: [{ id, name, min, max, schritt, wert, schalter, format }], gewaehlt, aendern: (id, wert) => …, nullText });
//   ImagicosmosDesign.halten(element, { an: () => …, aus: () => …, ms: 300 });
//   // ab 1.4.0 (Karte #125): Kacheln in anderer Größe, z. B. hochkant oder breit
//   ImagicosmosDesign.wischleiste(ort, { eintraege, kachel: { breite: 58, hoehe: 103 } });   // oder kachel: { verhaeltnis: 9 / 16 }
//
// Die Rechenteile (Dauer, Fortschritt, Knopf-Klassen) laufen auch unter Node.js (Tests). Ohne fremden Code.
(function (wurzel) {
  "use strict";

  var VERSION = "1.5.0";
  var HOECHSTENS = 3;   // Meldungen übereinander

  // --- Rechenteile (auch unter Node.js) ----------------------------------------------------------------

  // Wie lange eine Meldung stehen bleibt (ms): Fehler länger, lange Texte etwas länger. dauer: eigene Angabe der App.
  function meldungDauer(text, art, dauer) {
    if (dauer > 0) return dauer;
    var grund = art === "fehler" ? 8000 : 3500;
    return Math.min(grund + Math.max(0, String(text || "").length - 60) * 40, 12000);
  }

  // Balken der Ladeanzeige: null (nur Kreisel) oder { wert, max } – nie mehr als max, nie weniger als 0
  function fortschritt(erledigt, gesamt) {
    gesamt = Number(gesamt);
    if (!(gesamt > 0)) return null;
    var w = Math.max(0, Math.min(Number(erledigt) || 0, gesamt));
    return { wert: w, max: gesamt };
  }

  // Klassen eines Knopfs: knopfKlasse({ zweit, gefahr, klein, voll }) → "ds-knopf ds-zweit …"
  function knopfKlasse(o) {
    o = o || {};
    return ["ds-knopf"].concat(["zweit", "gefahr", "klein", "voll"].filter(function (k) { return o[k]; }).map(function (k) { return "ds-" + k; })).join(" ");
  }

  function esc(s) { return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }

  // HTML der Rückfrage (auch für die Tests unter Node)
  function frageHtml(text, o) {
    o = o || {};
    return '<form method="dialog">' +
      (o.titel ? '<h2 id="ds-frage-titel">' + esc(o.titel) + "</h2>" : "") +
      '<p id="ds-frage-text">' + esc(text) + "</p>" +
      (o.eingabe != null ? '<input type="text" id="ds-frage-eingabe" autocomplete="off" placeholder="' + esc(o.eingabe) + '" value="' + esc(o.wert || "") + '">' : "") +
      '<div class="ds-knoepfe">' +
      (o.nein === false ? "" : '<button type="button" class="ds-knopf ds-zweit" id="ds-frage-nein" value="nein">' + esc(o.nein || "Abbrechen") + "</button>") +
      '<button type="submit" class="' + knopfKlasse({ gefahr: o.gefahr }) + '" id="ds-frage-ja" value="ja">' + esc(o.ja || "OK") + "</button>" +
      "</div></form>";
  }

  // --- Im Browser --------------------------------------------------------------------------------------

  var d = wurzel.document;

  // in die oberste Ebene des Browsers holen (über offene Fenster); ältere Browser: bleibt ein normales Element mit z-index
  function nachOben(el) {
    if (!el.showPopover) return;
    try { if (el.matches(":popover-open")) el.hidePopover(); el.showPopover(); } catch (e) { /* dann eben ohne */ }
  }
  function nachUnten(el) { if (el.hidePopover) { try { el.hidePopover(); } catch (e) { /* war schon zu */ } } }

  function element(id, tag, klasse, html) {
    var el = d.getElementById(id);
    if (el) return el;
    el = d.createElement(tag); el.id = id; el.className = klasse;
    if (html) el.innerHTML = html;
    d.body.appendChild(el);
    return el;
  }

  // Meldung unten. art: "fehler" (rot), "ok" (grün) oder leer. Gibt das Element der Meldung zurück.
  function melden(text, art, dauer) {
    var feld = element("ds-meldungen", "div", "ds-meldungen");
    if (!feld.hasAttribute("popover")) { feld.setAttribute("popover", "manual"); feld.setAttribute("aria-live", "polite"); }
    var m = d.createElement("div");
    m.className = "ds-meldung" + (art === "fehler" ? " ds-fehler" : art === "ok" ? " ds-ok" : "");
    m.setAttribute("role", art === "fehler" ? "alert" : "status");
    m.textContent = text;
    feld.appendChild(m);
    while (feld.children.length > HOECHSTENS) feld.removeChild(feld.firstChild);
    nachOben(feld);
    setTimeout(function () {
      if (m.parentNode) m.parentNode.removeChild(m);
      if (!feld.children.length) nachUnten(feld);
    }, meldungDauer(text, art, dauer));
    return m;
  }

  // Rückfrage als Fenster. o: { ja: "Löschen", nein: "Abbrechen" (false = kein zweiter Knopf), gefahr, titel, eingabe: Platzhalter,
  // wert }. Ergebnis (Promise): true/false; mit eingabe der Text (getrimmt nicht, wie eingegeben) oder null.
  // Eine neue Rückfrage beendet eine noch offene mit „nein“.
  var offeneFrage = null;
  function fragen(text, o) {
    o = o || {};
    var dlg = element("ds-frage", "dialog", "ds-frage");
    if (offeneFrage) offeneFrage(false);
    dlg.innerHTML = frageHtml(text, o);
    dlg.setAttribute("aria-labelledby", o.titel ? "ds-frage-titel" : "ds-frage-text");
    if (!dlg.showModal) {   // sehr alte Browser: einfache Fenster
      var a = o.eingabe != null ? wurzel.prompt(text, o.wert || "") : wurzel.confirm(text);
      return Promise.resolve(o.eingabe != null ? a : !!a);
    }
    return new Promise(function (ok) {
      var fertig = false;
      function ende(ja) {
        if (fertig) return; fertig = true; offeneFrage = null;
        var feld = d.getElementById("ds-frage-eingabe");
        var wert = feld ? feld.value : null;
        dlg.onclose = null;
        if (dlg.open) dlg.close();
        ok(o.eingabe != null ? (ja ? wert : null) : ja);
      }
      offeneFrage = ende;
      dlg.returnValue = "nein";
      var nein = d.getElementById("ds-frage-nein");
      if (nein) nein.onclick = function () { ende(false); };
      dlg.querySelector("form").onsubmit = function (e) { e.preventDefault(); ende(true); };
      // Zurück-Taste / Esc. Das Ereignis „close“ kommt verspätet an: Ist das Fenster schon wieder offen (nächste Rückfrage),
      // gehört es zur vorigen und wird übergangen.
      dlg.onclose = function () { if (!dlg.open) ende(dlg.returnValue === "ja"); };
      if (dlg.open) dlg.close();
      dlg.showModal();
      var feld = d.getElementById("ds-frage-eingabe");
      // Fokus: ins Eingabefeld; bei Gefahr (Löschen) auf „Abbrechen“, damit Enter nichts löscht; sonst auf den Knopf „ja“
      if (feld) { feld.focus(); feld.select(); } else ((o.gefahr && nein) || d.getElementById("ds-frage-ja")).focus();
    });
  }

  // Ladeanzeige: arbeit(text) nur mit Kreisel, arbeit(text, erledigt, gesamt) mit Balken. Mehrmals aufrufen = Text erneuern.
  // Ist ein modales Fenster der App offen (dialog.showModal), sperrt der Browser alles daneben für den Vorleser. Dann öffnet die
  // Anzeige selbst als modales Fenster darüber (ab 1.2.2, Karte #119): sie wird vorgelesen, Esc schließt sie nicht, danach kehrt der
  // Fokus zurück. Sonst wie bisher als Popover (role=status).
  var ARBEIT_HTML = '<div><div class="ds-kreisel" aria-hidden="true"></div><p id="ds-arbeit-text"></p><progress id="ds-arbeit-balken" max="1" value="0"></progress></div>';
  var arbeitVorher = null;   // Fokus vor der modalen Anzeige
  function modalOffen(ausser) {
    try {
      var l = d.querySelectorAll("dialog:modal");
      for (var i = 0; i < l.length; i++) if (l[i] !== ausser) return true;
    } catch (e) { /* Browser ohne :modal: wie bisher */ }
    return false;
  }
  function arbeitElement() {
    var el = d.getElementById("ds-arbeit"), alsFenster = !!d.createElement("dialog").showModal && modalOffen(el);
    if (el && el.tagName === "DIALOG" && el.open) alsFenster = true;   // läuft schon als Fenster: bleibt eines
    if (el && (el.tagName === "DIALOG") !== alsFenster) { arbeitWeg(el); el.parentNode.removeChild(el); el = null; }
    if (el) return el;
    el = d.createElement(alsFenster ? "dialog" : "div"); el.id = "ds-arbeit"; el.className = "ds-arbeit"; el.innerHTML = ARBEIT_HTML;
    if (alsFenster) {
      // ein Fenster hat die Rolle dialog; vorgelesen wird der Text darin (role=status)
      el.setAttribute("aria-labelledby", "ds-arbeit-text"); el.firstChild.setAttribute("role", "status"); el.firstChild.setAttribute("aria-live", "polite");
      el.setAttribute("closedby", "none");   // Esc und Zurück schließen nicht (neuere Browser)
      el.addEventListener("cancel", function (e) { e.preventDefault(); });   // Esc (und Zurück am Handy) schließt die Anzeige nicht
      // Der Browser darf ein zweites Esc ohne Tipp dazwischen nicht mehr ablehnen (Schutzregel): solange die Arbeit läuft, gleich wieder öffnen
      el.addEventListener("close", function () {
        if (!el.hasAttribute("data-an") || !el.isConnected) return;
        try { if (!el.open) el.showModal(); } catch (x) { el.setAttribute("open", ""); }
      });
    } else { el.setAttribute("role", "status"); el.setAttribute("aria-live", "polite"); }
    d.body.appendChild(el);
    return el;
  }
  function arbeitWeg(el) {
    if (el.tagName === "DIALOG") {
      if (el.open) { try { el.close(); } catch (e) { /* war schon zu */ } }
      var v = arbeitVorher; arbeitVorher = null;
      if (v && v.isConnected && v.focus) { try { v.focus({ preventScroll: true }); } catch (e) { /* ohne */ } }
    } else nachUnten(el);
  }
  function arbeit(text, erledigt, gesamt) {
    var el = arbeitElement();
    d.getElementById("ds-arbeit-text").textContent = text || "Bitte warten …";
    var b = d.getElementById("ds-arbeit-balken"), f = fortschritt(erledigt, gesamt);
    if (f) { b.hidden = false; b.max = f.max; b.value = f.wert; } else b.hidden = true;
    var neu = el.hidden || !el.hasAttribute("data-an");
    el.hidden = false; el.setAttribute("data-an", "");
    if (el.tagName === "DIALOG") {
      if (!el.open) {
        arbeitVorher = d.activeElement;
        try { el.showModal(); } catch (e) { el.setAttribute("open", ""); }
      }
    } else if (el.showPopover) {
      if (!el.hasAttribute("popover")) el.setAttribute("popover", "manual");
      if (neu || !el.matches(":popover-open")) nachOben(el);
    }
  }
  function arbeitEnde() {
    var el = d && d.getElementById("ds-arbeit");
    if (!el) return;
    el.removeAttribute("data-an"); el.hidden = true; arbeitWeg(el);
  }
  function arbeitLaeuft() { var el = d && d.getElementById("ds-arbeit"); return !!(el && el.hasAttribute("data-an")); }

  // --- Wischleiste, Einzelregler, Halten (ab 1.3.0, Karte #124) ------------------------------------------
  // Allgemeine Bedienteile nach dem Entwurf „Foto bearbeiten“ (bildbearbeitung/entwurf.html). Aussehen in design.css
  // (ds-wisch, ds-kachel, ds-chip, ds-regler, ds-einzel). Sie bauen nur in den Ort der App, der Rest der Seite bleibt.

  var teilNr = 0;
  function neuEl(tag, klasse, text) {
    var e = d.createElement(tag);
    if (klasse) e.className = klasse;
    if (text != null) e.textContent = text;
    return e;
  }

  // Wie weit eine Leiste rollen muss, damit ein Eintrag in der Mitte steht (auch für die Tests unter Node).
  // leiste/eintrag: { links, breite } in Bildschirmpunkten, stand = bisheriges scrollLeft, ganz = scrollWidth.
  function mitteRollen(leiste, eintrag, stand, ganz) {
    var ziel = stand + (eintrag.links - leiste.links) - (leiste.breite - eintrag.breite) / 2;
    return Math.max(0, Math.min(Math.round(ziel), Math.max(0, ganz - leiste.breite)));
  }
  // Pfeiltasten in einer Leiste: neuer Platz oder -1
  function leistePfeil(taste, i, n) {
    if (!n) return -1;
    if (taste === "ArrowRight") return Math.min(n - 1, i + 1);
    if (taste === "ArrowLeft") return Math.max(0, i - 1);
    return taste === "Home" ? 0 : taste === "End" ? n - 1 : -1;
  }

  // gemeinsames Verhalten einer Leiste: Pfeiltasten wechseln den Fokus (nur ein Eintrag ist mit Tab erreichbar), Eintrag in die Mitte
  function leisteVerhalten(el) {
    function knoepfe() { return Array.prototype.filter.call(el.children, function (b) { return b.tagName === "BUTTON" && !b.hidden; }); }
    el.addEventListener("keydown", function (ev) {
      if (ev.altKey || ev.ctrlKey || ev.metaKey) return;
      var reihe = knoepfe(), i = reihe.indexOf(d.activeElement), j = leistePfeil(ev.key, i < 0 ? 0 : i, reihe.length);
      if (j < 0) return;
      ev.preventDefault();
      reihe.forEach(function (b, k) { b.tabIndex = k === j ? 0 : -1; });
      reihe[j].focus({ preventScroll: true });
      zeigen(reihe[j]);
    });
    function zeigen(b) {
      if (!b || el.scrollWidth <= el.clientWidth + 1) return;
      var l = el.getBoundingClientRect(), r = b.getBoundingClientRect();
      el.scrollLeft = mitteRollen({ links: l.left, breite: el.clientWidth }, { links: r.left, breite: r.width }, el.scrollLeft, el.scrollWidth);
    }
    // nur ein Eintrag mit Tab erreichbar: der gewählte, sonst der erste
    function tabStelle(an) {
      var reihe = knoepfe(), ziel = an && reihe.indexOf(an) >= 0 ? an : reihe[0];
      reihe.forEach(function (b) { b.tabIndex = b === ziel ? 0 : -1; });
    }
    return { zeigen: zeigen, tabStelle: tabStelle };
  }

  // ab 1.4.0: Größe der Kacheln einer Wischleiste. k: { breite, hoehe } in Punkten oder { verhaeltnis } (Breite / Höhe, dazu auf Wunsch
  // breite oder hoehe). Nur verhaeltnis: hochkant 58 breit, quer 66 hoch. Ergebnis { breite, hoehe, knopf, canvasBreite, canvasHoehe } oder
  // null (dann wie 1.3.0: 72 × 72). knopf = Breite des Knopfs (mindestens 62, damit der Name Platz hat); Zeichenfläche doppelt so groß (scharf).
  var KACHEL_MIN = 24, KACHEL_MAX = 240, KNOPF_MIN = 62;
  function kachelMasse(k) {
    if (!k || typeof k !== "object") return null;
    var b = Math.round(+k.breite) || 0, h = Math.round(+k.hoehe) || 0, v = +k.verhaeltnis;
    if (v > 0 && isFinite(v)) {
      if (b > 0 && !(h > 0)) h = Math.round(b / v);
      else if (h > 0 && !(b > 0)) b = Math.round(h * v);
      else if (!(b > 0) && !(h > 0)) { if (v < 1) { b = 58; h = Math.round(58 / v); } else { h = 66; b = Math.round(66 * v); } }
    }
    if (!(b > 0) || !(h > 0)) return null;
    b = Math.max(KACHEL_MIN, Math.min(KACHEL_MAX, b)); h = Math.max(KACHEL_MIN, Math.min(KACHEL_MAX, h));
    return { breite: b, hoehe: h, knopf: Math.max(b, KNOPF_MIN), canvasBreite: b * 2, canvasHoehe: h * 2 };
  }

  // Breite Orte: Eine Leiste mit umbruchAmPc bricht um, wenn ein Vorfahr die Klasse ds-breit hat (setzt die App, z. B. am PC)
  // oder wenn die Leiste selbst mindestens UMBRUCH_AB breit ist.
  var UMBRUCH_AB = 600;

  // Wischleiste: eine Reihe zum seitlichen Wischen, rastet ein. Mit bild als Kachel (72 × 72, Name darunter), sonst als Chip.
  //   const w = ImagicosmosDesign.wischleiste(ort, { eintraege: [{ id, name, bild: canvas => … }], gewaehlt, wahl: id => …,
  //     umbruchAmPc: true, label: "Filter", kachel: { breite, hoehe } });   w.setzen(id); w.neu(eintraege); w.gewaehlt(); w.element
  //   ab 1.4.0 kachel: andere Größe der Kacheln (siehe kachelMasse); die Zeichenfläche ist doppelt so groß wie die Kachel.
  function wischleiste(ort, o) {
    o = o || {};
    var el = neuEl("div", "ds-wisch" + (o.umbruchAmPc ? " ds-wisch-umbruch" : ""));
    el.setAttribute("role", "group");
    if (o.label) el.setAttribute("aria-label", o.label);
    var gewaehlt = o.gewaehlt, v = leisteVerhalten(el), knoepfe = {}, masse = kachelMasse(o.kachel);
    if (masse) {   // ab 1.4.0: eigene Größe der Kacheln (sonst bleibt alles wie 1.3.0)
      el.classList.add("ds-wisch-masse");
      el.style.setProperty("--ds-kachel-breite", masse.breite + "px"); el.style.setProperty("--ds-kachel-hoehe", masse.hoehe + "px");
      el.style.setProperty("--ds-kachel-knopf", masse.knopf + "px");
    }
    function bauen(eintraege) {
      el.textContent = ""; knoepfe = {};
      (eintraege || []).forEach(function (e) {
        var b;
        if (typeof e.bild === "function") {
          b = neuEl("button", "ds-kachel");
          var c = d.createElement("canvas"); c.width = masse ? masse.canvasBreite : 144; c.height = masse ? masse.canvasHoehe : 144; c.setAttribute("aria-hidden", "true");
          try { e.bild(c); } catch (x) { /* ohne Vorschaubild */ }
          b.appendChild(c); b.appendChild(neuEl("span", null, e.name));
        } else b = neuEl("button", "ds-chip", e.name);
        b.type = "button"; b.setAttribute("data-id", e.id);
        b.setAttribute("aria-pressed", e.id === gewaehlt ? "true" : "false");
        b.addEventListener("click", function () {
          setzen(e.id);
          if (o.wahl) o.wahl(e.id);
        });
        knoepfe[e.id] = b; el.appendChild(b);
      });
      v.tabStelle(knoepfe[gewaehlt]);
    }
    function setzen(id) {
      gewaehlt = id;
      Object.keys(knoepfe).forEach(function (k) { knoepfe[k].setAttribute("aria-pressed", k === String(id) ? "true" : "false"); });
      v.tabStelle(knoepfe[id]);
      v.zeigen(knoepfe[id]);
    }
    bauen(o.eintraege);
    if (ort) ort.appendChild(el);
    if (o.umbruchAmPc && wurzel.ResizeObserver) {
      new wurzel.ResizeObserver(function () { el.classList.toggle("ds-wisch-breit", el.clientWidth >= UMBRUCH_AB); }).observe(el);
    }
    v.zeigen(knoepfe[gewaehlt]);
    return {
      element: el, setzen: setzen, gewaehlt: function () { return gewaehlt; },
      neu: function (eintraege) { var l = el.scrollLeft; bauen(eintraege); el.scrollLeft = l; },
      zeigen: function () { v.zeigen(knoepfe[gewaehlt]); }
    };
  }

  function standardFormat(r, w) {
    if (r.schalter) return w ? "an" : "aus";
    var z = String(w).replace("-", "−");
    return (w > 0 && r.min < 0 ? "+" : "") + z;
  }

  // Einzelregler: oben die Regler als Chips (Punkt bei verändertem Wert), darunter genau EIN Schieber für den gewählten,
  // darunter „Auf 0 stellen“. Schalter-Regler (schalter: true, Wert true/false) schalten beim Antippen um.
  //   const r = ImagicosmosDesign.einzelregler(ort, { regler: [{ id, name, min, max, schritt, wert, schalter, format }], gewaehlt,
  //     aendern: (id, wert) => …, nullText: "Auf 0 stellen", label: "Regler" });   r.setzen(id, wert); r.wert(id); r.waehlen(id)
  function einzelregler(ort, o) {
    o = o || {};
    var nr = ++teilNr, liste = (o.regler || []).map(function (r) {
      return { id: r.id, name: r.name, min: r.min == null ? -100 : +r.min, max: r.max == null ? 100 : +r.max, schritt: r.schritt || 1,
        wert: r.schalter ? !!r.wert : +(r.wert || 0), schalter: !!r.schalter, format: r.format };
    });
    function regler(id) { return liste.filter(function (r) { return r.id === id; })[0]; }
    var schieberArt = liste.filter(function (r) { return !r.schalter; });
    var gewaehlt = regler(o.gewaehlt) && !regler(o.gewaehlt).schalter ? o.gewaehlt : (schieberArt[0] || {}).id;
    var el = neuEl("div", "ds-einzel");
    var chips = neuEl("div", "ds-wisch ds-wisch-umbruch");
    chips.setAttribute("role", "group"); chips.setAttribute("aria-label", o.label || "Regler");
    var v = leisteVerhalten(chips), knoepfe = {};
    var feld = neuEl("div", "ds-regler"), lab = neuEl("label"), aus = neuEl("output"), ein = d.createElement("input");
    ein.type = "range"; ein.id = "ds-regler-" + nr; lab.htmlFor = ein.id; aus.htmlFor = ein.id;
    feld.appendChild(lab); feld.appendChild(aus); feld.appendChild(ein);
    var reihe = neuEl("div", "ds-knoepfe ds-einzel-knoepfe"), null0 = neuEl("button", "ds-knopf ds-zweit ds-null", o.nullText || "Auf 0 stellen");
    null0.type = "button"; reihe.appendChild(null0);
    liste.forEach(function (r) {
      var b = neuEl("button", "ds-chip"); b.type = "button"; b.setAttribute("data-id", r.id);
      b.appendChild(neuEl("span", null, r.name));
      var p = neuEl("span", "ds-punkt"); p.appendChild(neuEl("span", "ds-nur-vorleser", " (verändert)")); b.appendChild(p);
      b.addEventListener("click", function () {
        if (r.schalter) { r.wert = !r.wert; zeigen(); if (o.aendern) o.aendern(r.id, r.wert); }
        else { gewaehlt = r.id; zeigen(); v.zeigen(b); }
      });
      knoepfe[r.id] = b; chips.appendChild(b);
    });
    el.appendChild(chips); el.appendChild(feld); el.appendChild(reihe);
    function text(r) { return r.format ? r.format(r.wert) : standardFormat(r, r.wert); }
    function zeigen() {
      liste.forEach(function (r) {
        var b = knoepfe[r.id];
        b.setAttribute("aria-pressed", (r.schalter ? r.wert : r.id === gewaehlt) ? "true" : "false");
        b.lastChild.hidden = r.schalter || !r.wert;
      });
      var r = regler(gewaehlt);
      feld.hidden = reihe.hidden = !r;
      if (!r) return;
      lab.textContent = r.name; ein.min = r.min; ein.max = r.max; ein.step = r.schritt; ein.value = r.wert;
      ein.setAttribute("data-id", r.id);
      aus.textContent = text(r);
      null0.disabled = !r.wert;
      v.tabStelle(knoepfe[gewaehlt]);
    }
    ein.addEventListener("input", function () {
      var r = regler(gewaehlt); if (!r) return;
      r.wert = +ein.value; aus.textContent = text(r); null0.disabled = !r.wert; knoepfe[r.id].lastChild.hidden = !r.wert;
      if (o.aendern) o.aendern(r.id, r.wert);
    });
    null0.addEventListener("click", function () {
      var r = regler(gewaehlt); if (!r || !r.wert) return;
      r.wert = 0; zeigen(); if (o.aendern) o.aendern(r.id, 0);
      ein.focus({ preventScroll: true });   // der Knopf ist jetzt aus: der Fokus geht nicht verloren
    });
    zeigen();
    if (ort) ort.appendChild(el);
    v.zeigen(knoepfe[gewaehlt]);
    return {
      element: el, schieber: ein,
      setzen: function (id, w) { var r = regler(id); if (!r) return; r.wert = r.schalter ? !!w : +(w || 0); zeigen(); },
      wert: function (id) { var r = regler(id); return r ? r.wert : undefined; },
      waehlen: function (id) { var r = regler(id); if (r && !r.schalter) { gewaehlt = id; zeigen(); v.zeigen(knoepfe[id]); } },
      gewaehlt: function () { return gewaehlt; }
    };
  }

  // Halten: langes Drücken (Finger, Maus, Stift) ruft nach ms an() auf, Loslassen aus(). Kurzes Tippen löst nichts aus.
  // Tastatur: Leertaste halten (nur, wenn das Element selbst den Fokus hat). Kein Kontextmenü auf dem Element.
  // Die App setzt am Element selbst touch-action:none (sonst rollt oder zoomt der Browser beim langen Drücken) und
  // user-select:none. o: { an, aus, ms: 300, bewegung: 10 (so weit darf der Finger vorher wandern), pruefen: ev => true/false }
  //   const h = ImagicosmosDesign.halten(foto, { an: () => …, aus: () => … });   h.ende(); h.aktiv()
  function halten(element, o) {
    o = o || {};
    var ms = o.ms == null ? 300 : o.ms, weit = o.bewegung == null ? 10 : o.bewegung, uhr = 0, aktiv = false, start = null;
    if (element.tabIndex < 0) element.tabIndex = 0;
    function an() { if (aktiv) return; aktiv = true; if (o.an) o.an(); }
    function aus() { wurzel.clearTimeout(uhr); uhr = 0; start = null; if (!aktiv) return; aktiv = false; if (o.aus) o.aus(); }
    function runter(ev) {
      if (ev.button > 0 || (o.pruefen && !o.pruefen(ev))) return;
      wurzel.clearTimeout(uhr); start = { x: ev.clientX, y: ev.clientY };
      uhr = wurzel.setTimeout(function () { uhr = 0; an(); }, ms);
    }
    function bewegt(ev) {
      if (!uhr || !start) return;
      if (Math.abs(ev.clientX - start.x) > weit || Math.abs(ev.clientY - start.y) > weit) { wurzel.clearTimeout(uhr); uhr = 0; start = null; }
    }
    function menue(ev) { ev.preventDefault(); }
    function taste(ev) {
      if (ev.target !== element || (ev.key !== " " && ev.key !== "Spacebar")) return;
      ev.preventDefault();
      if (!ev.repeat) an();
    }
    function tasteLos(ev) { if (ev.target === element && (ev.key === " " || ev.key === "Spacebar")) aus(); }
    element.addEventListener("pointerdown", runter);
    element.addEventListener("pointermove", bewegt);
    ["pointerup", "pointercancel", "pointerleave"].forEach(function (t) { element.addEventListener(t, aus); });
    element.addEventListener("contextmenu", menue);
    element.addEventListener("keydown", taste);
    element.addEventListener("keyup", tasteLos);
    element.addEventListener("blur", aus);
    return {
      aktiv: function () { return aktiv; },
      ende: function () {
        aus();
        element.removeEventListener("pointerdown", runter); element.removeEventListener("pointermove", bewegt);
        ["pointerup", "pointercancel", "pointerleave"].forEach(function (t) { element.removeEventListener(t, aus); });
        element.removeEventListener("contextmenu", menue); element.removeEventListener("keydown", taste);
        element.removeEventListener("keyup", tasteLos); element.removeEventListener("blur", aus);
      }
    };
  }

  var api = {
    VERSION: VERSION,
    melden: melden, fragen: fragen, arbeit: arbeit, arbeitEnde: arbeitEnde, arbeitLaeuft: arbeitLaeuft,
    meldungDauer: meldungDauer, fortschritt: fortschritt, knopfKlasse: knopfKlasse, frageHtml: frageHtml,
    wischleiste: wischleiste, einzelregler: einzelregler, halten: halten, mitteRollen: mitteRollen, leistePfeil: leistePfeil, UMBRUCH_AB: UMBRUCH_AB,
    kachelMasse: kachelMasse,
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  wurzel.ImagicosmosDesign = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
