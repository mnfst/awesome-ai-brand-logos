#!/usr/bin/env node
// Closes the "Logo wanted" issue of every brand that now has a logo in the repository.
//
//   node scripts/ci/close-issues.mjs
import { readFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';

const LABEL = 'logo wanted';
const root = new URL('../../', import.meta.url);
const gh = (...args) => {
  const run = spawnSync('gh', args, { encoding: 'utf8' });
  if (run.status !== 0) throw new Error(run.stderr.trim().split('\n')[0]);
  return run.stdout.trim();
};

const index = JSON.parse(await readFile(new URL('index.json', root), 'utf8'));
const live = new Set(index.map((b) => b.slug));
const open = JSON.parse(gh('issue', 'list', '--label', LABEL, '--state', 'open', '--limit', '500', '--json', 'number,body'));
for (const issue of open) {
  const slug = /<!-- slug: ([a-z0-9-]+) -->/.exec(issue.body ?? '')?.[1];
  if (!slug || !live.has(slug)) continue;
  gh('issue', 'close', String(issue.number), '--comment', `The logo is in the repository: \`logos/${slug}/\`.`);
  console.log(`closed #${issue.number} (${slug})`);
}
