// Looks for a brand's logo in public logo libraries, for the brands whose own website gives no
// clean SVG. Every answer is a candidate: the pull request shows it, and a person accepts it.
//   Wikimedia Commons    full logos, by file title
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

// The names a library may file the brand under: its slug, its name, the first label of its domain.
const keys = (brand) => {
  const name = brand.name.replace(/\(.*?\)/g, '').trim();
  const out = new Set([brand.slug, name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''), name.toLowerCase().replace(/[^a-z0-9]/g, '')]);
  try {
    const host = new globalThis.URL(brand.website).hostname.replace(/^www\./, '').split('.');
    if (host.length >= 2) out.add(host[host.length - 2]);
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

// Every candidate, the most trusted library first. A library that fails is skipped.
export const lookup = async (brand) => {
  const out = [];
  for (const source of [commons, thesvg, dashboardIcons]) {
    try { out.push(...(await source(brand))); } catch (e) { /* skipped */ }
  }
  return out;
};
