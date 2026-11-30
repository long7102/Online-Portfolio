/* Build: `npm install && npm run build`
   - assets/js/app.min.js      <- one bundle of all first-party + vendor scripts used by index.html (order preserved)
   - assets/css/bundle.min.css <- minified from src/css/main.css (edit THAT file, never the .min.css)
   - updates ?v=<hash> cache-busters in index.html
   Case-study pages keep loading their own small scripts/styles from assets/. */
import { transform } from 'esbuild';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(root, p), 'utf8');
const hash = (s) => createHash('sha1').update(s).digest('hex').slice(0, 8);

/* ---------- JS ---------- */
// [path, isVendor]  — order matters (gsap before modern-motion). Vendor files are already minified and kept untouched.
const SCRIPTS = [
  ['assets/js/script.js'], ['assets/js/enhancements.js'], ['assets/js/premium-motion.js'],
  ['assets/js/premium-portfolio.js'], ['assets/js/editorial-redesign.js'], ['assets/js/features.js'],
  ['assets/js/vendor/gsap.min.js', true], ['assets/js/vendor/ScrollTrigger.min.js', true],
  ['assets/js/modern-motion.js'], ['assets/js/galaxy-banner.js'], ['assets/js/viewer.js'],
  ['assets/js/analytics-events.js'], ['assets/js/site-extras.js'], ['assets/js/comfort.js'], ['assets/js/sky-bg.js'],
];

function collectIcons() {
  const names = new Set(['sunny-outline', 'moon-outline']);               // set from JS (theme toggle)
  const scan = [read('index.html'), ...SCRIPTS.map(([p]) => read(p))];
  for (const src of scan) {
    for (const m of src.matchAll(/<ion-icon\b[^>]*\bname="([a-z0-9-]+)"/g)) names.add(m[1]);
    for (const m of src.matchAll(/["']((?:logo-)?[a-z0-9]+(?:-[a-z0-9]+)*-(?:outline|sharp))["']/g)) names.add(m[1]);
  }
  const icons = {};
  for (const name of [...names].sort()) {
    const file = join(root, 'node_modules/ionicons/dist/svg', name + '.svg');
    if (!existsSync(file)) { console.warn('  ! no svg for icon', name); continue; }
    const svg = readFileSync(file, 'utf8');
    const viewBox = svg.match(/viewBox="([^"]+)"/)[1];
    const inner = svg.replace(/^[\s\S]*?<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '').replace(/<title>[\s\S]*?<\/title>/, '');
    icons[name] = [viewBox, inner];
  }
  return icons;
}

async function buildJs() {
  const icons = collectIcons();
  const parts = [];
  const iconSrc = read('scripts/ion-icon.js').replace('__ICONS__', JSON.stringify(icons));
  const jobs = [['scripts/ion-icon.js', false, iconSrc], ...SCRIPTS.map(([p, v]) => [p, v, read(p)])];
  for (const [path, vendor, src] of jobs) {
    if (vendor) { parts.push(src.replace(/\/\/# sourceMappingURL=.*$/m, '')); continue; }
    let { code } = await transform(src, { minify: true, target: 'es2019', legalComments: 'none' });
    code = code.trim().replace(/;$/, '');
    // Isolate each file like a separate <script>: own scope + an error in one file can't stop the rest.
    const strict = /^(["'])use strict\1;?/.exec(code);
    if (strict) code = code.slice(strict[0].length);
    parts.push(`(function(){${strict ? '"use strict";' : ''}try{${code}\n}catch(e){console.error(${JSON.stringify('[app] ' + path)},e)}}).call(window);`);
  }
  const out = parts.join('\n;\n') + '\n';
  writeFileSync(join(root, 'assets/js/app.min.js'), out);
  console.log(`app.min.js   ${(out.length / 1024).toFixed(1)} KB  (${Object.keys(icons).length} icons inlined)`);
  return hash(out);
}

/* ---------- CSS ---------- */
async function buildCss() {
  const { code } = await transform(read('src/css/main.css'), { loader: 'css', minify: true, legalComments: 'none' });
  writeFileSync(join(root, 'assets/css/bundle.min.css'), code);
  console.log(`bundle.min.css ${(code.length / 1024).toFixed(1)} KB`);
  return hash(code);
}

const [jsHash, cssHash] = [await buildJs(), await buildCss()];
let html = read('index.html');
html = html.replace(/(app\.min\.js\?v=)[^"]*/, `$1${jsHash}`).replace(/(bundle\.min\.css\?v=)[^"]*/, `$1${cssHash}`);
writeFileSync(join(root, 'index.html'), html);
