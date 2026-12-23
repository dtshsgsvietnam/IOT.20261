const devicePattern = /^[A-Za-z0-9_-]{1,64}$/;
const uidPattern = /^[0-9A-F]{2}(?: [0-9A-F]{2})+$/;

function invalid(message) { throw new Error(`Invalid MQTT payload: ${message}`); }
function integer(value, min = 0) { return Number.isSafeInteger(value) && value >= min; }
function text(value) { return typeof value === 'string' && value.length > 0; }
function common(value) {
  if (!value || Array.isArray(value) || typeof value !== 'object' || !devicePattern.test(value.device) || !integer(value.uptime)) invalid('device/uptime');
}

export function parseMqttMessage(topic, bytes, prefix = 'parking') {
  const root = `${prefix.replace(/\/+$/, '')}/`;
  if (!topic.startsWith(root)) return null;
  const path = topic.slice(root.length);
  if (bytes.length > 2048) invalid('too large');

  const status = /^device\/([A-Za-z0-9_-]{1,64})\/status$/.exec(path);
  if (status) {
    const value = bytes.toString('utf8').trim();
    if (!['online', 'offline'].includes(value)) invalid('status');
    return { kind: 'device-status', device: status[1], status: value };
  }
  const barrierState = /^device\/([A-Za-z0-9_-]{1,64})\/barrier\/(in|out)\/state$/.exec(path);
  const barrierAck = /^device\/([A-Za-z0-9_-]{1,64})\/barrier\/ack$/.exec(path);
  if (!barrierState && !barrierAck && !/^slot\/\d+\/state$/.test(path) && !['access/event', 'access/passed', 'lot/summary'].includes(path)) return null;

  let value;
  try { value = JSON.parse(bytes.toString('utf8')); } catch { invalid('JSON'); }
  common(value);
  if (barrierState || barrierAck) {
    const device = (barrierState || barrierAck)[1];
    if (value.device !== device || !['in','out'].includes(value.gate)) invalid('barrier device/gate');
    if (barrierState) {
      if (value.gate !== barrierState[2] || !['closed','opening','open','closing','wait_close'].includes(value.state)) invalid('barrier state');
      return {kind:'barrier-state',device:value.device,uptime:value.uptime,gate:value.gate,state:value.state};
    }
    if (!/^[0-9a-f-]{36}$/.test(value.id) || !['open','close'].includes(value.action) || !['accepted','rejected'].includes(value.status) || typeof value.reason !== 'string') invalid('barrier ack');
    return {kind:'barrier-ack',device:value.device,uptime:value.uptime,id:value.id,gate:value.gate,action:value.action,status:value.status,reason:value.reason};
  }

  const slot = /^slot\/(\d+)\/state$/.exec(path);
  if (slot) {
    const number = Number(slot[1]);
    if (!integer(number, 1) || number > 3 || value.slot !== number || !['free', 'occupied'].includes(value.state)) invalid('slot');
    return { kind: 'slot', device: value.device, uptime: value.uptime, number, state: value.state };
  }
  if (path === 'lot/summary') {
    const { capacity, inside, free, full } = value;
    if (!integer(capacity, 1) || !integer(inside) || !integer(free) || typeof full !== 'boolean' || free !== Math.max(capacity - inside, 0) || full !== (inside >= capacity)) invalid('summary');
    return { kind: 'summary', device: value.device, uptime: value.uptime, capacity, inside, free, full };
  }
  if (path === 'access/passed') {
    if (typeof value.uid !== 'string' || (value.uid !== '' && !uidPattern.test(value.uid)) || !['in', 'out'].includes(value.gate)) invalid('passed');
    return { kind: 'passed', device: value.device, uptime: value.uptime, uid: value.uid, gate: value.gate };
  }
  if (!text(value.uid) || !uidPattern.test(value.uid) || !['in', 'out', 'unknown'].includes(value.gate) || !['granted', 'denied'].includes(value.result)) invalid('event');
  const allowed = {
    ok: ['granted', 'in', 'out'],
    state_mismatch: ['granted', 'out'],
    already_inside: ['denied', 'in'],
    full: ['denied', 'in'],
    unknown_card: ['denied', 'in', 'out', 'unknown']
  }[value.reason];
  if (!allowed || value.result !== allowed[0] || !allowed.slice(1).includes(value.gate)) invalid('event result/reason');
  return { kind: 'event', device: value.device, uptime: value.uptime, uid: value.uid, gate: value.gate, result: value.result, reason: value.reason };
}
