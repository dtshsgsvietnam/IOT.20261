import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { computeAvailableEntries, countFreeSlots } from '../utils/format';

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

  const available = publicStatus ? computeAvailableEntries(publicStatus) : null;
  const freeSlots = publicStatus ? countFreeSlots(publicStatus) : null;

  return (
    <div className="login-screen">
      <div className="login-card">
        <div className="login-header">
          <div className="brand-logo brand-logo-lg">P</div>
          <h1>Smart Parking</h1>
          <p>Hệ thống quản lý bãi đỗ xe thông minh IoT</p>
        </div>

        {publicStatus && (
          <div className="login-lot-preview">
            <span>Tình trạng bãi hiện tại:</span>
            <strong>
              {available !== null
                ? `Còn nhận ${available}/${publicStatus.total} xe (Ô cảm biến trống: ${freeSlots ?? '—'}/${publicStatus.total})`
                : 'Thiết bị đang offline — chưa xác định số chỗ trống'}
            </strong>
          </div>
        )}

        {notice && <div className="notice-banner notice-info">{notice}</div>}
        {error && <div className="notice-banner notice-danger">{error}</div>}

        <form onSubmit={handleSubmit} className="login-form">
          <div className="form-group">
            <label htmlFor="login-username">Tên đăng nhập</label>
            <input
              id="login-username"
              type="text"
              autoComplete="username"
              placeholder="Nhập tài khoản Admin hoặc Khách hàng"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              disabled={submitting}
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

          <button type="submit" className="btn btn-primary btn-block" disabled={submitting}>
            {submitting ? 'Đang xác thực...' : 'Đăng nhập'}
          </button>
        </form>

        <div className="login-hint">
          Sử dụng 1 form chung: hệ thống tự động nhận diện quyền{' '}
          <strong>Admin</strong> hoặc <strong>Khách hàng</strong> để chuyển tới giao diện tương ứng.
        </div>
      </div>
    </div>
  );
}
