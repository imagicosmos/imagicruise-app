// Baustein „pc-rahmen“ – der gemeinsame Rahmen aller PC-Programme: Seitenleiste links, Kopfzeile mit Pfad und Suche,
// Band „neue Fassung“ und ein Rechtsklick-Menü als Hilfsmittel. Karte #141 (Mario, 08.12.2026: „#141 Etappe 2 ja bauen“),
// nach dem Entwurf imagicosmos/docs/entwuerfe/pc-rahmen/index.html, herausgelöst aus der Seitenleiste des Imagichron Studios.
// Quelle: Repo imagicosmos/bausteine, pc-rahmen/pc-rahmen.js. In den Apps eine Kopie: NICHT VON HAND ÄNDERN.
//
// Farben und Schrift kommen aus dem Baustein design (ab 1.4.0): <html data-marke="imagichron"> und für Dunkel data-theme="dark".
// Unter 840 Punkten Breite ist vom Rahmen nichts zu sehen und nichts aktiv (keine Tastenkürzel, kein Rechtsklick-Menü):
// Dort bleibt die Handy-Bedienung der App, ihr Inhalt steht allein da.
// Texte der App nur per textContent. Die Rechenteile laufen auch unter Node.js (Tests), die Oberfläche nur im Browser.
// Ohne fremden Code.
(function (wurzel) {
  "use strict";

  var VERSION = "1.1.0";
  var GRENZE = 840;                    // ab hier PC (gleiche Grenze wie arbeitsflaeche)
  var ALLGEMEIN = [                     // Gruppe „Allgemein“, in allen Programmen gleich
    { id: "einstellungen", name: "Einstellungen", symbol: "zahn" },
    { id: "neuigkeiten", name: "Neuigkeiten", symbol: "stern" },
    { id: "hilfe", name: "Hilfe", symbol: "buch", merken: false },
    // „Neu starten“ nur, wenn die App ihn angibt (allgemein: { neustart: "Imagicruise neu starten" }), ab 1.1.0
    { id: "neustart", name: "Neu starten", symbol: "neustart", merken: false, nurMitAngabe: true },
    { id: "beenden", name: "Beenden", symbol: "aus", merken: false },
  ];
  var TEXTE = {
    allgemein: "Allgemein", suchen: "Suchen", schmal: "Schmale Leiste (Strg+B)", breit: "Leiste breit schalten (Strg+B)", menue: "Kontextmenü",
    ansehen: "Ansehen", spaeter: "Später", leiste: "Seitenleiste", pfad: "Wo du bist", neu: "Neu",
  };

  // Symbole im 24er-Feld (Linien), Namen frei wählbar über `symbol`; sonst ein eigener Pfad („M…“) oder ein SVG-Element
  var SYMBOLE = {
    haus: '<path d="M3 11 12 4l9 7"/><path d="M5 10v10h14V10"/>',
    zahn: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1"/>',
    stern: '<path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/>',
    buch: '<path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z"/><path d="M4 19V5"/>',
    aus: '<path d="M12 3v9"/><path d="M6.4 6.4a8 8 0 1 0 11.2 0"/>',
    neustart: '<path d="M20 12a8 8 0 1 1-2.34-5.66"/><path d="M13.7 6.3h4v-4"/>',
    bild: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="m21 17-5-5-9 8"/>',
    kopie: '<rect x="8" y="8" width="13" height="13" rx="2"/><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3"/>',
    pruef: '<path d="M9 12l2 2 4-4"/><circle cx="12" cy="12" r="9"/>',
    kal: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
    person: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/>',
    papier: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
    ordner: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
    uhr: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    auge: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
    welt: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
    liste: '<path d="M9 6h12M9 12h12M9 18h12M4 6h.01M4 12h.01M4 18h.01"/>',
    karte: '<path d="m9 4-6 2v14l6-2 6 2 6-2V4l-6 2z"/><path d="M9 4v14M15 6v14"/>',
    schiff: '<path d="M3 17l2 3h14l2-3"/><path d="M5 17V10l7-3 7 3v7"/><path d="M12 3v4"/>',
    teilen: '<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.6 13.5 6.8 4M15.4 6.5l-6.8 4"/>',
    bericht: '<path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5M9 13h7M9 17h7"/>',
    video: '<rect x="3" y="6" width="13" height="12" rx="2"/><path d="m16 10 5-3v10l-5-3"/>',
    senden: '<path d="M4 12 20 4l-6 16-3-7z"/>',
    punkt: '<circle cx="12" cy="12" r="3"/>',
  };
  var LEISTE_SYMBOL = '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16"/>';
  var SUCHE_SYMBOL = '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>';

  // --- Rechenteile (auch unter Node.js) ----------------------------------------------------------------

  // PC oder nicht: ab 840 Punkten Breite
  function istPc(breite) { return Number(breite) >= GRENZE; }

  // Zähler lesbar: 70000 → "70.000", "1.500" bleibt, 0 / leer / null → "" (dann steht nichts da)
  function zahlText(z) {
    if (z === null || z === undefined || z === "" || z === 0 || z === false) return "";
    if (typeof z === "number" && isFinite(z)) {
      var s = String(Math.round(Math.abs(z))).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
      return (z < 0 ? "−" : "") + s;
    }
    return String(z);
  }

  // Schriftzug der Marke: "Imagichron" → { vorne: "Imagi", farbig: "chron" } (der zweite Teil im Farbverlauf).
  // Andere Namen: alles schlicht.
  function schriftzug(name) {
    var t = String(name || "");
    var m = /^(Imagi)(\S+)$/.exec(t);
    return m ? { vorne: m[1], farbig: m[2] } : { vorne: t, farbig: "" };
  }

  // Bereiche der App und Gruppe „Allgemein“ zu einer flachen Liste:
  //   { art: "gruppe", name } | { art: "punkt", id, name, symbol, zahl, neu, ebene: 0|1, eltern, merken }
  // bereiche: [{ gruppe: "Diese Zeitreise" }, { id, name, symbol?, zahl?, neu?, unter: [{ id, name, zahl? }] }, …]
  // allgemein: false (keine Gruppe) oder { einstellungen: "Name" | false, …, neustart?: "Imagicruise neu starten", beenden: "Imagichron beenden" }
  // „neustart“ erscheint nur, wenn die App ihn angibt (Text oder true); die anderen sind da, solange sie nicht false sind.
  // Wirft einen Fehler bei doppelten oder fehlenden Kennungen (das wäre ein Fehler der App).
  function punkteAus(bereiche, allgemein) {
    var aus = [], ids = {};
    function eins(b, ebene, eltern) {
      if (!b) return;
      if (b.gruppe !== undefined && b.id === undefined) { if (ebene === 0) aus.push({ art: "gruppe", name: String(b.gruppe) }); return; }
      if (b.id === undefined || b.id === null || b.id === "") throw new Error("pc-rahmen: Punkt ohne id (" + (b.name || "?") + ")");
      var id = String(b.id);
      if (ids[id]) throw new Error("pc-rahmen: id „" + id + "“ kommt doppelt vor");
      ids[id] = true;
      aus.push({ art: "punkt", id: id, name: String(b.name == null ? id : b.name), symbol: b.symbol || (ebene ? null : "punkt"),
        zahl: b.zahl, neu: !!b.neu, ebene: ebene, eltern: eltern, merken: b.merken !== false, titel: b.titel ? String(b.titel) : "",
        allgemein: !!b.allgemein });
      (b.unter || []).forEach(function (u) { eins(u, 1, id); });
    }
    (bereiche || []).forEach(function (b) { eins(b, 0, null); });
    if (allgemein !== false) {
      var a = allgemein || {}, liste = [];
      ALLGEMEIN.forEach(function (p) {
        if (a[p.id] === false) return;
        if (p.nurMitAngabe && !a[p.id]) return;
        liste.push({ id: p.id, name: typeof a[p.id] === "string" ? a[p.id] : p.name, symbol: p.symbol, merken: p.merken, allgemein: true });
      });
      if (liste.length) {
        aus.push({ art: "gruppe", name: typeof a.titel === "string" ? a.titel : TEXTE.allgemein, allgemein: true });
        liste.forEach(function (p) { eins(p, 0, null); });
      }
    }
    return aus;
  }

  // Merker für „schmal“ lesen und schreiben (localStorage oder Ersatz mit getItem/setItem). Fehler zählen als „nicht gemerkt“.
  function schmalLesen(speicher, schluessel) {
    try { var w = speicher && speicher.getItem(schluessel); return w === "1" ? true : w === "0" ? false : null; } catch (e) { return null; }
  }
  function schmalMerken(speicher, schluessel, an) {
    try { if (speicher) speicher.setItem(schluessel, an ? "1" : "0"); return true; } catch (e) { return false; }
  }
  function schluesselFuer(marke) { return "imagicosmos.pcRahmen." + (marke || "app") + ".schmal"; }

  // Tastenkürzel: Strg+B → "schmal", Strg+K → "suche", sonst null. Fett im Schreibfeld (contenteditable) bleibt Strg+B.
  function taste(e) {
    if (!e || !(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) return null;
    var k = String(e.key || "").toLowerCase();
    if (k === "b") return e.imSchreibfeld ? null : "schmal";
    if (k === "k") return "suche";
    return null;
  }

  // Lage des Rechtsklick-Menüs: an der Maus, aber ganz im Fenster (8 Punkte Rand)
  function menueLage(x, y, breite, hoehe, fensterBreite, fensterHoehe) {
    var r = 8;
    return { links: Math.max(r, Math.min(x, fensterBreite - breite - r)), oben: Math.max(r, Math.min(y, fensterHoehe - hoehe - r)) };
  }

  // Einträge des Rechtsklick-Menüs prüfen: [{ name, taste?, gefahr?, tun }, "-", …] → nur gültige, ohne Trenner am Rand
  function menueEintraege(liste) {
    var aus = [];
    (liste || []).forEach(function (e) {
      if (e === "-" || (e && e.trenner)) { if (aus.length && aus[aus.length - 1] !== "-") aus.push("-"); return; }
      if (e && e.name) aus.push({ name: String(e.name), taste: e.taste ? String(e.taste) : "", gefahr: !!e.gefahr, tun: e.tun, aus: !!e.aus });
    });
    while (aus.length && aus[aus.length - 1] === "-") aus.pop();
    return aus;
  }

  // Pfad: ["Meine Zeitreisen", { name: "28 Jahre", id: "uebersicht" }] → [{ name, id, letzter }]
  function pfadTeile(pfad) {
    var t = (pfad || []).filter(function (p) { return p !== null && p !== undefined && p !== ""; }).map(function (p) {
      return typeof p === "object" ? { name: String(p.name == null ? "" : p.name), id: p.id == null ? null : String(p.id) } : { name: String(p), id: null };
    });
    t.forEach(function (p, i) { p.letzter = i === t.length - 1; });
    return t;
  }

  // --- Oberfläche (nur im Browser) ----------------------------------------------------------------

  function el(tag, klasse, text) {
    var e = document.createElement(tag);
    if (klasse) e.className = klasse;
    if (text !== undefined && text !== null) e.textContent = text;
    return e;
  }
  function svgAus(symbol) {
    var NS = "http://www.w3.org/2000/svg";
    if (symbol && symbol.nodeType === 1) { var k = symbol.cloneNode(true); k.setAttribute("aria-hidden", "true"); k.classList.add("pr-sym"); return k; }
    var s = document.createElementNS(NS, "svg");
    s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("aria-hidden", "true"); s.setAttribute("class", "pr-sym");
    if (typeof symbol === "string" && SYMBOLE[symbol]) s.innerHTML = SYMBOLE[symbol];
    else if (typeof symbol === "string" && /^[Mm][\d\s.,-]/.test(symbol)) { var p = document.createElementNS(NS, "path"); p.setAttribute("d", symbol); s.appendChild(p); }
    else s.innerHTML = SYMBOLE.punkt;
    return s;
  }
  function svgFest(inhalt, klasse) {
    var s = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("aria-hidden", "true"); s.setAttribute("class", klasse || "pr-sym");
    s.innerHTML = inhalt;
    return s;
  }
  function schreibfeld(z) { return !!(z && z.closest && z.closest("[contenteditable=''],[contenteditable='true']")); }

  // Startet den Rahmen im Behälter `ziel` (Vorgabe document.body). Was schon im Behälter steht, kommt in den Inhalt.
  function starten(o) {
    o = o || {};
    if (typeof document === "undefined") throw new Error("pc-rahmen: starten geht nur im Browser");
    var ziel = o.ziel || document.body;
    var programm = o.programm || {};
    var texte = {}; Object.keys(TEXTE).forEach(function (k) { texte[k] = (o.texte && o.texte[k]) || TEXTE[k]; });
    var root = document.documentElement;
    var marke = programm.marke || root.getAttribute("data-marke") || "";
    var speicher = o.speicher !== undefined ? o.speicher : (function () { try { return wurzel.localStorage; } catch (e) { return null; } })();
    var schluessel = o.merkSchluessel || schluesselFuer(marke);
    var mq = wurzel.matchMedia ? wurzel.matchMedia("(min-width: " + GRENZE + "px)") : null;
    var bereiche = o.bereiche || [], allgemein = o.allgemein, aktiv = o.aktiv == null ? null : String(o.aktiv);
    var punkte = [], knoepfe = {}, zahlen = {}, neuMarken = {};
    var schmal = schmalLesen(speicher, schluessel);
    if (schmal === null) schmal = !!o.schmal;
    var aktuelleBand = null;

    // Gerüst
    var rahmen = el("div", "pr-rahmen");
    var alt = []; while (ziel.firstChild) { alt.push(ziel.firstChild); ziel.removeChild(ziel.firstChild); }
    var leiste = el("aside", "pr-leiste"); leiste.setAttribute("aria-label", texte.leiste);
    var lkopf = el("div", "pr-lkopf");
    var logo = null;
    if (programm.logo) {
      logo = el("img", "pr-logo"); logo.alt = ""; logo.src = programm.logo;
      logo.addEventListener("click", function () { if (schmal) schmalSetzen(false); });
      lkopf.appendChild(logo);
    }
    var wort = el("div", "pr-wort");
    var zug = el("div", "pr-zug"), sz = schriftzug(programm.name);
    zug.appendChild(document.createTextNode(sz.vorne));
    if (sz.farbig) zug.appendChild(el("span", null, sz.farbig));
    wort.appendChild(zug);
    if (programm.zusatz) wort.appendChild(el("div", "pr-zusatz", programm.zusatz));
    lkopf.appendChild(wort);
    var umschalter = el("button", "pr-umschalten"); umschalter.type = "button";
    umschalter.appendChild(svgFest(LEISTE_SYMBOL));
    umschalter.addEventListener("click", function () { schmalSetzen(!schmal); });
    lkopf.appendChild(umschalter);
    var nav = el("nav", "pr-nav"); nav.setAttribute("aria-label", programm.name || texte.leiste);
    var fuss = el("div", "pr-fuss");
    leiste.appendChild(lkopf); leiste.appendChild(nav); leiste.appendChild(fuss);

    var haupt = el("div", "pr-haupt");
    var kopf = el("header", "pr-kopf");
    var pfadEl = el("nav", "pr-pfad"); pfadEl.setAttribute("aria-label", texte.pfad);
    kopf.appendChild(pfadEl);
    var suche = null, sucheFeld = null;
    if (o.suche !== false) {
      var so = o.suche || {};
      suche = el("label", "pr-suche");
      suche.appendChild(svgFest(SUCHE_SYMBOL, "pr-suche-sym"));
      sucheFeld = el("input"); sucheFeld.type = "search"; sucheFeld.placeholder = so.platzhalter || texte.suchen;
      sucheFeld.setAttribute("aria-label", so.platzhalter || texte.suchen); sucheFeld.setAttribute("aria-keyshortcuts", "Control+K");
      suche.appendChild(sucheFeld);
      var kb = el("span", "pr-tasten"); kb.setAttribute("aria-hidden", "true");
      kb.appendChild(el("kbd", null, "Strg")); kb.appendChild(el("kbd", null, "K"));
      suche.appendChild(kb);
      sucheFeld.addEventListener("input", function () { if (o.beiSuche) o.beiSuche(sucheFeld.value, false); });
      sucheFeld.addEventListener("keydown", function (e) {
        if (e.key === "Enter") { e.preventDefault(); if (o.beiSuche) o.beiSuche(sucheFeld.value, true); }
        else if (e.key === "Escape" && sucheFeld.value) { e.preventDefault(); sucheFeld.value = ""; if (o.beiSuche) o.beiSuche("", false); }
      });
      kopf.appendChild(suche);
    }
    var kopfRechts = el("div", "pr-kopf-rechts");
    kopf.appendChild(kopfRechts);
    var band = el("div", "pr-band"); band.setAttribute("role", "status"); band.hidden = true;
    var inhalt = el("main", "pr-inhalt");
    alt.forEach(function (n) { inhalt.appendChild(n); });
    haupt.appendChild(kopf); haupt.appendChild(band); haupt.appendChild(inhalt);
    rahmen.appendChild(leiste); rahmen.appendChild(haupt);
    ziel.appendChild(rahmen);
    ziel.classList.add("pr-ziel");

    var menue = el("div", "pr-menue"); menue.setAttribute("role", "menu"); menue.setAttribute("aria-label", texte.menue); menue.hidden = true;
    document.body.appendChild(menue);
    // Name beim Darüberfahren in der schmalen Leiste: ein Hinweis für alle Punkte, fest im Fenster (wird nicht abgeschnitten)
    var tipp = el("div", "pr-tipp"); tipp.setAttribute("aria-hidden", "true"); tipp.hidden = true;
    document.body.appendChild(tipp);
    function tippZeigen(e) {
      var b = e.target.closest && e.target.closest(".pr-punkt");
      if (!b || !schmal || !pcJetzt()) return;
      if (e.type === "focusin" && !(b.matches && b.matches(":focus-visible"))) return;
      tipp.textContent = b.querySelector(".pr-txt").textContent;
      tipp.hidden = false;
      var r = b.getBoundingClientRect(), l = leiste.getBoundingClientRect();
      tipp.style.left = Math.round(l.right + 6) + "px";
      tipp.style.top = Math.round(r.top + r.height / 2 - tipp.offsetHeight / 2) + "px";
    }
    function tippWeg() { tipp.hidden = true; }
    nav.addEventListener("mouseover", tippZeigen);
    nav.addEventListener("focusin", tippZeigen);
    nav.addEventListener("mouseleave", tippWeg);
    nav.addEventListener("focusout", tippWeg);
    nav.addEventListener("scroll", tippWeg);

    // Leiste zeichnen
    function zeichnen() {
      punkte = punkteAus(bereiche, allgemein);
      knoepfe = {};
      while (nav.firstChild) nav.removeChild(nav.firstChild);
      punkte.forEach(function (p) {
        if (p.art === "gruppe") { var g = el("div", "pr-gruppe", p.name); nav.appendChild(g); return; }
        var b = el("button", "pr-punkt" + (p.ebene ? " pr-unter" : "") + (p.allgemein && p.id === "beenden" ? " pr-beenden" : ""));
        b.type = "button"; b.dataset.id = p.id;
        if (p.titel) b.title = p.titel;
        if (p.symbol) b.appendChild(svgAus(p.symbol));
        b.appendChild(el("span", "pr-txt", p.name));
        var z = el("span", "pr-zahl"); b.appendChild(z);
        var n = el("span", "pr-neu"); n.setAttribute("role", "img"); n.setAttribute("aria-label", texte.neu); b.appendChild(n);
        if (zahlen[p.id] === undefined) zahlen[p.id] = p.zahl;
        if (neuMarken[p.id] === undefined) neuMarken[p.id] = p.neu;
        b.addEventListener("click", function () { gewaehlt(p); });
        knoepfe[p.id] = b;
        nav.appendChild(b);
      });
      Object.keys(knoepfe).forEach(function (id) { zahlZeigen(id); neuZeigen(id); });
      markieren();
    }
    function zahlZeigen(id) {
      var b = knoepfe[id]; if (!b) return;
      var t = zahlText(zahlen[id]);
      b.querySelector(".pr-zahl").textContent = t;
      b.querySelector(".pr-zahl").hidden = !t;
    }
    function neuZeigen(id) { var b = knoepfe[id]; if (b) b.querySelector(".pr-neu").hidden = !neuMarken[id]; }
    function markieren() {
      Object.keys(knoepfe).forEach(function (id) {
        if (id === aktiv) knoepfe[id].setAttribute("aria-current", "page"); else knoepfe[id].removeAttribute("aria-current");
      });
    }
    function gewaehlt(p) {
      var r = o.beiWahl ? o.beiWahl(p.id, { name: p.name, eltern: p.eltern, allgemein: p.allgemein }) : undefined;
      if (r !== false && p.merken) { aktiv = p.id; markieren(); }
    }

    function schmalSetzen(an, still) {
      schmal = !!an;
      rahmen.classList.toggle("pr-schmal", schmal);
      tipp.hidden = true;
      // fester Name, der Zustand steht in aria-pressed (Umschalter bleibt auch in der schmalen Leiste sichtbar, unter dem Logo)
      umschalter.title = texte.schmal; umschalter.setAttribute("aria-label", texte.schmal); umschalter.setAttribute("aria-pressed", schmal ? "true" : "false");
      if (logo) { logo.title = schmal ? texte.breit : ""; logo.style.cursor = schmal ? "pointer" : ""; }
      if (!still) { schmalMerken(speicher, schluessel, schmal); if (o.beiSchmal) o.beiSchmal(schmal); }
    }

    function pfadSetzen(liste) {
      while (pfadEl.firstChild) pfadEl.removeChild(pfadEl.firstChild);
      pfadTeile(liste).forEach(function (p, i) {
        if (i) pfadEl.appendChild(el("span", "pr-trenner", "›")).setAttribute("aria-hidden", "true");
        var t;
        if (p.letzter) { t = el("b", null, p.name); t.setAttribute("aria-current", "location"); }
        else if (p.id) { t = el("button", "pr-pfadknopf", p.name); t.type = "button"; t.addEventListener("click", function () { var k = punkte.filter(function (q) { return q.id === p.id; })[0]; if (k) gewaehlt(k); else if (o.beiWahl) o.beiWahl(p.id, { name: p.name, pfad: true }); }); }
        else t = el("span", null, p.name);
        pfadEl.appendChild(t);
      });
    }

    function fassungSetzen(t) { fuss.textContent = t == null ? "" : String(t); fuss.hidden = !fuss.textContent; fuss.title = fuss.textContent; }

    function bandSetzen(b) {
      aktuelleBand = b || null;
      while (band.firstChild) band.removeChild(band.firstChild);
      if (!b) { band.hidden = true; return; }
      band.appendChild(el("span", "pr-band-text", b.text || ""));
      function knopf(text, klasse, rueck) {
        var k = el("button", "ds-knopf ds-klein" + (klasse ? " " + klasse : ""), text); k.type = "button";
        k.addEventListener("click", function () { if (aktuelleBand === b) bandSetzen(null); if (rueck) rueck(); });
        band.appendChild(k);
      }
      if (b.ansehen !== false) knopf(b.ansehenText || texte.ansehen, "", b.ansehen || b.beiAnsehen);
      if (b.spaeter !== false) knopf(b.spaeterText || texte.spaeter, "ds-zweit", b.spaeter || b.beiSpaeter);
      band.hidden = false;
    }

    // Rechtsklick-Menü (Hilfsmittel): menueOeffnen(x, y, einträge) oder rechtsklick(bereich, liefern)
    var menueVorher = null;
    function menueZu(zurueck) {
      if (menue.hidden) return;
      menue.hidden = true;
      while (menue.firstChild) menue.removeChild(menue.firstChild);
      if (zurueck && menueVorher && menueVorher.focus) menueVorher.focus();
      menueVorher = null;
    }
    function menueOeffnen(x, y, liste) {
      if (!pcJetzt()) return false;
      var eintraege = menueEintraege(liste);
      if (!eintraege.length) return false;
      menueZu();
      menueVorher = document.activeElement;
      eintraege.forEach(function (e) {
        if (e === "-") { menue.appendChild(el("hr")); return; }
        var b = el("button", e.gefahr ? "pr-gefahr" : null); b.type = "button"; b.setAttribute("role", "menuitem");
        b.appendChild(el("span", null, e.name));
        if (e.taste) { var k = el("span", "pr-tasten"); e.taste.split("+").forEach(function (t) { k.appendChild(el("kbd", null, t.trim())); }); b.appendChild(k); }
        if (e.aus) b.disabled = true;
        b.addEventListener("click", function () { menueZu(true); if (typeof e.tun === "function") e.tun(); });
        menue.appendChild(b);
      });
      menue.hidden = false;
      var r = menue.getBoundingClientRect();
      var l = menueLage(x, y, r.width, r.height, wurzel.innerWidth, wurzel.innerHeight);
      menue.style.left = l.links + "px"; menue.style.top = l.oben + "px";
      var erster = menue.querySelector("button:not([disabled])"); if (erster) erster.focus();
      return true;
    }
    menue.addEventListener("keydown", function (e) {
      var alle = Array.prototype.slice.call(menue.querySelectorAll("button:not([disabled])")), i = alle.indexOf(document.activeElement);
      if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); var n = alle.length; alle[(i + (e.key === "ArrowDown" ? 1 : n - 1) + n) % n].focus(); }
      else if (e.key === "Home") { e.preventDefault(); alle[0].focus(); }
      else if (e.key === "End") { e.preventDefault(); alle[alle.length - 1].focus(); }
      else if (e.key === "Escape" || e.key === "Tab") { e.preventDefault(); menueZu(true); }
    });
    var rechtsklicks = [];
    function rechtsklick(bereich, liefern) {
      var f = function (e) {
        if (!pcJetzt()) return;
        var liste = liefern(e);
        if (!liste || !menueEintraege(liste).length) return;   // nichts geliefert: Menü des Browsers
        e.preventDefault();
        menueOeffnen(e.clientX, e.clientY, liste);
      };
      bereich.addEventListener("contextmenu", f);
      rechtsklicks.push([bereich, f]);
      return function () { bereich.removeEventListener("contextmenu", f); };
    }

    function pcJetzt() { return mq ? mq.matches : istPc(wurzel.innerWidth || 0); }

    // Ereignisse auf der ganzen Seite
    function beiTaste(e) {
      if (e.key === "Escape" && !menue.hidden) { menueZu(true); return; }
      if (!pcJetzt()) return;
      var w = taste({ key: e.key, ctrlKey: e.ctrlKey, metaKey: e.metaKey, altKey: e.altKey, shiftKey: e.shiftKey, imSchreibfeld: schreibfeld(e.target) });
      if (w === "schmal") { e.preventDefault(); schmalSetzen(!schmal); }
      else if (w === "suche" && sucheFeld) { e.preventDefault(); sucheFeld.focus(); sucheFeld.select(); }
    }
    function beiKlick(e) { if (!menue.hidden && !menue.contains(e.target)) menueZu(); }
    function beiStufe() { menueZu(); tipp.hidden = true; if (o.beiStufe) o.beiStufe(pcJetzt()); }
    function beiBlur() { menueZu(); }
    document.addEventListener("keydown", beiTaste);
    document.addEventListener("mousedown", beiKlick, true);
    wurzel.addEventListener("blur", beiBlur);
    if (mq) { if (mq.addEventListener) mq.addEventListener("change", beiStufe); else if (mq.addListener) mq.addListener(beiStufe); }

    zeichnen();
    pfadSetzen(o.pfad || []);
    fassungSetzen(o.fassung);
    bandSetzen(o.band || null);
    schmalSetzen(schmal, true);

    var steuerung = {
      inhalt: inhalt, kopfRechts: kopfRechts, leiste: leiste, rahmen: rahmen,
      waehlen: function (id) { aktiv = id == null ? null : String(id); markieren(); },
      aktiv: function () { return aktiv; },
      zahl: function (id, wert) { zahlen[id] = wert; zahlZeigen(id); },
      neu: function (id, an) { neuMarken[id] = an !== false; neuZeigen(id); },
      bereiche: function (liste) { bereiche = liste || []; zeichnen(); },
      fassung: fassungSetzen,
      pfad: pfadSetzen,
      band: bandSetzen,
      schmal: function (an) { if (an !== undefined) schmalSetzen(an); return schmal; },
      suche: function (text) { if (!sucheFeld) return ""; if (text !== undefined) sucheFeld.value = text; return sucheFeld.value; },
      sucheFokus: function () { if (sucheFeld) { sucheFeld.focus(); sucheFeld.select(); } },
      menueOeffnen: menueOeffnen, menueZu: function () { menueZu(); }, rechtsklick: rechtsklick,
      istPc: pcJetzt,
      loesen: function () {
        document.removeEventListener("keydown", beiTaste);
        document.removeEventListener("mousedown", beiKlick, true);
        wurzel.removeEventListener("blur", beiBlur);
        if (mq) { if (mq.removeEventListener) mq.removeEventListener("change", beiStufe); else if (mq.removeListener) mq.removeListener(beiStufe); }
        rechtsklicks.forEach(function (r) { r[0].removeEventListener("contextmenu", r[1]); });
        menueZu(); if (menue.parentNode) menue.parentNode.removeChild(menue);
        if (tipp.parentNode) tipp.parentNode.removeChild(tipp);
        while (inhalt.firstChild) ziel.appendChild(inhalt.firstChild);
        if (rahmen.parentNode) rahmen.parentNode.removeChild(rahmen);
        ziel.classList.remove("pr-ziel");
      },
    };
    return steuerung;
  }

  var api = {
    VERSION: VERSION, GRENZE: GRENZE, ALLGEMEIN: ALLGEMEIN, TEXTE: TEXTE, SYMBOLE: SYMBOLE,
    istPc: istPc, zahlText: zahlText, schriftzug: schriftzug, punkteAus: punkteAus,
    schmalLesen: schmalLesen, schmalMerken: schmalMerken, schluesselFuer: schluesselFuer,
    taste: taste, menueLage: menueLage, menueEintraege: menueEintraege, pfadTeile: pfadTeile,
    starten: starten,
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  wurzel.ImagicosmosPcRahmen = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
