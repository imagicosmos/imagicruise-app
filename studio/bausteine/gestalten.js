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
//   var r = G.fotoreihe(beh, { art: "alle", fotos, streifen: true, rand: 14, verschoben: (von, nach) => …, herausnehmen: (i, stelle) => …, zusatz: (platz, foto, i) => … });
//   var t = G.texte(beh, { felder: [{ id: "titel", name: "Titel", wert, mehrzeilig, diktat }], aenderung: (id, wert) => … });
//   var k = G.stickerwahl(beh, { katalog: ImagicosmosSticker.KATALOG, anlass: "winter", wahl: kennung => … });
//   var k = G.stickerwahl(beh, { emoji: true, zuletzt: "imagiclique.emoji", sticker: w => … });   // ab 1.3.0: w = { a } oder { e }
//   G.stickerblatt({ titel: "Sticker", emoji: true, zuletzt: "imagiclique.emoji", sticker: w => … });   // dasselbe als Blatt (ab 1.3.0)
//   G.emojiZeichnen(ctx, "🌴", 120);   // Emoji-Sticker in der Mitte (0, 0) zeichnen, mit derselben Schriftliste in allen Apps (ab 1.3.0)
//   ab 1.4.0 (Karte #125): Angabe wisch: true bei vorlagen, stile, schriften, stickerwahl – Auswahl als Wischleiste des Bausteins design
//   (ab 1.4.0): Vorlagen hochkant, Farben und Anlass als Kacheln mit „+ Mehr“, Schriftproben des eigenen Titels. Ohne wisch wie bisher.
//   var t = G.texte(beh, { felder, aenderung, ki: () => … });   // ab 1.4.0: Knopf „✨ Mit KI verbessern“ unter den Feldern, ruft ki() der App
// Jedes Teil: { element, wert(), setzen(wert), entfernen() } und je nach Teil mehr (siehe LIESMICH.md).
// Läuft auch unter Node.js (Tests der Rechenteile). Ohne fremden Code.
(function (wurzel) {
  "use strict";

  var VERSION = "1.4.0";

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
    ordnen: "Reihenfolge ändern", ordnenFertig: "Fertig", ordnenHinweis: "Foto antippen, dann die Stelle, an die es soll.",
    alleOrdnen: "Fotos dieser Gruppe – Reihenfolge ändern: Foto antippen, dann die Zielstelle", alleEins: "Foto dieser Gruppe",
    fotoGepickt: function (nr) { return "Foto " + nr + " ist gewählt – jetzt die Stelle antippen, an die es soll."; },
    fotoStelle: function (nr) { return "Foto " + nr; },
    herausnehmen: function (nr) { return "Foto " + nr + " aus der Gruppe nehmen"; },
    foto: function (i, nr) { return "Foto " + (i + 1) + (nr ? ", an Stelle " + nr : ", nicht gewählt"); },
    ki: "✨ Mit KI verbessern", mehr: "+ Mehr",
    sticker: "Sticker", stickerHinweis: "Antippen setzt einen Sticker aufs Bild. Dort lässt er sich verschieben, vergrößern und drehen.",
    zuletzt: "Zuletzt", schliessen: "Schließen", stickerGruppen: "Gruppen der Sticker"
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
  // Art „alle“: jede Nummer genau einmal; fehlende kommen in ihrer Reihenfolge ans Ende (ohne Angabe: 0, 1, 2 …)
  function reiheAlle(reihe, anzahl) {
    var r = reiheSauber(reihe, anzahl, 0);
    for (var i = 0; i < anzahl; i++) if (r.indexOf(i) < 0) r.push(i);
    return r;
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

  // ---------- Emoji (ab 1.3.0, aus Imagiclique app/emoji.js) ----------
  // Gruppen der Auswahl; dieselbe Liste in allen Apps. Emoji-Sticker stehen in den Apps als { e: "🌴" } neben bewegten { a: "kennung" }.
  var EMOJI = [
    ["Smileys", "😀 😃 😄 😁 😆 🥹 😅 😂 🤣 😊 😇 🙂 😉 😍 🥰 😘 😋 😛 😜 🤪 😎 🤩 🥳 😏 😌 😴 🤔 🤗 🤭 😮 😲 🥺 😢 😭 😤 😡 🤯 😱 🙄 😬 🤠 🫠 😺"],
    ["Herzen", "❤️ 🧡 💛 💚 💙 💜 🤎 🖤 🤍 💖 💗 💓 💞 💕 💘 💝 ❣️ 💔 ♥️ 💋 💌 🫶"],
    ["Feiern", "🎉 🎊 🥳 🎂 🍰 🧁 🎁 🎈 🎀 🪅 🍾 🥂 🍻 🎆 🎇 ✨ 🌟 ⭐ 🏆 🥇 🎓 💍 👰 🤵 👶 🍼 🎄 🎅 🐣 🐰 🎃 👻 🕯️"],
    ["Natur", "☀️ 🌤️ ⛅ 🌧️ ⛈️ ❄️ ☃️ 🌈 🌊 💧 🔥 🌸 🌺 🌻 🌷 🌹 💐 🍀 🌿 🍁 🍂 🌲 🌴 🌵 🌙 🌍 🏔️ 🏖️ 🏝️"],
    ["Essen", "🍕 🍔 🍟 🌭 🥨 🥐 🍝 🍣 🍜 🥗 🍓 🍒 🍉 🍋 🍎 🥑 🍦 🍨 🍩 🍪 🍫 ☕ 🍵 🍺 🍷 🍹 🥤"],
    ["Reisen", "✈️ 🚗 🚲 🚂 🚢 ⛵ 🏕️ 🗺️ 🧳 📍 🏰 🗼 🗽 ⛪ 🏛️ 🎡 🎢 🏠 🏡 🚀 ⛰️ 🌅 🌄 🌃"],
    ["Freizeit", "⚽ 🏀 🎾 🏐 🏓 ⛳ 🚴 🏊 🏃 🧘 🎿 🏂 🎣 🎸 🎹 🎤 🎧 🎬 📸 🎨 📚 🎮 🧩 🎲 🛍️"],
    ["Tiere", "🐶 🐱 🐭 🐰 🦊 🐻 🐼 🐨 🐯 🦁 🐮 🐷 🐸 🐵 🐔 🐧 🐦 🦆 🦉 🐴 🦄 🐝 🦋 🐞 🐢 🐬 🐳 🐠"],
    ["Zeichen", "👍 👎 👏 🙌 👋 🤝 🙏 💪 ✌️ 🤞 🤟 👌 🤙 👉 👆 ☝️ ✋ 💯 ✅ ❌ ❗ ❓ 💤 💬 💭 🔔 📣 🎯 💡"]
  ].map(function (g) { return { name: g[0], liste: g[1].split(" ") }; });
  var EMOJI_SCHRIFT = '"Noto Color Emoji","Apple Color Emoji","Segoe UI Emoji","Segoe UI Symbol",sans-serif';
  var ZULETZT_MAX = 16;
  // gültiges Emoji für Sticker und „Zuletzt“: Zeichenkette mit 1 bis 16 Zeichen (wie emojiZuletzt in Imagiclique)
  function emojiGueltig(e) { return typeof e === "string" && e.length > 0 && e.length <= 16; }
  function speicherVon(speicher) { if (speicher) return speicher; try { return wurzel.localStorage || null; } catch (x) { return null; } }
  // zuletzt gewählte Emoji unter dem Schlüssel der App (z. B. "imagiclique.emoji"), neueste zuerst, höchstens 16
  function emojiZuletzt(schluessel, speicher) {
    var sp = speicherVon(speicher);
    if (!schluessel || !sp) return [];
    try { var a = JSON.parse(sp.getItem(schluessel) || "[]"); return Array.isArray(a) ? a.filter(emojiGueltig).slice(0, ZULETZT_MAX) : []; } catch (x) { return []; }
  }
  function emojiMerken(schluessel, e, speicher) {
    var sp = speicherVon(speicher);
    if (!schluessel || !sp || !emojiGueltig(e)) return emojiZuletzt(schluessel, speicher);
    var neu = [e].concat(emojiZuletzt(schluessel, sp).filter(function (x) { return x !== e; })).slice(0, ZULETZT_MAX);
    try { sp.setItem(schluessel, JSON.stringify(neu)); } catch (x) { /* Speicher voll oder gesperrt: dann ohne */ }
    return neu;
  }
  // Emoji-Sticker in der Mitte (0, 0) des Zeichenkontexts: groesse = Breite in Bildpunkten; mit leichtem Schatten wie in Imagiclique
  function emojiZeichnen(ctx, e, groesse, o) {
    if (!ctx || !emojiGueltig(e)) return;
    var g = Math.max(1, +groesse || 0);
    ctx.save();
    ctx.font = Math.round(g) + "px " + EMOJI_SCHRIFT; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    if (!(o && o.schatten === false)) { ctx.shadowColor = "rgba(0,0,0,.28)"; ctx.shadowBlur = g * .06; ctx.shadowOffsetY = g * .02; }
    ctx.fillText(e, 0, g * .04);
    ctx.restore();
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

  // ---------- Wischleisten (ab 1.4.0, Angabe wisch) ----------
  // Die Auswahl steht dann in einer Wischleiste des Bausteins design (ab 1.4.0, Kacheln in anderer Größe). Fehlt design, gilt die bisherige Darstellung.
  function wischDa(o) { var D = wurzel.ImagicosmosDesign; return !!(o && o.wisch && D && D.wischleiste && D.kachelMasse); }
  function wischBauen(t, o, angaben) {
    var w = wurzel.ImagicosmosDesign.wischleiste(t, angaben);
    w.element.classList.add("gs-wisch");
    randSetzen(w.element, o.rand);
    return w;
  }
  // Knöpfe einer Wischleiste nach Kennung (Kennungen dürfen Zeichen wie „:“ enthalten)
  function wischKnoepfe(w) {
    var k = {};
    Array.prototype.forEach.call(w.element.children, function (b) { if (b.hasAttribute("data-id")) k[b.getAttribute("data-id")] = b; });
    return k;
  }
  // Farben und Anlass als Kachel: Verlauf wie die Farbkreise, Akzentstrich, Symbol des Anlasses oder „Aa“ (Zeichenfläche beliebig groß)
  function stilKachel(c, s) {
    var x = c.getContext("2d"), f = s.farben || s.colors || {}, k = c.width / 144;
    x.setTransform(k, 0, 0, c.height / 144, 0, 0);
    var g = x.createLinearGradient(0, 0, 144, 144);
    g.addColorStop(0, f.bg1 || "#444"); g.addColorStop(.65, f.bg2 || "#222"); g.addColorStop(1, f.acc || f.bg2 || "#888");
    x.fillStyle = g; x.fillRect(0, 0, 144, 144);
    x.fillStyle = f.acc || "#888"; x.fillRect(28, 100, 88, 10);
    x.fillStyle = f.fg || "#fff"; x.textAlign = "center"; x.textBaseline = "middle";
    if (s.icon) { x.font = "54px " + EMOJI_SCHRIFT; x.fillText(s.icon, 72, 60); }
    else { x.font = "700 50px system-ui, sans-serif"; x.fillText("Aa", 72, 60); }
  }
  function mehrKachel(c) {
    var x = c.getContext("2d"), k = c.width / 144, farbe = farbeVon("--ds-text", "#222");
    x.setTransform(k, 0, 0, c.height / 144, 0, 0); x.clearRect(0, 0, 144, 144);   // neu zeichnen bei Hell/Dunkel
    x.strokeStyle = farbe; x.lineWidth = 8; x.lineCap = "round";
    x.beginPath(); x.moveTo(72, 44); x.lineTo(72, 100); x.moveTo(44, 72); x.lineTo(100, 72); x.stroke();
  }
  function farbeVon(name, sonst) {
    try { return wurzel.getComputedStyle(wurzel.document.documentElement).getPropertyValue(name).trim() || sonst; } catch (e) { return sonst; }
  }
  // Schriftprobe: der eigene Titel in der Schrift f, so groß wie möglich (Farbe der Schrift aus design, hell und dunkel)
  function schriftKachel(c, f, probe) {
    var x = c.getContext("2d"), b = c.width, h = c.height;
    x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, b, h);
    x.fillStyle = farbeVon("--ds-text", "#222"); x.textAlign = "center"; x.textBaseline = "middle";
    var px = Math.round(h * .36 * (f.k || 1)), rand = b * .08;
    function setzen() { x.font = (f.w || 700) + " " + px + "px '" + f.fam + "'" + (f.fb ? ", " + f.fb : ""); }
    setzen();
    while (x.measureText(probe).width > b - 2 * rand && px > h * .15) { px -= 2; setzen(); }
    x.fillText(probe, b / 2, h * .52);
  }

  // ---------- Vorlagen als Bildchen ----------
  function vorlagen(beh, o) {
    o = o || {};
    if (wischDa(o)) return vorlagenWisch(beh, o);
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

  // ab 1.4.0: Vorlagen als Wischleiste mit hochkanten Vorschaubildern (Seitenverhältnis der Seite, 58 breit)
  function vorlagenWisch(beh, o) {
    var T = texteVon(o), t = teilAnlegen(beh, "vorlagen", o.titel || null), wert = o.wert, liste = o.liste || [];
    var seite = o.seite || { breite: 1080, hoehe: 1920 }, pxB = o.breite || 58, pxH = Math.round(pxB * seite.hoehe / seite.breite);
    t.classList.add("gs-mit-wisch");
    function eintraege() { return liste.map(function (v) { return { id: v.id, name: vorlageText(v).beschriftung, bild: function () {} }; }); }
    var w = wischBauen(t, o, { eintraege: eintraege(), gewaehlt: wert, label: o.titel || T.vorlage, umbruchAmPc: true, kachel: { breite: pxB, hoehe: pxH },
      wahl: function (id) { wert = id; if (o.wahl) o.wahl(id); } });
    // gesperrte Vorlagen: grau und nicht wählbar (der Klick erreicht die Wischleiste gar nicht)
    w.element.addEventListener("click", function (e) {
      var b = e.target.closest && e.target.closest("button");
      if (b && b.getAttribute("aria-disabled") === "true") { e.stopPropagation(); e.preventDefault(); }
    }, true);
    function zeigen() {
      var k = wischKnoepfe(w);
      liste.forEach(function (v) {
        var b = k[v.id]; if (!b) return;
        var zu = !!(o.gesperrt && o.gesperrt(v.id)), tx = vorlageText(v);
        b.classList.toggle("gs-gesperrt", zu); b.setAttribute("aria-disabled", zu);
        b.classList.toggle("gs-trennbar", tx.trennbar);
        b.setAttribute("aria-label", tx.name + (zu ? " (" + T.vorlageGesperrt + ")" : ""));
      });
    }
    var plan = 0;
    function neu() {   // alle Bildchen neu zeichnen, verteilt auf mehrere Bilder (Frames), die gewählte zuerst
      if (!o.zeichnen) return;
      var nr = ++plan, rest = liste.slice(), raf = wurzel.requestAnimationFrame || function (f) { return setTimeout(f, 16); };
      rest.sort(function (a, b) { return (b.id === wert) - (a.id === wert); });
      (function schritt() {
        if (nr !== plan || !t.parentNode) return;
        var k = wischKnoepfe(w), bis = Date.now() + 12;
        while (rest.length && Date.now() < bis) {
          var v = rest.shift(), b = k[v.id], c = b && b.querySelector("canvas"); if (!c) continue;
          var x = c.getContext("2d");
          x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, c.width, c.height);
          x.setTransform(c.width / seite.breite, 0, 0, c.width / seite.breite, 0, 0);
          try { o.zeichnen(x, v.id); } catch (e) { if (wurzel.console) wurzel.console.warn("gestalten: Vorlage " + v.id + " ließ sich nicht zeichnen", e); }
        }
        if (rest.length) raf(schritt);
      })();
    }
    zeigen(); neu();
    return fertig(t, {
      wert: function () { return wert; },
      setzen: function (x) { wert = x; w.setzen(x); },
      liste: function (l) { liste = l || []; w.neu(eintraege()); w.setzen(wert); zeigen(); neu(); },
      neu: neu, pruefen: zeigen, leiste: w,
      zeigen: function () { w.zeigen(); }
    });
  }

  // ---------- Farben und Anlass ----------
  function stile(beh, o) {
    o = o || {};
    if (wischDa(o)) return stileWisch(beh, o);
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

  // ab 1.4.0: Farben und Anlass als Kacheln (Wischleiste) mit Namen, „+ Mehr“ am Ende
  var MEHR_ID = "gs-mehr";
  function stileWisch(beh, o) {
    var T = texteVon(o), t = teilAnlegen(beh, "stile", ""), titel = o.titel || T.stil, liste = o.stile || [], wert = o.wert;
    t.classList.add("gs-mit-wisch");
    function eintraege() {
      var e = liste.map(function (s) { return { id: s.id, name: s.name, bild: function (c) { stilKachel(c, s); } }; });
      if (o.mehr) e.push({ id: MEHR_ID, name: T.mehr, bild: mehrKachel });
      return e;
    }
    var w = wischBauen(t, o, { eintraege: eintraege(), gewaehlt: wert, label: titel, umbruchAmPc: true,
      wahl: function (id) {
        if (id === MEHR_ID) { w.setzen(wert); o.mehr(); return; }   // „+ Mehr“ öffnet den Katalog der App, die Wahl bleibt
        wert = id; zeigen(); if (o.wahl) o.wahl(id);
      } });
    function zeigen() {
      var name = "";
      liste.forEach(function (s) { if (s.id === wert) name = s.name; });
      t._titel.textContent = titel + (name ? ": " : "");
      if (name) t._titel.appendChild(el("b", null, name));
      var m = wischKnoepfe(w)[MEHR_ID]; if (m) { m.classList.add("gs-mehr"); m.setAttribute("aria-label", T.mehrStile); }
    }
    zeigen();
    var beob = null;
    if (wurzel.MutationObserver && o.mehr) {   // Hell/Dunkel: das Plus auf „+ Mehr“ hat die Schriftfarbe aus design
      beob = new wurzel.MutationObserver(function () {
        if (!t.isConnected) { beob.disconnect(); return; }
        var m = wischKnoepfe(w)[MEHR_ID], c = m && m.querySelector("canvas"); if (c) mehrKachel(c);
      });
      beob.observe(wurzel.document.documentElement, { attributes: true, attributeFilter: ["data-theme", "data-marke"] });
    }
    var teil = fertig(t, {
      wert: function () { return wert; },
      setzen: function (x) { wert = x; w.setzen(x); zeigen(); },
      liste: function (l) { liste = l || []; w.neu(eintraege()); w.setzen(wert); zeigen(); },
      leiste: w, zeigen: function () { w.zeigen(); }
    });
    var weg = teil.entfernen; teil.entfernen = function () { if (beob) beob.disconnect(); weg(); };
    return teil;
  }

  // ---------- Schrift ----------
  function schriften(beh, o) {
    o = o || {};
    if (wischDa(o)) return schriftenWisch(beh, o);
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

  // ab 1.4.0: Schrift als Wischleiste, jede Kachel zeigt den eigenen Titel in ihrer Schrift (96 × 66). Hell/Dunkel zieht von selbst nach.
  function schriftenWisch(beh, o) {
    var T = texteVon(o), t = teilAnlegen(beh, "schriften", o.titel || T.schrift), liste = o.schriften || [], wert = o.wert, probe = probeText(o.probe);
    t.classList.add("gs-mit-wisch");
    var w = wischBauen(t, o, { label: o.titel || T.schrift, gewaehlt: wert, umbruchAmPc: true, kachel: { breite: 96, hoehe: 66 },
      eintraege: liste.map(function (f) { return { id: f.id, name: f.name, bild: function (c) { schriftKachel(c, f, probe); } }; }),
      wahl: function (id) { wert = id; if (o.wahl) o.wahl(id); } });
    function neu(nurId) {
      var k = wischKnoepfe(w);
      liste.forEach(function (f) { if (nurId && f.id !== nurId) return; var c = k[f.id] && k[f.id].querySelector("canvas"); if (c) schriftKachel(c, f, probe); });
    }
    // Schriftdatei holen, dann die Probe in ihrer Schrift zeichnen (Fehler: dann eben in der Ersatzschrift)
    if (o.laden) liste.forEach(function (f) {
      try { Promise.resolve(o.laden(f.id)).then(function () { neu(f.id); }, function () {}); } catch (e) { /* ohne */ }
    });
    var beob = null;
    if (wurzel.MutationObserver) {   // Hell/Dunkel: die Farbe der Probe kommt aus design
      beob = new wurzel.MutationObserver(function () { if (!t.isConnected) { beob.disconnect(); return; } neu(); });
      beob.observe(wurzel.document.documentElement, { attributes: true, attributeFilter: ["data-theme", "data-marke"] });
    }
    var teil = fertig(t, {
      wert: function () { return wert; },
      setzen: function (x) { wert = x; w.setzen(x); },
      probe: function (text) { var p = probeText(text); if (p === probe) return; probe = p; neu(); },
      neu: function () { neu(); }, leiste: w,
      zeigen: function () { w.zeigen(); }
    });
    var weg = teil.entfernen; teil.entfernen = function () { if (beob) beob.disconnect(); weg(); };
    return teil;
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
  // Zwei Arten (seit 1.2.0, Karte #104):
  //   art "auswahl" (Vorgabe, Imagicruise): Antippen wählt ein Foto oder nimmt es heraus; „Reihenfolge ändern“ schaltet auf Ordnen.
  //   art "alle" (Imagiclique): alle Fotos gehören dazu; Antippen wählt ein Foto, Antippen eines zweiten setzt es an dessen Stelle.
  // In beiden Arten auch: lange halten und ziehen, Umschalt + Pfeil. Je Foto Platz für eigene Knöpfe: herausnehmen (×) und zusatz (z. B. Stift).
  function fotoreihe(beh, o) {
    o = o || {};
    var alle = o.art === "alle";
    var T = texteVon(o), t = teilAnlegen(beh, "fotoreihe", "");
    var fotos = (o.fotos || []).slice(), max = alle ? 0 : (o.max || 0), reihe = alle ? reiheAlle(o.reihe, fotos.length) : reiheSauber(o.reihe, fotos.length, max);
    var liste = el("div", "gs-fotos"), leiste = el("div", "gs-ordnenleiste"), ordnenKnopf = knopf("gs-knopf gs-ordnen", T.ordnen),
      hinweis = el("p", "gs-hinweis", alle ? "" : T.fotosHinweis), meldung = el("p", "gs-hinweis gs-meldung");
    liste.setAttribute("role", "group"); meldung.setAttribute("aria-live", "polite"); hinweis.setAttribute("aria-live", "polite");
    if (o.streifen) { liste.classList.add("gs-streifen"); randSetzen(liste, o.rand); }
    var mitKnoepfen = !!(o.herausnehmen || o.zusatz);
    liste.classList.toggle("gs-mit-knoepfen", mitKnoepfen);
    liste.classList.toggle("gs-alle", alle);
    t.appendChild(liste);
    if (!alle) { leiste.appendChild(ordnenKnopf); t.appendChild(leiste); }
    t.appendChild(hinweis); t.appendChild(meldung);
    var knoepfe = [], plaetze = [], ordnen = alle, gepickt = -1;   // gepickt: Nummer des Fotos, das gerade versetzt wird
    ordnenKnopf.addEventListener("click", function () { ordnen = !ordnen; gepickt = -1; zeigen(); });
    function bauen() {
      liste.textContent = ""; knoepfe = []; plaetze = [];
      if (gepickt >= fotos.length) gepickt = -1;
      fotos.forEach(function (f, i) {
        var platz = el("div", "gs-fotoplatz"), b = knopf("gs-foto"), im = el("img"), nr = el("span", "gs-nr");
        im.alt = ""; im.draggable = false; if (f.bild) im.src = f.bild;
        b.dataset.i = i; b.appendChild(im); b.appendChild(nr); platz.appendChild(b);
        b.addEventListener("pointerdown", function (e) { druecken(e, i); });
        b.addEventListener("click", function (e) { if (gezogen) { e.preventDefault(); gezogen = false; return; } tippen(i); });
        b.addEventListener("keydown", function (e) {
          if (e.key === "Escape" && gepickt >= 0) { e.preventDefault(); gepickt = -1; zeigen(); return; }
          var p = reihe.indexOf(i);
          if (!e.shiftKey || p < 0 || (e.key !== "ArrowLeft" && e.key !== "ArrowRight")) return;
          e.preventDefault();
          versetzen(p, p + (e.key === "ArrowLeft" ? -1 : 1));
          b.focus();
        });
        if (o.herausnehmen) {
          var x = knopf("gs-raus", "×");
          x.addEventListener("click", function (e) { e.stopPropagation(); herausnehmen(i); });
          platz.appendChild(x);
        }
        if (o.zusatz) { try { o.zusatz(platz, f, i); } catch (e) { /* eigene Knöpfe der App, der Rest geht weiter */ } }
        knoepfe[i] = b; plaetze[i] = platz;
      });
      zeigen();
    }
    function zeigen() {
      var folge = alle ? reihe.slice() : anzeigeFolge(fotos.length, reihe), fokus = wurzel.document.activeElement;
      folge.forEach(function (i) { liste.appendChild(plaetze[i]); });
      // beim Umhängen nimmt der Browser den Fokus weg: zurückgeben, damit Esc, Umschalt + Pfeil und Vorleser an ihrer Stelle bleiben
      if (fokus && fokus !== wurzel.document.activeElement && liste.contains(fokus)) { try { fokus.focus({ preventScroll: true }); } catch (e) { /* ohne */ } }
      knoepfe.forEach(function (b, i) {
        var p = reihe.indexOf(i), stelle = p + 1;
        b.classList.toggle("gs-an", p >= 0 && !alle); b.classList.toggle("gs-pick", i === gepickt);
        b.setAttribute("aria-pressed", alle || ordnen ? i === gepickt : p >= 0);
        b.lastChild.textContent = p >= 0 ? String(stelle) : "";
        b.setAttribute("aria-label", (fotos[i].name ? fotos[i].name + ", " : "") + (alle ? T.fotoStelle(stelle) : T.foto(i, p >= 0 ? stelle : 0)));
        var x = plaetze[i].querySelector(".gs-raus"); if (x) x.setAttribute("aria-label", T.herausnehmen(stelle > 0 ? stelle : i + 1));
      });
      var n = alle ? fotos.length : reihe.length, wo = gepickt >= 0 ? reihe.indexOf(gepickt) + 1 : 0;
      if (alle) {
        t._titel.textContent = wo ? T.fotoGepickt(wo) : fotos.length > 1 ? T.alleOrdnen : T.alleEins;
      } else {
        t._titel.textContent = T.fotos(reihe.length, fotos.length);
        if (ordnen && n < 2) ordnen = false;
        leiste.hidden = n < 2; ordnenKnopf.textContent = ordnen ? T.ordnenFertig : T.ordnen; ordnenKnopf.setAttribute("aria-pressed", ordnen);
        hinweis.textContent = !ordnen ? T.fotosHinweis : wo ? T.fotoGepickt(wo) : T.ordnenHinweis;
        liste.classList.toggle("gs-ordnet", ordnen);
      }
    }
    // von, nach: Stellen beim Umsortieren; verschoben(von, nach) passt für Apps, die ihre eigene Liste umstellen (Imagiclique: splice)
    function aendern(r, von, nach) {
      reihe = r; zeigen();
      if (von != null && von !== nach && o.verschoben) o.verschoben(von, nach);
      if (o.wahl) o.wahl(reihe.slice());
    }
    function versetzen(von, nach) { nach = Math.max(0, Math.min(reihe.length - 1, nach)); if (von !== nach) aendern(reiheVerschieben(reihe, von, nach), von, nach); }
    function tippen(i) {
      if (alle || ordnen) {
        if (reihe.indexOf(i) < 0) return;   // beim Ordnen zählen nur die gewählten
        if (gepickt < 0) { gepickt = i; zeigen(); return; }
        if (gepickt === i) { gepickt = -1; zeigen(); return; }
        var von = reihe.indexOf(gepickt), nach = reihe.indexOf(i); gepickt = -1;
        versetzen(von, nach);
        return;
      }
      var e = reiheUmschalten(reihe, i, max);
      meldung.textContent = e.voll ? T.fotosMax(max) : "";
      if (!e.voll) aendern(e.reihe);
    }
    // × : das Foto verlässt die Reihe (bei „alle“ die Gruppe). Die Nummern danach rücken auf. Die App erfährt es über herausnehmen(i, stelle).
    function herausnehmen(i) {
      if (griff) griff.ende();
      var stelle = reihe.indexOf(i);
      fotos = fotos.filter(function (f, k) { return k !== i; });
      reihe = reihe.filter(function (k) { return k !== i; }).map(function (k) { return k > i ? k - 1 : k; });
      gepickt = -1; meldung.textContent = "";
      bauen();
      o.herausnehmen(i, stelle);
      if (o.wahl) o.wahl(reihe.slice());
    }
    // lange halten (350 ms), dann ziehen: das Foto wandert an die Stelle des gewählten Fotos darunter
    var gezogen = false, griff = null;
    function druecken(e, i) {
      if (e.button > 0 || reihe.indexOf(i) < 0) return;
      var x0 = e.clientX, y0 = e.clientY, b = knoepfe[i], uhr = null, aktiv = false;
      function los() {
        aktiv = true; gezogen = true; gepickt = -1; b.classList.add("gs-zieht");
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
        if (nach >= 0 && von >= 0) versetzen(von, nach);
      }
      // Nach dem langen Halten darf der Finger das Foto ziehen, ohne dass der Streifen oder die Seite rollt (touch-action erlaubt dort
      // das Wischen, 1.2.0). Nur am Knopf selbst und nicht passiv, sonst wirkt preventDefault nicht.
      function halt(ev) { if (aktiv && ev.cancelable) ev.preventDefault(); }
      b.addEventListener("touchmove", halt, { passive: false });
      function ende() {
        clearTimeout(uhr); b.classList.remove("gs-zieht"); b.removeEventListener("touchmove", halt, { passive: false });
        var d = wurzel.document; d.removeEventListener("pointermove", weg, true); d.removeEventListener("pointerup", ende, true); d.removeEventListener("pointercancel", ende, true);
        griff = null;
        if (aktiv) setTimeout(function () { gezogen = false; }, 0);   // der Klick nach dem Loslassen zählt nicht
      }
      uhr = setTimeout(los, o.halten || 350);
      // am Dokument horchen: beim Umsortieren wandert das Bildchen im DOM, dabei kann der Browser die Zeiger-Bindung lösen (sonst bliebe es „gezogen“)
      var d = wurzel.document; d.addEventListener("pointermove", weg, true); d.addEventListener("pointerup", ende, true); d.addEventListener("pointercancel", ende, true);
      griff = { ende: ende };
    }
    bauen();
    return fertig(t, {
      wert: function () { return reihe.slice(); },
      setzen: function (r) { reihe = alle ? reiheAlle(r, fotos.length) : reiheSauber(r, fotos.length, max); gepickt = -1; meldung.textContent = ""; zeigen(); },
      // neue Fotos; bei „alle“ ohne r in der gegebenen Reihenfolge (die App hat schon umsortiert)
      // neue Fotos: eine angefangene Wahl zum Versetzen gilt nicht mehr (z. B. Gruppenwechsel; Fund aus dem Einbau in Imagiclique)
      fotos: function (f, r) { if (griff) griff.ende(); gepickt = -1; fotos = (f || []).slice(); reihe = alle ? reiheAlle(r, fotos.length) : reiheSauber(r == null ? reihe : r, fotos.length, max); bauen(); },
      gepickt: function () { return gepickt; }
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
    // ab 1.4.0: Knopf „✨ Mit KI verbessern“ – gestalten ruft nur ki() der App auf (ohne ki kein Knopf)
    var kiKnopf = null;
    if (typeof o.ki === "function") {
      var T = texteVon(o);
      kiKnopf = knopf("ds-knopf ds-zweit gs-ki", T.ki);
      kiKnopf.addEventListener("click", function () { o.ki(); });
      t.appendChild(kiKnopf);
    }
    return fertig(t, {
      kiKnopf: kiKnopf,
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
  // Gruppen: Anlässe der bewegten Sticker (Katalog), ab 1.3.0 mit emoji: true dazu „Zuletzt“ (Schlüssel zuletzt) und die Emoji-Gruppen.
  // Ohne emoji bleibt alles wie bis 1.2.0. nurEmoji: nur Emoji (z. B. zum Einfügen in einen Text).
  function stickerwahl(beh, o) {
    o = o || {};
    if (o.wisch && o.streifen == null) { var k2 = {}; for (var k in o) k2[k] = o[k]; k2.streifen = true; o = k2; }   // ab 1.4.0: Gruppen als Streifen zum Wischen
    var T = texteVon(o), ST = o.sticker && o.sticker.KATALOG ? o.sticker : wurzel.ImagicosmosSticker, t = teilAnlegen(beh, "sticker", o.titel || null);
    var melden = typeof o.sticker === "function" ? o.sticker : null;
    var katalog = o.nurEmoji ? [] : (o.katalog || (ST && ST.KATALOG) || []), mitEmoji = !!(o.emoji || o.nurEmoji);
    var hinweisText = o.hinweis === false ? null : (o.hinweis || (o.nurEmoji ? null : T.stickerHinweis));
    var reiter = el("div", "gs-reiter" + (o.streifen ? " gs-streifen" : "")), kacheln = el("div", "gs-kacheln");
    if (o.streifen) randSetzen(reiter, o.rand);
    reiter.setAttribute("role", "group"); reiter.setAttribute("aria-label", o.titel || T.stickerGruppen);
    t.appendChild(reiter); t.appendChild(kacheln);
    if (hinweisText) t.appendChild(el("p", "gs-hinweis", hinweisText));
    var gesperrt = false, reiterKnoepfe = {}, gruppen = [], jetzt = null;
    function gruppenBauen() {
      gruppen = katalog.map(function (k) { return { id: k.anlass, name: k.name, anim: k.anim || [] }; });
      if (mitEmoji) {
        var z = emojiZuletzt(o.zuletzt);
        if (z.length) gruppen.push({ id: "zuletzt", name: T.zuletzt, liste: z });
        EMOJI.forEach(function (g) { gruppen.push({ id: "emoji:" + g.name, name: g.name, liste: g.liste }); });
      }
    }
    function gruppe(id) { return gruppen.filter(function (g) { return g.id === id; })[0]; }
    function reiterBauen() {
      reiter.textContent = ""; reiterKnoepfe = {};
      gruppen.forEach(function (g) {
        var b = knopf("gs-knopf", g.name);
        if (g.anim) b.dataset.anlass = g.id; else b.dataset.gruppe = g.id;
        b.onclick = function () {
          if (g.id === "zuletzt") g.liste = emojiZuletzt(o.zuletzt).length ? emojiZuletzt(o.zuletzt) : g.liste;   // beim Öffnen neu geordnet
          jetzt = g.id; zeigen(); insBild(reiter, b); if (g.anim && o.anlassWahl) o.anlassWahl(g.id);
        };
        reiterKnoepfe[g.id] = b; reiter.appendChild(b);
      });
      markieren();
    }
    function markieren() { for (var id in reiterKnoepfe) { var an = id === jetzt; reiterKnoepfe[id].classList.toggle("gs-an", an); reiterKnoepfe[id].setAttribute("aria-pressed", an); } }
    function emojiGewaehlt(e) {
      var war = emojiZuletzt(o.zuletzt).length;
      emojiMerken(o.zuletzt, e);
      // „Zuletzt“ erscheint beim ersten gemerkten Emoji als Reiter; die Kacheln bleiben stehen (kein Springen unter dem Finger, Fokus bleibt).
      // In „Zuletzt“ selbst ordnet sich die Liste erst beim nächsten Öffnen neu.
      if (o.zuletzt && !war && emojiZuletzt(o.zuletzt).length) { gruppenBauen(); reiterBauen(); }
      if (melden) melden({ e: e });
    }
    function zeigen() {
      if (!gruppe(jetzt)) jetzt = gruppen[0] ? gruppen[0].id : null;
      markieren();
      kacheln.textContent = "";
      var g = gruppe(jetzt);
      kacheln.classList.toggle("gs-emojis", !!(g && g.liste));
      if (!g) return;
      if (g.anim) g.anim.forEach(function (kennung) {
        var b = ST && ST.kachel ? ST.kachel(kennung, { px: o.px || 52, klasse: "gs-kachel" }) : knopf("gs-kachel", kennung);
        b.disabled = gesperrt; b.dataset.sticker = kennung;
        b.addEventListener("click", function () { if (o.wahl) o.wahl(kennung); if (melden) melden({ a: kennung }); });
        kacheln.appendChild(b);
      });
      else g.liste.forEach(function (e) {
        var b = knopf("gs-emoji", e);
        b.disabled = gesperrt; b.dataset.emoji = e; b.setAttribute("aria-label", e);
        b.addEventListener("click", function () { emojiGewaehlt(e); });
        kacheln.appendChild(b);
      });
    }
    gruppenBauen(); reiterBauen();
    jetzt = o.anlass && gruppe(o.anlass) ? o.anlass : (o.gruppe && gruppe(o.gruppe) ? o.gruppe : null);
    zeigen();
    return fertig(t, {
      wert: function () { return jetzt; },
      setzen: function (id) { if (gruppe(id)) { jetzt = id; zeigen(); } },
      // „Zuletzt“ neu lesen (z. B. nach einer Wahl in einem anderen Teil mit demselben Schlüssel)
      neu: function () { gruppenBauen(); reiterBauen(); zeigen(); },
      sperren: function (an) { gesperrt = !!an; Array.prototype.forEach.call(kacheln.children, function (b) { b.disabled = gesperrt; }); }
    });
  }

  // Dieselbe Auswahl als Blatt von unten (wie in Imagiclique): Titel, Gruppen als Streifen, Kacheln, „Schließen“.
  // Antippen schließt das Blatt und meldet sticker({ a } | { e }) bzw. wahl(kennung). Esc und Tipp daneben schließen ohne Wahl.
  var offenesBlatt = null;   // nur ein Blatt zur Zeit (wie sheet() in Imagiclique)
  function stickerblatt(o) {
    o = o || {};
    var vorherBlatt = offenesBlatt;
    var T = texteVon(o), d = wurzel.document, vorher = vorherBlatt ? null : d.activeElement;
    if (vorherBlatt) { vorher = vorherBlatt.vorher; vorherBlatt.schliessen(true); }
    var blatt = el("dialog", "gs-blatt"), kopf = el("h3", "gs-blatt-titel", o.titel || T.sticker), inhalt = el("div", "gs-blatt-inhalt");
    var zu = knopf("gs-knopf gs-blatt-zu", T.schliessen), offen = true;
    blatt.setAttribute("aria-label", o.titel || T.sticker);
    blatt.appendChild(kopf); blatt.appendChild(inhalt); blatt.appendChild(zu);
    function schliessen(ersetzt) {
      if (!offen) return; offen = false;
      if (offenesBlatt && offenesBlatt.element === blatt) offenesBlatt = null;
      try { blatt.close(); } catch (x) { /* schon zu */ }
      if (blatt.parentNode) blatt.parentNode.removeChild(blatt);
      if (ersetzt !== true && vorher && vorher.focus && vorher.isConnected) { try { vorher.focus({ preventScroll: true }); } catch (x) { /* ohne */ } }
      if (o.zu) o.zu();
    }
    var teilO = {}; for (var k in o) teilO[k] = o[k];
    teilO.titel = null; teilO.streifen = true;
    if (o.hinweis == null) teilO.hinweis = false;   // im Blatt ohne Hinweis (wie Imagiclique), eigener Text möglich
    if (o.px == null) teilO.px = 56;                // Kacheln wie in Imagiclique
    teilO.wahl = null;
    teilO.sticker = function (w) { schliessen(); if (w.a && o.wahl) o.wahl(w.a); if (typeof o.sticker === "function") o.sticker(w); };
    var teil = stickerwahl(inhalt, teilO);
    zu.onclick = schliessen;
    blatt.addEventListener("cancel", function (e) { e.preventDefault(); schliessen(); });
    blatt.addEventListener("click", function (e) { if (e.target === blatt) { var r = blatt.getBoundingClientRect(); if (e.clientY < r.top || e.clientY > r.bottom || e.clientX < r.left || e.clientX > r.right) schliessen(); } });
    d.body.appendChild(blatt);
    if (blatt.showModal) blatt.showModal(); else blatt.setAttribute("open", "");
    var an = blatt.querySelector(".gs-reiter .gs-an");
    if (an) { insBild(teil.element.querySelector(".gs-reiter"), an, false); try { an.focus({ preventScroll: true }); } catch (x) { /* ohne */ } }
    offenesBlatt = { element: blatt, teil: teil, schliessen: schliessen, vorher: vorher };
    return offenesBlatt;
  }

  var M = {
    VERSION: VERSION, TEXTE: TEXTE,
    reiheUmschalten: reiheUmschalten, reiheVerschieben: reiheVerschieben, anzeigeFolge: anzeigeFolge, reiheSauber: reiheSauber, reiheAlle: reiheAlle,
    EMOJI: EMOJI, EMOJI_SCHRIFT: EMOJI_SCHRIFT, emojiGueltig: emojiGueltig, emojiZuletzt: emojiZuletzt, emojiMerken: emojiMerken, emojiZeichnen: emojiZeichnen,
    logoHinweis: logoHinweis, logoRest: logoRest, vorlageText: vorlageText, probeText: probeText, stilHintergrund: stilHintergrund, textArt: textArt, textStellen: textStellen, textBei: textBei,
    vorlagen: vorlagen, stile: stile, schriften: schriften, logo: logo, darstellung: darstellung, fotoreihe: fotoreihe, texte: texte, stickerwahl: stickerwahl, stickerblatt: stickerblatt
  };
  if (typeof module === "object" && module.exports) module.exports = M;
  else wurzel.ImagicosmosGestalten = M;
})(typeof window !== "undefined" ? window : this);
