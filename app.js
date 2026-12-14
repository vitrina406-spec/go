/* Го — Telegram Mini App. Чистый JS, без сборки. */
(function () {
  'use strict';
  const E = window.GoEngine, { Game, BLACK, WHITE } = E;
  const tg = window.Telegram && window.Telegram.WebApp;
  const $ = (id) => document.getElementById(id);
  const cfg = window.GO_CONFIG || {};
  const LS = {
    get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* ignore */ } },
    del(k) { try { localStorage.removeItem(k); } catch (e) { /* ignore */ } },
  };

  /* ---------- Telegram ---------- */
  const tgw = window.Telegram && window.Telegram.WebApp;
  let cloud = null; // облако Telegram: запасная копия партии (переживает очистку данных и работает на других устройствах)
  try { if (tgw && tgw.CloudStorage && tgw.isVersionAtLeast && tgw.isVersionAtLeast('6.9')) cloud = tgw.CloudStorage; } catch (e) { cloud = null; }
  const cloudSet = (k, v) => { try { if (cloud && v.length < 4000) cloud.setItem(k, v, () => {}); } catch (e) { /* ignore */ } };
  const cloudDel = (k) => { try { if (cloud) cloud.removeItem(k, () => {}); } catch (e) { /* ignore */ } };
  const cloudGet = (k) => new Promise((res) => {
    if (!cloud) return res(null);
    const t = setTimeout(() => res(null), 2500);
    try { cloud.getItem(k, (err, v) => { clearTimeout(t); res(err || !v ? null : v); }); } catch (e) { clearTimeout(t); res(null); }
  });
  function saveRaw(raw) { LS.set('go-save', raw); cloudSet('go-save', raw); }
  function clearSave() { LS.del('go-save'); cloudDel('go-save'); }

  let user = null;
  if (tg) {
    try {
      tg.ready(); tg.expand();
      user = tg.initDataUnsafe && tg.initDataUnsafe.user;
      if (tg.disableVerticalSwipes) tg.disableVerticalSwipes();
    } catch (e) { /* ignore */ }
  }
  document.documentElement.dataset.theme = 'light'; // у игры один яркий дневной стиль
  try { if (tg) { tg.setHeaderColor('#37a9fb'); tg.setBackgroundColor('#8fd6ff'); } } catch (e) { /* ignore */ }
  const myName = () => (user && (user.first_name || user.username)) || LS.get('go-name') || 'Гравець';
  const haptic = (t) => { try { tg && tg.HapticFeedback && (t === 'ok' ? tg.HapticFeedback.notificationOccurred('success') : tg.HapticFeedback.impactOccurred(t || 'light')); } catch (e) { /* ignore */ } };
  if (user) $('greet').textContent = 'Привіт, ' + myName() + '! Зіграємо?';

  function toast(msg) { const t = $('toast'); t.textContent = msg; t.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => { t.hidden = true; }, 2200); }
  function modal(title, text, btns) {
    $('m-title').textContent = title; $('m-text').textContent = text;
    const box = $('m-btns'); box.innerHTML = '';
    btns.forEach((b) => { const el = document.createElement('button'); el.textContent = b.t; if (b.primary) el.className = 'primary'; el.onclick = () => { $('modal').hidden = true; b.f && b.f(); }; box.appendChild(el); });
    $('modal').hidden = false;
  }

  /* ---------- экраны ---------- */
  const screens = ['home', 'setup', 'wait', 'rules', 'game'];
  let current = 'home';
  function show(name) {
    current = name;
    screens.forEach((s) => { $(s).hidden = s !== name; });
    if (tg && tg.BackButton) { name === 'home' ? tg.BackButton.hide() : tg.BackButton.show(); }
    if (name === 'home') refreshHome();
    window.scrollTo(0, 0);
  }
  if (tg && tg.BackButton) tg.BackButton.onClick(() => goHome());
  function goHome() { stopPoll(); cancelAI(); show('home'); }
  function refreshHome() {
    $('btn-continue').hidden = !LS.get('go-save');
    $('btn-continue-online').hidden = !LS.get('go-last-online');
  }

  /* ---------- состояние партии ---------- */
  let mode = null; // 'ai' | 'local' | 'online'
  let G = null, human = BLACK, level = 'easy', confirmMove = false, pending = -1;
  let dead = new Set(), aiBusy = false, gen = 0;
  let net = null; // онлайн-состояние сервера
  let over = null; // итог для режимов ai/local

  const cfgSetup = { size: 9, side: 'b', level: 'easy' };
  let setupMode = 'ai';

  /* ---------- настройка новой партии ---------- */
  function seg(id, key) {
    $(id).querySelectorAll('button').forEach((b) => { b.onclick = () => { cfgSetup[key] = b.dataset.v; if (key === 'size') cfgSetup.size = Number(b.dataset.v); $(id).querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b)); if (key === 'size') $('in-confirm').checked = cfgSetup.size > 9; }; });
  }
  seg('s-size', 'size'); seg('s-side', 'side'); seg('s-level', 'level');
  document.querySelectorAll('[data-go]').forEach((b) => {
    b.onclick = () => {
      const t = b.dataset.go;
      if (t === 'home') return goHome();
      if (t === 'rules') return show('rules');
      openSetup(t.replace('new-', ''));
    };
  });
  function openSetup(m) {
    setupMode = m;
    $('setup-title').textContent = m === 'ai' ? 'Гра з комп’ютером' : m === 'local' ? 'Удвох на одному телефоні' : 'Партія за посиланням';
    $('f-side').hidden = m === 'local';
    $('f-level').hidden = m !== 'ai';
    $('f-name').hidden = m !== 'online';
    $('f-confirm').hidden = false;
    $('in-name').value = myName();
    $('in-confirm').checked = cfgSetup.size > 9;
    $('setup-note').textContent = m === 'ai' && cfgSetup.size === 19 ? 'На 19×19 комп’ютер грає слабше, ніж на малих дошках.' : '';
    $('setup-note').className = 'note';
    show('setup');
  }
  $('s-size').addEventListener('click', () => { if (setupMode === 'ai') $('setup-note').textContent = cfgSetup.size === 19 ? 'На 19×19 комп’ютер грає слабше, ніж на малих дошках.' : ''; });

  $('btn-start').onclick = async () => {
    confirmMove = $('in-confirm').checked;
    LS.set('go-confirm', confirmMove ? '1' : '0');
    if (setupMode === 'online') {
      const nm = $('in-name').value.trim() || myName(); LS.set('go-name', nm);
      $('btn-start').disabled = true;
      try {
        const s = await api('POST', { action: 'create', size: cfgSetup.size, color: cfgSetup.side, name: nm });
        enterOnline(s);
      } catch (e) { setupError(e); } finally { $('btn-start').disabled = false; }
      return;
    }
    mode = setupMode; level = cfgSetup.level;
    const side = cfgSetup.side === 'random' ? (Math.random() < 0.5 ? 'b' : 'w') : cfgSetup.side;
    human = side === 'w' ? WHITE : BLACK;
    G = new Game(cfgSetup.size, 7.5); net = null; over = null; dead = new Set(); pending = -1;
    saveLocal(); startGame();
  };
  function setupError(e) {
    const el = $('setup-note'); el.className = 'note err';
    el.textContent = e.message === 'storage_not_configured' ? 'Онлайн-режим ще не налаштований на сервері (потрібно підключити сховище Upstash Redis у Vercel — див. README).' : 'Не вдалося зв’язатися із сервером. Спробуйте ще раз.';
  }

  /* ---------- сохранение (ai/local) ---------- */
  function saveLocal() {
    if (mode === 'online' || !G) return;
    saveRaw(JSON.stringify({ mode, size: G.size, level, human, moves: G.moves, confirm: confirmMove }));
  }
  $('btn-continue').onclick = () => resumeLocal();
  function resumeLocal() {
    try {
      const s = JSON.parse(LS.get('go-save'));
      mode = s.mode; level = s.level; human = s.human; confirmMove = !!s.confirm;
      G = Game.fromMoves(s.size, 7.5, s.moves); net = null; over = null; pending = -1; dead = new Set();
      startGame();
    } catch (e) { clearSave(); toast('Збереження пошкоджене'); refreshHome(); }
  }

  function startGame() {
    gen++; popLen = -1; popIdx = -1; show('game'); layout();
    if (G.phase === 'scoring') requestDead();
    render(); maybeAI();
  }

  /* ---------- холст ---------- */
  const cv = $('board'), ctx = cv.getContext('2d');
  let W = 0, cell = 0, m = 0;
  function layout() {
    const w = Math.min($('game').clientWidth || 360, 560);
    const dpr = window.devicePixelRatio || 1;
    W = w; cv.style.width = w + 'px'; cv.style.height = w + 'px';
    cv.width = Math.round(w * dpr); cv.height = Math.round(w * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (G) { cell = W / (G.size + 0.8); m = cell * 0.9; cell = (W - 2 * m) / (G.size - 1); }
  }
  window.addEventListener('resize', () => { if (current === 'game' && G) { layout(); render(); } });

  const px = (c) => m + c * cell;
  function stars(n) {
    if (n === 9) return [2, 4, 6].flatMap((r) => [2, 4, 6].map((c) => r * 9 + c)).filter((i) => [20, 24, 40, 56, 60].includes(i));
    const e = n === 13 ? [3, 6, 9] : [3, 9, 15];
    return e.flatMap((r) => e.map((c) => r * n + c));
  }
  function rr(x, y, w, h, r) {
    ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  }
  function stone(x, y, color, alpha, k) {
    const r = cell * 0.47 * (k || 1);
    ctx.save(); ctx.globalAlpha = alpha == null ? 1 : alpha;
    ctx.fillStyle = 'rgba(100,55,10,.3)'; ctx.beginPath(); ctx.ellipse(x + r * 0.08, y + r * 0.2, r * 0.98, r * 0.86, 0, 0, 7); ctx.fill();
    const g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.05, x, y, r);
    if (color === BLACK) { g.addColorStop(0, '#6a7088'); g.addColorStop(0.5, '#242838'); g.addColorStop(1, '#07080d'); }
    else { g.addColorStop(0, '#ffffff'); g.addColorStop(0.65, '#f1f3fa'); g.addColorStop(1, '#c4cbe0'); }
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    ctx.lineWidth = Math.max(1, cell * 0.035); ctx.strokeStyle = color === BLACK ? '#0b0c12' : '#aab3d0'; ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.globalAlpha = (alpha == null ? 1 : alpha) * (color === BLACK ? 0.38 : 0.9);
    ctx.beginPath(); ctx.ellipse(x - r * 0.33, y - r * 0.45, r * 0.4, r * 0.19, -0.55, 0, 7); ctx.fill();
    ctx.restore();
  }
  function face(x, y, color, k) { // улыбка на последнем камне
    const r = cell * 0.47 * (k || 1), b = color === BLACK;
    ctx.save();
    ctx.fillStyle = b ? '#fff' : '#20222e';
    [-1, 1].forEach((s) => { ctx.beginPath(); ctx.ellipse(x + s * r * 0.3, y - r * 0.05, r * 0.12, r * 0.17, 0, 0, 7); ctx.fill(); });
    if (b) { ctx.fillStyle = '#15171f'; [-1, 1].forEach((s) => { ctx.beginPath(); ctx.ellipse(x + s * r * 0.3, y - r * 0.02, r * 0.07, r * 0.1, 0, 0, 7); ctx.fill(); }); }
    ctx.fillStyle = 'rgba(255,110,140,.55)';
    [-1, 1].forEach((s) => { ctx.beginPath(); ctx.ellipse(x + s * r * 0.55, y + r * 0.22, r * 0.14, r * 0.08, 0, 0, 7); ctx.fill(); });
    ctx.fillStyle = '#ff5d78'; ctx.strokeStyle = b ? '#7a1830' : '#a82745'; ctx.lineWidth = Math.max(1, r * 0.06);
    ctx.beginPath(); ctx.moveTo(x - r * 0.24, y + r * 0.2); ctx.quadraticCurveTo(x, y + r * 0.72, x + r * 0.24, y + r * 0.2); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.restore();
  }
  function currentScore() {
    return G.phase === 'scoring' || (over && over.score) ? G.score(Array.from(dead)) : null;
  }
  let popLen = -1, popIdx = -1, popT0 = 0, popRaf = 0;
  function drawBoard() {
    if (!G) return;
    const n = G.size, L = G.moves.length;
    if (popLen >= 0 && L > popLen && G.last >= 0) { popIdx = G.last; popT0 = performance.now(); }
    popLen = L;
    const t = popIdx >= 0 ? Math.min(1, (performance.now() - popT0) / 260) : 1;
    if (t >= 1) popIdx = -1;
    ctx.clearRect(0, 0, W, W);
    // рама и дерево
    const rim = ctx.createLinearGradient(0, 0, 0, W); rim.addColorStop(0, '#f3b04a'); rim.addColorStop(1, '#d4811f');
    ctx.fillStyle = rim; rr(0, 0, W, W, W * 0.075); ctx.fill();
    const ins = W * 0.024, wood = ctx.createLinearGradient(0, 0, W, W); wood.addColorStop(0, '#fddf93'); wood.addColorStop(1, '#f1bb5e');
    ctx.fillStyle = wood; rr(ins, ins, W - 2 * ins, W - 2 * ins, W * 0.055); ctx.fill();
    ctx.strokeStyle = '#b8701c'; ctx.lineWidth = Math.max(1.5, W * 0.006); ctx.stroke();
    ctx.save(); rr(ins, ins, W - 2 * ins, W - 2 * ins, W * 0.055); ctx.clip();
    ctx.strokeStyle = 'rgba(160,95,20,.09)'; ctx.lineWidth = 1;
    for (let k = 0; k < 40; k++) { const y = ((k * 53) % 97) / 97 * W; ctx.beginPath(); ctx.moveTo(0, y); ctx.bezierCurveTo(W * .3, y + 5, W * .7, y - 5, W, y + 2); ctx.stroke(); }
    const sh = ctx.createLinearGradient(0, 0, 0, W * 0.25); sh.addColorStop(0, 'rgba(255,255,255,.35)'); sh.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = sh; ctx.fillRect(0, 0, W, W * 0.25);
    ctx.restore();
    // линии
    ctx.strokeStyle = 'rgba(120,66,12,.85)'; ctx.lineWidth = Math.max(1, cell * 0.04); ctx.lineCap = 'round';
    for (let i = 0; i < n; i++) {
      ctx.beginPath(); ctx.moveTo(px(0), px(i)); ctx.lineTo(px(n - 1), px(i)); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(px(i), px(0)); ctx.lineTo(px(i), px(n - 1)); ctx.stroke();
    }
    ctx.fillStyle = 'rgba(120,66,12,.95)';
    stars(n).forEach((i) => { ctx.beginPath(); ctx.arc(px(i % n), px((i / n) | 0), cell * 0.1, 0, 7); ctx.fill(); });
    const sc = currentScore();
    if (sc) {
      for (let i = 0; i < n * n; i++) {
        if (G.board[i] === 0 && sc.owner[i]) {
          const s = cell * 0.36; ctx.fillStyle = sc.owner[i] === BLACK ? '#2a2f45' : '#fff'; ctx.globalAlpha = 0.9;
          rr(px(i % n) - s / 2, px((i / n) | 0) - s / 2, s, s, s * 0.3); ctx.fill(); ctx.globalAlpha = 1;
        }
      }
    }
    for (let i = 0; i < n * n; i++) {
      const v = G.board[i]; if (!v) continue;
      const x = px(i % n), y = px((i / n) | 0), d = dead.has(i) && (G.phase === 'scoring' || (over && over.score));
      const k = i === popIdx ? 1 + 0.4 * (1 - t) * (1 - t) : 1;
      stone(x, y, v, d ? 0.4 : 1, k);
      if (i === G.last && !d && !(G.phase === 'scoring')) face(x, y, v, k);
      if (d) { ctx.strokeStyle = '#e0343f'; ctx.lineWidth = Math.max(2, cell * 0.08); ctx.lineCap = 'round'; const q = cell * 0.18; ctx.beginPath(); ctx.moveTo(x - q, y - q); ctx.lineTo(x + q, y + q); ctx.moveTo(x + q, y - q); ctx.lineTo(x - q, y + q); ctx.stroke(); }
    }
    if (G.ko >= 0 && G.phase === 'play') {
      const s = cell * 0.22; ctx.strokeStyle = '#e0343f'; ctx.lineWidth = Math.max(2, cell * 0.07);
      rr(px(G.ko % n) - s, px((G.ko / n) | 0) - s, s * 2, s * 2, s * 0.4); ctx.stroke();
    }
    if (pending >= 0) stone(px(pending % n), px((pending / n) | 0), G.toPlay, 0.55);
    if (t < 1 && !popRaf) popRaf = requestAnimationFrame(() => { popRaf = 0; drawBoard(); });
  }
  function render() { drawBoard(); updateUI(); }

  /* ---------- интерфейс игры ---------- */
  function myColor() { // кто может ходить на этом устройстве (0 — оба / никто)
    if (mode === 'ai') return human;
    if (mode === 'online') return net && net.you ? (net.you === 'b' ? BLACK : WHITE) : -1;
    return 0;
  }
  function canAct() {
    if (!G || aiBusy) return false;
    if (over) return false;
    if (mode === 'online' && (!net || net.result)) return false;
    const mc = myColor();
    if (mc === -1) return false;
    if (G.phase === 'play') return mc === 0 || mc === G.toPlay;
    return mc !== -1;
  }
  const nameOf = (c) => {
    if (mode === 'online' && net) return net.names[c === BLACK ? 'b' : 'w'] || (c === BLACK ? 'Чорні' : 'Білі');
    if (mode === 'ai') return c === human ? myName() : 'Комп’ютер';
    return c === BLACK ? 'Чорні' : 'Білі';
  };
  function updateUI() {
    $('nm-b').textContent = nameOf(BLACK); $('nm-w').textContent = nameOf(WHITE);
    $('cp-b').textContent = '×' + G.caps[BLACK]; $('cp-w').textContent = '×' + G.caps[WHITE];
    const fin = over || (net && net.result);
    $('pl-b').classList.toggle('turn', !fin && G.phase === 'play' && G.toPlay === BLACK);
    $('pl-w').classList.toggle('turn', !fin && G.phase === 'play' && G.toPlay === WHITE);
    let st = '';
    if (fin) st = 'Партію завершено';
    else if (G.phase === 'scoring') st = 'Підрахунок: торкніться мертвих груп, щоб позначити їх';
    else if (aiBusy) st = 'Комп’ютер думає…';
    else if (mode === 'online' && net && net.you == null) st = 'Ви спостерігаєте за партією';
    else if (mode === 'online' && !canAct()) st = 'Хід суперника…';
    else if (mode === 'ai') st = 'Ваш хід';
    else st = 'Ходять ' + (G.toPlay === BLACK ? 'чорні' : 'білі');
    $('st-tx').textContent = st;
    const showStone = !fin && G.phase === 'play' && !aiBusy;
    $('st-ico').hidden = !showStone; $('st-ico').className = 'st ' + (G.toPlay === BLACK ? 'b' : 'w');
    $('status').className = 'status' + (!fin && G.phase === 'play' && canAct() ? ' mine' : '');
    renderInfo();

    const c = $('ctrl'); c.innerHTML = '';
    const btn = (t, f, cls, dis, ic) => { const b = document.createElement('button'); b.innerHTML = (ic ? '<svg viewBox="0 0 24 24">' + ICON[ic] + '</svg>' : '') + '<span>' + t + '</span>'; if (cls) b.className = cls; if (ic) b.dataset.ic = ic; b.disabled = !!dis; b.onclick = f; c.appendChild(b); };
    if (fin) {
      btn('Показати результат', showResult, 'wide', false, 'check'); btn('У меню', goHome, '', false, 'menu');
    } else if (G.phase === 'scoring') {
      const act = canAct(), mine = mode === 'online' && net && net.you && net.confirm[net.you];
      btn(mine ? 'Чекаємо суперника…' : 'Підтвердити результат', onConfirm, 'wide', !act || mine, 'check');
      btn('Авто', onAuto, '', !act, 'auto'); btn('Далі', onResume, '', !act, 'play'); btn('Меню', goHome, '', false, 'menu');
    } else {
      if (pending >= 0) btn('Поставити камінь', commitPending, 'wide', false, 'check');
      btn('Пас', onPass, '', !canAct(), 'pass');
      if (mode !== 'online') btn('Скасувати', onUndo, '', aiBusy || G.moves.length === 0, 'undo');
      if (mode === 'online') btn('Здатися', onResign, '', !(net && net.you) || !!(net && net.result), 'flag');
      btn('Меню', goHome, '', false, 'menu');
    }
  }

  const ICON = {
    pass: '<path d="M5 12h11M12 6l6 6-6 6M20 5v14"/>', undo: '<path d="M9 14L4 9l5-5M4 9h10a6 6 0 010 12h-3"/>',
    flag: '<path d="M5 21V4M5 4h12l-2.5 4L17 12H5"/>', menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>', play: '<path d="M8 5l11 7-11 7z"/>',
    auto: '<path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5L18 18M18 6l-2.5 2.5M8.5 15.5L6 18"/>',
  };

  /* ---------- инфографика ---------- */
  let leadCache = { key: '', arr: [] };
  function leadHistory() {
    const key = G.size + ':' + G.moves.join(',');
    if (leadCache.key === key) return leadCache.arr;
    const g = new Game(G.size, G.komi), arr = [];
    for (const mv of G.moves) {
      if (mv === -1) g.pass(); else if (mv === -2) g.resume(); else g.play(mv);
      const a = E.areaScore(g.board, g.g);
      arr.push(a.black - a.white - G.komi);
    }
    leadCache = { key, arr }; return arr;
  }
  function renderInfo() {
    const sc = currentScore();
    let b, w;
    if (sc) { b = sc.black; w = sc.white; } else { const a = E.areaScore(G.board, G.g); b = a.black; w = a.white + G.komi; }
    const frac = b + w > 0 ? b / (b + w) : 0.5, C = 2 * Math.PI * 30, lead = b - w;
    const hist = leadHistory(), rng = Math.max(10, ...hist.map(Math.abs));
    const pw = 300, ph = 64, pts = hist.map((v, i) => [hist.length > 1 ? (i / (hist.length - 1)) * pw : pw / 2, ph / 2 - (v / rng) * (ph / 2 - 4)]);
    const line = pts.map((p) => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' ');
    const area = pts.length > 1 ? 'M0,' + ph / 2 + ' L' + line.replace(/ /g, ' L') + ' L' + pw + ',' + ph / 2 + ' Z' : '';
    const moves = G.moves.filter((x) => x >= 0).length;
    const leader = Math.abs(lead) < 0.01 ? 'Рівна позиція' : (lead > 0 ? 'Чорні' : 'Білі') + ' попереду на ' + Math.abs(lead).toFixed(1).replace('.0', '');
    $('score').hidden = false;
    $('score').innerHTML =
      '<div class="ig-top"><svg class="donut" viewBox="0 0 80 80"><circle cx="40" cy="40" r="30" class="d-w"/><circle cx="40" cy="40" r="30" class="d-b" stroke-dasharray="' + (C * frac).toFixed(1) + ' ' + C.toFixed(1) + '" transform="rotate(-90 40 40)"/>' +
      '<text x="40" y="38" class="d-n">' + Math.round(frac * 100) + '%</text><text x="40" y="51" class="d-s">чорні</text></svg>' +
      '<div class="ig-txt"><div class="ig-lead">' + leader + '</div><div class="ig-sub">' + (sc ? 'Підсумок підрахунку' : 'Оцінка за площею') + ' · комі ' + G.komi + '</div>' +
      '<div class="ig-pair"><span><i class="st b"></i>' + b + '</span><span>' + (Math.round(w * 2) / 2) + '<i class="st w"></i></span></div></div></div>' +
      '<div class="ig-spark"><div class="ig-cap"><span>Хід партії</span><span>Перевага</span></div><svg viewBox="0 0 ' + pw + ' ' + ph + '" preserveAspectRatio="none">' +
      '<defs><clipPath id="cu"><rect x="0" y="0" width="' + pw + '" height="' + ph / 2 + '"/></clipPath><clipPath id="cd"><rect x="0" y="' + ph / 2 + '" width="' + pw + '" height="' + ph / 2 + '"/></clipPath></defs>' +
      '<line x1="0" x2="' + pw + '" y1="' + ph / 2 + '" y2="' + ph / 2 + '" class="zero"/>' +
      (area ? '<path d="' + area + '" class="a-b" clip-path="url(#cu)"/><path d="' + area + '" class="a-w" clip-path="url(#cd)"/><polyline points="' + line + '" class="ln"/>' : '') + '</svg></div>' +
      '<div class="tiles"><div><b>' + moves + '</b><small>ходів</small></div><div><b>' + G.caps[BLACK] + '</b><small>взято чорними</small></div><div><b>' + G.caps[WHITE] + '</b><small>взято білими</small></div></div>';
  }

  /* ---------- ввод ---------- */
  cv.addEventListener('click', (ev) => {
    if (!G) return;
    const r = cv.getBoundingClientRect();
    const x = (ev.clientX - r.left) * (W / r.width), y = (ev.clientY - r.top) * (W / r.width);
    const c = Math.round((x - m) / cell), rr = Math.round((y - m) / cell);
    if (c < 0 || rr < 0 || c >= G.size || rr >= G.size) return;
    const idx = rr * G.size + c;
    if (!canAct()) return;
    if (G.phase === 'scoring') return toggleDead(idx);
    if (confirmMove) {
      if (pending === idx) return commitPending();
      if (!G.check(idx).ok) { pending = -1; render(); return illegal(G.check(idx).reason); }
      pending = idx; haptic('light'); return render();
    }
    tryPlay(idx);
  });
  function illegal(reason) {
    haptic('rigid'); toast({ occupied: 'Точка зайнята', suicide: 'Не можна: у каменя не буде дихань', ko: 'Не можна: правило ко (повтор позиції)' }[reason] || 'Так ходити не можна');
  }
  function commitPending() { const i = pending; pending = -1; if (i >= 0) tryPlay(i); }
  function tryPlay(idx) {
    const chk = G.check(idx);
    if (!chk.ok) { render(); return illegal(chk.reason); }
    if (mode === 'online') { pending = -1; return onlineMove({ action: 'move', idx }); }
    G.play(idx); pending = -1; haptic('medium'); saveLocal(); render(); afterMove();
  }
  function afterMove() {
    if (G.phase === 'scoring') { requestDead(); return; }
    maybeAI();
  }
  function onPass() {
    pending = -1;
    if (mode === 'online') return onlineMove({ action: 'pass' });
    G.pass(); haptic('light'); saveLocal(); render(); afterMove();
  }
  function onUndo() {
    if (aiBusy) return;
    cancelAI(); pending = -1;
    if (G.moves.length) {
      const mv = G.moves.slice(); mv.pop();
      if (mode === 'ai') { while (mv.length) { const g = Game.fromMoves(G.size, 7.5, mv); if (g.toPlay === human) break; mv.pop(); } }
      G = Game.fromMoves(G.size, 7.5, mv); dead = new Set(); saveLocal();
      if (G.phase === 'scoring') requestDead();
    }
    render();
    if (mode === 'ai') maybeAI();
  }
  function onResign() {
    modal('Здатися?', 'Партію буде зараховано як поразку.', [{ t: 'Здатися', primary: true, f: () => onlineMove({ action: 'resign' }) }, { t: 'Скасувати' }]);
  }

  /* ---------- подсчёт очков (ai/local) ---------- */
  function toggleDead(idx) {
    if (mode === 'online') return onlineMove({ action: 'toggle', idx });
    const st = G.groupAt(idx); if (!st.length) return;
    const all = st.every((s) => dead.has(s));
    st.forEach((s) => (all ? dead.delete(s) : dead.add(s)));
    haptic('light'); render();
  }
  function onConfirm() {
    if (mode === 'online') return onlineMove({ action: 'confirm' });
    const s = G.score(Array.from(dead)); over = { score: s }; clearSave(); render(); showResult();
  }
  function onResume() {
    if (mode === 'online') return onlineMove({ action: 'resume' });
    G.resume(); dead = new Set(); saveLocal(); render(); maybeAI();
  }
  function onAuto() { if (mode === 'online') return onlineMove({ action: 'autodead' }); requestDead(); }
  function showResult() {
    let title, text;
    if (mode === 'online' && net && net.result) {
      const r = net.result, w = r.winner === 'b' ? 'Чорні' : 'Білі', wn = net.names[r.winner] || w;
      title = net.you ? (net.you === r.winner ? '🎉 Ви перемогли!' : 'Ви програли') : wn + ' перемогли';
      text = r.reason === 'resign' ? 'Суперник здався.' : (w + ' виграли на ' + Math.abs(r.diff) + ' (чорні ' + r.black + ', білі ' + r.white + ').');
    } else if (over && over.score) {
      const s = over.score, bw = s.winner === BLACK;
      title = mode === 'ai' ? (s.winner === human ? '🎉 Ви перемогли!' : 'Переміг комп’ютер') : (bw ? 'Перемогли чорні' : 'Перемогли білі');
      text = 'Чорні ' + s.black + ', білі ' + s.whiteStones + ' + комі ' + s.komi + ' = ' + s.white + '. Різниця ' + Math.abs(s.diff) + '.';
    } else return;
    haptic('ok');
    modal(title, text, [{ t: mode === 'online' ? 'У меню' : 'Нова партія', primary: true, f: () => (mode === 'online' ? goHome() : openSetup(mode)) }, { t: 'Закрити' }]);
  }

  /* ---------- компьютер ---------- */
  let worker = null, reqId = 0;
  function getWorker() {
    if (worker) return worker;
    worker = new Worker('ai-worker.js');
    worker.onmessage = (ev) => {
      const d = ev.data;
      if (d.id !== reqId) return;
      if (d.type === 'move') onAIMove(d.idx);
      else if (d.type === 'dead') { if (G && G.phase === 'scoring') { dead = new Set(d.dead); render(); } }
      else if (d.type === 'error') { aiBusy = false; toast('Помилка комп’ютера'); render(); }
    };
    worker.onerror = () => { aiBusy = false; toast('Не вдалося запустити комп’ютер'); render(); };
    return worker;
  }
  function cancelAI() { reqId++; aiBusy = false; }
  function maybeAI() {
    if (mode !== 'ai' || !G || G.phase !== 'play' || over || G.toPlay === human || aiBusy) return;
    aiBusy = true; const my = ++reqId; render();
    setTimeout(() => { if (my === reqId && G) getWorker().postMessage({ type: 'move', id: reqId, size: G.size, komi: G.komi, moves: G.moves, level }); }, 250);
  }
  function onAIMove(idx) {
    aiBusy = false;
    if (!G || G.phase !== 'play') return render();
    if (idx === -1) { G.pass(); toast('Комп’ютер пасує'); } else if (!G.play(idx)) { G.pass(); }
    haptic('light'); saveLocal(); render(); if (G.phase === 'scoring') requestDead();
  }
  function requestDead() {
    reqId++; // отменяет устаревшие ответы
    getWorker().postMessage({ type: 'dead', id: reqId, size: G.size, komi: G.komi, moves: G.moves, n: G.size === 19 ? 120 : 220 });
    render();
  }

  /* ---------- онлайн ---------- */
  function token() { let t = LS.get('go-token'); if (!t) { t = Array.from(crypto.getRandomValues(new Uint8Array(16))).map((b) => b.toString(16).padStart(2, '0')).join(''); LS.set('go-token', t); } return t; }
  async function api(method, body, query) {
    let url = 'api/game', opt = { method };
    if (method === 'GET') url += '?' + new URLSearchParams(query).toString();
    else { opt.headers = { 'Content-Type': 'application/json' }; opt.body = JSON.stringify(Object.assign({ token: token() }, body)); }
    const r = await fetch(url, opt);
    let j = {}; try { j = await r.json(); } catch (e) { /* ignore */ }
    if (!r.ok) throw new Error(j.error || 'network');
    return j;
  }
  let pollTimer = null;
  function stopPoll() { clearTimeout(pollTimer); pollTimer = null; }
  function shareLink(id) {
    return cfg.appLink ? cfg.appLink + (cfg.appLink.includes('?') ? '&' : '?') + 'startapp=' + id : location.origin + location.pathname + '?game=' + id;
  }
  function enterOnline(s) {
    mode = 'online'; over = null; dead = new Set(); pending = -1; popLen = -1; popIdx = -1; cancelAI();
    LS.set('go-last-online', s.id); applyNet(s);
    startPoll(s.id);
  }
  function applyNet(s) {
    net = s;
    G = Game.fromMoves(s.size, s.komi, s.moves);
    dead = new Set(s.dead || []);
    confirmMove = LS.get('go-confirm') === '1';
    if (!(s.seated.b && s.seated.w) && s.you) {
      $('wait-code').textContent = s.id; $('wait-note').textContent = cfg.appLink ? '' : 'Порада: вкажіть appLink у config.js, щоб посилання відкривалося прямо в Telegram.';
      if (current !== 'wait') show('wait');
      return;
    }
    if (current !== 'game') { show('game'); layout(); } else if (!W) layout();
    render();
    if (s.result && !applyNet.shown) { applyNet.shown = s.id; showResult(); }
  }
  function startPoll(id) {
    stopPoll();
    const tick = async () => {
      try {
        const s = await api('GET', null, { id, v: net ? net.v : 0, token: token() });
        if (s.changed === false) { /* ничего нового */ } else if (net && s.v !== net.v) { const prevMoves = net.moves.length; applyNet(s); if (s.moves.length > prevMoves) haptic('light'); }
      } catch (e) { /* временная ошибка сети */ }
      if (mode === 'online' && net && net.id === id) pollTimer = setTimeout(tick, 1500);
    };
    pollTimer = setTimeout(tick, 1500);
  }
  async function onlineMove(body) {
    try {
      const s = await api('POST', Object.assign({ id: net.id }, body));
      applyNet(s);
    } catch (e) {
      const map = { not_your_turn: 'Зараз не ваш хід', occupied: 'Точка зайнята', suicide: 'Не можна: немає дихань', ko: 'Не можна: правило ко', waiting_for_opponent: 'Суперник ще не зайшов', finished: 'Партію вже завершено' };
      toast(map[e.message] || 'Помилка зв’язку'); haptic('rigid');
    }
  }
  async function joinById(id) {
    try {
      const s = await api('POST', { action: 'join', id, name: myName() });
      applyNet.shown = null; enterOnline(s);
    } catch (e) { toast(e.message === 'not_found' ? 'Партію не знайдено' : e.message === 'storage_not_configured' ? 'Онлайн не налаштований на сервері' : 'Не вдалося підключитися'); show('home'); }
  }
  $('btn-continue-online').onclick = () => joinById(LS.get('go-last-online'));
  $('btn-copy').onclick = async () => {
    const link = shareLink(net.id);
    try { await navigator.clipboard.writeText(link); } catch (e) { const t = document.createElement('textarea'); t.value = link; document.body.appendChild(t); t.select(); try { document.execCommand('copy'); } catch (e2) { /* ignore */ } t.remove(); }
    toast('Посилання скопійовано');
  };
  $('btn-share').onclick = () => {
    const link = shareLink(net.id), text = 'Зіграємо в Го? ' + (net.size) + '×' + net.size;
    const u = 'https://t.me/share/url?url=' + encodeURIComponent(link) + '&text=' + encodeURIComponent(text);
    if (tg && tg.openTelegramLink) tg.openTelegramLink(u); else window.open(u, '_blank');
  };

  /* ---------- старт ---------- */
  confirmMove = LS.get('go-confirm') === '1';
  let startId = null;
  try { startId = (tg && tg.initDataUnsafe && tg.initDataUnsafe.start_param) || new URLSearchParams(location.search).get('game'); } catch (e) { /* ignore */ }
  show('home');
  if (startId && /^[0-9a-f]{6}$/.test(startId)) joinById(startId);
  else autoResume();
  /* Возврат в незаконченную партию при открытии игры */
  async function autoResume() {
    const last = LS.get('go-last-online');
    if (last) { // онлайн-партия, если она ещё идёт
      try {
        const st = await api('GET', null, { id: last, v: -1, token: token() });
        if (!st.result && (st.you || st.seated)) { applyNet.shown = null; enterOnline(st); toast('Партію відновлено'); return; }
      } catch (e) { if (e.message === 'not_found') LS.del('go-last-online'); }
    }
    let raw = LS.get('go-save');
    if (!raw) { raw = await cloudGet('go-save'); if (raw) LS.set('go-save', raw); }
    if (raw && current === 'home') { refreshHome(); resumeLocal(); if (G) toast('Партію відновлено'); }
    else refreshHome();
  }
  window.__go = { get G() { return G; }, get net() { return net; } }; // для автотестов
})();
