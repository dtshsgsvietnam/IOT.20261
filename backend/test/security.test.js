import test from 'node:test';
import assert from 'node:assert/strict';
import { hashPassword, verifyPassword, newToken, tokenHash } from '../src/security.js';
import { dateParam, HttpError } from '../src/http.js';

test('password hashes use random salts and verify correctly', async () => {
  const first = await hashPassword('example-pass-123');
  const second = await hashPassword('example-pass-123');
  assert.notEqual(first, second);
  assert.equal(await verifyPassword('example-pass-123', first), true);
  assert.equal(await verifyPassword('wrong-password', first), false);
});

test('tokens are random and stored as hashes', () => {
  const one = newToken();
  const two = newToken();
  assert.notEqual(one, two);
  assert.notEqual(one, tokenHash(one));
  assert.equal(tokenHash(one).length, 64);
});

test('date filters reject impossible dates', () => {
  assert.equal(dateParam('2026-12-17', 'from'), '2026-12-17');
  assert.throws(() => dateParam('2026-02-30', 'from'), HttpError);
});
