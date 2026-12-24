// „Als Status teilen“ beim Tag mit Fotoauswahl und Gruppen wie in Imagiclique (seit 28.11.2026, Auftrag 58, Wunsch Mario).
// Alle Fotos des Tages stehen in der Fotoauswahl, gleich ausgewählt, als kämen sie gerade aus der Galerie. „3 Fotos bearbeiten ›“
// macht eine Gruppe daraus, gestaltet wird sie im selben Fenster mit status.js (o.eingebettet, o.gruppe). ✓ macht sie fertig (weiter
// mit der nächsten Gruppe in Arbeit, sonst zurück zur Auswahl), ➤ führt zu „Senden“: eine Gruppe oder alle fertigen auf einmal.
// Auswahl, Gruppen, Ablaufleiste und Senden-Liste kommen aus dem Baustein „fotogruppen“ (bausteine/fotogruppen.js).
// Texte: die erste Gruppe bekommt Titel und Text des Tages, jede weitere die des Ereignisses ihres ersten Fotos, wenn es einen Titel oder
// Text hat, sonst die der 1. Gruppe (Mario, 28.11.2026). Hat der Tag selbst keinen Titel und Text, nimmt eine Gruppe des Tages die
// Ereignisse ihrer Fotos: Titel mit „ · “ verbunden, Texte nacheinander (Mario, 3.12.2026).
// Ein Ereignis bleibt eine einzelne Gruppe und landet direkt beim Gestalten (studio.js ruft dort ImagicruiseStatus.oeffnen).
// Gemerkt im Tag unter `status`: { fotos, auswahl, gruppen: [{ id, fotos, status, quelle, stand }] } (docs/DATENFORMAT.md).
//
// Aufruf aus studio.js: ImagicruiseStatusGruppen.oeffnen({ fotos: [{ datei, original, text, ereignis }], tag: { titel, text, fusszeile },
//   ereignisse: { Kennung: { titel, text, fusszeile } }, gemerkt, merken(stand), name, rundgang(name),
//   teilenAlle(blobs, namen) → Promise, direktAlle(blobs, namen) → Promise (nur Android-App), speichernAlle(blobs, namen) → Promise,
//   und alles, was ImagicruiseStatus.oeffnen braucht (bild, teilen, direkt, speichern, melden, weiter, weiterHinweis) }) → Promise
(function (wurzel) {
  "use strict";
  var F = wurzel.ImagicosmosFotogruppen, S = wurzel.ImagicruiseStatus, M = wurzel.ImagicruiseModell,VL = wurzel.ImagicosmosVerlauf, V = wurzel.ImagicosmosVorlagen;
  var MAX = 12;   // so viele Fotos zeichnet eine Vorlage höchstens
  var ZURUECK = "M15 5l-7 7 7 7";
  function esc(s) { return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }
  function ic(pfad) { return '<svg class="st-ic" viewBox="0 0 24 24" aria-hidden="true"><path d="' + pfad + '"/></svg>'; }
  function kopie(x) { return x == null ? x : JSON.parse(JSON.stringify(x)); }

  function oeffnen(o) {
    var d = wurzel.document.getElementById("status");
    var fotos = (o.fotos || []).filter(function (f) { return f && f.datei; });
    var nameVon = function (f) { return f.original || f.datei; };
    var fotoVon = {}; fotos.forEach(function (f) { if (!(nameVon(f) in fotoVon)) fotoVon[nameVon(f)] = f; });
    var namen = Object.keys(fotoVon);
    var m = startStand(o.gemerkt, namen);
    var anfang = JSON.stringify(m), ansicht = null, teile = [], sendenModus = F.fertige(m).length ? "alle" : "eine", sendenAktuell = null, zu = false;
    var auswahlRolle = 0;   // wie weit die Fotoauswahl gerollt war: nach dem Gestalten oder Senden geht es dort weiter (Karte #170)

    // gemerkter Stand → Stand des Bausteins; die alte Form (eine Anordnung ohne Gruppen) wird zu einer Gruppe
    function startStand(g, liste) {
      if (g && Array.isArray(g.gruppen)) return F.sauber(g, liste, { neuGewaehlt: true });
      if (g && typeof g === "object" && Array.isArray(g.fotos) && g.fotos.length) {
        var alt = F.sauber({ fotos: liste, auswahl: [], gruppen: [{ id: "alt" + Date.now().toString(36), fotos: g.fotos.slice(0, MAX), status: "offen", quelle: "tag", stand: kopie(g) }] }, liste);
        alt.auswahl = F.frei(alt);
        return alt;
      }
      return F.neu(liste, { gewaehlt: true });
    }
    function merken() {
      var jetzt = JSON.stringify(m);
      if (jetzt === anfang || !o.merken) return;
      anfang = jetzt;
      try { o.merken(kopie(m)); } catch (e) { /* Merken ist nur ein Zusatz */ }
    }
    // Angaben für status.js zu einer Gruppe: ihre Fotos, Texte nach der Quelle, Dateiname
    // Wörter der Gruppen: Die App weiß nur, dass geteilt wurde, nicht, ob es gesendet ist (Karte #153). In der Android-App erfährt sie
    // nicht einmal, ob das Teilen abgebrochen wurde: dort steht nur, dass es geöffnet war (Karte #170, B22)
    var TEXTE = Object.assign({}, F.TEXTE, { status: Object.assign({}, F.TEXTE.status, { gesendet: o.direktAlle ? "Teilen geöffnet" : "geteilt" }) });   // „verplant“ ersetzt fotogruppen ab 1.1.1 selbst (Karte #159)
    function texteVon(g) {
      var q = g.quelle && g.quelle !== "tag" && o.ereignisse && o.ereignisse[g.quelle];
      if (q) return q;
      var t = o.tag || {};
      if (String(t.titel || "").trim()) return t;
      if (String(t.text || "").trim()) return Object.assign({}, t, { titel: (t.ort && t.ort.name) || "" });   // nur Text: der Ort als Überschrift (Karte #154)
      // Tag ohne eigenen Titel und Text: die Ereignisse der Fotos dieser Gruppe (Mario, 3.12.2026, Handy-Test 0.1.141);
      // Fußzeile, Datum und Ort bleiben die des Tages
      var ids = [];
      g.fotos.forEach(function (k) { var f = fotoVon[k], id = f && f.ereignis; if (id && ids.indexOf(id) < 0) ids.push(id); });
      var aus = M.texteAusEreignissen(ids.map(function (id) { return o.ereignisse && o.ereignisse[id]; }),
        (t.ort && t.ort.name) || (t.datum ? M.wochentag(t.datum) + ", " + M.datumText(t.datum) : ""));
      return Object.assign({}, t, aus);
    }
    function angabenVon(g) {
      var t = texteVon(g);
      return Object.assign({}, o, { fotos: g.fotos.map(function (k) { return fotoVon[k]; }).filter(Boolean), titel: t.titel || "", text: t.text || "", fusszeile: t.fusszeile || "", datum: t.datum || "", ort: t.ort || null,
        name: (o.name || "tag") + "-" + (F.nummer(m, g) || 1), alle: true });
    }
    function gruppeName(g) {
      var s = g.stand || {}, n = Math.min(g.fotos.length, MAX);
      var v = S.VORLAGEN.indexOf(s.vorlage) >= 0 && !(n && V.need(s.vorlage, n) === 0) ? s.vorlage : V.vorlageFuer(n);
      return S.NAMEN[v] || v;
    }
    // fertige Bilder der Gruppen (JPEG), einmal gezeichnet und gemerkt, solange sich Gruppe, Texte und Stil nicht ändern.
    // Zeichnen in voller Größe dauert je Bild etwa eine Sekunde: deshalb schon beim Öffnen von „Senden“ im Hintergrund (Handy-Test 0.1.117)
    var bildSpeicher = {}, vorzeichnen = Promise.resolve();
    function bildVon(g) {
      var a = angabenVon(g), sig = JSON.stringify([g.fotos, g.stand || null, a.titel, a.text, a.fusszeile, localStorage.getItem("imagicruise.status")]);   // blob: Liste der Bilder (eins je Bild der Gruppe)
      var b = bildSpeicher[g.id];
      if (!b || b.sig !== sig) b = bildSpeicher[g.id] = { sig: sig, blob: S.bilder(a, g.stand).catch(function (e) { delete bildSpeicher[g.id]; throw e; }) };
      return b.blob;
    }
    function bilderVorzeichnen(liste) {   // nacheinander, damit die Seite bedienbar bleibt
      liste.forEach(function (g) { vorzeichnen = vorzeichnen.then(function () { return zu ? null : bildVon(g).catch(function () { /* beim Senden noch einmal */ }); }); });
    }
    function bildchen(g, c) { S.zeichnen(angabenVon(g), g.stand, c).catch(function () { /* ohne Bildchen */ }); }
    function melden(t, art, ms) { if (o.melden) o.melden(t, art || "", ms); }
    function anzeigeEnde() { if (wurzel.ImagicosmosDesign) wurzel.ImagicosmosDesign.arbeitEnde(); }
    function alles() { teile.forEach(function (t) { t.zeichnen(); }); }
    function leeren() {
      var mitte = ansicht === "auswahl" && d.querySelector("#sg-mitte"); if (mitte) auswahlRolle = mitte.scrollTop;
      teile.forEach(function (t) { t.entfernen(); }); teile = []; d.innerHTML = "";
    }

    // ---- Ansicht „Fotoauswahl“ (wie die Fotos in Imagiclique) ----
    function auswahlZeigen() {
      if (zu) return;
      leeren(); ansicht = "auswahl";
      d.innerHTML = '<div class="sg-seite" id="sg-auswahl">' +
        '<header class="st-kopf" id="st-kopf"><button type="button" class="st-ibtn" id="sg-zu" aria-label="Schließen" title="Schließen">' + ic(ZURUECK) + "</button>" +
        '<h2 id="status-titel" tabindex="-1">Als Status teilen</h2></header>' +
        '<div id="sg-ablauf"></div><div class="sg-mitte" id="sg-mitte"><div id="sg-fotos"></div>' +
        '<p class="klein-text leise sg-tipp">Tippe die Fotos an, die du zusammen gestalten willst – zum Beispiel vier für eine Collage. Jede Gruppe wird ein eigenes Statusbild.</p></div>' +
        '<div id="sg-fuss"></div></div>';
      var $ = function (s) { return d.querySelector(s); };
      teile.push(F.ablauf($("#sg-ablauf"), { texte: TEXTE, stand: function () { return m; }, name: gruppeName, bild: bildchen, tipp: gruppeMenue,
        verschoben: function (von, nach) { melden(F.TEXTE.verschoben(nach + 1), "", 2500); merken(); alles(); } }));
      teile.push(F.auswahl($("#sg-fotos"), { texte: TEXTE, stand: function () { return m; }, bild: function (k) { return o.bild(fotoVon[k].datei); },
        aenderung: function () { merken(); alles(); },
        belegt: function (g, nr) { melden(F.TEXTE.belegt(nr, gruppeName(g))); } }));
      teile.push(F.fuss($("#sg-fuss"), { stand: function () { return m; }, senden: function () { sendenZeigen(null); }, bilden: bilden }));
      $("#sg-zu").onclick = function () { d.close("nein"); };
      S.rollenHalten($("#sg-mitte"), $("#sg-mitte")); $("#sg-mitte").scrollTop = auswahlRolle;
      d.statusZustand = function () { return { ansicht: "auswahl", stand: kopie(m) }; };
      if (o.rundgang) setTimeout(function () { o.rundgang("statustag"); }, 0);
    }
    // Texte einer neuen Gruppe (Mario, 28.11.2026, nach dem Handy-Test): die erste nimmt den Tag; jede weitere das Ereignis ihres
    // ersten Fotos, wenn es einen Titel oder Text hat, sonst Titel, Text und Fußzeile der 1. Gruppe (auch dort selbst geänderte)
    function textQuelle(erstes) {
      if (!m.gruppen.length) return { quelle: "tag" };
      var id = erstes && erstes.ereignis, ev = id && o.ereignisse && o.ereignisse[id];
      if (ev && (ev.titel || ev.text)) return { quelle: id };
      var g1 = m.gruppen[0], extra = { quelle: g1.quelle || "tag" }, st = {};
      ["titel", "text", "fusszeile"].forEach(function (k) { if (g1.stand && typeof g1.stand[k] === "string") st[k] = g1.stand[k]; });
      if (Object.keys(st).length) extra.stand = st;
      return extra;
    }
    function bilden() {
      if (!m.auswahl.length) return;
      var zuViele = m.auswahl.length > MAX;
      var g = F.bilden(m, textQuelle(fotoVon[m.auswahl[0]]), { max: MAX });
      if (zuViele) melden("Eine Vorlage zeigt höchstens " + MAX + " Fotos. Die übrigen bleiben ausgewählt – daraus wird die nächste Gruppe.", "", 6000);
      merken(); gestalten(g);
    }

    // ---- Gestalten einer Gruppe (status.js im selben Fenster) ----
    function gestalten(g) {
      if (zu) return;
      leeren(); ansicht = "gestalten";
      var nr = F.nummer(m, g);
      S.oeffnen(Object.assign(angabenVon(g), {
        eingebettet: true, gruppe: { name: "Gruppe " + nr },
        gemerkt: g.stand || null,
        merken: function (s) { if (s) g.stand = s; else delete g.stand; merken(); },
        rundgang: o.rundgang ? function () { o.rundgang("status"); } : null
      })).then(function (erg) {
        if (zu || erg === "zu") { if (erg === "senden") anzeigeEnde(); return; }
        if (erg === "fertig") {
          if (g.status !== "gesendet") F.status(m, g.id, "fertig");
          var nx = F.naechsteOffene(m, g.id); merken();
          if (nx) { melden("Gruppe " + nr + " ist fertig – weiter mit Gruppe " + F.nummer(m, nx) + ".", "gut", 4000); gestalten(nx); return; }
          melden("Gruppe " + nr + " ist fertig – ihre Fotos sind jetzt ausgegraut.", "gut");
          auswahlZeigen(); return;
        }
        if (erg === "senden") { if (g.status !== "gesendet") F.status(m, g.id, "fertig"); merken(); sendenModus = "eine"; sendenZeigen(g.id); S.nachDemZeichnen(anzeigeEnde); return; }
        if (erg === "gesendet") { F.status(m, g.id, "gesendet"); merken(); auswahlZeigen(); return; }
        if (erg === "ja") { d.close("ja"); return; }
        auswahlZeigen();
      });
    }

    // ---- Menü einer Gruppe (Ablaufleiste antippen) ----
    function gruppeMenue(g) {
      var nr = F.nummer(m, g), n = m.gruppen.length, frei = m.auswahl.length, platz = MAX - g.fotos.length;
      var reihen = [[{ id: "oeffnen", text: "Bearbeiten" }, { id: "teilen", text: g.status === "gesendet" ? "Nochmal teilen" : "Teilen", haupt: true }]];
      if (frei && platz > 0) reihen.push([{ id: "dazu", text: frei === 1 ? "Das ausgewählte Foto hinzufügen" : "Die " + Math.min(frei, platz) + " ausgewählten Fotos hinzufügen" }]);
      reihen.push([{ id: "frueher", text: "◀ Früher", aus: nr === 1 }, { id: "spaeter", text: "Später ▶", aus: nr === n }]);
      reihen.push([{ id: "aufloesen", text: "Gruppe auflösen (Fotos werden frei)", gefahr: true }]);
      F.menue({ titel: "Gruppe " + nr + ": " + gruppeName(g), zeile: TEXTE.fotos(g.fotos.length) + " · " + TEXTE.status[g.status], reihen: reihen, in: d }).then(function (id) {
        var k = m.gruppen.indexOf(g);
        if (id === "oeffnen") { gestalten(g); return; }
        if (id === "teilen") { sendenModus = "eine"; sendenZeigen(g.id); return; }
        if (id === "dazu") { F.hinzufuegen(m, g.id, { max: MAX }); merken(); gestalten(g); return; }
        if (id === "frueher" || id === "spaeter") { F.verschieben(m, k, id === "frueher" ? k - 1 : k + 1); merken(); alles(); return; }
        if (id === "aufloesen") { F.aufloesen(m, g.id); merken(); alles(); melden("Gruppe aufgelöst – ihre Fotos sind wieder frei.", "gut"); }
      });
    }

    // ---- Ansicht „Senden“: eine Gruppe oder alle fertigen ----
    function sendenZeigen(id) {
      if (zu) return;
      leeren(); ansicht = "senden";
      var fertige = F.fertige(m);
      sendenAktuell = id || (fertige[0] || m.gruppen[0] || {}).id || null;
      if (!id && m.gruppen.filter(function (g) { return g.status !== "offen"; }).length > 1) sendenModus = "alle";
      var freiN = F.frei(m).length, app = !!o.direktAlle;
      d.innerHTML = '<div class="sg-seite" id="sg-senden">' +
        '<header class="st-kopf" id="st-kopf"><button type="button" class="st-ibtn" id="sg-zurueck" aria-label="Zurück zur Fotoauswahl" title="Zurück">' + ic(ZURUECK) + "</button>" +
        '<h2 id="status-titel" tabindex="-1">Senden</h2></header>' +
        '<div class="sg-mitte" id="sg-mitte">' +
        '<div class="gs-teil"><p class="gs-titel">Was senden?</p><div class="gs-umschalter" id="sg-modus" role="group" aria-label="Was senden?">' +
        '<button type="button" class="gs-knopf" data-m="eine">Ausgewählte Gruppe</button><button type="button" class="gs-knopf" data-m="alle">Alle fertigen</button></div>' +
        '<p class="gs-hinweis" id="sg-modus-hinweis"></p></div>' +
        (freiN ? '<p class="sg-warn" id="sg-frei">' + (freiN === 1 ? "1 Foto ist" : freiN + " Fotos sind") + " noch in keiner Gruppe. Du kannst " + (freiN === 1 ? "es" : "sie") +
          " übrig lassen oder über ‹ weiter bearbeiten.</p>" : "") +
        '<div id="sg-liste"></div></div>' +
        '<div class="fg-fuss sg-fuss"><button type="button" class="fg-knopf" id="sg-speichern">Speichern</button>' +
        '<button type="button" class="fg-knopf fg-haupt" id="sg-teilen">' + (app ? "WhatsApp-Status" : "Teilen") + "</button></div>" +
        (app ? '<p class="klein-text leise sg-tipp sg-unten"><button type="button" class="ds-knopf ds-zweit ds-klein" id="sg-menue">Teilen-Menü …</button> für Instagram und andere Apps</p>' : "") +
        "</div>";
      var $ = function (s) { return d.querySelector(s); };
      var liste = F.sendenListe($("#sg-liste"), { texte: TEXTE, stand: function () { return m; }, modus: function () { return sendenModus; }, aktuell: function () { return sendenAktuell; },
        name: gruppeName, bild: bildchen, art: function (g) { var z = S.bilderZahl(angabenVon(g), g.stand); return z === 1 ? "1 Bild" : z + " Bilder"; },
        tipp: function (g) { sendenAktuell = g.id; if (sendenModus === "alle" && g.status === "offen") sendenModus = "eine"; modusZeigen(); },
        verschoben: function () { merken(); liste.zeichnen(); } });
      teile.push(liste);
      // „Alle fertigen“: auch schon gesendete gehen noch einmal mit (Mario, Handy-Test 0.1.116), nur Gruppen in Arbeit nicht
      function welche() { return sendenModus === "alle" ? m.gruppen.filter(function (g) { return g.status !== "offen"; }) : m.gruppen.filter(function (g) { return g.id === sendenAktuell; }); }
      function modusZeigen() {
        Array.prototype.forEach.call(d.querySelectorAll("#sg-modus button"), function (b) { var an = b.dataset.m === sendenModus; b.classList.toggle("gs-an", an); b.setAttribute("aria-pressed", an); });
        var w = welche();
        $("#sg-modus-hinweis").textContent = sendenModus === "alle" ? (w.length ? w.length + (w.length === 1 ? " fertige Gruppe geht" : " fertige Gruppen gehen") + " zusammen raus, jede als eigenes Bild" + (w.some(function (g) { return g.status === "gesendet"; }) ? (o.direktAlle ? " – auch die, bei denen Teilen schon geöffnet war." : " – auch schon geteilte.") : ".") : "Noch keine Gruppe ist fertig (✓ beim Gestalten).")
          : "Die hell markierte Gruppe geht raus. Eine andere antippen wählt sie.";
        $("#sg-teilen").disabled = $("#sg-speichern").disabled = !w.length;
        if ($("#sg-menue")) $("#sg-menue").disabled = !w.length;
        liste.zeichnen();
      }
      $("#sg-modus").onclick = function (e) { var b = e.target.closest("button"); if (!b) return; sendenModus = b.dataset.m; modusZeigen(); };
      $("#sg-zurueck").onclick = auswahlZeigen;
      S.rollenHalten($("#sg-mitte"), $("#sg-mitte"));
      function los(art) {
        var w = welche(); if (!w.length) return;
        var fn = art === "speichern" ? o.speichernAlle : art === "direkt" ? o.direktAlle : o.teilenAlle, D = wurzel.ImagicosmosDesign, fertig = 0;
        // sofort sichtbar, dass etwas passiert; die Bilder sind meist schon vorgezeichnet
        if (D) D.arbeit(w.length === 1 ? "Das Statusbild wird vorbereitet …" : "Die Statusbilder werden vorbereitet …", 0, w.length);
        Promise.all(w.map(function (g) { return bildVon(g).then(function (b) { fertig++; if (D && fertig < w.length) D.arbeit("Die Statusbilder werden vorbereitet …", fertig, w.length); return b; }); }))
          .then(function (listen) {
            // jede Gruppe kann mehrere Bilder ergeben („Fotos je Bild“, Karte #182): alle gehen zusammen raus, Namen mit Nummer
            var blobs = [], namen = [];
            listen.forEach(function (bl, i) { bl.forEach(function (b, k) { blobs.push(b); namen.push(S.dateiname(angabenVon(w[i]), bl.length > 1 ? k + 1 : 0)); }); });
            return fn(blobs, namen);
          })
          .then(function (r) { if (D) D.arbeitEnde(); return r; }, function (e) { if (D) D.arbeitEnde(); throw e; }).then(function (r) {
          if (r === "abgebrochen") return;
          S.geteilt();
          if (art !== "speichern") w.forEach(function (g) { F.status(m, g.id, "gesendet"); });
          merken(); modusZeigen();
        }).catch(function (e) { melden((e && e.message) || "Senden hat nicht geklappt.", "fehler"); });
      }
      $("#sg-teilen").onclick = function () { los(app ? "direkt" : "teilen"); };
      $("#sg-speichern").onclick = function () { los("speichern"); };
      if ($("#sg-menue")) $("#sg-menue").onclick = function () { los("teilen"); };
      d.statusZustand = function () { return { ansicht: "senden", stand: kopie(m), modus: sendenModus, aktuell: sendenAktuell, welche: welche().map(function (g) { return g.id; }) }; };
      modusZeigen();
      bilderVorzeichnen(m.gruppen.filter(function (g) { return g.status !== "offen" || g.id === sendenAktuell; }));
    }

    return new Promise(function (ok) {
      d.classList.add("st-fenster");
      d.returnValue = "nein";
      // Das Ereignis „close“ kommt erst einen Augenblick nach close(). Wird das Fenster gleich wieder geöffnet, gehört es schon einer
      // neuen Sitzung: dann nur merken und fertig melden, die neue Ansicht nicht anfassen.
      var sitzung = {}; d.statusSitzung = sitzung; d.onclose = null;
      function beimSchliessen() {
        if (d.open && d.statusSitzung === sitzung) return;   // verspätete Meldung einer früheren Sitzung
        d.removeEventListener("close", beimSchliessen);
        zu = true;
        var meine = d.statusSitzung === sitzung;
        if (meine && d.statusEnde) d.statusEnde("zu");   // gerade beim Gestalten: dessen Stand zuerst merken
        merken();
        if (meine) { leeren(); d.statusZustand = null; d.zurueck = null; d.oncancel = null; d.classList.remove("st-fenster"); }
        ok(d.returnValue);
      }
      d.addEventListener("close", beimSchliessen);
      // Zurück-Taste des Handys und Esc: erst das Blatt, dann vom Gestalten bzw. Senden zur Fotoauswahl, erst dort schließen
      d.zurueck = function () {
        var blatt = d.querySelector(".fg-blatt"); if (blatt && blatt.schliessen) { blatt.schliessen(); return true; }
        if (ansicht === "gestalten" && d.statusEnde) { d.statusEnde("zurueck"); return true; }
        if (ansicht === "senden") { auswahlZeigen(); return true; }
        return false;
      };
      d.oncancel = function (e) { if (d.zurueck && d.zurueck()) e.preventDefault(); };
      if (VL && !d.dataset.verlaufTasten) { d.dataset.verlaufTasten = "1"; VL.tasten(d, function () { return d.statusVerlauf || null; }); }
      d.showModal();
      auswahlZeigen();
    });
  }

  wurzel.ImagicruiseStatusGruppen = { oeffnen: oeffnen, MAX: MAX };
})(typeof globalThis !== "undefined" ? globalThis : this);
