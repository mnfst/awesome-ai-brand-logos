#!/usr/bin/env node
// Builds index.json, the catalogue of the logos this repository serves,
// from every logos/<slug>/meta.json. Never edit index.json by hand.
import { readdir, readFile, writeFile } from 'node:fs/promises';

const root = new URL('../', import.meta.url);
const logos = new URL('logos/', root);
const entries = [];

for (const dirent of await readdir(logos, { withFileTypes: true })) {
  if (!dirent.isDirectory()) continue;
  const meta = JSON.parse(await readFile(new URL(`${dirent.name}/meta.json`, logos), 'utf8'));
  if (meta.slug !== dirent.name) throw new Error(`logos/${dirent.name}/meta.json says slug "${meta.slug}"`);
  entries.push({
    slug: meta.slug,
    name: meta.name,
    category: meta.category,
    website: meta.website,
    color: meta.color,
    aliases: meta.aliases,
    version: meta.version,
    files: Object.keys(meta.files).sort(),
  });
}

entries.sort((a, b) => a.slug.localeCompare(b.slug));
await writeFile(new URL('index.json', root), JSON.stringify(entries, null, 2) + '\n');
console.log(`index.json: ${entries.length} brands`);
