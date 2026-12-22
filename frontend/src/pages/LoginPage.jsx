import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api/client';
import { summarizeDisplaySlots } from '../components/ParkingMap';
import { useAuth } from '../context/AuthContext';

export default function LoginPage() {
  const { login, notice, setNotice } = useAuth();
  const navigate = useNavigate();

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [publicStatus, setPublicStatus] = useState(null);

  useEffect(() => {
    let active = true;
    api
      .publicParking()
      .then((data) => {
        if (active) setPublicStatus(data);
      })
      .catch(() => {
        // Không chặn form đăng nhập nếu backend chưa bật
      });
    return () => {
      active = false;
    };
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setNotice('');

    const cleanUser = username.trim();
    if (!cleanUser || !password) {
      setError('Vui lòng nhập đầy đủ tên đăng nhập và mật khẩu.');
      return;
    }

    setSubmitting(true);
    try {
      const session = await login(cleanUser, password);
      const target = session.role === 'admin' ? '/admin/parking' : '/customer/parking';
      navigate(target, { replace: true });
    } catch (err) {
      setError(err.message || 'Đăng nhập thất bại.');
    } finally {
      setSubmitting(false);
    }
  };

  const displayStats = publicStatus ? summarizeDisplaySlots(publicStatus.slots) : null;
  const isOffline = publicStatus?.deviceStatus === 'offline';

  return (
    <div className="login-screen">
      <div className="login-card">
        <div className="login-header">
          <div className="login-brand-mark">P</div>
          <h1>Smart Parking</h1>
          <p>Hệ thống quản lý bãi đỗ xe thông minh</p>

          {displayStats && (
            <div className={`login-status-pill ${isOffline ? 'is-offline' : ''}`}>
              <i className="login-status-dot" aria-hidden="true" />
              <span>
                {isOffline
                  ? 'Thiết bị tạm ngoại tuyến'
                  : `Còn ${displayStats.free} / ${displayStats.total} chỗ trống`}
              </span>
            </div>
          )}
        </div>

        {notice && <div className="notice-banner notice-info login-notice">{notice}</div>}
        {error && <div className="notice-banner notice-danger login-notice">{error}</div>}

        <form onSubmit={handleSubmit} className="login-form">
          <div className="form-group">
            <label htmlFor="login-username">Tên đăng nhập</label>
            <input
              id="login-username"
              type="text"
              autoComplete="username"
              placeholder="Nhập tên đăng nhập"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              disabled={submitting}
              autoFocus
              required
            />
          </div>

          <div className="form-group">
            <label htmlFor="login-password">Mật khẩu</label>
            <input
              id="login-password"
              type="password"
              autoComplete="current-password"
              placeholder="Nhập mật khẩu"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              disabled={submitting}
              required
            />
          </div>

          <button
            type="submit"
            className="btn btn-accent btn-block login-submit-btn"
            disabled={submitting}
          >
            {submitting ? 'Đang đăng nhập...' : 'Đăng nhập'}
          </button>
        </form>
      </div>
    </div>
  );
}
