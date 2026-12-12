// Baustein „krypto“ – Passwortfenster für Abspieler und Berichte (Karte #136, Etappe 2).
// Quelle: Repo imagicosmos/bausteine, krypto/krypto-fenster.js. In den Apps eine Kopie: NICHT VON HAND ÄNDERN.
// Gehört zu krypto.js (Version dort). Aussehen in krypto-fenster.css: Farben aus design (--ds-…), mit eigenen
// Rückfallfarben, damit es auch ohne design.css ordentlich aussieht (hell und dunkel nach Einstellung des Geräts).
//
//   ImagicosmosKrypto.passwortFenster({ ziel, titel, text, pruefen }) → Promise mit dem Ergebnis von pruefen
//   pruefen(pw) → Promise: abgelehnt mit Error("pw") = falsches Passwort (Meldung „Passwort stimmt nicht“, Feld leer, erneut);
//   andere Fehler = allgemeine Meldung, Fenster bleibt offen; erfüllt = Fenster schließt.
//   Ohne WebCrypto zeigt das Fenster einen Hinweis statt des Felds (das Promise bleibt dann offen).
// Texte der App nur per textContent. Kein fremder Code.
(function (wurzel) {
  "use strict";

  var TEXTE = {
    titel: "Passwort eingeben",
    feld: "Passwort",
    oeffnen: "Öffnen",
    pruefe: "Prüfe …",
    anzeigen: "Passwort anzeigen",
    verbergen: "Passwort verbergen",
    falsch: "Passwort stimmt nicht",
    leer: "Bitte das Passwort eingeben",
    fehler: "Öffnen hat nicht geklappt. Bitte noch einmal versuchen.",
    ohneKrypto: "Dieser Browser kann hier nicht entschlüsseln. Bitte die Seite über https öffnen oder als Datei auf dem Gerät (Doppelklick) und einen aktuellen Browser benutzen."
  };

  var AUGE = "M12 5C6.5 5 2.7 9.2 1.5 12c1.2 2.8 5 7 10.5 7s9.3-4.2 10.5-7C21.3 9.2 17.5 5 12 5zm0 11.5A4.5 4.5 0 1 1 12 7.5a4.5 4.5 0 0 1 0 9zm0-7a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z";
  var STRICH = "M3.3 2 2 3.3l18.7 18.7 1.3-1.3z";
  var zaehler = 0;

  function el(dok, tag, klasse, text) {
    var e = dok.createElement(tag);
    if (klasse) e.className = klasse;
    if (text != null) e.textContent = text;
    return e;
  }
  function svg(dok, aus) {
    var NS = "http://www.w3.org/2000/svg", s = dok.createElementNS(NS, "svg");
    s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("aria-hidden", "true"); s.setAttribute("focusable", "false");
    var p = dok.createElementNS(NS, "path"); p.setAttribute("d", AUGE); s.appendChild(p);
    var q = dok.createElementNS(NS, "path"); q.setAttribute("d", STRICH); q.setAttribute("class", "kf-strich"); s.appendChild(q);
    if (aus) s.classList.add("kf-zu");
    return s;
  }
  function hatKrypto() { return !!(wurzel.crypto && wurzel.crypto.subtle); }

  function passwortFenster(angaben) {
    angaben = angaben || {};
    var dok = wurzel.document;
    if (!dok) return Promise.reject(new Error("passwortFenster geht nur im Browser"));
    var T = {};
    for (var k in TEXTE) T[k] = (angaben.texte && angaben.texte[k]) || TEXTE[k];
    var pruefen = typeof angaben.pruefen === "function" ? angaben.pruefen : function () { return Promise.resolve(true); };
    var ziel = angaben.ziel || null;
    var id = "kf" + (++zaehler);

    var huelle = el(dok, "div", "kf-huelle" + (ziel ? " kf-im-ziel" : " kf-ueber"));
    var fenster = el(dok, "section", "kf-fenster");
    fenster.setAttribute("role", "dialog");
    fenster.setAttribute("aria-labelledby", id + "-titel");
    if (!ziel) fenster.setAttribute("aria-modal", "true");
    var titel = el(dok, "h2", "kf-titel", angaben.titel || T.titel);
    titel.id = id + "-titel";
    fenster.appendChild(titel);
    if (angaben.text) {
      var text = el(dok, "p", "kf-text", angaben.text);
      text.id = id + "-text";
      fenster.setAttribute("aria-describedby", text.id);
      fenster.appendChild(text);
    }
    huelle.appendChild(fenster);

    if (!hatKrypto()) {
      var hinweis = el(dok, "p", "kf-meldung kf-hinweis", T.ohneKrypto);
      hinweis.setAttribute("role", "alert");
      fenster.appendChild(hinweis);
      (ziel || dok.body).appendChild(huelle);
      return new Promise(function () {});
    }

    var form = el(dok, "form", "kf-form");
    form.setAttribute("novalidate", "");
    var zeile = el(dok, "div", "kf-zeile");
    var feld = el(dok, "input", "kf-feld");
    feld.type = "password"; feld.id = id + "-feld";
    feld.setAttribute("aria-label", T.feld);
    feld.placeholder = T.feld;
    feld.setAttribute("autocomplete", "current-password");
    feld.setAttribute("autocapitalize", "off");
    feld.setAttribute("autocorrect", "off");
    feld.spellcheck = false;
    var auge = el(dok, "button", "kf-auge");
    auge.type = "button";
    auge.setAttribute("aria-label", T.anzeigen);
    auge.setAttribute("aria-pressed", "false");
    auge.setAttribute("aria-controls", feld.id);
    auge.appendChild(svg(dok, false));
    zeile.appendChild(feld); zeile.appendChild(auge);
    var knopf = el(dok, "button", "kf-knopf ds-knopf", T.oeffnen);
    knopf.type = "submit";
    var meldung = el(dok, "p", "kf-meldung");
    meldung.id = id + "-meldung";
    meldung.setAttribute("role", "alert");
    meldung.setAttribute("aria-live", "assertive");
    feld.setAttribute("aria-describedby", meldung.id);
    form.appendChild(zeile); form.appendChild(knopf); form.appendChild(meldung);
    fenster.appendChild(form);
    (ziel || dok.body).appendChild(huelle);

    auge.addEventListener("click", function () {
      var zeigen = feld.type === "password";
      feld.type = zeigen ? "text" : "password";
      auge.setAttribute("aria-pressed", zeigen ? "true" : "false");
      auge.setAttribute("aria-label", zeigen ? T.verbergen : T.anzeigen);
      auge.firstChild.classList.toggle("kf-zu", zeigen);
      feld.focus();
    });
    feld.addEventListener("input", function () {
      if (feld.getAttribute("aria-invalid") === "true") { feld.removeAttribute("aria-invalid"); huelle.classList.remove("kf-falsch"); }
    });

    function melden(was, falsch) {
      meldung.textContent = was;
      huelle.classList.toggle("kf-falsch", !!falsch);
      if (falsch) feld.setAttribute("aria-invalid", "true");
    }

    // Fokusfalle, wenn das Fenster über der ganzen Seite liegt (aria-modal): Tab und Umschalt+Tab bleiben im Fenster,
    // Fokus außerhalb (z. B. Klick daneben) kommt ins Feld zurück. Im ziel-Behälter nicht: dort gehört es zur Seite.
    function bedienbar() {
      return [feld, auge, knopf].filter(function (e) { return !e.disabled; });
    }
    function beiTaste(e) {
      if (e.key !== "Tab") return;
      var liste = bedienbar(), erstes = liste[0], letztes = liste[liste.length - 1];
      if (e.shiftKey && (dok.activeElement === erstes || !fenster.contains(dok.activeElement))) { e.preventDefault(); letztes.focus(); }
      else if (!e.shiftKey && (dok.activeElement === letztes || !fenster.contains(dok.activeElement))) { e.preventDefault(); erstes.focus(); }
    }
    function beiFokus(e) { if (!huelle.contains(e.target)) feld.focus(); }
    if (!ziel) { dok.addEventListener("keydown", beiTaste, true); dok.addEventListener("focusin", beiFokus, true); }
    function schliessen() {
      if (!ziel) { dok.removeEventListener("keydown", beiTaste, true); dok.removeEventListener("focusin", beiFokus, true); }
      feld.value = "";
      huelle.remove();
    }

    try { feld.focus({ preventScroll: true }); } catch (e) { feld.focus(); }

    return new Promise(function (fertig) {
      var beschaeftigt = false;
      form.addEventListener("submit", function (e) {
        e.preventDefault();
        if (beschaeftigt) return;
        var pw = feld.value;
        if (!pw.replace(/\s+/g, "")) { melden(T.leer, true); feld.focus(); return; }
        beschaeftigt = true;
        knopf.disabled = true; knopf.textContent = T.pruefe;
        huelle.setAttribute("aria-busy", "true");
        meldung.textContent = "";
        Promise.resolve().then(function () { return pruefen(pw); }).then(function (ergebnis) {
          if (ergebnis === false) throw new Error("pw");
          return ergebnis;
        }).then(function (ergebnis) {
          schliessen();
          fertig(ergebnis);
        }, function (fehler) {
          beschaeftigt = false;
          knopf.disabled = false; knopf.textContent = T.oeffnen;
          huelle.removeAttribute("aria-busy");
          if (fehler && fehler.message === "pw") { feld.value = ""; melden(T.falsch, true); }
          else melden(T.fehler, false);
          feld.focus();
        });
      });
    });
  }

  var teil = { passwortFenster: passwortFenster, FENSTER_TEXTE: TEXTE };
  if (typeof module === "object" && module.exports) module.exports = teil;
  var K = wurzel.ImagicosmosKrypto || (wurzel.ImagicosmosKrypto = {});
  for (var n in teil) K[n] = teil[n];
})(typeof globalThis !== "undefined" ? globalThis : this);
