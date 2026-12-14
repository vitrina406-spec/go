/* Движок игры Го. Работает и в браузере (window.GoEngine), и в Web Worker, и в Node (на сервере). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.GoEngine = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const EMPTY = 0, BLACK = 1, WHITE = 2;
  const MAXN = 361;

  /* ---------- геометрия доски ---------- */
  const geoms = {};
  function geom(size) {
    if (geoms[size]) return geoms[size];
    const n = size * size, nb = [], diag = [], near = [];
    for (let i = 0; i < n; i++) {
      const r = (i / size) | 0, c = i % size;
      const a = [], d = [];
      if (r > 0) a.push(i - size);
      if (r < size - 1) a.push(i + size);
      if (c > 0) a.push(i - 1);
      if (c < size - 1) a.push(i + 1);
      if (r > 0 && c > 0) d.push(i - size - 1);
      if (r > 0 && c < size - 1) d.push(i - size + 1);
      if (r < size - 1 && c > 0) d.push(i + size - 1);
      if (r < size - 1 && c < size - 1) d.push(i + size + 1);
      nb.push(Int16Array.from(a)); diag.push(Int16Array.from(d)); near.push(Int16Array.from(a.concat(d)));
    }
    return (geoms[size] = { size, n, nb, diag, near });
  }

  /* ---------- группы и дыхания ---------- */
  const stamp = new Int32Array(MAXN), libStamp = new Int32Array(MAXN);
  const stack = new Int16Array(MAXN + 8), grp = new Int16Array(MAXN);
  let stampN = 0, grpLen = 0, libCount = 0;

  // true, если у группы есть дыхание; камни группы остаются в grp[0..grpLen)
  function groupLib(board, g, idx) {
    const color = board[idx];
    stampN++;
    let sp = 0, gl = 0, libs = 0;
    stack[sp++] = idx; stamp[idx] = stampN;
    while (sp > 0) {
      const p = stack[--sp];
      grp[gl++] = p;
      const nbs = g.nb[p];
      for (let i = 0; i < nbs.length; i++) {
        const q = nbs[i], v = board[q];
        if (v === EMPTY) { if (libStamp[q] !== stampN) { libStamp[q] = stampN; libs++; } }
        else if (v === color && stamp[q] !== stampN) { stamp[q] = stampN; stack[sp++] = q; }
      }
    }
    grpLen = gl; libCount = libs;
    return libs > 0;
  }
  function libertiesOf(board, g, idx) { groupLib(board, g, idx); return libCount; }
  function groupStones(board, g, idx) { groupLib(board, g, idx); return Array.from(grp.subarray(0, grpLen)); }

  /* ---------- ход на месте ---------- */
  let koIdx = -1;
  // возвращает число снятых камней или -1, если ход незаконен (занято / самоубийство)
  function playInPlace(board, g, idx, color) {
    if (board[idx] !== EMPTY) return -1;
    board[idx] = color;
    const o = 3 - color, nbs = g.nb[idx];
    let captured = 0, lastCap = -1;
    for (let i = 0; i < nbs.length; i++) {
      const q = nbs[i];
      if (board[q] === o && !groupLib(board, g, q)) {
        lastCap = grp[0];
        for (let k = 0; k < grpLen; k++) board[grp[k]] = EMPTY;
        captured += grpLen;
      }
    }
    if (captured === 0 && !groupLib(board, g, idx)) { board[idx] = EMPTY; return -1; }
    koIdx = -1;
    if (captured === 1) {
      groupLib(board, g, idx);
      if (grpLen === 1 && libCount === 1) koIdx = lastCap;
    }
    return captured;
  }

  function isOwnEye(board, g, idx, color) {
    const nbs = g.nb[idx];
    for (let i = 0; i < nbs.length; i++) if (board[nbs[i]] !== color) return false;
    const d = g.diag[idx];
    let bad = 0;
    for (let i = 0; i < d.length; i++) if (board[d[i]] !== color) bad++;
    return d.length === 4 ? bad <= 1 : bad === 0;
  }

  /* ---------- подсчёт по площади (китайские правила) ---------- */
  function areaScore(board, g, owner) {
    const n = g.n;
    let b = 0, w = 0;
    stampN++;
    const st = stampN;
    for (let i = 0; i < n; i++) {
      const v = board[i];
      if (v === BLACK) { b++; if (owner) owner[i] = BLACK; } else if (v === WHITE) { w++; if (owner) owner[i] = WHITE; }
    }
    for (let i = 0; i < n; i++) {
      if (board[i] !== EMPTY || stamp[i] === st) continue;
      let sp = 0, cnt = 0, tb = false, tw = false;
      stack[sp++] = i; stamp[i] = st;
      while (sp > 0) {
        const p = stack[--sp];
        grp[cnt++] = p;
        const nbs = g.nb[p];
        for (let k = 0; k < nbs.length; k++) {
          const q = nbs[k], v = board[q];
          if (v === EMPTY) { if (stamp[q] !== st) { stamp[q] = st; stack[sp++] = q; } }
          else if (v === BLACK) tb = true; else tw = true;
        }
      }
      let o = 0;
      if (tb && !tw) { o = BLACK; b += cnt; } else if (tw && !tb) { o = WHITE; w += cnt; }
      if (owner) for (let k = 0; k < cnt; k++) owner[grp[k]] = o;
    }
    return { black: b, white: w };
  }

  /* ---------- случайная доигровка (для ИИ и оценки мёртвых камней) ---------- */
  function playout(board, g, toPlay, ko, maxMoves) {
    const n = g.n;
    let passes = 0, last = -1, color = toPlay;
    for (let mv = 0; mv < maxMoves && passes < 2; mv++) {
      let played = false;
      if (last >= 0 && Math.random() < 0.55) {
        const nr = g.near[last], k = (Math.random() * nr.length) | 0;
        for (let t = 0; t < nr.length; t++) {
          const q = nr[(k + t) % nr.length];
          if (board[q] === EMPTY && q !== ko && !isOwnEye(board, g, q, color) && playInPlace(board, g, q, color) >= 0) {
            ko = koIdx; last = q; played = true; break;
          }
        }
      }
      if (!played) {
        for (let t = 0; t < 14 && !played; t++) {
          const q = (Math.random() * n) | 0;
          if (board[q] === EMPTY && q !== ko && !isOwnEye(board, g, q, color) && playInPlace(board, g, q, color) >= 0) {
            ko = koIdx; last = q; played = true;
          }
        }
      }
      if (!played) {
        const start = (Math.random() * n) | 0;
        for (let t = 0; t < n; t++) {
          let q = start + t; if (q >= n) q -= n;
          if (board[q] === EMPTY && q !== ko && !isOwnEye(board, g, q, color) && playInPlace(board, g, q, color) >= 0) {
            ko = koIdx; last = q; played = true; break;
          }
        }
      }
      if (played) passes = 0; else { passes++; ko = -1; last = -1; }
      color = 3 - color;
    }
  }

  /* ---------- хэш позиции (позиционное суперко) ---------- */
  let seed = 123456789;
  const rnd32 = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed; };
  const Z1 = new Uint32Array(MAXN * 3), Z2 = new Uint32Array(MAXN * 3);
  for (let i = 0; i < Z1.length; i++) { Z1[i] = rnd32(); Z2[i] = rnd32(); }
  function hashBoard(board, n) {
    let h1 = 0, h2 = 0;
    for (let i = 0; i < n; i++) { const v = board[i]; if (v) { h1 ^= Z1[i * 3 + v]; h2 ^= Z2[i * 3 + v]; } }
    return (h1 >>> 0) * 2097152 + (h2 >>> 11);
  }

  /* ---------- партия ---------- */
  // moves: индекс точки; -1 = пас; -2 = «продолжить игру» после двух пасов
  class Game {
    constructor(size, komi) {
      this.size = size; this.komi = komi == null ? 7.5 : komi;
      this.g = geom(size);
      this.board = new Int8Array(this.g.n);
      this.toPlay = BLACK;
      this.caps = [0, 0, 0]; // caps[цвет] = сколько камней снял этот цвет
      this.moves = [];
      this.passes = 0;
      this.ko = -1;
      this.last = -1;
      this.phase = 'play';
      this.seen = new Set([hashBoard(this.board, this.g.n)]);
    }

    static fromMoves(size, komi, moves) {
      const game = new Game(size, komi);
      for (const m of moves) {
        if (m === -1) game.pass();
        else if (m === -2) game.resume();
        else if (!game.play(m)) throw new Error('illegal move in history: ' + m);
      }
      return game;
    }

    check(idx) {
      if (this.phase !== 'play') return { ok: false, reason: 'phase' };
      if (!(idx >= 0 && idx < this.g.n)) return { ok: false, reason: 'range' };
      const b = this.board.slice();
      const c = playInPlace(b, this.g, idx, this.toPlay);
      if (c < 0) return { ok: false, reason: this.board[idx] !== EMPTY ? 'occupied' : 'suicide' };
      if (c > 0 && this.seen.has(hashBoard(b, this.g.n))) return { ok: false, reason: 'ko' };
      return { ok: true };
    }

    legalMoves() {
      const out = [];
      for (let i = 0; i < this.g.n; i++) if (this.board[i] === EMPTY && this.check(i).ok) out.push(i);
      return out;
    }

    play(idx) {
      if (!this.check(idx).ok) return false;
      const c = playInPlace(this.board, this.g, idx, this.toPlay);
      this.caps[this.toPlay] += c;
      this.ko = koIdx;
      this.seen.add(hashBoard(this.board, this.g.n));
      this.moves.push(idx);
      this.passes = 0; this.last = idx;
      this.toPlay = 3 - this.toPlay;
      return true;
    }

    pass() {
      if (this.phase !== 'play') return false;
      this.moves.push(-1);
      this.passes++; this.last = -1; this.ko = -1;
      this.toPlay = 3 - this.toPlay;
      if (this.passes >= 2) this.phase = 'scoring';
      return true;
    }

    resume() {
      if (this.phase !== 'scoring') return false;
      this.moves.push(-2);
      this.passes = 0; this.phase = 'play';
      return true;
    }

    groupAt(idx) { return this.board[idx] === EMPTY ? [] : groupStones(this.board, this.g, idx); }

    // подсчёт по площади с вычетом мёртвых камней
    score(dead) {
      const b = this.board.slice();
      for (const i of dead || []) b[i] = EMPTY;
      const owner = new Int8Array(this.g.n);
      const s = areaScore(b, this.g, owner);
      const white = s.white + this.komi;
      const diff = s.black - white;
      return { black: s.black, whiteStones: s.white, white, komi: this.komi, diff, winner: diff > 0 ? BLACK : WHITE, owner };
    }
  }

  // Оценка мёртвых групп по случайным доигровкам с позиции
  function estimateDead(game, N) {
    N = N || 250;
    const g = game.g, n = g.n;
    const own = new Float32Array(n), owner = new Int8Array(n);
    for (let i = 0; i < N; i++) {
      const b = game.board.slice();
      playout(b, g, game.toPlay, game.ko, n * 3);
      areaScore(b, g, owner);
      for (let p = 0; p < n; p++) own[p] += owner[p] === BLACK ? 1 : owner[p] === WHITE ? -1 : 0;
    }
    const dead = [], seenIdx = new Uint8Array(n);
    for (let p = 0; p < n; p++) {
      const color = game.board[p];
      if (color === EMPTY || seenIdx[p]) continue;
      const stones = groupStones(game.board, g, p);
      let sum = 0;
      for (const s of stones) { seenIdx[s] = 1; sum += own[s]; }
      const avg = sum / stones.length / N; // +1: чёрные владеют, -1: белые
      if ((color === BLACK && avg < -0.5) || (color === WHITE && avg > 0.5)) for (const s of stones) dead.push(s);
    }
    return dead;
  }

  return {
    EMPTY, BLACK, WHITE, Game, geom, playInPlace, isOwnEye, areaScore, playout, hashBoard,
    libertiesOf, groupStones, estimateDead,
    getKo: () => koIdx,
  };
});
