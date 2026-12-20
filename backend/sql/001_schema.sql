CREATE TABLE IF NOT EXISTS accounts (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  username TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('admin', 'customer')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS customers (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  account_id BIGINT NOT NULL UNIQUE REFERENCES accounts(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL,
  phone TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS rfid_cards (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  customer_id BIGINT NOT NULL UNIQUE REFERENCES customers(id) ON DELETE CASCADE,
  uid TEXT NOT NULL UNIQUE,
  locked BOOLEAN NOT NULL DEFAULT false,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS parking_slots (
  number INTEGER PRIMARY KEY CHECK (number BETWEEN 1 AND 3),
  state TEXT NOT NULL DEFAULT 'unknown' CHECK (state IN ('free', 'occupied', 'unknown')),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS slot_events (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  slot_number INTEGER NOT NULL REFERENCES parking_slots(number),
  state TEXT NOT NULL CHECK (state IN ('free', 'occupied', 'unknown')),
  source TEXT NOT NULL CHECK (source IN ('manual', 'mqtt')),
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS slot_events_time ON slot_events(recorded_at DESC);

CREATE TABLE IF NOT EXISTS parking_sessions (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  customer_id BIGINT NOT NULL REFERENCES customers(id),
  card_id BIGINT NOT NULL REFERENCES rfid_cards(id),
  card_uid TEXT NOT NULL,
  checked_in_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  checked_out_at TIMESTAMPTZ,
  CHECK (checked_out_at IS NULL OR checked_out_at >= checked_in_at)
);
CREATE UNIQUE INDEX IF NOT EXISTS one_active_session_per_card
  ON parking_sessions(card_id) WHERE checked_out_at IS NULL;
CREATE INDEX IF NOT EXISTS sessions_customer_time
  ON parking_sessions(customer_id, checked_in_at DESC);
CREATE INDEX IF NOT EXISTS sessions_uid_time
  ON parking_sessions(card_uid, checked_in_at DESC);

CREATE TABLE IF NOT EXISTS card_scans (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  uid TEXT NOT NULL,
  gate TEXT NOT NULL CHECK (gate IN ('in', 'out')),
  outcome TEXT NOT NULL,
  scanned_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS scans_time ON card_scans(scanned_at DESC);

CREATE TABLE IF NOT EXISTS auth_tokens (
  token_hash TEXT PRIMARY KEY,
  account_id BIGINT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  expires_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX IF NOT EXISTS auth_tokens_expiry ON auth_tokens(expires_at);

CREATE TABLE IF NOT EXISTS parking_control (
  id INTEGER PRIMARY KEY CHECK (id = 1)
);
INSERT INTO parking_control(id) VALUES (1) ON CONFLICT DO NOTHING;
INSERT INTO parking_slots(number) VALUES (1), (2), (3) ON CONFLICT DO NOTHING;
