/* Компьютерный соперник: эвристика (новичок) и поиск Монте-Карло по дереву (любитель, сильный). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./go-engine.js'));
  else root.GoAI = factory(root.GoEngine);
})(typeof self !== 'undefined' ? self : this, function (E) {
  'use strict';
  const { EMPTY, BLACK, WHITE, Game, geom, playInPlace, isOwnEye, areaScore, playout, libertiesOf, getKo } = E;
  const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

  // Время на ход (мс) по уровню и размеру доски
  const BUDGET = {
    mid: { 9: 1200, 13: 1800, 19: 2500 },
    hard: { 9: 3500, 13: 4500, 19: 6000 },
  };

  function linePrior(g, idx, filled) {
    const r = (idx / g.size) | 0, c = idx % g.size;
    const line = Math.min(r, c, g.size - 1 - r, g.size - 1 - c);
    if (line === 0) return -3;
    if (line === 1) return filled < 0.35 ? -0.5 : 0;
    if (line === 2 || line === 3) return filled < 0.35 ? 1.2 : 0.3;
    return 0;
  }

  function dist(g, a, b) {
    const dx = Math.abs((a % g.size) - (b % g.size)), dy = Math.abs(((a / g.size) | 0) - ((b / g.size) | 0));
    return Math.max(dx, dy);
  }

  // Полная оценка хода (с проверкой атари), используется на корне
  function fullPrior(board, g, idx, color, last, filled) {
    let s = linePrior(g, idx, filled);
    const o = 3 - color, nbs = g.nb[idx];
    for (let i = 0; i < nbs.length; i++) {
      const q = nbs[i], v = board[q];
      if (v === o) { const l = libertiesOf(board, g, q); if (l === 1) s += 5; else if (l === 2) s += 1.5; }
      else if (v === color) { const l = libertiesOf(board, g, q); if (l === 1) s += 4; else if (l === 2) s += 0.4; }
    }
    if (last >= 0) { const d = dist(g, idx, last); if (d <= 1) s += 2; else if (d <= 3) s += 1; }
    return s;
  }

  function cheapPrior(g, idx, last, filled) {
    let s = linePrior(g, idx, filled);
    if (last >= 0) { const d = dist(g, idx, last); if (d <= 1) s += 2; else if (d <= 3) s += 1; }
    return s + Math.random() * 0.6;
  }

  function candidates(game) {
    const color = game.toPlay;
    return game.legalMoves().filter((i) => !isOwnEye(game.board, game.g, i, color));
  }

  /* ---------- «новичок»: одна эвристика без поиска ---------- */
  function easyMove(game) {
    const cands = candidates(game);
    if (!cands.length) return { idx: -1, wr: 0.5 };
    const filled = game.moves.length / game.g.n;
    let best = -1, bestScore = -1e9;
    for (const i of cands) {
      const s = fullPrior(game.board, game.g, i, game.toPlay, game.last, filled) + Math.random() * 3.2;
      if (s > bestScore) { bestScore = s; best = i; }
    }
    return { idx: best, wr: 0.5 };
  }

  /* ---------- MCTS ---------- */
  class Node {
    constructor(parent, idx, mover, board, ko, untried) {
      this.parent = parent; this.idx = idx; this.mover = mover; this.board = board; this.ko = ko;
      this.children = []; this.untried = untried; this.visits = 0; this.wins = 0;
    }
  }

  function untriedFor(board, g, color, ko, last, filled) {
    const list = [];
    for (let i = 0; i < g.n; i++) {
      if (board[i] !== EMPTY || i === ko || isOwnEye(board, g, i, color)) continue;
      list.push({ i, p: cheapPrior(g, i, last, filled) });
    }
    list.sort((a, b) => a.p - b.p); // лучшие в конце — берём pop()
    return list.map((x) => x.i);
  }

  function mctsMove(game, ms) {
    const g = game.g, n = g.n, color = game.toPlay, komi = game.komi;
    const cands = candidates(game);
    if (!cands.length) return { idx: -1, wr: 0.5 };
    if (cands.length === 1) return { idx: cands[0], wr: 0.5 };
    const filled = game.moves.length / n;
    const rootUntried = cands.map((i) => ({ i, p: fullPrior(game.board, g, i, color, game.last, filled) + Math.random() * 0.5 }))
      .sort((a, b) => a.p - b.p).map((x) => x.i);
    const root = new Node(null, -1, 3 - color, game.board.slice(), game.ko, rootUntried);
    const owner = null;
    const end = now() + ms;
    let iter = 0;

    while (true) {
      if ((iter & 15) === 0 && now() > end) break;
      iter++;
      let node = root;
      // 1. выбор
      for (;;) {
        const maxCh = Math.max(3, Math.floor(1.6 * Math.sqrt(node.visits + 1)));
        if (node.untried.length > 0 && node.children.length < maxCh) break;
        if (!node.children.length) break;
        let bestC = null, bestV = -1;
        const lp = Math.log(node.visits + 1);
        for (const ch of node.children) {
          const v = ch.wins / (ch.visits + 1e-9) + 0.55 * Math.sqrt(lp / (ch.visits + 1e-9));
          if (v > bestV) { bestV = v; bestC = ch; }
        }
        node = bestC;
      }
      // 2. расширение
      if (node.untried.length > 0) {
        const next = 3 - node.mover;
        let child = null;
        while (node.untried.length && !child) {
          const idx = node.untried.pop();
          const b = node.board.slice();
          const c = playInPlace(b, g, idx, next);
          if (c < 0) continue;
          const ko = getKo();
          child = new Node(node, idx, next, b, ko, null);
          child.untried = untriedFor(b, g, 3 - next, ko, idx, filled);
          node.children.push(child);
        }
        if (child) node = child;
      }
      // 3. доигровка
      const b = node.board.slice();
      playout(b, g, 3 - node.mover, node.ko, n * 2);
      const sc = areaScore(b, g, owner);
      const blackWins = sc.black - (sc.white + komi) > 0;
      const winner = blackWins ? BLACK : WHITE;
      // 4. обратное распространение
      for (let p = node; p; p = p.parent) { p.visits++; if (p.mover === winner) p.wins++; }
    }

    let best = null;
    for (const ch of root.children) if (!best || ch.visits > best.visits) best = ch;
    if (!best) return { idx: cands[0], wr: 0.5, iter };
    return { idx: best.idx, wr: best.wins / best.visits, iter };
  }

  /* ---------- выбор хода с решением о пасе ---------- */
  function chooseMove(game, level) {
    const n = game.g.n;
    if (game.phase !== 'play') return { idx: -1, wr: 0.5 };
    const tooLong = game.moves.length > n * 1.3;
    let r = level === 'easy' ? easyMove(game) : mctsMove(game, BUDGET[level][game.size] || 1500);
    if (r.idx < 0) return { idx: -1, wr: r.wr };
    if (tooLong) return { idx: -1, wr: r.wr };
    // соперник спасовал: пасуем в ответ, если позиция выигрышная
    if (game.passes === 1) {
      if (level === 'easy') {
        // грубая оценка: считаем площадь как есть
        const s = game.score([]);
        if ((game.toPlay === BLACK) === (s.diff > 0)) return { idx: -1, wr: 0.7 };
      } else if (r.wr >= 0.58) return { idx: -1, wr: r.wr };
    }
    return r;
  }

  return { chooseMove, easyMove, mctsMove, BUDGET };
});
