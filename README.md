# Documentação Não Oficial — API IXC Provedor

> **Aviso:** Este é um repositório **não oficial** mantido pela comunidade. Não possui vínculo, endosso ou afiliação com a IXC Soft. Para a documentação oficial, consulte sempre os canais oficiais do IXC Provedor.

Documentação técnica, exemplos de requisições e referências da API do **IXC Provedor (IXC Soft)** organizados de forma clara e acessível para facilitar integrações por desenvolvedores, provedores de internet (ISPs) e sistemas de terceiros.

---

## Sobre o Projeto

O objetivo deste projeto é centralizar informações práticas sobre os endpoints, parâmetros, autenticação e respostas da API do IXC Provedor, incluindo exemplos reais de uso que costumam gerar dúvidas no dia a dia de integração.

* **URL da documentação online:** https://asafebernardo.github.io/IxcProvedorApiDocs/ *(GitHub Pages)*
* **Status:** Em construção contínua pela comunidade

---

## Documentação web (site estático)

Este repositório inclui um **gerador de documentação web** que transforma a coleção `API - IXC Provedor.postman_collection.json` em um site estático com:

- **Menu lateral esquerdo** espelhando exatamente a hierarquia de pastas/endpoints do JSON;
- **Uma página por endpoint** (`#/request/<id>`) e uma **página por pasta** (`#/folder/<id>`) com breadcrumbs, descrição, filhos e contagem de endpoints;
- Para cada endpoint: método, rota, URL completa, headers, body (`raw` em JSON ou `formdata`), **respostas de exemplo** e exemplo **cURL** com botão copiar;
- Página inicial com a descrição geral da coleção (métodos, operadores, erros) e download da coleção original;
- **Busca** por nome/rota/método na sidebar e layout responsivo (menu vira drawer no mobile).

### Como gerar e visualizar

```bash
npm run build   # gera dist/ (dados + site)
npm run dev     # build + servidor local em http://localhost:4173
npm run serve   # só o servidor (requer build prévio)
```

O `dist/` gerado é estático e pode ser publicado em qualquer host (GitHub Pages, Netlify, S3, nginx...).

### Publicação no GitHub Pages (GitHub Actions)

O workflow `.github/workflows/pages.yml` faz o **build** (`npm ci` + `npm run build`) e publica o conteúdo de `dist/` no GitHub Pages a cada push na branch `main` (também pode ser disparado manualmente em *Actions → Deploy GitHub Pages → Run workflow*).

Configuração única no repositório (feita uma vez, pela interface do GitHub):

1. **Settings → Pages → Build and deployment → Source:** selecione **GitHub Actions**.
2. Faça um push na `main` (ou rode o workflow manualmente).

O site ficará disponível em `https://<usuario>.github.io/<repositorio>/`, ou seja, neste projeto em **https://asafebernardo.github.io/IxcProvedorApiDocs/**.

Observações:
- Todos os caminhos do site são **relativos** (`./data`, `./vendor`, `./collection.json`) e a navegação usa **hash** (`#/request/...`, `#/folder/...`), então o site funciona em subpasta (`/IxcProvedorApiDocs/`) sem configuração extra.
- O build gera um arquivo `.nojekyll` no `dist/` para o Pages servir os arquivos diretamente, sem processamento do Jekyll.
- O workflow usa `actions/checkout@v7`, `actions/setup-node@v7` (Node 24), `actions/configure-pages@v6`, `actions/upload-pages-artifact@v5` e `actions/deploy-pages@v5`, com as permissões `contents: read`, `pages: write` e `id-token: write`.

### Estrutura do projeto

| Caminho | Descrição |
| --- | --- |
| `API - IXC Provedor.postman_collection.json` | Coleção Postman de origem (fonte da verdade) |
| `scripts/generate.mjs` | Transforma a coleção em `dist/data/*.json` (árvore + uma página de dados por endpoint) |
| `scripts/build.mjs` | Executa a geração e copia o shell estático de `docs/` para `dist/` |
| `scripts/serve.mjs` | Servidor HTTP estático simples para `dist/` |
| `docs/index.html`, `docs/app.js`, `docs/styles.css` | Shell da SPA: roteamento por hash, sidebar, busca e renderização |
| `docs/vendor/` | Bibliotecas offline: marked (Markdown), DOMPurify (sanitização) e highlight.js |
| `.github/workflows/pages.yml` | Workflow de build + deploy no GitHub Pages |

O slug de cada página é derivado do nome do item (normalizado, sem acentos, único). Para alterar a estrutura do menu ou das páginas, basta editar a coleção e rodar `npm run build` novamente.

---

## Índice

- [Documentação web (site estático)](#documentação-web-site-estático)
- [Autenticação](#autenticação)
- [Formato das Requisições](#formato-das-requisições)
- [Principais Módulos / Endpoints](#principais-módulos--endpoints)
- [Exemplo Rápido (cURL)](#exemplo-rápido-curl)
- [Como Contribuir](#como-contribuir)
- [Aviso Legal](#aviso-legal)

---

## Autenticação

A API do IXC Provedor utiliza autenticação via **Basic Auth** utilizando o token gerado no painel do sistema (no formato `ID:TOKEN` codificado em Base64) e o cabeçalho `ixcsoft` para definir a ação (`listar`, `inserir`, `editar`, `excluir`).

```http
Authorization: Basic <base64(id:token)>
Content-Type: application/json
ixcsoft: listar
