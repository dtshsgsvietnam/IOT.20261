import app from './app.js';
import { config, requireConfig } from './config.js';
import { pool } from './db.js';
import { startMqtt } from './mqtt.js';
import { attachWebSocket } from './websocket.js';

requireConfig();
await pool.query('SELECT 1');
const server = app.listen(config.port, () => console.log(`Smart Parking API listening on ${config.port}`));
const stopWebSocket = attachWebSocket(server);
const mqttClient = startMqtt();

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    mqttClient?.end(true);
    stopWebSocket();
    server.close(async () => {
      await pool.end();
      process.exit(0);
    });
  });
}
