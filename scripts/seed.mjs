#!/usr/bin/env node
// Builds data/brands.json, the list of brands this repository means to cover.
// Sources: the Lobe Icons table of contents, the models.dev provider list,
// data/extra.json (brands neither source has) and data/overrides.json.
import { readFile, writeFile } from 'node:fs/promises';

const LOBE_TOC = 'https://raw.githubusercontent.com/lobehub/lobe-icons/master/src/toc.json';
const MODELS_DEV = 'https://models.dev/api.json';
const root = new URL('../', import.meta.url);

const norm = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
const json = async (url) => {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url} answered ${res.status}`);
  return res.json();
};
const local = async (path) => JSON.parse(await readFile(new URL(path, root), 'utf8'));
const site = (url) => {
  try {
    return new URL(url).origin;
  } catch {
    return null;
  }
};

const [toc, modelsDev, extra, overrides] = await Promise.all([
  json(LOBE_TOC),
  json(MODELS_DEV),
  local('data/extra.json'),
  local('data/overrides.json'),
]);

const brands = new Map();
const exclude = new Set(overrides.exclude);
const LOBE_CATEGORY = { provider: 'provider', model: 'model', application: 'app' };

for (const icon of toc) {
  const slug = icon.id.toLowerCase();
  if (exclude.has(slug)) continue;
  let category = LOBE_CATEGORY[icon.group] ?? 'app';
  if (overrides.agent.includes(slug)) category = 'agent';
  if (overrides.gateway.includes(slug)) category = 'gateway';
  if (overrides.lab.includes(slug)) category = 'lab';
  brands.set(norm(slug), {
    slug,
    name: icon.fullTitle || icon.title,
    category,
    website: /^https?:/.test(icon.desc) ? icon.desc : null,
    wave: 1,
    sources: { lobe: icon.id },
  });
}

for (const brand of extra) {
  const key = norm(brand.slug);
  if (brands.has(key)) throw new Error(`data/extra.json repeats "${brand.slug}", which Lobe Icons already lists`);
  brands.set(key, { ...brand, wave: 1, sources: {} });
}

for (const [id, provider] of Object.entries(modelsDev)) {
  const known = brands.get(norm(id)) ?? brands.get(norm(provider.name ?? ''));
  if (known) {
    known.sources.modelsDev = id;
    continue;
  }
  brands.set(norm(id), {
    slug: id,
    name: provider.name ?? id,
    category: 'provider',
    website: site(provider.doc),
    wave: 2,
    sources: { modelsDev: id },
  });
}

const list = [...brands.values()].sort((a, b) => a.slug.localeCompare(b.slug));
await writeFile(new URL('data/brands.json', root), JSON.stringify(list, null, 2) + '\n');

const count = (key) => list.reduce((acc, b) => ({ ...acc, [b[key]]: (acc[b[key]] ?? 0) + 1 }), {});
console.log(`${list.length} brands`, count('category'), 'waves', count('wave'));
