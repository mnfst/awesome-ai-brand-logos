// Code that both the build (Node) and the page (browser) run: names, addresses and the brand panel.

export const REPO = 'mnfst/awesome-ai-brand-logos';
export const CDN = `https://cdn.jsdelivr.net/gh/${REPO}@1/logos`;
export const CATEGORIES = [
  ['lab', 'labs', 'Labs', 'lab'],
  ['provider', 'providers', 'Providers', 'provider'],
  ['gateway', 'gateways', 'Gateways', 'gateway'],
  ['model', 'models', 'Models', 'model'],
  ['agent', 'agents', 'Agents', 'agent'],
  ['app', 'apps', 'Apps and tools', 'app or tool'],
].map(([id, path, title, one]) => ({ id, path, title, one }));
export const categoryOf = (id) => CATEGORIES.find((c) => c.id === id);
export const SHAPES = [
  ['mark', 'Symbol'],
  ['wordmark', 'Name'],
  ['lockup', 'Full logo'],
];

export const esc = (text) => String(text ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
// "OpenAI (ChatGPT)" shows as "OpenAI" on a tile.
export const short = (name) => name.replace(/\s*\(.*?\)\s*/g, ' ').trim() || name;
export const issueUrl = (title, body = '') => `https://github.com/${REPO}/issues/new?title=${encodeURIComponent(title)}&body=${encodeURIComponent(body)}`;

const ORIGIN = {
  official: "the brand's own files",
  'lobe-icons': 'Lobe Icons',
  'simple-icons': 'Simple Icons',
  library: 'a logo library',
  manifest: 'Manifest',
};

// A small tile that links to a brand, used in the related lists.
export function miniTile(brand, base) {
  return `<a class="mini" href="/${brand.slug}/" data-open="${brand.slug}"><span class="mini-face"><img loading="lazy" alt="" src="${base}/${brand.slug}/${brand.default.light}"></span><span class="mini-name">${esc(short(brand.name))}</span></a>`;
}

function fileCard(brand, file, page, base, same) {
  const url = `${base}/${brand.slug}/${file}`;
  const png = file.replace(/\.svg$/, '.png');
  return `<figure class="file file-${page}">
    <div class="file-view"><img loading="lazy" alt="${esc(short(brand.name))} logo for a ${page} page" src="${url}"></div>
    <figcaption>
      <span class="file-page">${page === 'light' ? 'Light page' : 'Dark page'}${same ? ' <em>same file</em>' : ''}</span>
      <span class="file-actions">
        <a class="btn btn-s" href="${url}" download="${brand.slug}-${file}" data-score>SVG</a>
        <a class="btn btn-s" href="${base}/${brand.slug}/${png}" download="${brand.slug}-${png}" data-score>PNG</a>
        <button class="btn btn-s btn-ghost" type="button" data-copy-svg="${url}">Copy SVG</button>
        <button class="btn btn-s btn-ghost" type="button" data-copy="${CDN}/${brand.slug}/${file}">Copy link</button>
      </span>
    </figcaption>
  </figure>`;
}

// The inside of the brand panel. `all` is the list of every brand, `base` the address of the logos folder.
export function panelHTML(brand, all, base) {
  const name = short(brand.name);
  const bySlug = new Map(all.map((b) => [b.slug, b]));
  const maker = brand.maker ? bySlug.get(brand.maker) : null;
  const made = all.filter((b) => b.maker === brand.slug);
  const main = categoryOf(brand.categories[0]);
  const peers = all.filter((b) => b.slug !== brand.slug && b.categories.includes(main.id));
  const first = brand.light.mark ?? brand.light.lockup ?? brand.light.wordmark;
  const firstDark = brand.dark.mark ?? brand.dark.lockup ?? brand.dark.wordmark;

  const shapes = SHAPES.filter(([shape]) => brand.light[shape]).map(([shape, title]) => {
    const light = brand.light[shape];
    const dark = brand.dark[shape];
    return `<section class="shape"><h3>${title}</h3><div class="files">${fileCard(brand, light, 'light', base, false)}${fileCard(brand, dark, 'dark', base, dark === light)}</div></section>`;
  }).join('');

  const former = (brand.former ?? []).map((old) => `<details class="fold"><summary>Version ${old.version}, the former logo</summary><div class="former">${old.files.map((file) => `<a class="former-file" href="${base}/${brand.slug}/v${old.version}/${file}" download="${brand.slug}-v${old.version}-${file}"><span class="${file.includes('dark') || file.includes('white') ? 'on-dark' : 'on-light'}"><img loading="lazy" alt="" src="${base}/${brand.slug}/v${old.version}/${file}"></span>${esc(file)}</a>`).join('')}</div></details>`).join('');

  const origins = Object.entries(brand.origin ?? {}).map(([file, o]) => {
    const from = /^https?:\/\//.test(o.source ?? '') ? `<a href="${esc(o.source)}" rel="noopener nofollow">${esc(new URL(o.source).hostname.replace(/^www\./, ''))}</a>` : esc(o.source ?? '');
    return `<li><code>${esc(file)}</code> from ${esc(ORIGIN[o.origin] ?? o.origin)}${from ? `, ${from}` : ''}${o.adapted ? `. ${esc(o.adapted)}` : ''}${o.licence ? `. Licence: ${esc(o.licence)}` : ''}</li>`;
  }).join('');

  const snippet = (code) => `<div class="code"><pre>${esc(code)}</pre><button class="btn btn-s btn-ghost" type="button" data-copy="${esc(code)}">Copy</button></div>`;
  const fold = (title, list, more = '') => (list.length ? `<details class="fold"><summary>${title} <span class="count">${list.length}</span></summary><div class="minis">${list.slice(0, 60).map((b) => miniTile(b, base)).join('')}</div>${more}</details>` : '');

  return `<header class="panel-head">
    <span class="panel-logo"><img alt="" src="${base}/${brand.slug}/${brand.default.light}"></span>
    <div>
      <h1 id="panel-title">${esc(name)} logo</h1>
      <p class="panel-meta">${brand.categories.map((id) => `<a class="chip" href="/${categoryOf(id).path}/">${categoryOf(id).one}</a>`).join('')}${maker ? ` <span>by <a href="/${maker.slug}/" data-open="${maker.slug}">${esc(short(maker.name))}</a></span>` : ''}${brand.website ? ` <a href="${esc(brand.website)}" rel="noopener">${esc(new URL(brand.website).hostname.replace(/^www\./, ''))} ↗</a>` : ''}</p>
      ${brand.name !== name || brand.aliases.length ? `<p class="panel-aka">Also known as ${[...new Set([brand.name !== name ? brand.name.match(/\((.*?)\)/)?.[1] : null, ...brand.aliases].filter(Boolean))].map(esc).join(', ')}</p>` : ''}
    </div>
  </header>
  <div class="panel-bar">
    <button class="btn btn-main" type="button" data-zip-brand="${brand.slug}">Download all files (.zip)</button>
    <span class="panel-count">${brand.files.length} SVG and ${brand.files.length} PNG files</span>
  </div>
  ${brand.licence ? `<p class="note">These files are under the ${esc(brand.licence)} licence of their owner. Read it before a commercial use.</p>` : ''}
  ${shapes}
  <section class="shape"><h3>Use it from code</h3>
    ${snippet(`${CDN}/${brand.slug}/${first}`)}
    ${snippet(`<picture>\n  <source srcset="${CDN}/${brand.slug}/${firstDark}" media="(prefers-color-scheme: dark)">\n  <img src="${CDN}/${brand.slug}/${first}" alt="${name}" height="32">\n</picture>`)}
  </section>
  <section class="shape related"><h3>More</h3>
    ${fold(`Models and products by ${esc(name)}`, made)}
    ${maker ? fold(`Made by ${esc(short(maker.name))}`, [maker, ...all.filter((b) => b.maker === maker.slug && b.slug !== brand.slug)]) : ''}
    ${fold(`Other ${main.title.toLowerCase()}`, peers, peers.length > 60 ? `<p><a href="/${main.path}/">See all ${peers.length + 1} ${main.title.toLowerCase()}</a></p>` : '')}
    ${former}
    ${origins ? `<details class="fold"><summary>Where these files come from</summary><ul class="origins">${origins}</ul></details>` : ''}
  </section>
  <p class="panel-foot">The ${esc(name)} logo belongs to its owner. <a href="${issueUrl(`Wrong logo: ${name}`, `Brand: ${brand.slug}\n\nWhat is wrong:\n\nWhere the right file is:\n`)}" rel="noopener">Report a wrong logo</a></p>`;
}
