// Gera os dados (dist/data + dist/collection.json) e depois:
//  - se existir saída de `docs/` (site estático), copia-a para `dist/` junto dos dados.
//  - se não existir `docs/` (build antigo), apenas gera os dados.
// Uso: node scripts/build.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

// 1) Gera dados a partir da coleção
const gen = spawnSync(process.execPath, [path.join(__dirname, 'generate.mjs')], { stdio: 'inherit' });
if (gen.status !== 0) process.exit(gen.status || 1);

// 2) Copia o shell estático de docs/ -> dist/ (preservando dist/data e dist/collection.json)
const DOCS = path.join(ROOT, 'docs');
const DIST = path.join(ROOT, 'dist');
if (fs.existsSync(DOCS)) {
  const walk = (dir, rel = '') => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const src = path.join(dir, entry.name);
      const r = path.join(rel, entry.name);
      const dest = path.join(DIST, r);
      if (entry.isDirectory()) {
        fs.mkdirSync(dest, { recursive: true });
        walk(src, r);
      } else {
        fs.mkdirSync(path.dirname(dest), { recursive: true });
        fs.copyFileSync(src, dest);
      }
    }
  };
  walk(DOCS);
  // GitHub Pages: evita que o Jekyll processe/ignore os arquivos do site
  // (o site é estático e usa caminhos relativos; não precisa de Jekyll).
  fs.writeFileSync(path.join(DIST, '.nojekyll'), '');
  console.log('OK: site estático copiado para dist/');
} else {
  console.warn('docs/ não encontrado; dist/ contém apenas os dados.');
}
