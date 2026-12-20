import { SLOT_STATE_META, formatDateTime } from '../utils/format';

const NEXT_STATES = ['free', 'occupied', 'unknown'];

export default function ParkingMap({
  slots = [],
  editable = false,
  updatingSlot = null,
  onChangeSlotState,
}) {
  // Đảm bảo luôn hiển thị đủ 3 ô (1, 2, 3) theo hợp đồng docs/mqtt-topics.md
  const normalizedSlots = [1, 2, 3].map((num) => {
    const found = slots.find((s) => Number(s.number) === num);
    return (
      found || {
        number: num,
        state: 'unknown',
        updated_at: null,
      }
    );
  });

  return (
    <div className="parking-lot-wrapper">
      <div className="parking-lane-label">Làn xe nội bộ — Khu đỗ 3 ô (Cảm biến IR)</div>

      <div className="parking-grid">
        {normalizedSlots.map((slot) => {
          const stateKey = SLOT_STATE_META[slot.state] ? slot.state : 'unknown';
          const meta = SLOT_STATE_META[stateKey];
          const isUpdating = updatingSlot === slot.number;

          return (
            <div key={slot.number} className={`parking-bay tone-${meta.tone}`}>
              <div className="parking-bay-header">
                <span className="bay-number">Ô {slot.number}</span>
                <span className={`status-pill pill-${meta.tone}`}>{meta.label}</span>
              </div>

              <div className="parking-bay-visual" aria-hidden="true">
                {stateKey === 'occupied' && (
                  <svg viewBox="0 0 64 36" className="car-svg">
                    <rect x="6" y="12" width="52" height="16" rx="5" fill="currentColor" />
                    <path
                      d="M16 12 L22 4 H42 L48 12 Z"
                      fill="currentColor"
                      opacity="0.85"
                    />
                    <circle cx="17" cy="28" r="5" fill="#1e293b" />
                    <circle cx="47" cy="28" r="5" fill="#1e293b" />
                  </svg>
                )}
                {stateKey === 'free' && <span className="bay-mark-free">P</span>}
                {stateKey === 'unknown' && <span className="bay-mark-unknown">?</span>}
              </div>

              <div className="parking-bay-meta">
                <div className="bay-sublabel">{meta.sublabel}</div>
                <div className="bay-updated">
                  Cập nhật: {formatDateTime(slot.updated_at)}
                </div>
              </div>

              {editable && onChangeSlotState && (
                <div className="bay-sim-actions">
                  <span className="bay-sim-caption">Giả lập cảm biến (MVP):</span>
                  <div className="bay-sim-buttons">
                    {NEXT_STATES.map((st) => (
                      <button
                        key={st}
                        type="button"
                        disabled={isUpdating || stateKey === st}
                        className={`btn-mini ${stateKey === st ? 'active' : ''}`}
                        onClick={() => onChangeSlotState(slot.number, st)}
                      >
                        {SLOT_STATE_META[st].label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      <div className="parking-legend">
        <span className="legend-item">
          <i className="legend-dot dot-free" /> Trống (free)
        </span>
        <span className="legend-item">
          <i className="legend-dot dot-occupied" /> Có xe (occupied)
        </span>
        <span className="legend-item">
          <i className="legend-dot dot-unknown" /> Không xác định / Thiết bị offline (unknown)
        </span>
      </div>
    </div>
  );
}
