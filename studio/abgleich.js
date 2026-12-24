// Imagicruise – Abgleich zwischen zwei Ständen derselben Reise (PC und Handy), Browser und Node.
//
// Regel: Es gewinnt jeweils der neuere Stand – aber getrennt für die Angaben zur Reise, für jeden Tag und für
// jedes Ereignis. Wer am Handy Tag 3 schreibt und am PC Tag 1 verbessert, verliert also nichts.
// Gelöschte Ereignisse stehen mit Zeitpunkt in "geloescht", damit sie beim Abgleich nicht wiederkommen.
(function (wurzel) {
  "use strict";
  var M = wurzel.ImagicruiseModell || (typeof require !== "undefined" ? require("./modell.js") : null);

  function neuer(a, b) { return String(a || "") > String(b || ""); }   // ISO-Zeitstempel lassen sich als Text vergleichen
  function kopie(x) { return JSON.parse(JSON.stringify(x)); }

  // ----- Verschobene Fotos (Karte #155) -----
  // Ein Foto wechselt das Ereignis (`um` = Zeitpunkt). Weil je Ereignis nur der neuere Stand gilt, kann es danach in keinem mehr liegen
  // (das andere Gerät hat das Ziel später geändert oder gelöscht) oder in beiden (es hat das alte Ereignis später geändert).
  // - Verloren ist es nur, wenn beide Seiten es noch hatten: Hat eine Seite es entfernt, bleibt es weg.
  // - Doppelt ist es nur, wenn jede Seite es genau einmal hatte. Absichtlich doppelte Fotos bleiben, wie sie sind.
  // - Die Zeitstempel der Ereignisse bleiben unberührt, sonst gewönne ein älterer Titel oder Text. Kommen Bildtext und Bearbeitung aus
  //   einem neueren Ereignis, merkt sich das Foto dessen Zeitpunkt (`stand`). Wird ein verschobenes Foto aus einem Ereignis genommen,
  //   steht das in `geloescht` ("foto:<Ereignis>:<Name>" = Zeitpunkt), damit ein älterer Stand es dort nicht wieder hineinbringt.
  function fotoName(f) { return f.quelle || f.original || f.datei; }
  function fotoOrte(tage) {   // Name → [{ e, f, datum }]
    var orte = Object.create(null);
    tage.forEach(function (t) { (t.ereignisse || []).forEach(function (e) { (e.fotos || []).forEach(function (f) { var n = fotoName(f); (orte[n] = orte[n] || []).push({ e: e, f: f, datum: t.datum }); }); }); });
    return orte;
  }
  function fotoStand(x) { return neuer(x.f.stand, x.e.geaendert) ? x.f.stand : x.e.geaendert; }
  function folge(a, b) { return neuer(a, b) ? -1 : neuer(b, a) ? 1 : 0; }   // Neueres zuerst
  function verschobeneFotos(hier, dort, tage, weg) {
    var liste = Object.keys(tage).sort().map(function (d) { return tage[d]; }), da = {};
    var h = fotoOrte(hier.tage || []), d = fotoOrte(dort.tage || []);
    var marke = function (e, name) { return "foto:" + e.id + ":" + name; };
    liste.forEach(function (t) {
      t.ereignisse.forEach(function (e) {
        da[e.id] = e;
        // von dort schon später weiter verschoben; ein neu geholtes Foto (ohne `um`) bleibt
        e.fotos = (e.fotos || []).filter(function (f) { var w = weg[marke(e, fotoName(f))]; return !(w && f.um && neuer(w, f.um)); });
      });
    });
    var jetzt = fotoOrte(liste);
    Object.keys(h).sort().forEach(function (name) {
      if (!d[name]) return;
      var alle = h[name].concat(d[name]).sort(function (x, y) { return folge(x.f.um, y.f.um) || (x.e.id < y.e.id ? -1 : x.e.id > y.e.id ? 1 : 0); });
      var um = alle[0].f.um, ist = jetzt[name] || [], einzeln = h[name].length === 1 && d[name].length === 1;
      if (!um || (ist.length && !einzeln)) return;   // nie verschoben, oder absichtlich doppelt und noch da
      // Es gehört dorthin, wohin es zuletzt verschoben wurde; gibt es das Ereignis nicht mehr, dorthin, wo es vorher lag
      var ort = alle.filter(function (x) { return da[x.e.id]; })[0], ziel = ort && da[ort.e.id];
      if (!ziel) {   // beide Ereignisse sind gelöscht: eigenes Ereignis mit fester Kennung, damit beide Geräte dasselbe anlegen
        var id = "e-" + name.slice(0, 12);
        if (weg[id] || ist.length) return;
        ziel = da[id] = M.neuesEreignis("sonstiges"); ziel.id = id; ziel.geaendert = um;
        if (!tage[alle[0].datum]) tage[alle[0].datum] = M.neuerTag(alle[0].datum);
        tage[alle[0].datum].ereignisse.push(ziel);
      }
      var bleibt = ist.filter(function (y) { return y.e === ziel; })[0];
      if (!bleibt) {
        bleibt = { e: ziel, f: {} }; ziel.fotos.push(bleibt.f);
        if (ziel.geplant) ziel.geplant = false;   // mit Foto ist es erlebt
      }
      ist.forEach(function (y) {
        if (y === bleibt) return;
        y.e.fotos.splice(y.e.fotos.indexOf(y.f), 1);
        if (y.f.um) weg[marke(y.e, name)] = um;
      });
      // Bildtext und Bearbeitung vom neueren Stand
      var frisch = alle.slice().sort(function (x, y) { return folge(fotoStand(x), fotoStand(y)) || folge(JSON.stringify(x.f), JSON.stringify(y.f)); })[0];
      var foto = Object.assign(kopie(frisch.f), { um: um }), stand = fotoStand(frisch);
      if (neuer(stand, bleibt.e.geaendert)) foto.stand = stand; else delete foto.stand;
      bleibt.e.fotos[bleibt.e.fotos.indexOf(bleibt.f)] = foto;
    });
  }

  // Ergebnis: { reise, bericht: { neu, geaendert, entfernt, tage, stamm } } – gezählt aus Sicht von "hier".
  function zusammenfuehren(hier, dort) {
    if (hier.id !== dort.id) throw new Error("Das sind zwei verschiedene Reisen.");
    var a = kopie(hier), b = kopie(dort), bericht = { neu: 0, geaendert: 0, entfernt: 0, tage: 0, stamm: false };

    // 0) Einwilligungen für Fotos mit Personen (Karten #167 und #171): je Foto gilt, was zuletzt bestätigt oder zurückgenommen wurde.
    // Bei gleichem Zeitpunkt gilt zurückgenommen. Ohne Zeitpunkt auf beiden Seiten (ältere Fassungen) gilt wie bisher, was auf einer Seite
    // bestätigt ist (das Datum der eigenen Seite bleibt).
    var ea = a.einwilligungen || {}, eb = b.einwilligungen || {}, sa = a.einwilligungen_stand || {}, sb = b.einwilligungen_stand || {}, ew = {}, es = {}, ewNeu = 0;
    Object.keys(Object.assign({}, eb, ea, sb, sa)).forEach(function (d) {
      var gilt = !sa[d] && !sb[d] ? ea[d] || eb[d] : sa[d] === sb[d] ? ea[d] && eb[d] : neuer(sb[d], sa[d]) ? eb[d] : ea[d];
      if (gilt) ew[d] = gilt;
      if (sa[d] || sb[d]) es[d] = neuer(sb[d], sa[d]) ? sb[d] : sa[d];
    });
    // Einzeln gewählte Gesichter (Karte #178) ebenso; bei gleichem Zeitpunkt bleibt die Wahl (der sichere Weg)
    var ga = a.gesichtswahl || {}, gb = b.gesichtswahl || {}, ta = a.gesichtswahl_stand || {}, tb = b.gesichtswahl_stand || {}, gw = {}, gs = {}, gwNeu = 0;
    Object.keys(Object.assign({}, gb, ga, tb, ta)).forEach(function (d) {
      var gilt = ta[d] === tb[d] ? ga[d] || gb[d] : neuer(tb[d], ta[d]) ? gb[d] : ga[d];
      if (gilt) gw[d] = gilt;
      if (ta[d] || tb[d]) gs[d] = neuer(tb[d], ta[d]) ? tb[d] : ta[d];
    });
    // Ein Gerät hat Gesichter gewählt, das andere „Alle sind einverstanden“ gesagt: das Neuere gilt, im Zweifel die Wahl. Nie beides
    Object.keys(gw).forEach(function (d) {
      if (!ew[d]) return;
      if (es[d] && neuer(es[d], gs[d])) { delete gw[d]; gs[d] = es[d]; } else { delete ew[d]; if (gs[d]) es[d] = gs[d]; }
    });
    Object.keys(Object.assign({}, ea, ew)).forEach(function (d) { if (!!ew[d] !== !!ea[d]) ewNeu++; });
    Object.keys(Object.assign({}, ga, gw)).forEach(function (d) { if (JSON.stringify(gw[d]) !== JSON.stringify(ga[d])) gwNeu++; });
    if (Object.keys(ew).length) a.einwilligungen = ew; else delete a.einwilligungen;
    if (Object.keys(es).length) a.einwilligungen_stand = es; else delete a.einwilligungen_stand;
    if (ewNeu) bericht.einwilligungen = ewNeu;
    if (Object.keys(gw).length) a.gesichtswahl = gw; else delete a.gesichtswahl;
    if (Object.keys(gs).length) a.gesichtswahl_stand = gs; else delete a.gesichtswahl_stand;
    if (gwNeu) bericht.gesichter = gwNeu;

    // 1) Angaben zur Reise
    if (neuer(b.stamm_geaendert, a.stamm_geaendert)) {
      M.STAMM.forEach(function (k) { a[k] = b[k]; });
      if (b.fotobuch) a.fotobuch = b.fotobuch; else delete a.fotobuch;   // Einstellung des Fotobuchs (Karte #144) gehört zu den Angaben der Reise
      if (b.kartenorte) a.kartenorte = b.kartenorte; else delete a.kartenorte;   // Orte auf der Karte (Karte #198), ebenso
      a.stamm_geaendert = b.stamm_geaendert; bericht.stamm = true;
    }

    // 2) Gelöschtes: jeweils der spätere Zeitpunkt
    var weg = {};
    [a.geloescht || {}, b.geloescht || {}].forEach(function (g) {
      Object.keys(g).forEach(function (id) { if (neuer(g[id], weg[id])) weg[id] = g[id]; });
    });

    // 3) Alle Ereignisse beider Seiten einsammeln: je Kennung der neuere Stand, mit dem Tag, an dem er liegt
    var stand = {};
    var sammeln = function (reise, seite) {
      (reise.tage || []).forEach(function (t) {
        (t.ereignisse || []).forEach(function (e, i) {
          var s = stand[e.id];
          if (!s || neuer(e.geaendert, s.e.geaendert)) stand[e.id] = { e: e, datum: t.datum, seite: seite, platz: i, alt: s ? s.seite : null };
          else if (s) s.alt = s.alt || seite;
        });
      });
    };
    var hierIds = {};
    (a.tage || []).forEach(function (t) { (t.ereignisse || []).forEach(function (e) { hierIds[e.id] = e.geaendert; }); });
    sammeln(a, "hier"); sammeln(b, "dort");

    // 4) Tage: Angaben des Tages vom neueren Stand
    var tage = {};
    (a.tage || []).forEach(function (t) { tage[t.datum] = t; });
    (b.tage || []).forEach(function (t) {
      var m = tage[t.datum];
      if (!m) { tage[t.datum] = t; if (M.tagHatInhalt(t)) bericht.tage++; return; }
      if (neuer(t.geaendert, m.geaendert)) {
        ["titel", "art", "ort", "text", "anreise", "status", "geplant", "kosten", "fotouhr", "geaendert"].forEach(function (k) { if (k in t) m[k] = t[k]; else delete m[k]; });
        bericht.tage++;
      }
    });
    Object.keys(tage).forEach(function (d) { tage[d].ereignisse = []; });

    // 5) Ereignisse auf ihre Tage verteilen
    Object.keys(stand).sort(function (x, y) { return stand[x].platz - stand[y].platz; }).forEach(function (id) {
      var s = stand[id];
      if (weg[id] && !neuer(s.e.geaendert, weg[id])) { if (id in hierIds) bericht.entfernt++; return; }
      if (weg[id]) delete weg[id];   // nach dem Löschen noch einmal bearbeitet: Das Ereignis bleibt
      if (!tage[s.datum]) tage[s.datum] = M.neuerTag(s.datum);
      tage[s.datum].ereignisse.push(s.e);
      if (!(id in hierIds)) bericht.neu++;
      else if (s.seite === "dort" && s.e.geaendert !== hierIds[id]) bericht.geaendert++;
    });

    verschobeneFotos(hier, dort, tage, weg);
    a.tage = Object.keys(tage).sort().map(function (d) { return tage[d]; });
    a.geloescht = weg;
    a.geaendert = neuer(b.geaendert, a.geaendert) ? b.geaendert : a.geaendert;
    M.tageAnpassen(a);
    return { reise: a, bericht: bericht };
  }

  function berichtText(b) {
    var teile = [];
    if (b.neu) teile.push(b.neu + (b.neu === 1 ? " neues Ereignis" : " neue Ereignisse"));
    if (b.geaendert) teile.push(b.geaendert + (b.geaendert === 1 ? " geändertes Ereignis" : " geänderte Ereignisse"));
    if (b.entfernt) teile.push(b.entfernt + (b.entfernt === 1 ? " gelöschtes Ereignis" : " gelöschte Ereignisse"));
    if (b.tage) teile.push(b.tage + (b.tage === 1 ? " geänderter Tag" : " geänderte Tage"));
    if (b.gesichter) teile.push("gewählte Gesichter auf " + (b.gesichter === 1 ? "1 Foto" : b.gesichter + " Fotos"));
    if (b.einwilligungen) teile.push(b.einwilligungen === 1 ? "Einwilligung für 1 Foto" : "Einwilligungen für " + b.einwilligungen + " Fotos");
    if (b.stamm) teile.push("neue Angaben zur Reise");
    return teile.length ? "Übernommen: " + teile.join(", ") + "." : "Alles ist schon auf dem neuesten Stand.";
  }

  var api = { zusammenfuehren: zusammenfuehren, berichtText: berichtText };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  wurzel.ImagicruiseAbgleich = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
