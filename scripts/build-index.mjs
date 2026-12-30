#!/usr/bin/env node
// Builds index.json, the catalogue of the logos this repository serves,
// from every logos/<slug>/meta.json. Never edit index.json by hand.
import { readdir, readFile, writeFile } from 'node:fs/promises';

const root = new URL('../', import.meta.url);
const logos = new URL('logos/', root);
const entries = [];

// The files of each former logo: [{ version, since, files }].
async function former(slug, meta) {
  const list = [];
  for (const { version, since } of meta.versions ?? []) {
    if (version === meta.version) continue;
    const files = await readdir(new URL(`${slug}/v${version}/`, logos)).catch(() => []);
    const svg = files.filter((name) => name.endsWith('.svg')).sort();
    if (svg.length) list.push({ version, since: since ?? null, files: svg });
  }
  return list;
}

for (const dirent of await readdir(logos, { withFileTypes: true })) {
  if (!dirent.isDirectory()) continue;
  const meta = JSON.parse(await readFile(new URL(`${dirent.name}/meta.json`, logos), 'utf8'));
  if (meta.slug !== dirent.name) throw new Error(`logos/${dirent.name}/meta.json says slug "${meta.slug}"`);
  const files = Object.keys(meta.files).sort();
  const has = (name) => files.includes(name);
  // For each shape, the file to show on a light page and on a dark page.
  // A brand that draws one version only gets it on both.
  const light = {};
  const dark = {};
  for (const shape of ['mark', 'wordmark', 'lockup']) {
    if (!has(`${shape}-light.svg`)) continue;
    light[shape] = `${shape}-light.svg`;
    dark[shape] = has(`${shape}-dark.svg`) ? `${shape}-dark.svg` : light[shape];
  }
  const first = ['mark', 'lockup', 'wordmark'].find((shape) => light[shape]);
  if (!first) throw new Error(`logos/${dirent.name} has no logo for a light page`);
  entries.push({
    slug: meta.slug,
    name: meta.name,
    category: meta.category,
    // Every category the brand belongs to, its main one first.
    categories: [meta.category, ...(meta.categories ?? []).filter((c) => c !== meta.category)],
    // The brand that makes this one, when that brand is on file: OpenAI for Sora, LangChain for LangGraph.
    maker: meta.maker ?? null,
    website: meta.website,
    aliases: meta.aliases,
    version: meta.version,
    // Former logos, each in its folder v<N>, oldest first.
    former: await former(dirent.name, meta),
    // The logo to show when one is enough: the mark, or the full logo when the brand has no mark.
    default: { light: light[first], dark: dark[first] },
    light,
    dark,
    files,
  });
}

entries.sort((a, b) => a.slug.localeCompare(b.slug));
await writeFile(new URL('index.json', root), JSON.stringify(entries, null, 2) + '\n');
console.log(`index.json: ${entries.length} brands`);
