import { useCallback, useEffect, useState } from 'react';
import { api } from '../../api/client';
import ParkingMap from '../../components/ParkingMap';
import {
  computeAvailableEntries,
  formatDateTime,
  formatDuration,
} from '../../utils/format';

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
  const total = data?.total ?? 3;
  const isInside = data?.myVehicle === 'inside';

  return (
    <div className="page-container">
      <div className="toolbar-row">
        <div className="toolbar-meta">
          {lastFetchedAt && (
            <span className="muted-text">
              Cập nhật lần cuối: {formatDateTime(lastFetchedAt)}
            </span>
          )}
        </div>
        <div className="toolbar-actions">
          <label className="checkbox-inline">
            <input
              type="checkbox"
              checked={autoRefresh}
              onChange={(e) => setAutoRefresh(e.target.checked)}
            />
            <span>Tự làm mới (8s)</span>
          </label>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => fetchParking(false)}
            disabled={loading}
          >
            {loading ? 'Đang tải...' : '↻ Làm mới'}
          </button>
        </div>
      </div>

      {error && <div className="notice-banner notice-danger">{error}</div>}

      {/* Trạng thái xe của chính khách hàng */}
      <section
        className={`vehicle-banner ${
          isInside ? 'vehicle-inside' : 'vehicle-outside'
        }`}
      >
        <div className="vehicle-banner-icon" aria-hidden="true">
          {isInside ? '🚗' : '🛣️'}
        </div>
        <div className="vehicle-banner-body">
          <div className="vehicle-banner-label">Trạng thái xe của bạn</div>
          <div className="vehicle-banner-status">
            {!data
              ? 'Đang kiểm tra...'
              : isInside
              ? 'Đang đỗ TRONG BÃI'
              : 'Đang ở NGOÀI BÃI'}
          </div>
          {isInside && data?.activeSession && (
            <div className="vehicle-banner-meta">
              Giờ vào: <strong>{formatDateTime(data.activeSession.checked_in_at)}</strong> •
              Đã gửi: <strong>{formatDuration(data.activeSession.checked_in_at)}</strong>
            </div>
          )}
          {!isInside && data && (
            <div className="vehicle-banner-meta">
              {available > 0
                ? `Bãi hiện còn nhận ${available} xe. Bạn có thể quẹt thẻ RFID tại cổng vào.`
                : 'Bãi hiện đã hết chỗ nhận xe mới.'}
            </div>
          )}
        </div>
      </section>

      {/* Thống kê số chỗ trống */}
      <div className="stats-grid stats-grid-3">
        <div className={`stat-card ${available <= 0 ? 'stat-danger' : 'stat-primary'}`}>
          <span className="stat-label">Chỗ trống còn nhận</span>
          <strong className="stat-value">
            {data ? `${available} / ${total}` : '—'}
          </strong>
          <span className="stat-note">Số xe còn có thể vào cổng</span>
        </div>

        <div className="stat-card stat-success">
          <span className="stat-label">Ô đỗ đang trống</span>
          <strong className="stat-value">
            {data ? `${data.free} / ${total}` : '—'}
          </strong>
          <span className="stat-note">Theo cảm biến hồng ngoại tại ô</span>
        </div>

        <div className="stat-card stat-occupied">
          <span className="stat-label">Ô đỗ đã có xe</span>
          <strong className="stat-value">
            {data ? `${data.occupied} / ${total}` : '—'}
          </strong>
          <span className="stat-note">
            {data?.unknown > 0
              ? `${data.unknown} ô chưa xác định tín hiệu`
              : 'Tất cả cảm biến hoạt động'}
          </span>
        </div>
      </div>

      {/* Sơ đồ bãi đỗ */}
      <section className="card">
        <div className="card-header-row">
          <div>
            <h2>Sơ đồ vị trí ô đỗ trong bãi</h2>
            <p className="card-subtitle">
              Quan sát ô màu xanh lá để chọn vị trí đỗ nhanh khi xe vào bãi.
            </p>
          </div>
        </div>

        <ParkingMap slots={data?.slots || []} />
      </section>
    </div>
  );
}
