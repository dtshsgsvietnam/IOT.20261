CREATE TABLE IF NOT EXISTS barrier_states (
  device_id TEXT NOT NULL REFERENCES mqtt_devices(id),
  gate TEXT NOT NULL CHECK (gate IN ('in','out')),
  state TEXT NOT NULL CHECK (state IN ('closed','opening','open','closing','wait_close')),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY(device_id,gate)
);
CREATE TABLE IF NOT EXISTS barrier_commands (
  id TEXT PRIMARY KEY,
  device_id TEXT NOT NULL,
  gate TEXT NOT NULL CHECK (gate IN ('in','out')),
  action TEXT NOT NULL CHECK (action IN ('open','close')),
  status TEXT NOT NULL CHECK (status IN ('sent','accepted','rejected','timeout')),
  reason TEXT,
  requested_by BIGINT NOT NULL REFERENCES accounts(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  acknowledged_at TIMESTAMPTZ
);
