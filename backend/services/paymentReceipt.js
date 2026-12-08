const fs = require('fs');
const path = require('path');
const PDFDocument = typeof MOKSHAYATRA_D1 !== 'undefined' && MOKSHAYATRA_D1 ? null : require('pdfkit');
let workerReceipt;

const MAROON = '#682018';
const INK = '#30241d';
const MUTED = '#6b5a4f';
const GOLD = '#b48945';
const money = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const date = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeZone: 'Asia/Kolkata' });
const time = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' });
const site = 'https://mokshayatra.pages.dev';

function bookingUrl(booking) {
  return `${site}/dashboard/bookings/${encodeURIComponent(booking.bookingId)}`;
}

function receiptDetails(booking, transfer) {
  if (transfer.receipt?.number) return transfer.receipt;
  const approved = booking.payment.transfers.filter((item) => item.status === 'approved' && item.reviewedAt <= transfer.reviewedAt);
  const paidTotalPaise = approved.reduce((sum, item) => sum + item.amountPaise, 0);
  return {
    number: 'MYR-' + String(transfer._id).toUpperCase(),
    paidTotalPaise,
    balancePaise: Math.max(0, Math.round(booking.package.price * 100) - paidTotalPaise),
    bookingStatus: booking.status,
  };
}

function amount(paise) {
  return 'INR ' + money.format(paise / 100);
}

function receiptFilename(booking, transfer) {
  return receiptDetails(booking, transfer).number + '.pdf';
}

function writeReceipt(doc, booking, transfer, demo) {
  const details = receiptDetails(booking, transfer);
  const width = doc.page.width - 96;
  const left = 48;
  const customerFont = [
    process.env.RECEIPT_FONT_PATH,
    path.join(__dirname, '../assets/fonts/NotoSansDevanagari.ttf'),
  ].find((path) => path && fs.existsSync(path));
  const heading = (label, y) => doc.font('Helvetica-Bold').fontSize(11).fillColor(MAROON).text(label, left, y);
  const row = (label, value, y, font = 'Helvetica', inset = 0) => {
    doc.font('Helvetica').fontSize(10).fillColor(MUTED).text(label, left + inset, y, { width: 134 - inset });
    doc.font(font).fontSize(11).fillColor(INK).text(value, left + 148, y, { width: width - 148 });
    return doc.y + 10;
  };

  doc.rect(0, 0, doc.page.width, 142).fill(MAROON);
  const photo = path.join(__dirname, '../../client/public/assets/images/temple 2.jpg');
  if (fs.existsSync(photo)) doc.image(photo, doc.page.width - 184, 24, { fit: [136, 96] });
  doc.rect(left, 34, 28, 2).fill(GOLD);
  doc.font('Helvetica-Bold').fontSize(25).fillColor('#ffffff').text('MokshaYatra', left, 48);
  doc.font('Helvetica').fontSize(13).fillColor('#f4dfa8').text(demo ? 'DEMO PAYMENT RECEIPT' : 'PAYMENT RECEIPT', left, 84);
  doc.fontSize(9).text(details.number, left, 110);

  let y = 166;
  if (demo) {
    doc.roundedRect(left, y, width, 28, 5).fill('#fff0ce');
    doc.font('Helvetica-Bold').fontSize(10).fillColor(MAROON).text('Sample transaction. No money was received.', left + 10, y + 9);
    y += 45;
  }
  heading('BOOKING DETAILS', y);
  y = row('Booking reference', booking.bookingId, y + 24);
  const name = customerFont ? booking.name : booking.name.replace(/[^\x20-\x7E\xA0-\xFF]/gu, '?');
  y = row('Traveller', name, y, customerFont || 'Helvetica');
  y = row('Package and group', `${booking.package.type} - ${booking.peopleCount} traveller(s)`, y);
  y = row('Travel date', date.format(booking.travelDate), y);
  y = row('Booking status', details.bookingStatus[0].toUpperCase() + details.bookingStatus.slice(1), y);
  doc.moveTo(left, y + 3).lineTo(left + width, y + 3).lineWidth(0.6).strokeColor('#d7c2a1').stroke();
  heading('VERIFIED TRANSFER', y + 22);
  y = row('Payment method', transfer.method === 'bank' ? 'Bank transfer' : 'UPI', y + 46);
  y = row('Transaction reference', transfer.reference, y);
  y = row('Verified on (IST)', time.format(transfer.reviewedAt || transfer.submittedAt), y);
  y += 6;
  doc.roundedRect(left, y, width, 112, 8).fill('#f8f0de');
  row('Package total', amount(Math.round(booking.package.price * 100)), y + 14, 'Helvetica', 10);
  row('This payment', amount(transfer.amountPaise), y + 37, 'Helvetica-Bold', 10);
  row('Total verified at issue', amount(details.paidTotalPaise), y + 60, 'Helvetica', 10);
  row('Balance at issue', amount(details.balancePaise), y + 83, 'Helvetica-Bold', 10);
  doc.font('Helvetica').fontSize(9).fillColor(MUTED)
    .text('Keep this receipt and quote the booking reference when contacting MokshaYatra.', left, y + 132, { width });
  doc.fillColor(MAROON).text('Open My Bookings', left, y + 151, { link: bookingUrl(booking), underline: true });
}

async function streamReceipt(res, booking, transfer, demo) {
  if (workerReceipt) {
    const buffer = await workerReceipt(booking, transfer, demo, receiptDetails(booking, transfer), bookingUrl(booking));
    return res.attachment(receiptFilename(booking, transfer)).type('application/pdf').send(Buffer.from(buffer));
  }
  const doc = new PDFDocument({ size: 'A4', margin: 48, info: { Title: 'MokshaYatra payment receipt', Author: 'MokshaYatra' } });
  const buffer = await new Promise((resolve, reject) => {
    const chunks = [];
    doc.on('data', (chunk) => chunks.push(chunk));
    doc.once('error', reject);
    doc.once('end', () => resolve(Buffer.concat(chunks)));
    writeReceipt(doc, booking, transfer, demo);
    doc.end();
  });
  res.attachment(receiptFilename(booking, transfer)).type('application/pdf').send(buffer);
}

let workerConfirmation;
async function streamConfirmation(res, booking, demo) {
  const buffer = await workerConfirmation(booking, demo, bookingUrl(booking));
  return res.set('Cache-Control', 'private, no-store')
    .attachment(booking.bookingId + '-confirmation.pdf').type('application/pdf').send(Buffer.from(buffer));
}

module.exports = { streamReceipt, streamConfirmation,
  configureReceipt: (render, confirmation) => { workerReceipt = render; workerConfirmation = confirmation; } };
