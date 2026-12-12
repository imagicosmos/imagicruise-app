// Baustein „bildbearbeitung“ – das Bearbeitungsfenster (seit 1.2.0, ab 1.3.0 im einheitlichen Bedienkonzept „Foto bearbeiten“, Karte #124):
// oben Abbrechen | Titel | Übernehmen, darunter das Foto, darunter ein fest hohes Feld und die Werkzeugreihe Zuschnitt / Anpassen / Filter
// (dazu Zurücksetzen). Am PC stehen Feld und Werkzeuge rechts neben dem Foto (360 breit). Lange auf das Foto drücken zeigt das Original.
// Gerechnet wird alles im Rechenkern (bild-bearbeitung.js, window.ImagicosmosBildBearbeitung), der vorher geladen sein muss.
// Ab 1.3.0 braucht das Fenster den Baustein design ab 1.3.0 (design.js: ImagicosmosDesign.wischleiste, einzelregler, halten).
// Quelle: Repo imagicosmos/bausteine, bildbearbeitung/bild-fenster.js. In den Apps eine Kopie: NICHT VON HAND ÄNDERN.
// Vorbild: der von Mario angenommene Entwurf bildbearbeitung/entwurf.html. Aussehen aus dem Baustein design (--ds-…, ds-knopf).
//
//   ImagicosmosBildFenster.oeffnen(blob, einstellung, { formate, andere, titel, maxSeite, qualitaet, texte, ladeanzeige })
//     → Promise<null | { einstellung | null, blob, breite, hoehe, uebertragen }>
//     null = abgebrochen; einstellung null = wieder das Original (blob ist dann das Original); uebertragen: true = die App soll
//     danach Licht, Farbe und Filter auf die anderen Fotos übertragen (Knopf nur mit andere > 0).
//     ladeanzeige (ab 1.2.1): nach „Übernehmen“ zeigt der Baustein „Foto wird berechnet …“ (ImagicosmosDesign.arbeit), bis das
//     Ergebnis da ist. false = ohne; "lassen" = die Anzeige bleibt nach dem Ergebnis stehen, die App beendet sie (arbeitEnde), z. B.
//     nach dem Speichern, damit nichts flackert. Bei einem Fehler endet sie immer.
//   ImagicosmosBildFenster.uebertragen(von, auf) → Einstellung oder null
//   ImagicosmosBildFenster.fassung(blob, einstellung, { maxSeite, qualitaet }) → Promise<{ blob, breite, hoehe }>
//   ImagicosmosBildFenster.FORMATE: Vorgabe der Formate, [Kennung, Beschriftung, Breite : Höhe] mit 0 = frei, -1 = wie das Foto
//
// Das Original bleibt immer erhalten: Die App speichert die Einstellung und, wenn sie mag, das gerechnete Bild daneben.
(function (wurzel) {
  "use strict";

  var FORMATE = [["frei", "Frei", 0], ["ganz", "Ganzes Foto", -1], ["4:3", "4:3", 4 / 3], ["3:2", "3:2", 1.5], ["16:9", "16:9", 16 / 9], ["1:1", "1:1", 1], ["3:4", "3:4", 0.75]];
  // original und originalHinweis werden ab 1.3.0 nicht mehr gebraucht (statt des Knopfs: lange auf das Foto drücken); sie bleiben für ältere Apps
  var TEXTE = {
    titel: "Foto bearbeiten", zuruecksetzen: "Zurücksetzen", original: "Original anzeigen",
    werkzeug: "Werkzeug", schnitt: "Zuschnitt", licht: "Anpassen", filter: "Filter",
    links: "↺ Links", rechts: "↻ Rechts", spiegeln: "⇋ Spiegeln", linksName: "Links drehen", rechtsName: "Rechts drehen", formate: "Format",
    begradigen: "Begradigen", auto: "✨ Automatisch",
    bri: "Helligkeit", con: "Kontrast", sat: "Farbe", wrm: "Wärme", vig: "Vignette", regler: "Regler", nullStellen: "Auf 0 stellen",
    ausschnitt: function (b, h) { return "Ausschnitt " + b + " × " + h + " Bildpunkte. Rahmen verschieben oder an den Ecken ziehen."; },
    rahmen: "Ausschnitt. Pfeiltasten verschieben, mit Umschalt ändern sie die Größe.",
    originalHinweis: "Du siehst das Original. Noch einmal tippen zeigt wieder die Bearbeitung.",
    originalMarke: "Original", foto: "Foto. Lange drücken zeigt das Original.",
    filterHinweis: "Seitlich wischen für mehr Filter. Lange auf das Foto drücken zeigt das Original.",
    filterHinweisPc: "Maustaste auf dem Foto gedrückt halten zeigt das Original.",
    uebertragen: function (n) { return "Übernehmen und auf " + (n === 1 ? "das andere Foto übertragen" : "die " + n + " anderen Fotos übertragen"); },
    uebertragenHinweis: "Übernimmt die Bearbeitung und überträgt Licht, Farbe und Filter. Zuschnitt, Drehen und Begradigen bleiben bei jedem Foto.",
    berechnen: "Foto wird berechnet …",
    abbrechen: "Abbrechen", uebernehmen: "Übernehmen"
  };
  var REGLER = [["str", -15, 15, 0.5], ["bri", -100, 100, 1], ["con", -100, 100, 1], ["sat", -100, 100, 1], ["wrm", -100, 100, 1], ["vig", 0, 100, 1]];
  var PC_AB = 900;   // ab dieser Fensterbreite: Feld und Werkzeuge rechts neben dem Foto
  var SVG = {
    schnitt: "M6 2v16h16M2 6h16v16", licht: "M4 7h10M18 7h2M4 17h2M10 17h10M16 5a2 2 0 1 1 0 4 2 2 0 0 1 0-4zM8 15a2 2 0 1 1 0 4 2 2 0 0 1 0-4z",
    filter: "M9 5a5 5 0 1 1 0 10A5 5 0 0 1 9 5zM15 5a5 5 0 1 1 0 10 5 5 0 0 1 0-10zM12 10a5 5 0 1 1 0 10 5 5 0 0 1 0-10z",
    zurueck: "M4 12a8 8 0 1 0 2.4-5.7M4 4v4h4"
  };

  function BB() {
    var b = wurzel.ImagicosmosBildBearbeitung;
    if (!b) throw new Error("bildbearbeitung: bild-bearbeitung.js (Rechenkern) muss vor bild-fenster.js geladen sein");
    return b;
  }
  // Bedienteile aus dem Baustein design (ab 1.3.0). Einmal gefunden, bleiben sie gemerkt.
  var teile = null;
  function teileHolen() {
    var D = wurzel.ImagicosmosDesign;
    if (D && D.wischleiste && D.einzelregler && D.halten) teile = D;
    return teile;
  }
  teileHolen();
  var OHNE_DESIGN = "bildbearbeitung ab 1.3.0: Das Bearbeitungsfenster braucht den Baustein design ab 1.3.0 (design.js mit wischleiste, einzelregler, halten). " +
    "Bitte design nachziehen und design.js vor bild-fenster.js laden.";

  function el(tag, klasse, text) {
    var e = wurzel.document.createElement(tag);
    if (klasse) e.className = klasse;
    if (text != null) e.textContent = text;
    return e;
  }
  function knopf(klasse, text, wert) { var b = el("button", klasse, text); b.type = "button"; if (wert != null) b.dataset.wert = wert; return b; }
  function symbol(d) {
    var ns = "http://www.w3.org/2000/svg", s = wurzel.document.createElementNS(ns, "svg"), p = wurzel.document.createElementNS(ns, "path");
    s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("aria-hidden", "true"); p.setAttribute("d", d); s.appendChild(p);
    return s;
  }
  // Beschriftung eines Reglers mit Wert: „Helligkeit +12“, „Begradigen −1,5°“, „Vignette 30“
  function reglerText(T, k, v) { return T[k === "str" ? "begradigen" : k] + " " + reglerWert(k, v); }
  function reglerWert(k, v) { return (v > 0 && k !== "vig" ? "+" : "") + String(v).replace(".", ",").replace("-", "−") + (k === "str" ? "°" : ""); }

  var ed = null, plan = 0;   // ed: Zustand des offenen Fensters

  function bauen(T, formate, D) {
    var d = el("dialog", "bf-fenster"), id = "bf-titel-" + Date.now();
    d.setAttribute("aria-labelledby", id);
    d.lang = wurzel.document.documentElement.lang || "de";   // für die Silbentrennung bei großer Schrift (hyphens)
    // Kopf: Abbrechen | Titel | Übernehmen
    var kopf = el("div", "bf-kopf"), h = el("h2", null, T.titel); h.id = id;
    var nein = knopf("ds-knopf ds-zweit bf-abbrechen", T.abbrechen), ja = knopf("ds-knopf bf-fertig", T.uebernehmen);
    kopf.appendChild(nein); kopf.appendChild(h); kopf.appendChild(ja);

    var innen = el("div", "bf-innen");
    // Foto mit Rahmen zum Zuschneiden; lange drücken zeigt das Original
    var foto = el("div", "bf-foto"); foto.setAttribute("role", "group"); foto.setAttribute("aria-label", T.foto);
    var rahmen = el("div", "bf-rahmen"), cv = el("canvas"); cv.setAttribute("aria-hidden", "true");
    var aus = el("div", "bf-ausschnitt"); aus.tabIndex = 0; aus.setAttribute("role", "group"); aus.setAttribute("aria-label", T.rahmen);
    ["nw", "ne", "sw", "se"].forEach(function (g) { var i = el("i"); i.dataset.h = g; aus.appendChild(i); });
    rahmen.appendChild(cv); rahmen.appendChild(aus); foto.appendChild(rahmen);
    var marke = el("div", "bf-marke", T.originalMarke); marke.hidden = true; marke.setAttribute("aria-live", "polite"); foto.appendChild(marke);

    var unten = el("div", "bf-unten");
    // Werkzeugreihe: Zuschnitt, Anpassen, Filter, dazu Zurücksetzen
    var reihe = el("div", "bf-reihe"), werkzeuge = el("div", "bf-werkzeuge"); werkzeuge.setAttribute("role", "group"); werkzeuge.setAttribute("aria-label", T.werkzeug);
    [["schnitt", T.schnitt], ["licht", T.licht], ["filter", T.filter]].forEach(function (w) {
      var b = knopf("bf-wz", null, w[0]); b.appendChild(symbol(SVG[w[0]])); b.appendChild(el("span", null, w[1])); werkzeuge.appendChild(b);
    });
    var zurueck = knopf("bf-wz bf-zurueck"); zurueck.appendChild(symbol(SVG.zurueck)); zurueck.appendChild(el("span", null, T.zuruecksetzen));
    reihe.appendChild(werkzeuge); reihe.appendChild(zurueck);

    var bereich = el("div", "bf-bereich"); bereich.setAttribute("role", "region"); bereich.setAttribute("aria-label", T.werkzeug);
    // Zuschnitt: Drehen und Spiegeln, Formate als Wischleiste, Begradigen
    var schnitt = el("div", "bf-teil bf-schnitt"), dreh = el("div", "ds-knoepfe bf-dreh");
    var links = knopf("ds-knopf ds-zweit", T.links), rechts = knopf("ds-knopf ds-zweit", T.rechts), spiegel = knopf("ds-knopf ds-zweit", T.spiegeln);
    links.setAttribute("aria-label", T.linksName); rechts.setAttribute("aria-label", T.rechtsName);
    dreh.appendChild(links); dreh.appendChild(rechts); dreh.appendChild(spiegel);
    schnitt.appendChild(dreh);
    var fmt = D.wischleiste(schnitt, { label: T.formate, umbruchAmPc: true, eintraege: formate.map(function (f) { return { id: f[0], name: f[1] }; }),
      wahl: function (fid) { if (ed) { ed.original = false; formatSetzen(fid); } } });
    fmt.element.classList.add("bf-formate");
    var gerade = el("div", "ds-regler bf-gerade"), gl = el("label"), go = el("output"), gi = el("input");
    gi.type = "range"; gi.min = REGLER[0][1]; gi.max = REGLER[0][2]; gi.step = REGLER[0][3]; gi.dataset.wert = "str"; gi.id = id + "-str"; gl.htmlFor = gi.id; go.htmlFor = gi.id;
    gl.textContent = T.begradigen; gerade.appendChild(gl); gerade.appendChild(go); gerade.appendChild(gi);
    schnitt.appendChild(gerade);
    var groesse = el("p", "bf-hinweis bf-groesse"); schnitt.appendChild(groesse);

    // Anpassen: ein Schieber für alle Regler, „✨ Automatisch“ als Schalter. Ohne Farbfilter im Browser fehlen Helligkeit, Kontrast, Farbe.
    var licht = el("div", "bf-teil bf-licht"), kann = BB().kannFilter();
    var liste = [{ id: "auto", name: T.auto, schalter: true, wert: false }];
    REGLER.slice(1).forEach(function (r) {
      if (!kann && (r[0] === "bri" || r[0] === "con" || r[0] === "sat")) return;
      liste.push({ id: r[0], name: T[r[0]], min: r[1], max: r[2], schritt: r[3], wert: 0, format: function (v) { return reglerWert(r[0], v); } });
    });
    var regler = D.einzelregler(licht, { regler: liste, gewaehlt: kann ? "bri" : "wrm", nullText: T.nullStellen, label: T.regler,
      aendern: function (k, w) {
        if (!ed) return;
        ed.e[k] = w; ed.original = false;
        zurueckZeigen(); spaeter();
      } });
    regler.element.classList.add("bf-regler");

    // Filter: Kacheln mit Vorschau des eigenen Fotos
    var filter = el("div", "bf-teil bf-filter");
    var kacheln = D.wischleiste(filter, { label: T.filter, umbruchAmPc: true, eintraege: [], gewaehlt: "none",
      wahl: function (f) { if (!ed) return; ed.e.fil = f; ed.original = false; zurueckZeigen(); zeichnen(); } });
    kacheln.element.classList.add("bf-kacheln");
    var filterHinweis = el("p", "bf-hinweis bf-filter-hinweis"); filter.appendChild(filterHinweis);

    [schnitt, licht, filter].forEach(function (x) { bereich.appendChild(x); });

    // Übertragen (nur mit anderen Fotos)
    var weiter = el("div", "bf-weiter"), ueb = knopf("ds-knopf ds-zweit bf-uebertragen", ""), uebHinweis = el("p", "ds-nur-vorleser", T.uebertragenHinweis);
    uebHinweis.id = id + "-ueb"; ueb.setAttribute("aria-describedby", uebHinweis.id);
    weiter.appendChild(ueb); weiter.appendChild(uebHinweis);

    unten.appendChild(bereich); unten.appendChild(weiter); unten.appendChild(reihe);
    innen.appendChild(foto); innen.appendChild(unten);
    d.appendChild(kopf); d.appendChild(innen);
    wurzel.document.body.appendChild(d);

    var t = { d: d, foto: foto, cv: cv, rahmen: rahmen, aus: aus, marke: marke, unten: unten, zurueck: zurueck, werkzeuge: werkzeuge, bereich: bereich,
      schnitt: schnitt, licht: licht, filter: filter, fmt: fmt, groesse: groesse, gerade: gi, geradeWert: go, regler: regler, kacheln: kacheln,
      filterHinweis: filterHinweis, weiter: weiter, ueb: ueb, kann: kann };

    werkzeuge.onclick = function (ev) { var b = ev.target.closest("button"); if (b && ed) { ed.werkzeug = b.dataset.wert; abgleichen(); } };
    // jede Änderung zeigt wieder die Bearbeitung (nicht mehr das Original)
    links.onclick = function () { ed.e = BB().drehen(ed.e, 3); ed.format = freiesFormat(); ed.original = false; abgleichen(); };
    rechts.onclick = function () { ed.e = BB().drehen(ed.e, 1); ed.format = freiesFormat(); ed.original = false; abgleichen(); };
    spiegel.onclick = function () { ed.e = BB().spiegeln(ed.e); ed.original = false; abgleichen(); };
    zurueck.onclick = function () { ed.e = BB().standard(); ed.original = false; formatAnfang(true); abgleichen(); };
    gi.oninput = function () { ed.e.str = +this.value; ed.original = false; go.textContent = reglerWert("str", ed.e.str); zurueckZeigen(); spaeter(); };
    nein.onclick = function () { d.close("nein"); };
    ja.onclick = function () { d.close("ja"); };
    ueb.onclick = function () { d.close("uebertragen"); };
    rahmen.addEventListener("pointerdown", ziehAnfang); rahmen.addEventListener("pointermove", ziehen);
    rahmen.addEventListener("pointerup", ziehEnde); rahmen.addEventListener("pointercancel", ziehEnde);
    aus.addEventListener("keydown", tasten);
    // Original: lange auf das Foto drücken (nicht beim Ziehen des Rahmens), Tastatur: Leertaste auf dem Foto
    t.halten = D.halten(foto, {
      pruefen: function (ev) { return !(ed && ed.werkzeug === "schnitt" && ev.target.closest && ev.target.closest(".bf-ausschnitt")); },
      an: function () { if (!ed) return; ed.original = true; zeichnen(); if (wurzel.navigator && wurzel.navigator.vibrate) { try { wurzel.navigator.vibrate(10); } catch (x) { /* ohne */ } } },
      aus: function () { if (!ed) return; ed.original = false; zeichnen(); }
    });
    // PC: Feld und Werkzeuge rechts (Klasse bf-pc); ds-breit lässt die Wischleisten dort umbrechen
    t.pcFrage = wurzel.matchMedia ? wurzel.matchMedia("(min-width: " + PC_AB + "px)") : null;
    t.pcWechsel = function () { var pc = !!(t.pcFrage && t.pcFrage.matches); d.classList.toggle("bf-pc", pc); unten.classList.toggle("ds-breit", pc); hinweisZeigen(); };
    if (t.pcFrage) { if (t.pcFrage.addEventListener) t.pcFrage.addEventListener("change", t.pcWechsel); else if (t.pcFrage.addListener) t.pcFrage.addListener(t.pcWechsel); }
    t.pcWechsel();
    // das Foto füllt seinen Platz (gleich groß bei jedem Werkzeug)
    if (wurzel.ResizeObserver) { t.ro = new wurzel.ResizeObserver(function () { passen(); }); t.ro.observe(foto); }
    return t;
  }
  function hinweisZeigen() { if (ed && ed.t) ed.t.filterHinweis.textContent = ed.t.d.classList.contains("bf-pc") ? ed.T.filterHinweisPc : ed.T.filterHinweis; }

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
  function zurueckZeigen() { ed.t.zurueck.disabled = BB().istStandard(ed.e); }
  // Vorschaubilder der Filter: das eigene Foto mit der jetzigen Bearbeitung und je einem Filter, quadratisch zugeschnitten
  function filterEintraege() {
    return BB().FILTER.map(function (f) {
      return { id: f[0], name: f[1], bild: function (c) {
        var b = BB().backen(ed.klein, Object.assign({}, ed.e, { fil: f[0] }), 144), k = Math.max(c.width / b.width, c.height / b.height);
        c.getContext("2d").drawImage(b, (c.width - b.width * k) / 2, (c.height - b.height * k) / 2, b.width * k, b.height * k);
      } };
    });
  }
  function abgleichen() {
    var t = ed.t, e = ed.e;
    masse();
    // ohne Farbfilter im Browser (wie im Vorbild): kein Werkzeug „Filter“; Verbessern, Wärme, Vignette und Begradigen rechnet der
    // Rechenkern auf den Bildpunkten, sie bleiben.
    if (!t.kann && ed.werkzeug === "filter") ed.werkzeug = "schnitt";
    Array.prototype.forEach.call(t.werkzeuge.children, function (b) {
      b.setAttribute("aria-pressed", b.dataset.wert === ed.werkzeug ? "true" : "false"); b.hidden = !t.kann && b.dataset.wert === "filter";
    });
    t.schnitt.hidden = ed.werkzeug !== "schnitt"; t.licht.hidden = ed.werkzeug !== "licht"; t.filter.hidden = ed.werkzeug !== "filter";
    t.fmt.setzen(ed.format);
    ["auto", "bri", "con", "sat", "wrm", "vig"].forEach(function (k) { if (t.regler.wert(k) !== undefined && t.regler.wert(k) !== e[k]) t.regler.setzen(k, e[k]); });
    t.gerade.value = e.str; t.geradeWert.textContent = reglerWert("str", e.str);
    t.weiter.hidden = !ed.andere;
    t.ueb.textContent = ed.T.uebertragen(ed.andere);
    zurueckZeigen();
    if (ed.werkzeug === "filter") { t.kacheln.neu(filterEintraege()); t.kacheln.setzen(e.fil); }
    else if (ed.werkzeug === "licht") t.regler.waehlen(t.regler.gewaehlt());   // gewählten Regler sichtbar rollen
    hinweisZeigen();
    zeichnen();
  }
  function spaeter() { var raf = wurzel.requestAnimationFrame || function (f) { return setTimeout(f, 16); }; var nr = ++plan; raf(function () { if (nr === plan) zeichnen(); }); }
  function zeichnen() {
    if (!ed) return;
    var schnitt = ed.werkzeug === "schnitt" && !ed.original, e = ed.original ? BB().standard() : ed.e;
    var c = BB().backen(ed.pv, schnitt ? Object.assign({}, e, { crop: [0, 0, 1, 1] }) : e, 900), cv = ed.t.cv;
    cv.width = c.width; cv.height = c.height; cv.getContext("2d").drawImage(c, 0, 0);
    ed.t.marke.hidden = !ed.original;
    passen();
    rahmenZeigen();
  }
  // Foto in seinen Platz einpassen (12 Punkte Rand), Seitenverhältnis bleibt
  function passen() {
    if (!ed || !ed.t) return;
    var f = ed.t.foto, cv = ed.t.cv, aw = f.clientWidth - 24, ah = f.clientHeight - 24;
    if (aw <= 0 || ah <= 0 || !cv.width) return;
    var k = Math.min(aw / cv.width, ah / cv.height);
    ed.t.rahmen.style.width = Math.max(1, Math.floor(cv.width * k)) + "px"; ed.t.rahmen.style.height = Math.max(1, Math.floor(cv.height * k)) + "px";
  }
  function rahmenZeigen() {
    var t = ed.t, b = t.aus, c = ed.e.crop, quer = ed.e.rot % 180 !== 0;
    b.hidden = ed.werkzeug !== "schnitt" || ed.original;
    b.style.left = c[0] * 100 + "%"; b.style.top = c[1] * 100 + "%"; b.style.width = c[2] * 100 + "%"; b.style.height = c[3] * 100 + "%";
    var pw = Math.round(c[2] * (quer ? ed.src.height : ed.src.width)), ph = Math.round(c[3] * (quer ? ed.src.width : ed.src.height));
    t.groesse.textContent = ed.T.ausschnitt(pw, ph);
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
    rahmenZeigen(); zurueckZeigen();
  }
  function ziehEnde() { if (ed) ed.zieh = null; }
  // Tastatur: Pfeile verschieben den Rahmen um 2 %, mit Umschalt ändern sie seine Größe (Ecke unten rechts)
  function tasten(ev) {
    var p = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[ev.key];
    if (!p || !ed) return;
    ev.preventDefault();
    ed.e.crop = BB().ziehen(ed.e.crop, ev.shiftKey ? "se" : "move", p[0] * 0.02, p[1] * 0.02, verhaeltnis(), ed.rw, ed.rh);
    rahmenZeigen(); zurueckZeigen();
  }

  // erst weiter, wenn der Browser einmal gezeichnet hat (requestAnimationFrame, dann setTimeout 0); in einem verdeckten Tab ruft er
  // requestAnimationFrame nicht auf, deshalb spätestens nach 100 ms. Ohne Anzeige gleich weiter.
  function einBild(f, warten) {
    if (!warten) { f(); return; }
    var los = false, weiter = function () { if (los) return; los = true; setTimeout(f, 0); };
    if (wurzel.requestAnimationFrame) wurzel.requestAnimationFrame(weiter);
    setTimeout(weiter, 100);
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
    var D = teileHolen();
    if (!D) {   // design zu alt oder nicht geladen: verständlich melden, nichts bleibt hängen
      if (wurzel.console) wurzel.console.error(OHNE_DESIGN);
      return Promise.reject(new Error(OHNE_DESIGN));
    }
    var B = BB(), T = texteVon(o), formate = o.formate && o.formate.length ? o.formate : FORMATE;
    var maxSeite = o.maxSeite || 1920, qualitaet = o.qualitaet || 0.85;
    ed = { laedt: true };
    return B.laden(blob).then(function (src) {
      ed = { T: T, src: src, pv: B.verkleinern(src, 900), klein: B.verkleinern(src, 200), e: B.sauber(einstellung) || B.standard(), werkzeug: "schnitt", format: null,
        formate: formate, rw: 1, rh: 1, zieh: null, andere: o.andere || 0, original: false };
      var t;
      try { t = bauen(T, formate, D); } catch (x) { ed = null; throw x; }
      ed.t = t;
      formatAnfang(!B.sauber(einstellung) || B.istStandard(ed.e));
      abgleichen();
      return new Promise(function (ok, nein) {
        var d = t.d;
        d.returnValue = "nein";
        d.addEventListener("close", function () {
          var e = B.sauber(ed.e), weiter = d.returnValue === "uebertragen", ja = d.returnValue === "ja" || weiter;
          t.halten.ende(); if (t.ro) t.ro.disconnect();
          if (t.pcFrage) { if (t.pcFrage.removeEventListener) t.pcFrage.removeEventListener("change", t.pcWechsel); else if (t.pcFrage.removeListener) t.pcFrage.removeListener(t.pcWechsel); }
          ed = null; plan++;
          if (d.parentNode) d.parentNode.removeChild(d);
          if (!ja) { ok(null); return; }
          if (B.istStandard(e)) { ok({ einstellung: null, blob: blob, breite: src.width, hoehe: src.height, uebertragen: weiter }); return; }
          // Rechnen dauert am Handy bei großen Fotos Sekunden (backen ist synchron): erst die Ladeanzeige zeichnen lassen, dann rechnen
          var DS = o.ladeanzeige === false ? null : wurzel.ImagicosmosDesign, mitAnzeige = !!(DS && DS.arbeit && DS.arbeitEnde);
          if (mitAnzeige) DS.arbeit(T.berechnen);
          var ende = function () { if (mitAnzeige) DS.arbeitEnde(); };
          einBild(function () {
            var c;
            try { c = B.backen(src, e, maxSeite); } catch (x) { ende(); nein(x); return; }
            B.alsJpeg(c, qualitaet).then(function (b) {
              if (o.ladeanzeige !== "lassen") ende();
              ok({ einstellung: e, blob: b, breite: c.width, hoehe: c.height, uebertragen: weiter });
            }, function (x) { ende(); nein(x); });
          }, mitAnzeige);
        });
        d.showModal();
        passen();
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
    offen: function () { return !!(ed && ed.t); }, PC_AB: PC_AB };
})(typeof globalThis !== "undefined" ? globalThis : this);
