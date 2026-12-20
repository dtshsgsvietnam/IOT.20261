import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { RealtimeProvider } from './context/RealtimeContext';
import AppShell from './components/AppShell';
import LoginPage from './pages/LoginPage';
import AdminParkingPage from './pages/admin/AdminParkingPage';
import AdminSessionsPage from './pages/admin/AdminSessionsPage';
import AdminCustomersPage from './pages/admin/AdminCustomersPage';
import AdminBillingPage from './pages/admin/AdminBillingPage';
import AdminHardwarePage from './pages/admin/AdminHardwarePage';
import CustomerParkingPage from './pages/customer/CustomerParkingPage';
import CustomerSessionsPage from './pages/customer/CustomerSessionsPage';
import CustomerBillingPage from './pages/customer/CustomerBillingPage';
import CustomerAccountPage from './pages/customer/CustomerAccountPage';

function HomeRedirect() {
  const { auth, initializing } = useAuth();
  if (initializing) {
    return <div className="fullscreen-loader">Đang kiểm tra phiên đăng nhập...</div>;
  }
  if (!auth?.token) {
    return <Navigate to="/login" replace />;
  }
  return (
    <Navigate
      to={auth.role === 'admin' ? '/admin/parking' : '/customer/parking'}
      replace
    />
  );
}

function PublicLoginGuard({ children }) {
  const { auth, initializing } = useAuth();
  if (initializing) {
    return <div className="fullscreen-loader">Đang kiểm tra phiên đăng nhập...</div>;
  }
  if (auth?.token) {
    return (
      <Navigate
        to={auth.role === 'admin' ? '/admin/parking' : '/customer/parking'}
        replace
      />
    );
  }
  return children;
}

function RoleGuard({ allowedRole }) {
  const { auth, initializing } = useAuth();
  if (initializing) {
    return <div className="fullscreen-loader">Đang kiểm tra quyền truy cập...</div>;
  }
  if (!auth?.token) {
    return <Navigate to="/login" replace />;
  }
  if (auth.role !== allowedRole) {
    const fallback = auth.role === 'admin' ? '/admin/parking' : '/customer/parking';
    return <Navigate to={fallback} replace />;
  }
  return <AppShell />;
}

export default function App() {
  return (
    <AuthProvider>
      <RealtimeProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/" element={<HomeRedirect />} />
            <Route
              path="/login"
              element={
                <PublicLoginGuard>
                  <LoginPage />
                </PublicLoginGuard>
              }
            />

            {/* Màn hình Admin — 5 thanh điều hướng dọc */}
            <Route path="/admin" element={<RoleGuard allowedRole="admin" />}>
              <Route index element={<Navigate to="/admin/parking" replace />} />
              <Route path="parking" element={<AdminParkingPage />} />
              <Route path="sessions" element={<AdminSessionsPage />} />
              <Route path="customers" element={<AdminCustomersPage />} />
              <Route path="billing" element={<AdminBillingPage />} />
              <Route path="hardware" element={<AdminHardwarePage />} />
            </Route>

            {/* Màn hình Khách hàng — 4 thanh điều hướng dọc */}
            <Route path="/customer" element={<RoleGuard allowedRole="customer" />}>
              <Route index element={<Navigate to="/customer/parking" replace />} />
              <Route path="parking" element={<CustomerParkingPage />} />
              <Route path="sessions" element={<CustomerSessionsPage />} />
              <Route path="billing" element={<CustomerBillingPage />} />
              <Route path="account" element={<CustomerAccountPage />} />
            </Route>

            <Route path="*" element={<HomeRedirect />} />
          </Routes>
        </BrowserRouter>
      </RealtimeProvider>
    </AuthProvider>
  );
}
