import { useCallback, useEffect, useState } from 'react';
import { api } from '../../api/client';
import ParkingMap, { summarizeDisplaySlots } from '../../components/ParkingMap';
import { useRealtime } from '../../context/RealtimeContext';
import {
  GATE_LABELS,
  computeAvailableEntries,
  formatDateTime,
  getScanOutcomeMeta,
} from '../../utils/format';

function KpiIcon({ type }) {
  const props = {
    width: 22,
    height: 22,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.9,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
    'aria-hidden': true,
  };

  if (type === 'total') {
    return (
      <svg {...props}>
        <rect x="3" y="3" width="7.5" height="7.5" rx="1.5" />
        <rect x="13.5" y="3" width="7.5" height="7.5" rx="1.5" />
        <rect x="3" y="13.5" width="7.5" height="7.5" rx="1.5" />
        <rect x="13.5" y="13.5" width="7.5" height="7.5" rx="1.5" />
      </svg>
    );
  }
  if (type === 'free') {
    return (
      <svg {...props}>
        <circle cx="12" cy="12" r="9" />
        <path d="M8.5 12.5l2.3 2.3 4.7-5.3" />
      </svg>
    );
  }
  if (type === 'occupied') {
    return (
      <svg {...props}>
        <path d="M5 17h14v-5l-2-5H7l-2 5v5z" />
        <circle cx="7.5" cy="17.5" r="1.5" />
        <circle cx="16.5" cy="17.5" r="1.5" />
        <path d="M5 12h14" />
      </svg>
    );
  }
  return (
    <svg {...props}>
      <circle cx="12" cy="12" r="9" />
      <path d="M9.6 9.5a2.5 2.5 0 0 1 4.8.8c0 1.6-2.4 2-2.4 3.4" />
      <circle cx="12" cy="17" r="0.6" fill="currentColor" />
    </svg>
  );
}

export default function AdminParkingPage() {
  const { simulateRealtimeEvent } = useRealtime();

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [simMode, setSimMode] = useState(false);
  const [updatingSlot, setUpdatingSlot] = useState(null);
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [lastFetchedAt, setLastFetchedAt] = useState(null);

  // Điều khiển Barie thủ công
  const [barriers, setBarriers] = useState({ in: { state: 'unknown' }, out: { state: 'unknown' } });
  const [barrierBusy, setBarrierBusy] = useState(null);
  const [barrierError, setBarrierError] = useState('');
  const [showAlertTests, setShowAlertTests] = useState(false);

  const fetchParking = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const res = await api.adminParking();
      setData(res);
      setError('');
      setLastFetchedAt(new Date().toISOString());
    } catch (err) {
      setError(err.message || 'Không thể tải trạng thái bãi đỗ.');
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchParking(false);
  }, [fetchParking]);

  // Đồng bộ tức thì khi nhận gói tin WebSocket Realtime
  useEffect(() => {
    const onRealtime = () => fetchParking(true);
    window.addEventListener('realtime:message', onRealtime);
    return () => window.removeEventListener('realtime:message', onRealtime);
  }, [fetchParking]);

  useEffect(() => {
    if (!autoRefresh) return undefined;
    const timer = setInterval(() => fetchParking(true), 8000);
    return () => clearInterval(timer);
  }, [autoRefresh, fetchParking]);

  const fetchBarriers = useCallback(async () => {
    try {
      const res = await api.adminBarriers();
      setBarriers(Object.fromEntries((res.items || []).map(item => [item.gate,
        { state: item.state, updatedAt: item.updated_at }])));
    } catch (err) { setError(err.message || 'Không thể tải trạng thái barie.'); }
  }, []);

  useEffect(() => {
    fetchBarriers();
    const onRealtime = (event) => {
      if (event.detail?.type === 'barrier:state') fetchBarriers();
    };
    window.addEventListener('realtime:message', onRealtime);
    const timer = setInterval(fetchBarriers, 8000);
    return () => { window.removeEventListener('realtime:message', onRealtime); clearInterval(timer); };
  }, [fetchBarriers]);

  // Lỗi barie để riêng với `error`, vì `error` bị xóa mỗi lần có tin realtime
  useEffect(() => {
    if (!barrierError) return undefined;
    const timer = setTimeout(() => setBarrierError(''), 5000);
    return () => clearTimeout(timer);
  }, [barrierError]);

  const handleChangeSlotState = async (number, state) => {
    setUpdatingSlot(number);
    setError('');
    try {
      await api.updateSlot(number, state);
      await fetchParking(true);
    } catch (err) {
      setError(err.message || 'Cập nhật trạng thái ô đỗ thất bại.');
    } finally {
      setUpdatingSlot(null);
    }
  };

  const handleBarrierCommand = async (gate, action) => {
    const key = `${gate}:${action}`;
    setBarrierBusy(key);
    setBarrierError('');
    try {
      await api.controlBarrier(gate, action);
      await fetchBarriers();
    } catch (err) {
      setBarrierError(err.message || 'Thiết bị không xác nhận lệnh barie.');
    } finally { setBarrierBusy(null); }
  };

  const available = computeAvailableEntries(data);
  const total = data?.total ?? 3;
  const displayStats = data ? summarizeDisplaySlots(data.slots) : null;
  const deviceOnline = data?.deviceStatus === 'online';
  const deviceOffline = data?.deviceStatus === 'offline';
  const isFull = available !== null && available <= 0;

  return (
    <div className="page-container parking-dashboard">
      <div className="parking-toolbar">
        <div className="toolbar-meta">
          {data && deviceOffline ? (
            <div
              className="inline-offline-notice"
              title={
                data.lastDeviceSeenAt
                  ? `ESP32 đang OFFLINE (nhận tin cuối lúc ${formatDateTime(data.lastDeviceSeenAt)})`
                  : 'ESP32 đang ở trạng thái OFFLINE'
              }
            >
              <i className="chip-dot" aria-hidden="true" />
              <span>
                <strong>Mất kết nối thiết bị</strong>
                {data.lastDeviceSeenAt
                  ? ` · Tin cuối ${formatDateTime(data.lastDeviceSeenAt)}`
                  : ''}
              </span>
            </div>
          ) : (
            lastFetchedAt && (
              <span className="muted-text">
                Cập nhật: {formatDateTime(lastFetchedAt)}
              </span>
            )
          )}
        </div>
        <div className="toolbar-actions">
          <label className="checkbox-inline parking-control-pill">
            <input
              type="checkbox"
              checked={autoRefresh}
              onChange={(e) => setAutoRefresh(e.target.checked)}
            />
            <span>Tự làm mới (8s)</span>
          </label>
          <button
            type="button"
            className="btn btn-soft parking-refresh-btn"
            onClick={() => fetchParking(false)}
            disabled={loading}
          >
            {loading ? 'Đang tải...' : '↻ Làm mới'}
          </button>
        </div>
      </div>

      {error && <div className="notice-banner notice-danger">{error}</div>}

      {data && isFull && (
        <div className="notice-banner notice-warning">
          <strong>Bãi đã đầy:</strong> Đạt sức chứa tối đa ({data.activeVehicles}/{total}).
        </div>
      )}

      {/* Hàng thẻ số ô đỗ */}
      <section className="parking-kpi-cards" aria-label="Thống kê số ô đỗ">
        <div className="kpi-tile">
          <div className="kpi-tile-icon kpi-icon-total">
            <KpiIcon type="total" />
          </div>
          <div className="kpi-tile-body">
            <strong className="kpi-tile-value">
              {data?.free != null ? `${data.free}/${data.total}` : '—'}
            </strong>
            <span className="kpi-tile-label">Chỗ còn nhận xe</span>
          </div>
        </div>

        <div className="kpi-tile">
          <div className="kpi-tile-icon kpi-icon-free">
            <KpiIcon type="free" />
          </div>
          <div className="kpi-tile-body">
            <strong className="kpi-tile-value">
              {displayStats ? displayStats.free : '—'}
            </strong>
            <span className="kpi-tile-label">Ô đỗ trống</span>
          </div>
        </div>

        <div className="kpi-tile">
          <div className="kpi-tile-icon kpi-icon-occupied">
            <KpiIcon type="occupied" />
          </div>
          <div className="kpi-tile-body">
            <strong className="kpi-tile-value">
              {displayStats ? displayStats.occupied : '—'}
            </strong>
            <span className="kpi-tile-label">Ô có xe</span>
          </div>
        </div>

        <div className="kpi-tile">
          <div className="kpi-tile-icon kpi-icon-unknown">
            <KpiIcon type="unknown" />
          </div>
          <div className="kpi-tile-body">
            <strong className="kpi-tile-value">
              {displayStats ? displayStats.unknown : '—'}
            </strong>
            <span className="kpi-tile-label">Ô không xác định</span>
          </div>
        </div>
      </section>

      {/* Khối 2 cột: Dưới trái (to) Khu đỗ xe — Dưới phải (nhỏ) Điều khiển barie */}
      <div className="parking-main-grid">
        <section className="parking-panel">
          <div className="parking-panel-header">
            <h2>Khu đỗ xe</h2>
            {deviceOnline ? (
              <span className="live-pill">
                <i className="live-dot" aria-hidden="true" />
                Trực tiếp
              </span>
            ) : (
              <label className="checkbox-inline parking-control-pill">
                <input
                  type="checkbox"
                  checked={simMode}
                  onChange={(e) => setSimMode(e.target.checked)}
                />
                <span>Mô phỏng</span>
              </label>
            )}
          </div>

          <div className="parking-panel-body">
            <ParkingMap
              slots={data?.slots || []}
              editable={simMode && !deviceOnline}
              updatingSlot={updatingSlot}
              onChangeSlotState={handleChangeSlotState}
            />
          </div>
        </section>

        <section className="parking-panel barrier-panel">
          <div className="parking-panel-header">
            <h2>Điều khiển Barie</h2>
          </div>

          {barrierError && <div className="notice-banner notice-danger">{barrierError}</div>}

          <div className="barrier-control-panel">
            {[
              { code: 'in', title: 'Cổng vào' },
              { code: 'out', title: 'Cổng ra' },
            ].map((g) => {
              return (
                <div key={g.code} className="barrier-box">
                  <div className="barrier-box-header">
                    <div className="barrier-title">{g.title}</div>
                  </div>

                  <div className="barrier-btn-grid">
                    <button
                      type="button"
                      className="btn btn-soft btn-small"
                      disabled={!deviceOnline || !['open', 'wait_close'].includes(barriers[g.code]?.state) || Boolean(barrierBusy)}
                      onClick={() => handleBarrierCommand(g.code, 'close')}
                    >
                      {barrierBusy === `${g.code}:close` ? 'Đang đóng...' : 'Đóng barie'}
                    </button>
                    <button
                      type="button"
                      className="btn btn-accent btn-small"
                      disabled={!deviceOnline || barriers[g.code]?.state !== 'closed' || Boolean(barrierBusy)}
                      onClick={() => handleBarrierCommand(g.code, 'open')}
                    >
                      {barrierBusy === `${g.code}:open` ? 'Đang mở...' : 'Mở barie'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Thu gọn kiểm thử cảnh báo Realtime */}
          <div className="sim-alert-box">
            <button
              type="button"
              className="sim-alert-toggle"
              onClick={() => setShowAlertTests((v) => !v)}
              aria-expanded={showAlertTests}
            >
              <span>Kiểm thử cảnh báo</span>
              <span className="sim-alert-chevron" aria-hidden="true">
                {showAlertTests ? '▴' : '▾'}
              </span>
            </button>
            {showAlertTests && (
              <div className="btn-row sim-alert-actions">
                <button
                  type="button"
                  className="btn-mini-pill"
                  onClick={() => simulateRealtimeEvent('unknown_card')}
                >
                  Báo thẻ lạ
                </button>
                <button
                  type="button"
                  className="btn-mini-pill"
                  onClick={() => simulateRealtimeEvent('locked_card')}
                >
                  Thẻ bị khóa
                </button>
                <button
                  type="button"
                  className="btn-mini-pill"
                  onClick={() => simulateRealtimeEvent('full')}
                >
                  Báo hết chỗ
                </button>
                <button
                  type="button"
                  className="btn-mini-pill"
                  onClick={() => simulateRealtimeEvent('device_offline')}
                >
                  ESP32 mất kết nối
                </button>
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Log quét thẻ mới nhất */}
      <section className="parking-panel">
        <div className="parking-panel-header">
          <h2>Lịch sử quét thẻ gần đây</h2>
        </div>

        <div className="table-responsive">
          <table className="data-table">
            <thead>
              <tr>
                <th>#</th>
                <th>Thời gian</th>
                <th>Mã thẻ (UID)</th>
                <th>Cổng</th>
                <th>Kết quả</th>
              </tr>
            </thead>
            <tbody>
              {data?.recentScans?.length ? (
                data.recentScans.map((scan) => {
                  const meta = getScanOutcomeMeta(scan.outcome, scan.reason);
                  return (
                    <tr key={scan.id}>
                      <td>#{scan.id}</td>
                      <td>{formatDateTime(scan.scanned_at)}</td>
                      <td>
                        <code className="uid-code">{scan.uid || '(Mở tay)'}</code>
                      </td>
                      <td>{GATE_LABELS[scan.gate] || scan.gate}</td>
                      <td>
                        <span className={`badge badge-${meta.tone}`}>{meta.label}</span>
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan={5} className="empty-cell">
                    {loading ? 'Đang tải dữ liệu...' : 'Chưa có lượt quét thẻ nào.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
