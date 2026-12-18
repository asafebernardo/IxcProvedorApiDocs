'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.map': 'application/json; charset=utf-8',
};

/**
 * Servidor estático simples para visualizar o site gerado em dist/.
 */
function createServer(rootDir, port = Number(process.env.PORT) || 4180) {
  const root = path.resolve(rootDir);

  const server = http.createServer((req, res) => {
    let urlPath;
    try {
      urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
    } catch (e) {
      res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Bad Request');
      return;
    }

    let rel = urlPath.replace(/^\/+/, '');
    if (rel === '' || rel.endsWith('/')) rel += 'index.html';
    let filePath = path.resolve(root, rel);

    // Impede path traversal para fora da raiz de saída
    if (filePath !== root && !filePath.startsWith(root + path.sep)) {
      res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Forbidden');
      return;
    }

    fs.stat(filePath, (err, stat) => {
      if (!err && stat.isDirectory()) {
        filePath = path.join(filePath, 'index.html');
      }
      fs.readFile(filePath, (readErr, data) => {
        if (readErr) {
          // Tenta a versão sem barra final (ex.: /pasta -> /pasta/index.html)
          const alt = path.join(filePath, 'index.html');
          fs.readFile(alt, (altErr, altData) => {
            if (!altErr) {
              res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
              res.end(altData);
              return;
            }
            res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' });
            res.end(`<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><title>404</title></head><body style="font-family:sans-serif;padding:40px"><h1>404 — Página não encontrada</h1><p><a href="/">Voltar ao início</a></p></body></html>`);
          });
          return;
        }
        const type = MIME[path.extname(filePath).toLowerCase()] || 'application/octet-stream';
        res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-cache' });
        res.end(data);
      });
    });
  });

  server.listen(port, async () => {
    console.log(`Servidor de documentação: http://localhost:${port}`);
    // Abre o navegador automaticamente quando disponível
    if (process.env.NO_OPEN !== '1') {
      try {
        const { exec } = require('child_process');
        const url = `http://localhost:${port}`;
        const cmd =
          process.platform === 'win32'
            ? `start "" "${url}"`
            : process.platform === 'darwin'
              ? `open "${url}"`
              : `xdg-open "${url}"`;
        exec(cmd, () => { });
      } catch (e) {
        // ignora
      }
    }
  });

  return server;
}

module.exports = { createServer };

if (require.main === module) {
  const rootDir = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '..', 'dist');
  if (!fs.existsSync(path.join(rootDir, 'index.html'))) {
    console.error(`Não encontrei ${path.join(rootDir, 'index.html')}. Gere o site primeiro com "npm run build".`);
    process.exit(1);
  }
  createServer(rootDir);
}
