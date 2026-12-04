// Baustein „bewertung“ – Fotos mit 1–5 Sternen bewerten. Quelle: Repo imagicosmos/bausteine, bewertung/bewertung.js.
// In den Apps eine Kopie: NICHT VON HAND ÄNDERN, Fehler im Repo bausteine beheben und neu einbauen.
//
// Eine Bewertung ist { sterne: 0–5, abgelehnt: true/false, geaendert: "2026-11-29T08:55:00.000Z" }.
// 0 Sterne und nicht abgelehnt heißt „unbewertet“. Sterne und „abgelehnt“ schließen sich aus.
//
// Enthalten: Rechenteile (prüfen, setzen, Tasten, zusammenführen, filtern, „die Besten“), laufen auch unter Node.js,
// und die Sterne-Leiste für den Browser (leiste). Gestaltung in bewertung.css, Farben vom Baustein „design“.
// Woher die Fotos kommen und wo die Bewertungen gespeichert werden, entscheidet die App. Ohne fremden Code.
(function (wurzel) {
  "use strict";

  var VERSION = "1.0.0";

  function leer() { return { sterne: 0, abgelehnt: false, geaendert: "" }; }

  // Beliebige Angabe → saubere Bewertung. Erlaubt auch eine bloße Zahl (Sterne). Unbrauchbares → unbewertet.
  function pruefen(b) {
    if (typeof b === "number") b = { sterne: b };
    if (!b || typeof b !== "object") return leer();
    var s = Math.round(+b.sterne);
    s = s >= 1 && s <= 5 ? s : 0;
    var weg = b.abgelehnt === true || b.abgelehnt === 1 || b.abgelehnt === "1";
    return { sterne: weg ? 0 : s, abgelehnt: weg, geaendert: typeof b.geaendert === "string" ? b.geaendert : "" };
  }
  function istBewertet(b) { b = pruefen(b); return b.abgelehnt || b.sterne > 0; }
  function gleich(a, b) { a = pruefen(a); b = pruefen(b); return a.sterne === b.sterne && a.abgelehnt === b.abgelehnt; }

  function jetztText(jetzt) { return (jetzt instanceof Date ? jetzt : new Date()).toISOString(); }

  // Neue Bewertung aus der alten und einer Änderung { sterne } oder { abgelehnt }. geaendert = jetzt.
  // Sterne setzen hebt „abgelehnt“ auf; „abgelehnt“ setzt die Sterne auf 0.
  function setzen(alt, aenderung, jetzt) {
    var b = pruefen(alt);
    aenderung = aenderung || {};
    if ("sterne" in aenderung) { var s = pruefen({ sterne: aenderung.sterne }).sterne; b.sterne = s; if (s) b.abgelehnt = false; }
    if ("abgelehnt" in aenderung) { b.abgelehnt = !!aenderung.abgelehnt; if (b.abgelehnt) b.sterne = 0; }
    b.geaendert = jetztText(jetzt);
    return b;
  }

  // Antippen: derselbe Stern nochmal nimmt die Sterne zurück, „abgelehnt“ nochmal hebt es auf.
  function antippen(alt, was, jetzt) {
    var b = pruefen(alt);
    if (was === "abgelehnt") return setzen(b, { abgelehnt: !b.abgelehnt }, jetzt);
    var s = pruefen({ sterne: was }).sterne;
    return setzen(b, { sterne: b.sterne === s ? 0 : s }, jetzt);
  }

  // Taste am PC → Änderung oder null. 1–5 Sterne, 0 keine, X abgelehnt (umschalten). Mit Strg/Alt/Meta: nichts.
  function ausTaste(ereignis, alt, jetzt) {
    if (!ereignis || ereignis.ctrlKey || ereignis.altKey || ereignis.metaKey) return null;
    var k = String(ereignis.key || "");
    if (/^[0-5]$/.test(k)) return setzen(alt, { sterne: +k }, jetzt);
    if (k === "x" || k === "X") return setzen(alt, { abgelehnt: !pruefen(alt).abgelehnt }, jetzt);
    return null;
  }

  function zeit(b) { var t = Date.parse(pruefen(b).geaendert); return isFinite(t) ? t : -Infinity; }
  // Von zwei Ständen desselben Fotos gilt der neuere. Gleich alt: der erste (meist der eigene).
  function neuer(a, b) { return zeit(b) > zeit(a) ? pruefen(b) : pruefen(a); }

  // Abgleich zweier Seiten (z. B. Handy und Katalog), je { id: bewertung }.
  // Ergebnis: { stand: {id: bewertung} (zusammengeführt), fuerA: {id: bewertung} (was A übernehmen muss),
  //             fuerB: {id: bewertung} (was B übernehmen muss) }.
  function zusammenfuehren(a, b) {
    a = a || {}; b = b || {};
    var stand = {}, fuerA = {}, fuerB = {}, ids = {}, k;
    for (k in a) if (Object.prototype.hasOwnProperty.call(a, k)) ids[k] = true;
    for (k in b) if (Object.prototype.hasOwnProperty.call(b, k)) ids[k] = true;
    for (k in ids) {
      var hatA = Object.prototype.hasOwnProperty.call(a, k), hatB = Object.prototype.hasOwnProperty.call(b, k);
      var sieger = !hatB ? pruefen(a[k]) : !hatA ? pruefen(b[k]) : neuer(a[k], b[k]);
      stand[k] = sieger;
      // Eine Seite muss übernehmen, wenn ihr das Foto fehlt oder ihr Stand anders aussieht als der neuere
      if (!hatA || !gleich(sieger, a[k])) fuerA[k] = sieger;
      if (!hatB || !gleich(sieger, b[k])) fuerB[k] = sieger;
    }
    return { stand: stand, fuerA: fuerA, fuerB: fuerB };
  }

  // Filter: "alle" | "unbewertet" | "abgelehnt" | Zahl n (mindestens n Sterne) | { ab: n }
  function passt(b, filter) {
    b = pruefen(b);
    if (filter == null || filter === "alle") return true;
    if (filter === "unbewertet") return !b.abgelehnt && !b.sterne;
    if (filter === "abgelehnt") return b.abgelehnt;
    var n = typeof filter === "object" ? +filter.ab : +filter;
    return n > 0 ? b.sterne >= n : true;
  }

  // Kurzer Text zum Vorlesen und für Hinweise
  function text(b) {
    b = pruefen(b);
    if (b.abgelehnt) return "abgelehnt";
    if (!b.sterne) return "unbewertet";
    return b.sterne === 1 ? "1 Stern" : b.sterne + " Sterne";
  }
  // Kleines Zeichen für Raster und Listen: "★4", "✕" oder ""
  function zeichen(b) { b = pruefen(b); return b.abgelehnt ? "✕" : b.sterne ? "★" + b.sterne : ""; }

  // „Die Besten“: je Tag höchstens proTag Fotos mit mindestens ab Sternen, abgelehnte nie.
  // Bei gleichen Sternen kommt zuerst ein Foto von einem Ort, der an dem Tag noch nicht dabei ist (ort(e) → Schlüssel
  // oder ""), danach das frühere. Ergebnis: die gewählten Einträge, nach Aufnahmezeit aufsteigend.
  // wahl: { bewertung: e => Bewertung (Pflicht), zeit: e => "JJJJ-MM-TTThh:mm:ss" (sonst e.zeit), ort: e => Schlüssel,
  //         proTag: 5, ab: 4, hoechstens: Zahl (über alles) }
  function beste(eintraege, wahl) {
    wahl = wahl || {};
    var bew = typeof wahl.bewertung === "function" ? wahl.bewertung : function (e) { return e && e.bewertung; };
    var zeitVon = typeof wahl.zeit === "function" ? wahl.zeit : function (e) { return e && typeof e.zeit === "string" ? e.zeit : ""; };
    var ortVon = typeof wahl.ort === "function" ? wahl.ort : function () { return ""; };
    var proTag = wahl.proTag > 0 ? Math.floor(wahl.proTag) : 5, ab = wahl.ab > 0 ? Math.floor(wahl.ab) : 4;
    var tage = {}, liste = [];
    (eintraege || []).forEach(function (e, i) {
      var b = pruefen(bew(e));
      if (b.abgelehnt || b.sterne < ab) return;
      var z = String(zeitVon(e) || ""), tag = /^\d{4}-\d{2}-\d{2}/.test(z) ? z.slice(0, 10) : "";
      var x = { e: e, i: i, s: b.sterne, z: z, ort: String(ortVon(e) || "") };
      (tage[tag] = tage[tag] || []).push(x);
    });
    Object.keys(tage).forEach(function (tag) {
      var rest = tage[tag].slice(), orte = {}, gewaehlt = [];
      while (gewaehlt.length < proTag && rest.length) {
        rest.sort(function (p, q) {
          if (p.s !== q.s) return q.s - p.s;
          var np = p.ort && !orte[p.ort] ? 0 : 1, nq = q.ort && !orte[q.ort] ? 0 : 1;
          if (np !== nq) return np - nq;
          if (p.z !== q.z) return !p.z ? 1 : !q.z ? -1 : p.z < q.z ? -1 : 1;
          return p.i - q.i;
        });
        var x = rest.shift();
        if (x.ort) orte[x.ort] = true;
        gewaehlt.push(x);
      }
      liste = liste.concat(gewaehlt);
    });
    liste.sort(function (p, q) {
      if (p.z !== q.z) return !p.z ? 1 : !q.z ? -1 : p.z < q.z ? -1 : 1;
      return p.i - q.i;
    });
    if (wahl.hoechstens > 0 && liste.length > wahl.hoechstens) {
      // über alles begrenzt: die mit den meisten Sternen bleiben, Reihenfolge nach Zeit
      var behalten = liste.slice().sort(function (p, q) { return q.s - p.s || p.i - q.i; }).slice(0, Math.floor(wahl.hoechstens));
      liste = liste.filter(function (x) { return behalten.indexOf(x) >= 0; });
    }
    return liste.map(function (x) { return x.e; });
  }

  // ---------- Sterne-Leiste (nur im Browser) ----------
  // ziel: Element, in das die Leiste kommt. wahl: { wert: Bewertung, aenderung: neueBewertung => …, abgelehnt: true (Knopf
  // „Abgelehnt“ zeigen, Voreinstellung), klein: true (nur anzeigen, nicht bedienbar), beschriftung: "Bewertung" }
  // Ergebnis: { element, wert(), setzen(bewertung), taste(ereignis) → true wenn verarbeitet, entfernen() }
  function leiste(ziel, wahl) {
    var doc = wurzel.document;
    if (!doc || !ziel) throw new Error("Bewertung: Es fehlt das Element für die Sterne-Leiste.");
    wahl = wahl || {};
    var wert = pruefen(wahl.wert), klein = !!wahl.klein, mitAbgelehnt = wahl.abgelehnt !== false;
    var el = doc.createElement("div");
    el.className = "bw-leiste" + (klein ? " bw-klein" : "");
    el.setAttribute("role", klein ? "img" : "group");
    var h = "";
    for (var s = 1; s <= 5; s++)
      h += klein ? '<span class="bw-stern" data-s="' + s + '" aria-hidden="true">★</span>'
        : '<button type="button" class="bw-stern" data-s="' + s + '" aria-label="' + (s === 1 ? "1 Stern" : s + " Sterne") + '">★</button>';
    if (mitAbgelehnt) h += klein ? '<span class="bw-weg" aria-hidden="true">✕</span>'
      : '<button type="button" class="bw-weg" aria-label="Abgelehnt" title="Abgelehnt">✕</button>';
    el.innerHTML = h;
    ziel.appendChild(el);

    function zeigen() {
      el.setAttribute("aria-label", (wahl.beschriftung || "Bewertung") + ": " + text(wert));
      el.classList.toggle("bw-abgelehnt", wert.abgelehnt);
      Array.prototype.forEach.call(el.querySelectorAll(".bw-stern"), function (k) {
        var an = +k.getAttribute("data-s") <= wert.sterne;
        k.classList.toggle("bw-an", an);
        if (!klein) k.setAttribute("aria-pressed", String(+k.getAttribute("data-s") === wert.sterne));
      });
      var weg = el.querySelector(".bw-weg");
      if (weg) { weg.classList.toggle("bw-an", wert.abgelehnt); if (!klein) weg.setAttribute("aria-pressed", String(wert.abgelehnt)); }
    }
    function melden(neu) {
      wert = neu; zeigen();
      if (typeof wahl.aenderung === "function") wahl.aenderung(pruefen(wert));
    }
    function klick(ereignis) {
      var k = ereignis.target.closest ? ereignis.target.closest("button") : null;
      if (!k || !el.contains(k)) return;
      melden(antippen(wert, k.classList.contains("bw-weg") ? "abgelehnt" : +k.getAttribute("data-s")));
    }
    if (!klein) el.addEventListener("click", klick);
    zeigen();
    return {
      element: el,
      wert: function () { return pruefen(wert); },
      setzen: function (b) { wert = pruefen(b); zeigen(); },
      taste: function (ereignis) {
        if (klein) return false;
        var t = ereignis && ereignis.target;
        if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName || ""))) return false;
        var neu = ausTaste(ereignis, wert);
        if (!neu) return false;
        if (ereignis.preventDefault) ereignis.preventDefault();
        melden(neu);
        return true;
      },
      entfernen: function () { el.removeEventListener("click", klick); el.remove(); }
    };
  }

  var api = { VERSION: VERSION, leer: leer, pruefen: pruefen, istBewertet: istBewertet, gleich: gleich, setzen: setzen,
              antippen: antippen, ausTaste: ausTaste, neuer: neuer, zusammenfuehren: zusammenfuehren, passt: passt,
              text: text, zeichen: zeichen, beste: beste, leiste: leiste };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  wurzel.ImagicosmosBewertung = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
