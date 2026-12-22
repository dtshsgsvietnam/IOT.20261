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

  const activeCount = useMemo(
    () => sessions.filter((s) => s.status === 'active' || !s.checked_out_at).length,
    [sessions]
  );
  const completedCount = sessions.length - activeCount;

  const filteredSessions = useMemo(() => {
    if (statusFilter === 'active') {
      return sessions.filter((s) => s.status === 'active' || !s.checked_out_at);
    }
    if (statusFilter === 'completed') {
      return sessions.filter((s) => s.status !== 'active' && Boolean(s.checked_out_at));
    }
    return sessions;
  }, [sessions, statusFilter]);

  return (
    <div className="page-container sessions-page">
      <div className="parking-toolbar">
        <div className="session-tabs" role="tablist" aria-label="Lọc trạng thái gửi xe">
          <button
            type="button"
            role="tab"
            aria-selected={statusFilter === 'all'}
            className={`session-tab ${statusFilter === 'all' ? 'active' : ''}`}
            onClick={() => setStatusFilter('all')}
          >
            Tất cả <span className="session-tab-count">{sessions.length}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={statusFilter === 'active'}
            className={`session-tab ${statusFilter === 'active' ? 'active' : ''}`}
            onClick={() => setStatusFilter('active')}
          >
            Đang trong bãi <span className="session-tab-count">{activeCount}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={statusFilter === 'completed'}
            className={`session-tab ${statusFilter === 'completed' ? 'active' : ''}`}
            onClick={() => setStatusFilter('completed')}
          >
            Đã hoàn tất <span className="session-tab-count">{completedCount}</span>
          </button>
        </div>

        <button
          type="button"
          className="btn btn-soft parking-refresh-btn"
          onClick={loadSessions}
          disabled={loading}
        >
          {loading ? 'Đang tải...' : '↻ Làm mới'}
        </button>
      </div>

      {error && <div className="notice-banner notice-danger">{error}</div>}

      <section className="parking-panel">
        <div className="parking-panel-header">
          <h2>Danh sách lượt gửi xe</h2>
        </div>

        <div className="table-responsive">
          <table className="data-table">
            <thead>
              <tr>
                <th>Mã lượt</th>
                <th>Mã thẻ (UID)</th>
                <th>Giờ vào</th>
                <th>Giờ ra</th>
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
                      <td>
                        {isActive ? (
                          <span className="session-pending-text">Chưa ra</span>
                        ) : (
                          formatDateTime(s.checked_out_at)
                        )}
                      </td>
                      <td>{formatDuration(s.checked_in_at, s.checked_out_at)}</td>
                      <td>
                        <span
                          className={`badge ${
                            isActive ? 'badge-info' : 'badge-success'
                          }`}
                        >
                          {isActive ? 'Đang trong bãi' : 'Đã hoàn tất'}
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
