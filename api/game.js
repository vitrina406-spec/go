/* Онлайн-партии. Одна функция Vercel: /api/game
 * Хранилище: Upstash Redis (подключается в Vercel одним нажатием: Storage → Upstash Redis).
 * Ходы проверяются на сервере тем же движком, что и в браузере. */
const crypto = require('crypto');
const E = require('../go-engine.js');
const { Game, BLACK, WHITE } = E;

const REDIS_URL = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
const REDIS_TOKEN = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
const DEV_MEMORY = process.env.GO_DEV_MEMORY === '1';
const TTL = 60 * 60 * 24 * 14; // партия хранится 14 дней
const mem = global.__goMem || (global.__goMem = new Map());
const persistent = !!(REDIS_URL && REDIS_TOKEN);

async function kvGet(key) {
  if (persistent) {
    const r = await fetch(REDIS_URL, { method: 'POST', headers: { Authorization: `Bearer ${REDIS_TOKEN}`, 'Content-Type': 'application/json' }, body: JSON.stringify(['GET', key]) });
    const j = await r.json();
    if (j.error) throw new Error(j.error);
    return j.result ? JSON.parse(j.result) : null;
  }
  const v = mem.get(key);
  return v ? JSON.parse(v) : null;
}
async function kvSet(key, val) {
  const s = JSON.stringify(val);
  if (persistent) {
    const r = await fetch(REDIS_URL, { method: 'POST', headers: { Authorization: `Bearer ${REDIS_TOKEN}`, 'Content-Type': 'application/json' }, body: JSON.stringify(['SET', key, s, 'EX', TTL]) });
    const j = await r.json();
    if (j.error) throw new Error(j.error);
    return;
  }
  mem.set(key, s);
}

const SIZES = [9, 13, 19];
const cleanName = (s) => String(s || '').replace(/[<>\u0000-\u001f]/g, '').trim().slice(0, 24) || 'Игрок';
const newId = () => crypto.randomBytes(4).toString('hex').slice(0, 6);
const seatOf = (game, token) => (token && game.seats.b === token ? 'b' : token && game.seats.w === token ? 'w' : null);
const colorOf = (seat) => (seat === 'b' ? BLACK : WHITE);

function replay(game) { return Game.fromMoves(game.size, game.komi, game.moves); }

function publicState(game, token) {
  const phase = game.result ? 'done' : (() => { try { return replay(game).phase; } catch (e) { return 'play'; } })();
  return {
    id: game.id, size: game.size, komi: game.komi, moves: game.moves, phase,
    dead: game.dead, confirm: game.confirm, names: game.names,
    seated: { b: !!game.seats.b, w: !!game.seats.w },
    you: seatOf(game, token), result: game.result, v: game.v,
  };
}

function startScoring(game, g) {
  game.dead = E.estimateDead(g, g.size === 19 ? 120 : 220);
  game.confirm = { b: false, w: false };
}

function finishByScore(game, g) {
  const s = g.score(game.dead);
  game.result = { winner: s.winner === BLACK ? 'b' : 'w', reason: 'score', black: s.black, white: s.white, komi: s.komi, diff: s.diff };
}

async function mutate(id, token, fn) {
  const game = await kvGet('go:' + id);
  if (!game) return { status: 404, body: { error: 'not_found' } };
  const seat = seatOf(game, token);
  const out = fn(game, seat);
  if (out && out.error) return { status: 400, body: { error: out.error } };
  game.v++;
  await kvSet('go:' + id, game);
  return { status: 200, body: publicState(game, token) };
}

async function handle(method, query, body) {
  if (method === 'GET') {
    if (query.action === 'ping') return { status: 200, body: { ok: true, persistent: persistent || DEV_MEMORY } };
    if (!persistent && !DEV_MEMORY) return { status: 503, body: { error: 'storage_not_configured' } };
    const game = await kvGet('go:' + String(query.id || ''));
    if (!game) return { status: 404, body: { error: 'not_found' } };
    if (Number(query.v) === game.v && query.token === undefined) return { status: 200, body: { changed: false, v: game.v } };
    if (Number(query.v) === game.v) return { status: 200, body: { changed: false, v: game.v } };
    return { status: 200, body: publicState(game, query.token) };
  }
  if (method !== 'POST') return { status: 405, body: { error: 'method' } };
  if (!persistent && !DEV_MEMORY) return { status: 503, body: { error: 'storage_not_configured' } };

  const { action, id, token } = body || {};
  if (!token || String(token).length < 8) return { status: 400, body: { error: 'token' } };

  if (action === 'create') {
    const size = Number(body.size);
    if (!SIZES.includes(size)) return { status: 400, body: { error: 'size' } };
    const mySeat = body.color === 'w' ? 'w' : body.color === 'random' ? (Math.random() < 0.5 ? 'b' : 'w') : 'b';
    const game = {
      id: newId(), size, komi: 7.5, moves: [], dead: [], confirm: { b: false, w: false },
      seats: { b: null, w: null }, names: { b: null, w: null }, result: null, v: 1, created: Date.now(),
    };
    game.seats[mySeat] = token; game.names[mySeat] = cleanName(body.name);
    await kvSet('go:' + game.id, game);
    return { status: 200, body: publicState(game, token) };
  }

  if (action === 'join') {
    return mutate(String(id || ''), token, (game, seat) => {
      if (seat) return { noop: true };
      const free = !game.seats.b ? 'b' : !game.seats.w ? 'w' : null;
      if (!free) return { noop: true }; // наблюдатель
      game.seats[free] = token; game.names[free] = cleanName(body.name);
      return undefined;
    });
  }

  return mutate(String(id || ''), token, (game, seat) => {
    if (!seat) return { error: 'not_a_player' };
    if (game.result) return { error: 'finished' };
    if (!game.seats.b || !game.seats.w) return { error: 'waiting_for_opponent' };
    let g;
    try { g = replay(game); } catch (e) { return { error: 'corrupt' }; }

    switch (action) {
      case 'move': {
        if (g.phase !== 'play') return { error: 'phase' };
        if (g.toPlay !== colorOf(seat)) return { error: 'not_your_turn' };
        const idx = Number(body.idx);
        const chk = g.check(idx);
        if (!chk.ok) return { error: chk.reason };
        game.moves.push(idx);
        return undefined;
      }
      case 'pass': {
        if (g.phase !== 'play') return { error: 'phase' };
        if (g.toPlay !== colorOf(seat)) return { error: 'not_your_turn' };
        game.moves.push(-1);
        g.pass();
        if (g.phase === 'scoring') startScoring(game, g);
        return undefined;
      }
      case 'resign':
        game.result = { winner: seat === 'b' ? 'w' : 'b', reason: 'resign' };
        return undefined;
      case 'toggle': {
        if (g.phase !== 'scoring') return { error: 'phase' };
        const stones = g.groupAt(Number(body.idx));
        if (!stones.length) return { error: 'empty' };
        const set = new Set(game.dead);
        const allDead = stones.every((s) => set.has(s));
        stones.forEach((s) => (allDead ? set.delete(s) : set.add(s)));
        game.dead = Array.from(set);
        game.confirm = { b: false, w: false };
        return undefined;
      }
      case 'autodead':
        if (g.phase !== 'scoring') return { error: 'phase' };
        startScoring(game, g);
        return undefined;
      case 'confirm': {
        if (g.phase !== 'scoring') return { error: 'phase' };
        game.confirm[seat] = true;
        if (game.confirm.b && game.confirm.w) finishByScore(game, g);
        return undefined;
      }
      case 'resume': {
        if (g.phase !== 'scoring') return { error: 'phase' };
        game.moves.push(-2); game.dead = []; game.confirm = { b: false, w: false };
        return undefined;
      }
      default: return { error: 'unknown_action' };
    }
  });
}

module.exports = async (req, res) => {
  try {
    let body = req.body;
    if (typeof body === 'string') { try { body = JSON.parse(body); } catch (e) { body = {}; } }
    const out = await handle(req.method, req.query || {}, body || {});
    res.setHeader('Cache-Control', 'no-store');
    res.status(out.status).json(out.body);
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'server', detail: String((e && e.message) || e) });
  }
};
module.exports.handle = handle;
