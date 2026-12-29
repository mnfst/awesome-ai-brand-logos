#!/usr/bin/env node
// Imports a brand's logos from Lobe Icons (MIT) into logos/<slug>/.
// Use it when the brand publishes no official kit; meta.json records the origin.
//
//   node scripts/import-lobe.mjs openai anthropic
//   node scripts/import-lobe.mjs --all            every wave 1 brand Lobe Icons has
//   node scripts/import-lobe.mjs --out /tmp/x openai
import { mkdir, readFile, writeFile } from 'node:fs/promises';

const CDN = 'https://cdn.jsdelivr.net/npm/@lobehub/icons-static-svg@latest/icons';
const root = new URL('../', import.meta.url);

const args = process.argv.slice(2);
const outFlag = args.indexOf('--out');
const outDir = outFlag === -1 ? new URL('logos/', root) : new URL(`file://${args[outFlag + 1]}/`);
if (outFlag !== -1) args.splice(outFlag, 2);

const brands = JSON.parse(await readFile(new URL('data/brands.json', root), 'utf8'));
const wanted = args.includes('--all')
  ? brands.filter((b) => b.wave === 1 && b.sources.lobe)
  : args.map((slug) => {
      const brand = brands.find((b) => b.slug === slug);
      if (!brand) throw new Error(`"${slug}" is not in data/brands.json`);
      if (!brand.sources.lobe) throw new Error(`Lobe Icons has no "${slug}"`);
      return brand;
    });
if (wanted.length === 0) throw new Error('Name at least one slug, or pass --all');

const get = async (name) => {
  const res = await fetch(`${CDN}/${name}.svg`);
  return res.ok ? res.text() : null;
};

// Lobe's static SVGs are sized in em and painted with currentColor, which an
// <img> tag draws black. Drop the sizing and paint a fixed colour instead.
const clean = (svg) =>
  svg
    .replace(/ (height|width)="1em"/g, '')
    .replace(/ style="[^"]*"/, '');
const paint = (svg, colour) => clean(svg).replaceAll('currentColor', colour);

// Lobe name -> ours. "text" is the lettering alone, "brand" the mark with the lettering.
const SHAPES = [
  { shape: 'mark', mono: '', colour: '-color' },
  { shape: 'wordmark', mono: '-text', colour: '-text-color' },
  { shape: 'lockup', mono: '-brand', colour: '-brand-color' },
];

const today = new Date().toISOString().slice(0, 10);

for (const brand of wanted) {
  const id = brand.sources.lobe.toLowerCase();
  const files = {};
  for (const { shape, mono, colour } of SHAPES) {
    const monoSvg = await get(id + mono);
    if (!monoSvg) continue;
    files[`${shape}-black.svg`] = { svg: paint(monoSvg, '#000'), from: `${id}${mono}.svg` };
    files[`${shape}-white.svg`] = { svg: paint(monoSvg, '#fff'), from: `${id}${mono}.svg` };
    const colourSvg = await get(id + colour);
    if (colourSvg) {
      files[`${shape}-color.svg`] = { svg: clean(colourSvg), from: `${id}${colour}.svg` };
    }
  }
  if (!files['mark-black.svg']) {
    console.warn(`skip ${brand.slug}: Lobe Icons serves no ${id}.svg`);
    continue;
  }

  // Files are named by use. A colour logo is the one for a light page, and the black and white
  // drawings stay beside it; without colour, black is for a light page and white for a dark one.
  for (const { shape } of SHAPES) {
    const move = (from, to) => {
      if (!files[`${shape}-${from}.svg`]) return;
      files[`${shape}-${to}.svg`] = files[`${shape}-${from}.svg`];
      delete files[`${shape}-${from}.svg`];
    };
    if (files[`${shape}-color.svg`]) move('color', 'light');
    else {
      move('black', 'light');
      move('white', 'dark');
    }
  }

  const dir = new URL(`${brand.slug}/`, outDir);
  await mkdir(dir, { recursive: true });
  for (const [name, file] of Object.entries(files)) await writeFile(new URL(name, dir), file.svg);

  const meta = {
    slug: brand.slug,
    name: brand.name,
    category: brand.category,
    website: brand.website,
    aliases: [],
    version: 1,
    versions: [{ version: 1, since: today }],
    files: Object.fromEntries(
      Object.entries(files).map(([name, file]) => [
        name,
        {
          origin: 'lobe-icons',
          license: 'MIT',
          source: `https://github.com/lobehub/lobe-icons (${file.from})`,
        },
      ]),
    ),
  };
  await writeFile(new URL('meta.json', dir), JSON.stringify(meta, null, 2) + '\n');
  console.log(`${brand.slug}: ${Object.keys(files).length} files`);
}
