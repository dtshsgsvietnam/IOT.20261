import { api } from '../api/client';

const PRICING_STORAGE_KEY = 'smart_parking_pricing_v1';
const PAYMENTS_STORAGE_KEY = 'smart_parking_payments_v1';
const BARRIER_STORAGE_KEY = 'smart_parking_barriers_v1';

export const DEFAULT_PRICING = {
  mode: 'hourly', // 'hourly' | 'flat'
  firstHourFee: 5000,
  nextHourFee: 5000,
  flatFee: 10000,
  graceMinutes: 5,
  bankId: 'MB',
  accountNo: '0900123456',
  accountName: 'BAI DO XE SMART PARKING',
};

export function formatCurrencyVnd(amount) {
  const num = Math.max(0, Math.round(Number(amount) || 0));
  return `${num.toLocaleString('vi-VN')} ₫`;
}

export function loadLocalPricing() {
  try {
    const raw = localStorage.getItem(PRICING_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_PRICING };
    return { ...DEFAULT_PRICING, ...JSON.parse(raw) };
  } catch {
    return { ...DEFAULT_PRICING };
  }
}

export function saveLocalPricing(pricing) {
  const clean = {
    ...DEFAULT_PRICING,
    ...pricing,
    firstHourFee: Math.max(0, Number(pricing.firstHourFee) || 0),
    nextHourFee: Math.max(0, Number(pricing.nextHourFee) || 0),
    flatFee: Math.max(0, Number(pricing.flatFee) || 0),
    graceMinutes: Math.max(0, Number(pricing.graceMinutes) || 0),
  };
  localStorage.setItem(PRICING_STORAGE_KEY, JSON.stringify(clean));
  return clean;
}

export function loadLocalPayments() {
  try {
    const raw = localStorage.getItem(PAYMENTS_STORAGE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export function saveLocalPaymentRecord(sessionId, record) {
  const all = loadLocalPayments();
  all[String(sessionId)] = {
    ...(all[String(sessionId)] || {}),
    ...record,
  };
  localStorage.setItem(PAYMENTS_STORAGE_KEY, JSON.stringify(all));
  return all[String(sessionId)];
}

/**
 * Tính phí gửi xe theo bảng giá hiện tại
 */
export function calculateParkingFee(checkedInAt, checkedOutAt, pricing = DEFAULT_PRICING) {
  if (!checkedInAt) {
    return {
      amount: 0,
      totalMinutes: 0,
      billedHours: 0,
      breakdown: 'Chưa có thời gian vào',
    };
  }

  const startMs = new Date(checkedInAt).getTime();
  const endMs = checkedOutAt ? new Date(checkedOutAt).getTime() : Date.now();
  const diffMs = Math.max(0, endMs - startMs);
  const totalMinutes = Math.max(1, Math.ceil(diffMs / 60000));

  if (totalMinutes <= pricing.graceMinutes) {
    return {
      amount: 0,
      totalMinutes,
      billedHours: 0,
      breakdown: `Miễn phí (≤ ${pricing.graceMinutes} phút đầu)`,
    };
  }

  if (pricing.mode === 'flat') {
    return {
      amount: pricing.flatFee,
      totalMinutes,
      billedHours: 1,
      breakdown: `Đồng giá theo lượt (${formatCurrencyVnd(pricing.flatFee)}/lượt)`,
    };
  }

  const billedHours = Math.max(1, Math.ceil(totalMinutes / 60));
  const extraHours = Math.max(0, billedHours - 1);
  const amount = pricing.firstHourFee + extraHours * pricing.nextHourFee;
  const breakdown =
    extraHours > 0
      ? `1h đầu (${formatCurrencyVnd(pricing.firstHourFee)}) + ${extraHours}h tiếp × ${formatCurrencyVnd(pricing.nextHourFee)}`
      : `1 giờ đầu (${formatCurrencyVnd(pricing.firstHourFee)})`;

  return {
    amount,
    totalMinutes,
    billedHours,
    breakdown,
  };
}

export function buildInvoiceFromSession(session, pricing, paymentRecords) {
  const rec = paymentRecords[String(session.id)] || null;
  const isCompleted = Boolean(session.checked_out_at) || session.status === 'completed';
  const calc = calculateParkingFee(session.checked_in_at, session.checked_out_at, pricing);

  const paymentStatus =
    rec?.status === 'paid'
      ? 'paid'
      : rec?.status === 'pending_confirm'
      ? 'pending_confirm'
      : calc.amount === 0 && isCompleted
      ? 'paid'
      : 'unpaid';

  const amount = rec?.paidAmount ?? calc.amount;

  return {
    invoiceCode: `HD-${String(session.id).padStart(4, '0')}`,
    sessionId: session.id,
    customerName: session.full_name || 'Khách hàng',
    uid: session.uid || session.card_uid,
    checkedInAt: session.checked_in_at,
    checkedOutAt: session.checked_out_at,
    sessionStatus: isCompleted ? 'completed' : 'active',
    totalMinutes: calc.totalMinutes,
    billedHours: calc.billedHours,
    breakdown: calc.breakdown,
    amount,
    paymentStatus, // 'unpaid' | 'pending_confirm' | 'paid'
    paidAt: rec?.paidAt || (calc.amount === 0 && isCompleted ? session.checked_out_at : null),
    paymentMethod: rec?.method || null,
    transferNotifiedAt: rec?.requestedAt || null,
  };
}

// ---------- Dịch vụ API có fallback thông minh khi Backend chưa mở route giai đoạn 2 ----------

export async function fetchPricingConfig() {
  try {
    const remote = await api.getAdminPricing();
    if (remote && typeof remote === 'object') {
      return saveLocalPricing(remote);
    }
  } catch (err) {
    if (err.status !== 404 && err.status !== 403) throw err;
  }
  return loadLocalPricing();
}

export async function updatePricingConfig(pricing) {
  try {
    const payload = { ...pricing, firstHourFee: Number(pricing.firstHourFee),
      nextHourFee: Number(pricing.nextHourFee), flatFee: Number(pricing.flatFee),
      graceMinutes: Number(pricing.graceMinutes) };
    const remote = await api.saveAdminPricing(payload);
    const savedLocal = saveLocalPricing(remote);
    return { pricing: remote || savedLocal, syncedBackend: true };
  } catch (err) {
    if (err.status === 404) {
      return { pricing: saveLocalPricing(pricing), syncedBackend: false };
    }
    throw err;
  }
}

export async function fetchAdminInvoices() {
  const pricing = await fetchPricingConfig();
  try {
    const remote = await api.getAdminInvoices();
    if (remote?.items) {
      return { items: remote.items, pricing, fromBackend: true };
    }
  } catch (err) {
    if (err.status !== 404) throw err;
  }

  // Tổng hợp hóa đơn trực tiếp từ danh sách phiên gửi xe thật trên Backend MVP
  const sessionsRes = await api.adminSessions({ limit: 200, offset: 0 });
  const payments = loadLocalPayments();
  const items = (sessionsRes.items || []).map((s) =>
    buildInvoiceFromSession(s, pricing, payments)
  );
  return { items, pricing, fromBackend: false };
}

export async function confirmInvoicePayment(invoice, method = 'QR / Tiền mặt') {
  const now = new Date().toISOString();
  try {
    await api.confirmInvoicePaid(invoice.sessionId, {
      amount: invoice.amount,
      method,
    });
  } catch (err) {
    if (err.status !== 404) throw err;
  }

  return saveLocalPaymentRecord(invoice.sessionId, {
    status: 'paid',
    paidAmount: invoice.amount,
    paidAt: now,
    method,
  });
}

export async function fetchCustomerBillingData() {
  const pricing = loadLocalPricing();
  try {
    const remote = await api.getCustomerBilling();
    if (remote?.invoices) {
      return { ...remote, pricing: remote.pricing || pricing, fromBackend: true };
    }
  } catch (err) {
    if (err.status !== 404) throw err;
  }

  const sessionsRes = await api.customerSessions();
  const payments = loadLocalPayments();
  const invoices = (sessionsRes.items || []).map((s) =>
    buildInvoiceFromSession(s, pricing, payments)
  );
  return { invoices, pricing, fromBackend: false };
}

export async function notifyCustomerPaidQr(invoice) {
  const now = new Date().toISOString();
  try {
    await api.notifyCustomerQrTransfer(invoice.sessionId, { amount: invoice.amount });
  } catch (err) {
    if (err.status !== 404) throw err;
  }

  return saveLocalPaymentRecord(invoice.sessionId, {
    status: 'pending_confirm',
    paidAmount: invoice.amount,
    requestedAt: now,
    method: 'Chuyển khoản QR',
  });
}

// ---------- Quản lý trạng thái Barie & Phần cứng ----------

export function loadBarrierState() {
  try {
    const raw = localStorage.getItem(BARRIER_STORAGE_KEY);
    if (!raw) {
      return {
        in: { state: 'closed', updatedAt: null },
        out: { state: 'closed', updatedAt: null },
      };
    }
    return JSON.parse(raw);
  } catch {
    return {
      in: { state: 'closed', updatedAt: null },
      out: { state: 'closed', updatedAt: null },
    };
  }
}

export function saveBarrierState(next) {
  localStorage.setItem(BARRIER_STORAGE_KEY, JSON.stringify(next));
  return next;
}
