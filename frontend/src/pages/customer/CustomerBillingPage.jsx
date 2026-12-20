import { useCallback, useEffect, useMemo, useState } from 'react';
import QrCodeBox from '../../components/QrCodeBox';
import {
  DEFAULT_PRICING,
  fetchCustomerBillingData,
  formatCurrencyVnd,
  notifyCustomerPaidQr,
} from '../../utils/billingStore';
import { formatDateTime, formatDuration } from '../../utils/format';

export default function CustomerBillingPage() {
  const [invoices, setInvoices] = useState([]);
  const [pricing, setPricing] = useState(DEFAULT_PRICING);
  const [selectedSessionId, setSelectedSessionId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [notifying, setNotifying] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const loadBilling = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetchCustomerBillingData();
      const list = res.invoices || [];
      setInvoices(list);
      if (res.pricing) setPricing(res.pricing);

      const unpaidList = list.filter((x) => x.paymentStatus !== 'paid');
      setSelectedSessionId((prev) => {
        if (prev && unpaidList.some((x) => x.sessionId === prev)) return prev;
        return unpaidList[0]?.sessionId ?? null;
      });
    } catch (err) {
      setError(err.message || 'Không thể tải thông tin thanh toán.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadBilling();
  }, [loadBilling]);

  const unpaidInvoices = useMemo(
    () => invoices.filter((inv) => inv.paymentStatus !== 'paid'),
    [invoices]
  );

  const paidInvoices = useMemo(
    () => invoices.filter((inv) => inv.paymentStatus === 'paid'),
    [invoices]
  );

  const selectedInvoice = useMemo(
    () =>
      unpaidInvoices.find((inv) => inv.sessionId === selectedSessionId) ||
      unpaidInvoices[0] ||
      null,
    [unpaidInvoices, selectedSessionId]
  );

  const totalDue = useMemo(
    () => unpaidInvoices.reduce((sum, inv) => sum + inv.amount, 0),
    [unpaidInvoices]
  );

  const totalPaid = useMemo(
    () => paidInvoices.reduce((sum, inv) => sum + inv.amount, 0),
    [paidInvoices]
  );

  const handleNotifyTransfer = async () => {
    if (!selectedInvoice) return;
    setNotifying(true);
    setError('');
    setSuccessMsg('');
    try {
      await notifyCustomerPaidQr(selectedInvoice);
      setSuccessMsg(
        `Đã gửi thông báo thanh toán QR cho hóa đơn ${selectedInvoice.invoiceCode}. Nhân viên quản lý sẽ xác nhận ngay.`
      );
      await loadBilling();
    } catch (err) {
      setError(err.message || 'Gửi xác nhận chuyển khoản thất bại.');
    } finally {
      setNotifying(false);
    }
  };

  const transferNote = selectedInvoice
    ? `SP ${selectedInvoice.invoiceCode} ${selectedInvoice.uid}`
    : 'SMART PARKING';

  const qrPayloadText = selectedInvoice
    ? `SMARTPARKING|${selectedInvoice.invoiceCode}|UID:${selectedInvoice.uid}|AMT:${selectedInvoice.amount}VND|BANK:${pricing.bankId}|ACC:${pricing.accountNo}|NOTE:${transferNote}`
    : '';

  return (
    <div className="page-container">
      {error && <div className="notice-banner notice-danger">{error}</div>}
      {successMsg && <div className="notice-banner notice-success">{successMsg}</div>}

      {/* Tổng quan phí */}
      <div className="stats-grid stats-grid-3">
        <div className={`stat-card ${totalDue > 0 ? 'stat-occupied' : 'stat-success'}`}>
          <span className="stat-label">Tổng phí cần đóng</span>
          <strong className="stat-value">{formatCurrencyVnd(totalDue)}</strong>
          <span className="stat-note">
            {unpaidInvoices.length > 0
              ? `${unpaidInvoices.length} lượt gửi chưa tất toán`
              : 'Bạn không có khoản nợ phí nào'}
          </span>
        </div>

        <div className="stat-card stat-primary">
          <span className="stat-label">Biểu phí bãi xe</span>
          <strong className="stat-value" style={{ fontSize: '1.25rem' }}>
            {pricing.mode === 'flat'
              ? `${formatCurrencyVnd(pricing.flatFee)} / lượt`
              : `${formatCurrencyVnd(pricing.firstHourFee)} / giờ đầu`}
          </strong>
          <span className="stat-note">
            {pricing.mode === 'hourly'
              ? `+ ${formatCurrencyVnd(pricing.nextHourFee)}/giờ tiếp • `
              : ''}
            Miễn phí ≤ {pricing.graceMinutes} phút
          </span>
        </div>

        <div className="stat-card stat-success">
          <span className="stat-label">Tổng đã thanh toán</span>
          <strong className="stat-value">{formatCurrencyVnd(totalPaid)}</strong>
          <span className="stat-note">{paidInvoices.length} hóa đơn trong lịch sử</span>
        </div>
      </div>

      {/* Khu vực Tính tiền & Mã QR */}
      <div className="two-col-layout">
        <section className="card">
          <div className="card-header-row">
            <div>
              <h2>Chi tiết phí cần đóng & Cách tính tiền</h2>
              <p className="card-subtitle">
                Chọn lượt gửi xe bên dưới để xem bảng tính tiền chi tiết và tạo mã QR tương ứng.
              </p>
            </div>
            <button
              type="button"
              className="btn btn-secondary btn-small"
              onClick={loadBilling}
              disabled={loading}
            >
              ↻ Tính lại
            </button>
          </div>

          {unpaidInvoices.length > 0 ? (
            <>
              {unpaidInvoices.length > 1 && (
                <div className="invoice-selector">
                  {unpaidInvoices.map((inv) => (
                    <button
                      key={inv.sessionId}
                      type="button"
                      className={`invoice-chip ${
                        selectedInvoice?.sessionId === inv.sessionId ? 'active' : ''
                      }`}
                      onClick={() => setSelectedSessionId(inv.sessionId)}
                    >
                      <span>{inv.invoiceCode}</span>
                      <strong>{formatCurrencyVnd(inv.amount)}</strong>
                    </button>
                  ))}
                </div>
              )}

              {selectedInvoice && (
                <div className="fee-breakdown-card">
                  <div className="fee-breakdown-top">
                    <div>
                      <span className="muted-text">Mã hóa đơn</span>
                      <h3>{selectedInvoice.invoiceCode}</h3>
                    </div>
                    <span
                      className={`badge ${
                        selectedInvoice.sessionStatus === 'active'
                          ? 'badge-warning'
                          : 'badge-neutral'
                      }`}
                    >
                      {selectedInvoice.sessionStatus === 'active'
                        ? 'Đang gửi trong bãi (Tạm tính)'
                        : 'Đã ra bãi (Chốt phí)'}
                    </span>
                  </div>

                  <dl className="info-list">
                    <div className="info-row">
                      <dt>Mã thẻ RFID</dt>
                      <dd>
                        <code className="uid-code">{selectedInvoice.uid}</code>
                      </dd>
                    </div>
                    <div className="info-row">
                      <dt>Thời gian vào bãi</dt>
                      <dd>{formatDateTime(selectedInvoice.checkedInAt)}</dd>
                    </div>
                    <div className="info-row">
                      <dt>Thời điểm tính phí</dt>
                      <dd>
                        {selectedInvoice.checkedOutAt
                          ? formatDateTime(selectedInvoice.checkedOutAt)
                          : 'Hiện tại (xe đang trong bãi)'}
                      </dd>
                    </div>
                    <div className="info-row">
                      <dt>Tổng thời gian gửi</dt>
                      <dd>
                        {formatDuration(
                          selectedInvoice.checkedInAt,
                          selectedInvoice.checkedOutAt
                        )}{' '}
                        ({selectedInvoice.totalMinutes} phút)
                      </dd>
                    </div>
                    <div className="info-row">
                      <dt>Công thức tính</dt>
                      <dd>{selectedInvoice.breakdown}</dd>
                    </div>
                    <div className="info-row fee-total-row">
                      <dt>Thành tiền cần đóng</dt>
                      <dd className="fee-total-amount">
                        {formatCurrencyVnd(selectedInvoice.amount)}
                      </dd>
                    </div>
                  </dl>
                </div>
              )}
            </>
          ) : (
            <div className="empty-billing-box">
              <div className="empty-billing-icon">✅</div>
              <h3>Không có khoản phí nào cần thanh toán</h3>
              <p className="muted-text">
                Tất cả các lượt gửi xe của bạn đã được thanh toán đầy đủ.
              </p>
            </div>
          )}
        </section>

        {/* Cột Mã QR thanh toán */}
        <section className="card">
          <div className="card-header-row">
            <div>
              <h2>Mã QR Thanh toán</h2>
              <p className="card-subtitle">
                Quét mã QR bằng điện thoại để thanh toán nhanh đúng số tiền và nội dung.
              </p>
            </div>
          </div>

          {selectedInvoice ? (
            <div className="qr-payment-panel">
              <QrCodeBox
                qrText={qrPayloadText}
                bankId={pricing.bankId}
                accountNo={pricing.accountNo}
                accountName={pricing.accountName}
                amount={selectedInvoice.amount}
                transferNote={transferNote}
              />

              <div className="bank-transfer-info">
                <div className="bank-row">
                  <span>Ngân hàng:</span>
                  <strong>{pricing.bankId}</strong>
                </div>
                <div className="bank-row">
                  <span>Số tài khoản:</span>
                  <strong>{pricing.accountNo}</strong>
                </div>
                <div className="bank-row">
                  <span>Chủ tài khoản:</span>
                  <strong>{pricing.accountName}</strong>
                </div>
                <div className="bank-row">
                  <span>Số tiền:</span>
                  <strong className="price-highlight">
                    {formatCurrencyVnd(selectedInvoice.amount)}
                  </strong>
                </div>
                <div className="bank-row">
                  <span>Nội dung CK:</span>
                  <code>{transferNote}</code>
                </div>
              </div>

              {selectedInvoice.paymentStatus === 'pending_confirm' ? (
                <div className="notice-banner notice-warning">
                  <strong>Đang chờ xác nhận:</strong> Bạn đã báo chuyển khoản cho hóa đơn này.
                  Nhân viên quản lý sẽ kiểm tra và xác nhận đã thu tiền.
                </div>
              ) : (
                <button
                  type="button"
                  className="btn btn-primary btn-block"
                  disabled={notifying || selectedInvoice.amount <= 0}
                  onClick={handleNotifyTransfer}
                >
                  {notifying
                    ? 'Đang gửi thông báo...'
                    : '✓ Tôi đã chuyển khoản theo mã QR'}
                </button>
              )}
            </div>
          ) : (
            <p className="muted-text">
              Mã QR sẽ tự động hiển thị ngay khi bạn có phiên gửi xe phát sinh phí.
            </p>
          )}
        </section>
      </div>

      {/* Lịch sử đã thanh toán */}
      <section className="card">
        <div className="card-header-row">
          <div>
            <h2>Lịch sử hóa đơn đã thanh toán ({paidInvoices.length})</h2>
            <p className="card-subtitle">
              Danh sách các hóa đơn gửi xe đã được xác nhận thanh toán thành công.
            </p>
          </div>
        </div>

        <div className="table-responsive">
          <table className="data-table">
            <thead>
              <tr>
                <th>Mã HĐ</th>
                <th>Mã thẻ (UID)</th>
                <th>Giờ vào — Giờ ra</th>
                <th>Thời gian gửi</th>
                <th>Số tiền đã đóng</th>
                <th>Thời điểm thanh toán</th>
                <th>Trạng thái</th>
              </tr>
            </thead>
            <tbody>
              {paidInvoices.length ? (
                paidInvoices.map((inv) => (
                  <tr key={inv.sessionId}>
                    <td>
                      <strong>{inv.invoiceCode}</strong>
                    </td>
                    <td>
                      <code className="uid-code">{inv.uid}</code>
                    </td>
                    <td>
                      <div>Vào: {formatDateTime(inv.checkedInAt)}</div>
                      <div className="muted-text">
                        Ra: {formatDateTime(inv.checkedOutAt)}
                      </div>
                    </td>
                    <td>{formatDuration(inv.checkedInAt, inv.checkedOutAt)}</td>
                    <td>
                      <strong>{formatCurrencyVnd(inv.amount)}</strong>
                    </td>
                    <td>{formatDateTime(inv.paidAt)}</td>
                    <td>
                      <span className="badge badge-success">✓ Đã thanh toán</span>
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={7} className="empty-cell">
                    {loading
                      ? 'Đang tải lịch sử thanh toán...'
                      : 'Chưa có hóa đơn nào đã thanh toán.'}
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
