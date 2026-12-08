const { database } = require('../d1/context');
const { dateOnly } = require('./tourismCatalog');
const { calculate, setupFor, standardIds } = require('./tourismPricing');
const checkout = require('./tourismCheckout');
const httpError = require('./httpError');

const shift = (date, days) => new Date(Date.parse(date) + days * 86400000).toISOString().slice(0, 10);
const validDay = (day) => { try { return dateOnly(day); } catch { return null; } };
const inRange = (value, min, max) => Number.isSafeInteger(value) && value >= min && value <= max;

async function inspectDraft(body, published, setups, config, paymentEnabled) {
  const custom = body.custom;
  const profile = custom && Object.hasOwn(config.custom, custom.area) ? config.custom[custom.area] : null;
  const item = published.packages.find((entry) => standardIds.has(entry.id) && entry.id === (custom ? profile?.packageId : body.packageId));
  const issues = [];
  const issue = (field, message, options = {}) => issues.push({ field, message, ...options });
  if (!item || (custom && !profile?.enabled)) {
    issue('route', 'This route needs supplier confirmation and a personalized quote.', { quote: true });
    return { issues };
  }
  const setup = setupFor(item, setups);
  if (!setup.enabled) {
    issue('route', 'Online pricing for this package is temporarily unavailable.', { quote: true });
    return { issues };
  }
  if (!Array.isArray(body.services) || body.services.length > 24) throw httpError(400, 'Choose up to 24 services.');
  if (custom && (!Array.isArray(custom.stops) || custom.stops.length > 23)) throw httpError(400, 'Choose up to 23 stops.');
  const labels = new Map(setup.addons.map((extra) => [extra.id, extra]));
  const group = body.adults + body.children;
  const groupValid = inRange(body.adults, 1, setup.maxPeople) && inRange(body.children, 0, setup.maxPeople - body.adults);
  if (!groupValid) issue('travellers', 'This package supports up to ' + setup.maxPeople + ' travellers online. Change the group size or ask us to arrange a larger group.', { quote: true });
  if (!inRange(body.luggage, 0, 40)) issue('vehicle', 'Enter a luggage count from 0 to 40.');
  const people = groupValid ? group : 1;
  const requested = new Map();
  for (const entry of body.services) {
    const rate = labels.get(entry?.id);
    if (!rate) { issue('services', 'A selected service has no approved online rate. Remove it or request a quote.', { quote: true }); continue; }
    if (requested.has(rate.id)) issue(rate.kind, rate.label + ' is selected twice. Keep one selection.');
    requested.set(rate.id, { ...entry, ...rate });
  }
  const included = new Set(profile?.includedAddons || []);
  for (const id of included) {
    const rate = labels.get(id);
    if (!rate) { issue('services', 'An included service has no approved online rate. Please request a quote.', { quote: true }); continue; }
    requested.set(id, rate);
  }
  const all = [...requested.values()];
  for (const kind of ['vehicle', 'hotel', 'guide', 'airport', 'sightseeing']) {
    if (all.filter((entry) => entry.kind === kind).length > 1) issue(kind, 'Choose one option in this category.');
  }
  const meals = all.filter((entry) => entry.kind === 'meal');
  if (meals.length > 1 && meals.some((entry) => entry.mealPlan)) issue('meal', 'Choose either the full meal plan or individual meals.');
  const extraDays = all.find((entry) => entry.kind === 'sightseeing');
  const minDays = item.days.length;
  const duration = custom ? custom.duration : minDays + (extraDays?.days || 0);
  const maximum = custom ? profile.maxDuration : 14;
  const goodDuration = inRange(duration, 1, maximum);
  const days = goodDuration ? duration : minDays;
  if (!goodDuration || (extraDays && (custom || !inRange(extraDays.days, 1, 14 - minDays)))) {
    issue('duration', 'Choose a duration of up to ' + maximum + ' days for online booking.', { quote: Boolean(custom) });
  }
  if (custom) {
    const allowed = new Set(profile.allowedStops);
    const byId = new Map(published.destinations.map((place) => [place.id, place]));
    const unique = [...new Set(custom.stops)];
    const approved = unique.map((id) => byId.get(id)).filter((place) => place && allowed.has(place.id) &&
      (custom.area === 'Both cities' || place.area === custom.area));
    if (!unique.length) issue('route', 'Choose at least one sightseeing stop.');
    for (const id of unique.filter((id) => !approved.some((place) => place.id === id))) {
      issue('route', (byId.get(id)?.title || 'An unlisted stop') + ' needs a quote on this route. Remove it or choose an approved stop.', { quote: true, removeStop: id });
    }
    if (approved.length && goodDuration) {
      try { checkout.makeItinerary(approved, days, profile); }
      catch (error) { if (error.statusCode !== 409) throw error; issue('route', error.message); }
    }
    const publicProfile = checkout.publicProfiles({ custom: { [custom.area]: profile } }, published, setups)[custom.area];
    if (days > minDays && publicProfile.additionalDayPaise == null) issue('duration', 'Extra sightseeing days have no approved rate. Shorten the trip or request a quote.', { quote: true });
    if (custom.flexible) issue('date', 'Choose fixed travel dates and duration to book online, or request a quote for flexible travel.', { quote: true });
    if (custom.special || custom.manual || body.notes) issue('preferences', 'Your special arrangements need supplier confirmation.', { quote: true });
  }
  const date = validDay(body.date);
  const { earliest, latest } = setup;
  const inWindow = (day) => !!day && day >= earliest && day <= latest;
  if (!date && !custom?.flexible) issue('date', 'Choose a travel date.');
  if (date && !inWindow(date)) issue('date', 'Choose a date within the package booking window, from ' + earliest + ' to ' + latest + '.');
  for (const field of ['pickup', 'drop']) {
    if (!body[field]?.trim?.()) { issue(field, 'Choose a ' + (field === 'drop' ? 'drop-off' : 'pickup') + ' location.'); continue; }
    try {
      const useAirport = body[field === 'pickup' ? 'airportPickup' : 'airportDrop'] === true;
      checkout.directLocations({ pickup: body[field], drop: body[field], airportPickup: useAirport, airportDrop: useAirport });
    } catch (error) { if (!error.statusCode) throw error; issue(field, error.message, { quote: error.statusCode === 409 }); }
  }
  if (typeof body.name !== 'string' || !body.name.trim() || body.name.trim().length > 120) issue('contact', 'Enter the lead traveller’s name.');
  if (typeof body.phone !== 'string' || !/^\+?[0-9]{7,15}$/.test(body.phone.replace(/[\s()-]/g, ''))) issue('contact', 'Enter a valid mobile number.');
  const base = profile?.vehicleId || 'sedan';
  const airport = all.find((entry) => entry.kind === 'airport');
  const airportTrips = Number(body.airportPickup === true) + Number(body.airportDrop === true);
  if (airportTrips !== (airport?.transfers || 0)) issue('pickup', 'Choose a priced Gaya Airport transfer or a local hotel or station.', { quote: airportTrips > 0 && !airport });
  const vehicleChoices = [{ id: 'sedan', label: 'AC sedan', capacity: setup.vehicleCapacity, luggageCapacity: setup.luggageCapacity, amountPaise: 0 },
    ...setup.addons.filter((extra) => extra.kind === 'vehicle')].filter((extra) => base === 'sedan' || extra.id === base);
  const selectedVehicle = custom?.vehicle || all.find((entry) => entry.kind === 'vehicle')?.id || base;
  const hotels = setup.addons.filter((extra) => extra.kind === 'hotel');
  const hotel = all.find((entry) => entry.kind === 'hotel');
  const minRooms = (rate) => Math.ceil(people / rate.capacity);
  const checkIn = hotel?.checkIn ? validDay(hotel.checkIn) : date;
  if (hotel) {
    if (!inRange(hotel.rooms, minRooms(hotel), people)) issue('hotel', hotel.label + ' needs at least ' + minRooms(hotel) + ' room(s) for your group.', { rooms: minRooms(hotel) });
    if (!inRange(hotel.nights, 1, days) || (hotel.checkIn && (!checkIn || (date && (checkIn < date || shift(checkIn, hotel.nights || 1) > shift(date, days))))) ||
        (hotel.checkOut && hotel.checkOut !== (checkIn && shift(checkIn, hotel.nights || 1)))) issue('hotel', 'Keep hotel check-in and room nights within the trip.');
    if ((hotel.unit === 'night' && hotel.rooms > 1) || (hotel.unit === 'room' && hotel.nights > 1)) issue('hotel', hotel.label + ' has no approved rate for that room and night combination.', { quote: true });
  }
  const initialMonth = earliest.slice(0, 7) + '-01';
  const finalMonth = latest.slice(0, 7) + '-01';
  const month = validDay(body.month) && body.month.endsWith('-01') && body.month >= initialMonth && body.month <= finalMonth
    ? body.month : (inWindow(date) ? date : earliest).slice(0, 7) + '-01';
  const monthEnd = shift(month.slice(0, 7) + '-01', 32).slice(0, 7) + '-01';
  const first = date && inWindow(date) ? shift(date, -14) : earliest;
  const last = date && inWindow(date) ? shift(date, 14) : shift(earliest, 30);
  const { results } = await database().prepare(`SELECT c.day,c.resource,c.capacity-COALESCE((
    SELECT sum(r.quantity) FROM tourism_reservations r WHERE r.day=c.day AND r.resource=c.resource
      AND (r.expires IS NULL OR r.expires>unixepoch())),0) AS available FROM tourism_capacity c
    WHERE c.day BETWEEN ? AND ? OR c.day BETWEEN ? AND ?`).bind(month, shift(monthEnd, days), first, shift(last, days)).all();
  const free = new Map(results.map((row) => [row.day + ':' + row.resource, row.available]));
  const enabled = !config.closed && paymentEnabled;
  const enough = (need) => (free.get(need.day + ':' + need.resource) || 0) >= need.quantity;
  const nights = hotel?.nights && inRange(hotel.nights, 1, days) ? hotel.nights : 1;
  const offset = checkIn && date ? Math.max(0, Math.min(days - nights, (Date.parse(checkIn) - Date.parse(date)) / 86400000)) : 0;
  const serviceSet = all.filter((entry) => !['vehicle', 'hotel', 'sightseeing'].includes(entry.kind));
  const needs = (day, vehicle, stay, extras = serviceSet, rooms = stay ? minRooms(stay) : 0, count = nights) =>
    checkout.requirements({ date: day, duration: days, adults: people, children: 0, baseVehicle: vehicle,
      selections: [...extras, ...(stay ? [{ ...stay, rooms, nights: count, checkIn: shift(day, offset) }] : [])],
    }, body);
  const vehicleReason = (rate) => groupValid && rate.capacity < people ? 'Seats up to ' + rate.capacity + '.'
    : inRange(body.luggage, 0, 40) && rate.luggageCapacity != null && body.luggage > rate.luggageCapacity ? 'Fits up to ' + rate.luggageCapacity + ' bags.'
    : airportTrips && rate.id !== 'sedan' ? 'The online airport rate is for sedans.' : '';
  const vehicles = vehicleChoices.map((rate) => {
    const reason = vehicleReason(rate) || (inWindow(date) && needs(date, rate.id, null, []).some((need) => need.resource === rate.id && !enough(need))
      ? 'Unavailable for one or more trip dates.' : '');
    return { id: rate.id, label: rate.label, ratePaise: rate.id === base ? 0 : rate.amountPaise,
      suitable: !vehicleReason(rate), available: !reason && inWindow(date), reason };
  });
  const recommendation = vehicles.filter((rate) => rate.available).sort((a, b) => a.ratePaise - b.ratePaise)[0];
  const selectedRate = vehicles.find((rate) => rate.id === selectedVehicle);
  if (!selectedRate?.suitable) issue('vehicle', (selectedRate?.label || 'Selected vehicle') + ' · ' + (selectedRate?.reason || 'No approved rate on this route.'),
    { vehicle: recommendation?.id, alternative: recommendation?.label, quote: !vehicles.some((rate) => rate.suitable) });
  const candidates = hotels.map((rate) => {
    const roomCount = rate.id === hotel?.id && inRange(hotel.rooms, minRooms(rate), people) ? hotel.rooms : minRooms(rate);
    const priced = (rate.unit !== 'night' || roomCount === 1) && (rate.unit !== 'room' || nights === 1);
    const missing = inWindow(date) && needs(date, base, rate, [], roomCount).some((need) => need.resource === rate.id && !enough(need));
    return { id: rate.id, label: rate.label, rooms: minRooms(rate), available: priced && !missing && inWindow(date),
      reason: !priced ? 'This rate does not cover your room and night count.' : missing ? 'Rooms unavailable for at least one night.' : '' };
  });
  const services = setup.addons.filter((rate) => ['guide', 'meal', 'other', 'airport'].includes(rate.kind)).map((rate) => {
    const availabilityBody = rate.kind === 'airport' && !airportTrips ? { ...body, airportPickup: true } : body;
    const missing = inWindow(date) && checkout.requirements({ date, duration: days, adults: people, children: 0, baseVehicle: base, selections: [rate] },
      availabilityBody).some((need) => need.resource === rate.id && !enough(need));
    return { id: rate.id, available: inWindow(date) && !missing, reason: missing ? 'Unavailable for one or more trip dates.' : '' };
  });
  const suitable = vehicleChoices.filter((rate) => !vehicleReason(rate));
  const activeVehicles = selectedRate?.suitable && (body.chooseVehicle !== true) ? [selectedVehicle] : suitable.map((rate) => rate.id);
  const roomCount = hotel && inRange(hotel.rooms, minRooms(hotel), people) ? hotel.rooms : hotel ? minRooms(hotel) : 0;
  const fits = (day) => enabled && inWindow(day) && activeVehicles.some((id) => needs(day, id, hotel, serviceSet, roomCount).every(enough));
  const availableDates = [];
  const otherDates = [];
  for (let day = month; day < monthEnd; day = shift(day, 1)) {
    if (fits(day)) availableDates.push(day);
  }
  for (let day = first; day <= last; day = shift(day, 1)) {
    if (day !== date && fits(day)) otherDates.push(day);
  }
  if (date && enabled && activeVehicles.length && !fits(date) && otherDates.length < 3) {
    const { results: more } = await database().prepare(`
      WITH RECURSIVE offsets(n) AS (VALUES (0) UNION ALL SELECT n+1 FROM offsets WHERE n+1<?),
      candidates AS (
        SELECT day FROM tourism_capacity WHERE resource='bookings' AND day BETWEEN ? AND ? AND day NOT BETWEEN ? AND ? AND capacity>0
        ORDER BY ABS(julianday(day)-julianday(?)),day LIMIT 40
      ), needed AS (
        SELECT DISTINCT date(day,'+'||n||' days') AS day FROM candidates CROSS JOIN offsets
      )
      SELECT c.day,c.resource,c.capacity-COALESCE((
        SELECT sum(r.quantity) FROM tourism_reservations r WHERE r.day=c.day AND r.resource=c.resource
          AND (r.expires IS NULL OR r.expires>unixepoch())),0) AS available,candidates.day AS start_day
      FROM needed JOIN tourism_capacity c USING(day) LEFT JOIN candidates ON candidates.day=c.day AND c.resource='bookings'`)
      .bind(days, earliest, latest, first, last, date).all();
    for (const row of more) free.set(row.day + ':' + row.resource, row.available);
    for (const day of more.flatMap((row) => row.start_day ? [row.start_day] : [])) {
      if (fits(day)) otherDates.push(day);
    }
  }
  const suggestions = [...new Set([...otherDates, ...availableDates])].filter((day) => day !== date)
    .sort((a, b) => Math.abs(Date.parse(a) - Date.parse(date || earliest)) - Math.abs(Date.parse(b) - Date.parse(date || earliest))).slice(0, 3);
  if (inWindow(date) && enabled) {
    const vehicle = selectedRate?.suitable && body.chooseVehicle !== true ? selectedVehicle : recommendation?.id;
    const missing = needs(date, vehicle || base, hotel, serviceSet, roomCount).filter((need) => !enough(need));
    const resourceIds = [...new Set(missing.map((need) => need.resource))];
    for (const id of resourceIds) {
      if (!vehicle && id === base && !suitable.length) continue;
      const field = id === 'bookings' ? 'date' : labels.get(id)?.kind || 'vehicle';
      const name = id === 'bookings' ? 'Trip capacity' : labels.get(id)?.label || 'AC sedan';
      const dates = missing.filter((need) => need.resource === id).map((need) => need.day);
      const alternative = field === 'hotel' ? candidates.find((rate) => rate.available && rate.id !== id)
        : field === 'vehicle' ? recommendation : services.find((entry) => entry.available && labels.get(entry.id)?.kind === field && entry.id !== id);
      issue(field, name + ' is unavailable', { resource: id, dates,
        ...(alternative && { alternative: alternative.label || labels.get(alternative.id)?.label, [field === 'vehicle' ? 'vehicle' : 'replacement']: alternative.id }) });
    }
  }
  if (!enabled) issue('date', 'Online checkout is temporarily unavailable. Please check again later.');
  let estimate;
  const draft = { ...body, date: inWindow(date) ? date : earliest };
  try {
    const price = custom ? checkout.customPricing(draft, config, published, setups).price : calculate(item, setup, draft);
    estimate = { items: price.items, totalPaise: price.totalPaise };
  } catch (error) {
    if (![400, 409].includes(error.statusCode)) throw error;
    if (!issues.length) issue(custom ? 'route' : 'services', error.message);
  }
  return { issues, estimate, earliest, latest, month, availableDates, suggestions, vehicles, hotels: candidates, services, recommendation };
}

module.exports = inspectDraft;
