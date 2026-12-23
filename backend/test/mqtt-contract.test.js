import test from 'node:test';
import assert from 'node:assert/strict';
import { parseMqttMessage } from '../src/mqtt-contract.js';

const read = (topic, payload, prefix = 'parking') =>
  parseMqttMessage(topic, Buffer.from(payload), prefix);
const common = { device: 'esp32-01', uptime: 120 };

test('parses every firmware topic and preserves UID with spaces', () => {
  assert.deepEqual(read('parking/device/esp32-01/status', 'online'), {
    kind: 'device-status', device: 'esp32-01', status: 'online'
  });
  assert.deepEqual(read('parking/slot/1/state', JSON.stringify({ slot: 1, state: 'occupied', ...common })), {
    kind: 'slot', device: 'esp32-01', uptime: 120, number: 1, state: 'occupied'
  });
  assert.equal(read('parking/lot/summary', JSON.stringify({ capacity: 3, inside: 1, free: 2, full: false, ...common })).kind, 'summary');
  assert.equal(read('parking/access/event', JSON.stringify({ uid: '3A AB 26 35', gate: 'out', result: 'granted', reason: 'state_mismatch', ...common })).reason, 'state_mismatch');
  assert.equal(read('parking/access/passed', JSON.stringify({ uid: '', gate: 'in', ...common })).uid, '');
  assert.equal(read('nhomX/parking/slot/2/state', JSON.stringify({ slot: 2, state: 'free', ...common }), 'nhomX/parking').number, 2);
});

test('rejects malformed or inconsistent messages without confusing topic types', () => {
  assert.throws(() => read('parking/slot/1/state', '{bad'), /JSON/);
  assert.throws(() => read('parking/slot/2/state', JSON.stringify({ slot: 1, state: 'free', ...common })), /slot/);
  assert.throws(() => read('parking/lot/summary', JSON.stringify({ capacity: 3, inside: 1, free: 3, full: false, ...common })), /summary/);
  assert.throws(() => read('parking/access/event', JSON.stringify({ uid: '3A AB 26 35', gate: 'in', result: 'granted', reason: 'full', ...common })), /event/);
  assert.throws(() => read('parking/access/passed', JSON.stringify({ uid: 'DEMO-001', gate: 'in', ...common })), /passed/);
  assert.equal(read('parking/gate/in/event', '{}'), null);
});


test('barrier states are retained per gate and ACK is validated', () => {
  const base = { device:'esp32-01', uptime:20 };
  const state = read('parking/device/esp32-01/barrier/in/state', JSON.stringify({ ...base, gate:'in', state:'open' }));
  assert.equal(state.kind, 'barrier-state');
  assert.throws(() => read('parking/device/esp32-01/barrier/out/state', JSON.stringify({ ...base, gate:'in', state:'open' })), /barrier state/);
  const ack = read('parking/device/esp32-01/barrier/ack', JSON.stringify({ ...base, id:'550e8400-e29b-41d4-a716-446655440000', gate:'in', action:'open', status:'accepted', reason:'queued' }));
  assert.equal(ack.kind, 'barrier-ack');
});
