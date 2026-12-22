import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../../api/client';
import { formatDateTime, formatDuration } from '../../utils/format';

const PAGE_LIMIT = 20;

export default function AdminSessionsPage() {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [actionMessage, setActionMessage] = useState('');

  // Tab lọc nhanh theo trạng thái trên danh sách hiện tại
  const [statusTab, setStatusTab] = useState('all');

  // Bộ lọc trên form và bộ lọc đang áp dụng
  const [uidInput, setUidInput] = useState('');
  const [fromInput, setFromInput] = useState('');
  const [toInput, setToInput] = useState('');
  const [appliedFilters, setAppliedFilters] = useState({
    uid: '',
    from: '',
    to: '',
  });
  const [offset, setOffset] = useState(0);

  // Check-in thủ công (mở qua popup để gọn giao diện chính)
  const [showCheckInModal, setShowCheckInModal] = useState(false);
  const [manualUid, setManualUid] = useState('');
  const [checkingIn, setCheckingIn] = useState(false);
  const [checkingOutId, setCheckingOutId] = useState(null);

  const loadSessions = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.adminSessions({
        uid: appliedFilters.uid.trim().toUpperCase() || undefined,
        from: appliedFilters.from || undefined,
        to: appliedFilters.to || undefined,
        limit: PAGE_LIMIT,
        offset,
      });
      setItems(res.items || []);
    } catch (err) {
      setError(err.message || 'Không thể tải lịch sử ra/vào.');
    } finally {
      setLoading(false);
    }
  }, [appliedFilters, offset]);

  useEffect(() => {
    loadSessions();
  }, [loadSessions]);

  const handleApplyFilter = (e) => {
    e.preventDefault();
    setActionMessage('');
    if (fromInput && toInput && fromInput > toInput) {
      setError('Ngày bắt đầu không được lớn hơn ngày kết thúc.');
      return;
    }
    setOffset(0);
    setAppliedFilters({
      uid: uidInput.trim().toUpperCase(),
      from: fromInput,
      to: toInput,
    });
  };

  const handleClearFilter = () => {
    setUidInput('');
    setFromInput('');
    setToInput('');
    setOffset(0);
    setError('');
    setAppliedFilters({ uid: '', from: '', to: '' });
  };

  const handleManualCheckIn = async (e) => {
    e.preventDefault();
    const cleanUid = manualUid.trim().toUpperCase();
    if (!cleanUid) return;
    setCheckingIn(true);
    setError('');
    setActionMessage('');
    try {
      await api.manualCheckIn(cleanUid);
      setManualUid('');
      setShowCheckInModal(false);
      setActionMessage(`Đã ghi nhận lượt vào cho thẻ ${cleanUid}.`);
      await loadSessions();
    } catch (err) {
      setError(err.message || 'Check-in thủ công thất bại.');
    } finally {
      setCheckingIn(false);
    }
  };

  const handleManualCheckOut = async (session) => {
    setCheckingOutId(session.id);
    setError('');
    setActionMessage('');
    try {
      await api.manualCheckOut(session.id);
      setActionMessage(`Đã kết thúc lượt gửi #${session.id} (thẻ ${session.uid}).`);
      await loadSessions();
    } catch (err) {
      setError(err.message || 'Check-out thủ công thất bại.');
    } finally {
      setCheckingOutId(null);
    }
  };

  const hasFilters = Boolean(appliedFilters.uid || appliedFilters.from || appliedFilters.to);

  const activeCount = useMemo(
    () => items.filter((s) => s.status === 'active' || !s.checked_out_at).length,
    [items]
  );
  const completedCount = items.length - activeCount;

  const visibleItems = useMemo(() => {
    if (statusTab === 'active') {
      return items.filter((s) => s.status === 'active' || !s.checked_out_at);
    }
    if (statusTab === 'completed') {
      return items.filter((s) => s.status !== 'active' && Boolean(s.checked_out_at));
    }
    return items;
  }, [items, statusTab]);

  return (
    <div className="page-container sessions-page">
      <div className="parking-toolbar">
        <div className="session-tabs" role="tablist" aria-label="Lọc trạng thái lượt gửi">
          <button
            type="button"
            role="tab"
            aria-selected={statusTab === 'all'}
            className={`session-tab ${statusTab === 'all' ? 'active' : ''}`}
            onClick={() => setStatusTab('all')}
          >
            Tất cả <span className="session-tab-count">{items.length}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={statusTab === 'active'}
            className={`session-tab ${statusTab === 'active' ? 'active' : ''}`}
            onClick={() => setStatusTab('active')}
          >
            Đang trong bãi <span className="session-tab-count">{activeCount}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={statusTab === 'completed'}
            className={`session-tab ${statusTab === 'completed' ? 'active' : ''}`}
            onClick={() => setStatusTab('completed')}
          >
            Đã hoàn tất <span className="session-tab-count">{completedCount}</span>
          </button>
        </div>

        <div className="toolbar-actions">
          <button
            type="button"
            className="btn btn-accent parking-refresh-btn"
            onClick={() => {
              setError('');
              setShowCheckInModal(true);
            }}
          >
            + Check-in thủ công
          </button>
          <button
            type="button"
            className="btn btn-soft parking-refresh-btn"
            onClick={loadSessions}
            disabled={loading}
          >
            {loading ? 'Đang tải...' : '↻ Làm mới'}
          </button>
        </div>
      </div>

      {error && <div className="notice-banner notice-danger">{error}</div>}
      {actionMessage && (
        <div className="notice-banner notice-success">{actionMessage}</div>
      )}

      {/* Bảng lịch sử tích hợp bộ lọc gọn gàng */}
      <section className="parking-panel">
        <div className="parking-panel-header">
          <h2>Danh sách lượt gửi xe</h2>
        </div>

        <form onSubmit={handleApplyFilter} className="session-filter-bar">
          <div className="session-filter-field session-filter-uid">
            <label htmlFor="filter-uid">Mã thẻ (UID)</label>
            <input
              id="filter-uid"
              type="text"
              placeholder="VD: DEMO-001 hoặc 3A AB 26 35"
              value={uidInput}
              onChange={(e) => setUidInput(e.target.value)}
            />
          </div>

          <div className="session-filter-field">
            <label htmlFor="filter-from">Từ ngày</label>
            <input
              id="filter-from"
              type="date"
              value={fromInput}
              onChange={(e) => setFromInput(e.target.value)}
            />
          </div>

          <div className="session-filter-field">
            <label htmlFor="filter-to">Đến ngày</label>
            <input
              id="filter-to"
              type="date"
              value={toInput}
              onChange={(e) => setToInput(e.target.value)}
            />
          </div>

          <div className="session-filter-actions">
            <button type="submit" className="btn btn-accent btn-small" disabled={loading}>
              Tìm kiếm
            </button>
            {hasFilters && (
              <button
                type="button"
                className="btn btn-soft btn-small"
                onClick={handleClearFilter}
              >
                Xóa lọc
              </button>
            )}
          </div>
        </form>

        <div className="table-responsive">
          <table className="data-table">
            <thead>
              <tr>
                <th>Mã lượt</th>
                <th>Khách hàng</th>
                <th>Mã thẻ (UID)</th>
                <th>Giờ vào</th>
                <th>Giờ ra</th>
                <th>Thời gian gửi</th>
                <th>Trạng thái</th>
                <th>Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {visibleItems.length ? (
                visibleItems.map((s) => {
                  const isActive = s.status === 'active' || !s.checked_out_at;
                  return (
                    <tr key={s.id}>
                      <td>#{s.id}</td>
                      <td>
                        <strong>{s.full_name || '—'}</strong>
                      </td>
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
                      <td>
                        {isActive ? (
                          <button
                            type="button"
                            className="btn btn-soft btn-table-action"
                            disabled={checkingOutId === s.id}
                            onClick={() => handleManualCheckOut(s)}
                          >
                            {checkingOutId === s.id ? 'Đang xử lý...' : 'Check-out'}
                          </button>
                        ) : (
                          <span className="muted-text">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan={8} className="empty-cell">
                    {loading
                      ? 'Đang tải lịch sử...'
                      : 'Không tìm thấy lượt gửi xe nào khớp điều kiện.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="pagination-row">
          <span className="muted-text">
            Hiển thị {visibleItems.length} kết quả (Từ mục {offset + 1})
          </span>
          <div className="btn-row">
            <button
              type="button"
              className="btn btn-soft btn-small"
              disabled={offset === 0 || loading}
              onClick={() => setOffset((o) => Math.max(0, o - PAGE_LIMIT))}
            >
              ← Trang trước
            </button>
            <button
              type="button"
              className="btn btn-soft btn-small"
              disabled={items.length < PAGE_LIMIT || loading}
              onClick={() => setOffset((o) => o + PAGE_LIMIT)}
            >
              Trang sau →
            </button>
          </div>
        </div>
      </section>

      {/* Modal Check-in thủ công */}
      {showCheckInModal && (
        <div
          className="modal-backdrop"
          onClick={() => !checkingIn && setShowCheckInModal(false)}
        >
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header-row">
              <h3>Check-in thủ công</h3>
              <button
                type="button"
                className="modal-close-btn"
                onClick={() => setShowCheckInModal(false)}
                disabled={checkingIn}
                aria-label="Đóng"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleManualCheckIn} className="modal-form">
              <div className="form-group">
                <label htmlFor="manual-checkin-uid">Mã thẻ RFID (UID)</label>
                <input
                  id="manual-checkin-uid"
                  type="text"
                  placeholder="VD: DEMO-001 hoặc 3A AB 26 35"
                  value={manualUid}
                  onChange={(e) => setManualUid(e.target.value)}
                  disabled={checkingIn}
                  autoFocus
                  required
                />
              </div>

              <div className="form-actions">
                <button
                  type="button"
                  className="btn btn-soft btn-small"
                  onClick={() => setShowCheckInModal(false)}
                  disabled={checkingIn}
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="btn btn-accent btn-small"
                  disabled={checkingIn}
                >
                  {checkingIn ? 'Đang xử lý...' : 'Xác nhận vào bãi'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
