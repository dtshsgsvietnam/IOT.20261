import { useCallback, useEffect, useState } from 'react';
import { api } from '../../api/client';
import { formatDateTime, formatDuration } from '../../utils/format';

const PAGE_LIMIT = 20;

export default function AdminSessionsPage() {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [actionMessage, setActionMessage] = useState('');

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

  // Check-in thủ công (MVP test API)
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
      setActionMessage(`Đã ghi nhận check-in thủ công cho thẻ ${cleanUid}.`);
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

  return (
    <div className="page-container">
      {error && <div className="notice-banner notice-danger">{error}</div>}
      {actionMessage && (
        <div className="notice-banner notice-success">{actionMessage}</div>
      )}

      {/* Bộ lọc tìm kiếm theo UID & khoảng ngày */}
      <section className="card">
        <div className="card-header-row">
          <div>
            <h2>Tìm kiếm & Lọc lịch sử ra/vào</h2>
            <p className="card-subtitle">
              Tra cứu theo mã thẻ UID chính xác và khoảng ngày khách check-in.
            </p>
          </div>
        </div>

        <form onSubmit={handleApplyFilter} className="filter-grid">
          <div className="form-group">
            <label htmlFor="filter-uid">Mã thẻ RFID (UID)</label>
            <input
              id="filter-uid"
              type="text"
              placeholder="VD: DEMO-001 hoặc 3A AB 26 35"
              value={uidInput}
              onChange={(e) => setUidInput(e.target.value)}
            />
          </div>

          <div className="form-group">
            <label htmlFor="filter-from">Từ ngày</label>
            <input
              id="filter-from"
              type="date"
              value={fromInput}
              onChange={(e) => setFromInput(e.target.value)}
            />
          </div>

          <div className="form-group">
            <label htmlFor="filter-to">Đến ngày</label>
            <input
              id="filter-to"
              type="date"
              value={toInput}
              onChange={(e) => setToInput(e.target.value)}
            />
          </div>

          <div className="filter-buttons">
            <button type="submit" className="btn btn-primary" disabled={loading}>
              Tìm kiếm
            </button>
            {hasFilters && (
              <button
                type="button"
                className="btn btn-secondary"
                onClick={handleClearFilter}
              >
                Xóa lọc
              </button>
            )}
          </div>
        </form>
      </section>

      {/* Công cụ Check-in thủ công phục vụ test MVP */}
      <section className="card">
        <div className="card-header-row">
          <div>
            <h2>Ghi nhận lượt vào thủ công (MVP)</h2>
            <p className="card-subtitle">
              Dùng để kiểm thử nghiệp vụ phiên gửi xe trên CSDL khi chưa nối MQTT consumer
              (tự động kiểm tra thẻ lạ, thẻ bị khóa hoặc bãi đầy).
            </p>
          </div>
        </div>

        <form onSubmit={handleManualCheckIn} className="inline-action-form">
          <input
            type="text"
            placeholder="Nhập mã UID thẻ khách hàng (VD: DEMO-001)"
            value={manualUid}
            onChange={(e) => setManualUid(e.target.value)}
            disabled={checkingIn}
            required
          />
          <button type="submit" className="btn btn-primary" disabled={checkingIn}>
            {checkingIn ? 'Đang xử lý...' : '+ Check-in thủ công'}
          </button>
        </form>
      </section>

      {/* Bảng lịch sử toàn bộ lượt check-in / check-out */}
      <section className="card">
        <div className="card-header-row">
          <h2>Danh sách lượt Check-in / Check-out</h2>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={loadSessions}
            disabled={loading}
          >
            ↻ Làm mới
          </button>
        </div>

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
              {items.length ? (
                items.map((s) => {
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
                      <td>{formatDateTime(s.checked_out_at)}</td>
                      <td>{formatDuration(s.checked_in_at, s.checked_out_at)}</td>
                      <td>
                        <span
                          className={`badge ${
                            isActive ? 'badge-warning' : 'badge-success'
                          }`}
                        >
                          {isActive ? 'Đang trong bãi' : 'Đã hoàn tất'}
                        </span>
                      </td>
                      <td>
                        {isActive ? (
                          <button
                            type="button"
                            className="btn btn-small btn-secondary"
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
                      : 'Không tìm thấy lượt ra/vào nào khớp điều kiện.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="pagination-row">
          <span className="muted-text">
            Hiển thị {items.length} kết quả (Vị trí bắt đầu: {offset + 1})
          </span>
          <div className="btn-row">
            <button
              type="button"
              className="btn btn-secondary btn-small"
              disabled={offset === 0 || loading}
              onClick={() => setOffset((o) => Math.max(0, o - PAGE_LIMIT))}
            >
              ← Trang trước
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-small"
              disabled={items.length < PAGE_LIMIT || loading}
              onClick={() => setOffset((o) => o + PAGE_LIMIT)}
            >
              Trang sau →
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
