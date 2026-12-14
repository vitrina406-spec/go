const E = require('../go-engine.js');
const AI = require('../go-ai.js');
const { Game, BLACK, WHITE } = E;

function randomMove(game) {
  const c = game.legalMoves().filter((i) => !E.isOwnEye(game.board, game.g, i, game.toPlay));
  return c.length ? c[(Math.random() * c.length) | 0] : -1;
}
// играем партию: уровень level (чёрные) против случайного (белые)
function play(level, size, aiColor, maxMoves) {
  const g = new Game(size, 7.5);
  let guard = 0;
  while (g.phase === 'play' && guard++ < maxMoves) {
    let idx;
    if (g.toPlay === aiColor) idx = AI.chooseMove(g, level).idx; else idx = randomMove(g);
    if (idx < 0) g.pass(); else if (!g.play(idx)) throw new Error('AI сделал незаконный ход ' + idx);
  }
  const dead = E.estimateDead(g, 150);
  const s = g.score(dead);
  return { winner: s.winner, diff: s.diff, moves: g.moves.length, phase: g.phase };
}

// ускоряем: уменьшаем бюджет времени для теста
for (const l of ['mid', 'hard']) for (const k of Object.keys(AI.BUDGET[l])) AI.BUDGET[l][k] = Math.min(AI.BUDGET[l][k], 250);

let wins = { easy: 0, mid: 0, hard: 0 }; const N = 4;
for (const level of ['easy', 'mid', 'hard']) {
  for (let i = 0; i < N; i++) {
    const color = i % 2 === 0 ? BLACK : WHITE;
    const r = play(level, 9, color, 250);
    if (r.winner === color) wins[level]++;
  }
  console.log(`уровень ${level}: побед над случайным игроком ${wins[level]}/${N}`);
}
// проверка: на 19x19 и 13x13 ИИ не ломается и ходы законны
for (const size of [13, 19]) {
  const t0 = Date.now();
  const r = play('mid', size, BLACK, 40);
  console.log(`доска ${size}: сыграно ${r.moves} полуходов за ${Date.now() - t0} мс, без ошибок`);
}
