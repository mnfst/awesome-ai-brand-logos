#!/usr/bin/env node
// Draws a PNG next to every SVG of logos/: same name, transparent background,
// 256 px high and at most 1024 px wide.
//   node scripts/build-png.mjs            the PNG files that are missing
//   node scripts/build-png.mjs --all      every PNG again
//   node scripts/build-png.mjs a.svg ...  these files again, plus the missing ones
// A PNG whose SVG is gone is deleted.
import { readdir, readFile, writeFile, rm, access } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const root = fileURLToPath(new URL('../', import.meta.url));
const logos = join(root, 'logos');
const args = process.argv.slice(2);
const all = args.includes('--all');
const asked = new Set(args.filter((a) => a.endsWith('.svg')).map((a) => resolve(root, a)));
const HEIGHT = 256;
const MAX_WIDTH = 1024;

const walk = async (dir) => {
  const out = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...(await walk(path)));
    else out.push(path);
  }
  return out;
};
const exists = (path) => access(path).then(() => true, () => false);

const files = await walk(logos);
const svgs = files.filter((f) => f.endsWith('.svg'));
let removed = 0;
for (const png of files.filter((f) => f.endsWith('.png'))) {
  if (!svgs.includes(png.replace(/\.png$/, '.svg'))) { await rm(png); removed++; }
}

const todo = [];
for (const svg of svgs) {
  if (all || asked.has(svg) || !(await exists(svg.replace(/\.svg$/, '.png')))) todo.push(svg);
}

let drawn = 0;
const failed = [];
if (todo.length) {
  const browser = await chromium.launch();
  const page = await browser.newPage({ deviceScaleFactor: 1 });
  for (const svg of todo) {
    try {
      const data = (await readFile(svg)).toString('base64');
      await page.setContent(`<body style="margin:0;background:transparent"><img id="i" src="data:image/svg+xml;base64,${data}"></body>`);
      const size = await page.evaluate(async () => {
        const img = document.getElementById('i');
        await img.decode();
        return { w: img.naturalWidth, h: img.naturalHeight };
      });
      if (!size.w || !size.h) throw new Error('no size');
      const scale = Math.min(HEIGHT / size.h, MAX_WIDTH / size.w);
      const w = Math.max(1, Math.round(size.w * scale));
      const h = Math.max(1, Math.round(size.h * scale));
      await page.setViewportSize({ width: w, height: h });
      await page.evaluate(([w, h]) => {
        const img = document.getElementById('i');
        img.style.cssText = `display:block;width:${w}px;height:${h}px`;
      }, [w, h]);
      const png = await page.screenshot({ omitBackground: true, clip: { x: 0, y: 0, width: w, height: h } });
      await writeFile(svg.replace(/\.svg$/, '.png'), png);
      drawn++;
    } catch (error) {
      failed.push(`${svg.slice(logos.length + 1)}: ${error.message.split('\n')[0]}`);
    }
  }
  await browser.close();
}
console.log(`PNG: ${drawn} drawn, ${removed} removed, ${svgs.length} SVG files`);
if (failed.length) { console.error(failed.join('\n')); process.exit(1); }
