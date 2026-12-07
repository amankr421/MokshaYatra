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
