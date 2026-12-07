/* List every Vietnamese unit that needs an English entry in src/i18n/en.json.
     node scripts/i18n-extract.mjs            -> prints untranslated units (exit 1 if any)
     node scripts/i18n-extract.mjs --tsv out  -> also writes all units to out (id<TAB>kind<TAB>source<TAB>vi) */
import { transform } from 'esbuild';
import { readFileSync, writeFileSync, existsSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadHtml, htmlUnits, jsLiterals } from './i18n-lib.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(root, p), 'utf8');
export const PAGES = ['index.html', ...readdirSync(join(root, 'case-studies')).filter((f) => f.endsWith('.html')).sort().map((f) => 'case-studies/' + f)];
export const SCRIPT_FILES = readdirSync(join(root, 'assets/js')).filter((f) => f.endsWith('.js') && !f.endsWith('.min.js')).sort().map((f) => 'assets/js/' + f);

export async function collectUnits() {
  const map = new Map(); // vi -> {kind, sources:Set}
  const add = (vi, kind, src) => { if (!map.has(vi)) map.set(vi, { kind, sources: new Set() }); map.get(vi).sources.add(src); };
  for (const page of PAGES) {
    const $ = loadHtml(read(page));
    for (const u of htmlUnits($)) add(u.vi, u.kind, page);
  }
  for (const f of SCRIPT_FILES) {
    const { code } = await transform(read(f), { minify: true, charset: 'utf8', target: 'es2019', legalComments: 'none' });
    for (const lit of new Set(jsLiterals(code))) add(lit, 'js', f);
  }
  return map;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const units = await collectUnits();
  const dictPath = join(root, 'src/i18n/en.json');
  const dict = existsSync(dictPath) ? JSON.parse(readFileSync(dictPath, 'utf8')) : {};
  const missing = [...units].filter(([vi]) => !dict[vi]);
  const tsvIdx = process.argv.indexOf('--tsv');
  if (tsvIdx > -1) {
    writeFileSync(process.argv[tsvIdx + 1], [...units].map(([vi, m], i) => `${i}\t${m.kind}\t${[...m.sources].join(',')}\t${vi.replace(/\t/g, ' ')}`).join('\n') + '\n');
  }
  const stale = Object.keys(dict).filter((k) => !units.has(k));
  console.log(`${units.size} units, ${missing.length} untranslated, ${stale.length} stale dictionary keys`);
  for (const [vi, m] of missing.slice(0, 80)) console.log(`  [${m.kind}] ${[...m.sources][0]}: ${vi.slice(0, 110)}`);
  if (stale.length) console.log('  stale:', stale.slice(0, 10).map((s) => s.slice(0, 60)));
  process.exitCode = missing.length ? 1 : 0;
}
