import { useCallback, useEffect, useMemo, useState } from 'react';
import QrCodeBox from '../../components/QrCodeBox';
import {
  DEFAULT_PRICING,
  fetchCustomerBillingData,
  formatCurrencyVnd,
  notifyCustomerPaidQr,
} from '../../utils/billingStore';
import { formatDateTime, formatDuration } from '../../utils/format';

function CustomerBillingIcon({ type }) {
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

  if (type === 'due') {
    return (
      <svg {...props}>
        <circle cx="12" cy="12" r="9" />
        <path d="M12 7v5l3 2" />
      </svg>
    );
  }
  if (type === 'rate') {
    return (
      <svg {...props}>
        <path d="M12 3v18" />
        <path d="M16.5 7.5c0-1.7-2-3-4.5-3s-4.5 1.3-4.5 3 2 3 4.5 3 4.5 1.3 4.5 3-2 3-4.5 3-4.5-1.3-4.5-3" />
      </svg>
    );
  }
  return (
    <svg {...props}>
      <circle cx="12" cy="12" r="9" />
      <path d="M8.5 12.5l2.3 2.3 4.7-5.3" />
    </svg>
  );
}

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
    const onRealtime = (event) => { if (event.detail?.type?.startsWith('billing:') || event.detail?.type === 'access:passed') loadBilling(); };
    window.addEventListener('realtime:message', onRealtime);
    return () => window.removeEventListener('realtime:message', onRealtime);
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
        `Đã gửi thông báo thanh toán QR cho hóa đơn ${selectedInvoice.invoiceCode}.`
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
    <div className="page-container parking-dashboard">
      {error && <div className="notice-banner notice-danger">{error}</div>}
      {successMsg && <div className="notice-banner notice-success">{successMsg}</div>}

      {/* Tổng quan phí */}
      <section
        className="parking-kpi-cards parking-kpi-cards-3"
        aria-label="Tổng quan thanh toán"
      >
        <div className="kpi-tile">
          <div
            className={`kpi-tile-icon ${
              totalDue > 0 ? 'kpi-icon-warning' : 'kpi-icon-free'
            }`}
          >
            <CustomerBillingIcon type={totalDue > 0 ? 'due' : 'paid'} />
          </div>
          <div className="kpi-tile-body">
            <strong className="kpi-tile-value kpi-value-money">
              {formatCurrencyVnd(totalDue)}
            </strong>
            <span className="kpi-tile-label">Cần thanh toán</span>
          </div>
        </div>

        <div className="kpi-tile">
          <div className="kpi-tile-icon kpi-icon-occupied">
            <CustomerBillingIcon type="rate" />
          </div>
          <div className="kpi-tile-body">
            <strong className="kpi-tile-value kpi-value-money">
              {pricing.mode === 'flat'
                ? formatCurrencyVnd(pricing.flatFee)
                : formatCurrencyVnd(pricing.firstHourFee)}
            </strong>
            <span className="kpi-tile-label">
              {pricing.mode === 'flat' ? 'Giá / lượt' : 'Giá giờ đầu'}
            </span>
          </div>
        </div>

        <div className="kpi-tile">
          <div className="kpi-tile-icon kpi-icon-free">
            <CustomerBillingIcon type="paid" />
          </div>
          <div className="kpi-tile-body">
            <strong className="kpi-tile-value kpi-value-money">
              {formatCurrencyVnd(totalPaid)}
            </strong>
            <span className="kpi-tile-label">Đã thanh toán</span>
          </div>
        </div>
      </section>

      {/* Khu vực Tính tiền & Mã QR */}
      <div className="parking-main-grid">
        <section className="parking-panel">
          <div className="parking-panel-header">
            <h2>Chi tiết phí gửi xe</h2>
            <button
              type="button"
              className="btn btn-soft parking-refresh-btn"
              onClick={loadBilling}
              disabled={loading}
            >
              {loading ? 'Đang tải...' : '↻ Làm mới'}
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
                      <span className="table-subtext">Mã hóa đơn</span>
                      <h3>{selectedInvoice.invoiceCode}</h3>
                    </div>
                    <span
                      className={`badge ${
                        selectedInvoice.sessionStatus === 'active'
                          ? 'badge-info'
                          : 'badge-neutral'
                      }`}
                    >
                      {selectedInvoice.sessionStatus === 'active'
                        ? 'Đang gửi (Tạm tính)'
                        : 'Chốt phí'}
                    </span>
                  </div>

                  <dl className="info-list">
                    <div className="info-row">
                      <dt>Mã thẻ (UID)</dt>
                      <dd>
                        <code className="uid-code">{selectedInvoice.uid}</code>
                      </dd>
                    </div>
                    <div className="info-row">
                      <dt>Giờ vào</dt>
                      <dd>{formatDateTime(selectedInvoice.checkedInAt)}</dd>
                    </div>
                    <div className="info-row">
                      <dt>Giờ ra</dt>
                      <dd>
                        {selectedInvoice.checkedOutAt ? (
                          formatDateTime(selectedInvoice.checkedOutAt)
                        ) : (
                          <span className="session-pending-text">Chưa ra</span>
                        )}
                      </dd>
                    </div>
                    <div className="info-row">
                      <dt>Thời gian gửi</dt>
                      <dd>
                        {formatDuration(
                          selectedInvoice.checkedInAt,
                          selectedInvoice.checkedOutAt
                        )}{' '}
                        ({selectedInvoice.totalMinutes} phút)
                      </dd>
                    </div>
                    <div className="info-row">
                      <dt>Diễn giải</dt>
                      <dd>{selectedInvoice.breakdown}</dd>
                    </div>
                    <div className="info-row fee-total-row">
                      <dt>Thành tiền</dt>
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
              <div className="empty-billing-badge" aria-hidden="true">
                <CustomerBillingIcon type="paid" />
              </div>
              <h3>Không có khoản phí cần thanh toán</h3>
              <p className="muted-text">
                Tất cả các lượt gửi xe của bạn đã được tất toán.
              </p>
            </div>
          )}
        </section>

        {/* Cột Mã QR thanh toán */}
        <section className="parking-panel">
          <div className="parking-panel-header">
            <h2>Thanh toán QR</h2>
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
                  <span>Ngân hàng</span>
                  <strong>{pricing.bankId}</strong>
                </div>
                <div className="bank-row">
                  <span>Số tài khoản</span>
                  <strong>{pricing.accountNo}</strong>
                </div>
                <div className="bank-row">
                  <span>Chủ tài khoản</span>
                  <strong>{pricing.accountName}</strong>
                </div>
                <div className="bank-row">
                  <span>Số tiền</span>
                  <strong className="price-highlight">
                    {formatCurrencyVnd(selectedInvoice.amount)}
                  </strong>
                </div>
                <div className="bank-row">
                  <span>Nội dung CK</span>
                  <code>{transferNote}</code>
                </div>
              </div>

              {selectedInvoice.paymentStatus === 'pending_confirm' ? (
                <div className="notice-banner notice-warning">
                  <strong>Đang chờ xác nhận:</strong> Nhân viên sẽ kiểm tra và xác nhận giao
                  dịch của bạn.
                </div>
              ) : (
                <button
                  type="button"
                  className="btn btn-accent btn-block"
                  disabled={notifying || selectedInvoice.amount <= 0 || selectedInvoice.sessionStatus !== 'completed'}
                  onClick={handleNotifyTransfer}
                >
                  {notifying ? 'Đang gửi thông báo...' : 'Tôi đã chuyển khoản'}
                </button>
              )}
            </div>
          ) : (
            <div className="empty-billing-box">
              <p className="muted-text">
                Mã QR sẽ hiển thị khi có phiên gửi xe phát sinh phí.
              </p>
            </div>
          )}
        </section>
      </div>

      {/* Lịch sử đã thanh toán */}
      <section className="parking-panel">
        <div className="parking-panel-header">
          <h2>Lịch sử thanh toán</h2>
        </div>

        <div className="table-responsive">
          <table className="data-table">
            <thead>
              <tr>
                <th>Mã HĐ</th>
                <th>Mã thẻ (UID)</th>
                <th>Thời gian</th>
                <th>Thời lượng</th>
                <th>Số tiền</th>
                <th>Thanh toán lúc</th>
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
                      <div className="table-subtext">
                        Ra:{' '}
                        {inv.checkedOutAt ? (
                          formatDateTime(inv.checkedOutAt)
                        ) : (
                          <span className="session-pending-text">Chưa ra</span>
                        )}
                      </div>
                    </td>
                    <td>{formatDuration(inv.checkedInAt, inv.checkedOutAt)}</td>
                    <td>
                      <strong>{formatCurrencyVnd(inv.amount)}</strong>
                    </td>
                    <td>{formatDateTime(inv.paidAt)}</td>
                    <td>
                      <span className="badge badge-success">Đã thanh toán</span>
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
