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
