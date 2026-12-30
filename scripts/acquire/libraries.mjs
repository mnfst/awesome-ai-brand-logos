// Looks for a brand's logo in public logo libraries, for the brands whose own website gives no
// clean SVG. Every answer is a candidate: the pull request shows it, and a person accepts it.
//   The brand's GitHub   the logo files of the organisation its website links to
//   Wikimedia Commons    full logos, by file title
//   Lobe Icons           symbols and names, by slug (npm package @lobehub/icons-static-svg, MIT)
//   thesvg.org           symbols, by slug (npm package @thesvg/static, MIT)
//   dashboardicons.com   symbols, by slug (github homarr-labs/dashboard-icons)
// svgrepo.com is left out on purpose: it holds many logos that are not the brand's.
const UA = 'logo-catalogue-bot/1.0';
const get = async (url, as = 'text') => {
  let res = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(20000) });
  if (res.status === 429 || res.status >= 500) {
    await new Promise((done) => setTimeout(done, 4000));
    res = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(20000) });
  }
  if (!res.ok) return null;
  return as === 'json' ? res.json() : res.text();
};
const isSvg = (text) => typeof text === 'string' && /<svg[\s>]/i.test(text) && text.length < 600_000 && !/prefers-color-scheme/i.test(text);
const clean = (text) => text.slice(text.search(/<svg[\s>]/i));

// A website on one of these hosts is a page of the host, not the brand's own site: its header,
// its press page and its domain belong to the host (a project on GitHub showed GitHub's logo).
const HOSTS = /(^|\.)(github\.com|github\.io|gitlab\.com|huggingface\.co|npmjs\.com|pypi\.org|sourceforge\.net|notion\.site|vercel\.app|netlify\.app|pages\.dev|readthedocs\.io|gitbook\.io|medium\.com|substack\.com|x\.com|twitter\.com|linkedin\.com|apps\.apple\.com|play\.google\.com|chromewebstore\.google\.com|marketplace\.visualstudio\.com)$/i;
export const hostedElsewhere = (website) => {
  try { return HOSTS.test(new globalThis.URL(website).hostname); } catch (e) { return false; }
};

// The names a library may file the brand under: its slug, its name, the first label of its domain.
const keys = (brand) => {
  const name = brand.name.replace(/\(.*?\)/g, '').trim();
  const out = new Set([brand.slug, name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''), name.toLowerCase().replace(/[^a-z0-9]/g, '')]);
  try {
    const host = new globalThis.URL(brand.website).hostname.replace(/^www\./, '').split('.');
    if (host.length >= 2 && !hostedElsewhere(brand.website)) out.add(host[host.length - 2]);
  } catch (e) { /* no website: the slug and the name are enough */ }
  return [...out].filter((k) => k && k.length > 1);
};

const commons = async (brand) => {
  const name = brand.name.replace(/\(.*?\)/g, '').trim();
  const titles = [`Logo ${name}`, `${name} logo`, `${name} Logo`, `${name}-logo`, `${name} wordmark`, `${name} logo and wordmark`, name].map((t) => `File:${t}.svg`);
  const url = 'https://commons.wikimedia.org/w/api.php?' + new URLSearchParams({
    action: 'query', format: 'json', redirects: '1', titles: titles.join('|'),
    prop: 'imageinfo', iiprop: 'url|size|mime|extmetadata', iiextmetadatafilter: 'LicenseShortName',
  });
  const data = await get(url, 'json');
  const found = [];
  for (const page of Object.values(data?.query?.pages ?? {})) {
    const info = page.imageinfo?.[0];
    if (!info || info.mime !== 'image/svg+xml') continue;
    // Commons keeps the logos a brand had before: a file dated more than a year back is left out.
    const year = Number(/(?:19|20)\d\d/.exec(`${page.title} ${info.url}`.replace(/\/commons\/[0-9a-f]\/[0-9a-f]{2}\//, ' '))?.[0] ?? 0);
    if (year && year < new Date().getFullYear() - 1) continue;
    const markup = await get(info.url.split('?')[0]);
    if (!isSvg(markup)) continue;
    found.push({
      library: 'Wikimedia Commons',
      page: `https://commons.wikimedia.org/wiki/${encodeURIComponent(page.title.replace(/ /g, '_'))}`,
      licence: info.extmetadata?.LicenseShortName?.value ?? null,
      markup: clean(markup),
    });
  }
  return found;
};

const bySlug = (library, pageOf, fileOf) => async (brand) => {
  for (const key of keys(brand)) {
    const markup = await get(fileOf(key));
    if (isSvg(markup)) return [{ library, page: pageOf(key), licence: null, markup: clean(markup) }];
  }
  return [];
};
const thesvg = bySlug('thesvg.org', (k) => `https://thesvg.org/icon/${k}`, (k) => `https://cdn.jsdelivr.net/npm/@thesvg/static@latest/dist/svg/${k}/default.svg`);
const dashboardIcons = bySlug('dashboardicons.com', (k) => `https://dashboardicons.com/icons/${k}`, (k) => `https://cdn.jsdelivr.net/gh/homarr-labs/dashboard-icons/svg/${k}.svg`);

// The brand's own GitHub organisation, when its website links to one: brands keep their logo in
// the docs or the README of their repositories. GITHUB_TOKEN turns this on (the code search of
// GitHub answers signed-in requests only).
const NOT_A_LOGO = /(^|[\/_.-])(vite|react|next|vercel|nuxt|svelte|vue|angular|github|discord|twitter|slack|npm|docker|badge|icon-|arrow|check|star)([\/_.-]|$)/i;
const github = async (brand) => {
  const token = process.env.GITHUB_TOKEN;
  if (!token || !/^[A-Za-z0-9-]+$/.test(brand.github ?? '')) return [];
  const key = brand.name.toLowerCase().replace(/\(.*?\)/g, '').replace(/[^a-z0-9]/g, '');
  // Two searches: files that say "logo", and files named after the brand ("acme-monogram.svg").
  const found = new Map();
  for (const word of ['logo', `filename:${key}`]) {
    const res = await fetch(`https://api.github.com/search/code?per_page=30&q=${encodeURIComponent(`org:${brand.github} extension:svg ${word}`)}`, {
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'User-Agent': UA }, signal: AbortSignal.timeout(20000),
    }).catch(() => null);
    if (res?.ok) for (const i of (await res.json()).items ?? []) found.set(i.html_url, i);
  }
  // A brand's repositories also hold the logos of its customers and partners. A file counts only
  // when its name says nothing but "logo" and the like, or names the brand itself.
  const GENERIC = /logo|wordmark|lockup|brandmark|brand|monogram|mark|symbol|blue|green|red|orange|purple|full|horizontal|vertical|primary|main|dark|light|black|white|color|colour|mono|transparent|rgb|svg|\d+/g;
  const ownLogo = (name) => {
    const rest = name.toLowerCase().replace(/\.svg$/, '').replace(GENERIC, '').replace(/[^a-z0-9]/g, '');
    return rest === '' || rest === key || (key.length >= 4 && rest.replace(key, '') === '');
  };
  const items = [...found.values()]
    .filter((i) => /logo|wordmark|lockup|brand|monogram/i.test(i.name) && !NOT_A_LOGO.test(i.path) && ownLogo(i.name))
    // A file named after the brand first, then the shortest path: the logo of the docs, not of a sample.
    .sort((a, b) => Number(b.name.toLowerCase().replace(/[^a-z0-9]/g, '').includes(key)) - Number(a.name.toLowerCase().replace(/[^a-z0-9]/g, '').includes(key)) || a.path.length - b.path.length)
    .slice(0, 6);
  const out = [];
  for (const item of items) {
    const markup = await get(`https://raw.githubusercontent.com/${item.repository.full_name}/HEAD/${item.path.split('/').map(encodeURIComponent).join('/')}`);
    // "white" in the name is the logo for a dark page, "black" the one for a light page.
    const page_kind = /white/i.test(item.name) ? 'dark' : /black/i.test(item.name) ? 'light' : undefined;
    const shape = /monogram|symbol|brandmark/i.test(item.name) ? 'mark' : undefined;
    if (isSvg(markup)) out.push({ shape, library: `GitHub of ${brand.name}`, page: item.html_url, licence: null, markup: clean(markup), origin: 'official', page_kind });
  }
  return out;
};

// Lobe Icons files a brand as <slug>-color.svg or <slug>.svg (the symbol) and <slug>-text.svg (the
// name alone). It never holds a full logo.
const LOBE = 'https://cdn.jsdelivr.net/npm/@lobehub/icons-static-svg@latest/icons';
const lobeIcons = async (brand) => {
  for (const key of keys(brand)) {
    const mark = (await get(`${LOBE}/${key}-color.svg`)) ?? (await get(`${LOBE}/${key}.svg`));
    if (!isSvg(mark)) continue;
    const out = [{ library: 'Lobe Icons', page: `https://lobehub.com/icons/${key}`, licence: 'MIT', markup: clean(mark), shape: 'mark' }];
    const text = await get(`${LOBE}/${key}-text.svg`);
    if (isSvg(text)) out.push({ library: 'Lobe Icons', page: `https://lobehub.com/icons/${key}`, licence: 'MIT', markup: clean(text), shape: 'wordmark' });
    return out;
  }
  return [];
};

// Every candidate, the most trusted library first. A library that fails is skipped.
export const lookup = async (brand) => {
  const out = [];
  for (const source of [github, commons, lobeIcons, thesvg, dashboardIcons]) {
    try { out.push(...(await source(brand))); } catch (e) { /* skipped */ }
  }
  return out;
};

// Brandfetch is the last resort, asked only for a brand that nothing else has: its free plan
// allows 100 requests a month. BRANDFETCH_API_KEY turns it on, BRANDFETCH_MAX caps the requests
// of one run (3 when unset). It answers by domain and can return another company: the name it
// gives must be the brand's.
let brandfetchAsked = 0;
const letters = (text) => (text ?? '').toLowerCase().replace(/\(.*?\)/g, '').replace(/[^a-z0-9]/g, '');
export const brandfetch = async (brand) => {
  const key = process.env.BRANDFETCH_API_KEY;
  const max = Number(process.env.BRANDFETCH_MAX ?? 3);
  if (!key || brandfetchAsked >= max) return [];
  if (hostedElsewhere(brand.website)) return [];
  let domain;
  try { domain = new globalThis.URL(brand.website).hostname.replace(/^www\./, ''); } catch (e) { return []; }
  const ours = letters(brand.name);
  // Brandfetch can file the brand under another domain than its website: its search by name,
  // which costs nothing, says which one. BRANDFETCH_CLIENT_ID turns the search on.
  const client = process.env.BRANDFETCH_CLIENT_ID;
  if (client) {
    try {
      const hits = await get(`https://api.brandfetch.io/v2/search/${encodeURIComponent(brand.name.replace(/\(.*?\)/g, '').trim())}?c=${client}`, 'json');
      const hit = (hits ?? []).find((h) => letters(h.name) === ours && h.domain);
      if (hit) domain = hit.domain;
    } catch (e) { /* the website's domain is tried */ }
  }
  brandfetchAsked++;
  try {
    const res = await fetch(`https://api.brandfetch.io/v2/brands/${domain}`, { headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(20000) });
    if (!res.ok) return [];
    const data = await res.json();
    const theirs = letters(data.name);
    if (!theirs || !(theirs.includes(ours) || ours.includes(theirs) || theirs === letters(brand.slug))) return [];
    const out = [];
    // The full logo first, then the symbol. Brandfetch calls a logo by its own colour: a "dark"
    // logo is the one for a light page.
    for (const type of ['logo', 'symbol']) {
      for (const theme of ['dark', 'light']) {
        const svg = (data.logos ?? []).find((l) => l.type === type && l.theme === theme)?.formats.find((f) => f.format === 'svg');
        if (!svg) continue;
        const markup = await get(svg.src);
        if (isSvg(markup)) out.push({ library: 'Brandfetch', page: `https://brandfetch.com/${domain}`, licence: null, markup: clean(markup), page_kind: theme === 'dark' ? 'light' : 'dark' });
      }
    }
    return out;
  } catch (e) { return []; }
};
