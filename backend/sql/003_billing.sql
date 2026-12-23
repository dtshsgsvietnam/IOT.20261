CREATE TABLE IF NOT EXISTS pricing_config (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  mode TEXT NOT NULL CHECK (mode IN ('hourly','flat')),
  first_hour_fee INTEGER NOT NULL CHECK (first_hour_fee >= 0),
  next_hour_fee INTEGER NOT NULL CHECK (next_hour_fee >= 0),
  flat_fee INTEGER NOT NULL CHECK (flat_fee >= 0),
  grace_minutes INTEGER NOT NULL CHECK (grace_minutes >= 0),
  bank_id TEXT NOT NULL,
  account_no TEXT NOT NULL,
  account_name TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
INSERT INTO pricing_config(id,mode,first_hour_fee,next_hour_fee,flat_fee,grace_minutes,bank_id,account_no,account_name)
VALUES (1,'hourly',5000,5000,10000,5,'MB','0900123456','BAI DO XE SMART PARKING')
ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS payments (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  session_id BIGINT NOT NULL UNIQUE REFERENCES parking_sessions(id),
  status TEXT NOT NULL CHECK (status IN ('pending_confirm','paid')),
  amount INTEGER NOT NULL CHECK (amount >= 0),
  method TEXT NOT NULL,
  requested_at TIMESTAMPTZ,
  paid_at TIMESTAMPTZ,
  confirmed_by BIGINT REFERENCES accounts(id),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS payments_status ON payments(status);
