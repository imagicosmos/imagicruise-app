// Imagicruise – Datenmodell einer Reise (Browser und Node). Beschreibung: docs/DATENFORMAT.md
//
// Eine Reise hat Tage (je Kalendertag einer), ein Tag hat Ereignisse. Alles, was sich ändert, bekommt einen
// Zeitstempel "geaendert" – daran erkennt der Abgleich zwischen PC und Handy, welcher Stand neuer ist.
(function (wurzel) {
  "use strict";

  var FORMAT = "imagicruise-reise", VERSION = 1;
  // waehrung: seit 27.11.2026 (Ausgaben je Tag); passwort: seit 08.12.2026 (Karte #136 Etappe 2), Passwort des Reiseberichts, nie im Bericht selbst
  var STAMM = ["titel", "untertitel", "art", "von", "bis", "reisende", "einleitung", "schluss", "titelbild", "waehrung", "passwort"];
  // Hat die Reise ein Passwort für den Reisebericht? Leerzeichen zählen nicht (wie im Baustein krypto)
  function passwortGesetzt(reise) { return !!(reise && typeof reise.passwort === "string" && reise.passwort.replace(/\s+/g, "")); }
  var WOCHENTAGE = ["Sonntag", "Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag"];
  var MONATE = ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"];
  var MAX_TAGE = 400;

  function jetzt() { return new Date().toISOString(); }

  function neueId(vorsatz) {
    var z = "abcdefghijklmnopqrstuvwxyz0123456789", s = "", b = new Uint8Array(10), i;
    if (wurzel.crypto && wurzel.crypto.getRandomValues) wurzel.crypto.getRandomValues(b);
    else for (i = 0; i < b.length; i++) b[i] = Math.floor(Math.random() * 256);
    for (i = 0; i < b.length; i++) s += z[b[i] % z.length];
    return (vorsatz || "x") + "-" + s;
  }

  // ---- Datum (immer "JJJJ-MM-TT", ohne Zeitzone gerechnet) ----
  function istDatum(s) {
    if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
    var d = new Date(s + "T00:00:00Z");
    return !isNaN(d) && d.toISOString().slice(0, 10) === s;
  }
  function datumPlus(s, tage) {
    var d = new Date(s + "T00:00:00Z");
    d.setUTCDate(d.getUTCDate() + tage);
    return d.toISOString().slice(0, 10);
  }
  function tageZwischen(von, bis) { return Math.round((new Date(bis + "T00:00:00Z") - new Date(von + "T00:00:00Z")) / 86400000); }
  function datumsliste(von, bis) {
    var liste = [];
    if (!istDatum(von) || !istDatum(bis) || bis < von) return liste;
    for (var d = von; d <= bis && liste.length < MAX_TAGE; d = datumPlus(d, 1)) liste.push(d);
    return liste;
  }
  function wochentag(s) { return WOCHENTAGE[new Date(s + "T00:00:00Z").getUTCDay()]; }
  // "10. Mai 2026", kurz: "10.05."
  function datumText(s, kurz) {
    if (!istDatum(s)) return "";
    var t = +s.slice(8, 10), m = +s.slice(5, 7), j = s.slice(0, 4);
    return kurz ? ("0" + t).slice(-2) + "." + ("0" + m).slice(-2) + "." : t + ". " + MONATE[m - 1] + " " + j;
  }
  // "10. – 17. Mai 2026", "28. April – 3. Mai 2026", "30. Dezember 2026 – 2. Januar 2027"
  function zeitraumText(von, bis) {
    if (!istDatum(von)) return "";
    if (!istDatum(bis) || bis === von) return datumText(von);
    var vt = +von.slice(8, 10), vm = +von.slice(5, 7), vj = von.slice(0, 4), bj = bis.slice(0, 4), bm = +bis.slice(5, 7);
    if (vj !== bj) return datumText(von) + " – " + datumText(bis);
    if (vm !== bm) return vt + ". " + MONATE[vm - 1] + " – " + datumText(bis);
    return vt + ". – " + datumText(bis);
  }

  function istZeit(s) { return typeof s === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(s); }

  // ---- Ort ----
  function ortLeer() { return { name: "", lat: null, lon: null }; }
  function hatKoordinaten(ort) {
    return !!ort && typeof ort.lat === "number" && typeof ort.lon === "number" && isFinite(ort.lat) && isFinite(ort.lon) &&
      Math.abs(ort.lat) <= 90 && Math.abs(ort.lon) <= 180;
  }
  // Aufnahmeort eines Fotos (Karte #195): { lat, lon } auf 5 Nachkommastellen (gut 1 m) oder null. 0/0 liefern Kameras ohne Empfang.
  function fotoPos(p) {
    if (!p || typeof p !== "object") return null;
    var lat = +p.lat, lon = +p.lon;
    if (p.lat == null || p.lon == null || !hatKoordinaten({ lat: lat, lon: lon }) || (lat === 0 && lon === 0)) return null;
    return { lat: Math.round(lat * 1e5) / 1e5, lon: Math.round(lon * 1e5) / 1e5 };
  }
  // Stopps eines Ereignisses aus den Aufnahmeorten der Fotos (Karte #195): Fotos in Aufnahmefolge; ein Foto weiter als `radius`
  // Meter von der Mitte des laufenden Stopps beginnt einen neuen. Kommt man an einen Stopp zurück (Mitten näher als `radius`),
  // werden beide einer. Ergebnis in Folge des ersten Fotos: [{ lat, lon, von, bis ("hh:mm" oder ""), fotos: [Foto] }]
  function stopps(fotos, o) {
    o = o || {};
    var radius = o.radius || 250, hoechstens = o.hoechstens || 12;
    var mit = (fotos || []).map(function (f, i) { return { f: f, i: i, pos: fotoPos(f && f.pos) }; }).filter(function (x) { return x.pos; });
    mit.sort(function (a, b) {
      var za = istAufnahmezeit(a.f.zeit) ? a.f.zeit : "", zb = istAufnahmezeit(b.f.zeit) ? b.f.zeit : "";
      return za && zb && za !== zb ? (za < zb ? -1 : 1) : a.i - b.i;
    });
    var liste = [], mitte = function (s) { return { lat: s.sl / s.n, lon: s.so / s.n }; };
    var dazu = function (s, x) { s.sl += x.pos.lat; s.so += x.pos.lon; s.n++; s.teile.push(x); };
    mit.forEach(function (x) {
      var s = liste[liste.length - 1];
      if (!s || meterZwischen(mitte(s), x.pos) > radius) { s = { sl: 0, so: 0, n: 0, teile: [] }; liste.push(s); }
      dazu(s, x);
    });
    for (var a = 0; a < liste.length; a++) {
      for (var b = a + 1; b < liste.length; b++) {
        if (meterZwischen(mitte(liste[a]), mitte(liste[b])) <= radius) { liste[b].teile.forEach(function (x) { dazu(liste[a], x); }); liste.splice(b, 1); b--; }
      }
    }
    return liste.slice(0, hoechstens).map(function (s) {
      var m = mitte(s), zeiten = s.teile.map(function (x) { return istAufnahmezeit(x.f.zeit) ? x.f.zeit.slice(11, 16) : ""; }).filter(Boolean).sort();
      return { lat: Math.round(m.lat * 1e5) / 1e5, lon: Math.round(m.lon * 1e5) / 1e5, von: zeiten[0] || "", bis: zeiten.length > 1 && zeiten[zeiten.length - 1] !== zeiten[0] ? zeiten[zeiten.length - 1] : "",
        fotos: s.teile.sort(function (p, q) { return p.i - q.i; }).map(function (x) { return x.f; }) };
    });
  }
  function meterZwischen(a, b) {
    var r = Math.PI / 180, dLat = (b.lat - a.lat) * r, dLon = (b.lon - a.lon) * r;
    var h = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
    return 6371000 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
  }
  // "48.137, 11.575" oder "48,137; 11,575" oder "48°08'13"N 11°34'30"E" → {lat, lon} oder null
  function koordinatenLesen(text) {
    var t = String(text || "").trim();
    if (!t) return null;
    var grad = t.match(/(\d+(?:[.,]\d+)?)\s*°\s*(?:(\d+(?:[.,]\d+)?)\s*['′]\s*)?(?:(\d+(?:[.,]\d+)?)\s*["″]\s*)?([NSns])[\s,;]+(\d+(?:[.,]\d+)?)\s*°\s*(?:(\d+(?:[.,]\d+)?)\s*['′]\s*)?(?:(\d+(?:[.,]\d+)?)\s*["″]\s*)?([EOWeow])/);
    var z = function (s) { return s ? parseFloat(s.replace(",", ".")) : 0; }, lat, lon;
    if (grad) {
      lat = (z(grad[1]) + z(grad[2]) / 60 + z(grad[3]) / 3600) * (/s/i.test(grad[4]) ? -1 : 1);
      lon = (z(grad[5]) + z(grad[6]) / 60 + z(grad[7]) / 3600) * (/w/i.test(grad[8]) ? -1 : 1);
    } else {
      var m = t.match(/^(-?\d+(?:\.\d+)?)\s*[,;\s]\s*(-?\d+(?:\.\d+)?)$/) || t.match(/^(-?\d+(?:,\d+)?)\s*[;\s]\s*(-?\d+(?:,\d+)?)$/);
      if (!m) return null;
      lat = z(m[1]); lon = z(m[2]);
    }
    if (!isFinite(lat) || !isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
    return { lat: Math.round(lat * 1e5) / 1e5, lon: Math.round(lon * 1e5) / 1e5 };
  }

  // ---- Anlegen ----
  function neuerTag(datum) {
    return { datum: datum, titel: "", art: "normal", ort: ortLeer(), text: "", ereignisse: [], geaendert: "" };
  }
  function neuesEreignis(art) {
    return { id: neueId("e"), art: art || "sehenswuerdigkeit", titel: "", zeit: "", ende: "", ort: ortLeer(), text: "",
      fotos: [], bewertung: 0, geaendert: jetzt() };
  }
  function neueReise(angaben) {
    var a = angaben || {}, t = jetzt();
    var reise = {
      format: FORMAT, version: VERSION, id: a.id || neueId("r"),
      titel: a.titel || "", untertitel: a.untertitel || "", art: a.art || "andere",
      von: a.von || "", bis: a.bis || a.von || "", reisende: a.reisende || "",
      einleitung: "", schluss: "", titelbild: "",
      tage: [], geloescht: {}, stamm_geaendert: t, geaendert: t
    };
    tageAnpassen(reise);
    return reise;
  }

  function tagHatInhalt(tag) {
    return !!(tag.titel || tag.text || (tag.ort && (tag.ort.name || hatKoordinaten(tag.ort))) || (tag.ereignisse && tag.ereignisse.length) ||
      (tag.art && tag.art !== "normal") || typeof tag.kosten === "number");
  }

  // Für jeden Kalendertag von "von" bis "bis" genau einen Tag. Tage außerhalb bleiben nur, wenn sie Inhalt haben.
  function tageAnpassen(reise) {
    var soll = datumsliste(reise.von, reise.bis), nach = {};
    (reise.tage || []).forEach(function (t) { if (t && istDatum(t.datum) && !nach[t.datum]) nach[t.datum] = t; });
    soll.forEach(function (d) { if (!nach[d]) nach[d] = neuerTag(d); });
    reise.tage = Object.keys(nach).sort().map(function (d) { return nach[d]; }).filter(function (t) {
      return soll.indexOf(t.datum) >= 0 || tagHatInhalt(t);
    });
    return reise;
  }

  function ereignisseSortiert(tag) {
    return (tag.ereignisse || []).map(function (e, i) { return { e: e, i: i }; }).sort(function (a, b) {
      var za = istZeit(a.e.zeit) ? a.e.zeit : "99:99", zb = istZeit(b.e.zeit) ? b.e.zeit : "99:99";
      return za < zb ? -1 : za > zb ? 1 : a.i - b.i;
    }).map(function (x) { return x.e; });
  }

  // Alles in die gültige Form bringen (fehlende Felder ergänzen, Unbekanntes behalten). Wirft bei fremden Dateien.
  function pruefen(reise) {
    if (!reise || typeof reise !== "object") throw new Error("Das ist keine Reise von Imagicruise.");
    if (reise.format !== FORMAT) throw new Error("Das ist keine Reise von Imagicruise.");
    if (!(reise.version >= 1) || reise.version > VERSION) throw new Error("Diese Reise stammt aus einer neueren Fassung von Imagicruise. Bitte Imagicruise aktualisieren.");
    if (typeof reise.id !== "string" || !/^[a-z0-9-]{3,40}$/.test(reise.id)) throw new Error("Die Reise hat keine gültige Kennung.");
    var text = function (v) { return typeof v === "string" ? v : ""; };
    var ort = function (o) {
      o = o && typeof o === "object" ? o : {};
      var ok = hatKoordinaten(o);
      return { name: text(o.name), lat: ok ? o.lat : null, lon: ok ? o.lon : null };
    };
    STAMM.forEach(function (k) { reise[k] = text(reise[k]); });
    if (!istDatum(reise.von)) reise.von = "";
    if (!istDatum(reise.bis) || reise.bis < reise.von) reise.bis = reise.von;
    reise.geaendert = text(reise.geaendert) || jetzt();
    reise.stamm_geaendert = text(reise.stamm_geaendert) || reise.geaendert;
    var ew = einwilligungenSauber(reise.einwilligungen); if (ew) reise.einwilligungen = ew; else delete reise.einwilligungen;   // Karte #167
    var es = einwilligungenStandSauber(reise.einwilligungen_stand); if (es) reise.einwilligungen_stand = es; else delete reise.einwilligungen_stand;   // Karte #171
    var gw = gesichtswahlSauber(reise.gesichtswahl); if (gw) reise.gesichtswahl = gw; else delete reise.gesichtswahl;   // Karte #178
    var gs = einwilligungenStandSauber(reise.gesichtswahl_stand); if (gs) reise.gesichtswahl_stand = gs; else delete reise.gesichtswahl_stand;
    if (reise.fotobuch != null) { var fb = fotobuchSauber(reise.fotobuch); if (fb) reise.fotobuch = fb; else delete reise.fotobuch; }   // Karte #144
    if (reise.kartenorte != null) { var ko = kartenorteSauber(reise.kartenorte); if (ko) reise.kartenorte = ko; else delete reise.kartenorte; }   // Karte #198
    reise.geloescht = reise.geloescht && typeof reise.geloescht === "object" && !Array.isArray(reise.geloescht) ? reise.geloescht : {};
    reise.tage = (Array.isArray(reise.tage) ? reise.tage : []).filter(function (t) { return t && istDatum(t.datum); }).map(function (t) {
      t.titel = text(t.titel); t.text = text(t.text); t.art = text(t.art) || "normal"; t.ort = ort(t.ort); t.geaendert = text(t.geaendert);
      anreiseSauber(t); routeSauber(t);
      if (t.status != null) { t.status = statusTagSauber(t.status); if (!t.status) delete t.status; }
      if (typeof t.geplant !== "boolean") delete t.geplant;   // Reiseplan Stufe 2 (Auftrag 42): ganze Tage
      if (t.fotouhr != null) { var fu = fotouhrSauber(t.fotouhr); if (fu == null) delete t.fotouhr; else t.fotouhr = fu; }   // Karte #64
      if (t.kosten != null) { var k = Math.round(+t.kosten * 100) / 100; if (isFinite(k) && k >= 0 && k < 1e9) t.kosten = k; else delete t.kosten; }
      t.ereignisse = (Array.isArray(t.ereignisse) ? t.ereignisse : []).filter(function (e) { return e && typeof e === "object"; }).map(function (e) {
        if (typeof e.id !== "string" || !e.id) e.id = neueId("e");
        e.art = text(e.art) || "sonstiges"; e.titel = text(e.titel); e.text = text(e.text);
        e.zeit = istZeit(e.zeit) ? e.zeit : ""; e.ende = istZeit(e.ende) ? e.ende : "";
        e.ort = ort(e.ort); e.geaendert = text(e.geaendert);
        anreiseSauber(e); routeSauber(e);
        if (typeof e.geplant !== "boolean") delete e.geplant;
        if (e.status != null) { e.status = statusSauber(e.status); if (!e.status) delete e.status; }
        e.bewertung = Math.max(0, Math.min(5, Math.round(+e.bewertung || 0)));
        e.fotos = (Array.isArray(e.fotos) ? e.fotos : []).filter(function (f) { return f && istMediendatei(f.datei); }).map(function (f) {
          var foto = { datei: f.datei, text: text(f.text), breite: +f.breite || 0, hoehe: +f.hoehe || 0 };
          if (typeof f.her === "string" && /^[0-9a-f]{14}$/.test(f.her)) foto.her = f.her;   // Merker „schon geholt“ (Karte #155)
          if (typeof f.um === "string" && /^\d{4}-\d\d-\d\dT[\d:.]+Z$/.test(f.um)) foto.um = f.um;   // zuletzt in ein anderes Ereignis verschoben (für den Abgleich)
          if (istAufnahmezeit(f.zeit)) foto.zeit = f.zeit;   // Aufnahmezeit laut Kamera (Karte #188)
          var pos = fotoPos(f.pos); if (pos) foto.pos = pos;   // Aufnahmeort, nur in reise.json, nie im Bild oder Bericht (Karte #195)
          if (foto.um && typeof f.stand === "string" && /^\d{4}-\d\d-\d\dT[\d:.]+Z$/.test(f.stand)) foto.stand = f.stand;
          // bearbeitetes Foto: `datei` ist das Ergebnis, `original` das eingelesene Foto, `bearbeitung` die Einstellung
          var b = bearbeitungSauber(f.bearbeitung);
          if (b && !bearbeitungIstStandard(b) && istMediendatei(f.original) && f.original !== f.datei) { foto.original = f.original; foto.bearbeitung = b; }
          // kurzes Video: `datei` ist dann sein Standbild, `video` die MP4-Datei, `dauer` die Länge in Sekunden
          if (istVideodatei(f.video)) {
            foto.video = f.video; foto.dauer = Math.max(0, Math.min(600, Math.round((+f.dauer || 0) * 10) / 10));
            // gesicherter Ausschnitt in voller Qualität (Auftrag 53): `quelle` (MP4) und `schnitt` (a, b in der Quelle, tempo)
            if (istVideodatei(f.quelle) && f.quelle !== f.video) { foto.quelle = f.quelle; var sn = schnittSauber(f.schnitt); if (sn) foto.schnitt = sn; }
          }
          return foto;
        });
        return e;
      });
      return t;
    });
    return tageAnpassen(reise);
  }

  // Merker „schon geholt“ (Karte #155): kurze Prüfzahl aus Dateiname und Aufnahmetag des gewählten Fotos oder Videos, ohne Klartext.
  // Nur zum Kennzeichnen in der Auswahl; ob ein Foto wirklich doppelt ist, entscheidet die Prüfsumme des Bildes (`datei`).
  function herkunft(name, zeit) {
    name = String(name == null ? "" : name).trim().toLowerCase();
    if (!name) return "";
    var s = name + "|" + String(zeit || "").slice(0, 10), a = 0xdeadbeef, b = 0x41c6ce57;
    for (var i = 0; i < s.length; i++) { var c = s.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
    a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
    b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
    return ("000000" + (b >>> 8).toString(16)).slice(-6) + ("0000000" + (a >>> 0).toString(16)).slice(-8);
  }

  // Einwilligungen für Fotos mit Personen (Karte #167, freiwillig): { "<Mediendatei>": "JJJJ-MM-TT" } → saubere Kopie oder null.
  // Kaputtes (keine Mediendatei, kein echtes Datum) fällt weg: ohne Eintrag wird beim Erzeugen des Reiseberichts wieder gefragt.
  function einwilligungenSauber(e) {
    if (!e || typeof e !== "object" || Array.isArray(e)) return null;
    var erg = {}, n = 0;
    Object.keys(e).forEach(function (d) { if (istMediendatei(d) && istDatum(e[d])) { erg[d] = e[d]; n++; } });
    return n ? erg : null;
  }
  // Wann zuletzt bestätigt oder zurückgenommen wurde (Karte #171): { "<Mediendatei>": Zeitpunkt } → saubere Kopie oder null
  function einwilligungenStandSauber(s) {
    if (!s || typeof s !== "object" || Array.isArray(s)) return null;
    var erg = {}, n = 0;
    Object.keys(s).forEach(function (d) { if (istMediendatei(d) && typeof s[d] === "string" && /^\d{4}-\d{2}-\d{2}T/.test(s[d]) && !isNaN(Date.parse(s[d]))) { erg[d] = s[d]; n++; } });
    return n ? erg : null;
  }
  // Einwilligung für ein Foto setzen (datum) oder zurücknehmen (null). Der Zeitpunkt sagt dem Abgleich, welches Gerät den neueren
  // Stand hat: so kommt eine zurückgenommene Einwilligung nicht vom anderen Gerät wieder zurück.
  // Wer einwilligt, braucht keine unscharfen Gesichter mehr: eine gemerkte Wahl (Karte #178) fällt dabei weg.
  function einwilligungSetzen(reise, datei, datum) {
    if (istDatum(datum) && reise.gesichtswahl && reise.gesichtswahl[datei]) gesichtswahlSetzen(reise, datei, null);
    var e = einwilligungenSauber(reise.einwilligungen) || {}, s = einwilligungenStandSauber(reise.einwilligungen_stand) || {}, am = jetzt();
    if (!istMediendatei(datei)) return;
    if (istDatum(datum)) e[datei] = datum; else delete e[datei];
    s[datei] = am;
    if (Object.keys(e).length) reise.einwilligungen = e; else delete reise.einwilligungen;
    reise.einwilligungen_stand = s; reise.geaendert = am;
  }
  // Einzeln gewählte Gesichter (Karte #178, Baustein einwilligung ab 1.2.0): { "<Mediendatei>": [{ x, y, b, h, an, eigen? }] }, Anteile
  // des Bilds, an = unscharf. Nur Rechtecke, nie wer. Kaputtes fällt weg (dann wird wieder gefragt) → saubere Kopie oder null
  // an: "fragen" (Baustein ab 1.2.1) = nur „Gesichter unscharf machen“ gewählt: unscharf zu sehen, der Reisebericht fragt weiter
  function gesichtswahlSauber(w) {
    if (!w || typeof w !== "object" || Array.isArray(w)) return null;
    var erg = {}, n = 0;
    Object.keys(w).forEach(function (d) {
      var l = w[d];
      if (!istMediendatei(d) || !Array.isArray(l) || !l.length || l.length > 200) return;
      var gut = l.every(function (g) {
        return g && typeof g === "object" && (typeof g.an === "boolean" || g.an === "fragen") && [g.x, g.y, g.b, g.h].every(function (v) { return typeof v === "number" && isFinite(v); }) &&
          g.x >= 0 && g.y >= 0 && g.b > 0 && g.h > 0 && g.x + g.b <= 1.0005 && g.y + g.h <= 1.0005;
      });
      if (!gut) return;
      erg[d] = l.map(function (g) { var s = { x: g.x, y: g.y, b: g.b, h: g.h, an: g.an }; if (g.eigen === true) s.eigen = true; return s; }); n++;
    });
    return n ? erg : null;
  }
  // Wahl für ein Foto merken (liste) oder vergessen (null), mit Zeitpunkt für den Abgleich. Eine Wahl nimmt die Einwilligung zurück, auch
  // eine, die nur das andere Gerät kennt: so gilt nie beides.
  function gesichtswahlSetzen(reise, datei, liste) {
    if (!istMediendatei(datei)) return;
    var w = gesichtswahlSauber(reise.gesichtswahl) || {}, s = einwilligungenStandSauber(reise.gesichtswahl_stand) || {}, neu = {};
    neu[datei] = liste; neu = liste ? gesichtswahlSauber(neu) : null;
    if (liste && !neu) return;
    if (neu) { w[datei] = neu[datei]; einwilligungSetzen(reise, datei, null); } else delete w[datei];
    s[datei] = jetzt();
    if (Object.keys(w).length) reise.gesichtswahl = w; else delete reise.gesichtswahl;
    reise.gesichtswahl_stand = s; reise.geaendert = s[datei];
  }
  // Kopie der Reise ohne die Fotos, die nicht in den Reisebericht sollen (weg = { "<Mediendatei>": true }); das Original bleibt
  // unverändert. Fällt das Titelbild weg, nimmt der Bericht das erste übrige Foto.
  function ohneFotos(reise, weg) {
    var r = JSON.parse(JSON.stringify(reise));
    (r.tage || []).forEach(function (t) { (t.ereignisse || []).forEach(function (e) { e.fotos = (e.fotos || []).filter(function (f) { return !(f && weg[f.datei]); }); }); });
    if (r.titelbild && weg[r.titelbild]) r.titelbild = "";
    return r;
  }

  // Orte auf der Karte (Karte #198, freiwillig): "keine", "gross", "kleinstadt", "dorf" → derselbe Text; "stadt" (die Vorgabe)
  // und alles andere → null (Feld entfällt). Form: docs/DATENFORMAT.md (`kartenorte`).
  var KARTENORTE = ["keine", "gross", "stadt", "kleinstadt", "dorf"], KARTENORTE_VORGABE = "stadt";
  function kartenorteSauber(v) { return typeof v === "string" && KARTENORTE.indexOf(v) >= 0 && v !== KARTENORTE_VORGABE ? v : null; }
  function kartenorte(reise) { return (reise && kartenorteSauber(reise.kartenorte)) || KARTENORTE_VORGABE; }

  // Einstellung des Fotobuchs (Karte #144 Etappe 3, freiwillig) → saubere Kopie oder null. Form: docs/DATENFORMAT.md (`fotobuch`).
  // { produkt: "ALB35", stil, schrift, proSeite: 0–6, titel, untertitel, einleitung, schluss, titelfoto, aus: [Name] }
  function fotobuchSauber(s) {
    if (!s || typeof s !== "object" || Array.isArray(s)) return null;
    var erg = {}, kurz = function (v, n) { return typeof v === "string" ? v.slice(0, n) : null; };
    if (typeof s.produkt === "string" && /^ALB\d{1,4}$/.test(s.produkt)) erg.produkt = s.produkt;
    ["stil", "schrift"].forEach(function (k) { if (typeof s[k] === "string" && /^[a-z0-9-]{1,40}$/.test(s[k])) erg[k] = s[k]; });
    var ps = Math.round(+s.proSeite); if (ps >= 1 && ps <= 6) erg.proSeite = ps;
    ["titel", "untertitel"].forEach(function (k) { var v = kurz(s[k], 300); if (v != null) erg[k] = v; });
    ["einleitung", "schluss"].forEach(function (k) { var v = kurz(s[k], 50000); if (v != null) erg[k] = v; });
    if (istMediendatei(s.titelfoto)) erg.titelfoto = s.titelfoto;
    var aus = (Array.isArray(s.aus) ? s.aus : []).filter(function (k, i, a) { return istMediendatei(k) && a.indexOf(k) === i; }).slice(0, 5000);
    if (aus.length) erg.aus = aus;
    return Object.keys(erg).length ? erg : null;
  }

  // Emoji für einen Sticker: 1 bis 16 Zeichen (wie im Baustein gestalten), mindestens ein Zeichen außerhalb von ASCII,
  // keine Steuerzeichen und kein HTML (gezeichnet wird nur auf die Leinwand, aber die Reise ist fremde Eingabe)
  function emojiGueltig(e) {
    return typeof e === "string" && e.length > 0 && e.length <= 16 && /[^\u0000-\u007f]/.test(e) && !/[\u0000-\u001f\u007f<>&"']/.test(e);
  }

  // Gemerkte Anordnung von „Als Status teilen“ (seit 27.11.2026, Auftrag 42, freiwillig) → saubere Kopie oder null.
  // { vorlage, fotos: [Name], aus: { Name: { fx, fy (0…100), zoom } }, lagen: { Vorlage: { Name|titel|text: { x, y, s, r, z? } } }, sticker: [{ a | e, x, y, g, r }] }
  function statusSauber(s) {
    if (!s || typeof s !== "object" || Array.isArray(s)) return null;
    var zahl = function (v, a, b) { v = +v; return isFinite(v) ? Math.min(b, Math.max(a, Math.round(v * 10000) / 10000)) : 0; };
    var obj = function (o) { return o && typeof o === "object" && !Array.isArray(o) ? o : {}; };
    var name = function (k) { return istMediendatei(k); };
    var erg = { vorlage: typeof s.vorlage === "string" && /^[a-z]{2,20}$/.test(s.vorlage) ? s.vorlage : "", fotos: [], aus: {}, lagen: {}, sticker: [] };
    (Array.isArray(s.fotos) ? s.fotos : []).forEach(function (k) { if (name(k) && erg.fotos.indexOf(k) < 0 && erg.fotos.length < 12) erg.fotos.push(k); });
    var a = obj(s.aus);
    Object.keys(a).slice(0, 50).forEach(function (k) {
      var x = obj(a[k]); if (name(k)) erg.aus[k] = { fx: x.fx == null ? 50 : zahl(x.fx, 0, 100), fy: x.fy == null ? 50 : zahl(x.fy, 0, 100), zoom: zahl(x.zoom, 1, 8) || 1 };
    });
    var l = obj(s.lagen);
    Object.keys(l).slice(0, 20).forEach(function (v) {
      if (!/^[a-z]{2,20}$/.test(v)) return;
      var m = {}, q = obj(l[v]);
      Object.keys(q).slice(0, 50).forEach(function (k) {
        if (!(name(k) || k === "titel" || k === "text")) return;
        var x = obj(q[k]);
        m[k] = { x: zahl(x.x, -1, 2), y: zahl(x.y, -1, 2), s: zahl(x.s, 0, 4), r: zahl(x.r, -360, 360) };
        if (typeof x.z === "number") m[k].z = Math.round(zahl(x.z, -1000, 1000));
      });
      if (Object.keys(m).length) erg.lagen[v] = m;
    });
    (Array.isArray(s.sticker) ? s.sticker : []).slice(0, 20).forEach(function (x) {
      x = obj(x);
      var k;
      if (typeof x.a === "string") { if (!/^[a-z0-9-]{1,40}$/.test(x.a)) return; k = { a: x.a }; }
      else if (emojiGueltig(x.e)) k = { e: x.e };   // Emoji-Sticker (seit Karte #121)
      else return;
      k.x = zahl(x.x, -2000, 4000); k.y = zahl(x.y, -2000, 4000); k.g = zahl(x.g, 10, 4000); k.r = zahl(x.r, -360, 360);
      erg.sticker.push(k);
    });
    // seit Auftrag 55: Schrift, Foto-Darstellung und eigene Texte nur fürs Statusbild (fehlen = wie vorher)
    if (typeof s.schrift === "string" && /^[a-z]{2,20}$/.test(s.schrift)) erg.schrift = s.schrift;
    if (s.einpassen === "ganz") erg.einpassen = "ganz";
    var je = Math.round(+s.je); if (je >= 1 && je <= 12) erg.je = je;   // Fotos je Bild (seit Karte #182; fehlt = so viele, wie die Vorlage zeigt)
    if (typeof s.lay === "number" && s.lay >= 0 && s.lay <= 20) erg.lay = Math.round(s.lay);   // gewählte Anordnung der Collage
    [["titel", 200], ["text", 2000], ["fusszeile", 200]].forEach(function (k) { if (typeof s[k[0]] === "string") erg[k[0]] = s[k[0]].slice(0, k[1]); });
    return erg;
  }

  // Gemerkter Stand von „Als Status teilen“ beim Tag (seit Auftrag 58): Fotoauswahl und Gruppen wie in Imagiclique (Baustein fotogruppen).
  // { fotos: [Name], auswahl: [Name], gruppen: [{ id, fotos: [Name] (höchstens 12), status: "offen" | "fertig" | "gesendet", quelle: "tag" | Ereignis-Kennung,
  //   stand: Anordnung wie bei statusSauber (fehlt = wie am Anfang) }] }. Ein Foto steht in höchstens einer Gruppe. Die alte Form (eine Anordnung
  // ohne Gruppen, Auftrag 42/55) bleibt erhalten; das Fenster macht beim Öffnen eine Gruppe daraus.
  function statusTagSauber(s) {
    if (!s || typeof s !== "object" || Array.isArray(s)) return null;
    if (!Array.isArray(s.gruppen)) return statusSauber(s);
    var namen = function (l, max) { var r = []; (Array.isArray(l) ? l : []).forEach(function (k) { if (istMediendatei(k) && r.indexOf(k) < 0 && r.length < max) r.push(k); }); return r; };
    var erg = { fotos: namen(s.fotos, 1000), auswahl: namen(s.auswahl, 1000), gruppen: [] }, vergeben = {}, ids = {};
    s.gruppen.slice(0, 200).forEach(function (g) {
      if (!g || typeof g !== "object" || Array.isArray(g)) return;
      var f = namen(g.fotos, 12).filter(function (k) { return !vergeben[k]; });
      if (!f.length || typeof g.id !== "string" || !/^[a-z0-9]{4,40}$/.test(g.id) || ids[g.id]) return;
      f.forEach(function (k) { vergeben[k] = true; }); ids[g.id] = true;
      var n = { id: g.id, fotos: f, status: ["offen", "fertig", "gesendet"].indexOf(g.status) >= 0 ? g.status : "offen",
        quelle: typeof g.quelle === "string" && /^[A-Za-z0-9_-]{1,60}$/.test(g.quelle) ? g.quelle : "tag" };
      var st = statusSauber(g.stand); if (st) n.stand = st;
      erg.gruppen.push(n);
    });
    erg.auswahl = erg.auswahl.filter(function (k) { return !vergeben[k]; });
    return erg;
  }

  // Verkehrsmittel zum Ort (seit 20.11.2026, freiwillig): Kennung aus abspieler/arten.js (VERKEHRSMITTEL). Unbekannte, aber
  // gültig geschriebene Kennungen bleiben stehen (vielleicht aus einer neueren Fassung); die Karte schätzt dann selbst.
  function anreiseSauber(o) {
    if (typeof o.anreise === "string" && /^[a-z]{2,20}$/.test(o.anreise)) return;
    delete o.anreise;
  }
  // Von Hand gesetzte Zwischenpunkte der Strecke zu diesem Ort (Karte #189 Etappe 3): [[Länge, Breite], …], höchstens 30.
  // Ungültige Punkte entfallen; bleibt keiner, entfällt das Feld.
  function routeSauber(o) {
    if (o.route == null) { delete o.route; return; }
    var r = (Array.isArray(o.route) ? o.route : []).filter(function (p) {
      return Array.isArray(p) && typeof p[0] === "number" && typeof p[1] === "number" && isFinite(p[0]) && isFinite(p[1]) && Math.abs(p[0]) <= 180 && Math.abs(p[1]) <= 85;
    }).slice(0, 30).map(function (p) { return [Math.round(p[0] * 1e4) / 1e4, Math.round(p[1] * 1e4) / 1e4]; });
    if (r.length) o.route = r; else delete o.route;
  }

  // Mediendateien heißen nach ihrem Inhalt (Prüfsumme) – gleicher Name heißt gleiches Bild, auf PC und Handy.
  function istMediendatei(name) { return typeof name === "string" && /^[a-f0-9]{16,64}\.jpg$/.test(name); }
  function istVideodatei(name) { return typeof name === "string" && /^[a-f0-9]{16,64}\.mp4$/.test(name); }

  // Schnitt eines Videos im gesicherten Ausschnitt (Auftrag 53) → { a, b, tempo } oder null
  var TEMPI = [0.25, 0.5, 1, 2, 4, 8];
  function schnittSauber(s) {
    if (!s || typeof s !== "object") return null;
    var a = Math.round(+s.a * 10) / 10, b = Math.round(+s.b * 10) / 10, t = +s.tempo || 1;
    if (!isFinite(a) || !isFinite(b) || a < 0 || b <= a || b > 3600) return null;
    return { a: a, b: b, tempo: TEMPI.indexOf(t) >= 0 ? t : 1 };
  }

  // Einstellung der Bildbearbeitung prüfen → saubere Kopie oder null (siehe bildbearbeitung.js)
  var BILDFILTER = ["none", "vivid", "soft", "warm", "bw", "sepia"];
  function bearbeitungSauber(e) {
    if (!e || typeof e !== "object") return null;
    var zahl = function (v, a, b) { return Math.min(b, Math.max(a, Math.round(+v || 0))); };
    var c = Array.isArray(e.crop) && e.crop.length === 4 ? e.crop.map(function (v) { return Math.min(1, Math.max(0, +v || 0)); }) : [0, 0, 1, 1];
    if (c[2] < .02 || c[3] < .02 || c[0] + c[2] > 1.0001 || c[1] + c[3] > 1.0001) c = [0, 0, 1, 1];
    return { rot: [0, 90, 180, 270].indexOf(+e.rot) >= 0 ? +e.rot : 0, flip: !!e.flip, crop: c, auto: !!e.auto,
      bri: zahl(e.bri, -100, 100), con: zahl(e.con, -100, 100), sat: zahl(e.sat, -100, 100),
      fil: BILDFILTER.indexOf(e.fil) >= 0 ? e.fil : "none",
      // seit 27.11.2026 (Auftrag 42, Baustein bildbearbeitung 1.1.0): Begradigen in halben Grad, Wärme, Vignette
      str: Math.min(15, Math.max(-15, Math.round((+e.str || 0) * 2) / 2)), wrm: zahl(e.wrm, -100, 100), vig: zahl(e.vig, 0, 100) };
  }
  function bearbeitungIstStandard(e) {
    return !e || (!e.rot && !e.flip && !e.auto && !e.bri && !e.con && !e.sat && e.fil === "none" && !e.str && !e.wrm && !e.vig &&
      e.crop[0] < .001 && e.crop[1] < .001 && e.crop[2] > .999 && e.crop[3] > .999);
  }

  // Reiseplan (freiwillig, seit 25.11.2026): geplante Ereignisse (geplant: true) stehen nicht im Reisebericht und nicht auf der Karte.
  // geplant: false heißt: war geplant, ist abgehakt – ein gewöhnliches Ereignis, dem weitere Aufnahmen vorgeschlagen werden.
  function erlebt(ereignisse) { return (ereignisse || []).filter(function (e) { return !e.geplant; }); }
  // Seit 27.11.2026 (Auftrag 42) auch ganze Tage: Überschrift, Art, Ort, Text eines geplanten Tages (geplant: true) gelten erst nach dem Abhaken.
  function tagGeplant(t) { return !!t && t.geplant === true; }
  function ohneGeplante(reise) {
    var r = Object.assign({}, reise, { tage: (reise.tage || []).map(function (t) {
      var o = Object.assign({}, t, { ereignisse: erlebt(t.ereignisse) });
      if (tagGeplant(t)) { o.titel = ""; o.text = ""; o.art = "normal"; o.ort = { name: "", lat: null, lon: null }; delete o.anreise; delete o.route; delete o.status; }
      return o;
    }) });
    // Titelbild nur aus einem geplanten Ereignis: gilt erst nach dem Abhaken
    var hat = function (x) { return alleFotos(x).some(function (f) { return f.foto.datei === reise.titelbild; }); };
    if (reise.titelbild && hat(reise) && !hat(r)) r.titelbild = "";
    return r;
  }
  // Kilometer je Tag (Auftrag 42): Strecke entlang der Stationen der Karte (Luftlinie), gezählt beim Tag, an dem sie ankommt
  function kilometerJeTag(reise) {
    var st = stationen(reise), km = (reise.tage || []).map(function () { return 0; });
    for (var i = 1; i < st.length; i++) if (st[i].tag in km) km[st[i].tag] += kilometer(st[i - 1], st[i]);
    return km.map(function (k) { return Math.round(k); });
  }
  // Ausgaben (Auftrag 42): Betrag je Tag in tage[].kosten, Währung der Reise in waehrung (leer = €)
  function ausgaben(reise) {
    var s = 0, n = 0;
    (reise.tage || []).forEach(function (t) { if (typeof t.kosten === "number" && !tagGeplant(t)) { s += t.kosten; n++; } });   // Geplantes zählt erst nach dem Abhaken
    return { summe: Math.round(s * 100) / 100, tage: n, waehrung: (reise.waehrung || "").trim() || "€" };
  }
  function betragText(b) {
    if (typeof b !== "number" || !isFinite(b)) return "";
    var ganz = Math.round(b * 100) % 100 === 0, t = ganz ? String(Math.round(b)) : b.toFixed(2);
    var teile = t.split("."); teile[0] = teile[0].replace(/\B(?=(\d{3})+(?!\d))/g, ".");
    return teile.join(",");
  }
  // „45,50“, „1.234,5“, „12.5“ → Zahl; leer → null; Unsinn → NaN
  function betragLesen(t) {
    t = String(t == null ? "" : t);
    if (/\d\s*[eE]\s*\d/.test(t)) return NaN;   // „1e3“ ist kein Betrag
    t = t.replace(/[^0-9.,-]/g, "");
    if (!t) return null;
    var k = t.lastIndexOf(","), p = t.lastIndexOf(".");
    if (k >= 0 && p >= 0) t = k > p ? t.replace(/\./g, "").replace(",", ".") : t.replace(/,/g, "");   // das hintere Zeichen trennt die Cents
    else if (k >= 0) t = t.replace(",", ".");
    else if (/^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, "");
    var z = +t;
    return isFinite(z) && z >= 0 ? Math.round(z * 100) / 100 : NaN;
  }
  // Aufnahmezeit eines Fotos laut Kamera, "JJJJ-MM-TTThh:mm:ss" (fotos[].zeit, Karte #188)
  function istAufnahmezeit(z) { return typeof z === "string" && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d$/.test(z) && istDatum(z.slice(0, 10)) && istZeit(z.slice(11, 16)); }
  function minuten(zeit) { return istZeit(zeit) ? +zeit.slice(0, 2) * 60 + +zeit.slice(3, 5) : null; }
  function kilometer(a, b) {
    var r = Math.PI / 180, h = Math.pow(Math.sin((b.lat - a.lat) * r / 2), 2) + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.pow(Math.sin((b.lon - a.lon) * r / 2), 2);
    return 12742 * Math.asin(Math.min(1, Math.sqrt(h)));
  }
  // Zeitzonen (Karte #64): tage[].fotouhr = Minuten, die zur Uhr der Fotos addiert die Bordzeit des Tages ergeben (−12 h … +14 h, Viertelstunden)
  function fotouhrSauber(v) {
    if (v == null || v === "") return null;
    v = Math.round(+v / 15) * 15;
    return isFinite(v) && v >= -720 && v <= 840 && v !== 0 ? v : null;
  }
  // Uhrzeit "hh:mm" um min Minuten verschieben, am Tag festgehalten (00:00 … 23:59); leer bleibt leer
  function zeitVerschieben(zeit, min) {
    var m = minuten(zeit);
    if (m == null || !min) return istZeit(zeit) ? zeit : "";
    m = Math.max(0, Math.min(1439, m + min));
    return ("0" + Math.floor(m / 60)).slice(-2) + ":" + ("0" + m % 60).slice(-2);
  }
  // Regel je Art (Karte #64): km = höchster Abstand in km (null = Ort zählt nicht), zeit = höchste Abweichung in Minuten mit Ort, ohneOrt = ohne Ort
  function zuordnungRegel(tag, e) {
    if (tag && tag.art === "see") return { km: null, zeit: 60, ohneOrt: 60, name: "seetag" };                      // Seetag: Ort egal
    if (e.art === "veranstaltung" || e.art === "essen") return { km: null, zeit: 60, ohneOrt: 60, name: "uhrzeit" };   // Show, Restaurant: GPS an Bord ungenau
    if (e.art === "ausflug" || (tag && tag.art === "ausflug")) return { km: 30, zeit: 180, ohneOrt: 60, name: "ausflug" };  // Fotos entstehen unterwegs
    return { km: 1, zeit: 180, ohneOrt: 60, name: "normal" };
  }
  // Welches geplante (oder einmal geplante) Ereignis des Tages passt zu dieser Fotogruppe (fotos.js: gruppieren)? Liegt beides vor, muss der Ort stimmen
  // (1 km) und die Uhrzeit ungefähr (3 Stunden Verspätung oder Vorsprung); ohne Ort muss die Uhrzeit genauer stimmen (1 Stunde).
  // Ein Ort allein genügt nur, wenn die Uhrzeit auf einer Seite fehlt. Seit Karte #64 je Art anders (zuordnungRegel) und mit der Uhr der Fotos
  // (tag.fotouhr). Ergebnis: Ereignis oder null
  function geplantPassend(tag, gruppe) {
    if (!tag || !gruppe || (gruppe.datum && gruppe.datum !== tag.datum)) return null;
    var bestes = null, wert = Infinity, verschiebung = fotouhrSauber(tag.fotouhr) || 0;
    var gv = minuten(zeitVerschieben(gruppe.zeit, verschiebung)), gb = minuten(zeitVerschieben(gruppe.ende, verschiebung));
    if (gb == null) gb = gv;
    ereignisseSortiert(tag).forEach(function (e) {
      if (typeof e.geplant !== "boolean") return;
      var r = zuordnungRegel(tag, e), von = minuten(e.zeit), bis = minuten(e.ende), abstand = null, km = null;
      if (bis == null || (von != null && bis < von)) bis = von;
      if (von != null && gv != null) abstand = Math.max(0, von - gb, gv - bis);
      if (r.km != null && hatKoordinaten(e.ort) && hatKoordinaten(gruppe)) km = kilometer(e.ort, gruppe);
      if (km == null && abstand == null) return;
      if (km != null ? km > r.km || (abstand != null && abstand > r.zeit) : abstand > r.ohneOrt) return;
      var w = (abstand || 0) + (km != null ? km * 60 / r.km : 120);
      if (w < wert) { wert = w; bestes = e; }
    });
    return bestes;
  }
  // Hat der Tag einen Reiseplan (geplante oder abgehakte Ereignisse)? Dann zeigt das Einlesen die Übersicht „Fotos zuordnen“.
  function tagMitPlan(tag) { return !!tag && (tag.ereignisse || []).some(function (e) { return typeof e.geplant === "boolean"; }); }
  // Vorschläge fürs Einlesen: je Gruppe { tag, ereignis } (ereignis: das mit passendem Zeitraum, sonst ein passendes geplantes, sonst null)
  function zuordnungVorschlagen(gruppen, tagZu) {
    return (gruppen || []).map(function (g) { var t = tagZu(g) || null; return { tag: t, ereignis: zielFuer(t, g) }; });
  }
  function zielFuer(tag, g) { return tag ? zeitraumPassend(tag, g.datum, g.zeit) || geplantPassend(tag, g) : null; }
  var FREIE_ZEIT = "Freie Zeit";

  // ---- Ereignisse mit Zeitraum, zusammenlegen, teilen (Karte #188) ----
  // Liegt die Uhrzeit (Bordzeit) im Zeitraum des Ereignisses? Nur mit „von“ und „bis“; beide Minuten zählen mit.
  function imZeitraum(e, zeit) {
    var m = minuten(zeit), von = minuten(e && e.zeit), bis = minuten(e && e.ende);
    return m != null && von != null && bis != null && bis > von && m >= von && m <= bis;
  }
  // Ereignis des Tages, in dessen Zeitraum eine Aufnahme (Datum, Uhrzeit laut Kamera) fällt; bei mehreren das mit dem kürzesten.
  // „Freie Zeit“ sammelt Reste über den ganzen Tag und zählt deshalb nicht.
  function zeitraumPassend(tag, datum, zeit) {
    if (!tag || datum !== tag.datum || !istZeit(zeit)) return null;
    var bord = zeitVerschieben(zeit, fotouhrSauber(tag.fotouhr)), frei = freieZeit(tag), bestes = null, laenge = Infinity;
    ereignisseSortiert(tag).forEach(function (e) {
      var l = minuten(e.ende) - minuten(e.zeit);
      if (e !== frei && imZeitraum(e, bord) && l < laenge) { bestes = e; laenge = l; }
    });
    return bestes;
  }
  function kopie(x) { return JSON.parse(JSON.stringify(x)); }
  // Ereignisse zu einem zusammenlegen → neues Ereignis mit der Kennung von ziel; die übergebenen bleiben unverändert.
  // Titel, Art und Ort gelten von ziel, was dort fehlt, kommt vom zeitlich ersten anderen. Regeln: docs/ENTSCHEIDUNGEN.md.
  function zusammenlegen(ziel, andere) {
    var am = jetzt(), alle = ereignisseSortiert({ ereignisse: [ziel].concat(andere) }), e = kopie(ziel);
    var rest = alle.filter(function (x) { return x !== ziel; });
    var erster = function (pruefen) { return rest.filter(pruefen)[0]; };
    if (!e.titel.trim()) { var mt = erster(function (x) { return x.titel.trim(); }); if (mt) e.titel = mt.titel; }
    if (e.art === "sonstiges") { var ma = erster(function (x) { return x.art !== "sonstiges"; }); if (ma) e.art = ma.art; }
    if (!e.ort.name.trim()) {
      var eigene = hatKoordinaten(e.ort);
      // Eine eigene Position bleibt; der Name kommt nur dazu, wenn er denselben Ort meint (höchstens 1 km entfernt)
      var mo = erster(function (x) { return x.ort.name.trim() && (!eigene || (hatKoordinaten(x.ort) && kilometer(e.ort, x.ort) <= 1)); }) ||
        (eigene ? null : erster(function (x) { return hatKoordinaten(x.ort); }));
      if (mo) { if (eigene) e.ort.name = mo.ort.name; else e.ort = kopie(mo.ort); }
    } else if (!hatKoordinaten(e.ort)) {
      var mp = erster(function (x) { return hatKoordinaten(x.ort) && x.ort.name.trim().toLowerCase() === e.ort.name.trim().toLowerCase(); });
      if (mp) { e.ort.lat = mp.ort.lat; e.ort.lon = mp.ort.lon; }
    }
    if (!e.anreise) { var mv = erster(function (x) { return x.anreise; }); if (mv) e.anreise = mv.anreise; }
    // Texte in zeitlicher Reihenfolge; ein anderer Titel steht als Zeile über seinem Text
    var titel = e.titel.trim(), texte = [];
    alle.forEach(function (x) {
      var t = x.titel.trim(), s = x.text.trim(), teil = [x !== ziel && t && t !== titel ? t : "", s].filter(Boolean).join("\n");
      if (teil && texte.indexOf(teil) < 0) texte.push(teil);
    });
    e.text = texte.length === 1 && texte[0] === ziel.text.trim() ? ziel.text : texte.join("\n\n");
    // frühester Beginn, spätestes Ende (ein Ende vor dem Beginn liegt nach Mitternacht)
    var von = null, bis = null;
    alle.forEach(function (x) {
      var a = minuten(x.zeit), b = minuten(x.ende);
      if (a == null) a = b; if (b == null) b = a;
      if (a == null) return;
      if (b < a) b += 1440;
      von = von == null ? a : Math.min(von, a); bis = bis == null ? b : Math.max(bis, b);
    });
    e.zeit = von == null ? "" : uhr(von); e.ende = von == null || bis === von ? "" : uhr(bis);
    e.bewertung = Math.max.apply(null, alle.map(function (x) { return +x.bewertung || 0; }));
    // Reiseplan: geplant bleibt es nur, wenn alle geplant sind
    if (alle.every(function (x) { return x.geplant === true; })) e.geplant = true;
    else if (alle.some(function (x) { return typeof x.geplant === "boolean"; })) e.geplant = false;
    // Fotos in der Reihenfolge der Ereignisse; dasselbe Foto aus zwei Ereignissen nur einmal (mit Bildtext, wenn eines einen hat)
    var da = Object.create(null), eigeneFotos = e.fotos;
    eigeneFotos.forEach(function (f) { if (!da[f.datei]) da[f.datei] = f; });
    e.fotos = [];
    alle.forEach(function (x) {
      if (x === ziel) { e.fotos = e.fotos.concat(eigeneFotos); return; }
      var vorher = Object.assign(Object.create(null), da);   // absichtlich doppelte Fotos in einem Ereignis bleiben doppelt
      x.fotos.forEach(function (f) {
        if (vorher[f.datei]) { if (!vorher[f.datei].text) vorher[f.datei].text = f.text; return; }
        var neu = kopie(f); neu.um = am; delete neu.stand;   // für den Abgleich: hierher verschoben
        da[f.datei] = da[f.datei] || neu; e.fotos.push(neu);
      });
    });
    e.geaendert = am;
    return e;
  }
  function uhr(m) { m = ((m % 1440) + 1440) % 1440; return ("0" + Math.floor(m / 60)).slice(-2) + ":" + ("0" + m % 60).slice(-2); }
  // Wo ein Ereignis am ehesten zu teilen ist: vor dem Foto nach der längsten Pause → { ab, von, bis } (Uhrzeiten laut Kamera) oder null
  function teilstelle(fotos) {
    var best = null, pause = 0;
    for (var i = 1; i < fotos.length; i++) {
      var a = fotos[i - 1].zeit, b = fotos[i].zeit;
      if (!istAufnahmezeit(a) || !istAufnahmezeit(b)) continue;
      var p = Date.parse(b + "Z") - Date.parse(a + "Z");
      if (p > pause) { pause = p; best = { ab: i, von: a.slice(11, 16), bis: b.slice(11, 16) }; }
    }
    return best;
  }
  // Ereignis vor dem Foto Nummer ab teilen → [erster Teil (gleiche Kennung), zweiter Teil (neu)]; das übergebene bleibt unverändert.
  // Titel, Text und Sterne bleiben beim ersten Teil. Jeder Teil bekommt als „von“ die Aufnahmezeit seines frühesten und als „bis“
  // die seines spätesten Fotos (Mario nach dem Handy-Test, 20.12.2026); kennt kein Foto eines Teils seine Zeit, bleibt es, wie es war,
  // ohne dass sich die Teile überschneiden. verschiebung: Uhr der Fotos → Bordzeit.
  function teilen(ereignis, ab, verschiebung) {
    var am = jetzt(), a = kopie(ereignis), b = neuesEreignis(ereignis.art);
    // früheste und späteste Aufnahme nach dem ganzen Zeitpunkt (so stimmt es auch über Mitternacht), dann als Bordzeit
    var spanne = function (fotos) {
      var z = fotos.map(function (f) { return f.zeit; }).filter(istAufnahmezeit).sort();
      if (!z.length) return null;
      var von = zeitVerschieben(z[0].slice(11, 16), verschiebung), bis = zeitVerschieben(z[z.length - 1].slice(11, 16), verschiebung);
      return { zeit: von, ende: bis === von ? "" : bis };
    };
    b.ort = kopie(a.ort);
    b.fotos = a.fotos.splice(ab);
    b.fotos.forEach(function (f) { f.um = am; delete f.stand; });
    if (typeof a.geplant === "boolean") a.geplant = false;
    var sa = spanne(a.fotos), sb = spanne(b.fotos);
    if (sb) { b.zeit = sb.zeit; b.ende = sb.ende; }
    if (sa) { a.zeit = sa.zeit; a.ende = sa.ende; }
    else if (sb && a.ende > b.zeit) a.ende = a.zeit && a.zeit < b.zeit ? b.zeit : "";   // die Teile überschneiden sich nicht
    a.geaendert = b.geaendert = am;
    return [a, b];
  }
  // Ereignis „Freie Zeit“ des Tages (nie geplant gewesen), sonst null
  function freieZeit(tag) {
    return ((tag && tag.ereignisse) || []).filter(function (e) { return e.titel === FREIE_ZEIT && typeof e.geplant !== "boolean"; })[0] || null;
  }

  // Steht in der Reise schon etwas, das verloren gehen könnte?
  function hatInhalt(reise) {
    return !!reise && (!!(reise.einleitung || reise.schluss) || (reise.tage || []).some(tagHatInhalt));
  }
  // ---- Sicherung (Karte #192) ----
  // merker: { am: Zeitpunkt der letzten Sicherung, stand: `geaendert` der gesicherten Reise } oder nichts; geaendert: Stand jetzt.
  // → { gesichert, erinnern (Zeile auch außerhalb von „Fertigstellen“: noch nie oder seit mindestens einem Kalendertag nicht), text }
  function sicherungsLage(merker, geaendert, heute) {
    var am = merker && merker.am ? new Date(merker.am) : null;
    if (!am || isNaN(am)) return { gesichert: false, erinnern: true, text: "Noch nicht gesichert" };
    var tagNull = function (d) { return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()); };
    var n = Math.max(0, Math.round((tagNull(heute || new Date()) - tagNull(am)) / 86400000));
    var wann = n === 0 ? "heute" : n === 1 ? "gestern" : "vor " + n + " Tagen";
    if (String(geaendert || "") <= String(merker.stand || "")) return { gesichert: true, erinnern: false, text: "✓ Alles gesichert (" + wann + ")" };
    return { gesichert: false, erinnern: n > 0, text: "Letzte Sicherung " + wann + ", seitdem gibt es Neues" };
  }
  function alleFotos(reise) {
    var liste = [];
    (reise.tage || []).forEach(function (t) {
      (t.ereignisse || []).forEach(function (e) { (e.fotos || []).forEach(function (f) { liste.push({ foto: f, ereignis: e, tag: t }); }); });
    });
    return liste;
  }
  // mitOriginal: auch die unbearbeiteten Fassungen bearbeiteter Fotos (fürs Reisepaket, nicht für den Reisebericht)
  function mediendateien(reise, mitOriginal) {
    var s = {};
    alleFotos(reise).forEach(function (x) {
      s[x.foto.datei] = true; if (x.foto.video) s[x.foto.video] = true;
      if (mitOriginal && x.foto.original) s[x.foto.original] = true;
      if (mitOriginal && x.foto.quelle) s[x.foto.quelle] = true;      // gesicherter Video-Ausschnitt: im Reisepaket, nicht im Reisebericht
    });
    if (istMediendatei(reise.titelbild)) s[reise.titelbild] = true;
    return Object.keys(s).sort();
  }

  // Stationen für die Karte in Reihenfolge der Reise: Tagesorte und Ereignisorte mit Koordinaten.
  // Liegen zwei aufeinanderfolgende Stationen fast am selben Punkt, wird nur die erste gezeigt.
  function stationen(reise) {
    var liste = [];
    (reise.tage || []).forEach(function (t, ti) {
      var punkte = [];
      if (!tagGeplant(t) && hatKoordinaten(t.ort)) punkte.push({ lat: t.ort.lat, lon: t.ort.lon, name: t.ort.name || t.titel, tag: ti, datum: t.datum, art: "tag", anreise: t.anreise || "", route: t.route || null });
      erlebt(ereignisseSortiert(t)).forEach(function (e) {
        if (hatKoordinaten(e.ort)) punkte.push({ lat: e.ort.lat, lon: e.ort.lon, name: e.ort.name || e.titel, tag: ti, datum: t.datum, art: "ereignis", ereignis: e.id, anreise: e.anreise || "", route: e.route || null });
      });
      punkte.forEach(function (p) {
        var l = liste[liste.length - 1];
        if (l && Math.abs(l.lat - p.lat) < 0.0005 && Math.abs(l.lon - p.lon) < 0.0005) { if (!l.name && p.name) l.name = p.name; return; }
        liste.push(p);
      });
    });
    return liste;
  }

  function zahlen(reise) {
    var e = 0, f = 0, orte = {};
    (reise.tage || []).forEach(function (t) {
      e += (t.ereignisse || []).length;
      (t.ereignisse || []).forEach(function (x) { f += (x.fotos || []).length; });
      if (t.ort && t.ort.name) orte[t.ort.name.toLowerCase()] = true;
    });
    return { tage: (reise.tage || []).length, ereignisse: e, fotos: f, orte: Object.keys(orte).length };
  }

  // Hinweise vor dem Veröffentlichen. art: "fehler" (so geht es nicht), "warnung", "hinweis".
  function pruefliste(reise) {
    var l = [], z = zahlen(reise);
    if (!reise.titel.trim()) l.push({ art: "fehler", text: "Die Reise hat noch keinen Titel.", ziel: "reise" });
    if (!istDatum(reise.von)) l.push({ art: "fehler", text: "Der Zeitraum der Reise fehlt.", ziel: "reise" });
    if (!z.ereignisse) l.push({ art: "warnung", text: "Es gibt noch kein Ereignis.", ziel: "tage" });
    (reise.tage || []).forEach(function (t, i) {
      if (tagGeplant(t)) l.push({ art: "hinweis", text: "Tag " + (i + 1) + " (" + datumText(t.datum, true) + ") ist noch geplant: Überschrift, Ort und Text stehen erst nach dem Abhaken im Reisebericht.", ziel: "tag", tag: i });
      var g = (t.ereignisse || []).length - erlebt(t.ereignisse).length;
      if (g) l.push({ art: "hinweis", text: "Tag " + (i + 1) + " (" + datumText(t.datum, true) + "): " + (g === 1 ? "1 Ereignis ist" : g + " Ereignisse sind") + " noch geplant und " + (g === 1 ? "steht" : "stehen") + " nicht im Reisebericht.", ziel: "tag", tag: i });
    });
    if (!reise.titelbild && z.fotos) l.push({ art: "hinweis", text: "Noch kein Titelbild gewählt. Ohne Wahl nimmt der Reisebericht das erste Foto.", ziel: "reise" });
    if (!z.fotos) l.push({ art: "hinweis", text: "Die Reise hat noch keine Fotos.", ziel: "tage" });
    (reise.tage || []).forEach(function (t, i) {
      var n = "Tag " + (i + 1) + " (" + datumText(t.datum, true) + ")";
      if (!tagHatInhalt(t)) l.push({ art: "hinweis", text: n + " ist noch leer.", ziel: "tag", tag: i });
      // eine Zeile je Tag, mit Uhrzeit und Ort der Ereignisse, damit man sie findet (Karte #171, B25)
      var ohne = ereignisseSortiert(t).filter(function (e) { return !e.titel.trim(); });
      var wo = ohne.map(function (e) { return [e.zeit ? e.zeit + " Uhr" : "", e.ort && e.ort.name].filter(Boolean).join(" "); }).filter(Boolean);
      if (ohne.length) l.push({ art: "warnung", text: n + ": " + (ohne.length === 1 ? "Ein Ereignis hat" : ohne.length + " Ereignisse haben") + " keinen Titel" +
        (wo.length ? " (" + wo.slice(0, 4).join(", ") + (wo.length > 4 ? " …" : "") + ")" : "") + ".", ziel: "tag", tag: i });
    });
    if (stationen(reise).length < 2 && z.tage > 1) l.push({ art: "hinweis", text: "Für die Karte braucht es mindestens zwei Orte mit Position.", ziel: "karte" });
    return l;
  }

  // Getrennte Angaben eines Ereignisses oder Tages für Imagiclique (Karte #77, Schnittstelle imagiclique/docs/technik/android.md):
  // JSON { v: 1, titel, text, datum, ort, lat, lon } für die Zusatzangabe de.imagicosmos.extra.EREIGNIS. Dieselben Grenzen wie
  // ereignisLesen() in Imagiclique (Titel und Ort 120, Text 2000 Zeichen), so bleibt es weit unter 20 000. Leere Angaben fehlen;
  // ohne irgendeine Angabe "" (dann nichts mitschicken).
  // jeFoto (Karte #94, freiwillig): je Datei in der Reihenfolge der Übergabe die Angaben ihres Ereignisses ({ titel, text, datum, ort })
  // oder null. Stammen die Fotos aus mindestens zwei Ereignissen, kommen dazu `ereignisse` (jedes einmal) und `fotos` (je Datei die
  // Nummer darin oder null). `v` bleibt 1: Imagiclique verwirft alles andere, ältere Fassungen übergehen die neuen Felder.
  // Passt es nicht unter 20 000 Zeichen, werden die Texte je Ereignis gekürzt, notfalls fehlen die beiden Felder.
  var WEITER_GRENZE = 20000;
  function weitergabeAngaben(a, jeFoto) {
    a = a || {};
    var kurz = function (s, max, zeile) { s = String(s == null ? "" : s).replace(/\r\n?/g, "\n").trim(); if (zeile) s = s.replace(/\s*\n\s*/g, " "); return s.slice(0, max); };
    var angaben = function (x, textMax) {
      var d = {}, titel = kurz(x.titel, 120, true), text = kurz(x.text, textMax), ort = x.ort || {}, name = kurz(ort.name, 120, true);
      if (titel) d.titel = titel;
      if (text) d.text = text;
      if (istDatum(x.datum)) d.datum = x.datum;
      if (name) d.ort = name;
      if (hatKoordinaten(ort)) { d.lat = ort.lat; d.lon = ort.lon; }
      return d;
    };
    var d = Object.assign({ v: 1 }, angaben(a, 2000));
    var liste = [], nummern = Array.isArray(jeFoto) ? jeFoto.map(function (e) {
      if (!e || typeof e !== "object") return null;
      var i = liste.indexOf(e);
      if (i < 0) { liste.push(e); i = liste.length - 1; }
      return i;
    }) : [];
    if (liste.length >= 2) {
      var maxe = [2000, 1000, 500, 200, 0];
      for (var k = 0; k < maxe.length; k++) {
        var mit = Object.assign({}, d, { ereignisse: liste.map(function (e) { return angaben(e, maxe[k]); }), fotos: nummern });
        var s = JSON.stringify(mit);
        if (s.length <= WEITER_GRENZE) return s;
      }
    }
    return Object.keys(d).length > 1 ? JSON.stringify(d) : "";
  }
  // Titel und Text aus mehreren Ereignissen (Status beim Tag, wenn der Tag selbst keinen Titel und Text hat; Mario, 3.12.2026,
  // Handy-Test 0.1.141): Titel verbunden mit „ · “, Texte nacheinander mit Leerzeile; gleiche und leere nur einmal bzw. gar nicht
  // ersatz (Karte #154): Haben bei mehreren nicht alle einen Titel, stünde der eines einzelnen über allen Fotos; dann gilt ersatz (Ort oder Datum des Tages)
  function texteAusEreignissen(liste, ersatz) {
    var titel = [], text = [], ohne = (liste || []).length > 1 && liste.some(function (e) { return !e || !String(e.titel == null ? "" : e.titel).trim(); });
    (liste || []).forEach(function (e) {
      if (!e) return;
      var t = String(e.titel == null ? "" : e.titel).trim(), x = String(e.text == null ? "" : e.text).trim();
      if (t && titel.indexOf(t) < 0) titel.push(t);
      if (x && text.indexOf(x) < 0) text.push(x);
    });
    return { titel: ohne && ersatz ? ersatz : titel.join(" · "), text: text.join("\n\n") };
  }
  // Ort eines Ereignisses für Status und Weitergabe: sein eigener, sonst der des Tages
  function ortVon(e, t) { return e && e.ort && (e.ort.name || hatKoordinaten(e.ort)) ? e.ort : (t && t.ort) || ortLeer(); }

  var api = {
    weitergabeAngaben: weitergabeAngaben, ortVon: ortVon, texteAusEreignissen: texteAusEreignissen, herkunft: herkunft,
    hatInhalt: hatInhalt, sicherungsLage: sicherungsLage,
    FORMAT: FORMAT, VERSION: VERSION, STAMM: STAMM, einwilligungSetzen: einwilligungSetzen, einwilligungenStandSauber: einwilligungenStandSauber, gesichtswahlSauber: gesichtswahlSauber, gesichtswahlSetzen: gesichtswahlSetzen, passwortGesetzt: passwortGesetzt,
    jetzt: jetzt, neueId: neueId, istDatum: istDatum, istZeit: istZeit, datumPlus: datumPlus, tageZwischen: tageZwischen,
    datumsliste: datumsliste, wochentag: wochentag, datumText: datumText, zeitraumText: zeitraumText,
    ortLeer: ortLeer, hatKoordinaten: hatKoordinaten, koordinatenLesen: koordinatenLesen,
    neueReise: neueReise, neuerTag: neuerTag, neuesEreignis: neuesEreignis, tageAnpassen: tageAnpassen, tagHatInhalt: tagHatInhalt,
    ereignisseSortiert: ereignisseSortiert, pruefen: pruefen, istMediendatei: istMediendatei, istVideodatei: istVideodatei, alleFotos: alleFotos,
    bearbeitungSauber: bearbeitungSauber, schnittSauber: schnittSauber, bearbeitungIstStandard: bearbeitungIstStandard,
    erlebt: erlebt, ohneGeplante: ohneGeplante, geplantPassend: geplantPassend, zuordnungRegel: zuordnungRegel, zuordnungVorschlagen: zuordnungVorschlagen, zielFuer: zielFuer, istAufnahmezeit: istAufnahmezeit, fotoPos: fotoPos, stopps: stopps, imZeitraum: imZeitraum, zeitraumPassend: zeitraumPassend, zusammenlegen: zusammenlegen, teilstelle: teilstelle, teilen: teilen, tagMitPlan: tagMitPlan, freieZeit: freieZeit, FREIE_ZEIT: FREIE_ZEIT, fotouhrSauber: fotouhrSauber, zeitVerschieben: zeitVerschieben, statusSauber: statusSauber, statusTagSauber: statusTagSauber, fotobuchSauber: fotobuchSauber, KARTENORTE: KARTENORTE, kartenorteSauber: kartenorteSauber, kartenorte: kartenorte, einwilligungenSauber: einwilligungenSauber, ohneFotos: ohneFotos, tagGeplant: tagGeplant,
    kilometerJeTag: kilometerJeTag, ausgaben: ausgaben, betragText: betragText, betragLesen: betragLesen,
    mediendateien: mediendateien, stationen: stationen, zahlen: zahlen, pruefliste: pruefliste
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  wurzel.ImagicruiseModell = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
