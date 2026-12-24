import { SLOT_STATE_META, formatDateTime } from '../utils/format';

const NEXT_STATES = ['free', 'occupied', 'unknown'];

// 9 ô minh họa cố định cho hàng A (ô 4), hàng B (4 ô) và hàng C (4 ô).
// 3 ô đầu hàng A (A1, A2, A3) luôn lấy dữ liệu cảm biến thật từ backend/ESP32.
const MOCK_SLOTS = [
  { code: 'A4', row: 'A', state: 'occupied' },
  { code: 'B1', row: 'B', state: 'occupied' },
  { code: 'B2', row: 'B', state: 'free' },
  { code: 'B3', row: 'B', state: 'occupied' },
  { code: 'B4', row: 'B', state: 'free' },
  { code: 'C1', row: 'C', state: 'free' },
  { code: 'C2', row: 'C', state: 'occupied' },
  { code: 'C3', row: 'C', state: 'free' },
  { code: 'C4', row: 'C', state: 'occupied' },
];

export function buildDisplaySlots(slots = []) {
  const realSlots = [1, 2, 3].map((num) => {
    const found = slots.find((s) => Number(s.number) === num);
    const state = SLOT_STATE_META[found?.state] ? found.state : 'unknown';
    return {
      code: `A${num}`,
      row: 'A',
      number: num,
      isReal: true,
      state,
      updated_at: found?.updated_at || null,
    };
  });

  const mockSlots = MOCK_SLOTS.map((item) => ({
    ...item,
    number: null,
    isReal: false,
    updated_at: null,
  }));

  return [...realSlots, ...mockSlots];
}

// Chỉ đếm các ô có cảm biến thật; 9 ô minh họa chỉ để vẽ sơ đồ.
export function summarizeDisplaySlots(slots = []) {
  const all = buildDisplaySlots(slots).filter((s) => s.isReal);
  return {
    total: all.length,
    free: all.filter((s) => s.state === 'free').length,
    occupied: all.filter((s) => s.state === 'occupied').length,
    unknown: all.filter((s) => s.state === 'unknown').length,
  };
}

function TopDownCarIcon() {
  return (
    <svg viewBox="0 0 40 68" className="stall-car-svg" aria-hidden="true">
      <rect x="6" y="4" width="28" height="60" rx="9" fill="currentColor" opacity="0.24" />
      <rect
        x="8"
        y="6"
        width="24"
        height="56"
        rx="8"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.2"
      />
      <path
        d="M12 20 Q20 15 28 20 L26.5 29 Q20 27 13.5 29 Z"
        fill="currentColor"
        opacity="0.9"
      />
      <path
        d="M13.5 46 Q20 48 26.5 46 L27.5 52 Q20 55 12.5 52 Z"
        fill="currentColor"
        opacity="0.72"
      />
      <rect x="13" y="31" width="14" height="13" rx="3" fill="currentColor" opacity="0.25" />
    </svg>
  );
}

export default function ParkingMap({
  slots = [],
  editable = false,
  updatingSlot = null,
  onChangeSlotState,
}) {
  const allSlots = buildDisplaySlots(slots);
  const rows = ['A', 'B', 'C'].map((rowKey) => ({
    rowKey,
    items: allSlots.filter((s) => s.row === rowKey),
  }));

  return (
    <div className="parking-lot-wrapper">
      <div className="parking-legend parking-legend-top">
        <span className="legend-item">
          <i className="legend-dot dot-free" /> Trống
        </span>
        <span className="legend-item">
          <i className="legend-dot dot-occupied" /> Có xe
        </span>
        <span className="legend-item">
          <i className="legend-dot dot-unknown" /> Không xác định
        </span>
        <span className="legend-item">Chỉ A1–A3 có cảm biến, các ô khác là minh họa</span>
      </div>

      <div className="parking-rows">
        {rows.map(({ rowKey, items }) => (
          <div key={rowKey} className="parking-row-line">
            <span className="parking-row-label">{rowKey}</span>
            <div className="parking-row-grid">
              {items.map((slot) => {
                const stateKey = SLOT_STATE_META[slot.state] ? slot.state : 'unknown';
                const meta = SLOT_STATE_META[stateKey];
                const isUpdating = slot.isReal && updatingSlot === slot.number;
                const tooltip = slot.isReal
                  ? `${slot.code} — ${meta.label}${
                      slot.updated_at ? ` (${formatDateTime(slot.updated_at)})` : ''
                    }`
                  : `${slot.code} — ${meta.label}`;

                return (
                  <div
                    key={slot.code}
                    className={`parking-stall stall-${meta.tone} ${
                      slot.isReal ? 'stall-real' : 'stall-mock'
                    }`}
                    title={tooltip}
                  >
                    <span className="stall-code">{slot.code}</span>

                    <div className="stall-visual" aria-hidden="true">
                      {stateKey === 'occupied' && <TopDownCarIcon />}
                      {stateKey === 'unknown' && (
                        <span className="stall-unknown-mark">?</span>
                      )}
                    </div>

                    {editable && slot.isReal && onChangeSlotState && (
                      <div className="stall-sim-bar">
                        {NEXT_STATES.map((st) => (
                          <button
                            key={st}
                            type="button"
                            disabled={isUpdating || stateKey === st}
                            className={`stall-sim-btn ${stateKey === st ? 'active' : ''}`}
                            onClick={() => onChangeSlotState(slot.number, st)}
                            title={SLOT_STATE_META[st].label}
                          >
                            {st === 'free' ? 'T' : st === 'occupied' ? 'X' : '?'}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
