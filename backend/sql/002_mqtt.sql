ALTER TABLE parking_slots ADD COLUMN IF NOT EXISTS device_id TEXT;
ALTER TABLE card_scans ADD COLUMN IF NOT EXISTS reason TEXT;
ALTER TABLE card_scans ADD COLUMN IF NOT EXISTS device_id TEXT;
ALTER TABLE card_scans DROP CONSTRAINT IF EXISTS card_scans_gate_check;
ALTER TABLE card_scans ADD CONSTRAINT card_scans_gate_check CHECK (gate IN ('in', 'out', 'unknown'));

CREATE TABLE IF NOT EXISTS mqtt_devices (
  id TEXT PRIMARY KEY,
  status TEXT NOT NULL CHECK (status IN ('online', 'offline')),
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  status_updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS mqtt_lot_summaries (
  device_id TEXT PRIMARY KEY REFERENCES mqtt_devices(id),
  capacity INTEGER NOT NULL CHECK (capacity > 0),
  inside INTEGER NOT NULL CHECK (inside >= 0),
  free INTEGER NOT NULL CHECK (free >= 0),
  is_full BOOLEAN NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS gate_passages (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  device_id TEXT NOT NULL REFERENCES mqtt_devices(id),
  uid TEXT NOT NULL,
  gate TEXT NOT NULL CHECK (gate IN ('in', 'out')),
  uptime BIGINT NOT NULL CHECK (uptime >= 0),
  session_id BIGINT REFERENCES parking_sessions(id),
  outcome TEXT NOT NULL,
  received_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS gate_passages_recent ON gate_passages(device_id, received_at DESC);

-- Close the previous demo seed's synthetic active visit before the real ESP32 starts reporting passages.
UPDATE parking_sessions SET checked_out_at = now()
WHERE card_uid = 'DEMO-001' AND checked_out_at IS NULL
  AND customer_id IN (SELECT c.id FROM customers c JOIN accounts a ON a.id = c.account_id WHERE a.username = 'demo');
