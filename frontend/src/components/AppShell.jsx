import { useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useRealtime } from '../context/RealtimeContext';
import RealtimeAlerts from './RealtimeAlerts';

function NavIcon({ name }) {
  const commonProps = {
    width: 18,
    height: 18,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.75,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
    'aria-hidden': true,
  };

  switch (name) {
    case 'dashboard':
      return (
        <svg {...commonProps}>
          <rect x="3" y="3" width="7.5" height="7.5" rx="1.5" />
          <rect x="13.5" y="3" width="7.5" height="7.5" rx="1.5" />
          <rect x="3" y="13.5" width="7.5" height="7.5" rx="1.5" />
          <rect x="13.5" y="13.5" width="7.5" height="7.5" rx="1.5" />
        </svg>
      );
    case 'activity':
      return (
        <svg {...commonProps}>
          <rect x="4" y="3.5" width="16" height="17" rx="2.5" />
          <path d="M8.5 8.5h7" />
          <path d="M8.5 12.5h7" />
          <path d="M8.5 16.5h4.5" />
        </svg>
      );
    case 'clients':
      return (
        <svg {...commonProps}>
          <circle cx="9" cy="8.5" r="3" />
          <path d="M3.5 19c.6-2.9 2.7-4.5 5.5-4.5s4.9 1.6 5.5 4.5" />
          <circle cx="16.5" cy="9.5" r="2.25" />
          <path d="M16.5 14.8c2 0 3.6 1.1 4.2 3.2" />
        </svg>
      );
    case 'billing':
      return (
        <svg {...commonProps}>
          <rect x="3" y="5.5" width="18" height="13" rx="2.5" />
          <path d="M3 10h18" />
          <path d="M7.5 14.5h3" />
        </svg>
      );
    case 'hardware':
      return (
        <svg {...commonProps}>
          <circle cx="12" cy="12" r="3" />
          <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.01a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h.01a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.01a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
        </svg>
      );
    case 'account':
      return (
        <svg {...commonProps}>
          <circle cx="12" cy="8.5" r="3.5" />
          <path d="M5 19.5c1-3.3 3.6-5 7-5s6 1.7 7 5" />
        </svg>
      );
    default:
      return null;
  }
}

const ADMIN_NAV = [
  {
    to: '/admin/parking',
    label: 'Tổng quan',
    icon: 'dashboard',
  },
  {
    to: '/admin/sessions',
    label: 'Lịch sử',
    icon: 'activity',
  },
  {
    to: '/admin/customers',
    label: 'Khách hàng',
    icon: 'clients',
  },
  {
    to: '/admin/billing',
    label: 'Thanh toán',
    icon: 'billing',
  },
  {
    to: '/admin/hardware',
    label: 'Thiết bị',
    icon: 'hardware',
  },
];

const CUSTOMER_NAV = [
  {
    to: '/customer/parking',
    label: 'Tổng quan',
    icon: 'dashboard',
  },
  {
    to: '/customer/sessions',
    label: 'Lịch sử',
    icon: 'activity',
  },
  {
    to: '/customer/account',
    label: 'Tài khoản',
    icon: 'account',
  },
  {
    to: '/customer/billing',
    label: 'Thanh toán',
    icon: 'billing',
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
          <div className="sidebar-brand-mark">P</div>
          <div>
            <div className="brand-title">Smart Parking</div>
            <div className="brand-subtitle">
              {isAdmin ? 'Admin' : 'Khách hàng'}
            </div>
          </div>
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
                <NavIcon name={item.icon} />
              </span>
              <span className="sidebar-label">{item.label}</span>
            </NavLink>
          ))}
        </nav>

        <div className="sidebar-footer">
          <div
            className="ws-status-box"
            title={
              wsConnected
                ? 'WebSocket Realtime: Đã kết nối'
                : 'WebSocket: Chờ WS Server (Auto-sync)'
            }
          >
            <span
              className={`ws-dot ${
                wsConnected ? 'ws-dot-online' : 'ws-dot-fallback'
              }`}
            />
            <span>
              {wsConnected ? 'Realtime: Đã kết nối' : 'Chờ WS Server'}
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
