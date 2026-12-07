CREATE TABLE notification_kinds (
  kind TEXT PRIMARY KEY,
  category TEXT NOT NULL,
  priority TEXT NOT NULL CHECK(priority IN ('normal', 'high')),
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 1 CHECK(enabled IN (0, 1))
) STRICT;
INSERT INTO notification_kinds(kind, category, priority, title, message) VALUES
  ('welcome', 'account', 'normal', 'Welcome to MokshaYatra', 'Your customer account is ready. You can track bookings and enquiries from your dashboard.'),
  ('booking_received', 'booking', 'normal', 'Booking received', 'We received your booking. Open it to check its status and next steps.'),
  ('booking_confirmed', 'booking', 'high', 'Booking confirmed', 'Your booking has been confirmed. Review your travel arrangements in My Bookings.'),
  ('booking_updated', 'booking', 'normal', 'Booking updated', 'Your booking status or travel details changed. Open your booking for the latest information.'),
  ('booking_completed', 'booking', 'normal', 'Trip completed', 'Your trip has been marked complete. Your booking and receipts are still available.'),
  ('booking_cancelled', 'booking', 'high', 'Booking cancelled', 'Your booking was cancelled. Open it for the latest status.'),
  ('payment_pending', 'payment', 'normal', 'Payment pending', 'Open your booking to check the payment instructions and outstanding balance.'),
  ('payment_submitted', 'payment', 'normal', 'Payment submitted', 'Your transfer is awaiting verification. You can follow its status in your booking.'),
  ('payment_verified', 'payment', 'high', 'Payment verified', 'Your transfer has been verified. Open your booking to check the remaining balance.'),
  ('payment_rejected', 'payment', 'high', 'Payment could not be verified', 'Open your booking to review the decision and any next steps.'),
  ('receipt_available', 'payment', 'normal', 'Receipt available', 'You can download the verified payment receipt from your booking.'),
  ('enquiry_received', 'enquiry', 'normal', 'Enquiry received', 'Your message was received. Track the conversation in My Enquiries.'),
  ('enquiry_reply', 'enquiry', 'high', 'The team replied to your enquiry', 'Open your enquiry to read the reply.'),
  ('enquiry_resolved', 'enquiry', 'normal', 'Enquiry marked resolved', 'Your enquiry has been marked resolved. You can reopen it with a follow-up message.'),
  ('tour_received', 'tourism', 'normal', 'Tourism enquiry received', 'Open your enquiry to track its progress.'),
  ('tour_updated', 'tourism', 'normal', 'Tourism enquiry updated', 'Your enquiry status changed. Open it for the latest details.'),
  ('tour_quote', 'tourism', 'high', 'Your travel quotation is ready', 'Review the itinerary, terms and expiry date in your tourism enquiry.'),
  ('travel_reminder', 'reminder', 'normal', 'Upcoming journey', 'Check your itinerary and pickup details before travel.'),
  ('payment_reminder', 'reminder', 'high', 'Payment reminder', 'An outstanding balance is due for an upcoming trip. Check your booking for details.'),
  ('feedback_request', 'booking', 'normal', 'How was your pilgrimage?', 'Share your experience with other travellers in Pilgrims Speak.'),
  ('password_changed', 'security', 'high', 'Customer password changed', 'Your password was changed and previous sessions ended. Contact MokshaYatra if this was unexpected.');

CREATE TABLE notification_campaigns (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  category TEXT NOT NULL,
  priority TEXT NOT NULL CHECK(priority IN ('normal', 'high')),
  action_url TEXT,
  audience TEXT NOT NULL CHECK(audience IN ('all', 'individual', 'pilgrimage', 'tourism', 'pending_payment')),
  target_id TEXT,
  scheduled_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  created_by TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'sending', 'sent', 'cancelled')),
  cursor TEXT NOT NULL DEFAULT ''
) STRICT;
CREATE INDEX notification_campaign_due ON notification_campaigns(scheduled_at, id)
  WHERE status IN ('pending', 'sending');

CREATE TABLE notifications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  event_key TEXT NOT NULL,
  kind TEXT NOT NULL,
  category TEXT NOT NULL,
  priority TEXT NOT NULL CHECK(priority IN ('normal', 'high')),
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  action_url TEXT,
  created_at INTEGER NOT NULL DEFAULT (unixepoch() * 1000),
  read_at INTEGER,
  deleted_at INTEGER,
  campaign_id TEXT REFERENCES notification_campaigns(id),
  UNIQUE(user_id, event_key)
) STRICT;
CREATE INDEX notifications_customer_feed ON notifications(user_id, id DESC) WHERE deleted_at IS NULL;
CREATE INDEX notifications_customer_unread ON notifications(user_id, id DESC) WHERE deleted_at IS NULL AND read_at IS NULL;
CREATE INDEX notifications_campaign_history ON notifications(campaign_id, read_at) WHERE campaign_id IS NOT NULL;
CREATE INDEX notification_booking_date ON bookings(substr(json_extract(payload, '$.travelDate'), 1, 10))
  WHERE json_extract(payload, '$.deletedAt') IS NULL AND json_extract(payload, '$.status') IN ('pending', 'contacted', 'confirmed');

CREATE TRIGGER notification_user_welcome AFTER INSERT ON users BEGIN
  INSERT OR IGNORE INTO notifications(user_id, event_key, kind, category, priority, title, message, action_url)
  SELECT NEW.id, 'welcome', kind, category, priority, title, message, '/dashboard'
  FROM notification_kinds WHERE kind = 'welcome' AND enabled = 1;
END;

CREATE TRIGGER notification_user_password AFTER UPDATE OF payload ON users
WHEN json_extract(NEW.payload, '$.passwordSession') IS NOT NULL
  AND json_extract(NEW.payload, '$.passwordSession') IS NOT json_extract(OLD.payload, '$.passwordSession')
BEGIN
  INSERT OR IGNORE INTO notifications(user_id, event_key, kind, category, priority, title, message, action_url)
  SELECT NEW.id, 'password:' || NEW.version, kind, category, priority, title, message, '/#contact'
  FROM notification_kinds WHERE kind = 'password_changed' AND enabled = 1;
END;

CREATE TRIGGER notification_booking_insert AFTER INSERT ON bookings
WHEN json_extract(NEW.payload, '$.userId') IS NOT NULL
BEGIN
  INSERT OR IGNORE INTO notifications(user_id, event_key, kind, category, priority, title, message, action_url)
  SELECT json_extract(NEW.payload, '$.userId'), 'booking:' || NEW.id || ':' || kind, kind, category, priority, title,
    CASE WHEN kind = 'payment_pending' AND json_extract(NEW.payload, '$.payment.mode') = 'demo'
      THEN 'Demo booking. No payment is required. Open your booking to see the sample payment steps.' ELSE message END,
    '/dashboard/bookings/' || json_extract(NEW.payload, '$.bookingId') || CASE WHEN kind = 'payment_pending' THEN '?section=payment' ELSE '' END
  FROM notification_kinds WHERE enabled = 1 AND (kind = 'booking_received' OR
    (kind = 'payment_pending' AND json_extract(NEW.payload, '$.payment.status') = 'not_submitted'))
    AND EXISTS (SELECT 1 FROM users WHERE id = json_extract(NEW.payload, '$.userId'));
END;

CREATE TRIGGER notification_booking_update AFTER UPDATE OF payload ON bookings
WHEN json_extract(NEW.payload, '$.userId') IS NOT NULL AND json_extract(NEW.payload, '$.deletedAt') IS NULL
BEGIN
  INSERT OR IGNORE INTO notifications(user_id, event_key, kind, category, priority, title, message, action_url)
  SELECT json_extract(NEW.payload, '$.userId'), 'booking:' || NEW.id || ':' || k.kind || ':' || events.event_version,
    k.kind, k.category, k.priority, k.title, k.message,
    CASE WHEN k.kind = 'feedback_request' THEN '/#testimonials'
      ELSE '/dashboard/bookings/' || json_extract(NEW.payload, '$.bookingId') || events.suffix END
  FROM (
    SELECT CASE json_extract(NEW.payload, '$.status')
      WHEN 'confirmed' THEN 'booking_confirmed' WHEN 'completed' THEN 'booking_completed'
      WHEN 'cancelled' THEN 'booking_cancelled' ELSE 'booking_updated' END AS kind, NEW.version AS event_version, '' AS suffix
    WHERE json_extract(NEW.payload, '$.status') IS NOT json_extract(OLD.payload, '$.status')
    UNION ALL SELECT 'booking_updated', NEW.version, ''
    WHERE json_extract(NEW.payload, '$.status') IS json_extract(OLD.payload, '$.status') AND (
      json_extract(NEW.payload, '$.trip') IS NOT json_extract(OLD.payload, '$.trip')
      OR json_extract(NEW.payload, '$.travelDate') IS NOT json_extract(OLD.payload, '$.travelDate'))
    UNION ALL SELECT 'feedback_request', 0, ''
    WHERE json_extract(NEW.payload, '$.status') = 'completed' AND json_extract(OLD.payload, '$.status') IS NOT 'completed'
  ) events JOIN notification_kinds k USING(kind)
  WHERE k.enabled = 1 AND EXISTS (SELECT 1 FROM users WHERE id = json_extract(NEW.payload, '$.userId'));

  INSERT OR IGNORE INTO notifications(user_id, event_key, kind, category, priority, title, message, action_url)
  SELECT json_extract(NEW.payload, '$.userId'), 'transfer:' || NEW.id || ':' || json_extract(transfer.value, '$._id') || ':' || k.kind,
    k.kind, k.category, k.priority, k.title,
    CASE WHEN json_extract(NEW.payload, '$.payment.mode') = 'demo' THEN 'Demo booking. No money was collected. ' || k.message ELSE k.message END,
    '/dashboard/bookings/' || json_extract(NEW.payload, '$.bookingId') || '?section=payment' ||
      CASE WHEN k.kind = 'receipt_available' THEN '#receipt-' || json_extract(transfer.value, '$._id') ELSE '' END
  FROM json_each(NEW.payload, '$.payment.transfers') transfer
  JOIN notification_kinds k ON k.kind = CASE json_extract(transfer.value, '$.status')
    WHEN 'pending' THEN 'payment_submitted' WHEN 'approved' THEN 'payment_verified' WHEN 'rejected' THEN 'payment_rejected' END
    OR (k.kind = 'receipt_available' AND json_extract(transfer.value, '$.receipt.number') IS NOT NULL)
  WHERE k.enabled = 1 AND json_extract(NEW.payload, '$.payment.transfers') IS NOT json_extract(OLD.payload, '$.payment.transfers')
    AND json_extract(transfer.value, '$._id') IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM json_each(OLD.payload, '$.payment.transfers') old_transfer
      WHERE json_extract(old_transfer.value, '$._id') = json_extract(transfer.value, '$._id')
        AND json_extract(old_transfer.value, '$.status') = json_extract(transfer.value, '$.status')
        AND (k.kind <> 'receipt_available' OR json_extract(old_transfer.value, '$.receipt.number') IS NOT NULL))
    AND EXISTS (SELECT 1 FROM users WHERE id = json_extract(NEW.payload, '$.userId'));
END;

CREATE TRIGGER notification_enquiry_insert AFTER INSERT ON enquiries BEGIN
  INSERT OR IGNORE INTO notifications(user_id, event_key, kind, category, priority, title, message, action_url)
  SELECT json_extract(NEW.payload, '$.userId'), 'enquiry:' || NEW.id || ':received', kind, category, priority, title, message,
    '/dashboard?thread=' || NEW.id || '#my-enquiries'
  FROM notification_kinds WHERE kind = 'enquiry_received' AND enabled = 1
    AND EXISTS (SELECT 1 FROM users WHERE id = json_extract(NEW.payload, '$.userId'));
END;

CREATE TRIGGER notification_enquiry_update AFTER UPDATE OF payload ON enquiries BEGIN
  INSERT OR IGNORE INTO notifications(user_id, event_key, kind, category, priority, title, message, action_url)
  SELECT json_extract(NEW.payload, '$.userId'), 'enquiry:' || NEW.id || ':' || kind || ':' || NEW.version,
    kind, category, priority, title, message, '/dashboard?thread=' || NEW.id || '#my-enquiries'
  FROM notification_kinds WHERE enabled = 1 AND (
    (kind = 'enquiry_resolved' AND json_extract(NEW.payload, '$.resolvedAt') IS NOT NULL AND json_extract(OLD.payload, '$.resolvedAt') IS NULL)
    OR (kind = 'enquiry_reply' AND coalesce(json_array_length(NEW.payload, '$.replies'), 0) > coalesce(json_array_length(OLD.payload, '$.replies'), 0)
      AND json_extract(NEW.payload, '$.replies[#-1].author') = 'admin'
      AND (json_extract(OLD.payload, '$.replies[#-1].author') IS NOT 'admin'
        OR json_extract(NEW.payload, '$.replies[#-1].message') IS NOT json_extract(OLD.payload, '$.replies[#-1].message'))))
    AND EXISTS (SELECT 1 FROM users WHERE id = json_extract(NEW.payload, '$.userId'));
END;

CREATE TRIGGER notification_tour_insert AFTER INSERT ON tourism_enquiries BEGIN
  INSERT OR IGNORE INTO notifications(user_id, event_key, kind, category, priority, title, message, action_url)
  SELECT json_extract(NEW.payload, '$.userId'), 'tour:' || NEW.id || ':received', kind, category, priority, title, message,
    '/dashboard?tour=' || NEW.id || '#my-tours'
  FROM notification_kinds WHERE kind = 'tour_received' AND enabled = 1
    AND EXISTS (SELECT 1 FROM users WHERE id = json_extract(NEW.payload, '$.userId'));
END;

CREATE TRIGGER notification_tour_update AFTER UPDATE OF payload ON tourism_enquiries BEGIN
  INSERT OR IGNORE INTO notifications(user_id, event_key, kind, category, priority, title, message, action_url)
  SELECT json_extract(NEW.payload, '$.userId'), 'tour:' || NEW.id || ':' || kind || ':' || NEW.version,
    kind, category, priority, title, message, '/dashboard?tour=' || NEW.id || '#my-tours'
  FROM notification_kinds WHERE enabled = 1 AND (
    (kind = 'tour_updated' AND json_extract(NEW.payload, '$.status') IN ('under_review', 'cancelled')
      AND json_extract(NEW.payload, '$.status') IS NOT json_extract(OLD.payload, '$.status'))
    OR (kind = 'tour_quote' AND json_extract(NEW.payload, '$.status') = 'quoted'
      AND json_extract(NEW.payload, '$.quote.revision') IS NOT json_extract(OLD.payload, '$.quote.revision')
      AND (json_extract(OLD.payload, '$.status') IS NOT 'quoted'
        OR json_remove(json_extract(NEW.payload, '$.quote'), '$.revision', '$.issuedAt')
          IS NOT json_remove(json_extract(OLD.payload, '$.quote'), '$.revision', '$.issuedAt'))))
    AND EXISTS (SELECT 1 FROM users WHERE id = json_extract(NEW.payload, '$.userId'));
END;
