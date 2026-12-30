#!/usr/bin/env node
// Reads the report of scripts/acquire.mjs and writes what the "Take new logos" workflow needs:
// the title and text of the pull request, and the results to send back to the registry.
//
//   node scripts/ci/pull-request.mjs report.json --sha <commit> --out <dir> [--pr <url>] [--update]
import { readFile, writeFile, mkdir } from 'node:fs/promises';

const args = process.argv.slice(2);
const flag = (name) => {
  const i = args.indexOf(`--${name}`);
  return i === -1 ? null : (args[i + 1] ?? '');
};
const report = JSON.parse(await readFile(args[0], 'utf8'));
const repo = process.env.GITHUB_REPOSITORY ?? 'mnfst/awesome-llm-provider-logos';
const sha = flag('sha') ?? 'main';
const out = flag('out') ?? '.';
const update = args.includes('--update');
const root = new URL('../../', import.meta.url);

const taken = report.filter((r) => r.ok);
const filed = report.filter((r) => !r.ok && r.skipped);
const refused = report.filter((r) => !r.ok && !r.skipped);

const names = taken.map((r) => r.name);
const shown = names.slice(0, 4).join(', ') + (names.length > 4 ? ` and ${names.length - 4} more` : '');
const onlyAdded = update && taken.every((r) => r.kind === 'added');
const title = `${onlyAdded ? 'Complete' : update ? 'Update' : 'Add'} ${names.length === 1 ? 'the logo of' : 'the logos of'} ${shown}`;

const sections = [];
for (const r of taken) {
  const meta = JSON.parse(await readFile(new URL(`logos/${r.slug}/meta.json`, root), 'utf8'));
  const adapted = Object.entries(meta.files).filter(([, f]) => f.adapted).map(([name]) => `\`${name}\``);
  const lines = [
    `### ${r.name}`,
    '',
    `Taken from ${r.source}. Files: ${r.files.map((f) => `\`${f}\``).join(', ')}.`,
  ];
  for (const f of r.fromLibraries ?? []) {
    const what = f.shape === 'lockup' ? 'full logo' : f.shape === 'wordmark' ? 'name' : 'mark';
    if (f.official) lines.push('', `The ${what} comes from the brand's own ${f.library === 'press page' ? 'press or brand page' : 'GitHub'}: ${f.page}.`);
    else lines.push('', `The ${what} comes from ${f.library}, not from the brand's website: ${f.page}${f.licence ? ` (${f.licence})` : ''}. Check it against the website: a library can hold an old logo.`);
  }
  if (r.siteRefusal) lines.push('', `Nothing taken from the website: ${r.siteRefusal}.`);
  if (r.markFromFavicon) lines.push('', 'The mark is the SVG favicon of the site: the header shows no symbol alone.');
  if (adapted.length) lines.push('', `Repainted in black or white to stay readable, not drawn that way by the site: ${adapted.join(', ')}.`);
  for (const note of r.notes ?? []) lines.push('', note);
  if (r.changed) lines.push('', `Previous logo kept as version ${r.changed.previous} in \`logos/${r.slug}/v${r.changed.previous}/\`.`);
  lines.push('', `![${r.name}](https://github.com/${repo}/blob/${sha}/.github/previews/${r.slug}.png?raw=true)`);
  sections.push(lines.join('\n'));
}
const body = [
  update
    ? 'A new look at the websites of brands already filed here. A brand whose site shows another logo gets it as a new version, and the files it had move to a version folder. A brand that lacked a shape its site has, most often the full logo, gets that shape.'
    : `${names.length} ${names.length === 1 ? 'logo' : 'logos'} taken from the ${names.length === 1 ? "brand's own website" : "brands' own websites"} by \`scripts/acquire.mjs\`, or from a logo library when the website gives none.`,
  'Each picture shows the files on a light and on a dark page. Check that each one is the logo of the brand, whole and not cropped, before merging.',
  ...sections,
];
if (refused.length) {
  body.push(`### No logo taken\n\n${refused.map((r) => `- ${r.name}: ${r.reason}`).join('\n')}`);
}

const pr = flag('pr');
const results = [
  ...taken.map((r) => ({ slug: r.slug, status: update ? 'OUTDATED' : 'PR_OPEN', ...(pr ? { prUrl: pr } : {}) })),
  ...filed.map((r) => ({ slug: r.slug, status: 'LIVE' })),
  ...(update ? [] : refused.map((r) => ({ slug: r.slug, status: 'NO_LOGO', reason: r.reason }))),
];

await mkdir(out, { recursive: true });
await writeFile(`${out}/title.txt`, title + '\n');
await writeFile(`${out}/body.md`, body.join('\n\n') + '\n');
const brands = report.map((r) => ({ slug: r.slug, website: r.website ?? null }));
await writeFile(`${out}/results.json`, JSON.stringify({ results, brands, touch: update, run: { kind: update ? 'update' : 'new', taken: taken.length, refused: refused.length, prUrl: pr ?? null } }) + '\n');
console.log(`${taken.length} taken, ${refused.length} refused, ${filed.length} already filed`);
