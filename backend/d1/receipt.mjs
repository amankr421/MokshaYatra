import { PDFDocument, rgb, StandardFonts } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import receiptFont from '../assets/fonts/NotoSansDevanagari.ttf';

const textColor = rgb(0.19, 0.14, 0.11);
const maroon = rgb(0.41, 0.13, 0.09);
const cream = rgb(0.97, 0.94, 0.87);
const indiaDate = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeZone: 'Asia/Kolkata' });
const indiaTime = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' });
const money = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const amount = (paise) => `INR ${money.format(paise / 100)}`;

export async function renderReceipt(booking, transfer, demo, snapshot) {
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

  page.drawRectangle({ x: 0, y: 700, width: 596, height: 142, color: maroon });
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
  y = line('Booking status', snapshot.bookingStatus, y);

  text('VERIFIED TRANSFER', 48, y - 16, { font: bold, color: maroon });
  y = line('Payment method', transfer.method === 'bank' ? 'Bank transfer' : 'UPI', y - 42);
  y = line('Transaction reference', transfer.reference, y);
  y = line('Verified on (IST)', indiaTime.format(transfer.reviewedAt || transfer.submittedAt), y);

  page.drawRectangle({ x: 36, y: y - 92, width: 523, height: 113, color: cream });
  y = line('Package total', amount(Math.round(booking.package.price * 100)), y);
  y = line('This payment', amount(transfer.amountPaise), y);
  y = line('Total verified at issue', amount(snapshot.paidTotalPaise), y);
  y = line('Balance at issue', amount(snapshot.balancePaise), y);
  text('Keep this receipt and quote your booking reference when contacting MokshaYatra.', 48, y - 18);
  return document.save({ useObjectStreams: false });
}
