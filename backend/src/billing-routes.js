import { Router } from 'express';
import { pool, transaction } from './db.js';
import { HttpError, positiveId, requiredString, asyncRoute } from './http.js';
import { calculateFee, invoiceFor, mapPricing } from './billing.js';
import { emitRealtime } from './realtime.js';

export const billingRouter = Router();

async function pricing(db = pool) {
  const { rows } = await db.query('SELECT * FROM pricing_config WHERE id=1');
  return mapPricing(rows[0]);
}
async function invoices(customerId = null) {
  const [rate, sessions] = await Promise.all([
    pricing(),
    pool.query(`SELECT s.*, c.full_name, p.status AS payment_status, p.amount AS payment_amount,
      p.method AS payment_method, p.requested_at, p.paid_at
      FROM parking_sessions s JOIN customers c ON c.id=s.customer_id
      LEFT JOIN payments p ON p.session_id=s.id
      WHERE ($1::bigint IS NULL OR s.customer_id=$1)
      ORDER BY s.checked_in_at DESC, s.id DESC`, [customerId])
  ]);
  return { pricing: rate, items: sessions.rows.map(s => invoiceFor(s, rate,
    s.payment_status ? { status:s.payment_status, amount:s.payment_amount, method:s.payment_method,
      requested_at:s.requested_at, paid_at:s.paid_at } : null)) };
}

billingRouter.get('/admin/pricing', asyncRoute(async (_req,res) => res.json(await pricing())));
billingRouter.put('/admin/pricing', asyncRoute(async (req,res) => {
  const p = req.body || {};
  if (!['hourly','flat'].includes(p.mode)) throw new HttpError(400,'Invalid mode');
  for (const key of ['firstHourFee','nextHourFee','flatFee','graceMinutes']) {
    if (!Number.isSafeInteger(p[key]) || p[key] < 0 || p[key] > 100_000_000) throw new HttpError(400,`Invalid ${key}`);
  }
  const bankId = requiredString(p.bankId,'bankId',40);
  const accountNo = requiredString(p.accountNo,'accountNo',60);
  const accountName = requiredString(p.accountName,'accountName',120);
  const { rows } = await pool.query(`UPDATE pricing_config SET mode=$1, first_hour_fee=$2,
    next_hour_fee=$3, flat_fee=$4, grace_minutes=$5, bank_id=$6, account_no=$7,
    account_name=$8, updated_at=now() WHERE id=1 RETURNING *`,
    [p.mode,p.firstHourFee,p.nextHourFee,p.flatFee,p.graceMinutes,bankId,accountNo,accountName]);
  const result = mapPricing(rows[0]);
  emitRealtime('billing:pricing', result);
  res.json(result);
}));
billingRouter.get('/admin/invoices', asyncRoute(async (_req,res) => {
  const data = await invoices();
  res.json({ items:data.items });
}));
billingRouter.post('/admin/invoices/:sessionId/confirm', asyncRoute(async (req,res) => {
  const sessionId = positiveId(req.params.sessionId);
  const method = requiredString(req.body?.method,'method',80);
  const result = await transaction(async db => {
    const { rows } = await db.query('SELECT * FROM parking_sessions WHERE id=$1 FOR UPDATE',[sessionId]);
    if (!rows.length) throw new HttpError(404,'Session not found');
    const session = rows[0];
    if (!session.checked_out_at) throw new HttpError(409,'Session must be completed before payment');
    const prior = await db.query('SELECT * FROM payments WHERE session_id=$1 FOR UPDATE',[sessionId]);
    if (prior.rows[0]?.status === 'paid') throw new HttpError(409,'Invoice already paid');
    const rate = await pricing(db);
    const amount = calculateFee(session.checked_in_at,session.checked_out_at,rate).amount;
    if (req.body?.amount !== undefined && req.body.amount !== amount) throw new HttpError(409,'Invoice amount changed; refresh before confirming');
    const { rows: paid } = await db.query(`INSERT INTO payments(session_id,status,amount,method,paid_at,confirmed_by)
      VALUES ($1,'paid',$2,$3,now(),$4)
      ON CONFLICT(session_id) DO UPDATE SET status='paid',amount=EXCLUDED.amount,
        method=EXCLUDED.method,paid_at=now(),confirmed_by=EXCLUDED.confirmed_by,updated_at=now()
      RETURNING *`,[sessionId,amount,method,req.user.id]);
    return { sessionId, amount, status:'paid', paidAt:paid[0].paid_at };
  });
  emitRealtime('billing:paid',result,'customer', (await pool.query('SELECT customer_id FROM parking_sessions WHERE id=$1',[sessionId])).rows[0].customer_id);
  emitRealtime('billing:paid',result,'admin');
  res.json(result);
}));
billingRouter.get('/customer/billing', asyncRoute(async (req,res) => {
  const data = await invoices(req.user.customer_id);
  res.json({ invoices:data.items, pricing:data.pricing });
}));
billingRouter.post('/customer/billing/:sessionId/notify', asyncRoute(async (req,res) => {
  const sessionId = positiveId(req.params.sessionId);
  const result = await transaction(async db => {
    const { rows } = await db.query('SELECT * FROM parking_sessions WHERE id=$1 AND customer_id=$2 FOR UPDATE',[sessionId,req.user.customer_id]);
    if (!rows.length) throw new HttpError(404,'Session not found');
    const session=rows[0];
    if (!session.checked_out_at) throw new HttpError(409,'Session must be completed before payment');
    const rate=await pricing(db);
    const amount=calculateFee(session.checked_in_at,session.checked_out_at,rate).amount;
    if (amount === 0) throw new HttpError(409,'No payment due');
    if (req.body?.amount !== undefined && req.body.amount !== amount) throw new HttpError(409,'Invoice amount changed; refresh before notifying');
    const prior=await db.query('SELECT status FROM payments WHERE session_id=$1 FOR UPDATE',[sessionId]);
    if (prior.rows[0]?.status === 'paid') throw new HttpError(409,'Invoice already paid');
    const {rows: saved}=await db.query(`INSERT INTO payments(session_id,status,amount,method,requested_at)
      VALUES ($1,'pending_confirm',$2,'Chuyển khoản QR',now())
      ON CONFLICT(session_id) DO UPDATE SET status='pending_confirm',amount=EXCLUDED.amount,
      method=EXCLUDED.method,requested_at=now(),updated_at=now() RETURNING *`,[sessionId,amount]);
    return {sessionId,amount,status:'pending_confirm',requestedAt:saved[0].requested_at};
  });
  emitRealtime('billing:pending',result,'admin');
  res.json(result);
}));
