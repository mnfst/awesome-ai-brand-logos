#!/usr/bin/env node
// Looks again at the website of brands already filed here.
// - The site shows another logo than the one taken from it: the files move to logos/<slug>/v<N>/,
//   the new ones take their place and the version goes up.
// - The brand's files came from elsewhere and lack a shape the site has (most often the full logo):
//   that shape is added, nothing else changes.
// - Otherwise nothing is written.
//
//   node scripts/refresh.mjs --queue queue.json --report report.json
import { readFile, writeFile, readdir, mkdir, rename, copyFile, rm, mkdtemp } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { PNG } from 'pngjs';

const root = new URL('../', import.meta.url);
const args = process.argv.slice(2);
const flag = (name) => {
  const i = args.indexOf(`--${name}`);
  return i === -1 ? null : (args[i + 1] ?? '');
};
const queue = JSON.parse(await readFile(flag('queue'), 'utf8'));
const today = new Date().toISOString().slice(0, 10);
const work = await mkdtemp(join(tmpdir(), 'logos-'));

// Take every brand afresh, into a folder outside the repository.
await writeFile(join(work, 'queue.json'), JSON.stringify(queue));
const run = spawnSync('node', [fileURLToPath(new URL('scripts/acquire.mjs', root)), '--queue', join(work, 'queue.json'), '--out', join(work, 'out'), '--report', join(work, 'fresh.json')], { stdio: 'inherit' });
if (run.status !== 0) process.exit(run.status ?? 1);
const fresh = JSON.parse(await readFile(join(work, 'fresh.json'), 'utf8'));

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 180, height: 180 } });
const draw = async (svg) => {
  await page.setContent(`<body style="margin:0;background:#808080"><img id="i" style="display:block;width:160px;height:160px;margin:10px;object-fit:contain" src="data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}"></body>`);
  await page.evaluate(() => document.getElementById('i').decode().catch(() => {}));
  return PNG.sync.read(await page.screenshot()).data;
};
// Share of the picture that differs between two drawings. Two captures of the same logo
// differ by rounding only; another logo differs by far more.
const difference = async (a, b) => {
  const [x, y] = [await draw(a), await draw(b)];
  let n = 0;
  for (let i = 0; i < x.length; i += 4) if (Math.abs(x[i] - y[i]) + Math.abs(x[i + 1] - y[i + 1]) + Math.abs(x[i + 2] - y[i + 2]) > 60) n++;
  return n / (x.length / 4);
};
const svgs = async (dir) => (await readdir(dir)).filter((f) => f.endsWith('.svg')).sort();
const shapeOf = (file) => file.split('-')[0];

const report = [];
for (const result of fresh) {
  const { slug, name } = result;
  const dir = new URL(`logos/${slug}/`, root);
  const quiet = (reason) => report.push({ slug, name, ok: false, skipped: true, reason });
  if (!result.ok) { quiet(result.reason); continue; }
  let meta;
  try { meta = JSON.parse(await readFile(new URL('meta.json', dir), 'utf8')); } catch (e) { quiet('Not filed here'); continue; }
  const from = join(work, 'out', slug);
  const next = JSON.parse(await readFile(join(from, 'meta.json'), 'utf8'));
  const have = await svgs(dir);
  const got = await svgs(from);
  const preview = async () => {
    await mkdir(new URL('.github/previews/', root), { recursive: true });
    await copyFile(join(work, 'out', 'previews', `${slug}.png`), new URL(`.github/previews/${slug}.png`, root));
  };

  // A logo read from another place than last time (the press page instead of the header) is not a
  // new logo of the brand: such a brand only gets the shapes it lacks.
  if (meta.taken && (meta.taken.via ?? 'site') === (next.taken.via ?? 'site')) {
    if (meta.taken.hash === next.taken.hash) { quiet('Same logo'); continue; }
    let worst = 0;
    // Only the logo of the header says whether the brand changed: the full logo, or the mark when
    // the site shows a symbol alone. The other files can come from a favicon or a library.
    const primary = [...got, ...have].filter((f) => shapeOf(f) === 'lockup').length >= 2 && got.some((f) => shapeOf(f) === 'lockup') && have.some((f) => shapeOf(f) === 'lockup') ? 'lockup' : 'mark';
    for (const file of got.filter((f) => have.includes(f) && shapeOf(f) === primary)) {
      worst = Math.max(worst, await difference(await readFile(new URL(file, dir), 'utf8'), await readFile(join(from, file), 'utf8')));
    }
    if (worst < 0.02) { quiet('Same logo'); continue; }
    const old = new URL(`v${meta.version}/`, dir);
    await mkdir(old, { recursive: true });
    for (const file of have) await rename(new URL(file, dir), new URL(file, old));
    for (const file of got) await copyFile(join(from, file), new URL(file, dir));
    const previous = meta.version;
    meta.version = previous + 1;
    meta.versions = [...(meta.versions ?? []), { version: meta.version, since: today }];
    meta.taken = next.taken;
    meta.files = next.files;
    await writeFile(new URL('meta.json', dir), JSON.stringify(meta, null, 2) + '\n');
    await preview();
    report.push({ ...result, kind: 'changed', changed: { previous } });
    continue;
  }

  // Files from another origin: add only what the brand lacks.
  const shapes = new Set(have.map(shapeOf));
  const fresher = new Set(got.map(shapeOf));
  const add = [];
  if (!shapes.has('lockup') && fresher.has('lockup') && (result.lockupHasSymbol || !shapes.has('wordmark'))) add.push('lockup');
  if (!shapes.has('wordmark') && fresher.has('wordmark')) add.push('wordmark');
  if (!shapes.has('mark') && fresher.has('mark')) add.push('mark');
  if (add.length === 0) { quiet('Nothing to add'); continue; }
  const added = got.filter((f) => add.includes(shapeOf(f)));
  for (const file of added) {
    await copyFile(join(from, file), new URL(file, dir));
    meta.files[file] = next.files[file];
  }
  meta.files = Object.fromEntries(Object.keys(meta.files).sort().map((k) => [k, meta.files[k]]));
  await writeFile(new URL('meta.json', dir), JSON.stringify(meta, null, 2) + '\n');
  // The picture shows what was added only.
  const cell = async (file, bg) => `<td style="background:${bg};padding:18px;text-align:center"><img style="height:56px;max-width:260px" src="data:image/svg+xml;base64,${(await readFile(new URL(file, dir))).toString('base64')}"></td>`;
  const rows = [];
  for (const shape of add) {
    const light = `${shape}-light.svg`;
    const dark = added.includes(`${shape}-dark.svg`) ? `${shape}-dark.svg` : light;
    rows.push(`<tr><td style="font:13px system-ui;padding:0 14px;color:#444">${shape}</td>${await cell(light, '#ffffff')}${await cell(dark, '#0d1117')}</tr>`);
  }
  await page.setViewportSize({ width: 900, height: 600 });
  await page.setContent(`<body style="margin:0;background:#f3f4f6"><table id="sheet" style="border-spacing:8px"><tr><td colspan="3" style="font:600 15px system-ui;padding:6px 14px">${name.replace(/</g, '&lt;')}</td></tr>${rows.join('')}</table></body>`);
  await mkdir(new URL('.github/previews/', root), { recursive: true });
  await page.locator('#sheet').screenshot({ path: fileURLToPath(new URL(`.github/previews/${slug}.png`, root)) });
  await page.setViewportSize({ width: 180, height: 180 });
  report.push({ ...result, files: added, kind: 'added', notes: [...(result.notes ?? []), `Added beside the files the brand already had: ${add.join(', ')}.`] });
}
await browser.close();
await rm(work, { recursive: true, force: true });
await writeFile(flag('report'), JSON.stringify(report, null, 2) + '\n');
for (const r of report) console.log(`${r.ok ? r.kind.padEnd(8) : 'same    '} ${r.slug}${r.ok ? ': ' + r.files.join(', ') : ''}`);
