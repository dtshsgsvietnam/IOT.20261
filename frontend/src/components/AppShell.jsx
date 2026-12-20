import { useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useRealtime } from '../context/RealtimeContext';
import RealtimeAlerts from './RealtimeAlerts';

const ADMIN_NAV = [
  {
    to: '/admin/parking',
    label: 'Trạng thái bãi đỗ',
    icon: '🅿️',
  },
  {
    to: '/admin/sessions',
    label: 'Lịch sử ra/vào',
    icon: '📋',
  },
  {
    to: '/admin/customers',
    label: 'Khách hàng',
    icon: '👥',
  },
  {
    to: '/admin/billing',
    label: 'Thanh toán',
    icon: '💳',
  },
  {
    to: '/admin/hardware',
    label: 'Trạng thái phần cứng',
    icon: '📡',
  },
];

const CUSTOMER_NAV = [
  {
    to: '/customer/parking',
    label: 'Trạng thái bãi đỗ',
    icon: '🅿️',
  },
  {
    to: '/customer/sessions',
    label: 'Lịch sử ra/vào',
    icon: '🕒',
  },
  {
    to: '/customer/billing',
    label: 'Thanh toán',
    icon: '💳',
  },
  {
    to: '/customer/account',
    label: 'Thẻ & Tài khoản',
    icon: '🪪',
  },
];

export default function AppShell() {
  const { auth, logout } = useAuth();
  const { wsState } = useRealtime();
  const location = useLocation();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  const isAdmin = auth?.role === 'admin';
  const navItems = isAdmin ? ADMIN_NAV : CUSTOMER_NAV;
  const activeItem =
    navItems.find((item) => location.pathname.startsWith(item.to)) || navItems[0];

  const handleLogout = async () => {
    setLoggingOut(true);
    await logout();
  };

  const wsConnected = wsState === 'connected';

  return (
    <div className="shell">
      {sidebarOpen && (
        <div
          className="sidebar-backdrop"
          onClick={() => setSidebarOpen(false)}
          aria-hidden="true"
        />
      )}

      <aside className={`sidebar ${sidebarOpen ? 'open' : ''}`}>
        <div className="sidebar-brand">
          <div className="brand-logo">P</div>
          <div>
            <div className="brand-title">Smart Parking</div>
            <div className="brand-subtitle">
              {isAdmin ? 'Bảng điều khiển Admin' : 'Cổng Khách hàng'}
            </div>
          </div>
        </div>

        <div className="sidebar-section-title">
          Điều hướng ({navItems.length} mục)
        </div>

        <nav className="sidebar-nav">
          {navItems.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              onClick={() => setSidebarOpen(false)}
              className={({ isActive }) => `sidebar-link ${isActive ? 'active' : ''}`}
            >
              <span className="sidebar-icon" aria-hidden="true">
                {item.icon}
              </span>
              <span className="sidebar-label">{item.label}</span>
            </NavLink>
          ))}
        </nav>

        <div className="sidebar-footer">
          <div className="ws-status-box">
            <span
              className={`ws-dot ${
                wsConnected ? 'ws-dot-online' : 'ws-dot-fallback'
              }`}
            />
            <span>
              {wsConnected
                ? 'WebSocket Realtime: Đã kết nối'
                : 'WebSocket: Chờ WS Server (Auto-sync)'}
            </span>
          </div>
        </div>
      </aside>

      <div className="shell-main">
        <header className="topbar">
          <div className="topbar-left">
            <button
              type="button"
              className="menu-toggle"
              onClick={() => setSidebarOpen((v) => !v)}
              aria-label="Mở menu điều hướng"
            >
              ☰
            </button>
            <h1 className="page-heading">{activeItem?.label || 'Smart Parking'}</h1>
          </div>

          <div className="topbar-right">
            <div className="user-chip">
              <span className={`role-badge ${isAdmin ? 'role-admin' : 'role-customer'}`}>
                {isAdmin ? 'Admin' : 'Khách hàng'}
              </span>
              <span className="user-name">{auth?.username}</span>
            </div>

            <button
              type="button"
              className="btn btn-logout"
              onClick={handleLogout}
              disabled={loggingOut}
            >
              {loggingOut ? 'Đang thoát...' : 'Đăng xuất'}
            </button>
          </div>
        </header>

        <RealtimeAlerts />

        <main className="content-area">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
