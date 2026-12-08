const express = require('express');
const router = express.Router();
const asyncHandler = require('../middleware/asyncHandler');
const { requireAuth, optionalAuth } = require('../middleware/auth');
const { enquiryLimiter, adminFreshLimiter } = require('../middleware/rateLimiters');
const { requireAdminSession, requireFreshAdmin } = require('../controllers/adminController');
const {
  createBooking, getAllBookings, getBookingStats, getCustomers, getMyBookings, getBookingById, getBookingConfig,
  submitTransfer, getPaymentSummary, reviewTransfer, updateBookingStatus,
  getPaymentLink, downloadReceipt, downloadOwnReceipt, downloadOwnConfirmation, readSettings, saveSettings, updateTripPlan,
  getDeletedBookings, trashBooking, restoreBooking,
  deleteOwnBooking, cancelOwnRequest, requestOwnCancellation,
} = require('../controllers/bookingController');

const admin = asyncHandler(requireAdminSession);
router.get('/config', asyncHandler(getBookingConfig));
router.post('/', requireAuth, enquiryLimiter, asyncHandler(createBooking));
router.get('/all', admin, asyncHandler(getAllBookings));
router.get('/trash', admin, asyncHandler(getDeletedBookings));
router.get('/stats', admin, asyncHandler(getBookingStats));
router.get('/customers', admin, asyncHandler(getCustomers));
router.get('/mine', requireAuth, asyncHandler(getMyBookings));
router.get('/payment-settings', admin, asyncHandler(readSettings));
router.put('/payment-settings', admin, adminFreshLimiter, asyncHandler(requireFreshAdmin), asyncHandler(saveSettings));
router.get('/:bookingId', requireAuth, asyncHandler(getBookingById));
router.delete('/:bookingId/mine', requireAuth, enquiryLimiter, asyncHandler(deleteOwnBooking));
router.patch('/:bookingId/mine/cancel', requireAuth, enquiryLimiter, asyncHandler(cancelOwnRequest));
router.post('/:bookingId/mine/cancellation-request', requireAuth, enquiryLimiter, asyncHandler(requestOwnCancellation));
router.post('/:bookingId/transfers', enquiryLimiter, optionalAuth, asyncHandler(submitTransfer));
router.get('/:bookingId/payment', enquiryLimiter, optionalAuth, asyncHandler(getPaymentSummary));
router.get('/:bookingId/payment-link', admin, asyncHandler(getPaymentLink));
router.get('/:bookingId/my-receipts/:transferId', requireAuth, asyncHandler(downloadOwnReceipt));
router.get('/:bookingId/confirmation', requireAuth, asyncHandler(downloadOwnConfirmation));
router.get('/:bookingId/transfers/:transferId/receipt', admin, asyncHandler(downloadReceipt));
router.patch('/:bookingId/transfers/:transferId', admin, asyncHandler(reviewTransfer));
router.patch('/:bookingId/status', admin, asyncHandler(updateBookingStatus));
router.put('/:bookingId/trip', admin, asyncHandler(updateTripPlan));
router.delete('/:bookingId', admin, asyncHandler(trashBooking));
router.patch('/:bookingId/restore', admin, asyncHandler(restoreBooking));

module.exports = router;
