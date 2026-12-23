import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  confirmInvoicePayment,
  fetchAdminInvoices,
  formatCurrencyVnd,
  updatePricingConfig,
} from '../../utils/billingStore';
import { formatDateTime, formatDuration } from '../../utils/format';

function BillingKpiIcon({ type }) {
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

  if (type === 'paid') {
    return (
      <svg {...props}>
        <circle cx="12" cy="12" r="9" />
        <path d="M8.5 12.5l2.3 2.3 4.7-5.3" />
      </svg>
    );
  }
  if (type === 'unpaid') {
    return (
      <svg {...props}>
        <circle cx="12" cy="12" r="9" />
        <path d="M12 7v5l3 2" />
      </svg>
    );
  }
  if (type === 'pending') {
    return (
      <svg {...props}>
        <rect x="3" y="5.5" width="18" height="13" rx="2.5" />
        <path d="M3 10h18" />
        <path d="M7.5 14.5h3" />
      </svg>
    );
  }
  return (
    <svg {...props}>
      <path d="M12 3v18" />
      <path d="M16.5 7.5c0-1.7-2-3-4.5-3s-4.5 1.3-4.5 3 2 3 4.5 3 4.5 1.3 4.5 3-2 3-4.5 3-4.5-1.3-4.5-3" />
    </svg>
  );
}

export default function AdminBillingPage() {
  const [invoices, setInvoices] = useState([]);
  const [pricingForm, setPricingForm] = useState(null);
  const [loading, setLoading] = useState(true);
  const [savingPricing, setSavingPricing] = useState(false);
  const [confirmingId, setConfirmingId] = useState(null);
  const [showPricingEditor, setShowPricingEditor] = useState(false);

  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [statusFilter, setStatusFilter] = useState('all'); // 'all' | 'unpaid' | 'paid'
  const [searchQuery, setSearchQuery] = useState('');

  const loadBilling = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetchAdminInvoices();
      setInvoices(res.items || []);
      setPricingForm((prev) => prev || res.pricing);
    } catch (err) {
      setError(err.message || 'Không thể tải dữ liệu thanh toán.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadBilling();
    const onRealtime = (event) => { if (event.detail?.type?.startsWith('billing:') || event.detail?.type === 'access:passed') loadBilling(); };
    window.addEventListener('realtime:message', onRealtime);
    return () => window.removeEventListener('realtime:message', onRealtime);
  }, [loadBilling]);

  const handleSavePricing = async (e) => {
    e.preventDefault();
    if (!pricingForm) return;
    setSavingPricing(true);
    setError('');
    setSuccessMsg('');
    try {
      const res = await updatePricingConfig(pricingForm);
      setPricingForm(res.pricing);
      setSuccessMsg('Đã lưu cài đặt bảng giá và cập nhật lại hóa đơn chưa thu.');
      setShowPricingEditor(false);
      await loadBilling();
    } catch (err) {
      setError(err.message || 'Lưu bảng giá thất bại.');
    } finally {
      setSavingPricing(false);
    }
  };

  const handleConfirmPaid = async (invoice) => {
    setConfirmingId(invoice.sessionId);
    setError('');
    setSuccessMsg('');
    try {
      await confirmInvoicePayment(
        invoice,
        invoice.paymentStatus === 'pending_confirm' ? 'Chuyển khoản QR' : 'Tiền mặt / QR'
      );
      setSuccessMsg(
        `Đã xác nhận thu ${formatCurrencyVnd(invoice.amount)} cho hóa đơn ${invoice.invoiceCode}.`
      );
      await loadBilling();
    } catch (err) {
      setError(err.message || 'Xác nhận thu tiền thất bại.');
    } finally {
      setConfirmingId(null);
    }
  };

  const stats = useMemo(() => {
    let paidTotal = 0;
    let paidCount = 0;
    let unpaidTotal = 0;
    let unpaidCount = 0;
    let pendingConfirmCount = 0;

    for (const inv of invoices) {
      if (inv.paymentStatus === 'paid') {
        paidTotal += inv.amount;
        paidCount += 1;
      } else {
        unpaidTotal += inv.amount;
        unpaidCount += 1;
        if (inv.paymentStatus === 'pending_confirm') pendingConfirmCount += 1;
      }
    }
    return { paidTotal, paidCount, unpaidTotal, unpaidCount, pendingConfirmCount };
  }, [invoices]);

  const filteredInvoices = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return invoices.filter((inv) => {
      if (statusFilter === 'paid' && inv.paymentStatus !== 'paid') return false;
      if (statusFilter === 'unpaid' && inv.paymentStatus === 'paid') return false;
      if (!q) return true;
      return (
        inv.invoiceCode.toLowerCase().includes(q) ||
        inv.customerName?.toLowerCase().includes(q) ||
        inv.uid?.toLowerCase().includes(q)
      );
    });
  }, [invoices, statusFilter, searchQuery]);

  return (
    <div className="page-container parking-dashboard">
      {/* Thống kê tổng hợp thu phí */}
      <section className="parking-kpi-cards" aria-label="Thống kê thanh toán">
        <div className="kpi-tile">
          <div className="kpi-tile-icon kpi-icon-free">
            <BillingKpiIcon type="paid" />
          </div>
          <div className="kpi-tile-body">
            <strong className="kpi-tile-value kpi-value-money">
              {formatCurrencyVnd(stats.paidTotal)}
            </strong>
            <span className="kpi-tile-label">Đã thu</span>
          </div>
        </div>

        <div className="kpi-tile">
          <div className="kpi-tile-icon kpi-icon-warning">
            <BillingKpiIcon type="unpaid" />
          </div>
          <div className="kpi-tile-body">
            <strong className="kpi-tile-value kpi-value-money">
              {formatCurrencyVnd(stats.unpaidTotal)}
            </strong>
            <span className="kpi-tile-label">Chờ thu</span>
          </div>
        </div>

        <div className="kpi-tile">
          <div className="kpi-tile-icon kpi-icon-occupied">
            <BillingKpiIcon type="pending" />
          </div>
          <div className="kpi-tile-body">
            <strong className="kpi-tile-value">{stats.pendingConfirmCount}</strong>
            <span className="kpi-tile-label">Báo đã CK</span>
          </div>
        </div>

        <div className="kpi-tile">
          <div className="kpi-tile-icon kpi-icon-total">
            <BillingKpiIcon type="rate" />
          </div>
          <div className="kpi-tile-body">
            <strong className="kpi-tile-value kpi-value-money">
              {pricingForm?.mode === 'flat'
                ? formatCurrencyVnd(pricingForm.flatFee)
                : formatCurrencyVnd(pricingForm?.firstHourFee || 5000)}
            </strong>
            <span className="kpi-tile-label">
              {pricingForm?.mode === 'flat' ? 'Giá / lượt' : 'Giá giờ đầu'}
            </span>
          </div>
        </div>
      </section>

      {/* Thanh công cụ */}
      <div className="parking-toolbar">
        <div className="session-tabs" role="tablist" aria-label="Lọc trạng thái hóa đơn">
          <button
            type="button"
            role="tab"
            aria-selected={statusFilter === 'all'}
            className={`session-tab ${statusFilter === 'all' ? 'active' : ''}`}
            onClick={() => setStatusFilter('all')}
          >
            Tất cả <span className="session-tab-count">{invoices.length}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={statusFilter === 'unpaid'}
            className={`session-tab ${statusFilter === 'unpaid' ? 'active' : ''}`}
            onClick={() => setStatusFilter('unpaid')}
          >
            Chờ thu <span className="session-tab-count">{stats.unpaidCount}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={statusFilter === 'paid'}
            className={`session-tab ${statusFilter === 'paid' ? 'active' : ''}`}
            onClick={() => setStatusFilter('paid')}
          >
            Đã thu <span className="session-tab-count">{stats.paidCount}</span>
          </button>
        </div>

        <div className="toolbar-actions">
          <button
            type="button"
            className="btn btn-accent parking-refresh-btn"
            onClick={() => setShowPricingEditor(true)}
            disabled={!pricingForm}
          >
            Cài đặt bảng giá
          </button>
          <button
            type="button"
            className="btn btn-soft parking-refresh-btn"
            onClick={loadBilling}
            disabled={loading}
          >
            {loading ? 'Đang tải...' : '↻ Làm mới'}
          </button>
        </div>
      </div>

      {error && <div className="notice-banner notice-danger">{error}</div>}
      {successMsg && <div className="notice-banner notice-success">{successMsg}</div>}

      {/* Bảng danh sách hóa đơn */}
      <section className="parking-panel">
        <div className="parking-panel-header">
          <h2>Danh sách hóa đơn</h2>
          <input
            type="search"
            className="panel-search-input"
            placeholder="Tìm mã HĐ, khách hàng, UID..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </div>

        <div className="table-responsive">
          <table className="data-table">
            <thead>
              <tr>
                <th>Mã HĐ</th>
                <th>Khách hàng</th>
                <th>Thời gian</th>
                <th>Thời lượng</th>
                <th>Số tiền</th>
                <th>Trạng thái</th>
                <th>Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {filteredInvoices.length ? (
                filteredInvoices.map((inv) => {
                  const isPaid = inv.paymentStatus === 'paid';
                  const isPending = inv.paymentStatus === 'pending_confirm';
                  return (
                    <tr key={inv.sessionId}>
                      <td>
                        <strong>{inv.invoiceCode}</strong>
                        <div className="table-subtext">
                          {inv.sessionStatus === 'active' ? 'Đang gửi' : 'Đã ra bãi'}
                        </div>
                      </td>
                      <td>
                        <div>
                          <strong>{inv.customerName}</strong>
                        </div>
                        <code className="uid-code">{inv.uid}</code>
                      </td>
                      <td>
                        <div>Vào: {formatDateTime(inv.checkedInAt)}</div>
                        <div className="table-subtext">
                          Ra:{' '}
                          {inv.checkedOutAt ? (
                            formatDateTime(inv.checkedOutAt)
                          ) : (
                            <span className="session-pending-text">Chưa ra</span>
                          )}
                        </div>
                      </td>
                      <td>
                        <div>
                          <strong>
                            {formatDuration(inv.checkedInAt, inv.checkedOutAt)}
                          </strong>
                        </div>
                        <div className="table-subtext">{inv.breakdown}</div>
                      </td>
                      <td>
                        <strong className="price-highlight">
                          {formatCurrencyVnd(inv.amount)}
                        </strong>
                      </td>
                      <td>
                        {isPaid ? (
                          <div>
                            <span className="badge badge-success">Đã thu</span>
                            {inv.paidAt && (
                              <div className="table-subtext" style={{ marginTop: 4 }}>
                                {formatDateTime(inv.paidAt)}
                              </div>
                            )}
                          </div>
                        ) : isPending ? (
                          <span className="badge badge-warning">Chờ xác nhận CK</span>
                        ) : (
                          <span className="badge badge-danger">Chưa thu</span>
                        )}
                      </td>
                      <td>
                        {!isPaid ? (
                          <button
                            type="button"
                            className="btn btn-accent btn-table-action"
                            disabled={confirmingId === inv.sessionId || inv.sessionStatus !== 'completed'}
                            onClick={() => handleConfirmPaid(inv)}
                          >
                            {confirmingId === inv.sessionId
                              ? 'Đang lưu...'
                              : 'Xác nhận thu'}
                          </button>
                        ) : (
                          <span className="muted-text">
                            {inv.paymentMethod || 'Hoàn tất'}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan={7} className="empty-cell">
                    {loading
                      ? 'Đang tải danh sách hóa đơn...'
                      : 'Không có hóa đơn nào khớp bộ lọc.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Modal Cài đặt bảng giá & tài khoản QR */}
      {showPricingEditor && pricingForm && (
        <div
          className="modal-backdrop"
          onClick={() => !savingPricing && setShowPricingEditor(false)}
        >
          <div
            className="modal-card modal-card-wide"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-header-row">
              <h3>Cài đặt bảng giá & QR</h3>
              <button
                type="button"
                className="modal-close-btn"
                onClick={() => setShowPricingEditor(false)}
                disabled={savingPricing}
                aria-label="Đóng"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSavePricing} className="modal-form form-grid-2">
              <div className="form-group">
                <label htmlFor="price-mode">Phương thức tính phí</label>
                <select
                  id="price-mode"
                  value={pricingForm.mode}
                  onChange={(e) =>
                    setPricingForm({ ...pricingForm, mode: e.target.value })
                  }
                >
                  <option value="hourly">Tính theo giờ (làm tròn block 1h)</option>
                  <option value="flat">Đồng giá theo lượt</option>
                </select>
              </div>

              <div className="form-group">
                <label htmlFor="price-grace">Miễn phí đầu (phút)</label>
                <input
                  id="price-grace"
                  type="number"
                  min={0}
                  max={120}
                  value={pricingForm.graceMinutes}
                  onChange={(e) =>
                    setPricingForm({ ...pricingForm, graceMinutes: e.target.value })
                  }
                  required
                />
              </div>

              {pricingForm.mode === 'hourly' ? (
                <>
                  <div className="form-group">
                    <label htmlFor="price-first">Giá giờ đầu (VNĐ)</label>
                    <input
                      id="price-first"
                      type="number"
                      min={0}
                      step={1000}
                      value={pricingForm.firstHourFee}
                      onChange={(e) =>
                        setPricingForm({ ...pricingForm, firstHourFee: e.target.value })
                      }
                      required
                    />
                  </div>

                  <div className="form-group">
                    <label htmlFor="price-next">Giá giờ tiếp theo (VNĐ)</label>
                    <input
                      id="price-next"
                      type="number"
                      min={0}
                      step={1000}
                      value={pricingForm.nextHourFee}
                      onChange={(e) =>
                        setPricingForm({ ...pricingForm, nextHourFee: e.target.value })
                      }
                      required
                    />
                  </div>
                </>
              ) : (
                <div className="form-group form-col-span-2">
                  <label htmlFor="price-flat">Đồng giá mỗi lượt (VNĐ)</label>
                  <input
                    id="price-flat"
                    type="number"
                    min={0}
                    step={1000}
                    value={pricingForm.flatFee}
                    onChange={(e) =>
                      setPricingForm({ ...pricingForm, flatFee: e.target.value })
                    }
                    required
                  />
                </div>
              )}

              <div className="form-group">
                <label htmlFor="qr-bank">Ngân hàng nhận QR</label>
                <select
                  id="qr-bank"
                  value={pricingForm.bankId}
                  onChange={(e) =>
                    setPricingForm({ ...pricingForm, bankId: e.target.value })
                  }
                >
                  <option value="MB">MB Bank (MB)</option>
                  <option value="VCB">Vietcombank (VCB)</option>
                  <option value="BIDV">BIDV</option>
                  <option value="CTG">VietinBank (CTG)</option>
                  <option value="TCB">Techcombank (TCB)</option>
                  <option value="ACB">ACB</option>
                </select>
              </div>

              <div className="form-group">
                <label htmlFor="qr-acc">Số tài khoản</label>
                <input
                  id="qr-acc"
                  type="text"
                  value={pricingForm.accountNo}
                  onChange={(e) =>
                    setPricingForm({ ...pricingForm, accountNo: e.target.value })
                  }
                  required
                />
              </div>

              <div className="form-group form-col-span-2">
                <label htmlFor="qr-name">Tên chủ tài khoản</label>
                <input
                  id="qr-name"
                  type="text"
                  value={pricingForm.accountName}
                  onChange={(e) =>
                    setPricingForm({
                      ...pricingForm,
                      accountName: e.target.value.toUpperCase(),
                    })
                  }
                  required
                />
              </div>

              <div className="form-actions form-col-span-2">
                <button
                  type="button"
                  className="btn btn-soft btn-small"
                  onClick={() => setShowPricingEditor(false)}
                  disabled={savingPricing}
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="btn btn-accent btn-small"
                  disabled={savingPricing}
                >
                  {savingPricing ? 'Đang lưu...' : 'Lưu cài đặt'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
