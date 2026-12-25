import { useCallback, useEffect, useState } from 'react';
import { api } from '../../api/client';
import ParkingMap, { summarizeDisplaySlots } from '../../components/ParkingMap';
import {
  computeAvailableEntries,
  formatDateTime,
  formatDuration,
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

export default function CustomerParkingPage() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [lastFetchedAt, setLastFetchedAt] = useState(null);

  const fetchParking = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const res = await api.customerParking();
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

  const available = computeAvailableEntries(data);
  const displayStats = data ? summarizeDisplaySlots(data.slots) : null;
  const deviceOffline = data?.deviceStatus === 'offline';
  const isInside = data?.myVehicle === 'inside';

  return (
    <div className="page-container parking-dashboard">
      <div className="parking-toolbar">
        <div className="toolbar-meta">
          {data && deviceOffline ? (
            <div className="inline-offline-notice">
              <i className="chip-dot" aria-hidden="true" />
              <span>
                <strong>Mất kết nối thiết bị</strong>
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

      {/* Khối 2 cột: Dưới trái (to) Khu đỗ xe — Dưới phải (nhỏ) Trạng thái xe của bạn */}
      <div className="parking-main-grid">
        <section className="parking-panel">
          <div className="parking-panel-header">
            <h2>Khu đỗ xe</h2>
          </div>

          <div className="parking-panel-body">
            <ParkingMap slots={data?.slots || []} />
          </div>
        </section>

        <section className="parking-panel vehicle-status-panel">
          <div className="parking-panel-header">
            <h2>Trạng thái xe của bạn</h2>
            <span
              className={`gate-pill ${
                !data
                  ? 'gate-pill-neutral'
                  : isInside
                  ? 'gate-pill-inside'
                  : 'gate-pill-neutral'
              }`}
            >
              {!data ? 'Đang tải' : isInside ? 'Trong bãi' : 'Ngoài bãi'}
            </span>
          </div>

          <div className="vehicle-ring-stage">
            <div
              className={`vehicle-ring ${
                !data
                  ? 'ring-neutral'
                  : isInside
                  ? 'ring-inside'
                  : 'ring-outside'
              }`}
            >
              <div className="vehicle-ring-inner">
                <svg
                  className="vehicle-ring-icon"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.75"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M5 17h14v-5l-2-5H7l-2 5v5z" />
                  <circle cx="7.5" cy="17.5" r="1.5" />
                  <circle cx="16.5" cy="17.5" r="1.5" />
                  <path d="M5 12h14" />
                </svg>
                <div className="vehicle-ring-title">
                  {!data ? '...' : isInside ? 'Trong bãi' : 'Ngoài bãi'}
                </div>
              </div>
            </div>
          </div>

          <div className="vehicle-detail-list">
            {isInside && data?.activeSession ? (
              <>
                <div className="vehicle-detail-row">
                  <span>Giờ vào cổng</span>
                  <strong>{formatDateTime(data.activeSession.checked_in_at)}</strong>
                </div>
                <div className="vehicle-detail-row">
                  <span>Thời gian đã gửi</span>
                  <strong>{formatDuration(data.activeSession.checked_in_at)}</strong>
                </div>
              </>
            ) : (
              <div className="vehicle-detail-row">
                <span>Tình trạng bãi</span>
                <strong>
                  {available === null
                    ? 'Chưa xác định'
                    : available > 0
                    ? `Còn nhận ${available} xe`
                    : 'Hết chỗ'}
                </strong>
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
