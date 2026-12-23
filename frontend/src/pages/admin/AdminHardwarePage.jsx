import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../../api/client';
import { useRealtime } from '../../context/RealtimeContext';
import { SLOT_STATE_META, formatDateTime } from '../../utils/format';

function HardwareKpiIcon({ type }) {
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
        <rect x="6" y="6" width="12" height="12" rx="2" />
        <path d="M9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4" />
      </svg>
    );
  }
  if (type === 'online') {
    return (
      <svg {...props}>
        <circle cx="12" cy="12" r="9" />
        <path d="M8.5 12.5l2.3 2.3 4.7-5.3" />
      </svg>
    );
  }
  return (
    <svg {...props}>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7.5v5.2" />
      <circle cx="12" cy="16.2" r="0.6" fill="currentColor" />
    </svg>
  );
}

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
  const fallbackSeen =
    latestScanTime && latestSlotTime
      ? latestScanTime > latestSlotTime
        ? latestScanTime
        : latestSlotTime
      : latestSlotTime || latestScanTime;
  const lastSeen =
    primaryDevice?.last_seen_at || parkingData?.lastDeviceSeenAt || fallbackSeen;

  const getSlotState = (num) => {
    if (!nodeOnline) return 'unknown';
    const found = slots.find((s) => Number(s.number) === num);
    return SLOT_STATE_META[found?.state] ? found.state : 'unknown';
  };

  const getSlotReading = (num) => {
    const st = getSlotState(num);
    if (st === 'unknown') return 'Mất tín hiệu (UNKNOWN)';
    return `${SLOT_STATE_META[st]?.label || st} (${st})`;
  };

  const gatewayDetail = forcedOffline
    ? 'Offline (đang bật giả lập mất kết nối)'
    : reportedStatus === 'online'
    ? primaryDevice && primaryDevice.capacity != null
      ? `Online qua MQTT · ${primaryDevice.inside}/${primaryDevice.capacity} xe trong bãi (còn ${primaryDevice.free} chỗ)`
      : 'Online qua MQTT · Gửi heartbeat mỗi 30 giây'
    : reportedStatus === 'offline'
    ? 'Offline (mất kết nối MQTT Last Will)'
    : 'Chưa nhận tín hiệu MQTT từ ESP32';

  const lcdFreeCount =
    nodeOnline && primaryDevice && primaryDevice.free != null
      ? `${primaryDevice.free}/${primaryDevice.capacity}`
      : nodeOnline
      ? `${slots.filter((s) => s.state === 'free').length}/${slots.length || 3}`
      : null;

  const lcdDetail = lcdFreeCount
    ? `Hiển thị tại cổng: còn ${lcdFreeCount} chỗ trống`
    : 'Hiển thị số chỗ trống tại cổng (hoạt động độc lập khi mất Wi-Fi)';

  return [
    {
      id: deviceId,
      name: 'ESP32 DevKit V1 (Bộ điều khiển trung tâm)',
      shortName: 'ESP32',
      category: 'gateway',
      categoryLabel: 'Vi điều khiển',
      pinOrBus: 'Wi-Fi 2.4GHz · MQTT :1883',
      mqttTopic: `parking/device/${deviceId}/status`,
      online: nodeOnline,
      detail: gatewayDetail,
      updatedAt: lastSeen,
    },
    {
      id: 'rfid-rc522',
      name: 'Đầu đọc thẻ RFID MFRC522',
      shortName: 'RFID',
      category: 'rfid',
      categoryLabel: 'Đầu đọc RFID',
      pinOrBus: 'SPI (SS:5, SCK:18, MOSI:23, MISO:19, RST:4)',
      mqttTopic: 'parking/access/event',
      online: nodeOnline,
      detail: latestScanTime
        ? `Quét gần nhất: thẻ ${scans[0].uid}`
        : 'Đọc thẻ 13.56 MHz cho cổng ra và cổng vào',
      updatedAt: latestScanTime || lastSeen,
      lastUid: scans[0]?.uid || null,
    },
    {
      id: 'servo-entry',
      name: 'Servo Cổng vào (SG90 #1)',
      shortName: 'Cổng vào',
      category: 'barrier',
      categoryLabel: 'Barie',
      pinOrBus: 'PWM GPIO25 · Cảm biến an toàn IR1 (GPIO32)',
      mqttTopic: 'parking/device/esp32-01/barrier/in/state',
      online: nodeOnline,
      gateState: barriers.in?.state || 'unknown',
      detail:
        barriers.in?.state === 'open'
          ? 'Thanh chắn đang MỞ (90°) — chống hạ khi IR1 còn thấy xe'
          : barriers.in?.state === 'closed' ? 'Thanh chắn đang ĐÓNG — sẵn sàng đón xe vào' : 'Chưa xác định trạng thái cổng vào từ ESP32',
      updatedAt: barriers.in?.updatedAt || lastSeen,
    },
    {
      id: 'servo-exit',
      name: 'Servo Cổng ra (SG90 #2)',
      shortName: 'Cổng ra',
      category: 'barrier',
      categoryLabel: 'Barie',
      pinOrBus: 'PWM GPIO26 · Cảm biến an toàn IR2 (GPIO33)',
      mqttTopic: 'parking/device/esp32-01/barrier/out/state',
      online: nodeOnline,
      gateState: barriers.out?.state || 'unknown',
      detail:
        barriers.out?.state === 'open'
          ? 'Thanh chắn đang MỞ (90°) — chống hạ khi IR2 còn thấy xe'
          : barriers.out?.state === 'closed' ? 'Thanh chắn đang ĐÓNG — sẵn sàng cho xe ra' : 'Chưa xác định trạng thái cổng ra từ ESP32',
      updatedAt: barriers.out?.updatedAt || lastSeen,
    },
    {
      id: 'ir-gate-in',
      name: 'Cảm biến IR1 — Cổng vào',
      shortName: 'IR1',
      category: 'sensor',
      categoryLabel: 'Cảm biến IR',
      pinOrBus: 'Digital GPIO32 (Debounce 80ms)',
      mqttTopic: 'parking/access/passed',
      online: nodeOnline,
      detail: 'Phát hiện xe vào cổng & giữ barie không hạ khi còn vật cản',
      updatedAt: latestScanTime || lastSeen,
    },
    {
      id: 'ir-gate-out',
      name: 'Cảm biến IR2 — Cổng ra',
      shortName: 'IR2',
      category: 'sensor',
      categoryLabel: 'Cảm biến IR',
      pinOrBus: 'Digital GPIO33 (Debounce 80ms)',
      mqttTopic: 'parking/access/passed',
      online: nodeOnline,
      detail: 'Phát hiện xe ra cổng & xác nhận kết thúc phiên gửi xe',
      updatedAt: latestScanTime || lastSeen,
    },
    {
      id: 'ir-slot-1',
      name: 'Ô đỗ 1 — Cảm biến IR3',
      shortName: 'Ô 1',
      category: 'sensor',
      categoryLabel: 'Cảm biến IR',
      pinOrBus: 'Digital GPIO34 (Debounce 2s)',
      mqttTopic: 'parking/slot/1/state',
      slotState: getSlotState(1),
      online: nodeOnline && getSlotState(1) !== 'unknown',
      detail: `Trạng thái hiện tại: ${getSlotReading(1)}`,
      updatedAt: slots.find((s) => Number(s.number) === 1)?.updated_at || lastSeen,
    },
    {
      id: 'ir-slot-2',
      name: 'Ô đỗ 2 — Cảm biến IR4',
      shortName: 'Ô 2',
      category: 'sensor',
      categoryLabel: 'Cảm biến IR',
      pinOrBus: 'Digital GPIO35 (Debounce 2s)',
      mqttTopic: 'parking/slot/2/state',
      slotState: getSlotState(2),
      online: nodeOnline && getSlotState(2) !== 'unknown',
      detail: `Trạng thái hiện tại: ${getSlotReading(2)}`,
      updatedAt: slots.find((s) => Number(s.number) === 2)?.updated_at || lastSeen,
    },
    {
      id: 'ir-slot-3',
      name: 'Ô đỗ 3 — Cảm biến IR5',
      shortName: 'Ô 3',
      category: 'sensor',
      categoryLabel: 'Cảm biến IR',
      pinOrBus: 'Digital GPIO27 (Debounce 2s)',
      mqttTopic: 'parking/slot/3/state',
      slotState: getSlotState(3),
      online: nodeOnline && getSlotState(3) !== 'unknown',
      detail: `Trạng thái hiện tại: ${getSlotReading(3)}`,
      updatedAt: slots.find((s) => Number(s.number) === 3)?.updated_at || lastSeen,
    },
    {
      id: 'lcd-1602',
      name: 'Màn hình LED / LCD 1602 I2C',
      shortName: 'LED / LCD',
      category: 'gateway',
      categoryLabel: 'Hiển thị tại bãi',
      pinOrBus: 'I2C (SDA: GPIO21, SCL: GPIO22)',
      mqttTopic: 'parking/lot/summary',
      online: nodeOnline,
      lcdText: lcdFreeCount ? `FREE ${lcdFreeCount}` : 'OFFLINE',
      detail: lcdDetail,
      updatedAt: primaryDevice?.summary_updated_at || lastSeen,
    },
  ];
}

export default function AdminHardwarePage() {
  const { simulateRealtimeEvent } = useRealtime();

  const [parkingData, setParkingData] = useState(null);
  const [mqttDevices, setMqttDevices] = useState([]);
  const [barrierStates, setBarrierStates] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [simulateOffline, setSimulateOffline] = useState(false);
  const [activeDeviceId, setActiveDeviceId] = useState(null);

  const loadHardware = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [parking, devicesRes, barriersRes] = await Promise.all([
        api.adminParking(),
        api.adminDevices(),
        api.adminBarriers(),
      ]);
      setParkingData(parking);
      setMqttDevices(devicesRes?.items || []);
      setBarrierStates(Object.fromEntries((barriersRes?.items || []).map(item => [item.gate, { state:item.state, updatedAt:item.updated_at }])));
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
    () =>
      buildHardwareInventory(
        parkingData,
        primaryDevice,
        barrierStates,
        simulateOffline
      ),
    [parkingData, primaryDevice, barrierStates, simulateOffline]
  );

  const deviceById = useMemo(() => {
    const map = {};
    for (const d of devices) {
      map[d.id] = d;
    }
    return map;
  }, [devices]);

  const gatewayId = primaryDevice?.id || 'esp32-01';
  const inspectedDevice =
    (activeDeviceId && deviceById[activeDeviceId]) || deviceById[gatewayId] || devices[0];

  const onlineCount = devices.filter((d) => d.online).length;
  const offlineCount = devices.length - onlineCount;

  const handleToggleOfflineSim = (checked) => {
    setSimulateOffline(checked);
    if (checked) {
      simulateRealtimeEvent('device_offline');
    }
  };

  const slot1 = deviceById['ir-slot-1'];
  const slot2 = deviceById['ir-slot-2'];
  const slot3 = deviceById['ir-slot-3'];
  const irGateOut = deviceById['ir-gate-out'];
  const irGateIn = deviceById['ir-gate-in'];
  const servoExit = deviceById['servo-exit'];
  const servoEntry = deviceById['servo-entry'];
  const lcdDev = deviceById['lcd-1602'];
  const rfidDev = deviceById['rfid-rc522'];
  const gatewayDev = deviceById[gatewayId];

  const inspect = (id) => setActiveDeviceId(id);

  return (
    <div className="page-container parking-dashboard">
      {/* Thanh công cụ gọn trên cùng */}
      <div className="parking-toolbar">
        <div className="toolbar-meta">
          {offlineCount > 0 ? (
            <div className="inline-offline-notice">
              <i className="chip-dot" aria-hidden="true" />
              <span>
                <strong>
                  {offlineCount}/{devices.length} thiết bị ngoại tuyến
                </strong>
              </span>
            </div>
          ) : (
            <span className="live-pill">
              <i className="live-dot" aria-hidden="true" />
              Toàn bộ thiết bị trực tuyến
            </span>
          )}
        </div>

        <div className="toolbar-actions">
          <label className="checkbox-inline parking-control-pill">
            <input
              type="checkbox"
              checked={simulateOffline}
              onChange={(e) => handleToggleOfflineSim(e.target.checked)}
            />
            <span>Giả lập mất kết nối</span>
          </label>
          <button
            type="button"
            className="btn btn-soft parking-refresh-btn"
            onClick={loadHardware}
            disabled={loading}
          >
            {loading ? 'Đang tải...' : '↻ Làm mới'}
          </button>
        </div>
      </div>

      {error && <div className="notice-banner notice-danger">{error}</div>}

      {/* 3 thẻ tổng quan đồng bộ */}
      <section
        className="parking-kpi-cards parking-kpi-cards-3"
        aria-label="Thống kê phần cứng"
      >
        <div className="kpi-tile">
          <div className="kpi-tile-icon kpi-icon-total">
            <HardwareKpiIcon type="total" />
          </div>
          <div className="kpi-tile-body">
            <strong className="kpi-tile-value">{devices.length}</strong>
            <span className="kpi-tile-label">Tổng thiết bị</span>
          </div>
        </div>

        <div className="kpi-tile">
          <div className="kpi-tile-icon kpi-icon-free">
            <HardwareKpiIcon type="online" />
          </div>
          <div className="kpi-tile-body">
            <strong className="kpi-tile-value">{onlineCount}</strong>
            <span className="kpi-tile-label">Trực tuyến</span>
          </div>
        </div>

        <div className="kpi-tile">
          <div
            className={`kpi-tile-icon ${
              offlineCount > 0 ? 'kpi-icon-danger' : 'kpi-icon-unknown'
            }`}
          >
            <HardwareKpiIcon type="offline" />
          </div>
          <div className="kpi-tile-body">
            <strong className="kpi-tile-value">{offlineCount}</strong>
            <span className="kpi-tile-label">Ngoại tuyến</span>
          </div>
        </div>
      </section>

      {/* Khối chính: Trái (Thiết bị 4x5) — Phải (Thông tin chi tiết khi di chuột) */}
      <div className="parking-main-grid">
        <section className="parking-panel">
          <div className="parking-panel-header">
            <h2>Thiết bị</h2>
          </div>

          <div className="hw-board-frame">
            <div
              className="hw-matrix hw-matrix-4x5"
              role="group"
              aria-label="Sơ đồ bố trí thiết bị 4 hàng 5 cột"
            >
              {/* HÀNG 1: (1,2) Ô 1, (1,3) Ô 2, (1,4) Ô 3 */}
              {[slot1, slot2, slot3].map((slotDev, idx) => {
                const col = idx + 2;
                const st = slotDev?.slotState || 'unknown';
                const isSelected = inspectedDevice?.id === slotDev?.id;
                return (
                  <button
                    key={slotDev.id}
                    type="button"
                    style={{ gridRow: 1, gridColumn: col }}
                    className={`hw-node hw-node-slot hw-slot-${st} ${
                      isSelected ? 'is-active' : ''
                    }`}
                    onMouseEnter={() => inspect(slotDev.id)}
                    onFocus={() => inspect(slotDev.id)}
                    onClick={() => inspect(slotDev.id)}
                  >
                    <span className="hw-node-top">
                      <span className="hw-node-code">Ô {idx + 1}</span>
                      <i
                        className={`hw-dot ${slotDev.online ? 'dot-on' : 'dot-off'}`}
                        aria-hidden="true"
                      />
                    </span>
                    <span className="hw-node-center">
                      {st === 'occupied' ? (
                        <svg viewBox="0 0 40 68" className="hw-mini-car" aria-hidden="true">
                          <rect
                            x="7"
                            y="5"
                            width="26"
                            height="58"
                            rx="8"
                            fill="currentColor"
                            opacity="0.22"
                          />
                          <rect
                            x="9"
                            y="7"
                            width="22"
                            height="54"
                            rx="7"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2.2"
                          />
                          <path
                            d="M13 21 Q20 16 27 21 L25.5 29 Q20 27 14.5 29 Z"
                            fill="currentColor"
                          />
                        </svg>
                      ) : st === 'free' ? (
                        <span className="hw-slot-label">Trống</span>
                      ) : (
                        <span className="hw-slot-label">?</span>
                      )}
                    </span>
                    <span className="hw-node-sub">IR{idx + 3}</span>
                  </button>
                );
              })}

              {/* HÀNG 1, CỘT 5: (1,5) ESP32 */}
              {gatewayDev && (
                <button
                  type="button"
                  style={{ gridRow: 1, gridColumn: 5 }}
                  className={`hw-node hw-node-esp ${
                    inspectedDevice?.id === gatewayDev.id ? 'is-active' : ''
                  }`}
                  onMouseEnter={() => inspect(gatewayDev.id)}
                  onFocus={() => inspect(gatewayDev.id)}
                  onClick={() => inspect(gatewayDev.id)}
                >
                  <span className="hw-node-top">
                    <span className="hw-node-code">ESP32</span>
                    <i
                      className={`hw-dot ${gatewayDev.online ? 'dot-on' : 'dot-off'}`}
                      aria-hidden="true"
                    />
                  </span>
                  <svg
                    viewBox="0 0 24 24"
                    className="hw-esp-icon"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.9"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <rect x="6" y="6" width="12" height="12" rx="2" />
                    <path d="M9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4" />
                  </svg>
                  <span className="hw-node-sub">DevKit V1</span>
                </button>
              )}

              {/* HÀNG 2, CỘT 1: (2,1) Cảm biến IR cổng ra */}
              {irGateOut && (
                <button
                  type="button"
                  style={{ gridRow: 2, gridColumn: 1 }}
                  className={`hw-node hw-node-ir ${
                    inspectedDevice?.id === irGateOut.id ? 'is-active' : ''
                  }`}
                  onMouseEnter={() => inspect(irGateOut.id)}
                  onFocus={() => inspect(irGateOut.id)}
                  onClick={() => inspect(irGateOut.id)}
                >
                  <span className="hw-node-top">
                    <span className="hw-node-code">IR ra</span>
                    <i
                      className={`hw-dot ${irGateOut.online ? 'dot-on' : 'dot-off'}`}
                      aria-hidden="true"
                    />
                  </span>
                  <span className="hw-node-sub">IR2</span>
                </button>
              )}

              {/* HÀNG 2, CỘT 2..5: Làn xe nội bộ */}
              <div className="hw-lane-strip" style={{ gridRow: 2, gridColumn: '2 / 6' }}>
                <span className="hw-lane-dash" />
              </div>

              {/* HÀNG 3, CỘT 1: (3,1) Servo cổng ra */}
              {servoExit && (
                <button
                  type="button"
                  style={{ gridRow: 3, gridColumn: 1 }}
                  className={`hw-node hw-node-gate ${
                    servoExit.gateState === 'open' ? 'gate-is-open' : ''
                  } ${inspectedDevice?.id === servoExit.id ? 'is-active' : ''}`}
                  onMouseEnter={() => inspect(servoExit.id)}
                  onFocus={() => inspect(servoExit.id)}
                  onClick={() => inspect(servoExit.id)}
                >
                  <span className="hw-node-top">
                    <span className="hw-node-code">Cổng ra</span>
                    <i
                      className={`hw-dot ${servoExit.online ? 'dot-on' : 'dot-off'}`}
                      aria-hidden="true"
                    />
                  </span>
                  <span className="hw-gate-bar-wrap" aria-hidden="true">
                    <span className="hw-gate-post" />
                    <span
                      className={`hw-gate-arm ${
                        servoExit.gateState === 'open' ? 'arm-open' : ''
                      }`}
                    />
                  </span>
                  <span className="hw-node-sub">Servo 2</span>
                </button>
              )}

              {/* HÀNG 3, CỘT 3: (3,3) LED / LCD 1602 */}
              {lcdDev && (
                <button
                  type="button"
                  style={{ gridRow: 3, gridColumn: 3 }}
                  className={`hw-node hw-node-lcd ${
                    inspectedDevice?.id === lcdDev.id ? 'is-active' : ''
                  }`}
                  onMouseEnter={() => inspect(lcdDev.id)}
                  onFocus={() => inspect(lcdDev.id)}
                  onClick={() => inspect(lcdDev.id)}
                >
                  <span className="hw-node-top">
                    <span className="hw-node-code">LED / LCD</span>
                    <i
                      className={`hw-dot ${lcdDev.online ? 'dot-on' : 'dot-off'}`}
                      aria-hidden="true"
                    />
                  </span>
                  <span className="hw-lcd-screen">{lcdDev.lcdText}</span>
                  <span className="hw-node-sub">I2C 1602</span>
                </button>
              )}

              {/* HÀNG 3, CỘT 4: (3,4) Đầu đọc RFID */}
              {rfidDev && (
                <button
                  type="button"
                  style={{ gridRow: 3, gridColumn: 4 }}
                  className={`hw-node hw-node-rfid ${
                    inspectedDevice?.id === rfidDev.id ? 'is-active' : ''
                  }`}
                  onMouseEnter={() => inspect(rfidDev.id)}
                  onFocus={() => inspect(rfidDev.id)}
                  onClick={() => inspect(rfidDev.id)}
                >
                  <span className="hw-node-top">
                    <span className="hw-node-code">RFID</span>
                    <i
                      className={`hw-dot ${rfidDev.online ? 'dot-on' : 'dot-off'}`}
                      aria-hidden="true"
                    />
                  </span>
                  <svg
                    viewBox="0 0 24 24"
                    className="hw-rfid-icon"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.9"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <rect x="3" y="6" width="18" height="12" rx="2.5" />
                    <path d="M9.5 10.5a2.2 2.2 0 0 1 0 3" />
                    <path d="M12.5 8.8a4.5 4.5 0 0 1 0 6.4" />
                    <path d="M15.5 7.2a6.8 6.8 0 0 1 0 9.6" />
                  </svg>
                  <span className="hw-node-sub">RC522</span>
                </button>
              )}

              {/* HÀNG 3, CỘT 5: (3,5) Servo cổng vào */}
              {servoEntry && (
                <button
                  type="button"
                  style={{ gridRow: 3, gridColumn: 5 }}
                  className={`hw-node hw-node-gate ${
                    servoEntry.gateState === 'open' ? 'gate-is-open' : ''
                  } ${inspectedDevice?.id === servoEntry.id ? 'is-active' : ''}`}
                  onMouseEnter={() => inspect(servoEntry.id)}
                  onFocus={() => inspect(servoEntry.id)}
                  onClick={() => inspect(servoEntry.id)}
                >
                  <span className="hw-node-top">
                    <span className="hw-node-code">Cổng vào</span>
                    <i
                      className={`hw-dot ${servoEntry.online ? 'dot-on' : 'dot-off'}`}
                      aria-hidden="true"
                    />
                  </span>
                  <span className="hw-gate-bar-wrap" aria-hidden="true">
                    <span className="hw-gate-post" />
                    <span
                      className={`hw-gate-arm ${
                        servoEntry.gateState === 'open' ? 'arm-open' : ''
                      }`}
                    />
                  </span>
                  <span className="hw-node-sub">Servo 1</span>
                </button>
              )}

              {/* HÀNG 4, CỘT 1: (4,1) Hướng ra đi xuống dưới */}
              <div
                className="hw-direction hw-dir-out"
                style={{ gridRow: 4, gridColumn: 1 }}
                aria-label="Hướng xe ra"
              >
                <span className="hw-dir-text">Lối ra</span>
                <span className="hw-dir-arrow" aria-hidden="true">
                  ↓
                </span>
              </div>

              {/* HÀNG 4, CỘT 4: (4,4) Hướng vào đi sang phải */}
              <div
                className="hw-direction hw-dir-in"
                style={{ gridRow: 4, gridColumn: 4 }}
                aria-label="Hướng xe vào"
              >
                <span className="hw-dir-text">Lối vào</span>
                <span className="hw-dir-arrow" aria-hidden="true">
                  →
                </span>
              </div>

              {/* HÀNG 4, CỘT 5: (4,5) Cảm biến IR cổng vào */}
              {irGateIn && (
                <button
                  type="button"
                  style={{ gridRow: 4, gridColumn: 5 }}
                  className={`hw-node hw-node-ir ${
                    inspectedDevice?.id === irGateIn.id ? 'is-active' : ''
                  }`}
                  onMouseEnter={() => inspect(irGateIn.id)}
                  onFocus={() => inspect(irGateIn.id)}
                  onClick={() => inspect(irGateIn.id)}
                >
                  <span className="hw-node-top">
                    <span className="hw-node-code">IR vào</span>
                    <i
                      className={`hw-dot ${irGateIn.online ? 'dot-on' : 'dot-off'}`}
                      aria-hidden="true"
                    />
                  </span>
                  <span className="hw-node-sub">IR1</span>
                </button>
              )}
            </div>

            <div className="hw-board-hint">
              Di chuột vào từng bộ phận để xem thông tin chi tiết
            </div>
          </div>
        </section>

        {/* Bảng thông tin chi tiết thiết bị đang di chuột */}
        <section className="parking-panel hw-inspector-panel">
          <div className="parking-panel-header">
            <h2>Thông tin thiết bị</h2>
            {inspectedDevice && (
              <span
                className={`badge ${
                  inspectedDevice.online ? 'badge-success' : 'badge-danger'
                }`}
              >
                {inspectedDevice.online ? 'Trực tuyến' : 'Ngoại tuyến'}
              </span>
            )}
          </div>

          {inspectedDevice && (
            <div className="hw-inspector-body">
              <div className="hw-inspector-title-block">
                <div className="hw-inspector-cat">{inspectedDevice.categoryLabel}</div>
                <h3 className="hw-inspector-name">{inspectedDevice.name}</h3>
                <p className="hw-inspector-detail">{inspectedDevice.detail}</p>
              </div>

              <dl className="info-list hw-inspector-list">
                <div className="info-row">
                  <dt>Mã thiết bị</dt>
                  <dd>
                    <code>{inspectedDevice.id}</code>
                  </dd>
                </div>
                <div className="info-row">
                  <dt>Chân / Kết nối</dt>
                  <dd className="hw-dd-right">{inspectedDevice.pinOrBus}</dd>
                </div>
                <div className="info-row">
                  <dt>Topic MQTT</dt>
                  <dd>
                    <code className="uid-code">{inspectedDevice.mqttTopic}</code>
                  </dd>
                </div>
                <div className="info-row">
                  <dt>Cập nhật cuối</dt>
                  <dd>{formatDateTime(inspectedDevice.updatedAt)}</dd>
                </div>
              </dl>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
