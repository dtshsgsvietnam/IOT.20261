import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { useAuth } from './AuthContext';
import { GATE_LABELS } from '../utils/format';

const RealtimeContext = createContext(null);

function resolveWsUrl(token) {
  const custom = import.meta.env.VITE_WS_URL;
  if (custom) {
    const sep = custom.includes('?') ? '&' : '?';
    return token ? `${custom}${sep}token=${encodeURIComponent(token)}` : custom;
  }
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const host = window.location.host;
  return `${proto}//${host}/ws${token ? `?token=${encodeURIComponent(token)}` : ''}`;
}

function buildAlertFromAccessEvent(payload) {
  const uid = payload?.uid || 'Không rõ UID';
  const gate = GATE_LABELS[payload?.gate] || payload?.gate || 'Cổng';
  const reason = String(payload?.reason || payload?.outcome || '').toLowerCase();

  switch (reason) {
    case 'unknown_card':
      return {
        level: 'danger',
        code: 'UNKNOWN_CARD',
        title: 'Cảnh báo: Phát hiện thẻ lạ!',
        message: `Thẻ chưa đăng ký (${uid}) vừa quẹt tại ${gate}. Đã từ chối mở barie.`,
      };
    case 'locked':
    case 'locked_card':
      return {
        level: 'danger',
        code: 'LOCKED_CARD',
        title: 'Cảnh báo: Thẻ đang bị khóa!',
        message: `Thẻ ${uid} đang bị khóa vừa quẹt tại ${gate}. Đã từ chối truy cập.`,
      };
    case 'full':
      return {
        level: 'warning',
        code: 'LOT_FULL',
        title: 'Cảnh báo: Bãi đỗ đã hết chỗ!',
        message: `Từ chối thẻ ${uid} tại ${gate} vì số xe trong bãi đã đạt sức chứa tối đa.`,
      };
    case 'already_inside':
      return {
        level: 'warning',
        code: 'ALREADY_INSIDE',
        title: 'Cảnh báo: Thẻ đang ở trong bãi',
        message: `Thẻ ${uid} đang có phiên gửi xe nhưng lại quẹt tiếp ở ${gate}.`,
      };
    case 'state_mismatch':
      return {
        level: 'warning',
        code: 'STATE_MISMATCH',
        title: 'Cảnh báo lệch trạng thái thẻ',
        message: `Thẻ ${uid} ghi nhận ngoài bãi nhưng xe ở cổng ra. Hệ thống vẫn mở barie để tránh nhốt xe.`,
      };
    default:
      if (payload?.result === 'denied' || reason === 'rejected') {
        return {
          level: 'danger',
          code: 'ACCESS_DENIED',
          title: 'Từ chối quẹt thẻ tại cổng',
          message: `Thẻ ${uid} bị từ chối tại ${gate} (${reason || 'không hợp lệ'}).`,
        };
      }
      return null;
  }
}

export function RealtimeProvider({ children }) {
  const { auth, isAuthenticated } = useAuth();
  const [wsState, setWsState] = useState('disconnected'); // 'connecting' | 'connected' | 'fallback' | 'disconnected'
  const [alerts, setAlerts] = useState([]);
  const [lastEvent, setLastEvent] = useState(null);

  const wsRef = useRef(null);
  const reconnectTimerRef = useRef(null);
  const retryCountRef = useRef(0);
  const wasFullRef = useRef(false);

  const pushAlert = useCallback((alert) => {
    const entry = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      at: alert.at || new Date().toISOString(),
      level: alert.level || 'warning',
      code: alert.code || 'ALERT',
      title: alert.title || 'Cảnh báo hệ thống',
      message: alert.message || '',
    };
    setAlerts((prev) => [entry, ...prev].slice(0, 8));
  }, []);

  const dismissAlert = useCallback((id) => {
    setAlerts((prev) => prev.filter((a) => a.id !== id));
  }, []);

  const clearAllAlerts = useCallback(() => {
    setAlerts([]);
  }, []);

  const handleIncomingMessage = useCallback(
    (msg) => {
      if (!msg || typeof msg !== 'object') return;
      const type = msg.type || msg.event || msg.topic || '';
      const payload = msg.payload ?? msg.data ?? msg;

      setLastEvent({ type, payload, receivedAt: new Date().toISOString() });

      // Phát sự kiện DOM nội bộ để các trang tự đồng bộ ngay lập tức
      window.dispatchEvent(new CustomEvent('realtime:message', { detail: { type, payload } }));

      if (
        type === 'access:event' ||
        type === 'card:scan' ||
        type.endsWith('/access/event')
      ) {
        const alert = buildAlertFromAccessEvent(payload);
        if (alert) pushAlert(alert);
        return;
      }

      if (type === 'lot:summary' || type.endsWith('/lot/summary')) {
        // Thiết bị gửi lại summary mỗi 30 giây: chỉ báo khi bãi vừa chuyển sang đầy
        const isFull = payload?.full === true;
        if (isFull && !wasFullRef.current) {
          pushAlert({
            level: 'warning',
            code: 'LOT_FULL',
            title: 'Bãi đỗ xe đã đầy',
            message: `Số xe trong bãi đạt ${payload.inside}/${payload.capacity}. Tạm ngưng nhận xe mới.`,
          });
        }
        wasFullRef.current = isFull;
        return;
      }

      if (type === 'device:status' || type.includes('/device/')) {
        const status =
          typeof payload === 'string'
            ? payload.toLowerCase()
            : String(payload?.status || '').toLowerCase();
        const deviceId = payload?.device || payload?.deviceId || 'esp32-01';
        if (status === 'offline') {
          pushAlert({
            level: 'danger',
            code: 'DEVICE_OFFLINE',
            title: 'Mất kết nối phần cứng (Last Will)',
            message: `Thiết bị ${deviceId} đã chuyển sang OFFLINE. Trạng thái các ô đỗ chuyển về UNKNOWN.`,
          });
        }
        return;
      }

      if (type === 'alert') {
        pushAlert({
          level: payload?.level || 'warning',
          code: payload?.code || 'SERVER_ALERT',
          title: payload?.title || 'Cảnh báo Realtime',
          message: payload?.message || JSON.stringify(payload),
        });
      }
    },
    [pushAlert]
  );

  // Lắng nghe các cảnh báo phát sinh từ thao tác API (VD: 409 thẻ lạ / thẻ khóa / hết chỗ)
  useEffect(() => {
    const onApiAlert = (e) => {
      if (e.detail) pushAlert(e.detail);
    };
    window.addEventListener('parking:alert', onApiAlert);
    return () => window.removeEventListener('parking:alert', onApiAlert);
  }, [pushAlert]);

  useEffect(() => {
    if (!isAuthenticated || !auth?.token) {
      setWsState('disconnected');
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
      return undefined;
    }

    let unmounted = false;

    const connectWs = () => {
      if (unmounted) return;
      try {
        setWsState((prev) => (prev === 'fallback' ? 'fallback' : 'connecting'));
        const socket = new WebSocket(resolveWsUrl(auth.token));
        wsRef.current = socket;

        socket.onopen = () => {
          if (unmounted) return;
          retryCountRef.current = 0;
          setWsState('connected');
        };

        socket.onmessage = (event) => {
          if (unmounted) return;
          try {
            const parsed = JSON.parse(event.data);
            handleIncomingMessage(parsed);
          } catch {
            // Bỏ qua gói tin không phải JSON đúng quy tắc mục 4.7 docs/mqtt-topics.md
          }
        };

        socket.onerror = () => {
          // Chuyển êm sang trạng thái fallback nếu Backend chưa bật WebSocket server
        };

        socket.onclose = () => {
          if (unmounted) return;
          wsRef.current = null;
          setWsState('fallback');
          const delay = Math.min(30000, 4000 * Math.pow(1.5, retryCountRef.current));
          retryCountRef.current += 1;
          reconnectTimerRef.current = setTimeout(connectWs, delay);
        };
      } catch {
        setWsState('fallback');
      }
    };

    connectWs();

    return () => {
      unmounted = true;
      if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, [isAuthenticated, auth?.token, handleIncomingMessage]);

  // Hỗ trợ mô phỏng gói tin MQTT/WebSocket để kiểm thử UI cảnh báo ngay khi chưa cắm ESP32
  const simulateRealtimeEvent = useCallback(
    (scenario) => {
      switch (scenario) {
        case 'unknown_card':
          handleIncomingMessage({
            type: 'access:event',
            payload: {
              uid: 'FF EE DD CC',
              gate: 'in',
              result: 'denied',
              reason: 'unknown_card',
              device: 'esp32-01',
            },
          });
          break;
        case 'locked_card':
          handleIncomingMessage({
            type: 'access:event',
            payload: {
              uid: '3A AB 26 35',
              gate: 'in',
              result: 'denied',
              reason: 'locked_card',
              device: 'esp32-01',
            },
          });
          break;
        case 'full':
          handleIncomingMessage({
            type: 'access:event',
            payload: {
              uid: 'DEMO-001',
              gate: 'in',
              result: 'denied',
              reason: 'full',
              device: 'esp32-01',
            },
          });
          break;
        case 'device_offline':
          handleIncomingMessage({
            type: 'device:status',
            payload: { device: 'esp32-01', status: 'offline' },
          });
          break;
        default:
          break;
      }
    },
    [handleIncomingMessage]
  );

  return (
    <RealtimeContext.Provider
      value={{
        wsState,
        alerts,
        lastEvent,
        pushAlert,
        dismissAlert,
        clearAllAlerts,
        simulateRealtimeEvent,
      }}
    >
      {children}
    </RealtimeContext.Provider>
  );
}

export function useRealtime() {
  const ctx = useContext(RealtimeContext);
  if (!ctx) throw new Error('useRealtime must be used inside RealtimeProvider');
  return ctx;
}
