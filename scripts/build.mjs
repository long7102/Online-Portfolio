/* Build: `npm install && npm run build`
   - assets/js/app.min.js      <- one bundle of all first-party + vendor scripts used by index.html (order preserved)
   - assets/css/bundle.min.css <- minified from src/css/main.css (edit THAT file, never the .min.css)
   - updates ?v=<hash> cache-busters in index.html
   - en/**.html, assets/js/app.en.min.js, assets/js/en/*.js <- English site generated from the Vietnamese pages + src/i18n/en.json
   - sitemap.xml (vi + en with hreflang alternates)
   Case-study pages keep loading their own small scripts/styles from assets/. */
import { transform } from 'esbuild';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { readdirSync, mkdirSync } from 'node:fs';
import { ORIGIN, loadHtml, translateHtmlDoc, translateJsLiterals, rewriteJsPaths, rewriteUrl, VI } from './i18n-lib.mjs';
import { patchEn } from '../src/i18n/en.patch.mjs';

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
  const names = new Set(['sunny-outline', 'moon-outline', 'pricetags-outline']);               // set from JS (theme toggle)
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

const dict = JSON.parse(read('src/i18n/en.json'));
const misses = new Set();
const onMiss = (m) => misses.add(typeof m === 'string' ? m : m.vi);
const toEn = (code) => rewriteJsPaths(translateJsLiterals(code, dict, onMiss));
const wrap = (path, code) => {
  code = code.trim().replace(/;$/, '');
  // Isolate each file like a separate <script>: own scope + an error in one file can't stop the rest.
  const strict = /^(["'])use strict\1;?/.exec(code);
  if (strict) code = code.slice(strict[0].length);
  return `(function(){${strict ? '"use strict";' : ''}try{${code}\n}catch(e){console.error(${JSON.stringify('[app] ' + path)},e)}}).call(window);`;
};
const mini = async (src) => (await transform(src, { minify: true, charset: 'utf8', target: 'es2019', legalComments: 'none' })).code;

async function buildJs() {
  const icons = collectIcons();
  const parts = [], partsEn = [];
  const iconSrc = read('scripts/ion-icon.js').replace('__ICONS__', JSON.stringify(icons));
  const jobs = [['scripts/ion-icon.js', false, iconSrc], ...SCRIPTS.map(([p, v]) => [p, v, read(p)])];
  for (const [path, vendor, src] of jobs) {
    if (vendor) { const v = src.replace(/\/\/# sourceMappingURL=.*$/m, ''); parts.push(v); partsEn.push(v); continue; }
    const code = await mini(src);
    parts.push(wrap(path, code)); partsEn.push(wrap(path, toEn(code)));
  }
  const out = parts.join('\n;\n') + '\n', outEn = partsEn.join('\n;\n') + '\n';
  writeFileSync(join(root, 'assets/js/app.min.js'), out);
  writeFileSync(join(root, 'assets/js/app.en.min.js'), outEn);
  console.log(`app.min.js   ${(out.length / 1024).toFixed(1)} KB  (${Object.keys(icons).length} icons inlined) + app.en.min.js`);
  return [hash(out), hash(outEn)];
}

/* ---------- CSS ---------- */
async function buildCss() {
  const { code } = await transform(read('src/css/main.css'), { loader: 'css', minify: true, legalComments: 'none' });
  writeFileSync(join(root, 'assets/css/bundle.min.css'), code);
  console.log(`bundle.min.css ${(code.length / 1024).toFixed(1)} KB`);
  return hash(code);
}

const [[jsHash, jsEnHash], cssHash] = [await buildJs(), await buildCss()];
let html = read('index.html');
html = html.replace(/(app\.min\.js\?v=)[^"]*/, `$1${jsHash}`).replace(/(bundle\.min\.css\?v=)[^"]*/, `$1${cssHash}`);
writeFileSync(join(root, 'index.html'), html);

/* ---------- English site ---------- */
const PAGES = ['index.html', ...readdirSync(join(root, 'case-studies')).filter((f) => f.endsWith('.html')).sort().map((f) => 'case-studies/' + f)];
const enScriptHash = {};
async function enScript(file) {            // classic <script src> of case pages -> translated, minified copy under assets/js/en/
  const name = file.split('/').pop().split('?')[0];
  if (!enScriptHash[name]) {
    const src = join(root, 'assets/js', name);
    if (!existsSync(src) || /\.min\.js$|vendor/.test(name)) return null;
    const code = toEn(await mini(readFileSync(src, 'utf8')));
    mkdirSync(join(root, 'assets/js/en'), { recursive: true });
    writeFileSync(join(root, 'assets/js/en', name), code);
    enScriptHash[name] = hash(code);
  }
  return `/assets/js/en/${name}?v=${enScriptHash[name]}`;
}

for (const page of PAGES) {
  const viPath = page === 'index.html' ? '/' : '/' + page;
  const enPath = page === 'index.html' ? '/en/' : '/en/' + page;
  const $ = loadHtml(read(page));
  translateHtmlDoc($, dict, onMiss);
  // URLs: relative -> root-absolute pointing at the English pages / shared assets
  const base = page === 'index.html' ? '/index.html' : '/' + page;
  $('*').each((_, el) => {
    for (const [a, v] of Object.entries(el.attribs || {})) {
      if (a === 'srcset') el.attribs[a] = v.split(',').map((c) => { const [u, ...r] = c.trim().split(/\s+/); return [rewriteUrl(u, base), ...r].join(' '); }).join(', ');
      else if (['href', 'src', 'poster', 'content', 'data-src', 'data-href', 'data-full', 'data-image'].includes(a) || /^data-/.test(a)) el.attribs[a] = rewriteUrl(v, base);
      else if (a === 'style') el.attribs[a] = v.replace(/url\((['"]?)(\.\.?\/[^)'"]+)\1\)/g, (m, q, u) => `url(${q}${rewriteUrl(u, base)}${q})`);
    }
  });
  $('style').each((_, el) => { const t = $(el).html(); if (t) $(el).html(t.replace(/url\((['"]?)(\.\.?\/[^)'"]+)\1\)/g, (m, q, u) => `url(${q}${rewriteUrl(u, base)}${q})`)); });
  $('noscript').each((_, el) => { const t = $(el).html(); if (t && /\.\/assets\//.test(t)) $(el).html(t.replace(/(["'])(?:\.\.?\/)+assets\//g, '$1/assets/')); });
  for (const el of $('script[src]').toArray()) {
    const src = $(el).attr('src');
    if (/app\.min\.js/.test(src)) $(el).attr('src', `/assets/js/app.en.min.js?v=${jsEnHash}`);
    else if (!/^(https?:|\/_vercel|\/\/)/.test(src)) { const n = await enScript(src); if (n) $(el).attr('src', n); }
  }
  patchEn($, { vi: viPath, en: enPath });
  const outFile = join(root, enPath.endsWith('/') ? enPath.slice(1) + 'index.html' : enPath.slice(1));
  mkdirSync(dirname(outFile), { recursive: true });
  writeFileSync(outFile, $.html().replace(/—/g, "-"));  // English pages use plain hyphens
}
/* English-only pages: src/en-only/*.html = <!--meta ...--> header + body; _head.html is the shared <head>/nav */
const EN_ONLY = [];
{
  const dir = join(root, 'src/en-only'), head = readFileSync(join(dir, '_head.html'), 'utf8');
  const cssv = hash(read('assets/css/services.css'));
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.html') && !x.startsWith('_'))) {
    const src = readFileSync(join(dir, f), 'utf8');
    const meta = Object.fromEntries([...src.match(/<!--meta\n([\s\S]*?)-->/)[1].matchAll(/^(\w+): (.*)$/gm)].map((m) => [m[1], m[2].trim()]));
    for (const k of ['title', 'description', 'path', 'og', 'lastmod']) if (!meta[k]) throw new Error(`src/en-only/${f}: missing "${k}:" in the <!--meta--> header`);
    const esc = (v) => v.replace(/&/g, '&amp;').replace(/"/g, '&quot;');
    const ld = JSON.stringify({ '@context': 'https://schema.org', '@type': meta.path.includes('/services/') ? 'Service' : 'Article', name: meta.title, description: meta.description, inLanguage: 'en', url: ORIGIN + meta.path, provider: { '@type': 'Person', name: 'Nguyễn Việt Long', url: ORIGIN + '/en/' }, author: { '@type': 'Person', name: 'Nguyễn Việt Long', url: ORIGIN + '/en/' } }, null, 2);
    let page = head.replace('{{jsonld}}', () => '<script type="application/ld+json">' + ld + '</script>') + src.replace(/<!--meta[\s\S]*?-->\s*/, '');
    page = page.replace(/\{\{title\}\}/g, () => esc(meta.title)).replace(/\{\{description\}\}/g, () => esc(meta.description)).replace(/\{\{path\}\}/g, () => meta.path).replace(/\{\{og\}\}/g, () => meta.og).replace('{{cssv}}', () => cssv);
    for (const m of [...page.matchAll(/\{\{script:([\w.-]+)\}\}/g)]) { const u = await enScript(m[1]); page = page.replace(m[0], () => u); }
    const out = join(root, meta.path.endsWith('/') ? meta.path.slice(1) + 'index.html' : meta.path.slice(1));
    mkdirSync(dirname(out), { recursive: true }); writeFileSync(out, page);
    EN_ONLY.push([meta.path, meta.lastmod]);
  }
}
if (misses.size) { console.error(`\n${misses.size} untranslated strings (add them to src/i18n/en.json):`); for (const m of [...misses].slice(0, 40)) console.error('  -', m.slice(0, 120)); process.exit(1); }
console.log(`en/          ${PAGES.length} pages + ${Object.keys(enScriptHash).length} scripts`);

/* ---------- sitemap ---------- */
const today = new Date().toISOString().slice(0, 10);
const gitDate = (f) => { try { return execFileSync('git', ['log', '-1', '--format=%cs', '--', f], { cwd: root }).toString().trim() || today; } catch { return today; } };
const dictDate = gitDate('src/i18n/en.json');
const lastmod = Object.fromEntries(PAGES.flatMap((p) => { const d = gitDate(p), v = p === 'index.html' ? '/' : '/' + p; return [[ORIGIN + v, d], [ORIGIN + (p === 'index.html' ? '/en/' : '/en/' + p), d > dictDate ? d : dictDate]]; }));
const urls = PAGES.map((p) => [p === 'index.html' ? '/' : '/' + p, p === 'index.html' ? '/en/' : '/en/' + p, p === 'index.html' ? 1.0 : 0.8]);
const entry = (loc, vi, en, pr) => `  <url>\n    <loc>${ORIGIN}${loc}</loc><lastmod>${lastmod[ORIGIN + loc]}</lastmod>\n    <changefreq>monthly</changefreq><priority>${pr.toFixed(1)}</priority>\n    <xhtml:link rel="alternate" hreflang="vi" href="${ORIGIN}${vi}"/>\n    <xhtml:link rel="alternate" hreflang="en" href="${ORIGIN}${en}"/>\n    <xhtml:link rel="alternate" hreflang="x-default" href="${ORIGIN}${vi}"/>\n  </url>`;
writeFileSync(join(root, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${urls.flatMap(([vi, en, pr]) => [entry(vi, vi, en, pr), entry(en, vi, en, pr - (pr === 1 ? 0.1 : 0.1))]).concat(EN_ONLY.map(([p, lm]) => `  <url>\n    <loc>${ORIGIN}${p}</loc><lastmod>${lm}</lastmod>\n    <changefreq>monthly</changefreq><priority>0.7</priority>\n  </url>`)).join('\n')}\n</urlset>\n`);
