#!/usr/bin/env node
// Opens a "Logo wanted" issue for every brand whose logo could not be taken, unless one is
// already open, and writes the link of each issue into the results sent back to the registry.
// A site that could not be reached gets no issue: it is tried again a few days later.
//
//   node scripts/ci/issues.mjs report.json results.json
//   node scripts/ci/issues.mjs --close        closes the issues of brands that now have a logo
import { readFile, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';

const LABEL = 'logo wanted';
const root = new URL('../../', import.meta.url);
const gh = (...args) => {
  const run = spawnSync('gh', args, { encoding: 'utf8' });
  if (run.status !== 0) throw new Error(run.stderr.trim().split('\n')[0]);
  return run.stdout.trim();
};
const open = () => JSON.parse(gh('issue', 'list', '--label', LABEL, '--state', 'open', '--limit', '500', '--json', 'number,url,body'))
  .map((i) => ({ ...i, slug: /<!-- slug: ([a-z0-9-]+) -->/.exec(i.body ?? '')?.[1] }));

if (process.argv[2] === '--close') {
  const index = JSON.parse(await readFile(new URL('index.json', root), 'utf8'));
  const live = new Set(index.map((b) => b.slug));
  for (const issue of open()) {
    if (!issue.slug || !live.has(issue.slug)) continue;
    gh('issue', 'close', String(issue.number), '--comment', `The logo is in the repository: \`logos/${issue.slug}/\`.`);
    console.log(`closed #${issue.number} (${issue.slug})`);
  }
  process.exit(0);
}

const [reportPath, resultsPath] = process.argv.slice(2);
const report = JSON.parse(await readFile(reportPath, 'utf8'));
const payload = JSON.parse(await readFile(resultsPath, 'utf8'));
const refused = report.filter((r) => !r.ok && !r.skipped && !/^Site unreachable/.test(r.reason ?? ''));
let opened = 0;
if (refused.length) {
  gh('label', 'create', LABEL, '--color', 'D93F0B', '--description', 'A brand whose logo could not be taken from its website', '--force');
  const known = open();
  for (const r of refused) {
    let url = known.find((i) => i.slug === r.slug)?.url;
    if (!url) {
      const brand = (payload.brands ?? []).find((b) => b.slug === r.slug) ?? {};
      const body = [
        `The logo of ${r.name} could not be taken from its website${brand.website ? ` (${brand.website})` : ''}.`,
        `Reason: ${r.reason}.`,
        '### What is needed',
        "The brand's own logo as SVG, from its press kit, its brand page or its designers: the symbol alone, the name in its lettering, and the full logo, each for a light page and, when the brand draws one, for a dark page. A shape the brand does not draw is left out.",
        '### How to add it',
        `Put the files in \`logos/${r.slug}/\`, named \`mark-light.svg\`, \`wordmark-light.svg\`, \`lockup-light.svg\` and the same with \`-dark\`, with a \`meta.json\` like the one of a neighbouring brand. \`npm run check -- --render ${r.slug}\` says whether the files are right. [CONTRIBUTING.md](../blob/main/CONTRIBUTING.md) has the details.`,
        'This issue closes by itself when the logo is in the repository.',
        `<!-- slug: ${r.slug} -->`,
      ].join('\n\n');
      url = gh('issue', 'create', '--title', `Logo wanted: ${r.name}`, '--label', LABEL, '--body', body);
      opened++;
      console.log(`opened ${url} (${r.slug})`);
    }
    const result = payload.results.find((x) => x.slug === r.slug);
    if (result) result.issueUrl = url;
  }
}
payload.run.issues = opened;
delete payload.brands;
await writeFile(resultsPath, JSON.stringify(payload) + '\n');
