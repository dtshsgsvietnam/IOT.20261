import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  confirmInvoicePayment,
  fetchAdminInvoices,
  formatCurrencyVnd,
  updatePricingConfig,
} from '../../utils/billingStore';
import { formatDateTime, formatDuration } from '../../utils/format';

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
      setSuccessMsg('Đã lưu cài đặt bảng giá và cập nhật lại toàn bộ hóa đơn chưa thu.');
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
        `Đã xác nhận thu ${formatCurrencyVnd(invoice.amount)} cho hóa đơn ${invoice.invoiceCode} (${invoice.customerName}).`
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
    <div className="page-container">
      {error && <div className="notice-banner notice-danger">{error}</div>}
      {successMsg && <div className="notice-banner notice-success">{successMsg}</div>}

      {/* Thống kê tổng hợp thu phí */}
      <div className="stats-grid">
        <div className="stat-card stat-success">
          <span className="stat-label">Tổng doanh thu đã thu</span>
          <strong className="stat-value">{formatCurrencyVnd(stats.paidTotal)}</strong>
          <span className="stat-note">{stats.paidCount} hóa đơn đã hoàn tất</span>
        </div>

        <div className="stat-card stat-occupied">
          <span className="stat-label">Công nợ chờ thu</span>
          <strong className="stat-value">{formatCurrencyVnd(stats.unpaidTotal)}</strong>
          <span className="stat-note">{stats.unpaidCount} hóa đơn chưa xác nhận</span>
        </div>

        <div className="stat-card stat-primary">
          <span className="stat-label">Khách báo đã chuyển khoản</span>
          <strong className="stat-value">{stats.pendingConfirmCount}</strong>
          <span className="stat-note">Cần kiểm tra & xác nhận thu tiền</span>
        </div>

        <div className="stat-card stat-neutral">
          <span className="stat-label">Biểu phí đang áp dụng</span>
          <strong className="stat-value" style={{ fontSize: '1.2rem' }}>
            {pricingForm?.mode === 'flat'
              ? `${formatCurrencyVnd(pricingForm.flatFee)} / lượt`
              : `${formatCurrencyVnd(pricingForm?.firstHourFee || 5000)} / giờ`}
          </strong>
          <span className="stat-note">
            Miễn phí ≤ {pricingForm?.graceMinutes ?? 5} phút đầu
          </span>
        </div>
      </div>

      {/* Thanh công cụ & nút mở Cài đặt bảng giá */}
      <div className="toolbar-row">
        <div className="toolbar-actions">
          <div className="segmented-filter">
            <button
              type="button"
              className={`seg-btn ${statusFilter === 'all' ? 'active' : ''}`}
              onClick={() => setStatusFilter('all')}
            >
              Tất cả ({invoices.length})
            </button>
            <button
              type="button"
              className={`seg-btn ${statusFilter === 'unpaid' ? 'active' : ''}`}
              onClick={() => setStatusFilter('unpaid')}
            >
              Chờ thu ({stats.unpaidCount})
            </button>
            <button
              type="button"
              className={`seg-btn ${statusFilter === 'paid' ? 'active' : ''}`}
              onClick={() => setStatusFilter('paid')}
            >
              Đã thu ({stats.paidCount})
            </button>
          </div>

          <input
            type="search"
            className="search-input"
            placeholder="Tìm theo mã HĐ, tên khách, UID..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </div>

        <div className="toolbar-actions">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={loadBilling}
            disabled={loading}
          >
            ↻ Làm mới
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => setShowPricingEditor((v) => !v)}
          >
            {showPricingEditor ? 'Đóng cài đặt giá' : '⚙️ Cài đặt bảng giá & QR'}
          </button>
        </div>
      </div>

      {/* Panel cài đặt bảng giá & tài khoản QR */}
      {showPricingEditor && pricingForm && (
        <section className="card">
          <div className="card-header-row">
            <div>
              <h2>Cài đặt bảng giá gửi xe & Tài khoản nhận QR</h2>
              <p className="card-subtitle">
                Áp dụng chung cho tính phí hóa đơn Admin và hiển thị mã QR bên cổng Khách hàng.
              </p>
            </div>
          </div>

          <form onSubmit={handleSavePricing} className="form-grid-2">
            <div className="form-group">
              <label htmlFor="price-mode">Phương thức tính phí</label>
              <select
                id="price-mode"
                value={pricingForm.mode}
                onChange={(e) =>
                  setPricingForm({ ...pricingForm, mode: e.target.value })
                }
              >
                <option value="hourly">Tính theo giờ (làm tròn lên theo block 1h)</option>
                <option value="flat">Đồng giá theo lượt ra/vào</option>
              </select>
            </div>

            <div className="form-group">
              <label htmlFor="price-grace">Thời gian miễn phí đầu (phút)</label>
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
                  <label htmlFor="price-first">Giá 1 giờ đầu tiên (VNĐ)</label>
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
                  <label htmlFor="price-next">Giá mỗi giờ tiếp theo (VNĐ)</label>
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
                <label htmlFor="price-flat">Mức phí đồng giá mỗi lượt (VNĐ)</label>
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
              <label htmlFor="qr-bank">Ngân hàng nhận QR (Mã VietQR)</label>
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
              <label htmlFor="qr-acc">Số tài khoản nhận tiền</label>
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
                className="btn btn-secondary"
                onClick={() => setShowPricingEditor(false)}
              >
                Hủy
              </button>
              <button type="submit" className="btn btn-primary" disabled={savingPricing}>
                {savingPricing ? 'Đang lưu...' : 'Lưu cài đặt bảng giá'}
              </button>
            </div>
          </form>
        </section>
      )}

      {/* Bảng danh sách hóa đơn */}
      <section className="card">
        <div className="card-header-row">
          <div>
            <h2>Danh sách hóa đơn gửi xe ({filteredInvoices.length})</h2>
            <p className="card-subtitle">
              Tự động tổng hợp từ các lượt gửi xe và biểu phí hiện hành. Bấm xác nhận khi đã thu
              tiền mặt hoặc nhận chuyển khoản QR.
            </p>
          </div>
        </div>

        <div className="table-responsive">
          <table className="data-table">
            <thead>
              <tr>
                <th>Mã HĐ</th>
                <th>Khách hàng / Thẻ</th>
                <th>Thời gian vào — ra</th>
                <th>Thời lượng & Diễn giải</th>
                <th>Số tiền</th>
                <th>Trạng thái thu</th>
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
                        <div className="muted-text">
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
                        <div className="muted-text">
                          Ra: {formatDateTime(inv.checkedOutAt)}
                        </div>
                      </td>
                      <td>
                        <div>
                          <strong>
                            {formatDuration(inv.checkedInAt, inv.checkedOutAt)}
                          </strong>
                        </div>
                        <div className="muted-text">{inv.breakdown}</div>
                      </td>
                      <td>
                        <strong className="price-highlight">
                          {formatCurrencyVnd(inv.amount)}
                        </strong>
                      </td>
                      <td>
                        {isPaid ? (
                          <div>
                            <span className="badge badge-success">✓ Đã thu tiền</span>
                            {inv.paidAt && (
                              <div className="muted-text" style={{ marginTop: 4 }}>
                                {formatDateTime(inv.paidAt)}
                              </div>
                            )}
                          </div>
                        ) : isPending ? (
                          <span className="badge badge-warning">
                            ● Khách báo đã CK QR
                          </span>
                        ) : (
                          <span className="badge badge-danger">Chưa thu tiền</span>
                        )}
                      </td>
                      <td>
                        {!isPaid ? (
                          <button
                            type="button"
                            className="btn btn-primary btn-small"
                            disabled={confirmingId === inv.sessionId}
                            onClick={() => handleConfirmPaid(inv)}
                          >
                            {confirmingId === inv.sessionId
                              ? 'Đang lưu...'
                              : '✓ Xác nhận đã thu'}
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
    </div>
  );
}
