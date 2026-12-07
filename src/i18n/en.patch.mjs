/* English-only adjustments applied after dictionary translation (things that are not "just text"):
   international phone format, no Zalo (Vietnam-only messenger), language switch pointing back to Vietnamese. */
export function patchEn($, { vi, en }) {
  // Language switch: static markup in index points to EN; on the EN page it must point back to VI
  $('a.lang-toggle').each((_, el) => {
    const a = $(el);
    a.attr({ href: vi + '?lang=vi', hreflang: 'vi', lang: 'vi', 'data-lang': 'vi', 'aria-label': 'Tiếng Việt', title: 'Tiếng Việt' });
    a.find('b').text('VI');
  });
  // English-only pages (services & rates) – reachable from the hero and the contact section
  const svcLink = (cls) => '<a class="hero-btn ' + cls + '" href="/en/services/"><ion-icon name="pricetags-outline"></ion-icon> Services &amp; rates</a>';
  $('.contact-cta-actions').prepend(svcLink('hero-btn-primary')).find('a.hero-btn-primary').not(':first').removeClass('hero-btn-primary').addClass('hero-btn-secondary');
  // Content Marketing CV exists in English: EN pages link to it (the Marketing Executive CV is Vietnamese only)
  const cvEn = '/assets/cv/nguyen-viet-long-content-marketing-en.pdf';
  $('a[href*="content-marketing-v2.pdf"]').attr({ href: cvEn, download: 'Nguyen-Viet-Long-CV-Content-Marketing-EN.pdf' });
  // the generic "Download CV" button in the contact section offered the Vietnamese CV: give EN visitors the English one
  $('.contact-cta-actions a[href*="marketing-executive-v2.pdf"]').attr({ href: cvEn, download: 'Nguyen-Viet-Long-CV-Content-Marketing-EN.pdf' });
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
    try { const d = JSON.parse($(el).html()); const root = abs('/'); const deep = (o) => typeof o === 'string' ? (o === root ? abs('/en/') : o) : Array.isArray(o) ? o.map(deep) : o && typeof o === 'object' ? Object.fromEntries(Object.entries(o).map(([k, v]) => [k, deep(v)])) : o;
    if (d.author) d.author = deep(d.author); if (d.publisher) d.publisher = deep(d.publisher);
    if (d.url) d.url = abs(en); if (d.inLanguage) d.inLanguage = 'en'; if (d.mainEntityOfPage) d.mainEntityOfPage = abs(en); $(el).html(JSON.stringify(d, null, 2)); } catch (e) { throw new Error('en.patch: could not patch JSON-LD: ' + e.message); }
  });
  // remove the VI->EN auto redirect snippet (EN pages never redirect)
  $('script:not([src])').each((_, el) => { if (($(el).html() || '').includes("localStorage.getItem('mp-lang')")) $(el).remove(); });
}
