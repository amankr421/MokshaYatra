const { database } = require('../d1/context');
const { SiteContent } = require('../persistence');
const { catalog, dateOnly, text, array, choice } = require('./tourismCatalog');
const { shiftDate, readSetups, setupFor, calculate, standardIds } = require('./tourismPricing');
const httpError = require('./httpError');

const enabled = typeof MOKSHAYATRA_D1 !== 'undefined' && MOKSHAYATRA_D1;
const key = 'tourism-checkout';
const defaultPolicy = { advanceEnabled: true, percentage: 25, minimumPaise: 0, balanceDays: 1 };
const isoDay = (date, offset) => new Date(Date.parse(date) + offset * 86400000).toISOString().slice(0, 10);
const holdSeconds = 30 * 60;
const nowSeconds = () => Math.floor(Date.now() / 1000);
const areas = ['Gaya Ji', 'Bodh Gaya', 'Both cities'];
const routeIds = ['gaya-ji-darshan', 'bodh-gaya-explorer', 'gaya-bodh-gaya-complete-tour'];
const extensionRate = (setup) => setup?.addons?.find((rate) => rate.id === 'extra-sightseeing' && rate.enabled && rate.unit === 'day')?.amountPaise;
const resourcePattern = /^(bookings|sedan|[a-z0-9-]{1,36})$/;

function number(value, min, max, label) {
  if (!Number.isSafeInteger(value) || value < min || value > max) throw httpError(400, 'Check ' + label + '.');
  return value;
}
function policy(input) {
  return { advanceEnabled: input.advanceEnabled === true, percentage: number(input.percentage, 1, 100, 'the advance percentage'),
    minimumPaise: number(input.minimumPaise, 0, 100000000, 'the minimum advance'),
    balanceDays: number(input.balanceDays, 0, 30, 'the balance deadline'),
    ...(input.balanceAtCompletion === true && { balanceAtCompletion: true }),
    ...(input.advanceType === 'fixed' && { advanceType: 'fixed',
      fixedAdvancePaise: number(input.fixedAdvancePaise, 100, 100000000, 'the fixed advance') }) };
}
async function settings(publishedCatalog) {
  const stored = (await SiteContent.findById(key).lean())?.data;
  if (stored) return { ...stored, custom: Object.fromEntries(Object.entries(stored.custom || {}).map(([area, route]) =>
    [area, { maxDuration: 7, ...route }])) };
  const published = publishedCatalog || await catalog();
  const visible = new Set(published.destinations.map((place) => place.id));
  const custom = {};
  for (const [index, area] of areas.entries()) {
    const pack = published.packages.find((item) => item.id === routeIds[index]);
    if (!pack?.pricePaise) continue;
    custom[area] = {
      enabled: true, packageId: pack.id, basePaise: pack.pricePaise, vehicleId: 'sedan', maxDuration: 7, maxStopsPerDay: 8, maxDistanceKm: 80, maxHours: 8,
      allowedStops: [...new Set(pack.days.flatMap((day) => [...day.stops, ...(day.alternatives || [])]))].filter((id) => visible.has(id)),
      included: pack.inclusions.filter((line) => !/sedan|hours/i.test(line)), includedAddons: [],
    };
  }
  return { ...defaultPolicy, packages: {}, custom, closed: false };
}

function publicProfiles(config, published, setups) {
  return Object.fromEntries(Object.entries(config.custom).map(([area, route]) => {
    const pack = published.packages.find((item) => item.id === route.packageId);
    return [area, { ...route, baseDays: pack?.days.length || 1, additionalDayPaise: route.dayRatePaise ?? extensionRate(setups.get(route.packageId)) ?? null }];
  }));
}

async function saveSettings(input) {
  const output = {
    ...policy(input), closed: input.closed === true, packages: {}, custom: {},
  };
  const [setups, published] = await Promise.all([readSetups(), catalog()]);
  for (const id of standardIds) {
    if (input.packages?.[id]) output.packages[id] = policy(input.packages[id]);
  }
  for (const area of areas) {
    const value = input.custom?.[area];
    if (!value || (value.enabled !== true && !value.basePaise)) continue;
    const packageId = choice(value.packageId, [...standardIds]);
    const places = published.destinations.filter((place) => area === 'Both cities' || place.area === area);
    const known = new Set(places.map((place) => place.id));
    const allowedStops = [...new Set(array(value.allowedStops, 23, (stop) => text(stop, 64, true)))].filter((stop) => known.has(stop));
    const supported = (setups.get(packageId)?.addons || []).filter((extra) => extra.enabled && ['guide', 'meal', 'other'].includes(extra.kind));
    const includedAddons = [...new Set(array(value.includedAddons, 12, (id) => choice(id, supported.map((extra) => extra.id))))];
    const bundled = supported.filter((extra) => includedAddons.includes(extra.id));
    if (bundled.filter((extra) => extra.kind === 'guide').length > 1 ||
        (bundled.some((extra) => extra.mealPlan) && bundled.filter((extra) => extra.kind === 'meal').length > 1)) {
      throw httpError(400, 'Choose one included guide and either the full meal plan or separate meals.');
    }
    if (value.enabled === true && !allowedStops.length) throw httpError(400, 'Approve at least one stop for each enabled route.');
    output.custom[area] = {
      enabled: value.enabled === true, packageId, allowedStops, includedAddons,
      vehicleId: choice(value.vehicleId, ['sedan', 'vehicle-mpv', 'vehicle-suv'], 'sedan'),
      basePaise: number(value.basePaise, 100, 100000000, 'the custom base price'),
      maxDuration: number(value.maxDuration ?? 7, 1, 7, 'the maximum custom duration'),
      allowMixedDay: area === 'Both cities' && value.allowMixedDay === true,
      ...(value.dayRatePaise != null && { dayRatePaise: number(value.dayRatePaise, 100, 100000000, 'the additional sightseeing day rate') }),
      maxStopsPerDay: number(value.maxStopsPerDay, 1, 12, 'stops per day'),
      maxDistanceKm: number(value.maxDistanceKm, 1, 150, 'the distance limit'),
      maxHours: number(value.maxHours, 1, 12, 'the sightseeing hours'),
      included: array(value.included, 12, (line) => text(line, 180, true)),
    };
  }
  const filter = { _id: key };
  const update = { $set: { kind: key, data: output } };
  if (!(await SiteContent.updateOne(filter, update)).matchedCount) {
    try { await SiteContent.create({ ...filter, kind: key, data: output }); }
    catch (error) {
      if (error.code !== 11000) throw error;
      if (!(await SiteContent.updateOne(filter, update)).matchedCount) throw error;
    }
  }
  return output;
}

function routeDay(title, stops, profile) {
  const points = stops.filter((place) => place.coordinates);
  const radians = (degrees) => degrees * Math.PI / 180;
  for (const [index, stop] of points.entries()) {
    const [lat, lng] = stop.coordinates;
    for (const other of points.slice(index + 1)) {
      const [otherLat, otherLng] = other.coordinates;
      const a = Math.sin(radians(otherLat - lat) / 2) ** 2 +
        Math.cos(radians(lat)) * Math.cos(radians(otherLat)) * Math.sin(radians(otherLng - lng) / 2) ** 2;
      if (2 * 6371 * Math.asin(Math.min(1, Math.sqrt(a))) > profile.maxDistanceKm) {
        throw httpError(409, stop.title + ' and ' + other.title + ' exceed the daily distance limit together. Put them on separate days or remove one stop.');
      }
    }
  }
  return { title, stops: stops.map((place) => place.id), text: stops.map((place) => place.title).join(' · ') };
}

function makeItinerary(stops, duration, profile) {
  const limit = Math.min(profile.maxStopsPerDay, profile.maxHours);
  if (duration === 1 && profile.allowMixedDay && stops.length <= limit && new Set(stops.map((place) => place.area)).size > 1) {
    return [routeDay('Gaya Ji and Bodh Gaya sightseeing', stops, profile)];
  }
  const groups = new Map();
  for (const place of stops) {
    if (!groups.has(place.area)) groups.set(place.area, []);
    groups.get(place.area).push(place);
  }
  const required = [...groups.values()].reduce((total, group) => total + Math.ceil(group.length / limit), 0);
  if (required > duration) {
    throw httpError(409, required <= profile.maxDuration
      ? 'These stops need at least ' + required + ' days within the daily route limits. Add a day or remove stops.'
      : 'These stops exceed the daily route limits. Remove some stops or request a quote.');
  }
  const days = [];
  let spare = duration - required;
  for (const [area, group] of groups) {
    const minimum = Math.ceil(group.length / limit);
    const extra = Math.min(spare, group.length - minimum);
    spare -= extra;
    const allocated = minimum + extra;
    for (let index = 0; index < allocated; index += 1) {
      const visit = group.slice(Math.floor(index * group.length / allocated), Math.floor((index + 1) * group.length / allocated));
      days.push(routeDay(area + ' sightseeing', visit, profile));
    }
  }
  while (days.length < duration) {
    const area = days.at(-1).title.replace(/ sightseeing$/, '');
    days.push({ title: area + ' at your pace', stops: [], text: 'Time for local sightseeing or a slower pace within the agreed route and daily limits.' });
  }
  return days;
}

function customPricing(body, config, published, setups) {
  const custom = config.custom?.[body.custom.area];
  const no = (message) => { throw httpError(409, message); };
  if (!custom?.enabled) return no('This route needs a quote until custom rates and availability are configured.');
  const item = published.packages.find((entry) => entry.id === custom.packageId);
  if (!item) return no('This route needs a quote while its base package is unavailable.');
  const duration = number(body.custom.duration, 1, 7, 'the sightseeing duration');
  if (duration > custom.maxDuration) return no('This route supports up to ' + custom.maxDuration + (custom.maxDuration === 1 ? ' day' : ' days') + ' online. Shorten the trip or request a quote.');
  const stops = [...new Set(array(body.custom.stops, 23, (stop) => text(stop, 64, true)))];
  const byId = new Map(published.destinations.map((place) => [place.id, place]));
  if (!stops.length) return no('Select at least one sightseeing stop or use the suggested itinerary.');
  const unsupported = stops.filter((id) => !byId.has(id) || (body.custom.area !== 'Both cities' && byId.get(id).area !== body.custom.area) ||
      !custom.allowedStops.includes(id));
  if (unsupported.length) return no(unsupported.map((id) => byId.get(id)?.title || 'An unlisted stop').join(', ') +
      ' cannot be booked online for this route. Choose an approved stop or request a quote.');
  const itinerary = makeItinerary(stops.map((id) => byId.get(id)), duration, custom);
  if (body.notes || body.custom.special || body.custom.flexible || body.custom.manual) return no('The team needs to review your special arrangements before you pay.');
  const baseVehicle = custom.vehicleId || 'sedan';
  const rules = setupFor(item, setups);
  const extra = rules.addons.find((entry) => entry.enabled && entry.id === baseVehicle && entry.kind === 'vehicle');
  if (baseVehicle !== 'sedan' && (!extra || (body.custom.vehicle || 'sedan') !== baseVehicle ||
      body.services?.some((service) => service.id === baseVehicle || service.id === 'gaya-airport-sedan'))) {
    return no('This vehicle and airport combination needs a custom quotation.');
  }
  const customItem = { ...item, title: 'Custom trip · ' + body.custom.area, pricePaise: custom.basePaise, days: itinerary,
    inclusions: [(extra?.label.replace(/ upgrade$/i, '') || 'Private AC sedan') + ' with driver',
      'Up to ' + custom.maxHours + ' hours and ' + custom.maxDistanceKm + ' km per day', ...custom.included] };
  const pricingRules = extra ? { ...rules, vehicleCapacity: extra.capacity, luggageCapacity: extra.luggageCapacity,
    addons: rules.addons.filter((service) => !['vehicle', 'airport'].includes(service.kind)) } : rules;
  const included = new Set(custom.includedAddons || []);
  const selections = array(body.services, 24, (value) => value).filter((service) => !included.has(service?.id));
  if (selections.some((service) => rules.addons.find((rate) => rate.id === service?.id)?.kind === 'sightseeing')) {
    throw httpError(400, 'Select additional sightseeing days using the trip duration.');
  }
  for (const id of included) {
    if (!pricingRules.addons.some((entry) => entry.id === id && ['guide', 'meal', 'other'].includes(entry.kind))) {
      return no('An included service is unavailable. Ask for a quote before paying.');
    }
    selections.push({ id });
  }
  const price = calculate(customItem, pricingRules, { ...body, services: selections }, included);
  const upgrade = price.selections.find((service) => service.kind === 'vehicle');
  if ((body.custom.vehicle || 'sedan') !== (upgrade?.id || baseVehicle)) {
    return no('The selected vehicle has no approved online rate. Choose an available vehicle or request a quote.');
  }
  const extraDays = Math.max(0, duration - item.days.length);
  if (extraDays) {
    const ratePaise = custom.dayRatePaise ?? extensionRate(setups.get(item.id));
    if (!ratePaise) return no('Extra sightseeing days have no approved rate. Choose a shorter trip or request a quote.');
    const amountPaise = ratePaise * extraDays;
    price.items.splice(1, 0, { label: 'Additional sightseeing', quantity: extraDays, unit: 'day', ratePaise, amountPaise });
    price.totalPaise = number(price.totalPaise + amountPaise, 100, 100000000, 'the booking total');
  }
  return { item: customItem, price: { ...price, baseVehicle } };
}

function requirements(price, travel) {
  const result = new Map();
  function add(day, resource, quantity) {
    const id = day + ':' + resource;
    result.set(id, { day, resource, quantity: quantity + (result.get(id)?.quantity || 0) });
  }
  const vehicle = price.selections.find((entry) => entry.kind === 'vehicle')?.id || price.baseVehicle || 'sedan';
  for (let offset = 0; offset < price.duration; offset++) {
    const day = isoDay(price.date, offset);
    add(day, 'bookings', 1);
    add(day, vehicle, 1);
    for (const entry of price.selections) {
      if (['guide', 'other', 'meal'].includes(entry.kind)) {
        const perTraveller = entry.kind === 'meal' || ['person', 'person-day'].includes(entry.unit);
        add(day, entry.id, perTraveller ? price.adults + price.children : 1);
      }
    }
  }
  for (const entry of price.selections) {
    if (entry.kind === 'hotel') {
      for (let offset = 0; offset < entry.nights; offset++) add(isoDay(entry.checkIn || price.date, offset), entry.id, entry.rooms);
    }
    if (entry.kind === 'airport') {
      if (travel.airportPickup) add(price.date, entry.id, 1);
      if (travel.airportDrop) add(isoDay(price.date, price.duration - 1), entry.id, 1);
    }
  }
  return [...result.values()];
}

async function availability(resources) {
  const { results } = await database().prepare(`SELECT r.value AS need, COALESCE(c.capacity,0)-COALESCE((
    SELECT sum(quantity) FROM tourism_reservations h WHERE h.day=c.day AND h.resource=c.resource
    AND (h.expires IS NULL OR h.expires>unixepoch())),0) AS available
    FROM json_each(?) r LEFT JOIN tourism_capacity c ON c.day=json_extract(r.value,'$.day') AND c.resource=json_extract(r.value,'$.resource')`)
    .bind(JSON.stringify(resources)).all();
  return results.flatMap((row) => {
    const need = JSON.parse(row.need);
    return row.available < need.quantity ? [need] : [];
  });
}

function directLocations(travel) {
  const identify = (value) => {
    const prefix = value.split(' · ')[0].trim();
    if (/\b(patna|outstation|varanasi|rajgir|nalanda|ranchi|delhi|kolkata)\b/i.test(value)) return null;
    if (/^(gaya (?:international )?airport)$/i.test(prefix)) return 'airport';
    if (/^(gaya junction(?: railway station)?|gaya railway station)$/i.test(prefix)) return 'station';
    if (/^(hotel|gaya ji hotel|gaya hotel|bodh gaya hotel)$/i.test(prefix)) return 'hotel';
    return null;
  };
  const pickup = identify(travel.pickup), drop = identify(travel.drop);
  if (!pickup || !drop) throw httpError(409, 'Direct checkout supports a local Gaya or Bodh Gaya hotel, Gaya Junction or Gaya Airport. Choose one of those locations or request a quote for another address.');
  if (travel.airportPickup !== (pickup === 'airport') || travel.airportDrop !== (drop === 'airport')) {
    throw httpError(400, 'Match the airport transfer to the selected pickup or drop-off location.');
  }
}

function checkoutQuote(price, config) {
  const rules = config.packages?.[price.packageId] || config;
  const balanceDeadline = new Date(isoDay(price.date, rules.balanceAtCompletion ? price.duration - 1 : -rules.balanceDays) + 'T23:59:59+05:30').toISOString();
  const amount = rules.advanceType === 'fixed' ? rules.fixedAdvancePaise
    : Math.max(rules.minimumPaise, Math.ceil(price.totalPaise * rules.percentage / 100));
  const required = Math.min(price.totalPaise, Math.max(100, amount));
  const advancePaise = rules.advanceEnabled && Date.parse(balanceDeadline) > Date.now() + holdSeconds * 1000 &&
    price.totalPaise - required >= 100 ? required : null;
  return { advancePaise, balanceDeadline };
}

function availabilityRangeEnd(day, latestDay) {
  const start = new Date(day);
  const end = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 5, 0));
  end.setUTCDate(Math.min(start.getUTCDate(), end.getUTCDate()));
  const fourMonthsLater = end.toISOString().slice(0, 10);
  return fourMonthsLater < latestDay ? fourMonthsLater : latestDay;
}

async function calendar(day) {
  if (!enabled) throw httpError(503, 'Availability requires the Cloudflare database.');
  const date = dateOnly(day);
  const latestDay = shiftDate(379);
  const { results } = await database().prepare(`SELECT resource,capacity,COALESCE((
    SELECT sum(quantity) FROM tourism_reservations AS h WHERE h.day=c.day AND h.resource=c.resource
      AND (h.expires IS NULL OR h.expires>unixepoch())),0) AS reserved
    FROM tourism_capacity c WHERE day=? ORDER BY resource`).bind(date).all();
  const setups = await readSetups();
  const resources = new Map([['bookings', 'Maximum bookings'], ['sedan', 'AC sedans']]);
  for (const setup of setups.values()) {
    for (const extra of setup.addons) {
      if (extra.kind !== 'sightseeing') resources.set(extra.id, extra.label + (extra.kind === 'meal' ? ' · portions' : ''));
    }
  }
  return { capacities: results, resources: [...resources], latestDay, maxRangeEnd: availabilityRangeEnd(date, latestDay) };
}
async function saveCalendar(day, capacities, endDay) {
  if (!enabled) throw httpError(503, 'Availability requires the Cloudflare database.');
  const date = dateOnly(day);
  const end = endDay == null ? date : dateOnly(endDay);
  if (date < shiftDate(0) || end < date || end > availabilityRangeEnd(date, shiftDate(379))) {
    throw httpError(400, 'Choose a date range of up to four calendar months within the booking calendar.');
  }
  const { resources } = await calendar(date);
  const known = new Set(resources.map(([id]) => id));
  const entries = Object.entries(capacities || {});
  if (!entries.length || entries.length > 100) throw httpError(400, 'Choose availability limits to save.');
  const limits = Object.fromEntries(entries.map(([id, quantity]) => {
    if (!resourcePattern.test(id) || !known.has(id)) throw httpError(400, 'Unknown booking resource.');
    return [id, number(quantity, 0, 999, 'the availability limit')];
  }));
  try {
    await database().prepare(`WITH RECURSIVE days(day) AS (
      VALUES (?) UNION ALL SELECT date(day,'+1 day') FROM days WHERE day < ?
    )
    INSERT INTO tourism_capacity(day,resource,capacity)
      SELECT days.day,key,value FROM days CROSS JOIN json_each(?) WHERE true
      ON CONFLICT(day,resource) DO UPDATE SET capacity=excluded.capacity`).bind(date, end, JSON.stringify(limits)).run();
  } catch (error) {
    if (String(error.message).includes('TOURISM_CAPACITY_IN_USE')) throw httpError(409, 'A limit cannot be lower than existing reservations.');
    throw error;
  }
  return calendar(date);
}

function bookedInclusions(price) {
  const upgrade = price.selections.find((service) => service.kind === 'vehicle');
  const vehicle = upgrade && upgrade.label.replace(/ upgrade$/i, '') + ' with driver';
  const inclusions = vehicle ? [vehicle, ...price.inclusions.filter((line) => !/\b(?:sedan|private ac cab)\b/i.test(line))] : [...price.inclusions];
  for (const service of price.selections) {
    if (service.kind === 'hotel') inclusions.push(service.label + ' · ' + service.rooms + ' room(s), ' + service.nights + ' night(s)');
    if (service.kind === 'guide' || service.kind === 'meal') inclusions.push(service.label + ' · ' + price.duration + ' day(s)');
    if (service.kind === 'airport') inclusions.push(service.label + ' · ' + service.transfers + ' transfer(s)');
  }
  return [...new Set(inclusions)];
}

module.exports = { enabled, settings, saveSettings, publicProfiles, customPricing, makeItinerary, requirements, availability, directLocations, checkoutQuote, calendar, saveCalendar, holdSeconds, nowSeconds, bookedInclusions };
