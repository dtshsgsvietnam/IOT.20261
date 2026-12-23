import { EventEmitter } from 'node:events';
export const realtime = new EventEmitter();
realtime.setMaxListeners(200);
export function emitRealtime(type, payload, scope = 'all', customerId = null) {
  realtime.emit('message', { type, payload, scope, customerId });
}
