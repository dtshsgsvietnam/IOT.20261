import app from './app.js';
import { config, requireConfig } from './config.js';
import { pool } from './db.js';

requireConfig();
await pool.query('SELECT 1');
const server = app.listen(config.port, () => console.log(`Smart Parking API listening on ${config.port}`));

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => server.close(async () => {
    await pool.end();
    process.exit(0);
  }));
}
