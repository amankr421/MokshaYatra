import api from '../services/api'

const auth = (token) => ({ Authorization: `Bearer ${token}` })
const path = '/api/tourism'
const data = (response) => response.data

export const requestQuote = (fields, token) => api.post(path + '/enquiries', fields, { headers: auth(token) }).then(data)
export const myTours = (token, page, signal, tour) => api.get(path + '/enquiries/mine', { headers: auth(token), params: { page, tour }, signal }).then(data)
export const answerQuote = (reference, decision, revision, token) => api.post(`${path}/enquiries/${encodeURIComponent(reference)}/decision`, { decision, revision }, { headers: auth(token) })
export const getTourAdminCatalog = (signal) => api.get(path + '/admin/catalog', { signal }).then(data)
export const saveTourCatalog = (kind, id, fields) => api.put(`${path}/admin/catalog/${kind}/${encodeURIComponent(id)}`, fields).then(data)
export const uploadTourPhoto = (webp) => api.post(path + '/admin/photos', { webp }).then(data)
export const tourInbox = (params, signal) => api.get(path + '/admin/enquiries', { params, signal }).then(data)
export const updateTourStage = (reference, stage) => api.patch(`${path}/admin/enquiries/${encodeURIComponent(reference)}/stage`, { stage })
export const sendQuote = (reference, quote) => api.put(`${path}/admin/enquiries/${encodeURIComponent(reference)}/quotation`, quote)
export const convertTour = (reference) => api.post(`${path}/admin/enquiries/${encodeURIComponent(reference)}/convert`).then(data)

export const standardTourOptions = (signal) => api.get(path + '/standard/options', { signal }).then(data)
export const estimateTour = (fields, token) => api.post(path + '/standard/estimate', fields, { headers: auth(token) }).then(data)
export const bookStandardTour = (fields, token) => api.post(path + '/standard/bookings', fields, { headers: auth(token) }).then(data)
export const myTourBookings = (page, token, signal) => api.get(path + '/standard/bookings/mine', { params: { page }, headers: auth(token), signal }).then(data)
export const cancelTourBooking = (id, token) => api.patch(path + '/standard/bookings/' + encodeURIComponent(id) + '/cancel', {}, { headers: auth(token) })
export const tourOverview = (signal) => api.get(path + '/admin/overview', { signal }).then(data)
export const tourBookings = (params, signal) => api.get(path + '/admin/bookings', { params, signal }).then(data)
export const decideAvailability = (id, action) => api.patch(path + '/admin/bookings/' + encodeURIComponent(id) + '/availability', { action })
export const proposeTourPrice = (id, fields) => api.post(path + '/admin/bookings/' + encodeURIComponent(id) + '/price-offer', fields)
export const acceptTourPrice = (id, revision, token) => api.post(path + '/standard/bookings/' + encodeURIComponent(id) + '/price-offer', { revision, accept: true }, { headers: auth(token) })
export const tourPricing = (signal) => api.get(path + '/admin/pricing', { signal }).then(data)
export const saveTourPricing = (id, fields) => api.put(path + '/admin/pricing/' + encodeURIComponent(id), fields).then(data)
export const saveTourBasePrice = (id, fields) => api.patch(path + '/admin/pricing/' + encodeURIComponent(id) + '/package', fields).then(data)
export const draftTourQuote = (id, signal) => api.get(path + '/admin/enquiries/' + encodeURIComponent(id) + '/draft', { signal }).then(data)
