// Imagicruise – Studio-Oberfläche (PC und Handy). Kennt den Speicher nur über studio/speicher.js.
//
// Adressen:  #/                              Liste der Reisen
//            #/reise/<id>/<bereich>/<tag>    eine Reise; Bereiche: tage, reise, karte, fertig
// Bedienung: Knöpfe tragen data-a="<aktion>", Eingabefelder data-f="<wer>.<feld>" (wer: reise, tag, e, foto).
// Jede Änderung setzt den Zeitstempel "geaendert" (für den Abgleich) und speichert kurz darauf von selbst.
(function () {
  "use strict";
  var M = window.ImagicruiseModell, A = window.ImagicruiseAbgleich, Z = window.ImagicruiseZip, F = window.ImagicruiseFotos,
    P = window.ImagicruisePaket, B = window.ImagicruiseBild, O = window.ImagicosmosOrtsInfo, K = window.ImagicruiseKiHilfe, KI = window.ImagicosmosKi, V = window.ImagicosmosVideoSchnitt, Arten = window.ImagicruiseArten, Karte = window.ImagicruiseKarte;
  var speicher = window.ImagicruiseSpeicher.oeffnen(), amPc = speicher.art === "pc";
  // In der Android-App stellt die App dieses Objekt bereit (android/…/MainActivity.java, Klasse Bruecke); sonst gibt es es nicht.
  var APP = window.ImagicruiseApp || null;
  var BEISPIEL = "../beispiel/";
  var z = { fehler: [], reise: null, bereich: "tage", tag: 0, ereignis: null, urls: {}, timer: null, schreibt: null, offen: false, fotoZiel: null, exportOrdner: "" };

  function $(s) { return document.querySelector(s); }
  function esc(s) { return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }
  var ansicht = $("#ansicht");

  // ---------- Meldungen, Rückfragen, Fortschritt: Baustein „design“ (bausteine/design.js), gleich in allen Apps ----------
  var Design = window.ImagicosmosDesign;
  // art: "fehler", "gut" (grün) oder leer. Fehler merkt sich das Studio zum Nachsehen (Tests, Konsole).
  function melden(text, art, dauer) {
    if (art === "fehler") { z.fehler.push(new Date().toISOString().slice(11, 19) + " " + text); if (z.fehler.length > 20) z.fehler.shift(); }
    Design.melden(text, art === "gut" ? "ok" : art, dauer);
  }
  function fehlerMelden(e) { melden((e && e.message) || "Das hat nicht geklappt.", "fehler"); }

  // Rückfrage als Fenster. o: { ja: "Text des Knopfs", gefahr: true, eingabe: "Platzhalter", wert: "" }
  // Ergebnis: true/false, mit Eingabe der eingegebene Text oder null.
  function fragen(text, o) { return Design.fragen(text, Object.assign({ ja: "Ja" }, o)); }

  function arbeit(text, erledigt, gesamt) { Design.arbeit(text, erledigt, gesamt); }
  function arbeitEnde() { Design.arbeitEnde(); }

  function standZeigen(text, fehler) {
    var s = $("#stand");
    s.innerHTML = text ? esc(text).replace(/^(.*?)( ?[✓…!])$/, '<span class="stand-wort">$1</span>$2') : "";
    s.classList.toggle("fehler", !!fehler);
    // Passt der Schriftzug nicht mehr daneben (kleines Handy, große Schrift), bleibt nur das Zeichen stehen (Karte #171, B27)
    var w = document.querySelector(".kopf .im-kopf-wort");
    s.classList.remove("kurz");
    if (text && w && w.scrollWidth > w.clientWidth + 1) s.classList.add("kurz");
  }

  // ---------- Fotos anzeigen ----------
  // Jedes Foto wird einmal aus dem Speicher geholt und bekommt eine Adresse im Browser (gilt, bis die Reise geschlossen wird).
  function bildUrl(datei, reiseId) {
    var id = reiseId || (z.reise && z.reise.id), k = id + "/" + datei;
    if (!z.urls[k]) {
      z.urls[k] = speicher.medium(id, datei).then(function (b) { return b ? URL.createObjectURL(b) : ""; }).catch(function () { return ""; });
    }
    return z.urls[k];
  }
  // Das Foto, wie es im Reisebericht erscheint (Karte #178): Sind einzelne Gesichter gewählt, eine unscharfe Kopie, sonst das Foto selbst.
  // Für Fotoliste, großes Foto, Tage, Vorschau und Status; gespeichert bleibt das Original. Gelingt die Kopie nicht, kommt kein Bild statt des scharfen.
  function unscharfeGesichter(datei) { return ((z.reise && z.reise.gesichtswahl && z.reise.gesichtswahl[datei]) || []).filter(function (g) { return g.an; }); }
  // → Promise<Blob|null>; lehnt ab, wenn sich die Gesichter nicht unscharf machen lassen
  function berichtMedium(datei) {
    var an = unscharfeGesichter(datei);
    return speicher.medium(z.reise.id, datei).then(function (b) {
      if (!b || !an.length) return b;
      return window.ImagicosmosBildBearbeitung.verpixelnBlob(b, an, { maxSeite: 1920 }).then(function (r) { return r.blob; });
    });
  }
  function berichtUrl(datei) {
    var id = z.reise && z.reise.id, an = unscharfeGesichter(datei);
    if (!an.length) return bildUrl(datei);
    var k = id + "/" + datei + "#" + JSON.stringify(an);
    if (!z.urls[k]) {
      z.urls[k] = berichtMedium(datei).then(function (b) { return b ? URL.createObjectURL(b) : ""; }).catch(function () { return ""; });
    }
    return z.urls[k];
  }
  function urlsFreigeben() {
    var alt = z.urls;
    z.urls = {};
    // erst freigeben, wenn die alte Ansicht weg ist: sonst lädt ein Bild darin noch eine Adresse, die es nicht mehr gibt
    setTimeout(function () { Object.keys(alt).forEach(function (k) { alt[k].then(function (u) { if (u) URL.revokeObjectURL(u); }); }); }, 2000);
  }
  function bild(datei, alt, reiseId) {
    return '<img data-datei="' + esc(datei) + '"' + (reiseId ? ' data-reise="' + esc(reiseId) + '"' : "") + ' alt="' + esc(alt || "") + '" src="data:," loading="lazy">';
  }
  function bildImBericht(datei, alt) { return bild(datei, alt).replace("<img ", '<img data-bericht="1" '); }
  function bilderLaden(wurzel) {
    Array.prototype.forEach.call((wurzel || document).querySelectorAll("img[data-datei]"), function (im) {
      var datei = im.dataset.datei, id = im.dataset.reise;
      im.removeAttribute("data-datei");
      (im.dataset.bericht ? berichtUrl(datei) : bildUrl(datei, id)).then(function (u) { if (u) im.src = u; });
    });
  }

  // ---------- Speichern ----------
  function stempel(was) {
    var t = M.jetzt();
    if (was === "stamm") z.reise.stamm_geaendert = t;
    else if (was === "tag") tag().geaendert = t;
    else if (was === "e" && z.ereignis) z.ereignis.geaendert = t;
    z.reise.geaendert = t;
    speichernBald();
  }
  function speichernBald() {
    z.offen = true;
    standZeigen("Speichert …");
    clearTimeout(z.timer);
    z.timer = setTimeout(speichernJetzt, 700);
  }
  function speichernJetzt() {
    clearTimeout(z.timer);
    if (!z.reise || !z.offen) return z.schreibt || Promise.resolve();
    z.offen = false;
    var stand = z.reise;
    z.schreibt = (z.schreibt || Promise.resolve()).then(function () { return speicher.speichern(stand); }).then(function () {
      if (!z.offen) standZeigen("Gespeichert ✓");
    }, function (e) {
      z.offen = true;
      standZeigen("Nicht gespeichert!", true);
      fehlerMelden(e);
    });
    return z.schreibt;
  }
  document.addEventListener("visibilitychange", function () { if (document.hidden) speichernJetzt(); });
  window.addEventListener("pagehide", speichernJetzt);

  // ---------- Wege ----------
  function tag() { return z.reise.tage[z.tag]; }
  function adresse(bereich, nr) {
    return "#/reise/" + z.reise.id + "/" + (bereich || z.bereich) + ((bereich || z.bereich) === "tage" ? "/" + ((nr != null ? nr : z.tag) + 1) : "");
  }
  function weg() {
    var m = location.hash.match(/^#\/reise\/([a-z0-9-]+)(?:\/(tage|reise|karte|fertig))?(?:\/(\d+))?$/);
    if (!m) return reiseSchliessen().then(liste);
    var bereich = m[2] || "tage", nr = m[3] ? +m[3] - 1 : null;
    var bereit = z.reise && z.reise.id === m[1] ? Promise.resolve() : reiseSchliessen().then(function () { return speicher.laden(m[1]); }).then(function (r) {
      z.reise = r; z.tag = 0; z.exportOrdner = ""; z.berichtPersonen = "";
      // am Handy unterwegs: gleich den heutigen Tag zeigen
      var heute = new Date(), h = heute.getFullYear() + "-" + ("0" + (heute.getMonth() + 1)).slice(-2) + "-" + ("0" + heute.getDate()).slice(-2);
      r.tage.forEach(function (t, i) { if (t.datum === h) z.tag = i; });
      standZeigen("");
    });
    return bereit.then(function () {
      z.bereich = bereich;
      if (nr != null) z.tag = nr;
      z.tag = Math.max(0, Math.min(z.tag, z.reise.tage.length - 1));
      zeichneReise(true);
      geteiltAnbieten();
    }).catch(function (e) { fehlerMelden(e); location.hash = "#/"; });
  }
  function reiseSchliessen() {
    return speichernJetzt().then(function () { z.reise = null; z.ereignis = null; urlsFreigeben(); standZeigen(""); kopfOrt(""); });
  }
  window.addEventListener("hashchange", weg);
  // Die Reiter kleben direkt unter dem Kopf; der wächst mit der Systemschrift.
  if (window.ResizeObserver) new ResizeObserver(function () {
    document.documentElement.style.setProperty("--kopfhoehe", $(".kopf").getBoundingClientRect().height + "px");
  }).observe($(".kopf"), { box: "border-box" });

  // ---------- Welche Fassung läuft? ----------
  // Web-App und Android-App: beim Bauen nach fassung.js geschrieben. PC: vom Studio-Server in der Seite vermerkt.
  // Beispiel: „Imagicruise 0.1.87 · 17.11.2026 16:40 (4f1311d) · Android-App“
  function pcAngaben() {
    try { return JSON.parse(document.querySelector('meta[name="imagicruise-studio"]').content) || {}; } catch (e) { return {}; }
  }
  // nur die Nummer, z. B. „0.1.87“. Android-App: aus der App selbst (versionName), damit der Vergleich mit version.json stimmt
  function fassungNummer() {
    if (APP && APP.fassung) { try { var a = APP.fassung(); if (a) return a; } catch (e) { /* weiter unten */ } }
    return (amPc ? pcAngaben().version : (window.ImagicruiseFassung || {}).fassung) || "";
  }
  // Versionsangabe für „Über“ und die Zeile unter der Liste der Reisen: Nummer, Zeitpunkt des Baus, Commit
  function fassungAngaben() {
    var f = window.ImagicruiseFassung || {}, pc = amPc ? pcAngaben() : {};
    return { nummer: fassungNummer(), datum: (amPc ? pc.datum : f.datum) || "", stand: (amPc ? pc.stand : f.stand) || "" };
  }
  // Betrieb: am PC „PC“, sonst wie der Baustein ueber („im Browser“, „als App installiert“, „Android-App“)
  function betriebText() {
    if (amPc) return "PC";
    var U = window.ImagicosmosUeber, installiert = !!(window.matchMedia && matchMedia("(display-mode: standalone)").matches);
    return U ? U.betriebText({ android: !!APP, installiert: installiert }) : (APP ? "Android-App" : "im Browser");
  }
  // Zeile unter der Liste der Reisen, gleiches Format wie in allen Apps (Baustein ueber)
  function fassungText() {
    var U = window.ImagicosmosUeber;
    return U ? U.versionsZeile("Imagicruise", fassungAngaben(), betriebText()) : "Imagicruise " + (fassungNummer() || "lokale Testfassung");
  }

  // ---------- Liste der Reisen ----------
  function liste() {
    return speicher.liste().then(function (reisen) {
      var h = '<div class="seite"><div class="seitenkopf"><h1>Meine Reisen</h1><div class="knoepfe">' +
        '<button type="button" class="ds-knopf" data-a="neu">+ Neue Reise</button>' +
        '<button type="button" class="ds-knopf ds-zweit" data-a="paket-einlesen">Reise-Datei öffnen</button>' +
        (AM_GROSSEN || reisen.length ? '<button type="button" class="ds-knopf ds-zweit" data-a="pcweg">' + PCWEG + "</button>" : "") + "</div></div>";
      h += geteiltHinweis();
      h += '<p class="hinweis">' + (amPc ? "Die Reisen liegen auf diesem PC im Ordner <b>" + esc(speicher.ordner) + "</b>."
        : "Die Reisen liegen nur auf diesem Gerät, im Speicher " + (APP ? "der App" : "des Browsers") + ". Sichere sie zwischendurch als Datei (in der Reise unter „Fertigstellen“)." + (AM_GROSSEN ? "" : " Auf den PC kommen sie mit „Auf den PC holen“.")) + "</p>";
      if (!reisen.length) {
        h += '<div class="kasten leer-zustand"><div class="gross" aria-hidden="true">🧭</div><h2>Noch keine Reise</h2>' +
          '<p class="leise">Lege deine erste Reise an: Titel und Zeitraum genügen. Für jeden Tag der Reise entsteht dann eine Seite, auf der du Ereignisse und Fotos sammelst.</p>' +
          '<div class="knoepfe"><button type="button" class="ds-knopf" data-a="neu">+ Neue Reise</button>' +
          '<button type="button" class="ds-knopf ds-zweit" data-a="beispiel">Beispielreise ansehen</button></div></div>';
      } else {
        h += '<div class="reisen">' + reisen.map(function (r) {
          return '<button type="button" class="reisekarte" data-a="oeffnen" data-id="' + esc(r.id) + '"><span class="bild">' +
            (r.titelbild ? bild(r.titelbild, "", r.id) : "<span aria-hidden=\"true\">🧭</span>") + '</span><span class="inhalt"><b>' + esc(r.titel || "Reise ohne Titel") + "</b>" +
            '<span class="leise klein-text">' + esc(M.zeitraumText(r.von, r.bis) || "ohne Zeitraum") + "</span>" +
            '<span class="leise klein-text">' + r.tage + (r.tage === 1 ? " Tag" : " Tage") + " · " + r.ereignisse + (r.ereignisse === 1 ? " Ereignis" : " Ereignisse") + " · " + r.fotos + (r.fotos === 1 ? " Foto" : " Fotos") + "</span>" + sicherungListe(r) + "</span></button>";
        }).join("") + "</div>" + '<p class="klein-text leise"><button type="button" class="ds-knopf ds-klein ds-zweit" data-a="beispiel">Beispielreise ansehen</button></p>';
      }
      ansicht.innerHTML = h + '<p class="fassung klein-text leise">' + esc(fassungText()) + "</p>" +
        (amPc && speicher.neustart ? '<p class="klein-text"><button type="button" class="ds-knopf ds-klein ds-zweit" data-a="neustart">Imagicruise neu starten</button></p>' : "") + "</div>";
      // Am iPhone/iPad in Safari (nicht installiert): Karte „Zuerst auf den Home-Bildschirm“ ganz oben (Karte #191, Baustein menue)
      if (menue && !amPc && !APP) menue.iosHinweis(ansicht.querySelector(".seite"), reisen.length ? {
        zusatz: "Hast du hier schon eine eigene Reise angelegt? Speichere sie vorher in der Reise unter „Fertigstellen“ als Datei und öffne sie in der installierten App mit „Reise-Datei öffnen“."
      } : null);
      bilderLaden(ansicht);
      rahmenReisen = reisen.length;
      rahmenNachziehen();
      rollen(0);
      rundgangVielleicht("liste");
    }).catch(function (e) {
      ansicht.innerHTML = '<div class="seite"><p class="hinweis warn">' + esc((e && e.message) || "Die Reisen konnten nicht geladen werden.") + "</p></div>";
    });
  }

  function neueReiseFragen() {
    var d = $("#frage"), heute = new Date().toISOString().slice(0, 10);
    d.innerHTML = '<form method="dialog"><h2>Neue Reise</h2>' +
      zeile("Titel", "", "", "z. B. Westliches Mittelmeer 2026", { id: "neu-titel", attribute: { required: "required" } }) +
      '<label class="feld"><span>Art der Reise</span><select id="neu-art">' + Arten.REISEARTEN.map(function (a) { return '<option value="' + a.id + '">' + esc(a.name) + "</option>"; }).join("") + "</select></label>" +
      '<div class="felder zwei"><label class="feld"><span>Erster Tag</span><input type="date" id="neu-von" value="' + heute + '" required></label>' +
      '<label class="feld"><span>Letzter Tag</span><input type="date" id="neu-bis" value="' + heute + '" required></label></div>' +
      '<p class="klein-text leise">Den Zeitraum kannst du später ändern. Für jeden Tag entsteht eine eigene Seite.</p>' +
      '<div class="knoepfe"><button type="button" class="ds-knopf ds-zweit" id="frage-nein">Abbrechen</button><button type="submit" class="ds-knopf" value="ja">Reise anlegen</button></div></form>';
    $("#frage-nein").onclick = function () { d.close("nein"); };
    $("#neu-von").onchange = function () { if ($("#neu-bis").value < this.value) $("#neu-bis").value = this.value; };
    d.returnValue = "nein";
    d.onclose = function () {
      if (d.returnValue !== "ja") return;
      var von = $("#neu-von").value, bis = $("#neu-bis").value;
      if (!M.istDatum(von)) { melden("Bitte den ersten Tag der Reise angeben.", "fehler"); return; }
      if (!M.istDatum(bis) || bis < von) bis = von;
      if (M.tageZwischen(von, bis) > 365) { melden("Eine Reise kann höchstens ein Jahr dauern.", "fehler"); return; }
      var r = M.neueReise({ titel: $("#neu-titel").value.trim(), art: $("#neu-art").value, von: von, bis: bis });
      speicher.speichern(r).then(function () { location.hash = "#/reise/" + r.id + "/tage/1"; }).catch(fehlerMelden);
    };
    d.showModal();
    $("#neu-titel").focus();
  }

  // ---------- Eine Reise ----------
  function reiter() {
    var namen = { tage: "Tage", reise: "Reise", karte: "Karte", fertig: "Fertigstellen" };
    return '<nav class="reiter" aria-label="Bereiche der Reise"><a class="zurueck" href="#/" aria-label="Zur Liste der Reisen">←<span class="zurueck-wort"> Reisen</span></a>' +
      Object.keys(namen).map(function (b) {
        return '<a href="' + adresse(b) + '"' + (b === z.bereich ? ' aria-current="page"' : "") + ">" + namen[b] + "</a>";
      }).join("") + "</nav>";
  }
  function zeichneReise(nachOben) {
    var y = rollY(), bereiche = { tage: tageBereich, reise: reiseBereich, karte: kartenBereich, fertig: fertigBereich };
    kopfOrt(z.reise.titel || "Reise ohne Titel");
    if (z.route) { z.route.stopp(); z.route = null; }
    ansicht.innerHTML = reiter() + '<div class="seite">' + sicherungZeile(z.bereich === "fertig") + bereiche[z.bereich]() + "</div>";
    bilderLaden(ansicht);
    var karte = ansicht.querySelector("#studio-karte");
    if (karte) { z.karteSteuerung = Karte.bedienen(karte, kartenOptionen(M.stationen(z.reise))); if (z.punkteZiehen) punkteZiehenAn(karte); if (ortTippenZiel()) ortTippenAn(karte); }
    var offen = ansicht.querySelector(".reiter [aria-current]");
    if (offen) { var leiste = offen.parentNode; leiste.scrollLeft = offen.offsetLeft - (leiste.clientWidth - offen.offsetWidth) / 2; }
    var an = ansicht.querySelector(".tagesleiste .an");
    if (an) an.parentNode.scrollLeft = an.offsetLeft - an.parentNode.clientWidth / 2 + an.clientWidth / 2;
    rahmenNachziehen();
    rollen(nachOben ? 0 : y);
    rundgangVielleicht(z.bereich);
  }

  function auswahl(liste, wert, mitZeichen) {
    return liste.map(function (a) {
      return '<option value="' + a.id + '"' + (a.id === wert ? " selected" : "") + ">" + (mitZeichen && a.zeichen ? a.zeichen + " " : "") + esc(a.name) + "</option>";
    }).join("");
  }

  // ----- Bereich „Tage“ -----
  function tagesleiste() {
    return '<div class="tagesleiste" role="tablist" aria-label="Tage der Reise">' + z.reise.tage.map(function (t, i) {
      return '<button type="button" role="tab" data-a="tag" data-nr="' + i + '" class="' + (i === z.tag ? "an" : "") + (M.tagHatInhalt(t) ? " voll" : "") + (M.tagGeplant(t) ? " geplant" : "") + '" aria-selected="' + (i === z.tag) + '">' +
        "<b>Tag " + (i + 1) + (M.tagGeplant(t) ? ' <span class="planmarke">Geplant</span>' : "") + "</b><span>" + esc(M.wochentag(t.datum).slice(0, 2) + " " + M.datumText(t.datum, true)) + (t.ort.name ? " · " + esc(t.ort.name) : "") + "</span></button>";
    }).join("") + "</div>";
  }
  // Kleine Karte mit der Position in der Mitte (Karte #157). Ohne Stationen gezeichnet, damit sie nie als Teil der Reisekarte zählt.
  function minikarte(o) {
    var svg = Karte.svg({ stationen: [], breite: 320, hoehe: 150, ansicht: { lat: o.lat, lon: o.lon, m: 70 }, titel: "Lage" }).replace('class="ik-karte"', 'class="ort-mini-svg"');
    return svg.replace(/<\/svg>\s*$/, '<circle class="ort-mini-punkt" cx="160" cy="75" r="7"/></svg>');
  }
  function ortfeld(wer) {
    var o = (wer === "tag" ? tag() : z.ereignis).ort, hat = M.hatKoordinaten(o);
    // Karte #157 (B6): Die gefundene Position zeigt eine kleine gezeichnete Karte (nichts aus dem Internet), die Zahlen stehen nur klein
    // darunter. Die beiden häufigen Wege stehen als Knöpfe da, die seltenen unter „Anders festlegen“.
    return '<div class="ortfeld" id="ort-' + wer + '">' +
      zeile("Ort", wer + ".ort.name", o.name, wer === "tag" ? "z. B. Barcelona" : "z. B. Sagrada Família", { id: "tf-ort-" + wer, diktat: "ersetzen", attribute: { enterkeyhint: "search" } }) +
      (hat ? '<div class="ort-lage"><div class="ort-minikarte" aria-hidden="true">' + minikarte(o) + "</div>" +
        '<span class="ort-pos">📍 Auf der Karte <span class="leise klein-text">' + String(o.lat.toFixed(4)).replace(".", ",") + " / " + String(o.lon.toFixed(4)).replace(".", ",") + "</span>" +
        '<button type="button" data-a="ort-weg" data-wer="' + wer + '" aria-label="Position entfernen">×</button></span></div>'
        : '<div class="ort-zeile"><span class="ort-ohne">Noch keine Position für die Karte.</span></div>') + '<div class="knoepfe ort-knoepfe">' +
      '<button type="button" class="ds-knopf ds-klein ds-zweit" data-a="ort-suchen" data-wer="' + wer + '">' + (hat ? "Neu suchen" : "Position suchen") + "</button>" +
      '<button type="button" class="ds-knopf ds-klein ds-zweit" data-a="ort-infos" data-wer="' + wer + '">Infos zum Ort</button>' +
      (wer === "e" && z.ereignis.fotos.length ? '<button type="button" class="ds-knopf ds-klein ds-zweit" data-a="sehens">Sehenswürdigkeiten in diesem Ausflug</button>' : "") +
      '<details class="ort-anders"><summary class="ds-knopf ds-klein ds-zweit">Anders festlegen</summary><div class="knoepfe">' +
      '<button type="button" class="ds-knopf ds-klein ds-zweit" data-a="ort-hier" data-wer="' + wer + '">Mein Standort</button>' +
      '<button type="button" class="ds-knopf ds-klein ds-zweit" data-a="ort-tippen" data-wer="' + wer + '">Auf der Karte antippen</button>' +
      '<button type="button" class="ds-knopf ds-klein ds-zweit" data-a="ort-eingeben" data-wer="' + wer + '">Koordinaten eingeben</button></div></details></div>' +
      '<div class="treffer" id="treffer-' + wer + '"></div></div>';
  }
  function ereigniskarte(e) {
    var a = Arten.ereignisart(e.art), n = e.fotos.length;
    return '<li><button type="button" class="ereignis' + (e.geplant ? " geplant" : "") + '" data-a="ereignis" data-id="' + esc(e.id) + '"><span class="zeichen" aria-hidden="true">' + a.zeichen + "</span><span>" +
      '<span class="kopfzeile">' + (e.geplant ? '<span class="planmarke">Geplant</span>' : "") + (e.zeit ? "<b>" + esc(e.zeit) + (e.ende ? " – " + esc(e.ende) : "") + " Uhr</b>" : "") + "<span>" + esc(a.name) + "</span>" +
      (e.ort.name ? "<span>📍 " + esc(e.ort.name) + "</span>" : "") + (e.bewertung ? "<span>" + "★".repeat(e.bewertung) + "</span>" : "") + "</span>" +
      (e.titel ? '<span class="titel">' + esc(e.titel) + "</span>" : '<span class="titel fehlt">Noch ohne Titel – antippen zum Ergänzen</span>') +
      (e.text ? '<span class="auszug">' + esc(e.text) + "</span>" : "") +
      (n ? '<span class="streifen">' + e.fotos.slice(0, 5).map(function (f) { return bildImBericht(f.datei, f.text); }).join("") + (n > 5 ? '<span class="mehr">+' + (n - 5) + "</span>" : "") + "</span>" : "") +
      "</span></button>" + (e.geplant ? '<button type="button" class="ds-knopf ds-klein ds-zweit erlebt-knopf" data-a="erlebt" data-id="' + esc(e.id) + '" aria-label="' + esc(e.titel || "Ereignis") + ' als erlebt abhaken">✓ Erlebt</button>' : "") + "</li>";
  }
  function tageBereich() {
    var t = tag();
    if (!t) return '<div class="kasten leer-zustand"><h2>Die Reise hat noch keinen Zeitraum</h2><p class="leise">Trage im Bereich „Reise“ den ersten und den letzten Tag ein.</p>' +
      '<a class="ds-knopf" href="' + adresse("reise") + '">Zeitraum eintragen</a></div>';
    var ereignisse = M.ereignisseSortiert(t);
    // Karte #156 (B5): Am Handy stehen Ereignisse und Fotos oben, die Angaben zum Tag darunter zum Aufklappen. Am PC (ab 900 Punkten)
    // stehen beide nebeneinander und die Angaben sind offen. z.angabenOffen merkt, was der Nutzer zuletzt gewählt hat.
    var breit = window.matchMedia && matchMedia("(min-width:900px)").matches, offen = z.angabenOffen == null ? breit : z.angabenOffen;
    var kurz = [t.titel, t.ort && t.ort.name].filter(Boolean).join(" · ");
    return tagesleiste() + '<div class="tagkopf kasten"><button type="button" class="rund" data-a="tag" data-nr="' + (z.tag - 1) + '" aria-label="Vorheriger Tag"' + (z.tag ? "" : " disabled") + ">‹</button>" +
      '<div><div class="nr">Tag ' + (z.tag + 1) + " von " + z.reise.tage.length + "</div><h1>" + esc(M.wochentag(t.datum) + ", " + M.datumText(t.datum)) + "</h1></div>" +
      '<button type="button" class="rund" data-a="tag" data-nr="' + (z.tag + 1) + '" aria-label="Nächster Tag"' + (z.tag < z.reise.tage.length - 1 ? "" : " disabled") + ">›</button></div>" +
      '<div class="tag-raster">' +
      '<section class="kasten tag-ereignisse" aria-label="Ereignisse des Tages"><h2>Ereignisse <span class="leise klein-text">' + (ereignisse.length || "") + '</span></h2><div class="knoepfe">' +
      '<button type="button" class="ds-knopf" data-a="fotos-tag">Fotos zum Tag</button>' +
      '<button type="button" class="ds-knopf ds-zweit" data-a="ereignis-neu">+ Ereignis</button>' +
      '<button type="button" class="ds-knopf ds-zweit" data-a="status-tag">Als Status teilen</button>' +
      '<button type="button" class="ds-knopf ds-zweit" data-a="tag-ansehen">Tag ansehen</button></div>' + katalogHinweisHtml() +
      (ereignisse.length ? '<ol class="ereignisse">' + ereignisse.map(ereigniskarte).join("") + "</ol>"
        : '<p class="leise">Noch kein Ereignis. Ein Ereignis ist alles, was ihr an diesem Tag erlebt habt: eine Sehenswürdigkeit, ein Ausflug, ein Abendessen, ein Konzert.</p>' +
          '<p class="leise klein-text">Tipp: Über „Fotos zum Tag“ entstehen die Ereignisse von selbst – die Fotos werden nach Aufnahmezeit gebündelt.</p>') +
      "</section>" +
      '<details class="kasten tag-angaben" id="tag-angaben"' + (offen ? " open" : "") + '><summary><span class="ta-titel">Angaben zum Tag</span>' +
      '<span class="ta-kurz leise klein-text">' + esc(kurz || "Überschrift, Ort, Text, Ausgaben") + "</span></summary>" +
      '<div class="felder">' + zeile("Überschrift des Tages", "tag.titel", t.titel, "z. B. Ankunft in Barcelona") +
      '<label class="feld"><span>Art des Tages</span><select data-f="tag.art">' + auswahl(Arten.TAGESARTEN, t.art, true) + "</select></label>" + ortfeld("tag") +
      '' + textfeld("Was war heute?", "tag.text", t.text, "Ein paar Sätze zum Tag: Wetter, Stimmung, was euch aufgefallen ist.") +
      '<label class="feld"><span>Ausgaben des Tages (' + esc(M.ausgaben(z.reise).waehrung) + ')</span><input type="text" inputmode="decimal" data-f="tag.kosten" value="' + esc(M.betragText(t.kosten)) + '" placeholder="z. B. 45,50" autocomplete="off"></label></div>' +
      '<p class="tag-zahlen klein-text" id="tag-zahlen">' + tagZahlenText(t) + "</p>" +
      '<div class="planfeld" id="tag-plan">' + tagPlanHtml(t) + "</div>" +
      (tagAussen(t) ? '<p class="hinweis">Dieser Tag liegt außerhalb des Zeitraums der Reise. Er ist entstanden, weil du ein Foto von diesem Tag geholt hast.</p>' : "") +
      (tagAussen(t) || M.tagHatInhalt(t) ? '<div class="knoepfe tag-gefahr"><button type="button" class="ds-knopf ds-klein ds-zweit" data-a="tag-leeren">' + (tagAussen(t) ? "Tag löschen" : "Tag leeren") + "</button></div>" : "") +
      "</details></div>";
  }

  // Liegt der Tag außerhalb des Zeitraums der Reise? (So ein Tag entsteht, wenn ein Foto von einem anderen Tag eingelesen wird.)
  function tagAussen(t) { return !!t && M.istDatum(z.reise.von) && M.istDatum(z.reise.bis) && (t.datum < z.reise.von || t.datum > z.reise.bis); }
  // Leere Tage außerhalb des Zeitraums entfernen; der gezeigte Tag bleibt derselbe, wenn es ihn noch gibt
  function tageAufraeumen() {
    var jetzt = tag(), vorher = z.reise.tage.length;
    M.tageAnpassen(z.reise);
    var nr = z.reise.tage.indexOf(jetzt);
    z.tag = nr >= 0 ? nr : Math.max(0, Math.min(z.tag, z.reise.tage.length - 1));
    return vorher - z.reise.tage.length;
  }

  // ----- Ereignis bearbeiten -----
  function ereignisBlatt() {
    var e = z.ereignis, b = $("#blatt");
    b.innerHTML = '<div class="blatt-kopf"><h2 id="blatt-titel" tabindex="-1" autofocus>Ereignis</h2><button type="button" class="ds-knopf ds-klein ds-zweit" data-a="tag-ansehen" data-wer="e">Ereignis ansehen</button></div><div class="blatt-inhalt">' +
      '<div class="planfeld" id="e-plan"></div>' +
      '<div id="e-schritt"></div>' +
      zeile("Titel", "e.titel", e.titel, "z. B. Sagrada Família") +
      // Karte #188: Zeitraum vor den Fotos – mit „von“ und „bis“ finden passende Fotos von selbst hierher
      '<div class="e-zeitraum"><div class="felder zwei"><label class="feld"><span>Uhrzeit von</span><input type="time" data-f="e.zeit" value="' + esc(e.zeit) + '"></label>' +
      '<label class="feld"><span>bis</span><input type="time" data-f="e.ende" value="' + esc(e.ende) + '"></label></div>' +
      '<small class="leise">Mit „von“ und „bis“ kommen Fotos aus dieser Zeit in dieses Ereignis. Leer lassen geht auch.</small></div>' +
      // Karte #156 (B5): die Fotos stehen gleich unter dem Titel, die Knöpfe über der Liste
      '<div class="feld e-fotobereich"><span class="feldname" id="e-fotos-titel"></span>' +
      '<div class="knoepfe"><button type="button" class="ds-knopf" data-a="fotos-ereignis">+ Fotos hinzufügen</button>' +
      (V.kann() ? '<button type="button" class="ds-knopf ds-zweit" data-a="video-ereignis">+ Video</button>' : "") +
      '<button type="button" class="ds-knopf ds-zweit" data-a="status-ereignis">Als Status teilen</button></div>' + katalogHinweisHtml() +
      '<div class="fotoliste" id="e-fotos"></div>' +
      '<small class="leise">Fotos werden verkleinert gespeichert. Aufnahmeort und Kameradaten bleiben nicht im Bild.</small></div>' +
      '<div class="feld"><span class="feldname">Art</span><div class="arten" id="e-arten">' + Arten.EREIGNISARTEN.map(function (a) {
        return '<button type="button" data-a="e-art" data-art="' + a.id + '" class="' + (a.id === e.art ? "an" : "") + '" aria-pressed="' + (a.id === e.art) + '">' + a.zeichen + " " + esc(a.name) + "</button>";
      }).join("") + "</div></div>" +
      ortfeld("e") +
      '' + textfeld("Was habt ihr erlebt?", "e.text", e.text, "Erzähle, was ihr gesehen und erlebt habt.", "", true) +
      '<div class="feld"><span class="feldname">Wie war es?</span><div class="sterne-wahl" id="e-sterne"></div></div>' +
      (z.reise.tage.length > 1 ? '<label class="feld"><span>Gehört zu</span><select data-f="e.tag">' + z.reise.tage.map(function (t, i) {
        return '<option value="' + i + '"' + (i === z.tag ? " selected" : "") + ">Tag " + (i + 1) + " · " + esc(M.wochentag(t.datum).slice(0, 2) + " " + M.datumText(t.datum, true)) + "</option>";
      }).join("") + "</select></label>" : "") +
      '<div class="feld" id="e-umbau"></div>' +
      '</div><div class="blatt-fuss"><button type="button" class="ds-knopf ds-gefahr" data-a="e-loeschen">Löschen</button><button type="button" class="ds-knopf" data-a="blatt-zu">Fertig</button></div>';
    planZeichnen(); sterneZeichnen(); fotolisteZeichnen(); schrittZeichnen();
  }
  // Reiseplan: geplant oder erlebt (modell.js: geplant)
  // Kilometer und Ausgaben des Tages (Auftrag 42)
  function tagZahlenText(t) {
    var km = M.kilometerJeTag(z.reise)[z.reise.tage.indexOf(t)] || 0, a = M.ausgaben(z.reise);
    return "🧭 " + (km ? "<b>" + M.betragText(km) + " km</b> unterwegs (Luftlinie zwischen den Orten)" : "Noch keine Strecke – dafür brauchen die Orte eine Position.") +
      (typeof t.kosten === "number" ? " · 💶 <b>" + M.betragText(t.kosten) + " " + esc(a.waehrung) + "</b> ausgegeben" : "") +
      (a.tage > 1 ? " · Reise bisher: " + M.betragText(a.summe) + " " + esc(a.waehrung) : "");
  }
  // Ganzer Tag geplant (Auftrag 42)
  function tagPlanHtml(t) {
    return M.tagGeplant(t) ? "<span><b>Geplanter Tag.</b> Überschrift, Ort und Text stehen erst im Reisebericht und auf der Karte, wenn du ihn abhakst.</span>" +
      '<button type="button" class="ds-knopf ds-klein" data-a="tag-geplant">✓ Erlebt</button>'
      : '<button type="button" class="ds-knopf ds-klein ds-zweit" data-a="tag-geplant">Tag vorausplanen</button>';
  }
  function planZeichnen() {
    var g = !!z.ereignis.geplant;
    $("#e-plan").classList.toggle("hinweis", g);
    $("#e-plan").innerHTML = g ? "<span><b>Geplant.</b> Steht erst im Reisebericht und auf der Karte, wenn du es abhakst.</span>" +
      '<button type="button" class="ds-knopf ds-klein" data-a="e-geplant">✓ Erlebt</button>'
      : '<button type="button" class="ds-knopf ds-klein ds-zweit" data-a="e-geplant">Vorausplanen</button>';
  }
  function planSetzen(e, geplant) {
    e.geplant = !!geplant;   // false: war geplant (modell.js)
    e.geaendert = M.jetzt(); z.reise.geaendert = e.geaendert;
    speichernBald();
  }
  function sterneZeichnen() {
    var e = z.ereignis, h = "";
    for (var i = 1; i <= 5; i++) h += '<button type="button" data-a="e-sterne" data-n="' + i + '" class="' + (i <= e.bewertung ? "an" : "") + '" aria-label="' + i + (i === 1 ? " Stern" : " Sterne") + '" aria-pressed="' + (i === e.bewertung) + '">★</button>';
    $("#e-sterne").innerHTML = h + (e.bewertung ? '<button type="button" class="ds-knopf ds-klein ds-zweit" data-a="e-sterne" data-n="0">keine</button>' : "");
  }
  function fotolisteZeichnen() {
    var e = z.ereignis, n = e.fotos.length;
    $("#e-fotos-titel").textContent = n ? "Fotos (" + n + ")" : "Fotos";
    var weg = z.fotoWeg || [], platz = function (f) {   // Kacheln „Foto entfernt“ vor dem Foto f (null = am Ende)
      return weg.map(function (w, k) { return (e.fotos.indexOf(w.vor) < 0 ? null : w.vor) === f ? wegKarte(w, k) : ""; }).join("");
    };
    $("#e-fotos").innerHTML = e.fotos.map(function (f, i) {
      var einw = einwilligungAm(f);   // ✓ am Foto: hier sind alle einverstanden; zurücknehmen im großen Foto (Karte #171, B30)
      return platz(f) + '<div class="fotokarte' + (f.video ? " video" : "") + '">' + (einw ? '<span class="einw-marke">✓ einverstanden</span>' : "") + (f.video ? '<span class="videomarke">▶ ' + dauerText(f.dauer) + "</span>" : "") +
        '<button type="button" class="fotogross" data-a="foto-gross" data-i="' + i + '" aria-label="' + (f.video ? "Video " : "Foto ") + (i + 1) + ' groß ansehen' + (einw ? ", Personen sind einverstanden" : "") + '"' + (einw ? ' title="Personen sind einverstanden. Antippen zum Ansehen und Zurücknehmen."' : "") + ">" + bildImBericht(f.datei, "") + "</button>" +
        zeile("", "foto.text", f.text, "Bildtext", { id: "tf-foto-text-" + i, klasse: "bildtext", leeren: false, waechst: 0.35, attribute: { rows: 1, "data-i": i, enterkeyhint: "done", "aria-label": "Bildtext zu Foto " + (i + 1) } }) +
        '<div class="leiste"><button type="button" data-a="foto-schieben" data-i="' + i + '" data-um="-1" aria-label="Foto nach vorn"' + (i ? "" : " disabled") + ">←</button>" +
        '<button type="button" data-a="foto-schieben" data-i="' + i + '" data-um="1" aria-label="Foto nach hinten"' + (i < n - 1 ? "" : " disabled") + ">→</button>" +
        (f.video ? '<button type="button" data-a="foto-bearbeiten" data-i="' + i + '" aria-label="Video bearbeiten" title="Video bearbeiten: Anfang, Ende, Tempo">✎</button>'
          : '<button type="button" data-a="foto-bearbeiten" data-i="' + i + '" class="' + (f.bearbeitung ? "bearbeitet" : "") + '" aria-label="Foto bearbeiten' + (f.bearbeitung ? " (ist bearbeitet)" : "") + '" title="Foto bearbeiten: drehen, zuschneiden, Licht, Filter">✎</button>') +
        '<button type="button" data-a="foto-titelbild" data-i="' + i + '" class="' + (z.reise.titelbild === f.datei ? "an" : "") + '" aria-label="Als Titelbild der Reise" title="Als Titelbild der Reise">★</button>' +
        '<button type="button" data-a="foto-weg" data-i="' + i + '" class="weg" aria-label="' + (f.video ? "Video" : "Foto") + ' entfernen" title="' + (f.video ? "Video" : "Foto") + ' entfernen">🗑</button></div></div>';
    }).join("") + platz(null);
    bilderLaden($("#e-fotos"));
    T.aktualisieren($("#e-fotos"));   // Bildtexte so hoch wie ihr Text
    umbauKnoepfe();
  }
  // ----- Ereignisse zusammenlegen und teilen (Karte #188) -----
  // Gerechnet wird in modell.js (zusammenlegen, teilen). z.schritte merkt je Schritt, wie die Ereignisse vorher waren:
  // [{ text, vorher: [{ datum, e }], neu: [Kennung], nach }] – „Rückgängig“ geht, solange das Ereignis offen ist.
  function tagVonEreignis(e) { return z.reise.tage.filter(function (t) { return t.ereignisse.indexOf(e) >= 0; })[0] || null; }
  function umbauKnoepfe() {
    var el = $("#e-umbau"), e = z.ereignis, t = e && tagVonEreignis(e);
    if (!el || !t) return;
    var h = (t.ereignisse.length > 1 ? '<button type="button" class="ds-knopf ds-zweit" data-a="e-zusammen">Mit anderem zusammenlegen</button>' : "") +
      (e.fotos.length > 1 ? '<button type="button" class="ds-knopf ds-zweit" data-a="e-teilen">Ereignis teilen</button>' : "");
    el.innerHTML = h ? '<span class="feldname">Zu viel oder zu wenig geteilt?</span><div class="knoepfe">' + h + "</div>" : "";
  }
  function schrittZeichnen() {
    var el = $("#e-schritt"), s = (z.schritte || []).slice(-1)[0];
    if (el) el.innerHTML = s ? '<div class="hinweis e-schritt" role="status"><span>' + esc(s.text) + '</span><button type="button" class="ds-knopf ds-klein ds-zweit" data-a="e-schritt-zurueck">↶ Rückgängig</button></div>' : "";
  }
  function inhaltVon(e) { return JSON.stringify(e, function (k, v) { return k === "geaendert" || k === "um" || k === "stand" ? undefined : v; }); }
  function inhaltSetzen(e, neu) { Object.keys(e).forEach(function (k) { delete e[k]; }); Object.assign(e, neu); }   // dasselbe Objekt: Ein Video, das gerade umgerechnet wird, findet es noch
  function umbauFertig(s) {
    s.nach = inhaltVon(z.ereignis);
    z.schritte = (z.schritte || []).concat(s);
    z.fotoWeg = [];
    z.reise.geaendert = M.jetzt(); speichernBald();
    ereignisBlatt();
    $("#blatt .blatt-inhalt").scrollTop = 0;
    $("#blatt-titel").focus({ preventScroll: true });
  }
  function kopieVon(x) { return JSON.parse(JSON.stringify(x)); }
  function umbauZeigen(titel, inhalt, knopf, aktion) {
    var d = $("#umbau");
    d.innerHTML = '<div class="blatt-kopf"><h2 id="um-titel" tabindex="-1">' + titel + '</h2></div><div class="blatt-inhalt ug-ziele">' + inhalt +
      '</div><div class="blatt-fuss"><button type="button" class="ds-knopf ds-zweit" data-a="umbau-zu">Abbrechen</button><button type="button" class="ds-knopf" id="um-ja" data-a="' + aktion + '">' + knopf + "</button></div>";
    bilderLaden(d);
    d.showModal();
    $("#um-titel").focus({ preventScroll: true });
  }
  $("#umbau").addEventListener("close", function () { this.innerHTML = ""; this.onchange = null; });
  function zeitText(e) { return e.zeit ? e.zeit + (e.ende ? " – " + e.ende : "") + " Uhr" : "ohne Uhrzeit"; }
  function anzahlText(n) { return n === 1 ? "1 Foto" : n + " Fotos"; }
  function zusammenWaehlen() {
    var e = z.ereignis, t = tagVonEreignis(e), andere = t ? M.ereignisseSortiert(t).filter(function (x) { return x !== e; }) : [];
    if (!andere.length) { melden("An diesem Tag gibt es kein anderes Ereignis."); return; }
    umbauZeigen("Mit anderem zusammenlegen", '<p class="leise">Was gehört zu „' + esc(ereignisName(e)) + "“" + (e.titel && e.zeit ? " (" + esc(zeitText(e)) + ")" : "") + '? Du kannst mehrere ankreuzen.</p>' +
      andere.map(function (x) {
        return '<label class="ug-ziel um-wahl"><input type="checkbox" value="' + esc(x.id) + '">' + (x.fotos[0] ? bild(x.fotos[0].datei, "") : '<span class="ug-leer" aria-hidden="true"></span>') +
          "<span><b>" + esc(ereignisName(x)) + "</b><small>" + esc(zeitText(x) + " · " + (x.fotos.length ? anzahlText(x.fotos.length) : "ohne Fotos")) + "</small></span></label>";
      }).join("") + '<p class="um-ergebnis" id="um-ergebnis" role="status"></p>', "Zusammenlegen", "zusammen-ja");
    var zeigen = function () {
      var l = zusammenGewaehlt();
      $("#um-ja").disabled = !l.length;
      if (!l.length) { $("#um-ergebnis").textContent = "Titel, Art und Ort bleiben von diesem Ereignis, Fotos und Texte kommen zusammen."; return; }
      var neu = M.zusammenlegen(e, l);
      $("#um-ergebnis").textContent = "Ergebnis: „" + ereignisName(neu) + "“, " + zeitText(neu) + ", " + (neu.fotos.length ? anzahlText(neu.fotos.length) : "ohne Fotos") + ".";
    };
    $("#umbau").onchange = zeigen;
    zeigen();
  }
  function zusammenGewaehlt() {
    var t = tagVonEreignis(z.ereignis), ids = Array.prototype.map.call(document.querySelectorAll("#umbau input:checked"), function (i) { return i.value; });
    return t ? t.ereignisse.filter(function (x) { return ids.indexOf(x.id) >= 0; }) : [];
  }
  function zusammenlegen() {
    var e = z.ereignis, t = tagVonEreignis(e), andere = zusammenGewaehlt();
    if (!andere.length) return;
    var vorher = [e].concat(andere).map(function (x) { return { datum: t.datum, e: kopieVon(x) }; }), neu = M.zusammenlegen(e, andere);
    inhaltSetzen(e, neu);
    t.ereignisse = t.ereignisse.filter(function (x) { return andere.indexOf(x) < 0; });
    andere.forEach(function (x) { z.reise.geloescht[x.id] = neu.geaendert; });
    $("#umbau").close();
    umbauFertig({ text: (andere.length + 1) + " Ereignisse sind jetzt eines.", vorher: vorher, neu: [] });
  }
  function teilenWaehlen() {
    var e = z.ereignis, t = tagVonEreignis(e), f = e.fotos, stelle = M.teilstelle(f), uhr = t && M.fotouhrSauber(t.fotouhr);
    if (!t || f.length < 2) return;
    var zeit = function (x) { return M.istAufnahmezeit(x.zeit) ? M.zeitVerschieben(x.zeit.slice(11, 16), uhr) : ""; };
    z.teilAb = stelle ? stelle.ab : 0;
    umbauZeigen("Ereignis teilen", '<p>Tippe auf das <b>erste Foto des neuen Ereignisses</b>. Es und alle danach kommen in das neue.</p>' +
      (stelle ? '<p class="leise">Vorgeschlagen ist die längste Pause: ' + esc(zeit(f[stelle.ab - 1]) + " bis " + zeit(f[stelle.ab])) + " Uhr.</p>" : "") +
      (f.some(function (x) { return !zeit(x); }) ? '<p class="leise">Bei älteren Fotos ist die Uhrzeit nicht gespeichert.</p>' : "") +
      '<div class="um-fotos">' + f.map(function (x, i) {
        var was = (x.video ? "Video " : "Foto ") + (i + 1) + (zeit(x) ? ", " + zeit(x) + " Uhr" : "");
        return '<button type="button" class="um-foto" data-a="teil-ab" data-i="' + i + '" aria-label="' + esc(was) + '"' + (i ? "" : " disabled") + ">" + bild(x.datei, "") + "<small>" + (x.video ? "▶ " : "") + esc(zeit(x) || "–") + "</small></button>";
      }).join("") + '</div><p class="um-ergebnis" id="um-ergebnis" role="status"></p>', "Teilen", "teilen-ja");
    teilZeigen();
  }
  function teilZeigen() {
    var ab = z.teilAb, n = z.ereignis.fotos.length;
    Array.prototype.forEach.call(document.querySelectorAll("#umbau .um-foto"), function (b, i) { b.classList.toggle("neu", !!ab && i >= ab); b.setAttribute("aria-pressed", !!ab && i === ab); });
    $("#um-ja").disabled = !ab;
    $("#um-ergebnis").textContent = ab ? anzahlText(ab) + " " + (ab === 1 ? "bleibt" : "bleiben") + " hier, " + (n - ab) + (n - ab === 1 ? " kommt" : " kommen") + " in das neue Ereignis." : "Noch keine Stelle gewählt.";
  }
  function ereignisTeilen() {
    var e = z.ereignis, t = tagVonEreignis(e), ab = z.teilAb;
    if (!t || !(ab > 0 && ab < e.fotos.length)) return;
    var vorher = [{ datum: t.datum, e: kopieVon(e) }], teile = M.teilen(e, ab, M.fotouhrSauber(t.fotouhr));
    inhaltSetzen(e, teile[0]);
    t.ereignisse.splice(t.ereignisse.indexOf(e) + 1, 0, teile[1]);
    $("#umbau").close();
    umbauFertig({ text: "Geteilt. Das neue Ereignis" + (teile[1].zeit ? " ab " + teile[1].zeit + " Uhr" : "") + " steht in der Liste des Tages.", vorher: vorher, neu: [teile[1].id] });
  }
  function schrittZurueck() {
    var s = (z.schritte || []).slice(-1)[0], e = z.ereignis;
    if (!s || !e) return;
    (inhaltVon(e) === s.nach ? Promise.resolve(true) : fragen("Rückgängig machen?\nWas du danach an diesem Ereignis geändert hast, geht dabei verloren.", { ja: "Rückgängig machen" })).then(function (ok) {
      if (!ok || z.ereignis !== e || (z.schritte || []).slice(-1)[0] !== s) return;
      var am = M.jetzt();
      z.reise.tage.forEach(function (t) { t.ereignisse = t.ereignisse.filter(function (x) { return x === e || s.neu.indexOf(x.id) < 0; }); });
      s.neu.forEach(function (id) { z.reise.geloescht[id] = am; });
      s.vorher.forEach(function (v) {
        v.e.geaendert = am;
        v.e.fotos.forEach(function (f) { f.um = am; delete f.stand; });   // für den Abgleich: Sie gehören wieder hierher
        delete z.reise.geloescht[v.e.id];
        if (v.e.id === e.id) { inhaltSetzen(e, v.e); return; }
        var t = z.reise.tage.filter(function (x) { return x.datum === v.datum; })[0];
        if (!t) { t = M.neuerTag(v.datum); z.reise.tage.push(t); M.tageAnpassen(z.reise); }
        t.ereignisse.push(v.e);
      });
      z.schritte.pop(); z.fotoWeg = [];
      z.reise.geaendert = am; speichernBald();
      ereignisBlatt();
      melden("Alles ist wieder wie vorher.", "gut");
    });
  }
  // ----- Foto entfernen mit „Rückgängig“ (Karte #151) -----
  // Solange das Ereignis offen ist, steht an der Stelle des Fotos eine gleich große Kachel: Nichts rutscht unter den Finger, und
  // „Rückgängig“ holt das Foto samt Bildtext und Bearbeitung zurück. z.fotoWeg: [{ foto, vor, titelbild }], in der Reihenfolge der
  // Anzeige; vor = das Foto danach (null = am Ende). Die Bilddatei bleibt beim Entfernen im Speicher.
  function wegKarte(w, k) {
    var was = (w.foto.video ? "Video" : "Foto") + (w.nach ? " verschoben nach „" + ereignisName(w.nach) + "“" : " entfernt");
    return '<div class="fotokarte fotoweg" role="group" aria-label="' + esc(was) + '"><p>' + esc(was) + "</p>" +
      '<button type="button" class="ds-knopf ds-zweit" data-a="foto-zurueck" data-k="' + k + '">↶ Rückgängig</button></div>';
  }
  function fotoEntfernen(i, mehr) {   // mehr: Angaben für „Rückgängig“ beim Verschieben (fotoVerschieben)
    var fotos = z.ereignis.fotos, f = fotos[i], vor = fotos[i + 1] || null, weg = z.fotoWeg || [];
    if (!f) return;
    var davor = weg.filter(function (w) { return w.vor === f; }), danach = weg.filter(function (w) { return w.vor === vor; });
    var rest = weg.filter(function (w) { return w.vor !== f && w.vor !== vor; }), neu = Object.assign({ foto: f, vor: vor, titelbild: false }, mehr);
    davor.forEach(function (w) { w.vor = vor; });
    fotos.splice(i, 1);
    if (z.reise.titelbild === f.datei && !M.alleFotos(z.reise).some(function (x) { return x.foto.datei === f.datei; })) { z.reise.titelbild = ""; z.reise.stamm_geaendert = M.jetzt(); neu.titelbild = true; }
    z.fotoWeg = rest.concat(davor, [neu], danach);
    stempel("e"); fotolisteZeichnen();
    var k = $('#e-fotos [data-a="foto-zurueck"][data-k="' + z.fotoWeg.indexOf(neu) + '"]');
    if (k) k.focus({ preventScroll: true });
  }
  function fotoZurueck(k) {
    var weg = z.fotoWeg || [], w = weg[k], fotos = z.ereignis.fotos;
    if (!w) return;
    var j = fotos.indexOf(w.vor);
    weg.forEach(function (x, n) { if (n < k && x.vor === w.vor) x.vor = w.foto; });   // Kacheln davor bleiben davor
    weg.splice(k, 1);
    if (w.nach) verschiebenZurueck(w);
    fotos.splice(j < 0 ? fotos.length : j, 0, w.foto);
    if (w.titelbild && !z.reise.titelbild) { z.reise.titelbild = w.foto.datei; z.reise.stamm_geaendert = M.jetzt(); }
    stempel("e"); fotolisteZeichnen();
    melden((w.foto.video ? "Das Video" : "Das Foto") + " ist wieder da.", "gut");
  }
  // ----- Foto groß ansehen und in ein anderes Ereignis verschieben (Karte #155) -----
  function ereignisName(e) { return e.titel || (e.ort && e.ort.name) || (e.zeit ? "Ereignis um " + e.zeit + " Uhr" : "Ereignis ohne Titel"); }
  function tagName(t, i) { return "Tag " + (i + 1) + " · " + M.wochentag(t.datum) + ", " + M.datumText(t.datum) + (t.ort.name ? " · " + t.ort.name : ""); }
  function fotoGross(i) {
    var d = $("#fotogross"), e = z.ereignis, f = e && e.fotos[i], n = e ? e.fotos.length : 0;
    if (!f) return;
    var was = f.video ? "Video" : "Foto";
    d.innerHTML = '<div class="blatt-kopf"><h2 id="ug-titel" tabindex="-1">' + was + " " + (i + 1) + " von " + n + "</h2></div>" +
      '<div class="blatt-inhalt ug-buehne">' + (f.video ? '<video id="ug-film" controls playsinline></video>' : bildImBericht(f.datei, f.text || was + " " + (i + 1))) + (f.text ? "<p>" + esc(f.text) + "</p>" : "") +
      einwilligungHtml(f, i) +
      (n > 1 ? '<div class="ug-blaettern"><button type="button" class="rund" data-a="foto-gross" data-i="' + (i + n - 1) % n + '" aria-label="Vorheriges">‹</button>' +
        '<button type="button" class="rund" data-a="foto-gross" data-i="' + (i + 1) % n + '" aria-label="Nächstes">›</button></div>' : "") +
      '</div><div class="blatt-fuss"><button type="button" class="ds-knopf ds-zweit" data-a="foto-wohin" data-i="' + i + '">In anderes Ereignis</button><button type="button" class="ds-knopf" data-a="fotogross-zu">Schließen</button></div>';
    d.zurueck = null;
    bilderLaden(d);
    if (f.video) Promise.all([berichtUrl(f.datei), bildUrl(f.video)]).then(function (u) { var v = $("#ug-film"); if (v && e.fotos[i] === f) { v.poster = u[0]; v.src = u[1]; } });
    if (!d.open) d.showModal();
    $("#ug-titel").focus({ preventScroll: true });
  }
  // Liste aller Ereignisse, der Tag des Fotos ist aufgeklappt
  function fotoWohin(i) {
    var d = $("#fotogross"), e = z.ereignis, f = e.fotos[i], was = f.video ? "Video" : "Foto";
    d.innerHTML = '<div class="blatt-kopf"><h2 id="ug-titel" tabindex="-1">Wohin gehört das ' + was + '?</h2></div><div class="blatt-inhalt ug-ziele">' + z.reise.tage.map(function (t, nr) {
      return "<details" + (nr === z.tag ? " open" : "") + "><summary>" + esc(tagName(t, nr)) + "</summary>" + M.ereignisseSortiert(t).filter(function (x) { return x !== e; }).map(function (x) {
        return '<button type="button" class="ug-ziel" data-a="foto-nach" data-i="' + i + '" data-tag="' + nr + '" data-id="' + esc(x.id) + '">' + (x.fotos[0] ? bild(x.fotos[0].datei, "") : '<span class="ug-leer" aria-hidden="true"></span>') +
          "<span><b>" + esc(ereignisName(x)) + "</b>" + (x.zeit ? "<small>" + esc(x.zeit) + " Uhr</small>" : "") + "</span></button>";
      }).join("") + '<button type="button" class="ds-knopf ds-klein ds-zweit" data-a="foto-nach" data-i="' + i + '" data-tag="' + nr + '" data-id="">+ Neues Ereignis</button></details>';
    }).join("") + '</div><div class="blatt-fuss"><button type="button" class="ds-knopf ds-zweit" data-a="foto-gross" data-i="' + i + '">Zurück</button></div>';
    d.zurueck = function () { fotoGross(i); return true; };   // Zurück-Taste des Handys: erst wieder das Foto
    bilderLaden(d);
    $("#ug-titel").focus({ preventScroll: true });
  }
  function fotoVerschieben(i, tagNr, id) {
    var f = z.ereignis.fotos[i], t = z.reise.tage[tagNr], neu = !id, name = f && (f.video ? "Das Video" : "Das Foto");
    var ziel = t && (neu ? M.neuesEreignis("sonstiges") : t.ereignisse.filter(function (x) { return x.id === id; })[0]);
    if (!f || !ziel || ziel === z.ereignis) return;
    if (ziel.fotos.some(function (x) { return x.datei === f.datei; })) { melden(name + " ist in „" + ereignisName(ziel) + "“ schon dabei."); return; }
    var geplant = ziel.geplant;
    if (neu) t.ereignisse.push(ziel);
    f.um = M.jetzt();     // für den Abgleich mit einem anderen Gerät (abgleich.js)
    ziel.fotos.push(f);   // zuerst dorthin, dann hier weg: So bleibt ein Titelbild das Titelbild
    if (geplant) ziel.geplant = false;   // mit Foto ist es erlebt, wie beim Holen
    ziel.geaendert = M.jetzt();
    $("#fotogross").close();
    var eben = neu || (z.fotoWeg || []).some(function (w) { return w.nach === ziel && w.neuesZiel; });   // auch das zweite Foto im eben angelegten Ereignis
    fotoEntfernen(i, { nach: ziel, neuesZiel: eben, geplant: geplant });
    melden(name + " ist jetzt " + (neu ? "in einem neuen Ereignis an Tag " + (tagNr + 1) : "in „" + ereignisName(ziel) + "“") + ".", "gut");
  }
  $("#fotogross").addEventListener("cancel", function (ev) { if (this.zurueck) { ev.preventDefault(); this.zurueck(); } });   // Esc in der Zielauswahl: erst zurück zum Foto
  $("#fotogross").addEventListener("close", function () { if (this.open) return;   // gleich wieder geöffnet
    this.innerHTML = ""; this.zurueck = null; });   // hält auch ein Video an
  function verschiebenZurueck(w) {
    var ziel = w.nach;
    ziel.fotos = ziel.fotos.filter(function (x) { return x !== w.foto; });
    w.foto.um = M.jetzt();
    if (w.geplant) {   // wieder geplant erst, wenn kein hierher verschobenes Foto mehr darin liegt
      var rest = (z.fotoWeg || []).filter(function (x) { return x !== w && x.nach === ziel; })[0];
      if (rest) rest.geplant = true; else if (!ziel.fotos.length) ziel.geplant = true;
    }
    ziel.geaendert = M.jetzt();
    // Das neu angelegte Ereignis geht wieder, wenn nicht inzwischen ein zweites Foto darin liegt
    if (!w.neuesZiel || ziel.fotos.length) return;
    z.reise.tage.forEach(function (t) { t.ereignisse = t.ereignisse.filter(function (x) { return x !== ziel; }); });
    z.reise.geloescht[ziel.id] = M.jetzt();
  }
  // Bilddateien, die ein „Rückgängig“ noch braucht
  function nochGebraucht(datei) {
    return M.mediendateien(z.reise, true).indexOf(datei) >= 0 || (z.fotoWeg || []).some(function (w) { return [w.foto.datei, w.foto.video, w.foto.original, w.foto.quelle].indexOf(datei) >= 0; }) ||
      (z.schritte || []).some(function (s) { return s.vorher.some(function (v) { return v.e.fotos.some(function (f) { return [f.datei, f.video, f.original, f.quelle].indexOf(datei) >= 0; }); }); });
  }
  function ortfeldNeu(wer) {
    var alt = $("#ort-" + wer);
    if (!alt) return;
    var d = document.createElement("div");
    d.innerHTML = ortfeld(wer);
    alt.replaceWith(d.firstChild);
  }
  function ereignisOeffnen(e) { z.ereignis = e; z.fotoWeg = []; z.schritte = []; ereignisBlatt(); $("#blatt").showModal(); T.aktualisieren($("#e-fotos")); rundgangVielleicht("ereignis"); }
  function blattSchliessen() {
    var b = $("#blatt");
    if (b.open) b.close();
  }
  // Ganz leeres Ereignis („+ Ereignis“ und gleich „Fertig“) beim Schließen entfernen (Karte #154). Es bleibt, solange sein Ort auf der Karte gesucht wird.
  function leeresEntfernen(e) {
    if (!e || !z.reise || (z.ortTippen && z.ortTippen.e === e.id) || Design.arbeitLaeuft()) return;
    var leer = M.neuesEreignis(); leer.id = e.id; leer.geaendert = e.geaendert;
    if (e.geplant === false) leer.geplant = false;   // vorausgeplant und gleich wieder abgehakt
    // Das letzte Foto ist in ein anderes Ereignis umgezogen: Ein beim Holen entstandenes Ereignis ohne eigene Angaben geht mit (Karte #155)
    if (e.art === "sonstiges" && !e.ort.name && (z.fotoWeg || []).some(function (w) { return w.nach; })) ["art", "zeit", "ende", "ort", "anreise", "route", "status"].forEach(function (k) { if (k in e) leer[k] = e[k]; });
    var gleich = Object.keys(Object.assign({}, leer, e)).every(function (k) { return JSON.stringify(e[k]) === JSON.stringify(leer[k]); });
    var t = gleich && z.reise.tage.filter(function (x) { return x.ereignisse.indexOf(e) >= 0; })[0];
    if (!t) return;
    t.ereignisse.splice(t.ereignisse.indexOf(e), 1);
    z.reise.geloescht[e.id] = z.reise.geaendert = M.jetzt();
    speichernBald();
  }
  $("#blatt").addEventListener("close", function () { diktatEnde(); leeresEntfernen(z.ereignis); z.ereignis = null; z.fotoWeg = []; z.schritte = []; if (z.reise) zeichneReise(); });
  // Knöpfe unter den Fotos zeichnen die Liste neu: das Blatt bleibt dabei, wo es ist (Karte #170)
  window.ImagicruiseStatus.rollenHalten($("#blatt"), function () { return $("#blatt .blatt-inhalt"); }, function () { return z.ereignis; }, window);

  // ----- Bereich „Reise“ -----
  function reiseBereich() {
    var r = z.reise, fotos = M.alleFotos(r), gesehen = {};
    fotos = fotos.filter(function (x) { if (gesehen[x.foto.datei]) return false; gesehen[x.foto.datei] = true; return true; });
    return '<section class="kasten"><h2>Angaben zur Reise</h2><div class="felder zwei">' +
      zeile("Titel", "reise.titel", r.titel, "z. B. Westliches Mittelmeer 2026", { klasse: "breit" }) +
      zeile("Unterzeile", "reise.untertitel", r.untertitel, "z. B. Sieben Tage, fünf Häfen, viel Sonne", { klasse: "breit" }) +
      '<label class="feld"><span>Art der Reise</span><select data-f="reise.art">' + auswahl(Arten.REISEARTEN, r.art) + "</select></label>" +
      '<label class="feld"><span>Wer war dabei?</span><input type="text" data-f="reise.reisende" value="' + esc(r.reisende) + '" placeholder="z. B. Anna &amp; Paul" autocomplete="off"></label>' +
      '<label class="feld"><span>Erster Tag</span><input type="date" data-f="reise.von" value="' + esc(r.von) + '"></label>' +
      '<label class="feld"><span>Letzter Tag</span><input type="date" data-f="reise.bis" value="' + esc(r.bis) + '"></label>' +
      '<p class="klein-text leise breit">Verkürzt du den Zeitraum, bleiben Tage mit Inhalt erhalten. Leere Tage außerhalb verschwinden.</p>' +
      '<label class="feld"><span>Währung der Ausgaben</span><input type="text" data-f="reise.waehrung" value="' + esc(r.waehrung) + '" placeholder="€" maxlength="5" autocomplete="off"></label>' +
      '<p class="klein-text leise reise-zahlen">' + reiseZahlenText() + "</p>" +
      '' + textfeld("Einleitung", "reise.einleitung", r.einleitung, "Wie kam es zu der Reise? Worauf habt ihr euch gefreut?", "breit") +
      '' + textfeld("Schlusswort", "reise.schluss", r.schluss, "Was bleibt? Was war das Schönste?", "breit") + "</div></section>" +
      '<section class="kasten"><h2>Fotos der ganzen Reise</h2><p class="leise">Wähle alle Fotos der Reise auf einmal. Imagicruise ordnet sie nach dem Aufnahmedatum den Tagen zu und bündelt sie zu Ereignissen ' +
      "(neues Ereignis nach einer Pause von 45 Minuten). Danach ergänzt du nur noch Titel und Text.</p>" +
      '<div class="knoepfe"><button type="button" class="ds-knopf" data-a="fotos-reise">Fotos der Reise holen</button></div>' + katalogHinweisHtml() + "</section>" +
      '<section class="kasten"><h2>Titelbild</h2>' + (fotos.length ? '<p class="leise klein-text">Das Titelbild steht groß auf der ersten Seite des Reiseberichts. Ohne Wahl nimmt Imagicruise das erste Foto.</p>' +
        '<div class="bildwahl">' + fotos.map(function (x) {
          return '<button type="button" data-a="titelbild" data-datei="' + esc(x.foto.datei) + '" class="' + (r.titelbild === x.foto.datei ? "an" : "") + '" aria-pressed="' + (r.titelbild === x.foto.datei) + '" aria-label="Als Titelbild wählen">' + bild(x.foto.datei, x.foto.text) + "</button>";
        }).join("") + "</div>" : '<p class="leise">Sobald die Reise Fotos hat, kannst du hier das Titelbild wählen.</p>') + "</section>";
  }

  function reiseZahlenText() {
    var km = M.kilometerJeTag(z.reise).reduce(function (s, k) { return s + k; }, 0), a = M.ausgaben(z.reise);
    return "🧭 Unterwegs: " + (km ? M.betragText(km) + " km (Luftlinie)" : "noch keine Strecke") +
      " · 💶 Ausgaben: " + (a.tage ? M.betragText(a.summe) + " " + esc(a.waehrung) + " an " + a.tage + (a.tage === 1 ? " Tag" : " Tagen") : "noch keine eingetragen (beim Tag)") + ".";
  }

  // ----- Bereich „Karte“ -----
  function kartenBereich() {
    var st = M.stationen(z.reise), ohne = [];
    z.reise.tage.forEach(function (t, i) {
      if (t.ort.name && !M.hatKoordinaten(t.ort) && !M.tagGeplant(t)) ohne.push({ tag: i, text: "Tag " + (i + 1) + ": " + t.ort.name });
      M.erlebt(t.ereignisse).forEach(function (e) { if (e.ort.name && !M.hatKoordinaten(e.ort)) ohne.push({ tag: i, e: e.id, text: "Tag " + (i + 1) + ": " + e.ort.name }); });
    });
    var h = '<section class="kasten"><h2>Karte der Reise</h2>', tippen = ortTippenZiel();
    if (tippen) h += '<div class="hinweis ort-tippen" id="ort-tippen-hinweis"><span>Tippe auf der Karte an die Stelle von <b>' + esc(tippen.name) + "</b>. Mit + oder zwei Fingern heranzoomen, dann wird es genauer.</span>" +
      '<button type="button" class="ds-knopf ds-klein ds-zweit" data-a="ort-tippen-aus">Abbrechen</button></div>';
    if (!st.length && tippen) h += '<div class="karte" id="studio-karte">' + Karte.svg(kartenOptionen(st)) + "</div>";
    else if (!st.length) h += '<p class="leise">Die Karte entsteht aus den Orten der Tage und Ereignisse. Trage bei einem Ort eine Position ein („Position suchen“, „Mein Standort“ oder „Koordinaten eingeben“) – ' +
      "oder füge Fotos mit Ortsangabe hinzu, dann schlägt Imagicruise die Position vor.</p>";
    else h += '<div class="karte" id="studio-karte">' + Karte.svg(kartenOptionen(st)) + "</div>" +
      '<div class="knoepfe">' + (st.length > 1 && !(window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches) ? '<button type="button" class="ds-knopf ds-zweit ds-klein" data-a="route-abspielen" id="route-abspielen">▶ Route abspielen</button>' : "") +
        '<button type="button" class="ds-knopf ds-zweit ds-klein" data-a="punkte-ziehen" id="punkte-ziehen" aria-pressed="' + !!z.punkteZiehen + '">' + (z.punkteZiehen ? "✓ Punkte verschieben: an" : "✋ Punkte verschieben") + "</button>" +
        (rueckSchritte().length ? '<button type="button" class="ds-knopf ds-zweit ds-klein" data-a="punkt-zurueck" id="punkt-zurueck">↶ Rückgängig</button>' : "") + "</div>" +
      kartenorteWahl() +
      (z.punkteZiehen ? '<p class="hinweis">Ziehe eine Marke mit Maus oder Finger an die richtige Stelle. Am genauesten geht es, wenn du vorher mit + heranzoomst. ' +
        "Die neue Position gilt für den Tag bzw. das Ereignis, zu dem die Marke gehört. Bist du anders gefahren (Schiff, Fähre, Auto, Bus, Wohnmobil, Motorrad oder Bahn), ziehe die Linie der Strecke an die richtige Stelle: " +
        "Das legt einen Zwischenpunkt an. Einen Zwischenpunkt antippen entfernt ihn.</p>" : "") +
      '<p class="klein-text leise">Die Zahlen sind die Tage der Reise. Die Karte ist gezeichnet: Küstenlinien und Route, ganz nah herangezoomt auch große Straßen und Bahnlinien, aber keine Stadtpläne. Es wird nichts aus dem Internet geladen. ' +
      "Mit + und − oder dem Mausrad zoomst du, auf dem Handy mit zwei Fingern; ziehen (Maus oder ein Finger) verschiebt den Ausschnitt. " +
      "Im Reisebericht zeigt die Übersichtskarte je Tag eine Marke; dort lässt sich die Route ebenfalls abspielen und zoomen.</p>" + streckenListe(st);
    if (ohne.length) h += '<div class="hinweis warn"><b>Ohne Position – fehlt auf der Karte:</b><ul class="ohne-position">' + ohne.map(function (o) {
      return '<li><a href="' + adresse("tage", o.tag) + '">' + esc(o.text) + "</a>" +
        '<button type="button" class="ds-knopf ds-klein ds-zweit" data-a="ort-tippen" data-tag="' + o.tag + '"' + (o.e ? ' data-e="' + esc(o.e) + '"' : "") + ">Auf der Karte antippen</button></li>";
    }).join("") + "</ul></div>";
    return h + "</section>";
  }

  // Auswahl „Orte auf der Karte“ (Karte #198): je Reise gemerkt (reise.kartenorte, gehört zu den Angaben der Reise), gilt auch im Reisebericht
  var KARTENORTE_NAMEN = { keine: "Keine", gross: "Nur große Städte", stadt: "Städte", kleinstadt: "Auch Kleinstädte", dorf: "Auch Dörfer" };
  function kartenorteWahl() {
    var jetzt = M.kartenorte(z.reise);
    return '<label class="feld karten-orte"><span>Orte auf der Karte</span><select id="kartenorte-wahl">' + M.KARTENORTE.map(function (k) {
      return '<option value="' + k + '"' + (k === jetzt ? " selected" : "") + ">" + KARTENORTE_NAMEN[k] + "</option>";
    }).join("") + '</select><small>Zu jedem Punkt mit Fotos steht der Ort dabei, außer bei „Keine“. Beim Heranzoomen kommen kleinere Orte dazu.</small></label>';
  }
  function kartenorteSetzen(wert) {
    var neu = M.kartenorteSauber(wert);
    if ((z.reise.kartenorte || null) === neu) return;
    if (neu) z.reise.kartenorte = neu; else delete z.reise.kartenorte;
    stempel("stamm");
    zeichneReise();
    var el = document.getElementById("kartenorte-wahl");
    if (el) el.focus();
  }
  function kartenOptionen(st) {
    return { stationen: st, breite: window.innerWidth < 700 ? 440 : 900, hoehe: window.innerWidth < 700 ? 360 : 520, reiseart: z.reise.art, orte: M.kartenorte(z.reise),
      ansicht: z.kartenAnsicht && z.kartenAnsicht.reise === z.reise.id ? z.kartenAnsicht.v : null,
      beiAnsicht: function (v) { z.kartenAnsicht = v ? { reise: z.reise.id, v: v } : null; }, ziehbar: !!z.punkteZiehen, sofort: true };
  }
  // ----- Routenpunkte verschieben -----
  // Mit dem Schalter „Punkte verschieben“ lassen sich die Marken ziehen. Gespeichert wird die Position am Tag bzw. am
  // Ereignis, zu dem die Station gehört (M.stationen: art, tag, ereignis); „Rückgängig“ holt bis zu 20 Schritte zurück.
  function rueckSchritte() { return (z.punktRueck || []).filter(function (x) { return x.reise === z.reise.id; }); }
  function stationsZiel(s) {
    var t = s && z.reise.tage[s.tag];
    if (!t) return null;
    return s.art === "ereignis" ? t.ereignisse.filter(function (e) { return e.id === s.ereignis; })[0] || null : t;
  }
  function positionSetzen(ziel, lat, lon) {
    ziel.ort.lat = lat; ziel.ort.lon = lon;
    var jetzt = M.jetzt();
    ziel.geaendert = jetzt; z.reise.geaendert = jetzt;
    speichernBald();
  }
  function punktSetzen(i, x, y) {
    var a = z.karteSteuerung && z.karteSteuerung.ausschnitt(), s = M.stationen(z.reise)[i], ziel = stationsZiel(s);
    if (!a || !ziel) return;
    var lat = Math.round(Math.max(-85, Math.min(85, a.lat(y))) * 1e5) / 1e5, lon = Math.round(Math.max(-180, Math.min(180, a.lon(x))) * 1e5) / 1e5;
    z.punktRueck = (z.punktRueck || []).concat([{ reise: z.reise.id, tag: s.tag, art: s.art, ereignis: s.ereignis || null, lat: ziel.ort.lat, lon: ziel.ort.lon, name: s.name }]).slice(-20);
    positionSetzen(ziel, lat, lon);
    zeichneReise();
    melden("Neue Position für „" + (s.name || "ohne Namen") + "“.", "gut");
  }
  // Ort ohne Position auf der Karte antippen (Auftrag 42): z.ortTippen = { reise, tag, e } merkt, wessen Position gesetzt wird
  function ortTippenZiel() {
    var o = z.ortTippen, t = o && z.reise && o.reise === z.reise.id ? z.reise.tage[o.tag] : null;
    if (!t) return null;
    var ziel = o.e ? t.ereignisse.filter(function (e) { return e.id === o.e; })[0] : t;
    if (!ziel) return null;
    return { ziel: ziel, name: ziel.ort.name || ziel.titel || (o.e ? "dieses Ereignis" : "Tag " + (o.tag + 1)) };
  }
  function ortTippenStarten(tagNr, eId) {
    z.ortTippen = { reise: z.reise.id, tag: tagNr, e: eId || null };
    z.punkteZiehen = false;
    if ($("#blatt").open) $("#blatt").close();
    if (z.bereich === "karte") zeichneReise(); else location.hash = adresse("karte");
  }
  function ortTippenAn(karte) {
    karte.classList.add("ik-tippen");
    var start = null;
    karte.addEventListener("pointerdown", function (ev) {
      if (ev.target.closest("button, .ik-zoom")) { start = null; return; }
      start = { x: ev.clientX, y: ev.clientY, t: Date.now(), id: ev.pointerId };
    }, true);
    karte.addEventListener("pointerup", function (ev) {
      var s = start; start = null;
      if (!s || ev.pointerId !== s.id || Math.hypot(ev.clientX - s.x, ev.clientY - s.y) > 8 || Date.now() - s.t > 800) return;
      var svgEl = karte.querySelector("svg.ik-karte"), a = z.karteSteuerung && z.karteSteuerung.ausschnitt(), zt = ortTippenZiel();
      if (!svgEl || !a || !zt) return;
      var r = svgEl.getBoundingClientRect(), f = r.width / svgEl.viewBox.baseVal.width;
      var x = (ev.clientX - r.left) / f, y = (ev.clientY - r.top) / f;
      var lat = Math.round(Math.max(-85, Math.min(85, a.lat(y))) * 1e5) / 1e5, lon = Math.round(Math.max(-180, Math.min(180, a.lon(x))) * 1e5) / 1e5;
      positionSetzen(zt.ziel, lat, lon);
      z.ortTippen = null;
      zeichneReise();
      melden("Position für „" + zt.name + "“ gesetzt. Verschieben geht mit „Punkte verschieben“.", "gut");
    }, true);
  }
  // ----- Route von Hand (Karte #189 Etappe 3) -----
  // Zwischenpunkte einer Wasser-Strecke stehen am Ziel der Strecke (Feld `route` an Tag oder Ereignis, wie `anreise`);
  // zwischen ihnen sucht die Karte wieder den Seeweg. Strecke greifen = neuer Punkt, Punkt ziehen = verschieben,
  // Punkt antippen = entfernen; „Route zurücksetzen“ in der Liste der Strecken oder per Rechtsklick.
  function routeSetzen(ziel, route) {
    if (route && route.length) ziel.route = route; else delete ziel.route;
    var jetzt = M.jetzt();
    ziel.geaendert = jetzt; z.reise.geaendert = jetzt;
    speichernBald();
  }
  function routeAendern(ziel, route, name) {
    var s = M.stationen(z.reise).filter(function (x) { return stationsZiel(x) === ziel; })[0] || {};
    z.punktRueck = (z.punktRueck || []).concat([{ reise: z.reise.id, tag: s.tag, art: s.art, ereignis: s.ereignis || null, route: ziel.route ? JSON.parse(JSON.stringify(ziel.route)) : null, name: name || s.name }]).slice(-20);
    routeSetzen(ziel, route);
    zeichneReise();
  }
  function routeZiehen(karte, ev, el) {
    var svgEl = karte.querySelector("svg.ik-karte"), a = z.karteSteuerung && z.karteSteuerung.ausschnitt(), st = M.stationen(z.reise);
    var n = +el.dataset.n, s = st[n + 1], vor = st[n], ziel = stationsZiel(s);
    if (!svgEl || !a || !ziel || !vor) return;
    ev.preventDefault();
    var r = svgEl.getBoundingClientRect(), f = r.width / svgEl.viewBox.baseVal.width, id = ev.pointerId;
    var x0 = (ev.clientX - r.left) / f, y0 = (ev.clientY - r.top) / f, x = null, y = null, punkt = el.classList.contains("ik-wegpunkt") ? el : null;
    var route = (ziel.route || []).map(function (q) { return [q[0], q[1]]; });
    var geo = function (px, py) { return [Math.round(Math.max(-180, Math.min(180, a.lon(px))) * 1e4) / 1e4, Math.round(Math.max(-85, Math.min(85, a.lat(py))) * 1e4) / 1e4]; };
    if (!punkt) {   // neuer Punkt: dazwischen, wo die Strecke gegriffen wurde (nächster Abschnitt Start – Punkte – Ziel)
      var kette = [[vor.lon, vor.lat]].concat(route, [[s.lon, s.lat]]).map(function (q) { return [a.x(q[0]), a.y(q[1])]; }), best = 0, bd = Infinity;
      for (var i = 1; i < kette.length; i++) { var d = abstand(x0, y0, kette[i - 1], kette[i]); if (d < bd) { bd = d; best = i - 1; } }
      punkt = document.createElementNS("http://www.w3.org/2000/svg", "g");
      punkt.setAttribute("class", "ik-wegpunkt ik-ziehbar ik-zieht"); punkt.innerHTML = '<circle r="5.5"/>';
      punkt.dataset.neu = best;
      svgEl.appendChild(punkt);
    }
    punkt.classList.add("ik-zieht");
    try { karte.setPointerCapture(id); } catch (e) { /* egal */ }
    var bewegen = function (e) {
      if (e.pointerId !== id) return;
      var nx = Math.max(0, Math.min(r.width, e.clientX - r.left)) / f, ny = Math.max(0, Math.min(r.height, e.clientY - r.top)) / f;
      if (x == null && Math.hypot(nx - x0, ny - y0) < 4) return;
      x = nx; y = ny;
      punkt.setAttribute("transform", "translate(" + x.toFixed(1) + " " + y.toFixed(1) + ")");
    };
    var los = function (e) {
      if (e.pointerId !== id) return;
      karte.removeEventListener("pointermove", bewegen); karte.removeEventListener("pointerup", los); karte.removeEventListener("pointercancel", los);
      if (e.type !== "pointerup") { zeichneReise(); return; }
      var w = punkt.dataset.w != null ? +punkt.dataset.w : null;
      if (x == null) {                                                    // nur angetippt: Zwischenpunkt entfernen
        if (w == null) { zeichneReise(); return; }
        route.splice(w, 1);
        routeAendern(ziel, route, s.name);
        melden("Zwischenpunkt entfernt.", "gut");
        return;
      }
      if (w != null) route[w] = geo(x, y); else route.splice(+punkt.dataset.neu, 0, geo(x, y));
      routeAendern(ziel, route.slice(0, 30), s.name);
      melden("Route nach „" + (s.name || "ohne Namen") + "“ geht jetzt über " + (route.length === 1 ? "diesen Punkt" : route.length + " Punkte") + ".", "gut");
    };
    karte.addEventListener("pointermove", bewegen); karte.addEventListener("pointerup", los); karte.addEventListener("pointercancel", los);
  }
  function abstand(px, py, p, q) {
    var dx = q[0] - p[0], dy = q[1] - p[1], l = dx * dx + dy * dy, t = l ? Math.max(0, Math.min(1, ((px - p[0]) * dx + (py - p[1]) * dy) / l)) : 0;
    return Math.hypot(px - p[0] - t * dx, py - p[1] - t * dy);
  }
  function punkteZiehenAn(karte) {
    karte.classList.add("ik-ziehen");
    karte.addEventListener("pointerdown", function (ev) {
      var r = ev.target.closest(".ik-griff, .ik-wegpunkt");
      if (r && !(ev.pointerType === "mouse" && ev.button !== 0)) { routeZiehen(karte, ev, r); return; }
      var g = ev.target.closest(".ik-punkt.ik-ziehbar"), svgEl = karte.querySelector("svg.ik-karte");
      if (!g || !svgEl || (ev.pointerType === "mouse" && ev.button !== 0)) return;
      ev.preventDefault();
      var r = svgEl.getBoundingClientRect(), f = r.width / svgEl.viewBox.baseVal.width, id = ev.pointerId, x = null, y = null;
      g.classList.add("ik-zieht");
      g.parentNode.appendChild(g);                                      // obenauf
      try { karte.setPointerCapture(id); } catch (e) { /* egal */ }
      var bewegen = function (e) {
        if (e.pointerId !== id) return;
        x = Math.max(0, Math.min(r.width, e.clientX - r.left)) / f; y = Math.max(0, Math.min(r.height, e.clientY - r.top)) / f;
        g.setAttribute("transform", "translate(" + x.toFixed(1) + " " + y.toFixed(1) + ")");
      };
      var los = function (e) {
        if (e.pointerId !== id) return;
        karte.removeEventListener("pointermove", bewegen); karte.removeEventListener("pointerup", los); karte.removeEventListener("pointercancel", los);
        g.classList.remove("ik-zieht");
        if (x != null && e.type === "pointerup") punktSetzen(+g.dataset.i, x, y); else zeichneReise();
      };
      karte.addEventListener("pointermove", bewegen); karte.addEventListener("pointerup", los); karte.addEventListener("pointercancel", los);
    });
  }
  // Strecken zwischen den Stationen mit ihrem Verkehrsmittel. Gespeichert wird es am Ziel der Strecke (Feld `anreise` an Tag
  // oder Ereignis); ohne Eintrag schätzt die Karte (karte.js: verkehrsmittel), die Auswahl zeigt dann „Automatisch: …“.
  function streckenListe(st) {
    if (st.length < 2) return '<ol class="stationen">' + st.map(function (s) { return "<li><b>Tag " + (s.tag + 1) + "</b> " + esc(s.name || "ohne Namen") + "</li>"; }).join("") + "</ol>";
    return '<h3 class="strecken-titel">Strecken und Verkehrsmittel</h3><p class="klein-text leise">Wie bist du von Ort zu Ort gekommen? Ohne Wahl schätzt Imagicruise ' +
      "aus der Art der Reise und der Entfernung.</p>" +
      '<ol class="strecken">' + st.slice(1).map(function (s, i) {
        var vor = st[i], g = Karte.verkehrsmittel(vor, s, z.reise.art);
        var auto = g.geschaetzt ? g.id : Karte.verkehrsmittel(vor, Object.assign({}, s, { anreise: "" }), z.reise.art).id, autoArt = Arten.verkehrsmittel(auto);
        var kennung = "strecke-" + (i + 1);
        return '<li><label for="' + kennung + '"><b>Tag ' + (s.tag + 1) + "</b> " + esc(vor.name || "ohne Namen") + " → " + esc(s.name || "ohne Namen") +
          ' <span class="leise klein-text">' + Math.round(Karte.km(vor, s)) + " km</span></label>" +
          '<select id="' + kennung + '" class="anreise-wahl" data-tag="' + s.tag + '"' + (s.ereignis ? ' data-e="' + esc(s.ereignis) + '"' : "") + ">" +
          '<option value=""' + (g.geschaetzt ? " selected" : "") + ">Automatisch: " + (autoArt ? autoArt.zeichen + " " + esc(autoArt.name) : "") + "</option>" +
          Arten.VERKEHRSMITTEL.map(function (v) { return '<option value="' + v.id + '"' + (!g.geschaetzt && v.id === g.id ? " selected" : "") + ">" + v.zeichen + " " + esc(v.name) + "</option>"; }).join("") +
          "</select>" + (s.route && s.route.length ? ' <button type="button" class="ds-knopf ds-klein ds-zweit" data-a="route-zuruecksetzen" data-tag="' + s.tag + '"' + (s.ereignis ? ' data-e="' + esc(s.ereignis) + '"' : "") +
            ">↺ Route zurücksetzen</button>" : "") + "</li>";
      }).join("") + "</ol>";
  }
  function anreiseSetzen(el) {
    var t = z.reise.tage[+el.dataset.tag], ziel = t;
    if (!t) return;
    if (el.dataset.e) ziel = t.ereignisse.filter(function (e) { return e.id === el.dataset.e; })[0];
    if (!ziel) return;
    if (el.value) ziel.anreise = el.value; else delete ziel.anreise;
    var jetzt = M.jetzt();
    ziel.geaendert = jetzt; z.reise.geaendert = jetzt;
    speichernBald();
    zeichneReise();
    var neu = document.getElementById(el.id);
    if (neu) neu.focus();
  }

  // ----- Bereich „Fertigstellen“ -----
  function fertigBereich() {
    var pl = M.pruefliste(z.reise), zahl = M.zahlen(z.reise), teilen = !!(APP || (navigator.canShare && window.File));
    var ziel = function (p) {
      var a = p.ziel === "tag" ? adresse("tage", p.tag) : p.ziel === "tage" ? adresse("tage") : adresse(p.ziel);
      return '<a href="' + a + '">ansehen</a>';
    };
    var h = (AM_GROSSEN ? "" : '<section class="kasten"><h2>Auf den PC holen</h2><p class="leise">Zu Hause am großen Bildschirm weitermachen: Imagicruise zeigt dir Schritt für Schritt, wie die Reise auf den PC kommt. Das geht jederzeit, auch mitten in der Reise.</p>' +
      '<div class="knoepfe"><button type="button" class="ds-knopf" data-a="pcweg">Auf den PC holen</button></div></section>') + '<section class="kasten"><h2>Prüfliste</h2><ul class="pruefliste">' + (pl.length ? pl.map(function (p) {
      return '<li class="' + p.art + '"><span>' + esc(p.text) + "</span>" + ziel(p) + "</li>";
    }).join("") : '<li class="gut"><span>Alles da: ' + zahl.tage + " Tage, " + zahl.ereignisse + " Ereignisse, " + zahl.fotos + " Fotos.</span></li>") + "</ul></section>";

    // App verschlanken (Karte #136 Etappe 5, Mario 12.12.2026): Reisebericht erzeugen und Fotobuch nur im PC-Studio;
    // in Android-App und Web-App bleibt die Vorschau, dazu ein Hinweis aufs Studio
    if (!amPc) h += '<section class="kasten" id="nur-studio"><h2>Reisebericht und Fotobuch</h2><p class="leise">Der Reisebericht ist eine kleine Webseite: Titelseite mit Karte, dann jeder Tag mit seinen Ereignissen und Fotos. ' +
      "Die Vorschau zeigt dir schon hier, wie er aussieht.</p>" +
      '<div class="knoepfe"><button type="button" class="ds-knopf" data-a="vorschau">Vorschau ansehen</button></div>' +
      '<p class="hinweis">Den <b>Reisebericht erzeugen</b> (auch mit Passwort) und ein <b>Fotobuch bei CEWE</b> gestalten kannst du im <b>Imagicruise Studio am PC</b>. ' +
      (AM_GROSSEN ? "Bring die Reise dazu mit „Reise als Datei speichern“ hinüber." : "Wie die Reise dorthin kommt, zeigt dir oben „Auf den PC holen“.") + "</p></section>";
    else {
    h += '<section class="kasten"><h2>Reisebericht</h2><p class="leise">Der Reisebericht ist eine kleine Webseite: Titelseite mit Karte, dann jeder Tag mit seinen Ereignissen und Fotos. ' +
      "Er braucht keinen besonderen Server und lädt nichts von fremden Servern.</p>" +
      // Passwort (Karte #136 Etappe 2): Der Bericht wird im Browser verschlüsselt (Baustein krypto); leer = ohne Passwort
      '<label class="feld"><span>Passwort für den Reisebericht</span><input type="text" data-f="reise.passwort" value="' + esc(z.reise.passwort) +
      '" placeholder="leer lassen: ohne Passwort" autocomplete="off" autocapitalize="characters" spellcheck="false"></label>' +
      '<p class="klein-text leise">Wer den Reisebericht öffnet, gibt dieses Passwort ein. Groß- und Kleinschreibung und Leerzeichen sind dabei egal. ' +
      "Texte, Fotos, Videos und Karte liegen dann nur verschlüsselt im Reisebericht. Das Passwort bleibt bei dir in der Reise und steht nicht im Reisebericht; ändern kannst du es jederzeit, es gilt ab dem nächsten Erzeugen.</p>" +
      personenEinstellungHtml() +
      '<div class="knoepfe"><button type="button" class="ds-knopf" data-a="vorschau">Vorschau ansehen</button>' +
      (amPc ? '<button type="button" class="ds-knopf ds-zweit" data-a="bericht-ordner">Reisebericht erzeugen</button>' : "") +
      '<button type="button" class="ds-knopf ds-zweit" data-a="bericht-zip">Als ZIP-Datei speichern</button></div>';
    if (z.exportOrdner) h += '<p class="hinweis"><b>Fertig.</b> Der Reisebericht liegt in diesem Ordner:</p><p class="pfad">' + esc(z.exportOrdner) + "</p>" + berichtPersonenHtml() +
      '<div class="knoepfe"><button type="button" class="ds-knopf ds-klein ds-zweit" data-a="ordner" data-welcher="veroeffentlicht">Ordner öffnen</button></div>';
    else h += berichtPersonenHtml();
    h += '<details><summary>So kommt der Reisebericht ins Internet</summary><ol class="schritte">' +
      "<li>Reisebericht erzeugen (Ordner) oder als ZIP-Datei speichern und entpacken.</li>" +
      "<li>Den <b>ganzen Ordner</b> auf einen Webspace laden – zum Beispiel beim eigenen Anbieter, bei Netlify („Drop“) oder Cloudflare Pages.</li>" +
      "<li>Die Adresse weitergeben. Zum Ansehen ohne Internet genügt ein Doppelklick auf <b>index.html</b> im Ordner.</li></ol>" +
      (M.passwortGesetzt(z.reise) ? '<p class="hinweis">Der Reisebericht ist mit deinem <b>Passwort</b> geschützt. Gib es den Lesern zusammen mit der Adresse. Suchmaschinen werden zusätzlich gebeten, ihn nicht aufzunehmen.</p>'
        : '<p class="hinweis warn">Ohne Passwort kann jeder den Reisebericht lesen, der die Adresse kennt. Suchmaschinen werden gebeten, ihn nicht aufzunehmen. Ein Passwort trägst du oben ein.</p>') + "</details></section>";

    // Fotobuch bei CEWE (Karte #144 Etappe 3, fotobuch.js mit dem Baustein vorlagen)
    var fotoZahl = M.alleFotos(z.reise).filter(function (x) { return !x.foto.video; }).length;
    h += '<section class="kasten"><h2>Fotobuch</h2><p class="leise">Aus der Reise wird ein gedrucktes Fotobuch bei CEWE: jeder Tag ein Kapitel mit seinen Texten und Fotos, ' +
      "dazu Titelseite und Umschlag mit Rücken. Imagicruise erstellt zwei PDFs (Inhalt und Umschlag), die du bei cewe.de hochlädst.</p>" +
      (fotoZahl ? "" : '<p class="hinweis warn">Diese Reise hat noch keine Fotos.</p>') +
      '<div class="knoepfe"><button type="button" class="ds-knopf ds-zweit" data-a="fotobuch"' + (fotoZahl ? "" : " disabled") + ">Fotobuch gestalten</button></div></section>";
    }

    h += '<section class="kasten"><h2>Abgleich zwischen PC und Handy</h2><p class="leise">Die ganze Reise samt Fotos passt in eine Datei. ' +
      "Speichere sie auf dem einen Gerät und öffne sie auf dem anderen. Für jeden Tag und jedes Ereignis gilt, was du zuletzt geändert hast. Nichts wird doppelt.</p>" +
      '<div class="knoepfe"><button type="button" class="ds-knopf" data-a="paket-speichern">Reise als Datei speichern</button>' +
      (teilen ? '<button type="button" class="ds-knopf ds-zweit" data-a="paket-teilen">Reise als Datei teilen</button>' : "") +
      '<button type="button" class="ds-knopf ds-zweit" data-a="paket-einlesen">Reise-Datei öffnen</button></div>' +
      (amPc ? '<div class="knoepfe"><button type="button" class="ds-knopf ds-klein ds-zweit" data-a="ordner" data-welcher="reise">Ordner der Reise öffnen</button></div>' : "") + "</section>";

    h += '<section class="kasten"><h2>Reise löschen</h2><p class="leise">' + (amPc ? "Die Reise wandert in den Ordner „Papierkorb“ im Reisen-Ordner und lässt sich von dort zurückholen."
      : "Die Reise wird mit allen Fotos von diesem Gerät gelöscht. Das lässt sich nicht rückgängig machen – speichere sie vorher als Datei.") +
      '</p><div class="knoepfe"><button type="button" class="ds-knopf ds-gefahr" data-a="reise-loeschen">Reise löschen</button></div></section>';
    return h;
  }

  // ---------- Felder ----------
  function setzen(pfad, wert, el) {
    var t = pfad.split("."), wer = t[0], feld = t[1];
    if (wer === "reise") { z.reise[feld] = wert; stempel("stamm"); if (feld === "titel") kopfOrt(wert || "Reise ohne Titel"); }
    else if (wer === "tag" && feld === "kosten") {
      var b = M.betragLesen(wert);
      if (b == null) delete tag().kosten; else if (!isNaN(b)) tag().kosten = b; else return;
      stempel("tag"); var zl = $("#tag-zahlen"); if (zl) zl.innerHTML = tagZahlenText(tag());
    }
    else if (wer === "tag") { if (feld === "ort") tag().ort.name = wert; else tag()[feld] = wert; stempel("tag"); }
    else if (wer === "e" && z.ereignis) {
      if (feld === "ort") z.ereignis.ort.name = wert;
      else if (feld === "tag") { ereignisVerschieben(+wert); return; }
      else z.ereignis[feld] = wert;
      stempel("e");
    } else if (wer === "foto" && z.ereignis) { z.ereignis.fotos[+el.dataset.i].text = wert; stempel("e"); }
  }
  document.addEventListener("input", function (ev) {
    var f = ev.target.dataset && ev.target.dataset.f;
    if (!f || !z.reise || /^(date|time)$/.test(ev.target.type) || ev.target.tagName === "SELECT") return;
    setzen(f, ev.target.value, ev.target);
  });
  document.addEventListener("change", function (ev) {
    var el = ev.target, f = el.dataset && el.dataset.f;
    if (el.id === "datei-fotos") { if (el.files.length) fotosEinlesen(Array.prototype.slice.call(el.files), z.fotoZiel); return; }
    if (el.id === "datei-paket") { if (el.files[0]) paketEinlesen(el.files[0]); return; }
    if (el.id === "datei-video") { if (el.files[0]) videoEinlesen(el.files[0]); return; }
    if (el.classList && el.classList.contains("anreise-wahl") && z.reise) { anreiseSetzen(el); return; }
    if (el.id === "kartenorte-wahl" && z.reise) { kartenorteSetzen(el.value); return; }
    if (!f || !z.reise) return;
    if (f === "reise.von" || f === "reise.bis") { zeitraumAendern(f.slice(6), el.value); return; }
    if (/^(date|time)$/.test(el.type) || el.tagName === "SELECT") setzen(f, el.value, el);
    if (f === "tag.art" || f === "tag.ort.name" || f === "tag.titel") zeichneLeiste();
  });
  function zeichneLeiste() {
    var alt = ansicht.querySelector(".tagesleiste");
    if (!alt) return;
    var d = document.createElement("div"), links = alt.scrollLeft;
    d.innerHTML = tagesleiste();
    alt.replaceWith(d.firstChild);
    ansicht.querySelector(".tagesleiste").scrollLeft = links;
  }
  function zeitraumAendern(feld, wert) {
    var r = z.reise;
    if (!M.istDatum(wert)) { zeichneReise(); return; }
    var von = feld === "von" ? wert : r.von, bis = feld === "bis" ? wert : r.bis;
    if (!M.istDatum(von)) von = bis;
    if (!M.istDatum(bis) || bis < von) { if (feld === "von") bis = von; else von = bis; }
    if (M.tageZwischen(von, bis) > 365) { melden("Eine Reise kann höchstens ein Jahr dauern.", "fehler"); zeichneReise(); return; }
    var aktuell = tag() ? tag().datum : "";
    r.von = von; r.bis = bis;
    M.tageAnpassen(r);
    z.tag = 0;
    r.tage.forEach(function (t, i) { if (t.datum === aktuell) z.tag = i; });
    stempel("stamm");
    zeichneReise();
  }
  function ereignisVerschieben(nr) {
    var e = z.ereignis, von = tag(), nach = z.reise.tage[nr];
    if (!nach || nach === von) return;
    von.ereignisse = von.ereignisse.filter(function (x) { return x !== e; });
    nach.ereignisse.push(e);
    z.tag = nr;
    stempel("e");
    history.replaceState(null, "", adresse());
    melden("Das Ereignis gehört jetzt zu Tag " + (nr + 1) + ".");
  }

  // ---------- Ort ----------
  function ortVon(wer) { return (wer === "tag" ? tag() : z.ereignis).ort; }
  function ortSetzen(wer, lat, lon, name) {
    var o = ortVon(wer);
    o.lat = Math.round(lat * 1e5) / 1e5; o.lon = Math.round(lon * 1e5) / 1e5;
    if (name && !o.name) o.name = name;
    stempel(wer);
    ortfeldNeu(wer);
  }
  function ortSuchen(wer, knopf) {
    var name = ortVon(wer).name.trim();
    if (!name) {
      // Ohne Namen im Feld „Ort“: gleich danach fragen und den Namen dort eintragen
      fragen("Welchen Ort soll Imagicruise suchen?\nAm besten mit Land oder Insel, z. B. „Palma, Mallorca“.", { eingabe: "Name des Ortes", ja: "Weiter" }).then(function (t) {
        t = (t || "").trim();
        if (!t) return;
        ortVon(wer).name = t; stempel(wer);
        var f = $('[data-f="' + wer + '.ort.name"]');
        if (f) f.value = t;
        if (wer === "tag") zeichneLeiste();
        ortSuchen(wer, $('[data-a="ort-suchen"][data-wer="' + wer + '"]') || knopf);
      });
      return;
    }
    var erlaubt = false;
    try { erlaubt = localStorage.getItem("imagicruise-ortssuche") === "ja"; } catch (e) { erlaubt = false; }
    (erlaubt ? Promise.resolve(true) : fragen("Die Suche schickt den Ortsnamen „" + name + "“ an OpenStreetMap (nominatim.openstreetmap.org), um die Position zu finden.\n\n" +
      "Fotos, Texte und andere Angaben werden nicht übertragen. Diese Frage kommt nur einmal.", { ja: "Suchen" })).then(function (ok) {
      if (!ok) return;
      try { localStorage.setItem("imagicruise-ortssuche", "ja"); } catch (e) { /* dann eben jedes Mal fragen */ }
      knopf.disabled = true;
      setTimeout(function () { knopf.disabled = false; }, 1500);   // höchstens eine Anfrage je Sekunde (Regel von OpenStreetMap)
      var feld = $("#treffer-" + wer);
      feld.innerHTML = '<p class="klein-text leise">Suche …</p>';
      return fetch("https://nominatim.openstreetmap.org/search?format=jsonv2&limit=8&accept-language=de&q=" + encodeURIComponent(name), { referrerPolicy: "no-referrer" })
        .then(function (r) { if (!r.ok) throw new Error("Die Ortssuche ist gerade nicht erreichbar."); return r.json(); })
        .then(function (liste) {
          feld = $("#treffer-" + wer);
          if (!feld) return;
          if (!liste.length) { feld.innerHTML = '<p class="klein-text leise">Nichts gefunden. Versuche es mit Ort und Land, z. B. „Palma, Mallorca“.</p>'; return; }
          feld.innerHTML = ortTrefferOrdnen(liste).slice(0, 5).map(function (x) {
            return '<button type="button" class="ort-treffer" data-a="ort-treffer" data-wer="' + wer + '" data-lat="' + esc(x.lat) + '" data-lon="' + esc(x.lon) + '">' +
              '<span class="ot-kopf"><b>' + esc(x.name) + '</b><span class="ot-art">' + esc(x.art) + "</span></span>" + (x.rest ? '<span class="ot-rest">' + esc(x.rest) + "</span>" : "") + "</button>";
          }).join("") + '<p class="klein-text leise">Tippe den passenden Ort an. Suche: © OpenStreetMap-Mitwirkende</p>';
          if (feld.scrollIntoView) feld.scrollIntoView({ block: "nearest" });
        });
    }).catch(function () { var f = $("#treffer-" + wer); if (f) f.innerHTML = ""; melden("Die Ortssuche braucht Internet und ist gerade nicht erreichbar. Du kannst die Koordinaten auch eingeben.", "fehler"); });
  }
  // Treffer der Ortssuche ordnen (Karte #157, B6): Städte und Orte zuerst, Verwaltungsgebiete (Provinz, Region) danach, Treffer mit
  // gleichem Namen in der Nähe (z. B. Stadt und gleichnamige Gemeinde) nur einmal. Jeder Treffer sagt, was er ist.
  var ORTSARTEN = { city: "Stadt", town: "Stadt", village: "Dorf", hamlet: "Weiler", municipality: "Gemeinde", suburb: "Stadtteil", quarter: "Stadtteil",
    neighbourhood: "Viertel", city_district: "Stadtbezirk", borough: "Stadtbezirk", island: "Insel", islet: "Insel", county: "Kreis", province: "Provinz",
    state_district: "Provinz", state: "Region", region: "Region", country: "Land", peak: "Berg", water: "Gewässer", bay: "Bucht", beach: "Strand",
    harbour: "Hafen", port: "Hafen", ferry_terminal: "Fähranleger", attraction: "Sehenswürdigkeit", museum: "Museum", place_of_worship: "Kirche",
    aerodrome: "Flughafen", station: "Bahnhof", road: "Straße", square: "Platz", park: "Park" };
  function ortTrefferOrdnen(liste) {
    // Reihenfolge von OpenStreetMap bleibt (sie kennt die Bedeutung), nur Verwaltungsgebiete (Provinz, Region …) rücken nach hinten.
    // Doppelt ist: gleicher Name und gleiche Art dicht beieinander (unter 5 km), gleicher Text, oder ein Gebiet mit dem Namen eines
    // Treffers in der Nähe (unter 25 km, z. B. die Gemeinde Marseille neben der Stadt). Verschiedene Orte gleichen Namens bleiben.
    var gebiet = { county: 1, province: 1, state_district: 1, state: 1, region: 1, country: 1, municipality: 1 };
    var da = function (v) { return v !== null && v !== undefined && v !== "" && isFinite(+v); };
    var aus = (liste || []).filter(function (x) { return x && da(x.lat) && da(x.lon); }).map(function (x, i) {
      var teile = String(x.display_name || "").split(", "), typ = x.addresstype || x.type || "";
      var istGebiet = !!gebiet[typ] || (x.category === "boundary" && !ORTSARTEN[typ]);
      return { lat: +x.lat, lon: +x.lon, name: x.name || teile[0] || "", rest: (x.name && teile[0] !== x.name ? teile : teile.slice(1)).join(", "),
        art: ORTSARTEN[typ] || ORTSARTEN[x.type] || "Ort", rang: istGebiet ? 1 : 0, i: i };
    }).filter(function (x) { return x.name; });
    aus.sort(function (a, b) { return a.rang - b.rang || a.i - b.i; });
    var behalten = [];
    aus.forEach(function (x) {
      var doppelt = behalten.some(function (y) {
        if (y.name + y.rest === x.name + x.rest) return true;
        if (y.name !== x.name) return false;
        var km = Karte.km(y, x);
        return (y.art === x.art && km < 5) || (x.rang === 1 && km < 25);
      });
      if (!doppelt) behalten.push(x);
    });
    return behalten;
  }
  // Infos zum Ort aus der Wikipedia: gesucht wird nach dem Namen (Ort, sonst Titel des Ereignisses), ohne Namen in der
  // Nähe der Position. Die Treffer stehen unter dem Ortsfeld; „Übernehmen“ hängt den Auszug mit Quelle an den Text.
  function ortInfos(wer, knopf) {
    var o = ortVon(wer), name = (o.name || (wer === "e" ? z.ereignis.titel : "") || "").trim();
    var was = name ? { name: name } : M.hatKoordinaten(o) ? { lat: o.lat, lon: o.lon } : null;
    if (!was) { melden("Bitte zuerst den Ort eintragen oder eine Position setzen."); return; }
    var erlaubt = false;
    try { erlaubt = localStorage.getItem("imagicruise-wikipedia") === "ja"; } catch (e) { erlaubt = false; }
    (erlaubt ? Promise.resolve(true) : fragen("„Infos zum Ort“ fragt die Wikipedia (de.wikipedia.org). Übertragen wird " +
      (name ? "der Name „" + name + "“" : "die Position dieses Eintrags") + (name ? ", ohne Namen die Position" : "") + ".\n\n" +
      "Fotos und Texte werden nicht übertragen. Diese Frage kommt nur einmal.", { ja: "Nachschlagen" })).then(function (ok) {
      if (!ok) return;
      try { localStorage.setItem("imagicruise-wikipedia", "ja"); } catch (e) { /* dann eben jedes Mal fragen */ }
      document.querySelectorAll('[data-a="ort-infos"][data-wer="' + wer + '"]').forEach(function (k) { k.disabled = true; });   // auch „Nochmal versuchen“
      var feld = $("#treffer-" + wer);
      feld.innerHTML = '<p class="klein-text leise">Schlage nach …</p>';
      return O.suchen(was, { zeit: 6000 })   // ortsinfo 1.1.0: einmal selbst neu versucht, Störung ≠ leer (Karte #157, B10)
        .then(function (liste) {
          liste = liste.slice(0, 4);
          feld = $("#treffer-" + wer);
          var k = $('[data-a="ort-infos"][data-wer="' + wer + '"]'); if (k) k.disabled = false;
          if (!feld) return;
          z.infos = liste;
          if (!liste.length) { feld.innerHTML = '<p class="klein-text leise">Dazu hat die Wikipedia nichts gefunden' + (was.name ? " („" + esc(was.name) + "“)." : " (in der Nähe der Position).") + "</p>"; return; }
          feld.innerHTML = liste.map(function (p, i) {
            return '<div class="ortsinfo"><b>' + esc(p.titel) + "</b>" + (p.kurz || p.abstand != null ? '<span class="klein-text leise">' + esc([p.kurz, p.abstand != null ? O.entfernung(p.abstand) + " entfernt" : ""].filter(Boolean).join(" · ")) + "</span>" : "") +
              "<p>" + esc(p.text) + '</p><button type="button" class="ds-knopf ds-klein ds-zweit" data-a="info-nehmen" data-wer="' + wer + '" data-i="' + i + '">In den Text übernehmen</button></div>';
          }).join("") + '<p class="klein-text leise">' + esc(O.LIZENZ) + ' Bitte prüfen, ob der Eintrag wirklich euren Ort meint.</p>';
          if (feld.scrollIntoView) feld.scrollIntoView({ block: "nearest" });
        });
    }).catch(function (e) {
      var f = $("#treffer-" + wer);
      var k = $('[data-a="ort-infos"][data-wer="' + wer + '"]'); if (k) k.disabled = false;
      if (e && e.code === O.ABGEBROCHEN) { if (f) f.innerHTML = ""; return; }
      // Störung oder kein Netz: nie „nichts gefunden“, sondern sagen, was los ist, und „Nochmal versuchen“ anbieten (Karte #157, B10)
      var text = navigator.onLine === false ? "Kein Internet. Infos zum Ort brauchen eine Verbindung." : (O.STOERUNG_TEXT || "Die Wikipedia antwortet gerade nicht. Bitte später noch einmal versuchen.");
      if (!f) { melden(text, "fehler"); return; }
      f.innerHTML = '<div class="hinweis warn ortsinfo-stoerung" role="alert"><p>' + esc(text) + '</p><button type="button" class="ds-knopf ds-klein ds-zweit" data-a="ort-infos" data-wer="' + wer + '">Nochmal versuchen</button></div>';
    });
  }
  function infoNehmen(wer, i) {
    var p = (z.infos || [])[i], feld = $("#tf-" + wer + "-text");
    if (!p || !feld) return;
    var alt = feld.value.replace(/\s+$/, "");
    feld.value = (alt ? alt + "\n\n" : "") + O.alsText(p);
    feld.dispatchEvent(new Event("input", { bubbles: true }));
    // leere Felder gleich mit ausfüllen (Karte #153): Ort, beim Ereignis auch der Titel; Geschriebenes bleibt. „Merkur (Planet)“ → „Merkur“
    var name = p.titel.replace(/\s*\([^)]*\)\s*$/, "") || p.titel, dazu = [];
    [wer === "e" ? ["e.titel", "Titel"] : null, [wer + ".ort.name", "Ort"]].forEach(function (x) {
      var el = x && $('[data-f="' + x[0] + '"]');
      if (!el || el.value.trim()) return;
      el.value = name; el.dispatchEvent(new Event("input", { bubbles: true })); dazu.push(x[1]);
    });
    feld.scrollIntoView({ block: "center" });
    melden("Auszug übernommen" + (dazu.length ? ", " + dazu.join(" und ") + " ausgefüllt" : "") + ". Du kannst alles ändern.", "gut");
  }
  // ---------- Sehenswürdigkeiten in einem Ausflug (Karte #195) ----------
  // Aus den Aufnahmeorten der Fotos entstehen Stopps (M.stopps). Je Stopp fragt Imagicruise die Wikipedia in der Nähe, man wählt den
  // passenden Eintrag (vorgewählt ist keiner: der nächste ist oft nur eine Straße). Übernommen wird ein Absatz je Stopp mit Quelle;
  // auf Wunsch fasst danach die KI-Hilfe zusammen (nur Texte, nie Fotos). Das Ereignis bleibt ein Ereignis.
  // Fotos ohne gespeicherten Aufnahmeort stehen als letzte Gruppe dabei (Karte #206, Mario: „kann ich das Foto nicht an die KI geben“):
  // ein Stopp mit ohneOrt und zustand „ohne“, ohne Suche in der Nähe und ohne Auswahl; groß ansehen, beschriften und die KI fragen geht.
  var sehens = null;   // { e, stopps: [{ lat, lon, von, bis, fotos, zustand, liste, wahl, ohneOrt }], ctrl }
  function wikipediaErlaubt(satz) {
    var ja = false;
    try { ja = localStorage.getItem("imagicruise-wikipedia") === "ja"; } catch (e) { ja = false; }
    if (ja) return Promise.resolve(true);
    return fragen(satz + "\n\nFotos und Texte werden nicht übertragen. Diese Frage kommt nur einmal.", { ja: "Nachschlagen" }).then(function (ok) {
      if (ok) try { localStorage.setItem("imagicruise-wikipedia", "ja"); } catch (e) { /* dann eben jedes Mal fragen */ }
      return ok;
    });
  }
  function sehensOeffnen() {
    var e = z.ereignis;
    if (!e) return;
    var st = M.stopps(e.fotos), ohne = e.fotos.filter(function (f) { return !M.fotoPos(f.pos); }), n = st.length;
    if (ohne.length) st.push({ ohneOrt: true, von: "", bis: "", fotos: ohne });
    if (!st.length) return;
    if (!n) { sehensFenster(e, st, 0); return Promise.resolve(); }   // kein Foto mit Ort: nichts nachzuschlagen, also auch keine Rückfrage
    if (navigator.onLine === false) { melden("Kein Internet. Die Sehenswürdigkeiten kommen aus der Wikipedia und brauchen eine Verbindung.", "fehler", 8000); return; }
    return wikipediaErlaubt("„Sehenswürdigkeiten“ fragt die Wikipedia (de.wikipedia.org). Übertragen wird nur die Position " +
      (n === 1 ? "des Ortes, an dem die Fotos entstanden." : "der " + n + " Orte, an denen die Fotos entstanden.")).then(function (ok) {
      if (!ok || z.ereignis !== e) return;
      sehensFenster(e, st, n);
      // nacheinander fragen, nicht alle auf einmal (die Wikipedia bremst sonst)
      return st.reduce(function (p, s, i) { return p.then(function () { return sehensSuchen(i); }); }, Promise.resolve());
    }).catch(fehlerMelden);
  }
  // n = Zahl der Stopps mit Ort; 0 = nur die Gruppe „Fotos ohne Ort“, dann führt unten ein Knopf zur Suche über den Namen
  function sehensFenster(e, st, n) {
    var lauf = sehens = { e: e, stopps: st.map(function (s) { s.zustand = s.ohneOrt ? "ohne" : "laden"; s.liste = []; s.wahl = -1; return s; }), ctrl: window.AbortController ? new AbortController() : null };
    var d = $("#hilfe"), mitOrt = st.length > n ? "Die Fotos mit gespeichertem Ort" : "Die Fotos";
    d.zurueck = null;
    d.innerHTML = '<div class="blatt-kopf"><h2 id="hilfe-titel" tabindex="-1">Sehenswürdigkeiten</h2><button type="button" class="ds-knopf ds-klein ds-zweit" data-a="sehens-zu">Schließen</button></div>' +
      '<div class="blatt-inhalt"><p class="hinweis">' + (!n ? "Bei diesen Fotos ist kein Ort gespeichert. Die Wikipedia kann deshalb nicht in der Nähe suchen, über den Namen aber schon."
        : mitOrt + (n === 1 ? " entstanden alle an einem Ort." : " entstanden an " + n + " Orten.") +
          " Wähle bei jedem Stopp, was ihr dort gesehen habt. Gefundene Einträge in der Nähe, sortiert nach Entfernung. Ein Foto antippen zeigt es groß.") + "</p>" +
      '<ol class="sh-stopps">' + st.map(function (s, i) {
        var zeit = s.von ? s.von + (s.bis ? " – " + s.bis : "") + " Uhr" : "", anzahl = s.fotos.length + (s.fotos.length === 1 ? " Foto" : " Fotos");
        return '<li class="sh-stopp"><h3>' + esc(s.ohneOrt ? "Fotos ohne Ort · " + s.fotos.length : ["Stopp " + (i + 1), zeit, anzahl].filter(Boolean).join(" · ")) + "</h3>" +
          '<div class="sh-bilder">' + s.fotos.slice(0, 4).map(function (f, k) {
            return '<button type="button" class="sh-bild" data-a="sehens-foto" data-s="' + i + '" data-k="' + k + '" aria-label="' + (f.video ? "Video " : "Foto ") + (k + 1) + (s.ohneOrt ? " ohne Ort" : " von Stopp " + (i + 1)) + ' groß ansehen">' + bild(f.datei, "") +
              (f.video ? '<span class="sh-film" aria-hidden="true">▶</span>' : "") + "</button>";
          }).join("") + (s.fotos.length > 4 ? '<button type="button" class="sh-bild sh-mehr" data-a="sehens-foto" data-s="' + i + '" data-k="4" aria-label="' + (s.fotos.length - 4) + (s.fotos.length === 5 ? " weiteres Foto" : " weitere Fotos") + ' ansehen">+' + (s.fotos.length - 4) + "</button>" : "") + "</div>" +
          '<div class="sh-treffer" id="sh-' + i + '" aria-live="polite"></div></li>';
      }).join("") + "</ol>" +
      (n ? '<p class="klein-text leise">' + esc(O.LIZENZ) + " Bitte prüfen, ob der Eintrag wirklich euren Ort meint.</p>" : "") + "</div>" +
      '<div class="blatt-fuss">' + (n ? '<button type="button" class="ds-knopf ds-zweit" data-a="sehens-ki" id="sh-ki" disabled>Mit KI zusammenfassen</button>' +
        '<button type="button" class="ds-knopf" data-a="sehens-nehmen" id="sh-nehmen" disabled>In den Text übernehmen</button>'
        : '<button type="button" class="ds-knopf ds-zweit" data-a="sehens-name" id="sh-name">Über den Namen suchen</button>') + "</div>";
    bilderLaden(d);
    // Das Ereignis „close“ kommt erst nach dem Schließen an. Wird das Fenster gleich wieder geöffnet, darf ein verspätetes nicht die neue
    // Suche abbrechen: nur für die eigene Suche und nur, wenn das Fenster wirklich zu ist.
    d.addEventListener("close", function zu() {
      if (d.open) return;
      d.removeEventListener("close", zu);
      if (lauf.ctrl) lauf.ctrl.abort();
      if (sehens === lauf) sehens = null;
    });
    if (!d.open) d.showModal();
    $("#hilfe-titel").focus();
    st.forEach(function (s, i) { sehensStopp(i); });
  }
  // Kein Foto mit Ort: wie „Infos zum Ort“ über den Namen des Ortes oder den Titel des Ereignisses suchen
  function sehensName() {
    var e = sehens && sehens.e, name = e ? (e.ort.name || e.titel || "").trim() : "";
    if (!e) return;
    if (!name) { melden("Trage im Ereignis oben einen Titel oder unter „Ort“ einen Namen ein, dann wird über den Namen gesucht.", "fehler", 10000); return; }
    return fensterZu($("#hilfe")).then(function () {
      if (z.ereignis !== e) return;
      melden("Gesucht wird über den Namen „" + name + "“.", "", 5000);
      return ortInfos("e");
    }).catch(fehlerMelden);
  }
  function sehensSuchen(i) {
    var lauf = sehens, s = lauf && lauf.stopps[i];
    if (!s || s.ohneOrt) return Promise.resolve();
    s.zustand = "laden"; sehensStopp(i);
    return O.suchen({ lat: s.lat, lon: s.lon }, { radius: 500, weiter: 2000, mindestens: 2, anzahl: 5, max: 360, zeit: 6000, signal: lauf.ctrl ? lauf.ctrl.signal : undefined })
      .then(function (liste) { s.liste = liste; s.wahl = -1; s.zustand = liste.length ? "treffer" : "leer"; },
        function (e) { if (e && e.code === O.ABGEBROCHEN) return; s.zustand = navigator.onLine === false ? "offline" : "stoerung"; })
      .then(function () { if (sehens === lauf) sehensStopp(i); });
  }
  function sehensStopp(i) {
    var s = sehens.stopps[i], f = $("#sh-" + i);
    if (!f) return;
    if (s.zustand === "laden") f.innerHTML = '<p class="klein-text leise">Schlage nach …</p>';
    else if (s.ohneOrt) f.innerHTML = '<p class="klein-text leise">Ein Foto antippen zeigt es groß. Dort kannst du es beschriften' +
      (bildFrageMoeglich() && s.fotos.some(function (x) { return !x.video; }) ? " und mit „Was ist auf dem Bild?“ eine KI fragen" : "") + ".</p>";
    else if (s.zustand === "leer") f.innerHTML = '<p class="klein-text leise">Dazu hat die Wikipedia in der Nähe nichts gefunden.</p>';
    else if (s.zustand === "stoerung" || s.zustand === "offline") {
      f.innerHTML = '<div class="hinweis warn" role="alert"><p>' + esc(s.zustand === "offline" ? "Kein Internet. Die Sehenswürdigkeiten brauchen eine Verbindung." : O.STOERUNG_TEXT) + "</p>" +
        '<button type="button" class="ds-knopf ds-klein ds-zweit" data-a="sehens-nochmal" data-i="' + i + '">Nochmal versuchen</button></div>';
    } else {
      f.innerHTML = '<fieldset class="sh-wahl"><legend class="leise klein-text">Was habt ihr hier gesehen?</legend>' + s.liste.map(function (p, j) {
        return '<label class="sh-eintrag"><input type="radio" name="sh-' + i + '" value="' + j + '"' + (s.wahl === j ? " checked" : "") + ">" +
          "<span><b>" + esc(p.titel) + "</b>" + (p.kurz || p.abstand != null ? '<span class="klein-text leise">' + esc([p.kurz, p.abstand != null ? O.entfernung(p.abstand) + " entfernt" : ""].filter(Boolean).join(" · ")) + "</span>" : "") +
          "<span class=\"sh-text\">" + esc(p.text) + "</span></span></label>";
      }).join("") + '<label class="sh-eintrag"><input type="radio" name="sh-' + i + '" value="-1"' + (s.wahl < 0 ? " checked" : "") + "><span>Nichts davon</span></label></fieldset>";
      f.onchange = function (ev) { if (ev.target.name === "sh-" + i) { s.wahl = +ev.target.value; sehensKnoepfe(); } };
    }
    sehensKnoepfe();
    if (stoppFoto && stoppFoto.s === s) stoppFotoZeigt();   // das große Foto ist schon offen: Vorschläge nachreichen
  }
  // ----- Foto eines Stopps groß, mit Bildtext, Vorschlägen und Infos zum Foto (Karte #200, Etappe 1) -----
  // Das Fenster liegt über „Sehenswürdigkeiten“; die Auswahl dort bleibt, wie sie ist. Gefragt wird die Wikipedia nach der Position
  // dieses Fotos (nicht der Mitte des Stopps), nur auf Knopfdruck.
  var stoppFoto = null;   // { s: Stopp, nr: Nummer des Stopps, k: Nummer des Fotos im Stopp, f: Foto, zoom, ctrl, infos, sucht, stand }
  function stoppFotoOeffnen(nr, k) {
    var s = sehens && sehens.stopps[nr], n = s ? s.fotos.length : 0, d = $("#stoppfoto"), i;
    if (!n) return;
    k = (k + n) % n;
    var f = s.fotos[k], was = f.video ? "Video" : "Foto";
    i = z.ereignis ? z.ereignis.fotos.indexOf(f) : -1;
    if (i < 0) return;
    diktatEnde();
    stoppFotoAufraeumen();
    var lauf = stoppFoto = { s: s, nr: nr, k: k, f: f, zoom: null, ctrl: null, infos: [], sucht: false, stand: f.text || "" };
    d.innerHTML = '<div class="blatt-kopf"><h2 id="sf-titel" tabindex="-1">' + was + " " + (k + 1) + " von " + n + '</h2><button type="button" class="ds-knopf ds-klein" data-a="sf-zu">Fertig</button></div>' +
      '<div class="blatt-inhalt"><div class="sf-buehne" id="sf-buehne">' + (f.video ? '<video id="sf-film" controls playsinline></video>' : bild(f.datei, f.text || was + " " + (k + 1))) + "</div>" +
      '<div class="sf-leiste">' + (n > 1 ? '<button type="button" class="rund" data-a="sf-um" data-um="-1" aria-label="Vorheriges">‹</button>' : "") +
      (f.video ? "" : '<button type="button" class="ds-knopf ds-zweit" data-a="sf-zoom" id="sf-zoom">Vergrößern</button>') +
      (n > 1 ? '<button type="button" class="rund" data-a="sf-um" data-um="1" aria-label="Nächstes">›</button>' : "") + "</div>" +
      zeile("Bildtext", "foto.text", f.text, "Was ist auf dem " + was + " zu sehen?", { id: "sf-text", waechst: 0.5, attribute: { "data-i": i, enterkeyhint: "done" } }) +
      '<button type="button" class="ds-knopf ds-klein ds-zweit" data-a="sf-vorher" id="sf-vorher" hidden>↶ Vorheriger Bildtext</button>' +
      '<div class="ki-da" id="sf-da" role="status" hidden><span>✓ Steht jetzt unter diesem ' + was + '.</span><button type="button" class="ds-knopf ds-klein ds-zweit" data-a="tag-ansehen" data-wer="foto">' + was + ' ansehen</button><button type="button" class="ds-knopf ds-klein ds-zweit" data-a="tag-ansehen" data-wer="e">Ereignis ansehen</button></div>' +
      '<div id="sf-zeigt"></div>' +
      '<div id="sf-daten">' + stoppFotoDaten(f) + "</div>" +
      (M.fotoPos(f.pos) ? '<div class="sf-infos"><button type="button" class="ds-knopf ds-zweit" data-a="sf-infos" id="sf-infos-knopf">Infos zu diesem ' + was + '</button><div id="sf-treffer" class="treffer" aria-live="polite"></div></div>' : "") +
      (!f.video && bildFrageMoeglich() ? '<div class="sf-infos"><button type="button" class="ds-knopf ds-zweit" data-a="sf-ki" id="sf-ki-knopf">Was ist auf dem Bild?</button><div id="sf-ki" class="sf-ki"></div><div id="sf-ki-vorschlag" class="sf-ki" aria-live="polite"></div></div>' : "") + "</div>";
    bilderLaden(d);
    if (f.video) Promise.all([bildUrl(f.datei), bildUrl(f.video)]).then(function (u) { var v = $("#sf-film"); if (v && stoppFoto === lauf) { v.poster = u[0]; v.src = u[1]; } });
    else lauf.zoom = window.ImagicruiseFotoZoom.an($("#sf-buehne"), $("#sf-buehne img"), {
      rollen: d.querySelector(".blatt-inhalt"),
      wischen: n > 1 ? function (um) { stoppFotoOeffnen(nr, k + um); } : null,
      geaendert: function (faktor) { var b = $("#sf-zoom"); if (b) b.textContent = faktor > 1 ? "Ganzes Foto" : "Vergrößern"; }
    });
    d.zurueck = function () { if (!lauf.zoom || lauf.zoom.faktor() === 1) return false; lauf.zoom.zuruecksetzen(); return true; };   // Zurück-Taste: erst wieder das ganze Foto
    stoppFotoZeigt(); stoppFotoVorher();
    if (!d.open) d.showModal();
    T.aktualisieren(d);
    $("#sf-titel").focus({ preventScroll: true });
  }
  // „Dieses Foto zeigt …“: die Einträge des Stopps; ein Tipp schreibt den Namen als Bildtext
  function stoppFotoZeigt() {
    var s = stoppFoto.s, f = $("#sf-zeigt"), text = $("#sf-text") ? $("#sf-text").value.trim() : "";   // aus dem Feld: f.text kommt beim Tippen erst danach
    if (!f) return;
    if (s.zustand === "laden") f.innerHTML = '<p class="klein-text leise">Vorschläge werden geladen …</p>';
    else if (s.zustand !== "treffer") f.innerHTML = "";
    else if (f.querySelector("button")) Array.prototype.forEach.call(f.querySelectorAll("button"), function (b, j) {   // schon da: nur die Markierung ändern, der Fokus bleibt
      var an = kurzName(s.liste[j].titel) === text;
      b.className = an ? "an" : ""; b.setAttribute("aria-pressed", an);
    });
    else f.innerHTML = '<div class="feld"><span class="feldname" id="sf-zeigt-name">Dieses ' + (stoppFoto.f.video ? "Video" : "Foto") + ' zeigt …</span><div class="arten" role="group" aria-labelledby="sf-zeigt-name">' + s.liste.map(function (p, j) {
      var an = kurzName(p.titel) === text;
      return '<button type="button" data-a="sf-name" data-j="' + j + '" class="' + (an ? "an" : "") + '" aria-pressed="' + an + '">' + esc(kurzName(p.titel)) + "</button>";
    }).join("") + "</div></div>";
  }
  // Selbst Geschriebenes geht nicht verloren: Je Foto merkt sich der Stopp die eigenen Fassungen, solange „Sehenswürdigkeiten“ offen
  // ist (auch beim Blättern). Eingesetzte Vorschläge zählen nicht dazu; hat man sie ergänzt, schon.
  function stoppFotoMerker() {
    var liste = stoppFoto.s.eigene || (stoppFoto.s.eigene = []), m = liste.filter(function (x) { return x.f === stoppFoto.f; })[0];
    if (!m) liste.push(m = { f: stoppFoto.f, texte: [], eingesetzt: null, geleert: "" });
    return m;
  }
  function eigenerText(m, text) { return !!text.trim() && text !== m.eingesetzt; }
  function stoppFotoVorher() {
    var m = stoppFotoMerker(), jetzt = $("#sf-text").value, b = $("#sf-vorher"), hatte = document.activeElement === b;
    b.hidden = !m.texte.some(function (t) { return t !== jetzt; });
    if (b.hidden && hatte) $("#sf-titel").focus({ preventScroll: true });   // nicht ins Textfeld: am Handy ginge die Tastatur auf
  }
  function stoppFotoSchreiben(text) {
    var feld = $("#sf-text");
    feld.value = text;
    feld.dispatchEvent(new Event("input", { bubbles: true }));
    stoppFotoMerker().geleert = "";
    // War vorher mit ✕ geleert, zeigt der Knopf noch „↶“. Mit Text im Feld stellt ein Klick darauf nur ✕ wieder her (Baustein textfeld ab 1.2.0)
    var rueck = $('#stoppfoto [data-tf-aktion="leeren"][data-rueck="1"]');
    if (rueck && text) rueck.click();
    stoppFotoVorher();
  }
  function stoppFotoText(text) {
    var feld = $("#sf-text"), m, alt;
    if (!feld) return;
    text = T.eineZeile(text);                               // wie das Feld: ohne Zeilenumbrüche
    diktatEnde();                                           // sonst schreibt die laufende Aufnahme den Vorschlag wieder weg
    m = stoppFotoMerker(); alt = feld.value || m.geleert;   // auch ein gerade mit ✕ geleerter Text zählt
    if (feld.value === text) { $("#sf-da").hidden = false; stelleZeigen(feld); return; }
    if (eigenerText(m, alt)) m.texte = m.texte.filter(function (t) { return t !== alt; }).concat(alt);
    m.eingesetzt = text;
    stoppFotoSchreiben(text);
    $("#sf-da").hidden = false; stelleZeigen(feld);
  }
  // „Vorheriger Bildtext“: die letzte eigene Fassung; die jetzige eigene rückt nach hinten und bleibt erreichbar
  function stoppFotoZurueck() {
    var m = stoppFotoMerker(), jetzt = $("#sf-text").value, rest = m.texte.filter(function (t) { return t !== jetzt && t !== m.geleert; }), t;
    if (!jetzt && m.geleert) rest.push(m.geleert);          // gerade mit ✕ geleert: das ist die letzte eigene Fassung
    t = rest.pop();
    if (t == null) return;
    diktatEnde();
    m.texte = (eigenerText(m, jetzt) ? [jetzt] : []).concat(rest);
    stoppFotoSchreiben(t);
  }
  // Was vom Foto gespeichert ist: Aufnahmezeit und Ort (Karte #206); alles andere fällt beim Einlesen weg
  function stoppFotoDaten(f) {
    var i = { zeit: f.zeit || "", lat: f.pos ? f.pos.lat : null, lon: f.pos ? f.pos.lon : null, art: f.video ? "video" : "foto" };
    var zeilen = window.ImagicosmosFotoDaten.infoZeilen(i, { nur: ["zeit", "ort"] });
    zeilen.forEach(function (x) { if (x.fehlt) x.wert = "Nicht gespeichert"; });   // im Original kann es trotzdem stehen (ältere Reisen)
    return window.ImagicosmosFotoAuswahl.infoHtml(zeilen, fotoInfoSatz(i));
  }
  function stoppFotoInfos() {
    var lauf = stoppFoto, pos = lauf && lauf.f.pos, was = lauf && lauf.f.video ? "Video" : "Foto";
    if (!pos || lauf.sucht) return;
    wikipediaErlaubt("„Infos zu diesem Foto“ fragt die Wikipedia (de.wikipedia.org). Übertragen wird nur die Position, an der das Foto entstand.").then(function (ok) {
      var feld = $("#sf-treffer"), knopf = $("#sf-infos-knopf");
      if (!ok || stoppFoto !== lauf || !feld || lauf.sucht) return;
      if (lauf.ctrl) lauf.ctrl.abort();
      var ctrl = lauf.ctrl = window.AbortController ? new AbortController() : null;
      lauf.sucht = true; knopf.setAttribute("aria-disabled", "true");   // nicht „disabled“: sonst verliert die Tastatur ihren Platz
      if (feld.contains(document.activeElement)) knopf.focus({ preventScroll: true });
      feld.innerHTML = '<p class="klein-text leise">Schlage nach …</p>';
      return O.suchen({ lat: pos.lat, lon: pos.lon }, { radius: 300, weiter: 1500, mindestens: 1, anzahl: 5, max: 240, zeit: 6000, signal: ctrl ? ctrl.signal : undefined }).then(function (liste) {
        if (stoppFoto !== lauf) return;
        lauf.infos = liste;
        feld.innerHTML = !liste.length ? '<p class="klein-text leise">Dazu hat die Wikipedia in der Nähe nichts gefunden.</p>' : liste.map(function (p, j) {
          return '<div class="ortsinfo"><b>' + esc(p.titel) + "</b>" + (p.kurz || p.abstand != null ? '<span class="klein-text leise">' + esc([p.kurz, p.abstand != null ? O.entfernung(p.abstand) + " entfernt" : ""].filter(Boolean).join(" · ")) + "</span>" : "") +
            "<p>" + esc(p.text) + '</p><div class="knoepfe"><button type="button" class="ds-knopf ds-klein ds-zweit" data-a="sf-info" data-j="' + j + '" aria-label="' + esc(kurzName(p.titel)) + ': Name unter dieses ' + was + '">Name unter dieses ' + was + '</button>' +
            '<button type="button" class="ds-knopf ds-klein ds-zweit" data-a="sf-info" data-j="' + j + '" data-lang="1" aria-label="' + esc(kurzName(p.titel)) + ': Name und Infos unter dieses ' + was + '">Name und Infos unter dieses ' + was + '</button></div></div>';
        }).join("") + '<p class="klein-text leise">' + esc(O.LIZENZ) + " Bitte prüfen, ob der Eintrag wirklich zum Foto passt.</p>";
      }, function (e) {
        if (stoppFoto !== lauf || e && e.code === O.ABGEBROCHEN) return;
        feld.innerHTML = '<div class="hinweis warn" role="alert"><p>' + esc(navigator.onLine === false ? "Kein Internet. Infos zum Foto brauchen eine Verbindung." : O.STOERUNG_TEXT) + "</p>" +
          '<button type="button" class="ds-knopf ds-klein ds-zweit" data-a="sf-infos">Nochmal versuchen</button></div>';
      }).then(function () { lauf.sucht = false; knopf.removeAttribute("aria-disabled"); });
    }).catch(fehlerMelden);
  }
  function stoppFotoAufraeumen() {
    if (!stoppFoto) return;
    if (stoppFoto.ctrl) stoppFoto.ctrl.abort();
    if (stoppFoto.ki && stoppFoto.ki.url) URL.revokeObjectURL(stoppFoto.ki.url);
  }
  // ----- „Was ist auf dem Bild?“ mit der KI (Karte #200, Etappe 2) -----
  // Vor dem Senden prüft Imagicruise das Foto auf diesem Gerät auf Personen und macht Gesichter unscharf (Bausteine personenerkennung
  // und ki-personen, Regel „verpixeln“). Das Bild, das weggeht, steht erst in der Vorschau. Lässt sich nicht prüfen oder ist ein Gesicht
  // nicht sicher gefunden, geht nichts an die KI, ohne Ausweg. Am PC sendet der eigene Server mit dem Claude-Schlüssel, in der
  // Android-App teilt der Nutzer Bild und Frage mit seiner KI-App. Die Web-App hat die Erkennung nicht und deshalb auch den Knopf nicht.
  function bildFrageMoeglich() { return APP ? !!APP.bildMitTextTeilen : kiDirektMoeglich(); }
  function stoppFotoKiMeldung(text) { $("#sf-ki").innerHTML = '<p class="hinweis warn" role="alert">' + esc(text) + "</p>"; }
  function stoppFotoKi() {
    var lauf = stoppFoto, feld = $("#sf-ki"), knopf = $("#sf-ki-knopf"), PE = window.ImagicosmosPersonenErkennung, KP = window.ImagicosmosKiPersonen;
    if (!lauf || !feld || lauf.kiLaeuft) return;
    lauf.kiLaeuft = true; knopf.setAttribute("aria-disabled", "true");
    if (lauf.ki && lauf.ki.url) URL.revokeObjectURL(lauf.ki.url);
    lauf.ki = null; $("#sf-ki-vorschlag").innerHTML = "";
    feld.innerHTML = '<p class="klein-text leise" role="status">Das Foto wird auf Personen geprüft … Das passiert auf diesem Gerät.</p>';
    // grenze 0: auch kleine Gesichter im Hintergrund unscharf (der Baustein lässt sie sonst, wie sie sind)
    PE.verfuegbar().then(function (v) {
      if (!v || !v.verfuegbar) return null;
      return speicher.medium(z.reise.id, lauf.f.datei).then(function (blob) {
        if (!blob) throw new Error("Das Foto lässt sich nicht lesen.");
        return KP.fuerKi([{ id: lauf.f.datei, bild: blob }], { stufe: "verpixeln", grenze: 0, erkenner: PE, maxSeite: 1920, qualitaet: 0.85 });
      });
    }).then(function (r) {
      if (stoppFoto !== lauf) return;
      if (!r) { stoppFotoKiMeldung("Auf diesem Gerät lässt sich nicht prüfen, ob Personen auf dem Foto sind. Deshalb geht es nicht an eine KI."); return; }
      var s = r.senden[0];
      if (!s) { stoppFotoKiMeldung("Das Foto ließ sich nicht prüfen, oder darauf ist eine Person, deren Gesicht nicht sicher gefunden wurde. Deshalb geht es nicht an eine KI."); return; }
      var frage = K.bildFrage({ reise: z.reise.titel, datum: M.datumText(tag().datum), ort: z.ereignis.ort.name || tag().ort.name, titel: z.ereignis.titel, namen: lauf.s.liste.map(function (p) { return kurzName(p.titel); }) });
      lauf.ki = { bild: s.bild, url: URL.createObjectURL(s.bild), unscharf: s.aktion === "verpixeln", vorgeschlagen: frage };
      if (lauf.frage == null) lauf.frage = frage;   // schon geändert und noch einmal angetippt: die eigene Fassung bleibt
      stoppFotoKiVorschau();
    }).catch(function (e) {
      if (stoppFoto === lauf) stoppFotoKiMeldung("Das hat nicht geklappt, es wurde nichts gesendet. " + (e && e.message || ""));
    }).then(function () { lauf.kiLaeuft = false; knopf.removeAttribute("aria-disabled"); });
  }
  function stoppFotoKiVorschau() {
    var lauf = stoppFoto, k = lauf.ki;
    $("#sf-ki").innerHTML = '<div class="kasten"><h3 id="sf-ki-titel" tabindex="-1">Dieses Bild geht an die KI</h3>' +
      '<img class="sf-ki-bild" id="sf-ki-bild" alt="Vorschau: so geht das Foto an die KI" src="' + k.url + '">' +
      '<p class="klein-text">' + (k.unscharf ? "Gesichter sind unscharf gemacht. Schau bitte nach, ob keines fehlt." : "Es wurden keine erkennbaren Gesichter gefunden. Schau bitte nach, ob das stimmt.") + "</p>" +
      T.html({ id: "sf-ki-frage", name: "Deine Frage an die KI", wert: lauf.frage, platzhalter: "Was möchtest du wissen?", hoehe: 0.6, klasse: "textfeld", attribute: { maxlength: 2000, autocomplete: "off" } }) +
      '<p class="klein-text leise">Weißt du mehr über den Ort, schreib es dazu. Das hilft der KI am meisten.</p>' +
      '<button type="button" class="ds-knopf ds-klein ds-zweit" data-a="sf-ki-frage-neu" id="sf-ki-frage-neu" hidden>↶ Wieder wie vorgeschlagen</button>' +
      '<p class="klein-text leise">' + (APP ? "Die Frage kommt beim Teilen unter das Foto mit ins Bild, du musst sie nicht einfügen. Weg geht alles erst, wenn du es mit deiner KI-App teilst." : "Bild und Frage gehen mit deinem Schlüssel an Claude von Anthropic (api.anthropic.com).") + "</p>" +
      (APP ? '<div class="knoepfe"><button type="button" class="ds-knopf" data-a="sf-ki-teilen">An KI-App teilen</button></div>'
        : '<div class="knoepfe"><button type="button" class="ds-knopf" data-a="sf-ki-senden" id="sf-ki-senden" hidden>Bild an Claude senden</button></div>' +
          '<p class="hinweis" id="sf-ki-ohne" hidden>Dafür brauchst du einen eigenen Claude-Schlüssel. Du trägst ihn beim Ereignis unter „✨ KI-Hilfe“ ein.</p>') +
      '<div id="sf-ki-antwortfeld" hidden><label class="feld"><span class="feldname">' + esc(KI.TEXTE.schrittAntwort) + '</span><textarea id="sf-ki-antwort" rows="4"></textarea></label><div class="knoepfe">' +
      (kannAntwortHolen() ? '<button type="button" class="ds-knopf ds-zweit" data-a="sf-ki-einfuegen">' + esc(KI.TEXTE.antwortEinfuegen) + "</button>" : "") +
      '<button type="button" class="ds-knopf ds-zweit" data-a="sf-ki-lesen">Antwort ansehen</button></div></div></div>';
    stoppFotoKiFrageStand(); T.aktualisieren($("#sf-ki"));
    if (!APP) speicher.kiSchluessel().then(function (st) {
      if (stoppFoto !== lauf || lauf.ki !== k || !$("#sf-ki-senden")) return;
      $("#sf-ki-senden").hidden = !(st && st.vorhanden); $("#sf-ki-ohne").hidden = !!(st && st.vorhanden);
    }).catch(fehlerMelden);
    $("#sf-ki-titel").focus({ preventScroll: true });
    var hin = function () { var t = $("#sf-ki-titel"); if (t && lauf.ki === k) t.scrollIntoView({ block: "start" }); };
    hin(); $("#sf-ki-bild").addEventListener("load", hin);   // erst mit dem Bild ist das Fenster lang genug
  }
  // Die Frage lässt sich vor dem Weggeben ändern (Karte #206); „Wieder wie vorgeschlagen“ erscheint erst dann
  function stoppFotoKiFrageStand() {
    var b = $("#sf-ki-frage-neu");
    if (b && stoppFoto && stoppFoto.ki) b.hidden = stoppFoto.frage === stoppFoto.ki.vorgeschlagen;
  }
  function stoppFotoKiFrageNeu() {
    var f = $("#sf-ki-frage");
    if (!f || !stoppFoto || !stoppFoto.ki) return;
    diktatEnde();
    f.value = stoppFoto.ki.vorgeschlagen;
    f.dispatchEvent(new Event("input", { bubbles: true }));
    f.focus({ preventScroll: true });
  }
  // → die Frage aus dem Feld oder "" mit Meldung
  function stoppFotoKiFrage() {
    diktatEnde();
    var t = $("#sf-ki-frage") ? $("#sf-ki-frage").value.trim() : "";
    if (!t) melden("Bitte schreib zuerst eine Frage an die KI.", "fehler");
    return t;
  }
  // „Antwort einfügen“: In der Android-App darf die Anzeige-Komponente Kopiertes nicht lesen (der Knopf tat dort nichts, Mario 23.12.2026);
  // dort liest die Hülle, und nur auf diesen Knopfdruck
  function kannAntwortHolen() { return APP ? !!APP.einfuegen : KI.kannEinfuegen(); }
  function antwortHolen() {
    return (APP ? Promise.resolve().then(function () { return String(APP.einfuegen() || ""); }) : KI.einfuegen()).then(function (t) {
      if (!t.trim()) throw new Error("Es ist noch kein Text kopiert. Kopiere zuerst die Antwort in deiner KI-App.");
      return t;
    });
  }
  // PC: der eigene Server schickt Bild und Frage (Route /ki/bildfrage in studio.py)
  function stoppFotoKiSenden() {
    var lauf = stoppFoto, k = lauf && lauf.ki, knopf = $("#sf-ki-senden"), frage;
    if (!k || k.sendet || !(frage = stoppFotoKiFrage())) return;
    var ziel = { reise: z.reise.id, ereignis: z.ereignis.id, foto: lauf.f.datei };
    k.sendet = true; knopf.setAttribute("aria-disabled", "true");
    arbeit("Claude sieht sich das Bild an …");
    alsBase64(k.bild).then(function (b64) {
      return KI.direktSenden(frage, { adresse: "/api/v1/ki/bildfrage", kopf: speicher.kopf, daten: { bild: b64 } });
    }).catch(function (e) { return { ok: false, fehler: e && e.message }; }).then(function (r) {
      arbeitEnde(); k.sendet = false; knopf.removeAttribute("aria-disabled");
      if (!r.ok) { melden(r.fehler || "Claude hat nicht geantwortet.", "fehler", 9000); return; }
      if (stoppFoto === lauf) stoppFotoKiAntwort(r.text);
      else if (!stoppFotoGeteilt(ziel, r.text)) { kiAufheben(r.text, "Antwort von Claude angekommen, aber das Foto ist nicht mehr offen."); return; }
      melden("Antwort von Claude ist da (Kosten " + cent(r.ergebnis && r.ergebnis.kosten_usd) + ").", "gut", 7000);
    });
  }
  function alsBase64(blob) {
    return new Promise(function (ok, nein) {
      var r = new FileReader();
      r.onload = function () { ok(String(r.result).replace(/^[^,]*,/, "")); };
      r.onerror = function () { nein(new Error("Das Bild lässt sich nicht lesen.")); };
      r.readAsDataURL(blob);
    });
  }
  // Android: Bild und Frage zusammen ins Teilen-Menü. Manche KI-Apps lassen den Text weg, deshalb steht die Frage auch im Bild (K.frageInsBild)
  function stoppFotoKiTeilen() {
    var lauf = stoppFoto, k = lauf && lauf.ki, frage;
    if (!k || k.sendet || !(frage = stoppFotoKiFrage())) return;
    k.sendet = true;
    Promise.resolve().then(function () {
      if (!APP.weiterNeu()) throw new Error("Auf dem Gerät ist kein Platz für das Bild.");
      return K.frageInsBild(k.bild, frage).then(appHochladen).then(function () {
        if (stoppFoto !== lauf || lauf.ki !== k) return;
        if (!APP.weiterAblegen("foto-" + Date.now() + ".jpg") || !APP.bildMitTextTeilen(frage)) throw new Error("Teilen hat nicht geklappt.");
        KI.auftragMerken(Object.assign({ foto: lauf.f.datei }, { reise: z.reise.id, tag: tag().datum, wer: "e", ereignis: z.ereignis.id }), KI_AUFTRAG);
        $("#sf-ki-antwortfeld").hidden = false;
        melden("Die Frage steht im Bild: in der KI-App nur noch senden. Verlangt sie einen Text, schreib „Bitte antworten“. Die Antwort teilst du dann an Imagicruise oder fügst sie hier ein.", "", 10000);
      });
    }).catch(fehlerMelden).then(function () { k.sendet = false; });
  }
  function stoppFotoKiAntwort(roh) {
    var feld = $("#sf-ki-vorschlag");   // eigenes Feld: eine neue Prüfung überschreibt eine gerade geteilte Antwort nicht
    var v = K.lesen(roh) || { titel: "", text: KI.alsText(roh, 2000), pruefen: [] }, eine = function (t) { return String(t || "").replace(/\s+/g, " ").trim(); };
    v = { titel: eine(v.titel), text: eine(v.text), pruefen: v.pruefen };
    stoppFoto.vorschlag = { kurz: v.titel || v.text, lang: v.titel && v.text ? v.titel + ": " + v.text : "", text: v.text || v.titel };
    KI.auftragErledigt(KI_AUFTRAG);
    feld.innerHTML = '<div class="kasten"><h3>Antwort der KI</h3>' + (v.titel ? "<p><b>" + esc(v.titel) + "</b></p>" : "") + (v.text ? "<p>" + esc(v.text) + "</p>" : "") +
      (v.pruefen.length ? '<div class="hinweis warn"><b>Bitte prüfen:</b><ul>' + v.pruefen.map(function (x) { return "<li>" + esc(x) + "</li>"; }).join("") + "</ul></div>" : "") +
      '<p class="klein-text leise">Eine KI kann sich irren. Prüfe, ob es stimmt.</p><div class="knoepfe"><button type="button" class="ds-knopf ds-zweit" data-a="sf-ki-nehmen">Name unter dieses Foto</button>' +
      (stoppFoto.vorschlag.lang ? '<button type="button" class="ds-knopf ds-zweit" data-a="sf-ki-nehmen" data-lang="1">Name und Beschreibung unter dieses Foto</button>' : "") +
      '<button type="button" class="ds-knopf ds-zweit" data-a="sf-ki-text" id="sf-ki-text">In den Text des Ereignisses</button></div>' +
      '<div class="ki-da" id="sf-ki-da" role="status" hidden><span>✓ Steht jetzt im Ereignis bei „Was habt ihr erlebt?“, ganz unten.</span><button type="button" class="ds-knopf ds-klein ds-zweit" data-a="tag-ansehen" data-wer="e">Ereignis ansehen</button><button type="button" class="ds-knopf ds-klein ds-zweit" data-a="sf-ki-text-zurueck" id="sf-ki-text-zurueck">Rückgängig</button></div></div>';
    feld.scrollIntoView({ block: "nearest" });
  }
  // Geteilte Antwort zu einem Foto: das Foto im offenen Fenster „Sehenswürdigkeiten“ aufschlagen und die Antwort zeigen. false = geht hier nicht
  function stoppFotoGeteilt(ziel, text) {
    if (!sehens || !$("#hilfe").open || !z.ereignis || z.reise.id !== ziel.reise || z.ereignis.id !== ziel.ereignis || sehens.e !== z.ereignis) return false;
    if (!(stoppFoto && stoppFoto.f.datei === ziel.foto)) {
      var nr = -1, k = -1;
      sehens.stopps.forEach(function (s, i) { s.fotos.forEach(function (f, j) { if (f.datei === ziel.foto) { nr = i; k = j; } }); });
      if (nr < 0) return false;
      stoppFotoOeffnen(nr, k);
    }
    if (!$("#sf-ki")) return false;
    stoppFotoKiAntwort(text);
    melden("Antwort der KI angekommen.", "gut", 5000);
    return true;
  }
  function stoppFotoInfoNehmen(j, lang) {
    var p = stoppFoto && stoppFoto.infos[j];
    if (!p) return;
    stoppFotoText(kurzName(p.titel) + (lang ? ": " + O.alsText(p) : ""));
  }
  $("#stoppfoto").addEventListener("input", function (ev) {
    if (ev.target.id === "sf-ki-frage" && stoppFoto) { stoppFoto.frage = ev.target.value; stoppFotoKiFrageStand(); return; }
    if (ev.target.id !== "sf-text" || !stoppFoto) return;
    var m = stoppFotoMerker(), jetzt = ev.target.value;
    m.geleert = !jetzt && stoppFoto.stand.length > 1 && eigenerText(m, stoppFoto.stand) ? stoppFoto.stand : "";
    stoppFoto.stand = jetzt;
    $("#sf-da").hidden = true;                              // ab jetzt eigener Text
    stoppFotoZeigt(); stoppFotoVorher();
  });
  $("#stoppfoto").addEventListener("keydown", function (ev) {
    if (!stoppFoto || stoppFoto.s.fotos.length < 2 || ev.altKey || ev.ctrlKey || ev.metaKey || stoppFoto.zoom && stoppFoto.zoom.faktor() > 1 || /^(INPUT|TEXTAREA|VIDEO)$/.test(ev.target.tagName) || ev.key !== "ArrowLeft" && ev.key !== "ArrowRight") return;
    ev.preventDefault(); stoppFotoOeffnen(stoppFoto.nr, stoppFoto.k + (ev.key === "ArrowRight" ? 1 : -1));
  });
  $("#stoppfoto").addEventListener("cancel", function (ev) { if (this.zurueck && this.zurueck()) ev.preventDefault(); });   // Esc: erst wieder das ganze Foto
  $("#stoppfoto").addEventListener("close", function () {
    if (this.open) return;
    var nr = stoppFoto && stoppFoto.nr, k = stoppFoto && stoppFoto.k;
    diktatEnde();
    stoppFotoAufraeumen();
    stoppFoto = null; this.innerHTML = ""; this.zurueck = null;   // hält auch ein Video an
    if (z.ereignis && $("#e-fotos")) fotolisteZeichnen();         // Bildtexte in der Liste nachziehen
    var b = $('#hilfe [data-a="sehens-foto"][data-s="' + nr + '"][data-k="' + Math.min(k, 4) + '"]');
    if (b) b.focus({ preventScroll: true });
  });
  function sehensGewaehlt() {
    return sehens ? sehens.stopps.map(function (s) { return s.zustand === "treffer" && s.wahl >= 0 ? s.liste[s.wahl] : null; }).filter(Boolean) : [];
  }
  function sehensKnoepfe() {
    var n = sehensGewaehlt().length;
    if ($("#sh-nehmen")) $("#sh-nehmen").disabled = !n;
    if ($("#sh-ki")) $("#sh-ki").disabled = !n;
  }
  // Ein Absatz je gewähltem Stopp: „Titel: Auszug (Quelle: Wikipedia, „Titel“)“; doppelt Gewähltes nur einmal
  function sehensText() {
    var da = {};
    return sehensGewaehlt().filter(function (p) { return !da[p.titel] && (da[p.titel] = true); }).map(function (p) { return p.titel + ": " + O.alsText(p); }).join("\n\n");
  }
  function kurzName(titel) { return String(titel || "").replace(/\s*\([^)]*\)\s*$/, "") || String(titel || ""); }   // „Merkur (Planet)“ → „Merkur“
  function sehensNehmen(mitKi) {
    var e = sehens && sehens.e, neu = sehensText(), feld = $("#tf-e-text");
    if (!neu || !e || z.ereignis !== e || !feld) return;
    var alt = feld.value.replace(/\s+$/, "");
    feld.value = (alt ? alt + "\n\n" : "") + neu;
    feld.dispatchEvent(new Event("input", { bubbles: true }));
    // Bildtexte (Mario, 21.12.2026): nur der Name der Sehenswürdigkeit, nur bei Fotos ohne Bildtext
    var gewaehlt = sehens.stopps.filter(function (s) { return s.zustand === "treffer" && s.wahl >= 0; }), bildtexte = 0, namen = [];
    gewaehlt.forEach(function (s) {
      var name = kurzName(s.liste[s.wahl].titel);
      if (namen.indexOf(name) < 0) namen.push(name);
      s.fotos.forEach(function (f) { if (e.fotos.indexOf(f) >= 0 && !String(f.text || "").trim()) { f.text = name; bildtexte++; } });
    });
    if (bildtexte) { stempel("e"); fotolisteZeichnen(); }
    var anzahl = gewaehlt.length, start = gewaehlt[0];
    return fensterZu($("#hilfe")).then(function () {
      return sehensTag(namen, start);
    }).then(function (tagText) {
      if (mitKi) { kiOeffnen("e", "sehens"); return; }
      feld.scrollIntoView({ block: "center" });
      melden((anzahl === 1 ? "Ein Auszug" : anzahl + " Auszüge") + " mit Quelle übernommen" + (bildtexte ? ", " + (bildtexte === 1 ? "ein Bildtext" : bildtexte + " Bildtexte") + " ausgefüllt" : "") +
        (tagText ? ", beim Tag " + tagText : "") + ". Du kannst alles ändern.", "gut", 8000);
    });
  }
  // Auch beim Tag eintragen? (Mario, 21.12.2026) „Was war heute?“ bekommt „Besichtigt: A, B.“; ist „Ort“ leer, kommt der Name der Stadt
  // von OpenStreetMap aus der Position des ersten Stopps (nur die Position geht hin). Ergebnis: Text für die Meldung oder "".
  function sehensTag(namen, start) {
    var t = tag(), e = z.ereignis;
    if (!t || !namen.length || !e || t.ereignisse.indexOf(e) < 0) return Promise.resolve("");
    var zeile = "Besichtigt: " + namen.join(", ") + ".", textNeu = String(t.text || "").indexOf(zeile) < 0, ortLeer = !String(t.ort.name || "").trim();
    if (!textNeu && !ortLeer) return Promise.resolve("");
    return fragen("Auch beim Tag eintragen?\n\n" + (textNeu ? "„Was war heute?“: " + zeile + "\n" : "") +
      (ortLeer ? "„Ort“: der Name der Stadt. Dafür schickt Imagicruise nur die Position an OpenStreetMap (nominatim.openstreetmap.org).\n" : "") +
      "\nGeschriebenes bleibt, du kannst alles ändern.", { ja: "Eintragen", nein: "Nein danke" }).then(function (ok) {
      if (!ok || tag() !== t) return "";
      var teile = [];
      if (textNeu) { t.text = String(t.text || "").replace(/\s+$/, ""); t.text = (t.text ? t.text + "\n\n" : "") + zeile; teile.push("„Was war heute?“"); }
      stempel("tag");
      var f = $("#tf-tag-text"); if (f) f.value = t.text;
      if (!ortLeer || !start) return teile;
      if (navigator.onLine === false) { melden("Kein Internet. Den Ort des Tages kannst du später eintragen.", "fehler", 8000); return teile; }
      return fetch("https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=10&accept-language=de&lat=" + start.lat + "&lon=" + start.lon, { referrerPolicy: "no-referrer", credentials: "omit" })
        .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
        .then(function (d) {
          var a = (d && d.address) || {}, name = a.city || a.town || a.village || a.municipality || a.county || (d && d.name) || "";
          if (!name || tag() !== t || String(t.ort.name || "").trim()) return teile;
          t.ort.name = name;
          if (!M.hatKoordinaten(t.ort) && d.lat != null && isFinite(+d.lat) && isFinite(+d.lon)) { t.ort.lat = Math.round(+d.lat * 1e5) / 1e5; t.ort.lon = Math.round(+d.lon * 1e5) / 1e5; }
          stempel("tag"); ortfeldNeu("tag"); zeichneLeiste();
          teile.push("„Ort“");
          return teile;
        }, function () { melden("OpenStreetMap antwortet gerade nicht. Den Ort des Tages kannst du später eintragen.", "fehler", 8000); return teile; });
    }).then(function (teile) { return teile && teile.length ? teile.join(" und ") + " ausgefüllt" : ""; });
  }
  // Quellen aus der Wikipedia, die in einem Text stehen: [Titel]
  function wikiQuellen(text) {
    var m, aus = [], re = /\(Quelle: Wikipedia, „([^“]+)“\)/g;
    while ((m = re.exec(String(text || "")))) if (aus.indexOf(m[1]) < 0) aus.push(m[1]);
    return aus;
  }
  function ortHier(wer) {
    if (!navigator.geolocation) { melden("Dieses Gerät kann keinen Standort bestimmen.", "fehler"); return; }
    melden("Standort wird bestimmt …", "", 2500);
    navigator.geolocation.getCurrentPosition(function (p) {
      if ((wer === "e" && !z.ereignis) || !z.reise) return;
      ortSetzen(wer, p.coords.latitude, p.coords.longitude);
      melden("Position übernommen.", "gut");
    }, function (f) {
      melden(f.code === 1 ? "Der Zugriff auf den Standort wurde nicht erlaubt." : "Der Standort ließ sich nicht bestimmen.", "fehler");
    }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 });
  }
  function ortEingeben(wer) {
    var o = ortVon(wer);
    fragen("Koordinaten eingeben, Breite und Länge, zum Beispiel 41.4036, 2.1744\n\nTipp: In vielen Karten-Apps lange auf den Ort tippen und die Zahlen kopieren.",
      { ja: "Übernehmen", eingabe: "41.4036, 2.1744", wert: M.hatKoordinaten(o) ? o.lat + ", " + o.lon : "" }).then(function (text) {
      if (text == null) return;
      var k = M.koordinatenLesen(text);
      if (!k) { melden("Das habe ich nicht verstanden. Beispiel: 41.4036, 2.1744", "fehler"); return; }
      ortSetzen(wer, k.lat, k.lon);
    });
  }

  // ---------- Fotos ----------
  function fotosWaehlen(ziel) {
    z.fotoZiel = ziel;
    // In der App: Auswahl wie in der Galerie (appGalerie); eine ältere App ohne diese Möglichkeit öffnet den Dateien-Wähler (appAuswahl)
    if (APP) { if (APP.galerieOeffnen) APP.galerieOeffnen(); else APP.fotosWaehlen(); return; }
    if (katalogDa()) { katalogWaehlen(ziel, false); return; }
    katalogHinweis();
    var f = $("#datei-fotos");
    f.value = ""; f.click();
  }
  // ---------- Fotos aus dem Imagicoll-Katalog (nur PC, Karte #136 Etappe 4) ----------
  // Läuft der Katalog auf diesem PC und gibt er Fotos frei, öffnet „+ Fotos“ die Auswahl wie in der Galerie mit den Fotos des
  // Katalogs (Baustein fotoauswahl), gesprungen zum Zeitraum der Reise oder des Tags; „Aus Dateien wählen“ bleibt darin.
  // Der Stand wird vorab geholt (beim Start und wenn das Fenster wieder nach vorn kommt), denn der Dateien-Wähler öffnet
  // sich nur direkt nach dem Klick. Die Originale laufen danach durch dieselbe Vorbereitung wie gewählte Dateien.
  z.imagicoll = null;   // { installiert, verbunden, version, fehler } vom Server
  z.imagicollHinweis = false;
  function katalogStand() {
    if (!amPc || !speicher.imagicollStand) return Promise.resolve(null);
    return speicher.imagicollStand().then(function (st) { z.imagicoll = st; katalogHinweisZeigen(); return st; }, function () { z.imagicoll = null; katalogHinweisZeigen(); return null; });
  }
  katalogStand();
  window.addEventListener("focus", function () { katalogStand(); });
  function katalogDa() { return !!(amPc && z.imagicoll && z.imagicoll.verbunden); }
  function katalogHinweis() {
    if (!amPc || !z.imagicoll || !z.imagicoll.installiert || z.imagicoll.verbunden || z.imagicollHinweis) return;
    z.imagicollHinweis = "da";
    katalogHinweisZeigen();
  }
  // Der Hinweis bleibt unter den Foto-Knöpfen stehen, bis Imagicoll verbunden ist oder jemand „Verstanden“ antippt (Karte #171, B31)
  function katalogHinweisText() {
    if (z.imagicollHinweis !== "da" || !z.imagicoll || !z.imagicoll.installiert || z.imagicoll.verbunden) return "";
    return '<div class="hinweis"><p><b>Fotos direkt aus Imagicoll holen?</b> Imagicoll ist auf diesem PC, Imagicruise darf deine Fotos dort aber noch nicht sehen. ' +
      "So erlaubst du es: Imagicoll starten, dort die Einstellungen öffnen und „Imagichron und Imagicruise dürfen lesen“ einschalten.</p>" +
      '<button type="button" class="ds-knopf ds-klein ds-zweit" data-a="katalog-hinweis-weg">Verstanden</button></div>';
  }
  function katalogHinweisHtml() { return amPc ? '<div class="katalog-hinweis" role="status">' + katalogHinweisText() + "</div>" : ""; }
  function katalogHinweisZeigen() {
    document.querySelectorAll(".katalog-hinweis").forEach(function (el) { var h = katalogHinweisText(); if (!!h !== !!el.firstChild) el.innerHTML = h; });
  }
  function jahrVon(datum) { return M.istDatum(datum) ? +datum.slice(0, 4) : 0; }
  function katalogEintrag(b) {
    var video = b.art === "video";
    return { id: b.id, name: String(b.name || (video ? "video-" : "foto-") + b.id), video: video,
      // Fotos mit nur geschätztem Datum stehen unter „Ohne Datum“ (Vertrag A1); die echte Aufnahmezeit liest später die Vorbereitung
      zeit: b.sicher && typeof b.datum === "string" ? b.datum.slice(0, 10) : "",
      sterne: typeof b.sterne === "number" ? b.sterne : null, offline: !!b.offline };
  }
  // Foto-Infos (Karte #206, Bausteine fotos 1.2.0 und fotoauswahl 1.11.0): ein Satz, ob eher die Wikipedia oder die KI weiterhilft.
  // Die KI nennt er nur, wo „Was ist auf dem Bild?“ auch geht (nicht bei Videos, nicht ohne Schlüssel am PC).
  function fotoInfoSatz(i) {
    if (window.ImagicosmosFotoDaten.hatOrt(i)) return "Wikipedia kann in der Nähe suchen.";
    return (i.art === "heic" ? "Bei HEIC-Fotos kann Imagicruise den Ort nicht lesen. " : "") +
      (i.art !== "video" && bildFrageMoeglich() ? "Hier hilft eher die KI oder die Suche nach dem Namen." : "Hier hilft eher die Suche nach dem Namen.");
  }
  function katalogWaehlen(ziel, nurVideo) {
    var schonDa = schonDaPruefer(), t = ziel === "reise" ? null : tag(), von = t ? t.datum : z.reise.von, bis = t ? t.datum : z.reise.bis;
    var heute = new Date().getFullYear(), vj = jahrVon(von) || jahrVon(bis) || heute - 1, bj = jahrVon(bis) || jahrVon(von) || heute;
    arbeit("Die Fotos aus Imagicoll werden gelesen …");
    return speicher.imagicollBilder(vj, bj).then(function (bilder) {
      arbeitEnde();
      var liste = bilder.map(katalogEintrag).filter(function (e) { return !nurVideo || e.video; });
      var bewertet = liste.some(function (e) { return e.sterne; });
      return window.ImagicosmosFotoAuswahl.oeffnen({
        quelle: Object.assign({
          liste: function () { return liste; },
          vorschau: function (e) { return speicher.imagicollVorschau(e.id); }
        }, bewertet ? { sterne: function (e) { return e.sterne || null; } } : {}),
        beste: bewertet && !nurVideo ? { proTag: 5, ab: 4, knopf: "beide" } : null,
        schonDa: schonDa, schonDaText: "geholt",
        // Foto-Infos erst auf Knopfdruck und ohne 📍: Der Katalog gibt nur ganze Originale heraus, für jedes sichtbare Foto wäre das zu viel
        infos: { satz: fotoInfoSatz, lesen: function (e) {
          if (e.offline) throw new Error("Das Original ist gerade nicht erreichbar.");
          return e.video ? {} : speicher.imagicollDatei(e.id, e.name);
        } },
        markierung: function (e) { return e.offline ? { text: "⚠", name: "Original gerade nicht erreichbar" } : null; },
        titel: nurVideo ? "Video aus Imagicoll" : ziel === "reise" ? "Fotos der Reise aus Imagicoll" : ziel === "tag" ? "Fotos zum Tag aus Imagicoll" : "Fotos zum Ereignis aus Imagicoll",
        knopf: nurVideo ? "Video holen" : "Fotos holen", filter: nurVideo ? "video" : "alle", hoechstens: nurVideo ? 1 : 0,
        von: M.istDatum(von) ? von : "", bis: M.istDatum(bis) ? bis : "",
        weitere: { text: "Aus Dateien wählen", aktion: function () {
          z.fotoZiel = ziel;
          var f = $(nurVideo ? "#datei-video" : "#datei-fotos"); f.value = ""; f.click();
        } }
      });
    }, function (f) { arbeitEnde(); katalogStand(); throw f; }).then(function (gewaehlt) {
      if (!gewaehlt || !gewaehlt.length || !z.reise) return;
      var fotos = gewaehlt.filter(function (e) { return !e.video; }), videos = gewaehlt.filter(function (e) { return e.video; });
      var vorgemerkt = videos.map(function (e) { return { video: true, eintrag: e, zeit: e.zeit || "", lat: null, lon: null }; });
      return fotosEinlesen(fotos.map(function (e) {
        return { name: e.name, her: M.herkunft(e.name, e.zeit), nochmal: schonDa(e), holen: function () { return speicher.imagicollDatei(e.id, e.name); } };
      }), ziel, vorgemerkt).then(function (auftraege) {
        return videosAbarbeiten(auftraege, function (v) { return speicher.imagicollDatei(v.eintrag.id, v.eintrag.name); });
      });
    }).catch(fehlerMelden);
  }
  // Fotos aufbereiten und im Speicher ablegen → Liste { datei, breite, hoehe, zeit, lat, lon }
  function fotosVorbereiten(dateien) {
    var fertig = [], fehler = 0, heic = false;
    var beginn = Date.now(), naechstes = 0, erledigt = 0;
    // Vorverkleinerte Fotos aus der App (datei.schnell) sind klein: drei gleichzeitig. Volle Originale einzeln (Arbeitsspeicher).
    var gleichzeitig = dateien.length && dateien.every(function (d) { return d.schnell; }) ? 3 : 1;
    function zeigen() { arbeit("Fotos werden vorbereitet … " + Math.min(erledigt + 1, dateien.length) + " von " + dateien.length, erledigt, dateien.length); }
    function einer() {
      if (naechstes >= dateien.length) return Promise.resolve();
      var i = naechstes++, datei = dateien[i];
      // In der App kommt ein Foto erst jetzt aus dem Speicher des Handys (datei.holen), nicht alle auf einmal
      return (datei.holen ? datei.holen() : Promise.resolve(datei)).then(F.aufbereiten).then(function (b) {
        return speicher.mediumSpeichern(z.reise.id, b.datei, b.blob).then(function () {
          z.urls[z.reise.id + "/" + b.datei] = Promise.resolve(URL.createObjectURL(b.blob));
          fertig[i] = { datei: b.datei, breite: b.breite, hoehe: b.hoehe, zeit: b.zeit, lat: b.lat, lon: b.lon, her: datei.her || M.herkunft(datei.name, b.zeit), nochmal: !!datei.nochmal };
        });
      }, function (e) { fehler++; if (e && e.code === "heic") heic = true; }).then(function () { erledigt++; zeigen(); return einer(); });
    }
    return speichernJetzt().then(function () {
      zeigen();
      var reihen = [];
      for (var k = 0; k < gleichzeitig; k++) reihen.push(einer());
      return Promise.all(reihen);
    }).then(function () {
      fertig = fertig.filter(Boolean);   // Reihenfolge wie gewählt, Lücken (nicht lesbare Dateien) entfernen
      z.vorbereitung = { fotos: dateien.length, gleichzeitig: gleichzeitig, ms: Date.now() - beginn };   // für Tests und Fehlersuche
      arbeitEnde();
      if (heic) melden("HEIC-Fotos (iPhone) kann dieser Browser nicht öffnen. Bitte als JPG exportieren.", "fehler");
      else if (fehler) melden(fehler + (fehler === 1 ? " Datei konnte" : " Dateien konnten") + " nicht gelesen werden.", "fehler");
      return fertig;
    }, function (e) { arbeitEnde(); throw e; });
  }
  function fotoEintrag(f) { var e = { datei: f.datei, text: "", breite: f.breite, hoehe: f.hoehe }; if (f.her) e.her = f.her; if (M.istAufnahmezeit(f.zeit)) e.zeit = f.zeit; var p = M.fotoPos(f); if (p) e.pos = p; return e; }
  // Ältere Fotos (Karte #188, #195): fehlende Aufnahmezeit und -ort nachtragen, wenn dasselbe Foto noch einmal geholt wird. true = geändert
  function fotoNachtragen(alt, f) {
    var neu = false, p = M.fotoPos(f);
    if (!alt.zeit && M.istAufnahmezeit(f.zeit)) { alt.zeit = f.zeit; neu = true; }
    if (!alt.pos && p) { alt.pos = p; neu = true; }
    return neu;
  }
  // ----- Nichts doppelt holen (Karte #155) -----
  // In der Auswahl: schonDa(eintrag) → steht schon in der Reise (Merker `her`); der Baustein fotoauswahl kennzeichnet es und lässt es bei „Alle“ aus
  function schonDaPruefer() {
    var da = {};
    M.alleFotos(z.reise).forEach(function (x) { if (x.foto.her) da[x.foto.her] = true; });
    return function (e) { return !!da[M.herkunft(e.name, e.zeit)]; };
  }
  // Vorauswahl für ein Ereignis mit „von“ und „bis“: eintrag → wurde es an diesem Tag in dieser Zeit (Bordzeit) aufgenommen? (Karte #188)
  function zeitraumVorwahl(e, t) {
    var probe = { zeit: e.zeit, ende: e.ende }, datum = t.datum, uhr = M.fotouhrSauber(t.fotouhr);
    return function (x) { var s = String(x.zeit || ""); return s.slice(0, 10) === datum && M.imZeitraum(probe, M.zeitVerschieben(s.slice(11, 16), uhr)); };
  }
  // Beim Einteilen auf Tage: Fotos, die es in der Reise schon gibt (gleiche Prüfsumme, auch als Original eines bearbeiteten), auslassen.
  // Der Merker wird dabei nachgetragen (ältere Fotos) oder erneuert (kam das Foto über „Teilen“, nennt die Galerie manchmal ein anderes Datum). Beim einzelnen Ereignis gilt das nicht: Dort darf ein Foto bewusst zweimal vorkommen.
  function ohneDoppelte(fotos) {
    var da = {};
    M.alleFotos(z.reise).forEach(function (x) { da[x.foto.original || x.foto.datei] = x.foto; });
    return fotos.filter(function (f) {
      var alt = da[f.datei];
      if (!alt || f.nochmal) { da[f.datei] = alt || f; return true; }   // nochmal: in der Auswahl gekennzeichnet und trotzdem angetippt
      if (f.her && alt.her !== f.her) { alt.her = f.her; z.offen = true; speichernBald(); }
      if (fotoNachtragen(alt, f)) { z.offen = true; speichernBald(); }   // ältere Fotos: Aufnahmezeit und -ort nachtragen (Karte #188, #195)
      return false;
    });
  }
  // Videos (seit 19.11.2026) laufen beim Einteilen mit: { video: true, zeit, lat, lon, eintrag } – mit Aufnahmezeit und -ort wie Fotos.
  // Ins Ereignis kommen sie erst danach, einzeln über videoEinlesen (Zuschneiden); gruppeAlsEreignis merkt sie in auftraege vor.
  function gruppeAlsEreignis(g, auftraege, verschiebung) {
    var e = M.neuesEreignis("sonstiges");
    e.zeit = M.zeitVerschieben(g.zeit, verschiebung); e.ende = M.zeitVerschieben(g.ende, verschiebung);   // in Bordzeit (Karte #64)
    if (g.lat != null) { e.ort.lat = g.lat; e.ort.lon = g.lon; }
    e.fotos = g.fotos.filter(function (f) { return !f.video; }).map(fotoEintrag);
    g.fotos.forEach(function (f) { if (f.video && auftraege) auftraege.push({ ereignis: e, video: f, neu: !e.fotos.length }); });
    return e;
  }
  // Reiseplan Stufe 2 (Karte #64): statt einer Rückfrage je Fotogruppe eine Übersicht „Fotos zuordnen“, sobald ein Zieltag einen Reiseplan hat.
  // Je Gruppe ein Ziel: passendes geplantes Ereignis (vorgewählt), ein anderes Ereignis des Tages, „Freie Zeit“ oder ein eigenes Ereignis;
  // je Tag die Uhr der Fotos (Abstand zur Bordzeit, tage[].fotouhr). Ergebnis: Promise mit dem Ziel je Gruppe, in der Reihenfolge der Gruppen:
  // { e: Ereignis } | { frei: true } | null (eigenes Ereignis)
  var FREI_MERKER = "imagicruise.freieZeit";
  function fotouhrText(m) {
    if (!m) return "wie Bordzeit";
    var a = Math.abs(m), h = Math.floor(a / 60), r = a % 60;
    return "Bordzeit " + (m > 0 ? "+" : "−") + (h ? h + (r ? ":" + ("0" + r).slice(-2) : "") + " h" : r + " min");
  }
  function zuordnen(gruppen, tagZu) {
    var vorschlaege = M.zuordnungVorschlagen(gruppen, tagZu);
    // Ohne Reiseplan keine Übersicht: Was im Zeitraum eines Ereignisses liegt, kommt gleich dorthin (Karte #188)
    if (!vorschlaege.some(function (v) { return M.tagMitPlan(v.tag); })) return Promise.resolve(vorschlaege.map(function (v) { return v.ereignis ? { e: v.ereignis } : null; }));
    var d = $("#zuordnen"), tage = [], uhr = {}, frei = false, beruehrt = {};
    try { frei = localStorage.getItem(FREI_MERKER) === "1"; } catch (e) { /* ohne Speicher */ }
    vorschlaege.forEach(function (v) { if (v.tag && tage.indexOf(v.tag) < 0) { tage.push(v.tag); uhr[v.tag.datum] = M.fotouhrSauber(v.tag.fotouhr) || 0; } });
    function wert(i) {
      var v = vorschlaege[i];
      return v.ereignis ? "e:" + v.ereignis.id : frei ? "frei" : "neu";
    }
    function zielOptionen(t, i) {
      var w = wert(i), h = "";
      M.ereignisseSortiert(t).forEach(function (e) {
        var name = (e.zeit ? e.zeit + " · " : "") + (e.titel || Arten.ereignisart(e.art).name) + (e.geplant === true ? " (geplant)" : "");
        h += '<option value="e:' + esc(e.id) + '"' + (w === "e:" + e.id ? " selected" : "") + ">" + esc(name) + "</option>";
      });
      return h + '<option value="frei"' + (w === "frei" ? " selected" : "") + ">" + esc(M.FREIE_ZEIT) + "</option>" +
        '<option value="neu"' + (w === "neu" ? " selected" : "") + ">Eigenes Ereignis</option>";
    }
    function uhrOptionen(t) {
      var w = uhr[t.datum], h = "", liste = [];
      for (var m = -720; m <= 840; m += 60) liste.push(m);
      if (liste.indexOf(w) < 0) { liste.push(w); liste.sort(function (a, b) { return a - b; }); }
      liste.forEach(function (m) { h += '<option value="' + m + '"' + (m === w ? " selected" : "") + ">" + esc(fotouhrText(m)) + "</option>"; });
      return h;
    }
    function zeile(g, i) {
      var t = vorschlaege[i].tag, bilder = "", n = g.fotos.length, verschoben = uhr[t.datum];
      g.fotos.slice(0, 4).forEach(function (f) { bilder += f.video ? '<span class="zu-video">▶</span>' : '<img alt="" data-datei="' + esc(f.datei) + '">'; });
      var zeit = g.zeit ? M.zeitVerschieben(g.zeit, verschoben) + (g.ende ? "–" + M.zeitVerschieben(g.ende, verschoben) : "") + " Uhr" : "ohne Uhrzeit";
      return '<div class="zu-gruppe" data-i="' + i + '"><div class="zu-bilder">' + bilder + (n > 4 ? '<span class="zu-mehr">+' + (n - 4) + "</span>" : "") + "</div>" +
        '<div class="zu-text"><b>' + (n === 1 ? "1 Aufnahme" : n + " Aufnahmen") + "</b> · " + esc(zeit) +
        (vorschlaege[i].ereignis ? ' <span class="zu-passt">passt ' + (typeof vorschlaege[i].ereignis.geplant === "boolean" ? "zum Plan" : "zur Uhrzeit") + "</span>" : "") + "</div>" +
        '<label class="feld zu-ziel"><span>Wohin?</span><select data-i="' + i + '">' + zielOptionen(t, i) + "</select></label></div>";
    }
    function zeichnen() {
      var h = "";
      tage.forEach(function (t) {
        h += '<section class="zu-tag"><div class="zu-tagkopf"><h3>' + esc(M.wochentag(t.datum) + ", " + M.datumText(t.datum)) + "</h3>" +
          '<label class="feld zu-uhr"><span>Uhr der Fotos</span><select data-uhr="' + esc(t.datum) + '">' + uhrOptionen(t) + "</select></label></div>";
        gruppen.forEach(function (g, i) { if (vorschlaege[i].tag === t) h += zeile(g, i); });
        h += "</section>";
      });
      $("#zu-liste").innerHTML = h;
      Array.prototype.forEach.call(d.querySelectorAll("img[data-datei]"), function (img) {
        var u = z.urls[z.reise.id + "/" + img.dataset.datei];
        if (u) u.then(function (x) { img.src = x; });
      });
    }
    var plan = vorschlaege.filter(function (v) { return v.ereignis && typeof v.ereignis.geplant === "boolean"; }).length;
    d.innerHTML = '<div class="blatt-kopf"><h2 id="zu-titel" tabindex="-1">Fotos zuordnen</h2></div><div class="blatt-inhalt">' +
      '<p class="zu-hinweis">' + (plan ? (plan === 1 ? "Eine Fotogruppe passt" : plan + " Fotogruppen passen") + " zu deinem Reiseplan und " + (plan === 1 ? "ist" : "sind") + " schon zugeordnet. " : "") +
      "Wähle für jede Gruppe, wohin sie gehört. Geplantes wird beim Zuordnen als erlebt abgehakt.</p>" +
      '<label class="zu-frei"><input type="checkbox" id="zu-frei"' + (frei ? " checked" : "") + "> Übrige Fotos in „" + esc(M.FREIE_ZEIT) + "“ statt je ein eigenes Ereignis</label>" +
      '<div id="zu-liste"></div>' +
      '<p class="zu-hinweis klein">„Uhr der Fotos“: Zeigt die Kamera Ortszeit und weicht die Bordzeit davon ab, hier den Unterschied wählen. Dann passen die Uhrzeiten zum Plan.</p>' +
      '</div><div class="blatt-fuss"><button type="button" class="ds-knopf ds-zweit" id="zu-nein">Nichts zuordnen</button><button type="button" class="ds-knopf" id="zu-ja">Übernehmen</button></div>';
    zeichnen();
    d.onchange = function (ev) {
      var el = ev.target;
      if (el.id === "zu-frei") {
        frei = el.checked;
        try { localStorage.setItem(FREI_MERKER, frei ? "1" : "0"); } catch (e) { /* ohne Speicher */ }
        Array.prototype.forEach.call(d.querySelectorAll("select[data-i]"), function (s) {
          if (!beruehrt[s.dataset.i] && (s.value === "neu" || s.value === "frei")) s.value = frei ? "frei" : "neu";
        });
      } else if (el.dataset.uhr) {
        // Uhr geändert: Vorschläge dieses Tages neu rechnen (von Hand gewählte Ziele bleiben)
        var t = tage.filter(function (x) { return x.datum === el.dataset.uhr; })[0], alt = t.fotouhr, gewaehlt = {};
        Array.prototype.forEach.call(d.querySelectorAll("select[data-i]"), function (s) { if (beruehrt[s.dataset.i]) gewaehlt[s.dataset.i] = s.value; });
        uhr[t.datum] = +el.value;
        t.fotouhr = +el.value; vorschlaege.forEach(function (v, i) { if (v.tag === t) v.ereignis = M.zielFuer(t, gruppen[i]); });
        if (alt == null) delete t.fotouhr; else t.fotouhr = alt;   // erst beim Übernehmen speichern
        zeichnen();
        Object.keys(gewaehlt).forEach(function (i) { d.querySelector('select[data-i="' + i + '"]').value = gewaehlt[i]; });
      } else if (el.dataset.i != null) beruehrt[el.dataset.i] = true;
    };
    arbeitEnde();
    return new Promise(function (ok) {
      d.returnValue = "nein";
      $("#zu-nein").onclick = function () { d.close("nein"); };
      $("#zu-ja").onclick = function () { d.close("ja"); };
      d.onclose = function () {
        var ja = d.returnValue === "ja", erg = gruppen.map(function () { return null; });
        if (ja) {
          tage.forEach(function (t) {
            var neu = uhr[t.datum] || null, alt = M.fotouhrSauber(t.fotouhr);
            if (neu !== alt) { if (neu) t.fotouhr = neu; else delete t.fotouhr; t.geaendert = M.jetzt(); }
          });
          Array.prototype.forEach.call(d.querySelectorAll("select[data-i]"), function (s) {
            var i = +s.dataset.i, t = vorschlaege[i].tag;
            if (s.value === "frei") erg[i] = { frei: true };
            else if (s.value.slice(0, 2) === "e:") erg[i] = { e: t.ereignisse.filter(function (e) { return e.id === s.value.slice(2); })[0] || null };
            if (erg[i] && "e" in erg[i] && !erg[i].e) erg[i] = null;
          });
        }
        d.onchange = null; d.innerHTML = "";
        ok(erg);
      };
      d.showModal();
    });
  }
  // Fotogruppe zu einem Ereignis legen: Fotos dazu, fehlende Uhrzeit (in Bordzeit) und Position ergänzen; Geplantes abhaken
  // neu: das Ereignis entstand eben erst (bleibt es nach den Videos leer, wird es wieder entfernt)
  function gruppeZuGeplant(e, g, auftraege, verschiebung, neu) {
    var da = {};
    e.fotos.forEach(function (f) { da[f.datei] = true; });
    g.fotos.forEach(function (f) {
      if (f.video) auftraege.push({ ereignis: e, video: f, neu: !!neu });
      else if (!da[f.datei]) { da[f.datei] = true; e.fotos.push(fotoEintrag(f)); }
    });
    if (!e.zeit && g.zeit) { e.zeit = M.zeitVerschieben(g.zeit, verschiebung); if (!e.ende) e.ende = M.zeitVerschieben(g.ende, verschiebung); }
    if (!M.hatKoordinaten(e.ort) && g.lat != null) { e.ort.lat = g.lat; e.ort.lon = g.lon; }
    if (typeof e.geplant === "boolean") planSetzen(e, false);
    else { e.geaendert = M.jetzt(); z.reise.geaendert = e.geaendert; }
  }
  // Ereignis „Freie Zeit“ des Tages holen oder anlegen
  function freieZeitHolen(t) {
    var e = M.freieZeit(t);
    if (!e) { e = M.neuesEreignis("sonstiges"); e.titel = M.FREIE_ZEIT; t.ereignisse.push(e); t.geaendert = M.jetzt(); }
    return e;
  }
  // Fotos einlesen und einteilen; videos: vorgemerkte Videos (siehe oben). Ergebnis: Promise mit den Video-Aufträgen
  // [{ ereignis, video, neu }] – neu: das Ereignis entstand nur für Videos (bleibt es leer, wird es wieder entfernt)
  function fotosEinlesen(dateien, ziel, videos) {
    videos = videos || [];
    if (!z.reise || !ziel) return Promise.resolve([]);
    return fotosVorbereiten(dateien).then(function (fotos) {
      var auftraege = [];
      if (!fotos.length && !videos.length) return auftraege;
      var doppelt = 0;
      if (ziel !== "ereignis") {
        doppelt = fotos.length; fotos = ohneDoppelte(fotos); doppelt -= fotos.length;
        if (!fotos.length && !videos.length) { melden(doppelt === 1 ? "Das Foto ist schon in der Reise." : "Alle " + doppelt + " Fotos sind schon in der Reise."); return auftraege; }
      }
      if (ziel === "ereignis" && z.ereignis) {
        var e = z.ereignis, da = {}, neu = 0, alle = fotos.concat(videos);
        e.fotos.forEach(function (f) { da[f.datei] = f; });
        fotos.forEach(function (f) {
          if (!da[f.datei]) { da[f.datei] = true; e.fotos.push(fotoEintrag(f)); neu++; }
          else if (da[f.datei] !== true) fotoNachtragen(da[f.datei], f);   // schon im Ereignis: nur Zeit und Ort nachtragen
        });
        videos.forEach(function (v) { auftraege.push({ ereignis: e, video: v, neu: false }); });
        var mitOrt = alle.filter(function (f) { return f.lat != null; })[0], mitZeit = alle.filter(function (f) { return f.zeit; }).sort(function (a, b) { return a.zeit < b.zeit ? -1 : 1; })[0];
        var hinweis = [], schon = fotos.length - neu;
        if (!e.zeit && mitZeit) { e.zeit = mitZeit.zeit.slice(11, 16); hinweis.push("Uhrzeit"); }
        if (!M.hatKoordinaten(e.ort) && mitOrt) { e.ort.lat = mitOrt.lat; e.ort.lon = mitOrt.lon; hinweis.push("Position"); }
        stempel("e");
        ereignisBlatt();
        var erstes = neu && $('#e-fotos [data-f="foto.text"][data-i="' + (e.fotos.length - neu) + '"]');
        if (erstes) erstes.closest(".fotokarte").scrollIntoView({ block: "center" });   // die neuen Fotos zeigen (Karte #154)
        if (!neu && schon && !videos.length) melden(schon === 1 ? "Das Foto ist schon in diesem Ereignis." : "Die Fotos sind schon in diesem Ereignis.");
        else if (neu || hinweis.length) melden((neu ? neu + (neu === 1 ? " Foto" : " Fotos") + " hinzugefügt." : "") + (hinweis.length ? " " + hinweis.join(" und ") + " aus " + (mitZeit && mitZeit.video ? "dem Video" : "dem Foto") + " übernommen." : ""), "gut");
        return auftraege;
      }
      var n = 0, dazu = [], ausPlan = 0, ohneTag = 0, reise = z.reise, zielTag = tag();
      var tagVon = function (g) { return ziel === "tag" ? zielTag : reise.tage.filter(function (x) { return x.datum === g.datum; })[0]; };
      // Fotos im Zeitraum eines Ereignisses bilden eigene Gruppen, die Pause von 45 Minuten gilt für den Rest (Karte #188)
      var gruppen = F.gruppieren(fotos.concat(videos), 0, function (f) { var d = f.zeit.slice(0, 10); return M.zeitraumPassend(tagVon({ datum: d }), d, f.zeit.slice(11, 16)); });
      return zuordnen(gruppen, tagVon).then(function (ziele) {
      if (z.reise !== reise) throw new Error("Die Reise wurde inzwischen gewechselt. Bitte die Fotos noch einmal wählen.");
      gruppen = gruppen.filter(function (g, i) {
        var zz = ziele[i], t = tagVon(g), e, neu = false;
        if (!zz) return true;
        if (zz.frei) { neu = !M.freieZeit(t); e = freieZeitHolen(t); } else e = zz.e;
        if (dazu.indexOf(e) < 0) { dazu.push(e); if (typeof e.geplant === "boolean") ausPlan++; }
        gruppeZuGeplant(e, g, auftraege, M.fotouhrSauber(t.fotouhr), neu);
        t.geaendert = M.jetzt();
        return false;
      });
      if (ziel === "tag") {
        gruppen.forEach(function (g) { zielTag.ereignisse.push(gruppeAlsEreignis(g, auftraege, M.fotouhrSauber(zielTag.fotouhr))); n++; });
        zielTag.geaendert = M.jetzt();
      } else {
        // ganze Reise: ohne Zeitraum ergibt er sich aus den Fotos; Fotos außerhalb des Zeitraums bekommen einen eigenen Tag
        var daten = gruppen.map(function (g) { return g.datum; }).filter(Boolean).sort();
        if (!M.istDatum(z.reise.von) && daten.length) { z.reise.von = daten[0]; z.reise.bis = daten[daten.length - 1]; z.reise.stamm_geaendert = M.jetzt(); M.tageAnpassen(z.reise); }
        gruppen.forEach(function (g) {
          var t = null;
          z.reise.tage.forEach(function (x) { if (x.datum === g.datum) t = x; });
          if (!t && g.datum) { t = M.neuerTag(g.datum); z.reise.tage.push(t); }
          if (!t) { t = z.reise.tage[0]; ohneTag += g.fotos.length; }
          if (!t) return;
          t.ereignisse.push(gruppeAlsEreignis(g, auftraege, M.fotouhrSauber(t.fotouhr))); t.geaendert = M.jetzt(); n++;
        });
        M.tageAnpassen(z.reise);
      }
      z.reise.geaendert = M.jetzt();
      speichernBald();
      if (ziel === "reise") { z.bereich = "tage"; history.replaceState(null, "", adresse()); }
      zeichneReise(ziel === "reise");
      var was = [fotos.length ? fotos.length + (fotos.length === 1 ? " Foto" : " Fotos") : "", videos.length ? videos.length + (videos.length === 1 ? " Video" : " Videos") : ""].filter(Boolean).join(" und ");
      var nurDazu = !n;
      n += dazu.length;
      melden(was + " in " + n + (n === 1 ? " Ereignis" : " Ereignissen") + (ausPlan ? " (" + ausPlan + " davon aus dem Reiseplan)" : "") + (videos.length ? " eingeteilt." + (videos.length === 1 ? " Jetzt das Video zuschneiden." : " Jetzt die Videos nacheinander zuschneiden.") : nurDazu ? " einsortiert." : " angelegt. Jetzt Titel und Text ergänzen.") +
        (ohneTag ? " " + ohneTag + " ohne Aufnahmedatum liegen am ersten Tag." : "") + (doppelt ? " " + doppelt + (doppelt === 1 ? " Foto war" : " Fotos waren") + " schon in der Reise." : ""), "gut", 7000);
      return auftraege;
      });
    }).catch(function (f) { fehlerMelden(f); return []; });
  }
  // Die vorgemerkten Videos nacheinander holen, zuschneiden und in ihr Ereignis legen. Bleibt ein nur für Videos angelegtes
  // Ereignis leer (Video abgebrochen oder nicht lesbar), wird es wieder entfernt.
  function videosAbarbeiten(auftraege, holen) {
    return auftraege.reduce(function (kette, a, i) {
      return kette.then(function () {
        arbeit("Das Video wird geholt …" + (auftraege.length > 1 ? " " + (i + 1) + " von " + auftraege.length : ""));
        return holen(a.video).then(function (datei) {
          arbeitEnde();
          return videoEinlesen(datei, a.ereignis, auftraege.length > 1 ? "Video " + (i + 1) + " von " + auftraege.length : "", a.video.eintrag && M.herkunft(a.video.eintrag.name, a.video.eintrag.zeit), a.video.zeit);
        }, function (f) { arbeitEnde(); fehlerMelden(f); });
      });
    }, Promise.resolve()).then(function () {
      var weg = 0;
      auftraege.forEach(function (a) {
        if (!a.neu || a.ereignis.fotos.length || !z.reise) return;
        z.reise.tage.forEach(function (t) { var i = t.ereignisse.indexOf(a.ereignis); if (i >= 0) { t.ereignisse.splice(i, 1); t.geaendert = M.jetzt(); weg++; } });
      });
      if (weg) { z.reise.geaendert = M.jetzt(); speichernBald(); zeichneReise(); }
    });
  }

  // ---------- Kurze Videos (Baustein videoschnitt in bausteine/) ----------
  function dauerText(s) { s = Math.round(+s || 0); return Math.floor(s / 60) + ":" + ("0" + (s % 60)).slice(-2); }
  function sekunden(t) { return String(Math.round(t * 10) / 10).replace(".", ",") + " s"; }
  // Zeitlupe und Zeitraffer (Baustein videoschnitt 1.4.0, `tempo`; seit 27.11.2026, Auftrag 42): [Tempo, Beschriftung]
  var TEMPI = [[0.25, "¼×"], [0.5, "½×"], [1, "Normal"], [2, "2×"], [4, "4×"], [8, "8×"]];
  // Länge des fertigen Videos höchstens (Sekunden). Bis Karte #199 galt V.MAX_DAUER (60 s) aus Imagiclique (WhatsApp-Status);
  // Mario, 22.12.2026: „Grenze auf 3 Minuten“. Umgerechnet etwa 75 MB.
  var VIDEO_MAX = 180;
  // Fenster „Video zuschneiden“ → { a, b, tempo } in Sekunden oder null. Das Ergebnis dauert höchstens VIDEO_MAX,
  // der Ausschnitt also höchstens VIDEO_MAX × tempo.
  // Zeitleiste statt zwei Schiebereglern (Handy-Test 0.1.104, Mario: beim Scrollen verstellte man aus Versehen Anfang
  // und Ende, zwei Regler waren nicht eingängig): aus dem Baustein videoschnitt 1.5.0 (`V.zeitleiste`, video-zeitleiste.css),
  // gemeinsam mit Imagiclique. Hier nur Beschriftung, Standbild und die Grenze je Tempo.
  // start (freiwillig, „Video bearbeiten“, Auftrag 53): { a, b, tempo, bearbeiten: true, nurKuerzen: true (kein gesicherter Ausschnitt) }
  // „▶ Ausschnitt ansehen“ (Handy-Test 0.1.126, Mario): spielt den gewählten Ausschnitt im Bild in Schleife, im gewählten Tempo
  // (bei Zeitlupe und Zeitraffer ohne Ton wie im fertigen Video), direkt aus der Quelle wie die Vorschau in Imagiclique (clip.js):
  // in der App über die Adresse des Stellvertreters (die App kann „Range“), sonst über eine blob:-Adresse.
  function videoFenster(datei, k, zusatz, start) {
    start = start || {};
    var tempo = TEMPI.some(function (t) { return t[0] === start.tempo; }) ? start.tempo : 1;
    var d = $("#video"), grenze = VIDEO_MAX, max = grenze * tempo, lauf = null, wartet = null, zu = false;
    var dauer = Math.floor(k.dauer * 10) / 10;
    d.innerHTML = '<div class="blatt-kopf"><h2 id="video-titel">' + (start.bearbeiten ? "Video bearbeiten" : "Video zuschneiden") + (zusatz ? " – " + esc(zusatz) : "") + '</h2></div><div class="bb-inhalt">' +
      '<div class="bb-buehne"><canvas id="vd-bild" width="16" height="9"></canvas><video id="vd-film" playsinline preload="metadata" hidden></video></div>' +
      '<div class="vd-kopfzeile"><p id="vd-info" class="vd-info"></p><button type="button" class="ds-knopf ds-zweit ds-klein" id="vd-ansehen" aria-pressed="false">▶ Ausschnitt ansehen</button></div>' +
      '<div id="vd-zeitleiste"></div>' +
      '<div class="vd-zeiten"><span id="vd-a-l">Anfang</span><span id="vd-b-l">Ende</span></div>' +
      '<p class="klein-text leise">Zieh die Griffe links und rechts für Anfang und Ende, den hellen Bereich dazwischen verschiebst du als Ganzes. Tippst du auf die Leiste, siehst du diese Stelle; mit + und − zoomst du heran.</p>' +
      '<div class="feld"><span id="vd-t-l">Tempo</span><div class="arten" id="vd-tempo" role="group" aria-labelledby="vd-t-l">' +
      TEMPI.map(function (t) { return '<button type="button" data-v="' + t[0] + '"' + (t[0] === tempo ? ' class="an" aria-pressed="true"' : ' aria-pressed="false"') + ">" + t[1] + "</button>"; }).join("") + "</div></div>" +
      (start.bearbeiten ? '<p class="klein-text leise" id="vd-quelle">' + (start.nurKuerzen
        ? "Zu diesem Video gibt es keinen gesicherten Ausschnitt (hinzugefügt vor Fassung 0.1.107): Du kannst es kürzen und das Tempo ändern, aber nicht verlängern."
        : "Die Leiste zeigt den gesicherten Ausschnitt, mit bis zu " + QUELLE_RAND + " Sekunden davor und danach. Darin kannst du Anfang, Ende und Tempo frei ändern.") + "</p>" : "") +
      '<p class="klein-text leise">Ein Video darf höchstens ' + grenze + " Sekunden lang sein. Es wird verkleinert und neu geschrieben: Aufnahmeort und Gerätedaten stehen danach nicht mehr darin. " +
      (start.bearbeiten ? "" : "Den gewählten Ausschnitt sichert Imagicruise zusätzlich in voller Qualität, damit du ihn später noch ändern kannst. ") + "Das Original auf deinem Gerät bleibt unverändert.</p></div>" +
      '<div class="blatt-fuss"><button type="button" class="ds-knopf ds-zweit" id="vd-nein">Abbrechen</button><button type="button" class="ds-knopf" id="vd-ja">Video übernehmen</button></div>';
    var va = 0, vb = Math.min(dauer, max), leiste = null, filmUrl = null;
    var film = $("#vd-film"), filmKnopf = $("#vd-ansehen");
    function filmLaeuft() { return !film.hidden; }
    function filmStelle(t) {
      if (film.readyState >= 1) film.currentTime = t;
      else film.addEventListener("loadedmetadata", function () { film.currentTime = t; }, { once: true });
    }
    function filmAnhalten() {
      if (!filmLaeuft()) return;
      film.pause(); film.hidden = true; $("#vd-bild").hidden = false;
      filmKnopf.textContent = "▶ Ausschnitt ansehen"; filmKnopf.setAttribute("aria-pressed", "false");
    }
    function filmStarten() {
      if (!film.getAttribute("src")) {
        if (!datei.adresse) filmUrl = URL.createObjectURL(datei);
        film.src = datei.adresse || filmUrl;
      }
      film.muted = tempo !== 1; film.playbackRate = tempo;
      film.hidden = false; $("#vd-bild").hidden = true;
      filmKnopf.textContent = "■ Anhalten"; filmKnopf.setAttribute("aria-pressed", "true");
      filmStelle(va);
      var p = film.play();
      if (p && p.catch) p.catch(function () { film.muted = true; var q = film.play(); if (q && q.catch) q.catch(function () { filmAnhalten(); melden("Das Video lässt sich hier nicht abspielen.", "fehler"); }); });
    }
    filmKnopf.onclick = function () { if (filmLaeuft()) filmAnhalten(); else filmStarten(); };
    // nur der Ausschnitt, in Schleife
    film.addEventListener("timeupdate", function () { if (filmLaeuft() && (film.currentTime >= vb || film.currentTime < va - .3)) film.currentTime = va; });
    // Abspielmarke folgt dem Film (Karte #127, videoschnitt 1.6.0), flüssiger als timeupdate
    var markeLauf = 0;
    function markeFolgen() { cancelAnimationFrame(markeLauf); if (zu || !filmLaeuft()) return; if (leiste && !film.paused) leiste.marke(film.currentTime); markeLauf = requestAnimationFrame(markeFolgen); }
    film.addEventListener("playing", markeFolgen);
    film.addEventListener("ended", function () { if (filmLaeuft()) { film.currentTime = va; film.play(); } });
    d.videoFilm = function () { return { laeuft: filmLaeuft() && !film.paused, zeit: film.currentTime, tempo: film.playbackRate, stumm: film.muted }; };   // für Tests
    function zeigen(t) {
      // immer nur ein Standbild gleichzeitig rechnen; das zuletzt gewünschte gewinnt
      if (zu) return;
      if (leiste) leiste.marke(t);
      if (lauf) { wartet = t; return; }
      lauf = V.standbild(datei, k, t).then(function (c) {
        var cv = $("#vd-bild"); if (!cv || zu) return;
        cv.width = c.width; cv.height = c.height; cv.getContext("2d").drawImage(c, 0, 0);
      }, function () { /* an dieser Stelle kein Bild: altes bleibt stehen */ }).then(function () {
        lauf = null;
        if (wartet != null && !zu) { var w = wartet; wartet = null; zeigen(w); }
      });
    }
    function anzeigen(wer) {
      $("#vd-a-l").textContent = "Anfang bei " + sekunden(va);
      $("#vd-b-l").textContent = "Ende bei " + sekunden(vb);
      $("#vd-info").textContent = "Ausschnitt: " + sekunden(vb - va) + " von " + sekunden(dauer) +
        (tempo === 1 ? "" : " – als Video " + sekunden((vb - va) / tempo) + (tempo < 1 ? " in Zeitlupe" : " im Zeitraffer") + (tonBleibt(tempo) ? ", mit Ton" : ", ohne Ton"));
      zeigen(wer === "b" ? Math.max(0, vb - .1) : va);
    }
    if (tempo !== 1) $("#vd-t-l").textContent = "Tempo: " + (tempo < 1 ? "Zeitlupe" : "Zeitraffer");
    // Bilder des Videos in der Leiste, Zoom, Abspielmarke und Antippen wie in Imagiclique (Karte #127, videoschnitt 1.6.0/1.7.0)
    var bilder = null;
    try { bilder = V.bildquelle(datei, k); } catch (e) { bilder = null; }
    leiste = V.zeitleiste($("#vd-zeitleiste"), { dauer: dauer, a: start.a != null ? start.a : 0, b: start.b != null ? start.b : dauer, min: 0.5, max: max, schritt: 0.1,
      texte: { anfang: "Anfang", ende: "Ende", verschieben: "Ausschnitt verschieben", rein: "Heranzoomen", raus: "Mehr vom Video zeigen" },
      bild: bilder, zoom: true,
      aenderung: function (na, nb, wer) { va = na; vb = nb; anzeigen(wer); if (filmLaeuft()) filmStelle(wer === "b" ? Math.max(va, vb - 1.5) : va); },
      tippen: function (t) {
        if (filmLaeuft()) { filmStelle(Math.max(va, Math.min(vb - .05, t))); leiste.marke(t); }
        else zeigen(t);
      } });
    // für Tests: Anfang und/oder Ende setzen → [Anfang, Ende]
    d.videoBereich = function (na, nb) { if (na != null || nb != null) leiste.setzen(na, nb); return [va, vb]; };
    $("#vd-tempo").onclick = function (ev) {
      var t = ev.target.closest("button"); if (!t) return;
      tempo = +t.dataset.v; max = grenze * tempo;
      Array.prototype.forEach.call(this.children, function (x) { var an = x === t; x.classList.toggle("an", an); x.setAttribute("aria-pressed", an); });
      $("#vd-t-l").textContent = tempo === 1 ? "Tempo" : "Tempo: " + (tempo < 1 ? "Zeitlupe" : "Zeitraffer");
      leiste.grenze(max);
      if (filmLaeuft()) { film.playbackRate = tempo; film.muted = tempo !== 1; }
    };
    return new Promise(function (ok) {
      d.returnValue = "nein";
      $("#vd-nein").onclick = function () { d.close("nein"); };
      $("#vd-ja").onclick = function () { d.close("ja"); };
      d.onclose = function () {
        var erg = d.returnValue === "ja" ? { a: va, b: vb, tempo: tempo } : null;
        zu = true; wartet = null; cancelAnimationFrame(markeLauf); d.videoBereich = d.videoFilm = null; leiste.entfernen();
        film.pause(); film.removeAttribute("src"); film.load(); if (filmUrl) URL.revokeObjectURL(filmUrl);
        d.innerHTML = "";
        (lauf || Promise.resolve()).then(function () { ok(erg); });   // erst weiter, wenn kein Standbild mehr gerechnet wird
      };
      d.showModal();
    });
  }
  // Zeiten der Schritte messen (Auftrag 54: wo bleibt die Zeit?). Stehen in der Meldung, in z.videoZeiten und in der Konsole.
  function stoppuhr() {
    var t0 = Date.now(), zuletzt = t0, liste = [];
    return {
      mal: function (was) { var n = Date.now(); liste.push([was, n - zuletzt]); zuletzt = n; },
      weiter: function () { zuletzt = Date.now(); },               // Zeit im Fenster (der Nutzer wählt) zählt nicht
      text: function () { return liste.map(function (x) { return x[0] + " " + String(Math.round(x[1] / 100) / 10).replace(".", ",") + " s"; }).join(" · "); },
      fertig: function () { z.videoZeiten = liste.slice(); try { console.info("Video: " + this.text()); } catch (e) { /* ohne Konsole */ } return this.text(); },
    };
  }
  function standbildBlob(quelle, k, t) {
    return V.standbild(quelle, k, t).then(function (c) {
      return new Promise(function (ok, nein) { c.toBlob(function (b) { b ? ok(b) : nein(new Error("Das Standbild konnte nicht gespeichert werden.")); }, "image/jpeg", 0.85); });
    });
  }
  // ---- Video mit ffmpeg am PC (Karte #136 Etappe 3, Baustein pc-video auf dem Server) ----
  // Hat der Studio-Server ffmpeg (und lässt Windows es laufen), rechnet er das Video um: schneller, mit Ton auch bei
  // Zeitlupe ½× und Zeitraffer 2× und 4×, und auch Formate, die der Browser nicht liest (z. B. HEVC, AVI), werden
  // vorher für den Browser umgewandelt. Sonst und bei jedem Fehler des Servers rechnet wie bisher der Browser.
  // Web-App und Android-App haben keinen Server: dort bleibt alles beim Baustein videoschnitt.
  z.ffmpeg = null;   // { ok, grund, text } vom Server
  if (amPc && speicher.videoStand) speicher.videoStand().then(function (st) { z.ffmpeg = st; }, function () { z.ffmpeg = null; });
  function mitFfmpeg() { return !!(z.ffmpeg && z.ffmpeg.ok && speicher.videoUmwandeln); }
  function tonBleibt(tempo) { return mitFfmpeg() && tempo >= 0.5 && tempo <= 4; }
  // Kopf lesen; kann der Browser das Format nicht, wandelt der Server (wenn er kann) das ganze Video vorher um
  // → { datei, k } (datei ist dann die umgewandelte Fassung)
  function videoKopf(datei) {
    return V.kopf(datei).then(function (k) { return { datei: datei, k: k }; }, function (f) {
      if (!mitFfmpeg()) throw f;
      arbeit("Dieses Videoformat liest der Browser nicht. ffmpeg wandelt es um …");
      return speicher.videoUmwandeln(datei, { ganz: true }).then(function (v) {
        var neu = new File([v.blob], String(datei.name || "video").replace(/\.[^.]*$/, "") + ".mp4", { type: "video/mp4", lastModified: datei.lastModified || Date.now() });
        arbeit("Das Video wird gelesen …");
        return V.kopf(neu).then(function (k) { return { datei: neu, k: k }; });
      });
    });
  }
  // Ausschnitt umrechnen: mit ffmpeg auf dem Server, sonst (oder wenn der Server scheitert) im Browser → { blob, dauer, breite, hoehe, ton }
  function videoUmrechnen(quelle, k, bereich, uhr) {
    var ersterSchritt = true;   // Karte #199: Zeit bis zum ersten Fortschritt (Vorbereitung und erstes Lesen) eigens messen
    var o = { tempo: bereich.tempo || 1, maxDauer: VIDEO_MAX * (bereich.tempo || 1), fortschritt: function (anteil) {
      if (ersterSchritt) { ersterSchritt = false; uhr.mal("Umrechnen bis Balken"); }
      arbeit("Das Video wird umgerechnet …", Math.round(anteil * 100), 100);
    } };
    var imBrowser = function () { arbeit("Das Video wird umgerechnet …", 0, 100); return V.umrechnen(quelle, k, bereich.a, bereich.b, o); };
    if (!mitFfmpeg()) return imBrowser();
    arbeit("Das Video wird mit ffmpeg umgewandelt …");
    return speicher.videoUmwandeln(quelle, { von: bereich.a, bis: bereich.b, tempo: bereich.tempo || 1 }).then(function (v) {
      uhr.ffmpeg = true; return v;
    }, function (f) {
      try { console.warn("ffmpeg ging nicht, der Browser rechnet:", f); } catch (e) { /* ohne Konsole */ }
      return imBrowser();
    });
  }
  // Ausschnitt bereich (a, b, tempo) aus quelle (Kopf k) umrechnen und samt Standbild speichern → { bild, v, bildName, videoName }
  // Karte #199: Das Standbild kommt aus dem fertigen, kleinen Video (beginnt mit einem Schlüsselbild genau am Anfang des
  // Ausschnitts). Aus dem Original brauchte es am Handy bei Full HD über 13 s (Messung Mario, 22.12.2026). Geht das nicht,
  // wie bisher aus dem Original.
  function standbildAusErgebnis(v, quelle, k, bereich) {
    return V.kopf(v.blob).then(function (k2) { return standbildBlob(v.blob, k2, 0); })
      .catch(function (f) {
        try { console.warn("Standbild aus dem Ergebnis ging nicht, nehme das Original:", f); } catch (e) { /* ohne Konsole */ }
        return standbildBlob(quelle, k, bereich.a);
      });
  }
  function videoSchreiben(id, quelle, k, bereich, uhr) {
    return videoUmrechnen(quelle, k, bereich, uhr).then(function (v) {
      uhr.mal(uhr.ffmpeg ? "Umwandeln mit ffmpeg" : "Umrechnen");
      arbeit("Das Vorschaubild wird erstellt …");
      return standbildAusErgebnis(v, quelle, k, bereich).then(function (bild) {
        uhr.mal("Standbild");
        arbeit("Das Video wird gespeichert …");
        return Promise.all([F.pruefsumme(bild), F.pruefsumme(v.blob)]).then(function (summen) {
          var bildName = summen[0] + ".jpg", videoName = summen[1] + ".mp4";
          return speicher.mediumSpeichern(id, bildName, bild).then(function () { return speicher.mediumSpeichern(id, videoName, v.blob); }).then(function () {
            uhr.mal("Speichern");
            return { bild: bild, v: v, bildName: bildName, videoName: videoName };
          });
        });
      });
    });
  }
  // Den gewählten Ausschnitt mit je QUELLE_RAND Sekunden davor und danach in voller Qualität sichern (Auftrag 53, Mario:
  // „Ausschnitt in voller Qualität“), ohne Neurechnen (Baustein videoschnitt `kopieren`: neue Datei aus den unveränderten
  // Bild- und Tonproben, ohne Aufnahmeort und Gerätedaten; der Anfang rückt auf das Schlüsselbild davor).
  // → { name, a (Anfang des gesicherten Stücks im Original, Sekunden) } oder null, wenn es nicht geht (dann nur kürzen später)
  var QUELLE_RAND = 5;
  // Karte #199 (Grenze 3 Minuten): Der Ausschnitt entsteht ganz im Arbeitsspeicher. Bei 4K oder langen Ausschnitten (über
  // QUELLE_MAX) bleibt er weg, wie bei älteren Videos: später geht dann nur kürzen.
  var QUELLE_MAX = 300 * 1024 * 1024;
  function quelleGroesse(k, a, b) {
    var summe = 0;
    [[k.vs, k.vts], [k.as, k.ats]].forEach(function (x) {
      (x[0] || []).forEach(function (s) { var t = s.cts / x[1]; if (t >= a - 2 && t <= b + 1) summe += s.size || 0; });
    });
    return summe;
  }
  function videoSichern(id, datei, k, bereich, uhr) {
    if (!V.kopieren) return Promise.resolve(null);
    var von = Math.max(0, bereich.a - QUELLE_RAND), bis = Math.min(k.dauer, bereich.b + QUELLE_RAND);
    if (quelleGroesse(k, von, bis) > QUELLE_MAX) { uhr.mal("Sichern (zu groß, ausgelassen)"); return Promise.resolve(null); }
    arbeit("Der Ausschnitt wird für später gesichert …");
    return V.kopieren(datei, k, Math.max(0, bereich.a - QUELLE_RAND), Math.min(k.dauer, bereich.b + QUELLE_RAND)).then(function (r) {
      if (!r || !r.blob) return null;
      return F.pruefsumme(r.blob).then(function (s) {
        var name = s + ".mp4";
        return speicher.mediumSpeichern(id, name, r.blob).then(function () { uhr.mal("Sichern"); return { name: name, a: +r.a || 0 }; });
      });
    }).catch(function (f) { try { console.warn("Ausschnitt nicht gesichert:", f); } catch (e) { /* ohne Konsole */ } return null; });
  }
  function zehntel(v) { return Math.round(v * 10) / 10; }
  function videoMeldung(was, v) { melden(was + (v.ton ? "." : ", ohne Ton."), "gut"); }   // Zeiten der Arbeitsschritte nur in der Konsole (stoppuhr)
  // Video wählen → zuschneiden → umrechnen → mit Standbild im Ereignis ablegen; dazu den Ausschnitt in voller Qualität sichern
  function videoEinlesen(datei, ereignis, zusatz, her, zeit) {
    var name = datei && datei.name, e = ereignis || z.ereignis, id = z.reise && z.reise.id, k, uhr = stoppuhr();
    if (!e || !id) return Promise.resolve();
    // Aufnahmezeit und -ort aus dem Video (Baustein fotos 1.1.0): füllen Uhrzeit und Position eines Ereignisses, wo sie fehlen
    var vd = {}, daten = window.ImagicosmosFotoDaten && window.ImagicosmosFotoDaten.videoDaten ? window.ImagicosmosFotoDaten.videoDaten(datei) : Promise.resolve({});
    arbeit("Das Video wird gelesen …");
    return Promise.all([videoKopf(datei), daten]).then(function (r) {
      datei = r[0].datei; vd = r[1] || {};
      k = r[0].k; arbeitEnde(); uhr.mal("Lesen");
      return videoFenster(datei, k, zusatz);
    }).then(function (bereich) {
      if (!bereich) return;
      uhr.weiter();
      return videoSchreiben(id, datei, k, bereich, uhr).then(function (w) {
        return videoSichern(id, datei, k, bereich, uhr).then(function (q) {
          arbeitEnde();
          // Das Ereignis-Fenster kann inzwischen zu sein: Das Video kommt trotzdem ins Ereignis, solange es die Reise noch gibt.
          var nochDa = z.reise && z.reise.id === id && z.reise.tage.some(function (t) { return t.ereignisse.indexOf(e) >= 0; });
          if (!nochDa) { melden("Das Video wurde nicht hinzugefügt, weil das Ereignis inzwischen nicht mehr geöffnet ist.", "fehler"); return; }
          z.urls[id + "/" + w.bildName] = Promise.resolve(URL.createObjectURL(w.bild));
          var foto = { datei: w.bildName, text: "", breite: w.v.breite, hoehe: w.v.hoehe, video: w.videoName, dauer: w.v.dauer };
          her = her || M.herkunft(name, vd.zeit); if (her) foto.her = her;
          if (M.istAufnahmezeit(zeit)) foto.zeit = zeit; else if (M.istAufnahmezeit(vd.zeit)) foto.zeit = vd.zeit;
          var vpos = M.fotoPos(vd); if (vpos) foto.pos = vpos;   // Aufnahmeort des Videos (Karte #195)
          if (q) { foto.quelle = q.name; foto.schnitt = { a: zehntel(Math.max(0, bereich.a - q.a)), b: zehntel(bereich.b - q.a), tempo: bereich.tempo || 1 }; }
          e.fotos.push(foto);
          if (!e.zeit && vd.zeit) e.zeit = vd.zeit.slice(11, 16);
          if (!M.hatKoordinaten(e.ort) && vd.lat != null) { e.ort.lat = vd.lat; e.ort.lon = vd.lon; }
          e.geaendert = z.reise.geaendert = M.jetzt(); speichernBald();
          if (z.ereignis === e) {
            fotolisteZeichnen();
            var karte = $('#e-fotos [data-f="foto.text"][data-i="' + (e.fotos.length - 1) + '"]');
            if (karte) karte.closest(".fotokarte").scrollIntoView({ block: "center" });   // das neue Video zeigen (Karte #154)
          } else zeichneReise();
          uhr.fertig(); videoMeldung("Video hinzugefügt", w.v);
        });
      });
    }).catch(function (f) { arbeitEnde(); fehlerMelden(f); });
  }
  // Video nachträglich bearbeiten (Auftrag 53): aus dem gesicherten Ausschnitt (`quelle`) neu schneiden; bei älteren Videos
  // ohne Quelle aus der fertigen Fassung (nur kürzen und Tempo). Die alte Fassung wird danach gelöscht, die Quelle bleibt.
  function videoBearbeiten(e, i) {
    var f = e.fotos[i], id = z.reise.id, quelleName = f.quelle || f.video, uhr = stoppuhr(), k, blob;
    arbeit("Das Video wird gelesen …");
    return speicher.medium(id, quelleName).then(function (b) {
      if (!b) throw new Error("Das Video fehlt auf diesem Gerät und lässt sich deshalb nicht bearbeiten.");
      blob = b; return V.kopf(b);
    }).then(function (kopf) {
      k = kopf; arbeitEnde(); uhr.mal("Lesen");
      var s = f.quelle && f.schnitt ? f.schnitt : { a: 0, b: k.dauer, tempo: 1 };
      return videoFenster(blob, k, "", { a: s.a, b: s.b, tempo: s.tempo, bearbeiten: true, nurKuerzen: !f.quelle });
    }).then(function (bereich) {
      if (!bereich) return;
      uhr.weiter();
      return videoSchreiben(id, blob, k, bereich, uhr).then(function (w) {
        arbeitEnde();
        if (!z.reise || z.reise.id !== id || e.fotos.indexOf(f) < 0) { melden("Das Video wurde nicht geändert, weil es inzwischen nicht mehr da ist.", "fehler"); return; }
        var alt = [f.datei, f.video];
        if (z.reise.titelbild === f.datei) { z.reise.titelbild = w.bildName; z.reise.stamm_geaendert = M.jetzt(); }
        f.datei = w.bildName; f.video = w.videoName; f.dauer = w.v.dauer; f.breite = w.v.breite; f.hoehe = w.v.hoehe;
        if (f.quelle) f.schnitt = { a: zehntel(bereich.a), b: zehntel(bereich.b), tempo: bereich.tempo || 1 };
        z.urls[id + "/" + w.bildName] = Promise.resolve(URL.createObjectURL(w.bild));
        // z.offen: sonst speichert speichernJetzt() nichts, die alten Dateien würden trotzdem gelöscht und nach dem
        // Neustart zeigte die Reise auf ein gelöschtes Standbild und Video (Handy-Test 0.1.134, Mario)
        e.geaendert = z.reise.geaendert = M.jetzt(); z.offen = true;
        if (z.ereignis === e) fotolisteZeichnen(); else zeichneReise();
        // die vorige Fassung braucht niemand mehr (die gesicherte Quelle bleibt); erst löschen, wenn die Reise gespeichert ist
        var weg = alt.filter(function (d) { return d && d !== f.quelle && !nochGebraucht(d); });
        speichernJetzt().then(function () {
          if (z.offen) return;   // Speichern ging nicht (oder es gibt schon Neues): die alten Dateien lieber liegen lassen
          return Promise.all(weg.map(function (d) {
            var kk = id + "/" + d, u = z.urls[kk];
            delete z.urls[kk];
            if (u) u.then(function (x) { if (x) URL.revokeObjectURL(x); });
            return speicher.mediumLoeschen(id, d);
          }));
        }).catch(function () { /* bleibt dann eben liegen */ });
        uhr.fertig(); videoMeldung("Video geändert", w.v);
      });
    }).catch(function (f2) { arbeitEnde(); fehlerMelden(f2); });
  }

  // Foto bearbeiten: Das eingelesene Foto bleibt als `original` erhalten, das Ergebnis wird eine neue Datei.
  // Seit 27.11.2026 (Auftrag 42): „Auch auf andere Fotos“ überträgt Farben und Filter auf die übrigen Fotos des Ereignisses.
  function fotoBearbeiten(e, i) {
    var f = e.fotos[i], id = z.reise.id, quelle = f.original || f.datei;
    var andere = e.fotos.filter(function (x) { return x !== f && !x.video; });
    speicher.medium(id, quelle).then(function (blob) {
      if (!blob) throw new Error("Das Foto fehlt auf diesem Gerät und lässt sich deshalb nicht bearbeiten.");
      return B.oeffnen(blob, f.bearbeitung, { andere: andere.length });
    }).then(function (erg) {
      if (!erg || z.ereignis !== e || e.fotos[i] !== f) return;
      return bearbeitungSpeichern(f, quelle, erg, true).then(function () {
        if (erg.uebertragen) return bearbeitungUebertragen(e, erg.einstellung, andere);
      });
    }).catch(fehlerMelden);
  }

  // Ergebnis einer Bearbeitung ins Foto f übernehmen (neue Datei, Original bleibt); ruhig: keine Meldung
  function bearbeitungSpeichern(f, quelle, erg, laut) {
    var id = z.reise.id;
    return Promise.resolve().then(function () {
      var alt = f.datei;
      var fertig = function (neu) {
        f.datei = neu; f.breite = erg.breite; f.hoehe = erg.hoehe;
        if (erg.einstellung) { f.original = quelle; f.bearbeitung = erg.einstellung; } else { delete f.original; delete f.bearbeitung; }
        // war das Foto das Titelbild (und kommt in alter Fassung nirgends mehr vor), zieht das Titelbild mit
        if (z.reise.titelbild === alt && !M.alleFotos(z.reise).some(function (x) { return x.foto.datei === alt; })) { z.reise.titelbild = neu; z.reise.stamm_geaendert = M.jetzt(); }
        stempel("e"); fotolisteZeichnen();
        // die vorige bearbeitete Fassung braucht niemand mehr: aus dem Speicher nehmen (das Original bleibt immer)
        if (alt !== neu && alt !== quelle && !nochGebraucht(alt)) {
          var k = id + "/" + alt, u = z.urls[k];
          delete z.urls[k];
          if (u) u.then(function (x) { if (x) URL.revokeObjectURL(x); });
          speichernJetzt().then(function () { if (!z.offen) return speicher.mediumLoeschen(id, alt); }).catch(function () { /* bleibt dann eben liegen */ });
        }
        if (laut) melden(erg.einstellung ? "Bearbeitung übernommen. Das Original bleibt erhalten." : "Das Foto ist wieder im Original.", "gut");
      };
      if (!erg.einstellung) { fertig(quelle); return; }
      return F.pruefsumme(erg.blob).then(function (summe) {
        var neu = summe + ".jpg";
        return speicher.mediumSpeichern(id, neu, erg.blob).then(function () {
          z.urls[id + "/" + neu] = Promise.resolve(URL.createObjectURL(erg.blob));
          fertig(neu);
        });
      });
    });
  }

  // Farben und Filter (auto, bri, con, sat, fil, wrm, vig) auf weitere Fotos; Zuschnitt, Drehen, Begradigen bleiben je Foto
  function bearbeitungUebertragen(e, look, liste) {
    var n = 0, fehler = 0, reise = z.reise;
    return liste.reduce(function (kette, f) {
      return kette.then(function () {
        if (z.reise !== reise || e.fotos.indexOf(f) < 0) return;
        var quelle = f.original || f.datei, einst = B.uebertragen(look, f.bearbeitung);
        arbeit("Übertragen: Foto " + (n + fehler + 1) + " von " + liste.length + " …", n + fehler, liste.length);
        return speicher.medium(reise.id, quelle).then(function (blob) {
          if (!blob) throw new Error("fehlt");
          return B.fassung(blob, einst).then(function (x) {
            return bearbeitungSpeichern(f, quelle, { einstellung: einst, blob: x.blob, breite: x.breite, hoehe: x.hoehe }, false);
          });
        }).then(function () { n++; }, function () { fehler++; });
      });
    }, Promise.resolve()).then(function () {
      arbeitEnde();
      melden(fehler ? "Auf " + n + " von " + liste.length + " Fotos übertragen; die übrigen fehlen auf diesem Gerät." :
        "Farben und Filter auf " + n + (n === 1 ? " weiteres Foto" : " weitere Fotos") + " übertragen. Zuschnitt und Drehen bleiben bei jedem Foto.", fehler ? "" : "gut", 7000);
    });
  }

  // ---------- Reisebericht, Reisepaket ----------
  function herunterladen(blob, name) {
    if (APP) { appDatei(blob, name, "speichern").catch(fehlerMelden); return; }
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 30000);
  }
  function holeMedium(datei) { return speicher.medium(z.reise.id, datei); }

  // ---------- Fotobuch bei CEWE (fotobuch.js, Karte #144 Etappe 3) ----------
  function fotobuchOeffnen() {
    return ImagicruiseFotobuch.oeffnen({ reise: z.reise, name: P.dateiname(z.reise), melden: melden,
      bild: function (datei) { return bildUrl(datei); },
      speichern: function (blob, name) {
        if (APP) return appDatei(blob, name, "speichern");
        herunterladen(blob, name); return Promise.resolve();
      },
      // Einstellung gehört zu den Angaben der Reise (wandert mit Reisepaket und Abgleich), null = wie am Anfang
      merken: function (s) {
        if (s) z.reise.fotobuch = M.fotobuchSauber(s); else delete z.reise.fotobuch;
        if (!z.reise.fotobuch) delete z.reise.fotobuch;
        stempel("stamm");
      } });
  }

  // ---------- Als Status teilen (status.js, Baustein vorlagen) ----------
  // Fußzeile des Statusbilds: Wochentag, Datum und Ort, z. B. „So, 10. Mai 2026 · Barcelona“
  function statusFusszeile(t, ort) { return M.wochentag(t.datum).slice(0, 2) + ", " + M.datumText(t.datum) + (ort ? " · " + ort : ""); }
  function statusTeilen(blob, name) {
    if (APP) return appDatei(blob, name, "teilen");
    var datei = new File([blob], name, { type: "image/jpeg" });
    if (!navigator.canShare || !navigator.canShare({ files: [datei] })) {
      herunterladen(blob, name); melden("Teilen geht hier nicht – das Statusbild wurde gespeichert (Downloads).", "gut"); return Promise.resolve("gespeichert");
    }
    return navigator.share({ files: [datei], title: name }).then(function () { return "geteilt"; }, function (e) { if (e && e.name === "AbortError") return "abgebrochen"; throw e; });
  }
  // Nur in der Android-App: direkt an den WhatsApp-Status (ohne Teilen-Menü, „Mein Status“ ist schon gewählt)
  function statusDirekt(blob, name) { return appDatei(blob, name, "status"); }
  // mehrere Statusbilder auf einmal (Gruppen beim Tag, Auftrag 58): im Browser über das Teilen-Menü, in der App gesammelt und zusammen weitergegeben
  function statusTeilenAlle(blobs, namen) {
    if (blobs.length === 1) return statusTeilen(blobs[0], namen[0]);
    if (APP) return appDateienAlle(blobs, namen, "teilen");
    var dateien = blobs.map(function (b, i) { return new File([b], namen[i], { type: "image/jpeg" }); });
    if (!navigator.canShare || !navigator.canShare({ files: dateien })) {
      blobs.forEach(function (b, i) { herunterladen(b, namen[i]); });
      melden("Teilen geht hier nicht – die " + blobs.length + " Statusbilder wurden gespeichert (Downloads).", "gut"); return Promise.resolve("gespeichert");
    }
    return navigator.share({ files: dateien }).then(function () { return "geteilt"; }, function (e) { if (e && e.name === "AbortError") return "abgebrochen"; throw e; });
  }
  function statusDirektAlle(blobs, namen) { return blobs.length === 1 ? statusDirekt(blobs[0], namen[0]) : appDateienAlle(blobs, namen, "status"); }
  function statusSpeichernAlle(blobs, namen) {
    if (blobs.length === 1) return statusSpeichern(blobs[0], namen[0]);
    if (APP) return appDateienAlle(blobs, namen, "speichern");
    blobs.forEach(function (b, i) { herunterladen(b, namen[i]); });
    melden("Die " + blobs.length + " Statusbilder wurden gespeichert (Downloads).", "gut"); return Promise.resolve();
  }
  function statusSpeichern(blob, name) {
    if (APP) return appDatei(blob, name, "speichern").then(function (ort) { melden("Gespeichert in " + ort + ".", "gut"); });
    herunterladen(blob, name); melden("Das Statusbild wurde gespeichert (Downloads).", "gut"); return Promise.resolve();
  }
  // Anordnung bei „Als Status teilen“ am Ereignis oder Tag merken (Auftrag 42); s = null: wieder wie am Anfang
  function statusMerken(ziel, s, tag) {
    if (!z.reise) return;
    s = s ? (tag ? M.statusTagSauber(s) : M.statusSauber(s)) : null;
    if (s) ziel.status = s; else delete ziel.status;
    ziel.geaendert = z.reise.geaendert = M.jetzt(); speichernBald();
  }
  function statusAngaben(o) {
    var weiter = imagicliqueMoeglich();
    return Object.assign({ bild: function (datei) { return berichtUrl(datei); }, teilen: statusTeilen, direkt: APP ? statusDirekt : null, speichern: statusSpeichern, melden: melden,
      teilenAlle: statusTeilenAlle, direktAlle: APP ? statusDirektAlle : null, speichernAlle: statusSpeichernAlle,   // mehrere Bilder einer Gruppe (Karte #182)
      // a: Angaben der Gruppe (status.js gibt sie mit; beim Tag hat jede Gruppe eigene Texte), sonst die des Ereignisses
      // je Foto die Angaben seines Ereignisses (Karte #94; nur beim Tag, dort haben die Fotos `ereignis`), erst für die wirklich übergebenen Dateien
      weiter: weiter ? function (fotos, a) {
        a = a || o;
        return anImagiclique(fotos, a.titel, a.text, function (liste) {
          return M.weitergabeAngaben(a, liste.map(function (f) { return (f.ereignis && a.ereignisse && a.ereignisse[f.ereignis]) || null; }));
        });
      } : null,
      weiterHinweis: weiter ? "" : "Mehr Möglichkeiten (Collage, Diashow mit Musik, mehrere Beiträge) bietet die App Imagiclique – zu finden unter imagiclique.de." }, o);
  }
  function statusOeffnen(o) {
    rundgangVielleicht("status");   // beim ersten Öffnen: kurzer Rundgang durch die neue Bedienung (Auftrag 55)
    return ImagicruiseStatus.oeffnen(statusAngaben(o));
  }
  // Tag: erst die Fotoauswahl mit Gruppen wie in Imagiclique (statusgruppen.js, Auftrag 58); die Rundgänge erst, wenn ihre Ansicht da ist
  function statusTagOeffnen(o) {
    return ImagicruiseStatusGruppen.oeffnen(statusAngaben(Object.assign({ teilenAlle: statusTeilenAlle, direktAlle: APP ? statusDirektAlle : null, speichernAlle: statusSpeichernAlle,
      rundgang: function (name) { rundgangVielleicht(name); } }, o)));
  }

  // ---------- In Imagiclique gestalten (seit 20.11.2026) ----------
  // Gibt die Fotos und Videos eines Ereignisses oder Tages samt Titel und Text an Imagiclique weiter. In der Android-App direkt
  // (ohne Teilen-Menü) und nur, wenn Imagiclique installiert ist; im Browser über das Teilen-Menü (dort Imagiclique wählen), nur
  // Fotos, weil die Web-App von Imagiclique keine Videos annimmt. Imagiclique bekommt einen Text (Titel, Leerzeile, Text) und
  // die Fotos ohne Aufnahmeort (Imagicruise speichert sie so). Seit 1.12.2026 (Karte #77) in der App zusätzlich getrennt: Titel,
  // Text, Datum und Ort als Zusatzangabe de.imagicosmos.extra.EREIGNIS (M.weitergabeAngaben); Imagiclique ab 1.0.258 nimmt sie,
  // ältere Fassungen lesen weiter den gemeinsamen Text. Im Browser geht das Teilen-Menü nur mit Text und Dateien.
  // Seit Karte #94: Stammen die Fotos aus mehreren Ereignissen, gehen deren Angaben je Foto mit (`ereignisse`, `fotos`);
  // `angaben` darf dafür eine Funktion sein, die erst die wirklich abgelegten Fotos bekommt.
  var WEITER_MAX = 20;
  function imagicliqueMoeglich() {
    if (APP) return !!(APP.imagicliqueDa && APP.imagicliqueDa());
    try { return !!(navigator.canShare && navigator.canShare({ files: [new File([new Uint8Array(4)], "probe.jpg", { type: "image/jpeg" })] })); } catch (e) { return false; }
  }
  function weiterText(titel, text) { return [titel, text].map(function (s) { return String(s || "").trim(); }).filter(Boolean).join("\n\n"); }
  function anImagiclique(fotos, titel, text, angaben) {
    var liste = (fotos || []).filter(function (f) { return APP || !f.video; }).slice(0, WEITER_MAX), weg = (fotos || []).length - liste.length;
    if (!liste.length) return Promise.reject(new Error(APP ? "Es gibt keine Fotos zum Weitergeben." : "Im Browser lassen sich nur Fotos an Imagiclique geben, keine Videos."));
    var n = liste.length, holen = function (f) { return Promise.resolve(f.video ? holeMedium(f.video) : berichtMedium(f.datei)); };   // gewählte Gesichter gehen unscharf mit (Karte #178)
    if (APP) {
      if (!APP.weiterNeu()) return Promise.reject(new Error("Auf dem Gerät ist kein Platz für die Übergabe."));
      var abgelegt = [];   // in der Reihenfolge der Übergabe; fehlt eine Datei, rücken die Angaben je Foto mit (Karte #94)
      return liste.reduce(function (p, f, i) {
        return p.then(function () {
          arbeit("Die Fotos werden an Imagiclique übergeben …", i, n);
          return holen(f).then(function (blob) {
            if (!blob) return;
            return appHochladen(blob).then(function () { if (!APP.weiterAblegen(f.video || f.datei)) throw new Error("Die Datei konnte nicht abgelegt werden (Speicher voll?)."); abgelegt.push(f); });
          });
        });
      }, Promise.resolve()).then(function () {
        arbeitEnde();
        if (typeof angaben === "function") angaben = angaben(abgelegt);
        z.weitergabe = { text: weiterText(titel, text), angaben: angaben || "" };   // für Tests: was zuletzt an die Hülle ging
        var offen = APP.anImagicliqueMitAngaben ? APP.anImagicliqueMitAngaben(weiterText(titel, text), angaben || "") : APP.anImagiclique(weiterText(titel, text));
        if (!offen) throw new Error("Imagiclique ließ sich nicht öffnen. Ist es noch installiert?");
        melden("An Imagiclique übergeben: " + n + (n === 1 ? " Datei" : " Dateien") + (weg ? " (höchstens " + WEITER_MAX + ")" : "") + ", dazu Titel und Text.", "gut", 6000);
        return "geteilt";
      }, function (e) { arbeitEnde(); throw e; });
    }
    return Promise.all(liste.map(function (f) { return holen(f).then(function (blob) { return blob ? new File([blob], f.datei, { type: "image/jpeg" }) : null; }); })).then(function (dateien) {
      dateien = dateien.filter(Boolean);
      if (!navigator.canShare({ files: dateien })) throw new Error("Teilen geht hier nicht.");
      melden("Im Teilen-Menü jetzt Imagiclique wählen." + (weg ? " Videos gehen im Browser nicht mit." : ""), "", 6000);
      return navigator.share({ files: dateien, text: weiterText(titel, text) }).then(function () { return "geteilt"; }, function (e) { if (e && e.name === "AbortError") return "abgebrochen"; throw e; });
    });
  }
  function holeAbspieler(pfad) {
    return fetch("../abspieler/" + pfad).then(function (r) {
      if (!r.ok) throw new Error("Eine Datei des Reiseberichts fehlt (" + pfad + ")." + (amPc ? "" : " Bitte einmal mit Internet öffnen."));
      return r.blob();
    });
  }
  function berichtBauen() {
    var fehler = M.pruefliste(z.reise).filter(function (p) { return p.art === "fehler"; });
    if (fehler.length) return Promise.reject(new Error(fehler[0].text + " Bitte zuerst ergänzen."));
    var personen = "";
    return speichernJetzt().then(function () { return personenPruefen(z.reise); }).then(function (p) {
      if (!p) throw new Error("Fotos mit Personen nicht bestätigt. Der Reisebericht wurde nicht erzeugt.");
      personen = p.hinweis || "";
      arbeit("Der Reisebericht wird gebaut …");
      var passwort = M.passwortGesetzt(z.reise) ? z.reise.passwort : "";
      var hole = function (datei) { return p.ersatz[datei] ? Promise.resolve(p.ersatz[datei]) : holeMedium(datei); };
      return P.berichtBauen(p.reise, hole, holeAbspieler, function (i, n) { arbeit(passwort ? "Der Reisebericht wird gebaut und verschlüsselt …" : "Der Reisebericht wird gebaut …", i, n); }, { passwort: passwort });
    }).then(function (eintraege) { z.berichtPersonen = personen; return eintraege; });
  }
  // Bleibt nach dem Erzeugen stehen: was mit den Fotos mit Personen geschehen ist (Karte #171, B26)
  function berichtPersonenHtml() { return z.berichtPersonen ? '<p class="hinweis" id="bericht-personen">' + esc(z.berichtPersonen) + "</p>" : ""; }

  // ---------- Fotos mit Personen veröffentlichen (Karte #167, Baustein einwilligung, Ort „reisebericht“) ----------
  // Vor dem Erzeugen des Reiseberichts wird jedes Foto auf diesem PC auf Personen geprüft (nur ob, nie wer; nichts geht ins Internet).
  // Das Fenster „Personen auf X Fotos“ fragt je Foto: Veröffentlichen (Einwilligung, gemerkt in reise.einwilligungen),
  // Gesichter weichzeichnen oder Weglassen. Videos selbst prüft der Baustein nicht, nur ihr Standbild.
  var PERSONEN_MERKER = "imagicruise.personen";
  function personenStufe() {
    var EW = window.ImagicosmosEinwilligung, roh = null;
    try { roh = localStorage.getItem(PERSONEN_MERKER); } catch (e) { /* ohne Speicher: Vorgabe */ }
    return EW ? EW.stufeSauber(roh, "reisebericht") : "streng";
  }
  function personenEinstellungHtml() {
    var EW = window.ImagicosmosEinwilligung;
    if (!EW) return "";
    var st = personenStufe(), stufe = EW.STUFEN.filter(function (s) { return s.wert === st; })[0];
    return '<div class="personen-einstellung" id="personen-einstellung"><h3>' + esc(EW.TITEL) + "</h3>" +
      '<p class="klein-text leise">Vor dem Erzeugen prüft Imagicruise deine Fotos auf diesem PC auf Personen (nur ob, nie wer; nichts geht dafür ins Internet). Für Fotos mit Personen fragt es dich, ob die Personen einverstanden sind.</p>' +
      '<div class="knoepfe" role="group" aria-label="' + esc(EW.TITEL) + '">' + EW.STUFEN.map(function (s) {
        return '<button type="button" class="ds-knopf' + (s.wert === st ? "" : " ds-zweit") + '" data-a="personen-wahl" data-w="' + esc(s.wert) + '" aria-pressed="' + (s.wert === st) + '">' + esc(s.name) + "</button>";
      }).join("") + '</div><p class="klein-text leise">' + esc(stufe ? stufe.text : "") + "</p></div>";
  }
  function personenWaehlen(neu) {
    var EW = window.ImagicosmosEinwilligung, alt = personenStufe();
    if (!EW || neu === alt) return;
    var hinweis = EW.ausschaltHinweis(alt, neu);
    (hinweis ? fragen(hinweis, { titel: EW.TITEL, ja: "Ausschalten" }) : Promise.resolve(true)).then(function (ok) {
      if (!ok) return;
      try { localStorage.setItem(PERSONEN_MERKER, EW.stufeSauber(neu, "reisebericht")); } catch (e) { /* ohne Speicher gilt die Vorgabe */ }
      zeichneReise();
    });
  }
  // → Promise<{ reise (ohne weggelassene Fotos), ersatz: { "<Mediendatei>": Blob mit weichgezeichneten Gesichtern } }> oder null (abgebrochen)
  function personenPruefen(reise) {
    var EW = window.ImagicosmosEinwilligung, stufe = personenStufe();
    var gewaehlt = M.gesichtswahlSauber(reise.gesichtswahl) || {}, nurGewaehlte = stufe === "aus";
    // Ausgeschaltet: keine Prüfung. Nur Fotos, auf denen einzelne Gesichter gewählt sind (Karte #178), werden trotzdem unscharf gemacht
    if (nurGewaehlte) stufe = "streng";
    if (nurGewaehlte && !Object.keys(gewaehlt).length) return Promise.resolve({ reise: reise, ersatz: {} });
    // … auch schlicht unscharf gemachte (an: "fragen"), hier ohne neue Frage; gemerkt bleibt „fragen“, damit Streng und Hinweis weiter fragen
    var nurUnscharf = {};
    if (nurGewaehlte) Object.keys(gewaehlt).forEach(function (d) {
      gewaehlt[d].forEach(function (g) { if (g.an === "fragen") { nurUnscharf[d] = true; g.an = true; } });
    });
    if (!EW || !window.ImagicosmosKiPersonen) return Promise.reject(new Error("Die Prüfung auf Personen fehlt (Baustein „einwilligung“). Der Reisebericht wurde nicht erzeugt."));
    var bestaetigt = reise.einwilligungen || {};
    // Fotos des Berichts samt Standbildern der Videos; schon bestätigte gehen ohne Fenster durch
    var dateien = M.mediendateien(M.ohneGeplante(reise)).filter(function (d) { return M.istMediendatei(d) && (gewaehlt[d] || !nurGewaehlte && !EW.bestaetigtAm(bestaetigt, d)); });
    if (!dateien.length) return Promise.resolve({ reise: reise, ersatz: {}, hinweis: "" });
    var fotos = new Array(dateien.length), nr = 0, fertig = 0;
    function eines() {
      if (nr >= dateien.length) return Promise.resolve();
      var n = nr++, d = dateien[n];
      return holeMedium(d).then(function (b) { return b || new Blob([]); }, function () { return new Blob([]); })   // nicht lesbar = leeres Bild (der Baustein lässt es weg)
        .then(function (b) { fotos[n] = { id: d, bild: b }; fertig++; arbeit("Fotos werden auf Personen geprüft …", fertig, dateien.length); }).then(eines);
    }
    arbeit("Fotos werden auf Personen geprüft …", 0, dateien.length);
    return Promise.all([eines(), eines(), eines()]).then(function () {
      arbeitEnde();   // das Fenster „Personen auf X Fotos“ steht über allem, die Ladeanzeige würde es verdecken
      return EW.pruefen(fotos, { stufe: stufe, ort: "reisebericht", erkenner: window.ImagicosmosPersonenErkennung, bestaetigungen: bestaetigt, gesichtswahl: gewaehlt, maxSeite: 1920 });
    }).then(function (r) {
      if (!r) return null;
      Object.keys(r.gesichtswahl || {}).forEach(function (d) {
        var l = r.gesichtswahl[d];
        if (nurUnscharf[d] && l && l.every(function (g) { return g.an && !g.eigen; })) l.forEach(function (g) { g.an = "fragen"; });
      });
      personenMerken(r);
      var weg = {}, ersatz = {}, weich = 0;
      r.weggelassen.forEach(function (w) { weg[w.id] = true; });
      r.senden.forEach(function (s) { if (s.aktion === "weichzeichnen") { ersatz[s.id] = s.bild; weich++; } });
      var teile = [];
      var raus = Object.keys(weg).length, rest = raus ? M.ohneFotos(reise, weg) : reise, zahl = function (n) { return n === 1 ? "1 Foto" : n + " Fotos"; };
      if (raus) teile.push(zahl(raus) + " mit Personen " + (raus === 1 ? "fehlt" : "fehlen") + " im Reisebericht, weil du " + (raus === 1 ? "es" : "sie") + " weggelassen hast." +
        (M.alleFotos(M.ohneGeplante(rest)).length ? "" : " Er enthält jetzt keine Fotos."));
      if (weich) teile.push("Auf " + (weich === 1 ? "1 Foto" : weich + " Fotos") + " sind die Gesichter unscharf.");
      if (r.uebersprungen) teile.push("Fotos mit Personen sind ohne Bestätigung dabei („Trotzdem so veröffentlichen“).");
      return { reise: rest, ersatz: ersatz, hinweis: teile.join(" ") };
    }, function (e) { arbeitEnde(); throw e; });
  }
  // Ergebnis des Fensters in der Reise merken: Einwilligungen (null = zurückgenommen) und einzeln gewählte Gesichter (null = vergessen).
  // Dasselbe wie EW.zusammenfuehren und EW.gesichtswahlZusammen, dazu der Zeitpunkt für den Abgleich. → true, wenn etwas zu merken war
  function personenMerken(r) {
    var b = r.bestaetigt || {}, g = r.gesichtswahl || {}, n = Object.keys(b).length + Object.keys(g).length;
    Object.keys(b).forEach(function (d) { M.einwilligungSetzen(z.reise, d, b[d]); });
    Object.keys(g).forEach(function (d) { M.gesichtswahlSetzen(z.reise, d, g[d]); });
    if (n) speichernBald();
    return n > 0;
  }
  // Foto groß: Gesichter einzeln wählen oder die Wahl später ändern (Karte #178). Nur wo es die Personenerkennung gibt (PC, Android-App)
  var gesichterOffen = false;
  function gesichterWaehlen(i) {
    var EW = window.ImagicosmosEinwilligung, e = z.ereignis, f = e && e.fotos[i], reise = z.reise;
    if (!EW || !f || f.video || gesichterOffen) return;
    gesichterOffen = true;
    speicher.medium(reise.id, f.datei).then(function (blob) {
      if (!blob) throw new Error("Das Foto lässt sich nicht lesen.");
      return EW.pruefen([{ id: f.datei, bild: blob }], { stufe: "streng", ort: "reisebericht", erkenner: window.ImagicosmosPersonenErkennung,
        bestaetigungen: reise.einwilligungen || {}, gesichtswahl: reise.gesichtswahl || {}, immerZeigen: true, maxSeite: 1920 });
    }).then(function (r) {
      if (!r || z.reise !== reise) return;   // abgebrochen oder die Reise ist inzwischen zu: nichts ändern
      var gemerkt = personenMerken(r), n = gesichterUnscharf(f);
      if (r.weggelassen.length) melden("Weglassen geht erst beim Erzeugen des Reiseberichts. Hier ist nichts geändert.", "", 8000);
      else if (!gemerkt) melden("Es wurde nichts gemerkt. Imagicruise fragt beim Reisebericht noch einmal.", "", 10000);
      else melden(n ? "Gemerkt: Im Reisebericht " + (n === 1 ? "ist 1 Gesicht" : "sind " + n + " Gesichter") + " auf diesem Foto unscharf." + (gesichterFragen(f) ? " " + FRAGT_NOCH : "") : "Gemerkt: Alle sind einverstanden.", "gut", gesichterFragen(f) ? 8000 : undefined);
      if (z.ereignis === e) { fotolisteZeichnen(); if ($("#fotogross").open && e.fotos[i] === f) fotoGross(i); }
    }).catch(fehlerMelden).then(function () { gesichterOffen = false; });
  }
  function gesichterUnscharf(f) {
    var l = z.reise.gesichtswahl && z.reise.gesichtswahl[f.datei];
    return l ? l.filter(function (g) { return g.an; }).length : 0;
  }
  // Nur „Gesichter unscharf machen“ gewählt, nicht einzeln (Baustein einwilligung ab 1.2.1): der Reisebericht fragt noch einmal
  var FRAGT_NOCH = "Beim Erzeugen fragt Imagicruise noch einmal nach, „Gesichter unscharf machen“ ist dann meist schon gewählt.";
  function gesichterFragen(f) { return personenStufe() !== "aus" && unscharfeGesichter(f.datei).some(function (g) { return g.an === "fragen"; }); }
  // Foto groß: „Einwilligung bestätigt am …“ mit „zurücknehmen“, sonst der Knopf zum Bestätigen, auch am Handy (Karte #171)
  function einwilligungAm(f) {
    var EW = window.ImagicosmosEinwilligung;
    return EW && f.datei ? EW.bestaetigtAm(z.reise.einwilligungen, f.datei) : null;
  }
  function einwilligungHtml(f, i) {
    var EW = window.ImagicosmosEinwilligung, am = einwilligungAm(f);
    if (!EW || !f.datei) return "";
    var n = gesichterUnscharf(f), einzeln = !f.video && (amPc || APP) ? '<p class="ug-einwilligung"><button type="button" class="ds-knopf ds-klein ds-zweit" data-a="gesichter-waehlen" data-i="' + i + '">' + esc(EW.TEXTE.einzeln) + "</button></p>" : "";
    if (n) return '<p class="klein-text leise ug-einwilligung">Im Reisebericht ' + (n === 1 ? "ist 1 Gesicht" : "sind " + n + " Gesichter") + " auf diesem Foto unscharf, so wie du es hier siehst, auch bei „Als Status teilen“. Dein Original bleibt gespeichert. " + (gesichterFragen(f) ? esc(FRAGT_NOCH) + " " : "") +
      '<button type="button" class="ds-knopf ds-klein ds-zweit" data-a="einwilligung-geben" data-i="' + i + '">' + esc(EW.WAHL_NAMEN.veroeffentlichen) + "</button></p>" + einzeln;
    if (!am) return '<p class="klein-text leise ug-einwilligung">Sind Personen zu sehen? Wenn alle mit dem Veröffentlichen im Reisebericht einverstanden sind, merkt sich Imagicruise das hier. ' +
      '<button type="button" class="ds-knopf ds-klein ds-zweit" data-a="einwilligung-geben" data-i="' + i + '">' + esc(EW.WAHL_NAMEN.veroeffentlichen) + "</button></p>" + einzeln;
    return '<p class="klein-text leise ug-einwilligung">' + esc(EW.bestaetigtText(am)) + ' <button type="button" class="ds-knopf ds-klein ds-zweit" data-a="einwilligung-zurueck" data-i="' + i + '">' + esc(EW.TEXTE.zuruecknehmen) + "</button></p>" + einzeln;
  }
  // gepackt(geaendert): welcher Stand der Reise in der Datei steckt (für die Sicherung, Karte #192)
  // Jede Datei wird danach geprüft, Stück für Stück (Karte #192): Eine Sicherung, die sich nicht lesen lässt, gibt es nicht.
  // Die Reise wird vorher gemerkt: Auch wer sie währenddessen verlässt, bekommt ihre Fotos in die Datei.
  function paketBlob(gepackt) {
    var reise = z.reise, holen = function (datei) { return speicher.medium(reise.id, datei); };
    var lauf = function (kopieren) {
      return P.paketBauen(reise, holen, function (i, n) { arbeit("Die Reise wird in eine Datei gepackt …", i, n); }, kopieren).then(function (stuecke) {
        var b = new Blob(stuecke, { type: "application/zip" });
        return P.paketOeffnen(b, function (i, n) { arbeit("Die Datei wird geprüft …", i, n); }).then(function () { return b; });
      });
    };
    return speichernJetzt().then(function () {
      var stand = function () { if (gepackt) gepackt(reise.geaendert); };
      arbeit("Die Reise wird in eine Datei gepackt …");
      stand();
      return lauf(false).catch(function () { stand(); return lauf(true); });
    }).then(function (b) { arbeitEnde(); return b; }, function (e) { arbeitEnde(); throw e; });
  }
  function paketName() { return "imagicruise-" + P.dateiname(z.reise) + "-" + M.jetzt().slice(0, 10) + ".zip"; }

  // ---------- Sicherung im Blick (Karte #192) ----------
  // Je Reise merkt sich dieses Gerät, wann sie zuletzt als Datei gesichert wurde und welcher Stand (`geaendert`) darin steckt.
  // Nur im Browser (localStorage), nicht in der Reise: Auf dem anderen Gerät gilt dessen eigene Sicherung.
  // Am PC-Studio nicht nötig: Dort liegen die Reisen als Ordner auf der Platte, mit früheren Fassungen.
  var SICHERUNG = "imagicruise.sicherung";   // { "<Reise>": { am: Zeitpunkt, stand: geaendert } }
  function sicherungen() {
    try { var s = JSON.parse(localStorage.getItem(SICHERUNG) || "{}"); return s && typeof s === "object" && !Array.isArray(s) ? s : {}; } catch (e) { return {}; }
  }
  function sicherungSchreiben(s) { try { localStorage.setItem(SICHERUNG, JSON.stringify(s)); } catch (e) { /* dann erinnert die Zeile weiter */ } }
  function sicherungMerken(id, stand) {
    if (amPc) return;
    var s = sicherungen(); s[id] = { am: M.jetzt(), stand: stand || "" }; sicherungSchreiben(s);
    var zeile = $("#sicherung"), neu = z.reise && zeile ? sicherungZeile(z.bereich === "fertig") : "";
    if (zeile) zeile.outerHTML = neu;
  }
  function sicherungVergessen(id) { var s = sicherungen(); if (s[id]) { delete s[id]; sicherungSchreiben(s); } }
  function sicherungZeile(immer) {
    if (amPc || !M.hatInhalt(z.reise)) return "";
    var l = M.sicherungsLage(sicherungen()[z.reise.id], z.reise.geaendert);
    if (!immer && !l.erinnern) return "";
    return '<div id="sicherung" class="sicherung' + (l.gesichert ? " gut" : "") + '"><span>' + esc(l.text) + "</span>" +
      (l.gesichert ? "" : '<button type="button" class="ds-knopf ds-klein' + (immer ? "" : " ds-zweit") + '" data-a="jetzt-sichern">Jetzt sichern</button>') + "</div>";
  }
  function sicherungListe(r) {
    if (amPc || !(r.inhalt || r.ereignisse)) return "";
    var l = M.sicherungsLage(sicherungen()[r.id], r.geaendert);
    return '<span class="klein-text sicherung-stand' + (l.gesichert ? " leise" : "") + '">' + esc(l.text) + "</span>";
  }
  // Teilen braucht einen frischen Fingertipp. Dauert das Packen einer großen Reise zu lange, lehnt der Browser ab: dann noch einmal antippen lassen.
  function paketWeitergeben(b, name, dauer) {
    return paketTeilenWeb(b, name).then(function (ok) {
      if (ok || dauer < 1000 || !navigator.canShare || !navigator.canShare({ files: [new File([b], name, { type: "application/zip" })] })) return ok;
      return fragen("Die Datei ist fertig (" + groesseText(b.size) + "). Wohin damit?", { ja: "Ablegen oder verschicken" }).then(function (ja) {
        if (!ja) throw new DOMException("abgebrochen", "AbortError");
        return paketTeilenWeb(b, name);
      });
    });
  }
  // weg: "speichern" (Downloads) oder "teilen". Ergebnis: { blob, art: "geteilt" | "gespeichert", ort }. Gemerkt wird die Sicherung
  // erst, wenn die Datei wirklich weitergegeben oder gespeichert ist, mit dem Stand beim Packen (nicht mit dem, der danach dazukam).
  function reiseSichern(weg) {
    var id = z.reise.id, name = paketName(), start = Date.now(), stand = "";
    return paketBlob(function (g) { stand = g; }).then(function (b) {
      var dauer = Date.now() - start, erg = { blob: b, art: "gespeichert", ort: "Downloads" };
      var ablegen = function () { herunterladen(b, name); return erg; };
      var lauf = APP ? appDatei(b, name, weg).then(function (ort) { erg.ort = ort; if (weg === "teilen") erg.art = "geteilt"; return erg; })
        : weg === "teilen" ? paketWeitergeben(b, name, dauer).then(function (ok) { if (!ok) return ablegen(); erg.art = "geteilt"; return erg; })
        : Promise.resolve().then(ablegen);
      return lauf.then(function (r) { sicherungMerken(id, stand); return r; });
    });
  }
  function abbruchOderFehler(e) { if (!e || e.name !== "AbortError") fehlerMelden(e); }

  // Gibt es die Reise hier schon? (Über die Liste gefragt: Ein Abruf einer fehlenden Reise wäre ein Fehler im Protokoll.)
  function gibtEs(id) { return speicher.liste().then(function (l) { return l.some(function (r) { return r.id === id; }); }); }

  function paketEinlesen(datei) {
    var offeneId = z.reise ? z.reise.id : null;
    arbeit("Die Reise wird gelesen …");
    speichernJetzt().then(function () { return P.paketOeffnen(datei, function (i, n) { arbeit("Die Reise wird gelesen …", i, n); }); }).then(function (paket) {
      if (offeneId && paket.reise.id !== offeneId && z.paketFrei) offeneId = null;   // „Vom Handy holen“: wechselt zur Reise aus der Datei
      if (offeneId && paket.reise.id !== offeneId) throw new Error("Diese Datei gehört zu einer anderen Reise („" + (paket.reise.titel || "ohne Titel") + "“). Bitte in der Liste der Reisen öffnen.");
      return gibtEs(paket.reise.id).then(function (da) {
        return da ? speicher.laden(paket.reise.id).then(function (hier) { return A.zusammenfuehren(hier, paket.reise); }) : { reise: paket.reise, bericht: null };
      }).then(function (erg) {
        return speicher.speichern(erg.reise).then(function () { return speicher.medienliste(erg.reise.id); }).then(function (vorhanden) {
          var da = {}, fehlend = Object.keys(paket.medien).filter(function (d) { return vorhanden.indexOf(d) < 0 && !da[d] && (da[d] = true); });
          return fehlend.reduce(function (p, d, i) {
            return p.then(function () {
              arbeit("Fotos werden übernommen …", i, fehlend.length);
              return paket.medien[d]().then(function (b) { return speicher.mediumSpeichern(erg.reise.id, d, new Blob([b], { type: /\.mp4$/.test(d) ? "video/mp4" : "image/jpeg" })); });
            });
          }, Promise.resolve());
        }).then(function () {
          arbeitEnde();
          if (!erg.bericht) sicherungMerken(erg.reise.id, erg.reise.geaendert);   // neu aus der Datei: genau dieser Stand ist gesichert
          melden(erg.bericht ? A.berichtText(erg.bericht) : "Die Reise „" + (erg.reise.titel || "ohne Titel") + "“ wurde übernommen.", "gut", 8000);
          if (offeneId) { z.reise = erg.reise; z.tag = Math.min(z.tag, z.reise.tage.length - 1); urlsFreigeben(); zeichneReise(); }
          else if (location.hash === "#/reise/" + erg.reise.id) weg();
          else location.hash = "#/reise/" + erg.reise.id;
        });
      });
    }).catch(function (e) { arbeitEnde(); fehlerMelden(e); });
  }

  // ---------- Vom Handy auf den PC (Karte #152) ----------
  // Ein Fenster mit drei Schritten in Alltagssprache. Am Handy: Reise als Datei speichern oder verschicken, zum PC bringen, dort
  // öffnen. Am PC (Studio oder Web-App im breiten Fenster): derselbe Weg von der anderen Seite, mit dem Knopf zum Öffnen der Datei.
  // In der Web-App entscheidet die Bedienung (Finger = Handy oder Tablet), nicht die Breite: quer ist ein Handy breiter als 840 Punkte.
  var AM_GROSSEN = amPc || (!APP && !window.matchMedia("(pointer: coarse)").matches), PCWEG = AM_GROSSEN ? "Vom Handy holen" : "Auf den PC holen";
  function groesseText(bytes) { var mb = bytes / 1048576; return mb < 1 ? "unter 1 MB" : Math.round(mb) + " MB"; }
  // Reise über den Browser teilen. false = geht hier nicht: Manche Browser sagen bei ZIP-Dateien erst ja (canShare) und lehnen dann ab.
  function paketTeilenWeb(b, name) {
    var datei = new File([b], name, { type: "application/zip" });
    if (!navigator.canShare || !navigator.canShare({ files: [datei] })) return Promise.resolve(false);
    return navigator.share({ files: [datei], title: name }).then(function () { return true; }, function (e) {
      if (e && e.name === "AbortError") throw e;   // selbst abgebrochen
      return false;
    });
  }
  function pcwegOeffnen() {
    var d = $("#pcweg"), teilen = !!(APP || (navigator.canShare && window.File));
    var kopf = function (inhalt) {
      d.innerHTML = '<div class="blatt-kopf"><h2 id="pw-titel" tabindex="-1">' + PCWEG + '</h2></div><div class="blatt-inhalt">' + inhalt +
        '</div><div class="blatt-fuss"><span></span><button type="button" class="ds-knopf ds-zweit" data-a="pcweg-zu">Schließen</button></div>';
      if (!d.open) d.showModal();
      $("#pw-titel").focus();
    };
    if (AM_GROSSEN) {
      kopf('<ol class="pw-schritte"><li><h3>Am Handy: Reise verschicken oder speichern</h3><p>Öffne dort in Imagicruise die Reise, tippe oben auf <b>⋮</b> und dann auf <b>„Auf den PC holen“</b>.</p></li>' +
        "<li><h3>Datei auf diesen PC bringen</h3><p>Das Handy zeigt dir, wie es geht: über deinen Internet-Speicher, per Mail oder mit dem Ladekabel.</p></li>" +
        '<li><h3>Hier öffnen</h3><p>Der Name der Datei beginnt mit „imagicruise“ und endet mit „zip“. Nach dem Herunterladen liegt sie im Ordner „Downloads“, mit dem Kabel dort, wohin du sie gezogen hast. Sind es mehrere, nimm die neueste. Bitte nicht entpacken.</p>' +
        '<div class="knoepfe"><button type="button" class="ds-knopf" data-a="pcweg-oeffnen">Datei vom Handy öffnen</button></div></li></ol>' +
        '<p class="hinweis">Du kannst das jederzeit wiederholen. Neues kommt dazu, nichts wird doppelt.</p>');
      return;
    }
    if (!z.reise) {
      speicher.liste().then(function (reisen) {
        kopf(reisen.length ? '<p>Welche Reise möchtest du auf dem PC haben?</p><div class="pw-reisen">' + reisen.map(function (r) {
          return '<button type="button" class="ds-knopf ds-zweit" data-a="pcweg-reise" data-id="' + esc(r.id) + '">' + esc(r.titel || "Reise ohne Titel") + "</button>";
        }).join("") + "</div>" : "<p>Auf diesem Gerät ist noch keine Reise. Lege zuerst eine an.</p>");
      }).catch(fehlerMelden);
      return;
    }
    kopf('<p>Die Reise „' + esc(z.reise.titel || "ohne Titel") + "“ kommt mit allen Fotos als eine Datei auf den PC. Auf dem Handy bleibt alles, wie es ist.</p>" +
      '<ol class="pw-schritte"><li><h3>Hier am Handy</h3><div class="knoepfe">' +
      (teilen ? '<button type="button" class="ds-knopf" data-a="pcweg-teilen">Reise verschicken</button>' : "") +
      '<button type="button" class="ds-knopf' + (teilen ? " ds-zweit" : "") + '" data-a="pcweg-speichern">Für das Kabel speichern</button></div>' +
      '<p id="pw-stand" class="hinweis" role="status" hidden></p></li>' +
      "<li><h3>Datei zum PC bringen</h3>" +
      (teilen ? "<p><b>Ohne Kabel:</b> Wähle nach „Reise verschicken“ deinen Internet-Speicher, zum Beispiel Google Drive oder OneDrive. Öffne ihn am PC und lade die Datei herunter. Eine kleine Reise kannst du dir auch selbst mailen.</p>" : "") +
      "<p><b>Mit dem Ladekabel:</b> Verbinde Handy und PC. Tippe am Handy auf die USB-Meldung und wähle „Dateiübertragung“. Am PC findest du das Handy im Explorer unter „Dieser PC“, die Datei liegt dort im Ordner <b>" + (APP ? "Download, dann Imagicruise" : "Download") + "</b>. Sind es mehrere, nimm die neueste. Ziehe sie auf den Schreibtisch.</p></li>" +
      "<li><h3>Am PC öffnen</h3><p>Öffne Imagicruise am PC. Hast du es dort noch nicht, gehe auf <b>imagicruise.de</b> und klicke auf „Web-App öffnen“. Klicke dann auf <b>„Vom Handy holen“</b> und wähle die Datei.</p></li></ol>" +
      '<p class="hinweis">Warst du wieder unterwegs, mach es einfach noch einmal. Neues kommt dazu, nichts wird doppelt.</p>');
  }
  function pcwegDatei(aktion) {
    reiseSichern(aktion).then(function (r) {
      var b = r.blob, gross = groesseText(b.size), mail = b.size > 20 * 1048576 ? " Für eine Mail ist sie zu groß." : "", el = $("#pw-stand");
      if (!el) return;
      el.textContent = aktion === "speichern" ? "✓ Gespeichert (" + gross + "). Weiter mit Schritt 2, „Mit dem Ladekabel“."
        : APP ? "Die Datei ist " + gross + " groß." + mail + " Hast du sie verschickt, weiter mit Schritt 2."
        : r.art === "geteilt" ? "Die Datei ist " + gross + " groß." + mail + " Weiter mit Schritt 2."
        : "Verschicken geht in diesem Browser nicht. Die Datei (" + gross + ") liegt jetzt im Ordner „Download“. Weiter mit Schritt 2, „Mit dem Ladekabel“.";
      el.hidden = false;
    }).catch(abbruchOderFehler);
  }

  function beispielLaden() {
    arbeit("Die Beispielreise wird geladen …");
    fetch(BEISPIEL + "reise.json").then(function (r) { if (!r.ok) throw new Error("Die Beispielreise ist hier nicht verfügbar."); return r.json(); }).then(function (roh) {
      var reise = M.pruefen(roh);
      return gibtEs(reise.id).then(function (da) {
        if (da) return reise.id;
        var medien = M.mediendateien(reise);
        return speicher.speichern(reise).then(function () {
          return medien.reduce(function (p, d, i) {
            return p.then(function () {
              arbeit("Die Beispielreise wird geladen …", i, medien.length);
              return fetch(BEISPIEL + "medien/" + d).then(function (r) { if (!r.ok) throw new Error("Ein Foto der Beispielreise fehlt."); return r.blob(); })
                .then(function (b) { return speicher.mediumSpeichern(reise.id, d, b); });
            });
          }, Promise.resolve());
        }).then(function () { sicherungMerken(reise.id, reise.geaendert); return reise.id; });   // lässt sich jederzeit neu laden
      });
    }).then(function (id) { arbeitEnde(); location.hash = "#/reise/" + id; }).catch(function (e) { arbeitEnde(); fehlerMelden(e); });
  }

  // ---------- Vorschau ----------
  window.ImagicruiseVorschau = { reise: function () { return P.oeffentlich(z.reise); }, medienUrl: function (datei) { return berichtUrl(datei); } };
  // „Tag ansehen“, „Ereignis ansehen“, „Foto ansehen“ (Karte #200, Mario, 23.12.2026): die Vorschau gleich bei diesem Tag, beim Ereignis oder mit dem Foto groß (dort steht
  // im Bericht der Bildtext). ziel holt sich der Abspieler nach dem ersten Zeichnen.
  function tagAnsehen(e, f) {
    var nurErlebt = tag() && M.ohneGeplante(z.reise).tage[z.tag];
    if (e && e.geplant) { melden("Geplantes steht noch nicht im Reisebericht. Mit „✓ Erlebt“ kommt es hinein."); return; }
    if (!nurErlebt || !M.tagHatInhalt(nurErlebt)) { melden("Von diesem Tag steht noch nichts im Reisebericht." + (tag() && M.tagHatInhalt(tag()) ? " Geplantes kommt erst mit „✓ Erlebt“ hinein." : "")); return; }
    diktatEnde();
    window.ImagicruiseVorschau.ziel = e ? { ereignis: e.id, foto: f ? f.datei : "" } : null;
    vorschauZeigen("#/tag/" + (z.tag + 1));
  }
  // Zeigt, wo etwas gelandet ist: hinrollen und kurz hervorheben
  function stelleZeigen(feld) {
    if (!feld) return;
    var zu = feld.closest("details"), f = feld.closest(".tf, .feld") || feld;
    if (zu) zu.open = true;
    f.scrollIntoView({ block: "center" });
    f.classList.remove("eben-neu"); void f.offsetWidth; f.classList.add("eben-neu");
    setTimeout(function () { f.classList.remove("eben-neu"); }, 4000);
  }
  function vorschauOeffnen() {
    window.ImagicruiseVorschau.ziel = null;
    vorschauZeigen(z.bereich === "tage" && tag() && M.tagHatInhalt(tag()) ? "#/tag/" + (z.tag + 1) : "#/");
  }
  // Jedes Mal ein frischer Rahmen: „close“ kommt verspätet; wer gleich wieder öffnet, bekam sonst eine leere Seite (Karte #200)
  function vorschauZeigen(stelle) {
    var alt = $("#vorschau-seite"), neu = alt.cloneNode(false);
    neu.src = "../abspieler/index.html" + stelle;
    alt.replaceWith(neu);
    $("#vorschau").showModal();
  }
  $("#vorschau").addEventListener("close", function () { if (!this.open) $("#vorschau-seite").src = "about:blank"; });

  // ---------- Diktieren (Spracherkennung des Browsers, wie in Imagiclique) ----------
  // Der Knopf steht über jedem großen Textfeld, rechts neben dessen Namen. Das Gesprochene wird an den vorhandenen Text angehängt.
  // Ohne Spracherkennung im Browser (z. B. Firefox) gibt es den Knopf nicht.
  // ---------- Textfelder mit Diktieren und Leeren: Baustein „textfeld“ (studio/bausteine/textfeld.js) ----------
  // Diktieren im Browser über dessen Spracherkennung, in der Android-App über die Spracheingabe des Handys (Ergebnis über
  // appDiktat); einmalige Rückfrage (früher gemerkte Zustimmung unter „imagicruise-diktieren“ gilt weiter). Gespeichert wird
  // wie beim Tippen: Der Baustein meldet jede Änderung als „input“.
  var T = window.ImagicosmosTextfeld;
  // In der Android-App immer die Spracheingabe des Handys: Neuere WebViews bieten zwar eine Spracherkennung an, die
  // scheitert aber ohne Mikrofon-Recht mit „Das Mikrofon ist nicht erlaubt“ (Handy-Test 0.1.250, Karte #136). Der Baustein
  // nimmt die des Browsers zuerst, darum blenden wir sie hier aus (Fehler gemeldet für den Baustein textfeld).
  if (APP) { try { if (APP.kannDiktieren()) { window.SpeechRecognition = undefined; window.webkitSpeechRecognition = undefined; } } catch (e) { /* dann wie bisher */ } }
  T.einrichten({
    app: "imagicruise", melden: melden, fragen: fragen, einwilligungAlt: "imagicruise-diktieren",
    android: APP ? { kann: function () { return APP.kannDiktieren(); }, starten: function () { APP.diktieren(); } } : null
  });
  function textfeld(name, pfad, wert, platzhalter, klasse, gross) {
    var wer = pfad.split(".")[0];
    return T.html({
      id: "tf-" + pfad.replace(/\./g, "-"), name: name, wert: wert, platzhalter: platzhalter,
      klasse: "textfeld" + (klasse ? " " + klasse : ""), feldKlasse: gross ? "gross" : "", attribute: { "data-f": pfad },
      knoepfe: pfad === "e.text" || pfad === "tag.text" ? '<button type="button" class="tf-knopf" data-a="ki-hilfe" data-wer="' + wer + '">✨ KI-Hilfe</button>' : ""
    });
  }
  // Mit mehr.waechst (Anteil der Bildschirmhöhe) wächst das Feld mit dem Text: Bildtexte, damit ein Text der KI ganz zu sehen ist
  // (Karte #200). Der Bildtext bleibt trotzdem ein Absatz ohne Zeilenumbrüche, siehe unten.
  // Einzeilige Felder für Sätze und Wünsche mit Diktieren (Karte #165, textfeld 1.2.0): Titel, Unterzeile, Bildtext, Ort, Wunsch an die KI
  function zeile(name, pfad, wert, platzhalter, mehr) {
    mehr = mehr || {};
    return T.html({
      id: mehr.id || "tf-" + pfad.replace(/\./g, "-"), name: name, wert: wert, platzhalter: platzhalter, einzeilig: !mehr.waechst, hoehe: mehr.waechst, diktat: mehr.diktat, leeren: mehr.leeren,
      klasse: "textfeld" + (mehr.klasse ? " " + mehr.klasse : ""), attribute: Object.assign({ autocomplete: "off" }, pfad ? { "data-f": pfad } : {}, mehr.attribute || {})
    });
  }
  function diktatEnde() { T.stopp(); }
  function istBildtext(f) { return !!f && f.tagName === "TEXTAREA" && f.dataset.f === "foto.text"; }
  document.addEventListener("input", function (ev) {   // vor dem Speichern (capture): Umbrüche, z. B. beim Einfügen, werden Leerzeichen
    var f = ev.target, bis;
    if (!istBildtext(f) || !/[\r\n]/.test(f.value)) return;
    bis = T.eineZeile(f.value.slice(0, f.selectionEnd)).length;
    f.value = T.eineZeile(f.value);
    f.setSelectionRange(bis, bis);
  }, true);
  document.addEventListener("keydown", function (ev) {   // Enter macht keine neue Zeile, sondern schließt am Handy die Tastatur
    if (ev.key !== "Enter" || ev.isComposing || !istBildtext(ev.target)) return;
    ev.preventDefault(); diktatEnde();
    if (matchMedia("(pointer: coarse)").matches) ev.target.blur();
  });

  // ---------- KI-Hilfe ohne eigenen Server (wie in Imagiclique) ----------
  // Imagicruise sendet nichts an eine KI: Die Frage wird kopiert oder an eine KI-App geteilt, die Antwort eingefügt.
  var ki = null;   // { wer: "e" | "tag", aufgabe, vorschlag, alt: { titel, text } }
  function kiKontext() {
    var t = tag(), e = z.ereignis, name = function (liste, id) { var a = liste.filter(function (x) { return x.id === id; })[0]; return a ? a.name : ""; };
    var k = { reise: z.reise.titel, reiseart: name(Arten.REISEARTEN, z.reise.art), datum: M.wochentag(t.datum) + ", " + M.datumText(t.datum) };
    if (ki.wer === "e") {
      k.was = "ereignis"; k.ort = e.ort.name || t.ort.name; k.titel = e.titel; k.art = name(Arten.EREIGNISARTEN, e.art);
      k.zeit = e.zeit + (e.ende ? " bis " + e.ende : ""); k.text = e.text;
    } else {
      k.was = "tag"; k.ort = t.ort.name; k.titel = t.titel; k.text = t.text;
      k.ereignisse = M.erlebt(M.ereignisseSortiert(t)).map(function (x) { return { zeit: x.zeit, titel: x.titel, text: x.text }; });
    }
    return k;
  }
  function kiFrage() { return K.frage(kiKontext(), ki.aufgabe, $("#ki-wunsch") ? $("#ki-wunsch").value : ""); }
  function kiFelder() {
    return ki.wer === "e" ? { titel: $('[data-f="e.titel"]'), text: $("#tf-e-text") } : { titel: $('[data-f="tag.titel"]'), text: $("#tf-tag-text") };
  }
  function kiOeffnen(wer, aufgabe) {
    if (wer === "e" && !z.ereignis) return;
    diktatEnde();
    var felder, text;
    ki = { wer: wer, aufgabe: "verbessern", vorschlag: null, alt: null };
    felder = kiFelder(); text = felder.text ? felder.text.value.trim() : "";
    ki.aufgabe = aufgabe || (text.length > 200 ? "verbessern" : "ausformulieren");
    var mitQuellen = wikiQuellen(text).length > 0;   // „Sehenswürdigkeiten zusammenfassen“ nur, wenn Auszüge aus der Wikipedia im Text stehen (Karte #195)
    var d = $("#hilfe");
    d.innerHTML = '<div class="blatt-kopf"><h2 id="hilfe-titel">KI-Hilfe für ' + (wer === "e" ? "dieses Ereignis" : "diesen Tag") + '</h2><button type="button" class="ds-knopf ds-klein" data-a="ki-zu">Fertig</button></div>' +
      '<div class="blatt-inhalt"><p class="hinweis">' + (kiDirektMoeglich() ? KI.TEXTE.ohneSchluessel.replace("die App", "Imagicruise") + " " : "Imagicruise schickt selbst nichts an eine KI. ") +
      "Du gibst die Frage an deine KI-App weiter (zum Beispiel Claude, ChatGPT oder Gemini) und fügst die Antwort hier ein. " +
      "In der Frage stehen nur die Angaben und Texte " + (wer === "e" ? "dieses Ereignisses" : "dieses Tages") + ", keine Fotos.</p>" +
      '<div class="feld"><span class="feldname">1. Was soll die KI tun?</span><div class="arten" id="ki-aufgaben">' + K.AUFGABEN.filter(function (a) { return a[0] !== "sehens" || mitQuellen; }).map(function (a) {
        return '<button type="button" data-a="ki-aufgabe" data-v="' + a[0] + '" class="' + (a[0] === ki.aufgabe ? "an" : "") + '" aria-pressed="' + (a[0] === ki.aufgabe) + '">' + esc(a[1]) + "</button>";
      }).join("") + "</div></div>" +
      zeile("Dein Wunsch dazu (wenn du magst)", "", "", "z. B. mit etwas Humor, für die Großeltern", { id: "ki-wunsch" }) +
      '<div class="feld"><span class="feldname">2. ' + esc(KI.TEXTE.schrittFrage) + '</span><div class="knoepfe">' +
      (kiDirektMoeglich() ? '<button type="button" class="ds-knopf" data-a="ki-senden" id="ki-senden" hidden>' + esc(KI.TEXTE.direktFragen) + '</button>' : "") +
      '<button type="button" class="ds-knopf" data-a="ki-kopieren">Frage kopieren</button>' +
      (KI.kannTeilen() || APP ? '<button type="button" class="ds-knopf ds-zweit" data-a="ki-teilen">An KI-App teilen</button>' : "") + "</div>" +
      '<details class="ki-frage"><summary>' + esc(KI.TEXTE.frageAnsehen) + '</summary><pre id="ki-fragetext"></pre></details>' +
      (kiDirektMoeglich() ? '<details class="ki-schluessel" id="ki-schluessel-feld"><summary>' + esc(KI.TEXTE.direktEinrichten) + '</summary>' +
        '<p class="klein-text">' + esc(KI.TEXTE.direktErklaerung) + " " + esc(KI.TEXTE.direktSchluesselHinweis.replace(" Er bleibt nur auf diesem Gerät.", "")) + ' Eine Frage kostet meist unter einem Cent. ' +
        'Er bleibt nur auf diesem PC (verschlüsselt mit deinem Windows-Konto) und steht nie in einer Reise oder einem Reisebericht.</p>' +
        '<p class="klein-text" id="ki-schluessel-stand"></p>' +
        '<label class="feld"><span>' + esc(KI.TEXTE.direktSchluessel) + '</span><input type="password" id="ki-schluessel" placeholder="sk-ant-…" autocomplete="off" spellcheck="false"></label>' +
        '<div class="knoepfe"><button type="button" class="ds-knopf ds-klein" data-a="ki-schluessel">Speichern</button>' +
        '<button type="button" class="ds-knopf ds-klein ds-zweit" data-a="ki-schluessel-weg" id="ki-schluessel-weg" hidden>Entfernen</button></div></details>' : "") +
      "</div>" +
      // Karte #158: Schritt 3 erst, wenn die Frage weitergegeben ist (KI.schritte, Baustein ki 1.3.0)
      '<div class="feld" id="ki-schritt3" hidden><label class="feldname" for="ki-antwort">3. ' + esc(KI.TEXTE.schrittAntwort) + '</label><textarea id="ki-antwort" class="gross" placeholder="' + esc(KI.TEXTE.feldHinweis) + '"></textarea>' +
      (amPc ? "" : '<p class="klein-text leise">Oder in der KI-App die Antwort lange antippen, „Teilen“ und Imagicruise wählen – dann kommt sie von selbst hierher.</p>') +
      '<div class="knoepfe">' + (kannAntwortHolen() ? '<button type="button" class="ds-knopf ds-zweit" data-a="ki-einfuegen">' + esc(KI.TEXTE.antwortEinfuegen) + "</button>" : "") +
      '<button type="button" class="ds-knopf" data-a="ki-lesen">Vorschlag ansehen</button></div></div>' +
      '<div id="ki-vorschlag" hidden></div></div>';
    ki.weitergegeben = false;
    $("#ki-antwort").oninput = kiSchritte;
    kiSchritte();
    $("#ki-fragetext").textContent = kiFrage();
    $("#ki-wunsch").oninput = function () { $("#ki-fragetext").textContent = kiFrage(); };
    if (kiDirektMoeglich()) speicher.kiSchluessel().then(kiSchluesselZeigen, function () { /* ohne Server: bleibt aus */ });
    d.showModal();
    if (kiWartend) { var t = kiWartend; kiWartend = ""; kiEinsetzen(t); }
  }
  // Antwort per Teilen zurück (Baustein ki 1.1.0): Beim Kopieren oder Teilen der Frage merkt sich Imagicruise (eine Stunde,
  // auch über einen Neustart), zu welchem Ereignis oder Tag sie gehört. Teilt der Nutzer die Antwort in der KI-App an
  // Imagicruise, öffnet sich dort die KI-Hilfe mit dem Vorschlag. Übernommen wird weiter nur auf Knopfdruck.
  var KI_AUFTRAG = { schluessel: "imagicruise.ki" };
  var kiWartend = "";   // geteilte Antwort ohne Ziel: kommt in die nächste KI-Hilfe, die geöffnet wird
  function kiZiel() { return { reise: z.reise.id, tag: tag().datum, wer: ki.wer, ereignis: ki.wer === "e" ? z.ereignis.id : "" }; }
  function kiGleich(a, b) { return a.reise === b.reise && a.tag === b.tag && a.wer === b.wer && a.ereignis === b.ereignis; }
  function kiOffen() { return $("#hilfe").open && !!$("#ki-antwort") && !!ki && !!z.reise && (ki.wer !== "e" || !!z.ereignis); }
  function kiSchritte() {
    var feld = $("#ki-antwort"), s3 = $("#ki-schritt3");
    if (!feld || !s3) return;
    var offen = false;
    try { offen = !!KI.offenerAuftrag(KI_AUFTRAG); } catch (e) { offen = false; }
    s3.hidden = !KI.schritte({ weitergegeben: ki && ki.weitergegeben, offen: offen, antwort: feld.value }).antwort;
  }
  function kiEinsetzen(text) {
    $("#ki-antwort").value = text; kiSchritte();
    kiAktionen["ki-lesen"]();
    melden("Antwort der KI angekommen. Sieh dir den Vorschlag an.", "gut", 5000);
  }
  function kiAufheben(text, warum) {
    kiWartend = text;
    melden(warum + " Öffne beim Ereignis oder Tag die KI-Hilfe, dann wird er dort eingesetzt.", "", 9000);
  }
  function fensterZu(d) {
    if (!d.open) return Promise.resolve();
    return new Promise(function (ok) { d.addEventListener("close", function () { setTimeout(ok, 0); }, { once: true }); d.close(); });
  }
  // eingang = { title, text, url } aus dem Teilen-Ziel (Web-App) oder von der Android-App
  function kiGeteilt(eingang) {
    var r = KI.geteiltLesen(eingang), ziel = KI.offenerAuftrag(KI_AUFTRAG);
    if (r.art === "leer") { melden(r.meldung, "fehler", 7000); return Promise.resolve(); }
    if (r.art === "link") {
      melden(ziel || KI.istChatLink(r.link) ? r.meldung : "Mit diesem Link kann Imagicruise nichts anfangen.", "fehler", 9000);
      return Promise.resolve();
    }
    if (ziel && ziel.foto && stoppFotoGeteilt(ziel, r.text)) return Promise.resolve();
    if (kiOffen() && !(ziel && ziel.foto) && (!ziel || kiGleich(ziel, kiZiel()))) { kiEinsetzen(r.text); return Promise.resolve(); }
    if (!ziel || !ziel.reise) { kiAufheben(r.text, "Text angekommen, aber es ist keine Frage an die KI offen."); return Promise.resolve(); }
    // nichts unterbrechen, was gerade bearbeitet wird (Statusbild, Video, Foto, Rückfrage, Rundgang …)
    var andere = Array.prototype.some.call(document.querySelectorAll("dialog[open]"), function (d) { return d.matches(":modal") && d.id !== "blatt" && d.id !== "hilfe"; });
    if (andere || Design.arbeitLaeuft()) { kiAufheben(r.text, "Antwort der KI angekommen."); return Promise.resolve(); }
    var passt = z.ereignis && z.reise && z.reise.id === ziel.reise && ziel.wer === "e" && z.ereignis.id === ziel.ereignis;
    return fensterZu($("#hilfe")).then(function () { return passt ? null : fensterZu($("#blatt")); }).then(function () {
      if (passt) return true;
      return speicher.liste().then(function (reisen) {
        if (!reisen.some(function (x) { return x.id === ziel.reise; })) return false;
        if (!z.reise || z.reise.id !== ziel.reise) history.pushState(null, "", "#/reise/" + ziel.reise + "/tage");
        return weg().then(function () {
          if (!z.reise || z.reise.id !== ziel.reise) return false;
          var nr = -1;
          z.reise.tage.forEach(function (t, i) {
            if (ziel.wer === "e" ? t.ereignisse.some(function (e) { return e.id === ziel.ereignis; }) : t.datum === ziel.tag) nr = i;
          });
          if (nr < 0) return false;
          history.replaceState(null, "", adresse("tage", nr));
          return weg().then(function () {
            if (ziel.wer === "e") ereignisOeffnen(tag().ereignisse.filter(function (e) { return e.id === ziel.ereignis; })[0]);
            return true;
          });
        });
      });
    }).then(function (da) {
      if (!da) { KI.auftragErledigt(KI_AUFTRAG); kiAufheben(r.text, "Antwort der KI angekommen, aber das Ereignis oder den Tag dazu gibt es nicht mehr."); return; }
      if (ziel.foto) return Promise.resolve(sehensOeffnen()).then(function () {   // Frage zu einem Foto, die App war zwischendurch zu
        if (!stoppFotoGeteilt(ziel, r.text)) { KI.auftragErledigt(KI_AUFTRAG); kiAufheben(r.text, "Antwort der KI zu einem Foto angekommen, aber das Foto ließ sich nicht öffnen."); }
      });
      kiWartend = r.text;
      kiOeffnen(ziel.wer);
    }).catch(function (e) { kiWartend = r.text; fehlerMelden(e); });
  }
  // Sagt nach dem Übernehmen, in welchem Feld der Text jetzt steht, und führt hin (Karte #200)
  function kiDa(was) {
    var wo = ki.wer === "e" ? (was === "titel" ? "Titel" : "Was habt ihr erlebt?") : (was === "titel" ? "Überschrift des Tages" : "Was war heute?");
    return '<div class="ki-da" id="ki-da-' + was + '" role="status" hidden><span>✓ Steht jetzt ' + (ki.wer === "e" ? "im Ereignis" : "beim Tag") + " bei „" + wo + '“.</span><button type="button" class="ds-knopf ds-klein ds-zweit" data-a="ki-dort" data-was="' + was + '">Dort ansehen</button>' +
      '<button type="button" class="ds-knopf ds-klein ds-zweit" data-a="tag-ansehen"' + (ki.wer === "e" ? ' data-wer="e">Ereignis' : ">Tag") + " ansehen</button></div>";
  }
  function kiVorschlag() {
    var v = ki.vorschlag, feld = $("#ki-vorschlag");
    feld.hidden = false;
    feld.innerHTML = '<div class="kasten ki-kasten"><h3>Vorschlag der KI</h3>' +
      (v.titel ? '<div class="feld"><span class="feldname">' + (ki.wer === "e" ? "Titel" : "Überschrift des Tages") + '</span><p class="ki-text" id="ki-v-titel"></p><div class="knoepfe"><button type="button" class="ds-knopf ds-klein" data-a="ki-nehmen" data-was="titel">' + (ki.wer === "e" ? "Als Titel des Ereignisses" : "Als Überschrift des Tages") + "</button></div>" + kiDa("titel") + '</div>' : "") +
      (v.text ? '<div class="feld"><span class="feldname">Text</span><p class="ki-text" id="ki-v-text"></p><div class="knoepfe"><button type="button" class="ds-knopf ds-klein" data-a="ki-nehmen" data-was="text">' + (ki.wer === "e" ? "Text des Ereignisses ersetzen" : "Text des Tages ersetzen") + "</button></div>" + kiDa("text") + '</div>' : "") +
      (v.pruefen.length ? '<div class="hinweis warn"><b>Bitte prüfen:</b><ul id="ki-v-pruefen"></ul></div>' : "") +
      '<p class="klein-text leise">Eine KI kann sich irren. Lies den Vorschlag durch, bevor du ihn übernimmst.</p>' +
      '<div class="knoepfe"><button type="button" class="ds-knopf ds-klein ds-zweit" data-a="ki-zurueck" id="ki-zurueck" hidden>Rückgängig</button></div></div>';
    if (v.titel) $("#ki-v-titel").textContent = v.titel;
    if (v.text) $("#ki-v-text").textContent = v.text;
    v.pruefen.forEach(function (x) { var li = document.createElement("li"); li.textContent = x; $("#ki-v-pruefen").appendChild(li); });
    feld.scrollIntoView({ block: "start" });
  }
  function kiSetzen(was, wert) {
    var f = kiFelder()[was];
    if (!f) return;
    f.value = wert;
    f.dispatchEvent(new Event("input", { bubbles: true }));
    if (ki.wer === "tag" && was === "titel") zeichneLeiste();
  }
  // ---- KI direkt mit eigenem Claude-Schlüssel (nur PC-Studio, Karte #136 Etappe 3; Bausteine pc-ki und ki 1.2.0) ----
  // Der Schlüssel liegt beim Server (DPAPI), der Browser bekommt ihn nie. Gesendet wird nur die Frage, wie sie unter
  // „Frage ansehen“ steht, ohne Websuche und ohne Fotos; einmalige Rückfrage vor dem ersten Senden.
  function kiDirektMoeglich() { return amPc && !!speicher.kiSchluessel; }
  function kiSchluesselZeigen(st) {
    var da = !!(st && st.vorhanden), knopf = $("#ki-senden");
    if (!$("#ki-schluessel-stand")) return;
    if (knopf) knopf.hidden = !da;
    $("#ki-schluessel-weg").hidden = !da;
    $("#ki-schluessel-stand").textContent = da ? "Gespeichert ist ein Schlüssel, der auf „…" + st.ende + "“ endet." : "Noch kein Schlüssel gespeichert.";
  }
  function kiDirektErlaubt() {
    var ja = false;
    try { ja = localStorage.getItem("imagicruise-ki-direkt") === "ja"; } catch (e) { ja = false; }
    if (ja) return Promise.resolve(true);
    return fragen("Die Frage (siehe „" + KI.TEXTE.frageAnsehen + "“) geht mit deinem Schlüssel an Claude von Anthropic (api.anthropic.com). " +
      "Fotos werden nicht übertragen. Diese Frage kommt nur einmal.", { ja: "Senden" }).then(function (ok) {
      if (ok) try { localStorage.setItem("imagicruise-ki-direkt", "ja"); } catch (e) { /* dann eben jedes Mal fragen */ }
      return ok;
    });
  }
  function cent(usd) { var c = (usd || 0) * 100; return c < 0.1 ? "unter 0,1 Cent" : "etwa " + (c < 10 ? c.toFixed(1) : Math.round(c)).toString().replace(".", ",") + " Cent"; }
  var kiAktionenDirekt = {
    "ki-senden": function (el) {
      var text = kiFrage();
      kiDirektErlaubt().then(function (ok) {
        if (!ok) return;
        el.disabled = true;
        arbeit("Claude schreibt …");
        return KI.direktSenden(text, { kopf: speicher.kopf }).then(function (r) {
          arbeitEnde(); el.disabled = false;
          if (!r.ok) { melden(r.fehler || "Claude hat nicht geantwortet.", "fehler", 9000); return; }
          if (!$("#hilfe").open || !$("#ki-antwort")) return;   // Fenster inzwischen zu
          $("#ki-antwort").value = r.text; kiSchritte();
          kiAktionen["ki-lesen"]();
          melden("Antwort von Claude ist da (Kosten " + cent(r.ergebnis && r.ergebnis.kosten_usd) + ").", "gut", 7000);
        });
      });
    },
    "ki-schluessel": function () {
      var feld = $("#ki-schluessel"), wert = feld.value.trim();
      if (!wert) { melden("Bitte zuerst den Schlüssel einfügen."); return; }
      speicher.kiSchluesselSetzen(wert).then(function (st) { feld.value = ""; kiSchluesselZeigen(st); melden("Schlüssel gespeichert. Jetzt geht „" + KI.TEXTE.direktFragen + "“.", "gut"); }, fehlerMelden);
    },
    "ki-schluessel-weg": function () {
      fragen("Den gespeicherten Claude-Schlüssel von diesem PC entfernen?", { ja: "Entfernen" }).then(function (ok) {
        if (ok) speicher.kiSchluesselSetzen("").then(function (st) { kiSchluesselZeigen(st); melden("Schlüssel entfernt."); }, fehlerMelden);
      });
    }
  };
  var kiAktionen = {
    "ki-hilfe": function (el) { kiOeffnen(el.dataset.wer); },
    "ki-zu": function () { $("#hilfe").close(); },
    "ki-aufgabe": function (el) {
      ki.aufgabe = el.dataset.v;
      Array.prototype.forEach.call($("#ki-aufgaben").children, function (b) { b.classList.toggle("an", b === el); b.setAttribute("aria-pressed", b === el); });
      $("#ki-fragetext").textContent = kiFrage();
    },
    "ki-kopieren": function () {
      var text = kiFrage();
      KI.auftragMerken(kiZiel(), KI_AUFTRAG);
      ki.weitergegeben = true; kiSchritte();
      KI.kopieren(text).then(function (ok) {
        if (ok) { melden(KI.TEXTE.kopiert, "gut", 7000); return; }
        $(".ki-frage").open = true;
        var bereich = document.createRange(); bereich.selectNodeContents($("#ki-fragetext"));
        var auswahl = getSelection(); auswahl.removeAllRanges(); auswahl.addRange(bereich);
        melden(KI.TEXTE.vonHandKopieren);
      });
    },
    "ki-teilen": function () {
      KI.auftragMerken(kiZiel(), KI_AUFTRAG);
      ki.weitergegeben = true; kiSchritte();
      KI.teilen(kiFrage(), APP ? { nativ: function (t) { APP.textTeilen(t); } } : {}).then(function (r) { if (r === "fehler") melden("Teilen hat nicht geklappt. Nimm „Frage kopieren“.", "fehler"); });
    },
    "ki-einfuegen": function () {
      antwortHolen().then(function (t) { if (!$("#ki-antwort")) return; $("#ki-antwort").value = t; kiSchritte(); kiAktionen["ki-lesen"](); },
        function (e) { melden(e && e.message || KI.KEIN_ZUGRIFF); });
    },
    "ki-lesen": function () {
      var roh = $("#ki-antwort").value;
      if (!roh.trim()) { melden("Bitte zuerst die Antwort der KI einfügen."); return; }
      var v = K.lesen(roh);
      // Antwort ohne die verlangte Form: als reinen Text anbieten
      if (!v) v = { titel: "", text: KI.alsText(roh, 6000), pruefen: ["Die Antwort hatte nicht die verlangte Form. Sie steht hier unverändert als Text."] };
      KI.auftragErledigt(KI_AUFTRAG);
      ki.vorschlag = v; kiVorschlag();
    },
    "ki-nehmen": function (el) {
      var was = el.dataset.was, f = kiFelder()[was];
      if (!f) return;
      ki.alt = ki.alt || {};
      if (!(was in ki.alt)) ki.alt[was] = f.value;
      var wert = ki.vorschlag[was];
      if (was === "text") {   // Auszüge aus der Wikipedia: Die Quelle bleibt, auch wenn die KI sie weggelassen hat (CC BY-SA, Karte #195)
        var fehlt = wikiQuellen(ki.alt.text).filter(function (t) { return wikiQuellen(wert).indexOf(t) < 0 && String(wert).indexOf("„" + t + "“") < 0; });
        if (fehlt.length) wert = String(wert).replace(/\s+$/, "") + "\n\n(Quellen: Wikipedia, " + fehlt.map(function (t) { return "„" + t + "“"; }).join(", ") + "; Texte unter CC BY-SA)";
      }
      kiSetzen(was, wert);
      $("#ki-zurueck").hidden = false;
      $("#ki-da-" + was).hidden = false;
    },
    "ki-dort": function (el) {
      var feld = kiFelder()[el.dataset.was];
      fensterZu($("#hilfe")).then(function () { stelleZeigen(feld); });
    },
    "ki-zurueck": function () {
      Object.keys(ki.alt || {}).forEach(function (was) { kiSetzen(was, ki.alt[was]); });
      ki.alt = null; $("#ki-zurueck").hidden = true;
      ["titel", "text"].forEach(function (was) { var d = $("#ki-da-" + was); if (d) d.hidden = true; });
      melden("Wieder wie vorher.");
    }
  };

  // ---------- Geteilte Fotos (Handy: „Teilen“ aus der Galerie an Imagicruise) ----------
  // Der Service Worker legt die Dateien ab (app/sw.js). Hier werden sie abgeholt: Ein Reisepaket wird gleich eingelesen,
  // Fotos warten, bis eine Reise gewählt ist, und werden dann nach Aufnahmedatum auf die Tage verteilt.
  function geteiltHolen() {
    if (!/[?&]geteilt=1/.test(location.search) || !window.caches) return Promise.resolve();
    history.replaceState(null, "", location.pathname + location.hash);
    var eingang = null;
    return caches.open("imagicruise-geteilt").then(function (ablage) {
      return ablage.keys().then(function (schluessel) {
        return Promise.all(schluessel.map(function (k) {
          return ablage.match(k).then(function (r) {
            if (/\/geteilt\/text$/.test(k.url)) return r.json().then(function (e) { eingang = e; return null; });   // geteilter Text (Antwort einer KI-App)
            var name = "datei";
            try { name = decodeURIComponent(r.headers.get("X-Name") || "datei"); } catch (e) { /* Name bleibt */ }
            var typ = r.headers.get("Content-Type") || "";
            return r.blob().then(function (b) { return new File([b], name, { type: typ }); });
          });
        }));
      });
    }).then(function (dateien) {
      caches.delete("imagicruise-geteilt");
      dateien = dateien.filter(Boolean);
      if (!dateien.length && eingang) return eingang;   // nur Text: nach dem Start an kiGeteilt
      var pakete = dateien.filter(function (d) { return /zip/i.test(d.type) || /\.zip$/i.test(d.name); });
      var fotos = dateien.filter(function (d) { return pakete.indexOf(d) < 0 && (/^image\//i.test(d.type) || /\.(jpe?g|png|webp|hei[cf])$/i.test(d.name)); });
      if (fotos.length) z.geteilt = fotos;
      if (pakete.length) paketEinlesen(pakete[0]);
      else if (!fotos.length) melden("Mit den geteilten Dateien kann Imagicruise nichts anfangen. Es nimmt Fotos (JPG, PNG, WebP) und Reise-Dateien aus Imagicruise (ZIP).", "fehler");
    }).catch(function () { /* nichts angekommen */ });
  }
  function geteiltHinweis() {
    if (!z.geteilt) return "";
    var n = z.geteilt.length;
    return '<div class="kasten geteilt"><h2>' + n + (n === 1 ? " Foto erhalten" : " Fotos erhalten") + "</h2><p>Tippe die Reise an, in die " + (n === 1 ? "es soll" : "sie sollen") +
      ', oder lege eine neue Reise an.</p><div class="knoepfe"><button type="button" class="ds-knopf ds-klein ds-zweit" data-a="geteilt-weg">Verwerfen</button></div></div>';
  }
  function geteiltAnbieten() {
    if (!z.geteilt || !z.reise) return;
    var fotos = z.geteilt, n = fotos.length, reise = z.reise;
    fragen((n === 1 ? "Das geteilte Foto" : "Die " + n + " geteilten Fotos") + " in die Reise „" + (reise.titel || "ohne Titel") + "“ übernehmen?\n\n" +
      "Imagicruise ordnet sie nach dem Aufnahmedatum den Tagen zu und bündelt sie zu Ereignissen.", { ja: "Übernehmen" }).then(function (ok) {
      if (!ok || z.reise !== reise) return;
      z.geteilt = null;
      fotosEinlesen(fotos, "reise");
    });
  }

  // ---------- Rundgang (wie in Imagiclique): erklärt jede Ansicht beim ersten Besuch Schritt für Schritt ----------
  // Jeder Schritt: [Element (CSS-Auswahl) oder null, Titel, Text]. Schritte, deren Element gerade nicht zu sehen ist,
  // werden ausgelassen. Gemerkt wird im Browser (localStorage „imagicruise-rundgang“), welche Ansichten erklärt sind.
  // „Rundgang starten“ im Menü ⋮ startet den Rundgang wieder. Das Fenster #rundgang ist ein <dialog>, damit es auch über dem
  // Ereignis-Blatt liegt und bedienbar bleibt.
  var mitDiktat = T.kannDiktieren();
  var RUNDGANG = {
    liste: [
      [null, "Willkommen bei Imagicruise", "Hier wird aus deinen Fotos und Notizen ein Reisebericht – Tag für Tag, mit Karte. Der Rundgang zeigt dir in wenigen Schritten, wie es geht."],
      ['.seitenkopf [data-a="neu"]', "Neue Reise", "Titel und Zeitraum genügen. Für jeden Tag der Reise entsteht eine eigene Seite."],
      [".reisen", "Deine Reisen", "Antippen öffnet eine Reise zum Weiterarbeiten."],
      ['[data-a="beispiel"]', "Beispielreise", "Zum Ausprobieren: eine erfundene Reise durchs Mittelmeer mit Tagen, Ereignissen und Fotos."],
      ['.seitenkopf [data-a="paket-einlesen"]', "Reise-Datei öffnen", "Holt eine Reise von deinem anderen Gerät oder aus einer Sicherung. Die Datei speicherst du in der Reise unter „Fertigstellen“."],
      [".kopf .im-knopf", "Menü", "Hier startest du diesen Rundgang jederzeit wieder. Dazu Hilfe und Design (hell oder dunkel)."],
      ['.pr-punkt[data-id="einstellungen"]', "Einstellungen", "Hier startest du diesen Rundgang jederzeit wieder. Dazu Design (hell oder dunkel), Größe der Knöpfe und „Über“. Strg+B macht die Leiste schmal, Strg+K springt in die Suche."]
    ],
    tage: [
      ['.pr-punkt[data-id="tage"]', "Die Bereiche der Reise", "Links in der Leiste: „Tage“ mit allen Tagen der Reise, „Reise“ mit Titel, Zeitraum und allen Fotos, „Karte“ mit der Route und „Fertigstellen“ für Reisebericht und Sicherung."],
      [".reiter", "Die Bereiche der Reise", "„Tage“: was ihr erlebt habt. „Reise“: Titel, Zeitraum und alle Fotos auf einmal. „Karte“: die Route. „Fertigstellen“: Reisebericht und Sicherung."],
      [".tagesleiste", "Die Tage", "Jeder Tag der Reise hat eine eigene Seite. Tippe einen Tag an, um ihn zu bearbeiten."],
      ['[data-a="fotos-tag"]', "Fotos zum Tag", "Der schnellste Weg: Wähle die Fotos des Tages. Imagicruise bündelt sie nach der Aufnahmezeit zu Ereignissen" + (APP || amPc ? " und übernimmt den Aufnahmeort für die Karte." : ".")],
      ['[data-a="ereignis-neu"]', "Ereignis anlegen", "Oder lege von Hand an, was ihr erlebt habt: eine Sehenswürdigkeit, einen Ausflug, ein Abendessen."],
      [".ereignisse", "Ereignisse des Tages", "Hier stehen die Ereignisse nach Uhrzeit. Antippen öffnet ein Ereignis zum Ändern."],
      ["#tag-angaben > summary", "Angaben zum Tag", "Überschrift, Ort, ein paar Sätze zum Tag und die Ausgaben. Mit einer Position erscheint der Tag auf der Karte." + (mitDiktat ? " Lieber sprechen als tippen? „Diktieren“ schreibt mit." : "")]
    ],
    ereignis: [
      ['#blatt [data-a="fotos-ereignis"]', "Fotos hinzufügen", "Hole Fotos zu diesem Ereignis. Unter jedem Foto: Bildtext, Reihenfolge, der Stift für die Bildbearbeitung und der Stern für das Titelbild der Reise."],
      ['#blatt [data-a="video-ereignis"]', "Kurzes Video", "Ein Video von höchstens einer Minute. Du wählst den Ausschnitt, Imagicruise verkleinert es."],
      ["#e-arten", "Art des Ereignisses", "Wähle, was es war. Das Zeichen der Art steht später im Reisebericht."],
      ["#ort-e", "Ort und Position", "Hat ein Foto einen Aufnahmeort, übernimmt Imagicruise die Position von selbst – du siehst sie hier an der Zeile mit 📍. Sonst setzt du sie mit den Knöpfen darunter."],
      ["#blatt .textfeld", "Was habt ihr erlebt?", "Erzähle in ein paar Sätzen." + (mitDiktat ? " „Diktieren“ schreibt mit, was du sprichst." : "") + " Die „KI-Hilfe“ glättet den Text oder erklärt den Ort."],
      ["#blatt .blatt-fuss", "Fertig", "Gespeichert wird von selbst. „Fertig“ schließt das Ereignis, „Löschen“ entfernt es."]
    ],
    reise: [
      ['[data-f="reise.titel"]', "Angaben zur Reise", "Titel, Unterzeile, Zeitraum, Einleitung und Schlusswort stehen später auf der ersten und letzten Seite des Reiseberichts."],
      ['[data-a="fotos-reise"]', "Fotos der ganzen Reise", "Wähle alle Fotos der Reise auf einmal. Imagicruise verteilt sie nach dem Aufnahmedatum auf die Tage und bündelt sie zu Ereignissen."],
      [".bildwahl", "Titelbild", "Tippe das Foto an, das groß auf der ersten Seite stehen soll."]
    ],
    karte: [
      [null, "Die Karte der Route", "Auf der Karte erscheint jeder Tag und jedes Ereignis, das eine Position hat. Die Karte ist gezeichnet – es wird nichts aus dem Internet geladen."],
      [".karte", "Eure Route", "Die Zahlen sind die Tage der Reise, die Linie verbindet sie in der Reihenfolge."],
      [".seite .hinweis.warn", "Ohne Position", "Diese Orte fehlen noch auf der Karte. Antippen führt zum Tag – dort setzt du die Position."]
    ],
    status: [
      ["#st-buehne", "Dein Statusbild", "Tippe im Bild auf ein Foto, einen Sticker oder den Text. Die Leiste darunter zeigt, was damit geht: Zoomen, Tauschen, Ordnen, Vorn, Hinten, Weg."],
      ["#status .af-leiste", "Die Themen", "Vorlage, Stil, Fotos, Text, Sticker und Teilen. Ein Tipp öffnet die Einstellungen darüber, ein zweiter Tipp auf dasselbe Thema macht das Bild wieder groß."],
      ["#st-zurueck", "Rückgängig", "↶ nimmt den letzten Schritt zurück, ↷ holt ihn wieder – solange das Fenster offen ist."],
      ["#st-fertig", "Fertig", "✓ schließt die Gruppe ab, dann geht es mit der nächsten weiter. ➤ daneben führt gleich zum Senden."],
      ["#st-kopf .st-haupt:not(#st-fertig)", APP ? "WhatsApp-Status" : "Teilen", APP ? "Schickt das Bild direkt an deinen WhatsApp-Status. Speichern, Instagram und „In Imagiclique gestalten“ findest du unter „Teilen“."
        : "Gibt das Bild an WhatsApp, Instagram oder eine andere App. Speichern und „In Imagiclique gestalten“ findest du unter „Teilen“."]
    ],
    statustag: [
      ["#sg-fotos .fg-raster", "Fotos des Tages", "Alle Fotos des Tages sind schon ausgewählt, die Zahl zeigt die Reihenfolge. Antippen nimmt ein Foto heraus oder wieder dazu."],
      ["#sg-fuss .fg-fuss-bilden", "Gruppe bilden", "„Fotos bearbeiten ›“ macht aus den ausgewählten Fotos ein Statusbild. Danach wählst du die nächsten – jede Gruppe wird ein eigenes Bild."],
      ["#sg-ablauf", "Deine Gruppen", "Hier stehen alle Gruppen. Antippen öffnet ein Menü (Bearbeiten, Teilen, Auflösen), lange halten und ziehen ändert die Reihenfolge."],
      ["#sg-fuss .fg-fuss-senden", "Senden", "Schickt eine Gruppe oder alle fertigen auf einmal."]
    ],
    fertig: [
      [".pruefliste", "Prüfliste", "Zeigt, was noch fehlt. „ansehen“ führt direkt zur Stelle."],
      ['[data-f="reise.passwort"]', "Passwort", "Mit einem Passwort ist der Reisebericht verschlüsselt: Lesen kann ihn nur, wer das Passwort kennt. Leer gelassen kann ihn jeder lesen, der die Adresse kennt."],
      ['[data-a="vorschau"]', "Vorschau", "So sieht der Reisebericht aus – als Handy oder als großer Bildschirm."],
      ['[data-a="bericht-zip"]', "Reisebericht speichern", "Der Reisebericht ist eine kleine Webseite in einer ZIP-Datei zum Weitergeben oder Hochladen."],
      ["#nur-studio .hinweis", "Am PC", "Reisebericht erzeugen und Fotobuch gestalten gehen im Imagicruise Studio am PC. Hier siehst du schon die Vorschau."],
      ['[data-a="fotobuch"]', "Fotobuch", "Aus der Reise wird ein Fotobuch bei CEWE: Format, Einband und Papier wählen, Seiten ansehen, Fotos weglassen, dann zwei PDFs zum Hochladen bei cewe.de speichern."],
      ['[data-a="paket-speichern"]', "Reise als Datei", "Deine Sicherung – und der Weg, die Reise auf dein anderes Gerät zu bringen. Speichere sie zwischendurch immer wieder."]
    ]
  };
  var rg = { schritte: null, nr: 0 };
  function rgGesehen() {
    try { var g = JSON.parse(localStorage.getItem("imagicruise-rundgang") || "{}"); return g && typeof g === "object" ? g : {}; } catch (e) { return {}; }
  }
  function rgMerken(g) { try { localStorage.setItem("imagicruise-rundgang", JSON.stringify(g)); } catch (e) { /* dann kommt der Rundgang eben wieder */ } }
  function rgElement(q) {
    var el = q ? document.querySelector(q) : null;
    if (!el || el.closest("[hidden]")) return null;
    var r = el.getBoundingClientRect();
    return r.width > 8 && r.height > 8 ? el : null;
  }
  // Passt der Rundgang zu dem, was gerade zu sehen ist? (Nicht über einer Rückfrage und nicht während einer Arbeit.)
  function rgPasst(name) {
    var offen = Array.prototype.filter.call(document.querySelectorAll("dialog[open]"), function (d) { return d.id !== "rundgang"; });
    if (Design.arbeitLaeuft() || (neuigkeiten && neuigkeiten.offen)) return false;
    if (name === "ereignis") return offen.length === 1 && offen[0].id === "blatt";
    if (name === "status") return offen.length === 1 && offen[0].id === "status" && !!offen[0].querySelector("#st-buehne");
    if (name === "statustag") return offen.length === 1 && offen[0].id === "status" && !!offen[0].querySelector("#sg-auswahl");
    if (offen.length) return false;
    return name === "liste" ? !z.reise && !!ansicht.querySelector(".seitenkopf") : !!z.reise && z.bereich === name;
  }
  function rundgangStarten(name) {
    if (rg.schritte || !RUNDGANG[name] || !rgPasst(name)) return false;
    var schritte = RUNDGANG[name].filter(function (s) { return !s[0] || rgElement(s[0]); });
    var g = rgGesehen(); g[name] = true; rgMerken(g);
    if (!schritte.length) return false;
    rg.schritte = schritte; rg.nr = 0;
    $("#rundgang").showModal();
    rgSchritt();
    return true;
  }
  // Beim ersten Besuch einer Ansicht von selbst starten – kurz warten, bis die Ansicht steht
  function rundgangVielleicht(name) {
    var g = rgGesehen();
    if (g.aus || g[name]) return;
    setTimeout(function () {
      if (startLaeuft) { rundgangWartet = name; return; }   // erst nach dem Startbildschirm
      var h = rgGesehen(); if (!h.aus && !h[name]) rundgangStarten(name);
    }, 400);
  }
  function rgSchritt() {
    var d = $("#rundgang"), s = rg.schritte[rg.nr], el = rgElement(s[0]), licht = d.querySelector(".rg-licht"), blase = d.querySelector(".rg-blase");
    var letzter = rg.nr === rg.schritte.length - 1;
    if (el) el.scrollIntoView({ block: "center", inline: "nearest", behavior: "instant" });
    blase.innerHTML = '<h2 id="rg-titel">' + esc(s[1]) + "</h2><p>" + esc(s[2]) + '</p><div class="rg-zeile"><span class="rg-punkte" aria-hidden="true">' +
      rg.schritte.map(function (x, i) { return '<i class="' + (i === rg.nr ? "an" : "") + '"></i>'; }).join("") + "</span>" +
      '<button type="button" class="ds-knopf ds-klein ds-zweit" data-a="rg-ende">' + (letzter ? "Schließen" : "Überspringen") + "</button>" +
      (letzter ? "" : '<button type="button" class="ds-knopf ds-klein" data-a="rg-weiter">Weiter</button>') + "</div>";
    d.classList.toggle("ohne-ziel", !el);
    var vh = window.innerHeight, vw = window.innerWidth, bh = blase.offsetHeight, mitte = Math.max(8, (vh - bh) / 2);
    if (el) {
      var r = el.getBoundingClientRect(), m = 6, oben = Math.max(r.top - m, 4), unten = Math.min(r.bottom + m, vh - 4);
      var links = Math.max(r.left - m, 4), rechts = Math.min(r.right + m, vw - 4);
      licht.style.left = links + "px"; licht.style.top = oben + "px"; licht.style.width = (rechts - links) + "px"; licht.style.height = (unten - oben) + "px";
      blase.style.top = (vh - unten > bh + 20 ? unten + 12 : oben > bh + 20 ? oben - bh - 12 : mitte) + "px";
    } else blase.style.top = mitte + "px";
    var knopf = blase.querySelector('[data-a="rg-weiter"]') || blase.querySelector('[data-a="rg-ende"]');
    knopf.focus({ preventScroll: true });
  }
  // Ende über „Überspringen“/„Schließen“, die Esc-Taste oder die Zurück-Taste des Handys
  // „Überspringen“ (auch Esc und Zurück vor dem letzten Schritt) schaltet ihn ganz ab (Karte #153); „Rundgang starten“ im Menü bringt ihn zurück.
  $("#rundgang").addEventListener("close", function () {
    if (rg.schritte && rg.nr < rg.schritte.length - 1) { rgMerken(Object.assign(rgGesehen(), { aus: true })); melden("Rundgang beendet. Du findest ihn im Menü unter „Rundgang starten“."); }
    rg.schritte = null;
    if (z.geteilt && z.reise && !document.querySelector("dialog[open]")) geteiltAnbieten();
  });
  window.addEventListener("resize", function () { if (rg.schritte) rgSchritt(); });

  // ---------- Android-App: was die App meldet und was die Oberfläche von ihr braucht ----------
  // Die App (android/…/MainActivity.java) ruft diese Funktionen über ImagicruiseStudio.app…(…) auf.
  // Gewählte oder geteilte Dateien liegen unter /_wahl/<runde>/<nr> bereit – Fotos dort im Original, also mit Aufnahmeort.
  // Ein Foto aus der App holen. adressen: { original, bild, kopf }.
  // Schneller Weg: Die App liefert das Foto schon fertig (bild: verkleinert, JPEG, ohne Bilddaten) und dazu den Anfang
  // des Originals (kopf), aus dem Aufnahmezeit und -ort gelesen werden. Die Seite zeichnet dann nichts mehr neu.
  // Klappt das nicht (z. B. ein Format, das Android nicht öffnen kann), kommt das ganze Original – der langsame Weg.
  function appFoto(name, adressen) {
    function original() {
      return fetch(adressen.original).then(function (r) {
        if (!r.ok) throw new Error("„" + name + "“ ließ sich nicht lesen.");
        return r.blob();
      }).then(function (b) { return new File([b], name, { type: b.type }); });
    }
    // Videos in der Android-App (seit 20.11.2026, Baustein videoschnitt 1.3.0): nicht ganz herüberholen, sondern ein Stellvertreter,
    // der nur die Stücke holt, die Zuschneiden und Umrechnen brauchen (bei großen Videos sonst viele Sekunden; Wunsch Mario)
    if (adressen.stueck && window.ImagicosmosVideoSchnitt && window.ImagicosmosVideoSchnitt.fernOeffnen) return { name: name, holen: function () {
      return window.ImagicosmosVideoSchnitt.fernOeffnen(adressen.stueck, { name: name }).catch(original);
    } };
    if (!adressen.bild) return { name: name, holen: original };
    return { name: name, schnell: true, holen: function () {
      var angaben = fetch(adressen.kopf).then(function (r) { if (!r.ok) throw new Error("kopf"); return r.arrayBuffer(); })
        .then(function (b) { return window.ImagicosmosFotoDaten.lesen(b); });
      var fertig = fetch(adressen.bild).then(function (r) { if (!r.ok) throw new Error("bild"); return r.blob(); });
      return Promise.all([fertig, angaben]).then(function (r) {
        var f = new File([r[0]], name, { type: "image/jpeg" });
        f.fotoAngaben = r[1];
        f.fotoFertig = true;
        return f;
      }).catch(original);
    } };
  }
  function appDateien(runde, namen) {
    return namen.map(function (name, i) {
      var basis = "/_wahl/" + runde + "/" + i;
      // Reisepakete (ZIP) und Videos immer im Original; Fotos auf dem schnellen Weg
      return appFoto(name, /\.(zip|mp4|mov|m4v)$/i.test(name) ? { original: basis } : { original: basis, bild: basis + "/bild", kopf: basis + "/kopf" });
    });
  }
  // Hinweis, wenn die App den Aufnahmeort nicht lesen darf (dann kommen die Fotos wie im Browser ohne Ort an)
  function appOrtHinweis() {
    if (APP && !APP.ortAusFotosErlaubt()) melden("Imagicruise darf den Aufnahmeort der Fotos nicht lesen. Erlaube in den Einstellungen des Handys unter Apps → Imagicruise → Berechtigungen den Zugriff auf „Fotos und Videos“ (alle).", "", 12000);
  }
  var appRufe = {
    appAuswahl: function (runde, namen) {
      if (!z.reise || !z.fotoZiel || !namen.length) return;
      appOrtHinweis();
      fotosEinlesen(appDateien(runde, namen), z.fotoZiel);
    },
    // Auswahl wie in der Galerie (Baustein fotoauswahl): Die App liefert die Fotos des Handys unter /_galerie/…
    // erlaubt = false: kein Zugriff auf die Fotos – dann der Dateien-Wähler von Android.
    // Videos (seit fotoauswahl 1.2.0): beim Ereignis direkt dorthin; bei Tag und Reise werden sie mit Aufnahmezeit und -ort wie Fotos
    // in Ereignisse eingeteilt (fotosEinlesen). Danach kommt jedes Video einzeln mit dem Fenster zum Zuschneiden ins Ereignis.
    appGalerie: function (erlaubt) {
      var ziel = z.fotoZiel, nurVideo = !!z.videoWahl;
      z.videoWahl = false;
      if (!z.reise || !ziel) return;
      if (!erlaubt) { if (nurVideo) { var dv = $("#datei-video"); dv.value = ""; dv.click(); } else APP.fotosWaehlen(); return; }
      var t = ziel === "reise" ? null : tag();
      // Sterne aus Imagicoll (Auftrag 70): Die App gibt sie in der Liste mit (Eintrag.sterne). Erst die Liste holen, damit Sterne,
      // Filter „ab 4 ★ · Unbewertet“ und „Beste wählen“ nur erscheinen, wenn wirklich Fotos bewertet sind (ohne Imagicoll wie bisher).
      arbeit("Die Fotos des Handys werden gelesen …");
      fetch("/_galerie/liste").then(function (r) { if (!r.ok) throw new Error("Die Fotos des Handys konnten nicht gelesen werden."); return r.json(); }).then(function (liste) {
        arbeitEnde();
        return zeigen(liste);
      }, function (e) { arbeitEnde(); throw e; }).catch(fehlerMelden);
    function zeigen(galerie) {
      var darfOrt = !APP || !APP.ortAusFotosErlaubt || APP.ortAusFotosErlaubt();
      var schonDa = schonDaPruefer(), bewertet = galerie.some(function (e) { return e && e.sterne; });
      var vorwahl = ziel === "ereignis" && !nurVideo && z.ereignis && M.imZeitraum(z.ereignis, z.ereignis.zeit) ? zeitraumVorwahl(z.ereignis, t) : null;
      return window.ImagicosmosFotoAuswahl.oeffnen({
        quelle: Object.assign({
          liste: function () { return galerie; },
          vorschau: function (e) { return "/_galerie/vorschau/" + e.id; }
        }, bewertet ? { sterne: function (e) { return e.sterne || null; } } : {}),
        // „Beste wählen“ oben für die ganze Reise, dazu „★ Beste“ an jedem Tag nur für diesen Tag (fotoauswahl 1.7.0, „beide“; 1.12.2026)
        beste: bewertet && !nurVideo ? { proTag: 5, ab: 4, knopf: "beide" } : null,
        schonDa: schonDa, schonDaText: "geholt",
        // Lange drücken öffnet ein Foto groß; ist Imagicoll installiert, dort „★ In Imagicoll bewerten“ (Auftrag 70, fotoauswahl 1.5.0)
        bild: function (e) { return e.video ? "/_galerie/vorschau/" + e.id : "/_galerie/bild/" + e.id; },
        // „ⓘ Foto-Infos“ und 📍 im Raster (Karte #206); ohne das Recht für den Ort gibt es nichts zu markieren
        infos: { satz: fotoInfoSatz, ort: darfOrt, ohneOrt: darfOrt ? "" : "Ort nicht freigegeben", lesen: function (e) {
          return fetch((e.video ? "/_galerie/videoort/" : "/_galerie/kopf/") + e.id).then(function (r) {
            if (!r.ok) throw new Error(e.video ? "Dieses Video lässt sich gerade nicht lesen." : "Dieses Foto lässt sich gerade nicht lesen.");
            return e.video ? r.json() : r.arrayBuffer();
          });
        } },
        bewertenLassen: APP && APP.imagicollDa && APP.imagicollDa() ? { text: "★ In Imagicoll bewerten", aktion: imagicollBewerten } : null,
        titel: nurVideo ? "Video zum Ereignis" : ziel === "reise" ? "Fotos der Reise" : ziel === "tag" ? "Fotos zum Tag" : "Fotos zum Ereignis",
        knopf: nurVideo ? "Video holen" : "Fotos holen", filter: nurVideo ? "video" : "alle", hoechstens: nurVideo ? 1 : 0,
        von: t ? t.datum : z.reise.von, bis: t ? t.datum : z.reise.bis,
        // Ereignis mit Zeitraum: Fotos aus dieser Zeit sind schon angekreuzt (Karte #188, fotoauswahl 1.10.0)
        vorgewaehlt: vorwahl, vorgewaehltText: vorwahl ? "von " + z.ereignis.zeit + " bis " + z.ereignis.ende + " Uhr" : "",
        weitere: { text: "Aus Dateien wählen", aktion: function () {
          z.fotoZiel = ziel;
          if (nurVideo) { var dv = $("#datei-video"); dv.value = ""; dv.click(); } else APP.fotosWaehlen();
        } }
      }).then(function (gewaehlt) {
        if (!gewaehlt || !gewaehlt.length || !z.reise) return;
        var fotos = gewaehlt.filter(function (e) { return !e.video; }), videos = gewaehlt.filter(function (e) { return e.video; });
        appOrtHinweis();
        // Aufnahmeort der Videos liest die App (MediaMetadataRetriever); Aufnahmezeit steht schon in der Liste
        return Promise.all(videos.map(function (e) {
          return fetch("/_galerie/videoort/" + e.id).then(function (r) { return r.ok ? r.json() : {}; }).catch(function () { return {}; }).then(function (o) {
            return { video: true, eintrag: e, zeit: e.zeit || "", lat: typeof o.lat === "number" ? o.lat : null, lon: typeof o.lon === "number" ? o.lon : null };
          });
        })).then(function (vorgemerkt) {
          return fotosEinlesen(fotos.map(function (e) {
            return Object.assign(appFoto(e.name || "foto.jpg", { original: "/_galerie/original/" + e.id, bild: "/_galerie/bild/" + e.id, kopf: "/_galerie/kopf/" + e.id }), { her: M.herkunft(e.name, e.zeit), nochmal: schonDa(e) });
          }), ziel, vorgemerkt);
        }).then(function (auftraege) {
          return videosAbarbeiten(auftraege, function (v) { return appFoto(v.eintrag.name || "video.mp4", { original: "/_galerie/original/" + v.eintrag.id, stueck: "/_galerie/stueck/" + v.eintrag.id }).holen(); });
        });
      });
    }
    },
    appGeteilt: function (runde, namen) {
      var alle = appDateien(runde, namen);
      var pakete = alle.filter(function (d) { return /\.zip$/i.test(d.name); });
      var fotos = alle.filter(function (d) { return pakete.indexOf(d) < 0; });
      if (pakete.length) { pakete[0].holen().then(paketEinlesen).catch(fehlerMelden); return; }
      if (!fotos.length) return;
      appOrtHinweis();
      z.geteilt = fotos;
      if (z.reise && !document.querySelector("dialog[open]")) geteiltAnbieten(); else if (!z.reise) liste();
    },
    appText: function (eingang) { kiGeteilt(eingang); },       // geteilter Text (Antwort einer KI-App)
    // Antwort von Imagicoll nach „★ In Imagicoll bewerten“: { id, sterne, abgelehnt, geaendert } oder null (nicht bewertet)
    appBewertet: function (b, meldung) {
      var w = z.bewertenWartet;
      z.bewertenWartet = null;
      if (!w) return;
      if (meldung) w.nein(new Error(String(meldung)));
      else w.ja(b && typeof b === "object" ? { sterne: +b.sterne || 0, abgelehnt: !!b.abgelehnt } : null);
    },
    appDiktat: function (text) { T.androidErgebnis(text); },   // Ergebnis der Spracheingabe des Handys (Android-Hülle)
    appMeldung: function (text) { melden(String(text), "fehler"); },
    // Zurück-Taste des Handys: oberstes Fenster schließen, sonst aus der Reise zur Liste. false = die App darf in den Hintergrund.
    appZurueck: function () {
      var offen = Array.prototype.filter.call(document.querySelectorAll("dialog[open]"), function (d) { return d.matches(":modal"); });
      if (Design.arbeitLaeuft()) return true;                    // während einer Arbeit nichts tun
      if (window.ImagicosmosEinwilligung && window.ImagicosmosEinwilligung.fensterSchliessen()) return true;   // Personen auf Fotos: einen Schritt zurück (Karte #178)
      if (offen.length) {
        var oben = offen[offen.length - 1];
        if (oben.classList.contains("fa-fenster") && window.ImagicosmosFotoAuswahl.zurueck()) return true;   // große Ansicht zuerst schließen
        if (!(oben.zurueck && oben.zurueck())) oben.close();
        return true;
      }   // ein Fenster mit eigenem Schritt zurück (Status mit Gruppen)
      if (menue && !menue.menue.hidden) { menue.menueSchliessen(); return true; }
      if (menue && (!menue.ueber.hidden || !menue.hilfe.hidden)) { history.back(); return true; }
      if (neuigkeiten && neuigkeiten.offen) { neuigkeiten.schliessen(); return true; }   // der Baustein schließt die Seite beim Zurückgehen
      if (z.reise) { location.hash = "#/"; return true; }
      return false;
    }
  };
  // Imagicoll beim Foto öffnen (Auftrag 70); die Antwort kommt über appBewertet
  function imagicollBewerten(e) {
    if (z.bewertenWartet) z.bewertenWartet.ja(null);
    return new Promise(function (ja, nein) {
      z.bewertenWartet = { ja: ja, nein: nein };
      APP.imagicollBewerten(String(e.id));
    });
  }
  // Meldung nach „WhatsApp-Status“: Ohne WhatsApp öffnet die App das Teilen-Menü (Karte #153). Ob wirklich gesendet wurde, erfährt sie nie.
  function statusMeldung(kopie) {
    return (APP.whatsappDa && !APP.whatsappDa() ? "WhatsApp ist hier nicht installiert. Wähle im Teilen-Menü eine andere App." : "WhatsApp öffnet sich. Tippe dort noch auf „Senden“.") + " " + kopie;
  }
  // Datei über die App speichern oder teilen (eine Seite in der App kann nicht von selbst in „Downloads“ schreiben)
  // Inhalt einer Datei in Stücken (Base64) an die App schicken; danach dateiFertig oder weiterAblegen
  function appHochladen(blob) {
    var STUECK = 3 * 200000;   // durch 3 teilbar, damit die Base64-Stücke aneinanderpassen; nie die ganze Datei im Speicher (Karte #192)
    function weiter(i) {
      if (i >= blob.size) return;
      return blob.slice(i, i + STUECK).arrayBuffer().then(function (puffer) {
        var teil = new Uint8Array(puffer), text = "";
        for (var j = 0; j < teil.length; j += 30000) text += String.fromCharCode.apply(null, teil.subarray(j, j + 30000));
        if (!APP.dateiTeil(btoa(text))) throw new Error("Die Datei konnte nicht geschrieben werden (Speicher voll?).");
        return weiter(i + STUECK);
      });
    }
    return Promise.resolve().then(function () {
      if (!APP.dateiBeginnen()) throw new Error("Auf dem Gerät ist kein Platz für die Datei.");
      return weiter(0);
    });
  }
  function appDatei(blob, name, aktion) {
    arbeit(aktion === "speichern" ? "Die Datei wird gespeichert …" : "Die Datei wird zum Teilen vorbereitet …");
    return appHochladen(blob).then(function () {
      var ort = APP.dateiFertig(name, blob.type || "application/octet-stream", aktion);
      arbeitEnde();
      if (!ort) throw new Error("Die Datei konnte nicht gespeichert werden.");
      if (aktion === "teilen") melden("Zum Teilen bereit. Eine Kopie liegt in " + ort + ".", "gut", 7000);
      if (aktion === "status") melden(statusMeldung("Eine Kopie liegt in " + ort + "."), "", 9000);
      return ort;
    }, function (e) { arbeitEnde(); throw e; }).catch(function (e) { arbeitEnde(); throw e; });
  }

  // mehrere Dateien auf einmal (Auftrag 58): jede in Downloads/Imagicruise ablegen, dann zusammen an WhatsApp (Status) oder das Teilen-Menü
  function appDateienAlle(blobs, namen, aktion) {
    arbeit(aktion === "speichern" ? "Die Statusbilder werden gespeichert …" : "Die Statusbilder werden zum Teilen vorbereitet …");
    var ort = "";
    if (aktion !== "speichern" && !APP.sammelnNeu) { arbeitEnde(); return Promise.reject(new Error("Diese Fassung der App kann noch nicht mehrere Bilder auf einmal teilen.")); }
    if (aktion !== "speichern") APP.sammelnNeu();
    return blobs.reduce(function (p, b, i) {
      return p.then(function () { return appHochladen(b); }).then(function () {
        ort = APP.dateiFertig(namen[i], b.type || "image/jpeg", aktion === "speichern" ? "speichern" : "sammeln");
        if (!ort) throw new Error("Die Datei konnte nicht gespeichert werden.");
      });
    }, Promise.resolve()).then(function () {
      arbeitEnde();
      var ordner = ort.replace(/\/[^/]*$/, "");
      if (aktion === "speichern") { melden("Die " + blobs.length + " Statusbilder liegen in " + ordner + ".", "gut"); return ordner; }
      if (!APP.sammelnTeilen(aktion === "status")) throw new Error("Teilen hat nicht geklappt.");
      melden(aktion === "status" ? statusMeldung("Kopien liegen in " + ordner + ".") : "Zum Teilen bereit. Kopien liegen in " + ordner + ".", aktion === "status" ? "" : "gut", 9000);
      return ordner;
    }, function (e) { arbeitEnde(); throw e; });
  }

  // ---------- Aktionen ----------
  var aktionen = {
    "punkte-ziehen": function () { z.punkteZiehen = !z.punkteZiehen; zeichneReise(); var k = document.getElementById("punkte-ziehen"); if (k) k.focus(); },
    "punkt-zurueck": function () {
      var liste = rueckSchritte(), r = liste[liste.length - 1], t = r && z.reise.tage[r.tag];
      if (r) z.punktRueck.splice(z.punktRueck.lastIndexOf(r), 1);
      var ziel = t && (r.art === "ereignis" ? t.ereignisse.filter(function (e) { return e.id === r.ereignis; })[0] : t);
      if (!ziel) { zeichneReise(); return; }
      if (r.route !== undefined) { routeSetzen(ziel, r.route); zeichneReise(); melden("Route nach „" + (r.name || "ohne Namen") + "“ wie vorher."); return; }
      positionSetzen(ziel, r.lat, r.lon);
      zeichneReise();
      melden("Position von „" + (r.name || "ohne Namen") + "“ wie vorher.");
    },
    "route-zuruecksetzen": function (el) {
      var t = z.reise.tage[+el.dataset.tag], ziel = t && (el.dataset.e ? t.ereignisse.filter(function (e) { return e.id === el.dataset.e; })[0] : t);
      if (!ziel || !ziel.route) return;
      routeAendern(ziel, null, ziel.ort.name || ziel.titel);
      melden("Die Karte rechnet den Weg wieder selbst.", "gut");
    },
    "route-abspielen": function (el) {
      var svg = ansicht.querySelector(".karte .ik-karte");
      if (z.route && z.route.laeuft()) { z.route.pause(); el.textContent = "▶ Weiter"; return; }
      if (z.route) { z.route.weiter(); el.textContent = "⏸ Anhalten"; return; }
      z.route = Karte.abspielen(svg, { fertig: function () { z.route = null; el.textContent = "↻ Noch einmal"; } });
      if (z.route) el.textContent = "⏸ Anhalten";
    },
    "rg-weiter": function () { if (rg.schritte && rg.nr < rg.schritte.length - 1) { rg.nr++; rgSchritt(); } },
    "rg-ende": function () { $("#rundgang").close(); },
    "rundgang-zeigen": function () {
      rgMerken({});
      if (!rundgangStarten(z.reise ? z.bereich : "liste")) melden("Der Rundgang erscheint wieder, sobald du die Bereiche öffnest.");
    },
    "geteilt-weg": function () { z.geteilt = null; liste(); melden("Die geteilten Fotos wurden verworfen."); },
    "neu": neueReiseFragen,
    "beispiel": beispielLaden,
    "oeffnen": function (el) { location.hash = "#/reise/" + el.dataset.id; },
    "tag": function (el) {
      var nr = +el.dataset.nr;
      if (nr < 0 || nr >= z.reise.tage.length) return;
      z.tag = nr;
      history.replaceState(null, "", adresse());
      zeichneReise();
    },
    "ereignis-neu": function () {
      var e = M.neuesEreignis();
      tag().ereignisse.push(e);
      z.ereignis = e; stempel("e");
      ereignisOeffnen(e);
    },
    "ereignis": function (el) {
      var e = tag().ereignisse.filter(function (x) { return x.id === el.dataset.id; })[0];
      if (e) ereignisOeffnen(e);
    },
    "blatt-zu": blattSchliessen,
    "status-ereignis": function () {
      var e = z.ereignis, t = tag();
      statusOeffnen({ titel: e.titel, text: e.text, fusszeile: statusFusszeile(t, e.ort.name || t.ort.name), datum: t.datum, ort: M.ortVon(e, t), fotos: e.fotos, name: e.titel || "ereignis",
        gemerkt: e.status, merken: function (s) { statusMerken(e, s); } });
    },
    "status-tag": function () {
      // alle Fotos des Tages (erlebte Ereignisse nach Uhrzeit), jedes mit seinem Ereignis für die Texte der Gruppen (Auftrag 58)
      var t = tag(), fotos = [], ereignisse = {};
      M.erlebt(M.ereignisseSortiert(t)).forEach(function (e) {
        ereignisse[e.id] = { titel: e.titel, text: e.text, fusszeile: statusFusszeile(t, e.ort.name || t.ort.name), datum: t.datum, ort: M.ortVon(e, t) };
        e.fotos.forEach(function (f) { fotos.push(Object.assign({}, f, { ereignis: e.id })); });
      });
      statusTagOeffnen({ tag: { titel: t.titel, text: t.text, fusszeile: statusFusszeile(t, t.ort.name), datum: t.datum, ort: t.ort }, ereignisse: ereignisse, fotos: fotos,
        name: t.titel || ("tag-" + t.datum), gemerkt: t.status, merken: function (s) { statusMerken(t, s, true); } });
    },
    "tag-geplant": function () {
      var t = tag(), g = !M.tagGeplant(t), offen = t.ereignisse.filter(function (e) { return e.geplant === true; });
      t.geplant = g; stempel("tag");
      var weiter = !g && offen.length ? fragen("Auch " + (offen.length === 1 ? "das geplante Ereignis" : "die " + offen.length + " geplanten Ereignisse") + " dieses Tages abhaken?", { ja: "Alle abhaken", nein: "Nur den Tag" })
        : Promise.resolve(false);
      return weiter.then(function (alle) {
        if (alle) offen.forEach(function (e) { planSetzen(e, false); });
        zeichneReise();
        melden(g ? "Tag geplant: Überschrift, Ort und Text erscheinen noch nicht im Reisebericht." : alle ? "Tag und Ereignisse als erlebt abgehakt." : "Tag als erlebt abgehakt.", "gut");
      });
    },
    "ort-tippen": function (el) {
      if (el.dataset.wer) ortTippenStarten(z.tag, el.dataset.wer === "e" && z.ereignis ? z.ereignis.id : null);
      else ortTippenStarten(+el.dataset.tag, el.dataset.e || null);
    },
    "ort-tippen-aus": function () {
      var x = ortTippenZiel(), eigen = z.ortTippen && z.ortTippen.e;
      z.ortTippen = null;
      if (x && eigen) leeresEntfernen(x.ziel);
      zeichneReise();
    },
    "e-geplant": function () {
      var g = !z.ereignis.geplant;
      planSetzen(z.ereignis, g); planZeichnen();
      melden(g ? "Geplant: erscheint noch nicht im Reisebericht." : "Als erlebt abgehakt.", "gut");
    },
    "erlebt": function (el) {
      var e = tag().ereignisse.filter(function (x) { return x.id === el.dataset.id; })[0];
      if (!e) return;
      planSetzen(e, false); zeichneReise();
      melden("Als erlebt abgehakt.", "gut");
    },
    "e-art": function (el) {
      z.ereignis.art = el.dataset.art; stempel("e");
      Array.prototype.forEach.call($("#e-arten").children, function (b) { b.classList.toggle("an", b === el); b.setAttribute("aria-pressed", b === el); });
    },
    "e-sterne": function (el) { z.ereignis.bewertung = +el.dataset.n; stempel("e"); sterneZeichnen(); },
    "e-loeschen": function () {
      var e = z.ereignis;
      fragen("Dieses Ereignis" + (e.titel ? " („" + e.titel + "“)" : "") + " löschen?" + (e.fotos.length ? "\nSeine " + e.fotos.length + " Fotos verschwinden aus dem Reisebericht." : ""), { ja: "Löschen", gefahr: true }).then(function (ok) {
        if (!ok) return;
        z.reise.tage.forEach(function (t) { t.ereignisse = t.ereignisse.filter(function (x) { return x !== e; }); });
        z.reise.geloescht[e.id] = M.jetzt();
        z.reise.geaendert = M.jetzt();
        tageAufraeumen();
        speichernBald();
        blattSchliessen();
      });
    },
    // Tag leeren: alle Ereignisse und Angaben des Tages weg. Liegt er außerhalb des Zeitraums, verschwindet er damit ganz.
    "tag-leeren": function () {
      var t = tag(), aussen = tagAussen(t), n = t.ereignisse.length, fotos = 0;
      t.ereignisse.forEach(function (e) { fotos += e.fotos.length; });
      fragen((aussen ? "Diesen Tag löschen?" : "Diesen Tag leeren?") + "\n\n" + M.wochentag(t.datum) + ", " + M.datumText(t.datum) +
        (n ? "\n" + n + (n === 1 ? " Ereignis" : " Ereignisse") + (fotos ? " mit " + fotos + (fotos === 1 ? " Foto" : " Fotos") : "") + " verschwinden aus dem Reisebericht." : "") +
        (aussen ? "" : "\n\nDer Tag selbst bleibt, weil er im Zeitraum der Reise liegt. Den Zeitraum änderst du im Bereich „Reise“."),
        { ja: aussen ? "Tag löschen" : "Tag leeren", gefahr: true }).then(function (ok) {
        if (!ok) return;
        var jetzt = M.jetzt();
        t.ereignisse.forEach(function (e) { z.reise.geloescht[e.id] = jetzt; });
        t.ereignisse = []; t.titel = ""; t.text = ""; t.art = "normal"; t.ort = M.neuerTag(t.datum).ort;
        delete t.kosten; delete t.geplant; delete t.status; delete t.anreise; delete t.route; delete t.fotouhr;
        t.geaendert = jetzt; z.reise.geaendert = jetzt;
        tageAufraeumen();
        speichernBald();
        history.replaceState(null, "", adresse());
        zeichneReise(true);
        melden(aussen ? "Der Tag wurde gelöscht." : "Der Tag wurde geleert.", "gut");
      });
    },
    "fotos-ereignis": function () { fotosWaehlen("ereignis"); },
    // In der App: Auswahl wie in der Galerie mit dem Filter „Videos“ (appGalerie); sonst der Dateien-Wähler für Videos
    "video-ereignis": function () {
      if (APP && APP.galerieOeffnen) { z.fotoZiel = "ereignis"; z.videoWahl = true; APP.galerieOeffnen(); return; }
      if (katalogDa()) { z.fotoZiel = "ereignis"; katalogWaehlen("ereignis", true); return; }
      var f = $("#datei-video"); f.value = ""; f.click();
    },
    "fotos-tag": function () { fotosWaehlen("tag"); },
    "fotos-reise": function () { fotosWaehlen("reise"); },
    "foto-schieben": function (el) {
      var f = z.ereignis.fotos, i = +el.dataset.i, j = i + +el.dataset.um;
      if (j < 0 || j >= f.length) return;
      var x = f[i]; f[i] = f[j]; f[j] = x;
      stempel("e"); fotolisteZeichnen();
    },
    "foto-weg": function (el) { fotoEntfernen(+el.dataset.i); },
    "foto-gross": function (el) { fotoGross(+el.dataset.i); },
    "foto-wohin": function (el) { fotoWohin(+el.dataset.i); },
    "foto-nach": function (el) { fotoVerschieben(+el.dataset.i, +el.dataset.tag, el.dataset.id); },
    "fotogross-zu": function () { $("#fotogross").close(); },
    "personen-wahl": function (el) { personenWaehlen(el.dataset.w); },
    "gesichter-waehlen": function (el) { gesichterWaehlen(+el.dataset.i); },
    "einwilligung-geben": function (el) {
      var EW = window.ImagicosmosEinwilligung, i = +el.dataset.i, f = z.ereignis && z.ereignis.fotos[i], d = new Date(), zwei = function (n) { return ("0" + n).slice(-2); };
      if (!EW || !f) return;
      M.einwilligungSetzen(z.reise, f.datei, d.getFullYear() + "-" + zwei(d.getMonth() + 1) + "-" + zwei(d.getDate()));
      speichernBald(); fotolisteZeichnen(); fotoGross(i);
      melden("Gemerkt: Alle sind einverstanden." + (amPc ? "" : " Das geht mit, wenn du die Reise auf den PC holst."), "gut");
    },
    "einwilligung-zurueck": function (el) {
      var EW = window.ImagicosmosEinwilligung, i = +el.dataset.i, f = z.ereignis && z.ereignis.fotos[i];
      if (!EW || !f) return;
      M.einwilligungSetzen(z.reise, f.datei, null);
      speichernBald(); fotolisteZeichnen(); fotoGross(i);
      melden("Einwilligung zurückgenommen. Beim nächsten Erzeugen des Reiseberichts wird für dieses Foto wieder gefragt.");
    },
    "e-zusammen": zusammenWaehlen,
    "zusammen-ja": zusammenlegen,
    "e-teilen": teilenWaehlen,
    "teil-ab": function (el) { z.teilAb = +el.dataset.i; teilZeigen(); },
    "teilen-ja": ereignisTeilen,
    "umbau-zu": function () { $("#umbau").close(); },
    "e-schritt-zurueck": schrittZurueck,
    "foto-zurueck": function (el) { fotoZurueck(+el.dataset.k); },
    "foto-bearbeiten": function (el) { var e = z.ereignis, i = +el.dataset.i; if (e.fotos[i] && e.fotos[i].video) videoBearbeiten(e, i); else fotoBearbeiten(e, i); },
    "foto-titelbild": function (el) {
      var f = z.ereignis.fotos[+el.dataset.i];
      z.reise.titelbild = z.reise.titelbild === f.datei ? "" : f.datei;
      stempel("stamm"); fotolisteZeichnen();
      melden(z.reise.titelbild ? "Dieses Foto ist jetzt das Titelbild der Reise." : "Titelbild entfernt.");
    },
    "titelbild": function (el) {
      z.reise.titelbild = z.reise.titelbild === el.dataset.datei ? "" : el.dataset.datei;
      stempel("stamm"); zeichneReise();
    },
    "ort-suchen": function (el) { ortSuchen(el.dataset.wer, el); },
    "ort-hier": function (el) { ortHier(el.dataset.wer); },
    "ort-eingeben": function (el) { ortEingeben(el.dataset.wer); },
    "ort-infos": function (el) { ortInfos(el.dataset.wer, el); },
    "sehens": function () { sehensOeffnen(); },
    "sehens-zu": function () { $("#hilfe").close(); },
    "sehens-foto": function (el) { stoppFotoOeffnen(+el.dataset.s, +el.dataset.k); },
    "sf-zu": function () { $("#stoppfoto").close(); },
    "sf-um": function (el) {
      if (!stoppFoto) return;
      var um = el.dataset.um, tastatur = el.matches(":focus-visible");
      stoppFotoOeffnen(stoppFoto.nr, stoppFoto.k + +um);
      if (tastatur) $('#stoppfoto [data-a="sf-um"][data-um="' + um + '"]').focus({ preventScroll: true });   // mit der Tastatur weiterblättern
    },
    "sf-zoom": function () { if (stoppFoto && stoppFoto.zoom) stoppFoto.zoom.umschalten(); },
    "sf-name": function (el) { stoppFotoText(kurzName(stoppFoto.s.liste[+el.dataset.j].titel)); },
    "sf-vorher": stoppFotoZurueck,
    "sf-infos": stoppFotoInfos,
    "sf-ki": stoppFotoKi,
    "sf-ki-senden": stoppFotoKiSenden,
    "sf-ki-teilen": stoppFotoKiTeilen,
    "sf-ki-frage-neu": stoppFotoKiFrageNeu,
    "sf-ki-einfuegen": function () { antwortHolen().then(function (t) { if (!$("#sf-ki-antwort")) return; $("#sf-ki-antwort").value = t; stoppFotoKiAntwort(t); }, function (e) { melden(e && e.message || KI.KEIN_ZUGRIFF); }); },
    "sf-ki-lesen": function () { var t = $("#sf-ki-antwort").value; if (!t.trim()) melden("Bitte zuerst die Antwort der KI einfügen."); else stoppFotoKiAntwort(t); },
    "sf-ki-nehmen": function (el) {
      var v = stoppFoto && stoppFoto.vorschlag;
      if (!v) return;
      stoppFotoText(el.dataset.lang ? v.lang : v.kurz);
    },
    // Antwort hinten an „Was habt ihr erlebt?“ anhängen; das Fenster bleibt offen und sagt, wo der Text steht
    "sf-ki-text": function () {
      var v = stoppFoto && stoppFoto.vorschlag, feld = $("#tf-e-text");
      if (!v || !feld || v.vorher != null) return;
      if (feld.value.indexOf(v.text) >= 0) {                // schon übernommen (z. B. nach dem Blättern): nicht doppelt anhängen
        $("#sf-ki-text").hidden = true; $("#sf-ki-text-zurueck").hidden = true; $("#sf-ki-da").hidden = false;
        $("#sf-ki-da span").textContent = "✓ Steht schon im Ereignis bei „Was habt ihr erlebt?“.";
        return;
      }
      v.vorher = feld.value;
      feld.value = (v.vorher.trim() ? v.vorher.replace(/\s+$/, "") + "\n\n" : "") + v.text;
      v.nachher = feld.value;
      feld.dispatchEvent(new Event("input", { bubbles: true }));
      $("#sf-ki-text").hidden = true; $("#sf-ki-da").hidden = false;
      $("#sf-ki-da").scrollIntoView({ block: "nearest" });
    },
    "sf-ki-text-zurueck": function () {
      var v = stoppFoto && stoppFoto.vorschlag, feld = $("#tf-e-text");
      if (!v || !feld || v.vorher == null) return;
      if (feld.value !== v.nachher) { melden("Der Text wurde inzwischen geändert. Bitte dort von Hand kürzen."); return; }
      feld.value = v.vorher; v.vorher = null;
      feld.dispatchEvent(new Event("input", { bubbles: true }));
      $("#sf-ki-text").hidden = false; $("#sf-ki-da").hidden = true;
      melden("Wieder wie vorher.");
    },
    "sf-info": function (el) { stoppFotoInfoNehmen(+el.dataset.j, !!el.dataset.lang); },
    "sehens-nochmal": function (el) { sehensSuchen(+el.dataset.i); },
    "sehens-name": function () { sehensName(); },
    "sehens-nehmen": function () { sehensNehmen(false); },
    "sehens-ki": function () { sehensNehmen(true); },
    "info-nehmen": function (el) { infoNehmen(el.dataset.wer, +el.dataset.i); },
    "ort-treffer": function (el) { ortSetzen(el.dataset.wer, +el.dataset.lat, +el.dataset.lon); melden("Position übernommen.", "gut"); },
    "ort-weg": function (el) { var o = ortVon(el.dataset.wer); o.lat = o.lon = null; stempel(el.dataset.wer); ortfeldNeu(el.dataset.wer); },
    "vorschau": vorschauOeffnen,
    "tag-ansehen": function (el) { tagAnsehen(el.dataset.wer ? z.ereignis : null, el.dataset.wer === "foto" && stoppFoto ? stoppFoto.f : null); },
    "vorschau-zu": function () { $("#vorschau").close(); },
    "vorschau-breite": function (el) {
      $(".vorschau-rahmen").classList.toggle("handy", el.dataset.breite === "handy");
      Array.prototype.forEach.call(el.parentNode.children, function (b) { b.classList.toggle("an", b === el); });
    },
    "bericht-ordner": function () {
      berichtBauen().then(function (eintraege) {
        return speicher.exportieren(z.reise.id, eintraege, function (i, n) { arbeit("Der Reisebericht wird geschrieben …", i, n); });
      }).then(function (erg) { arbeitEnde(); z.exportOrdner = erg.ordner; zeichneReise(); melden("Der Reisebericht ist fertig.", "gut"); })
        .catch(function (e) { arbeitEnde(); fehlerMelden(e); });
    },
    "bericht-zip": function () {
      berichtBauen().then(function (eintraege) {
        arbeitEnde();
        herunterladen(new Blob(Z.schreiben(eintraege), { type: "application/zip" }), "reisebericht-" + P.dateiname(z.reise) + ".zip");
        zeichneReise();
        melden("Der Reisebericht wurde als ZIP-Datei gespeichert (Downloads).", "gut");
      }).catch(function (e) { arbeitEnde(); fehlerMelden(e); });
    },
    "fotobuch": fotobuchOeffnen,
    "katalog-hinweis-weg": function () { z.imagicollHinweis = "weg"; katalogHinweisZeigen(); },
    "ordner": function (el) { speicher.ordnerOeffnen(z.reise.id, el.dataset.welcher).catch(fehlerMelden); },
    "paket-speichern": function () {
      reiseSichern("speichern").then(function (r) { melden("Die Reise liegt als Datei in „" + r.ort + "“. Auf dem anderen Gerät „Reise-Datei öffnen“ wählen.", "gut", 8000); }).catch(fehlerMelden);
    },
    "paket-teilen": function () {
      reiseSichern("teilen").then(function (r) { if (r.art !== "geteilt") melden("Teilen geht hier nicht. Die Reise liegt jetzt als Datei in „Downloads“."); }).catch(abbruchOderFehler);
    },
    // Ein Tipp (Karte #192): Android-App und großer Bildschirm legen die Datei in Downloads ab, am iPhone und in der Web-App am Handy
    // öffnet sich „Teilen“ (dort „In Dateien sichern“, also auch iCloud)
    "jetzt-sichern": function () {
      reiseSichern(APP || AM_GROSSEN ? "speichern" : "teilen").then(function (r) {
        melden(r.art === "geteilt" ? "Gesichert (" + groesseText(r.blob.size) + ")."
          : "Gesichert in „" + r.ort + "“ (" + groesseText(r.blob.size) + ")." + (AM_GROSSEN ? "" : " Geht das Handy verloren, hilft nur eine Kopie woanders: „Reise als Datei teilen“ unter „Fertigstellen“."), "gut", 9000);
      }).catch(abbruchOderFehler);
    },
    "neustart": function () { programmSteuern("neustart"); },
    "pcweg": pcwegOeffnen,
    "pcweg-zu": function () { $("#pcweg").close(); },
    "pcweg-teilen": function () { pcwegDatei("teilen"); },
    "pcweg-speichern": function () { pcwegDatei("speichern"); },
    "pcweg-oeffnen": function () { $("#pcweg").close(); aktionen["paket-einlesen"](); z.paketFrei = true; },
    "pcweg-reise": function (el) {
      var ziel = "#/reise/" + el.dataset.id + "/fertig";
      $("#pcweg").close();
      history.pushState(null, "", ziel);   // ohne hashchange: erst laden, dann das Fenster wieder öffnen
      weg().then(function () { if (z.reise) pcwegOeffnen(); });
    },
    "paket-einlesen": function () { z.paketFrei = false; var f = $("#datei-paket"); f.value = ""; f.click(); },
    "reise-loeschen": function () {
      var id = z.reise.id;
      fragen("Die Reise „" + (z.reise.titel || "ohne Titel") + "“ wirklich löschen?" + (amPc ? "" : "\nAlle Fotos dieser Reise werden von diesem Gerät entfernt."), { ja: "Reise löschen", gefahr: true }).then(function (ok) {
        if (!ok) return;
        z.offen = false; clearTimeout(z.timer);
        (z.schreibt || Promise.resolve()).then(function () { return speicher.loeschen(id); }).then(function () {
          sicherungVergessen(id); z.reise = null; urlsFreigeben(); melden("Die Reise wurde gelöscht.");
          location.hash = "#/";
        }).catch(fehlerMelden);
      });
    }
  };
  Object.keys(kiAktionen).forEach(function (k) { aktionen[k] = kiAktionen[k]; });
  Object.keys(kiAktionenDirekt).forEach(function (k) { aktionen[k] = kiAktionenDirekt[k]; });
  // Angaben zum Tag auf- oder zugeklappt: merken, damit es beim Neuzeichnen so bleibt (Karte #156)
  document.addEventListener("toggle", function (ev) { if (ev.target && ev.target.id === "tag-angaben") z.angabenOffen = ev.target.open; }, true);
  // Enter im Feld „Ort“ sucht die Position (Karte #157)
  document.addEventListener("keydown", function (ev) {
    var f = ev.target;
    if (ev.key !== "Enter" || ev.isComposing || !f || !f.matches || !f.matches('input[data-f$=".ort.name"]')) return;
    var wer = f.dataset.f.split(".")[0], k = $('[data-a="ort-suchen"][data-wer="' + wer + '"]');
    if (!k || k.disabled) return;
    ev.preventDefault(); f.dispatchEvent(new Event("change", { bubbles: true })); ortSuchen(wer, k);
  });
  document.addEventListener("click", function (ev) {
    var el = ev.target.closest("[data-a]");
    if (!el || el.disabled) return;
    var a = aktionen[el.dataset.a];
    if (a) { ev.preventDefault(); a(el); }
  });

  // ---------- Web-App auf dem Gerät: installieren, ohne Netz nutzbar ----------
  if (!amPc && !APP) {
    var l = document.createElement("link");
    l.rel = "manifest"; l.href = "../manifest.webmanifest";
    document.head.appendChild(l);
    if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost" || location.hostname === "127.0.0.1")) {
      navigator.serviceWorker.register("../sw.js").catch(function () { /* ohne Service Worker läuft die App nur mit Netz */ });
    }
  }

  // ---------- Menü ⋮ mit Design, Hilfe und „Über“ (Baustein menue), neue Versionen melden (Baustein aktualisieren) ----------
  var WEBSEITE = "https://imagicruise.de/";
  var AKT = window.ImagicosmosAktualisieren || null;
  // Welcher Abschnitt der Hilfe aufgeklappt ist (data-schritt im <template id="hilfetext">)
  function hilfeSchritt() { return z.reise ? ({ tage: 2, reise: 3, karte: 4, fertig: 5 })[z.bereich] || 2 : 1; }
  var menue = null;
  // Hilfetext; „Unterwegs mit dem iPhone“ gehört nicht in die Android-App
  function hilfeInhalt() {
    var t = document.getElementById("hilfetext").content.cloneNode(true), ios = t.querySelector("#hilfe-iphone");
    if (APP && ios) ios.remove();
    if (amPc) Array.prototype.forEach.call(t.querySelectorAll(".nur-geraet"), function (e) { e.remove(); });   // Sicherung im Blick gibt es am PC nicht (Karte #192)
    return t;
  }
  // Untertitel im Kopf: Name der offenen Reise (vor dem Einrichten des Menüs nur gemerkt)
  var kopfText = "";
  function kopfOrt(t) { kopfText = t || ""; if (menue && menue.kopf) menue.kopf.untertitel(kopfText); }
  // Neuigkeiten (Baustein neuigkeiten, Datei studio/neuigkeiten.json, Auftrag 74): Seite im Menü und einmal nach einem Update.
  // Ohne echte Fassung (Stand im Projektordner) zeigt der Baustein nach dem Start nichts.
  var neuigkeiten = window.ImagicosmosNeuigkeiten ? window.ImagicosmosNeuigkeiten.einrichten({
    app: "imagicruise", name: "Imagicruise", fassung: fassungNummer(), seite: WEBSEITE,
    // Wurde die App schon vor den Neuigkeiten benutzt? Dann beim ersten Mal die eigene Fassung zeigen.
    hatteStand: function () {
      return ["imagicruise-rundgang", "imagicruise-ortssuche", "imagicruise-wikipedia", "imagicruise.status"].some(function (k) {
        try { return localStorage.getItem(k) != null; } catch (e) { return false; }
      });
    },
    frei: function () { return !startLaeuft && !rundgangWartet && !rg.schritte && !document.querySelector("dialog[open]") && !Design.arbeitLaeuft(); }
  }) : null;
  if (window.ImagicosmosMenue) {
    menue = window.ImagicosmosMenue.einrichten({
      app: "imagicruise", name: "Imagicruise",
      untertitel: "Reiseberichte: eure Reise, Station für Station · Teil von Imagicosmos",
      ort: $(".kopf"),
      fassung: fassungAngaben(), betrieb: betriebText(),
      android: !!APP,
      seite: WEBSEITE,
      farben: { hell: "#ffffff", dunkel: "#171a20" },      // Farbe der Statusleiste = Farbe des Kopfes
      kopf: { ort: $(".kopf"), icon: "favicon.svg", ziel: "#/", zielText: "Zur Liste der Reisen" },
      eintraege: [{ text: PCWEG, symbol: "teilen", aktion: pcwegOeffnen }, { text: "Rundgang starten", symbol: "rundgang", aktion: function () { aktionen["rundgang-zeigen"](); } }].concat(neuigkeiten ?
        [{ text: "Neuigkeiten", symbol: "stern", aktion: function () { neuigkeiten.oeffnen(); } }] : []),
      knoepfe: true,                                       // „Größe der Knöpfe“ (Normal, Groß), seit Auftrag 55; Wirkung in design.css und studio.css
      hilfe: hilfeInhalt(),
      schritt: hilfeSchritt,
      deineDaten: [
        amPc ? "Deine Reisen liegen als Ordner auf deinem PC (im Ordner „Imagicruise“ in deinem Benutzerordner), nicht im Internet."
             : "Deine Reisen und Fotos bleiben auf diesem Gerät, im Speicher " + (APP ? "der App" : "des Browsers") + ". Imagicruise hat keinen eigenen Server und kein Konto.",
        "Aufnahmeort und Kameradaten der Fotos werden nur gelesen, um Tag, Uhrzeit und Position vorzuschlagen. In den gespeicherten Fotos stehen sie nicht. Die Aufnahmezeit merkt sich die Reise, im Reisebericht steht sie nicht je Foto.",
        "Fremde Dienste nur auf Knopfdruck und nach Rückfrage: Ortssuche bei OpenStreetMap, Infos zum Ort aus der Wikipedia (nur Name oder Position) und Diktieren (Spracherkennung des Browsers).",
        APP ? "Neue Versionen: Die App liest einmal am Tag eine kleine Datei auf imagicruise.de. Dabei sieht GitHub die Internet-Adresse des Handys, sonst nichts. Abschaltbar oben unter „Nach neuen Versionen sehen“."
            : "Die KI-Hilfe schickt nichts selbst an eine KI: Du kopierst die Frage in deine eigene KI-App.",
        "Der fertige Reisebericht ist für jeden lesbar, der seine Adresse kennt. Suchmaschinen werden gebeten, ihn nicht aufzunehmen.",
        "Sicherung: Die Reise speicherst du selbst als Datei (unter „Fertigstellen“). Ohne diese Datei ist eine Reise weg, wenn " + (amPc ? "der Ordner gelöscht wird." : (APP ? "die App ihre" : "der Browser seine") + " Daten löscht.")
      ],
      weitereLizenzen: ["Ortstexte aus der Wikipedia (CC BY-SA 4.0)", "Ortssuche: Daten von OpenStreetMap (ODbL)", "Genaue Küsten, schiffbare Flüsse, große Straßen und Bahnlinien der Karte: © OpenStreetMap-Mitwirkende (ODbL), Orte der Karte in den Reisegebieten: © GeoNames (CC BY 4.0), übrige Kartendaten: Natural Earth (gemeinfrei)", "Fotos der Beispielreise: siehe Bildnachweis im Reisebericht"]
    });
    if (menue.kopf) menue.kopf.untertitel(kopfText);
  }

  // ---------- PC-Rahmen (Baustein pc-rahmen, Karte #141): Seitenleiste, Kopfzeile mit Pfad und Suche, Band, Rechtsklick ----------
  // Ab 840 Punkten Breite statt Kopf mit ⋮ und Reitern; darunter bleibt die Handy-Bedienung, wie sie ist. Nicht in der Android-App.
  var rahmen = null, rahmenReisen = 0, suchTreffer = { text: "", nr: -1 };
  var BEREICHNAMEN = { tage: "Tage", reise: "Reise", karte: "Karte", fertig: "Fertigstellen" };
  function rollY() { return rahmen && rahmen.istPc() ? rahmen.inhalt.scrollTop : window.scrollY; }
  function rollen(y) { if (rahmen && rahmen.istPc()) rahmen.inhalt.scrollTop = y; else window.scrollTo(0, y); }
  function rahmenBereiche() {
    var b = [{ id: "liste", name: "Meine Reisen", symbol: "schiff" }];
    if (!z.reise) return b;
    return b.concat([
      { gruppe: "Diese Reise" },
      { id: "tage", name: "Tage", symbol: "kal", unter: z.reise.tage.map(function (t, i) {
        return { id: "tag-" + i, name: "Tag " + (i + 1) + (t.ort.name ? " · " + t.ort.name : ""), titel: M.wochentag(t.datum) + ", " + M.datumText(t.datum) };
      }) },
      { id: "reise", name: "Reise", symbol: "liste" },
      { id: "karte", name: "Karte", symbol: "karte" },
      { id: "fertig", name: "Fertigstellen", symbol: "bericht" }
    ]);
  }
  // nach jedem Zeichnen: Bereiche, Zähler, gewählter Punkt und Pfad
  function rahmenNachziehen() {
    if (!rahmen) return;
    rahmen.bereiche(rahmenBereiche());
    rahmen.zahl("liste", rahmenReisen);
    rahmen.fassung(fassungText());
    if (!z.reise) { rahmen.waehlen("liste"); rahmen.pfad(["Meine Reisen"]); return; }
    rahmen.zahl("tage", z.reise.tage.length);
    z.reise.tage.forEach(function (t, i) { rahmen.zahl("tag-" + i, t.ereignisse.length); });
    var tagDa = z.bereich === "tage" && tag();
    rahmen.waehlen(tagDa ? "tag-" + z.tag : z.bereich);
    rahmen.pfad([{ name: "Meine Reisen", id: "liste" }, { name: z.reise.titel || "Reise ohne Titel", id: "tage" }].concat(
      tagDa ? [{ name: "Tag " + (z.tag + 1) + (tag().ort.name ? " · " + tag().ort.name : "") }] : [BEREICHNAMEN[z.bereich]]));
  }
  function einstellungenZeigen() {
    // Einstellungen = das Menü des Bausteins menue (Rundgang, Neuigkeiten, Design, Größe der Knöpfe, Hilfe, Über), neben der Leiste geöffnet
    var m = menue && menue.menue, k = rahmen && rahmen.leiste.querySelector('.pr-punkt[data-id="einstellungen"]');
    if (!m || !k) return;
    function lage() {
      var r = k.getBoundingClientRect();
      m.style.right = "auto"; m.style.left = Math.round(rahmen.leiste.getBoundingClientRect().right + 8) + "px";
      m.style.top = Math.max(8, Math.round(Math.min(r.top, innerHeight - m.offsetHeight - 8))) + "px"; m.style.maxHeight = "calc(100dvh - 16px)";
    }
    // Wird die Leiste gerade breiter oder schmaler, danach neu ausrichten
    rahmen.leiste.addEventListener("transitionend", function nachher() { rahmen.leiste.removeEventListener("transitionend", nachher); if (!m.hidden) lage(); });
    setTimeout(function () {    // erst nach dem Klick, sonst schließt ihn der Klick auf der Seite gleich wieder
      m.hidden = false; lage();
      var erster = m.querySelector("button:not([hidden])"); if (erster) erster.focus();
    }, 0);
  }
  // Beenden und Neu starten (Karte #147, Baustein pc-grundgeruest 1.2.0): erst alles speichern, dann den Server fragen.
  // Arbeitet er noch (Video wird umgewandelt), antwortet er mit 409 und die Meldung steht im Fenster; nichts geht verloren.
  function programmSteuern(aktion) {
    var beenden = aktion === "beenden";
    fragen(beenden ? "Imagicruise beenden? Alles ist gespeichert. Danach kannst du dieses Fenster schließen."
      : "Imagicruise neu starten? Alles ist gespeichert. Das dauert nur einen Moment.",
      { titel: beenden ? "Imagicruise beenden" : "Imagicruise neu starten", ja: beenden ? "Beenden" : "Neu starten" }).then(function (ok) {
      if (!ok) return;
      speichernJetzt().then(function () { return beenden ? speicher.beenden() : speicher.neustart(); }).then(function () {
        var decke = document.createElement("div");
        decke.className = "programm-ende"; decke.id = "programm-ende"; decke.setAttribute("role", "status");
        decke.textContent = beenden ? "Imagicruise ist beendet. Du kannst dieses Fenster schließen." : "Imagicruise startet neu …";
        document.body.append(decke);
        if (beenden) { rahmen.bereiche([]); rahmen.pfad(["Beendet"]); return; }
        var start = Date.now();
        setTimeout(function warten() {
          if (Date.now() - start > 30000) { decke.textContent = "Imagicruise meldet sich nicht. Bitte neu starten, z. B. über das Startmenü."; return; }
          fetch(location.pathname, { cache: "no-store" }).then(function (r) { if (r.ok) location.reload(); else setTimeout(warten, 500); }, function () { setTimeout(warten, 500); });
        }, 1000);   // erst nach einer Sekunde fragen: der alte Server antwortet noch einen Moment
      }).catch(fehlerMelden);
    });
  }
  function beendenFragen() { programmSteuern("beenden"); }
  function suchen(text, abschicken) {
    var s = String(text || "").trim().toLowerCase();
    if (!z.reise) {
      // Liste der Reisen: Karten filtern, Eingabe öffnet die erste
      var karten = Array.prototype.slice.call(ansicht.querySelectorAll(".reisekarte"));
      karten.forEach(function (k) { k.hidden = !!s && k.textContent.toLowerCase().indexOf(s) < 0; });
      var erste = karten.filter(function (k) { return !k.hidden; })[0];
      if (abschicken && s) { if (erste) erste.click(); else melden("Keine Reise gefunden.", "fehler"); }
      return;
    }
    if (!abschicken || !s) return;
    // in der Reise: Eingabe springt zum nächsten passenden Ereignis (Titel, Text, Ort)
    var treffer = [];
    z.reise.tage.forEach(function (t, i) {
      M.ereignisseSortiert(t).forEach(function (e) {
        if ([e.titel, e.text, e.ort.name].join(" ").toLowerCase().indexOf(s) >= 0) treffer.push({ tag: i, id: e.id });
      });
    });
    if (!treffer.length) { melden("Kein Ereignis gefunden: „" + text.trim() + "“", "fehler"); return; }
    suchTreffer.nr = suchTreffer.text === s ? (suchTreffer.nr + 1) % treffer.length : 0;
    suchTreffer.text = s;
    var w = treffer[suchTreffer.nr];
    var hin = function () {
      var k = ansicht.querySelector('.ereignis[data-id="' + w.id + '"]');
      if (k) { k.scrollIntoView({ block: "center" }); k.classList.add("treffer"); setTimeout(function () { k.classList.remove("treffer"); }, 2500); }
      melden("Treffer " + (suchTreffer.nr + 1) + " von " + treffer.length + (treffer.length > 1 ? " (Eingabe: nächster)" : ""), "gut");
    };
    if (z.bereich === "tage" && z.tag === w.tag) hin();
    else { location.hash = adresse("tage", w.tag); setTimeout(hin, 50); }
  }
  // Rechtsklick: Reisen öffnen, Ereignisse bearbeiten oder abhaken
  function rechtsklickEintraege(ev) {
    var sk = z.reise && ev.target.closest && ev.target.closest(".karte .ik-strecke, .karte .ik-griff, .karte .ik-wegpunkt");
    if (sk) {
      var zs = stationsZiel(M.stationen(z.reise)[+sk.dataset.n + 1]);
      if (zs && zs.route) return [{ name: "Route zurücksetzen", tun: function () { routeAendern(zs, null); melden("Die Karte rechnet den Weg wieder selbst.", "gut"); } }];
    }
    var k = ev.target.closest(".reisekarte");
    if (k) return [{ name: "Öffnen", taste: "Enter", tun: function () { k.click(); } }];
    var e = ev.target.closest("li") && ev.target.closest("li").querySelector(".ereignis");
    if (e && ev.target.closest(".ereignisse")) {
      var erlebt = e.parentNode.querySelector(".erlebt-knopf");
      var x = tag().ereignisse.filter(function (y) { return y.id === e.dataset.id; })[0], umbau = function (wie) { return function () { ereignisOeffnen(x); wie(); }; };
      return [{ name: "Bearbeiten", taste: "Enter", tun: function () { e.click(); } }].concat(erlebt ? [{ name: "Als erlebt abhaken", tun: function () { erlebt.click(); } }] : [],
        x && tag().ereignisse.length > 1 ? [{ name: "Mit anderem zusammenlegen", tun: umbau(zusammenWaehlen) }] : [], x && x.fotos.length > 1 ? [{ name: "Ereignis teilen", tun: umbau(teilenWaehlen) }] : []);
    }
    return null;
  }
  // Am PC ersetzt das Band die einmalige Anzeige nach einem Update: einmal je Fassung, „Neuigkeiten“ bekommt den Punkt „neu“
  function neuigkeitenAlsBand() {
    var N = window.ImagicosmosNeuigkeiten, jetzt = fassungNummer(), alt = null;
    try { alt = localStorage.getItem(neuigkeiten.merker); } catch (e) { alt = null; }
    var hatte = ["imagicruise-rundgang", "imagicruise-ortssuche", "imagicruise-wikipedia", "imagicruise.status"].some(function (k) {
      try { return localStorage.getItem(k) != null; } catch (e) { return false; }
    });
    var merken = function () { try { localStorage.setItem(neuigkeiten.merker, jetzt); } catch (e) { /* dann eben beim nächsten Start noch einmal */ } };
    var was = N.nachUpdateEntscheiden(jetzt, alt, hatte);
    if (was === "merken") merken();
    if (was !== "zeigen") return;
    neuigkeiten.laden().then(function (d) {
      merken();
      if (!N.seit(d.eintraege, jetzt, alt).length) return;
      rahmen.neu("neuigkeiten");
      rahmen.band({ text: "Imagicruise hat eine neue Fassung (" + jetzt + "). Was ist neu?",
        ansehen: function () { rahmen.neu("neuigkeiten", false); neuigkeiten.oeffnen(); } });
    }).catch(function () { /* ohne Datei kein Band */ });
  }
  if (window.ImagicosmosPcRahmen && !APP) {
    rahmen = window.ImagicosmosPcRahmen.starten({
      ziel: $("#app"),
      programm: { name: "Imagicruise", zusatz: "Studio · Reiseberichte", logo: "favicon.svg" },
      bereiche: rahmenBereiche(),
      allgemein: { einstellungen: true, neuigkeiten: neuigkeiten ? true : false, hilfe: !!menue, neustart: amPc ? "Imagicruise neu starten" : false, beenden: amPc ? "Imagicruise beenden" : false },
      aktiv: "liste", fassung: fassungText(), pfad: ["Meine Reisen"],
      suche: { platzhalter: "Reisen und Ereignisse suchen" },
      beiWahl: function (id) {
        if (id === "einstellungen") { einstellungenZeigen(); return false; }
        if (id === "neuigkeiten") { if (neuigkeiten) { rahmen.neu("neuigkeiten", false); neuigkeiten.oeffnen(); } return false; }
        if (id === "hilfe") { if (menue) menue.hilfeOeffnen(); return false; }
        if (id === "neustart") { programmSteuern("neustart"); return false; }
        if (id === "beenden") { beendenFragen(); return false; }
        if (id === "liste") { location.hash = "#/"; return; }
        if (!z.reise) return false;
        var m = /^tag-(\d+)$/.exec(id);
        location.hash = m ? adresse("tage", +m[1]) : adresse(id);
      },
      beiSuche: suchen,
      beiStufe: function (pc) { standEinordnen(pc); }
    });
    rahmen.rechtsklick(ansicht, rechtsklickEintraege);
    // Anzeige „gespeichert“: am PC in der Kopfzeile, am Handy im Kopf wie bisher
    var standEinordnen = function (pc) {
      var s = $("#stand"), k = $(".kopf");
      if (pc) rahmen.kopfRechts.appendChild(s);
      else if (s.parentNode !== k) k.insertBefore(s, menue && menue.knopf && menue.knopf.parentNode === k ? menue.knopf : null);
    };
    standEinordnen(rahmen.istPc());
    // Das Menü ⋮ am Handy öffnet wieder rechts oben, nicht neben der Leiste
    if (menue && menue.knopf) menue.knopf.addEventListener("click", function () { menue.menue.style.left = ""; }, true);
  } else ansicht.setAttribute("role", "main");
  // Startbildschirm „Zauberstab“ (Baustein zauberstab), Schriftzug und Farben aus dem Kopf; ein wartender Rundgang kommt danach
  var startLaeuft = false, rundgangWartet = null;
  if (menue && menue.kopf && window.ImagicosmosZauberstab) {
    startLaeuft = true;
    window.ImagicosmosZauberstab.startbildschirm({
      wort: menue.kopf.wort,
      stern: { hell: "#4338ca", dunkel: "#818cf8" }, band: { hell: "#818cf8", dunkel: "#c7d2fe" },
      beiEnde: function () { startLaeuft = false; if (rundgangWartet) { var n = rundgangWartet; rundgangWartet = null; rundgangVielleicht(n); } }
    });
  }
  if (neuigkeiten && rahmen && rahmen.istPc()) neuigkeitenAlsBand();   // am PC als Band oben im Inhalt
  else if (neuigkeiten) neuigkeiten.nachUpdate();   // wartet selbst, bis Startbildschirm und Rundgang weg sind (frei)
  if (AKT && APP) {
    // Android-App von der Webseite: einmal am Tag nach einer neuen Fassung sehen (abschaltbar unter „Über“)
    AKT.pruefen({ app: "imagicruise", fassung: fassungNummer(), seite: WEBSEITE })
      .then(function (e) { AKT.hinweisZeigen(e, { app: "imagicruise", name: "Imagicruise" }); });
  } else if (AKT && !amPc) {
    // Web-App: Der Browser lädt neue Fassungen selbst; Hinweis „Neu laden“, sobald eine geladen ist
    AKT.webApp.beobachten(function () { AKT.webApp.hinweisZeigen({ name: "Imagicruise" }); });
  }

  // Für Tests und zum Nachsehen in der Konsole
  window.ImagicruiseStudio = { menue: menue, zustand: z, speicher: speicher, speichernJetzt: speichernJetzt, fotosEinlesen: fotosEinlesen, paketEinlesen: paketEinlesen, videoEinlesen: videoEinlesen };
  Object.keys(appRufe).forEach(function (k) { window.ImagicruiseStudio[k] = appRufe[k]; });

  geteiltHolen().then(function (eingang) {
    var fertig = function () { if (APP) APP.bereit(); if (eingang) return kiGeteilt(eingang); };
    return weg().then(fertig, fertig);
  });
})();
