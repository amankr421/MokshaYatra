export function paymentPageUrl(bookingId, access) {
  return '/payment#' + new URLSearchParams({ booking: bookingId, ...(access ? { access } : {}) })
}
