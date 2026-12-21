import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../../api/client';
import ParkingMap from '../../components/ParkingMap';
import { useRealtime } from '../../context/RealtimeContext';
import { loadBarrierState, saveBarrierState } from '../../utils/billingStore';
import {
  GATE_LABELS,
  computeAvailableEntries,
  countFreeSlots,
  formatDateTime,
  getScanOutcomeMeta,
} from '../../utils/format';

export default function AdminParkingPage() {
  const { wsState, simulateRealtimeEvent } = useRealtime();

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [simMode, setSimMode] = useState(false);
  const [updatingSlot, setUpdatingSlot] = useState(null);
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [lastFetchedAt, setLastFetchedAt] = useState(null);

  // Điều khiển Barie thủ công
  const [barriers, setBarriers] = useState(() => loadBarrierState());
  const [barrierBusy, setBarrierBusy] = useState(null);
  const [barrierNotice, setBarrierNotice] = useState('');
  const autoCloseTimersRef = useRef({});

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

  useEffect(() => {
    const timers = autoCloseTimersRef.current;
    return () => {
      Object.values(timers).forEach((t) => clearTimeout(t));
    };
  }, []);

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

  const updateLocalBarrier = useCallback((gate, nextState) => {
    setBarriers((prev) => {
      const next = {
        ...prev,
        [gate]: { state: nextState, updatedAt: new Date().toISOString() },
      };
      saveBarrierState(next);
      return next;
    });
  }, []);

  const handleBarrierCommand = async (gate, action) => {
    const key = `${gate}:${action}`;
    setBarrierBusy(key);
    setBarrierNotice('');
    setError('');

    let syncedWithBackend = true;
    try {
      await api.controlBarrier(gate, action);
    } catch (err) {
      if (err.status === 404) {
        syncedWithBackend = false;
      } else {
        setError(err.message || 'Gửi lệnh điều khiển barie thất bại.');
        setBarrierBusy(null);
        return;
      }
    }

    const nextState = action === 'open' ? 'open' : 'closed';
    updateLocalBarrier(gate, nextState);

    if (autoCloseTimersRef.current[gate]) {
      clearTimeout(autoCloseTimersRef.current[gate]);
    }
    if (action === 'open') {
      // Khớp cơ chế NO_CAR_CLOSE_MS = 10000ms của firmware ESP32: tự đóng sau 10s nếu chưa đóng tay
      autoCloseTimersRef.current[gate] = setTimeout(() => {
        updateLocalBarrier(gate, 'closed');
      }, 10000);
    }

    const gateName = gate === 'in' ? 'Cổng vào' : 'Cổng ra';
    const actionName = action === 'open' ? 'MỞ' : 'ĐÓNG';
    setBarrierNotice(
      syncedWithBackend
        ? `Đã gửi lệnh ${actionName} barie ${gateName} xuống thiết bị.`
        : `Đã ${actionName} barie ${gateName} (chế độ mô phỏng UI — tự đóng sau 10s theo chuẩn firmware; sẵn sàng ghép MQTT chiều xuống).`
    );
    setBarrierBusy(null);
  };

  const available = computeAvailableEntries(data);
  const freeSlots = countFreeSlots(data);
  const total = data?.total ?? 3;
  const deviceOnline = data?.deviceStatus === 'online';
  const deviceOffline = data?.deviceStatus === 'offline';
  const isFull = available !== null && available <= 0;

  return (
    <div className="page-container">
      <div className="toolbar-row">
        <div className="toolbar-meta">
          <span
            className={`badge ${
              deviceOnline
                ? 'badge-success'
                : deviceOffline
                ? 'badge-danger'
                : 'badge-neutral'
            }`}
          >
            {deviceOnline
              ? '● ESP32 Online (MQTT)'
              : deviceOffline
              ? '○ ESP32 Offline'
              : '◌ Chế độ mẫu (chưa thấy ESP32)'}
          </span>
          <span
            className={`badge ${
              wsState === 'connected' ? 'badge-success' : 'badge-neutral'
            }`}
          >
            {wsState === 'connected'
              ? '● WebSocket Realtime'
              : '◌ Đồng bộ Polling (8s)'}
          </span>
          {lastFetchedAt && (
            <span className="muted-text">
              Cập nhật: {formatDateTime(lastFetchedAt)}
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
      {barrierNotice && (
        <div className="notice-banner notice-info">{barrierNotice}</div>
      )}

      {data && deviceOffline && (
        <div className="notice-banner notice-danger">
          <strong>Mất kết nối thiết bị:</strong> ESP32 đang ở trạng thái{' '}
          <code>OFFLINE</code>
          {data.lastDeviceSeenAt
            ? ` (nhận tin cuối lúc ${formatDateTime(data.lastDeviceSeenAt)})`
            : ''}
          . Số chỗ trống và trạng thái các ô đỗ tạm thời không xác định.
        </div>
      )}

      {data && isFull && (
        <div className="notice-banner notice-warning">
          <strong>Cảnh báo bãi đầy:</strong> Số xe đang trong bãi đã đạt sức chứa tối đa (
          {data.activeVehicles}/{total}). Cổng vào sẽ từ chối lượt vào mới.
        </div>
      )}

      {data && data.unknown > 0 && !deviceOffline && (
        <div className="notice-banner notice-info">
          <strong>Lưu ý cảm biến:</strong> Có {data.unknown} ô đỗ ở trạng thái{' '}
          <code>UNKNOWN</code> (chưa có dữ liệu cảm biến hoặc thiết bị ESP32 đang offline theo
          Last Will).
        </div>
      )}

      {/* Thống kê tổng quan */}
      <div className="stats-grid">
        <div className={`stat-card ${isFull ? 'stat-danger' : 'stat-primary'}`}>
          <span className="stat-label">Chỗ trống còn nhận / Tổng</span>
          <strong className="stat-value">
            {available !== null ? `${available} / ${total}` : '—'}
          </strong>
          <span className="stat-note">
            {deviceOffline ? 'Thiết bị đang offline' : 'Tính theo lượt xe qua cổng'}
          </span>
        </div>

        <div className="stat-card stat-success">
          <span className="stat-label">Ô đỗ trống (Cảm biến IR)</span>
          <strong className="stat-value">
            {freeSlots !== null ? `${freeSlots} / ${total}` : '—'}
          </strong>
          <span className="stat-note">Ô đang báo trạng thái free</span>
        </div>

        <div className="stat-card stat-occupied">
          <span className="stat-label">Ô đang có xe (Cảm biến IR)</span>
          <strong className="stat-value">
            {data ? `${data.occupied} / ${total}` : '—'}
          </strong>
          <span className="stat-note">
            Xe đang gửi:{' '}
            {typeof data?.activeVehicles === 'number'
              ? `${data.activeVehicles} xe`
              : '— (chưa xác định)'}
          </span>
        </div>

        <div className="stat-card stat-neutral">
          <span className="stat-label">Ô không xác định</span>
          <strong className="stat-value">{data ? data.unknown : '—'}</strong>
          <span className="stat-note">Trạng thái UNKNOWN</span>
        </div>
      </div>

      {/* Sơ đồ ô đỗ & Điều khiển barie thủ công */}
      <div className="two-col-layout">
        <section className="card">
          <div className="card-header-row">
            <div>
              <h2>Sơ đồ ô đỗ theo cảm biến</h2>
              <p className="card-subtitle">
                Cảm biến IR mỗi ô có chống nhiễu 2 giây và chỉ dùng để hiển thị vị trí đỗ thực tế.
              </p>
            </div>
            <label className="checkbox-inline" title={deviceOnline ? 'Tạm khóa khi ESP32 đang online qua MQTT' : undefined}>
              <input
                type="checkbox"
                checked={simMode && !deviceOnline}
                disabled={deviceOnline}
                onChange={(e) => setSimMode(e.target.checked)}
              />
              <span>{deviceOnline ? 'Đang đồng bộ ESP32' : 'Đổi ô mẫu (MVP)'}</span>
            </label>
          </div>

          <ParkingMap
            slots={data?.slots || []}
            editable={simMode && !deviceOnline}
            updatingSlot={updatingSlot}
            onChangeSlotState={handleChangeSlotState}
          />
        </section>

        <section className="card">
          <div className="card-header-row">
            <div>
              <h2>Điều khiển Barie thủ công</h2>
              <p className="card-subtitle">
                Đóng/mở khẩn cấp hai cổng barie. Tự động hạ thanh chắn sau 10 giây nếu không có xe
                qua (khớp <code>NO_CAR_CLOSE_MS</code> trên ESP32).
              </p>
            </div>
          </div>

          <div className="barrier-control-panel">
            {[
              { code: 'in', label: 'Cổng vào (Servo 1 — GPIO25)' },
              { code: 'out', label: 'Cổng ra (Servo 2 — GPIO26)' },
            ].map((g) => {
              const isOpen = barriers[g.code]?.state === 'open';
              return (
                <div key={g.code} className="barrier-box">
                  <div className="barrier-box-header">
                    <span className="barrier-title">{g.label}</span>
                    <span
                      className={`badge ${
                        isOpen ? 'badge-warning' : 'badge-success'
                      }`}
                    >
                      {isOpen ? '▲ Đang mở (90°)' : '▼ Đang đóng (0°)'}
                    </span>
                  </div>

                  <div className="btn-row">
                    <button
                      type="button"
                      className="btn btn-primary btn-small"
                      disabled={isOpen || barrierBusy === `${g.code}:open`}
                      onClick={() => handleBarrierCommand(g.code, 'open')}
                    >
                      {barrierBusy === `${g.code}:open` ? 'Đang mở...' : '▲ Mở barie'}
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary btn-small"
                      disabled={!isOpen || barrierBusy === `${g.code}:close`}
                      onClick={() => handleBarrierCommand(g.code, 'close')}
                    >
                      {barrierBusy === `${g.code}:close` ? 'Đang đóng...' : '▼ Đóng barie'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Thanh kiểm thử nhanh cảnh báo lỗi Realtime */}
          <div className="sim-alert-box">
            <div className="sim-alert-title">
              Kiểm thử nhanh thông báo cảnh báo Realtime:
            </div>
            <div className="btn-row">
              <button
                type="button"
                className="btn-mini"
                onClick={() => simulateRealtimeEvent('unknown_card')}
              >
                🚨 Báo thẻ lạ
              </button>
              <button
                type="button"
                className="btn-mini"
                onClick={() => simulateRealtimeEvent('locked_card')}
              >
                🔒 Báo thẻ bị khóa
              </button>
              <button
                type="button"
                className="btn-mini"
                onClick={() => simulateRealtimeEvent('full')}
              >
                ⚠️ Báo hết chỗ
              </button>
              <button
                type="button"
                className="btn-mini"
                onClick={() => simulateRealtimeEvent('device_offline')}
              >
                📡 ESP32 mất kết nối
              </button>
            </div>
          </div>
        </section>
      </div>

      {/* Log quét thẻ mới nhất */}
      <section className="card">
        <div className="card-header-row">
          <div>
            <h2>Log quét thẻ RFID mới nhất</h2>
            <p className="card-subtitle">
              10 sự kiện quét thẻ gần nhất ghi nhận từ cổng ra/vào.
            </p>
          </div>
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
