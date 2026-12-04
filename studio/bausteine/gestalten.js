// Baustein „gestalten“ – die Einstellungen eines Statusbilds, gleich in allen Apps: Vorlagen als Bildchen, Farben und Anlass,
// Schrift, Logo, Foto-Darstellung, Fotoreihe (wählen und ordnen), Texte und Sticker.
// Quelle: Repo imagicosmos/bausteine, gestalten/gestalten.js. In den Apps eine Kopie: NICHT VON HAND ÄNDERN.
//
// Jedes Teil ist einzeln zu benutzen und wird in einen Behälter der App gesetzt (z. B. ein Thema des Bausteins arbeitsflaeche).
// Der Baustein zeichnet nichts selbst ins Statusbild und merkt sich nichts: Er zeigt die Wahl, meldet Änderungen über wahl(...)
// und bekommt neue Werte über setzen(...). Was es nur in einer App gibt, legt die App als eigenes Element daneben.
//
//   var G = ImagicosmosGestalten;
//   var v = G.vorlagen(beh, { liste: [{ id, name }], wert, zeichnen: (ctx, id) => …, gesperrt: id => false, wahl: id => … });
//   var s = G.stile(beh, { stile: [{ id, name, icon, farben: { bg1, bg2, acc } }], wert, wahl, mehr: () => … });
//   var f = G.schriften(beh, { schriften: [{ id, name, fam, fb, w }], wert, probe: "Titel", laden: id => Promise, wahl });
//   var l = G.logo(beh, { an: true, frei: false, tage: 2, ab: 7, wahl: an => … });
//   var d = G.darstellung(beh, { wert: "fuellen" | "ganz", wahl });
//   var r = G.fotoreihe(beh, { fotos: [{ bild: url, name }], reihe: [0, 1], max: 12, wahl: reihe => … });
//   var t = G.texte(beh, { felder: [{ id: "titel", name: "Titel", wert, mehrzeilig, diktat }], aenderung: (id, wert) => … });
//   var k = G.stickerwahl(beh, { katalog: ImagicosmosSticker.KATALOG, anlass: "winter", wahl: kennung => … });
// Jedes Teil: { element, wert(), setzen(wert), entfernen() } und je nach Teil mehr (siehe LIESMICH.md).
// Läuft auch unter Node.js (Tests der Rechenteile). Ohne fremden Code.
(function (wurzel) {
  "use strict";

  var VERSION = "1.1.1";

  var TEXTE = {
    vorlage: "Vorlage", vorlageGesperrt: "braucht mehr Fotos",
    stil: "Farben und Anlass", mehrStile: "Weitere Stile",
    schrift: "Schrift",
    logo: "Logo im Bild", logoAn: "Anzeigen", logoAus: "Ausblenden",
    logoFrei: "Das Logo lässt sich ausblenden.",
    logoGesperrt: function (ab, tage) { return "Ausblenden geht, wenn du an " + ab + " verschiedenen Tagen geteilt hast (bisher " + tage + ")."; },
    logoAusGesperrt: "Ausblenden 🔒",
    logoNoch: function (ab, rest) { return "Das Logo lässt sich ausblenden, sobald du an " + ab + " Tagen geteilt hast – noch " + rest + " " + (rest === 1 ? "Tag" : "Tage") + "."; },
    darstellung: "Foto-Darstellung", fuellen: "Bildfüllend", ganz: "Ganzes Foto",
    darstellungHinweis: { fuellen: "Bildfüllend schneidet zu: Foto im Bild antippen, dann ziehen verschiebt den Ausschnitt.",
      ganz: "Ganzes Foto zeigt jedes Foto vollständig, die Ränder füllt eine weiche Fassung des Fotos." },
    fotos: function (n, von) { return "Fotos: " + n + " von " + von + " gewählt"; },
    fotosHinweis: "Antippen wählt ein Foto oder nimmt es heraus. Lange halten und ziehen ändert die Reihenfolge.",
    fotosMax: function (max) { return "Mehr als " + max + " Fotos passen nicht."; },
    foto: function (i, nr) { return "Foto " + (i + 1) + (nr ? ", an Stelle " + nr : ", nicht gewählt"); },
    sticker: "Sticker", stickerHinweis: "Antippen setzt einen Sticker aufs Bild. Dort lässt er sich verschieben, vergrößern und drehen."
  };

  // ---------- Rechenteile (ohne Seite, in Node geprüft) ----------

  // Foto i wählen oder herausnehmen. reihe = gewählte Nummern in ihrer Reihenfolge. Neue kommen ans Ende.
  // Ergebnis: { reihe, voll } – voll: nicht gewählt, weil schon max Fotos gewählt sind.
  function reiheUmschalten(reihe, i, max) {
    var r = reihe.slice(), p = r.indexOf(i);
    if (p >= 0) { r.splice(p, 1); return { reihe: r, voll: false }; }
    if (max && r.length >= max) return { reihe: r, voll: true };
    r.push(i);
    return { reihe: r, voll: false };
  }
  // Eintrag an Stelle von nach Stelle nach verschieben (Stellen in reihe, 0 = vorn)
  function reiheVerschieben(reihe, von, nach) {
    var r = reihe.slice();
    if (von < 0 || von >= r.length) return r;
    nach = Math.max(0, Math.min(r.length - 1, nach));
    var x = r.splice(von, 1)[0];
    r.splice(nach, 0, x);
    return r;
  }
  // Reihenfolge der Bildchen: erst die gewählten in ihrer Reihenfolge, dann die übrigen wie in fotos
  function anzeigeFolge(anzahl, reihe) {
    var gewaehlt = reihe.filter(function (i) { return i >= 0 && i < anzahl; }), rest = [];
    for (var i = 0; i < anzahl; i++) if (gewaehlt.indexOf(i) < 0) rest.push(i);
    return gewaehlt.concat(rest);
  }
  // nur gültige, einmalige Nummern
  function reiheSauber(reihe, anzahl, max) {
    var r = [];
    (Array.isArray(reihe) ? reihe : []).forEach(function (i) { if (Number.isInteger(i) && i >= 0 && i < anzahl && r.indexOf(i) < 0) r.push(i); });
    return max ? r.slice(0, max) : r;
  }
  // weiche Trennung: „&shy;“ im Text wird zum Zeichen U+00AD
  function weich(text) { return String(text == null ? "" : text).replace(/&shy;/g, "\u00AD"); }
  // Was unter einem Vorlagen-Bildchen steht und was der Vorleser sagt: { beschriftung, name, trennbar }
  function vorlageText(v) {
    var b = weich(v.beschriftung != null ? v.beschriftung : v.name);
    return { beschriftung: b, name: weich(v.name != null ? v.name : v.beschriftung).replace(/\u00AD/g, ""), trennbar: b.indexOf("\u00AD") >= 0 };
  }
  // Tage bis zum Ausblenden des Logos (mindestens 1, solange es gesperrt ist)
  function logoRest(o) { var ab = o.ab == null ? 7 : o.ab; return Math.max(1, ab - (o.tage || 0)); }
  function probeText(text) { return String(text || "").trim().split(/\n/)[0].trim().slice(0, 24) || "Aa"; }
  function logoHinweis(o, texte) {
    var t = texte || TEXTE;
    return o.frei ? t.logoFrei : t.logoGesperrt(o.ab == null ? 7 : o.ab, o.tage || 0);
  }
  function stilHintergrund(f) {
    f = f || {};
    return "linear-gradient(135deg, " + (f.bg1 || "#444") + ", " + (f.bg2 || "#222") + " 60%, " + (f.acc || f.bg2 || "#888") + ")";
  }

  // ---------- Texte im Bild finden (für „Text antippen“, wie in Imagiclique) ----------
  // Welches Feld zeigt eine gezeichnete Zeile? werte = { titel, text, fusszeile } (eigene Kennungen erlaubt). Vorlagen schreiben Titel
  // oft groß, trennen Wörter oder setzen „— “ davor; deshalb genügt es, wenn die Zeile im Feld vorkommt. Ergebnis: Kennung oder null.
  function textArt(zeile, werte) {
    var z = String(zeile).replace(/[…\-\s]+$/, "").replace(/^[—–\-„“"»«\s]+/, "").trim().toLowerCase();
    if (z.length < 2) return null;
    for (var k in werte) if (String(werte[k] || "").replace(/\s+/g, " ").toLowerCase().indexOf(z) >= 0) return k;
    return null;
  }
  // Zeichnet mit zeichnen() und merkt sich dabei, wo jede Zeile der Texte steht: [{ art, ecken: 4 Punkte der Zeichenfläche }].
  function textStellen(ctx, werte, zeichnen) {
    var liste = [], eigen = Object.prototype.hasOwnProperty.call(ctx, "fillText"), alt = ctx.fillText;
    ctx.fillText = function (zeile, x, y, mw) {
      try {
        var art = textArt(zeile, werte);
        if (art) {
          var m = this.measureText(zeile), t = this.getTransform(), r = 14;
          var l = x - m.actualBoundingBoxLeft - r, re = x + m.actualBoundingBoxRight + r, o = y - m.actualBoundingBoxAscent - r, u = y + m.actualBoundingBoxDescent + r;
          var p = function (a, b) { return [t.a * a + t.c * b + t.e, t.b * a + t.d * b + t.f]; };
          liste.push({ art: art, ecken: [p(l, o), p(re, o), p(re, u), p(l, u)] });
        }
      } catch (e) { /* nur eine Hilfe zum Antippen */ }
      return alt.apply(this, arguments);
    };
    try { zeichnen(); } finally { if (eigen) ctx.fillText = alt; else delete ctx.fillText; }
    return liste;
  }
  // Kennung des obersten Texts am Punkt { x, y } oder null
  function textBei(liste, pt) {
    function drin(e) { return e.every(function (a, k) { var b = e[(k + 1) % 4]; return (b[0] - a[0]) * (pt.y - a[1]) - (b[1] - a[1]) * (pt.x - a[0]) >= 0; }); }
    for (var i = (liste || []).length - 1; i >= 0; i--) if (drin(liste[i].ecken)) return liste[i].art;
    return null;
  }

  // ---------- Hilfen für die Seite ----------

  function texteVon(o) {
    var t = {}, k;
    for (k in TEXTE) t[k] = TEXTE[k];
    if (o && o.texte) for (k in o.texte) t[k] = o.texte[k];
    return t;
  }
  function el(tag, klasse, text) {
    var e = wurzel.document.createElement(tag);
    if (klasse) e.className = klasse;
    if (text != null) e.textContent = text;
    return e;
  }
  function knopf(klasse, text) { var b = el("button", klasse, text); b.type = "button"; return b; }
  function teilAnlegen(beh, art, titel) {
    if (!beh || !beh.appendChild) throw new Error("gestalten: " + art + "() braucht einen Behälter");
    var t = el("div", "gs-teil gs-" + art);
    if (titel != null) { var h = el("div", "gs-titel"); h.textContent = titel; t.appendChild(h); t._titel = h; }
    beh.appendChild(t);
    return t;
  }
  function fertig(t, extra) {
    var e = { element: t, entfernen: function () { if (t.parentNode) t.parentNode.removeChild(t); } };
    for (var k in extra) e[k] = extra[k];
    return e;
  }
  // gewählten Knopf in einem Streifen sichtbar machen: nur den Streifen rollen, nie die Seite
  // Streifen rollt bis an den Bildschirmrand: o.rand = Innenabstand des Behälters in Punkten (wie .strip in Imagiclique: 14)
  function randSetzen(streifen, rand) { if (rand) streifen.style.setProperty("--gs-rand", (+rand || 0) + "px"); }
  function insBild(streifen, b, mitte) {
    if (!b || !streifen.getBoundingClientRect) return;
    var a = streifen.getBoundingClientRect(), r = b.getBoundingClientRect();
    if (!a.width) return;
    if (mitte) streifen.scrollLeft += r.left + r.width / 2 - a.left - a.width / 2;
    else if (r.left < a.left) streifen.scrollLeft -= a.left - r.left + 8;
    else if (r.right > a.right) streifen.scrollLeft += r.right - a.right + 8;
  }
  // Umschalter aus zwei oder mehr Knöpfen (aria-pressed)
  function umschalter(t, liste, wert, wahl) {
    var reihe = el("div", "gs-umschalter"), knoepfe = {};
    reihe.setAttribute("role", "group");
    liste.forEach(function (x) {
      var b = knopf("gs-knopf", x.name);
      b.dataset.wert = x.id;
      b.onclick = function () { if (!b.disabled) wahl(x.id); };
      knoepfe[x.id] = b; reihe.appendChild(b);
    });
    t.appendChild(reihe);
    function zeigen(w) { for (var k in knoepfe) { var an = k === String(w); knoepfe[k].classList.toggle("gs-an", an); knoepfe[k].setAttribute("aria-pressed", an); } }
    zeigen(wert);
    return { reihe: reihe, knoepfe: knoepfe, zeigen: zeigen };
  }

  // ---------- Vorlagen als Bildchen ----------
  function vorlagen(beh, o) {
    o = o || {};
    var T = texteVon(o), t = teilAnlegen(beh, "vorlagen", o.titel || null);   // ohne eigene Überschrift: das Thema heißt schon so
    var streifen = el("div", "gs-streifen"), wert = o.wert, liste = o.liste || [], knoepfe = {};
    var seite = o.seite || { breite: 1080, hoehe: 1920 }, pxB = o.breite || 58, pxH = Math.round(pxB * seite.hoehe / seite.breite);
    streifen.setAttribute("role", "group");
    streifen.setAttribute("aria-label", o.titel || T.vorlage);
    randSetzen(streifen, o.rand);
    t.appendChild(streifen);
    function bauen() {
      streifen.textContent = ""; knoepfe = {};
      liste.forEach(function (v) {
        var tx = vorlageText(v), b = knopf("gs-vorlage" + (tx.trennbar ? " gs-trennbar" : "")), c = el("canvas"), n = el("span", null, tx.beschriftung);
        var dpr = Math.min(2, (wurzel.devicePixelRatio || 1));
        c.width = Math.round(pxB * dpr); c.height = Math.round(pxH * dpr);
        c.style.width = pxB + "px"; c.style.height = pxH + "px";
        c.setAttribute("aria-hidden", "true");
        b.dataset.wert = v.id; b.appendChild(c); b.appendChild(n);
        b.onclick = function () { if (b.getAttribute("aria-disabled") === "true") return; wert = v.id; zeigen(); if (o.wahl) o.wahl(v.id); };
        knoepfe[v.id] = b; streifen.appendChild(b);
      });
      zeigen(); neu();
    }
    function zeigen() {
      liste.forEach(function (v) {
        var b = knoepfe[v.id], an = v.id === wert, zu = !!(o.gesperrt && o.gesperrt(v.id));
        b.classList.toggle("gs-an", an); b.setAttribute("aria-pressed", an);
        b.classList.toggle("gs-gesperrt", zu); b.setAttribute("aria-disabled", zu);
        b.setAttribute("aria-label", vorlageText(v).name + (zu ? " (" + T.vorlageGesperrt + ")" : ""));
      });
    }
    var plan = 0;
    // alle Bildchen neu zeichnen, verteilt auf mehrere Bilder (Frames), damit nichts hakt
    function neu() {
      if (!o.zeichnen) return;
      var nr = ++plan, rest = liste.slice(), raf = wurzel.requestAnimationFrame || function (f) { return setTimeout(f, 16); };
      // die gewählte zuerst
      rest.sort(function (a, b) { return (b.id === wert) - (a.id === wert); });
      (function schritt() {
        if (nr !== plan || !t.parentNode) return;
        var bis = Date.now() + 12;
        while (rest.length && Date.now() < bis) {
          var v = rest.shift(), b = knoepfe[v.id]; if (!b) continue;
          var c = b.firstChild, x = c.getContext("2d");
          x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, c.width, c.height);
          x.setTransform(c.width / seite.breite, 0, 0, c.width / seite.breite, 0, 0);
          try { o.zeichnen(x, v.id); } catch (e) { if (wurzel.console) wurzel.console.warn("gestalten: Vorlage " + v.id + " ließ sich nicht zeichnen", e); }
        }
        if (rest.length) raf(schritt);
      })();
    }
    bauen();
    return fertig(t, {
      wert: function () { return wert; },
      setzen: function (w) { wert = w; zeigen(); },
      liste: function (l) { liste = l || []; bauen(); },
      neu: neu, pruefen: zeigen,
      zeigen: function () { insBild(streifen, knoepfe[wert], true); }
    });
  }

  // ---------- Farben und Anlass ----------
  function stile(beh, o) {
    o = o || {};
    var T = texteVon(o), t = teilAnlegen(beh, "stile", ""), titel = o.titel || T.stil;
    var reihe = el("div", "gs-farben"), liste = o.stile || [], wert = o.wert, knoepfe = {};
    reihe.setAttribute("role", "group"); reihe.setAttribute("aria-label", titel);
    t.appendChild(reihe);
    function bauen() {
      reihe.textContent = ""; knoepfe = {};
      liste.forEach(function (s) {
        var b = knopf("gs-farbe", s.icon || "");
        b.style.backgroundImage = stilHintergrund(s.farben || s.colors);   // nicht „background“: die Kurzform setzt background-origin zurück, dann zeigt der Rand eine Kante
        b.title = s.name; b.setAttribute("aria-label", s.name); b.dataset.wert = s.id;
        b.onclick = function () { wert = s.id; zeigen(); if (o.wahl) o.wahl(s.id); };
        knoepfe[s.id] = b; reihe.appendChild(b);
      });
      if (o.mehr) {
        var m = knopf("gs-farbe gs-mehr", "+");
        m.title = T.mehrStile; m.setAttribute("aria-label", T.mehrStile);
        m.onclick = function () { o.mehr(); };
        reihe.appendChild(m);
      }
      zeigen();
    }
    function zeigen() {
      var name = "";
      liste.forEach(function (s) { var an = s.id === wert; if (an) name = s.name; knoepfe[s.id].classList.toggle("gs-an", an); knoepfe[s.id].setAttribute("aria-pressed", an); });
      t._titel.textContent = titel + (name ? ": " : "");
      if (name) { var b = el("b", null, name); t._titel.appendChild(b); }
    }
    bauen();
    return fertig(t, {
      wert: function () { return wert; },
      setzen: function (w) { wert = w; zeigen(); },
      liste: function (l) { liste = l || []; bauen(); }
    });
  }

  // ---------- Schrift ----------
  function schriften(beh, o) {
    o = o || {};
    var T = texteVon(o), t = teilAnlegen(beh, "schriften", o.titel || T.schrift);
    var streifen = el("div", "gs-streifen"), liste = o.schriften || [], wert = o.wert, probe = probeText(o.probe), knoepfe = {};
    streifen.setAttribute("role", "group"); streifen.setAttribute("aria-label", o.titel || T.schrift);
    randSetzen(streifen, o.rand);
    t.appendChild(streifen);
    liste.forEach(function (f) {
      var b = knopf("gs-schrift"), p = el("b", null, probe), n = el("small", null, f.name);
      p.style.fontFamily = "'" + f.fam + "'" + (f.fb ? ", " + f.fb : "");
      p.style.fontWeight = f.w || 700;
      b.appendChild(p); b.appendChild(n); b.dataset.wert = f.id; b.setAttribute("aria-label", f.name);
      b.onclick = function () { wert = f.id; zeigen(); if (o.wahl) o.wahl(f.id); };
      knoepfe[f.id] = b; streifen.appendChild(b);
      // Schriftdatei holen, damit die Probe in ihrer Schrift erscheint (Fehler: dann eben in der Ersatzschrift)
      if (o.laden) { try { Promise.resolve(o.laden(f.id)).catch(function () {}); } catch (e) { /* ohne Probe */ } }
    });
    function zeigen() { liste.forEach(function (f) { var an = f.id === wert; knoepfe[f.id].classList.toggle("gs-an", an); knoepfe[f.id].setAttribute("aria-pressed", an); }); }
    zeigen();
    return fertig(t, {
      wert: function () { return wert; },
      setzen: function (w) { wert = w; zeigen(); },
      probe: function (text) { probe = probeText(text); liste.forEach(function (f) { knoepfe[f.id].firstChild.textContent = probe; }); },
      zeigen: function () { insBild(streifen, knoepfe[wert], true); }
    });
  }

  // ---------- Logo ----------
  function logo(beh, o) {
    o = o || {};
    var T = texteVon(o), t = teilAnlegen(beh, "logo", o.titel || T.logo);
    var stand = { an: o.an !== false, frei: !!o.frei, tage: o.tage || 0, ab: o.ab == null ? 7 : o.ab };
    var u = umschalter(t, [{ id: "an", name: T.logoAn }, { id: "aus", name: T.logoAus }], stand.an ? "an" : "aus", function (w) {
      var an = w === "an";
      if (!an && !stand.frei) {   // gesperrt: antippbar, sagt, wie viele Tage noch fehlen (wie in Imagiclique)
        var rest = logoRest(stand), text = T.logoNoch(stand.ab, rest), D = wurzel.ImagicosmosDesign;
        if (o.gesperrt) o.gesperrt(rest, text);
        else if (D && D.melden) D.melden(text, "", 5000);
        else h.textContent = text;
        return;
      }
      stand.an = an; zeigen(); if (o.wahl) o.wahl(an);
    });
    var h = el("p", "gs-hinweis"); h.setAttribute("aria-live", "polite"); t.appendChild(h);
    function zeigen() {
      if (!stand.frei) stand.an = true;
      u.zeigen(stand.an ? "an" : "aus");
      u.knoepfe.aus.textContent = stand.frei ? T.logoAus : T.logoAusGesperrt;
      u.knoepfe.aus.classList.toggle("gs-gesperrt", !stand.frei);
      h.textContent = logoHinweis(stand, T);
    }
    zeigen();
    return fertig(t, {
      wert: function () { return stand.an; },
      setzen: function (w) {
        if (typeof w === "boolean") stand.an = w;
        else if (w) { if ("an" in w) stand.an = w.an !== false; if ("frei" in w) stand.frei = !!w.frei; if ("tage" in w) stand.tage = w.tage || 0; if ("ab" in w) stand.ab = w.ab; }
        zeigen();
      }
    });
  }

  // ---------- Foto-Darstellung ----------
  function darstellung(beh, o) {
    o = o || {};
    var T = texteVon(o), t = teilAnlegen(beh, "darstellung", o.titel || T.darstellung), wert = o.wert === "ganz" ? "ganz" : "fuellen";
    var u = umschalter(t, [{ id: "fuellen", name: T.fuellen }, { id: "ganz", name: T.ganz }], wert, function (w) { wert = w; zeigen(); if (o.wahl) o.wahl(w); });
    var h = el("p", "gs-hinweis"); t.appendChild(h);
    function zeigen() { u.zeigen(wert); h.textContent = T.darstellungHinweis[wert]; }
    zeigen();
    return fertig(t, { wert: function () { return wert; }, setzen: function (w) { wert = w === "ganz" ? "ganz" : "fuellen"; zeigen(); } });
  }

  // ---------- Fotoreihe: wählen und ordnen ----------
  function fotoreihe(beh, o) {
    o = o || {};
    var T = texteVon(o), t = teilAnlegen(beh, "fotoreihe", "");
    var fotos = o.fotos || [], max = o.max || 0, reihe = reiheSauber(o.reihe, fotos.length, max);
    var liste = el("div", "gs-fotos"), hinweis = el("p", "gs-hinweis", T.fotosHinweis), meldung = el("p", "gs-hinweis gs-meldung");
    liste.setAttribute("role", "group"); meldung.setAttribute("aria-live", "polite");
    t.appendChild(liste); t.appendChild(hinweis); t.appendChild(meldung);
    var knoepfe = [];
    function bauen() {
      liste.textContent = ""; knoepfe = [];
      fotos.forEach(function (f, i) {
        var b = knopf("gs-foto"), im = el("img"), nr = el("span", "gs-nr");
        im.alt = ""; im.draggable = false; if (f.bild) im.src = f.bild;
        b.dataset.i = i; b.appendChild(im); b.appendChild(nr);
        b.addEventListener("pointerdown", function (e) { druecken(e, i); });
        b.addEventListener("click", function (e) { if (gezogen) { e.preventDefault(); gezogen = false; return; } umschalten(i); });
        b.addEventListener("keydown", function (e) {
          var p = reihe.indexOf(i);
          if (!e.shiftKey || p < 0 || (e.key !== "ArrowLeft" && e.key !== "ArrowRight")) return;
          e.preventDefault();
          aendern(reiheVerschieben(reihe, p, p + (e.key === "ArrowLeft" ? -1 : 1)));
          b.focus();
        });
        knoepfe[i] = b;
      });
      zeigen();
    }
    function zeigen() {
      var folge = anzeigeFolge(fotos.length, reihe);
      folge.forEach(function (i) { liste.appendChild(knoepfe[i]); });
      knoepfe.forEach(function (b, i) {
        var p = reihe.indexOf(i);
        b.classList.toggle("gs-an", p >= 0); b.setAttribute("aria-pressed", p >= 0);
        b.lastChild.textContent = p >= 0 ? String(p + 1) : "";
        b.setAttribute("aria-label", (fotos[i].name ? fotos[i].name + ", " : "") + T.foto(i, p >= 0 ? p + 1 : 0));
      });
      t._titel.textContent = T.fotos(reihe.length, fotos.length);
    }
    function aendern(r) { reihe = r; zeigen(); if (o.wahl) o.wahl(reihe.slice()); }
    function umschalten(i) {
      var e = reiheUmschalten(reihe, i, max);
      meldung.textContent = e.voll ? T.fotosMax(max) : "";
      if (!e.voll) aendern(e.reihe);
    }
    // lange halten (350 ms), dann ziehen: das Foto wandert an die Stelle des gewählten Fotos darunter
    var gezogen = false, griff = null;
    function druecken(e, i) {
      if (e.button > 0 || reihe.indexOf(i) < 0) return;
      var x0 = e.clientX, y0 = e.clientY, b = knoepfe[i], uhr = null, aktiv = false;
      function los() {
        aktiv = true; gezogen = true; b.classList.add("gs-zieht");
        try { b.setPointerCapture(e.pointerId); } catch (x) { /* dann ohne */ }
      }
      function weg(ev) {
        if (!aktiv) {
          if (Math.abs(ev.clientX - x0) + Math.abs(ev.clientY - y0) > 10) ende();   // gerollt, nicht gehalten
          return;
        }
        ev.preventDefault();
        var unter = wurzel.document.elementFromPoint(ev.clientX, ev.clientY), z = unter && unter.closest ? unter.closest(".gs-foto") : null;
        if (!z || z === b || !liste.contains(z)) return;
        var j = +z.dataset.i, von = reihe.indexOf(i), nach = reihe.indexOf(j);
        if (nach >= 0 && von >= 0) aendern(reiheVerschieben(reihe, von, nach));
      }
      function ende() {
        clearTimeout(uhr); b.classList.remove("gs-zieht");
        b.removeEventListener("pointermove", weg); b.removeEventListener("pointerup", ende); b.removeEventListener("pointercancel", ende);
        griff = null;
        if (aktiv) setTimeout(function () { gezogen = false; }, 0);   // der Klick nach dem Loslassen zählt nicht
      }
      uhr = setTimeout(los, o.halten || 350);
      b.addEventListener("pointermove", weg); b.addEventListener("pointerup", ende); b.addEventListener("pointercancel", ende);
      griff = { ende: ende };
    }
    bauen();
    return fertig(t, {
      wert: function () { return reihe.slice(); },
      setzen: function (r) { reihe = reiheSauber(r, fotos.length, max); meldung.textContent = ""; zeigen(); },
      fotos: function (f, r) { if (griff) griff.ende(); fotos = f || []; reihe = reiheSauber(r == null ? reihe : r, fotos.length, max); bauen(); }
    });
  }

  // ---------- Texte ----------
  function texte(beh, o) {
    o = o || {};
    var t = teilAnlegen(beh, "texte", o.titel || null), felder = {}, still = false;
    var TF = o.textfeld === false ? null : (o.textfeld || wurzel.ImagicosmosTextfeld);
    (o.felder || []).forEach(function (f) {
      var id = "gs-" + (o.kennung || "t") + "-" + f.id, lab = el("label", "gs-feldname", f.name), eing;
      eing = f.mehrzeilig ? el("textarea") : el("input");
      if (!f.mehrzeilig) eing.type = "text";
      eing.id = id; eing.value = f.wert || ""; if (f.platzhalter) eing.placeholder = f.platzhalter;
      if (f.mehrzeilig) eing.rows = f.zeilen || 3;
      eing.className = "gs-eingabe"; lab.htmlFor = id;
      var box = el("div", "gs-feld"); box.appendChild(lab); box.appendChild(eing); t.appendChild(box);
      eing.addEventListener("input", function () { if (!still && o.aenderung) o.aenderung(f.id, eing.value); });
      if (TF && TF.aufbauen) {
        try { TF.aufbauen(eing, { name: f.name, diktat: f.diktat == null ? (f.mehrzeilig ? "anhaengen" : "ersetzen") : f.diktat, leeren: f.leeren !== false }); lab.hidden = true; }
        catch (e) { /* ohne Diktieren */ }
      }
      felder[f.id] = eing;
    });
    return fertig(t, {
      wert: function () { var w = {}; for (var k in felder) w[k] = felder[k].value; return w; },
      setzen: function (w) {
        // ohne Meldung an die App, aber mit „input“, damit z. B. der Baustein textfeld die Höhe anpasst
        for (var k in w) {
          var neu = w[k] == null ? "" : String(w[k]);
          if (!felder[k] || felder[k].value === neu) continue;
          felder[k].value = neu; still = true;
          try { felder[k].dispatchEvent(new wurzel.Event("input", { bubbles: true })); } finally { still = false; }
        }
      },
      feld: function (id) { return felder[id] || null; },
      fokus: function (id) { var f = felder[id]; if (f) { f.focus({ preventScroll: true }); try { f.setSelectionRange(f.value.length, f.value.length); } catch (e) { /* kein Textfeld */ } } }
    });
  }

  // ---------- Sticker ----------
  function stickerwahl(beh, o) {
    o = o || {};
    var T = texteVon(o), ST = o.sticker || wurzel.ImagicosmosSticker, t = teilAnlegen(beh, "sticker", o.titel || null);
    var katalog = o.katalog || (ST && ST.KATALOG) || [], anlass = o.anlass || (katalog[0] && katalog[0].anlass);
    if (!katalog.some(function (k) { return k.anlass === anlass; }) && katalog[0]) anlass = katalog[0].anlass;
    var reiter = el("div", "gs-reiter"), kacheln = el("div", "gs-kacheln"), h = el("p", "gs-hinweis", T.stickerHinweis);
    reiter.setAttribute("role", "group"); reiter.setAttribute("aria-label", o.titel || T.sticker);
    t.appendChild(reiter); t.appendChild(kacheln); t.appendChild(h);
    var reiterKnoepfe = {}, gesperrt = false;
    katalog.forEach(function (k) {
      var b = knopf("gs-knopf", k.name);
      b.dataset.anlass = k.anlass;
      b.onclick = function () { anlass = k.anlass; zeigen(); if (o.anlassWahl) o.anlassWahl(anlass); };
      reiterKnoepfe[k.anlass] = b; reiter.appendChild(b);
    });
    function zeigen() {
      for (var a in reiterKnoepfe) { var an = a === anlass; reiterKnoepfe[a].classList.toggle("gs-an", an); reiterKnoepfe[a].setAttribute("aria-pressed", an); }
      kacheln.textContent = "";
      var k = katalog.filter(function (x) { return x.anlass === anlass; })[0];
      (k ? k.anim : []).forEach(function (kennung) {
        var b = ST && ST.kachel ? ST.kachel(kennung, { px: o.px || 52, klasse: "gs-kachel" }) : knopf("gs-kachel", kennung);
        b.disabled = gesperrt; b.dataset.sticker = kennung;
        b.addEventListener("click", function () { if (o.wahl) o.wahl(kennung); });
        kacheln.appendChild(b);
      });
    }
    zeigen();
    return fertig(t, {
      wert: function () { return anlass; },
      setzen: function (a) { if (reiterKnoepfe[a]) { anlass = a; zeigen(); } },
      sperren: function (an) { gesperrt = !!an; Array.prototype.forEach.call(kacheln.children, function (b) { b.disabled = gesperrt; }); }
    });
  }

  var M = {
    VERSION: VERSION, TEXTE: TEXTE,
    reiheUmschalten: reiheUmschalten, reiheVerschieben: reiheVerschieben, anzeigeFolge: anzeigeFolge, reiheSauber: reiheSauber,
    logoHinweis: logoHinweis, logoRest: logoRest, vorlageText: vorlageText, probeText: probeText, stilHintergrund: stilHintergrund, textArt: textArt, textStellen: textStellen, textBei: textBei,
    vorlagen: vorlagen, stile: stile, schriften: schriften, logo: logo, darstellung: darstellung, fotoreihe: fotoreihe, texte: texte, stickerwahl: stickerwahl
  };
  if (typeof module === "object" && module.exports) module.exports = M;
  else wurzel.ImagicosmosGestalten = M;
})(typeof window !== "undefined" ? window : this);
