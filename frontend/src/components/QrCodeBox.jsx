import { useMemo, useState } from 'react';
import { generateQrMatrix } from '../utils/qrcode';

export default function QrCodeBox({
  qrText,
  bankId,
  accountNo,
  accountName,
  amount,
  transferNote,
}) {
  const [useVietQrImg, setUseVietQrImg] = useState(false);
  const [imgFailed, setImgFailed] = useState(false);

  const matrix = useMemo(() => generateQrMatrix(qrText), [qrText]);
  const size = matrix.length;
  const margin = 3;
  const viewSize = size + margin * 2;

  const vietQrUrl = useMemo(() => {
    if (!bankId || !accountNo) return '';
    const params = new URLSearchParams({
      amount: String(Math.max(0, Math.round(Number(amount) || 0))),
      addInfo: transferNote || 'SMART PARKING',
      accountName: accountName || 'SMART PARKING',
    });
    return `https://img.vietqr.io/image/${encodeURIComponent(bankId)}-${encodeURIComponent(
      accountNo
    )}-compact2.png?${params.toString()}`;
  }, [bankId, accountNo, accountName, amount, transferNote]);

  const showOnlineQr = useVietQrImg && vietQrUrl && !imgFailed;

  return (
    <div className="qr-box">
      <div className="qr-visual-frame">
        {showOnlineQr ? (
          <img
            src={vietQrUrl}
            alt="Mã VietQR thanh toán"
            className="qr-vietqr-img"
            onError={() => setImgFailed(true)}
          />
        ) : (
          <svg
            viewBox={`0 0 ${viewSize} ${viewSize}`}
            className="qr-svg"
            role="img"
            aria-label="Mã QR thanh toán phí gửi xe"
            shapeRendering="crispEdges"
          >
            <rect width={viewSize} height={viewSize} fill="#ffffff" />
            {matrix.map((row, r) =>
              row.map((dark, c) =>
                dark ? (
                  <rect
                    key={`${r}-${c}`}
                    x={c + margin}
                    y={r + margin}
                    width={1}
                    height={1}
                    fill="#0f172a"
                  />
                ) : null
              )
            )}
          </svg>
        )}
      </div>

      {vietQrUrl && (
        <div className="qr-mode-switch">
          <button
            type="button"
            className={`btn-mini ${!showOnlineQr ? 'active-mode' : ''}`}
            onClick={() => setUseVietQrImg(false)}
          >
            QR Nội bộ (Offline LAN)
          </button>
          <button
            type="button"
            className={`btn-mini ${showOnlineQr ? 'active-mode' : ''}`}
            onClick={() => {
              setImgFailed(false);
              setUseVietQrImg(true);
            }}
          >
            VietQR Ngân hàng
          </button>
        </div>
      )}
    </div>
  );
}
