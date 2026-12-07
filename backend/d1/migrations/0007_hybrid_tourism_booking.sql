CREATE INDEX tourism_booking_owner ON bookings(json_extract(payload, '$.userId'), json_extract(payload, '$.createdAt') DESC, id DESC)
  WHERE json_extract(payload, '$.service') = 'tourism' AND json_extract(payload, '$.deletedAt') IS NULL;
CREATE INDEX tourism_booking_stage ON bookings(json_extract(payload, '$.tourismStage'), json_extract(payload, '$.status'))
  WHERE json_extract(payload, '$.service') = 'tourism' AND json_extract(payload, '$.deletedAt') IS NULL;

INSERT INTO notification_kinds (kind, category, priority, title, message) VALUES
  ('tour_booking_approved', 'tourism', 'high', 'Tourism availability approved', 'Your requested arrangements have been approved. Open your booking for the next step.'),
  ('tour_booking_rejected', 'tourism', 'high', 'Tourism booking unavailable', 'We could not approve the requested arrangements. Open the booking or ask for a different itinerary.'),
  ('tour_payment_requested', 'payment', 'high', 'Tourism payment requested', 'Availability is confirmed. Open your booking to review the amount and payment instructions.'),
  ('tour_quote_accepted', 'tourism', 'normal', 'Tourism quotation accepted', 'Your response was recorded. Wait for the team to open payment.');

CREATE TRIGGER notification_standard_tour_stage AFTER UPDATE OF payload ON bookings
WHEN json_extract(NEW.payload, '$.service') = 'tourism'
  AND json_extract(NEW.payload, '$.tourismStage') IS NOT json_extract(OLD.payload, '$.tourismStage')
  AND json_extract(NEW.payload, '$.deletedAt') IS NULL
BEGIN
  INSERT OR IGNORE INTO notifications(user_id,event_key,kind,category,priority,title,message,action_url)
  SELECT users.id, 'standard-tour:' || NEW.id || ':' || k.kind, k.kind, k.category, k.priority, k.title,
    CASE WHEN k.kind = 'tour_payment_requested' AND json_extract(NEW.payload, '$.payment.mode') = 'demo'
      THEN 'Demo booking. No real payment is required. Open your booking to review the sample instructions.' ELSE k.message END,
    '/dashboard/bookings/' || json_extract(NEW.payload, '$.bookingId') ||
      CASE WHEN k.kind = 'tour_payment_requested' THEN '?section=payment' ELSE '' END
  FROM notification_kinds k JOIN users ON users.id = json_extract(NEW.payload, '$.userId')
  WHERE k.enabled = 1 AND k.kind = CASE json_extract(NEW.payload, '$.tourismStage')
    WHEN 'available' THEN 'tour_booking_approved' WHEN 'rejected' THEN 'tour_booking_rejected'
    WHEN 'payment_requested' THEN 'tour_payment_requested' END;
END;

CREATE TRIGGER notification_tour_quote_acceptance AFTER UPDATE OF payload ON tourism_enquiries
WHEN json_extract(NEW.payload, '$.status') = 'accepted' AND json_extract(OLD.payload, '$.status') = 'quoted'
BEGIN
  INSERT OR IGNORE INTO notifications(user_id,event_key,kind,category,priority,title,message,action_url)
  SELECT users.id, 'tour-accepted:' || NEW.id || ':' || json_extract(NEW.payload, '$.quote.revision'),
    k.kind,k.category,k.priority,k.title,k.message,'/dashboard?tour=' || NEW.id || '#my-tours'
  FROM notification_kinds k JOIN users ON users.id = json_extract(NEW.payload, '$.userId')
  WHERE k.kind = 'tour_quote_accepted' AND k.enabled = 1;
END;
