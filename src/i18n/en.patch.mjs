/* English-only adjustments applied after dictionary translation (things that are not "just text"):
   international phone format, no Zalo (Vietnam-only messenger), language switch pointing back to Vietnamese. */
export function patchEn($, { vi, en }) {
  // Language switch: static markup in index points to EN; on the EN page it must point back to VI
  $('a.lang-toggle').each((_, el) => {
    const a = $(el);
    a.attr({ href: vi + '?lang=vi', hreflang: 'vi', lang: 'vi', 'data-lang': 'vi', 'aria-label': 'Tiếng Việt', title: 'Tiếng Việt' });
    a.find('b').text('VI');
  });
  // phone: +84 format everywhere
  $('a[href^="tel:"]').attr('href', 'tel:+84859802360');
  $('a.contact-link[href^="tel:"]').text('+84 859 802 360');
  // Zalo only works in Vietnam: drop those CTAs for overseas clients
  $('a[href*="zalo.me"]').remove();
  // document language + social/SEO tags
  $('html').attr('lang', 'en');
  const abs = (p) => 'https://vlong-online-portfolio.vercel.app' + p;
  $('link[rel="canonical"]').attr('href', abs(en));
  $('meta[property="og:url"]').attr('content', abs(en));
  $('meta[property="og:locale"]').attr('content', 'en_US');
  if (!$('meta[property="og:locale:alternate"]').length) $('meta[property="og:locale"]').after('<meta property="og:locale:alternate" content="vi_VN">');
  $('script[type="application/ld+json"]').each((_, el) => {
    try { const d = JSON.parse($(el).html()); if (d.url) d.url = abs(en); $(el).html(JSON.stringify(d, null, 2)); } catch {}
  });
  // remove the VI->EN auto redirect snippet (EN pages never redirect)
  $('script:not([src])').each((_, el) => { if (($(el).html() || '').includes("localStorage.getItem('mp-lang')")) $(el).remove(); });
}
