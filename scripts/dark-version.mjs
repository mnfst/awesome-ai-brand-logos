#!/usr/bin/env node
// Gives a brand a file for dark pages when its light file has black parts that vanish there.
// Only near-black ink is repainted white; every colour stays. meta.json records the file as adapted.
//
//   node scripts/dark-version.mjs aws meta together
import { readFile, writeFile, readdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { optimize } from 'svgo';
import { adaptLogo } from './acquire/in-page.js';

const logos = new URL('../logos/', import.meta.url);
const browser = await chromium.launch();
const page = await browser.newPage();
await page.setContent('<body style="margin:0"></body>');
for (const slug of process.argv.slice(2)) {
  const dir = new URL(`${slug}/`, logos);
  const meta = JSON.parse(await readFile(new URL('meta.json', dir), 'utf8'));
  const files = await readdir(dir);
  const made = [];
  for (const shape of ['mark', 'wordmark', 'lockup']) {
    if (!files.includes(`${shape}-light.svg`) || files.includes(`${shape}-dark.svg`)) continue;
    const light = await readFile(new URL(`${shape}-light.svg`, dir), 'utf8');
    const adapted = await page.evaluate(adaptLogo, { markup: light.slice(light.search(/<svg[\s>]/i)), page: 'dark' });
    if (adapted.changed === 0) continue;
    const dark = optimize(adapted.markup, { multipass: true, plugins: ['preset-default', 'removeDimensions'] }).data;
    await writeFile(new URL(`${shape}-dark.svg`, dir), dark + '\n');
    meta.files[`${shape}-dark.svg`] = { ...meta.files[`${shape}-light.svg`], adapted: 'Black parts repainted white for a dark page' };
    made.push(`${shape}-dark.svg`);
  }
  if (made.length) {
    meta.files = Object.fromEntries(Object.keys(meta.files).sort().map((k) => [k, meta.files[k]]));
    await writeFile(new URL('meta.json', dir), JSON.stringify(meta, null, 2) + '\n');
  }
  console.log(`${slug}: ${made.length ? made.join(', ') : 'nothing to repaint'}`);
}
await browser.close();
