CREATE TABLE tourism_capacity (
  day TEXT NOT NULL, resource TEXT NOT NULL, capacity INTEGER NOT NULL CHECK(capacity BETWEEN 0 AND 999),
  PRIMARY KEY(day, resource)
) STRICT;
CREATE TABLE tourism_reservations (
  booking TEXT NOT NULL REFERENCES bookings(id) ON DELETE CASCADE, day TEXT NOT NULL,
  resource TEXT NOT NULL, quantity INTEGER NOT NULL CHECK(quantity > 0),
  expires INTEGER, PRIMARY KEY(booking,day,resource)
) STRICT;
CREATE INDEX tourism_reservation_lookup ON tourism_reservations(day,resource,expires);
CREATE INDEX tourism_reservation_expiry ON tourism_reservations(expires) WHERE expires IS NOT NULL;
CREATE TABLE tourism_transfer_references (
  mode TEXT NOT NULL, reference TEXT NOT NULL, booking TEXT NOT NULL,
  PRIMARY KEY(mode,reference)
) STRICT;

CREATE TRIGGER tourism_unique_transfer AFTER UPDATE OF payload ON bookings
WHEN json_extract(NEW.payload,'$.tourismCheckout') IS NOT NULL
  AND json_extract(NEW.payload,'$.payment.transfers') IS NOT json_extract(OLD.payload,'$.payment.transfers')
BEGIN
  DELETE FROM tourism_transfer_references WHERE booking=NEW.id AND reference IN (
    SELECT json_extract(value,'$.reference') FROM json_each(NEW.payload,'$.payment.transfers')
    WHERE json_extract(value,'$.status')='rejected'
  );
  SELECT CASE WHEN EXISTS (
    SELECT 1 FROM tourism_transfer_references r JOIN json_each(NEW.payload,'$.payment.transfers') t
      ON r.reference=json_extract(t.value,'$.reference')
    WHERE r.mode=json_extract(NEW.payload,'$.payment.mode') AND r.booking<>NEW.id
      AND json_extract(t.value,'$.status') IN ('pending','approved')
  ) THEN RAISE(ABORT,'TOURISM_TRANSFER_DUPLICATE') END;
  INSERT OR IGNORE INTO tourism_transfer_references(mode,reference,booking)
  SELECT json_extract(NEW.payload,'$.payment.mode'),json_extract(value,'$.reference'),NEW.id
  FROM json_each(NEW.payload,'$.payment.transfers') WHERE json_extract(value,'$.status') IN ('pending','approved');
END;

CREATE TRIGGER tourism_capacity_reserve AFTER INSERT ON bookings
WHEN json_extract(NEW.payload,'$.tourismCheckout') IS NOT NULL
BEGIN
  SELECT CASE WHEN EXISTS (
    SELECT 1 FROM json_each(NEW.payload,'$.tourismCheckout.resources') AS requested
    LEFT JOIN tourism_capacity AS capacity
      ON capacity.day=json_extract(requested.value,'$.day') AND capacity.resource=json_extract(requested.value,'$.resource')
    WHERE COALESCE(capacity.capacity,0) < json_extract(requested.value,'$.quantity') + COALESCE((
      SELECT sum(held.quantity) FROM tourism_reservations AS held
      WHERE held.day=json_extract(requested.value,'$.day') AND held.resource=json_extract(requested.value,'$.resource')
        AND (held.expires IS NULL OR held.expires > unixepoch())
    ),0)
  ) THEN RAISE(ABORT,'TOURISM_CAPACITY_UNAVAILABLE') END;
  INSERT INTO tourism_reservations(booking,day,resource,quantity,expires)
  SELECT NEW.id,json_extract(value,'$.day'),json_extract(value,'$.resource'),json_extract(value,'$.quantity'),
    json_extract(NEW.payload,'$.tourismCheckout.expires')
  FROM json_each(NEW.payload,'$.tourismCheckout.resources');
END;

CREATE TRIGGER tourism_capacity_limit BEFORE UPDATE ON tourism_capacity
WHEN NEW.capacity < COALESCE((SELECT sum(quantity) FROM tourism_reservations
  WHERE day=OLD.day AND resource=OLD.resource AND (expires IS NULL OR expires > unixepoch())),0)
BEGIN
  SELECT RAISE(ABORT,'TOURISM_CAPACITY_IN_USE');
END;

CREATE TRIGGER tourism_reservation_payment_guard BEFORE UPDATE OF payload ON bookings
WHEN json_extract(NEW.payload,'$.tourismCheckout') IS NOT NULL
  AND json_extract(NEW.payload,'$.payment.status') = 'pending'
  AND json_extract(OLD.payload,'$.payment.status') IS NOT 'pending'
BEGIN
  SELECT CASE WHEN NOT EXISTS (SELECT 1 FROM tourism_reservations WHERE booking=OLD.id AND (expires IS NULL OR expires > unixepoch()))
    THEN RAISE(ABORT,'TOURISM_HOLD_EXPIRED') END;
END;

CREATE TRIGGER tourism_reservation_sync AFTER UPDATE OF payload ON bookings
WHEN json_extract(NEW.payload,'$.tourismCheckout') IS NOT NULL
  AND (json_extract(OLD.payload,'$.payment.status') IS NOT json_extract(NEW.payload,'$.payment.status')
    OR json_extract(OLD.payload,'$.status') IS NOT json_extract(NEW.payload,'$.status')
    OR json_extract(OLD.payload,'$.deletedAt') IS NOT json_extract(NEW.payload,'$.deletedAt'))
BEGIN
  DELETE FROM tourism_reservations WHERE booking=NEW.id
    AND (json_extract(NEW.payload,'$.status')='cancelled' OR json_extract(NEW.payload,'$.deletedAt') IS NOT NULL);
  UPDATE tourism_reservations SET expires=CASE
    WHEN json_extract(NEW.payload,'$.payment.status')='pending' OR json_extract(NEW.payload,'$.payment.paidAmount') > 0 THEN NULL
    ELSE json_extract(NEW.payload,'$.tourismCheckout.expires') END
  WHERE booking=NEW.id;
END;

INSERT INTO notification_kinds(kind,category,priority,title,message) VALUES
 ('tour_balance_paid','payment','normal','Tourism booking fully paid','Your full trip payment has been verified. Your receipts are available in My Bookings.');
CREATE TRIGGER tourism_balance_paid AFTER UPDATE OF payload ON bookings
WHEN json_extract(NEW.payload,'$.tourismCheckout') IS NOT NULL
  AND json_extract(OLD.payload,'$.payment.remainingAmount') > 0
  AND json_extract(NEW.payload,'$.payment.remainingAmount') = 0
BEGIN
  INSERT OR IGNORE INTO notifications(user_id,event_key,kind,category,priority,title,message,action_url)
  SELECT users.id,'tour-fully-paid:'||NEW.id,k.kind,k.category,k.priority,k.title,
    CASE WHEN json_extract(NEW.payload,'$.payment.mode')='demo' THEN 'Demo payment. No money was collected.' ELSE k.message END,
    '/dashboard/bookings/'||json_extract(NEW.payload,'$.bookingId')||'?section=payment'
  FROM notification_kinds k JOIN users ON users.id=json_extract(NEW.payload,'$.userId')
  WHERE k.kind='tour_balance_paid' AND k.enabled=1;
END;
