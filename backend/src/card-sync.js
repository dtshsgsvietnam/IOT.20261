import { pool } from './db.js';
import { config } from './config.js';

const MAX_CARDS = 20; // same as MAX_CARDS in the firmware
let client;
export function bindCardClient(value) { client = value; }

export function cardListPayload(rows) {
  const uids = rows.filter(row => !row.locked && /^[0-9A-F]{2}(?: [0-9A-F]{2})+$/.test(row.uid)).map(row => row.uid);
  if (uids.length > MAX_CARDS) console.warn(`[MQTT] only the first ${MAX_CARDS} of ${uids.length} cards are sent`);
  return JSON.stringify({ cards: uids.slice(0, MAX_CARDS) });
}

// Sends the whole list, retained, so a device that was offline catches up when it reconnects.
// Never throws: the card is already saved, and the list is sent again on the next connect.
export async function publishCards() {
  if (!client?.connected) return;
  try {
    const { rows } = await pool.query('SELECT uid, locked FROM rfid_cards ORDER BY id');
    await client.publishAsync(`${config.mqttTopicPrefix}/device/${config.mqttDeviceId}/cards`, cardListPayload(rows), { qos: 1, retain: true });
  } catch (error) {
    console.error('[MQTT] card list not sent:', error.message);
  }
}
