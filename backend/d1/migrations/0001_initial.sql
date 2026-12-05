CREATE TABLE users (id TEXT PRIMARY KEY, payload TEXT NOT NULL CHECK(json_valid(payload)), version INTEGER NOT NULL DEFAULT 0) STRICT;
CREATE UNIQUE INDEX customer_email ON users(json_extract(payload, '$.email'));

CREATE TABLE admins (id TEXT PRIMARY KEY, payload TEXT NOT NULL CHECK(json_valid(payload)), version INTEGER NOT NULL DEFAULT 0) STRICT;
CREATE UNIQUE INDEX admin_email ON admins(json_extract(payload, '$.email'));
CREATE UNIQUE INDEX admin_session ON admins(json_extract(payload, '$.sessionHash'));

CREATE TABLE bookings (id TEXT PRIMARY KEY, payload TEXT NOT NULL CHECK(json_valid(payload)), version INTEGER NOT NULL DEFAULT 0) STRICT;
CREATE UNIQUE INDEX booking_reference ON bookings(json_extract(payload, '$.bookingId'));
CREATE UNIQUE INDEX booking_request ON bookings(json_extract(payload, '$.requestKey'));
CREATE INDEX booking_customer ON bookings(json_extract(payload, '$.userId'), json_extract(payload, '$.createdAt') DESC, id DESC);
CREATE INDEX booking_created ON bookings(json_extract(payload, '$.createdAt') DESC, id DESC);
CREATE INDEX booking_trash ON bookings(json_extract(payload, '$.purgeAt')) WHERE json_extract(payload, '$.purgeAt') IS NOT NULL;

CREATE TABLE payment_references (reference TEXT PRIMARY KEY, booking_id TEXT NOT NULL) STRICT;
CREATE TRIGGER reserve_verified_reference AFTER UPDATE OF payload ON bookings
WHEN json_extract(OLD.payload, '$.payment.verifiedReferences') IS NOT json_extract(NEW.payload, '$.payment.verifiedReferences')
BEGIN
  INSERT INTO payment_references(reference, booking_id)
  SELECT value, NEW.id FROM json_each(NEW.payload, '$.payment.verifiedReferences') AS refs
  WHERE NOT EXISTS (SELECT 1 FROM payment_references WHERE reference = refs.value AND booking_id = NEW.id);
END;

CREATE TABLE retired_references (id TEXT PRIMARY KEY, payload TEXT NOT NULL CHECK(json_valid(payload)), version INTEGER NOT NULL DEFAULT 0) STRICT;
CREATE TABLE payment_settings (id TEXT PRIMARY KEY, payload TEXT NOT NULL CHECK(json_valid(payload)), version INTEGER NOT NULL DEFAULT 0) STRICT;
CREATE TABLE site_content (id TEXT PRIMARY KEY, payload TEXT NOT NULL CHECK(json_valid(payload)), version INTEGER NOT NULL DEFAULT 0) STRICT;
CREATE TABLE enquiries (id TEXT PRIMARY KEY, payload TEXT NOT NULL CHECK(json_valid(payload)), version INTEGER NOT NULL DEFAULT 0) STRICT;
CREATE INDEX enquiry_created ON enquiries(json_extract(payload, '$.createdAt') DESC, id DESC);

CREATE TABLE reviews (id TEXT PRIMARY KEY, payload TEXT NOT NULL CHECK(json_valid(payload)), version INTEGER NOT NULL DEFAULT 0) STRICT;
CREATE UNIQUE INDEX review_booking ON reviews(json_extract(payload, '$.bookingId'));
CREATE INDEX review_status ON reviews(json_extract(payload, '$.status'), json_extract(payload, '$.createdAt') DESC, id DESC);

CREATE TABLE request_limits (id TEXT PRIMARY KEY, hits INTEGER NOT NULL, expires INTEGER NOT NULL) STRICT;
CREATE INDEX request_limit_expiry ON request_limits(expires);
