import { useRealtime } from '../context/RealtimeContext';
import { formatDateTime } from '../utils/format';

export default function RealtimeAlerts() {
  const { alerts, dismissAlert, clearAllAlerts } = useRealtime();

  if (!alerts.length) return null;

  return (
    <div className="realtime-alerts-stack" role="region" aria-label="Cảnh báo hệ thống">
      {alerts.length > 1 && (
        <div className="alerts-stack-header">
          <span>{alerts.length} cảnh báo mới</span>
          <button type="button" className="alerts-clear-btn" onClick={clearAllAlerts}>
            Xóa tất cả
          </button>
        </div>
      )}

      {alerts.map((alert) => (
        <div key={alert.id} className={`rt-alert rt-alert-${alert.level}`}>
          <div className="rt-alert-icon" aria-hidden="true">
            {alert.level === 'danger' ? '🚨' : '⚠️'}
          </div>
          <div className="rt-alert-content">
            <div className="rt-alert-title">{alert.title}</div>
            <div className="rt-alert-msg">{alert.message}</div>
            <div className="rt-alert-time">{formatDateTime(alert.at)}</div>
          </div>
          <button
            type="button"
            className="rt-alert-close"
            onClick={() => dismissAlert(alert.id)}
            aria-label="Đóng cảnh báo"
          >
            ✕
          </button>
        </div>
      ))}
    </div>
  );
}
