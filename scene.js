/* Декор: хаотичный комикс-коллаж (зелёный / чёрный / жёлтый) и иллюстрация главного экрана.
   Всё нарисовано кодом с нуля. Только рисование, без логики игры. */
(function () {
  'use strict';
  var NS = 'http://www.w3.org/2000/svg';
  function el(name, attrs, parent) {
    var n = document.createElementNS(NS, name);
    for (var k in attrs) n.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(n);
    return n;
  }
  function rng(seed) { var s = seed; return function () { s = (s * 16807) % 2147483647; return s / 2147483647; }; }
  var Y = '#f6e51c', K = '#070b07';
  var GREENS = [['#19913f', '#0e5f2a'], ['#0f6b2c', '#083f1b'], ['#0b2a15', '#050d07'], ['#1c9c44', '#106a2e'], ['#0a3a1a', '#06180c']];
  var WORDS = ['БУМ!', 'БАМ!', 'УАУ!', 'ГО!', 'БАХ!', 'ТІЩ!'];

  function f(v) { return v.toFixed(1); }

  /* ---------- фон ---------- */
  function collage() {
    var svg = document.getElementById('scribbles');
    if (!svg) return;
    var r = rng(23), defs = el('defs', {}, svg);
    var dots = el('pattern', { id: 'ht', width: 7, height: 7, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(30)' }, defs);
    el('circle', { cx: 3.5, cy: 3.5, r: 1.5, fill: K, opacity: 0.55 }, dots);
    el('rect', { width: 400, height: 800, fill: K }, svg);

    function burst(cx, cy, R, rot, fill, stroke, sw, spikes) {
      var d = '', n = spikes || 11;
      for (var i = 0; i < n * 2; i++) {
        var a = (i / (n * 2)) * Math.PI * 2 + rot, rr = i % 2 ? R * (0.52 + r() * 0.12) : R * (0.95 + r() * 0.1);
        d += (i ? 'L' : 'M') + f(cx + Math.cos(a) * rr) + ' ' + f(cy + Math.sin(a) * rr);
      }
      return el('path', { d: d + 'Z', fill: fill, stroke: stroke, 'stroke-width': sw, 'stroke-linejoin': 'round' }, svg);
    }
    function word(g, x, y, size, rot, text) {
      var t = el('text', { x: x, y: y, 'text-anchor': 'middle', transform: 'rotate(' + rot + ' ' + x + ' ' + y + ')', class: 'cw', 'font-size': size }, g);
      t.textContent = text;
    }

    var y = 0, pid = 0;
    while (y < 800) {
      var h = 70 + r() * 80, x = 0, skew = (r() - 0.5) * 26;
      while (x < 400) {
        var w = 90 + r() * 140; if (x + w > 380) w = 400 - x;
        var gId = 'pc' + (pid++);
        // многоугольник панели с косыми краями
        var pts = [[x + 3 + Math.max(0, skew), y + 3], [x + w - 3, y + 3 - Math.min(0, skew) * 0.2], [x + w - 3 - Math.max(0, -skew) * 0.6, y + h - 3], [x + 3, y + h - 3 + Math.min(0, skew) * 0.2]];
        var poly = pts.map(function (p) { return f(p[0]) + ',' + f(p[1]); }).join(' ');
        var cp = el('clipPath', { id: gId }, defs); el('polygon', { points: poly }, cp);
        var gr = el('linearGradient', { id: gId + 'g', x1: 0, y1: 0, x2: 1, y2: 1 }, defs), c = GREENS[(r() * GREENS.length) | 0];
        el('stop', { offset: 0, 'stop-color': c[0] }, gr); el('stop', { offset: 1, 'stop-color': c[1] }, gr);
        var g = el('g', { 'clip-path': 'url(#' + gId + ')' }, svg);
        el('polygon', { points: poly, fill: 'url(#' + gId + 'g)' }, g);
        if (r() < 0.55) el('polygon', { points: poly, fill: 'url(#ht)' }, g);
        var cx = x + w / 2 + (r() - 0.5) * 20, cy = y + h / 2 + (r() - 0.5) * 12, kind = (r() * 7) | 0;
        if (kind === 0 || kind === 1) { // взрыв со словом
          var R = Math.min(w, h) * (0.5 + r() * 0.25), rot = r() * 3;
          var b = burst(cx, cy, R, rot, K, Y, 3, 10 + ((r() * 4) | 0)); g.appendChild(b);
          word(g, cx, cy + R * 0.2, Math.max(22, R * 0.62), -8 + r() * 16, WORDS[(r() * WORDS.length) | 0]);
        } else if (kind === 2) { // лучи
          for (var i = 0; i < 26; i++) { var a = (i / 26) * Math.PI * 2; el('path', { d: 'M' + f(cx) + ' ' + f(cy) + 'L' + f(cx + Math.cos(a) * 260) + ' ' + f(cy + Math.sin(a) * 260), stroke: i % 2 ? Y : K, 'stroke-width': 2 + r() * 3, opacity: 0.55 }, g); }
          el('use', { href: '#mb', x: cx - 30, y: cy - 30, width: 60, height: 60 }, g);
        } else if (kind === 3) { // каракули-«текст» чёрным
          for (var row = 0; row < 9; row++) {
            var d = 'M' + f(x + 8) + ' ' + f(y + 10 + row * 12), cxx = x + 8;
            while (cxx < x + w - 10) { var ww = 3 + r() * 5; d += ' q' + f(ww * 0.5) + ' ' + f((r() < 0.5 ? -1 : 1) * (2 + r() * 5)) + ' ' + f(ww) + ' ' + f((r() - 0.5) * 2); cxx += ww; }
            el('path', { d: d, fill: 'none', stroke: K, 'stroke-width': 1.4, opacity: 0.8 }, g);
          }
        } else if (kind === 4) { // молния и звёзды
          el('path', { d: 'M' + f(cx - 6) + ' ' + f(y + 6) + 'L' + f(cx + 14) + ' ' + f(cy - 4) + 'L' + f(cx + 2) + ' ' + f(cy - 2) + 'L' + f(cx + 18) + ' ' + f(y + h - 6) + 'L' + f(cx - 10) + ' ' + f(cy + 8) + 'L' + f(cx + 2) + ' ' + f(cy + 6) + 'Z', fill: Y, stroke: K, 'stroke-width': 2.5, 'stroke-linejoin': 'round' }, g);
          for (var k = 0; k < 3; k++) el('path', { d: 'M' + f(x + 14 + r() * (w - 28)) + ' ' + f(y + 14 + r() * (h - 28)) + 'l3 8 8 3 -8 3 -3 8 -3 -8 -8 -3 8 -3z', fill: Y, opacity: 0.9 }, g);
        } else if (kind === 5) { // огонь (контур)
          var fx = cx, fy = y + h - 6, fd = 'M' + f(fx - 36) + ' ' + f(fy);
          for (var q = 0; q < 6; q++) { var bx = fx - 36 + q * 14; fd += ' Q' + f(bx + 2) + ' ' + f(fy - 30 - r() * 22) + ' ' + f(bx + 14) + ' ' + f(fy - 6 - r() * 8); }
          el('path', { d: fd + ' L' + f(fx + 48) + ' ' + f(fy) + 'Z', fill: K, stroke: Y, 'stroke-width': 3, 'stroke-linejoin': 'round' }, g);
          word(g, cx, cy - 6, Math.min(34, h * 0.4), -4 + r() * 8, WORDS[(r() * WORDS.length) | 0]);
        } else { // персонаж-камень в панели
          el('use', { href: r() < 0.6 ? '#mb' : '#mw', x: cx - 34, y: cy - 34, width: 68, height: 68 }, g);
          burst(cx, cy, 44, r() * 3, 'none', K, 2, 9);
        }
        el('polygon', { points: poly, fill: 'none', stroke: K, 'stroke-width': 4, 'stroke-linejoin': 'round' }, svg);
        x += w;
      }
      y += h;
    }
  }

  /* ---------- иллюстрация главного экрана ---------- */
  function hero() {
    var host = document.getElementById('hero');
    if (!host) return;
    var svg = el('svg', { viewBox: '0 0 360 250', role: 'img', 'aria-label': 'Два камінці-герої грають на дошці' }, host);
    var defs = el('defs', {}, svg);
    var gp = el('linearGradient', { id: 'hb', x1: 0, y1: 0, x2: 1, y2: 1 }, defs);
    el('stop', { offset: 0, 'stop-color': '#12361d' }, gp); el('stop', { offset: 1, 'stop-color': '#071a0d' }, gp);

    // вспышка за героями
    var d = '', n = 13, cx0 = 250, cy0 = 118;
    for (var i = 0; i < n * 2; i++) { var a = (i / (n * 2)) * Math.PI * 2, rr = i % 2 ? 62 : 108; d += (i ? 'L' : 'M') + (cx0 + Math.cos(a) * rr * 1.15).toFixed(1) + ' ' + (cy0 + Math.sin(a) * rr * 0.9).toFixed(1); }
    el('path', { d: d + 'Z', fill: Y, stroke: K, 'stroke-width': 3, 'stroke-linejoin': 'round', opacity: 0.95 }, svg);

    var g = el('g', { transform: 'rotate(-6 130 135)' }, svg);
    el('rect', { x: 30, y: 38, width: 196, height: 192, rx: 6, fill: K, transform: 'translate(8 9)' }, g);
    el('rect', { x: 30, y: 38, width: 196, height: 192, rx: 6, fill: 'url(#hb)', stroke: Y, 'stroke-width': 3.5 }, g);
    var N = 7, S = 26, ox = 53, oy = 62, gd = '';
    for (var k = 0; k < N; k++) { gd += 'M' + ox + ' ' + (oy + k * S) + 'H' + (ox + (N - 1) * S) + 'M' + (ox + k * S) + ' ' + oy + 'V' + (oy + (N - 1) * S); }
    el('path', { d: gd, fill: 'none', stroke: Y, 'stroke-width': 1.8, opacity: 0.9 }, g);
    [[2, 1, 'b'], [3, 2, 'w'], [2, 3, 'w'], [1, 2, 'b'], [4, 2, 'b'], [3, 4, 'b'], [4, 3, 'w'], [1, 4, 'w'], [5, 4, 'b'], [2, 5, 'w']].forEach(function (s) {
      var cx = ox + s[0] * S, cy = oy + s[1] * S;
      el('circle', { cx: cx + 2.5, cy: cy + 3, r: 11, fill: 'rgba(0,0,0,.5)' }, g);
      el('circle', { cx: cx, cy: cy, r: 11, fill: s[2] === 'b' ? '#050805' : '#fffdf0', stroke: s[2] === 'b' ? Y : K, 'stroke-width': 2.4 }, g);
      el('path', { d: 'M' + (cx - 6) + ' ' + (cy - 5) + 'Q' + (cx - 4) + ' ' + (cy - 8) + ' ' + cx + ' ' + (cy - 9), fill: 'none', stroke: '#fff', 'stroke-width': 1.8, 'stroke-linecap': 'round', opacity: s[2] === 'b' ? 0.4 : 0.9 }, g);
    });

    var t = el('text', { x: 250, y: 60, 'text-anchor': 'middle', class: 'cw', 'font-size': 30, transform: 'rotate(-8 250 60)' }, svg); t.textContent = 'БАМ!';
    el('ellipse', { cx: 262, cy: 226, rx: 50, ry: 8, fill: 'rgba(0,0,0,.5)' }, svg);
    el('use', { href: '#mb', x: 200, y: 84, width: 128, height: 128 }, svg);
    el('use', { href: '#mw', x: 6, y: 154, width: 80, height: 80 }, svg);
    [[330, 40], [120, 18], [346, 190], [20, 120]].forEach(function (s) {
      el('path', { d: 'M' + s[0] + ' ' + (s[1] - 9) + 'l2.6 6.4 6.4 2.6 -6.4 2.6 -2.6 6.4 -2.6 -6.4 -6.4 -2.6 6.4 -2.6z', fill: Y, stroke: K, 'stroke-width': 1.5, 'stroke-linejoin': 'round' }, svg);
    });
  }

  collage();
  hero();
})();
