#!/usr/bin/env node
// Takes a brand's logo from its own website, as the site shows it, and files it under logos/<slug>/.
// It opens the site in a browser for a light and for a dark page and reads the logo of the header,
// whole: the full logo (lockup) or the symbol (mark). What the site does not give is looked for in
// the logo libraries of scripts/acquire/libraries.mjs.
// It never draws or cuts anything: a logo it cannot take as clean SVG is refused, with the reason.
//
//   node scripts/acquire.mjs --slug deepgram --name Deepgram --website https://deepgram.com --category provider
//   node scripts/acquire.mjs --queue queue.json --report report.json
//   --out <dir>       write there instead of logos/        --force   replace a brand already filed
import { mkdir, readFile, writeFile, access } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { chromium } from 'playwright';
import { optimize } from 'svgo';
import { PNG } from 'pngjs';
import { findLogo, cutLogo, adaptLogo } from './acquire/in-page.js';
import { lookup, brandfetch, hostedElsewhere } from './acquire/libraries.mjs';
import { press } from './acquire/press.mjs';

const root = new URL('../', import.meta.url);
const args = process.argv.slice(2);
const flag = (name) => {
  const i = args.indexOf(`--${name}`);
  return i === -1 ? null : (args[i + 1] ?? '');
};
const outDir = flag('out') ? new URL(`file://${flag('out').replace(/\/?$/, '/')}`) : new URL('logos/', root);
const previewDir = flag('out') ? new URL('previews/', outDir) : new URL('.github/previews/', root);
const force = args.includes('--force');
const queue = flag('queue')
  ? JSON.parse(await readFile(flag('queue'), 'utf8'))
  : [{ slug: flag('slug'), name: flag('name'), website: flag('website'), category: flag('category') ?? 'provider' }];

const MAX_BYTES = 120_000;
const CATEGORIES = ['lab', 'provider', 'gateway', 'model', 'agent', 'app'];
const today = new Date().toISOString().slice(0, 10);
const exists = (url) => access(url).then(() => true, () => false);

const tidy = (svg) =>
  optimize(svg, {
    multipass: true,
    plugins: [
      { name: 'preset-default', params: { overrides: { cleanupIds: { minify: true } } } },
      'removeDimensions',
      'removeScripts',
      { name: 'removeAttrs', params: { attrs: ['data-.*', 'aria-.*', 'role'] } },
    ],
  }).data;

// The colour of the page right beside the logo tells which kind of page this version is for.
const pageBeside = async (page, box) => {
  const clip = { x: Math.max(0, box.x - 9), y: Math.max(0, box.y + box.h / 2 - 2), width: 5, height: 5 };
  if (box.x < 10) Object.assign(clip, { x: box.x + box.w / 2, y: Math.max(0, box.y - 8) });
  const png = PNG.sync.read(await page.screenshot({ clip }));
  let sum = 0;
  for (let i = 0; i < png.data.length; i += 4) sum += 0.2126 * png.data[i] + 0.7152 * png.data[i + 1] + 0.0722 * png.data[i + 2];
  return sum / (png.data.length / 4) / 255 < 0.45 ? 'dark' : 'light';
};

const fetchSvg = async (context, url) => {
  let text;
  if (url.startsWith('data:')) {
    const comma = url.indexOf(',');
    const body = url.slice(comma + 1);
    text = /;base64/i.test(url.slice(0, comma)) ? Buffer.from(body, 'base64').toString('utf8') : decodeURIComponent(body);
  } else {
    const res = await context.request.get(url, { timeout: 20000 });
    if (!res.ok()) throw new Error(`The logo file answers ${res.status()}`);
    text = await res.text();
  }
  if (!/<svg[\s>]/i.test(text)) throw new Error('The logo file is not an SVG');
  if (text.length > 600_000) throw new Error('The logo file is too heavy');
  if (/prefers-color-scheme/i.test(text)) throw new Error('The logo file changes with the system theme');
  return text.slice(text.search(/<svg[\s>]/i));
};

const capture = async (browser, bench, brand, scheme) => {
  const context = await browser.newContext({ colorScheme: scheme, viewport: { width: 1440, height: 900 }, locale: 'en-US' });
  try {
    const page = await context.newPage();
    await page.goto(brand.website, { waitUntil: 'domcontentloaded', timeout: 35000 });
    await page.waitForLoadState('networkidle', { timeout: 7000 }).catch(() => {});
    await page.waitForTimeout(700);
    const key = brand.name.toLowerCase().replace(/\(.*\)/, '').replace(/[^a-z0-9]/g, '');
    const found = await page.evaluate(findLogo, key);
    // The GitHub organisation the site links to, if any: its repositories often hold the logo.
    const github = await page.evaluate(() => {
      const skip = ['sponsors', 'features', 'login', 'about', 'marketplace', 'apps', 'topics', 'search', 'enterprise', 'pricing', 'join', 'signup'];
      for (const a of document.querySelectorAll('a[href*="github.com/"]')) {
        const m = /^https?:\/\/(?:www\.)?github\.com\/(?:orgs\/)?([A-Za-z0-9-]+)(?:[/?#]|$)/.exec(a.href);
        if (m && !skip.includes(m[1].toLowerCase())) return m[1];
      }
      return null;
    }).catch(() => null);
    if (!found.ok) return { ...found, github };
    for (const piece of found.pieces) if (piece.kind === 'file') piece.markup = await fetchSvg(context, piece.url);
    const kind = await pageBeside(page, found.pieces[0].box);
    const cut = await bench.evaluate(cutLogo, found.pieces);
    if (!cut.ok) return { ...cut, github };
    let favicon = null;
    if (found.favicon) {
      try {
        const markup = await fetchSvg(context, found.favicon);
        const one = await bench.evaluate(cutLogo, [{ markup, box: { x: 0, y: 0, w: 64, h: 64 } }]);
        if (one.ok) favicon = { markup: one.shapes.mark ?? null, url: found.favicon };
      } catch (e) { /* a favicon that cannot be read is not a reason to refuse the logo */ }
    }
    return { ok: true, kind, github, shapes: cut.shapes, nameAsText: found.nameAsText, favicon, source: page.url(), files: found.pieces.filter((p) => p.kind === 'file').map((p) => p.url) };
  } finally {
    await context.close();
  }
};

// Runs in the bench page: true when the drawing starts with a plain rectangle that covers it all
// and something else is drawn on top.
const hasBackdrop = (markup) => {
  const host = document.createElement('div');
  host.style.cssText = 'position:absolute;left:0;top:0;width:400px;height:400px';
  host.innerHTML = markup;
  document.body.append(host);
  try {
    const svg = host.querySelector('svg');
    if (!svg) return false;
    const leaves = [...svg.querySelectorAll('path, rect, circle, ellipse, polygon')].filter((el) => !el.closest('defs, clipPath, mask, symbol'));
    if (leaves.length < 2) return false;
    const whole = svg.getBBox();
    const first = leaves[0];
    const plain = first.tagName === 'rect' ? !Number(first.getAttribute('rx') ?? 0) && !Number(first.getAttribute('ry') ?? 0)
      : first.tagName === 'path' && /^[\sMmHhVvLlZz0-9.,+-]+$/.test(first.getAttribute('d') ?? '') && ((first.getAttribute('d') ?? '').match(/[MmHhVvLl]/g) ?? []).length <= 5;
    if (!plain) return false;
    const box = first.getBBox();
    return box.width >= whole.width * 0.97 && box.height >= whole.height * 0.97;
  } catch (e) {
    return false;
  } finally {
    host.remove();
  }
};

const acquire = async (browser, bench, brand) => {
  if (!/^[a-z0-9][a-z0-9-]*$/.test(brand.slug ?? '')) return { ok: false, reason: 'Bad slug' };
  const dir = new URL(`${brand.slug}/`, outDir);
  if (!force && (await exists(new URL('meta.json', dir)))) return { ok: false, reason: 'Already filed', skipped: true };

  const shots = [];
  let refusal = null;
  if (!/^https?:\/\//.test(brand.website ?? '')) refusal = 'The registry has no website for this brand';
  else if (hostedElsewhere(brand.website)) {
    // A project that lives on GitHub keeps its logo in its own organisation.
    const org = brand.website.match(/^https?:\/\/(?:www\.)?github\.com\/([A-Za-z0-9-]+)\/[^/]/)?.[1];
    if (org && !brand.github) brand = { ...brand, github: org };
    refusal = `The website on file is a page of ${new URL(brand.website).hostname}, not the brand's own site`;
  }
  else for (const scheme of ['light', 'dark']) {
    try {
      const shot = await capture(browser, bench, brand, scheme);
      if (shot.github) brand = { ...brand, github: shot.github };
      if (shot.ok) shots.push(shot);
      else refusal ??= shot.reason;
    } catch (e) {
      refusal ??= String(e.message).split('\n')[0].slice(0, 160);
    }
  }
  if (refusal && /Timeout|net::|ERR_|did not load|Navigation/i.test(refusal)) refusal = `Site unreachable: ${refusal}`;

  // For each shape: the drawing for each kind of page, and where it comes from.
  // A logo is filed whole, as its owner or a library publishes it: nothing is cut out of it.
  const picked = {};
  const notes = [];
  const seen = { light: shots.find((s) => s.kind === 'light'), dark: shots.find((s) => s.kind === 'dark') };
  const main = seen.light ?? seen.dark ?? null;
  let markFromFavicon = false;
  // Files found outside the header: the brand's press page first, the logo libraries later.
  const fromLibraries = [];
  const take = async (candidates) => {
    for (const candidate of candidates) {
      // A logo printed on a plain rectangle is a picture of the logo, not the logo.
      if (await bench.evaluate(hasBackdrop, candidate.markup).catch(() => false)) continue;
      const cut = await bench.evaluate(cutLogo, [{ markup: candidate.markup, box: { x: 0, y: 0, w: 400, h: 400 } }]).catch(() => null);
      if (!cut?.ok) continue;
      const whole = cut.shapes.lockup ? 'lockup' : 'mark';
      // A library that says what a file is knows better than its proportions.
      const shape = candidate.shape ?? whole;
      // A library that holds the logo of each kind of page gives both.
      // A plain colour logo already stands for the light page: its black twin does not replace it.
      if (picked[shape]?.library === candidate.library && candidate.page_kind && !picked[shape][candidate.page_kind] && !(picked[shape].neutral && candidate.page_kind === 'light')) {
        picked[shape][candidate.page_kind] = cut.shapes[whole];
        continue;
      }
      if (picked[shape]) continue;
      picked[shape] = { light: null, dark: null, any: cut.shapes[whole], origin: candidate.origin ?? 'library', library: candidate.library, licence: candidate.licence, neutral: !candidate.page_kind, hasSymbol: !!cut.shapes.mark && !!cut.shapes.lockup, source: () => candidate.file ?? candidate.page };
      if (candidate.page_kind) picked[shape][candidate.page_kind] = cut.shapes[whole];
      fromLibraries.push({ shape, library: candidate.library, page: candidate.page, licence: candidate.licence, official: candidate.origin === 'official' });
    }
  };
  // The logo the brand hands out on its press or brand page comes before the one of the header.
  if (!hostedElsewhere(brand.website)) await take(await press(browser, brand));
  if (main) {
    const shape = main.shapes.lockup ? 'lockup' : 'mark';
    // The name is written as page text: only the symbol exists as a drawing.
    if (main.nameAsText && shape === 'lockup') refusal ??= 'The header shows the name as page text and no square symbol';
    else if (!picked[shape]) {
      if (main.nameAsText) notes.push('The site writes the name as text beside the symbol: no full logo to take there.');
      picked[shape] = {
        light: seen.light?.shapes[shape] ?? null,
        dark: seen.dark?.shapes[shape] ?? null,
        any: main.shapes[shape],
        origin: 'official',
        hasSymbol: !!main.shapes.mark,
        source: (page) => (seen[page] ?? main).files[0] ?? (seen[page] ?? main).source,
      };
    }
    if (!picked.mark && main.favicon?.markup) {
      // A favicon drawn on its own plate reads on any page: it is filed as it is, never repainted.
      const plated = await bench.evaluate(hasBackdrop, main.favicon.markup).catch(() => false) ? main.favicon.markup : null;
      picked.mark = { light: plated, dark: plated, any: main.favicon.markup, origin: 'official', source: () => main.favicon.url };
      markFromFavicon = true;
    }
  }

  // What the website did not give is looked for in the logo libraries.
  if (!picked.mark || !picked.lockup) await take(await lookup(brand));
  if (Object.keys(picked).length === 0) await take(await brandfetch(brand));
  if (Object.keys(picked).length === 0) return { ok: false, reason: `${refusal ?? 'The website shows no logo'}. No logo library has it either` };

  const files = {};
  for (const [shape, pick] of Object.entries(picked)) {
    const version = {};
    for (const page of ['light', 'dark']) {
      // Ink that would vanish on this kind of page is repainted, even on a version the site showed:
      // some sites keep a dark logo on their own dark page.
      const adapted = await bench.evaluate(adaptLogo, { markup: pick[page] ?? pick.any, page });
      version[page] = { svg: adapted.markup, derived: adapted.changed > 0 };
    }
    const light = tidy(version.light.svg);
    const dark = tidy(version.dark.svg);
    let bad = null;
    for (const svg of [light, dark]) {
      if (svg.length > MAX_BYTES) bad = `The ${shape} weighs ${Math.round(svg.length / 1000)} kB, over the limit`;
      else if (!/<(path|rect|circle|ellipse|polygon|polyline|line)\b/.test(svg)) bad = `The ${shape} draws nothing`;
    }
    if (bad) { refusal ??= bad; continue; }
    const info = (page, v) => ({
      origin: pick.origin,
      source: pick.source(page),
      ...(pick.library ? { library: pick.library } : {}),
      ...(pick.licence ? { licence: pick.licence } : {}),
      ...(v.derived ? { adapted: `Repainted for a ${page} page from the logo ${pick.library ? 'the library holds' : `the site shows on a ${page === 'light' ? 'dark' : 'light'} page`}` } : {}),
    });
    files[`${shape}-light.svg`] = { svg: light, info: info('light', version.light) };
    if (dark !== light) files[`${shape}-dark.svg`] = { svg: dark, info: info('dark', version.dark) };
  }
  if (Object.keys(files).length === 0) return { ok: false, reason: refusal ?? 'No shape could be taken' };

  await mkdir(dir, { recursive: true });
  for (const [name, file] of Object.entries(files)) await writeFile(new URL(name, dir), file.svg + '\n');
  const hash = createHash('sha256');
  for (const name of Object.keys(files).sort()) hash.update(name).update(files[name].svg);
  const category = CATEGORIES.includes((brand.category ?? '').toLowerCase()) ? brand.category.toLowerCase() : 'provider';
  let meta = { slug: brand.slug, name: brand.name, category, website: brand.website, aliases: [], version: 1, versions: [{ version: 1, since: today }] };
  if (force && (await exists(new URL('meta.json', dir)))) {
    const old = JSON.parse(await readFile(new URL('meta.json', dir), 'utf8'));
    meta = { ...meta, name: old.name, category: old.category, aliases: old.aliases ?? [], version: old.version, versions: old.versions };
  }
  const via = Object.values(picked).some((p) => p.library === 'press page') ? 'press' : main ? 'site' : 'library';
  meta.taken = { on: today, via, from: main?.source ?? fromLibraries[0].page, hash: hash.digest('hex').slice(0, 16) };
  meta.files = Object.fromEntries(Object.keys(files).sort().map((name) => [name, files[name].info]));
  await writeFile(new URL('meta.json', dir), JSON.stringify(meta, null, 2) + '\n');

  // One picture of every file on a light and on a dark page, for whoever reviews the logo.
  const cell = (name, bg) => `<div style="background:${bg};padding:18px;display:flex;align-items:center;justify-content:center;height:84px;min-width:120px">
    <img src="data:image/svg+xml;base64,${Buffer.from(files[name].svg).toString('base64')}" style="max-height:56px;max-width:260px;height:56px"></div>`;
  const rows = ['mark', 'wordmark', 'lockup'].filter((s) => files[`${s}-light.svg`]).map((s) => {
    const dark = files[`${s}-dark.svg`] ? `${s}-dark.svg` : `${s}-light.svg`;
    return `<tr><td style="font:13px system-ui;padding:0 14px;color:#444">${s}</td><td>${cell(`${s}-light.svg`, '#ffffff')}</td><td>${cell(dark, '#0d1117')}</td></tr>`;
  });
  await bench.setContent(`<body style="margin:0;background:#f3f4f6"><table id="sheet" style="border-spacing:8px"><tr><td colspan="3" style="font:600 15px system-ui;padding:6px 14px">${brand.name.replace(/</g, '&lt;')}</td></tr>${rows.join('')}</table></body>`);
  await mkdir(previewDir, { recursive: true });
  await bench.locator('#sheet').screenshot({ path: new URL(`${brand.slug}.png`, previewDir).pathname });
  await bench.setContent('<body style="margin:0"></body>');
  return { ok: true, files: Object.keys(files).sort(), notes, source: main?.source ?? fromLibraries[0].page, sawLight: !!seen.light, sawDark: !!seen.dark, markFromFavicon, fromLibraries, siteRefusal: main ? null : refusal,
    // The full logo of the site holds a symbol beside the name, not the name alone.
    lockupHasSymbol: picked.lockup?.origin === 'official' && !!picked.lockup.hasSymbol };
};

const browser = await chromium.launch();
const benchContext = await browser.newContext({ viewport: { width: 1200, height: 800 } });
let bench = await benchContext.newPage();
await bench.setContent('<body style="margin:0"></body>');
const report = [];
for (const brand of queue) {
  let result;
  try {
    result = await Promise.race([
      acquire(browser, bench, brand),
      new Promise((_, reject) => setTimeout(() => reject(new Error('Took over three minutes')), 180000)),
    ]);
  } catch (e) {
    result = { ok: false, reason: `Site unreachable: ${String(e.message).split('\n')[0].slice(0, 140)}` };
    // A brand that ran out of time may still be working: the next one gets a page of its own.
    await bench.close().catch(() => {});
    bench = await benchContext.newPage();
    await bench.setContent('<body style="margin:0"></body>');
  }
  report.push({ slug: brand.slug, name: brand.name, website: brand.website ?? null, ...result });
  console.log(`${result.ok ? 'ok  ' : 'no  '} ${brand.slug}: ${result.ok ? result.files.join(', ') : result.reason}`);
}
await browser.close();
if (flag('report')) await writeFile(flag('report'), JSON.stringify(report, null, 2) + '\n');
