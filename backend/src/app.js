import express from 'express';
import { pool, transaction } from './db.js';
import { config } from './config.js';
import { hashPassword, newToken, tokenHash, verifyPassword } from './security.js';
import { HttpError, requiredString, optionalString, positiveId, dateParam, asyncRoute } from './http.js';
import { billingRouter } from './billing-routes.js';
import { emitRealtime } from './realtime.js';
import { commandBarrier } from './barrier-control.js';
import { publishCards } from './card-sync.js';

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '32kb' }));
app.use((req, res, next) => {
  res.set('Access-Control-Allow-Origin', config.corsOrigin);
  res.set('Vary', 'Origin');
  res.set('Access-Control-Allow-Headers', 'Authorization, Content-Type');
  res.set('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, OPTIONS');
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});

async function authenticate(req, _res, next) {
  try {
    const match = /^Bearer ([A-Za-z0-9_-]+)$/.exec(req.get('authorization') || '');
    if (!match) throw new HttpError(401, 'Authentication required');
    const { rows } = await pool.query(
      `SELECT a.id, a.role, a.username, c.id AS customer_id
       FROM auth_tokens t JOIN accounts a ON a.id = t.account_id
       LEFT JOIN customers c ON c.account_id = a.id
       WHERE t.token_hash = $1 AND t.expires_at > now()`, [tokenHash(match[1])]);
    if (!rows.length) throw new HttpError(401, 'Invalid or expired token');
    req.user = rows[0];
    req.tokenHash = tokenHash(match[1]);
    next();
  } catch (error) { next(error); }
}

function role(expected) {
  return (req, _res, next) => req.user.role === expected ? next() : next(new HttpError(403, 'Forbidden'));
}

async function requireDemoMode(db) {
  const { rows } = await db.query(`SELECT 1 FROM mqtt_devices
    WHERE id = $1 AND status = 'online' AND last_seen_at >= now() - interval '45 seconds'`, [config.mqttDeviceId]);
  if (rows.length) throw new HttpError(409, 'Manual changes are disabled while the MQTT device is online');
}

function normalizeUid(value) {
  const uid = requiredString(value, 'uid', 64).replace(/\s+/g, ' ').toUpperCase();
  if (!/^[A-Z0-9: -]+$/.test(uid)) throw new HttpError(400, 'Invalid uid');
  return uid;
}

async function parkingStatus() {
  const [slots, active, device, summary] = await Promise.all([
    pool.query(`SELECT p.number, p.state, p.device_id, p.updated_at,
      d.status AS device_status, d.last_seen_at AS device_last_seen_at
      FROM parking_slots p LEFT JOIN mqtt_devices d ON d.id = p.device_id ORDER BY p.number`),
    pool.query('SELECT count(*)::int AS count FROM parking_sessions WHERE checked_out_at IS NULL'),
    pool.query('SELECT id, status, last_seen_at, status_updated_at FROM mqtt_devices WHERE id = $1', [config.mqttDeviceId]),
    pool.query('SELECT capacity, inside, free, is_full, updated_at FROM mqtt_lot_summaries WHERE device_id = $1', [config.mqttDeviceId])
  ]);
  const deviceRow = device.rows[0] || null;
  const isOnline = deviceRow?.status === 'online' && new Date(deviceRow.last_seen_at).getTime() >= Date.now() - 45_000;
  const states = slots.rows.map(slot => ({
    number: slot.number,
    state: slot.device_id && !(slot.device_status === 'online' && new Date(slot.device_last_seen_at).getTime() >= Date.now() - 45_000)
      ? 'unknown' : slot.state,
    updated_at: slot.updated_at
  }));
  const live = summary.rows[0] || null;
  const freeSlots = states.filter(slot => slot.state === 'free').length;
  return {
    total: live?.capacity ?? states.length,
    free: live ? (isOnline ? live.free : null) : freeSlots,
    occupied: states.filter(slot => slot.state === 'occupied').length,
    unknown: states.filter(slot => slot.state === 'unknown').length,
    activeVehicles: live ? (isOnline ? live.inside : null) : active.rows[0].count,
    trackedSessions: active.rows[0].count,
    countSource: live ? 'mqtt-summary' : 'slot-demo',
    deviceStatus: deviceRow ? (isOnline ? 'online' : 'offline') : 'not-seen',
    lastDeviceSeenAt: deviceRow?.last_seen_at ?? null,
    summaryUpdatedAt: live?.updated_at ?? null,
    slots: states
  };
}

app.get('/api/health', asyncRoute(async (_req, res) => {
  await pool.query('SELECT 1');
  res.json({ status: 'ok' });
}));

app.get('/api/parking', asyncRoute(async (_req, res) => res.json(await parkingStatus())));

app.post('/api/auth/login', asyncRoute(async (req, res) => {
  const username = requiredString(req.body?.username, 'username', 80);
  const password = requiredString(req.body?.password, 'password', 200);
  const { rows } = await pool.query('SELECT id, username, role, password_hash FROM accounts WHERE username = $1', [username]);
  if (!rows.length || !await verifyPassword(password, rows[0].password_hash)) throw new HttpError(401, 'Invalid credentials');
  const token = newToken();
  const expiresAt = new Date(Date.now() + config.tokenHours * 3600_000);
  await pool.query('INSERT INTO auth_tokens(token_hash, account_id, expires_at) VALUES ($1, $2, $3)', [tokenHash(token), rows[0].id, expiresAt]);
  res.json({ token, tokenType: 'Bearer', role: rows[0].role, username: rows[0].username, expiresAt });
}));

app.post('/api/auth/logout', authenticate, asyncRoute(async (req, res) => {
  await pool.query('DELETE FROM auth_tokens WHERE token_hash = $1', [req.tokenHash]);
  res.sendStatus(204);
}));

app.get('/api/auth/me', authenticate, (req, res) => res.json(req.user));

app.get('/api/admin/parking', authenticate, role('admin'), asyncRoute(async (_req, res) => {
  const [parking, scans] = await Promise.all([
    parkingStatus(),
    pool.query('SELECT id, uid, gate, outcome, reason, device_id, scanned_at FROM card_scans ORDER BY scanned_at DESC, id DESC LIMIT 10')
  ]);
  res.json({ ...parking, recentScans: scans.rows });
}));

// Only for local demo data while no MQTT device is online.
app.patch('/api/admin/slots/:number', authenticate, role('admin'), asyncRoute(async (req, res) => {
  const number = Number(req.params.number);
  const state = req.body?.state;
  if (![1, 2, 3].includes(number) || !['free', 'occupied', 'unknown'].includes(state)) throw new HttpError(400, 'Invalid slot or state');
  const slot = await transaction(async db => {
    await requireDemoMode(db);
    const { rows } = await db.query('UPDATE parking_slots SET state = $2, device_id = NULL, updated_at = now() WHERE number = $1 RETURNING number, state, updated_at', [number, state]);
    await db.query('INSERT INTO slot_events(slot_number, state, source) VALUES ($1, $2, $3)', [number, state, 'manual']);
    return rows[0];
  });
  res.json(slot);
}));

app.post('/api/admin/barriers', authenticate, role('admin'), asyncRoute(async (req,res) => {
  res.json(await commandBarrier(req.body?.gate,req.body?.action,req.user.id));
}));
app.get('/api/admin/barriers', authenticate, role('admin'), asyncRoute(async (_req,res) => {
  const {rows}=await pool.query(`SELECT b.gate, CASE WHEN d.status='online' AND d.last_seen_at >= now()-interval '45 seconds' THEN b.state ELSE 'unknown' END AS state, b.updated_at FROM barrier_states b JOIN mqtt_devices d ON d.id=b.device_id WHERE b.device_id=$1`,[config.mqttDeviceId]);
  res.json({items:rows});
}));

app.get('/api/admin/devices', authenticate, role('admin'), asyncRoute(async (_req, res) => {
  const { rows } = await pool.query(`SELECT d.id, CASE WHEN d.status = 'online' AND d.last_seen_at >= now() - interval '45 seconds' THEN 'online' ELSE 'offline' END AS status,
    d.last_seen_at, d.status_updated_at,
    s.capacity, s.inside, s.free, s.is_full, s.updated_at AS summary_updated_at
    FROM mqtt_devices d LEFT JOIN mqtt_lot_summaries s ON s.device_id = d.id ORDER BY d.id`);
  res.json({ items: rows });
}));

app.get('/api/admin/passages', authenticate, role('admin'), asyncRoute(async (_req, res) => {
  const { rows } = await pool.query(`SELECT id, device_id, uid, gate, uptime, session_id, outcome, received_at
    FROM gate_passages ORDER BY received_at DESC, id DESC LIMIT 100`);
  res.json({ items: rows });
}));

app.get('/api/admin/sessions', authenticate, role('admin'), asyncRoute(async (req, res) => {
  const from = dateParam(req.query.from, 'from');
  const to = dateParam(req.query.to, 'to');
  if (from && to && from > to) throw new HttpError(400, 'from must be before to');
  const uid = req.query.uid ? normalizeUid(req.query.uid) : null;
  const limit = req.query.limit === undefined ? 100 : Number(req.query.limit);
  const offset = req.query.offset === undefined ? 0 : Number(req.query.offset);
  if (!Number.isInteger(limit) || limit < 1 || limit > 500 || !Number.isInteger(offset) || offset < 0) throw new HttpError(400, 'Invalid pagination');
  const args = [uid, from, to, limit, offset];
  const { rows } = await pool.query(
    `SELECT s.id, s.card_uid AS uid, s.checked_in_at, s.checked_out_at,
            CASE WHEN s.checked_out_at IS NULL THEN 'active' ELSE 'completed' END AS status,
            c.id AS customer_id, c.full_name
     FROM parking_sessions s JOIN customers c ON c.id = s.customer_id
     WHERE ($1::text IS NULL OR s.card_uid = $1)
       AND ($2::date IS NULL OR s.checked_in_at >= $2::date)
       AND ($3::date IS NULL OR s.checked_in_at < $3::date + interval '1 day')
     ORDER BY s.checked_in_at DESC, s.id DESC LIMIT $4 OFFSET $5`, args);
  res.json({ items: rows, limit, offset });
}));

app.get('/api/admin/customers', authenticate, role('admin'), asyncRoute(async (_req, res) => {
  const { rows } = await pool.query(
    `SELECT c.id, c.full_name, c.phone, a.username, r.uid, r.locked, c.created_at
     FROM customers c JOIN accounts a ON a.id = c.account_id
     JOIN rfid_cards r ON r.customer_id = c.id ORDER BY c.id`);
  res.json({ items: rows });
}));

app.post('/api/admin/customers', authenticate, role('admin'), asyncRoute(async (req, res) => {
  const fullName = requiredString(req.body?.fullName, 'fullName');
  const phone = optionalString(req.body?.phone, 'phone', 30);
  const username = requiredString(req.body?.username, 'username', 80);
  const uid = normalizeUid(req.body?.uid);
  const password = req.body?.password ?? process.env.DEFAULT_CUSTOMER_PASSWORD;
  if (!password) throw new HttpError(400, 'Provide password or configure DEFAULT_CUSTOMER_PASSWORD');
  if (typeof password !== 'string' || password.length < 8) throw new HttpError(400, 'Password must have at least 8 characters');
  const passwordHash = await hashPassword(password);
  const customer = await transaction(async db => {
    const account = await db.query('INSERT INTO accounts(username, password_hash, role) VALUES ($1, $2, $3) RETURNING id', [username, passwordHash, 'customer']);
    const inserted = await db.query('INSERT INTO customers(account_id, full_name, phone) VALUES ($1, $2, $3) RETURNING id, full_name, phone', [account.rows[0].id, fullName, phone]);
    await db.query('INSERT INTO rfid_cards(customer_id, uid) VALUES ($1, $2)', [inserted.rows[0].id, uid]);
    return { ...inserted.rows[0], username, uid, locked: false };
  });
  publishCards();
  res.status(201).json(customer);
}));

app.patch('/api/admin/customers/:id', authenticate, role('admin'), asyncRoute(async (req, res) => {
  const id = positiveId(req.params.id);
  if (req.body?.fullName === undefined && req.body?.phone === undefined) throw new HttpError(400, 'No fields to update');
  const fullName = req.body.fullName === undefined ? null : requiredString(req.body.fullName, 'fullName');
  const phone = req.body.phone === undefined ? null : optionalString(req.body.phone, 'phone', 30);
  const { rows } = await pool.query(
    `UPDATE customers SET full_name = COALESCE($2, full_name),
      phone = CASE WHEN $3::boolean THEN $4 ELSE phone END
     WHERE id = $1 RETURNING id, full_name, phone`, [id, fullName, req.body.phone !== undefined, phone]);
  if (!rows.length) throw new HttpError(404, 'Customer not found');
  res.json(rows[0]);
}));

app.patch('/api/admin/customers/:id/card', authenticate, role('admin'), asyncRoute(async (req, res) => {
  const id = positiveId(req.params.id);
  if (req.body?.uid === undefined && req.body?.locked === undefined) throw new HttpError(400, 'No fields to update');
  const uid = req.body.uid === undefined ? null : normalizeUid(req.body.uid);
  const locked = req.body.locked;
  if (locked !== undefined && typeof locked !== 'boolean') throw new HttpError(400, 'Invalid locked');
  const { rows } = await pool.query(
    `UPDATE rfid_cards SET uid = COALESCE($2, uid), locked = COALESCE($3, locked), updated_at = now()
     WHERE customer_id = $1 RETURNING id, customer_id, uid, locked, updated_at`, [id, uid, locked ?? null]);
  if (!rows.length) throw new HttpError(404, 'Card not found');
  publishCards();
  res.json(rows[0]);
}));

app.get('/api/customer/parking', authenticate, role('customer'), asyncRoute(async (req, res) => {
  const [parking, session] = await Promise.all([
    parkingStatus(),
    pool.query('SELECT id, checked_in_at FROM parking_sessions WHERE customer_id = $1 AND checked_out_at IS NULL ORDER BY checked_in_at DESC LIMIT 1', [req.user.customer_id])
  ]);
  res.json({ ...parking, myVehicle: session.rows.length ? 'inside' : 'outside', activeSession: session.rows[0] || null });
}));

app.get('/api/customer/sessions', authenticate, role('customer'), asyncRoute(async (req, res) => {
  const { rows } = await pool.query(
    `SELECT id, card_uid AS uid, checked_in_at, checked_out_at,
            CASE WHEN checked_out_at IS NULL THEN 'active' ELSE 'completed' END AS status
     FROM parking_sessions WHERE customer_id = $1 ORDER BY checked_in_at DESC, id DESC`, [req.user.customer_id]);
  res.json({ items: rows });
}));

app.get('/api/customer/card', authenticate, role('customer'), asyncRoute(async (req, res) => {
  const { rows } = await pool.query(
    `SELECT c.full_name, c.phone, a.username, r.uid, r.locked
     FROM customers c JOIN accounts a ON a.id = c.account_id JOIN rfid_cards r ON r.customer_id = c.id
     WHERE c.id = $1`, [req.user.customer_id]);
  res.json(rows[0]);
}));

app.post('/api/customer/change-password', authenticate, role('customer'), asyncRoute(async (req, res) => {
  const currentPassword = requiredString(req.body?.currentPassword, 'currentPassword', 200);
  const newPassword = requiredString(req.body?.newPassword, 'newPassword', 200);
  if (newPassword.length < 8) throw new HttpError(400, 'New password must have at least 8 characters');
  const { rows } = await pool.query('SELECT password_hash FROM accounts WHERE id = $1', [req.user.id]);
  if (!await verifyPassword(currentPassword, rows[0].password_hash)) throw new HttpError(401, 'Invalid current password');
  const passwordHash = await hashPassword(newPassword);
  await transaction(async db => {
    await db.query('UPDATE accounts SET password_hash = $1 WHERE id = $2', [passwordHash, req.user.id]);
    await db.query('DELETE FROM auth_tokens WHERE account_id = $1', [req.user.id]);
  });
  res.sendStatus(204);
}));

// Manual demo flow; the firmware owns gate decisions while online.
app.post('/api/admin/sessions/check-in', authenticate, role('admin'), asyncRoute(async (req, res) => {
  const uid = normalizeUid(req.body?.uid);
  const result = await transaction(async db => {
    await db.query('SELECT id FROM parking_control WHERE id = 1 FOR UPDATE');
    await requireDemoMode(db);
    const card = await db.query('SELECT r.id, r.locked, c.id AS customer_id FROM rfid_cards r JOIN customers c ON c.id = r.customer_id WHERE r.uid = $1', [uid]);
    if (!card.rows.length || card.rows[0].locked) throw new HttpError(409, 'Unknown or locked card');
    const active = await db.query('SELECT id FROM parking_sessions WHERE card_id = $1 AND checked_out_at IS NULL', [card.rows[0].id]);
    if (active.rows.length) throw new HttpError(409, 'Card already has an active session');
    const capacity = await db.query(`SELECT (SELECT count(*)::int FROM parking_slots) AS total,
      (SELECT count(*)::int FROM parking_slots WHERE state = 'occupied') AS occupied,
      (SELECT count(*)::int FROM parking_slots WHERE state = 'unknown') AS unknown,
      (SELECT count(*)::int FROM parking_sessions WHERE checked_out_at IS NULL) AS active`);
    const { total, occupied, unknown, active: activeCount } = capacity.rows[0];
    if (unknown > 0 || Math.max(occupied, activeCount) >= total) throw new HttpError(409, 'Parking full or slot state unknown');
    const session = await db.query('INSERT INTO parking_sessions(customer_id, card_id, card_uid) VALUES ($1, $2, $3) RETURNING *', [card.rows[0].customer_id, card.rows[0].id, uid]);
    await db.query('INSERT INTO card_scans(uid, gate, outcome) VALUES ($1, $2, $3)', [uid, 'in', 'accepted']);
    return session.rows[0];
  });
  res.status(201).json(result);
}));

app.post('/api/admin/sessions/:id/check-out', authenticate, role('admin'), asyncRoute(async (req, res) => {
  const id = positiveId(req.params.id);
  const result = await transaction(async db => {
    await db.query('SELECT id FROM parking_control WHERE id = 1 FOR UPDATE');
    await requireDemoMode(db);
    const { rows } = await db.query('UPDATE parking_sessions SET checked_out_at = now() WHERE id = $1 AND checked_out_at IS NULL RETURNING *', [id]);
    if (!rows.length) throw new HttpError(404, 'Active session not found');
    await db.query('INSERT INTO card_scans(uid, gate, outcome) VALUES ($1, $2, $3)', [rows[0].card_uid, 'out', 'accepted']);
    return rows[0];
  });
  res.json(result);
}));

app.use('/api', (req,res,next) => {
  if (req.path.startsWith('/admin/')) return authenticate(req,res,error => error ? next(error) : role('admin')(req,res,next));
  if (req.path.startsWith('/customer/')) return authenticate(req,res,error => error ? next(error) : role('customer')(req,res,next));
  next(new HttpError(404,'Not found'));
}, billingRouter);

app.use((_req, _res, next) => next(new HttpError(404, 'Not found')));
app.use((error, _req, res, _next) => {
  if (error.code === '23505') return res.status(409).json({ error: 'Username or card UID already exists' });
  if (error instanceof SyntaxError && error.status === 400) return res.status(400).json({ error: 'Invalid JSON' });
  if (error instanceof HttpError) return res.status(error.status).json({ error: error.message });
  console.error(error);
  res.status(500).json({ error: 'Internal server error' });
});

export default app;
