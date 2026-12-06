CREATE INDEX enquiry_customer_activity ON enquiries(
  json_extract(payload, '$.userId'),
  json_extract(payload, '$.lastActivityAt') DESC,
  id DESC
);
