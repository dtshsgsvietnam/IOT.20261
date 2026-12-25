export function calculateFee(checkedInAt, checkedOutAt, pricing, now = new Date()) {
  const start = new Date(checkedInAt).getTime();
  const end = checkedOutAt ? new Date(checkedOutAt).getTime() : now.getTime();
  if (!Number.isFinite(start) || !Number.isFinite(end)) throw new Error('Invalid session time');
  const totalMinutes = Math.max(1, Math.ceil(Math.max(0, end - start) / 60000));
  if (totalMinutes <= pricing.graceMinutes) return { amount: 0, totalMinutes, billedHours: 0, breakdown: `Miễn phí (≤ ${pricing.graceMinutes} phút đầu)` };
  if (pricing.mode === 'flat') return { amount: pricing.flatFee, totalMinutes, billedHours: 1, breakdown: `Đồng giá theo lượt` };
  const billedHours = Math.max(1, Math.ceil(totalMinutes / 60));
  const amount = pricing.firstHourFee + (billedHours - 1) * pricing.nextHourFee;
  return { amount, totalMinutes, billedHours, breakdown: billedHours === 1 ? '1 giờ đầu' : `1 giờ đầu + ${billedHours - 1} giờ tiếp` };
}

// A customer who has reported a transfer paid the amount shown at that time, so a later
// price change must not alter it. Otherwise the fee follows the current price list.
export function amountToConfirm(session, payment, pricing) {
  if (payment?.status === 'pending_confirm') return payment.amount;
  return calculateFee(session.checked_in_at, session.checked_out_at, pricing).amount;
}

export function invoiceFor(session, pricing, payment, now = new Date()) {
  const calc = calculateFee(session.checked_in_at, session.checked_out_at, pricing, now);
  const completed = Boolean(session.checked_out_at);
  const isFree = completed && calc.amount === 0 && !payment;
  return {
    invoiceCode: `HD-${String(session.id).padStart(4, '0')}`,
    sessionId: Number(session.id),
    customerName: session.full_name || 'Khách hàng',
    uid: session.card_uid,
    checkedInAt: session.checked_in_at,
    checkedOutAt: session.checked_out_at,
    sessionStatus: completed ? 'completed' : 'active',
    totalMinutes: calc.totalMinutes,
    billedHours: calc.billedHours,
    breakdown: calc.breakdown,
    amount: payment?.amount ?? calc.amount,
    paymentStatus: payment?.status ?? (isFree ? 'paid' : 'unpaid'),
    paidAt: payment?.paid_at ?? (isFree ? session.checked_out_at : null),
    paymentMethod: payment?.method ?? null,
    transferNotifiedAt: payment?.requested_at ?? null
  };
}

export function mapPricing(row) {
  return { mode: row.mode, firstHourFee: row.first_hour_fee, nextHourFee: row.next_hour_fee,
    flatFee: row.flat_fee, graceMinutes: row.grace_minutes, bankId: row.bank_id,
    accountNo: row.account_no, accountName: row.account_name };
}
