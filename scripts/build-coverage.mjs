#!/usr/bin/env node
// Writes COVERAGE.md: for each category, how many brands have a logo here and which brands
// still wait for one, each with its "Logo wanted" issue when it has one.
//
// The brands that have a logo come from index.json. The brands that wait come from the
// registry, read through QUEUE_URL (mode "list"). Without QUEUE_URL the file is left as it is.
//
//   QUEUE_URL=... node scripts/build-coverage.mjs
import { readFile, writeFile } from 'node:fs/promises';

const root = new URL('../', import.meta.url);
const SECTIONS = [
  ['lab', 'Labs'],
  ['provider', 'Providers'],
  ['gateway', 'Gateways'],
  ['model', 'Models'],
  ['agent', 'Agents'],
  ['app', 'Apps and tools'],
];
// What each registry status means for a brand that has no logo here.
const STATE = {
  QUALIFIED: 'Not tried yet',
  NEW: 'Not tried yet',
  LOGO_FOUND: 'Pull request open',
  PR_OPEN: 'Pull request open',
  NO_LOGO: 'Logo wanted',
  OUTDATED: 'Logo wanted',
};

if (!process.env.QUEUE_URL) {
  console.log('COVERAGE.md: no QUEUE_URL, left as it is');
  process.exit(0);
}
const answer = await fetch(`${process.env.QUEUE_URL}?mode=list`, { signal: AbortSignal.timeout(180_000) });
if (!answer.ok) throw new Error(`The registry answered ${answer.status}`);
const registry = (await answer.json()).brands;
if (!Array.isArray(registry) || registry.length === 0) throw new Error('The registry returned no brand');

const index = JSON.parse(await readFile(new URL('index.json', root), 'utf8'));
const live = new Set(index.map((b) => b.slug));
const byName = (a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' });
const waiting = registry.filter((b) => !live.has(b.slug) && STATE[b.status]).toSorted(byName);

const issueLink = (url) => (url ? `[#${url.split('/').pop()}](${url})` : '');
const site = (b) => (b.website ? `[${b.name}](${b.website})` : b.name);
const rows = SECTIONS.map(([category, title]) => {
  const ready = index.filter((b) => b.categories.includes(category));
  const wait = waiting.filter((b) => b.category === category);
  return { category, title, ready, wait, issues: wait.filter((b) => b.issue).length };
});
const sum = (key) => rows.reduce((n, r) => n + (typeof r[key] === 'number' ? r[key] : r[key].length), 0);

const lines = [
  '# Coverage',
  '',
  'Which brands have a logo in this repository and which still wait for one. This file is rebuilt after every merge.',
  '',
  `**${index.length} brands are ready to use. ${waiting.length} wait for a logo, ${waiting.filter((b) => b.issue).length} of them with an open issue.**`,
  '',
  '| Category | Ready | Waiting | With an issue |',
  '| --- | ---: | ---: | ---: |',
  ...rows.map((r) => `| [${r.title}](#${r.title.toLowerCase().replaceAll(' ', '-')}) | ${r.ready.length} | ${r.wait.length} | ${r.issues} |`),
  `| **All brands** | **${index.length}** | **${waiting.length}** | **${sum('issues')}** |`,
  '',
  'A brand filed under two categories counts as ready in both, so the Ready column adds up to more than the total.',
  '',
  'Not tried yet: the brand is in the queue. Logo wanted: its logo could not be taken and an issue says why. Pull request open: its logo waits for a merge.',
];
for (const r of rows) {
  lines.push('', `## ${r.title}`, '', `${r.ready.length} ready, ${r.wait.length} waiting.`);
  if (r.wait.length === 0) continue;
  lines.push('', '| Brand | State | Issue | Reason |', '| --- | --- | --- | --- |');
  for (const b of r.wait) {
    const reason = b.status === 'NO_LOGO' ? (b.blocker ?? '').replaceAll('|', '/').replace(/\s+/g, ' ') : '';
    lines.push(`| ${site(b)} | ${STATE[b.status]} | ${issueLink(b.issue)} | ${reason} |`);
  }
}
await writeFile(new URL('COVERAGE.md', root), `${lines.join('\n')}\n`);
// The same list for the website, which shows these brands as locked tiles.
const wanted = waiting.map((b) => ({ slug: b.slug, name: b.name, category: b.category, website: b.website ?? null, state: STATE[b.status], issue: b.issue ?? null }));
await writeFile(new URL('waiting.json', root), `${JSON.stringify(wanted, null, 2)}\n`);
console.log(`COVERAGE.md: ${index.length} ready, ${waiting.length} waiting`);
