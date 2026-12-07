const express = require('express');
const asyncHandler = require('../middleware/asyncHandler');
const { requireAuth } = require('../middleware/auth');
const { requireAdminSession } = require('../controllers/adminController');
const { database } = require('../d1/context');
const { countRecipients, deliverCampaign } = require('../d1/notifications');
const httpError = require('../services/httpError');
const { notificationReadLimiter, notificationWriteLimiter, notificationAdminReadLimiter, notificationAdminWriteLimiter } = require('../d1/rateLimits');

const customer = express.Router();
const admin = express.Router();
const categories = ['account', 'booking', 'payment', 'enquiry', 'tourism', 'reminder', 'security', 'announcement', 'festival', 'offer'];
const priorities = ['normal', 'high'];
const audiences = ['all', 'individual', 'pilgrimage', 'tourism', 'pending_payment'];
const customerId = /^[a-f0-9]{24}$/i;
const campaignId = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
const fields = 'id, kind, category, priority, title, message, action_url, created_at, read_at';

function choice(value, choices, fallback) {
  if (value === undefined || value === '') {
    if (fallback !== undefined) return fallback;
  }
  if (!choices.includes(value)) throw httpError(400, 'Invalid notification option.');
  return value;
}

function text(value, max, required = false) {
  if (!required && (value === undefined || value === '')) return '';
  if (typeof value !== 'string' || value.length > max || (required && !value.trim())) throw httpError(400, 'Invalid notification text.');
  return value.trim();
}

function number(value, fallback, max, min = 1) {
  if (value === undefined && fallback !== undefined) return fallback;
  if ((typeof value !== 'string' && typeof value !== 'number') || !/^\d+$/.test(String(value))) throw httpError(400, 'Invalid notification page or identifier.');
  const result = Number(value);
  if (!Number.isSafeInteger(result) || result < min || result > max) throw httpError(400, 'Invalid notification page or identifier.');
  return result;
}

function actionLink(value) {
  const link = text(value, 200);
  if (!link) return null;
  if (!/^(?:\/(?:#(?:packages|contact|testimonials))?|\/dashboard(?:#(?:my-tours|my-enquiries)|\?(?:thread=[a-f0-9]{24}#my-enquiries|tour=MYT-[a-f0-9]{24}#my-tours))?|\/dashboard\/bookings\/[A-Za-z0-9-]{8,70}(?:\?section=payment)?|\/(?:destinations|travel-packages)(?:\/[a-z0-9-]{1,64})?)$/i.test(link)) {
    throw httpError(400, 'Choose a valid internal booking, dashboard, destination or package link.');
  }
  return link;
}

const readFilter = (status, alias = '') => status === 'all' ? '' : ` AND ${alias}read_at IS ${status === 'read' ? 'NOT ' : ''}NULL`;
const pageSize = 20;
function sendPage(res, results, page, limit = pageSize) {
  res.json({ items: results.slice(0, limit), page, hasMore: results.length > limit });
}

customer.use(requireAuth);
customer.get('/recent', notificationReadLimiter, asyncHandler(async (req, res) => {
  const db = database();
  const id = req.user.id;
  const since = number(req.query.since, 0, Number.MAX_SAFE_INTEGER, 0);
  const [recent, counts] = await db.batch([
    db.prepare(`SELECT ${fields} FROM notifications WHERE user_id = ? AND deleted_at IS NULL ORDER BY id DESC LIMIT 6`).bind(id),
    db.prepare(`SELECT count(*) AS unread, coalesce(sum(id > ?), 0) AS newUnread FROM notifications
      WHERE user_id = ? AND deleted_at IS NULL AND read_at IS NULL`).bind(since, id),
  ]);
  res.json({ items: recent.results, ...counts.results[0] });
}));

customer.get('/', notificationReadLimiter, asyncHandler(async (req, res) => {
  const page = number(req.query.page, 1, 10000);
  const status = choice(req.query.status, ['all', 'unread', 'read'], 'all');
  const category = choice(req.query.category, categories, '');
  const { results } = await database().prepare(`SELECT ${fields} FROM notifications
    WHERE user_id = ? AND deleted_at IS NULL${readFilter(status)}${category ? ' AND category = ?' : ''}
    ORDER BY id DESC LIMIT ? OFFSET ?`).bind(req.user.id, ...(category ? [category] : []), pageSize + 1, (page - 1) * pageSize).all();
  sendPage(res, results, page);
}));

customer.patch('/read-all', notificationWriteLimiter, asyncHandler(async (req, res) => {
  // The cutoff excludes notifications that arrived after the customer clicked.
  const through = number(req.body?.through, undefined, Number.MAX_SAFE_INTEGER, 0);
  await database().prepare(`UPDATE notifications SET read_at = ?
    WHERE user_id = ? AND id <= ? AND read_at IS NULL AND deleted_at IS NULL`).bind(Date.now(), req.user.id, through).run();
  res.sendStatus(204);
}));

function changeOne(column) {
  return asyncHandler(async (req, res) => {
    const id = number(req.params.id, undefined, Number.MAX_SAFE_INTEGER);
    const { meta } = await database().prepare(`UPDATE notifications SET ${column} = coalesce(${column}, ?)
      WHERE id = ? AND user_id = ? AND deleted_at IS NULL`).bind(Date.now(), id, req.user.id).run();
    if (!meta.changes) throw httpError(404, 'Notification unavailable.');
    res.sendStatus(204);
  });
}

customer.patch('/:id/read', notificationWriteLimiter, changeOne('read_at'));
customer.delete('/:id', notificationWriteLimiter, changeOne('deleted_at'));

admin.use(asyncHandler(requireAdminSession));
admin.get('/recipient-count', notificationAdminReadLimiter, asyncHandler(async (req, res) => {
  const audience = choice(req.query.audience, audiences);
  const target = audience === 'individual' ? text(req.query.targetId, 24, true) : null;
  if (target && !customerId.test(target)) throw httpError(400, 'Choose an existing customer.');
  res.json(await countRecipients(database(), audience, target));
}));
admin.get('/stats', notificationAdminReadLimiter, asyncHandler(async (_req, res) => {
  const [delivery, scheduled] = await database().batch([
    database().prepare(`SELECT count(*) AS total, count(read_at) AS read, count(*) - count(read_at) AS unread
      FROM notifications`),
    database().prepare("SELECT count(*) AS scheduled FROM notification_campaigns WHERE status IN ('pending', 'sending')"),
  ]);
  res.json({ ...delivery.results[0], ...scheduled.results[0] });
}));

admin.get('/history', notificationAdminReadLimiter, asyncHandler(async (req, res) => {
  const page = number(req.query.page, 1, 10000);
  const category = choice(req.query.category, categories, '');
  const status = choice(req.query.status, ['all', 'unread', 'read'], 'all');
  const search = text(req.query.search, 120).toLowerCase();
  const campaign = text(req.query.campaign, 40);
  if (campaign && !campaignId.test(campaign)) throw httpError(400, 'Invalid campaign.');
  const { results } = await database().prepare(`SELECT ${fields.split(', ').map((field) => 'n.' + field).join(', ')},
    n.deleted_at, n.campaign_id, json_extract(u.payload, '$.email') AS email
    FROM notifications n JOIN users u ON u.id = n.user_id WHERE 1${readFilter(status, 'n.')}
    ${campaign ? 'AND n.campaign_id = ?' : ''} ${category ? 'AND n.category = ?' : ''}
    ${search ? "AND instr(lower(n.title || ' ' || n.message || ' ' || json_extract(u.payload, '$.email')), ?) > 0" : ''}
    ORDER BY n.id DESC LIMIT ? OFFSET ?`).bind(...(campaign ? [campaign] : []), ...(category ? [category] : []),
    ...(search ? [search] : []), pageSize + 1, (page - 1) * pageSize).all();
  sendPage(res, results, page);
}));

admin.get('/customers', notificationAdminReadLimiter, asyncHandler(async (req, res) => {
  const search = text(req.query.search, 120, true).toLowerCase();
  if (search.length < 2) return res.json({ items: [] });
  const { results } = await database().prepare(`SELECT id, json_extract(payload, '$.email') AS email,
    json_extract(payload, '$.firstName') || ' ' || json_extract(payload, '$.lastName') AS name FROM users
    WHERE instr(lower(json_extract(payload, '$.email') || ' ' || json_extract(payload, '$.firstName') || ' ' ||
      json_extract(payload, '$.lastName')), ?) > 0 ORDER BY email LIMIT 12`).bind(search).all();
  res.json({ items: results });
}));

admin.get('/settings', notificationAdminReadLimiter, asyncHandler(async (_req, res) => {
  const { results } = await database().prepare('SELECT kind, category, title, enabled FROM notification_kinds ORDER BY category, kind').all();
  res.json({ items: results });
}));

admin.put('/settings/:kind', notificationAdminWriteLimiter, asyncHandler(async (req, res) => {
  if (typeof req.body?.enabled !== 'boolean') throw httpError(400, 'Select whether the notification is enabled.');
  if (req.params.kind === 'password_changed' && !req.body.enabled) throw httpError(400, 'Password change alerts must stay enabled.');
  const { meta } = await database().prepare('UPDATE notification_kinds SET enabled = ? WHERE kind = ?')
    .bind(Number(req.body.enabled), req.params.kind).run();
  if (!meta.changes) throw httpError(404, 'Automatic notification unavailable.');
  res.sendStatus(204);
}));

admin.get('/campaigns', notificationAdminReadLimiter, asyncHandler(async (req, res) => {
  const page = number(req.query.page, 1, 10000);
  const status = choice(req.query.status, ['active', 'pending', 'sending', 'sent', 'cancelled'], '');
  const search = text(req.query.search, 120).toLowerCase();
  const { results } = await database().prepare(`SELECT c.id, c.title, c.message, c.category, c.priority, c.audience, c.scheduled_at, c.status,
    (SELECT count(*) FROM notifications n WHERE n.campaign_id = c.id) AS recipients,
    (SELECT count(*) FROM notifications n WHERE n.campaign_id = c.id AND n.read_at IS NOT NULL) AS read
    FROM notification_campaigns c WHERE 1 ${status === 'active' ? "AND c.status IN ('pending', 'sending')" : status ? 'AND c.status = ?' : ''}
      ${search ? "AND instr(lower(c.title || ' ' || c.message), ?) > 0" : ''}
    ORDER BY ${status === 'active' ? 'c.scheduled_at ASC' : 'c.created_at DESC'}, c.id DESC LIMIT ? OFFSET ?`).bind(...(status && status !== 'active' ? [status] : []),
    ...(search ? [search] : []), pageSize + 1, (page - 1) * pageSize).all();
  sendPage(res, results, page);
}));

admin.post('/campaigns', notificationAdminWriteLimiter, asyncHandler(async (req, res) => {
  const body = req.body || {};
  const id = text(body.id, 36, true);
  if (!campaignId.test(id)) throw httpError(400, 'Invalid campaign identifier.');
  const title = text(body.title, 100, true);
  const message = text(body.message, 650, true);
  const category = choice(body.category, categories);
  const priority = choice(body.priority, priorities);
  const link = actionLink(body.actionUrl);
  const audience = choice(body.audience, audiences);
  const target = audience === 'individual' ? text(body.targetId, 24, true) : null;
  const db = database();
  // Look up an already accepted id before rejecting an elapsed scheduled time.
  if (await db.prepare('SELECT id FROM notification_campaigns WHERE id = ?').bind(id).first()) return res.status(202).json({ id });
  if (target && (!customerId.test(target) || !await db.prepare('SELECT id FROM users WHERE id = ?').bind(target).first())) {
    throw httpError(400, 'Choose an existing customer.');
  }
  const now = Date.now();
  const schedule = body.scheduledAt ?? now;
  if (!Number.isSafeInteger(schedule) || schedule > now + 366 * 86400000 || (body.scheduledAt != null && schedule <= now)) {
    throw httpError(400, 'Choose a future send time within the next year.');
  }
  await db.prepare(`INSERT OR IGNORE INTO notification_campaigns(id, title, message, category, priority, action_url, audience,
    target_id, scheduled_at, created_at, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .bind(id, title, message, category, priority, link, audience, target, schedule, now, req.admin.id).run();
  if (body.scheduledAt == null) {
    // The durable campaign is queued even if the first delivery attempt fails.
    await deliverCampaign(db, id, now).catch(() => console.warn('Notification campaign will retry on the next scheduled run.'));
  }
  res.status(202).json({ id });
}));

admin.patch('/campaigns/:id/cancel', notificationAdminWriteLimiter, asyncHandler(async (req, res) => {
  if (!campaignId.test(req.params.id)) throw httpError(400, 'Invalid campaign.');
  const { meta } = await database().prepare(`UPDATE notification_campaigns SET status = 'cancelled'
    WHERE id = ? AND status IN ('pending', 'cancelled')`).bind(req.params.id).run();
  if (!meta.changes) throw httpError(409, 'This campaign has already started or is unavailable.');
  res.sendStatus(204);
}));

module.exports = { customer, admin };
