/* Локальный сервер для проверки: раздаёт файлы и /api/game (хранилище в памяти). Запуск: npm run dev */
const http = require('http');
const fs = require('fs');
const path = require('path');
process.env.GO_DEV_MEMORY = '1';
const api = require('./api/game.js');

const PORT = process.env.PORT || 3000;
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };

http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname === '/api/game') {
    const query = Object.fromEntries(url.searchParams);
    let raw = '';
    req.on('data', (c) => { raw += c; });
    req.on('end', () => {
      const r = {
        method: req.method, query, body: raw ? (() => { try { return JSON.parse(raw); } catch (e) { return {}; } })() : {},
      };
      const out = { setHeader() {}, status(c) { this.code = c; return this; }, json(b) { res.writeHead(this.code || 200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(b)); } };
      api(r, out);
    });
    return;
  }
  let p = path.join(__dirname, decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname));
  if (!p.startsWith(__dirname) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { res.writeHead(404); return res.end('not found'); }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(p)] || 'application/octet-stream' });
  fs.createReadStream(p).pipe(res);
}).listen(PORT, () => console.log('http://localhost:' + PORT));
