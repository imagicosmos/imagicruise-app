// Imagicruise – Foto vergrößern (Karte #200): zwei Finger, Mausrad, doppelt tippen; vergrößert mit einem Finger verschieben,
// sonst seitlich wischen zum nächsten Foto. Kennt nur eine Bühne und das Bild darin, nichts von Reisen (kann ein Baustein werden).
//   var zoom = ImagicruiseFotoZoom.an(buehne, bild, { wischen: function (um) {…}, geaendert: function (faktor) {…}, rollen: Element });
//   zoom.umschalten(); zoom.zuruecksetzen(); zoom.faktor();
(function () {
  "use strict";
  var MAX = 6, DOPPELT = 2.5;
  // Lage begrenzen (eine Achse): kleiner als die Bühne → mittig, sonst kein leerer Rand. l = Platz des Bildes ohne Zoom
  function begrenzen(v, l, laenge, buehne, s) {
    var g = laenge * s;
    return (g <= buehne + 0.5 ? (buehne - g) / 2 - l : Math.min(-l, Math.max(buehne - l - g, v))) + 0;   // + 0: nie „-0“
  }
  // Neue Lage, wenn an der Stelle c (in der Bühne) von s auf t gezoomt wird: Der Bildpunkt unter c bleibt dort
  function lageNach(v, l, c, s, t) { return c - l - (c - l - v) / s * t; }
  function an(buehne, bild, o) {
    o = o || {};
    var s = 1, x = 0, y = 0, finger = {}, abstand = 0, mitte = null, start = null, tipp = null;
    function mass() { return { l: bild.offsetLeft, t: bild.offsetTop, w: bild.offsetWidth, h: bild.offsetHeight, W: buehne.clientWidth, H: buehne.clientHeight }; }
    function setzen() {
      var m = mass();
      if (s <= 1.01) { s = 1; x = y = 0; } else { x = begrenzen(x, m.l, m.w, m.W, s); y = begrenzen(y, m.t, m.h, m.H, s); }
      bild.style.transform = s === 1 ? "" : "translate(" + x.toFixed(1) + "px," + y.toFixed(1) + "px) scale(" + s.toFixed(3) + ")";
      buehne.classList.toggle("fz-gross", s > 1);
      if (o.geaendert) o.geaendert(s);
    }
    function zoomen(t, cx, cy) {
      var m = mass();
      t = Math.max(1, Math.min(MAX, t));
      x = lageNach(x, m.l, cx, s, t); y = lageNach(y, m.t, cy, s, t); s = t; setzen();
    }
    function stelle(ev) { var r = buehne.getBoundingClientRect(); return { x: ev.clientX - r.left - buehne.clientLeft, y: ev.clientY - r.top - buehne.clientTop }; }
    function paar() {
      var k = Object.keys(finger), a = finger[k[0]], b = finger[k[1]];
      return { d: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    }
    function anzahl() { return Object.keys(finger).length; }
    buehne.addEventListener("pointerdown", function (ev) {
      if (ev.pointerType === "mouse" && ev.button !== 0 || anzahl() >= 2) return;
      try { buehne.setPointerCapture(ev.pointerId); } catch (e) { /* egal */ }
      var p = finger[ev.pointerId] = stelle(ev);
      if (anzahl() === 1) start = { x: p.x, y: p.y, um: Date.now(), nur: true };
      else { var q = paar(); abstand = q.d; mitte = q; if (start) start.nur = false; tipp = null; }
    });
    buehne.addEventListener("pointermove", function (ev) {
      var alt = finger[ev.pointerId];
      if (!alt) return;
      var p = finger[ev.pointerId] = stelle(ev);
      if (anzahl() === 2) {
        var q = paar();
        x += q.x - mitte.x; y += q.y - mitte.y;
        zoomen(s * q.d / abstand, q.x, q.y);
        abstand = q.d; mitte = q;
      } else if (s > 1) { x += p.x - alt.x; y += p.y - alt.y; setzen(); }
      else if (o.rollen && ev.pointerType !== "mouse" && Math.abs(p.y - start.y) > Math.abs(p.x - start.x)) o.rollen.scrollTop -= p.y - alt.y;   // senkrecht: das Fenster rollt weiter
    });
    function los(ev) {
      var p = finger[ev.pointerId];
      if (!p) return;
      delete finger[ev.pointerId];
      if (anzahl()) return;                                   // der zweite Finger liegt noch: weiter verschieben
      var a = start; start = null;
      if (!a || !a.nur || ev.type !== "pointerup") return;
      var dx = p.x - a.x, dy = p.y - a.y, jetzt = Date.now();
      if (Math.hypot(dx, dy) < 12) {
        if (tipp && jetzt - tipp.um < 350 && Math.hypot(p.x - tipp.x, p.y - tipp.y) < 40) { tipp = null; zoomen(s > 1 ? 1 : DOPPELT, p.x, p.y); }
        else tipp = { x: p.x, y: p.y, um: jetzt };
      } else if (s === 1 && o.wischen && Math.abs(dx) > 50 && Math.abs(dx) > 1.5 * Math.abs(dy)) o.wischen(dx < 0 ? 1 : -1);
    }
    buehne.addEventListener("pointerup", los);
    buehne.addEventListener("pointercancel", los);
    buehne.addEventListener("wheel", function (ev) {
      if (!ev.ctrlKey && s === 1 && ev.deltaY > 0) return;    // nichts zu verkleinern: das Fenster rollt
      ev.preventDefault();
      var p = stelle(ev);
      zoomen(s * Math.exp(-Math.max(-100, Math.min(100, ev.deltaY)) * 0.003), p.x, p.y);
    }, { passive: false });
    return {
      faktor: function () { return s; },
      zuruecksetzen: function () { s = 1; setzen(); },
      umschalten: function () { zoomen(s > 1 ? 1 : DOPPELT, buehne.clientWidth / 2, buehne.clientHeight / 2); }
    };
  }
  var api = { an: an, _intern: { begrenzen: begrenzen, lageNach: lageNach } };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (typeof window !== "undefined") window.ImagicruiseFotoZoom = api;
})();
