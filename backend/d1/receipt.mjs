import { PDFDocument, PDFString, rgb, StandardFonts } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import receiptFont from '../assets/fonts/NotoSansDevanagari.ttf';
import templePhoto from '../../client/public/assets/images/temple 2.jpg';

const textColor = rgb(0.19, 0.14, 0.11);
const maroon = rgb(0.41, 0.13, 0.09);
const cream = rgb(0.97, 0.94, 0.87);
const gold = rgb(0.72, 0.53, 0.25);
const indiaDate = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeZone: 'Asia/Kolkata' });
const indiaTime = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' });
const money = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const amount = (paise) => `INR ${money.format(paise / 100)}`;

export async function renderReceipt(booking, transfer, demo, snapshot, tripUrl) {
  const document = await PDFDocument.create();
  document.setTitle('MokshaYatra payment receipt');
  document.setAuthor('MokshaYatra');
  const page = document.addPage([595.28, 841.89]);
  const regular = await document.embedFont(StandardFonts.Helvetica);
  const bold = await document.embedFont(StandardFonts.HelveticaBold);
  let travellerFont = regular;
  if (/[^\x20-\x7e\xa0-\xff]/u.test(booking.name)) {
    document.registerFontkit(fontkit);
    travellerFont = await document.embedFont(receiptFont, { subset: true });
  }

  const text = (value, x, y, options) => page.drawText(String(value).replace(/[\u2009\u202f]/g, ' '), {
    x, y, size: 10, font: regular, color: textColor, lineHeight: 13, ...options,
  });
  function line(label, value, y, font = regular) {
    text(label, 48, y);
    text(value, 196, y, { font, maxWidth: 347, wordBreaks: [' ', '-'] });
    return y - 25;
  }

  const temple = await document.embedJpg(templePhoto);
  const templeSize = temple.scaleToFit(144, 106);
  page.drawRectangle({ x: 0, y: 700, width: 596, height: 142, color: maroon });
  page.drawRectangle({ x: 0, y: 697, width: 596, height: 3, color: gold });
  page.drawImage(temple, { x: 547 - templeSize.width, y: 718 + (106 - templeSize.height) / 2, ...templeSize });
  text('Gaya Ji, Bihar', 48, 800, { font: bold, color: cream, size: 9 });
  text('MokshaYatra', 48, 766, { font: bold, size: 27, color: cream });
  text(demo ? 'DEMO PAYMENT RECEIPT' : 'PAYMENT RECEIPT', 48, 738, { color: cream, size: 14 });
  text(snapshot.number, 48, 716, { color: cream });
  if (demo) text('Sample transaction. No money was received.', 48, 675, { color: maroon, font: bold });

  text('BOOKING DETAILS', 48, 642, { font: bold, color: maroon });
  let y = line('Booking reference', booking.bookingId, 615);
  // Reserve room for a long traveller name before the fixed-height rows below.
  line('Traveller', booking.name, y, travellerFont);
  y -= 48;
  y = line('Package and group', `${booking.package.type} - ${booking.peopleCount} traveller(s)`, y);
  y = line('Travel date', indiaDate.format(booking.travelDate), y);
  y = line('Booking status', snapshot.bookingStatus[0].toUpperCase() + snapshot.bookingStatus.slice(1), y);

  text('VERIFIED TRANSFER', 48, y - 16, { font: bold, color: maroon });
  y = line('Payment method', transfer.method === 'bank' ? 'Bank transfer' : 'UPI', y - 42);
  y = line('Transaction reference', transfer.reference, y);
  y = line('Verified on (IST)', indiaTime.format(transfer.reviewedAt || transfer.submittedAt), y);

  page.drawRectangle({ x: 36, y: y - 92, width: 523, height: 113, color: cream });
  y = line('Package total', amount(Math.round(booking.package.price * 100)), y);
  y = line('This payment', amount(transfer.amountPaise), y, bold);
  y = line('Total verified at issue', amount(snapshot.paidTotalPaise), y);
  y = line('Balance at issue', amount(snapshot.balancePaise), y, bold);

  page.drawRectangle({ x: 48, y: y - 61, width: 143, height: 30, color: maroon });
  text('Open My Bookings', 61, y - 50, { font: bold, color: cream, size: 11 });
  const link = document.context.register(document.context.obj({
    Type: 'Annot', Subtype: 'Link', Rect: [48, y - 61, 191, y - 31], Border: [0, 0, 0],
    A: { Type: 'Action', S: 'URI', URI: PDFString.of(tripUrl) },
  }));
  page.node.addAnnot(link);
  text('Sign in to see your latest trip details, receipts and balance.', 48, y - 79, { size: 9 });

  const signature = demo ? '' : process.env.RECEIPT_SIGNATURE_JPEG;
  if (signature) {
    const image = await document.embedJpg(Buffer.from(signature, 'base64'));
    const size = image.scaleToFit(126, 43);
    page.drawImage(image, { x: 48, y: 105, ...size });
    text('Aman Kumar', 48, 87, { font: bold, size: 11 });
    text('Owner, MokshaYatra', 48, 71, { size: 9 });
  } else {
    text('MokshaYatra', 48, 87, { font: bold, size: 11 });
    text('Booking office', 48, 71, { size: 9 });
  }
  for (const radius of [35, 31]) {
    page.drawCircle({ x: 510, y: 99, size: radius, borderColor: gold, borderWidth: 1 });
  }
  text('MOKSHAYATRA', 482, 102, { font: bold, size: 7.5, color: maroon });
  text(demo ? 'DEMO' : 'RECEIPT', demo ? 500 : 496, 90, { font: bold, size: 7, color: maroon });
  page.drawLine({ start: { x: 48, y: 51 }, end: { x: 547, y: 51 }, thickness: 0.6, color: gold });
  text('Quote your booking reference when contacting MokshaYatra.', 48, 34, { size: 9 });
  return document.save({ useObjectStreams: false });
}

export async function renderBookingConfirmation(booking, demo, tripUrl) {
  const document = await PDFDocument.create();
  document.setTitle('MokshaYatra booking confirmation');
  document.setAuthor('MokshaYatra');
  const regular = await document.embedFont(StandardFonts.Helvetica);
  const bold = await document.embedFont(StandardFonts.HelveticaBold);
  document.registerFontkit(fontkit);
  const international = await document.embedFont(receiptFont, { subset: true });
  const internationalCharacters = new Set(international.getCharacterSet());
  const photo = await document.embedJpg(templePhoto);
  const pricing = booking.tourismPricing || {};
  const travel = booking.tourismTravel || {};
  let page, y;
  function write(value, x, baseline, size = 10, font = regular, color = textColor) {
    page.drawText(value, { x, y: baseline, size, font, color });
  }
  function newPage() {
    page = document.addPage([595.28, 841.89]);
    page.drawRectangle({ x: 0, y: 705, width: 596, height: 137, color: maroon });
    page.drawRectangle({ x: 0, y: 701, width: 596, height: 4, color: gold });
    const size = photo.scaleToFit(129, 93);
    page.drawImage(photo, { x: 545 - size.width, y: 723, ...size });
    write('MokshaYatra', 48, 790, 26, bold, cream);
    write(demo ? 'DEMO BOOKING CONFIRMATION' : 'BOOKING CONFIRMATION', 48, 760, 13, bold, cream);
    write(booking.bookingId, 48, 737, 10, regular, cream);
    write('Open My Bookings', 48, 44, 10, bold, maroon);
    page.node.addAnnot(document.context.register(document.context.obj({
      Type: 'Annot', Subtype: 'Link', Rect: [48, 38, 148, 57], Border: [0, 0, 0],
      A: { Type: 'Action', S: 'URI', URI: PDFString.of(tripUrl) },
    })));
    write(String(document.getPageCount()), 538, 44, 10, regular, maroon);
    y = 673;
  }
  function clean(value) {
    return String(value ?? '').normalize('NFC').replace(/[\u2010-\u2015]/g, '-')
      .replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/\u20b9/g, 'INR ')
      .replace(/[\u0000-\u001f\u007f]/g, ' ').trim();
  }
  function paragraph(value, { emphasis = false, size = 10, indent = 0 } = {}) {
    const copy = clean(value);
    const unicode = /[^\x20-\x7e\xa0-\xff]/u.test(copy);
    const font = unicode ? international : emphasis ? bold : regular;
    const safe = unicode ? Array.from(copy, (character) => internationalCharacters.has(character.codePointAt(0)) ? character : '?').join('') : copy;
    const width = 495 - indent;
    let line = '';
    function next() {
      if (y < 76) newPage();
      write(line.trimEnd(), 48 + indent, y, size, font);
      line = '';
      y -= size + 5;
    }
    for (const word of safe.split(/\s+/u)) {
      if (font.widthOfTextAtSize(line + word, size) > width && line) next();
      for (const character of word) {
        if (font.widthOfTextAtSize(line + character, size) > width) next();
        line += character;
      }
      line += ' ';
    }
    if (line.trim()) next();
  }
  function section(title) {
    if (y < 107) newPage();
    y -= 11;
    page.drawLine({ start: { x: 48, y: y + 10 }, end: { x: 545, y: y + 10 }, thickness: 0.65, color: gold });
    write(title, 48, y - 5, 12, bold, maroon);
    y -= 24;
  }
  newPage();
  const pilgrimage = booking.service !== 'tourism';
  const trip = booking.trip || {};
  paragraph(pilgrimage ? booking.package.type + ' Pind Daan package' : booking.package.type, { emphasis: true, size: 17 });
  paragraph((booking.status === 'completed' ? 'Completed' : 'Confirmed') + (demo ? ' - sample booking' : ''), { emphasis: true });
  paragraph('Lead traveller: ' + booking.name + '  |  Group: ' + booking.peopleCount);
  paragraph('Travel starts: ' + indiaDate.format(new Date(booking.travelDate)) + (pricing.duration ? '  |  Duration: ' + pricing.duration + ' day(s)' : ''));
  if (travel.pickup || booking.trip?.pickupPoint) paragraph('Pickup: ' + (travel.pickup || booking.trip.pickupPoint));
  if (travel.drop) paragraph('Drop-off: ' + travel.drop);
  section('Payment summary');
  paragraph('Booking total: ' + amount(Math.round(booking.package.price * 100)));
  const verified = (booking.payment.transfers || []).filter((transfer) => transfer.status === 'approved')
    .reduce((sum, transfer) => sum + transfer.amountPaise, 0);
  paragraph('Verified payments: ' + amount(verified));
  const balance = Math.max(0, Math.round(booking.package.price * 100) - verified);
  paragraph('Outstanding balance: ' + amount(balance), { emphasis: true });
  if (balance > 0 && booking.tourismCheckout?.balanceDeadline) {
    paragraph('Balance due by: ' + indiaTime.format(new Date(booking.tourismCheckout.balanceDeadline)) + ' IST');
  }
  if (pricing.inclusions?.length) {
    section('Included services');
    for (const service of pricing.inclusions) paragraph('- ' + service, { indent: 8 });
  }
  if (pilgrimage && [trip.hotelName, trip.cabType, trip.priestName, trip.ritualMeetingPoint].some(Boolean)) {
    section('Confirmed arrangements');
    for (const [label, value] of [['Hotel', trip.hotelName], ['Vehicle', trip.cabType], ['Panda Ji', trip.priestName], ['Meeting point', trip.ritualMeetingPoint]]) {
      if (value) paragraph(label + ': ' + value);
    }
  }
  if (pilgrimage && (trip.dayOne || trip.dayTwo)) {
    section('Your itinerary');
    [trip.dayOne, trip.dayTwo].forEach((value, index) => { if (value) paragraph('Day ' + (index + 1) + ' - ' + value); });
  }
  if (pricing.itinerary?.length || pricing.journey) {
    section('Your itinerary');
    for (const [index, day] of (pricing.itinerary || []).entries()) {
      if (y < 111) newPage();
      paragraph('Day ' + (index + 1) + ' - ' + day.title, { emphasis: true });
      if (day.text) paragraph(day.text, { indent: 8 });
    }
    if (pricing.journey) paragraph(pricing.journey);
  }
  y -= 12;
  paragraph('Sign in to My Bookings for the latest trip details and individual payment receipts.');
  return document.save({ useObjectStreams: false });
}
