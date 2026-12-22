import { useCallback, useEffect, useState } from 'react';
import { api } from '../../api/client';
import { useAuth } from '../../context/AuthContext';

export default function CustomerAccountPage() {
  const { clearSession } = useAuth();

  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Form đổi mật khẩu
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [pwError, setPwError] = useState('');
  const [changingPw, setChangingPw] = useState(false);

  const loadCardInfo = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.customerCard();
      setProfile(res);
    } catch (err) {
      setError(err.message || 'Không thể tải thông tin thẻ và tài khoản.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadCardInfo();
  }, [loadCardInfo]);

  const handlePasswordSubmit = async (e) => {
    e.preventDefault();
    setPwError('');

    if (newPassword.length < 8) {
      setPwError('Mật khẩu mới phải có ít nhất 8 ký tự.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPwError('Xác nhận mật khẩu mới không khớp.');
      return;
    }
    if (newPassword === currentPassword) {
      setPwError('Mật khẩu mới phải khác mật khẩu hiện tại.');
      return;
    }

    setChangingPw(true);
    try {
      await api.changePassword({ currentPassword, newPassword });
      // Backend hủy toàn bộ token cũ sau khi đổi mật khẩu -> yêu cầu đăng nhập lại
      clearSession(
        'Đổi mật khẩu thành công! Vui lòng đăng nhập lại bằng mật khẩu mới.'
      );
    } catch (err) {
      setPwError(err.message || 'Đổi mật khẩu thất bại.');
      setChangingPw(false);
    }
  };

  return (
    <div className="page-container sessions-page">
      {error && <div className="notice-banner notice-danger">{error}</div>}

      {profile?.locked && (
        <div className="notice-banner notice-danger">
          <strong>Thẻ đang bị khóa:</strong> Thẻ RFID <code>{profile.uid}</code> hiện không thể
          sử dụng. Vui lòng liên hệ nhân viên bãi xe để mở khóa.
        </div>
      )}

      <div className="account-grid">
        {/* Thông tin thẻ RFID & Tài khoản */}
        <section className="parking-panel">
          <div className="parking-panel-header">
            <h2>Thông tin tài khoản</h2>
            <button
              type="button"
              className="btn btn-soft parking-refresh-btn"
              onClick={loadCardInfo}
              disabled={loading}
            >
              {loading ? 'Đang tải...' : '↻ Làm mới'}
            </button>
          </div>

          {loading && !profile ? (
            <p className="muted-text">Đang tải thông tin...</p>
          ) : profile ? (
            <>
              <div
                className={`rfid-visual-card ${
                  profile.locked ? 'rfid-locked' : 'rfid-active'
                }`}
              >
                <div className="rfid-card-top">
                  <span className="rfid-chip" aria-hidden="true" />
                  <span className="rfid-status-tag">
                    {profile.locked ? 'Đã khóa' : 'Đang hoạt động'}
                  </span>
                </div>
                <div className="rfid-uid-display">{profile.uid}</div>
                <div className="rfid-holder-row">
                  <div>
                    <div className="rfid-caption">CHỦ THẺ</div>
                    <div className="rfid-holder-name">{profile.full_name}</div>
                  </div>
                  <div className="rfid-brand">SMART PARKING</div>
                </div>
              </div>

              <dl className="info-list">
                <div className="info-row">
                  <dt>Họ và tên</dt>
                  <dd>{profile.full_name}</dd>
                </div>
                <div className="info-row">
                  <dt>Tên đăng nhập</dt>
                  <dd>
                    <code>{profile.username}</code>
                  </dd>
                </div>
                <div className="info-row">
                  <dt>Số điện thoại</dt>
                  <dd>{profile.phone || 'Chưa cập nhật'}</dd>
                </div>
                <div className="info-row">
                  <dt>Mã thẻ (UID)</dt>
                  <dd>
                    <code className="uid-code">{profile.uid}</code>
                  </dd>
                </div>
                <div className="info-row">
                  <dt>Trạng thái thẻ</dt>
                  <dd>
                    <span
                      className={`badge ${
                        profile.locked ? 'badge-danger' : 'badge-success'
                      }`}
                    >
                      {profile.locked ? 'Đã khóa' : 'Hoạt động'}
                    </span>
                  </dd>
                </div>
              </dl>
            </>
          ) : null}
        </section>

        {/* Đổi mật khẩu */}
        <section className="parking-panel">
          <div className="parking-panel-header">
            <h2>Đổi mật khẩu</h2>
          </div>

          {pwError && <div className="notice-banner notice-danger">{pwError}</div>}

          <form onSubmit={handlePasswordSubmit} className="stack-form">
            <div className="form-group">
              <label htmlFor="pw-current">Mật khẩu hiện tại *</label>
              <input
                id="pw-current"
                type="password"
                autoComplete="current-password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                disabled={changingPw}
                required
              />
            </div>

            <div className="form-group">
              <label htmlFor="pw-new">Mật khẩu mới *</label>
              <input
                id="pw-new"
                type="password"
                autoComplete="new-password"
                minLength={8}
                placeholder="Ít nhất 8 ký tự"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                disabled={changingPw}
                required
              />
            </div>

            <div className="form-group">
              <label htmlFor="pw-confirm">Nhập lại mật khẩu mới *</label>
              <input
                id="pw-confirm"
                type="password"
                autoComplete="new-password"
                minLength={8}
                placeholder="Nhập khớp với mật khẩu mới"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                disabled={changingPw}
                required
              />
            </div>

            <button
              type="submit"
              className="btn btn-accent"
              disabled={changingPw}
            >
              {changingPw ? 'Đang cập nhật...' : 'Cập nhật mật khẩu'}
            </button>
          </form>
        </section>
      </div>
    </div>
  );
}
