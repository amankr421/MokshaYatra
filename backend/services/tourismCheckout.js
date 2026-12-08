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
const resourcePattern = /^(bookings|sedan|[a-z0-9-]{1,36})$/;

function number(value, min, max, label) {
  if (!Number.isSafeInteger(value) || value < min || value > max) throw httpError(400, 'Check ' + label + '.');
  return value;
}
function policy(input) {
  return { advanceEnabled: input.advanceEnabled === true, percentage: number(input.percentage, 1, 100, 'the advance percentage'),
    minimumPaise: number(input.minimumPaise, 0, 100000000, 'the minimum advance'),
    balanceDays: number(input.balanceDays, 0, 30, 'the balance deadline') };
}
async function settings(publishedCatalog) {
  const stored = (await SiteContent.findById(key).lean())?.data;
  if (stored) return stored;
  const published = publishedCatalog || await catalog();
  const visible = new Set(published.destinations.map((place) => place.id));
  const custom = {};
  for (const [index, area] of areas.entries()) {
    const pack = published.packages.find((item) => item.id === routeIds[index]);
    if (!pack?.pricePaise) continue;
    custom[area] = {
      enabled: true, packageId: pack.id, basePaise: pack.pricePaise, vehicleId: 'sedan', maxStopsPerDay: 8, maxDistanceKm: 80, maxHours: 8,
      allowedStops: [...new Set(pack.days.flatMap((day) => [...day.stops, ...(day.alternatives || [])]))].filter((id) => visible.has(id)),
      included: pack.inclusions.filter((line) => !/sedan|hours/i.test(line)), includedAddons: [],
    };
  }
  return { ...defaultPolicy, packages: {}, custom, closed: false };
}

async function saveSettings(input) {
  const output = {
    ...policy(input), closed: input.closed === true, packages: {}, custom: {},
  };
  const setups = await readSetups();
  for (const id of standardIds) {
    if (input.packages?.[id]) output.packages[id] = policy(input.packages[id]);
  }
  for (const area of areas) {
    const value = input.custom?.[area];
    if (!value || (value.enabled !== true && !value.basePaise)) continue;
    const packageId = choice(value.packageId, [...standardIds]);
    const allowedStops = [...new Set(array(value.allowedStops, 23, (stop) => text(stop, 64, true)))];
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

function customPricing(body, config, published, setups) {
  const custom = config.custom?.[body.custom.area];
  const no = (message) => { throw httpError(409, message); };
  if (!custom?.enabled) return no('This route needs a quote until custom rates and availability are configured.');
  const item = published.packages.find((entry) => entry.id === custom.packageId);
  if (!item) return no('This route needs a quote while its base package is unavailable.');
  const stops = [...new Set(array(body.custom.stops, 23, (stop) => text(stop, 64, true)))];
  const byId = new Map(published.destinations.map((place) => [place.id, place]));
  const itinerary = item.days.map((day, index) => {
    const allowed = new Set([...day.stops, ...(day.alternatives || [])]);
    const selected = stops.filter((id) => allowed.has(id));
    if (!selected.length || selected.length > custom.maxStopsPerDay) return no('The selected stops need a manually planned route.');
    return { title: 'Day ' + (index + 1) + ' · ' + day.title, stops: selected,
      text: selected.map((id) => byId.get(id)?.title || id).join(', ') };
  });
  if (stops.some((id) => !byId.has(id) || (body.custom.area !== 'Both cities' && byId.get(id).area !== body.custom.area) ||
      !custom.allowedStops.includes(id) || !itinerary.some((day) => day.stops.includes(id))) ||
      body.custom.duration !== item.days.length) return no('These destinations or this duration need a custom quotation.');
  if (body.notes || body.custom.special || body.custom.flexible || body.custom.manual) return no('The team needs to review your special arrangements before you pay.');
  const baseVehicle = custom.vehicleId || 'sedan';
  const rules = setupFor(item, setups);
  const extra = rules.addons.find((entry) => entry.id === baseVehicle && entry.kind === 'vehicle');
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
  for (const id of included) {
    if (!pricingRules.addons.some((entry) => entry.id === id && ['guide', 'meal', 'other'].includes(entry.kind))) {
      return no('An included service is unavailable. Ask for a quote before paying.');
    }
    selections.push({ id });
  }
  return { item: customItem, price: { ...calculate(customItem, pricingRules, { ...body, services: selections }, included), baseVehicle } };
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
      if (['guide', 'other', 'meal'].includes(entry.kind)) add(day, entry.id, entry.kind === 'meal' ? price.adults + price.children : 1);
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
  return results.every((row) => row.available >= JSON.parse(row.need).quantity);
}

function checkoutQuote(price, config) {
  const rules = config.packages?.[price.packageId] || config;
  const balanceDeadline = new Date(isoDay(price.date, -rules.balanceDays) + 'T23:59:59+05:30').toISOString();
  const required = Math.min(price.totalPaise, Math.max(100, rules.minimumPaise, Math.ceil(price.totalPaise * rules.percentage / 100)));
  const advancePaise = rules.advanceEnabled && Date.parse(balanceDeadline) > Date.now() + holdSeconds * 1000 &&
    price.totalPaise - required >= 100 ? required : null;
  return { advancePaise, balanceDeadline };
}

async function calendar(day) {
  if (!enabled) throw httpError(503, 'Availability requires the Cloudflare database.');
  const { results } = await database().prepare(`SELECT resource,capacity,COALESCE((
    SELECT sum(quantity) FROM tourism_reservations AS h WHERE h.day=c.day AND h.resource=c.resource
      AND (h.expires IS NULL OR h.expires>unixepoch())),0) AS reserved
    FROM tourism_capacity c WHERE day=? ORDER BY resource`).bind(dateOnly(day)).all();
  const setups = await readSetups();
  const resources = new Map([['bookings', 'Maximum bookings'], ['sedan', 'AC sedans']]);
  for (const setup of setups.values()) {
    for (const extra of setup.addons) {
      if (extra.kind !== 'sightseeing') resources.set(extra.id, extra.label + (extra.kind === 'meal' ? ' · portions' : ''));
    }
  }
  return { capacities: results, resources: [...resources] };
}
async function saveCalendar(day, capacities, endDay) {
  if (!enabled) throw httpError(503, 'Availability requires the Cloudflare database.');
  const date = dateOnly(day);
  const end = endDay == null ? date : dateOnly(endDay);
  if (date < shiftDate(0) || end > shiftDate(379) || end < date || end > isoDay(date, 30)) {
    throw httpError(400, 'Choose an inclusive date range of up to 31 days within the booking calendar.');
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

module.exports = { enabled, settings, saveSettings, customPricing, requirements, availability, checkoutQuote, calendar, saveCalendar, holdSeconds, nowSeconds };
