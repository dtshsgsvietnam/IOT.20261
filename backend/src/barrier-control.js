import { randomUUID } from 'node:crypto';
import { pool } from './db.js';
import { config } from './config.js';
import { HttpError } from './http.js';

let client;
const pending = new Map();
export function bindBarrierClient(value) { client = value; }
export function receiveBarrierAck(message) {
  const waiter = pending.get(message.id);
  if (waiter && waiter.device === message.device && waiter.gate === message.gate && waiter.action === message.action) waiter.resolve(message);
}
export async function commandBarrier(gate, action, accountId) {
  if (!['in','out'].includes(gate) || !['open','close'].includes(action)) throw new HttpError(400,'Invalid gate or action');
  if (!client?.connected) throw new HttpError(503,'MQTT broker disconnected');
  const {rows} = await pool.query(`SELECT 1 FROM mqtt_devices WHERE id=$1 AND status='online'
    AND last_seen_at >= now()-interval '45 seconds'`,[config.mqttDeviceId]);
  if (!rows.length) throw new HttpError(503,'Device offline');
  const id = randomUUID();
  await pool.query(`INSERT INTO barrier_commands(id,device_id,gate,action,status,requested_by)
    VALUES($1,$2,$3,$4,'sent',$5)`,[id,config.mqttDeviceId,gate,action,accountId]);
  const topic = `${config.mqttTopicPrefix}/device/${config.mqttDeviceId}/barrier/command`;
  let timer;
  const ack = new Promise((resolve,reject) => {
    timer=setTimeout(() => {pending.delete(id); reject(new HttpError(504,'Device did not acknowledge command'));},5000);
    pending.set(id,{device:config.mqttDeviceId,gate,action,resolve});
  });
  try {
    await client.publishAsync(topic,JSON.stringify({id,gate,action}),{qos:1,retain:false});
    const response=await ack;
    if (response.status==='rejected') throw new HttpError(409, response.reason || 'Barrier command rejected');
    return {id,gate,action,status:'accepted'};
  } catch (error) {
    if (error.status === 504) await pool.query(`UPDATE barrier_commands SET status='timeout' WHERE id=$1 AND status='sent'`,[id]);
    throw error;
  } finally {
    clearTimeout(timer);
    pending.delete(id);
  }
}
