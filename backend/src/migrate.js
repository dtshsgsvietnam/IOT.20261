import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { pool } from './db.js';
import { requireConfig } from './config.js';

requireConfig();
try {
  for (const file of ['002_mqtt.sql', '003_billing.sql', '004_barriers.sql']) {
    const sql = await readFile(fileURLToPath(new URL(`../sql/${file}`, import.meta.url)), 'utf8');
    await pool.query(sql);
  }
  console.log('Database migrations complete.');
} finally {
  await pool.end();
}
