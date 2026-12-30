// Looks for the brand's own press or brand page (press kit, media kit, brand assets) and takes the
// SVG logos it offers, as files or inside a zip. This is the logo the brand hands out, so it comes
// before the logo of the header.
// It follows links of the brand's own website only, fills no form and leaves Google Drive,
// Dropbox, Figma and the like alone.
import { unzipSync, strFromU8 } from 'fflate';

const MAX_ZIP = 50_000_000;
const MAX_SVG = 600_000;
const MAX_PAGES = 4;

// Runs in the page: the links that may lead to the logos, the most promising first.
const pressLinks = () => {
  const base = location.hostname.replace(/^www\./, '').split('.').slice(-2).join('.');
  const strong = /(brand|logo|press[\s_-]?kit|media[\s_-]?kit|brand[\s_-]?assets|identity|trademark)/i;
  const weak = /(press|media|newsroom|download|assets|resources)/i;
  const never = /(social|blog|privacy|terms|legal|career|job|login|signin|signup|docs?\/|pricing|status|changelog|customers?|partners?|podcast|video|webinar|event)/i;
  const seen = new Map();
  for (const a of document.querySelectorAll('a[href]')) {
    let url;
    try { url = new URL(a.href, location.href); } catch (e) { continue; }
    if (!/^https?:$/.test(url.protocol) || !url.hostname.endsWith(base)) continue;
    if (url.pathname === '/' || url.pathname.split('/').filter(Boolean).length > 3) continue;
    const text = `${a.textContent} ${a.getAttribute('aria-label') ?? ''} ${url.pathname}`.replace(/\s+/g, ' ').slice(0, 200);
    if (never.test(url.pathname)) continue;
    const score = strong.test(text) ? 2 : weak.test(text) ? 1 : 0;
    if (!score) continue;
    const key = url.origin + url.pathname.replace(/\/$/, '');
    if ((seen.get(key)?.score ?? 0) < score) seen.set(key, { url: url.href.split('#')[0], score });
  }
  return [...seen.values()].sort((a, b) => b.score - a.score || a.url.length - b.url.length).slice(0, 5).map((l) => l.url);
};

// Runs in the page: the SVG and zip files it offers.
const pressFiles = () => {
  const out = [];
  const add = (href, kind) => {
    let url;
    try { url = new URL(href, location.href); } catch (e) { return; }
    if (!/^https?:$/.test(url.protocol)) return;
    if (/(drive|docs)\.google\.|dropbox\.|figma\.com|notion\.|box\.com|wetransfer/i.test(url.hostname)) return;
    const path = url.pathname.toLowerCase();
    if (path.endsWith('.svg')) out.push({ url: url.href, kind: 'svg', from: kind });
    else if (path.endsWith('.zip')) out.push({ url: url.href, kind: 'zip', from: kind });
  };
  for (const a of document.querySelectorAll('a[href]')) add(a.href, 'link');
  // An image shown on a brand page is offered there too. The header and the footer are left out:
  // they hold the icons of the site, not the kit.
  for (const img of document.querySelectorAll('main img[src], article img[src], section img[src]')) {
    if (img.closest('header, footer, nav')) continue;
    add(img.currentSrc || img.src, 'image');
  }
  const unique = new Map(out.map((f) => [f.url, f]));
  return [...unique.values()].slice(0, 80);
};

const letters = (text) => (text ?? '').toLowerCase().replace(/\(.*?\)/g, '').replace(/[^a-z0-9]/g, '');
// Words a logo file may carry beside the brand's name.
const GENERIC = /logos?|wordmark|logotype|lockup|logomark|brandmark|brand|mark|symbol|icon|glyph|avatar|favicon|full|horizontal|vertical|stacked|primary|secondary|main|default|standard|official|dark|light|black|white|negative|positive|reverse|inverted|colou?r|mono(chrome)?|transparent|rgb|cmyk|digital|web|screen|on|bg|background|text|type|only|with|and|the|svg|vector|assets?|kit|press|media|red|blue|green|orange|purple|yellow|pink|grey|gray|navy|teal|v\d+|\d+/g;
// A kit can also hold the logos of partners and customers: a file counts when its name says
// nothing but "logo" and the like, or names the brand.
export const ownLogoName = (name, key) => {
  let rest = letters(name.replace(/\.svg$/i, ''));
  if (key.length >= 3) rest = rest.split(key).join('');
  return rest.replace(GENERIC, '') === '';
};

const describe = (name) => {
  const n = name.toLowerCase();
  return {
    // "white" is the logo for a dark page, "black" the one for a light page.
    page_kind: /white|negative|reverse|inverted|on[-_ ]?dark/.test(n) ? 'dark' : /black|on[-_ ]?light/.test(n) ? 'light' : undefined,
    shape: /wordmark|logotype|word[-_ ]mark|text[-_ ]?only|type[-_ ]?only/.test(n) ? 'wordmark' : undefined,
    // The plain colour file of the full logo first: it is the one a brand means by "our logo".
    // One ink only (black, white) comes last; a brand colour with black or white ("green-black") before it.
    rank: (/white|black|negative|reverse|inverted|mono/.test(n) ? (/green|red|blue|orange|purple|yellow|pink|teal|navy|colou?r/.test(n) ? 2 : 4) : 0) + (/lockup|full|horizontal|primary|logo/.test(n) ? 0 : 1) + (/wordmark|logotype|text/.test(n) ? 1 : 0),
  };
};

export const press = async (browser, brand) => {
  if (!/^https?:\/\//.test(brand.website ?? '')) return [];
  const key = letters(brand.name);
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: 'en-US' });
  const found = [];
  try {
    const page = await context.newPage();
    await page.goto(brand.website, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForLoadState('networkidle', { timeout: 6000 }).catch(() => {});
    // The footer holds the press and brand links, and many sites draw it only once it is in view.
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight)).catch(() => {});
    await page.waitForTimeout(800);
    const queue = await page.evaluate(pressLinks);
    const visited = new Set();
    while (queue.length && visited.size < MAX_PAGES && found.length === 0) {
      const url = queue.shift();
      if (visited.has(url)) continue;
      visited.add(url);
      try {
        const res = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 25000 });
        if (!res || res.status() >= 400) continue;
        await page.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => {});
        await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight)).catch(() => {});
        await page.waitForTimeout(600);
      } catch (e) { continue; }
      const files = await page.evaluate(pressFiles).catch(() => []);
      const seen = new Set();
      const keep = (name, markup, source) => {
        const base = name.split('/').pop();
        if (seen.has(base) || !ownLogoName(base, key)) return;
        if (!/<svg[\s>]/i.test(markup) || markup.length > MAX_SVG || /prefers-color-scheme/i.test(markup)) return;
        if (/<(image|foreignObject)\b/i.test(markup)) return;
        seen.add(base);
        found.push({ library: 'press page', origin: 'official', page: url, file: source, name: base, licence: null, markup: markup.slice(markup.search(/<svg[\s>]/i)), ...describe(base) });
      };
      for (const file of files.filter((f) => f.kind === 'zip').slice(0, 2)) {
        try {
          const res = await context.request.get(file.url, { timeout: 45000 });
          if (!res.ok() || Number(res.headers()['content-length'] ?? 0) > MAX_ZIP) continue;
          const body = await res.body();
          if (body.length > MAX_ZIP) continue;
          const entries = unzipSync(new Uint8Array(body), { filter: (f) => /\.svg$/i.test(f.name) && !/__MACOSX|\/\./.test(f.name) && f.originalSize < MAX_SVG });
          for (const [name, data] of Object.entries(entries).slice(0, 200)) keep(name, strFromU8(data), `${file.url} (${name})`);
        } catch (e) { /* a zip that cannot be read is skipped */ }
      }
      for (const file of files.filter((f) => f.kind === 'svg').slice(0, 40)) {
        const name = decodeURIComponent(new globalThis.URL(file.url).pathname.split('/').pop());
        // A picture on the page must say it is a logo: brand pages also show illustrations.
        if (file.from === 'image' && !/logo|wordmark|lockup|brand|symbol|icon/i.test(name)) continue;
        if (!ownLogoName(name, key)) continue;
        try {
          const res = await context.request.get(file.url, { timeout: 20000 });
          if (res.ok()) keep(name, await res.text(), file.url);
        } catch (e) { /* skipped */ }
      }
      // Nothing here: this page may lead to the kit ("Brand assets" under "Press").
      if (found.length === 0) queue.push(...(await page.evaluate(pressLinks).catch(() => [])).filter((u) => !visited.has(u)));
    }
  } catch (e) {
    /* a website that does not load has no press page to read */
  } finally {
    await context.close();
  }
  return found.sort((a, b) => a.rank - b.rank || a.name.length - b.name.length).slice(0, 14);
};
