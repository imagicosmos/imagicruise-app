// Baustein „bildbearbeitung“ – das Bearbeitungsfenster (seit 1.2.0): Drehen und Spiegeln, Zuschneiden mit Rahmen und Formaten,
// Begradigen, „Automatisch verbessern“, Regler (Helligkeit, Kontrast, Farbe, Wärme, Vignette), Filter, „Original anzeigen“,
// „Zurücksetzen“. Gerechnet wird alles im Rechenkern (bild-bearbeitung.js, window.ImagicosmosBildBearbeitung), der vorher geladen sein muss.
// Quelle: Repo imagicosmos/bausteine, bildbearbeitung/bild-fenster.js. In den Apps eine Kopie: NICHT VON HAND ÄNDERN.
// Vorbild: Imagicruise (studio/bildbearbeitung.js), dort aus Imagiclique übernommen. Aussehen aus dem Baustein design (--ds-…, ds-knopf).
//
//   ImagicosmosBildFenster.oeffnen(blob, einstellung, { formate, andere, titel, maxSeite, qualitaet, texte })
//     → Promise<null | { einstellung | null, blob, breite, hoehe, uebertragen }>
//     null = abgebrochen; einstellung null = wieder das Original (blob ist dann das Original); uebertragen: true = die App soll
//     danach Licht, Farbe und Filter auf die anderen Fotos übertragen (Knopf nur mit andere > 0).
//   ImagicosmosBildFenster.uebertragen(von, auf) → Einstellung oder null
//   ImagicosmosBildFenster.fassung(blob, einstellung, { maxSeite, qualitaet }) → Promise<{ blob, breite, hoehe }>
//   ImagicosmosBildFenster.FORMATE: Vorgabe der Formate, [Kennung, Beschriftung, Breite : Höhe] mit 0 = frei, -1 = wie das Foto
//
// Das Original bleibt immer erhalten: Die App speichert die Einstellung und, wenn sie mag, das gerechnete Bild daneben.
(function (wurzel) {
  "use strict";

  var FORMATE = [["frei", "Frei", 0], ["ganz", "Ganzes Foto", -1], ["4:3", "4:3", 4 / 3], ["3:2", "3:2", 1.5], ["16:9", "16:9", 16 / 9], ["1:1", "1:1", 1], ["3:4", "3:4", 0.75]];
  var TEXTE = {
    titel: "Foto bearbeiten", zuruecksetzen: "Zurücksetzen", original: "Original anzeigen",
    werkzeug: "Werkzeug", schnitt: "Zuschnitt", licht: "Licht & Farbe", filter: "Filter",
    links: "↺ Links drehen", rechts: "↻ Rechts drehen", spiegeln: "⇋ Spiegeln", formate: "Format",
    begradigen: "Begradigen", auto: "✨ Automatisch verbessern",
    bri: "Helligkeit", con: "Kontrast", sat: "Farbe", wrm: "Wärme", vig: "Vignette",
    ausschnitt: function (b, h) { return "Ausschnitt " + b + " × " + h + " Bildpunkte. Rahmen verschieben oder an den Ecken ziehen."; },
    rahmen: "Ausschnitt. Pfeiltasten verschieben, mit Umschalt ändern sie die Größe.",
    originalHinweis: "Du siehst das Original. Noch einmal tippen zeigt wieder die Bearbeitung.",
    uebertragen: function (n) { return "Übernehmen und auf " + (n === 1 ? "das andere Foto übertragen" : "die " + n + " anderen Fotos übertragen"); },
    uebertragenHinweis: "Übernimmt die Bearbeitung und überträgt Licht, Farbe und Filter. Zuschnitt, Drehen und Begradigen bleiben bei jedem Foto.",
    abbrechen: "Abbrechen", uebernehmen: "Übernehmen"
  };
  var REGLER = [["str", -15, 15, 0.5], ["bri", -100, 100, 1], ["con", -100, 100, 1], ["sat", -100, 100, 1], ["wrm", -100, 100, 1], ["vig", 0, 100, 1]];

  function BB() {
    var b = wurzel.ImagicosmosBildBearbeitung;
    if (!b) throw new Error("bildbearbeitung: bild-bearbeitung.js (Rechenkern) muss vor bild-fenster.js geladen sein");
    return b;
  }
  function el(tag, klasse, text) {
    var e = wurzel.document.createElement(tag);
    if (klasse) e.className = klasse;
    if (text != null) e.textContent = text;
    return e;
  }
  function knopf(klasse, text, wert) { var b = el("button", klasse, text); b.type = "button"; if (wert != null) b.dataset.wert = wert; return b; }
  // Beschriftung eines Reglers mit Wert: „Helligkeit +12“, „Begradigen −1,5°“, „Vignette 30“
  function reglerText(T, k, v) {
    var z = (v > 0 && k !== "vig" ? "+" : "") + String(v).replace(".", ",").replace("-", "−");
    return T[k === "str" ? "begradigen" : k] + " " + z + (k === "str" ? "°" : "");
  }

  var ed = null, plan = 0;   // ed: Zustand des offenen Fensters

  function bauen(T, formate) {
    var d = el("dialog", "bf-fenster"), id = "bf-titel-" + Date.now();
    d.setAttribute("aria-labelledby", id);
    var kopf = el("div", "bf-kopf"), h = el("h2", null, T.titel); h.id = id;
    var orig = knopf("ds-knopf ds-klein ds-zweit bf-original", T.original), zurueck = knopf("ds-knopf ds-klein ds-zweit bf-zurueck", T.zuruecksetzen);
    orig.setAttribute("aria-pressed", "false");
    kopf.appendChild(h); kopf.appendChild(orig); kopf.appendChild(zurueck);

    var inhalt = el("div", "bf-inhalt"), buehne = el("div", "bf-buehne"), rahmen = el("div", "bf-rahmen"), cv = el("canvas");
    var aus = el("div", "bf-ausschnitt"); aus.tabIndex = 0; aus.setAttribute("role", "group"); aus.setAttribute("aria-label", T.rahmen);
    ["nw", "ne", "sw", "se"].forEach(function (g) { var i = el("i"); i.dataset.h = g; aus.appendChild(i); });
    rahmen.appendChild(cv); rahmen.appendChild(aus); buehne.appendChild(rahmen);
    var origHinweis = el("p", "bf-hinweis bf-orig-hinweis", T.originalHinweis); origHinweis.hidden = true;

    var werkzeuge = el("div", "bf-reiter bf-werkzeuge"); werkzeuge.setAttribute("role", "group"); werkzeuge.setAttribute("aria-label", T.werkzeug);
    [["schnitt", T.schnitt], ["licht", T.licht], ["filter", T.filter]].forEach(function (w) { werkzeuge.appendChild(knopf("bf-wahl", w[1], w[0])); });

    var schnitt = el("div", "bf-teil bf-schnitt"), dreh = el("div", "ds-knoepfe");
    var links = knopf("ds-knopf ds-klein ds-zweit", T.links), rechts = knopf("ds-knopf ds-klein ds-zweit", T.rechts), spiegel = knopf("ds-knopf ds-klein ds-zweit", T.spiegeln);
    dreh.appendChild(links); dreh.appendChild(rechts); dreh.appendChild(spiegel);
    var fmt = el("div", "bf-reiter bf-formate"); fmt.setAttribute("role", "group"); fmt.setAttribute("aria-label", T.formate);
    formate.forEach(function (f) { fmt.appendChild(knopf("bf-wahl", f[1], f[0])); });
    var groesse = el("p", "bf-hinweis bf-groesse");
    schnitt.appendChild(dreh); schnitt.appendChild(fmt); schnitt.appendChild(groesse);

    var licht = el("div", "bf-teil bf-licht"), auto = knopf("ds-knopf ds-klein ds-zweit bf-auto", T.auto); auto.setAttribute("aria-pressed", "false");
    licht.appendChild(auto);
    var regler = {}, namen = {};
    REGLER.forEach(function (r) {
      var l = el("label", "bf-regler"), n = el("span"), i = el("input");
      i.type = "range"; i.min = r[1]; i.max = r[2]; i.step = r[3]; i.dataset.wert = r[0];
      l.appendChild(n); l.appendChild(i); regler[r[0]] = i; namen[r[0]] = n;
      (r[0] === "str" ? schnitt : licht).appendChild(l);
    });
    var filter = el("div", "bf-filter"); filter.setAttribute("role", "group"); filter.setAttribute("aria-label", T.filter);

    var weiter = el("div", "bf-weiter"), ueb = knopf("ds-knopf ds-zweit bf-uebertragen", "");
    weiter.appendChild(ueb); weiter.appendChild(el("p", "bf-hinweis", T.uebertragenHinweis));
    [buehne, origHinweis, werkzeuge, schnitt, licht, filter, weiter].forEach(function (x) { inhalt.appendChild(x); });

    var fuss = el("div", "bf-fuss"), nein = knopf("ds-knopf ds-zweit bf-abbrechen", T.abbrechen), ja = knopf("ds-knopf bf-fertig", T.uebernehmen);
    fuss.appendChild(nein); fuss.appendChild(ja);
    d.appendChild(kopf); d.appendChild(inhalt); d.appendChild(fuss);
    wurzel.document.body.appendChild(d);

    var t = { d: d, inhalt: inhalt, buehne: buehne, cv: cv, rahmen: rahmen, aus: aus, orig: orig, origHinweis: origHinweis, zurueck: zurueck, werkzeuge: werkzeuge, schnitt: schnitt, licht: licht,
      fmt: fmt, groesse: groesse, auto: auto, regler: regler, namen: namen, filter: filter, weiter: weiter, ueb: ueb };

    werkzeuge.onclick = function (ev) { var b = ev.target.closest("button"); if (b && ed) { ed.werkzeug = b.dataset.wert; abgleichen(); } };
    fmt.onclick = function (ev) { var b = ev.target.closest("button"); if (b && ed) { ed.original = false; formatSetzen(b.dataset.wert); } };
    // jede Änderung zeigt wieder die Bearbeitung (nicht mehr das Original)
    links.onclick = function () { ed.e = BB().drehen(ed.e, 3); ed.format = freiesFormat(); ed.original = false; abgleichen(); };
    rechts.onclick = function () { ed.e = BB().drehen(ed.e, 1); ed.format = freiesFormat(); ed.original = false; abgleichen(); };
    spiegel.onclick = function () { ed.e = BB().spiegeln(ed.e); ed.original = false; abgleichen(); };
    auto.onclick = function () { ed.e.auto = !ed.e.auto; ed.original = false; abgleichen(); };
    orig.onclick = function () { ed.original = !ed.original; abgleichen(); };
    zurueck.onclick = function () { ed.e = BB().standard(); ed.original = false; formatAnfang(true); abgleichen(); };
    Object.keys(regler).forEach(function (k) {
      regler[k].oninput = function () {
        ed.e[k] = +this.value;
        if (ed.original) { ed.original = false; abgleichen(); } else { beschriften(); spaeter(); }
      };
    });
    nein.onclick = function () { d.close("nein"); };
    ja.onclick = function () { d.close("ja"); };
    ueb.onclick = function () { d.close("uebertragen"); };
    rahmen.addEventListener("pointerdown", ziehAnfang); rahmen.addEventListener("pointermove", ziehen);
    rahmen.addEventListener("pointerup", ziehEnde); rahmen.addEventListener("pointercancel", ziehEnde);
    aus.addEventListener("keydown", tasten);
    return t;
  }

  // Kennung des ersten freien Formats (Verhältnis 0) oder null, wenn die App keins vorgibt
  function freiesFormat() { var f = ed.formate.filter(function (x) { return x[2] === 0; })[0]; return f ? f[0] : null; }
  // Format beim Öffnen und Zurücksetzen: bei einer neuen Bearbeitung das erste Format der App (ein festes setzt gleich den Rahmen),
  // bei einer gespeicherten das freie (der gespeicherte Ausschnitt bleibt)
  function formatAnfang(neu) {
    masse();
    if (!neu) { ed.format = freiesFormat(); return; }
    ed.format = ed.formate[0][0];
    var r = verhaeltnis();
    if (r) ed.e.crop = BB().formatAusschnitt(r, ed.rw, ed.rh);
  }
  function masse() { var q = ed.e.rot % 180 !== 0; ed.rw = q ? ed.pv.height : ed.pv.width; ed.rh = q ? ed.pv.width : ed.pv.height; }
  function verhaeltnis() { var f = ed.formate.filter(function (x) { return x[0] === ed.format; })[0], r = f ? f[2] : 0; return r < 0 ? ed.rw / ed.rh : r; }
  function an(b, ja) { b.classList.toggle("bf-an", ja); b.setAttribute("aria-pressed", ja ? "true" : "false"); }
  function beschriften() {
    var t = ed.t, e = ed.e;
    Object.keys(t.regler).forEach(function (k) { t.namen[k].textContent = reglerText(ed.T, k, e[k]); });
    t.zurueck.disabled = BB().istStandard(e);
  }
  function abgleichen() {
    var t = ed.t, e = ed.e, kann = BB().kannFilter();
    masse();
    // ohne Farbfilter im Browser (wie im Vorbild): kein Reiter „Filter“, keine Regler Helligkeit, Kontrast, Farbe. Verbessern, Wärme,
    // Vignette und Begradigen rechnet der Rechenkern auf den Bildpunkten, sie bleiben.
    if (!kann && ed.werkzeug === "filter") ed.werkzeug = "schnitt";
    Array.prototype.forEach.call(t.werkzeuge.children, function (b) { an(b, b.dataset.wert === ed.werkzeug); b.hidden = !kann && b.dataset.wert === "filter"; });
    ["bri", "con", "sat"].forEach(function (k) { t.regler[k].parentNode.hidden = !kann; });
    t.schnitt.hidden = ed.werkzeug !== "schnitt"; t.licht.hidden = ed.werkzeug !== "licht"; t.filter.hidden = ed.werkzeug !== "filter";
    Array.prototype.forEach.call(t.fmt.children, function (b) { an(b, b.dataset.wert === ed.format); });
    an(t.auto, e.auto); an(t.orig, ed.original); t.origHinweis.hidden = !ed.original;
    Object.keys(t.regler).forEach(function (k) { t.regler[k].value = e[k]; });
    t.weiter.hidden = !ed.andere;
    t.ueb.textContent = ed.T.uebertragen(ed.andere);
    beschriften();
    if (ed.werkzeug === "filter") filterKacheln();
    zeichnen();
  }
  function spaeter() { var raf = wurzel.requestAnimationFrame || function (f) { return setTimeout(f, 16); }; var nr = ++plan; raf(function () { if (nr === plan) zeichnen(); }); }
  function zeichnen() {
    if (!ed) return;
    var schnitt = ed.werkzeug === "schnitt" && !ed.original, e = ed.original ? BB().standard() : ed.e;
    var c = BB().backen(ed.pv, schnitt ? Object.assign({}, e, { crop: [0, 0, 1, 1] }) : e, 900), cv = ed.t.cv;
    cv.width = c.width; cv.height = c.height; cv.getContext("2d").drawImage(c, 0, 0);
    // das Bild steht oben fest (CSS sticky): beim Rollen zu einem Knopf (Tab-Taste) bleibt darunter Platz, damit nichts verdeckt ist
    ed.t.inhalt.style.scrollPaddingTop = (ed.t.buehne.offsetHeight + 8) + "px";
    rahmenZeigen();
  }
  function rahmenZeigen() {
    var t = ed.t, b = t.aus, c = ed.e.crop, quer = ed.e.rot % 180 !== 0;
    b.hidden = ed.werkzeug !== "schnitt" || ed.original;
    b.style.left = c[0] * 100 + "%"; b.style.top = c[1] * 100 + "%"; b.style.width = c[2] * 100 + "%"; b.style.height = c[3] * 100 + "%";
    var pw = Math.round(c[2] * (quer ? ed.src.height : ed.src.width)), ph = Math.round(c[3] * (quer ? ed.src.width : ed.src.height));
    t.groesse.textContent = ed.T.ausschnitt(pw, ph);
  }
  function filterKacheln() {
    var feld = ed.t.filter; feld.textContent = "";
    BB().FILTER.forEach(function (f) {
      var b = knopf("bf-kachel", null, f[0]); an(b, ed.e.fil === f[0]);
      b.appendChild(BB().backen(ed.pv, Object.assign({}, ed.e, { fil: f[0] }), 150)); b.appendChild(el("span", null, f[1]));
      b.onclick = function () { ed.e.fil = f[0]; ed.original = false; abgleichen(); };
      feld.appendChild(b);
    });
  }
  function formatSetzen(id) {
    ed.format = id; masse();
    var r = verhaeltnis();
    if (r) ed.e.crop = BB().formatAusschnitt(r, ed.rw, ed.rh);
    abgleichen();
  }
  // Ausschnitt mit Finger oder Maus: Rahmen verschieben oder an einer Ecke ziehen
  function ziehAnfang(ev) {
    if (!ed || ed.werkzeug !== "schnitt" || ed.original) return;
    var h = ev.target.dataset.h || (ev.target === ed.t.aus ? "move" : ""); if (!h) return;
    ev.preventDefault();
    var r = ed.t.rahmen.getBoundingClientRect();
    ed.zieh = { h: h, x0: ev.clientX, y0: ev.clientY, c: ed.e.crop.slice(), W: r.width, H: r.height };
    try { ed.t.rahmen.setPointerCapture(ev.pointerId); } catch (e) { /* geht auch ohne */ }
  }
  function ziehen(ev) {
    var z = ed && ed.zieh; if (!z) return;
    ed.e.crop = BB().ziehen(z.c, z.h, (ev.clientX - z.x0) / z.W, (ev.clientY - z.y0) / z.H, verhaeltnis(), ed.rw, ed.rh);
    rahmenZeigen(); beschriften();
  }
  function ziehEnde() { if (ed) ed.zieh = null; }
  // Tastatur: Pfeile verschieben den Rahmen um 2 %, mit Umschalt ändern sie seine Größe (Ecke unten rechts)
  function tasten(ev) {
    var p = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[ev.key];
    if (!p || !ed) return;
    ev.preventDefault();
    ed.e.crop = BB().ziehen(ed.e.crop, ev.shiftKey ? "se" : "move", p[0] * 0.02, p[1] * 0.02, verhaeltnis(), ed.rw, ed.rh);
    rahmenZeigen(); beschriften();
  }

  function texteVon(o) {
    var t = {}, k;
    for (k in TEXTE) t[k] = TEXTE[k];
    if (o && o.texte) for (k in o.texte) t[k] = o.texte[k];
    return t;
  }

  function oeffnen(blob, einstellung, o) {
    o = o || {};
    if (ed) return Promise.resolve(null);
    var B = BB(), T = texteVon(o), formate = o.formate && o.formate.length ? o.formate : FORMATE;
    var maxSeite = o.maxSeite || 1920, qualitaet = o.qualitaet || 0.85;
    ed = { laedt: true };
    return B.laden(blob).then(function (src) {
      var t = bauen(T, formate);
      ed = { t: t, T: T, src: src, pv: B.verkleinern(src, 900), e: B.sauber(einstellung) || B.standard(), werkzeug: "schnitt", format: null,
        formate: formate, rw: 1, rh: 1, zieh: null, andere: o.andere || 0, original: false };
      formatAnfang(!B.sauber(einstellung) || B.istStandard(ed.e));
      abgleichen();
      return new Promise(function (ok, nein) {
        var d = t.d;
        d.returnValue = "nein";
        d.addEventListener("close", function () {
          var e = B.sauber(ed.e), weiter = d.returnValue === "uebertragen", ja = d.returnValue === "ja" || weiter;
          ed = null; plan++;
          if (d.parentNode) d.parentNode.removeChild(d);
          if (!ja) { ok(null); return; }
          if (B.istStandard(e)) { ok({ einstellung: null, blob: blob, breite: src.width, hoehe: src.height, uebertragen: weiter }); return; }
          var c = B.backen(src, e, maxSeite);
          B.alsJpeg(c, qualitaet).then(function (b) { ok({ einstellung: e, blob: b, breite: c.width, hoehe: c.height, uebertragen: weiter }); }, nein);
        });
        d.showModal();
      });
    }, function (x) { ed = null; throw x; });
  }

  // null: nichts mehr verändert (dann gilt wieder das Original)
  function uebertragen(von, auf) { var B = BB(), e = B.sauber(B.uebertragen(B.sauber(von) || B.standard(), B.sauber(auf) || B.standard())); return B.istStandard(e) ? null : e; }
  // { blob, breite, hoehe }: mit Einstellung neu gerechnet; ohne Einstellung das Original selbst
  function fassung(blob, einstellung, o) {
    var B = BB(); o = o || {};
    if (einstellung && !B.istStandard(B.sauber(einstellung))) return B.anwenden(blob, einstellung, { maxSeite: o.maxSeite || 1920, qualitaet: o.qualitaet || 0.85 });
    return B.laden(blob).then(function (src) { return { blob: blob, breite: src.width, hoehe: src.height }; });
  }

  wurzel.ImagicosmosBildFenster = { oeffnen: oeffnen, uebertragen: uebertragen, fassung: fassung, FORMATE: FORMATE, TEXTE: TEXTE, reglerText: reglerText,
    offen: function () { return !!(ed && ed.t); } };
})(typeof globalThis !== "undefined" ? globalThis : this);
