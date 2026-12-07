const { randomBytes, timingSafeEqual } = require('node:crypto');
const { database } = require('./context');

const newId = () => randomBytes(12).toString('hex');
const bindValue = (value) => value instanceof Date ? value.toISOString() : value;
const json = (value) => JSON.stringify(value);

function pathFor(key) {
  if (!/^[A-Za-z_][A-Za-z0-9_.]*$/.test(key)) throw new Error('Invalid storage field.');
  return '$.' + key;
}

const field = (key) => key === '_id' ? 'id' : `json_extract(payload, '${pathFor(key)}')`;

function where(filter, args) {
  const compare = (column, operator, value) => {
    args.push(bindValue(value));
    return `${column} ${operator} ?`;
  };
  return Object.entries(filter).map(([key, value]) => {
    if (key === '$or') return '(' + value.map((part) => where(part, args)).join(' OR ') + ')';
    if (value instanceof RegExp) {
      args.push(value.source.replace(/\\(.)/g, '$1'));
      if (key === 'payment.transfers.reference') {
        return "EXISTS (SELECT 1 FROM json_each(payload, '$.payment.transfers') AS transfer WHERE instr(lower(json_extract(transfer.value, '$.reference')), lower(?)) > 0)";
      }
      return `instr(lower(${field(key)}), lower(?)) > 0`;
    }
    const column = field(key);
    if (value === null) return `${column} IS NULL`;
    if (typeof value !== 'object' || value instanceof Date) return compare(column, '=', value);
    return Object.entries(value).map(([operator, operand]) => {
      if (operator === '$exists') return `${column} IS ${operand ? 'NOT ' : ''}NULL`;
      if (operator === '$in') {
        if (!operand.length) return '0';
        args.push(...operand.map(bindValue));
        return `${column} IN (${operand.map(() => '?').join(', ')})`;
      }
      if (operator === '$ne') return compare(column, 'IS NOT', operand);
      const sql = { $gt: '>', $gte: '>=', $lt: '<', $lte: '<=' }[operator];
      if (!sql) throw new Error('Unsupported storage comparison.');
      return compare(column, sql, operand);
    }).join(' AND ');
  }).join(' AND ') || '1';
}

function statement(sql, args = []) {
  return database().prepare(sql).bind(...args);
}

function readPath(data, key) {
  return key.split('.').reduce((value, part) => value?.[part], data);
}

function writePath(data, key, value) {
  pathFor(key);
  const parts = key.split('.');
  const last = parts.pop();
  const target = parts.reduce((branch, part) => branch[part] ||= {}, data);
  if (value === undefined) delete target[last];
  else target[last] = value;
}

function projection(data, selection) {
  if (!selection || selection.startsWith('+')) return data;
  const result = { _id: data._id };
  for (const key of selection.split(' ')) {
    const value = readPath(data, key);
    if (value !== undefined) writePath(result, key, value);
  }
  return result;
}

function dateFields(data, fields) {
  for (const key of fields) if (data[key]) data[key] = new Date(data[key]);
  return data;
}

const iterations = 100000;
async function passwordDigest(password, salt) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  const bytes = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, key, 256);
  return Buffer.from(bytes);
}

async function hashPassword(password) {
  const salt = randomBytes(16);
  const digest = await passwordDigest(password, salt);
  return `pbkdf2:${iterations}:${salt.toString('hex')}:${digest.toString('hex')}`;
}

function duplicate(error) {
  const message = [error.message, error.cause?.message].join(' ');
  if (!message.includes('UNIQUE constraint failed')) throw error;
  const key = message.includes('booking_request') ? 'requestKey'
    : message.includes('payment_references.reference') ? 'payment.verifiedReferences'
      : message.includes('_email') ? 'email' : 'id';
  throw Object.assign(new Error('Duplicate record.'), { code: 11000, keyPattern: { [key]: 1 }, keyValue: { [key]: true } });
}

function decorateTransfers(data) {
  const transfers = data.payment?.transfers;
  if (!transfers) return;
  for (const transfer of transfers) decorateTransfer(transfer);
  Object.defineProperties(transfers, {
    id: { value: (id) => transfers.find((transfer) => transfer._id === id) },
    push: { value: (...items) => Array.prototype.push.apply(transfers, items.map(decorateTransfer)) },
  });
}

function decorateTransfer(transfer) {
  transfer._id ||= newId();
  Object.defineProperty(transfer, 'id', { value: transfer._id });
  return dateFields(transfer, ['submittedAt', 'reviewedAt']);
}

class Query {
  constructor(model, filter, single = false) {
    Object.assign(this, { model, filter, single, offset: 0, max: single ? 1 : -1 });
  }
  sort(order) { this.order = order; return this; }
  skip(offset) { this.offset = offset; return this; }
  limit(max) { this.max = max; return this; }
  select(selection) { this.selection = selection; return this; }
  lean() { this.plain = true; return this; }
  async execute() {
    const args = [];
    const condition = where(this.filter, args);
    const order = Object.entries(this.order || {}).map(([key, direction]) => field(key) + (direction < 0 ? ' DESC' : ' ASC'));
    const { results } = await statement(`SELECT id, payload, version FROM ${this.model.table} WHERE ${condition}${order.length ? ' ORDER BY ' + order.join(', ') : ''} LIMIT ? OFFSET ?`,
      [...args, this.max, this.offset]).all();
    const docs = results.map((row) => {
      const data = projection({ ...JSON.parse(row.payload), _id: row.id }, this.selection);
      return this.plain ? data : new this.model(data, row.version);
    });
    return this.single ? docs[0] || null : docs;
  }
  then(resolve, reject) { return this.execute().then(resolve, reject); }
}

class Record {
  constructor(data, version) {
    Object.assign(this, data);
    this._id ||= newId();
    Object.defineProperty(this, 'version', { value: version, writable: true });
    dateFields(this, ['createdAt', 'travelDate', 'deletedAt', 'purgeAt', 'lastLogin', 'sessionExpiresAt', 'trustedDeviceExpiresAt']);
  }
  get id() { return this._id; }
  set(key, value) { writePath(this, key, value); }
  toJSON() {
    const { requestKey, deletedBy, ...data } = this;
    return structuredClone(data);
  }
  async save() {
    const Model = this.constructor;
    if (this.version === undefined) {
      this.createdAt ||= new Date();
      if (Model === User || Model === Admin) this.password = await hashPassword(this.password);
      if (Model === User) {
        this.firstName = this.firstName.trim();
        this.lastName = this.lastName.trim();
        this.email = this.email.trim().toLowerCase();
      }
      await statement(`INSERT INTO ${Model.table}(id, payload) VALUES (?, ?)`, [this.id, json({ ...this })]).run().catch(duplicate);
      this.version = 0;
      return this;
    }
    const { meta } = await statement(`UPDATE ${Model.table} SET payload = ?, version = version + 1 WHERE id = ? AND version = ?`,
      [json({ ...this }), this.id, this.version]).run().catch(duplicate);
    if (!meta.changes) throw Object.assign(new Error('Record changed.'), { name: 'VersionError' });
    this.version++;
    return this;
  }
  static create(data) { return new this(data).save(); }
  static find(filter = {}) { return new Query(this, filter); }
  static findOne(filter) { return new Query(this, filter, true); }
  static findById(id) { return this.findOne({ _id: id }); }
  static async exists(filter) { return (await this.findOne(filter).select('_id').lean()) !== null; }
  static async countDocuments(filter) {
    const args = [];
    const condition = where(filter, args);
    return (await statement(`SELECT count(*) AS total FROM ${this.table} WHERE ${condition}`, args).first()).total;
  }
  static async deleteOne(filter) {
    const args = [];
    const condition = where(filter, args);
    return statement(`DELETE FROM ${this.table} WHERE ${condition}`, args).run();
  }
  static async change(filter, { $set = {}, $unset = {} }, { upsert = false } = {}) {
    if (upsert) {
      const payload = json({ _id: filter._id, createdAt: new Date(), ...$set });
      return statement(`INSERT INTO ${this.table}(id, payload) VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET payload = json_patch(payload, ?), version = version + 1 RETURNING id, payload, version`,
        [filter._id, payload, json($set)]).first().catch(duplicate);
    }
    const args = [];
    let expression = 'payload';
    if (Object.keys($set).length) {
      expression = `json_set(${expression}, ${Object.keys($set).map((key) => `'${pathFor(key)}', json(?)`).join(', ')})`;
      args.push(...Object.values($set).map(json));
    }
    if (Object.keys($unset).length) expression = `json_remove(${expression}, ${Object.keys($unset).map((key) => `'${pathFor(key)}'`).join(', ')})`;
    const condition = where(filter, args);
    return statement(`UPDATE ${this.table} SET payload = ${expression}, version = version + 1 WHERE ${condition} RETURNING id, payload, version`, args).first().catch(duplicate);
  }
  static async updateOne(filter, update, options) {
    const row = await this.change(filter, update, options);
    return { matchedCount: Number(Boolean(row)), upsertedCount: 0 };
  }
  static async findOneAndUpdate(filter, update) {
    const row = await this.change(filter, update);
    return row && new this(JSON.parse(row.payload), row.version);
  }
  static findByIdAndUpdate(id, update, options) {
    return { lean: async () => {
      const row = await this.change({ _id: id }, update, options);
      return row && JSON.parse(row.payload);
    } };
  }
}

class Account extends Record {
  async comparePassword(password) {
    const parts = /^pbkdf2:100000:([a-f0-9]{32}):([a-f0-9]{64})$/.exec(this.password);
    if (!parts) return false;
    const candidate = await passwordDigest(password, Buffer.from(parts[1], 'hex'));
    return timingSafeEqual(candidate, Buffer.from(parts[2], 'hex'));
  }
}
class User extends Account {
  static table = 'users';
  static hashPassword(password) { return hashPassword(password); }
  toSafeObject() {
    const { id, firstName, lastName, email, phone, createdAt } = this;
    return { id, firstName, lastName, email, phone, createdAt };
  }
}
class Admin extends Account {
  static table = 'admins';
  static hashPassword(password) { return hashPassword(password); }
}
class Enquiry extends Record {
  static table = 'enquiries';
  static async inbox({ open, category, page, limit }) {
    const entries = `WITH inbox AS (
      SELECT e.id, e.payload,
        coalesce(json_extract(e.payload, '$.lastActivityAt'), json_extract(e.payload, '$.createdAt')) AS activity,
        CASE WHEN json_extract(e.payload, '$.resolvedAt') IS NULL
          AND json_extract(e.payload, '$.replies[#-1].author') IS NOT 'admin' THEN 0 ELSE 1 END AS replyPriority,
        CASE WHEN json_extract(e.payload, '$.userId') IS NULL THEN 'legacy'
          WHEN EXISTS (
            SELECT 1 FROM bookings AS b
            WHERE json_extract(b.payload, '$.userId') = json_extract(e.payload, '$.userId')
            AND json_extract(b.payload, '$.deletedAt') IS NULL
            AND json_extract(b.payload, '$.status') IN ('pending', 'contacted', 'confirmed', 'completed')
          ) THEN 'booked' ELSE 'account' END AS category
      FROM enquiries AS e
      WHERE (? = 0 OR json_extract(e.payload, '$.resolvedAt') IS NULL)
    )`;
    const condition = "WHERE (? = '' OR category = ?)";
    const args = [Number(open), category, category];
    const [rows, count] = await database().batch([
      statement(`${entries} SELECT id, payload, category FROM inbox ${condition}
        ORDER BY CASE category WHEN 'booked' THEN 0 WHEN 'account' THEN 1 ELSE 2 END, replyPriority, activity DESC, id DESC LIMIT ? OFFSET ?`,
      [...args, limit, (page - 1) * limit]),
      statement(`${entries} SELECT count(*) AS total FROM inbox ${condition}`, args),
    ]);
    return {
      data: rows.results.map(({ id, payload, category }) => ({ ...JSON.parse(payload), _id: id, category })),
      total: count.results[0].total,
    };
  }
}
class SiteContent extends Record { static table = 'site_content'; }
class TourismDestination extends Record { static table = 'tourism_destinations'; }
class TourismPackage extends Record { static table = 'tourism_packages'; }
class TourismEnquiry extends Record { static table = 'tourism_enquiries'; }
class PaymentSettings extends Record { static table = 'payment_settings'; }
class PilgrimReview extends Record {
  static table = 'reviews';
  constructor(data, version) { super({ status: 'pending', ...data }, version); }
}
class RetiredPaymentReference extends Record {
  static table = 'retired_references';
  static bulkWrite(writes) {
    return database().batch(writes.map(({ updateOne: { filter: { _id } } }) =>
      statement('INSERT OR IGNORE INTO retired_references(id, payload) VALUES (?, ?)', [_id, '{}'])));
  }
}
class Booking extends Record {
  static table = 'bookings';
  static activeFilter() { return { deletedAt: { $exists: false } }; }
  constructor(data, version) {
    super({ status: 'pending', statusHistory: [], ...data }, version);
    decorateTransfers(this);
  }
  static stats(filter) {
    const args = [];
    const condition = where(filter, args);
    return statement(`SELECT count(*) AS totalBookings,
      coalesce(sum(CASE WHEN json_type(payload, '$.payment.transfers') = 'array' AND ${field('payment.mode')} IS NOT 'demo' THEN ${field('payment.paidAmount')} ELSE 0 END), 0) AS totalRevenue,
      coalesce(sum(CASE WHEN json_type(payload, '$.payment.transfers') = 'array' AND ${field('payment.mode')} = 'demo' THEN ${field('payment.paidAmount')} ELSE 0 END), 0) AS demoRevenue,
      coalesce(sum(CASE WHEN json_type(payload, '$.payment.transfers') = 'array' AND ${field('payment.status')} = 'pending' THEN 1 ELSE 0 END), 0) AS pendingPayments,
      coalesce(sum(CASE WHEN ${field('status')} IN ('confirmed', 'completed') AND ${field('payment.mode')} IS NOT 'demo' AND ${field('payment.remainingAmount')} > 0 THEN ${field('payment.remainingAmount')} ELSE 0 END), 0) AS outstandingBalance,
      coalesce(sum(CASE WHEN ${field('status')} IN ('confirmed', 'completed') AND ${field('payment.mode')} = 'demo' AND ${field('payment.remainingAmount')} > 0 THEN ${field('payment.remainingAmount')} ELSE 0 END), 0) AS demoOutstandingBalance
      FROM bookings WHERE ${condition}`, args).first();
  }
  static async customers(filter, page, limit) {
    const args = [];
    const condition = where(filter, args);
    const [list, total] = await database().batch([
      statement(`WITH ranked AS (SELECT ${field('name')} AS name, ${field('email')} AS email, ${field('mobile')} AS mobile,
        ${field('createdAt')} AS lastBookingAt, count(*) OVER (PARTITION BY ${field('email')}) AS bookings,
        row_number() OVER (PARTITION BY ${field('email')} ORDER BY ${field('createdAt')} DESC, id DESC) AS rank
        FROM bookings WHERE ${condition})
        SELECT email AS _id, name, email, mobile, lastBookingAt, bookings FROM ranked WHERE rank = 1 ORDER BY lastBookingAt DESC, email ASC LIMIT ? OFFSET ?`,
      [...args, limit, (page - 1) * limit]),
      statement(`SELECT count(DISTINCT ${field('email')}) AS total FROM bookings WHERE ${condition}`, args),
    ]);
    return { data: list.results, total: total.results[0].total };
  }
}

module.exports = { Admin, Booking, Enquiry, PaymentSettings, PilgrimReview, RetiredPaymentReference, SiteContent, TourismDestination, TourismPackage, TourismEnquiry, User };
