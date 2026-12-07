/* Shared i18n helpers (used by build.mjs and i18n-extract.mjs).
   The Vietnamese pages stay the single source of truth. English pages are generated from them:
   every Vietnamese text unit found in the HTML / inline JS / JSON-LD / script literals is looked up in
   src/i18n/en.json  ( { "<vietnamese>": "<english>" } ; value "=" means "keep as is", e.g. names ). */
import * as cheerio from 'cheerio';

export const VI = /[àáảãạăằắẳẵặâầấẩẫậèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđ]|\bT\d{1,2}\/\d{4}\b|\bnay\b|\b(?:xem|sau|lien he|ve toi|ho so|du an|noi dung|cam on|gui email|nhan tin|tai ve|bang gia|dich vu|kinh nghiem)\b/i; // + a few Vietnamese words that carry no diacritics
export const norm = (s) => s.replace(/\s+/g, ' ').trim();
const INLINE_SKIP_ATTRS = new Set(['class', 'id', 'href', 'src', 'srcset', 'style', 'rel', 'type', 'name', 'lang', 'charset', 'property', 'http-equiv']);
const ORIGIN = 'https://vlong-online-portfolio.vercel.app';
export { ORIGIN };

/* ---------- JS string literals (works on esbuild-minified, utf8 output) ---------- */
const LIT = /"((?:[^"\\\n]|\\.)*)"|'((?:[^'\\\n]|\\.)*)'|`((?:[^`\\]|\\.)*)`/g;
// a literal body is split into text fragments around markup, ${placeholders} and newlines; each fragment is one dictionary unit
const SPLIT = /(<[^>]*>|\$\{(?:[^{}]|\{[^{}]*\})*\}|\\n|\n)/;

function mapBody(body, fn) {
  return body.split(SPLIT).map((part, i) => {
    if (i % 2 === 0) {
      if (!VI.test(part)) return part;
      const lead = part.match(/^\s*/)[0], trail = part.match(/\s*$/)[0];
      const key = part.trim();
      const out = fn(key);
      return out === undefined ? part : lead + out + trail;
    }
    if (part.startsWith('<')) return part.replace(/(\s[\w-]+=)(["'])(.*?)\2/g, (m, a, q, v) => { if (!VI.test(v)) return m; const out = fn(v); return out === undefined ? m : a + q + out + q; });
    if (part.startsWith('${')) return '${' + mapCode(part.slice(2, -1), fn) + '}';
    return part;
  }).join('');
}

function mapCode(code, fn) {
  return code.replace(LIT, (all, d, s, t) => {
    const body = d ?? s ?? t;
    if (!VI.test(body)) return all;
    const quote = d !== undefined ? '"' : s !== undefined ? "'" : '`';
    const out = mapBody(body, (k) => {
      const en = fn(k);
      if (en === undefined) return undefined;
      return quote === '`' ? en.replace(/`/g, '\\`') : en.replace(new RegExp(quote, 'g'), '\\' + quote);
    });
    return quote + out + quote;
  });
}

export function jsLiterals(code) {
  const out = [];
  mapCode(code, (k) => { out.push(k); return undefined; });
  return out;
}

export function translateJsLiterals(code, dict, onMiss) {
  return mapCode(code, (k) => {
    const en = dict[k];
    if (en === undefined || en === '') { onMiss?.(k); return undefined; }
    return en === '=' ? undefined : en;
  });
}

/* Relative asset/page URLs inside JS must become root-absolute, because /en/... is one level deeper than /.. */
export function rewriteJsPaths(code) {
  return code
    .replace(/(["'`])(?:\.\.?\/)+assets\//g, '$1/assets/')
    .replace(/(["'`])\.\.\/index\.html(["'`])/g, '$1/en/$2')
    .replace(/(["'`])(?:\.\/|\.\.\/)?case-studies\//g, '$1/en/case-studies/');
}

/* ---------- HTML ---------- */
const urlPass = /^(?:[a-z][a-z0-9+.-]*:|\/\/|#|\/)/i;

export function pageUrlForEn(pathname) {
  if (pathname === '/index.html' || pathname === '/') return '/en/';
  if (pathname.startsWith('/case-studies/')) return '/en' + pathname;
  return pathname;
}

export function rewriteUrl(value, basePath) {
  if (!value || urlPass.test(value)) return value;
  if (!/^(?:\.\.?\/|index\.html|assets\/|case-studies\/)/.test(value)) return value;
  const u = new URL(value, ORIGIN + basePath);
  return pageUrlForEn(u.pathname) + u.search + u.hash;
}

const hasVi = (el, $) => VI.test($(el).text());

function* walk(node, $, ctx) {
  if (node.type !== 'tag' && node.type !== 'script' && node.type !== 'style') return;
  const name = node.name;

  // attributes
  for (const [attr, value] of Object.entries(node.attribs || {})) {
    if (INLINE_SKIP_ATTRS.has(attr) && !(name === 'meta' && attr === 'content')) continue;
    if (attr === 'content' && name !== 'meta') { /* fall through: aria etc. */ }
    if (VI.test(value)) yield { kind: 'attr', vi: norm(value), apply: (en) => { node.attribs[attr] = en; } };
  }

  if (name === 'style' || name === 'noscript') return;
  if (name === 'script') {
    const type = node.attribs.type || '';
    const code = $(node).html() || '';
    if (/ld\+json/.test(type)) {
      let data; try { data = JSON.parse(code); } catch { return; }
      const strs = []; const collect = (o) => { if (typeof o === 'string') { if (VI.test(o)) strs.push(o); } else if (o && typeof o === 'object') Object.values(o).forEach(collect); };
      collect(data);
      for (const s of [...new Set(strs)]) yield { kind: 'ld', vi: s, apply: (en) => {
        const cur = JSON.parse($(node).html());
        const sub = (o) => typeof o === 'string' ? (o === s ? en : o) : Array.isArray(o) ? o.map(sub) : o && typeof o === 'object' ? Object.fromEntries(Object.entries(o).map(([k, v]) => [k, sub(v)])) : o;
        $(node).html(JSON.stringify(sub(cur), null, 2));
      } };
    } else if (!node.attribs.src && !/json|template/.test(type)) {
      for (const lit of new Set(jsLiterals(code))) yield { kind: 'js-inline', vi: lit, apply: () => {} };
    }
    return;
  }

  if (!hasVi(node, $)) {
    for (const c of node.children || []) yield* walk(c, $, ctx);
    return;
  }

  const kids = node.children || [];
  const directVi = kids.filter((c) => c.type === 'text' && VI.test(c.data));
  const elKids = kids.filter((c) => c.type === 'tag' && hasVi(c, $));
  if (directVi.length && elKids.length) {
    // genuinely mixed content ("text <strong>text</strong> text"): translate the whole inner HTML as one unit
    yield { kind: 'html', vi: norm($(node).html()), apply: (en) => { $(node).html(en); } };
    for (const c of kids) if (c.type === 'tag') yield* walkAttrsOnly(c, $);
    return;
  }
  for (const c of kids) {
    if (c.type === 'text' && VI.test(c.data)) {
      yield { kind: 'text', vi: norm(c.data), apply: (en) => {
        const lead = c.data.match(/^\s*/)[0]; const trail = c.data.match(/\s*$/)[0];
        c.data = lead + en + trail;
      } };
    } else if (c.type === 'tag' || c.type === 'script') {
      yield* walk(c, $, ctx);
    }
  }
}

function* walkAttrsOnly(node, $) {
  for (const [attr, value] of Object.entries(node.attribs || {})) {
    if (INLINE_SKIP_ATTRS.has(attr)) continue;
    if (VI.test(value)) yield { kind: 'attr', vi: norm(value), apply: (en) => { node.attribs[attr] = en; } };
  }
  for (const c of node.children || []) if (c.type === 'tag') yield* walkAttrsOnly(c, $);
}

export function loadHtml(html) { return cheerio.load(html); }

export function* htmlUnits($) {
  const root = $('html')[0];
  yield* walk(root, $, {});
}

export function translateHtmlDoc($, dict, onMiss) {
  const units = [...htmlUnits($)];
  for (const u of units) {
    const en = dict[u.vi];
    if (u.kind === 'js-inline') continue;
    if (en === undefined || en === '') { onMiss?.(u); continue; }
    if (en === '=') continue;
    u.apply(en);
  }
  // inline <script> bodies: translate literals
  $('script:not([src])').each((_, el) => {
    const type = $(el).attr('type') || '';
    if (/json|template/.test(type)) return;
    const code = $(el).html() || '';
    if (!VI.test(code) && !/\.\.?\/assets\//.test(code)) return;
    $(el).html(rewriteJsPaths(translateJsLiterals(code, dict, (b) => onMiss?.({ kind: 'js-inline', vi: b }))));
  });
}
