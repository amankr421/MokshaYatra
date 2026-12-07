import api from '../services/api'

const path = '/api/notifications'
const admin = '/api/admin/notifications'
const request = (token, signal) => ({ headers: { Authorization: `Bearer ${token}` }, signal })
const data = (response) => response.data

export const latestNotifications = (token, since, signal) => api.get(path + '/recent', { ...request(token, signal), params: { since } }).then(data)
export const listNotifications = (token, params, signal) => api.get(path, { ...request(token, signal), params }).then(data)
export const readNotification = (token, id) => api.patch(`${path}/${id}/read`, {}, request(token))
export const readAllNotifications = (token, through) => api.patch(path + '/read-all', { through }, request(token))
export const deleteNotification = (token, id) => api.delete(`${path}/${id}`, request(token))

export const notificationStats = (signal) => api.get(admin + '/stats', { signal }).then(data)
export const notificationHistory = (params, signal) => api.get(admin + '/history', { params, signal }).then(data)
export const notificationCampaigns = (params, signal) => api.get(admin + '/campaigns', { params, signal }).then(data)
export const notificationCustomers = (search) => api.get(admin + '/customers', { params: { search } }).then(data)
export const notificationRecipientCount = (audience, targetId) => api.get(admin + '/recipient-count', { params: { audience, targetId } }).then(data)
export const notificationSettings = (signal) => api.get(admin + '/settings', { signal }).then(data)
export const setNotificationSetting = (kind, enabled) => api.put(`${admin}/settings/${encodeURIComponent(kind)}`, { enabled })
export const sendNotificationCampaign = (fields) => api.post(admin + '/campaigns', fields).then(data)
export const cancelNotificationCampaign = (id) => api.patch(`${admin}/campaigns/${id}/cancel`)
