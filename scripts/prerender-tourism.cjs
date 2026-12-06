const { mkdirSync, readFileSync, writeFileSync } = require('node:fs');
const path = require('node:path');
const { seedCatalog, sitemap, tourPage, documentFor } = require('../shared/tourism/seo.cjs');
const destinations = require('../shared/tourism/destinations.json');
const packages = require('../shared/tourism/packages.json');

const output = path.resolve(__dirname, '../client/dist');
const template = readFileSync(path.join(output, 'index.html'), 'utf8');
const catalog = seedCatalog(destinations, packages);
const routes = ['/destinations', '/destinations/photo-credits', '/travel-packages',
  ...catalog.destinations.map(({ id }) => '/destinations/' + id),
  ...catalog.packages.map(({ id }) => '/travel-packages/' + id),
  ...(catalog.customTour ? ['/travel-packages/' + catalog.customTour.id] : [])];

for (const route of routes) {
  const file = path.join(output, route.slice(1) + '.html');
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, documentFor(template, tourPage(catalog, route)));
}
writeFileSync(path.join(output, 'sitemap.xml'), sitemap(catalog));
console.log(`Rendered ${routes.length} tourism pages and the sitemap.`);
