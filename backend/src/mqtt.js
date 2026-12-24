import mqtt from 'mqtt';
import { config } from './config.js';
import { parseMqttMessage } from './mqtt-contract.js';
import { applyMqttMessage } from './mqtt-store.js';
import { emitRealtime } from './realtime.js';
import { bindBarrierClient, receiveBarrierAck } from './barrier-control.js';
import { bindCardClient, publishCards } from './card-sync.js';
import { pool } from './db.js';

export function startMqtt() {
  if (!config.mqttEnabled) return null;
  const options = {
    clientId: `parking-backend-${process.pid}`,
    reconnectPeriod: 3000,
    connectTimeout: 5000,
    keepalive: 15,
    resubscribe: true
  };
  if (config.mqttUser) {
    options.username = config.mqttUser;
    options.password = config.mqttPassword;
  }
  const client = mqtt.connect(config.mqttUrl, options);
  bindBarrierClient(client);
  bindCardClient(client);
  const prefix = config.mqttTopicPrefix;
  const topics = [
    `${prefix}/slot/+/state`, `${prefix}/access/event`, `${prefix}/access/passed`,
    `${prefix}/lot/summary`, `${prefix}/device/+/status`,
    `${prefix}/device/+/barrier/+/state`, `${prefix}/device/+/barrier/ack`
  ];
  let pending = Promise.resolve();
  client.on('connect', () => {
    publishCards();
    client.subscribe(topics, { qos: 0 }, error => {
      if (error) console.error('[MQTT] subscribe failed:', error);
      else console.log('[MQTT] subscribed:', topics.join(', '));
    });
  });
  client.on('error', error => console.error('[MQTT] connection:', error.message));
  client.on('message', (topic, payload, packet) => {
    pending = pending.then(async () => {
      try {
        const message = parseMqttMessage(topic, payload, prefix);
        if (!message) return;
        if (packet.retain && ['event', 'passed'].includes(message.kind)) {
          console.warn('[MQTT] ignored retained event:', topic);
          return;
        }
        await applyMqttMessage(message);
        if (message.kind === 'barrier-ack') receiveBarrierAck(message);
        if (message.kind === 'passed' && message.uid) {
          const { rows } = await pool.query('SELECT customer_id FROM rfid_cards WHERE uid=$1', [message.uid]);
          if (rows.length) emitRealtime('billing:session', { uid: message.uid, gate: message.gate }, 'customer', rows[0].customer_id);
        }
        const eventType = { slot: 'slot:state', summary: 'lot:summary', event: 'access:event', passed: 'access:passed', 'device-status': 'device:status', 'barrier-state': 'barrier:state', 'barrier-ack': 'barrier:ack' }[message.kind];
        if (eventType) emitRealtime(eventType, message, message.kind === 'event' || message.kind === 'passed' || message.kind === 'barrier-ack' ? 'admin' : 'all');
      } catch (error) {
        console.warn('[MQTT] ignored message:', topic, error.message);
      }
    });
  });
  return client;
}
