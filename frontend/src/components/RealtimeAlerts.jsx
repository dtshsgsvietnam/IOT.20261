import { useRealtime } from '../context/RealtimeContext';
import { formatDateTime } from '../utils/format';

function AlertIcon({ level }) {
  const props = {
    width: 18,
    height: 18,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 2,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
    'aria-hidden': true,
  };

  if (level === 'danger') {
    return (
      <svg {...props}>
        <circle cx="12" cy="12" r="9.5" />
        <path d="M12 7.5v5.5" />
        <circle cx="12" cy="16.5" r="0.6" fill="currentColor" />
      </svg>
    );
  }

  return (
    <svg {...props}>
      <path d="M10.3 3.9 2.4 17.5a2 2 0 0 0 1.7 3h15.8a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" />
      <path d="M12 9.5v4" />
      <circle cx="12" cy="16.8" r="0.6" fill="currentColor" />
    </svg>
  );
}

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
          <div className={`rt-alert-icon rt-icon-${alert.level}`} aria-hidden="true">
            <AlertIcon level={alert.level} />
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
