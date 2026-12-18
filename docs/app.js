// Documentação web estática da API IXC Provedor.
// SPA leve, sem dependências externas. Dados gerados em ./data.

if (typeof marked !== 'undefined' && typeof marked.parse === 'function') {
  marked.setOptions({ gfm: true, breaks: false });
  if (typeof marked.use === 'function' && !marked.__ixcPatched) {
    marked.__ixcPatched = true;
    const baseHeading = marked.Renderer.prototype.heading;
    const renderer = new marked.Renderer();
    renderer.heading = function (text, level, raw, slugger) {
      // Compatível com marked v12 (text, level) e versões com raw/slugger.
      const html = baseHeading.call(this, text, level, raw, slugger);
      return html.replace(/^<h([1-6])/, `<h$1 class="md-heading md-h$1"`);
    };
    marked.use({ renderer });
  }
}

// ---------------------------------------------------------------------------
// Utilitários
// ---------------------------------------------------------------------------
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function escapeAttr(str) {
  return escapeHtml(str);
}

// Renderiza markdown vindo da coleção com duas proteções:
// 1) remove tags HTML perigosas (script/iframe/event handlers), mantendo <img>, <br>, etc.
// 2) aplica DOMPurify quando carregado (disponível offline em ./vendor).
function sanitizeHtml(html) {
  const clean = html
    .replace(/<\s*(script|iframe|object|embed|style|link|meta|form|input|button|textarea|select)\b[\s\S]*?<\s*\/\s*\1\s*>/gi, '')
    .replace(/<\s*(script|iframe|object|embed|style|link|meta|form|input|button|textarea|select)\b[^>]*\/?>/gi, '')
    .replace(/\son\w+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(href|src)\s*=\s*(["'])\s*javascript:[^"']*\2/gi, '$1="#"');
  if (typeof DOMPurify !== 'undefined') {
    return DOMPurify.sanitize(clean, { ADD_TAGS: ['img'], ADD_ATTR: ['target'] });
  }
  return clean;
}

function renderMarkdown(md) {
  if (!md || !md.trim()) return '';
  const html = marked.parse(md);
  return `<div class="md">${sanitizeHtml(html)}</div>`;
}

// Slug de anchoring para títulos markdown (ex.: "## 400 - Bad request" -> "400-bad-request").
function headingSlug(text) {
  return String(text ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\sand\s/g, ' ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 70) || 'secao';
}

// Título limpo de um heading markdown (remove marcações inline como **, `, links).
function plainHeading(raw) {
  return String(raw ?? '')
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[`*_~]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

// Remove o prefixo de ícone/símbolo do título (ex.: "🧪 Métodos API" -> "Métodos API").
function stripIcon(text) {
  return String(text ?? '')
    .replace(/^[\s\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\u{200D}\u{20E3}]+/u, '')
    .trim();
}

// Separa a descrição geral (meta.description) em seções de nível # (H1), mantendo o
// conteúdo de cada uma. O texto antes do primeiro H1 fica como introdução.
function splitTopSections(md) {
  const lines = String(md || '').replace(/\r\n?/g, '\n').split('\n');
  const intro = [];
  const sections = [];
  let current = null;
  let inFence = false;
  for (const line of lines) {
    if (/^\s*```/.test(line)) inFence = !inFence;
    const m = !inFence && line.match(/^#\s+(.+?)\s*$/);
    if (m) {
      const rawTitle = m[1].replace(/\s+#+\s*$/, '').trim();
      const title = plainHeading(rawTitle);
      current = { rawTitle, title, slug: headingSlug(stripIcon(title)), lines: [] };
      sections.push(current);
    } else if (current) {
      current.lines.push(line);
    } else {
      intro.push(line);
    }
  }
  // Garante slugs únicos entre as seções.
  const seen = new Map();
  for (const s of sections) {
    const n = (seen.get(s.slug) || 0) + 1;
    seen.set(s.slug, n);
    if (n > 1) s.slug = `${s.slug}-${n}`;
    s.markdown = `${s.rawTitle}\n${s.lines.join('\n')}`.trim();
    s.body = s.lines.join('\n').trim();
  }
  return { intro: intro.join('\n').trim(), sections };
}

// Lista os links markdown [texto](url) de um trecho de conteúdo.
function extractLinks(md) {
  const out = [];
  const re = /\[([^\]]+)\]\(([^)\s]+)\)/g;
  let m;
  while ((m = re.exec(String(md || '')))) out.push({ text: m[1].trim(), url: m[2].trim() });
  return out;
}

// Lista os sub-títulos (## e ###) de um trecho markdown, no formato { level, raw, title, slug }.
function listSubHeadings(md) {
  const out = [];
  let inFence = false;
  for (const line of String(md || '').replace(/\r\n?/g, '\n').split('\n')) {
    if (/^\s*```/.test(line)) {
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;
    const m = line.match(/^(#{2,3})\s+(.+?)\s*$/);
    if (m) {
      const raw = m[2].replace(/\s+#+\s*$/, '').trim();
      const title = plainHeading(raw);
      out.push({ level: m[1].length, raw, title, slug: headingSlug(stripIcon(title)) });
    }
  }
  return out;
}

// Breve resumo em texto simples de um trecho markdown (para cards).
function excerpt(md, maxLen = 180) {
  const text = String(md || '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/\|[^\n]+\|/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/^\s*#+\s+/gm, '')
    .replace(/^\s*>\s?/gm, '')
    .replace(/^\s*[-*+]\s+/gm, '')
    .replace(/^\s*\d+\.\s+/gm, '')
    .replace(/[`*_~]/g, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (text.length <= maxLen) return text;
  const cut = text.slice(0, maxLen);
  const lastSpace = cut.lastIndexOf(' ');
  return (lastSpace > maxLen * 0.6 ? cut.slice(0, lastSpace) : cut).replace(/[.,;:]$/, '') + '…';
}

// Conteúdo de uma sub-seção por slug (para as páginas ocultas de ##/###).
// Retorna a seção (título + conteúdo até o próximo heading de nível <= o dela).
function extractSubSection(md, slug) {
  const lines = String(md || '').replace(/\r\n?/g, '\n').split('\n');
  let inFence = false;
  let start = -1;
  let level = 0;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/^\s*```/.test(line)) inFence = !inFence;
    const m = !inFence && line.match(/^(#{2,3})\s+(.+?)\s*$/);
    if (!m) continue;
    const title = plainHeading(m[2].replace(/\s+#+\s*$/, '').trim());
    if (start === -1) {
      if (headingSlug(stripIcon(title)) === slug) {
        start = i;
        level = m[1].length;
      }
    } else {
      if (m[1].length <= level) break;
    }
  }
  if (start === -1) return null;
  let end = lines.length;
  inFence = false;
  for (let i = start + 1; i < lines.length; i++) {
    const line = lines[i];
    if (/^\s*```/.test(line)) inFence = !inFence;
    const m = !inFence && line.match(/^(#{1,3})\s+(.+?)\s*$/);
    if (m && m[1].length <= level) {
      end = i;
      break;
    }
  }
  return {
    rawTitle: lines[start].replace(/^#{2,3}\s+/, '').trim(),
    title: plainHeading(lines[start].replace(/^#{2,3}\s+/, '').trim()),
    markdown: lines.slice(start, end).join('\n').trim(),
    body: lines.slice(start + 1, end).join('\n').trim(),
  };
}

// Link externo vira botão (abre em nova aba).
function linkButtonHtml(link, { icon = '🔗' } = {}) {
  const host = (() => {
    try {
      return new URL(link.url).hostname.replace(/^www\./, '');
    } catch {
      return '';
    }
  })();
  return `<a class="link-button" href="${escapeAttr(link.url)}" target="_blank" rel="noopener noreferrer" title="${escapeAttr(link.url)}">
    <span class="link-button-icon" aria-hidden="true">${icon}</span>
    <span class="link-button-text">${escapeHtml(link.text)}</span>
    ${host ? `<span class="link-button-host">${escapeHtml(host)} ↗</span>` : ''}
  </a>`;
}

// Converte links markdown isolados (um por parágrafo) do trecho em linhas
// com marcador especial para virarem botões na renderização.
function linksToButtonsMarkdown(body) {
  return String(body || '')
    .split('\n')
    .map((line) => {
      const t = line.trim();
      const m = t.match(/^\[([^\]]+)\]\(([^)\s]+)\)$/);
      if (!m) return line;
      return `@@LINKBUTTON@@${encodeURIComponent(JSON.stringify({ text: m[1].trim(), url: m[2].trim() }))}@@`;
    })
    .join('\n');
}

// Renderiza markdown, substituindo marcadores @@LINKBUTTON@@ por botões.
function renderMarkdownWithButtons(md) {
  const html = renderMarkdown(md);
  return html.replace(/<p>@@LINKBUTTON@@([^<]+)@@<\/p>/g, (_, enc) => {
    try {
      const link = JSON.parse(decodeURIComponent(enc));
      return `<div class="link-buttons">${linkButtonHtml(link)}</div>`;
    } catch {
      return '';
    }
  });
}

function highlightIn(root) {
  if (typeof hljs === 'undefined' || !root) return;
  root.querySelectorAll('pre code').forEach((el) => {
    try {
      hljs.highlightElement(el);
    } catch {
      /* ignora */
    }
  });
}

function methodClass(method) {
  return `method method-${method.toLowerCase()}`;
}

function methodBadge(method) {
  return `<span class="badge ${methodClass(method)}">${escapeHtml(method)}</span>`;
}

// ---------------------------------------------------------------------------
// Estado global
// ---------------------------------------------------------------------------
const state = {
  meta: null,
  tree: [],
  flat: { folders: new Map(), requests: [], parents: new Map() },
  currentId: null,
  // id da pasta raiz (head) cuja aba está ativa no menu lateral
  activeTab: null,
};

const dataCache = new Map();
async function loadJson(url) {
  if (dataCache.has(url)) return dataCache.get(url);
  const p = fetch(url).then((r) => {
    if (!r.ok) throw new Error(`Falha ao carregar ${url}: ${r.status}`);
    return r.json();
  });
  dataCache.set(url, p);
  return p;
}

// ---------------------------------------------------------------------------
// Indexação: percorre a árvore uma vez guardando pai/filhos por id
// ---------------------------------------------------------------------------
function indexTree(nodes, parentId = null, trail = []) {
  for (const node of nodes) {
    if (parentId) {
      if (!state.flat.parents.has(node.id)) state.flat.parents.set(node.id, parentId);
    }
    if (node.type === 'folder') {
      state.flat.folders.set(node.id, node);
      indexTree(node.children, node.id, [...trail, node]);
    } else {
      state.flat.requests.push(node);
    }
  }
}

// ---------------------------------------------------------------------------
// Sidebar (rárvore hierárquica)
// ---------------------------------------------------------------------------
function nodeLabelCount(node) {
  if (node.type === 'request') return 1;
  return node.children.length;
}

// Extrai o ícone inicial do nome da pasta (ex.: "☰ Sistema" -> "☰", "🖨️ Relatórios" -> "🖨️").
// Se o nome não começar com um ícone, usa a primeira letra em maiúscula.
function iconOf(name) {
  const trimmed = String(name ?? '').trim();
  const m = trimmed.match(/^(\p{Extended_Pictographic}(?:\uFE0F)?|[^\p{L}\p{N}\s])\s*/u);
  if (m) return m[1];
  return (trimmed.match(/\p{L}/u)?.[0] || '?').toUpperCase();
}

// Cada pasta raiz do JSON (Sistema, Relatórios, Configurações, Outros) vira uma aba.
function renderSidebar() {
  const tabs = $('#sidebar-tabs');
  const container = $('#sidebar-tree');
  tabs.innerHTML = '';
  container.innerHTML = '';

  const roots = state.tree.filter((n) => n.type === 'folder');
  if (roots.length === 0) {
    // Fallback: coleção sem pastas raiz — mostra a árvore única.
    const rootList = document.createElement('ul');
    rootList.className = 'tree-root';
    for (const node of state.tree) rootList.appendChild(renderTreeNode(node));
    container.appendChild(rootList);
    return;
  }

  roots.forEach((root) => {
    const tab = document.createElement('button');
    tab.type = 'button';
    tab.className = 'sidebar-tab';
    tab.id = `tab-${root.id}`;
    tab.dataset.id = root.id;
    tab.setAttribute('role', 'tab');
    tab.setAttribute('aria-controls', `tabpanel-${root.id}`);
    tab.setAttribute('aria-selected', 'false');
    tab.tabIndex = -1;
    // Mostra apenas o ícone (ex.: ☰, 🖨️, ⚙️, 🗂️); o nome completo fica no tooltip e no aria-label.
    tab.title = root.name;
    tab.setAttribute('aria-label', root.name);
    tab.innerHTML = `<span class="sidebar-tab-icon" aria-hidden="true">${escapeHtml(iconOf(root.name))}</span>`;
    tab.addEventListener('click', () => selectTab(root.id));
    tabs.appendChild(tab);

    const panel = document.createElement('div');
    panel.className = 'tree-panel';
    panel.id = `tabpanel-${root.id}`;
    panel.dataset.id = root.id;
    panel.setAttribute('role', 'tabpanel');
    panel.setAttribute('aria-labelledby', `tab-${root.id}`);
    panel.hidden = true;

    // A aba já mostra o nome da pasta raiz; a árvore começa nas filhas.
    const list = document.createElement('ul');
    list.className = 'tree-root';
    if (root.children && root.children.length) {
      for (const child of root.children) list.appendChild(renderTreeNode(child, root.id));
    } else {
      list.innerHTML = `<li class="tree-empty">Nenhum item nesta seção.</li>`;
    }
    panel.appendChild(list);
    container.appendChild(panel);
  });

  // Navegação por teclado entre as abas (setas esquerda/direita).
  tabs.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight' && e.key !== 'Home' && e.key !== 'End') return;
    const ids = [...tabs.querySelectorAll('.sidebar-tab')].map((t) => t.dataset.id);
    const i = ids.indexOf(state.activeTab);
    let next = i;
    if (e.key === 'ArrowLeft') next = (i - 1 + ids.length) % ids.length;
    if (e.key === 'ArrowRight') next = (i + 1) % ids.length;
    if (e.key === 'Home') next = 0;
    if (e.key === 'End') next = ids.length - 1;
    e.preventDefault();
    selectTab(ids[next]);
    $('#tab-' + CSS.escape(ids[next]))?.focus();
  });

  selectTab(roots[0].id);
}

// Ativa uma aba do menu lateral e mostra apenas a árvore daquela pasta raiz.
function selectTab(rootId) {
  const roots = state.tree.filter((n) => n.type === 'folder');
  if (!roots.some((r) => r.id === rootId)) return;
  state.activeTab = rootId;
  $$('.sidebar-tab', $('#sidebar-tabs')).forEach((tab) => {
    const on = tab.dataset.id === rootId;
    tab.setAttribute('aria-selected', String(on));
    tab.tabIndex = on ? 0 : -1;
    tab.classList.toggle('is-active', on);
  });
  $$('.tree-panel', $('#sidebar-tree')).forEach((panel) => {
    panel.hidden = panel.dataset.id !== rootId;
  });
  const nav = $('#sidebar-tree');
  if (nav) nav.scrollTop = 0;
}

// Descobre a pasta raiz (head) à qual um nó pertence.
function rootIdOf(nodeId) {
  let cur = nodeId;
  let parent = state.flat.parents.get(cur);
  while (parent) {
    cur = parent;
    parent = state.flat.parents.get(cur);
  }
  return cur;
}

function renderTreeNode(node, rootId = null) {
  const li = document.createElement('li');
  li.className = `tree-node ${node.type}`;
  li.dataset.id = node.id;
  if (rootId) li.dataset.root = rootId;

  if (node.type === 'folder') {
    li.dataset.type = 'folder';
    const row = document.createElement('button');
    row.type = 'button';
    row.className = 'tree-row tree-folder';
    row.setAttribute('aria-expanded', 'false');
    row.innerHTML = `
      <span class="caret" aria-hidden="true">▸</span>
      <span class="tree-label">${escapeHtml(node.name)}</span>
      <span class="tree-count">${node.children.length}</span>
    `;
    row.addEventListener('click', () => toggleFolder(node.id));
    li.appendChild(row);

    const children = document.createElement('ul');
    children.className = 'tree-children';
    children.hidden = true;
    children.dataset.parent = node.id;
    for (const child of node.children) children.appendChild(renderTreeNode(child, rootId));
    li.appendChild(children);
  } else {
    li.dataset.type = 'request';
    const btn = document.createElement('a');
    btn.href = `#/request/${encodeURIComponent(node.id)}`;
    btn.className = 'tree-row tree-request';
    const req = node.request || {};
    btn.innerHTML = `
      ${methodBadge(req.method || 'GET')}
      <span class="tree-label">${escapeHtml(node.name)}</span>
    `;
    li.appendChild(btn);
  }
  return li;
}

function toggleFolder(id, force) {
  const li = $('.tree-node.folder[data-id="' + CSS.escape(id) + '"]');
  if (!li) return;
  const row = li.querySelector(':scope > .tree-row');
  const children = li.querySelector(':scope > .tree-children');
  const expanded = force !== undefined ? force : children.hidden;
  children.hidden = !expanded;
  row.setAttribute('aria-expanded', String(expanded));
  row.querySelector('.caret').textContent = expanded ? '▾' : '▸';
}

// Expande a pasta e todas as ancestrais (para mostrar a página atual na sidebar).
function expandToNode(id) {
  // Garante que a aba (pasta raiz) do nó esteja ativa antes de expandir.
  const rootId = rootIdOf(id);
  if (rootId && rootId !== state.activeTab) selectTab(rootId);
  let parent = state.flat.parents.get(id);
  while (parent) {
    toggleFolder(parent, true);
    parent = state.flat.parents.get(parent);
  }
}

function highlightCurrent(id) {
  $$('.tree-row.is-active').forEach((el) => el.classList.remove('is-active'));
  const el = $(`.tree-node[data-id="${CSS.escape(id)}"] > .tree-row`);
  if (el) {
    el.classList.add('is-active');
    el.scrollIntoView({ block: 'nearest' });
  }
}

// ---------------------------------------------------------------------------
// Breadcrumbs
// ---------------------------------------------------------------------------
function renderBreadcrumbs(items) {
  const nav = $('#breadcrumbs');
  nav.innerHTML = '';
  const ol = document.createElement('ol');
  ol.className = 'breadcrumbs-list';
  items.forEach((item, i) => {
    const li = document.createElement('li');
    if (i < items.length - 1) {
      const href =
        item.type === 'home'
          ? '#/'
          : item.type === 'doc'
            ? `#/doc/${encodeURIComponent(item.id)}`
            : `#/${item.type}/${encodeURIComponent(item.id)}`;
      li.innerHTML = `<a href="${href}">${escapeHtml(item.name)}</a>`;
    } else {
      li.innerHTML = `<span aria-current="page">${escapeHtml(item.name)}</span>`;
    }
    ol.appendChild(li);
  });
  nav.appendChild(ol);
}

function trailFor(nodeId, node) {
  const trail = [];
  let parent = state.flat.parents.get(nodeId);
  while (parent) {
    const f = state.flat.folders.get(parent);
    trail.unshift({ type: 'folder', id: f.id, name: f.name });
    parent = state.flat.parents.get(parent);
  }
  trail.push({ type: node.type, id: node.id, name: node.name });
  return trail;
}

// ---------------------------------------------------------------------------
// Página Inicial (descrição geral da coleção)
// ---------------------------------------------------------------------------

// Cache das seções da descrição geral (H1 da meta.description).
function getDocSections() {
  if (!state.docSections) {
    state.docSections = splitTopSections(state.meta?.description || '');
  }
  return state.docSections;
}

// Página oculta de uma seção # (ex.: #/doc/metodos-api).
// A seção "Links úteis" tem os links convertidos em botões.
function renderDocSection(section) {
  const main = $('#content');
  renderBreadcrumbs([
    { type: 'home', id: '', name: 'Início' },
    { type: 'doc', id: section.slug, name: section.title },
  ]);

  const isLinks = /links\s+[úu]teis/i.test(section.title);
  const links = isLinks ? extractLinks(section.body) : [];
  let contentHtml;
  if (isLinks && links.length) {
    contentHtml = `
      <div class="link-buttons-grid">
        ${links.map((l) => linkButtonHtml(l)).join('')}
      </div>`;
  } else {
    contentHtml = renderMarkdownWithButtons(linksToButtonsMarkdown(section.body));
  }

  // Para seções com sub-títulos (##/###), mostra cards de acesso às páginas ocultas.
  const subs = isLinks ? [] : listSubHeadings(section.body);
  const subCards = subs.length
    ? `
      <section class="doc-subsections">
        <h2>Nesta seção</h2>
        <div class="section-cards">
          ${subs
            .map(
              (s) => `
              <a class="section-card level-${s.level}" href="#/doc/${encodeURIComponent(section.slug)}/${encodeURIComponent(s.slug)}">
                <span class="section-card-icon" aria-hidden="true">${s.level === 2 ? '§' : '#'}</span>
                <span class="section-card-body">
                  <span class="section-card-title">${escapeHtml(s.title)}</span>
                  <span class="section-card-excerpt">${escapeHtml(excerpt(extractSubSection(section.body, s.slug)?.body || '', 120) || 'Ver conteúdo')}</span>
                </span>
                <span class="section-card-arrow" aria-hidden="true">→</span>
              </a>`
            )
            .join('')}
        </div>
      </section>`
    : '';

  main.innerHTML = `
    <article class="page doc-section-page">
      <header class="page-header">
        <div class="eyebrow">Seção</div>
        <h1>${escapeHtml(section.title)}</h1>
      </header>
      ${contentHtml}
      ${subCards}
    </article>
  `;
  highlightIn(main);
}

// Página oculta de uma sub-seção ##/### (ex.: #/doc/metodos-api/get-listar).
function renderDocSubSection(section, subSlug) {
  const sub = extractSubSection(section.body, subSlug);
  if (!sub) return false;
  const main = $('#content');
  renderBreadcrumbs([
    { type: 'home', id: '', name: 'Início' },
    { type: 'doc', id: section.slug, name: section.title },
    { type: 'docsub', id: `${section.slug}/${subSlug}`, name: sub.title },
  ]);
  main.innerHTML = `
    <article class="page doc-subsection-page">
      <header class="page-header">
        <div class="eyebrow">Seção · ${escapeHtml(section.title)}</div>
        <h1>${escapeHtml(sub.title)}</h1>
      </header>
      ${renderMarkdownWithButtons(linksToButtonsMarkdown(sub.body))}
      <p class="back-link"><a class="btn-ghost" href="#/doc/${encodeURIComponent(section.slug)}">← Voltar para ${escapeHtml(section.title)}</a></p>
    </article>
  `;
  highlightIn(main);
  return true;
}

function renderHome() {
  const main = $('#content');
  const meta = state.meta;
  const methodList = Object.entries(meta.stats.methods)
    .map(([m, c]) => `<span class="badge method-badge-lg ${methodClass(m)}">${escapeHtml(m)} <small>${c}</small></span>`)
    .join('');

  const { intro, sections } = getDocSections();
  const linksSection = sections.find((s) => /links\s+[úu]teis/i.test(s.title));
  const otherSections = sections.filter((s) => s !== linksSection);
  const linkButtons = linksSection ? extractLinks(linksSection.body) : [];

  const sectionCards = otherSections
    .map((s) => {
      const subCount = listSubHeadings(s.body).length;
      return `
        <a class="section-card section-card-lg" href="#/doc/${encodeURIComponent(s.slug)}">
          <span class="section-card-icon" aria-hidden="true">📄</span>
          <span class="section-card-body">
            <span class="section-card-title">${escapeHtml(s.title)}</span>
            <span class="section-card-excerpt">${escapeHtml(excerpt(s.body, 200) || 'Ver conteúdo')}</span>
            <span class="section-card-meta">${subCount ? `${subCount} subseção(ões)` : 'Ver conteúdo completo'}</span>
          </span>
          <span class="section-card-arrow" aria-hidden="true">→</span>
        </a>`;
    })
    .join('');

  main.innerHTML = `
    <article class="page home">
      <header class="page-header">
        <h1>${escapeHtml(meta.name)}</h1>
        <p class="subtitle">Documentação não oficial gerada a partir da coleção Postman.</p>
        <div class="home-stats">
          <div class="stat-card"><strong>${meta.stats.folders}</strong><span>pastas</span></div>
          <div class="stat-card"><strong>${meta.stats.requests}</strong><span>endpoints</span></div>
          <div class="stat-card"><strong>${Object.keys(meta.stats.methods).length}</strong><span>métodos</span></div>
        </div>
        <div class="method-chips">${methodList}</div>
        <div class="home-actions">
          <span class="btn-primary" aria-hidden="true">Escolha um item no menu lateral →</span>
          <a class="btn-ghost" href="./collection.json" download="${escapeAttr(meta.collectionFile)}">⬇ Baixar coleção Postman</a>
        </div>
      </header>

      ${intro ? renderMarkdownWithButtons(linksToButtonsMarkdown(intro)) : ''}

      ${linkButtons.length ? `
      <section class="home-links">
        <h2>🔗 Links úteis</h2>
        <div class="link-buttons-grid">
          ${linkButtons.map((l) => linkButtonHtml(l)).join('')}
        </div>
      </section>` : ''}

      ${sectionCards ? `
      <section class="home-sections">
        <h2>Saiba mais</h2>
        <div class="section-cards">${sectionCards}</div>
      </section>` : ''}
    </article>
  `;
  highlightIn(main);
  $('#breadcrumbs').innerHTML = '';
}

// ---------------------------------------------------------------------------
// Página de pasta
// ---------------------------------------------------------------------------
function countLeafRequests(node) {
  if (node.type === 'request') return 1;
  return node.children.reduce((acc, c) => acc + countLeafRequests(c), 0);
}

function renderFolder(folder) {
  const main = $('#content');
  const trail = trailFor(folder.id, folder);
  renderBreadcrumbs(trail);

  const listItems = folder.children
    .map((child) => {
      if (child.type === 'folder') {
        return `
          <li class="child-item folder">
            <a class="child-link" href="#/folder/${encodeURIComponent(child.id)}">
              <span class="child-icon" aria-hidden="true">🗀</span>
              <span class="child-name">${escapeHtml(child.name)}</span>
              <span class="child-meta">${countLeafRequests(child)} endpoint(s)</span>
            </a>
          </li>`;
      }
      const req = child.request || {};
      return `
        <li class="child-item request">
          <a class="child-link" href="#/request/${encodeURIComponent(child.id)}">
            ${methodBadge(req.method || 'GET')}
            <span class="child-name">${escapeHtml(child.name)}</span>
            <span class="child-path">${escapeHtml((req.url && req.url.path) || '')}</span>
          </a>
        </li>`;
    })
    .join('');

  main.innerHTML = `
    <article class="page folder-page">
      <header class="page-header">
        <div class="eyebrow">Pasta</div>
        <h1>${escapeHtml(folder.name)}</h1>
        <p class="subtitle">${countLeafRequests(folder)} endpoint(s) nesta seção.</p>
      </header>
      ${renderMarkdown(folder.description)}
      <section class="children-section">
        <h2>Conteúdo desta pasta</h2>
        <ul class="children-list">${listItems}</ul>
      </section>
    </article>
  `;
  highlightIn(main);
}

// ---------------------------------------------------------------------------
// Página de endpoint (requisição)
// ---------------------------------------------------------------------------
const IXCSOFT_BY_METHOD = { GET: 'listar', POST: 'inserir', PUT: 'editar', DELETE: 'excluir' };

function formatHeaders(headers) {
  if (!headers || headers.length === 0) return '';
  return headers
    .map((h) => {
      const disabled = h.disabled
        ? ' <span class="tag tag-disabled" title="Marcado como desabilitado no Postman — não é enviado na requisição">inativo no Postman</span>'
        : '';
      return `<tr${h.disabled ? ' class="row-disabled"' : ''}><th>${escapeHtml(h.key)}</th><td>${escapeHtml(h.value)}${disabled}</td></tr>`;
    })
    .join('');
}

/**
 * Cabeçalhos efetivamente enviados pela requisição (ignora os desabilitados
 * no Postman). Para GET sem ixcsoft ativo, sugere `ixcsoft: listar`.
 */
function effectiveHeaders(req) {
  const out = (req.headers || []).filter((h) => !h.disabled).map((h) => ({ key: h.key, value: h.value }));
  const hasIxcsoft = out.some((h) => String(h.key).toLowerCase() === 'ixcsoft');
  if (!hasIxcsoft) {
    const value = IXCSOFT_BY_METHOD[req.method] || 'listar';
    out.push({ key: 'ixcsoft', value, virtual: true });
  }
  return out;
}

// Acima deste número de linhas o body ganha o botão "Ver mais / Ver menos".
const BODY_COLLAPSE_LINES = 50;

/**
 * Monta um bloco de código. Bodies longos começam recolhidos (altura limitada)
 * e são expandidos/recolhidos pelo botão "Ver mais / Ver menos".
 */
function codeBlockHtml(code, { language = '', collapsible = false } = {}) {
  const lines = String(code).split(/\r?\n/).length;
  const isLong = collapsible && lines > BODY_COLLAPSE_LINES;
  const langAttr = language ? ` class="language-${escapeAttr(language)}"` : '';
  const blockClass = isLong ? 'code-block code-block-collapsible is-collapsed' : 'code-block';
  const toggle = isLong
    ? `<button type="button" class="collapse-toggle" data-collapse-toggle aria-expanded="false" data-more="Ver mais" data-less="Ver menos">Ver mais</button>`
    : '';
  return `
    <div class="${blockClass}">
      <button type="button" class="copy-btn" data-copy-target>Copiar</button>
      ${isLong ? '<div class="code-scroll">' : ''}
      <pre><code${langAttr}>${escapeHtml(code)}</code></pre>
      ${isLong ? '</div>' : ''}
      ${toggle}
    </div>`;
}

function renderBodySection(body) {
  if (!body) return '';
  if (body.mode === 'raw') {
    const raw = body.raw || '';
    const lang = body.jsonValid ? 'json' : body.language || 'text';
    const label = body.jsonValid
      ? 'JSON válido'
      : lang === 'json' || lang === 'text'
        ? 'Corpo (com comentários / campos anotados)'
        : `Corpo (${escapeHtml(lang)})`;
    return `
      <section class="card">
        <div class="card-head">
          <h2>Body</h2>
          <span class="tag">${escapeHtml(label)}</span>
        </div>
        ${codeBlockHtml(raw, { language: lang, collapsible: true })}
      </section>`;
  }
  if (body.mode === 'formdata') {
    const rows = (body.fields || [])
      .map(
        (f) => `
        <tr>
          <td><code>${escapeHtml(f.key)}</code></td>
          <td>${escapeHtml(f.type)}</td>
          <td>${escapeHtml(f.type === 'file' ? f.src : f.value)}</td>
          <td>${escapeHtml(f.description)}</td>
        </tr>`
      )
      .join('');
    return `
      <section class="card">
        <div class="card-head">
          <h2>Body</h2>
          <span class="tag">multipart/form-data</span>
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead><tr><th>Campo</th><th>Tipo</th><th>Valor</th><th>Descrição</th></tr></thead>
            <tbody>${rows}</tbody>
          </table>
        </div>
      </section>`;
  }
  return '';
}

function renderResponses(responses) {
  if (!responses || responses.length === 0) return '';
  const blocks = responses
    .map((resp) => {
      let body = resp.body || '';
      let pretty = body;
      try {
        pretty = JSON.stringify(JSON.parse(body), null, 2);
      } catch {
        /* mantém texto original */
      }
      const status = resp.code || resp.status;
      const statusHtml = status
        ? `<span class="resp-status">${escapeHtml(String(resp.code || ''))} ${escapeHtml(resp.status || '')}</span>`
        : '';
      return `
        <div class="response-block">
          <div class="response-head">
            <strong>${escapeHtml(resp.name)}</strong>
            ${statusHtml}
          </div>
          ${codeBlockHtml(pretty, { language: 'json', collapsible: true })}
        </div>`;
    })
    .join('');
  return `
    <section class="card">
      <div class="card-head"><h2>Respostas de exemplo</h2></div>
      ${blocks}
    </section>`;
}

function curlFor(req) {
  const lines = [`curl --location --request ${req.method} 'https://{seu_dominio}${req.url.path}'`];
  lines.push(`  --header 'Authorization: Basic <base64(ID:TOKEN)>'`);
  const effective = effectiveHeaders(req);
  for (const h of effective) {
    lines.push(`  --header '${h.key}: ${h.value}'`);
  }
  if (req.body && req.body.mode === 'raw' && req.body.raw) {
    const raw = req.body.raw.replace(/'/g, "'\\''");
    lines.push(`  --data-raw '${raw}'`);
  }
  return lines.join(" \\\n");
}

function renderRequest(node) {
  const main = $('#content');
  const trail = trailFor(node.id, node);
  renderBreadcrumbs(trail);
  const req = node.request;
  const hasBody = req.body && (req.body.mode !== 'raw' || req.body.raw);
  const headersHtml = formatHeaders(req.headers);
  const ixcsoftAction = IXCSOFT_BY_METHOD[req.method] || 'listar';
  const activeIxcsoft = (req.headers || []).find(
    (h) => !h.disabled && String(h.key).toLowerCase() === 'ixcsoft'
  );

  main.innerHTML = `
    <article class="page request-page">
      <header class="page-header">
        <div class="eyebrow">Endpoint</div>
        <h1>${escapeHtml(node.name)}</h1>
        <div class="endpoint-line">
          ${methodBadge(req.method)}
          <code class="endpoint-path">${escapeHtml(req.url.path)}</code>
        </div>
        <p class="full-url">URL completa: <code>${escapeHtml(req.url.raw)}</code></p>
      </header>

      ${renderMarkdown(node.description)}

      ${headersHtml || hasBody ? `
      <section class="card">
        <div class="card-head"><h2>Requisição</h2></div>
        <dl class="kv">
          <dt>Método</dt><dd>${methodBadge(req.method)}</dd>
          <dt>Rota</dt><dd><code>${escapeHtml(req.url.path)}</code></dd>
          <dt>Autorização</dt><dd><code>Basic</code> — <code>base64(ID:TOKEN)</code> (herdada da coleção)</dd>
          <dt>Ação ixcsoft</dt><dd><code>${escapeHtml(activeIxcsoft ? activeIxcsoft.value : ixcsoftAction)}</code></dd>
        </dl>
        ${headersHtml ? `
        <h3>Headers</h3>
        <div class="table-wrap">
          <table class="data-table">
            <thead><tr><th>Header</th><th>Valor</th></tr></thead>
            <tbody>${headersHtml}</tbody>
          </table>
        </div>` : ''}
      </section>` : ''}

      ${renderBodySection(req.body)}
      ${renderResponses(req.responses)}

      <section class="card">
        <div class="card-head">
          <h2>Exemplo cURL</h2>
          <button type="button" class="copy-btn" data-copy-target>Copiar</button>
        </div>
        ${codeBlockHtml(curlFor(req), { language: 'bash', collapsible: true })}
        <p class="hint">Cabeçalhos marcados como <em>inativos</em> no Postman não são enviados; o exemplo usa a ação <code>ixcsoft</code> de acordo com o método. Substitua <code>&lt;base64(ID:TOKEN)&gt;</code> pelo token do webservice e <code>{seu_dominio}</code> pelo domínio do seu IXC.</p>
      </section>
    </article>
  `;
  highlightIn(main);
}

// ---------------------------------------------------------------------------
// Busca global na sidebar
// ---------------------------------------------------------------------------
function runSearch(query) {
  const q = query.trim().toLowerCase();
  const results = $('#search-results');
  if (!q) {
    results.hidden = true;
    results.innerHTML = '';
    return;
  }
  const matches = [];
  // Pastas
  for (const folder of state.flat.folders.values()) {
    const hay = `${folder.name} ${folder.path.join(' ')}`.toLowerCase();
    if (hay.includes(q)) {
      matches.push({
        type: 'folder',
        id: folder.id,
        name: folder.name,
        sub: folder.path.slice(0, -1).join(' / '),
      });
    }
  }
  // Endpoints
  for (const r of state.flat.requests) {
    const req = r.request || {};
    const hay = `${r.name} ${r.path.join(' ')} ${req.method} ${req.url.path}`.toLowerCase();
    if (hay.includes(q)) {
      matches.push({
        type: 'request',
        id: r.id,
        name: r.name,
        sub: `${req.method} ${req.url.path}`,
        method: req.method,
      });
    }
  }
  results.hidden = false;
  if (matches.length === 0) {
    results.innerHTML = `<div class="search-empty">Nenhum resultado para “${escapeHtml(query)}”.</div>`;
    return;
  }
  const top = matches.slice(0, 60);
  results.innerHTML =
    top
      .map((m) => {
        if (m.type === 'folder') {
          return `<a class="search-item" href="#/folder/${encodeURIComponent(m.id)}">
            <span class="search-icon">🗀</span>
            <span class="search-text"><span class="search-name">${escapeHtml(m.name)}</span>
            <span class="search-sub">${escapeHtml(m.sub)}</span></span></a>`;
        }
        return `<a class="search-item" href="#/request/${encodeURIComponent(m.id)}">
          ${methodBadge(m.method)}
          <span class="search-text"><span class="search-name">${escapeHtml(m.name)}</span>
          <span class="search-sub">${escapeHtml(m.sub)}</span></span></a>`;
      })
      .join('') +
    (matches.length > top.length
      ? `<div class="search-more">+ ${matches.length - top.length} resultado(s) — refine a busca</div>`
      : '');
}

// ---------------------------------------------------------------------------
// Roteamento (hash)
// ---------------------------------------------------------------------------
function parseRoute() {
  const hash = location.hash || '#/';
  const parts = hash.replace(/^#\/?/, '').split('/');
  const type = parts[0];
  const id = parts[1] ? decodeURIComponent(parts[1]) : '';
  const sub = parts[2] ? decodeURIComponent(parts[2]) : '';
  return { type, id, sub };
}

async function handleRoute() {
  const { type, id, sub } = parseRoute();
  if (!id) {
    state.currentId = null;
    renderHome();
    highlightCurrent(null);
    document.title = state.meta.name;
    return;
  }
  // Páginas ocultas das seções da descrição geral (#/doc/<slug>[/<subslug>])
  if (type === 'doc') {
    const { sections } = getDocSections();
    const section = sections.find((s) => s.slug === id);
    if (section) {
      state.currentId = null;
      highlightCurrent(null);
      if (sub) {
        if (renderDocSubSection(section, sub)) {
          document.title = `${extractSubSection(section.body, sub)?.title || sub} · ${state.meta.name}`;
          return;
        }
      } else {
        renderDocSection(section);
        document.title = `${section.title} · ${state.meta.name}`;
        return;
      }
    }
  }
  if (type === 'folder' && state.flat.folders.has(id)) {
    state.currentId = id;
    selectTab(rootIdOf(id));
    renderFolder(state.flat.folders.get(id));
    expandToNode(id);
    highlightCurrent(id);
    document.title = `${state.flat.folders.get(id).name} · ${state.meta.name}`;
    return;
  }
  if (type === 'request') {
    const node = state.flat.requests.find((r) => r.id === id);
    if (node) {
      state.currentId = id;
      selectTab(rootIdOf(id));
      renderRequest(node);
      expandToNode(id);
      highlightCurrent(id);
      document.title = `${node.name} · ${state.meta.name}`;
      return;
    }
  }
  // Rota inválida
  const main = $('#content');
  main.innerHTML = `<article class="page"><h1>Página não encontrada</h1><p>O item solicitado não existe nesta documentação.</p><p><a class="btn-ghost" href="#/">Voltar ao início</a></p></article>`;
}

// ---------------------------------------------------------------------------
// Inicialização
// ---------------------------------------------------------------------------
async function init() {
  const [meta, tree] = await Promise.all([loadJson('./data/meta.json'), loadJson('./data/tree.json')]);
  state.meta = meta;
  state.tree = tree;
  indexTree(tree);
  renderSidebar();
  renderHome();

  $('#search-input').addEventListener('input', (e) => runSearch(e.target.value));
  $('#search-input').addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      e.target.value = '';
      runSearch('');
    }
  });
  // Fecha o dropdown de busca ao clicar fora ou ao escolher um resultado.
  document.addEventListener('click', (e) => {
    const box = e.target.closest('.search-box');
    const results = $('#search-results');
    if (!box) {
      results.hidden = true;
      return;
    }
    if (e.target.closest('.search-item')) {
      const input = $('#search-input');
      input.value = '';
      results.hidden = true;
      results.innerHTML = '';
    }
  });
  $('[data-action="collapse-sidebar"]').addEventListener('click', () => {
    // recolhe as pastas abertas da aba ativa
    const panel = $(`.tree-panel[data-id="${CSS.escape(state.activeTab)}"]`);
    if (!panel) return;
    for (const li of panel.querySelectorAll('.tree-node.folder')) toggleFolder(li.dataset.id, false);
  });

  // Delegação de clique: botões "Ver mais / Ver menos" e "Copiar"
  document.addEventListener('click', async (e) => {
    const toggle = e.target.closest('[data-collapse-toggle]');
    if (toggle) {
      const block = toggle.closest('.code-block-collapsible');
      if (!block) return;
      const collapsed = block.classList.toggle('is-collapsed');
      block.classList.toggle('is-expanded', !collapsed);
      toggle.setAttribute('aria-expanded', String(!collapsed));
      toggle.textContent = collapsed ? toggle.dataset.more : toggle.dataset.less;
      return;
    }
    const btn = e.target.closest('[data-copy-target]');
    if (!btn) return;
    const block = btn.closest('.code-block');
    const code = block ? block.querySelector('code') : null;
    if (!code) return;
    try {
      await navigator.clipboard.writeText(code.textContent);
      const original = btn.textContent;
      btn.textContent = 'Copiado!';
      btn.classList.add('copied');
      setTimeout(() => {
        btn.textContent = original;
        btn.classList.remove('copied');
      }, 1500);
    } catch {
      /* clipboard indisponível */
    }
  });

  // Fecha a sidebar (drawer) em mobile ao clicar fora
  $('#sidebar-overlay')?.addEventListener('click', () => {
    document.body.classList.remove('sidebar-open');
  });

  window.addEventListener('hashchange', handleRoute);
  handleRoute();
}

init().catch((err) => {
  console.error(err);
  $('#content').innerHTML = `<article class="page"><h1>Erro ao carregar documentação</h1><pre>${escapeHtml(String(err))}</pre></article>`;
});
