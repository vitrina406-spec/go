/* Web Worker: считает ход компьютера и оценивает мёртвые камни, чтобы не тормозить интерфейс. */
importScripts('go-engine.js', 'go-ai.js');

self.onmessage = (ev) => {
  const m = ev.data;
  try {
    const game = self.GoEngine.Game.fromMoves(m.size, m.komi, m.moves);
    if (m.type === 'move') {
      const r = self.GoAI.chooseMove(game, m.level);
      self.postMessage({ type: 'move', id: m.id, idx: r.idx, wr: r.wr });
    } else if (m.type === 'dead') {
      self.postMessage({ type: 'dead', id: m.id, dead: self.GoEngine.estimateDead(game, m.n || 300) });
    }
  } catch (e) {
    self.postMessage({ type: 'error', id: m.id, error: String(e && e.message || e) });
  }
};
