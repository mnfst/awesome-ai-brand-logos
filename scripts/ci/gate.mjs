#!/usr/bin/env node
// Runs scripts/check.mjs on every logo just taken. A logo that fails is removed from the
// working tree and written in the report as refused, with what the check said.
//
//   node scripts/ci/gate.mjs report.json
import { readFile, writeFile, rm } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = new URL('../../', import.meta.url);
const path = process.argv[2];
const report = JSON.parse(await readFile(path, 'utf8'));
for (const r of report) {
  if (!r.ok) continue;
  const run = spawnSync('node', [fileURLToPath(new URL('scripts/check.mjs', root)), '--render', r.slug], { encoding: 'utf8' });
  if (run.status === 0) continue;
  const first = run.stderr.split('\n').find((l) => l.startsWith('- ')) ?? '- the check failed';
  // Back to what the repository held before: nothing for a new brand, its files for a brand already filed.
  await rm(new URL(`logos/${r.slug}/`, root), { recursive: true, force: true });
  await rm(new URL(`.github/previews/${r.slug}.png`, root), { force: true });
  spawnSync('git', ['checkout', '-q', 'HEAD', '--', `logos/${r.slug}`, `.github/previews/${r.slug}.png`], { cwd: fileURLToPath(root) });
  r.ok = false;
  if (r.kind) r.skipped = true;
  r.reason = `Taken but refused by the check: ${first.slice(2).replace(`${r.slug}/`, '')}`;
  console.log(`refused ${r.slug}: ${r.reason}`);
}
await writeFile(path, JSON.stringify(report, null, 2) + '\n');
