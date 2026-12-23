import { pool, transaction } from './db.js';

async function touchDevice(db, id) {
  await db.query(`INSERT INTO mqtt_devices(id, status) VALUES ($1, 'offline')
    ON CONFLICT (id) DO UPDATE SET last_seen_at = now()`, [id]);
}

export async function applyMqttMessage(message) {
  if (message.kind === 'device-status') {
    await pool.query(`INSERT INTO mqtt_devices(id, status) VALUES ($1, $2)
      ON CONFLICT (id) DO UPDATE SET status = EXCLUDED.status,
        last_seen_at = now(), status_updated_at = now()`, [message.device, message.status]);
    return;
  }
  if (message.kind === 'summary') {
    await transaction(async db => {
      await touchDevice(db, message.device);
      await db.query(`INSERT INTO mqtt_lot_summaries(device_id, capacity, inside, free, is_full)
        VALUES ($1, $2, $3, $4, $5)
        ON CONFLICT (device_id) DO UPDATE SET capacity = EXCLUDED.capacity,
          inside = EXCLUDED.inside, free = EXCLUDED.free, is_full = EXCLUDED.is_full,
          updated_at = now()`, [message.device, message.capacity, message.inside, message.free, message.full]);
    });
    return;
  }
  if (message.kind === 'slot') {
    await transaction(async db => {
      await touchDevice(db, message.device);
      const { rows } = await db.query('SELECT state, device_id FROM parking_slots WHERE number = $1 FOR UPDATE', [message.number]);
      if (!rows.length) throw new Error(`Unknown slot ${message.number}`);
      if (rows[0].state === message.state && rows[0].device_id === message.device) return;
      await db.query('UPDATE parking_slots SET state = $2, device_id = $3, updated_at = now() WHERE number = $1', [message.number, message.state, message.device]);
      if (rows[0].state !== message.state) {
        await db.query(`INSERT INTO slot_events(slot_number, state, source) VALUES ($1, $2, 'mqtt')`, [message.number, message.state]);
      }
    });
    return;
  }
  if (message.kind === 'event') {
    await transaction(async db => {
      await touchDevice(db, message.device);
      await db.query(`INSERT INTO card_scans(uid, gate, outcome, reason, device_id)
        VALUES ($1, $2, $3, $4, $5)`, [message.uid, message.gate, message.result, message.reason, message.device]);
    });
    return;
  }
  if (message.kind === 'barrier-state') {
    await transaction(async db => {
      await touchDevice(db,message.device);
      await db.query(`INSERT INTO barrier_states(device_id,gate,state) VALUES($1,$2,$3)
        ON CONFLICT(device_id,gate) DO UPDATE SET state=EXCLUDED.state,updated_at=now()`,
        [message.device,message.gate,message.state]);
    });
    return;
  }
  if (message.kind === 'barrier-ack') {
    await pool.query(`UPDATE barrier_commands SET status=$2,reason=$3,acknowledged_at=now()
      WHERE id=$1 AND device_id=$4 AND gate=$5 AND action=$6`,
      [message.id,message.status,message.reason,message.device,message.gate,message.action]);
    return;
  }
  if (message.kind === 'passed') {
    await transaction(async db => {
      await db.query('SELECT id FROM parking_control WHERE id = 1 FOR UPDATE');
      await touchDevice(db, message.device);
      const duplicate = await db.query(`SELECT id FROM gate_passages
        WHERE device_id = $1 AND uid = $2 AND gate = $3 AND uptime = $4
          AND received_at >= now() - interval '30 seconds' LIMIT 1`,
        [message.device, message.uid, message.gate, message.uptime]);
      if (duplicate.rows.length) return;
      let outcome = 'anonymous';
      let sessionId = null;
      if (message.uid) {
        const card = await db.query('SELECT id, customer_id FROM rfid_cards WHERE uid = $1', [message.uid]);
        if (!card.rows.length) {
          outcome = 'unknown_card';
        } else if (message.gate === 'in') {
          const active = await db.query('SELECT id FROM parking_sessions WHERE card_id = $1 AND checked_out_at IS NULL', [card.rows[0].id]);
          if (active.rows.length) {
            outcome = 'already_open';
            sessionId = active.rows[0].id;
          } else {
            const inserted = await db.query(`INSERT INTO parking_sessions(customer_id, card_id, card_uid)
              VALUES ($1, $2, $3) RETURNING id`, [card.rows[0].customer_id, card.rows[0].id, message.uid]);
            sessionId = inserted.rows[0].id;
            outcome = 'opened';
          }
        } else {
          const closed = await db.query(`UPDATE parking_sessions SET checked_out_at = now()
            WHERE id = (SELECT id FROM parking_sessions WHERE card_id = $1 AND checked_out_at IS NULL ORDER BY checked_in_at DESC LIMIT 1)
            RETURNING id`, [card.rows[0].id]);
          if (closed.rows.length) {
            sessionId = closed.rows[0].id;
            outcome = 'closed';
          } else {
            outcome = 'unmatched_exit';
          }
        }
      }
      await db.query(`INSERT INTO gate_passages(device_id, uid, gate, uptime, session_id, outcome)
        VALUES ($1, $2, $3, $4, $5, $6)`,
        [message.device, message.uid, message.gate, message.uptime, sessionId, outcome]);
    });
  }
}
