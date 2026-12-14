/* Декор: цветы сакуры на ветке и иллюстрация на главном экране. Только рисование, без логики игры. */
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

  /* ---------- цветы на ветке ---------- */
  function blossoms() {
    var host = document.getElementById('blossoms');
    if (!host) return;
    var r = rng(7);
    function flower(x, y, s) {
      var g = el('g', { transform: 'translate(' + x.toFixed(1) + ' ' + y.toFixed(1) + ') rotate(' + Math.round(r() * 72) + ') scale(' + s.toFixed(2) + ')' }, host);
      el('use', { href: r() < 0.55 ? '#bl1' : '#bl2', x: -12, y: -12, width: 24, height: 24 }, g);
    }
    ['b0', 'b1', 'b2', 'b3'].forEach(function (id, idx) {
      var p = document.getElementById(id), len = p.getTotalLength(), n = [26, 12, 12, 10][idx];
      for (var i = 0; i < n; i++) {
        var pt = p.getPointAtLength(len * (0.12 + 0.88 * (i / n)));
        var a = r() * Math.PI * 2, d = 4 + r() * 26;
        flower(pt.x + Math.cos(a) * d, pt.y + Math.sin(a) * d, 0.7 + r() * 0.75);
      }
    });
    for (var j = 0; j < 14; j++) flower(300 + r() * 120, 725 + r() * 45, 0.6 + r() * 0.6); // кусты внизу справа
  }

  /* ---------- иллюстрация главного экрана ---------- */
  function hero() {
    var host = document.getElementById('hero');
    if (!host) return;
    var svg = el('svg', { viewBox: '0 0 360 250', role: 'img', 'aria-label': 'Два усміхнені камінці грають на дошці' }, host);
    var defs = el('defs', {}, svg);
    var lg = el('linearGradient', { id: 'hw', x1: 0, y1: 0, x2: 1, y2: 1 }, defs);
    el('stop', { offset: 0, 'stop-color': '#ffe09a' }, lg); el('stop', { offset: 1, 'stop-color': '#f3b95c' }, lg);
    var bw = el('radialGradient', { id: 'sw', cx: '.35', cy: '.3', r: '.85' }, defs);
    el('stop', { offset: 0, 'stop-color': '#fff' }, bw); el('stop', { offset: 0.65, 'stop-color': '#f1f3fa' }, bw); el('stop', { offset: 1, 'stop-color': '#c4cbe0' }, bw);
    var bb = el('radialGradient', { id: 'sb', cx: '.35', cy: '.3', r: '.85' }, defs);
    el('stop', { offset: 0, 'stop-color': '#6a7088' }, bb); el('stop', { offset: 0.5, 'stop-color': '#242838' }, bb); el('stop', { offset: 1, 'stop-color': '#07080d' }, bb);

    var a = 0.9, b = -0.12, c = 0.42, d = 0.52, e = 42, f = 78, S = 220;
    function P(x, y) { return [e + a * x + c * y, f + b * x + d * y]; }
    function poly(pts) { return pts.map(function (p) { return p[0].toFixed(1) + ',' + p[1].toFixed(1); }).join(' '); }
    var corners = [P(0, 0), P(S, 0), P(S, S), P(0, S)];
    // толщина доски
    el('polygon', { points: poly(corners.map(function (p) { return [p[0], p[1] + 11]; })), fill: '#a95d17' }, svg);
    el('polygon', { points: poly(corners.map(function (p) { return [p[0], p[1] + 6]; })), fill: '#c97a22', stroke: '#8f4d10', 'stroke-width': 2, 'stroke-linejoin': 'round' }, svg);
    el('polygon', { points: poly(corners), fill: 'url(#hw)', stroke: '#c07a24', 'stroke-width': 3, 'stroke-linejoin': 'round' }, svg);
    var N = 9, G = 24, M = 14, path = '';
    for (var i = 0; i < N; i++) {
      var p1 = P(M, M + i * G), p2 = P(M + (N - 1) * G, M + i * G), q1 = P(M + i * G, M), q2 = P(M + i * G, M + (N - 1) * G);
      path += 'M' + p1[0].toFixed(1) + ' ' + p1[1].toFixed(1) + 'L' + p2[0].toFixed(1) + ' ' + p2[1].toFixed(1) + 'M' + q1[0].toFixed(1) + ' ' + q1[1].toFixed(1) + 'L' + q2[0].toFixed(1) + ' ' + q2[1].toFixed(1);
    }
    el('path', { d: path, stroke: '#9a5a1e', 'stroke-width': 1.2, fill: 'none', opacity: 0.85 }, svg);
    [[2, 2], [6, 2], [4, 4], [2, 6], [6, 6]].forEach(function (s) {
      var p = P(M + s[0] * G, M + s[1] * G); el('ellipse', { cx: p[0], cy: p[1], rx: 3, ry: 2.4, fill: '#7a4210' }, svg);
    });
    var stones = [[3, 1, 'b'], [4, 2, 'w'], [3, 3, 'w'], [2, 3, 'b'], [5, 3, 'b'], [4, 4, 'b'], [5, 4, 'w'], [3, 5, 'w'], [4, 6, 'b'], [6, 5, 'w'], [1, 5, 'b'], [2, 4, 'w'], [6, 3, 'w'], [7, 4, 'b']];
    stones.forEach(function (s) {
      var p = P(M + s[0] * G, M + s[1] * G);
      el('ellipse', { cx: p[0] + 2, cy: p[1] + 6, rx: 10.5, ry: 6, fill: 'rgba(90,50,10,.3)' }, svg);
      el('ellipse', { cx: p[0], cy: p[1], rx: 10.5, ry: 9.2, fill: s[2] === 'b' ? 'url(#sb)' : 'url(#sw)', stroke: s[2] === 'b' ? '#0b0c12' : '#aab3d0', 'stroke-width': 1.2 }, svg);
      el('ellipse', { cx: p[0] - 3.5, cy: p[1] - 4, rx: 4, ry: 2, fill: '#fff', opacity: s[2] === 'b' ? 0.4 : 0.85, transform: 'rotate(-30 ' + (p[0] - 3.5) + ' ' + (p[1] - 4) + ')' }, svg);
    });

    function bowl(x, y, color) {
      var g = el('g', { transform: 'translate(' + x + ' ' + y + ')' }, svg);
      el('path', { d: 'M-34 -4 Q-30 30 0 32 Q30 30 34 -4Z', fill: '#b9651b', stroke: '#8b4510', 'stroke-width': 2.5, 'stroke-linejoin': 'round' }, g);
      el('ellipse', { cx: 0, cy: -4, rx: 34, ry: 9, fill: '#d98b2d', stroke: '#8b4510', 'stroke-width': 2.5 }, g);
      for (var k = 0; k < 7; k++) {
        var sx = -24 + k * 8 + (k % 2) * 2, sy = -12 - (k % 3) * 3;
        el('ellipse', { cx: sx, cy: sy, rx: 9, ry: 7.5, fill: color === 'b' ? 'url(#sb)' : 'url(#sw)', stroke: color === 'b' ? '#0b0c12' : '#aab3d0', 'stroke-width': 1 }, g);
      }
    }
    bowl(34, 218, 'w');
    bowl(330, 232, 'b');

    function mascot(cx, cy, r, id, raise) {
      var g = el('g', {}, svg);
      var col = '#20222e';
      // руки
      el('path', { d: 'M' + (cx - r * 0.92) + ' ' + (cy + r * 0.12) + ' Q' + (cx - r * 1.25) + ' ' + (cy - r * 0.2) + ' ' + (cx - r * 1.12) + ' ' + (cy - r * (raise ? 0.75 : 0.4)), stroke: col, 'stroke-width': 7, fill: 'none', 'stroke-linecap': 'round' }, g);
      el('path', { d: 'M' + (cx + r * 0.92) + ' ' + (cy + r * 0.12) + ' Q' + (cx + r * 1.25) + ' ' + (cy - r * 0.2) + ' ' + (cx + r * 1.12) + ' ' + (cy - r * (raise ? 0.75 : 0.4)), stroke: col, 'stroke-width': 7, fill: 'none', 'stroke-linecap': 'round' }, g);
      el('circle', { cx: cx - r * 1.12, cy: cy - r * (raise ? 0.75 : 0.4), r: 8.5, fill: '#fff', stroke: col, 'stroke-width': 3 }, g);
      el('circle', { cx: cx + r * 1.12, cy: cy - r * (raise ? 0.75 : 0.4), r: 8.5, fill: '#fff', stroke: col, 'stroke-width': 3 }, g);
      // тень и тело
      el('ellipse', { cx: cx + 4, cy: cy + r * 0.98, rx: r * 0.8, ry: 7, fill: 'rgba(60,30,0,.28)' }, g);
      var u = el('use', { href: '#' + id, x: cx - r, y: cy - r, width: r * 2, height: r * 2 }, g);
      return u;
    }
    mascot(70, 92, 48, 'mw', true);
    mascot(290, 170, 46, 'mb', true);
    // искры
    [[108, 40], [318, 96], [200, 22]].forEach(function (s) {
      el('path', { d: 'M' + s[0] + ' ' + (s[1] - 9) + ' l2.6 6.4 6.4 2.6 -6.4 2.6 -2.6 6.4 -2.6 -6.4 -6.4 -2.6 6.4 -2.6z', fill: '#fff8c4', stroke: '#fff', 'stroke-width': 1.5, 'stroke-linejoin': 'round' }, svg);
    });
  }

  blossoms();
  hero();
})();
