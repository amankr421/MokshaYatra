CREATE INDEX payment_reference_booking ON payment_references(booking_id);

CREATE TRIGGER delete_purged_booking_references AFTER DELETE ON bookings
BEGIN
  DELETE FROM payment_references WHERE booking_id = OLD.id;
END;
