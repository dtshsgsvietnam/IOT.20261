import test from 'node:test';
import assert from 'node:assert/strict';
import app from '../src/app.js';
import { pool } from '../src/db.js';

test('HTTP routes return expected unauthenticated responses', async () => {
  const server = app.listen(0);
  try {
    const base = `http://127.0.0.1:${server.address().port}`;
    const admin = await fetch(`${base}/api/admin/parking`);
    assert.equal(admin.status, 401);
    assert.deepEqual(await admin.json(), { error: 'Authentication required' });
    const missing = await fetch(`${base}/api/missing`);
    assert.equal(missing.status, 404);
    const options = await fetch(`${base}/api/auth/login`, { method: 'OPTIONS' });
    assert.equal(options.status, 204);
  } finally {
    await new Promise(resolve => server.close(resolve));
    await pool.end();
  }
});
