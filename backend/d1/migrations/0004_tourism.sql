CREATE TABLE tourism_destinations (id TEXT PRIMARY KEY, payload TEXT NOT NULL CHECK(json_valid(payload)), version INTEGER NOT NULL DEFAULT 0) STRICT;
CREATE TABLE tourism_packages (id TEXT PRIMARY KEY, payload TEXT NOT NULL CHECK(json_valid(payload)), version INTEGER NOT NULL DEFAULT 0) STRICT;
CREATE TABLE tourism_enquiries (id TEXT PRIMARY KEY, payload TEXT NOT NULL CHECK(json_valid(payload)), version INTEGER NOT NULL DEFAULT 0) STRICT;
CREATE INDEX tourism_owner ON tourism_enquiries(json_extract(payload, '$.userId'), json_extract(payload, '$.createdAt') DESC, id DESC);
CREATE INDEX tourism_status ON tourism_enquiries(json_extract(payload, '$.status'), json_extract(payload, '$.createdAt') DESC, id DESC);
CREATE INDEX tourism_activity ON tourism_enquiries(json_extract(payload, '$.createdAt') DESC, id DESC);
