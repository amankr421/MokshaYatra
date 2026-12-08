const bookingDate = "substr(json_extract(b.payload, '$.travelDate'), 1, 10)";
const activeBooking = "json_extract(b.payload, '$.deletedAt') IS NULL AND json_extract(b.payload, '$.status') IN ('pending', 'contacted', 'confirmed')";
const pendingBalance = `json_extract(b.payload, '$.payment.mode') = 'live'
  AND coalesce(json_extract(b.payload, '$.payment.remainingAmount'), 0) > 0`;
const sliceUsers = `SELECT id FROM users WHERE id > c.cursor
  AND (c.audience <> 'individual' OR id = c.target_id) ORDER BY id LIMIT 100`;

const matchesAudience = `(c.audience = 'all' OR (c.audience = 'individual' AND u.id = c.target_id) OR
          (c.audience = 'tourism' AND EXISTS (SELECT 1 FROM tourism_enquiries t
            WHERE json_extract(t.payload, '$.userId') = u.id AND json_extract(t.payload, '$.status') <> 'cancelled')) OR
          EXISTS (SELECT 1 FROM bookings b WHERE json_extract(b.payload, '$.userId') = u.id
            AND json_extract(b.payload, '$.deletedAt') IS NULL AND json_extract(b.payload, '$.status') <> 'cancelled'
            AND ((c.audience = 'tourism' AND json_extract(b.payload, '$.service') = 'tourism') OR
              (c.audience = 'pilgrimage' AND coalesce(json_extract(b.payload, '$.service'), 'pilgrimage') <> 'tourism') OR
              (c.audience = 'pending_payment' AND ${activeBooking} AND ${pendingBalance}))))`;

function countRecipients(db, audience, target) {
  return db.prepare(`SELECT count(*) AS count FROM (SELECT ? AS audience, ? AS target_id) c
    JOIN users u WHERE ${matchesAudience}`).bind(audience, target).first();
}

async function deliverCampaign(db, id, now) {
  const statements = [
    db.prepare(`INSERT OR IGNORE INTO notifications(user_id, event_key, kind, category, priority, title, message, action_url, campaign_id)
      SELECT u.id, 'campaign:' || c.id, 'announcement', c.category, c.priority, c.title, c.message, c.action_url, c.id
      FROM notification_campaigns c JOIN users u ON u.id IN (${sliceUsers})
      WHERE c.id = ? AND c.status IN ('pending', 'sending') AND c.scheduled_at <= ?
        AND ${matchesAudience}`).bind(id, now),
    db.prepare(`UPDATE notification_campaigns AS c SET
      status = CASE WHEN (SELECT count(*) FROM (${sliceUsers})) = 100 THEN 'sending' ELSE 'sent' END,
      cursor = coalesce((SELECT max(id) FROM (${sliceUsers})), c.cursor)
      WHERE c.id = ? AND c.status IN ('pending', 'sending') AND c.scheduled_at <= ?`).bind(id, now),
  ];
  await db.batch(statements);
}

async function runCampaigns(db, now) {
  const { results } = await db.prepare(`SELECT id FROM notification_campaigns
    WHERE status IN ('pending', 'sending') AND scheduled_at <= ? ORDER BY scheduled_at, id LIMIT 4`).bind(now).all();
  for (const { id } of results) await deliverCampaign(db, id, now);
}

const indiaDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' });
const dateAfter = (now, days) => indiaDate.format(now + days * 86400000);

async function runReminders(db, now) {
  await db.prepare(`WITH dates(day, days) AS (VALUES (?, 7), (?, 3), (?, 1)), candidates AS (
      SELECT json_extract(b.payload, '$.userId') AS user_id,
        'reminder:' || b.id || ':' || dates.day || ':' || dates.days || ':' || k.kind AS event_key,
        k.kind, k.category, k.priority,
        CASE WHEN k.kind = 'travel_reminder' THEN 'Travel in ' || dates.days ||
          CASE WHEN dates.days = 1 THEN ' day' ELSE ' days' END ELSE k.title END AS title,
        k.message, '/dashboard/bookings/' || json_extract(b.payload, '$.bookingId') ||
          CASE WHEN k.kind = 'payment_reminder' THEN '?section=payment' ELSE '' END AS action_url
      FROM dates JOIN bookings b ON ${bookingDate} = dates.day
      JOIN notification_kinds k ON k.enabled = 1 AND (
        (k.kind = 'travel_reminder' AND json_extract(b.payload, '$.status') = 'confirmed') OR
        (k.kind = 'payment_reminder' AND json_extract(b.payload, '$.tourismCheckout') IS NULL AND dates.days IN (3, 1) AND ${pendingBalance}
          AND coalesce(json_extract(b.payload, '$.payment.status'), '') <> 'pending'))
      WHERE ${activeBooking}
    )
    INSERT OR IGNORE INTO notifications(user_id, event_key, kind, category, priority, title, message, action_url)
    SELECT c.user_id, c.event_key, c.kind, c.category, c.priority, c.title, c.message, c.action_url FROM candidates c
    JOIN users u ON u.id = c.user_id
    WHERE NOT EXISTS (SELECT 1 FROM notifications n WHERE n.user_id = c.user_id AND n.event_key = c.event_key)
    ORDER BY c.event_key LIMIT 150`).bind(dateAfter(now, 7), dateAfter(now, 3), dateAfter(now, 1)).run();
  await db.prepare(`INSERT OR IGNORE INTO notifications(user_id,event_key,kind,category,priority,title,message,action_url)
    SELECT u.id,'tour-balance-due:'||b.id||':'||?,
      k.kind,k.category,k.priority,k.title,k.message,
      '/dashboard/bookings/'||json_extract(b.payload,'$.bookingId')||'?section=payment'
    FROM bookings b JOIN users u ON u.id=json_extract(b.payload,'$.userId')
    JOIN notification_kinds k ON k.kind='payment_reminder' AND k.enabled=1
    WHERE json_extract(b.payload,'$.status')='confirmed' AND json_extract(b.payload,'$.deletedAt') IS NULL
      AND json_extract(b.payload,'$.payment.remainingAmount')>0 AND json_extract(b.payload,'$.payment.status')<>'pending'
      AND date(json_extract(b.payload,'$.tourismCheckout.balanceDeadline'),'+05:30') IN (?,?)
      AND NOT EXISTS (SELECT 1 FROM notifications n WHERE n.user_id=u.id AND n.event_key='tour-balance-due:'||b.id||':'||?)
    LIMIT 150`).bind(dateAfter(now, 0), dateAfter(now, 0), dateAfter(now, 1), dateAfter(now, 0)).run();
}

module.exports = { countRecipients, deliverCampaign, runCampaigns, runReminders };
