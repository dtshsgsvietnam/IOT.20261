const API_BASE = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '');
const STORAGE_KEY = 'smart_parking_auth';

const ERROR_MESSAGES_VI = {
  'Invalid credentials': 'Tên đăng nhập hoặc mật khẩu không đúng.',
  'Authentication required': 'Vui lòng đăng nhập để tiếp tục.',
  'Invalid or expired token': 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.',
  Forbidden: 'Tài khoản của bạn không có quyền truy cập chức năng này.',
  'Invalid current password': 'Mật khẩu hiện tại không chính xác.',
  'New password must have at least 8 characters': 'Mật khẩu mới phải có ít nhất 8 ký tự.',
  'Password must have at least 8 characters': 'Mật khẩu phải có ít nhất 8 ký tự.',
  'Provide password or configure DEFAULT_CUSTOMER_PASSWORD':
    'Vui lòng nhập mật khẩu ban đầu cho khách hàng (tối thiểu 8 ký tự).',
  'Username or card UID already exists': 'Tên đăng nhập hoặc mã thẻ UID đã tồn tại trong hệ thống.',
  'Unknown or locked card': 'Cảnh báo: Thẻ lạ (chưa đăng ký) hoặc thẻ đang bị khóa!',
  'Card already has an active session': 'Thẻ này đang có xe gửi trong bãi, không thể check-in thêm.',
  'Parking full or slot state unknown':
    'Cảnh báo: Bãi đã hết chỗ hoặc có cảm biến ô đỗ mất tín hiệu (UNKNOWN).',
  'Active session not found': 'Không tìm thấy phiên gửi xe đang hoạt động.',
  'Customer not found': 'Không tìm thấy khách hàng.',
  'Card not found': 'Không tìm thấy thẻ RFID của khách hàng này.',
  'Invalid slot or state': 'Số thứ tự ô đỗ (1–3) hoặc trạng thái không hợp lệ.',
  'Invalid uid':
    'Định dạng mã UID không hợp lệ (chấp nhận chữ in hoa, số, dấu cách, "-" hoặc ":", VD: 3A AB 26 35).',
  'Manual changes are disabled while the MQTT device is online':
    'Thiết bị ESP32 đang online — tạm khóa thao tác thủ công để tránh lệch dữ liệu với phần cứng.',
  'from must be before to': 'Ngày bắt đầu phải nhỏ hơn hoặc bằng ngày kết thúc.',
  obstacle: 'Có xe dưới barie, không thể đóng.',
  busy: 'Barie đang chuyển động, vui lòng thử lại sau.',
  full: 'Bãi đã đầy, không thể mở cổng vào.',
};

export function translateError(rawMessage, status) {
  if (!rawMessage) {
    if (status === 401) return 'Phiên đăng nhập không hợp lệ hoặc đã hết hạn.';
    if (status === 403) return 'Bạn không có quyền thực hiện thao tác này.';
    if (status === 404) return 'Không tìm thấy dữ liệu yêu cầu.';
    if (status >= 500) return 'Lỗi máy chủ Backend. Vui lòng thử lại sau.';
    return 'Yêu cầu không thành công.';
  }
  if (ERROR_MESSAGES_VI[rawMessage]) return ERROR_MESSAGES_VI[rawMessage];
  if (rawMessage.startsWith('Invalid ')) {
    const field = rawMessage.replace('Invalid ', '');
    return `Dữ liệu trường "${field}" không hợp lệ.`;
  }
  return rawMessage;
}

export function loadStoredAuth() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed?.token || !parsed?.role) return null;
    if (parsed.expiresAt && new Date(parsed.expiresAt).getTime() <= Date.now()) {
      localStorage.removeItem(STORAGE_KEY);
      return null;
    }
    return parsed;
  } catch {
    localStorage.removeItem(STORAGE_KEY);
    return null;
  }
}

export function saveStoredAuth(auth) {
  if (!auth) {
    localStorage.removeItem(STORAGE_KEY);
    return;
  }
  localStorage.setItem(STORAGE_KEY, JSON.stringify(auth));
}

function buildQuery(params = {}) {
  const entries = Object.entries(params).filter(
    ([, val]) => val !== undefined && val !== null && String(val).trim() !== ''
  );
  if (!entries.length) return '';
  const search = new URLSearchParams(
    entries.map(([k, v]) => [k, String(v).trim()])
  ).toString();
  return `?${search}`;
}

export class ApiError extends Error {
  constructor(status, rawMessage, messageVi) {
    super(messageVi);
    this.status = status;
    this.rawMessage = rawMessage;
  }
}

function maybeEmitParkingAlert(rawError, body) {
  const uidLabel = body?.uid ? ` (${body.uid})` : '';
  if (rawError === 'Unknown or locked card') {
    window.dispatchEvent(
      new CustomEvent('parking:alert', {
        detail: {
          level: 'danger',
          code: 'CARD_ERROR',
          title: 'Cảnh báo: Thẻ lạ hoặc thẻ bị khóa!',
          message: `Từ chối thao tác với thẻ${uidLabel}: thẻ chưa đăng ký trong hệ thống hoặc đang bị khóa.`,
        },
      })
    );
  } else if (rawError === 'Parking full or slot state unknown') {
    window.dispatchEvent(
      new CustomEvent('parking:alert', {
        detail: {
          level: 'warning',
          code: 'LOT_FULL',
          title: 'Cảnh báo: Bãi hết chỗ hoặc lỗi cảm biến!',
          message: `Không thể cho xe${uidLabel} vào bãi do bãi đã đầy hoặc cảm biến ô đỗ mất tín hiệu (UNKNOWN).`,
        },
      })
    );
  } else if (rawError === 'Card already has an active session') {
    window.dispatchEvent(
      new CustomEvent('parking:alert', {
        detail: {
          level: 'warning',
          code: 'ALREADY_INSIDE',
          title: 'Cảnh báo: Thẻ đang có xe trong bãi!',
          message: `Thẻ${uidLabel} hiện chưa check-out nên không thể tạo lượt vào mới.`,
        },
      })
    );
  }
}

async function request(path, { method = 'GET', body, auth = true, silent404 = false } = {}) {
  const headers = {};
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (auth) {
    const stored = loadStoredAuth();
    if (stored?.token) {
      headers.Authorization = `Bearer ${stored.token}`;
    }
  }

  let res;
  try {
    res = await fetch(`${API_BASE}/api${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(
      0,
      'Network error',
      'Không thể kết nối tới máy chủ Backend (http://localhost:3000). Hãy kiểm tra Backend đã chạy chưa.'
    );
  }

  if (res.status === 204) {
    return null;
  }

  const data = await res.json().catch(() => ({}));

  if (!res.ok) {
    const rawError = data?.error || res.statusText;
    const isTokenExpired =
      res.status === 401 &&
      auth &&
      path !== '/auth/login' &&
      rawError !== 'Invalid current password';

    if (isTokenExpired) {
      saveStoredAuth(null);
      window.dispatchEvent(
        new CustomEvent('auth:expired', {
          detail: translateError(rawError, res.status),
        })
      );
    }

    if (!silent404 && res.status === 409) {
      maybeEmitParkingAlert(rawError, body);
    }

    throw new ApiError(res.status, rawError, translateError(rawError, res.status));
  }

  return data;
}

export const api = {
  // Hệ thống & Công khai
  health: () => request('/health', { auth: false }),
  publicParking: () => request('/parking', { auth: false }),

  // Xác thực
  login: (credentials) =>
    request('/auth/login', { method: 'POST', body: credentials, auth: false }),
  logout: () => request('/auth/logout', { method: 'POST' }),
  me: () => request('/auth/me'),

  // Admin — MVP & MQTT
  adminParking: () => request('/admin/parking'),
  adminDevices: () => request('/admin/devices'),
  adminPassages: () => request('/admin/passages'),
  updateSlot: (number, state) =>
    request(`/admin/slots/${number}`, { method: 'PATCH', body: { state } }),
  adminSessions: (params) => request(`/admin/sessions${buildQuery(params)}`),
  manualCheckIn: (uid) =>
    request('/admin/sessions/check-in', { method: 'POST', body: { uid } }),
  manualCheckOut: (id) =>
    request(`/admin/sessions/${id}/check-out`, { method: 'POST' }),
  adminCustomers: () => request('/admin/customers'),
  createCustomer: (payload) =>
    request('/admin/customers', { method: 'POST', body: payload }),
  updateCustomer: (id, payload) =>
    request(`/admin/customers/${id}`, { method: 'PATCH', body: payload }),
  updateCustomerCard: (id, payload) =>
    request(`/admin/customers/${id}/card`, { method: 'PATCH', body: payload }),

  // Admin — Mở rộng (Barie, Thanh toán, Phần cứng)
  adminBarriers: () => request('/admin/barriers'),
  controlBarrier: (gate, action) =>
    request('/admin/barriers', {
      method: 'POST',
      body: { gate, action },
      silent404: true,
    }),
  getAdminPricing: () => request('/admin/pricing', { silent404: true }),
  saveAdminPricing: (payload) =>
    request('/admin/pricing', { method: 'PUT', body: payload, silent404: true }),
  getAdminInvoices: () => request('/admin/invoices', { silent404: true }),
  confirmInvoicePaid: (sessionId, payload) =>
    request(`/admin/invoices/${sessionId}/confirm`, {
      method: 'POST',
      body: payload,
      silent404: true,
    }),
  getAdminHardware: () => request('/admin/hardware', { silent404: true }),

  // Khách hàng — MVP & Thanh toán
  customerParking: () => request('/customer/parking'),
  customerSessions: () => request('/customer/sessions'),
  customerCard: () => request('/customer/card'),
  changePassword: (payload) =>
    request('/customer/change-password', { method: 'POST', body: payload }),
  getCustomerBilling: () => request('/customer/billing', { silent404: true }),
  notifyCustomerQrTransfer: (sessionId, payload) =>
    request(`/customer/billing/${sessionId}/notify`, {
      method: 'POST',
      body: payload,
      silent404: true,
    }),
};
