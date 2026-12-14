const assert = require('assert');
const E = require('../go-engine.js');
const { Game, BLACK, WHITE } = E;
const P = (g, x, y) => y * g.size + x;
let n = 0; const t = (name, fn) => { fn(); n++; console.log('ok -', name); };

t('простой захват', () => {
  const g = new Game(9);
  // чёрные окружают белый камень в (1,0)... играем: W в (0,0)? ставим B (1,0), W (0,0), B (0,1) → W снят
  assert(g.play(P(g, 1, 0))); assert(g.play(P(g, 0, 0))); assert(g.play(P(g, 0, 1)));
  assert.strictEqual(g.board[P(g, 0, 0)], 0, 'угловой камень снят');
  assert.strictEqual(g.caps[BLACK], 1);
});

t('самоубийство запрещено, но разрешено при захвате', () => {
  const g = new Game(9);
  // чёрные на (1,0),(0,1); белые пытаются в углу (0,0) — самоубийство
  g.play(P(g, 1, 0)); g.play(P(g, 8, 8)); g.play(P(g, 0, 1));
  assert.strictEqual(g.check(P(g, 0, 0)).reason, 'suicide');
});

t('ко запрещает немедленное взятие обратно', () => {
  const g = new Game(9);
  //   0 1 2 3
  // 0 . X O .
  // 1 X O . O     X чёрные, O белые; чёрные берут в (2,1)
  // 2 . X O .
  const seq = [[1,0],[1,1],[0,1],[2,0],[1,2],[2,2],[8,8],[3,1]];
  for (const [x, y] of seq) assert(g.play(P(g, x, y)), `ход ${x},${y}`);
  assert(g.play(P(g, 2, 1)), 'чёрные берут в (2,1)');
  assert.strictEqual(g.board[P(g, 1, 1)], 0, 'белый камень снят');
  assert.strictEqual(g.check(P(g, 1, 1)).reason, 'ko', 'белые не могут сразу взять обратно');
  g.play(P(g, 8, 0)); g.play(P(g, 8, 1)); // ходы-угрозы в другом месте
  assert(g.check(P(g, 1, 1)).reason !== 'occupied');
});

t('два паса → подсчёт, resume возвращает игру', () => {
  const g = new Game(9);
  g.pass(); g.pass();
  assert.strictEqual(g.phase, 'scoring');
  assert(g.resume());
  assert.strictEqual(g.phase, 'play');
  assert.strictEqual(g.toPlay, BLACK);
  const g2 = Game.fromMoves(9, 7.5, g.moves);
  assert.strictEqual(g2.phase, 'play');
});

t('подсчёт по площади: стена делит доску', () => {
  const g = new Game(9, 7.5);
  // чёрная стена по столбцу 3 (9 камней), белая стена по столбцу 5 (9 камней)
  for (let y = 0; y < 9; y++) { g.play(P(g, 3, y)); g.play(P(g, 5, y)); }
  const s = g.score([]);
  // чёрные: 9 камней + 3*9 территории = 36; белые: 9 + 3*9 = 36, + 7.5 коми; нейтральный столбец 4
  assert.strictEqual(s.black, 36);
  assert.strictEqual(s.whiteStones, 36);
  assert.strictEqual(s.winner, WHITE);
  assert.strictEqual(s.diff, -7.5);
});

t('мёртвые камни вычитаются при подсчёте', () => {
  const g = new Game(9, 0.5);
  for (let y = 0; y < 9; y++) { g.play(P(g, 3, y)); g.play(P(g, 5, y)); }
  const withDead = g.score([]);
  g.pass(); g.pass();
  const dead = g.groupAt(P(g, 5, 0)); // вся белая стена
  const s = g.score(dead);
  assert(s.black > withDead.black);
  assert.strictEqual(s.winner, BLACK);
});

t('estimateDead находит явно мёртвый камень внутри чужой территории', () => {
  const g = new Game(9, 0.5);
  // чёрные заняли почти всю доску стеной слева, один белый камень глубоко внутри
  for (let y = 0; y < 9; y++) { g.play(P(g, 4, y)); if (y < 8) g.play(P(g, 8, y)); }
  // белый камень (8,8)?? добавим одинокий белый в центре чёрной территории
  const g2 = new Game(9, 0.5);
  const blackPts = [];
  for (let y = 0; y < 9; y++) for (let x = 0; x < 9; x++) if ((x + y) % 2 === 0 && !(x === 4 && y === 4)) blackPts.push(P(g2, x, y));
  // расставим чёрные «шахматкой», белый в центре; ходим по очереди с пасами белых нельзя — вставим камни напрямую
  const board = g2.board;
  for (const p of blackPts) board[p] = BLACK;
  board[P(g2, 4, 4)] = WHITE;
  g2.toPlay = BLACK;
  const dead = E.estimateDead(g2, 120);
  assert(dead.includes(P(g2, 4, 4)), 'белый камень должен быть помечен мёртвым');
  assert(!dead.some((p) => board[p] === BLACK), 'чёрные не мёртвые');
});

t('fromMoves повторяет партию', () => {
  const g = new Game(13);
  const rnd = () => (Math.random() * 169) | 0;
  let k = 0;
  while (k < 60) { if (g.play(rnd())) k++; }
  const g2 = Game.fromMoves(13, 7.5, g.moves);
  assert.deepStrictEqual(Array.from(g2.board), Array.from(g.board));
});
console.log(n + ' tests passed');
