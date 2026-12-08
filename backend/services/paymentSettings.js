const QRCode = require('qrcode');
const { PaymentSettings } = require('../persistence');
const httpError = require('./httpError');

const UPI = /^[a-z0-9._-]+@[a-z0-9.-]+$/i;
const ACCOUNT = /^\d{9,18}$/;
const IFSC = /^[A-Z]{4}0[A-Z0-9]{6}$/;
const MODES = ['disabled', 'demo', 'live'];

function inputText(value, length) {
  return typeof value === 'string' ? value.trim().slice(0, length) : '';
}

function defaults() {
  const upiId = inputText(process.env.BOOKING_UPI_ID, 100);
  const manualUpiEnabled = process.env.MANUAL_UPI_ENABLED === 'true' && UPI.test(upiId);
  const demo = process.env.NODE_ENV === 'development' || process.env.PAYMENT_DEMO_DEFAULT === 'true';
  return {
    mode: manualUpiEnabled ? 'live' : demo ? 'demo' : 'disabled',
    upiId: manualUpiEnabled ? upiId : '',
    accountName: '', bankName: '', accountNumber: '', ifsc: '',
  };
}

async function getPaymentSettings() {
  return await PaymentSettings.findById('checkout').lean() || defaults();
}

async function updatePaymentSettings(input, adminId) {
  const mode = input?.mode;
  if (!MODES.includes(mode)) throw httpError(400, 'Choose demo, live or disabled payments.');
  const accountName = inputText(input.accountName, 120);
  const bankName = inputText(input.bankName, 120);
  const accountNumber = inputText(input.accountNumber, 24);
  const ifsc = inputText(input.ifsc, 15).toUpperCase();
  const upiId = inputText(input.upiId, 100);
  if (upiId && !UPI.test(upiId)) throw httpError(400, 'Enter a valid UPI ID.');
  if ((bankName || accountNumber || ifsc) && (!bankName || !accountName || !ACCOUNT.test(accountNumber) || !IFSC.test(ifsc))) {
    throw httpError(400, 'Enter the bank name, beneficiary, 9–18 digit account number and valid IFSC.');
  }
  if (mode === 'live' && (upiId.toLowerCase().endsWith('.invalid') || /^0+$/.test(accountNumber) || ifsc.startsWith('DEMO'))) {
    throw httpError(400, 'Replace the sample UPI or bank details before going live.');
  }
  if (mode === 'live' && !upiId && !accountNumber) throw httpError(400, 'Add a real UPI ID or complete bank details before enabling live payments.');
  return PaymentSettings.findByIdAndUpdate('checkout', {
    $set: { mode, accountName, bankName, accountNumber, ifsc, upiId, updatedBy: adminId },
  }, { upsert: true, new: true, runValidators: true }).lean();
}

function paymentMethods(settings) {
  if (settings.mode === 'demo') return ['upi', 'bank'];
  if (settings.mode !== 'live') return [];
  return [
    ...(UPI.test(settings.upiId || '') ? ['upi'] : []),
    ...(settings.accountName && settings.bankName && ACCOUNT.test(settings.accountNumber || '') && IFSC.test(settings.ifsc || '') ? ['bank'] : []),
  ];
}

async function instructions(settings, booking, dueNow) {
  const methods = paymentMethods(settings);
  const demo = settings.mode === 'demo';
  const upi = methods.includes('upi') ? (demo ? 'sample-upi@demo.invalid' : settings.upiId) : null;
  const bank = methods.includes('bank') ? (demo ? {
    name: 'Sample Bank', beneficiary: 'MokshaYatra Demo', account: '000000000000', ifsc: 'DEMO0000000',
  } : {
    name: settings.bankName, beneficiary: settings.accountName, account: settings.accountNumber, ifsc: settings.ifsc,
  }) : null;
  const paymentUrl = upi && !demo ? 'upi://pay?' + new URLSearchParams({
    pa: upi, pn: settings.accountName || 'MokshaYatra', cu: 'INR', tn: booking.bookingId,
    ...(dueNow != null && { am: dueNow.toFixed(2) }),
  }) : null;
  let qr = null;
  if (upi) {
    const contents = paymentUrl || 'MokshaYatra demo QR - do not transfer money';
    const options = { width: 260, margin: 2 };
    qr = typeof MOKSHAYATRA_D1 !== 'undefined' && MOKSHAYATRA_D1
      ? 'data:image/svg+xml;base64,' + Buffer.from(await QRCode.toString(contents, { ...options, type: 'svg' })).toString('base64')
      : await QRCode.toDataURL(contents, options);
  }
  return { demo, methods, upi, bank, paymentUrl, qr };
}

module.exports = { getPaymentSettings, updatePaymentSettings, paymentMethods, instructions };
