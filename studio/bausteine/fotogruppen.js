// Baustein „fotogruppen“ – Fotos auswählen und zu Gruppen zusammenfassen, gleich in allen Apps (Vorbild: Imagiclique).
// Quelle: Repo imagicosmos/bausteine, fotogruppen/fotogruppen.js. In den Apps eine Kopie: NICHT VON HAND ÄNDERN.
//
// Ein Stand ist ein einfaches Objekt (lässt sich als JSON merken):
//   { fotos: [Kennung], auswahl: [Kennung], gruppen: [{ id, fotos: [Kennung], status: "offen" | "fertig" | "gesendet" }] }
// Ein Foto gehört höchstens zu einer Gruppe. Die Auswahl enthält nur freie Fotos, in der Reihenfolge des Antippens.
// Woher die Fotos kommen (Galerie, Reisetag) und wie eine Gruppe gestaltet wird, bestimmt die App. Gruppen dürfen weitere Angaben
// der App tragen (z. B. stand, quelle); der Baustein lässt sie unverändert.
//
//   var F = ImagicosmosFotogruppen;
//   var m = F.neu(["a", "b", "c"], { gewaehlt: true });        // alle gewählt, als kämen sie gerade aus der Galerie
//   F.waehlen(m, "b"); var g = F.bilden(m);                    // Gruppe aus der Auswahl
//   F.status(m, g.id, "fertig"); F.texte(m).bilden             // „2 Fotos bearbeiten ›“
// Bedienung (im Browser): F.ablauf(beh, …), F.auswahl(beh, …), F.fuss(beh, …), F.sendenListe(beh, …), F.menue({ … }) → Promise.
// Läuft auch unter Node.js (Rechenteile). Ohne fremden Code.
(function (wurzel) {
  "use strict";

  var VERSION = "1.1.1";
  var STATUS = ["offen", "fertig", "gesendet"];

  var TEXTE = {
    status: { offen: "in Arbeit", fertig: "fertig", gesendet: "gesendet" },
    fotos: function (n) { return n === 1 ? "1 Foto" : n + " Fotos"; },
    anzahl: function (n, frei) { return n ? (n === 1 ? "1 Foto" : n + " Fotos") + " · " + frei + " frei" : "Fotos für deinen Status"; },
    hinweisAuswahl: function (n) { return n + " ausgewählt – in dieser Reihenfolge"; },
    hinweisFrei: "Tippe die Fotos an, die du zusammen gestalten willst.",
    hinweisVoll: "Alle Fotos sind schon in Gruppen.",   // ab 1.1.1 (Karte #159) statt „verplant“
    hinweisLeer: "Noch keine Fotos.",
    bilden: function (n, stand) { return n ? (n === 1 ? "1 Foto" : n + " Fotos") + " bearbeiten ›" : "Fotos antippen"; },   // stand ab 1.1.0 (z. B. „2 Gruppen bilden ›“)
    senden: function (n) { return n ? "Senden (" + n + ")" : "Senden"; },
    auswahlAufheben: "Auswahl aufheben",
    gruppeKurz: function (nr) { return "Gr. " + nr; },
    belegt: function (nr, name) { return "Dieses Foto gehört zu Gruppe " + nr + (name ? " (" + name + ")" : "") + ". Gruppe oben antippen zum Öffnen."; },
    keineGruppen: "Noch keine Gruppen. Tippe unten die Fotos an, die du zusammen gestalten willst.",
    verschoben: function (nr) { return "Gruppe steht jetzt an Stelle " + nr + "."; },
    foto: function (i, nr, gruppe) { return "Foto " + (i + 1) + (gruppe ? ", in Gruppe " + gruppe : nr ? ", ausgewählt als " + nr + "." : ""); },
    gruppe: function (nr, name, n, status) { return nr + " · " + name + ", " + n + ", " + status; },
    abbrechen: "Abbrechen"
  };

  // ---------- Rechenteile (ohne Seite, in Node geprüft) ----------

  function kopie(x) { return JSON.parse(JSON.stringify(x)); }
  var zaehler = 0;
  function neueId() { zaehler = (zaehler + 1) % 1e6; return Date.now().toString(36) + zaehler.toString(36) + Math.random().toString(36).slice(2, 5); }

  // neuer Stand; gewaehlt: alle Fotos gleich ausgewählt (wie frisch aus der Galerie geholt)
  function neu(fotos, o) {
    var f = einmalig(fotos);
    return { fotos: f, auswahl: o && o.gewaehlt ? f.slice() : [], gruppen: [] };
  }
  function einmalig(liste) {
    var r = [];
    (Array.isArray(liste) ? liste : []).forEach(function (k) { if ((typeof k === "string" || typeof k === "number") && k !== "" && r.indexOf(k) < 0) r.push(k); });
    return r;
  }
  // Stand prüfen und an die vorhandenen Fotos anpassen (vorhandene = aktuelle Liste der App; fehlt sie, gilt m.fotos).
  // Unbekannte Fotos fallen heraus, leere Gruppen verschwinden, jedes Foto steht in höchstens einer Gruppe.
  // Neue Fotos (in vorhandene, nicht im Stand) kommen hinten dazu, auf Wunsch gleich ausgewählt (o.neuGewaehlt).
  function sauber(m, vorhandene, o) {
    m = m && typeof m === "object" ? m : {};
    var alt = einmalig(m.fotos), liste = vorhandene ? einmalig(vorhandene) : alt;
    var fotos = alt.filter(function (k) { return liste.indexOf(k) >= 0; });
    var dazu = liste.filter(function (k) { return fotos.indexOf(k) < 0; });
    fotos = vorhandene ? liste.slice() : fotos.concat(dazu);
    var vergeben = {}, gruppen = [], ids = {};
    (Array.isArray(m.gruppen) ? m.gruppen : []).forEach(function (g) {
      if (!g || typeof g !== "object") return;
      var f = einmalig(g.fotos).filter(function (k) { return fotos.indexOf(k) >= 0 && !vergeben[k]; });
      if (!f.length) return;
      f.forEach(function (k) { vergeben[k] = true; });
      var n = kopie(g);
      n.id = typeof g.id === "string" && g.id && !ids[g.id] ? g.id : neueId(); ids[n.id] = true;
      n.fotos = f; n.status = STATUS.indexOf(g.status) >= 0 ? g.status : "offen";
      gruppen.push(n);
    });
    var auswahl = einmalig(m.auswahl).filter(function (k) { return fotos.indexOf(k) >= 0 && !vergeben[k]; });
    if (o && o.neuGewaehlt) dazu.forEach(function (k) { if (!vergeben[k] && auswahl.indexOf(k) < 0) auswahl.push(k); });
    return { fotos: fotos, auswahl: auswahl, gruppen: gruppen };
  }
  function gruppe(m, id) { for (var i = 0; i < m.gruppen.length; i++) if (m.gruppen[i].id === id) return m.gruppen[i]; return null; }
  function gruppeVon(m, foto) { for (var i = 0; i < m.gruppen.length; i++) if (m.gruppen[i].fotos.indexOf(foto) >= 0) return m.gruppen[i]; return null; }
  function nummer(m, g) { return m.gruppen.indexOf(g) + 1; }
  function frei(m) { return m.fotos.filter(function (k) { return !gruppeVon(m, k); }); }
  // Foto antippen: freies Foto wählen oder abwählen. Ergebnis: "gewaehlt", "abgewaehlt" oder die Gruppe, zu der es gehört
  function waehlen(m, foto) {
    var g = gruppeVon(m, foto);
    if (g) return g;
    if (m.fotos.indexOf(foto) < 0) return null;
    var p = m.auswahl.indexOf(foto);
    if (p >= 0) { m.auswahl.splice(p, 1); return "abgewaehlt"; }
    m.auswahl.push(foto); return "gewaehlt";
  }
  function auswahlLeeren(m) { m.auswahl = []; }
  // Gruppe aus der Auswahl (Reihenfolge des Antippens); extra = weitere Angaben der App. Ohne Auswahl: null
  // o.max: höchstens so viele Fotos je Gruppe (die übrigen bleiben ausgewählt)
  function bilden(m, extra, o) {
    var max = o && o.max, f = max ? m.auswahl.slice(0, max) : m.auswahl.slice();
    if (!f.length) return null;
    var g = Object.assign({}, extra || {}, { id: neueId(), fotos: f, status: "offen" });
    m.gruppen.push(g);
    m.auswahl = m.auswahl.filter(function (k) { return f.indexOf(k) < 0; });
    return g;
  }
  // die Auswahl zu einer Gruppe hinzufügen
  function hinzufuegen(m, id, o) {
    var g = gruppe(m, id); if (!g) return 0;
    var max = o && o.max, platz = max ? Math.max(0, max - g.fotos.length) : Infinity, n = 0;
    m.auswahl = m.auswahl.filter(function (k) { if (n < platz) { g.fotos.push(k); n++; return false; } return true; });
    if (n && g.status === "gesendet") g.status = "offen";
    return n;
  }
  function fotoEntfernen(m, id, foto) {
    var g = gruppe(m, id); if (!g) return false;
    var p = g.fotos.indexOf(foto); if (p < 0) return false;
    g.fotos.splice(p, 1);
    if (!g.fotos.length) m.gruppen.splice(m.gruppen.indexOf(g), 1);
    return true;
  }
  function fotosSetzen(m, id, fotos) {   // Reihenfolge oder Inhalt einer Gruppe ändern (nur eigene oder freie Fotos)
    var g = gruppe(m, id); if (!g) return false;
    var f = einmalig(fotos).filter(function (k) { var h = gruppeVon(m, k); return m.fotos.indexOf(k) >= 0 && (!h || h === g); });
    if (!f.length) { m.gruppen.splice(m.gruppen.indexOf(g), 1); return true; }
    g.fotos = f; m.auswahl = m.auswahl.filter(function (k) { return f.indexOf(k) < 0; });
    return true;
  }
  function aufloesen(m, id) {
    var g = gruppe(m, id); if (!g) return false;
    m.gruppen.splice(m.gruppen.indexOf(g), 1); return true;
  }
  function verschieben(m, von, nach) {
    if (von === nach || von < 0 || von >= m.gruppen.length) return false;
    nach = Math.max(0, Math.min(m.gruppen.length - 1, nach));
    var g = m.gruppen.splice(von, 1)[0]; m.gruppen.splice(nach, 0, g); return true;
  }
  function status(m, id, s) {
    var g = gruppe(m, id); if (!g || STATUS.indexOf(s) < 0) return false;
    g.status = s; return true;
  }
  // nächste Gruppe in Arbeit nach id (zuerst die dahinter, sonst von vorn), ohne id selbst
  function naechsteOffene(m, id) {
    var i = m.gruppen.findIndex(function (g) { return g.id === id; }), liste = i < 0 ? m.gruppen : m.gruppen.slice(i + 1).concat(m.gruppen.slice(0, i));
    for (var k = 0; k < liste.length; k++) if (liste[k].status === "offen") return liste[k];
    return null;
  }
  function fertige(m) { return m.gruppen.filter(function (g) { return g.status === "fertig"; }); }
  // Texte für Kopf und Fuß der Auswahl
  function texte(m, t) {
    t = t || TEXTE;
    var f = frei(m).length, n = m.auswahl.length;
    return {
      anzahl: t.anzahl(m.fotos.length, f),
      hinweis: n ? t.hinweisAuswahl(n) : f ? t.hinweisFrei : m.fotos.length ? t.hinweisVoll : t.hinweisLeer,
      bilden: t.bilden(n, m), bildenAn: n > 0,
      senden: t.senden(fertige(m).length), sendenAn: m.gruppen.length > 0,
      aufheben: n > 0
    };
  }

  // ---------- Bedienung (nur im Browser) ----------

  function el(tag, klasse, text) {
    var e = document.createElement(tag);
    if (klasse) e.className = klasse;
    if (text != null) e.textContent = text;
    return e;
  }
  function knopf(klasse, text) { var b = el("button", klasse, text); b.type = "button"; return b; }
  function leeren(e) { while (e.firstChild) e.removeChild(e.firstChild); }
  function name(o, g) { return o.name ? o.name(g) : ""; }
  function umfang(o, t, g) { var u = o.umfang ? o.umfang(g) : null; return u != null && u !== "" ? String(u) : t.fotos(g.fotos.length); }   // ab 1.1.0: „1 Video“
  function bildchen(o, g, breite) {
    if (!o.bild) return null;
    var c = el("canvas"); c.width = breite * 2; c.height = Math.round(breite * 2 * 16 / 9); c.setAttribute("aria-hidden", "true");
    try { o.bild(g, c); } catch (e) { /* ohne Bildchen */ }
    return c;
  }

  // Gruppen umsortieren: lange halten (0,4 s, ohne zu wischen) und ziehen; wer gleich wischt, rollt wie gewohnt.
  // Das Antippen danach öffnet nichts. achse: "x" (Ablaufleiste) oder "y" (Senden-Liste).
  function ziehbar(box, auswahl, achse, fertig) {
    var z = null;
    function liste() { return Array.prototype.slice.call(box.querySelectorAll(auswahl)); }
    function versatz(e) { return achse === "x" ? e.clientX - z.x : e.clientY - z.y; }
    box.addEventListener("pointerdown", function (e) {
      var k = e.target.closest(auswahl);
      if (!k || e.button > 0 || z) return;
      z = { el: k, von: liste().indexOf(k), x: e.clientX, y: e.clientY, an: false, id: e.pointerId };
      z.uhr = setTimeout(function () {
        if (!z) return;
        z.an = true; k.classList.add("fg-zieht"); try { k.setPointerCapture(z.id); } catch (x) { /* egal */ }
        if (navigator.vibrate) try { navigator.vibrate(15); } catch (x) { /* egal */ }
      }, 400);
    });
    box.addEventListener("pointermove", function (e) {
      if (!z) return;
      if (!z.an) { if (Math.hypot(e.clientX - z.x, e.clientY - z.y) > 10) { clearTimeout(z.uhr); z = null; } return; }
      e.preventDefault();
      var k = z.el, d = versatz(e), l = liste(), i = l.indexOf(k), nb = d > 0 ? l[i + 1] : l[i - 1];
      k.style.transform = (achse === "x" ? "translateX(" : "translateY(") + d + "px) scale(1.04)";
      if (!nb) return;
      var r = nb.getBoundingClientRect(), mitte = achse === "x" ? r.left + r.width / 2 : r.top + r.height / 2, pos = achse === "x" ? e.clientX : e.clientY;
      if (d > 0 ? pos > mitte : pos < mitte) {
        var vor = k.getBoundingClientRect();
        if (d > 0) nb.after(k); else nb.before(k);
        var nach = k.getBoundingClientRect(), s = achse === "x" ? nach.left - vor.left : nach.top - vor.top;
        if (achse === "x") z.x += s; else z.y += s;
        k.style.transform = (achse === "x" ? "translateX(" : "translateY(") + versatz(e) + "px) scale(1.04)";
      }
    });
    function ende() {
      if (!z) return;
      var w = z; clearTimeout(w.uhr); z = null;
      if (!w.an) return;
      w.el.classList.remove("fg-zieht"); w.el.style.transform = "";
      var weg = function (ev) { ev.stopPropagation(); ev.preventDefault(); };
      w.el.addEventListener("click", weg, { capture: true, once: true }); setTimeout(function () { w.el.removeEventListener("click", weg, { capture: true }); }, 400);
      fertig(w.von, liste().indexOf(w.el));
    }
    box.addEventListener("pointerup", ende); box.addEventListener("pointercancel", ende);
    box.addEventListener("contextmenu", function (e) { if (z) e.preventDefault(); });
    box.addEventListener("touchmove", function (e) { if (z && z.an) e.preventDefault(); }, { passive: false });
  }

  // Ablaufleiste: alle Gruppen als Kärtchen („1 · Collage“, „3 Fotos“, Zustand). Antippen → o.tipp(gruppe);
  // lange halten und ziehen → neue Reihenfolge (verschiebt im Stand, dann o.verschoben(von, nach)).
  // o: { stand: () => m, name: g => "Collage", bild: (g, canvas) => …, tipp, verschoben, texte, umfang: g => "1 Video" (ab 1.1.0, Vorgabe „n Fotos“) }
  function ablauf(beh, o) {
    var t = o.texte || TEXTE, wurzelEl = el("div", "fg-ablauf"), reihe = el("div", "fg-ablauf-reihe");
    reihe.setAttribute("role", "list"); wurzelEl.appendChild(reihe); beh.appendChild(wurzelEl);
    function zeichnen() {
      var m = o.stand(); leeren(reihe);
      if (!m.gruppen.length) { reihe.appendChild(el("div", "fg-leer", t.keineGruppen)); return; }
      m.gruppen.forEach(function (g, i) {
        var b = knopf("fg-gruppe" + (g.status === "gesendet" ? " fg-gesendet" : "")); b.dataset.id = g.id; b.setAttribute("role", "listitem");
        var c = bildchen(o, g, 27); if (c) b.appendChild(c);
        var d = el("div"), n = el("b", null, (i + 1) + " · " + name(o, g)), z = el("span", "fg-zustand fg-" + g.status, t.status[g.status]);
        d.appendChild(n); d.appendChild(document.createTextNode(umfang(o, t, g) + " ")); d.appendChild(z); b.appendChild(d);
        b.setAttribute("aria-label", t.gruppe(i + 1, name(o, g), umfang(o, t, g), t.status[g.status]));
        b.onclick = function () { if (o.tipp) o.tipp(g); };
        reihe.appendChild(b);
      });
    }
    ziehbar(reihe, ".fg-gruppe", "x", function (von, nach) {
      var m = o.stand();
      if (verschieben(m, von, nach)) { if (o.verschoben) o.verschoben(von, nach); } else zeichnen();
    });
    zeichnen();
    return { element: wurzelEl, zeichnen: zeichnen, entfernen: function () { wurzelEl.remove(); } };
  }

  // Fotoauswahl: Kopf („6 Fotos · 3 frei“, Hinweis, „Auswahl aufheben“) und Raster der Fotos. Antippen wählt freie Fotos
  // (die Zahl zeigt die Reihenfolge), Fotos in einer Gruppe sind grau mit „Gr. 1“.
  // o: { stand: () => m, bild: foto => Adresse, name: g => …, aenderung: () => …, belegt: (gruppe, nr) => … (Antippen eines vergebenen Fotos), texte }
  // ab 1.1.0: zusatz: (platz, foto, i) => … eigene Zeichen und Knöpfe am Foto (z. B. „▶ 0:12“ mit Klasse fg-zeichen, Stift mit fg-unten, fg-an färbt);
  //   knoepfe: [{ text, tipp: auswahl => …, gefahr, immer }] eigene Knöpfe im Kopf neben „Auswahl aufheben“ (ohne immer nur bei Auswahl sichtbar).
  function auswahl(beh, o) {
    var t = o.texte || TEXTE, wurzelEl = el("div", "fg-auswahl");
    var kopf = el("div", "fg-kopf"), info = el("div"), anzahlEl = el("b"), hinweisEl = el("div", "fg-hinweis");
    var aufheben = knopf("fg-knopf fg-klein", t.auswahlAufheben), raster = el("div", "fg-raster");
    info.appendChild(anzahlEl); info.appendChild(hinweisEl); kopf.appendChild(info); kopf.appendChild(aufheben);
    var eigene = (o.knoepfe || []).map(function (k) {
      var b = knopf("fg-knopf fg-klein fg-eigen" + (k.gefahr ? " fg-gefahr" : ""), k.text);
      b.onclick = function () { if (k.tipp) k.tipp(o.stand().auswahl.slice()); };
      kopf.appendChild(b); return { b: b, k: k };
    });
    hinweisEl.setAttribute("aria-live", "polite"); raster.setAttribute("role", "group");
    wurzelEl.appendChild(kopf); wurzelEl.appendChild(raster); beh.appendChild(wurzelEl);
    var bilder = {};   // Adresse je Foto (einmal holen)
    function adresse(k) { if (!(k in bilder)) bilder[k] = o.bild ? o.bild(k) : ""; return bilder[k]; }
    aufheben.onclick = function () { auswahlLeeren(o.stand()); zeichnen(); if (o.aenderung) o.aenderung(); };
    function zeichnen() {
      var m = o.stand(), tx = texte(m, t);
      anzahlEl.textContent = tx.anzahl; hinweisEl.textContent = tx.hinweis; aufheben.hidden = !tx.aufheben;
      eigene.forEach(function (e) { e.b.hidden = !e.k.immer && !tx.aufheben; });
      leeren(raster);
      m.fotos.forEach(function (k, i) {
        var g = gruppeVon(m, k), nr = m.auswahl.indexOf(k) + 1;
        var b = knopf("fg-foto" + (g ? " fg-belegt" : "") + (nr ? " fg-an" : "")); b.dataset.foto = k;
        var im = el("img"); im.alt = ""; im.loading = "lazy"; im.decoding = "async";
        var a = adresse(k);
        if (a && typeof a.then === "function") a.then(function (u) { bilder[k] = u || ""; im.src = u || ""; }); else if (a) im.src = a;
        var mk = el("span", "fg-marke", g ? t.gruppeKurz(nummer(m, g)) : nr ? String(nr) : "");
        b.appendChild(im); b.appendChild(mk);
        b.setAttribute("aria-label", t.foto(i, nr, g ? nummer(m, g) : 0));
        if (!g) b.setAttribute("aria-pressed", nr ? "true" : "false");
        b.onclick = function () {
          var erg = waehlen(o.stand(), k);
          if (erg && typeof erg === "object") { if (o.belegt) o.belegt(erg, nummer(o.stand(), erg)); return; }
          zeichnen(); if (o.aenderung) o.aenderung();
        };
        if (!o.zusatz) { raster.appendChild(b); return; }
        // mit eigenen Zeichen: Foto und Knöpfe der App nebeneinander in einem Platz (kein Knopf im Knopf)
        var platz = el("div", "fg-fotoplatz" + (g ? " fg-belegt" : "") + (nr ? " fg-an" : "")); platz.appendChild(b);
        try { o.zusatz(platz, k, i); } catch (e) { /* eigene Zeichen der App, der Rest geht weiter */ }
        raster.appendChild(platz);
      });
    }
    zeichnen();
    return { element: wurzelEl, zeichnen: zeichnen, entfernen: function () { wurzelEl.remove(); } };
  }

  // Fuß der Fotoauswahl: „Senden (n)“ und „3 Fotos bearbeiten ›“. o: { stand, senden: () => …, bilden: () => …, texte }
  function fuss(beh, o) {
    var t = o.texte || TEXTE, wurzelEl = el("div", "fg-fuss");
    var s = knopf("fg-knopf fg-fuss-senden"), b = knopf("fg-knopf fg-haupt fg-fuss-bilden");
    wurzelEl.appendChild(s); wurzelEl.appendChild(b); beh.appendChild(wurzelEl);
    s.onclick = function () { if (o.senden) o.senden(); };
    b.onclick = function () { if (o.bilden) o.bilden(); };
    function zeichnen() {
      var tx = texte(o.stand(), t);
      s.textContent = tx.senden; s.disabled = !tx.sendenAn; b.textContent = tx.bilden; b.disabled = !tx.bildenAn;
    }
    zeichnen();
    return { element: wurzelEl, zeichnen: zeichnen, entfernen: function () { wurzelEl.remove(); } };
  }

  // Senden-Liste: jede Gruppe als Karte (Bildchen, „1 · Collage“, Anzahl, Zustand). Hell sind die Gruppen, die gesendet werden:
  // modus "alle" = alle fertigen samt schon gesendeten (noch einmal senden), sonst die gewählte (o.aktuell()). Antippen → o.tipp(g); lange halten und ziehen ordnet.
  // o: { stand, modus: () => "eine" | "alle", aktuell: () => id, name, bild, art: g => "1 Bild", tipp, verschoben, texte }
  // ab 1.1.0: umfang: g => "1 Video"; hell: g => true/false (welche im Modus „alle“ hell sind, Vorgabe fertige und gesendete);
  //   zustand: g => "Noch einmal" (eigener Zustandstext, sonst der Stand); knopf: { text, tipp: g => …, name: (g, nr) => "Gruppe 1 bearbeiten" } eigener Knopf an jeder Karte
  //   (z. B. „Bearbeiten“; sein Tipp öffnet nicht die Karte). Mit knopf ist die Karte ein <div> mit zwei Knöpfen.
  function sendenListe(beh, o) {
    var t = o.texte || TEXTE, wurzelEl = el("div", "fg-senden");
    beh.appendChild(wurzelEl);
    function zeichnen() {
      var m = o.stand(), alle = o.modus && o.modus() === "alle", akt = o.aktuell ? o.aktuell() : null;
      leeren(wurzelEl);
      m.gruppen.forEach(function (g, i) {
        var hell = alle ? (o.hell ? !!o.hell(g) : g.status !== "offen") : g.id === akt;
        var klasse = "fg-karte" + (hell ? " fg-an" : "") + (g.status === "gesendet" ? " fg-gesendet" : "");
        var k = o.knopf ? el("div", klasse + " fg-mit-knopf") : knopf(klasse), wahl = o.knopf ? knopf("fg-karte-wahl") : k;
        k.dataset.id = g.id;
        wahl.setAttribute("aria-pressed", hell ? "true" : "false");
        var c = bildchen(o, g, 45); if (c) wahl.appendChild(c);
        var d = el("div", "fg-meta"), zt = o.zustand ? o.zustand(g) : null;
        d.appendChild(el("b", null, (i + 1) + " · " + name(o, g)));
        d.appendChild(document.createTextNode(umfang(o, t, g) + (o.art ? " · " + o.art(g) : "")));
        d.appendChild(el("br"));
        d.appendChild(el("span", "fg-zustand fg-" + g.status, zt != null && zt !== "" ? String(zt) : t.status[g.status]));
        wahl.appendChild(d);
        k.onclick = function () { if (o.tipp) o.tipp(g); };
        if (o.knopf) {
          k.appendChild(wahl);
          var eb = knopf("fg-knopf fg-klein fg-karte-knopf", o.knopf.text);
          if (o.knopf.name) eb.setAttribute("aria-label", o.knopf.name(g, i + 1));   // für den Vorleser, z. B. „Gruppe 1 bearbeiten“
          eb.onclick = function (e) { e.stopPropagation(); if (o.knopf.tipp) o.knopf.tipp(g); };
          k.appendChild(eb);
        }
        wurzelEl.appendChild(k);
      });
    }
    ziehbar(wurzelEl, ".fg-karte", "y", function (von, nach) {
      if (verschieben(o.stand(), von, nach)) { if (o.verschoben) o.verschoben(von, nach); } else zeichnen();
    });
    zeichnen();
    return { element: wurzelEl, zeichnen: zeichnen, entfernen: function () { wurzelEl.remove(); } };
  }

  // Blatt von unten mit Knöpfen (z. B. das Menü einer Gruppe). o: { titel, zeile, reihen: [[{ id, text, haupt, gefahr, aus }]], in: Element }
  // → Promise mit der id des Knopfs oder null (daneben getippt, Zurück, Esc). In einem offenen <dialog> o.in = dieser Dialog.
  function menue(o) {
    return new Promise(function (ok) {
      var t = o.texte || TEXTE, huelle = el("div", "fg-blatt"), box = el("div", "fg-blatt-box");
      huelle.setAttribute("role", "dialog"); huelle.setAttribute("aria-modal", "true");
      if (o.titel) { var h = el("h3", null, o.titel); h.id = "fg-blatt-titel-" + neueId(); huelle.setAttribute("aria-labelledby", h.id); box.appendChild(h); }
      if (o.zeile) box.appendChild(el("div", "fg-hinweis", o.zeile));
      var erster = null;
      (o.reihen || []).forEach(function (r) {
        var z = el("div", "fg-blatt-reihe");
        r.forEach(function (k) {
          var b = knopf("fg-knopf" + (k.haupt ? " fg-haupt" : "") + (k.gefahr ? " fg-gefahr" : ""), k.text);
          b.dataset.id = k.id; b.disabled = !!k.aus; if (!erster && !k.aus) erster = b;
          b.onclick = function () { schliessen(k.id); };
          z.appendChild(b);
        });
        box.appendChild(z);
      });
      huelle.appendChild(box);
      var ort = o.in || document.body, vorher = document.activeElement;
      function taste(e) { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); schliessen(null); } }
      function schliessen(id) {
        huelle.remove(); document.removeEventListener("keydown", taste, true);
        try { if (vorher && vorher.focus) vorher.focus({ preventScroll: true }); } catch (e) { /* egal */ }
        ok(id);
      }
      huelle.addEventListener("click", function (e) { if (e.target === huelle) schliessen(null); });
      document.addEventListener("keydown", taste, true);
      ort.appendChild(huelle);
      huelle.schliessen = function () { schliessen(null); };
      if (erster) try { erster.focus({ preventScroll: true }); } catch (e) { /* egal */ }
    });
  }

  var M = {
    VERSION: VERSION, TEXTE: TEXTE, STATUS: STATUS,
    neu: neu, sauber: sauber, gruppe: gruppe, gruppeVon: gruppeVon, nummer: nummer, frei: frei, waehlen: waehlen, auswahlLeeren: auswahlLeeren,
    bilden: bilden, hinzufuegen: hinzufuegen, fotoEntfernen: fotoEntfernen, fotosSetzen: fotosSetzen, aufloesen: aufloesen, verschieben: verschieben,
    status: status, naechsteOffene: naechsteOffene, fertige: fertige, texte: texte,
    ablauf: ablauf, auswahl: auswahl, fuss: fuss, sendenListe: sendenListe, menue: menue
  };
  if (typeof module === "object" && module.exports) module.exports = M;
  else wurzel.ImagicosmosFotogruppen = M;
})(typeof window !== "undefined" ? window : this);
