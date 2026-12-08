import axios from 'axios'

// Vite proxies development requests on the page's origin, including admin cookies.
// Separate production deployments can set their API origin.
const API_URL = import.meta.env.DEV ? '/' : import.meta.env.VITE_API_URL?.trim() || '/'

export const api = axios.create({
  baseURL: API_URL,
  timeout: 20000,
  withCredentials: true,
})

api.interceptors.response.use((response) => {
  const contentType = response.headers['content-type'] || ''
  if (/^(text\/html|application\/xhtml\+xml)\b/i.test(contentType)) {
    throw new Error('The API returned a webpage instead of data.')
  }
  return response
})

function auth(token) {
  return token ? { Authorization: `Bearer ${token}` } : {}
}

export function fetchBookingConfig() {
  return api.get('/api/bookings/config', { timeout: 5000 }).then((res) => res.data)
}

export function createBooking(record, token) {
  return api.post('/api/bookings', record, { headers: auth(token) }).then((res) => res.data)
}

export function submitTransfer(bookingId, payload, access, token) {
  return api.post(`/api/bookings/${encodeURIComponent(bookingId)}/transfers`, payload, {
    headers: { ...auth(token), ...(access ? { 'X-Booking-Access': access } : {}) },
  }).then((res) => res.data)
}

export function fetchPaymentSummary(bookingId, access, token) {
  return api.get(`/api/bookings/${encodeURIComponent(bookingId)}/payment`, {
    headers: { ...auth(token), ...(access ? { 'X-Booking-Access': access } : {}) },
  }).then((res) => res.data)
}

export function fetchMyBookings(token, page = 1) {
  return api.get('/api/bookings/mine', { headers: auth(token), params: { page } }).then((res) => res.data)
}

export function fetchCustomerTrips(token, page, signal) {
  return api.get('/api/bookings/mine', { headers: auth(token), params: { service: 'all', page, limit: 50 }, signal }).then((res) => res.data)
}

export function fetchMyBooking(id, token, signal) {
  return api.get(`/api/bookings/${encodeURIComponent(id)}`, { headers: auth(token), signal }).then((res) => res.data)
}

export function deleteMyBooking(id, token) {
  return api.delete(`/api/bookings/${encodeURIComponent(id)}/mine`, { headers: auth(token) })
}

export function cancelMyBookingRequest(id, token) {
  return api.patch(`/api/bookings/${encodeURIComponent(id)}/mine/cancel`, {}, { headers: auth(token) })
}

export function requestMyBookingCancellation(id, reason, token) {
  return api.post(`/api/bookings/${encodeURIComponent(id)}/mine/cancellation-request`, { reason }, { headers: auth(token) }).then((res) => res.data)
}

export function downloadMyReceipt(id, transferId, token) {
  return api.get(`/api/bookings/${encodeURIComponent(id)}/my-receipts/${encodeURIComponent(transferId)}`, {
    headers: auth(token), responseType: 'blob',
  }).then((res) => res.data)
}

export function downloadMyConfirmation(id, token) {
  return api.get(`/api/bookings/${encodeURIComponent(id)}/confirmation`, {
    headers: auth(token), responseType: 'blob',
  }).then((res) => res.data)
}

export function saveTripPlan(id, fields) {
  return api.put(`/api/bookings/${encodeURIComponent(id)}/trip`, fields).then((res) => res.data)
}

export function submitEnquiry(message, token) {
  return api.post('/api/enquiries', { message }, { headers: auth(token) }).then((res) => res.data)
}

export function fetchMyEnquiries(token, page, signal, thread) {
  return api.get('/api/enquiries/mine', { headers: auth(token), params: { page, thread }, signal }).then((res) => res.data)
}

export function replyToEnquiry(id, message, token) {
  const scope = token ? '/mine' : ''
  return api.post(`/api/enquiries${scope}/${encodeURIComponent(id)}/replies`, { message }, { headers: auth(token) }).then((res) => res.data)
}

// --- Auth (Phase 3) ---
export function registerUser(payload) {
  return api.post('/api/auth/register', payload).then((res) => res.data)
}

export function loginUser(payload) {
  return api.post('/api/auth/login', payload).then((res) => res.data)
}

export function requestPasswordReset(email) {
  return api.post('/api/auth/forgot-password', { email }).then((res) => res.data)
}

export function resetCustomerPassword(token, password) {
  return api.post('/api/auth/reset-password', { token, password }).then((res) => res.data)
}

export function fetchCurrentUser(token) {
  return api.get('/api/auth/me', { headers: { Authorization: `Bearer ${token}` } }).then((res) => res.data)
}

export function loginAdmin(payload) {
  return api.post('/api/admin/login', payload).then((res) => res.data)
}

export function fetchAdminSession() {
  return api.get('/api/admin/me').then((res) => res.data)
}

export function logoutAdmin() {
  return api.post('/api/admin/logout')
}

export function changeAdminPassword(newPassword, auth) {
  return api.post('/api/admin/password', { newPassword, auth })
}

export function revokeAdminAccess(auth) {
  return api.post('/api/admin/revoke-access', { auth })
}

export function fetchAllBookings(params, signal) {
  return api.get('/api/bookings/all', { params, signal }).then((res) => res.data)
}

export function fetchDeletedBookings(params, signal) {
  return api.get('/api/bookings/trash', { params, signal }).then((res) => res.data)
}

export function trashBooking(id) {
  return api.delete(`/api/bookings/${encodeURIComponent(id)}`)
}

export function restoreBooking(id) {
  return api.patch(`/api/bookings/${encodeURIComponent(id)}/restore`)
}

export function fetchBookingStats(signal, params) {
  return api.get('/api/bookings/stats', { signal, params }).then((res) => res.data)
}

export function fetchBookingCustomers(params, signal) {
  return api.get('/api/bookings/customers', { params, signal }).then((res) => res.data)
}

export function reviewTransfer(bookingId, transferId, payload) {
  return api.patch(`/api/bookings/${encodeURIComponent(bookingId)}/transfers/${encodeURIComponent(transferId)}`, payload).then((res) => res.data)
}

export function fetchPaymentReceipt(bookingId, transferId) {
  return api.get(`/api/bookings/${encodeURIComponent(bookingId)}/transfers/${encodeURIComponent(transferId)}/receipt`, {
    responseType: 'blob',
  }).then((res) => res.data)
}

export function fetchPaymentAccess(bookingId) {
  return api.get(`/api/bookings/${encodeURIComponent(bookingId)}/payment-link`).then((res) => res.data)
}

export function fetchPaymentSettings(signal) {
  return api.get('/api/bookings/payment-settings', { signal }).then((res) => res.data)
}

export function savePaymentSettings(settings, auth) {
  return api.put('/api/bookings/payment-settings', { ...settings, auth }).then((res) => res.data)
}

export function updateBookingStatus(bookingId, status) {
  return api.patch(`/api/bookings/${encodeURIComponent(bookingId)}/status`, { status }).then((res) => res.data)
}

export function fetchEnquiries(params, signal) {
  return api.get('/api/enquiries', { params, signal }).then((res) => res.data)
}

export function resolveEnquiry(id, replyCount) {
  return api.patch(`/api/enquiries/${encodeURIComponent(id)}/resolve`, { replyCount })
}

export function fetchSiteContent(signal, manage = false) {
  return api.get('/api/site-content' + (manage ? '/manage' : ''), { signal, timeout: 5000 }).then((res) => res.data)
}

export function saveSiteImage(id, image) {
  return api.put(`/api/site-content/images/${encodeURIComponent(id)}`, { image })
}

export function saveHeroVideo(video) {
  return api.put('/api/site-content/hero-video', { video })
}

export function saveSiteCard(kind, id, data) {
  const path = '/api/site-content/' + kind
  return id ? api.put(path + '/' + encodeURIComponent(id), data) : api.post(path, data)
}

export function removeSiteCard(kind, id) {
  return api.delete('/api/site-content/' + kind + '/' + encodeURIComponent(id))
}

export function fetchReviews(page, signal) {
  return api.get('/api/reviews', { params: { page }, signal }).then((res) => res.data)
}

export function fetchReviewBookings(token, page, signal) {
  return api.get('/api/reviews/mine', { headers: auth(token), params: { page }, signal }).then((res) => res.data)
}

export function submitReview(token, data) {
  return api.post('/api/reviews', data, { headers: auth(token) })
}

export function fetchModeration(status, page, signal) {
  return api.get('/api/reviews/moderation', { params: { status, page }, signal }).then((res) => res.data)
}

export function moderateReview(id, status) {
  return api.patch('/api/reviews/moderation/' + encodeURIComponent(id), { status })
}

export default api
