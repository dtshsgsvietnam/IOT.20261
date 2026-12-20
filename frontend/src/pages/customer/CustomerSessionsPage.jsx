import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../../api/client';
import { formatDateTime, formatDuration } from '../../utils/format';

export default function CustomerSessionsPage() {
  const [sessions, setSessions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');

  const loadSessions = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.customerSessions();
      setSessions(res.items || []);
    } catch (err) {
      setError(err.message || 'Không thể tải lịch sử gửi xe.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSessions();
  }, [loadSessions]);

  const filteredSessions = useMemo(() => {
    if (statusFilter === 'all') return sessions;
    return sessions.filter((s) => s.status === statusFilter);
  }, [sessions, statusFilter]);

  return (
    <div className="page-container">
      {error && <div className="notice-banner notice-danger">{error}</div>}

      <div className="toolbar-row">
        <div className="segmented-filter">
          <button
            type="button"
            className={`seg-btn ${statusFilter === 'all' ? 'active' : ''}`}
            onClick={() => setStatusFilter('all')}
          >
            Tất cả ({sessions.length})
          </button>
          <button
            type="button"
            className={`seg-btn ${statusFilter === 'active' ? 'active' : ''}`}
            onClick={() => setStatusFilter('active')}
          >
            Đang gửi ({sessions.filter((s) => s.status === 'active').length})
          </button>
          <button
            type="button"
            className={`seg-btn ${statusFilter === 'completed' ? 'active' : ''}`}
            onClick={() => setStatusFilter('completed')}
          >
            Đã ra bãi ({sessions.filter((s) => s.status === 'completed').length})
          </button>
        </div>

        <button
          type="button"
          className="btn btn-secondary"
          onClick={loadSessions}
          disabled={loading}
        >
          ↻ Làm mới
        </button>
      </div>

      <section className="card">
        <div className="card-header-row">
          <div>
            <h2>Lịch sử Check-in / Check-out của bạn</h2>
            <p className="card-subtitle">
              Toàn bộ các lượt xe ra/vào gắn với tài khoản và thẻ RFID của bạn.
            </p>
          </div>
        </div>

        <div className="table-responsive">
          <table className="data-table">
            <thead>
              <tr>
                <th>Mã lượt</th>
                <th>Mã thẻ (UID)</th>
                <th>Giờ vào bãi</th>
                <th>Giờ ra bãi</th>
                <th>Thời gian gửi</th>
                <th>Trạng thái</th>
              </tr>
            </thead>
            <tbody>
              {filteredSessions.length ? (
                filteredSessions.map((s) => {
                  const isActive = s.status === 'active' || !s.checked_out_at;
                  return (
                    <tr key={s.id}>
                      <td>#{s.id}</td>
                      <td>
                        <code className="uid-code">{s.uid}</code>
                      </td>
                      <td>{formatDateTime(s.checked_in_at)}</td>
                      <td>{formatDateTime(s.checked_out_at)}</td>
                      <td>{formatDuration(s.checked_in_at, s.checked_out_at)}</td>
                      <td>
                        <span
                          className={`badge ${
                            isActive ? 'badge-warning' : 'badge-success'
                          }`}
                        >
                          {isActive ? 'Đang trong bãi' : 'Đã ra bãi'}
                        </span>
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan={6} className="empty-cell">
                    {loading
                      ? 'Đang tải lịch sử...'
                      : 'Chưa có lượt gửi xe nào trong mục này.'}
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
