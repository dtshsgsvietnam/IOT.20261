import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../../api/client';
import { useRealtime } from '../../context/RealtimeContext';
import { loadBarrierState } from '../../utils/billingStore';
import { SLOT_STATE_META, formatDateTime } from '../../utils/format';

function buildHardwareInventory(parkingData, primaryDevice, barriers, forcedOffline) {
  const slots = parkingData?.slots || [];
  const scans = parkingData?.recentScans || [];
  const allUnknown =
    slots.length > 0 && slots.every((s) => s.state === 'unknown');
  const deviceId = primaryDevice?.id || 'esp32-01';
  const reportedStatus = primaryDevice?.status || parkingData?.deviceStatus || 'not-seen';
  const nodeOnline = forcedOffline
    ? false
    : reportedStatus === 'online'
    ? true
    : reportedStatus === 'offline'
    ? false
    : !allUnknown;

  const latestSlotTime = slots.reduce((acc, s) => {
    if (!s.updated_at) return acc;
    return !acc || s.updated_at > acc ? s.updated_at : acc;
  }, null);
  const latestScanTime = scans[0]?.scanned_at || null;
  const fallbackSeen = latestScanTime && latestSlotTime
    ? latestScanTime > latestSlotTime
      ? latestScanTime
      : latestSlotTime
    : latestSlotTime || latestScanTime;
  const lastSeen = primaryDevice?.last_seen_at || parkingData?.lastDeviceSeenAt || fallbackSeen;

  const getSlotReading = (num) => {
    if (!nodeOnline) return 'Mất tín hiệu (UNKNOWN)';
    const found = slots.find((s) => Number(s.number) === num);
    if (!found) return 'UNKNOWN';
    return `${SLOT_STATE_META[found.state]?.label || found.state} (${found.state})`;
  };

  const gatewayDetail = forcedOffline
    ? 'Offline (đang bật giả lập Last Will trên giao diện)'
    : reportedStatus === 'online'
    ? primaryDevice && primaryDevice.capacity != null
      ? `Online qua MQTT • Summary: ${primaryDevice.inside}/${primaryDevice.capacity} xe trong bãi (còn ${primaryDevice.free})`
      : 'Online qua MQTT • Đang gửi heartbeat lot/summary mỗi 30 giây'
    : reportedStatus === 'offline'
    ? 'Offline (Broker phát Last Will sau ~22 giây mất kết nối hoặc quá 45 giây không nhận tin)'
    : 'Chưa nhận tín hiệu MQTT từ ESP32 (đang hiển thị chế độ dữ liệu mẫu)';

  const lcdDetail =
    nodeOnline && primaryDevice && primaryDevice.free != null
      ? `Đang hiển thị còn ${primaryDevice.free}/${primaryDevice.capacity} chỗ trống (vẫn hoạt động độc lập nếu rớt Wi-Fi)`
      : 'Hiển thị chỗ trống tại bãi (vẫn hoạt động độc lập nếu rớt Wi-Fi)';

  return [
    {
      id: deviceId,
      name: 'ESP32 DevKit V1 (Gateway trung tâm)',
      category: 'gateway',
      categoryLabel: 'Vi điều khiển',
      pinOrBus: 'Wi-Fi 2.4GHz • MQTT :1883',
      mqttTopic: `parking/device/${deviceId}/status`,
      online: nodeOnline,
      detail: gatewayDetail,
      updatedAt: lastSeen,
    },
    {
      id: 'rfid-rc522',
      name: 'Đầu đọc thẻ RFID MFRC522 (13.56 MHz)',
      category: 'rfid',
      categoryLabel: 'Đầu đọc RFID',
      pinOrBus: 'SPI (SS:5, SCK:18, MOSI:23, MISO:19, RST:4)',
      mqttTopic: 'parking/access/event',
      online: nodeOnline,
      detail: latestScanTime
        ? `Dùng chung 2 cổng • Quét gần nhất: thẻ ${scans[0].uid}`
        : 'Dùng chung cho cổng vào & cổng ra (hiệu lực thẻ chờ 10s)',
      updatedAt: latestScanTime || lastSeen,
    },
    {
      id: 'servo-entry',
      name: 'Barie Cổng vào (Servo SG90 #1)',
      category: 'barrier',
      categoryLabel: 'Barie',
      pinOrBus: 'PWM GPIO25',
      mqttTopic: 'parking/access/passed (gate: "in")',
      online: nodeOnline,
      detail:
        barriers.in?.state === 'open'
          ? 'Thanh chắn đang MỞ (90°) — chống đóng khi IR1 còn thấy xe'
          : 'Thanh chắn đang ĐÓNG (0°) — sẵn sàng đón xe',
      updatedAt: barriers.in?.updatedAt || lastSeen,
    },
    {
      id: 'servo-exit',
      name: 'Barie Cổng ra (Servo SG90 #2)',
      category: 'barrier',
      categoryLabel: 'Barie',
      pinOrBus: 'PWM GPIO26',
      mqttTopic: 'parking/access/passed (gate: "out")',
      online: nodeOnline,
      detail:
        barriers.out?.state === 'open'
          ? 'Thanh chắn đang MỞ (90°) — chống đóng khi IR2 còn thấy xe'
          : 'Thanh chắn đang ĐÓNG (0°) — sẵn sàng đón xe',
      updatedAt: barriers.out?.updatedAt || lastSeen,
    },
    {
      id: 'ir-gate-in',
      name: 'Cảm biến IR1 — Cổng vào & An toàn barie',
      category: 'sensor',
      categoryLabel: 'Cảm biến IR',
      pinOrBus: 'Digital GPIO32 (Debounce 80ms)',
      mqttTopic: 'parking/access/passed',
      online: nodeOnline,
      detail: 'Phát hiện xe vào cổng & giữ barie không hạ xuống khi còn vật cản',
      updatedAt: latestScanTime || lastSeen,
    },
    {
      id: 'ir-gate-out',
      name: 'Cảm biến IR2 — Cổng ra & An toàn barie',
      category: 'sensor',
      categoryLabel: 'Cảm biến IR',
      pinOrBus: 'Digital GPIO33 (Debounce 80ms)',
      mqttTopic: 'parking/access/passed',
      online: nodeOnline,
      detail: 'Phát hiện xe ra cổng & xác nhận đóng phiên gửi xe',
      updatedAt: latestScanTime || lastSeen,
    },
    {
      id: 'ir-slot-1',
      name: 'Cảm biến IR3 — Ô đỗ số 1',
      category: 'sensor',
      categoryLabel: 'Cảm biến IR',
      pinOrBus: 'Digital GPIO34 (Pull-up ngoài • Debounce 2s)',
      mqttTopic: 'parking/slot/1/state',
      online: nodeOnline && slots.find((s) => Number(s.number) === 1)?.state !== 'unknown',
      detail: `Giá trị đo hiện tại: ${getSlotReading(1)}`,
      updatedAt: slots.find((s) => Number(s.number) === 1)?.updated_at || lastSeen,
    },
    {
      id: 'ir-slot-2',
      name: 'Cảm biến IR4 — Ô đỗ số 2',
      category: 'sensor',
      categoryLabel: 'Cảm biến IR',
      pinOrBus: 'Digital GPIO35 (Pull-up ngoài • Debounce 2s)',
      mqttTopic: 'parking/slot/2/state',
      online: nodeOnline && slots.find((s) => Number(s.number) === 2)?.state !== 'unknown',
      detail: `Giá trị đo hiện tại: ${getSlotReading(2)}`,
      updatedAt: slots.find((s) => Number(s.number) === 2)?.updated_at || lastSeen,
    },
    {
      id: 'ir-slot-3',
      name: 'Cảm biến IR5 — Ô đỗ số 3',
      category: 'sensor',
      categoryLabel: 'Cảm biến IR',
      pinOrBus: 'Digital GPIO27 (Debounce 2s)',
      mqttTopic: 'parking/slot/3/state',
      online: nodeOnline && slots.find((s) => Number(s.number) === 3)?.state !== 'unknown',
      detail: `Giá trị đo hiện tại: ${getSlotReading(3)}`,
      updatedAt: slots.find((s) => Number(s.number) === 3)?.updated_at || lastSeen,
    },
    {
      id: 'lcd-1602',
      name: 'Màn hình LCD 1602 I2C tại cổng',
      category: 'gateway',
      categoryLabel: 'Hiển thị tại bãi',
      pinOrBus: 'I2C (SDA: GPIO21, SCL: GPIO22)',
      mqttTopic: 'parking/lot/summary',
      online: nodeOnline,
      detail: lcdDetail,
      updatedAt: primaryDevice?.summary_updated_at || lastSeen,
    },
  ];
}

export default function AdminHardwarePage() {
  const { simulateRealtimeEvent } = useRealtime();

  const [parkingData, setParkingData] = useState(null);
  const [mqttDevices, setMqttDevices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [simulateOffline, setSimulateOffline] = useState(false);

  const loadHardware = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [parking, devicesRes] = await Promise.all([
        api.adminParking(),
        api.adminDevices().catch((err) => {
          if (err.status === 404) return { items: [] };
          throw err;
        }),
      ]);
      setParkingData(parking);
      setMqttDevices(devicesRes?.items || []);
    } catch (err) {
      setError(err.message || 'Không thể tải trạng thái phần cứng.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadHardware();
  }, [loadHardware]);

  useEffect(() => {
    const onRealtime = () => loadHardware();
    window.addEventListener('realtime:message', onRealtime);
    return () => window.removeEventListener('realtime:message', onRealtime);
  }, [loadHardware]);

  const primaryDevice = useMemo(
    () => mqttDevices.find((d) => d.id === 'esp32-01') || mqttDevices[0] || null,
    [mqttDevices]
  );

  const devices = useMemo(
    () => buildHardwareInventory(parkingData, primaryDevice, loadBarrierState(), simulateOffline),
    [parkingData, primaryDevice, simulateOffline]
  );

  const filteredDevices = useMemo(() => {
    if (categoryFilter === 'all') return devices;
    return devices.filter((d) => d.category === categoryFilter);
  }, [devices, categoryFilter]);

  const onlineCount = devices.filter((d) => d.online).length;
  const offlineCount = devices.length - onlineCount;

  const handleToggleOfflineSim = (checked) => {
    setSimulateOffline(checked);
    if (checked) {
      simulateRealtimeEvent('device_offline');
    }
  };

  return (
    <div className="page-container">
      {error && <div className="notice-banner notice-danger">{error}</div>}

      {offlineCount > 0 && (
        <div className="notice-banner notice-warning">
          <strong>Phát hiện thiết bị ngoại tuyến:</strong> Hiện có {offlineCount}/
          {devices.length} thành phần đang ở trạng thái <code>OFFLINE</code> hoặc chưa gửi dữ
          liệu cảm biến (<code>UNKNOWN</code>).
        </div>
      )}

      {/* Tổng quan tình trạng phần cứng */}
      <div className="stats-grid stats-grid-3">
        <div className="stat-card stat-primary">
          <span className="stat-label">Tổng module phần cứng</span>
          <strong className="stat-value">{devices.length}</strong>
          <span className="stat-note">1 ESP32 • 1 RFID • 2 Barie • 5 IR • 1 LCD</span>
        </div>

        <div className="stat-card stat-success">
          <span className="stat-label">Đang trực tuyến (Online)</span>
          <strong className="stat-value">{onlineCount}</strong>
          <span className="stat-note">Phản hồi tín hiệu bình thường</span>
        </div>

        <div className={`stat-card ${offlineCount > 0 ? 'stat-danger' : 'stat-neutral'}`}>
          <span className="stat-label">Ngoại tuyến (Offline / Unknown)</span>
          <strong className="stat-value">{offlineCount}</strong>
          <span className="stat-note">Giám sát qua MQTT Last Will (~22s)</span>
        </div>
      </div>

      {/* Bộ lọc nhóm phần cứng */}
      <div className="toolbar-row">
        <div className="segmented-filter">
          {[
            { key: 'all', label: `Tất cả (${devices.length})` },
            { key: 'rfid', label: 'Đầu đọc RFID' },
            { key: 'barrier', label: 'Barie' },
            { key: 'sensor', label: 'Cảm biến IR' },
            { key: 'gateway', label: 'Gateway & LCD' },
          ].map((tab) => (
            <button
              key={tab.key}
              type="button"
              className={`seg-btn ${categoryFilter === tab.key ? 'active' : ''}`}
              onClick={() => setCategoryFilter(tab.key)}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="toolbar-actions">
          <label className="checkbox-inline">
            <input
              type="checkbox"
              checked={simulateOffline}
              onChange={(e) => handleToggleOfflineSim(e.target.checked)}
            />
            <span>Giả lập ESP32 mất kết nối (LWT)</span>
          </label>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={loadHardware}
            disabled={loading}
          >
            ↻ Làm mới
          </button>
        </div>
      </div>

      {/* Bảng chi tiết thiết bị */}
      <section className="card">
        <div className="card-header-row">
          <div>
            <h2>Danh sách tình trạng phần cứng IoT</h2>
            <p className="card-subtitle">
              Ánh xạ đúng sơ đồ chân GPIO trên ESP32 DevKit V1 và hợp đồng topic trong{' '}
              <code>docs/mqtt-topics.md</code>.
            </p>
          </div>
        </div>

        <div className="table-responsive">
          <table className="data-table">
            <thead>
              <tr>
                <th>Thiết bị / Module</th>
                <th>Phân loại</th>
                <th>Kết nối GPIO / Topic MQTT</th>
                <th>Trạng thái</th>
                <th>Chi tiết hoạt động</th>
                <th>Cập nhật cuối</th>
              </tr>
            </thead>
            <tbody>
              {filteredDevices.map((dev) => (
                <tr key={dev.id}>
                  <td>
                    <strong>{dev.name}</strong>
                    <div className="muted-text">
                      <code>{dev.id}</code>
                    </div>
                  </td>
                  <td>{dev.categoryLabel}</td>
                  <td>
                    <div>{dev.pinOrBus}</div>
                    <code className="uid-code">{dev.mqttTopic}</code>
                  </td>
                  <td>
                    <span
                      className={`badge ${
                        dev.online ? 'badge-success' : 'badge-danger'
                      }`}
                    >
                      {dev.online ? '● ONLINE' : '○ OFFLINE'}
                    </span>
                  </td>
                  <td>{dev.detail}</td>
                  <td>{formatDateTime(dev.updatedAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
