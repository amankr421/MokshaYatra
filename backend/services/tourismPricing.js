const { SiteContent } = require('../persistence');
const httpError = require('./httpError');
const { text, dateOnly, array, choice } = require('./tourismCatalog');

const units = ['person', 'room', 'night', 'day', 'transfer', 'trip', 'person-day', 'room-night'];
const services = ['vehicle', 'hotel', 'guide', 'meal', 'airport', 'sightseeing', 'other'];
const standardIds = new Set(require('../../shared/tourism/packages.json')
  .filter((item) => !item.archived && !item.quoteOnly).map(({ id }) => id));
const calendar = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' });
const shiftDate = (days) => calendar.format(Date.now() + days * 86400000);
function integer(value, min, max, label) {
  if (!Number.isSafeInteger(value) || value < min || value > max) throw httpError(400, 'Check ' + label + '.');
  return value;
}

function validateSetup(input) {
  const addons = array(input.addons, 24, (extra) => {
    const id = text(extra?.id, 36, true);
    if (!/^[a-z0-9-]+$/.test(id)) throw httpError(400, 'Use letters, numbers and hyphens in service codes.');
    const kind = choice(extra.kind, services);
    const unit = choice(extra.unit, units);
    if (kind === 'hotel' && !['room', 'night', 'room-night'].includes(unit)) throw httpError(400, 'Choose a room or night pricing unit for hotels.');
    if (kind === 'airport' && unit !== 'transfer') throw httpError(400, 'Airport service must be priced per transfer.');
    if (kind === 'sightseeing' && !['day', 'person-day'].includes(unit)) throw httpError(400, 'Additional sightseeing must be priced by day.');
    const amountPaise = extra.amountPaise == null ? null : integer(extra.amountPaise, 1, 100000000, 'the service rate');
    if (extra.enabled === true && amountPaise == null) throw httpError(400, 'Set a positive rate before enabling a service.');
    return { id, kind, unit, amountPaise, enabled: extra.enabled === true, label: text(extra.label, 100, true),
      ...(kind === 'vehicle' && extra.luggageCapacity != null && { luggageCapacity: integer(extra.luggageCapacity, 0, 40, 'luggage capacity') }),
      ...(kind === 'meal' && extra.mealPlan === true && { mealPlan: true }),
      ...((kind === 'hotel' || kind === 'vehicle') && { capacity: integer(extra.capacity, 1, 40, 'the room or vehicle capacity') }) };
  });
  if (new Set(addons.map(({ id }) => id)).size !== addons.length) throw httpError(400, 'Use a unique service code for each add-on.');
  return {
    enabled: input.enabled === true,
    maxPeople: integer(input.maxPeople, 1, 40, 'the maximum group size'),
    vehicleCapacity: integer(input.vehicleCapacity, 1, 40, 'the standard vehicle capacity'),
    ...(input.luggageCapacity != null && { luggageCapacity: integer(input.luggageCapacity, 0, 40, 'standard luggage capacity') }),
    leadDays: integer(input.leadDays, 0, 60, 'the minimum advance booking days'),
    maxAdvanceDays: integer(input.maxAdvanceDays ?? 366, input.leadDays, 366, 'the last advance booking day'),
    terms: text(input.terms, 2000, true), addons,
  };
}

async function readSetups() {
  const rows = await SiteContent.find({ kind: 'tourism-pricing' }).limit(10).lean();
  return new Map(rows.map((record) => [record._id.slice('tourism-pricing:'.length), record.data]));
}

function setupFor(item, setups, includeDisabled = false) {
  const stored = setups.get(item.id);
  if (!stored) return { enabled: false, maxPeople: 4, addons: [] };
  return { ...stored, earliest: shiftDate(stored.leadDays), latest: shiftDate(stored.maxAdvanceDays ?? 366),
    enabled: includeDisabled ? stored.enabled : stored.enabled && !!item.pricePaise,
    addons: includeDisabled ? stored.addons : stored.addons.filter((extra) => extra.enabled) };
}

async function saveSetup(id, input) {
  const data = validateSetup(input || {});
  await SiteContent.updateOne({ _id: 'tourism-pricing:' + id }, { $set: { kind: 'tourism-pricing', data } }, { upsert: true });
  return data;
}

function calculate(item, setup, fields, included = new Set()) {
  if (!item?.pricePaise || !setup?.enabled) throw httpError(409, 'Standard booking is currently unavailable. Request a custom quotation.');
  const date = dateOnly(fields.date);
  if (date < setup.earliest || date > (setup.latest || shiftDate(366))) throw httpError(400, 'Choose a travel date within the booking window.');
  const adults = integer(fields.adults, 1, setup.maxPeople, 'the number of adults');
  const children = integer(fields.children, 0, setup.maxPeople - adults, 'the group size');
  const people = adults + children;
  const selected = array(fields.services, 24, (value) => value);
  const extras = new Map(setup.addons.map((extra) => [extra.id, extra]));
  const counts = {};
  const items = [{ label: item.title, quantity: 1, unit: 'trip', ratePaise: item.pricePaise, amountPaise: item.pricePaise }];
  const selectedIds = new Set();
  if (selected.some((entry) => entry?.id === 'gaya-airport-sedan') && selected.some((entry) => extras.get(entry?.id)?.kind === 'vehicle')) {
    throw httpError(400, 'Request a custom quote for an upgraded airport transfer.');
  }
  const mealSelections = selected.map((entry) => extras.get(entry?.id)).filter((extra) => extra?.kind === 'meal');
  if (mealSelections.length > 1 && mealSelections.some((extra) => extra.mealPlan)) throw httpError(400, 'Choose the full meal plan or individual meals.');
  const days = item.days.length;
  const additionalDays = selected.filter((entry) => extras.get(entry?.id)?.kind === 'sightseeing')
    .reduce((total, entry) => total + integer(entry.days, 1, 14 - days, 'additional sightseeing days'), 0);
  const duration = integer(days + additionalDays, 1, 14, 'the total duration');
  let capacity = setup.vehicleCapacity;
  let luggageCapacity = setup.luggageCapacity;
  const selections = [];
  for (const entry of selected) {
    const extra = extras.get(entry?.id);
    if (!extra?.enabled || selectedIds.has(extra.id)) throw httpError(400, 'Choose available services without duplicates.');
    selectedIds.add(extra.id);
    counts[extra.kind] = (counts[extra.kind] || 0) + 1;
    if (!['other', 'meal'].includes(extra.kind) && counts[extra.kind] > 1) throw httpError(400, 'Choose one option for each service.');
    const rooms = extra.kind === 'hotel' ? integer(entry.rooms, Math.ceil(people / extra.capacity), people, 'room occupancy') : 1;
    const nights = extra.kind === 'hotel' ? integer(entry.nights, 1, duration, 'the number of nights') : duration;
    const transfers = extra.kind === 'airport' ? integer(entry.transfers, 1, 2, 'airport transfers') : 1;
    const chargedDays = extra.kind === 'sightseeing' ? entry.days : duration;
    const quantity = { person: people, room: rooms, night: nights, day: chargedDays, transfer: transfers, trip: 1,
      'person-day': people * chargedDays, 'room-night': rooms * nights }[extra.unit];
    if (extra.kind === 'hotel' && ((extra.unit === 'room' && nights !== 1) || (extra.unit === 'night' && rooms !== 1))) {
      throw httpError(400, 'Use a nightly room rate for a stay with multiple rooms and nights.');
    }
    let stay;
    if (extra.kind === 'hotel' && (entry.checkIn || entry.checkOut)) {
      const checkIn = dateOnly(entry.checkIn), checkOut = dateOnly(entry.checkOut);
      const dayMs = 86400000;
      if (checkIn < date || (Date.parse(checkOut) - Date.parse(date)) / dayMs > duration ||
          (Date.parse(checkOut) - Date.parse(checkIn)) / dayMs !== nights) {
        throw httpError(400, 'Check hotel dates and nights against your itinerary.');
      }
      stay = { checkIn, checkOut };
    }
    if (extra.kind === 'vehicle') { capacity = extra.capacity; luggageCapacity = extra.luggageCapacity; }
    const ratePaise = included.has(extra.id) ? 0 : extra.amountPaise;
    items.push({ label: included.has(extra.id) ? extra.label + ' (included)' : extra.label, unit: extra.unit, quantity, ratePaise, amountPaise: quantity * ratePaise });
    selections.push({ id: extra.id, label: extra.label, kind: extra.kind, unit: extra.unit,
      ...(extra.kind === 'hotel' && { rooms, nights, ...stay }), ...(extra.kind === 'airport' && { transfers }), ...(extra.kind === 'sightseeing' && { days: entry.days }) });
  }
  if (people > capacity) throw httpError(400, 'Choose a vehicle with enough seats for this group.');
  if (fields.luggage != null) {
    const luggage = integer(fields.luggage, 0, 40, 'the luggage count');
    if (luggageCapacity != null && luggage > luggageCapacity) throw httpError(400, 'Choose a vehicle with enough luggage space or request a custom quote.');
  }
  const totalPaise = integer(items.reduce((sum, item) => sum + item.amountPaise, 0), 100, 100000000, 'the booking total');
  const itinerary = additionalDays ? [...item.days, ...Array.from({ length: additionalDays }, () => ({
    title: 'Additional local sightseeing', stops: [], text: 'Sightseeing within the package area and the agreed daily limits.',
  }))] : item.days;
  return { packageId: item.id, date, adults, children, duration, selections, items, totalPaise,
    inclusions: item.inclusions, exclusions: item.exclusions, itinerary, terms: setup.terms };
}

module.exports = { standardIds, readSetups, setupFor, saveSetup, validateSetup, calculate, shiftDate };
