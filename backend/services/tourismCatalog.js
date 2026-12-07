const seedDestinations = require('../../shared/tourism/destinations.json');
const seedPackages = require('../../shared/tourism/packages.json');
const { TourismDestination, TourismPackage } = require('../persistence');
const httpError = require('./httpError');

const areas = ['Gaya Ji', 'Bodh Gaya'];
const categories = ['Hindu Temples', 'Buddhist Temples', 'Monasteries', 'Hills and Mountains', 'Historical Attractions', 'Museums', 'Parks and Sacred Water Bodies', 'Sacred Rivers and Ghats'];
const slug = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const kinds = {
  destinations: { model: TourismDestination, seed: seedDestinations },
  packages: { model: TourismPackage, seed: seedPackages },
};
const galleryAdditions = new Map(seedDestinations.map((item) => [item.id, item.photos.filter((photo) => /-gallery-[a-z0-9]+\.webp$/.test(photo.src))]));

function text(value, max, required = false) {
  const result = typeof value === 'string' ? value.trim() : '';
  if (result.length > max || (!result && required)) throw httpError(400, 'Fill in the required fields and check their length.');
  return result;
}

function choice(value, options, fallback) {
  if ((value === undefined || value === '') && fallback !== undefined) return fallback;
  if (!options.includes(value)) throw httpError(400, 'Choose one of the listed options.');
  return value;
}

function array(value, max, map) {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > max) throw httpError(400, 'Check the number of items in this list.');
  return value.map(map);
}

function url(value, { local = false, optional = false } = {}) {
  const address = text(value, 650, !optional);
  if (!address) return '';
  if (local && /^(?:\/assets\/tourism\/[a-z0-9/_-]+\.webp|\/api\/tourism\/photos\/[a-f0-9]{64})$/.test(address)) return address;
  let parsed;
  try { parsed = new URL(address); } catch { throw httpError(400, 'Enter a valid HTTPS link.'); }
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password) throw httpError(400, 'Enter a public HTTPS link.');
  return parsed.href;
}

function catalogId(value, known) {
  if (typeof value !== 'string' || value.length > 64 || !slug.test(value) || (known && !known.has(value))) {
    throw httpError(400, 'Choose a valid destination or package identifier.');
  }
  return value;
}

function dateOnly(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw httpError(400, 'Enter a valid date.');
  const date = new Date(value);
  if (Number.isNaN(+date) || date.toISOString().slice(0, 10) !== value) throw httpError(400, 'Enter a valid date.');
  return value;
}

function merge(seed, updates) {
  const entries = new Map(seed.map((item) => [item.id, item]));
  for (const item of updates) entries.set(item._id, item.content);
  return [...entries.values()];
}

async function catalog(includeDrafts = false) {
  const [destinationUpdates, packageUpdates] = await Promise.all([
    TourismDestination.find().limit(200).lean(), TourismPackage.find().limit(200).lean(),
  ]);
  const destinations = merge(seedDestinations, destinationUpdates.map((entry) => {
    const { content } = entry;
    const additions = galleryAdditions.get(entry._id);
    if (!content.published || content.galleryExpanded || !additions?.length) return entry;
    const photos = [...content.photos];
    for (const photo of additions) {
      if (!photos.some((existing) => existing.src === photo.src || existing.source === photo.source)) photos.push(photo);
    }
    return { ...entry, content: { ...content, photos: photos.slice(0, 12) } };
  }));
  const packageSeeds = new Map(seedPackages.map((item) => [item.id, item]));
  const packages = merge(seedPackages, packageUpdates.filter(({ _id, content }) => {
    const seed = packageSeeds.get(_id);
    return !seed?.catalogRevision || seed.catalogRevision === content.catalogRevision;
  })).map((item) => {
    const seed = packageSeeds.get(item.id);
    return seed?.archived || seed?.quoteOnly ? { ...item, enabled: false, archived: seed.archived, quoteOnly: seed.quoteOnly } : item;
  });
  if (includeDrafts) return { destinations, packages };
  const published = destinations.filter((item) => item.published && item.photos.length);
  const visible = new Set(published.map((item) => item.id));
  return {
    destinations: published,
    packages: packages.filter((item) => item.enabled && visible.has(item.image))
      .map(({ priceApproved, pricePaise, ...item }) => ({ ...item, pricePaise: priceApproved ? pricePaise : null })),
    customTour: packages.find((item) => item.quoteOnly) || null,
  };
}

function photo(input, existing) {
  const dimension = (value) => Number.isInteger(value) && value > 0 && value <= 20000 ? value : undefined;
  const src = url(input?.src, { local: true });
  const prior = existing.get(src);
  const license = prior?.license ?? text(input?.license, 90);
  const licensedCredit = license && !/^(CC0|Public domain)/i.test(license);
  const credit = (key) => licensedCredit && !input?.[key]?.trim?.() ? prior?.[key] : input?.[key] ?? prior?.[key];
  return {
    ...prior,
    src, srcSmall: url(input?.srcSmall ?? prior?.srcSmall, { local: true, optional: true }),
    width: dimension(input?.width ?? prior?.width), height: dimension(input?.height ?? prior?.height), smallWidth: dimension(input?.smallWidth ?? prior?.smallWidth),
    caption: text(input?.caption, 180, true), author: text(credit('author'), 180),
    license, licenseUrl: url(prior?.licenseUrl ?? input?.licenseUrl, { optional: true }),
    source: url(credit('source'), { optional: true }),
    modifications: text(prior?.modifications ?? input?.modifications, 400),
    inlineAttribution: prior?.inlineAttribution === true || input?.inlineAttribution === true,
  };
}

function destination(id, input, known, existing) {
  const photos = array(input.photos, 12, (entry) => photo(entry, existing));
  const published = input.published === true;
  if (published && !photos.length) throw httpError(400, 'Add a destination photo before publishing.');
  const coordinates = input.coordinates;
  if (coordinates && (!Array.isArray(coordinates) || coordinates.length !== 2 ||
    coordinates.some((value) => !Number.isFinite(value)) || coordinates[0] < 24.4 || coordinates[0] > 24.95 ||
    coordinates[1] < 84.7 || coordinates[1] > 85.25)) throw httpError(400, 'Enter coordinates within the Gaya and Bodh Gaya area.');
  const shortFields = ['hours', 'fee', 'accessibility', 'bestTime', 'visitDuration', 'photography'];
  const transport = Object.fromEntries(['airport', 'rail', 'bus', 'local', 'road', 'parking'].map((key) => [key, text(input.transport?.[key], 290)]));
  return {
    id, title: text(input.title, 120, true), summary: text(input.summary, 240, true),
    history: text(input.history, 4000, true), address: text(input.address, 230, true),
    guidelines: text(input.guidelines, 1000),
    area: choice(input.area, areas), category: choice(input.category, categories),
    ...Object.fromEntries(shortFields.map((key) => [key, text(input[key], 250)])),
    activities: array(input.activities, 15, (value) => text(value, 180, true)),
    aliases: array(input.aliases, 20, (value) => text(value, 90, true)),
    related: array(input.related, 8, (value) => catalogId(value, known)).filter((related) => related !== id),
    hotels: array(input.hotels, 8, (hotel) => ({
      name: text(hotel?.name, 130, true), address: text(hotel?.address, 230, true),
      category: text(hotel?.category, 80), distance: text(hotel?.distance, 120),
      website: url(hotel?.website, { optional: true }), photo: hotel?.photo ? photo(hotel.photo, existing) : undefined,
    })),
    source: url(input.source), verifiedOn: dateOnly(input.verifiedOn), transport, coordinates: coordinates ?? null,
    featured: input.featured === true, published, photos, galleryExpanded: true,
  };
}

function travelPackage(id, input, known, seed) {
  const days = array(input.days, 14, (day) => ({
    title: text(day?.title, 120, true), text: text(day?.text, 1500, true),
    stops: array(day?.stops, 12, (value) => catalogId(value, known)),
    ...(day?.alternatives && { alternatives: array(day.alternatives, 12, (value) => catalogId(value, known)) }),
  }));
  if (!days.length) throw httpError(400, 'Add at least one itinerary day.');
  const pricePaise = input.pricePaise ?? null;
  if (pricePaise !== null && (!Number.isSafeInteger(pricePaise) || pricePaise < 100 || pricePaise > 100000000)) {
    throw httpError(400, 'Enter a valid optional package price.');
  }
  return {
    id, title: text(input.title, 120, true), duration: text(input.duration, 70, true),
    summary: text(input.summary, 430, true), image: catalogId(input.image, known), days,
    pricePaise, priceApproved: pricePaise !== null && input.priceApproved === true,
    enabled: input.enabled === true && !seed?.archived && !seed?.quoteOnly,
    ...(seed?.catalogRevision && { catalogRevision: seed.catalogRevision }),
    ...(seed?.archived && { archived: true }), ...(seed?.quoteOnly && { quoteOnly: true }),
    ...Object.fromEntries(['transport', 'accommodation', 'pickup', 'guide', 'guidelines'].map((key) => [key, text(input[key], 1100)])),
    ...Object.fromEntries(['inclusions', 'extras', 'exclusions', 'travellers'].map((key) => [key, array(input[key], 20, (value) => text(value, 250, true))])),
  };
}

async function saveCatalog(kind, id, body) {
  if (!Object.hasOwn(kinds, kind)) throw httpError(404, 'Catalog section unavailable.');
  catalogId(id);
  if (kind === 'destinations' && id === 'photo-credits') throw httpError(400, 'Choose a different destination URL identifier.');
  const current = await catalog(true);
  const known = new Set(current.destinations.map((item) => item.id));
  known.add(id);
  const photoEntries = (items) => items.flatMap((item) => [...item.photos, ...(item.hotels || []).flatMap((hotel) => hotel.photo ? [hotel.photo] : [])]);
  const existing = kind === 'destinations' ? new Map(photoEntries([...seedDestinations, ...current.destinations]).map((entry) => [entry.src, entry])) : null;
  const content = kind === 'destinations' ? destination(id, body || {}, known, existing)
    : travelPackage(id, body || {}, new Set(current.destinations.map((item) => item.id)), seedPackages.find((item) => item.id === id));
  const { model } = kinds[kind];
  await model.findByIdAndUpdate(id, { $set: { content } }, { upsert: true, new: true, runValidators: true }).lean();
  return content;
}

async function savePackagePrice(id, input) {
  const { packages } = await catalog(true);
  const item = packages.find((entry) => entry.id === id && !entry.archived && !entry.quoteOnly);
  if (!item) throw httpError(404, 'Package unavailable.');
  const pricePaise = input?.pricePaise ?? null;
  if (pricePaise !== null && (!Number.isSafeInteger(pricePaise) || pricePaise < 100 || pricePaise > 100000000)) {
    throw httpError(400, 'Enter a valid package price.');
  }
  const priceApproved = pricePaise !== null && input?.priceApproved === true;
  const inclusions = array(input?.inclusions, 20, (value) => text(value, 250, true));
  const fields = { pricePaise, priceApproved, inclusions,
    exclusions: input.exclusions === undefined ? item.exclusions : array(input.exclusions, 20, (value) => text(value, 250, true)) };
  const updated = await TourismPackage.updateOne({ _id: id, ...(item.catalogRevision && { 'content.catalogRevision': item.catalogRevision }) },
      { $set: Object.fromEntries(Object.entries(fields).map(([key, value]) => ['content.' + key, value])) });
  if (updated.matchedCount) return fields;

  const stored = await TourismPackage.findById(id).lean();
  if (!stored) {
    try { await TourismPackage.create({ _id: id, content: { ...item, ...fields } }); }
    catch (error) { if (error.code !== 11000) throw error; throw httpError(409, 'The package changed. Refresh and try again.'); }
  } else {
    const result = await TourismPackage.updateOne({ _id: id, 'content.catalogRevision': stored.content.catalogRevision ?? null },
      { $set: { content: { ...item, ...fields } } });
    if (!result.matchedCount) throw httpError(409, 'The package changed. Refresh and try again.');
  }
  return fields;
}

module.exports = { catalog, saveCatalog, savePackagePrice, text, dateOnly, choice, array, catalogId };
