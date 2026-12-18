// Servidor estático simples para visualizar `dist/` localmente.
// Uso: node scripts/serve.mjs [porta]   (padrão: 4173)
// Dica: se a porta estiver em uso, ele tenta a próxima porta livre (ou falha com mensagem clara se --strict).
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const DIST = path.join(ROOT, 'dist');
const ARGS = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const STRICT = process.argv.includes('--strict');
const PORT = Number(ARGS[0] || process.env.PORT || 4173);
const MAX_ATTEMPTS = 20;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
};

if (!fs.existsSync(DIST)) {
  console.error('dist/ não existe. Rode primeiro: npm run build');
  process.exit(1);
}

function createServer() {
  return http.createServer((req, res) => {
    try {
      const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
      let rel = urlPath === '/' || urlPath === '' ? '/index.html' : urlPath;
      // Impede path traversal para fora de dist/
      const resolved = path.resolve(DIST, '.' + rel);
      if (resolved !== DIST && !resolved.startsWith(DIST + path.sep)) {
        res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Forbidden');
        return;
      }
      let file = resolved;
      if (fs.existsSync(file) && fs.statSync(file).isDirectory()) {
        file = path.join(file, 'index.html');
      }
      if (!fs.existsSync(file)) {
        // Fallback SPA para rotas sem extensão
        if (!path.extname(rel)) {
          file = path.join(DIST, 'index.html');
        } else {
          res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Not found');
          return;
        }
      }
      const ext = path.extname(file).toLowerCase();
      res.writeHead(200, {
        'Content-Type': MIME[ext] || 'application/octet-stream',
        'Cache-Control': 'no-cache',
      });
      fs.createReadStream(file).pipe(res);
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' }).end(String(err));
    }
  });
}

function listenOn(port, attempt = 0) {
  const server = createServer();
  server.once('error', (err) => {
    if (err && err.code === 'EADDRINUSE') {
      if (STRICT || attempt + 1 >= MAX_ATTEMPTS) {
        console.error(
          `A porta ${port} já está em uso por outro processo.\n` +
          `Encerre o processo que a está usando e tente de novo, ou escolha outra porta: npm run serve -- ${port + 1}`
        );
        process.exit(1);
      }
      const next = port + 1;
      console.warn(`Porta ${port} já está em uso; tentando ${next}...`);
      listenOn(next, attempt + 1);
      return;
    }
    if (err && err.code === 'EACCES') {
      console.error(`Sem permissão para usar a porta ${port}. Tente outra porta: npm run serve -- ${port + 1}`);
      process.exit(1);
    }
    console.error(err);
    process.exit(1);
  });
  server.listen(port, () => {
    console.log(`Servindo documentação em http://localhost:${port}`);
  });
}

listenOn(PORT);
