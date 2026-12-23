import { WebSocketServer } from 'ws';
import { pool } from './db.js';
import { tokenHash } from './security.js';
import { realtime } from './realtime.js';
import { config } from './config.js';

export function attachWebSocket(server) {
  const wss = new WebSocketServer({ noServer: true });
  server.on('upgrade', async (req, socket, head) => {
    try {
      const url = new URL(req.url, 'http://localhost');
      if (url.pathname !== '/ws') { socket.destroy(); return; }
      const origin = req.headers.origin;
      if (origin && origin !== config.corsOrigin) { socket.destroy(); return; }
      const token = url.searchParams.get('token');
      if (!token || !/^[A-Za-z0-9_-]+$/.test(token)) { socket.destroy(); return; }
      const { rows } = await pool.query(`SELECT a.id, a.role, c.id AS customer_id
        FROM auth_tokens t JOIN accounts a ON a.id = t.account_id
        LEFT JOIN customers c ON c.account_id = a.id
        WHERE t.token_hash = $1 AND t.expires_at > now()`, [tokenHash(token)]);
      if (!rows.length) { socket.destroy(); return; }
      wss.handleUpgrade(req, socket, head, ws => {
        ws.user = rows[0];
        ws.tokenHash = tokenHash(token);
        wss.emit('connection', ws);
      });
    } catch { socket.destroy(); }
  });
  const onMessage = ({ type, payload, scope, customerId }) => {
    const encoded = JSON.stringify({ type, payload });
    for (const ws of wss.clients) {
      if (ws.readyState !== 1) continue;
      if (scope === 'admin' && ws.user.role !== 'admin') continue;
      if (scope === 'customer' && Number(ws.user.customer_id) !== Number(customerId)) continue;
      ws.send(encoded);
    }
  };
  realtime.on('message', onMessage);
  const timer = setInterval(async () => {
    for (const ws of wss.clients) {
      if (ws.readyState !== 1) continue;
      try {
        const { rows } = await pool.query('SELECT 1 FROM auth_tokens WHERE token_hash=$1 AND expires_at > now()', [ws.tokenHash]);
        if (!rows.length) ws.close(1008, 'Session expired');
        else ws.ping();
      } catch { ws.terminate(); }
    }
  }, 30_000);
  return () => {
    clearInterval(timer);
    realtime.off('message', onMessage);
    for (const ws of wss.clients) ws.close();
    wss.close();
  };
}
