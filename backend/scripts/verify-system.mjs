import assert from 'node:assert/strict';
import { randomInt } from 'node:crypto';
import { promisify } from 'node:util';
import { execFile } from 'node:child_process';
import { writeFile } from 'node:fs/promises';
import mqtt from 'mqtt';
import pg from 'pg';
import WebSocket from 'ws';

const api = 'http://localhost:3000';
const uid = '3A AB 26 35';
const device = 'esp32-01';
const pool = new pg.Pool({
  connectionString: `postgresql://parking:${encodeURIComponent(process.env.POSTGRES_PASSWORD)}@localhost:${process.env.POSTGRES_PORT || 5432}/smart_parking`
});
const client = mqtt.connect('mqtt://127.0.0.1:1883', { reconnectPeriod: 0 });
const sockets = [];
const results = { timestamp: new Date().toISOString() };
const execFileAsync = promisify(execFile);

async function waitFor(predicate, label, timeout = 12000) {
  const until = Date.now() + timeout;
  while (Date.now() < until) {
    if (await predicate()) return;
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw new Error(`Timed out: ${label}`);
}

async function count(sql, params = []) {
  const { rows } = await pool.query(sql, params);
  return Number(rows[0].count);
}

async function publish(topic, payload, options = {}) {
  await new Promise((resolve, reject) => client.publish(topic, payload, options, error => error ? reject(error) : resolve()));
}

async function login(username, password) {
  const response = await fetch(`${api}/api/auth/login`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username, password })
  });
  assert.equal(response.status, 200, `${username} login`);
  return (await response.json()).token;
}

async function authorized(path, token, method = 'GET', body) {
  return fetch(`${api}${path}`, {
    method,
    headers: { authorization: `Bearer ${token}`, ...(body ? { 'content-type': 'application/json' } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {})
  });
}

async function connectWs(token) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://localhost:3000/ws?token=${token}`);
    ws.once('open', () => { sockets.push(ws); resolve(ws); });
    ws.once('error', reject);
  });
}

try {
  await new Promise((resolve, reject) => {
    client.once('connect', resolve);
    client.once('error', reject);
  });
  await publish('parking/access/passed', '', { retain: true });

  const adminToken = await login('admin', process.env.SEED_ADMIN_PASSWORD);
  const customerToken = await login('demo', process.env.SEED_CUSTOMER_PASSWORD);
  const adminWs = await connectWs(adminToken);
  const customerWs = await connectWs(customerToken);
  const adminEvents = [];
  const customerEvents = [];
  adminWs.on('message', bytes => adminEvents.push(JSON.parse(bytes.toString())));
  customerWs.on('message', bytes => customerEvents.push(JSON.parse(bytes.toString())));

  const forbidden = await fetch(`${api}/api/admin/customers`, { headers: { authorization: `Bearer ${customerToken}` } });
  assert.equal(forbidden.status, 403);
  let invalidWsOpened = false;
  await new Promise(resolve => {
    const bad = new WebSocket('ws://localhost:3000/ws?token=invalid');
    bad.once('open', () => { invalidWsOpened = true; bad.close(); resolve(); });
    bad.once('error', resolve);
    bad.once('close', resolve);
  });
  assert.equal(invalidWsOpened, false);
  results.security = { customerAdminHttpStatus: forbidden.status, invalidWsRejected: true };

  const beforeInvalid = await count('SELECT count(*) FROM gate_passages');
  await publish('parking/slot/1/state', '{broken_json');
  await publish('parking/slot/99/state', JSON.stringify({ slot: 99, state: 'free', device, uptime: 1 }));
  await new Promise(resolve => setTimeout(resolve, 500));
  const afterInvalid = await count('SELECT count(*) FROM gate_passages');
  assert.equal(afterInvalid, beforeInvalid);
  const health = await fetch(`${api}/api/health`);
  assert.equal(health.status, 200);
  results.malformed = { healthStatus: health.status, gatePassagesBefore: beforeInvalid, gatePassagesAfter: afterInvalid };

  const beforeScans = await count('SELECT count(*) FROM card_scans');
  for (let i = 0; i < 100; i++) {
    await publish('parking/access/event', JSON.stringify({ uid, gate: 'in', result: 'granted', reason: 'ok', device, uptime: 100000 + i }));
  }
  await waitFor(async () => await count('SELECT count(*) FROM card_scans') >= beforeScans + 100, '100 card scans');
  const afterScans = await count('SELECT count(*) FROM card_scans');
  assert.equal(afterScans - beforeScans, 100);
  await waitFor(() => adminEvents.some(event => event.type === 'access:event'), 'admin access event');
  assert.equal(customerEvents.some(event => event.type === 'access:event'), false);
  results.burst = { cardScansBefore: beforeScans, cardScansAfter: afterScans, inserted: afterScans - beforeScans };
  results.security.adminAccessEventReceived = true;
  results.security.customerAccessEventReceived = false;

  const uptime = randomInt(1_000_000, 2_000_000_000);
  for (let i = 0; i < 10; i++) {
    await publish('parking/access/passed', JSON.stringify({ uid, gate: 'in', device, uptime }));
  }
  await waitFor(async () => await count('SELECT count(*) FROM gate_passages WHERE device_id=$1 AND uid=$2 AND gate=$3 AND uptime=$4', [device, uid, 'in', uptime]) === 1, 'duplicate gate passage');
  await new Promise(resolve => setTimeout(resolve, 500));
  const passages = await count('SELECT count(*) FROM gate_passages WHERE device_id=$1 AND uid=$2 AND gate=$3 AND uptime=$4', [device, uid, 'in', uptime]);
  assert.equal(passages, 1);
  const sessions = await count('SELECT count(*) FROM parking_sessions WHERE card_uid=$1 AND checked_out_at IS NULL', [uid]);
  assert.equal(sessions, 1);
  results.burst.duplicatePassages = passages;
  results.burst.openSessions = sessions;

  await publish(`parking/device/${device}/status`, 'online');
  await publish('parking/slot/1/state', JSON.stringify({ slot: 1, state: 'occupied', device, uptime: uptime + 1 }));
  await waitFor(async () => {
    const { rows } = await pool.query('SELECT state FROM parking_slots WHERE number=1');
    return rows[0]?.state === 'occupied';
  }, 'slot state');
  await waitFor(() => adminEvents.some(event => event.type === 'slot:state') && customerEvents.some(event => event.type === 'slot:state'), 'slot websocket broadcast');
  results.realtime = { slot1: 'occupied', adminSlotEvent: true, customerSlotEvent: true };

  const pricingResponse = await authorized('/api/admin/pricing', adminToken);
  assert.equal(pricingResponse.status, 200);
  const pricing = await pricingResponse.json();
  const updateResponse = await authorized('/api/admin/pricing', adminToken, 'PUT', { ...pricing, mode: 'flat', flatFee: 10000, graceMinutes: 0 });
  assert.equal(updateResponse.status, 200);
  await publish('parking/access/passed', JSON.stringify({ uid, gate: 'out', device, uptime: randomInt(1_000_000, 2_000_000_000) }));
  await waitFor(async () => await count('SELECT count(*) FROM parking_sessions WHERE card_uid=$1 AND checked_out_at IS NULL', [uid]) === 0, 'session checkout');
  const billingResponse = await authorized('/api/customer/billing', customerToken);
  assert.equal(billingResponse.status, 200);
  const billing = await billingResponse.json();
  const invoice = billing.invoices.find(item => item.uid === uid && item.sessionStatus === 'completed' && item.paymentStatus === 'unpaid');
  assert.ok(invoice && invoice.amount === 10000);
  const notifyResponse = await authorized(`/api/customer/billing/${invoice.sessionId}/notify`, customerToken, 'POST', { amount: invoice.amount });
  assert.equal(notifyResponse.status, 200);
  assert.equal((await notifyResponse.json()).status, 'pending_confirm');
  await waitFor(() => adminEvents.some(event => event.type === 'billing:pending' && event.payload.sessionId === invoice.sessionId), 'admin billing pending websocket');
  const confirmResponse = await authorized(`/api/admin/invoices/${invoice.sessionId}/confirm`, adminToken, 'POST', { method: 'Chuyển khoản QR', amount: invoice.amount });
  assert.equal(confirmResponse.status, 200);
  assert.equal((await confirmResponse.json()).status, 'paid');
  await waitFor(() => customerEvents.some(event => event.type === 'billing:paid' && event.payload.sessionId === invoice.sessionId), 'customer billing paid websocket');
  results.billing = { sessionId: invoice.sessionId, amount: invoice.amount, notified: 'pending_confirm', confirmed: 'paid', adminWsPending: true, customerWsPaid: true };

  const { rows: accounts } = await pool.query('SELECT username, password_hash FROM accounts');
  const { rows: tokens } = await pool.query('SELECT token_hash FROM auth_tokens');
  assert.ok(accounts.length >= 2 && accounts.every(row => row.password_hash.startsWith('scrypt:') && !row.password_hash.includes(process.env.SEED_ADMIN_PASSWORD) && !row.password_hash.includes(process.env.SEED_CUSTOMER_PASSWORD)));
  assert.ok(tokens.length >= 2 && tokens.every(row => /^[0-9a-f]{64}$/.test(row.token_hash)));
  results.security = { ...results.security, hashedAccounts: accounts.length, hashedTokens: tokens.length };

  const retainedUptime = randomInt(1_000_000, 2_000_000_000);
  const retainedParams = [device, uid, 'in', retainedUptime];
  await publish('parking/access/passed', JSON.stringify({ uid, gate: 'in', device, uptime: retainedUptime }), { retain: true });
  await waitFor(async () => await count('SELECT count(*) FROM gate_passages WHERE device_id=$1 AND uid=$2 AND gate=$3 AND uptime=$4', retainedParams) === 1, 'live retained event');
  for (const ws of sockets) ws.close();
  await execFileAsync('docker', ['compose', 'restart', 'backend'], { cwd: new URL('../..', import.meta.url) });
  await waitFor(async () => {
    try { return (await fetch(`${api}/api/health`)).status === 200; } catch { return false; }
  }, 'backend restart');
  await new Promise(resolve => setTimeout(resolve, 1000));
  const replayPassages = await count('SELECT count(*) FROM gate_passages WHERE device_id=$1 AND uid=$2 AND gate=$3 AND uptime=$4', retainedParams);
  assert.equal(replayPassages, 1);
  results.retainedReplay = { livePassages: 1, afterBackendRestart: replayPassages };
  await publish('parking/access/passed', '', { retain: true });

  await writeFile(new URL('../../docs/testing/evidence/system-checks.json', import.meta.url), `${JSON.stringify(results, null, 2)}\n`);
  console.log(JSON.stringify(results, null, 2));
} finally {
  for (const ws of sockets) ws.close();
  client.end(true);
  await pool.end();
}
