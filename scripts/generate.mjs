// Gera a documentação web a partir da coleção Postman do IXC Provedor.
// Uso: node scripts/generate.mjs  (ou npm run build)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

const COLLECTION_CANDIDATES = fs
  .readdirSync(ROOT)
  .filter((f) => f.toLowerCase().endsWith('.postman_collection.json'));
if (COLLECTION_CANDIDATES.length === 0) {
  console.error('Coleção .postman_collection.json não encontrada na raiz.');
  process.exit(1);
}
const COLLECTION_FILE = path.join(ROOT, COLLECTION_CANDIDATES[0]);
const DIST = path.join(ROOT, 'dist');
const DATA_DIR = path.join(DIST, 'data');

const collection = JSON.parse(fs.readFileSync(COLLECTION_FILE, 'utf8'));

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
const slugify = (text) =>
  String(text ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80) || 'item';

function makeSlugPool() {
  const used = new Map();
  return (base) => {
    const n = (used.get(base) || 0) + 1;
    used.set(base, n);
    return n === 1 ? base : `${base}-${n}`;
  };
}

function stripVariables(raw) {
  // https://{{meudominio.com.br}}/webservice/v1/cliente/2253 -> /webservice/v1/cliente/2253
  const m = String(raw || '').match(/^https?:\/\/[^/]+(\/.*)?$/i);
  return m ? m[1] || '/' : String(raw || '');
}

function parseUrl(request) {
  const url = request.url;
  if (!url) return { raw: '', path: '' };
  if (typeof url === 'string') return { raw: url, path: stripVariables(url) };
  const raw = url.raw || '';
  return { raw, path: stripVariables(raw) };
}

function normalizeRequest(item) {
  const r = item.request || {};
  if (typeof r === 'string') {
    // Postman permite request como string (URL) — não ocorre nesta coleção, mas tratamos.
    return { method: 'GET', url: { raw: r, path: stripVariables(r) }, headers: [], body: null };
  }
  const headers = (r.header || []).map((h) => ({ key: h.key, value: h.value, disabled: !!h.disabled }));
  let body = null;
  if (r.body) {
    if (r.body.mode === 'raw') {
      const raw = r.body.raw || '';
      let jsonValid = false;
      if (raw.trim()) {
        try {
          JSON.parse(raw);
          jsonValid = true;
        } catch {
          jsonValid = false;
        }
      }
      body = {
        mode: 'raw',
        language: r.body.options?.raw?.language || (jsonValid ? 'json' : 'text'),
        raw,
        jsonValid,
      };
    } else if (r.body.mode === 'formdata') {
      body = {
        mode: 'formdata',
        fields: (r.body.formdata || []).map((f) => ({
          key: f.key,
          type: f.type || 'text',
          value: f.value ?? '',
          src: f.src || '',
          description: f.description || '',
        })),
      };
    } else {
      body = { mode: r.body.mode || 'unknown', raw: r.body.raw || '' };
    }
  }
  const responses = (item.response || []).map((resp) => ({
    name: resp.name || 'Exemplo',
    status: resp.status || '',
    code: resp.code ?? '',
    previewLanguage: resp._postman_previewlanguage || 'text',
    body: typeof resp.body === 'string' ? resp.body : resp.body ? JSON.stringify(resp.body, null, 2) : '',
    headers: (resp.header || []).map((h) => ({ key: h.key, value: h.value })),
  }));
  return {
    method: (r.method || 'GET').toUpperCase(),
    url: parseUrl(r),
    headers,
    body,
    responses,
  };
}

// ---------------------------------------------------------------------------
// Construção da árvore (respeitando a hierarquia do JSON)
// ---------------------------------------------------------------------------
const nextSlug = makeSlugPool();

function buildNode(item, parentPath, depth) {
  const id = nextSlug(slugify(item.name));
  const nodePath = [...parentPath, item.name];
  if (Array.isArray(item.item)) {
    return {
      type: 'folder',
      id,
      name: item.name,
      description: item.description || '',
      path: nodePath,
      depth,
      children: item.item.map((child) => buildNode(child, nodePath, depth + 1)),
    };
  }
  const req = normalizeRequest(item);
  return {
    type: 'request',
    id,
    name: item.name,
    description: item.description || '',
    path: nodePath,
    depth,
    request: req,
  };
}

const tree = collection.item.map((item) => buildNode(item, [], 0));

// ---------------------------------------------------------------------------
// Contagem de nós e geração de statics + páginas de requisição
// ---------------------------------------------------------------------------
const stats = { folders: 0, requests: 0, methods: {} };
const requests = [];

function countNodes(nodes) {
  for (const n of nodes) {
    if (n.type === 'folder') {
      stats.folders++;
      countNodes(n.children);
    } else {
      stats.requests++;
      stats.methods[n.request.method] = (stats.methods[n.request.method] || 0) + 1;
    }
  }
}
countNodes(tree);

function collectRequests(nodes) {
  for (const n of nodes) {
    if (n.type === 'folder') collectRequests(n.children);
    else requests.push(n);
  }
}
collectRequests(tree);

// ---------------------------------------------------------------------------
// Escrita de arquivos
// ---------------------------------------------------------------------------
function writeFile(file, content) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
}

function writeJson(file, data) {
  writeFile(file, JSON.stringify(data));
}

fs.rmSync(DIST, { recursive: true, force: true });
fs.mkdirSync(DATA_DIR, { recursive: true });

// Cópia da coleção original para download (oferecida no site).
writeFile(path.join(DIST, 'collection.json'), fs.readFileSync(COLLECTION_FILE, 'utf8'));

const meta = {
  name: collection.info?.name || 'API - IXC Provedor',
  description: collection.info?.description || '',
  schema: collection.info?.schema || '',
  exportedAt: new Date().toISOString(),
  collectionFile: path.basename(COLLECTION_FILE),
  stats,
  variable: collection.variable || [],
  auth: collection.auth || null,
};

writeJson(path.join(DATA_DIR, 'meta.json'), meta);
writeJson(path.join(DATA_DIR, 'tree.json'), tree);

for (const node of requests) {
  writeJson(path.join(DATA_DIR, 'requests', `${node.id}.json`), {
    id: node.id,
    name: node.name,
    description: node.description,
    path: node.path,
    request: node.request,
  });
}

console.log(
  `OK: ${stats.folders} pastas, ${stats.requests} requisições (${Object.entries(stats.methods)
    .map(([m, c]) => `${m}:${c}`)
    .join(', ')}) -> dist/data`
);
