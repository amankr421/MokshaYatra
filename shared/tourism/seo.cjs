const origin = 'https://mokshayatra.pages.dev';
const { creditGroups, inlineAttribution, modificationNotice } = require('./attribution.mjs');
const creditsPath = '/licenses';
const canonicalSpaPaths = ['/', '/privacy', '/terms', '/booking-policy'];
const basePages = [...canonicalSpaPaths, '/destinations', '/travel-packages', creditsPath];
const escape = (value = '') => String(value).replace(/[&<>"']/g, (char) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[char]));

function absolute(value) {
  if (!value) return '';
  try {
    const url = new URL(value, origin);
    return url.protocol === 'https:' ? url.href : '';
  } catch { return ''; }
}

function seedCatalog(destinations, packages) {
  const published = destinations.filter((item) => item.published && item.photos.length);
  const ids = new Set(published.map((item) => item.id));
  return { destinations: published, packages: packages.filter((item) => item.enabled && ids.has(item.image))
    .map((item) => ({ ...item, pricePaise: item.priceApproved ? item.pricePaise : null })), customTour: packages.find((item) => item.quoteOnly) };
}

function sitemap(catalog) {
  const paths = [...basePages, ...catalog.destinations.map(({ id }) => '/destinations/' + id),
    ...catalog.packages.map(({ id }) => '/travel-packages/' + id),
    ...(catalog.customTour ? ['/travel-packages/' + catalog.customTour.id] : [])];
  return '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    paths.map((path) => `  <url><loc>${escape(origin + path)}</loc></url>`).join('\n') + '\n</urlset>\n';
}

function imageCredit(photo) {
  if (!photo) return '';
  const credit = inlineAttribution(photo) ? ` · ${creditLine(photo)}` : '';
  return `<figure><img src="${escape(absolute(photo.src))}" alt="${escape(photo.caption)}"><figcaption>${escape(photo.caption)}${credit}</figcaption></figure>`;
}

function creditLine(photo) {
  return [escape(photo.author), photo.licenseUrl ? `<a href="${escape(absolute(photo.licenseUrl))}">${escape(photo.license || 'License')}</a>` : escape(photo.license),
    photo.source && `<a href="${escape(absolute(photo.source))}">Original source</a>`, escape(modificationNotice(photo))].filter(Boolean).join(' · ');
}

function tourPage(catalog, pathname) {
  if (pathname === creditsPath) return {
    path: creditsPath, title: 'Licenses', summary: 'Image credits, source links and reuse terms for MokshaYatra.',
    content: creditGroups(catalog).map((group) => `<section id="${escape(group.id)}"><h2>${escape(group.title)}</h2><ul>${group.photos.map((photo) =>
      `<li>${escape(photo.caption)} · ${creditLine(photo)}${photo.uses.length ? ` · Used in ${escape(photo.uses.join(', '))}.` : ''}</li>`).join('')}</ul></section>`).join(''),
  };
  const [, group, slug] = pathname.replace(/\/$/, '').split('/');
  const isPlace = group === 'destinations';
  const listPath = isPlace ? '/destinations' : '/travel-packages';
  const listTitle = isPlace ? 'Explore Gaya Ji & Bodh Gaya' : 'Gaya & Bodh Gaya travel packages';
  const listSummary = isPlace
    ? 'Find Gaya Ji’s temples, sacred riverbanks and the monasteries and heritage sites of Bodh Gaya.'
    : 'Choose a sightseeing itinerary and request an itemized quote for a private tour in Gaya Ji or Bodh Gaya.';
  const entries = isPlace ? catalog.destinations : catalog.packages;
  const item = slug && (!isPlace && catalog.customTour?.id === slug ? catalog.customTour : entries.find((entry) => entry.id === slug));
  const path = slug ? `${listPath}/${slug}` : listPath;
  if (slug && !item) return {
    path, title: 'This page is unavailable', summary: listSummary, missing: true,
    content: `<p><a href="${listPath}">${escape(listTitle)}</a></p>`,
  };

  const photo = item ? (isPlace ? item.photos[0] : catalog.destinations.find((entry) => entry.id === item.image)?.photos[0])
    : catalog.destinations.find((entry) => entry.id === 'mahabodhi-temple')?.photos[0];
  const title = item?.title || listTitle;
  const summary = item?.summary || listSummary;
  const breadcrumb = [{ name: 'Home', url: origin }, { name: isPlace ? 'Destinations' : 'Travel packages', url: origin + listPath }];
  if (item) breadcrumb.push({ name: title, url: origin + path });
  const schema = [{
    '@context': 'https://schema.org', '@type': 'BreadcrumbList',
    itemListElement: breadcrumb.map(({ name, url }, index) => ({ '@type': 'ListItem', position: index + 1, name, item: url })),
  }];
  if (item) {
    schema.push({
      '@context': 'https://schema.org', '@type': isPlace ? 'TouristAttraction' : 'TouristTrip',
      name: title, url: origin + path, description: summary, image: absolute(photo?.src),
      ...(isPlace ? {
        address: { '@type': 'PostalAddress', streetAddress: item.address, addressRegion: 'Bihar', addressCountry: 'IN' },
        ...(item.coordinates && { geo: { '@type': 'GeoCoordinates', latitude: item.coordinates[0], longitude: item.coordinates[1] } }),
      } : {
        provider: { '@type': 'Organization', name: 'MokshaYatra', url: origin },
        itinerary: { '@type': 'ItemList', itemListElement: item.days.map((day, index) =>
          ({ '@type': 'ListItem', position: index + 1, name: day.title, description: day.text })) },
      }),
    });
  }
  let content;
  if (!item) {
    content = `${imageCredit(photo)}<ul>${entries.map((entry) => `<li><a href="${listPath}/${escape(entry.id)}">${escape(entry.title)}</a><p>${escape(entry.summary)}</p></li>`).join('')}</ul>`;
  } else if (isPlace) {
    content = `${imageCredit(photo)}<h2>History and significance</h2><p>${escape(item.history)}</p>
      <h2>Visitor information</h2><p>${escape(item.address)}</p><p>${escape(item.hours || 'Check opening hours with the site.')}</p><p>${escape(item.guidelines)}</p>
      <ul>${item.activities.map((value) => `<li>${escape(value)}</li>`).join('')}</ul>
      <p><a href="/destinations">Explore destinations</a> · <a href="/travel-packages">Browse travel packages</a></p>`;
  } else {
    const byId = new Map(catalog.destinations.map((entry) => [entry.id, entry]));
    content = `${imageCredit(photo)}${item.pricePaise ? `<p>Starting price ₹${escape((item.pricePaise / 100).toLocaleString('en-IN'))} per group of 1–4. Final price in your quote.</p>` : ''}<h2>Itinerary · ${escape(item.duration)}</h2><ol>${item.days.map((day) => `<li>
      <h3>${escape(day.title)}</h3><p>${escape(day.text)}</p>
      ${day.stops.filter((id) => byId.has(id)).map((id) => `<a href="/destinations/${escape(id)}">${escape(byId.get(id).title)}</a> `).join('')}
    </li>`).join('')}</ol><p><a href="${escape(path)}#request-quote">Request a quote</a></p>`;
  }
  return { path, title, summary, photo, schema, content };
}

function documentFor(template, details) {
  const title = escape(details.title + ' | MokshaYatra');
  const summary = escape(details.summary);
  const url = escape(origin + details.path);
  const image = absolute(details.photo?.src);
  const knownMeta = /<meta\s+(?:name="description"|property="og:(?:title|description|image|url)")[^>]*>/g;
  const metadata = [
    `<link rel="canonical" href="${url}">`,
    `<meta name="description" content="${summary}">`,
    `<meta property="og:title" content="${title}"><meta property="og:description" content="${summary}"><meta property="og:url" content="${url}">`,
    image ? `<meta property="og:image" content="${escape(image)}"><meta name="twitter:card" content="summary_large_image">` : '',
    details.missing ? '<meta name="robots" content="noindex">' : '',
    details.schema ? `<script type="application/ld+json">${JSON.stringify(details.schema).replace(/</g, '\\u003c')}</script>` : '',
  ].join('\n');
  return template.replace(/<title>[\s\S]*?<\/title>/, () => `<title>${title}</title>`)
    .replace(knownMeta, '')
    .replace('</head>', () => metadata + '\n</head>')
    .replace('<div id="root"></div>', () => `<div id="root"><main class="site-info-page"><h1>${escape(details.title)}</h1><p>${summary}</p>${details.content}</main>${details.path === creditsPath ? '' : '<footer><a href="/licenses">Licenses</a></footer>'}</div>`);
}

module.exports = { seedCatalog, sitemap, tourPage, documentFor, origin, canonicalSpaPaths };
