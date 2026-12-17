export class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

export function requiredString(value, name, max = 120) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > max) throw new HttpError(400, `Invalid ${name}`);
  return value.trim();
}

export function optionalString(value, name, max = 120) {
  if (value === undefined || value === null || value === '') return null;
  return requiredString(value, name, max);
}

export function positiveId(value) {
  const n = Number(value);
  if (!Number.isSafeInteger(n) || n <= 0) throw new HttpError(400, 'Invalid id');
  return n;
}

export function dateParam(value, name) {
  if (value === undefined) return null;
  const parsed = new Date(`${value}T00:00:00Z`);
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) throw new HttpError(400, `Invalid ${name}; expected YYYY-MM-DD`);
  return value;
}

export function asyncRoute(fn) { return (req, res, next) => Promise.resolve(fn(req, res)).catch(next); }
