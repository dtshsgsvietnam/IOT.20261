import { pool, transaction } from './db.js';
import { requireConfig } from './config.js';
import { hashPassword } from './security.js';

requireConfig();
const adminPassword = process.env.SEED_ADMIN_PASSWORD;
const customerPassword = process.env.SEED_CUSTOMER_PASSWORD;
if (!adminPassword || !customerPassword) throw new Error('Set SEED_ADMIN_PASSWORD and SEED_CUSTOMER_PASSWORD');

try {
  const adminHash = await hashPassword(adminPassword);
  const customerHash = await hashPassword(customerPassword);
  await transaction(async db => {
    await db.query(`INSERT INTO accounts(username, password_hash, role) VALUES ('admin', $1, 'admin') ON CONFLICT (username) DO NOTHING`, [adminHash]);
    const account = await db.query(`INSERT INTO accounts(username, password_hash, role) VALUES ('demo', $1, 'customer')
      ON CONFLICT (username) DO UPDATE SET username = EXCLUDED.username RETURNING id`, [customerHash]);
    const customer = await db.query(`INSERT INTO customers(account_id, full_name, phone) VALUES ($1, 'Khách hàng mẫu', '0900000000')
      ON CONFLICT (account_id) DO UPDATE SET account_id = EXCLUDED.account_id RETURNING id`, [account.rows[0].id]);
    const card = await db.query(`INSERT INTO rfid_cards(customer_id, uid) VALUES ($1, 'DEMO-001')
      ON CONFLICT (customer_id) DO UPDATE SET customer_id = EXCLUDED.customer_id RETURNING id`, [customer.rows[0].id]);
    const existing = await db.query('SELECT id FROM parking_sessions WHERE card_id = $1 LIMIT 1', [card.rows[0].id]);
    if (!existing.rows.length) {
      await db.query(`UPDATE parking_slots SET state = CASE number WHEN 1 THEN 'occupied' ELSE 'free' END, updated_at = now()
        WHERE number IN (1, 2, 3)`);
      await db.query(`INSERT INTO parking_sessions(customer_id, card_id, card_uid, checked_in_at, checked_out_at)
        VALUES ($1, $2, 'DEMO-001', now() - interval '2 days', now() - interval '1 day')`, [customer.rows[0].id, card.rows[0].id]);
      await db.query(`INSERT INTO parking_sessions(customer_id, card_id, card_uid, checked_in_at)
        VALUES ($1, $2, 'DEMO-001', now() - interval '1 hour')`, [customer.rows[0].id, card.rows[0].id]);
      await db.query(`INSERT INTO card_scans(uid, gate, outcome, scanned_at) VALUES
        ('DEMO-001', 'in', 'accepted', now() - interval '1 hour')`);
    }
  });
  console.log('Seed complete. Accounts: admin and demo. Passwords come from your environment.');
} finally {
  await pool.end();
}
