// PXF 이펙트 공방 — 로컬 서버
// 사용법: node server.js [포트]   (기본 5178)  →  http://localhost:5178
const http = require('http');
const fs = require('fs');
const path = require('path');
const { exec } = require('child_process');

const root = __dirname;
const port = Number(process.argv[2] || process.env.PORT || 5178);
const noOpen = process.argv.includes('--no-open');
const types = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.gif': 'image/gif', '.svg': 'image/svg+xml', '.ico': 'image/x-icon',
};

const server = http.createServer((req, res) => {
  let p;
  try { p = decodeURIComponent(new URL(req.url, 'http://localhost').pathname); } catch { res.writeHead(400); return res.end(); }
  const file = path.normalize(path.join(root, p === '/' ? 'index.html' : p));
  if (!file.startsWith(root) || path.basename(file) === 'server.js') { res.writeHead(403); return res.end('forbidden'); }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('not found'); }
    res.writeHead(200, { 'Content-Type': types[path.extname(file).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    res.end(data);
  });
});

server.on('error', (e) => {
  if (e.code === 'EADDRINUSE') console.error(`포트 ${port} 가 이미 사용 중입니다. 다른 포트로 실행하세요: node server.js 5179`);
  else console.error(e);
  process.exit(1);
});

// 이 컴퓨터에서만 접속 가능 (127.0.0.1)
server.listen(port, '127.0.0.1', () => {
  const url = `http://localhost:${port}`;
  console.log(`PXF 이펙트 공방 실행 중 → ${url}`);
  console.log('끝내려면 이 창에서 Ctrl+C');
  if (!noOpen) {
    const cmd = process.platform === 'win32' ? `start "" "${url}"` : process.platform === 'darwin' ? `open "${url}"` : `xdg-open "${url}"`;
    exec(cmd);
  }
});
