'use strict';

const fs = require('fs');
const path = require('path');
const { slugify, escapeHtml, ensureUnique, relativePath } = require('./utils');
const { normalizeCollection, friendlyUrl, buildEndpointPathMeta } = require('./postman');
const { renderMarkdown, highlightBody } = require('./render');
const { budget } = require('./server');

const ROOT = path.resolve(__dirname, '..');
const DEFAULT_COLLECTION = path.join(ROOT, 'API - IXC Provedor.postman_collection.json');
const DEFAULT_OUT = path.join(ROOT, 'dist');

const METHOD_COLORS = {
  GET: '#2ea043',
  POST: '#d29922',
  PUT: '#3b82f6',
  DELETE: '#e5534b',
};

function methodBadge(method) {
  const color = METHOD_COLORS[method] || '#6e7681';
  return `<span class="method-badge method-${method.toLowerCase()}" style="--method-color:${color}">${escapeHtml(method)}</span>`;
}

/**
 * Cria a árvore de navegação com slugs únicos e caminhos de saída.
 */
function buildSite(collection) {
  const usedFolderSlugs = new Set();
  const usedRequestSlugs = new Set();

  const root = {
    type: 'root',
    name: collection.info.name,
    slug: '',
    url: 'index.html',
    children: [],
  };

  function assignRequestSlugs(children, outDir, depth) {
    const used = depth === 0 ? usedFolderSlugs : usedRequestSlugs;
    for (const child of children) {
      if (child.type === 'folder') {
        const base = slugify(child.name);
        child.slug = ensureUnique(base, used);
        child.url = `${child.slug}/index.html`;
        assignRequestSlugs(child.children, '', depth + 1);
      } else {
        const base = slugify(child.name);
        child.slug = ensureUnique(base, used);
        child.url = `${child.slug}.html`;
        child.path = [child.name];
      }
    }
  }

  // Primeiro nível: pastas viram diretórios, requisições folhas viram arquivos .html
  // A unicidade de nomes é resolvida por diretório-pai para evitar colisões.
  function assignUnique(children, parentDir) {
    const usedFolderNames = new Set();
    const usedRequestNames = new Set();
    for (const child of children) {
      if (child.type === 'folder') {
        const base = slugify(child.name);
        const slug = ensureUnique(base, usedFolderNames);
        child.slug = slug;
        child.url = `${parentDir}${slug}/index.html`;
        child.namePath = `${parentDir}${slug}/`;
        assignUnique(child.children, `${parentDir}${slug}/`);
      } else {
        const base = slugify(child.name);
        const slug = ensureUnique(base, usedRequestNames);
        child.slug = slug;
        child.url = `${parentDir}slug/${child.slug}.html`.replace('slug/', '');
        // url final: parentDir + slug + .html
        child.url = `${parentDir}${slug}.html`;
      }
    }
  }

  // A função acima tem um bug proposital corrigido abaixo; vamos fazer de forma clara.
  function assign(children, parentDir) {
    const usedFolders = new Set();
    const usedRequests = new Set();
    for (const child of children) {
      if (child.type === 'folder') {
        const base = slugify(child.name);
        const slug = ensureUnique(base, usedFolders);
        child.slug = slug;
        child.dir = `${parentDir}${slug}/`;
        child.url = `${parentDir}${slug}/index.html`;
        assign(child.children, child.dir);
      } else {
        const base = slugify(child.name);
        const slug = ensureUnique(base, usedRequests);
        child.slug = slug;
        child.file = `${parentDir}${slug}.html`;
      }
    }
  }

  assign(collection.items, '');

  function toNav(nodes) {
    return nodes.map((node) => {
      if (node.type === 'folder') {
        return {
          name: node.name,
          url: node.url,
          kind: 'folder',
          count: countRequests(node),
          children: toNav(node.children),
        };
      }
      return {
        name: node.name,
        url: node.file,
        kind: 'request',
        method: node.request.method,
      };
    });
  }

  function countRequests(node) {
    if (node.type === 'request') return 1;
    return (node.children || []).reduce((acc, c) => acc + countRequests(c), 0);
  }

  // Percurso: gera lista plana de páginas para renderização
  const pages = [];

  function findRequestAncestors(nodes, target, chain) {
    for (const node of nodes) {
      if (node === target) return chain;
      if (node.type === 'folder') {
        const found = findRequestAncestors(node.children, target, chain.concat([node]));
        if (found) return found;
      }
    }
    return null;
  }

  function walkPages(nodes, ancestors) {
    for (const node of nodes) {
      if (node.type === 'folder') {
        pages.push({ kind: 'folder', node, ancestors });
        walkPages(node.children, ancestors.concat([node]));
      } else {
        pages.push({ kind: 'request', node, ancestors });
      }
    }
  }

  walkPages(collection.items, []);

  const navRoot = {
    name: collection.info.name,
    url: 'index.html',
    kind: 'root',
    count: pages.filter((p) => p.kind === 'request').length,
    children: toNav(collection.items),
  };

  return { root, pages, navRoot, collection };
}

function buildBreadcrumb(ancestors, node, currentLabel, currentUrl) {
  const parts = [];
  if (ancestors.length) {
    parts.push(`<a href="${escapeHtml(relativePathFromCurrent(ancestors, 0))}">...</a>`);
  }
  return parts.join('');
}

/**
 * Renderiza o HTML da página de um endpoint.
 */
function renderEndpointPage(page, site, ctx) {
  const { node, ancestors } = page;
  const req = node.request;
  const currentFile = node.file;
  const currentDir = path.posix.dirname(currentFile);
  const depth = currentDir === '.' ? 0 : currentDir.split('/').length;

  const upPrefix = depth === 0 ? './' : '../'.repeat(depth);

  const crumbs = [];
  crumbs.push(`<a href="${upPrefix}index.html">Início</a>`);
  for (const a of ancestors) {
    crumbs.push(`<a href="${upPrefix}${a.url}">${escapeHtml(a.name)}</a>`);
  }
  crumbs.push(`<span class="crumb-current">${escapeHtml(node.name)}</span>`);

  const descriptionHtml = req.description ? renderMarkdown(req.description) : '';

  const endpointPath = req.endpointPath || '';
  const resourceName = endpointPath.split('/')[0] || node.name;
  const urlFriendly = friendlyUrl(req.url);

  const curl = buildCurl(req);
  const httpEx = buildHttpExample(req, urlFriendly);

  const bodySection = buildBodySection(req);
  const responseSection = buildResponseSection(req);
  const headersSection = buildHeadersSection(req);

  const prevNext = buildPrevNext(page, site);

  const main = `
    <nav class="breadcrumbs" aria-label="Trilha de navegação">
      ${crumbs.join('<span class="crumb-sep">/</span>')}
    </nav>

    <header class="page-header">
      <div class="page-title-row">
        ${methodBadge(req.method)}
        <h1>${escapeHtml(node.name)}</h1>
      </div>
      <div class="endpoint-line">
        <span class="endpoint-path"><span class="verb">${escapeHtml(req.method)}</span> <code>${escapeHtml(endpointPath ? `/webservice/v1/${endpointPath}` : req.url)}</code></span>
      </div>
      <div class="page-meta">
        <span class="meta-pill">Recurso: <code>${escapeHtml(resourceName)}</code></span>
        <span class="meta-pill">Ação (ixcsoft): <code>${escapeHtml(req.ixcsoftInferred)}</code></span>
        ${req.ixcsoft ? '<span class="meta-pill meta-ok">Header ixcsoft ativo no Postman</span>' : '<span class="meta-pill meta-warn">Header ixcsoft marcado como inativo no Postman — inferido pelo método</span>'}
      </div>
    </header>

    ${descriptionHtml ? `<section class="card description-card"><h2>Descrição</h2><div class="md">${descriptionHtml}</div></section>` : ''}

    <section class="card">
      <div class="card-head">
        <h2>Requisição</h2>
        <div class="tabs" role="tablist">
          <button type="button" class="tab active" data-tab="tab-curl">cURL</button>
          <button type="button" class="tab" data-tab="tab-http">HTTP</button>
        </div>
      </div>
      <div class="tab-panel active" id="tab-curl">
        <pre class="hljs"><code class="language-bash">${escapeHtml(curl)}</code></pre>
      </div>
      <div class="tab-panel" id="tab-http">
        <pre class="hljs"><code class="language-http">${escapeHtml(httpEx)}</code></pre>
      </div>
    </section>

    ${headersSection}

    ${bodySection}

    ${responseSection}

    <nav class="prev-next" aria-label="Navegação entre páginas">
      ${prevNext}
    </nav>
  `;

  return { main, title: node.name };
}

function buildHeadersSection(req) {
  const rows = [];
  rows.push(['Authorization', 'Basic &lt;base64(id_token)&gt;', 'Autenticação Basic Auth (herdada da collection)']);
  rows.push(['Content-Type', req.body && req.body.mode === 'formdata' ? 'multipart/form-data' : 'application/json', 'Formato do corpo da requisição']);
  if (req.method === 'GET') {
    rows.push([
      'ixcsoft',
      escapeHtml(req.ixcsoft || 'listar'),
      req.ixcsoft ? 'Header ativo no Postman' : 'Necessário para requisições GET (listar)',
    ]);
  }
  const extra = req.headers.filter((h) => h.key && !['Authorization', 'Content-Type', 'ixcsoft'].includes(h.key));
  for (const h of extra) {
    rows.push([escapeHtml(h.key), escapeHtml(h.value), h.disabled ? 'Inativo no Postman' : 'Ativo no Postman']);
  }
  if (req.method !== 'GET' && req.ixcsoft && req.ixcsoft !== req.ixcsoftInferred) {
    rows.push([`ixcsoft`, escapeHtml(req.ixcsoft), 'Valor configurado no Postman']);
  }

  return `
    <section class="card">
      <h2>Headers</h2>
      <table class="data-table">
        <thead><tr><th>Header</th><th>Valor</th><th>Observação</th></tr></thead>
        <tbody>
          ${rows.map(([k, v, note]) => `<tr><td><code>${k}</code></td><td><code>${v}</code></td><td>${note}</td></tr>`).join('')}
        </tbody>
      </table>
    </section>`;
}

function buildBodySection(req) {
  const body = req.body;
  if (!body) return '';
  if (body.mode === 'formdata') {
    const rows = (body.formdata || [])
      .map(
        (f) =>
          `<tr><td><code>${escapeHtml(f.key)}</code></td><td>${escapeHtml(f.type || 'text')}</td><td><code>${escapeHtml(
            f.type === 'file' ? f.src || '' : f.value || ''
          )}</code></td><td>${escapeHtml(f.description || '')}</td></tr>`
      )
      .join('');
    return `
      <section class="card">
        <h2>Corpo (multipart/form-data)</h2>
        <table class="data-table">
          <thead><tr><th>Campo</th><th>Tipo</th><th>Valor</th><th>Descrição</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
      </section>`;
  }
  if (body.mode === 'urlencoded') {
    const rows = (body.urlencoded || [])
      .map((f) => `<tr><td><code>${escapeHtml(f.key)}</code></td><td><code>${escapeHtml(f.value || '')}</code></td><td>${escapeHtml(f.description || '')}</td></tr>`)
      .join('');
    return `
      <section class="card">
        <h2>Corpo (application/x-www-form-urlencoded)</h2>
        <table class="data-table">
          <thead><tr><th>Campo</th><th>Valor</th><th>Descrição</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
      </section>`;
  }
  const raw = body.raw || '';
  if (!raw.trim()) return '';
  const highlighted = highlightBody(raw, 'json');
  return `
    <section class="card">
      <div class="card-head">
        <h2>Corpo da requisição</h2>
        <button type="button" class="copy-btn copy-btn-inline" data-copy-body>Copiar JSON</button>
      </div>
      <pre class="hljs body-raw"><code class="language-json">${highlighted}</code></pre>
      <details class="raw-details">
        <summary>Ver corpo original (com comentários)</summary>
        <pre class="hljs"><code class="language-text">${escapeHtml(raw)}</code></pre>
      </details>
    </section>`;
}

function buildResponseSection(req) {
  if (!req.responses.length) return '';
  const blocks = req.responses
    .map((r) => {
      const isJson = looksLikeJson(r.body);
      let code;
      if (isJson) {
        code = highlightBody(r.body, 'json');
      } else {
        code = escapeHtml(r.body);
      }
      return `
        <div class="response-item">
          <div class="response-head">
            <span class="response-name">${escapeHtml(r.name)}</span>
            ${r.code ? `<span class="response-code">${escapeHtml(r.code)} ${escapeHtml(r.status || '')}</span>` : ''}
            <button type="button" class="copy-btn" data-copy-response>Copiar</button>
          </div>
          <pre class="hljs"><code class="${isJson ? 'language-json' : 'language-text'}">${code}</code></pre>
        </div>`;
    })
    .join('');
  return `
    <section class="card">
      <h2>Respostas de exemplo</h2>
      ${blocks}
    </section>`;
}

function looksLikeJson(text) {
  const t = String(text || '').trim();
  if (!t) return false;
  return (t.startsWith('{') && t.endsWith('}')) || (t.startsWith('[') && t.endsWith(']'));
}

function buildCurl(req) {
  const url = friendlyUrl(req.url);
  const lines = [`curl --location --request ${req.method} '${url}'`];
  lines.push(`--header 'Authorization: Basic <base64(ID_TOKEN)>'`);
  if (req.body && req.body.mode === 'formdata') {
    for (const f of req.body.formdata || []) {
      const value = f.type === 'file' ? `@${f.src || 'arquivo'}` : f.value || '';
      lines.push(`--form '${f.key}=${value}'`);
    }
  } else {
    lines.push(`--header 'Content-Type: application/json'`);
    if (req.method === 'GET') {
      lines.push(`--header 'ixcsoft: ${req.ixcsoft || 'listar'}'`);
    }
  }
  const raw = req.body && req.body.mode === 'raw' ? req.body.raw : '';
  if (raw.trim()) {
    lines.push(`--data-raw '${raw.replace(/'/g, "'\\''")}'`);
  }
  return lines.join(' \\\n  ');
}

function buildHttpExample(req, url) {
  const lines = [`${req.method} ${url} HTTP/1.1`];
  lines.push(`Host: {{host}}`);
  lines.push(`Authorization: Basic <base64(ID_TOKEN)>`);
  if (req.body && req.body.mode === 'formdata') {
    lines.push(`Content-Type: multipart/form-data; boundary=----IXCDocsBoundary`);
    lines.push('');
    (req.body.formdata || []).forEach((f) => {
      lines.push(`------IXCDocsBoundary`);
      if (f.type === 'file') {
        lines.push(`Content-Disposition: form-data; name="${f.key}"; filename="${path.posix.basename(f.src || 'arquivo')}"`);
        lines.push(`Content-Type: application/octet-stream`);
        lines.push('');
        lines.push(`<conteúdo do arquivo>`);
      } else {
        lines.push(`Content-Disposition: form-data; name="${f.key}"`);
        lines.push('');
        lines.push(f.value || '');
      }
    });
    lines.push(`------IXCDocsBoundary--`);
  } else {
    lines.push(`Content-Type: application/json`);
    if (req.method === 'GET') {
      lines.push(`ixcsoft: ${req.ixcsoft || 'listar'}`);
    }
    const raw = req.body && req.body.mode === 'raw' ? req.body.raw : '';
    if (raw.trim()) {
      lines.push('');
      lines.push(raw);
    }
  }
  return lines.join('\n');
}

function buildPrevNext(page, site) {
  const idx = site.pages.indexOf(page);
  const prev = idx > 0 ? site.pages[idx - 1] : null;
  const next = idx < site.pages.length - 1 ? site.pages[idx + 1] : null;
  const upPrefix = relativeUp(page);

  const link = (p, dir) => {
    if (!p) return `<span class="pn pn-empty"></span>`;
    const url = p.kind === 'folder' ? p.node.url : p.node.file;
    const label = p.kind === 'folder' ? p.node.name : p.node.name;
    const postfix = p.kind === 'folder' ? ' (seção)' : '';
    return `<a class="pn pn-${dir}" href="${upPrefix}${url}"><span class="pn-dir">${dir === 'prev' ? '← Anterior' : 'Próximo →'}</span><span class="pn-name">${escapeHtml(label)}${postfix}</span></a>`;
  };
  return `${link(prev, 'prev')}${link(next, 'next')}`;
}

function relativeUp(page) {
  const file = page.kind === 'folder' ? page.node.url : page.node.file;
  const dir = path.posix.dirname(file);
  const depth = dir === '.' ? 0 : dir.split('/').length;
  return depth === 0 ? './' : '../'.repeat(depth);
}

function relativePathFromCurrent(ancestors, idx) {
  return ancestors[idx] ? ancestors[idx].url : 'index.html';
}

/**
 * Renderiza o HTML da página de uma pasta/seção.
 */
function renderFolderPage(page, site, ctx) {
  const { node, ancestors } = page;
  const upPrefix = relativeUp(page);
  const crumbs = [`<a href="${upPrefix}index.html">Início</a>`];
  for (const a of ancestors) {
    crumbs.push(`<a href="${upPrefix}${a.url}">${escapeHtml(a.name)}</a>`);
  }
  crumbs.push(`<span class="crumb-current">${escapeHtml(node.name)}</span>`);

  const descriptionHtml = node.description ? renderMarkdown(node.description) : '';

  // Agrupa filhas por pasta e requisição mantendo a ordem original do JSON
  const list = node.children
    .map((child) => {
      if (child.type === 'folder') {
        const count = countRequestsIn(child);
        return `<li class="list-item list-folder">
          <a href="${upPrefix}${child.url}">
            <span class="li-icon">📁</span>
            <span class="li-body"><span class="li-name">${escapeHtml(child.name)}</span><span class="li-sub">Seção · ${count} endpoint${count === 1 ? '' : 's'}</span></span>
          </a>
        </li>`;
      }
      return `<li class="list-item list-request">
        <a href="${upPrefix}${child.file}">
          ${methodBadge(child.request.method)}
          <span class="li-body"><span class="li-name">${escapeHtml(child.name)}</span><span class="li-sub"><code>${escapeHtml(child.request.endpointPath || friendlyUrl(child.request.url))}</code></span></span>
        </a>
      </li>`;
    })
    .join('\n');

  let main = `
    <nav class="breadcrumbs" aria-label="Trilha de navegação">
      ${crumbs.join('<span class="crumb-sep">/</span>')}
    </nav>
    <header class="page-header">
      <h1>📁 ${escapeHtml(node.name)}</h1>
      <div class="page-meta"><span class="meta-pill">${countRequestsIn(node)} endpoint${countRequestsIn(node) === 1 ? '' : 's'}</span></div>
    </header>
    ${descriptionHtml ? `<section class="card description-card"><h2>Sobre esta seção</h2><div class="md">${descriptionHtml}</div></section>` : ''}
    <section class="card">
      <h2>Conteúdo</h2>
      <ul class="folder-list">
        ${list}
      </ul>
    </section>
    <nav class="prev-next" aria-label="Navegação entre páginas">${buildPrevNext(page, site)}</nav>
  `;

  return { main, title: node.name };
}

function countRequestsIn(node) {
  if (node.type === 'request') return 1;
  return (node.children || []).reduce((acc, c) => acc + countRequestsIn(c), 0);
}

/**
 * Página inicial (apresentação da collection + assets de documentação).
 */
function renderHomePage(site) {
  const { navRoot, collection } = site;
  const totalReqs = navRoot.count;
  let totalFolders = 0;
  const walk = (n) => {
    if (n.type === 'folder') {
      totalFolders++;
      n.children.forEach(walk);
    }
  };
  collection.items.forEach(walk);

  const descriptionHtml = renderMarkdown(collection.info.description || '');

  // Sumário dos módulos principais
  const modules = navRoot.children
    .map(
      (c) => `<li><a href="./${c.url}"><span class="li-icon">${c.kind === 'folder' ? '📁' : '📄'}</span><span>${escapeHtml(c.name)}</span><span class="li-count">${c.count || 0}</span></a></li>`
    )
    .join('');

  const main = `
    <header class="page-header home-header">
      <h1>${escapeHtml(navRoot.name)}</h1>
      <p class="lead">Documentação web gerada a partir da coleção Postman da API do IXC Provedor.</p>
      <div class="stats">
        <div class="stat"><span class="stat-num">${totalReqs}</span><span class="stat-label">endpoints</span></div>
        <div class="stat"><span class="stat-num">${totalFolders}</span><span class="stat-label">seções</span></div>
        <div class="stat"><span class="stat-num">4</span><span class="stat-label">módulos principais</span></div>
      </div>
    </header>

    <section class="card">
      <h2>Começando</h2>
      <div class="md">${descriptionHtml}</div>
    </section>

    <section class="card">
      <h2>Módulos</h2>
      <ul class="module-list">${modules}</ul>
    </section>
  `;

  return { main, title: 'Início' };
}

/**
 * Layout/master com menu lateral esquerdo.
 */
function renderLayout({ title, main, navRoot, currentDir }) {
  const navJson = JSON.stringify(navRoot).replace(/</g, '\\u003c');
  const sidebar = renderSidebar(navRoot, currentDir);

  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(title)} · API IXC Provedor</title>
  <link rel="stylesheet" href="${currentDir}assets/style.css">
</head>
<body>
  <a class="skip-link" href="#content">Pular para o conteúdo</a>
  <div class="app">
    <aside class="sidebar" id="sidebar" aria-label="Menu de navegação">
      <div class="sidebar-head">
        <a class="brand" href="${currentDir}index.html">
          <span class="brand-mark">IXC</span>
          <span class="brand-text">API Provedor<small>Documentação não oficial</small></span>
        </a>
        <button type="button" class="sidebar-close" id="sidebarClose" aria-label="Fechar menu">✕</button>
      </div>
      <div class="sidebar-search">
        <input type="search" id="navSearch" placeholder="Buscar endpoint..." aria-label="Buscar endpoint" autocomplete="off">
      </div>
      <nav class="nav" id="nav" data-root="${currentDir}">
        ${sidebar}
      </nav>
      <div class="sidebar-foot">
        <span>${navRoot.count} endpoints</span>
        <span>•</span>
        <a href="https://wikiapiprovedor.ixcsoft.com.br/index.php#" target="_blank" rel="noopener noreferrer">Docs oficiais ↗</a>
      </div>
    </aside>
    <div class="backdrop" id="backdrop" hidden></div>
    <div class="main-wrap">
      <div class="topbar">
        <button type="button" class="menu-toggle" id="menuToggle" aria-label="Abrir menu">☰</button>
        <span class="topbar-title">Documentação API IXC Provedor</span>
      </div>
      <main class="content" id="content">
        ${main}
      </main>
      <footer class="site-footer">
        <p>Documentação <strong>não oficial</strong> gerada a partir de <code>API - IXC Provedor.postman_collection.json</code>. Sem vínculo com a IXC Soft.</p>
      </footer>
    </div>
  </div>
  <script id="nav-data" type="application/json">${navJson}</script>
  <script src="${currentDir}assets/app.js" defer></script>
</body>
</html>`;
}

function renderSidebar(navRoot, currentDir) {
  const items = navRoot.children.map((c) => renderNavNode(c, currentDir)).join('');
  return `<ul class="nav-list nav-root">${items}</ul>`;
}

function renderNavNode(node, currentDir) {
  if (node.kind === 'folder') {
    const children = node.children.map((c) => renderNavNode(c, currentDir)).join('');
    return `<li class="nav-item nav-folder" data-search="${escapeHtml(node.name.toLowerCase())}">
      <details class="nav-details"${node.children.length ? '' : ''}>
        <summary class="nav-summary">
          <span class="nav-caret">▸</span>
          <span class="nav-label">${escapeHtml(node.name)}</span>
          <span class="nav-count">${node.count || ''}</span>
        </summary>
        <ul class="nav-list nav-sublist">${children}</ul>
      </details>
    </li>`;
  }
  const color = METHOD_COLORS[node.method] || '#6e7681';
  return `<li class="nav-item nav-req" data-search="${escapeHtml(node.name.toLowerCase())}" data-method="${escapeHtml(node.method)}">
    <a class="nav-link" href="${currentDir}${node.url}">
      <span class="nav-dot" style="background:${color}"></span>
      <span class="nav-label">${escapeHtml(node.name)}</span>
      <span class="nav-method" style="color:${color}">${escapeHtml(node.method)}</span>
    </a>
  </li>`;
}

function writeFile(outFile, content) {
  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  fs.writeFileSync(outFile, content, 'utf8');
}

function copyAssets(outDir) {
  const assetsSrc = path.join(ROOT, 'src', 'assets');
  const assetsOut = path.join(outDir, 'assets');
  fs.mkdirSync(assetsOut, { recursive: true });
  for (const file of fs.readdirSync(assetsSrc)) {
    fs.copyFileSync(path.join(assetsSrc, file), path.join(assetsOut, file));
  }
  // CSS de tema do highlight.js (tema claro)
  const hljsCss = path.join(ROOT, 'node_modules', 'highlight.js', 'styles', 'github.min.css');
  if (fs.existsSync(hljsCss)) {
    fs.copyFileSync(hljsCss, path.join(assetsOut, 'hljs-theme.css'));
  }
} catch (e) {
  // ignora
}

function generate({ collectionPath = DEFAULT_COLLECTION, outDir = DEFAULT_OUT } = {}) {
  const raw = JSON.parse(fs.readFileSync(collectionPath, 'utf8'));
  const collection = normalizeCollection(raw);
  const site = buildSite(collection);

  fs.rmSync(outDir, { recursive: true, force: true });
  fs.mkdirSync(outDir, { recursive: true });
  copyAssets(outDir);

  let countPages = 0;
  for (const page of site.pages) {
    const isFolder = page.kind === 'folder';
    const file = isFolder ? page.node.url : page.node.file;
    const dir = path.posix.dirname(file);
    const depth = dir === '.' ? 0 : dir.split('/').length;
    const prefix = depth === 0 ? './' : '../'.repeat(depth);

    const rendered = isFolder ? renderFolderPage(page, site) : renderEndpointPage(page, site);
    const html = renderLayout({
      title: rendered.title,
      main: rendered.main,
      navRoot: site.navRoot,
      currentDir: prefix,
    });
    writeFile(path.join(outDir, file), html);
    countPages++;
  }

  // Página inicial
  const home = renderHomePage(site);
  writeFile(
    path.join(outDir, 'index.html'),
    renderLayout({ title: home.title, main: home.main, navRoot: site.navRoot, currentDir: './' })
  );

  return { pages: countPages + 1, outDir, navRoot: site.navRoot, site };
}

module.exports = { generate, buildSite, renderLayout, renderEndpointPage, renderFolderPage };

if (require.main === module) {
  const args = process.argv.slice(2);
  const opts = {};
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--out' || args[i] === '-o') opts.outDir = path.resolve(args[++i]);
    else if (args[i] === '--in' || args[i] === '-i') opts.collectionPath = path.resolve(args[++i]);
  }
  const result = generate(opts);
  console.log(`Geradas ${result.pages} páginas em ${path.relative(process.cwd(), result.outDir)}`);
  if (process.env.IXC_DOCS_SERVE === '1') {
    budget;
    const { createServer } = require('./server');
    createServer(result.outDir);
  }
}
