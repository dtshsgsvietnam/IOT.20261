export const config = {
  port: Number(process.env.PORT || 3000),
  databaseUrl: process.env.DATABASE_URL || '',
  tokenHours: Number(process.env.TOKEN_HOURS || 12),
  corsOrigin: process.env.CORS_ORIGIN || 'http://localhost:5173',
  mqttEnabled: process.env.MQTT_ENABLED !== 'false',
  mqttUrl: process.env.MQTT_URL || 'mqtt://127.0.0.1:1883',
  mqttTopicPrefix: (process.env.MQTT_TOPIC_PREFIX || 'parking').replace(/\/+$/, ''),
  mqttDeviceId: process.env.MQTT_DEVICE_ID || 'esp32-01',
  mqttUser: process.env.MQTT_USER || '',
  mqttPassword: process.env.MQTT_PASSWORD || '',
};

export function requireConfig() {
  if (!config.databaseUrl) throw new Error('DATABASE_URL is required');
  if (!Number.isInteger(config.port) || config.port < 1 || config.port > 65535) throw new Error('Invalid PORT');
  if (!Number.isFinite(config.tokenHours) || config.tokenHours <= 0) throw new Error('Invalid TOKEN_HOURS');
  if (!/^[A-Za-z0-9_/-]+$/.test(config.mqttTopicPrefix) || !/^[A-Za-z0-9_-]+$/.test(config.mqttDeviceId)) throw new Error('Invalid MQTT topic prefix or device ID');
}
