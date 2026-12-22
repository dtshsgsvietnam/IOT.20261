import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../../api/client';
import { formatDateTime } from '../../utils/format';

const EMPTY_CREATE_FORM = {
  fullName: '',
  phone: '',
  username: '',
  uid: '',
  password: '',
};

export default function AdminCustomersPage() {
  const [customers, setCustomers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusTab, setStatusTab] = useState('all');

  // Modal thêm khách mới
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [createForm, setCreateForm] = useState(EMPTY_CREATE_FORM);
  const [creating, setCreating] = useState(false);

  // Modal sửa thông tin khách
  const [editingCustomer, setEditingCustomer] = useState(null);
  const [editForm, setEditForm] = useState({ fullName: '', phone: '' });
  const [savingEdit, setSavingEdit] = useState(false);

  // Modal đổi thẻ RFID
  const [changingCardCustomer, setChangingCardCustomer] = useState(null);
  const [newCardUid, setNewCardUid] = useState('');
  const [savingCard, setSavingCard] = useState(false);

  // Khóa/mở khóa thẻ
  const [togglingCardId, setTogglingCardId] = useState(null);

  const loadCustomers = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.adminCustomers();
      setCustomers(res.items || []);
    } catch (err) {
      setError(err.message || 'Không thể tải danh sách khách hàng.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadCustomers();
  }, [loadCustomers]);

  const lockedCount = useMemo(
    () => customers.filter((c) => Boolean(c.locked)).length,
    [customers]
  );
  const activeCount = customers.length - lockedCount;

  const filteredCustomers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return customers.filter((c) => {
      if (statusTab === 'active' && c.locked) return false;
      if (statusTab === 'locked' && !c.locked) return false;
      if (!q) return true;
      return (
        c.full_name?.toLowerCase().includes(q) ||
        c.username?.toLowerCase().includes(q) ||
        c.phone?.toLowerCase().includes(q) ||
        c.uid?.toLowerCase().includes(q)
      );
    });
  }, [customers, searchQuery, statusTab]);

  const handleCreateSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSuccessMsg('');
    setCreating(true);
    try {
      const payload = {
        fullName: createForm.fullName.trim(),
        phone: createForm.phone.trim() || null,
        username: createForm.username.trim(),
        uid: createForm.uid.trim().toUpperCase(),
      };
      if (createForm.password) {
        payload.password = createForm.password;
      }
      const created = await api.createCustomer(payload);
      setSuccessMsg(
        `Đã thêm khách hàng "${created.full_name}" (tài khoản ${created.username}, thẻ ${created.uid}).`
      );
      setCreateForm(EMPTY_CREATE_FORM);
      setShowCreateForm(false);
      await loadCustomers();
    } catch (err) {
      setError(err.message || 'Thêm khách hàng thất bại.');
    } finally {
      setCreating(false);
    }
  };

  const openEditModal = (customer) => {
    setError('');
    setSuccessMsg('');
    setEditingCustomer(customer);
    setEditForm({
      fullName: customer.full_name || '',
      phone: customer.phone || '',
    });
  };

  const handleEditSubmit = async (e) => {
    e.preventDefault();
    if (!editingCustomer) return;
    setSavingEdit(true);
    setError('');
    try {
      await api.updateCustomer(editingCustomer.id, {
        fullName: editForm.fullName.trim(),
        phone: editForm.phone.trim() || null,
      });
      setSuccessMsg(`Đã cập nhật thông tin khách hàng "${editForm.fullName.trim()}".`);
      setEditingCustomer(null);
      await loadCustomers();
    } catch (err) {
      setError(err.message || 'Cập nhật khách hàng thất bại.');
    } finally {
      setSavingEdit(false);
    }
  };

  const openChangeCardModal = (customer) => {
    setError('');
    setSuccessMsg('');
    setChangingCardCustomer(customer);
    setNewCardUid(customer.uid || '');
  };

  const handleChangeCardSubmit = async (e) => {
    e.preventDefault();
    if (!changingCardCustomer) return;
    const cleanUid = newCardUid.trim().toUpperCase();
    if (!cleanUid) return;

    setSavingCard(true);
    setError('');
    try {
      await api.updateCustomerCard(changingCardCustomer.id, { uid: cleanUid });
      setSuccessMsg(
        `Đã đổi mã thẻ cho khách hàng "${changingCardCustomer.full_name}" sang ${cleanUid}.`
      );
      setChangingCardCustomer(null);
      await loadCustomers();
    } catch (err) {
      setError(err.message || 'Đổi mã thẻ thất bại.');
    } finally {
      setSavingCard(false);
    }
  };

  const handleToggleLock = async (customer) => {
    const nextLocked = !customer.locked;
    setTogglingCardId(customer.id);
    setError('');
    setSuccessMsg('');
    try {
      await api.updateCustomerCard(customer.id, { locked: nextLocked });
      setSuccessMsg(
        `Đã ${nextLocked ? 'khóa' : 'mở khóa'} thẻ ${customer.uid} của "${customer.full_name}".`
      );
      await loadCustomers();
    } catch (err) {
      setError(err.message || 'Thao tác khóa/mở khóa thẻ thất bại.');
    } finally {
      setTogglingCardId(null);
    }
  };

  return (
    <div className="page-container sessions-page">
      {/* Thanh công cụ trên cùng */}
      <div className="parking-toolbar">
        <div className="session-tabs" role="tablist" aria-label="Lọc trạng thái thẻ">
          <button
            type="button"
            role="tab"
            aria-selected={statusTab === 'all'}
            className={`session-tab ${statusTab === 'all' ? 'active' : ''}`}
            onClick={() => setStatusTab('all')}
          >
            Tất cả <span className="session-tab-count">{customers.length}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={statusTab === 'active'}
            className={`session-tab ${statusTab === 'active' ? 'active' : ''}`}
            onClick={() => setStatusTab('active')}
          >
            Hoạt động <span className="session-tab-count">{activeCount}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={statusTab === 'locked'}
            className={`session-tab ${statusTab === 'locked' ? 'active' : ''}`}
            onClick={() => setStatusTab('locked')}
          >
            Đã khóa <span className="session-tab-count">{lockedCount}</span>
          </button>
        </div>

        <div className="toolbar-actions">
          <button
            type="button"
            className="btn btn-accent parking-refresh-btn"
            onClick={() => {
              setShowCreateForm(true);
              setError('');
            }}
          >
            + Thêm khách hàng
          </button>
          <button
            type="button"
            className="btn btn-soft parking-refresh-btn"
            onClick={loadCustomers}
            disabled={loading}
          >
            {loading ? 'Đang tải...' : '↻ Làm mới'}
          </button>
        </div>
      </div>

      {error && <div className="notice-banner notice-danger">{error}</div>}
      {successMsg && <div className="notice-banner notice-success">{successMsg}</div>}

      {/* Bảng danh sách khách hàng */}
      <section className="parking-panel">
        <div className="parking-panel-header">
          <h2>Danh sách khách hàng</h2>
          <input
            type="search"
            className="panel-search-input"
            placeholder="Tìm họ tên, SĐT, tài khoản, UID..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </div>

        <div className="table-responsive">
          <table className="data-table">
            <thead>
              <tr>
                <th>ID</th>
                <th>Họ và tên</th>
                <th>Số điện thoại</th>
                <th>Tài khoản</th>
                <th>Mã thẻ (UID)</th>
                <th>Trạng thái thẻ</th>
                <th>Ngày đăng ký</th>
                <th>Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {filteredCustomers.length ? (
                filteredCustomers.map((c) => (
                  <tr key={c.id}>
                    <td>#{c.id}</td>
                    <td>
                      <strong>{c.full_name}</strong>
                    </td>
                    <td>{c.phone || '—'}</td>
                    <td>
                      <code>{c.username}</code>
                    </td>
                    <td>
                      <code className="uid-code">{c.uid}</code>
                    </td>
                    <td>
                      <span
                        className={`badge ${
                          c.locked ? 'badge-danger' : 'badge-success'
                        }`}
                      >
                        {c.locked ? 'Đã khóa' : 'Hoạt động'}
                      </span>
                    </td>
                    <td>{formatDateTime(c.created_at)}</td>
                    <td>
                      <div className="action-btn-group">
                        <button
                          type="button"
                          className="btn btn-soft btn-table-action"
                          onClick={() => openEditModal(c)}
                        >
                          Sửa
                        </button>
                        <button
                          type="button"
                          className="btn btn-soft btn-table-action"
                          onClick={() => openChangeCardModal(c)}
                        >
                          Đổi thẻ
                        </button>
                        <button
                          type="button"
                          className={`btn btn-table-action ${
                            c.locked ? 'btn-accent' : 'btn-danger-outline'
                          }`}
                          disabled={togglingCardId === c.id}
                          onClick={() => handleToggleLock(c)}
                        >
                          {togglingCardId === c.id
                            ? '...'
                            : c.locked
                            ? 'Mở khóa'
                            : 'Khóa thẻ'}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={8} className="empty-cell">
                    {loading ? 'Đang tải danh sách...' : 'Không có khách hàng nào.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Modal Thêm khách hàng mới */}
      {showCreateForm && (
        <div
          className="modal-backdrop"
          onClick={() => !creating && setShowCreateForm(false)}
        >
          <div
            className="modal-card modal-card-wide"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-header-row">
              <h3>Thêm khách hàng mới</h3>
              <button
                type="button"
                className="modal-close-btn"
                onClick={() => setShowCreateForm(false)}
                disabled={creating}
                aria-label="Đóng"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleCreateSubmit} className="modal-form form-grid-2">
              <div className="form-group">
                <label htmlFor="cust-fullname">Họ và tên *</label>
                <input
                  id="cust-fullname"
                  type="text"
                  placeholder="VD: Nguyễn Văn An"
                  value={createForm.fullName}
                  onChange={(e) =>
                    setCreateForm({ ...createForm, fullName: e.target.value })
                  }
                  autoFocus
                  required
                />
              </div>

              <div className="form-group">
                <label htmlFor="cust-phone">Số điện thoại</label>
                <input
                  id="cust-phone"
                  type="tel"
                  placeholder="VD: 0901234567"
                  value={createForm.phone}
                  onChange={(e) =>
                    setCreateForm({ ...createForm, phone: e.target.value })
                  }
                />
              </div>

              <div className="form-group">
                <label htmlFor="cust-username">Tên đăng nhập *</label>
                <input
                  id="cust-username"
                  type="text"
                  placeholder="VD: nguyenvanan"
                  value={createForm.username}
                  onChange={(e) =>
                    setCreateForm({ ...createForm, username: e.target.value })
                  }
                  required
                />
              </div>

              <div className="form-group">
                <label htmlFor="cust-uid">Mã thẻ RFID (UID) *</label>
                <input
                  id="cust-uid"
                  type="text"
                  placeholder="VD: DEMO-002 hoặc 3A-AB-26-35"
                  value={createForm.uid}
                  onChange={(e) =>
                    setCreateForm({ ...createForm, uid: e.target.value })
                  }
                  required
                />
              </div>

              <div className="form-group form-col-span-2">
                <label htmlFor="cust-password">
                  Mật khẩu (tối thiểu 8 ký tự, bỏ trống dùng mặc định)
                </label>
                <input
                  id="cust-password"
                  type="password"
                  minLength={8}
                  placeholder="Nhập tối thiểu 8 ký tự"
                  value={createForm.password}
                  onChange={(e) =>
                    setCreateForm({ ...createForm, password: e.target.value })
                  }
                />
              </div>

              <div className="form-actions form-col-span-2">
                <button
                  type="button"
                  className="btn btn-soft btn-small"
                  onClick={() => setShowCreateForm(false)}
                  disabled={creating}
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="btn btn-accent btn-small"
                  disabled={creating}
                >
                  {creating ? 'Đang lưu...' : 'Tạo khách hàng'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Sửa thông tin khách hàng */}
      {editingCustomer && (
        <div
          className="modal-backdrop"
          onClick={() => !savingEdit && setEditingCustomer(null)}
        >
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header-row">
              <h3>Sửa thông tin #{editingCustomer.id}</h3>
              <button
                type="button"
                className="modal-close-btn"
                onClick={() => setEditingCustomer(null)}
                disabled={savingEdit}
                aria-label="Đóng"
              >
                ✕
              </button>
            </div>
            <p className="card-subtitle">Tài khoản: {editingCustomer.username}</p>

            <form onSubmit={handleEditSubmit} className="modal-form">
              <div className="form-group">
                <label htmlFor="edit-fullname">Họ và tên *</label>
                <input
                  id="edit-fullname"
                  type="text"
                  value={editForm.fullName}
                  onChange={(e) =>
                    setEditForm({ ...editForm, fullName: e.target.value })
                  }
                  required
                />
              </div>

              <div className="form-group">
                <label htmlFor="edit-phone">Số điện thoại</label>
                <input
                  id="edit-phone"
                  type="tel"
                  value={editForm.phone}
                  onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })}
                  placeholder="Để trống nếu muốn xóa SĐT"
                />
              </div>

              <div className="form-actions">
                <button
                  type="button"
                  className="btn btn-soft btn-small"
                  onClick={() => setEditingCustomer(null)}
                  disabled={savingEdit}
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="btn btn-accent btn-small"
                  disabled={savingEdit}
                >
                  {savingEdit ? 'Đang lưu...' : 'Lưu thay đổi'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Đổi mã thẻ RFID */}
      {changingCardCustomer && (
        <div
          className="modal-backdrop"
          onClick={() => !savingCard && setChangingCardCustomer(null)}
        >
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header-row">
              <h3>Đổi thẻ RFID</h3>
              <button
                type="button"
                className="modal-close-btn"
                onClick={() => setChangingCardCustomer(null)}
                disabled={savingCard}
                aria-label="Đóng"
              >
                ✕
              </button>
            </div>
            <p className="card-subtitle">
              {changingCardCustomer.full_name} · Thẻ hiện tại:{' '}
              <code className="uid-code">{changingCardCustomer.uid}</code>
            </p>

            <form onSubmit={handleChangeCardSubmit} className="modal-form">
              <div className="form-group">
                <label htmlFor="change-uid">Mã thẻ RFID (UID) mới *</label>
                <input
                  id="change-uid"
                  type="text"
                  value={newCardUid}
                  onChange={(e) => setNewCardUid(e.target.value)}
                  placeholder="VD: DEMO-009 hoặc 3A-AB-26-35"
                  autoFocus
                  required
                />
              </div>

              <div className="form-actions">
                <button
                  type="button"
                  className="btn btn-soft btn-small"
                  onClick={() => setChangingCardCustomer(null)}
                  disabled={savingCard}
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="btn btn-accent btn-small"
                  disabled={savingCard}
                >
                  {savingCard ? 'Đang đổi...' : 'Xác nhận đổi thẻ'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
