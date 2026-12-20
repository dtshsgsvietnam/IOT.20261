import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { pool } from './db.js';
import { requireConfig } from './config.js';

requireConfig();
try {
  const sql = await readFile(fileURLToPath(new URL('../sql/002_mqtt.sql', import.meta.url)), 'utf8');
  await pool.query(sql);
  console.log('MQTT database migration complete.');
} finally {
  await pool.end();
}
