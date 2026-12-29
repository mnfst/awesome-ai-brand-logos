#!/usr/bin/env node
// Rewrites the logo grid of README.md, between the two LOGOS markers, from index.json.
import { readFile, writeFile } from 'node:fs/promises';

const root = new URL('../', import.meta.url);
const COLUMNS = 6;
const SIZE = 48;
const START = '<!-- LOGOS:START -->';
const END = '<!-- LOGOS:END -->';

const index = JSON.parse(await readFile(new URL('index.json', root), 'utf8'));
const brands = index.toSorted((a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }));

// The grid drops a trailing note such as "(Google)" so that a label stays on one line.
const label = (name) => name.replace(/\s*\([^)]*\)$/, '');

// A brand whose default differs between a light and a dark page gets both.
const cell = (brand) => {
  const dir = `logos/${brand.slug}`;
  const { light, dark } = brand.default;
  const img = `<img src="${dir}/${light}" width="${SIZE}" height="${SIZE}" alt="${brand.name}">`;
  const logo =
    light === dark
      ? img
      : `<picture><source media="(prefers-color-scheme: dark)" srcset="${dir}/${dark}">${img}</picture>`;
  return `<td align="center" width="140"><a href="${dir}">${logo}</a><br><sub>${label(brand.name)}</sub></td>`;
};

const rows = [];
for (let i = 0; i < brands.length; i += COLUMNS) {
  rows.push(`<tr>\n${brands.slice(i, i + COLUMNS).map(cell).join('\n')}\n</tr>`);
}
const grid = `${START}\n<table>\n${rows.join('\n')}\n</table>\n${END}`;

const path = new URL('README.md', root);
const readme = await readFile(path, 'utf8');
const from = readme.indexOf(START);
const to = readme.indexOf(END);
if (from === -1 || to === -1) throw new Error('README.md has no LOGOS markers');
await writeFile(path, readme.slice(0, from) + grid + readme.slice(to + END.length));
console.log(`README.md: ${brands.length} logos`);
