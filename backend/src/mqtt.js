import mqtt from 'mqtt';
import { config } from './config.js';
import { parseMqttMessage } from './mqtt-contract.js';
import { applyMqttMessage } from './mqtt-store.js';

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
  const prefix = config.mqttTopicPrefix;
  const topics = [
    `${prefix}/slot/+/state`, `${prefix}/access/event`, `${prefix}/access/passed`,
    `${prefix}/lot/summary`, `${prefix}/device/+/status`
  ];
  let pending = Promise.resolve();
  client.on('connect', () => {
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
      } catch (error) {
        console.warn('[MQTT] ignored message:', topic, error.message);
      }
    });
  });
  return client;
}
