export function formatDateTime(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export function formatDuration(startIso, endIso) {
  if (!startIso) return '—';
  const start = new Date(startIso).getTime();
  const end = endIso ? new Date(endIso).getTime() : Date.now();
  if (Number.isNaN(start) || Number.isNaN(end) || end < start) return '—';

  const totalSec = Math.floor((end - start) / 1000);
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);

  if (days > 0) return `${days} ngày ${hours} giờ`;
  if (hours > 0) return `${hours} giờ ${mins} phút`;
  if (mins > 0) return `${mins} phút`;
  return `${totalSec} giây`;
}

export const SLOT_STATE_META = {
  free: {
    label: 'Trống',
    sublabel: 'Cảm biến IR: không có xe',
    tone: 'free',
  },
  occupied: {
    label: 'Có xe',
    sublabel: 'Cảm biến IR: phát hiện xe',
    tone: 'occupied',
  },
  unknown: {
    label: 'Không xác định',
    sublabel: 'Chưa có dữ liệu / Thiết bị offline',
    tone: 'unknown',
  },
};

export const GATE_LABELS = {
  in: 'Cổng vào',
  out: 'Cổng ra',
  unknown: 'Chưa rõ cổng',
};

// Map kết quả quét thẻ khớp cả Backend MVP (accepted) lẫn hợp đồng docs/mqtt-topics.md
export function getScanOutcomeMeta(outcome, reason) {
  const key = String(reason || outcome || '').toLowerCase();
  switch (key) {
    case 'accepted':
    case 'granted':
    case 'ok':
      return { label: 'Cho phép (Mở barie)', tone: 'success' };
    case 'state_mismatch':
      return {
        label: 'Mở cổng ra (Cảnh báo lệch trạng thái)',
        tone: 'warning',
      };
    case 'already_inside':
      return { label: 'Từ chối: Thẻ đang trong bãi', tone: 'danger' };
    case 'full':
      return { label: 'Từ chối: Bãi đã đầy', tone: 'danger' };
    case 'unknown_card':
      return { label: 'Từ chối: Thẻ lạ', tone: 'danger' };
    case 'locked':
    case 'locked_card':
      return { label: 'Từ chối: Thẻ bị khóa', tone: 'danger' };
    case 'denied':
    case 'rejected':
      return { label: 'Từ chối', tone: 'danger' };
    default:
      return { label: outcome || 'Không rõ', tone: 'neutral' };
  }
}

/**
 * Tính số chỗ còn nhận thêm dựa trên ràng buộc docs/mqtt-topics.md mục 3.4:
 * - Khi đang dùng dữ liệu MQTT (`countSource === 'mqtt-summary'`), dùng trực tiếp `free`
 *   từ `lot/summary` (trả về `null` nếu thiết bị đang offline / quá hạn heartbeat).
 * - Khi ở chế độ mẫu, tính `total - activeVehicles`.
 */
export function computeAvailableEntries(parking) {
  if (!parking) return null;
  if (parking.countSource === 'mqtt-summary') {
    return typeof parking.free === 'number' ? parking.free : null;
  }
  if (typeof parking.inside === 'number' && typeof parking.capacity === 'number') {
    return Math.max(0, parking.capacity - parking.inside);
  }
  if (typeof parking.activeVehicles !== 'number') return null;
  const total = Number(parking.total ?? 3);
  return Math.max(0, total - parking.activeVehicles);
}

/**
 * Đếm số ô đỗ đang báo trạng thái `free` từ cảm biến IR, tách biệt với
 * `parking.free` (số chỗ còn nhận theo `lot/summary` khi MQTT hoạt động).
 */
export function countFreeSlots(parking) {
  if (!parking) return null;
  if (Array.isArray(parking.slots)) {
    return parking.slots.filter((slot) => slot.state === 'free').length;
  }
  return typeof parking.free === 'number' ? parking.free : null;
}
