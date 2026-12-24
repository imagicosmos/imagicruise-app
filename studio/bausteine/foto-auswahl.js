// Baustein „fotoauswahl“ – Fotos auswählen wie in der Galerie. Quelle: Repo imagicosmos/bausteine, fotoauswahl/foto-auswahl.js.
// In den Apps eine Kopie: NICHT VON HAND ÄNDERN, Fehler im Repo bausteine beheben und neu einbauen.
//
// Zeigt die Fotos einer Quelle als Raster, nach Tagen geordnet (neueste oben). Einmal antippen wählt ein Foto aus,
// nochmal antippen wählt es wieder ab; je Tag gibt es „Alle“. Oben steht die Anzahl, „Übernehmen“ gibt die Auswahl zurück.
//
// Der Baustein weiß nicht, woher die Fotos kommen und was die App damit macht. Die App übergibt eine Quelle:
//   quelle.liste()          → Promise mit [{ id, zeit: "2026-05-10T14:23:05" oder "", name: "IMG_1.jpg" }, …]
//                             Videos (ab 1.2.0) zusätzlich mit video: true und dauer (Sekunden): Sie zeigen ▶ und ihre Länge,
//                             und oben erscheint der Filter „Alle · Fotos · Videos“ (wahl.filter: Start-Filter "alle" | "foto" | "video")
//   quelle.vorschau(eintrag) → Adresse eines kleinen Vorschaubilds (Text oder Promise darauf)
//   quelle.sterne(eintrag)   → freiwillig (ab 1.3.0): Bewertung { sterne: 0–5, abgelehnt } oder Zahl, wie im Baustein
//                             „bewertung“. Dann zeigt jedes Bild ★n bzw. ✕, oben steht der Filter „Alle · ab 4 ★ · Unbewertet“
//                             (wahl.bewertung: Start-Filter "alle" | "beste" | "unbewertet", wahl.ab: Grenze, sonst 4), und mit
//                             wahl.beste { proTag, ab, ort } und eingebundenem Baustein „bewertung“ der Knopf „Beste wählen“.
//   wahl.bewerten            → freiwillig (ab 1.4.0, braucht den Baustein „bewertung“): Fotos bewerten statt auswählen.
//                             Antippen öffnet das Foto groß mit der Sterne-Leiste; nach dem Bewerten geht es von selbst weiter,
//                             Wischen oder ‹ › blättert, Zurück führt zur Übersicht. Angaben: { speichern(eintrag, bewertung)
//                             (Pflicht, darf ein Promise liefern; erst danach geht es weiter), bild(eintrag) (großes Bild, sonst quelle.vorschau), start:
//                             id | "erstes" (gleich groß öffnen), einzeln: true (nach der ersten Bewertung schließen), weiter: false
//                             (nicht von selbst weiter) }. Ergebnis dann: [{ eintrag, bewertung }] aller geänderten Fotos.
//   wahl.bewertenLassen      → freiwillig (ab 1.5.0): { text: "★ In Imagicoll bewerten", aktion(eintrag) → Promise mit der neuen
//                             Bewertung oder null }. Ein Foto lange drücken öffnet es groß (das gibt es ab 1.5.0 immer, auch ohne
//                             diese Angabe: „Auswählen“, Blättern, Zurück); mit bewertenLassen steht dort zusätzlich der Knopf, der die
//                             App ein anderes Programm zum Bewerten öffnen lässt. Die Antwort steht gleich am Bild. wahl.bild(eintrag)
//                             liefert ein größeres Bild für die große Ansicht (sonst quelle.vorschau).
//   wahl.aktionen            → freiwillig (ab 1.8.0): eigene Knöpfe der App in der großen Ansicht (Auswahl-Modus), allgemeine Form
//                             von bewertenLassen: [{ text: "✎ Bearbeiten", aktion(eintrag) → Promise, wenn(eintrag) → bool,
//                             gedrueckt(eintrag) → bool (Schalter: aria-pressed, gefärbt wie gedrückt), gesperrt(eintrag) → bool
//                             (bleibt stehen, aber grau; statt wenn, damit nichts springt) }].
//                             Bis zur Antwort ist der Knopf gesperrt; lehnt das Promise ab, steht die Meldung unter dem Foto.
//                             Antwort { neuLaden: true }: großes Bild (bild bzw. vorschau) und Vorschaubild im Raster neu holen,
//                             bei normalen Adressen mit Zusatz „neu=n“ gegen den Zwischenspeicher.
//   wahl.markierung          → freiwillig (ab 1.8.0): eintrag → Text (z. B. "✎") oder { text, name } oder null: kleines Zeichen
//                             oben links am Bild im Raster; name liest der Vorleser mit (z. B. "bearbeitet").
//   wahl.schonDa             → freiwillig (ab 1.9.0): eintrag → true, wenn die App dieses Foto oder Video schon hat. Die Kachel ist
//                             dann blasser und trägt unten „✓ schon da“ (Text: wahl.schonDaText, z. B. "in der Reise"). „Alle“,
//                             „★ Beste“ und „Beste wählen“ lassen sie aus; einzeln antippen wählt sie weiter. Nur im Auswahl-Modus.
//   wahl.vorgewaehlt         → freiwillig (ab 1.10.0): eintrag → true, wenn dieses Foto oder Video beim Öffnen schon gewählt sein soll.
//                             Nur im Auswahl-Modus und nur, was der Start-Filter zeigt; schonDa und hoechstens gelten (die frühesten
//                             zuerst). Das Fenster rollt zum frühesten vorgewählten Bild. wahl.vorgewaehltText, z. B.
//                             "von 9:00 bis 15:30 Uhr": Hinweis unten „12 Fotos von 9:00 bis 15:30 Uhr vorgewählt.“
//   wahl.infos               → freiwillig (ab 1.11.0, Karte #206, braucht den Baustein „fotos“ ab 1.2.0): Knopf „ⓘ Foto-Infos“ in der
//                             großen Ansicht: { lesen(eintrag) → Anfang des Fotos (ArrayBuffer oder Uint8Array), ganze Datei (File)
//                             oder fertige Angaben wie aus infos() im Baustein „fotos“, auch als Promise; satz(infos) → ein Satz der
//                             App darunter; ohneOrt: Text statt „Kein Ort in dieser Datei“; ort: true oder eintrag → true/false
//                             (Promise): 📍 im Raster an Fotos mit Ort, gelesen nur für sichtbare Fotos und wenn das Rollen ruht }
//   infoHtml(zeilen, satz)   → dieselbe Anzeige für andere Stellen der App (Zeilen aus infoZeilen() im Baustein „fotos“)
//   zurueck()                → für die Zurück-Taste des Handys (ab 1.4.0): schließt die große Ansicht bzw. das Fenster; true, wenn
//                             ein Fenster offen war.
// Ab 1.6.0 steht oben „✓ Gewählt (n)“, sobald etwas gewählt ist: zeigt nur die gewählten Fotos (Abwählen lässt das Foto bis zum
// nächsten Filterwechsel stehen). „Beste wählen“ schaltet danach von selbst dorthin und meldet unten deutlich, was dazukam.
// Ab 1.7.0 kürzer: „ohne ★“ statt „Unbewertet“, „✓ 3“ statt „✓ Gewählt (3)“. wahl.beste.knopf: "oben" (Standard, „Beste wählen“
// in der Leiste), "tag" („★ Beste“ im Kopf jedes Tages mit Fotos ab der Grenze, wählt die Besten nur dieses Tages) oder "beide".
// und bekommt die gewählten Einträge zurück (dieselben Objekte, nach Aufnahmezeit aufsteigend). Das Original holt die App selbst.
//
// Gebraucht wird die Gestaltung aus foto-auswahl.css. Die Rechenteile (gruppieren, Auswahl, Sprungziel) laufen auch
// unter Node.js (Tests), das Fenster nur im Browser. Ohne fremden Code.
(function (wurzel) {
  "use strict";

  var VERSION = "1.11.0";
  var MONATE = ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"];
  var WOCHENTAGE = ["Sonntag", "Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag"];
  var TAGE_JE_SCHUB = 40;   // so viele Tage werden auf einmal gezeichnet; weitere beim Blättern

  function istDatum(s) { return typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s); }
  function datumVon(eintrag) {
    var z = eintrag && typeof eintrag.zeit === "string" ? eintrag.zeit.slice(0, 10) : "";
    return istDatum(z) ? z : "";
  }
  function heuteText(jetzt) {
    var d = jetzt || new Date();
    return d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2) + "-" + ("0" + d.getDate()).slice(-2);
  }
  function tagDavor(datum) {
    var t = datum.split("-"), d = new Date(+t[0], +t[1] - 1, +t[2] - 1);
    return heuteText(d);
  }

  // "2026-05-10" → "Sonntag, 10. Mai 2026"; heute und gestern heißen so. "" → "Ohne Datum"
  function tagTitel(datum, heute) {
    if (!istDatum(datum)) return "Ohne Datum";
    heute = istDatum(heute) ? heute : heuteText();
    var t = datum.split("-"), d = new Date(+t[0], +t[1] - 1, +t[2]);
    var text = WOCHENTAGE[d.getDay()] + ", " + (+t[2]) + ". " + MONATE[+t[1] - 1] + " " + t[0];
    if (datum === heute) return "Heute – " + text;
    if (datum === tagDavor(heute)) return "Gestern – " + text;
    return text;
  }
  // "2026-05-10", "2026-05-17" → "10.–17. Mai 2026" (kurz, für den Knopf „Zum Zeitraum“)
  function zeitraumText(von, bis) {
    if (!istDatum(von) && !istDatum(bis)) return "";
    if (!istDatum(von)) von = bis;
    if (!istDatum(bis) || bis < von) bis = von;
    var a = von.split("-"), b = bis.split("-");
    if (von === bis) return (+a[2]) + ". " + MONATE[+a[1] - 1] + " " + a[0];
    if (a[0] === b[0] && a[1] === b[1]) return (+a[2]) + ".–" + (+b[2]) + ". " + MONATE[+b[1] - 1] + " " + b[0];
    if (a[0] === b[0]) return (+a[2]) + ". " + MONATE[+a[1] - 1] + " – " + (+b[2]) + ". " + MONATE[+b[1] - 1] + " " + b[0];
    return (+a[2]) + ". " + MONATE[+a[1] - 1] + " " + a[0] + " – " + (+b[2]) + ". " + MONATE[+b[1] - 1] + " " + b[0];
  }

  // Einträge nach Tagen bündeln: neueste Tage zuerst, im Tag die neuesten Fotos zuerst; ohne Datum ganz unten.
  // Ergebnis: [{ datum: "2026-05-10" | "", eintraege: [...] }]. Einträge ohne id werden ausgelassen.
  function gruppieren(eintraege) {
    var gut = (eintraege || []).filter(function (e) { return e && e.id != null && e.id !== ""; });
    var mit = gut.map(function (e, i) { return { e: e, d: datumVon(e), z: datumVon(e) ? e.zeit : "", i: i }; });
    mit.sort(function (a, b) {
      if (a.d !== b.d) return !a.d ? 1 : !b.d ? -1 : a.d < b.d ? 1 : -1;
      if (a.z !== b.z) return a.z < b.z ? 1 : -1;
      return a.i - b.i;
    });
    var gruppen = [], letzte = null;
    mit.forEach(function (x) {
      if (!letzte || letzte.datum !== x.d) { letzte = { datum: x.d, eintraege: [] }; gruppen.push(letzte); }
      letzte.eintraege.push(x.e);
    });
    return gruppen;
  }

  // Filter „Alle · Fotos · Videos“ (ab 1.2.0): art "foto" | "video" | sonst alle
  function istVideo(e) { return !!(e && e.video); }
  function filtern(eintraege, art) {
    return (eintraege || []).filter(function (e) { return art === "video" ? istVideo(e) : art === "foto" ? !istVideo(e) : true; });
  }
  // Sterne (ab 1.3.0): Angabe der Quelle → { s: 0–5, weg: abgelehnt }. Wie pruefen() im Baustein „bewertung“, aber ohne ihn.
  function sterneVon(b) {
    if (typeof b === "number") b = { sterne: b };
    if (!b || typeof b !== "object") return { s: 0, weg: false };
    var weg = b.abgelehnt === true || b.abgelehnt === 1 || b.abgelehnt === "1", s = Math.round(+b.sterne);
    return { s: weg || !(s >= 1 && s <= 5) ? 0 : s, weg: weg };
  }
  // Filter nach Bewertung: was "beste" (mindestens ab Sternen) | "unbewertet" | sonst alle. sterne: e => Angabe der Quelle
  function nachSternen(eintraege, was, sterne, ab) {
    ab = ab > 0 ? Math.floor(ab) : 4;
    if ((was !== "beste" && was !== "unbewertet") || typeof sterne !== "function") return (eintraege || []).slice();
    return (eintraege || []).filter(function (e) {
      var b = sterneVon(sterne(e));
      return was === "beste" ? b.s >= ab : !b.s && !b.weg;
    });
  }

  // Nur die gewählten Einträge (ab 1.6.0, Filter „✓ Gewählt“); auswahl: neueAuswahl() oder etwas mit hat(id)
  function nurGewaehlte(eintraege, auswahl) {
    return (eintraege || []).filter(function (e) { return e && auswahl && auswahl.hat(e.id); });
  }

  // Länge eines Videos: 42 → "0:42", 3725 → "1:02:05"; ohne Angabe ""
  function dauerText(s) {
    s = Math.round(+s);
    if (!(s >= 0) || !isFinite(s)) return "";
    var h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), sek = ("0" + s % 60).slice(-2);
    return h ? h + ":" + ("0" + m).slice(-2) + ":" + sek : m + ":" + sek;
  }

  // Wohin soll das Fenster beim Öffnen springen? Zum neuesten Tag im Zeitraum von–bis.
  // Ergebnis: Nummer der Gruppe oder -1 (kein Foto im Zeitraum oder kein Zeitraum genannt).
  function sprungziel(gruppen, von, bis) {
    if (!istDatum(von) && !istDatum(bis)) return -1;
    if (!istDatum(von)) von = bis;
    if (!istDatum(bis) || bis < von) bis = von;
    for (var i = 0; i < gruppen.length; i++) {
      var d = gruppen[i].datum;
      if (d && d >= von && d <= bis) return i;
    }
    return -1;
  }
  function imZeitraum(datum, von, bis) {
    if (!datum || (!istDatum(von) && !istDatum(bis))) return false;
    if (!istDatum(von)) von = bis;
    if (!istDatum(bis) || bis < von) bis = von;
    return datum >= von && datum <= bis;
  }

  // Die Auswahl: merkt sich die gewählten ids. hoechstens (Zahl > 0) begrenzt die Anzahl.
  function neueAuswahl(hoechstens) {
    var an = {}, zahl = 0, max = hoechstens > 0 ? Math.floor(hoechstens) : 0;
    function hat(id) { return Object.prototype.hasOwnProperty.call(an, String(id)); }
    function setzen(id, soll) {
      var k = String(id);
      if (soll && !hat(k)) { if (max && zahl >= max) return false; an[k] = true; zahl++; return true; }
      if (!soll && hat(k)) { delete an[k]; zahl--; return true; }
      return false;
    }
    return {
      hat: hat,
      anzahl: function () { return zahl; },
      voll: function () { return !!max && zahl >= max; },
      // Antippen: aus wird an, an wird aus. Ergebnis: neuer Zustand (false auch, wenn die Höchstzahl erreicht ist)
      umschalten: function (id) { if (hat(id)) { setzen(id, false); return false; } return setzen(id, true); },
      // Mehrere auf einmal („Alle“ eines Tages). Ergebnis: wie viele sich geändert haben
      setzen: function (ids, soll) { var n = 0; ids.forEach(function (id) { if (setzen(id, soll)) n++; }); return n; },
      alleAn: function (ids) { return ids.length > 0 && ids.every(hat); },
      // Knopf eines Tages zeigt „Keine“: alle Fotos des Tages gewählt – oder die Höchstzahl ist erreicht und einige davon
      // sind gewählt (sonst bliebe „Alle“ stehen und ließe sich nicht mehr zurücknehmen, wenn ein Tag mehr Fotos hat als frei sind)
      tagFertig: function (ids) { return ids.length > 0 && (ids.every(hat) || (!!max && zahl >= max && ids.some(hat))); },
      leeren: function () { an = {}; zahl = 0; }
    };
  }

  // Die gewählten Einträge, nach Aufnahmezeit aufsteigend (ohne Zeit am Ende, sonst in der Reihenfolge der Liste)
  function gewaehlte(eintraege, auswahl) {
    var mit = (eintraege || []).map(function (e, i) { return { e: e, i: i }; }).filter(function (x) { return x.e && auswahl.hat(x.e.id); });
    mit.sort(function (a, b) {
      var za = datumVon(a.e) ? a.e.zeit : "", zb = datumVon(b.e) ? b.e.zeit : "";
      if (za !== zb) return !za ? 1 : !zb ? -1 : za < zb ? -1 : 1;
      return a.i - b.i;
    });
    return mit.map(function (x) { return x.e; });
  }

  // Bewerten (ab 1.4.0): Wo beginnt die große Ansicht? start "erstes" → 0, eine id → ihre Stelle, sonst -1
  function startNr(eintraege, start) {
    var l = eintraege || [];
    if (start === "erstes") return l.length ? 0 : -1;
    if (start == null || start === "") return -1;
    for (var i = 0; i < l.length; i++) if (l[i] && String(l[i].id) === String(start)) return i;
    return -1;
  }

  var offen = null;   // das offene Fenster (für zurueck)
  function zurueck() { return offen ? offen() : false; }

  // Adresse mit Zusatz gegen den Zwischenspeicher (ab 1.8.0); data: und blob: bleiben, wie sie sind
  function mitZusatz(adresse, n) {
    if (!n || typeof adresse !== "string" || /^(data|blob):/i.test(adresse)) return adresse;
    var h = adresse.indexOf("#"), anker = h >= 0 ? adresse.slice(h) : "", a = h >= 0 ? adresse.slice(0, h) : adresse;
    return a + (a.indexOf("?") >= 0 ? "&" : "?") + "neu=" + n + anker;
  }
  // Markierung am Bild (ab 1.8.0): { text, name } oder null; Fehler in der Angabe der App = keine Markierung
  function markierungVon(fn, e) {
    if (typeof fn !== "function") return null;
    var m; try { m = fn(e); } catch (x) { return null; }
    if (m == null || m === "" || m === false) return null;
    if (typeof m === "object") return m.text ? { text: String(m.text), name: m.name ? String(m.name) : "" } : null;
    return { text: String(m), name: "" };
  }
  // Schon geholt (ab 1.9.0)? Nur true zählt; ohne Angabe oder bei einem Fehler in der Angabe der App: nein
  function istSchonDa(fn, e) {
    if (typeof fn !== "function") return false;
    try { return fn(e) === true; } catch (x) { return false; }
  }
  // Knopf „Alle“ / „Keine“ eines Tages (ab 1.9.0): schon Geholtes zählt nicht mit.
  // Ergebnis: { ids: alle, offen: ids ohne schon Geholte, keine: Knopf zeigt „Keine“, gesperrt: alles schon da }
  function tagKnopf(eintraege, auswahl, schonDa) {
    var ids = eintraege.map(function (e) { return e.id; });
    var offen = eintraege.filter(function (e) { return !istSchonDa(schonDa, e); }).map(function (e) { return e.id; });
    return { ids: ids, offen: offen, gesperrt: ids.length > 0 && !offen.length,
      keine: offen.length > 0 && (auswahl.alleAn(offen) || (auswahl.voll() && auswahl.tagFertig(ids))) };
  }
  // Vorauswahl (ab 1.10.0): welche der gezeigten Einträge sind beim Öffnen schon gewählt? Nur true zählt, ein Fehler der App heißt nein.
  // Ergebnis: { eintraege: nach Aufnahmezeit aufsteigend (ohne Zeit am Ende), jede id einmal; schon: so viele fielen weg, weil schon da }
  function vorwahl(eintraege, fn, schonDa) {
    var treffer = neueAuswahl(), schon = neueAuswahl();
    (eintraege || []).forEach(function (e) { if (e && istSchonDa(fn, e)) (istSchonDa(schonDa, e) ? schon : treffer).setzen([e.id], true); });
    var ids = neueAuswahl();
    return { eintraege: gewaehlte(eintraege, treffer).filter(function (e) { return ids.setzen([e.id], true) === 1; }), schon: schon.anzahl() };
  }
  // Hinweis dazu: treffer und schon aus vorwahl(), n: so viele sind gewählt (weniger bei erreichter Höchstzahl), art: Start-Filter
  function vorwahlText(treffer, schon, n, text, art) {
    var t = text == null ? "" : String(text).trim(), z = treffer.length, v = treffer.filter(istVideo).length;
    if (t) t = " " + t;
    if (!z) return "Keine " + (schon ? "weiteren " : "") + (art === "video" ? "Videos" : "Fotos") + t + " gefunden.";
    var wort = v && v < z ? "Fotos und Videos" : v ? (z === 1 ? "Video" : "Videos") : z === 1 ? "Foto" : "Fotos";
    return (n < z ? n + " von " : "") + z + " " + wort + t + " vorgewählt." + (n < z ? " Mehr als " + n + " gehen nicht." : "");
  }
  function esc(s) { return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"); }
  function uhrzeit(e) { return datumVon(e) && e.zeit.length >= 16 ? e.zeit.slice(11, 16) + " Uhr" : ""; }

  // Foto-Infos (ab 1.11.0): Zeilen aus infoZeilen() des Bausteins „fotos“ und ein Satz der App → HTML, alles als Text eingesetzt
  function infoHtml(zeilen, satz) {
    return '<dl class="fa-infos">' + (zeilen || []).map(function (z) { return "<div" + (z.fehlt ? ' class="fa-infofehlt"' : "") + "><dt>" + esc(z.name) + "</dt><dd>" + esc(z.wert) + "</dd></div>"; }).join("") + "</dl>" +
      (satz ? '<p class="fa-infosatz">' + esc(satz) + "</p>" : "");
  }

  // ---------- Das Fenster (nur im Browser) ----------
  // wahl: { quelle (Pflicht), titel, knopf, von, bis, hoechstens, weitere: { text, aktion }, filter: "alle" | "foto" | "video" }
  // Ergebnis: Promise mit den gewählten Einträgen; null, wenn abgebrochen wurde (oder „weitere“ gewählt wurde).
  // Lässt sich die Liste nicht lesen, wird das Promise abgelehnt (Fehler mit verständlicher Meldung).
  function oeffnen(wahl) {
    var doc = wurzel.document;
    if (!doc || !wahl || !wahl.quelle || typeof wahl.quelle.liste !== "function" || typeof wahl.quelle.vorschau !== "function")
      return Promise.reject(new Error("Fotoauswahl: Es fehlt die Quelle der Fotos."));
    var bw = wahl.bewerten || null, B = wurzel.ImagicosmosBewertung, bl = !bw && wahl.bewertenLassen && typeof wahl.bewertenLassen.aktion === "function" ? wahl.bewertenLassen : null;
    var aktionen = (Array.isArray(wahl.aktionen) ? wahl.aktionen : []).filter(function (a) { return a && typeof a.aktion === "function"; });   // beide Modi
    var laeuft = {};   // „k|id“ → Aktion k für dieses Foto wartet auf Antwort (Sperre bleibt beim Blättern); „l|id“ für bewertenLassen
    var aktionKnoepfe = aktionen.map(function (a, k) { return '<button type="button" class="fa-gaktion" data-k="' + k + '">' + esc(a.text || "Weiter") + "</button>"; }).join("");
    var F = wurzel.ImagicosmosFotoDaten, inf = wahl.infos && typeof wahl.infos.lesen === "function" ? wahl.infos : null;   // ab 1.11.0
    if (inf && (!F || typeof F.infoZeilen !== "function")) return Promise.reject(new Error("Fotoauswahl: Für die Foto-Infos fehlt der Baustein „fotos“ (ab 1.2.0)."));
    if (inf) aktionKnoepfe += '<button type="button" class="fa-ginfos" aria-expanded="false">ⓘ Foto-Infos</button>';
    var frisch = {};   // ab 1.8.0: id → Zähler für „neu laden“ (Zusatz gegen den Zwischenspeicher)
    if (bw && (!B || typeof B.leiste !== "function" || typeof bw.speichern !== "function"))
      return Promise.reject(new Error(B ? "Fotoauswahl: Zum Bewerten fehlt speichern." : "Fotoauswahl: Zum Bewerten fehlt der Baustein „bewertung“."));
    var heute = heuteText(), auswahl = neueAuswahl(wahl.hoechstens), eintraege = [], gruppen = [], gezeichnet = 0, nachId = {};
    var hatZeitraum = istDatum(wahl.von) || istDatum(wahl.bis), art = wahl.filter === "foto" || wahl.filter === "video" ? wahl.filter : "alle", mitVideos = false;
    var sterneFn = typeof wahl.quelle.sterne === "function" ? wahl.quelle.sterne : bw ? function () { return null; } : null, ab = wahl.ab > 0 ? Math.floor(wahl.ab) : 4;
    var neu = {}, geaendert = [];   // beim Bewerten: neue Bewertungen nach id, und was sich geändert hat (Ergebnis)
    var bwFilter = sterneFn && (wahl.bewertung === "beste" || wahl.bewertung === "unbewertet") ? wahl.bewertung : "alle";
    var nurGew = false;   // Filter „✓ Gewählt“ (ab 1.6.0)
    var besteArt = wahl.beste && (wahl.beste.knopf === "tag" || wahl.beste.knopf === "beide") ? wahl.beste.knopf : "oben";   // ab 1.7.0
    // ab 1.9.0: schon geholte Fotos. Je Foto einmal gefragt und gemerkt (die Knöpfe der Tage brauchen es bei jedem Tipp), nach einer Aktion neu
    var daFn = !bw && typeof wahl.schonDa === "function" ? wahl.schonDa : null, daGemerkt = Object.create(null);
    var daText = wahl.schonDaText == null ? "" : String(wahl.schonDaText).trim();
    if (!daText) daText = "schon da";
    function schonDa(e) {
      if (!daFn) return false;
      var k = String(e.id);
      if (!(k in daGemerkt)) daGemerkt[k] = istSchonDa(daFn, e);
      return daGemerkt[k];
    }
    function nichtDa(e) { return !schonDa(e); }
    function besteMoeglich() { return !bw && !!wahl.beste && !!wurzel.ImagicosmosBewertung; }
    function besteGrenze() { return (wahl.beste && wahl.beste.ab > 0) ? Math.floor(wahl.beste.ab) : ab; }
    function besteAmTag() { return besteMoeglich() && besteArt !== "oben" && sterneZeigen(); }
    function tagHatBeste(g) { var grenze = besteGrenze(); return g.eintraege.some(function (e) { var x = sterneSicher(e); return !x.weg && x.s >= grenze && nichtDa(e); }); }
    // Meldung, wenn nichts dazukommt: „weiteres“, wenn es solche Fotos gibt, sie aber schon da sind (ab 1.9.0)
    function keinBestes(liste, grenze) { return liste.some(function (e) { return schonDa(e) && sterneSicher(e).s >= grenze; }) ? "Kein weiteres Foto" : "Kein Foto"; }
    function besteVon(liste) {
      var bst = wahl.beste || {};
      return wurzel.ImagicosmosBewertung.beste(liste.filter(nichtDa), { bewertung: function (e) { var x = sterneSicher(e); return { sterne: x.s, abgelehnt: x.weg }; },
        ort: bst.ort, proTag: bst.proTag, ab: besteGrenze() });
    }
    function tagBesteHtml(g, nr) { return besteAmTag() && tagHatBeste(g) ? '<button type="button" class="fa-tbeste" data-nr="' + nr + '">★ Beste</button>' : ""; }
    function sterneRoh(e) {   // Angabe der Quelle; Fehler darin = unbewertet. Gerade Bewertetes gilt vor der Quelle
      if (Object.prototype.hasOwnProperty.call(neu, String(e.id))) return neu[String(e.id)];
      if (!sterneFn) return null;
      try { return sterneFn(e); } catch (x) { return null; }
    }
    function sterneZeigen() { return !!sterneFn || Object.keys(neu).length > 0; }   // ab 1.5.0 auch nach „bewerten lassen“ ohne Quelle
    function sterneSicher(e) { return sterneVon(sterneRoh(e)); }

    var d = doc.createElement("dialog");
    d.className = "fa-fenster" + (bw ? " fa-bewerten" : "");
    d.setAttribute("aria-labelledby", "fa-titel");
    d.innerHTML = '<div class="fa-kopf"><button type="button" class="fa-zu" aria-label="Abbrechen" title="Abbrechen">✕</button>' +
      '<h2 id="fa-titel">' + esc(wahl.titel || (bw ? "Fotos bewerten" : "Fotos wählen")) + '</h2><span class="fa-zahl" role="status" aria-live="polite"></span>' +
      '<button type="button" class="fa-fertig"' + (bw ? "" : " disabled") + ">" + esc(wahl.knopf || (bw ? "Fertig" : "Übernehmen")) + "</button></div>" +
      '<div class="fa-leiste" hidden></div><div class="fa-inhalt" tabindex="-1"><p class="fa-hinweis">Fotos werden gesucht …</p></div>' +
      '<p class="fa-meldung" role="status" aria-live="polite" hidden></p>' +
      '<div class="fa-gross" hidden role="group" aria-label="' + (bw ? "Foto bewerten" : "Foto ansehen") + '"><div class="fa-gkopf">' +
        '<button type="button" class="fa-gzu">‹ Übersicht</button><span class="fa-gzahl" aria-live="polite"></span></div>' +
        '<div class="fa-gbuehne"><img class="fa-gbild" alt="" draggable="false">' +
        '<button type="button" class="fa-gvor" aria-label="Voriges Foto">‹</button><button type="button" class="fa-gnach" aria-label="Nächstes Foto">›</button></div>' +
        '<div class="fa-gunten"><p class="fa-ginfo"></p>' + (inf ? '<div class="fa-gdaten" role="region" aria-label="Foto-Infos" aria-live="polite" tabindex="0" hidden></div>' : "") + (bw ? (aktionen.length || inf ? '<div class="fa-gzeile"><div class="fa-gleiste"></div><div class="fa-gknoepfe">' + aktionKnoepfe + "</div></div>" : '<div class="fa-gleiste"></div>') :
        '<div class="fa-gknoepfe">' + (bl ? '<button type="button" class="fa-glassen">' + esc(bl.text || "★ Bewerten") + "</button>" : "") +
        aktionKnoepfe +
        '<button type="button" class="fa-gwahl" aria-pressed="false">Auswählen</button></div>') + "</div></div>";
    doc.body.appendChild(d);
    var inhalt = d.querySelector(".fa-inhalt"), leiste = d.querySelector(".fa-leiste"), fertig = d.querySelector(".fa-fertig"), zahl = d.querySelector(".fa-zahl");

    var ergebnis = null, aktionDanach = null, erledigt, abgelehnt;
    var versprechen = new Promise(function (ja, nein) { erledigt = ja; abgelehnt = nein; });
    var fehler = null;

    // Vorschaubilder erst laden, wenn sie in die Nähe des sichtbaren Bereichs kommen
    var beobachter = wurzel.IntersectionObserver ? new wurzel.IntersectionObserver(function (treffer) {
      treffer.forEach(function (t) { if (t.isIntersecting) { beobachter.unobserve(t.target); bildLaden(t.target); } });
    }, { root: inhalt, rootMargin: "600px 0px" }) : null;
    function bildLaden(im) {
      var e = nachId[im.getAttribute("data-id")];
      if (!e) return;
      Promise.resolve().then(function () { return wahl.quelle.vorschau(e); }).then(function (adresse) {
        if (adresse && d.isConnected) im.src = mitZusatz(adresse, frisch[String(e.id)]);
      }).catch(function () { im.parentNode.classList.add("fa-fehlt"); });
    }
    // Foto-Infos (ab 1.11.0): je Foto einmal lesen und merken; nach „neuLaden“ und nach einem Fehler neu
    var infoGemerkt = Object.create(null), infosOffen = false;
    function infosVon(e) {
      var k = String(e.id);
      if (!infoGemerkt[k]) {
        var p = infoGemerkt[k] = Promise.resolve().then(function () { return inf.lesen(e); }).then(function (x) {
          var a = { name: e.name || "", bytes: e.bytes || 0 };
          if (x instanceof ArrayBuffer || x instanceof Uint8Array) return F.infosAusBytes(x, a);
          return wurzel.Blob && x instanceof wurzel.Blob ? F.infos(x, a) : x;
        }).then(function (x) {
          if (!x || typeof x !== "object") throw new Error("Die Foto-Infos lassen sich nicht lesen.");
          var i = Object.assign({}, x);
          if (!i.name) i.name = e.name || "";
          if (!i.bytes) i.bytes = e.bytes || null;
          if (!(i.breite > 0)) { i.breite = e.breite || null; i.hoehe = e.hoehe || null; }
          if (istVideo(e)) i.art = "video";
          i.zeitListe = datumVon(e) ? e.zeit : "";
          return i;
        });
        p.catch(function () { if (infoGemerkt[k] === p) delete infoGemerkt[k]; });
      }
      return infoGemerkt[k];
    }
    function infosZeigen(e) {
      if (!inf) return;
      var feld = gross.querySelector(".fa-gdaten"), k = gross.querySelector(".fa-ginfos");
      feld.hidden = !infosOffen; k.setAttribute("aria-expanded", infosOffen); k.classList.toggle("fa-an", infosOffen);
      if (!infosOffen) { feld.innerHTML = ""; return; }
      var stand = frisch[String(e.id)], da = function () { return infosOffen && grossOffen() && folge[gNr] === e && frisch[String(e.id)] === stand; };   // veraltete Antwort: nicht zeigen
      feld.innerHTML = '<p class="fa-infosatz">Wird gelesen …</p>';
      infosVon(e).then(function (i) {
        if (!da()) return;
        var satz = ""; try { satz = typeof inf.satz === "function" ? inf.satz(i) : ""; } catch (x) { satz = ""; }
        feld.innerHTML = infoHtml(F.infoZeilen(i, { ohneOrt: inf.ohneOrt }), satz); feld.scrollTop = 0;
      }, function (x) { if (da()) feld.innerHTML = infoHtml([], x && x.message ? x.message : "Die Foto-Infos lassen sich nicht lesen."); });
    }
    // 📍 im Raster (ab 1.11.0): nur sichtbare Kacheln, höchstens zwei Fotos gleichzeitig, und erst, wenn das Rollen kurz ruht
    var ortDa = Object.create(null), ortWartet = [], ortLaeuft = 0, ortUhr = 0;
    var ortAn = !!inf && (inf.ort === true || typeof inf.ort === "function") && !!wurzel.IntersectionObserver;
    var ortSeher = ortAn ? new wurzel.IntersectionObserver(function (treffer) {
      treffer.forEach(function (t) {
        var id = t.target.getAttribute("data-id"), i = ortWartet.indexOf(id);
        if (t.isIntersecting && i < 0 && !(id in ortDa)) ortWartet.push(id); else if (!t.isIntersecting && i >= 0) ortWartet.splice(i, 1);
      });
      ortSpaeter();
    }, { root: inhalt }) : null;
    function ortSpaeter() { wurzel.clearTimeout(ortUhr); ortUhr = wurzel.setTimeout(ortWeiter, 200); }
    function ortWeiter() {
      while (ortAn && d.isConnected && ortLaeuft < 2 && ortWartet.length) ortLesen(ortWartet.shift());
    }
    function ortLesen(id) {
      var e = nachId[id];
      if (!e || id in ortDa) return;
      var stand = frisch[id];
      ortLaeuft++; ortDa[id] = false;
      Promise.resolve().then(function () { return typeof inf.ort === "function" ? inf.ort(e) : infosVon(e).then(F.hatOrt); }).then(function (ja) {
        if (ja !== true || frisch[id] !== stand) return;   // inzwischen neu geladen: diese Antwort gilt nicht mehr
        ortDa[id] = true;
        Array.prototype.some.call(inhalt.querySelectorAll(".fa-bild"), function (k) {
          if (k.getAttribute("data-id") !== id) return false;
          if (!k.querySelector(".fa-ort")) {   // nur ergänzen, nicht neu zeichnen: Finger und Fokus bleiben auf der Kachel
            var h = doc.createElement("div"); h.innerHTML = kachelHtml(e);
            k.appendChild(h.querySelector(".fa-ort")); k.setAttribute("aria-label", h.firstChild.getAttribute("aria-label"));
          }
          return true;
        });
      }).catch(function () { /* ohne 📍 */ }).then(function () { ortLaeuft--; if (ortWartet.length) { wurzel.clearTimeout(ortUhr); ortUhr = wurzel.setTimeout(ortWeiter, rollt() ? 200 : 0); } });
    }
    var zuletztGerollt = 0;
    function rollt() { return Date.now() - zuletztGerollt < 200; }
    if (ortAn) inhalt.addEventListener("scroll", function () { zuletztGerollt = Date.now(); ortSpaeter(); }, { passive: true });
    // Weitere Tage zeichnen, wenn das Ende näher kommt
    var nachschub = wurzel.IntersectionObserver ? new wurzel.IntersectionObserver(function (treffer) {
      if (treffer.some(function (t) { return t.isIntersecting; })) zeichneBis(gezeichnet + TAGE_JE_SCHUB);
    }, { root: inhalt, rootMargin: "1200px 0px" }) : null;

    function tagHtml(g, nr) {
      var tk = tagKnopf(g.eintraege, auswahl, schonDa);
      return '<section class="fa-tag' + (imZeitraum(g.datum, wahl.von, wahl.bis) ? " fa-im-zeitraum" : "") + '" data-nr="' + nr + '"><div class="fa-tagkopf"><h3>' + esc(tagTitel(g.datum, heute)) +
        ' <span class="fa-tagzahl">' + g.eintraege.length + "</span></h3>" + tagBesteHtml(g, nr) + (bw ? "" : '<button type="button" class="fa-alle" data-nr="' + nr + '" aria-pressed="' + tk.keine + '"' + (tk.gesperrt ? " disabled" : "") + ">" +
        (tk.keine ? "Keine" : "Alle") + "</button>") + '</div><div class="fa-raster">' + g.eintraege.map(kachelHtml).join("") + "</div></section>";
    }
    function kachelHtml(e) {
      var an = auswahl.hat(e.id), v = istVideo(e), dauer = v ? dauerText(e.dauer) : "", b = sterneZeigen() ? sterneSicher(e) : null;
      var bText = !b ? "" : b.weg ? "abgelehnt" : b.s === 1 ? "1 Stern" : b.s ? b.s + " Sterne" : bw ? "unbewertet" : "";
      var mk = markierungVon(wahl.markierung, e), da = schonDa(e), ortZ = ortDa[String(e.id)] === true, name = [uhrzeit(e), e.name, dauer, bText, mk && mk.name, ortZ && "mit Ort", da && daText].filter(Boolean).join(", ");
      return '<button type="button" class="fa-bild' + (an ? " fa-an" : "") + (v ? " fa-video" : "") + (b && b.weg ? " fa-abgelehnt" : "") + (da ? " fa-schonda" : "") + '" data-id="' + esc(e.id) + '"' +
        (bw ? "" : ' aria-pressed="' + an + '" aria-description="Lange drücken: groß ansehen"') + ' aria-label="' + (v ? "Video" : "Foto") + (name ? " " + esc(name) : "") + (bw ? ". Bewerten" : "") + '">' +
        '<img alt="" data-id="' + esc(e.id) + '" decoding="async" draggable="false">' + (bw ? "" : '<span class="fa-haken" aria-hidden="true">✓</span>') +
        (v ? '<span class="fa-dauer" aria-hidden="true">▶' + (dauer ? " " + esc(dauer) : "") + "</span>" : "") +
        (b && (b.s || b.weg) ? '<span class="fa-sterne" aria-hidden="true">' + (b.weg ? "✕" : "★" + b.s) + "</span>" : "") +
        (mk ? '<span class="fa-mark" aria-hidden="true">' + esc(mk.text) + "</span>" : "") +
        (ortZ ? '<span class="fa-ort" aria-hidden="true">📍</span>' : "") +
        (da ? '<span class="fa-da" aria-hidden="true">✓ ' + esc(daText) + "</span>" : "") + "</button>";
    }
    // Eine Kachel nach dem Bewerten neu zeichnen (Bild bleibt, es wird nicht neu geladen)
    function kachelAuffrischen(e, neuLaden) {
      var alt = null;
      Array.prototype.some.call(inhalt.querySelectorAll(".fa-bild"), function (k) { if (k.getAttribute("data-id") === String(e.id)) { alt = k; return true; } return false; });
      if (!alt) return;
      var h = doc.createElement("div");
      h.innerHTML = kachelHtml(e);
      var k = h.firstChild, bildAlt = alt.querySelector("img"), bildNeu = k.querySelector("img");
      if (neuLaden) { if (bildAlt && bildAlt.getAttribute("src")) bildNeu.src = bildAlt.getAttribute("src"); bildLaden(bildNeu); }   // altes Bild, bis das neue da ist
      else if (bildAlt && bildAlt.getAttribute("src")) bildNeu.src = bildAlt.getAttribute("src");
      else if (beobachter) beobachter.observe(bildNeu); else bildLaden(bildNeu);
      if (alt.classList.contains("fa-fehlt") && !neuLaden) k.classList.add("fa-fehlt");
      alt.parentNode.replaceChild(k, alt);
      if (ortSeher) { ortSeher.unobserve(alt); ortSeher.observe(k); }
      var tag = k.closest ? k.closest(".fa-tag") : null;   // ab 1.7.0: neue Sterne können „★ Beste“ am Tag nötig machen
      if (tag) tagBesteAuffrischen(tag, +tag.getAttribute("data-nr"));
      if (tag && daFn) knopfAuffrischen(tag.querySelector(".fa-alle"), +tag.getAttribute("data-nr"));   // ab 1.9.0: nach einer Aktion kann das Foto schon da sein
    }
    function tagBesteAuffrischen(abschnitt, nr) {
      if (!besteAmTag() || !gruppen[nr]) return;
      var k = abschnitt.querySelector(".fa-tbeste"), soll = tagHatBeste(gruppen[nr]);
      if (soll && !k) {
        var h = doc.createElement("div"); h.innerHTML = tagBesteHtml(gruppen[nr], nr);
        var kopf = abschnitt.querySelector(".fa-tagkopf"), alle = kopf.querySelector(".fa-alle");
        kopf.insertBefore(h.firstChild, alle);
      } else if (!soll && k) k.remove();
    }
    function zeichneBis(n) {
      n = Math.min(n, gruppen.length);
      if (n <= gezeichnet) return;
      var ende = inhalt.querySelector(".fa-ende"), h = "";
      for (var i = gezeichnet; i < n; i++) h += tagHtml(gruppen[i], i);
      var halter = doc.createElement("div");
      halter.innerHTML = h;
      Array.prototype.slice.call(halter.children).forEach(function (abschnitt) {
        inhalt.insertBefore(abschnitt, ende);
        Array.prototype.forEach.call(abschnitt.querySelectorAll("img"), function (im) { if (beobachter) beobachter.observe(im); else bildLaden(im); });
        if (ortSeher) Array.prototype.forEach.call(abschnitt.querySelectorAll(".fa-bild"), function (k) { ortSeher.observe(k); });
      });
      gezeichnet = n;
      if (mass) hoehenSchaetzen();
      if (gezeichnet >= gruppen.length && ende) { if (nachschub) nachschub.disconnect(); ende.remove(); }
    }
    function zahlZeigen() {
      if (bw) { zahl.textContent = geaendert.length ? geaendert.length + " bewertet" : ""; return; }
      var n = auswahl.anzahl();
      zahl.textContent = n ? n + " gewählt" : "";
      fertig.disabled = !n;
      d.classList.toggle("fa-voll", auswahl.voll());
      gewKnopf();
    }
    // „✓ Gewählt (n)“: sichtbar, sobald etwas gewählt ist (oder der Filter an ist)
    function gewKnopf() {
      var k = leiste.querySelector(".fa-gew");
      if (!k) return;
      var n = auswahl.anzahl();
      k.textContent = "✓ " + n;
      k.setAttribute("aria-label", "Nur gewählte zeigen, " + n + " gewählt");
      k.hidden = !n && !nurGew;
      leiste.hidden = !Array.prototype.some.call(leiste.children, function (c) { return !c.hidden; });
    }
    // Deutliche Meldung unten im Fenster (ab 1.6.0), verschwindet nach einigen Sekunden
    var meldung = d.querySelector(".fa-meldung"), meldungUhr = 0;
    function melden(text) {
      wurzel.clearTimeout(meldungUhr);
      meldung.textContent = text; meldung.hidden = false;
      meldungUhr = wurzel.setTimeout(function () { meldung.hidden = true; }, 5000);
    }
    function tagAuffrischen(nr) {
      var abschnitt = inhalt.querySelector('.fa-tag[data-nr="' + nr + '"]');
      if (!abschnitt) return;
      Array.prototype.forEach.call(abschnitt.querySelectorAll(".fa-bild"), function (b) {
        var an = auswahl.hat(b.getAttribute("data-id"));
        b.classList.toggle("fa-an", an); b.setAttribute("aria-pressed", an);
      });
      knopfAuffrischen(abschnitt.querySelector(".fa-alle"), nr);
      tagBesteAuffrischen(abschnitt, nr);
    }
    function knopfAuffrischen(alle, nr) {
      if (!alle) return;
      var tk = tagKnopf(gruppen[nr].eintraege, auswahl, schonDa);
      alle.textContent = tk.keine ? "Keine" : "Alle"; alle.setAttribute("aria-pressed", tk.keine); alle.disabled = tk.gesperrt;
    }
    // Ist die Höchstzahl erreicht oder wieder frei, ändern sich auch die Knöpfe der anderen Tage
    function alleKnoepfe() {
      Array.prototype.forEach.call(inhalt.querySelectorAll(".fa-alle"), function (b) { knopfAuffrischen(b, +b.getAttribute("data-nr")); });
    }
    function zumZeitraum() {
      var nr = sprungziel(gruppen, wahl.von, wahl.bis);
      if (nr < 0) return false;
      zeichneBis(nr + TAGE_JE_SCHUB);
      var abschnitt = inhalt.querySelector('.fa-tag[data-nr="' + nr + '"]');
      rollenZu(abschnitt, false);
      return true;
    }
    // Die Höhe der Tage darüber steht erst fest, wenn sie gezeichnet sind (content-visibility: Tage außer Sicht gelten als 320 px hoch).
    // Deshalb messen, blättern und nachmessen, bis das Ziel einige Bildaufbauten lang ruhig liegt (ab 1.10.1, ab 1.10.2 höchstens 3 s).
    // Am PC gleicht Chrome das selbst aus (Scroll-Anchoring), die Android-WebView nicht zuverlässig. Rollt oder tippt der Nutzer
    // selbst, hört das Nachmessen sofort auf.
    // Ab 1.10.2 stimmt die Schätzung gleich: Übersprungen wird nur das Raster (CSS), die Überschrift des Tags ist immer echt. An einem
    // Raster einmal Kachel, Spalten und Abstand messen, dann bekommt jedes Raster die Höhe aus seiner Fotozahl. Auf langsamen Handys
    // reichte das Nachmessen allein nicht (Imagicruise 0.1.319)
    var mass = null;
    function messen() {
      var raster = inhalt.querySelector(".fa-raster"), kachel = raster && raster.querySelector(".fa-bild");
      if (!kachel || !wurzel.getComputedStyle) return null;
      var alt0 = raster.style.contentVisibility, m = null;
      raster.style.contentVisibility = "visible";
      var st = wurzel.getComputedStyle(raster), kh = kachel.getBoundingClientRect().height;
      var spalten = String(st.gridTemplateColumns).split(" ").filter(function (x) { return x && x !== "none"; }).length;
      if (kh > 0 && spalten > 0) m = { kh: kh, abstand: parseFloat(st.rowGap) || 0, spalten: spalten, breite: inhalt.clientWidth };
      raster.style.contentVisibility = alt0 || "";
      return m;
    }
    function hoehenSchaetzen() {
      if (!mass || mass.breite !== inhalt.clientWidth) mass = messen();
      if (!mass) return;
      Array.prototype.forEach.call(inhalt.querySelectorAll(".fa-raster"), function (raster) {
        var reihen = Math.ceil(raster.children.length / mass.spalten);
        raster.style.containIntrinsicSize = "auto " + (Math.round((reihen * mass.kh + Math.max(0, reihen - 1) * mass.abstand) * 10) / 10) + "px";
      });
    }
    var folgen = 0;
    function rollenStopp() { folgen++; }
    // oben (freiwillig): das oberste Bild, das auch zu sehen sein soll. Passt alles von oben bis ziel ins Bild, kommt es gemeinsam
    // in die Mitte; sonst steht ziel unten und darüber so viel wie möglich
    function rollenZu(ziel, mittig, oben) {
      var lauf = ++folgen, ruhig = 0, beginn = Date.now();
      hoehenSchaetzen();
      var hin = function () {
        if (!ziel || !d.isConnected || !ziel.isConnected) return 0;
        var z = ziel.getBoundingClientRect(), i = inhalt.getBoundingClientRect(), vorher = inhalt.scrollTop, o = oben && oben.isConnected ? oben.getBoundingClientRect().top : z.top;
        if (o > z.top) o = z.top;
        var hoehe = z.bottom - o, rand = Math.min(8, i.height / 20);
        inhalt.scrollTop += !mittig ? z.top - i.top : hoehe <= i.height - 2 * rand ? o - i.top - (i.height - hoehe) / 2 : z.bottom - i.bottom + rand;
        return Math.abs(inhalt.scrollTop - vorher);
      };
      hin();
      if (!wurzel.requestAnimationFrame) return;
      var schritt = function () {
        if (lauf !== folgen || !d.open) return;
        ruhig = hin() < 1 ? ruhig + 1 : 0;
        if (ruhig < 6 && Date.now() - beginn < 3000) wurzel.requestAnimationFrame(schritt);
      };
      wurzel.requestAnimationFrame(schritt);
    }
    ["pointerdown", "wheel", "touchstart", "keydown"].forEach(function (art0) { inhalt.addEventListener(art0, rollenStopp, { passive: true }); });
    // Vorauswahl (ab 1.10.0): vor dem ersten Zeichnen setzen, danach zum frühesten Bild rollen. Die neuesten stehen oben: Passen alle
    // vorgewählten ins Bild, kommen sie gemeinsam in die Mitte, sonst steht das früheste unten und darüber so viele wie möglich (ab 1.10.1)
    var vorErstes = null, vorMeldung = "";
    function vorwaehlen() {
      if (bw || typeof wahl.vorgewaehlt !== "function") return;
      var v = vorwahl(gezeigte(), wahl.vorgewaehlt, schonDa), n = auswahl.setzen(v.eintraege.map(function (e) { return e.id; }), true);
      if (n) vorErstes = v.eintraege[0];
      if (n < v.eintraege.length || (wahl.vorgewaehltText != null && String(wahl.vorgewaehltText).trim())) vorMeldung = vorwahlText(v.eintraege, v.schon, n, wahl.vorgewaehltText, art);
    }
    function zurVorwahl() {
      if (!vorErstes) return false;
      var nr = -1, id = String(vorErstes.id);
      gruppen.some(function (g, i) { if (g.eintraege.indexOf(vorErstes) < 0) return false; nr = i; return true; });
      zeichneBis(nr + TAGE_JE_SCHUB);
      rollenZu(Array.prototype.filter.call(inhalt.querySelectorAll(".fa-bild"), function (k) { return k.getAttribute("data-id") === id; })[0], true, inhalt.querySelector(".fa-bild.fa-an"));
      return true;
    }
    function leisteZeigen() {
      var h = "";
      if (mitVideos) h += '<span class="fa-filter" role="group" aria-label="Zeigen">' + [["alle", "Alle"], ["foto", "Fotos"], ["video", "Videos"]].map(function (f) {
        var an = !nurGew && art === f[0];
        return '<button type="button" class="fa-art' + (an ? " fa-art-an" : "") + '" data-art="' + f[0] + '" aria-pressed="' + an + '">' + f[1] + "</button>"; }).join("") + "</span>";
      if (sterneFn) h += '<span class="fa-filter fa-bw" role="group" aria-label="Bewertung">' + [["alle", "Alle"], ["beste", "ab " + ab + " ★"], ["unbewertet", "ohne ★"]].map(function (f) {
        var an = !nurGew && bwFilter === f[0];
        return '<button type="button" class="fa-bwf' + (an ? " fa-art-an" : "") + '" data-bw="' + f[0] + '" aria-pressed="' + an + '"' + (f[0] === "beste" ? ' aria-label="ab ' + ab + ' Sternen"' : f[0] === "unbewertet" ? ' aria-label="ohne Sterne"' : "") + ">" + f[1] + "</button>"; }).join("") + "</span>";
      if (!bw) h += '<button type="button" class="fa-gew" aria-pressed="' + nurGew + '">✓ Gewählt</button>';
      if (sterneFn && besteMoeglich() && besteArt !== "tag" && (gruppen.length || nurGew)) h += '<button type="button" class="fa-beste">Beste wählen</button>';
      if (hatZeitraum && gruppen.length) h += sprungziel(gruppen, wahl.von, wahl.bis) >= 0
        ? '<button type="button" class="fa-sprung">Zum Zeitraum ' + esc(zeitraumText(wahl.von, wahl.bis)) + "</button>"
        : '<span class="fa-leise">Keine Fotos vom ' + esc(zeitraumText(wahl.von, wahl.bis)) + " gefunden.</span>";
      if (wahl.weitere && wahl.weitere.text) h += '<button type="button" class="fa-weitere">' + esc(wahl.weitere.text) + "</button>";
      leiste.innerHTML = h;
      leiste.hidden = !h;
      var gk = leiste.querySelector(".fa-gew");
      if (gk) gk.classList.toggle("fa-art-an", nurGew);
      gewKnopf();
    }

    // Raster neu aufbauen (beim Öffnen und nach einem Wechsel des Filters); die Auswahl bleibt dabei erhalten
    function gezeigte() {   // was die Filter gerade zeigen
      var grund = filtern(nurGew ? nurGewaehlte(eintraege, auswahl) : eintraege, art);
      return sterneFn ? nachSternen(grund, bwFilter, sterneRoh, ab) : grund;
    }
    function neuZeichnen() {
      gruppen = gruppieren(gezeigte());
      gezeichnet = 0;
      if (beobachter) beobachter.disconnect();
      if (nachschub) nachschub.disconnect();
      if (ortSeher) { ortSeher.disconnect(); ortWartet = []; }
      leisteZeigen();
      inhalt.scrollTop = 0;
      if (!gruppen.length) { inhalt.innerHTML = '<p class="fa-hinweis">' + (nurGew ? "Noch nichts gewählt." : bwFilter === "beste" ? "Keine Fotos mit mindestens " + ab + " Sternen." : bwFilter === "unbewertet" ? "Alle Fotos sind bewertet." : art === "video" ? "Keine Videos gefunden." : "Keine Fotos gefunden.") + "</p>"; return; }
      inhalt.innerHTML = '<div class="fa-ende" aria-hidden="true"></div>';
      if (nachschub) nachschub.observe(inhalt.querySelector(".fa-ende"));
      zeichneBis(nachschub ? TAGE_JE_SCHUB : gruppen.length);
    }

    // ---- Bewerten (ab 1.4.0): große Ansicht mit der Sterne-Leiste ----
    var gross = d.querySelector(".fa-gross"), folge = [], gNr = -1, gLeiste = null, gWeiter = 0, gBildNr = 0;
    function grossOffen() { return !!gross && !gross.hidden; }
    function grossZeigen(nr) {
      if (nr < 0 || nr >= folge.length) return;
      gNr = nr;
      var e = folge[nr], b = sterneRoh(e), info = [tagTitel(datumVon(e), heute), uhrzeit(e)].filter(Boolean).join(", ");
      gross.querySelector(".fa-gzahl").textContent = (nr + 1) + " von " + folge.length;
      gross.querySelector(".fa-ginfo").textContent = info || e.name || "";
      gross.querySelector(".fa-gvor").disabled = nr === 0;
      gross.querySelector(".fa-gnach").disabled = nr === folge.length - 1;
      if (bw) gLeiste.setzen(b); else grossKnoepfe(e);
      if (schonDa(e)) gross.querySelector(".fa-ginfo").textContent += " · ✓ " + daText;   // ab 1.9.0
      aktionenZeigen(e);
      infosZeigen(e);
      var im = gross.querySelector(".fa-gbild"), meins = ++gBildNr;
      im.removeAttribute("src"); im.setAttribute("alt", (istVideo(e) ? "Video" : "Foto") + (info ? " vom " + info : "") + (schonDa(e) ? ", " + daText : ""));
      var laden = function (x) { return Promise.resolve().then(function () { return bw && typeof bw.bild === "function" ? bw.bild(x) : typeof wahl.bild === "function" ? wahl.bild(x) : wahl.quelle.vorschau(x); }); };
      laden(e).then(function (adresse) { if (meins === gBildNr && adresse && d.isConnected) im.src = mitZusatz(adresse, frisch[String(e.id)]); }).catch(function () {
        if (meins === gBildNr) gross.querySelector(".fa-ginfo").textContent = "Dieses Foto lässt sich nicht anzeigen.";
      });
      if (folge[nr + 1]) laden(folge[nr + 1]).then(function (a) { if (a && wurzel.Image) new wurzel.Image().src = a; }).catch(function () { });
    }
    // Auswahl-Modus (ab 1.5.0): Sterne in der Infozeile, „Auswählen“ / „✓ Ausgewählt“, „★ … bewerten“ (nicht bei Videos)
    function grossKnoepfe(e) {
      var b = sterneZeigen() ? sterneSicher(e) : null, an = auswahl.hat(e.id), w = gross.querySelector(".fa-gwahl"), l = gross.querySelector(".fa-glassen");
      if (b && (b.s || b.weg)) gross.querySelector(".fa-ginfo").textContent += " · " + (b.weg ? "✕ abgelehnt" : "★".repeat(b.s) + " " + (b.s === 1 ? "1 Stern" : b.s + " Sterne"));
      w.textContent = an ? "✓ Ausgewählt" : "Auswählen"; w.setAttribute("aria-pressed", an); w.classList.toggle("fa-an", an);
      if (l) { if (istVideo(e) || laeuft["l|" + e.id]) fokusParken(l); l.hidden = istVideo(e); l.disabled = !!laeuft["l|" + e.id]; }
    }
    // eigene Knöpfe (ab 1.8.0, beide Modi): wenn() je Foto, gesperrt solange die Aktion für dieses Foto läuft
    function aktionenZeigen(e) {
      Array.prototype.forEach.call(gross.querySelectorAll(".fa-gaktion"), function (k) {
        var nr = +k.getAttribute("data-k"), a = aktionen[nr], zeigen = true, grau = false, an = null;
        if (typeof a.wenn === "function") { try { zeigen = !!a.wenn(e); } catch (x) { zeigen = false; } }
        if (typeof a.gesperrt === "function") { try { grau = !!a.gesperrt(e); } catch (x) { grau = true; } }   // ab 1.8.0: grau statt weg
        if (typeof a.gedrueckt === "function") { try { an = !!a.gedrueckt(e); } catch (x) { an = false; } }     // ab 1.8.0: Schalter
        var aus = !zeigen || grau || !!laeuft[nr + "|" + e.id];
        if (aus) fokusParken(k);   // wird ein Knopf mit Fokus grau oder unsichtbar: Fokus auf die große Ansicht (Pfeile blättern weiter)
        k.hidden = !zeigen; k.disabled = grau || !!laeuft[nr + "|" + e.id];
        if (an === null) k.removeAttribute("aria-pressed"); else k.setAttribute("aria-pressed", an ? "true" : "false");
        k.classList.toggle("fa-an", an === true);
      });
    }
    // Ein Knopf, der gesperrt wird, verliert den Fokus: solange auf die große Ansicht legen (Pfeile blättern weiter), danach zurück
    function fokusParken(knopf) {
      if (doc.activeElement !== knopf) return false;
      if (!gross.hasAttribute("tabindex")) gross.setAttribute("tabindex", "-1");
      try { gross.focus({ preventScroll: true }); } catch (x) { /* ohne */ }
      return true;
    }
    function fokusZurueck(knopf, geparkt) {
      if (geparkt && doc.activeElement === gross && !knopf.hidden && !knopf.disabled && grossOffen()) { try { knopf.focus({ preventScroll: true }); } catch (x) { /* ohne */ } }
    }
    // eigene Knöpfe der App (ab 1.8.0): gesperrt bis zur Antwort; { neuLaden: true } holt großes Bild und Vorschaubild neu
    function aktionAusfuehren(knopf) {
      var nr = +knopf.getAttribute("data-k"), a = aktionen[nr], e = folge[gNr], schluessel = nr + "|" + (e && e.id);
      if (!a || !e || knopf.disabled || laeuft[schluessel]) return;
      laeuft[schluessel] = true;
      var geparkt = fokusParken(knopf);
      knopf.disabled = true;
      Promise.resolve().then(function () { return a.aktion(e); }).then(function (antwort) {
        delete laeuft[schluessel];
        if (!d.isConnected) return;
        var neuLaden = !!(antwort && typeof antwort === "object" && antwort.neuLaden);
        if (neuLaden) { frisch[String(e.id)] = (frisch[String(e.id)] || 0) + 1; delete infoGemerkt[String(e.id)]; delete ortDa[String(e.id)]; }
        delete daGemerkt[String(e.id)];
        kachelAuffrischen(e, neuLaden);   // auch die Markierung kann sich geändert haben
        if (grossOffen() && folge[gNr] === e) { grossZeigen(gNr); fokusZurueck(knopf, geparkt); }   // sonst: beim Zurückblättern zeigt aktionenZeigen den Stand
      }, function (x) {
        delete laeuft[schluessel];
        if (!d.isConnected) return;
        if (grossOffen() && folge[gNr] === e) { aktionenZeigen(e); fokusZurueck(knopf, geparkt); gross.querySelector(".fa-ginfo").textContent = x && x.message ? x.message : "Das hat nicht geklappt."; }
      });
    }
    function bewertenLassen() {
      var e = folge[gNr], nrJetzt = gNr, l = gross.querySelector(".fa-glassen"), schluessel = "l|" + (e && e.id);
      if (!e || !bl || laeuft[schluessel]) return;
      laeuft[schluessel] = true;
      var geparkt = fokusParken(l);
      l.disabled = true;
      Promise.resolve().then(function () { return bl.aktion(e); }).then(function (b) {
        delete laeuft[schluessel];
        if (!d.isConnected) return;
        if (b && typeof b === "object") { neu[String(e.id)] = b; kachelAuffrischen(e); }
        if (grossOffen() && folge[gNr] === e) { grossZeigen(gNr); fokusZurueck(l, geparkt); }
      }, function (x) {
        delete laeuft[schluessel];
        if (!d.isConnected) return;
        if (grossOffen() && folge[gNr] === e) { l.disabled = false; fokusZurueck(l, geparkt); gross.querySelector(".fa-ginfo").textContent = x && x.message ? x.message : "Das Bewerten hat nicht geklappt."; }
      });
    }
    function grossOeffnen(nr) {
      folge = []; gruppen.forEach(function (g) { folge = folge.concat(g.eintraege); });   // feste Reihenfolge, solange die Ansicht offen ist
      if (bw && !gLeiste) gLeiste = B.leiste(gross.querySelector(".fa-gleiste"), { aenderung: bewertet });
      gross.hidden = false;
      grossZeigen(nr);
      var zu = gross.querySelector(".fa-gzu");
      if (zu.focus) zu.focus();
    }
    function grossSchliessen() {
      wurzel.clearTimeout(gWeiter);
      gross.hidden = true;
      var e = folge[gNr];
      if (!e) return;
      Array.prototype.some.call(inhalt.querySelectorAll(".fa-bild"), function (k) {
        if (k.getAttribute("data-id") !== String(e.id)) return false;
        if (k.scrollIntoView) k.scrollIntoView({ block: "nearest" });
        if (k.focus) k.focus();
        return true;
      });
    }
    function blaettern(schritt) {
      wurzel.clearTimeout(gWeiter);
      var nr = gNr + schritt;
      if (nr >= 0 && nr < folge.length) grossZeigen(nr);
    }
    // Erst speichern, dann gilt die Bewertung (Kachel, Ergebnis) und es geht weiter. Klappt das Speichern nicht (z. B. Foto
    // inzwischen gelöscht), bleibt die Ansicht beim Foto, die Sterne springen zurück und es steht da, warum.
    function bewertet(b) {
      var e = folge[gNr], nrJetzt = gNr;
      if (!e) return;
      wurzel.clearTimeout(gWeiter);
      Promise.resolve().then(function () { return bw.speichern(e, b); }).then(function () {
        if (!d.isConnected) return;
        neu[String(e.id)] = b;
        geaendert = geaendert.filter(function (x) { return String(x.eintrag.id) !== String(e.id); });
        geaendert.push({ eintrag: e, bewertung: b });
        kachelAuffrischen(e); zahlZeigen();
        if (gNr !== nrJetzt || (!b.sterne && !b.abgelehnt)) return;   // inzwischen geblättert oder zurückgenommen: hier bleiben
        if (bw.einzeln) { gWeiter = wurzel.setTimeout(function () { ergebnis = geaendert; d.close(); }, 400); return; }
        if (bw.weiter === false) return;
        gWeiter = wurzel.setTimeout(function () {
          if (gNr < folge.length - 1) grossZeigen(gNr + 1);
          else gross.querySelector(".fa-ginfo").textContent = "Das war das letzte Foto.";
        }, 400);
      }, function (x) {
        if (!d.isConnected) return;
        if (gNr === nrJetzt) gLeiste.setzen(sterneRoh(e));
        gross.querySelector(".fa-ginfo").textContent = "Nicht gespeichert: " + (x && x.message ? x.message : "Die Bewertung konnte nicht gespeichert werden.");
      });
    }
    if (gross) {
      // Wischen nach links: nächstes Foto, nach rechts: voriges
      var wisch = null;
      gross.querySelector(".fa-gbuehne").addEventListener("pointerdown", function (e) { wisch = { x: e.clientX, y: e.clientY }; });
      gross.querySelector(".fa-gbuehne").addEventListener("pointerup", function (e) {
        if (!wisch) return;
        var dx = e.clientX - wisch.x, dy = e.clientY - wisch.y;
        wisch = null;
        if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) blaettern(dx < 0 ? 1 : -1);
      });
      d.addEventListener("keydown", function (e) {
        if (!grossOffen()) return;
        if (e.key === "ArrowRight") { e.preventDefault(); blaettern(1); }
        else if (e.key === "ArrowLeft") { e.preventDefault(); blaettern(-1); }
        else if (bw) gLeiste.taste(e);
      });
      // Esc schließt erst die große Ansicht (außer beim Bewerten eines einzelnen Fotos)
      d.addEventListener("cancel", function (e) { if (grossOffen() && !(bw && bw.einzeln)) { e.preventDefault(); grossSchliessen(); } });
    }
    // Lange drücken (ab 1.5.0, nur im Auswahl-Modus): das Foto groß öffnen; der Tipp danach wählt nicht aus
    var halten = null, gehalten = false;
    if (!bw) {
      inhalt.addEventListener("pointerdown", function (ereignis) {
        var k = ereignis.target.closest ? ereignis.target.closest(".fa-bild") : null;
        if (!k || ereignis.button > 0) return;
        gehalten = false;
        halten = { x: ereignis.clientX, y: ereignis.clientY, uhr: wurzel.setTimeout(function () {
          halten = null; gehalten = true;
          var id0 = k.getAttribute("data-id"), nr0 = -1;
          if (!gruppen.some(function (g) { return g.eintraege.some(function (e) { nr0++; return String(e.id) === id0; }); })) return;
          grossOeffnen(nr0);
        }, 500) };
      });
      var loslassen = function () { if (halten) { wurzel.clearTimeout(halten.uhr); halten = null; } };
      inhalt.addEventListener("pointermove", function (ereignis) { if (halten && Math.abs(ereignis.clientX - halten.x) + Math.abs(ereignis.clientY - halten.y) > 12) loslassen(); });
      inhalt.addEventListener("pointerup", loslassen);
      inhalt.addEventListener("pointercancel", loslassen);
      inhalt.addEventListener("scroll", loslassen, { passive: true });
      inhalt.addEventListener("contextmenu", function (ereignis) { if (ereignis.target.closest && ereignis.target.closest(".fa-bild")) ereignis.preventDefault(); });
    }
    offen = function () {
      if (grossOffen() && !(bw && bw.einzeln)) grossSchliessen();
      else if (d.open) { if (bw) ergebnis = geaendert; d.close(); }
      return true;
    };

    d.addEventListener("click", function (ereignis) {
      var el = ereignis.target.closest ? ereignis.target.closest("button") : null;
      if (!el || !d.contains(el)) return;
      if (gehalten && el.classList.contains("fa-bild")) { gehalten = false; return; }   // Ende eines langen Drucks: nicht auswählen
      if (bw && el.classList.contains("fa-bild")) {
        var id0 = el.getAttribute("data-id"), nr0 = -1;
        gruppen.some(function (g) { return g.eintraege.some(function (e) { nr0++; return String(e.id) === id0; }); });
        grossOeffnen(nr0);
      } else if (el.classList.contains("fa-gzu")) { if (bw && bw.einzeln) { ergebnis = geaendert; d.close(); } else grossSchliessen(); }
      else if (el.classList.contains("fa-glassen")) bewertenLassen();
      else if (el.classList.contains("fa-ginfos")) { infosOffen = !infosOffen; infosZeigen(folge[gNr]); }   // bleibt beim Blättern offen
      else if (el.classList.contains("fa-gaktion")) aktionAusfuehren(el);
      else if (el.classList.contains("fa-gwahl")) {
        var eg = folge[gNr], warG = auswahl.hat(eg.id), istG = auswahl.umschalten(eg.id);
        if (!warG && !istG) { gross.querySelector(".fa-ginfo").textContent = "Höchstens " + wahl.hoechstens + " Fotos"; return; }
        Array.prototype.forEach.call(inhalt.querySelectorAll(".fa-tag"), function (t) { tagAuffrischen(+t.getAttribute("data-nr")); });
        alleKnoepfe(); zahlZeigen(); grossZeigen(gNr);
      }
      else if (el.classList.contains("fa-gvor")) blaettern(-1);
      else if (el.classList.contains("fa-gnach")) blaettern(1);
      else if (el.classList.contains("fa-bild")) {
        var id = el.getAttribute("data-id"), war = auswahl.hat(id), ist = auswahl.umschalten(id);
        if (!war && !ist) { zahl.textContent = "Höchstens " + wahl.hoechstens + " Fotos"; return; }
        tagAuffrischen(+el.closest(".fa-tag").getAttribute("data-nr"));
        alleKnoepfe(); zahlZeigen();
      } else if (el.classList.contains("fa-alle")) {
        var nr = +el.getAttribute("data-nr"), tk = tagKnopf(gruppen[nr].eintraege, auswahl, schonDa), weg = tk.keine;
        auswahl.setzen(weg ? tk.ids : tk.offen, !weg);   // „Keine“ nimmt auch einzeln gewählte, schon geholte Fotos zurück
        tagAuffrischen(nr); alleKnoepfe(); zahlZeigen();
        if (!weg && auswahl.voll() && !auswahl.alleAn(tk.offen)) zahl.textContent = auswahl.anzahl() + " gewählt · höchstens " + wahl.hoechstens;
      } else if (el.classList.contains("fa-art")) { if (art !== el.getAttribute("data-art") || nurGew) { art = el.getAttribute("data-art"); nurGew = false; neuZeichnen(); zumZeitraum(); } }
      else if (el.classList.contains("fa-bwf")) { if (bwFilter !== el.getAttribute("data-bw") || nurGew) { bwFilter = el.getAttribute("data-bw"); nurGew = false; neuZeichnen(); zumZeitraum(); } }
      else if (el.classList.contains("fa-gew")) {
        // „✓ Gewählt“: nur die gewählten zeigen (alle, unabhängig von den anderen Filtern), nochmal antippen zeigt wieder alles
        nurGew = !nurGew;
        if (nurGew) { art = "alle"; bwFilter = "alle"; }
        neuZeichnen(); if (!nurGew) zumZeitraum();
      }
      else if (el.classList.contains("fa-tbeste")) {
        // ab 1.7.0: „★ Beste“ eines Tages – die Besten nur dieses Tages kommen dazu; die Ansicht bleibt (sie stehen direkt darunter)
        var nrT = +el.getAttribute("data-nr"), gT = gruppen[nrT];
        if (!gT) return;
        var bestT = besteVon(gT.eintraege), vorT = auswahl.anzahl();
        auswahl.setzen(bestT.map(function (e) { return e.id; }), true);
        var dazuT = auswahl.anzahl() - vorT, vonT = gT.datum === heute ? "von heute" : gT.datum === tagDavor(heute) ? "von gestern" : "dieses Tages";
        tagAuffrischen(nrT); alleKnoepfe(); zahlZeigen();
        if (!bestT.length) { melden(keinBestes(gT.eintraege, besteGrenze()) + " " + vonT + " hat " + besteGrenze() + " oder mehr Sterne."); return; }
        var textT = dazuT === 1 ? "1 bestes Foto " + vonT + " dazugenommen." : dazuT ? dazuT + " beste Fotos " + vonT + " dazugenommen." : "Die besten Fotos " + vonT + " waren schon gewählt.";
        if (dazuT < bestT.length && auswahl.voll()) textT += " Mehr als " + wahl.hoechstens + " gehen nicht.";
        melden(textT);
      }
      else if (el.classList.contains("fa-beste")) {
        // „Beste wählen“: die Besten der gezeigten Fotos (Regel aus dem Baustein „bewertung“) kommen zur Auswahl dazu
        var bst = wahl.beste || {}, sichtbar = [];
        gruppen.forEach(function (g) { sichtbar = sichtbar.concat(g.eintraege); });
        var besten = wurzel.ImagicosmosBewertung.beste(sichtbar.filter(nichtDa), { bewertung: function (e) { var x = sterneSicher(e); return { sterne: x.s, abgelehnt: x.weg }; },
          ort: bst.ort, proTag: bst.proTag, ab: bst.ab || ab });
        var vorher = auswahl.anzahl();
        auswahl.setzen(besten.map(function (e) { return e.id; }), true);
        var dazu = auswahl.anzahl() - vorher, grenze = bst.ab || ab;
        if (!besten.length) { zahlZeigen(); melden(keinBestes(sichtbar, grenze) + " hat " + grenze + " oder mehr Sterne."); return; }
        // ab 1.6.0: gleich alle gewählten zeigen, damit man sieht, was dazukam (auch Fotos weit unten)
        nurGew = true; art = "alle"; bwFilter = "alle";
        neuZeichnen(); zahlZeigen();
        var text = dazu === 1 ? "1 bestes Foto dazugenommen." : dazu ? dazu + " beste Fotos dazugenommen." : "Die besten Fotos waren schon gewählt.";
        if (dazu < besten.length && auswahl.voll()) text += " Mehr als " + wahl.hoechstens + " gehen nicht.";
        melden(text + " Hier stehen alle gewählten, „Alle“ zeigt wieder alles.");
      }
      else if (el.classList.contains("fa-sprung")) zumZeitraum();
      else if (el.classList.contains("fa-weitere")) { aktionDanach = wahl.weitere.aktion; d.close(); }
      else if (el.classList.contains("fa-zu")) { if (bw) ergebnis = geaendert; d.close(); }
      else if (el.classList.contains("fa-fertig")) { ergebnis = bw ? geaendert : gewaehlte(eintraege, auswahl); d.close(); }
    });
    d.addEventListener("close", function () {
      wurzel.clearTimeout(gWeiter);
      if (halten) wurzel.clearTimeout(halten.uhr);
      offen = null;
      if (bw && !ergebnis) ergebnis = geaendert;   // z. B. Esc: Bewertetes ist schon gespeichert
      if (beobachter) beobachter.disconnect();
      if (nachschub) nachschub.disconnect();
      if (ortSeher) { ortSeher.disconnect(); wurzel.clearTimeout(ortUhr); }
      d.remove();
      if (fehler) { abgelehnt(fehler); return; }
      erledigt(ergebnis);
      // erst nachdem die App das Ergebnis (null) bekommen hat
      if (typeof aktionDanach === "function") wurzel.setTimeout(aktionDanach, 0);
    });

    d.showModal();
    Promise.resolve().then(function () { return wahl.quelle.liste(); }).then(function (liste) {
      if (!d.isConnected) return;
      eintraege = (liste || []).filter(function (e) { return e && e.id != null && e.id !== ""; });
      eintraege.forEach(function (e) { nachId[String(e.id)] = e; });
      mitVideos = eintraege.some(istVideo);
      if (!mitVideos) art = "alle";
      vorwaehlen();
      neuZeichnen();
      zahlZeigen();
      if (bw && bw.start != null && bw.start !== "") {
        // gleich groß öffnen: zuerst im gezeigten Filter suchen, sonst alle zeigen
        var flach = [];
        gruppen.forEach(function (g) { flach = flach.concat(g.eintraege); });
        var nr = startNr(flach, bw.start);
        if (nr < 0 && bw.start !== "erstes" && (bwFilter !== "alle" || art !== "alle")) {
          bwFilter = "alle"; art = "alle"; neuZeichnen();
          flach = []; gruppen.forEach(function (g) { flach = flach.concat(g.eintraege); });
          nr = startNr(flach, bw.start);
        }
        if (nr >= 0) { grossOeffnen(nr); return; }
      }
      if (!zurVorwahl()) zumZeitraum();
      if (vorMeldung) melden(vorMeldung);
    }).catch(function (e) {
      fehler = e instanceof Error ? e : new Error("Die Fotos konnten nicht gelesen werden.");
      if (d.open) d.close(); else abgelehnt(fehler);
    });
    return versprechen;
  }

  var api = { VERSION: VERSION, oeffnen: oeffnen, gruppieren: gruppieren, tagTitel: tagTitel, zeitraumText: zeitraumText,
              sprungziel: sprungziel, neueAuswahl: neueAuswahl, gewaehlte: gewaehlte, filtern: filtern, dauerText: dauerText,
              nachSternen: nachSternen, nurGewaehlte: nurGewaehlte, startNr: startNr, zurueck: zurueck,
              mitZusatz: mitZusatz, markierungVon: markierungVon, istSchonDa: istSchonDa, tagKnopf: tagKnopf,
              vorwahl: vorwahl, vorwahlText: vorwahlText, infoHtml: infoHtml };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  wurzel.ImagicosmosFotoAuswahl = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
