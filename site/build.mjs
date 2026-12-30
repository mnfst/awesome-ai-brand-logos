#!/usr/bin/env node
// Builds the website into site/dist from index.json and logos/.
//
//   node site/build.mjs                 builds site/dist
//   SITE_URL=https://example.com node site/build.mjs   also writes canonical links and sitemap.xml
//
// Every page is plain HTML. The grid, the brand pages and the related lists are written here;
// site/src/app.js adds the search, the filters, the panel and the downloads.
import { cp, mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { CATEGORIES, CDN, REPO, categoryOf, esc, issueUrl, panelHTML, short } from './src/shared.mjs';

const root = new URL('../', import.meta.url);
const src = new URL('src/', import.meta.url);
// The site is built in a folder beside dist and swapped in at the end, so a running server never serves a half-built site.
const live = new URL('dist/', import.meta.url);
const dist = new URL('.dist-next/', import.meta.url);
const SITE_URL = (process.env.SITE_URL ?? '').replace(/\/$/, '');
const BASE = '/logos';
const NAME = 'Awesome AI Brand Logos';

const read = async (url) => JSON.parse(await readFile(url, 'utf8'));
const index = await read(new URL('index.json', root));

// What the panel needs beyond index.json: the licence an owner puts on its own files, when it has one.
const brands = [];
for (const entry of index) {
  const meta = await read(new URL(`logos/${entry.slug}/meta.json`, root));
  const licence = Object.values(meta.files).map((o) => o.licence).find(Boolean) ?? null;
  brands.push({ ...entry, licence });
}
const byName = (a, b) => short(a.name).localeCompare(short(b.name), 'en', { sensitivity: 'base' });
brands.sort(byName);
const bySlug = new Map(brands.map((b) => [b.slug, b]));
const reserved = new Set([...CATEGORIES.map((c) => c.path), 'api', 'about', 'assets', 'logos', '404']);
for (const b of brands) if (reserved.has(b.slug)) throw new Error(`The brand "${b.slug}" has the name of a page of the site`);

await rm(dist, { recursive: true, force: true });
await mkdir(new URL('assets/', dist), { recursive: true });

// Pixel clouds and sparkles, drawn as squares.
function cloud(rows, unit = 8) {
  const width = Math.max(...rows.map(([x, w]) => x + w)) * unit;
  const rects = rows.map(([x, w], y) => `<rect x="${x * unit}" y="${y * unit}" width="${w * unit}" height="${unit}"/>`).join('');
  return `<svg viewBox="0 0 ${width} ${rows.length * unit}" aria-hidden="true">${rects}</svg>`;
}
const CLOUDS = [
  cloud([[8, 6], [5, 12], [3, 17], [1, 22], [0, 26], [0, 28]]),
  cloud([[10, 5], [7, 10], [4, 16], [2, 21], [0, 24], [0, 26]]),
  cloud([[6, 8], [3, 14], [1, 18], [0, 22]]),
];
const SPARK = '<svg viewBox="0 0 9 9" aria-hidden="true"><path d="M4 0h1v3h1v1h3v1H6v1H5v3H4V6H3V5H0V4h3V3h1z"/></svg>';
const sky = () => `<div class="sky" aria-hidden="true">
  ${CLOUDS.map((svg, n) => `<span class="cloud cloud-${n + 1}">${svg}</span>`).join('')}
  <span class="cloud cloud-4">${CLOUDS[0]}</span>
  <span class="terrace terrace-l"><svg viewBox="0 0 64 44" aria-hidden="true" preserveAspectRatio="none"><path class="t-back" d="M0 0h10v3h8v3h7v4h8v3h7v4h6v3h7v4h6v3h5v17H0z"/><path class="t-front" d="M0 13h6v4h8v3h7v4h7v3h8v4h6v3h7v10H0z"/></svg></span><span class="terrace terrace-r"><svg viewBox="0 0 64 44" aria-hidden="true" preserveAspectRatio="none"><path class="t-back" d="M0 0h10v3h8v3h7v4h8v3h7v4h6v3h7v4h6v3h5v17H0z"/><path class="t-front" d="M0 13h6v4h8v3h7v4h7v3h8v4h6v3h7v10H0z"/></svg></span><span class="dots"></span>
  ${Array.from({ length: 14 }, (_, n) => `<span class="spark spark-${n + 1}">${SPARK}</span>`).join('')}
</div>`;

const ICON = {
  sun: '<svg viewBox="0 0 11 11" aria-hidden="true"><path d="M5 0h1v2H5zM5 9h1v2H5zM0 5h2v1H0zM9 5h2v1H9zM1 1h1v1H1zM9 1h1v1H9zM1 9h1v1H1zM9 9h1v1H9zM4 3h3v1h1v3H7v1H4V7H3V4h1z"/></svg>',
  moon: '<svg viewBox="0 0 11 11" aria-hidden="true"><path d="M4 1h3v1H5v1H4v4h1v1h3V7h1v2H8v1H4V9H3V8H2V3h1V2h1z"/></svg>',
  lock: '<svg viewBox="0 0 9 11" aria-hidden="true"><path d="M3 0h3v1h1v3h2v7H0V4h2V1h1zm0 1v3h3V1zm1 5v3h1V6z" fill-rule="evenodd"/></svg>',
  search: '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M3 0h4v1h2v2h1v4H9v1h1v1h1v1h1v2h-2v-1H9v-1H8V9H7v1H3V9H1V7H0V3h1V1h2zm0 2v1H2v4h1v1h4V7h1V3H7V2z" fill-rule="evenodd"/></svg>',
};

function page({ path, title, description, body, bodyClass = '', data = {}, noindex = false }) {
  const canonical = SITE_URL ? `<link rel="canonical" href="${SITE_URL}${path}">` : '';
  const og = SITE_URL ? `<meta property="og:url" content="${SITE_URL}${path}"><meta property="og:image" content="${SITE_URL}/assets/share.png"><meta name="twitter:card" content="summary_large_image">` : '';
  const attrs = Object.entries(data).map(([k, v]) => ` data-${k}="${esc(v)}"`).join('');
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
${noindex ? '<meta name="robots" content="noindex">' : ''}
${canonical}
<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(description)}"><meta property="og:type" content="website">
${og}
<link rel="icon" href="/assets/heart.png">
<script>(function(){try{var t=localStorage.getItem('theme')||(matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light');document.documentElement.dataset.theme=t}catch(e){document.documentElement.dataset.theme='light'}})()</script>
<link rel="preload" href="/assets/jersey.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/assets/styles.css">
</head>
<body class="${bodyClass}"${attrs}>
<a class="skip" href="#main">Skip to the logos</a>
<header class="top">
  <a class="top-home" href="/">${bodyClass.includes('home') ? '' : `<img src="/assets/heart.png" alt="" width="22" height="19"> ${NAME}`}</a>
  <nav class="top-nav" aria-label="Site">
    <a href="/api/">API</a>
    <a href="/about/">About</a>
    <a href="https://github.com/${REPO}" rel="noopener">GitHub</a>
    <a class="by" href="https://manifest.build" rel="noopener">By Manifest</a>
    <button class="mode" type="button" aria-label="Switch between day and night"><span class="mode-sun">${ICON.sun}</span><span class="mode-moon">${ICON.moon}</span></button>
  </nav>
</header>
${body}
<footer class="foot">
  ${sky()}
  <div class="foot-in">
    <p><strong>${brands.length} brands</strong> ready to use. Free and open source.</p>
    <p>Every logo belongs to its owner and is shown here to identify the brand. <a href="/about/">Read more</a></p>
    <p class="foot-links"><a href="/">All logos</a> ${CATEGORIES.map((c) => `<a href="/${c.path}/">${c.title}</a>`).join(' ')} <a href="/api/">API</a> <a href="https://github.com/${REPO}" rel="noopener">GitHub</a> <a href="https://manifest.build" rel="noopener">By Manifest</a> <a class="foot-heart" href="#play" hidden aria-label="Play the hidden game"><img src="/assets/heart.png" alt="" width="18" height="16"></a></p>
  </div>
</footer>
<div class="hud" aria-live="polite"><span class="hud-title"></span><span class="hud-score">SCORE <b>0000</b></span></div>
<dialog class="panel" id="panel" aria-labelledby="panel-title"><button class="panel-close" type="button" aria-label="Close"><svg viewBox="0 0 9 9" aria-hidden="true"><path d="M0 0h2v2h-2zM7 0h2v2h-2zM1 1h2v2h-2zM6 1h2v2h-2zM2 2h2v2h-2zM5 2h2v2h-2zM3 3h2v2h-2zM4 3h2v2h-2zM4 4h2v2h-2zM3 4h2v2h-2zM5 5h2v2h-2zM2 5h2v2h-2zM6 6h2v2h-2zM1 6h2v2h-2zM7 7h2v2h-2zM0 7h2v2h-2z"/></svg></button><div class="panel-body"></div></dialog>
<div class="toast" role="status"></div>
<script type="module" src="/assets/app.js"></script>
</body>
</html>
`;
}

const write = async (path, html) => {
  const file = new URL(`.${path}${path.endsWith('/') ? 'index.html' : ''}`, dist);
  await mkdir(new URL('./', file), { recursive: true });
  await writeFile(file, html);
};

// The grid: every brand that has a logo, then one tile to suggest a brand that is missing.
const tile = (b) => `<a class="tile" href="/${b.slug}/" data-s="${b.slug}"><span class="tile-face"><img loading="lazy" decoding="async" alt="${esc(short(b.name))} logo" src="${BASE}/${b.slug}/${b.default.light}"></span><span class="tile-name">${esc(short(b.name))}</span></a>`;
const ASK = issueUrl('Logo wanted: ', 'Website of the brand:\n\nWhere the official logo is:\n');
const suggest = `<a class="tile tile-add" id="suggest" href="${esc(ASK)}" rel="noopener"><span class="tile-face"><svg viewBox="0 0 7 7" aria-hidden="true"><path d="M3 0h1v3h3v1H4v3H3V4H0V3h3z"/></svg></span><span class="tile-name">Suggest a logo</span></a>`;

const FLOAT = ['huggingface', 'lovable', 'githubcopilot', 'mistral', 'ollama', 'anthropic'].filter((s) => bySlug.has(s)).slice(0, 4);
const hero = (h1, lead) => `<section class="hero">
  ${sky()}
  ${FLOAT.map((s, n) => `<span class="float float-${n + 1}" aria-hidden="true"><img alt="" src="${BASE}/${s}/${bySlug.get(s).default.light}"></span>`).join('')}
  <div class="glasses" id="glasses">
    <img class="glasses-img" src="/assets/glasses.png" alt="" width="620" height="350">
    <button class="heart heart-l" type="button" aria-label="Heart" data-heart="0"><img src="/assets/heart.png" alt=""></button>
    <button class="heart heart-r" type="button" aria-label="Heart" data-heart="1"><img src="/assets/heart.png" alt=""></button>
  </div>
  <h1 class="title"><img src="/assets/title.png" alt="${esc(h1)}" width="1800" height="185"></h1>
  <p class="lead">${lead}</p>
  <form class="search" role="search" action="/" method="get">
    <label class="sr" for="q">Search a logo</label>
    <span class="search-icon">${ICON.search}</span>
    <input id="q" name="q" type="search" placeholder="Search ${brands.length} logos" autocomplete="off" spellcheck="false" autofocus>
    <kbd>/</kbd>
  </form>
  <div class="track" aria-hidden="true"><span class="slot" id="slot"><i></i></span></div>
</section>`;

function listPage(category) {
  const cat = category ? categoryOf(category) : null;
  const count = (id) => brands.filter((b) => b.categories.includes(id)).length;
  const tabs = `<nav class="tabs" aria-label="Categories">
    <a class="tab${cat ? '' : ' is-on'}" href="/" data-cat="">All <span>${brands.length}</span></a>
    ${CATEGORIES.map((c) => `<a class="tab${cat?.id === c.id ? ' is-on' : ''}" href="/${c.path}/" data-cat="${c.id}">${c.title} <span>${count(c.id)}</span></a>`).join('')}
  </nav>`;
  const shown = cat ? brands.filter((b) => b.categories.includes(cat.id)) : brands;
  const h1 = cat ? `${cat.title}: AI brand logos` : NAME;
  const lead = cat
    ? `The logos of ${shown.length} AI ${cat.title.toLowerCase()}, as SVG and PNG, for light and dark pages.`
    : `The logos of ${brands.length} AI labs, models, providers, gateways, agents and apps. SVG and PNG, for light and dark pages. Free to download.`;
  const body = `${hero(h1, lead)}
<main id="main" class="floor">
  <div class="tools">
    ${tabs}
    <div class="filters">
      <label class="check"><input type="checkbox" data-shape="mark"> <span>Symbol</span></label>
      <label class="check"><input type="checkbox" data-shape="wordmark"> <span>Name</span></label>
      <label class="check"><input type="checkbox" data-shape="lockup"> <span>Full logo</span></label>
      <label class="check"><input type="checkbox" data-dark> <span>Has a dark version</span></label>
    </div>
    <div class="actions">
      <span class="result" id="result" aria-live="polite">${shown.length} logos</span>
      <button class="btn" type="button" id="zip-filter">Download these (.zip)</button>
      <a class="btn btn-ghost" href="https://github.com/${REPO}/archive/refs/heads/main.zip" data-score>Download everything</a>
    </div>
  </div>
  <div class="related" id="related" hidden></div>
  <div class="grid" id="grid">
    ${brands.map((b) => (cat && !b.categories.includes(cat.id) ? tile(b).replace('class="tile"', 'class="tile" hidden') : tile(b))).join('\n    ')}
    ${suggest}
  </div>
  <div class="empty" id="empty" hidden>
    <p class="empty-title">No logo here yet</p>
    <p>Nothing matches <strong id="empty-q"></strong>. <a id="empty-ask" href="${issueUrl('Logo wanted: ')}" rel="noopener">Ask for this logo</a> and it joins the queue.</p>
  </div>
</main>
<dialog class="sheet" id="zip-options" aria-labelledby="zip-title">
  <form method="dialog">
    <h2 id="zip-title">Download a pack</h2>
    <p id="zip-what"></p>
    <fieldset><legend>Format</legend>
      <label class="check"><input type="checkbox" name="svg" checked> <span>SVG</span></label>
      <label class="check"><input type="checkbox" name="png"> <span>PNG</span></label>
    </fieldset>
    <fieldset><legend>Page</legend>
      <label class="check"><input type="checkbox" name="light" checked> <span>Light</span></label>
      <label class="check"><input type="checkbox" name="dark" checked> <span>Dark</span></label>
    </fieldset>
    <fieldset><legend>Shape</legend>
      <label class="check"><input type="radio" name="shape" value="all" checked> <span>Every shape</span></label>
      <label class="check"><input type="radio" name="shape" value="mark"> <span>Symbol only</span></label>
    </fieldset>
    <p class="sheet-actions"><button class="btn btn-ghost" value="cancel">Cancel</button> <button class="btn btn-main" value="go" id="zip-go">Download</button></p>
  </form>
</dialog>`;
  return page({
    path: cat ? `/${cat.path}/` : '/',
    title: cat ? `${cat.title}: ${shown.length} AI brand logos in SVG and PNG | ${NAME}` : `${NAME}: ${brands.length} AI logos in SVG and PNG, light and dark`,
    description: lead,
    body,
    bodyClass: 'home',
    data: { page: 'list', cat: cat?.id ?? '' },
  });
}

await write('/', listPage(null));
for (const c of CATEGORIES) await write(`/${c.path}/`, listPage(c.id));

// One page per brand: the panel, as a page of its own.
for (const b of brands) {
  const name = short(b.name);
  const shapes = [b.light.mark && 'symbol', b.light.wordmark && 'name', b.light.lockup && 'full logo'].filter(Boolean);
  const description = `Download the ${name} logo as SVG or PNG, for light and dark pages: ${shapes.join(', ')}. Free, with a CDN link.`;
  await write(`/${b.slug}/`, page({
    path: `/${b.slug}/`,
    title: `${name} logo: SVG and PNG, light and dark | ${NAME}`,
    description,
    bodyClass: 'brand',
    data: { page: 'brand', slug: b.slug },
    body: `<main id="main" class="brand-main">${sky()}<p class="back"><a class="btn btn-ghost" href="/">← All ${brands.length} logos</a></p><article class="panel panel-page"><div class="panel-body">${panelHTML(b, brands, BASE)}</div></article></main>`,
  }));
}

const doc = (path, title, description, html) => write(path, page({ path, title: `${title} | ${NAME}`, description, bodyClass: 'doc', data: { page: 'doc' }, body: `<main id="main" class="brand-main">${sky()}<article class="panel panel-page prose">${html}</article></main>` }));

await doc('/api/', 'Use the logos from code', 'How to load any AI brand logo from the CDN, and how to read the catalogue index.json.', `
<h1>Use the logos from code</h1>
<p>Every file is served by jsDelivr, straight from the GitHub repository. There is no key and no limit of ours.</p>
<h2>The address of a file</h2>
<div class="code"><pre>https://cdn.jsdelivr.net/gh/${REPO}@1/logos/&lt;brand&gt;/&lt;shape&gt;-&lt;page&gt;.svg</pre></div>
<ul>
  <li><code>brand</code> is the slug of the brand, such as <code>openai</code> or <code>mistral</code>.</li>
  <li><code>shape</code> is <code>mark</code> (the symbol), <code>wordmark</code> (the name) or <code>lockup</code> (the full logo).</li>
  <li><code>page</code> is <code>light</code> or <code>dark</code>: the page the file is drawn for.</li>
  <li>Replace <code>.svg</code> with <code>.png</code> for a PNG.</li>
</ul>
<h2>A logo that follows the reader's theme</h2>
<div class="code"><pre>${esc(`<picture>\n  <source srcset="https://cdn.jsdelivr.net/gh/${REPO}@1/logos/openai/mark-dark.svg" media="(prefers-color-scheme: dark)">\n  <img src="https://cdn.jsdelivr.net/gh/${REPO}@1/logos/openai/mark-light.svg" alt="OpenAI" height="32">\n</picture>`)}</pre></div>
<h2>The catalogue</h2>
<p><a href="https://cdn.jsdelivr.net/gh/${REPO}@1/index.json"><code>index.json</code></a> lists every brand. Not every brand has every shape, so read it before you build an address.</p>
<div class="code"><pre>${esc(JSON.stringify({ slug: 'sora', name: 'Sora (OpenAI)', categories: ['model'], maker: 'openai', website: 'https://openai.com/sora', aliases: [], version: 1, former: [], default: { light: 'mark-light.svg', dark: 'mark-dark.svg' }, light: { mark: 'mark-light.svg' }, dark: { mark: 'mark-dark.svg' }, files: ['mark-dark.svg', 'mark-light.svg'] }, null, 2))}</pre></div>
<ul>
  <li><code>default</code> is the file to show when one logo is enough.</li>
  <li><code>light</code> and <code>dark</code> give, for each shape the brand has, the file for that page.</li>
  <li><code>maker</code> is the brand that makes this one, when that brand is in the catalogue.</li>
  <li><code>former</code> lists the older logos of the brand, kept in <code>logos/&lt;brand&gt;/v&lt;N&gt;/</code>.</li>
</ul>
<p>A copy of the catalogue as this site uses it is at <a href="/assets/brands.json"><code>/assets/brands.json</code></a>.</p>`);

await doc('/about/', 'About', 'What Awesome AI Brand Logos is, who makes it and who owns the logos.', `
<h1>About</h1>
<p>${NAME} is a free, open source collection of the logos of AI brands: labs, models, providers, gateways, agents and apps. It holds ${brands.length} brands today.</p>
<p>The files live in the GitHub repository <a href="https://github.com/${REPO}" rel="noopener">${REPO}</a>. The collection is kept up to date, and it stays free.</p>
<h2>Who makes it</h2>
<p>The team of <a href="https://manifest.build" rel="noopener">Manifest</a>, an open source LLM gateway, makes and maintains it.</p>
<h2>Who owns the logos</h2>
<p>Every logo is a trademark of its owner. The files are shown here so that people can identify the brand, for instance in a model picker, a comparison or an article. This site claims no right over them and is not affiliated with any of the brands.</p>
<p>Some owners publish their files under a licence of their own. When they do, the brand page says so.</p>
<h2>A logo is wrong, or you own one</h2>
<p>Each brand page has a link "Report a wrong logo". If you own a brand and want a file changed or removed, <a href="${issueUrl('Change or remove a logo: ')}" rel="noopener">open an issue</a> and we act on it.</p>
<h2>A logo is missing</h2>
<p>A brand is missing? <a href="${esc(ASK)}" rel="noopener">Suggest a logo</a> and it joins the queue.</p>`);

await write('/404.html', page({
  path: '/404.html', title: `Game over | ${NAME}`, description: 'This page does not exist.', bodyClass: 'doc over', data: { page: 'doc' }, noindex: true,
  body: `<main id="main" class="brand-main">${sky()}<div class="gameover"><p class="go-big">GAME OVER</p><p>This page does not exist.</p><p class="go-continue">Continue?</p><p><a class="btn btn-main" href="/">Yes, back to the logos</a></p></div></main>`,
}));

// The data the page script reads.
const slim = brands.map((b) => ({ slug: b.slug, name: b.name, categories: b.categories, maker: b.maker, website: b.website, aliases: b.aliases, default: b.default, light: b.light, dark: b.dark, files: b.files, former: b.former, origin: b.origin, licence: b.licence }));
await writeFile(new URL('assets/brands.json', dist), JSON.stringify({ base: BASE, brands: slim }));

// For agents: llms.txt lists every brand with the address of its logo, skills.md says how to use them.
const home = SITE_URL || 'https://github.com/' + REPO;
const rule = [
  `Address of a file: ${CDN}/<brand>/<shape>-<page>.svg`,
  '- `brand`: the slug of the brand, as listed below.',
  '- `shape`: `mark` (the symbol), `wordmark` (the name) or `lockup` (the full logo). A brand has only the shapes its owner draws.',
  '- `page`: `light` or `dark`, the page the file is drawn for. Without a `dark` file, use the `light` one on both.',
  '- Replace `.svg` with `.png` for a PNG: transparent, 256 px high.',
  `- Catalogue of every brand and its files: https://cdn.jsdelivr.net/gh/${REPO}@1/index.json`,
];
const listed = CATEGORIES.map((c) => {
  const rows = brands.filter((b) => b.categories[0] === c.id).map((b) => `- [${b.name}](${CDN}/${b.slug}/${b.default.light}): \`${b.slug}\`, ${Object.keys(b.light).join(', ')}${b.website ? `, ${b.website}` : ''}`);
  return rows.length ? `## ${c.title}\n\n${rows.join('\n')}` : '';
}).filter(Boolean);
await writeFile(new URL('llms.txt', dist), [
  `# ${NAME}`,
  `> The logos of ${brands.length} AI brands (labs, models, providers, gateways, agents and apps) as SVG and PNG, for light and dark pages. Free, kept up to date.`,
  rule.join('\n'),
  ...listed,
].join('\n\n') + '\n');
await writeFile(new URL('skills.md', dist), [
  '---\nname: ai-brand-logos\ndescription: "Logos of AI brands (labs, models, providers, gateways, agents, apps) as SVG and PNG, by URL. Use when a page, a model picker, a comparison or a document needs the logo of an AI brand."\n---',
  `# ${NAME}`,
  `> The logos of ${brands.length} AI brands, each for a light and for a dark page. Free, kept up to date.`,
  '## Workflow',
  [
    `1. Find the brand in ${home}/llms.txt, or in the catalogue \`index.json\`: match the name, the slug or an alias.`,
    '2. Read which shapes the brand has. Take `default` when one logo is enough.',
    '3. Build the address and use it as it is. Never redraw, recolour or crop a logo.',
    '4. On a page that follows the reader\'s theme, give both files with `<picture>`.',
  ].join('\n'),
  '## Addresses',
  rule.join('\n'),
  '## A logo that follows the theme',
  '```html\n<picture>\n  <source srcset="' + CDN + '/openai/mark-dark.svg" media="(prefers-color-scheme: dark)">\n  <img src="' + CDN + '/openai/mark-light.svg" alt="OpenAI" height="32">\n</picture>\n```',
  '## Rules',
  '- Every logo is the trademark of its owner: use it to name the brand, not to suggest a partnership.\n- A brand is missing or a logo is wrong: ' + `https://github.com/${REPO}/issues`,
].join('\n\n') + '\n');

for (const file of ['styles.css', 'app.js', 'game.js', 'shared.mjs']) await cp(new URL(file, src), new URL(`assets/${file}`, dist));
for (const file of await readdir(new URL('art/', src))) await cp(new URL(`art/${file}`, src), new URL(`assets/${file}`, dist));
await cp(new URL('.github/banner-dark.png', root), new URL('assets/share.png', dist));
await cp(new URL('node_modules/fflate/esm/browser.js', root), new URL('assets/fflate.js', dist));
await cp(new URL('node_modules/@fontsource/jersey-15/files/jersey-15-latin-400-normal.woff2', root), new URL('assets/jersey.woff2', dist));
await cp(new URL('node_modules/@fontsource-variable/dm-sans/files/dm-sans-latin-wght-normal.woff2', root), new URL('assets/dmsans.woff2', dist));
await cp(new URL('logos/', root), new URL('logos/', dist), { recursive: true, filter: (path) => !path.endsWith('meta.json') });

if (SITE_URL) {
  const paths = ['/', ...CATEGORIES.map((c) => `/${c.path}/`), ...brands.map((b) => `/${b.slug}/`), '/api/', '/about/'];
  await writeFile(new URL('sitemap.xml', dist), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${paths.map((p) => `<url><loc>${SITE_URL}${p}</loc></url>`).join('\n')}\n</urlset>\n`);
  await writeFile(new URL('robots.txt', dist), `User-agent: *\nAllow: /\nSitemap: ${SITE_URL}/sitemap.xml\n`);
}
const old = new URL('.dist-old/', import.meta.url);
await rm(old, { recursive: true, force: true });
await rename(live, old).catch(() => {});
await rename(dist, live);
await rm(old, { recursive: true, force: true });
console.log(`site/dist: ${brands.length} brand pages${SITE_URL ? `, sitemap for ${SITE_URL}` : ''}`);
