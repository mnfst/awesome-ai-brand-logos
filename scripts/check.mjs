#!/usr/bin/env node
// Checks the logos of this repository. Fails with the list of what is wrong.
//
//   node scripts/check.mjs                  every brand, files and meta.json only
//   node scripts/check.mjs --render         also draws each file on its page and refuses one that cannot be seen
//   node scripts/check.mjs --render a b     only the brands a and b
import { existsSync } from 'node:fs';
import { readdir, readFile, stat } from 'node:fs/promises';
import { optimize } from 'svgo';

const root = new URL('../', import.meta.url);
const logos = new URL('logos/', root);
const args = process.argv.slice(2);
const render = args.includes('--render');
const only = args.filter((a) => !a.startsWith('--'));

const CATEGORIES = ['lab', 'provider', 'gateway', 'model', 'agent', 'app'];
const FILE = /^(mark|wordmark|lockup)-(light|dark|black|white)\.svg$/;
const MAX_BYTES = 150_000;
// What meta.json may hold, for the brand and for each of its files.
const BRAND_FIELDS = ['slug', 'name', 'category', 'categories', 'maker', 'website', 'color', 'aliases', 'version', 'versions', 'files'];
const FILE_FIELDS = ['licence'];
const FORBIDDEN = [
  [/<script[\s>]/i, 'holds a script'],
  [/\son[a-z]+\s*=/i, 'holds an event handler'],
  [/javascript:/i, 'holds a javascript: link'],
  [/<image[\s>]/i, 'embeds a bitmap image'],
  [/<foreignObject[\s>]/i, 'embeds HTML'],
  [/<text[\s>]/i, 'writes text with a font'],
  [/@import|@font-face/i, 'loads a stylesheet or a font'],
  [/(?:href|src)\s*=\s*["']\s*(?:https?:)?\/\//i, 'links to an outside file'],
  [/url\(\s*["']?\s*(?:https?:)?\/\//i, 'loads an outside file'],
  [/prefers-color-scheme/i, 'changes with the system theme'],
];

const problems = [];
const slugs = (await readdir(logos, { withFileTypes: true })).filter((d) => d.isDirectory()).map((d) => d.name).sort();
const wanted = only.length ? slugs.filter((s) => only.includes(s)) : slugs;
for (const missing of only.filter((s) => !slugs.includes(s))) problems.push(`${missing}: no such folder in logos/`);

const checkSvg = async (slug, dir, name) => {
  const where = `${slug}/${name}`;
  const svg = await readFile(new URL(name, dir), 'utf8');
  if (svg.length > MAX_BYTES) problems.push(`${where}: weighs ${Math.round(svg.length / 1000)} kB, over ${MAX_BYTES / 1000} kB`);
  try {
    optimize(svg, { plugins: [] });
  } catch (e) {
    problems.push(`${where}: is not valid SVG`);
    return null;
  }
  const open = /<svg\b[^>]*>/i.exec(svg)?.[0];
  if (!open) { problems.push(`${where}: has no <svg> element`); return null; }
  const box = /\bviewBox\s*=\s*["']([^"']+)["']/i.exec(open)?.[1].trim().split(/[\s,]+/).map(Number);
  if (!box || box.length !== 4 || !(box[2] > 0) || !(box[3] > 0)) problems.push(`${where}: has no usable viewBox`);
  for (const [pattern, what] of FORBIDDEN) if (pattern.test(svg)) problems.push(`${where}: ${what}`);
  if (!/<(path|rect|circle|ellipse|polygon|polyline|line)\b/i.test(svg)) problems.push(`${where}: draws nothing`);
  return svg;
};

const toRender = [];
for (const slug of wanted) {
  const dir = new URL(`${slug}/`, logos);
  let meta;
  try {
    meta = JSON.parse(await readFile(new URL('meta.json', dir), 'utf8'));
  } catch (e) {
    problems.push(`${slug}: meta.json is missing or is not JSON`);
    continue;
  }
  if (!/^[a-z0-9][a-z0-9-]*$/.test(slug)) problems.push(`${slug}: the folder name must be lowercase letters, digits and hyphens`);
  if (meta.slug !== slug) problems.push(`${slug}: meta.json says slug "${meta.slug}"`);
  if (typeof meta.name !== 'string' || !meta.name.trim()) problems.push(`${slug}: meta.json has no name`);
  if (!CATEGORIES.includes(meta.category)) problems.push(`${slug}: unknown category "${meta.category}"`);
  for (const extra of meta.categories ?? []) if (!CATEGORIES.includes(extra)) problems.push(`${slug}: unknown category "${extra}" in categories`);
  if (meta.website !== null && !/^https?:\/\/[^\s]+$/.test(meta.website ?? '')) problems.push(`${slug}: website is not a link`);
  if (!Array.isArray(meta.aliases)) problems.push(`${slug}: aliases is not a list`);
  else if (meta.aliases.some((alias) => typeof alias !== 'string' || !alias.trim())) problems.push(`${slug}: an alias is empty`);
  if (meta.maker !== undefined && (meta.maker === slug || !existsSync(new URL(`../logos/${meta.maker}/meta.json`, import.meta.url)))) problems.push(`${slug}: maker "${meta.maker}" is not another brand of this repository`);
  if (!Number.isInteger(meta.version) || meta.version < 1) problems.push(`${slug}: version is not a whole number`);
  if (!Array.isArray(meta.versions) || meta.versions.at(-1)?.version !== meta.version) problems.push(`${slug}: versions does not end with version ${meta.version}`);

  for (const field of Object.keys(meta)) if (!BRAND_FIELDS.includes(field)) problems.push(`${slug}: meta.json has an unknown field "${field}"`);

  const listed = Object.keys(meta.files ?? {}).sort();
  const onDisk = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      const n = /^v(\d+)$/.exec(entry.name)?.[1];
      if (!n || Number(n) >= meta.version) problems.push(`${slug}/${entry.name}: only folders of earlier versions (v1, v2…) belong here`);
      else for (const old of await readdir(new URL(`${entry.name}/`, dir))) {
        if (FILE.test(old)) await checkSvg(slug, new URL(`${entry.name}/`, dir), old);
        else if (old.endsWith('.png') && FILE.test(old.replace(/\.png$/, '.svg'))) continue; // drawn from the SVG by build-png.mjs
        else problems.push(`${slug}/${entry.name}/${old}: unexpected file`);
      }
    } else if (entry.name.endsWith('.svg')) onDisk.push(entry.name);
    else if (entry.name.endsWith('.png') && FILE.test(entry.name.replace(/\.png$/, '.svg'))) continue; // drawn from the SVG by build-png.mjs
    else if (entry.name !== 'meta.json') problems.push(`${slug}/${entry.name}: unexpected file`);
  }
  onDisk.sort();
  for (const name of onDisk) if (!listed.includes(name)) problems.push(`${slug}/${name}: not listed in meta.json`);
  for (const name of listed) if (!onDisk.includes(name)) problems.push(`${slug}/${name}: listed in meta.json but missing`);
  if (!onDisk.some((n) => n.endsWith('-light.svg'))) problems.push(`${slug}: has no logo for a light page`);
  for (const name of onDisk) {
    const m = FILE.exec(name);
    if (!m) { problems.push(`${slug}/${name}: the name must be <mark|wordmark|lockup>-<light|dark|black|white>.svg`); continue; }
    if (m[2] !== 'light' && !onDisk.includes(`${m[1]}-light.svg`)) problems.push(`${slug}/${name}: there is no ${m[1]}-light.svg beside it`);
    for (const field of Object.keys(meta.files[name] ?? {})) if (!FILE_FIELDS.includes(field)) problems.push(`${slug}/${name}: meta.json has an unknown field "${field}"`);
    const svg = await checkSvg(slug, dir, name);
    if (svg && render && (m[2] === 'light' || m[2] === 'dark')) {
      toRender.push({ where: `${slug}/${name}`, svg, page: m[2] });
      // Without a dark file, the light one is what a dark page gets.
      if (m[2] === 'light' && !onDisk.includes(`${m[1]}-dark.svg`)) toRender.push({ where: `${slug}/${name}`, svg, page: 'dark', fallback: true });
    }
  }
  await stat(dir);
}

if (render && toRender.length) {
  const { chromium } = await import('playwright');
  const { PNG } = await import('pngjs');
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 260, height: 260 } });
  const BG = { light: [255, 255, 255], dark: [13, 17, 23] };
  const lum = ([r, g, b]) => {
    const f = (v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
  };
  for (const item of toRender) {
    const bg = BG[item.page];
    await page.setContent(`<body style="margin:0;background:rgb(${bg.join(',')})"><img id="i" style="display:block;width:240px;height:240px;margin:10px;object-fit:contain" src="data:image/svg+xml;base64,${Buffer.from(item.svg).toString('base64')}"></body>`);
    const loaded = await page.evaluate(() => { const i = document.getElementById('i'); return i.decode().then(() => i.naturalWidth > 0, () => false); });
    if (!loaded) { problems.push(`${item.where}: a browser cannot draw it`); continue; }
    const png = PNG.sync.read(await page.screenshot());
    const base = lum(bg);
    let ink = 0;
    let readable = 0;
    for (let i = 0; i < png.data.length; i += 4) {
      const px = [png.data[i], png.data[i + 1], png.data[i + 2]];
      if (Math.abs(px[0] - bg[0]) + Math.abs(px[1] - bg[1]) + Math.abs(px[2] - bg[2]) < 12) continue;
      ink++;
      const l = lum(px);
      // A bright brand colour stays the brand's choice on white; near-black ink on a dark page is lost.
      if ((Math.max(l, base) + 0.05) / (Math.min(l, base) + 0.05) >= (item.page === 'dark' ? 1.45 : 1.12)) readable++;
    }
    const total = png.data.length / 4;
    if (ink / total < 0.002) problems.push(`${item.where}: shows nothing on a ${item.page} page`);
    else if (readable / ink < 0.35) {
      problems.push(item.fallback
        ? `${item.where}: cannot be read on a dark page, and the brand has no dark file`
        : `${item.where}: cannot be read on a ${item.page} page`);
    }
  }
  await browser.close();
}

if (problems.length) {
  console.error(problems.map((p) => `- ${p}`).join('\n'));
  console.error(`\n${problems.length} ${problems.length === 1 ? 'problem' : 'problems'} in ${wanted.length} brands`);
  process.exit(1);
}
console.log(`${wanted.length} brands checked${render ? `, ${toRender.length} drawings` : ''}: nothing wrong`);
