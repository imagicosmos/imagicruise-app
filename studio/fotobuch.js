// Fotobuch bei CEWE (Karte #144 Etappe 3): aus einer Reise ein Fotobuch gestalten und als zwei PDFs (Inhalt, Umschlag) speichern,
// die man bei cewe.de hochlädt („Fotobuch aus PDF bestellen“). Gezeichnet, geplant, geprüft und als PDF geschrieben wird mit dem
// Baustein „vorlagen“ (bausteine/fotobuch.js, ImagicosmosFotobuch ab 2.0.0: alle Produkte von CEWE mit genauen Maßen, Rücken je
// Seitenzahl, Umschlag mit Falz und freiem Platz für den Strichcode, Prüfung gegen die Vorgaben von CEWE). Hier steht nur, was
// Imagicruise dazutut: aus der Reise ein Buch machen (buchAus: Tage werden Kapitel) und die Bedienung im Fenster #fotobuch.
// Aufruf aus studio.js: ImagicruiseFotobuch.oeffnen({ reise, bild(datei) → Promise<Adresse>, speichern(blob, name) → Promise,
//   melden(text, art), merken(einstellung | null), name }).
// Die Einstellung (Produkt, Stil, Schrift, Fotos je Seite, eigene Texte, weggelassene Fotos, Titelfoto) steht in reise.fotobuch
// (docs/DATENFORMAT.md, geprüft von M.fotobuchSauber); die Reise selbst bleibt unverändert.
(function (wurzel) {
  "use strict";
  var M = wurzel.ImagicruiseModell || (typeof require === "function" ? require("./modell.js") : null);
  var F = wurzel.ImagicosmosFotobuch || (typeof require === "function" ? require("./bausteine/fotobuch.js") : null);
  var V = wurzel.ImagicosmosVorlagen || (typeof require === "function" ? require("./bausteine/vorlagen.js") : null);

  var STANDARD = { produkt: "ALB35", stil: "sand", schrift: "serif", proSeite: 0 };   // Groß Panorama, Hardcover, Standard (Mario, 19.11. und 08.12.2026)
  var HINWEIS = { text: "Gestaltet mit Imagicruise", adresse: "imagicruise.de" };
  var STILE = ["sand", "himmel", "wald", "nacht", "kohle"];   // eingebaute Stile, die zu einem Reisebuch passen
  var SCHRIFTEN = ["serif", "sans", "klassisch", "hand", "kraeftig"];

  function einstellung(e) {
    e = e && typeof e === "object" ? e : {};
    var erg = {};
    Object.keys(STANDARD).forEach(function (k) { erg[k] = e[k] != null && e[k] !== "" ? e[k] : STANDARD[k]; });
    ["titel", "untertitel", "einleitung", "schluss", "titelfoto"].forEach(function (k) { if (typeof e[k] === "string") erg[k] = e[k]; });
    erg.aus = Array.isArray(e.aus) ? e.aus.slice() : [];
    if (!F || !F.produkt(erg.produkt)) erg.produkt = STANDARD.produkt;
    return erg;
  }

  // ---- Aus der Reise ein Buch machen (neutral für den Baustein: Tage werden Kapitel) ----
  // Kapitel: Titel des Tages (sonst Ort), Kopfzeile „So, 10. Mai 2026 · Barcelona“, Text des Tages und der Ereignisse, Fotos der
  // Ereignisse in ihrer Reihenfolge. Videos kommen nicht ins Buch, weggelassene Fotos (e.aus) auch nicht. Geplantes, das nicht
  // stattfand, fehlt wie im Reisebericht.
  function buchAus(reise, e) {
    e = einstellung(e);
    var r = M.ohneGeplante(reise), aus = {}, alle = [];
    e.aus.forEach(function (d) { aus[d] = true; });
    var foto = function (f, ersatz) {
      return { id: f.datei, text: f.text || ersatz || "", breite: +f.breite || 1600, hoehe: +f.hoehe || 1200 };
    };
    var kapitel = [];
    (r.tage || []).forEach(function (t) {
      var ereignisse = M.ereignisseSortiert(t), fotos = [], texte = [];
      if (t.text) texte.push(t.text);
      ereignisse.forEach(function (ev) {
        if (ev.text) texte.push((ev.titel ? ev.titel + ": " : "") + ev.text);
        (ev.fotos || []).forEach(function (f) {
          if (f.video) return;
          alle.push(f);
          if (!aus[f.datei]) fotos.push(foto(f, ev.titel));
        });
      });
      if (!fotos.length && !texte.length && !t.titel) return;
      var ort = (t.ort && t.ort.name) || "";
      kapitel.push({ titel: t.titel || ort || M.wochentag(t.datum), kopf: M.wochentag(t.datum).slice(0, 2) + ", " + M.datumText(t.datum) + (ort ? " · " + ort : ""),
        text: texte.join("\n\n"), fotos: fotos, datum: t.datum });
    });
    var tf = e.titelfoto || reise.titelbild, titelfoto = null;
    alle.forEach(function (f) { if (!titelfoto && f.datei === tf) titelfoto = foto(f); });
    if (!titelfoto && alle.length) titelfoto = foto(alle.filter(function (f) { return !aus[f.datei]; })[0] || alle[0]);
    var titel = e.titel != null ? e.titel : reise.titel || "Unsere Reise";
    var zeile = [M.zeitraumText(reise.von, reise.bis), reise.reisende].filter(Boolean).join(" · ");
    return { titel: titel, untertitel: e.untertitel != null ? e.untertitel : reise.untertitel || "", zeile: zeile,
      einleitung: e.einleitung != null ? e.einleitung : reise.einleitung || "", schluss: e.schluss != null ? e.schluss : reise.schluss || "",
      titelfoto: titelfoto, kapitel: kapitel, hinweis: HINWEIS, ruecken: titel };
  }

  // Alle Fotos der Reise, die ins Buch kommen könnten (für die Auswahl), je Tag
  function fotosJeTag(reise) {
    return (M.ohneGeplante(reise).tage || []).map(function (t) {
      var fotos = [];
      M.ereignisseSortiert(t).forEach(function (ev) { (ev.fotos || []).forEach(function (f) { if (!f.video) fotos.push({ datei: f.datei, text: f.text || ev.titel || "" }); }); });
      return { datum: t.datum, titel: t.titel || (t.ort && t.ort.name) || "", fotos: fotos };
    }).filter(function (t) { return t.fotos.length; });
  }

  function esc(s) { return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }
  function bildLaden(url) {
    return new Promise(function (ok) {
      if (!url) return ok(null);
      var im = new Image(); im.onload = function () { ok(im); }; im.onerror = function () { ok(null); }; im.src = url;
    });
  }
  function warten() { return new Promise(function (ok) { setTimeout(ok, 0); }); }
  function jpeg(cv) {
    return new Promise(function (ok, nein) {
      cv.toBlob(function (b) { if (!b) return nein(new Error("Die Seite ließ sich nicht als Bild speichern.")); b.arrayBuffer().then(function (a) { ok(new Uint8Array(a)); }, nein); }, "image/jpeg", 0.92);
    });
  }
  var MARKE = null;
  function marke() {
    if (MARKE || typeof Image === "undefined") return MARKE;
    var hell = new Image(), dunkel = new Image();
    hell.src = "marke/zauber-auf-hell.png"; dunkel.src = "marke/zauber-auf-dunkel.png";
    MARKE = { hell: hell, dunkel: dunkel };
    return MARKE;
  }
  function mm(x) { return String(Math.round(x * 10) / 10).replace(".", ","); }

  // ---- Fenster ----
  function oeffnen(o) {
    var dlg = document.getElementById("fotobuch"), reise = o.reise;
    var e = einstellung(reise.fotobuch), bilder = {}, lauf = 0, plan = null, buch = null, fehlerText = "";
    marke();

    function fmt() { return F.produkt(e.produkt); }
    function merken() {
      var s = {};
      Object.keys(STANDARD).forEach(function (k) { if (e[k] !== STANDARD[k]) s[k] = e[k]; });
      ["titel", "untertitel", "einleitung", "schluss", "titelfoto"].forEach(function (k) { if (typeof e[k] === "string") s[k] = e[k]; });
      if (e.aus.length) s.aus = e.aus.slice();
      o.merken(Object.keys(s).length ? s : null);
    }
    function bildHolen(id) {
      if (!bilder[id]) bilder[id] = Promise.resolve(o.bild(id)).then(bildLaden).then(function (im) { bilder[id].fertig = im; return im; });
      return bilder[id];
    }
    function fotosDer(seite) {
      var ids = (seite.fotos || []).map(function (f) { return f.id; });
      if (seite.foto) ids.push(seite.foto.id);
      return Promise.all(ids.map(bildHolen));
    }
    function fotoVon(id) { return bilder[id] && bilder[id].fertig || null; }
    var stilObjekt = {};
    function stil() { return stilObjekt[e.stil] || e.stil; }

    function auswahl(name, wert, liste) {
      return '<label class="feld"><span>' + name + "</span><select data-fb-wahl=\"" + name + '">' + liste.map(function (x) {
        return '<option value="' + esc(x[0]) + '"' + (x[0] === wert ? " selected" : "") + ">" + esc(x[1]) + "</option>";
      }).join("") + "</select></label>";
    }
    function wahlHtml() {
      var f = fmt(), alle = F.produkte(), formate = [], einbaende = [], papiere = [];
      alle.forEach(function (p) { if (!formate.some(function (x) { return x[0] === p.format; })) formate.push([p.format, p.formatName]); });
      alle.forEach(function (p) {
        if (p.format === f.id && !einbaende.some(function (x) { return x[0] === p.einband; })) einbaende.push([p.einband, p.einband === "hardcover" ? "Hardcover" : "Softcover"]);
        if (p.format === f.id && p.einband === f.einband) papiere.push([p.papier, p.papierName.replace(/^Digitaldruck /, "")]);
      });
      return '<div class="fb-wahl">' + auswahl("Format", f.id, formate.map(function (x) {
        var g = F.produkt({ format: x[0], einband: "hardcover", papier: "standard" }) || F.produkt({ format: x[0], einband: "softcover", papier: "standard" });
        return [x[0], x[1] + (g ? " (" + mm(g.breite / 10) + " × " + mm(g.hoehe / 10) + " cm)" : "")];
      })) + auswahl("Einband", f.einband, einbaende) + auswahl("Papier", f.papier, papiere) +
        auswahl("Stil", e.stil, STILE.map(function (id) { var s = V.STYLES.filter(function (x) { return x.id === id; })[0]; return [id, s ? s.name : id]; })) +
        auswahl("Schrift", e.schrift, SCHRIFTEN.map(function (id) { return [id, V.fontOf(id).name]; })) +
        auswahl("Fotos je Seite", String(e.proSeite), [["0", "passend verteilt"], ["1", "1"], ["2", "bis 2"], ["3", "bis 3"], ["4", "bis 4"], ["6", "bis 6"]]) + "</div>";
    }
    function texteHtml() {
      var b = buchAus(reise, e), feld = function (k, name, lang) {
        return '<label class="feld"><span>' + name + "</span>" + (lang ? '<textarea rows="4" data-fb-text="' + k + '">' + esc(b[k]) + "</textarea>"
          : '<input type="text" data-fb-text="' + k + '" value="' + esc(b[k]) + '" autocomplete="off">') + "</label>";
      };
      return '<details class="fb-texte"><summary>Texte im Buch</summary><p class="klein-text leise">Vorgabe sind die Texte der Reise. Was du hier änderst, gilt nur fürs Fotobuch.</p>' +
        feld("titel", "Titel (auch auf dem Rücken)") + feld("untertitel", "Untertitel") + feld("einleitung", "Einleitung", true) + feld("schluss", "Schluss", true) +
        '<div class="knoepfe"><button type="button" class="ds-knopf ds-klein ds-zweit" data-fb="texte-zurueck">Texte der Reise nehmen</button></div></details>';
    }
    function fotosHtml() {
      var tage = fotosJeTag(reise), aus = {};
      e.aus.forEach(function (d) { aus[d] = true; });
      var n = 0; tage.forEach(function (t) { n += t.fotos.length; });
      return '<details class="fb-fotos"><summary>Fotos im Buch (' + (n - e.aus.filter(function (d) { return tage.some(function (t) { return t.fotos.some(function (f) { return f.datei === d; }); }); }).length) + " von " + n + ")</summary>" +
        '<p class="klein-text leise">Antippen nimmt ein Foto aus dem Buch oder wieder hinein. Videos kommen nicht ins Buch.</p>' +
        tage.map(function (t) {
          return '<h3 class="fb-tag">' + esc(M.wochentag(t.datum).slice(0, 2) + ", " + M.datumText(t.datum) + (t.titel ? " · " + t.titel : "")) + '</h3><div class="fb-reihe">' +
            t.fotos.map(function (f) {
              return '<button type="button" class="fb-foto' + (aus[f.datei] ? " aus" : "") + '" data-fb="foto" data-datei="' + esc(f.datei) + '" aria-pressed="' + !aus[f.datei] +
                '" title="' + esc(f.text) + '"><img alt="' + esc(f.text || "Foto") + '" data-fb-bild="' + esc(f.datei) + '"></button>';
            }).join("") + "</div>";
        }).join("") + "</details>";
    }
    function anleitungHtml() {
      return '<details class="fb-anleitung"><summary>So bestellst du das Buch bei CEWE</summary><ol class="schritte">' +
        "<li>Oben Format, Einband und Papier wählen – genau dieses Buch wählst du später auch bei CEWE.</li>" +
        "<li>Auf <b>„PDFs erstellen“</b> tippen. Es entstehen zwei Dateien: <b>…-inhalt.pdf</b> (alle Innenseiten) und <b>…-umschlag.pdf</b> (Rückseite, Rücken, Vorderseite).</li>" +
        "<li>Auf <b>cewe.de</b> „Fotobuch aus PDF bestellen“ öffnen (die Seite heißt cewe-fotobuch-von-pdf-bestellen) und dasselbe Format, denselben Einband und dasselbe Papier wählen.</li>" +
        "<li>Beide Dateien hochladen. CEWE prüft sie (höchstens etwa 30 Minuten). Bei einem Fehler kommt eine E-Mail mit der Liste, und es gibt keine Rechnung.</li>" +
        "<li>Erst wenn die Prüfung bestanden ist, bestellen. CEWE fügt am Ende selbst eine weiße Doppelseite mit Strichcode an und druckt einen Strichcode auf die Rückseite (der Platz ist frei gelassen).</li></ol>" +
        '<p class="klein-text leise">Die Fotos liegen in Imagicruise verkleinert (1920 Bildpunkte). Für Seiten mit mehreren Fotos reicht das gut; ein Foto über eine ganze Seite wird im Druck etwas weicher.</p></details>';
    }

    function zeichnen() {
      var f = fmt();
      dlg.innerHTML = '<div class="blatt-kopf"><h2 id="fb-titel">Fotobuch bei CEWE</h2><button type="button" class="ds-knopf ds-klein ds-zweit" data-fb="zu" aria-label="Schließen">✕</button></div>' +
        '<div class="blatt-inhalt">' + wahlHtml() + '<p class="fb-info" id="fb-info" aria-live="polite"></p>' + texteHtml() + fotosHtml() +
        '<div class="fb-seiten" id="fb-seiten" aria-label="Seiten des Fotobuchs"></div>' + anleitungHtml() + '<div id="fb-ergebnis"></div></div>' +
        '<div class="blatt-fuss"><span></span><div class="knoepfe"><button type="button" class="ds-knopf" data-fb="pdf">PDFs erstellen</button></div></div>' +
        '<div class="fb-lupe" id="fb-lupe" hidden></div>';
      Array.prototype.forEach.call(dlg.querySelectorAll("img[data-fb-bild]"), function (im) {
        Promise.resolve(o.bild(im.dataset.fbBild)).then(function (u) { if (u) im.src = u; });
      });
      neuPlanen();
      return f;
    }

    function neuPlanen() {
      var f = fmt();
      buch = buchAus(reise, e);
      plan = F.planen(buch, { format: f, proSeite: +e.proSeite || 0 });
      var n = plan.seiten.length, u = F.umschlag(f, n);
      fehlerText = u ? "" : "Zu viele Seiten für dieses Buch (höchstens " + f.seiten.max + "). Bitte Fotos weglassen oder mehr Fotos je Seite wählen.";
      var info = document.getElementById("fb-info");
      info.innerHTML = "<b>" + n + " Seiten</b> · " + esc(f.name) + " " + mm(f.breite / 10) + " × " + mm(f.hoehe / 10) + " cm · " +
        (f.einband === "hardcover" ? "Hardcover" : "Softcover") + " · " + esc(f.papierName) + (u ? " · Rücken " + mm(u.ruecken) + " mm" : "") +
        plan.hinweise.concat(fehlerText ? [fehlerText] : []).map(function (h) { return '<br><span class="fb-hinweis">' + esc(h) + "</span>"; }).join("");
      dlg.querySelector('[data-fb="pdf"]').disabled = !!fehlerText;
      vorschau();
    }

    // Bildchen aller Seiten: erst der Umschlag, dann Seite 1 rechts allein, danach Doppelseiten, die letzte Seite links allein
    function vorschau() {
      var meins = ++lauf, f = fmt(), m = F.masse(f), ziel = document.getElementById("fb-seiten"), n = plan.seiten.length, u = F.umschlag(f, n);
      var B = 300, k = B / 1080, html = "";
      if (u) html += '<figure class="fb-umschlag"><canvas width="' + Math.round(B * 2) + '" height="' + Math.round(u.H * B * 2 / 1080) + '" data-fb-seite="u"></canvas><figcaption>Umschlag (Rückseite · Rücken · Vorderseite)</figcaption></figure>';
      var paare = [[0]];
      for (var i = 1; i < n; i += 2) paare.push(i + 1 < n ? [i, i + 1] : [i]);
      html += paare.map(function (p) {
        return '<div class="fb-doppel' + (p.length === 1 ? (p[0] === 0 ? " rechts" : " links") : "") + '">' + p.map(function (s) {
          return '<button type="button" class="fb-seite" data-fb="lupe" data-nr="' + s + '" aria-label="Seite ' + (s + 1) + ' ansehen"><canvas width="' + B + '" height="' + Math.round(m.H * k) +
            '" data-fb-seite="' + s + '"></canvas><span>' + (s + 1) + "</span></button>";
        }).join("") + "</div>";
      }).join("");
      ziel.innerHTML = html;
      V.schriftenLaden(e.schrift).then(function () {
        var reihe = u ? ["u"] : [];
        for (var s = 0; s < n; s++) reihe.push(s);
        return reihe.reduce(function (p, s) {
          return p.then(function () {
            if (meins !== lauf) return;
            var cv = ziel.querySelector('[data-fb-seite="' + s + '"]');
            if (!cv) return;
            return (s === "u" ? Promise.all(buch.titelfoto ? [bildHolen(buch.titelfoto.id)] : []) : fotosDer(plan.seiten[s])).then(function () {
              if (meins !== lauf) return;
              var c = cv.getContext("2d"), w = cv.width;
              c.setTransform(w / 1080, 0, 0, w / 1080, 0, 0);
              if (s === "u") F.umschlagZeichnen(c, buch, { format: f, seiten: n, stil: stil(), schrift: e.schrift, foto: fotoVon, marke: MARKE });
              else F.zeichnen(c, plan.seiten[s], { format: f, nr: s + 1, stil: stil(), schrift: e.schrift, foto: fotoVon, marke: MARKE });
              return warten();
            });
          });
        }, Promise.resolve());
      }).catch(function (x) { o.melden("Die Vorschau ließ sich nicht zeichnen: " + (x && x.message || x), "fehler"); });
    }

    // Lupe: eine Seite groß, blättern, Fotos dieser Seite weglassen; auf der Titelseite das Titelfoto wählen
    function lupe(nr) {
      var l = document.getElementById("fb-lupe"), f = fmt(), m = F.masse(f), seite = plan.seiten[nr], n = plan.seiten.length;
      if (!seite) return;
      var fotos = seite.fotos || [];
      var titelWahl = seite.art === "titel" ? fotosJeTag(reise).reduce(function (a, t) { return a.concat(t.fotos); }, []) : [];
      l.innerHTML = '<div class="fb-lupe-kopf"><button type="button" class="ds-knopf ds-klein ds-zweit" data-fb="lupe-nr" data-nr="' + (nr - 1) + '"' + (nr ? "" : " disabled") + ' aria-label="Vorige Seite">‹</button>' +
        "<b>Seite " + (nr + 1) + " von " + n + "</b>" +
        '<button type="button" class="ds-knopf ds-klein ds-zweit" data-fb="lupe-nr" data-nr="' + (nr + 1) + '"' + (nr + 1 < n ? "" : " disabled") + ' aria-label="Nächste Seite">›</button>' +
        '<button type="button" class="ds-knopf ds-klein" data-fb="lupe-zu">Fertig</button></div>' +
        '<canvas width="1080" height="' + m.H + '" id="fb-gross"></canvas>' +
        (fotos.length ? '<p class="klein-text">Fotos auf dieser Seite – antippen zum Weglassen:</p><div class="fb-reihe">' + fotos.map(function (x) {
          return '<button type="button" class="fb-foto" data-fb="weglassen" data-datei="' + esc(x.id) + '"><img alt="' + esc(x.text || "Foto") + '" data-fb-bild="' + esc(x.id) + '"><span>Weglassen</span></button>';
        }).join("") + "</div>" : "") +
        (titelWahl.length ? '<p class="klein-text">Titelfoto wählen (auch für die Vorderseite des Umschlags):</p><div class="fb-reihe">' + titelWahl.map(function (x) {
          var an = buch.titelfoto && buch.titelfoto.id === x.datei;
          return '<button type="button" class="fb-foto' + (an ? " an" : "") + '" data-fb="titelfoto" data-datei="' + esc(x.datei) + '" aria-pressed="' + an + '"><img alt="' + esc(x.text || "Foto") + '" data-fb-bild="' + esc(x.datei) + '"></button>';
        }).join("") + "</div>" : "") +
        (seite.art === "leer" ? '<p class="klein-text leise">Diese Seite bleibt frei: Bei CEWE geht die Seitenzahl in 4er-Schritten.</p>' : "");
      l.hidden = false; l.dataset.nr = nr;
      Array.prototype.forEach.call(l.querySelectorAll("img[data-fb-bild]"), function (im) { Promise.resolve(o.bild(im.dataset.fbBild)).then(function (u) { if (u) im.src = u; }); });
      Promise.all([V.schriftenLaden(e.schrift), fotosDer(seite)]).then(function () {
        var cv = document.getElementById("fb-gross"); if (!cv) return;
        F.zeichnen(cv.getContext("2d"), seite, { format: f, nr: nr + 1, stil: stil(), schrift: e.schrift, foto: fotoVon, marke: MARKE });
      });
    }

    // Beide PDFs in voller Größe (300 dpi), prüfen, speichern
    function pdfsErstellen() {
      var f = fmt(), n = plan.seiten.length, m = F.masse(f), u = F.umschlag(f, n), seiten = [], meins = ++lauf;
      if (!u) return Promise.reject(new Error(fehlerText));
      var cv = document.createElement("canvas"), c = cv.getContext("2d"), name = "fotobuch-" + (o.name || "reise");
      var arbeit = wurzel.ImagicosmosDesign ? wurzel.ImagicosmosDesign : null;
      var zeigen = function (t, i, g) { if (arbeit && arbeit.arbeit) arbeit.arbeit(t, i, g); };
      cv.width = m.px[0]; cv.height = m.px[1];
      return V.schriftenLaden(e.schrift).then(function () {
        return plan.seiten.reduce(function (p, s, i) {
          return p.then(function () {
            zeigen("Seite " + (i + 1) + " von " + n + " wird gezeichnet …", i, n + 1);
            return fotosDer(s).then(function () {
              c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = "#ffffff"; c.fillRect(0, 0, cv.width, cv.height);
              c.setTransform(cv.width / 1080, 0, 0, cv.width / 1080, 0, 0);
              F.zeichnen(c, s, { format: f, nr: i + 1, stil: stil(), schrift: e.schrift, foto: fotoVon, marke: MARKE });
              return jpeg(cv);
            }).then(function (j) { seiten.push({ jpeg: j, breite: cv.width, hoehe: cv.height }); });
          });
        }, Promise.resolve());
      }).then(function () {
        zeigen("Der Umschlag wird gezeichnet …", n, n + 1);
        return Promise.all(buch.titelfoto ? [bildHolen(buch.titelfoto.id)] : []);
      }).then(function () {
        cv.width = u.px[0]; cv.height = u.px[1];
        c.setTransform(cv.width / 1080, 0, 0, cv.width / 1080, 0, 0);
        F.umschlagZeichnen(c, buch, { format: f, seiten: n, stil: stil(), schrift: e.schrift, foto: fotoVon, marke: MARKE });
        return jpeg(cv);
      }).then(function (j) {
        var inhalt = F.pdf(seiten, f), umschlag = F.umschlagPdf({ jpeg: j, breite: cv.width, hoehe: cv.height }, f, n);
        var pruefung = { inhalt: F.pruefen(inhalt, f), umschlag: F.pruefen(umschlag, f, { art: "umschlag", seiten: n }) };
        cv.width = cv.height = 1;
        if (arbeit && arbeit.arbeitEnde) arbeit.arbeitEnde();
        api.zuletzt = { inhalt: inhalt, umschlag: umschlag, pruefung: pruefung, seiten: n, produkt: f.produkt };
        var fehler = pruefung.inhalt.concat(pruefung.umschlag).filter(function (x) { return x.art === "fehler"; });
        var hinweise = pruefung.inhalt.concat(pruefung.umschlag).filter(function (x) { return x.art !== "fehler"; });
        document.getElementById("fb-ergebnis").innerHTML = '<p class="hinweis' + (fehler.length ? " warn" : "") + '">' +
          (fehler.length ? "<b>Die Prüfung hat etwas gefunden.</b> So nimmt CEWE die Dateien wahrscheinlich nicht an:"
            : "<b>Fertig.</b> Beide Dateien sind gespeichert und entsprechen den Vorgaben von CEWE (" + n + " Seiten, " + esc(f.produktName || f.name) + ").") + "</p>" +
          (fehler.length || hinweise.length ? '<ul class="fb-pruefung">' + fehler.concat(hinweise).map(function (x) { return "<li>" + esc(x.text) + "</li>"; }).join("") + "</ul>" : "");
        return Promise.resolve(o.speichern(new Blob([inhalt], { type: "application/pdf" }), name + "-inhalt.pdf")).then(function () {
          return o.speichern(new Blob([umschlag], { type: "application/pdf" }), name + "-umschlag.pdf");
        }).then(function () { return { fehler: fehler.length }; });
      }).catch(function (x) { if (arbeit && arbeit.arbeitEnde) arbeit.arbeitEnde(); throw x; }).then(function (erg) { if (meins === lauf) vorschau(); return erg; });
    }

    function klick(ev) {
      var el = ev.target.closest("[data-fb]");
      if (!el || !dlg.contains(el)) return;
      var a = el.dataset.fb, d = el.dataset.datei;
      if (a === "zu") { dlg.close(); return; }
      if (a === "foto" || a === "weglassen") {
        var i = e.aus.indexOf(d);
        if (i >= 0) e.aus.splice(i, 1); else e.aus.push(d);
        merken();
        if (a === "foto") { el.classList.toggle("aus", i < 0); el.setAttribute("aria-pressed", String(i >= 0)); }
        var offen = !document.getElementById("fb-lupe").hidden ? +document.getElementById("fb-lupe").dataset.nr : null;
        neuPlanen();
        if (a === "weglassen" && offen != null) lupe(Math.min(offen, plan.seiten.length - 1));
        return;
      }
      if (a === "titelfoto") { e.titelfoto = d; merken(); neuPlanen(); lupe(0); return; }
      if (a === "lupe" || a === "lupe-nr") { lupe(+el.dataset.nr); return; }
      if (a === "lupe-zu") { document.getElementById("fb-lupe").hidden = true; return; }
      if (a === "texte-zurueck") { ["titel", "untertitel", "einleitung", "schluss"].forEach(function (k) { delete e[k]; }); merken(); zeichnen(); dlg.querySelector(".fb-texte").open = true; return; }
      if (a === "pdf") {
        el.disabled = true;
        pdfsErstellen().then(function (erg) {
          el.disabled = false;
          o.melden(erg.fehler ? "Die PDFs sind gespeichert, aber die Prüfung hat etwas gefunden (siehe unten)." : "Die beiden PDFs für CEWE sind gespeichert.", erg.fehler ? "" : "gut", 7000);
          var z = document.getElementById("fb-ergebnis"); if (z && z.scrollIntoView) z.scrollIntoView({ block: "nearest" });
        }, function (x) { el.disabled = false; o.melden("Die PDFs ließen sich nicht erstellen: " + (x && x.message || x), "fehler"); });
      }
    }
    function wahl(ev) {
      var el = ev.target;
      if (el.dataset.fbWahl) {
        var w = el.dataset.fbWahl, f = fmt(), v = el.value;
        if (w === "Format" || w === "Einband" || w === "Papier") {
          var ziel = { format: w === "Format" ? v : f.id, einband: w === "Einband" ? v : f.einband, papier: w === "Papier" ? v : f.papier };
          var p = F.produkt(ziel) || F.produkt({ format: ziel.format, einband: ziel.einband, papier: "standard" }) ||
            F.produkte({ format: ziel.format }).map(function (x) { return F.produkt(x.produkt); })[0];
          e.produkt = p.produkt;
          merken(); zeichnen(); return;
        }
        if (w === "Stil") e.stil = v;
        if (w === "Schrift") e.schrift = v;
        if (w === "Fotos je Seite") e.proSeite = +v || 0;
        merken(); neuPlanen(); return;
      }
      if (el.dataset.fbText && ev.type === "change") {
        var k = el.dataset.fbText, vorgabe = k === "titel" ? reise.titel || "Unsere Reise" : reise[k] || "";
        if (el.value === vorgabe) delete e[k]; else e[k] = el.value;
        merken(); neuPlanen();
      }
    }
    dlg.onclick = klick; dlg.onchange = wahl;
    dlg.onclose = function () { lauf++; bilder = {}; };
    zeichnen();
    if (!dlg.open) dlg.showModal();
    return api;
  }

  var api = { oeffnen: oeffnen, buchAus: buchAus, fotosJeTag: fotosJeTag, einstellung: einstellung, STANDARD: STANDARD, zuletzt: null };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  wurzel.ImagicruiseFotobuch = api;
})(typeof window !== "undefined" ? window : globalThis);
