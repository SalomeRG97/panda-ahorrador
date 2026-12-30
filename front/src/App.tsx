import React, { Suspense, lazy } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { ToastProvider } from './context/ToastContext';
import { Navbar } from './components/common/Navbar';
import { ChineseDecoration } from './components/common/ChineseDecoration';
import { ProtectedRoute } from './components/common/ProtectedRoute';

const LoginPage = lazy(() => import('./pages/auth/LoginPage').then((m) => ({ default: m.LoginPage })));
const RegisterPage = lazy(() => import('./pages/auth/RegisterPage').then((m) => ({ default: m.RegisterPage })));
const ForceChangePasswordPage = lazy(() =>
  import('./pages/auth/ForceChangePasswordPage').then((m) => ({ default: m.ForceChangePasswordPage }))
);
const LandingPage = lazy(() => import('./pages/landing/LandingPage').then((m) => ({ default: m.LandingPage })));
const YearListPage = lazy(() => import('./pages/years/YearListPage').then((m) => ({ default: m.YearListPage })));
const YearDashboardPage = lazy(() =>
  import('./pages/years/YearDashboardPage').then((m) => ({ default: m.YearDashboardPage }))
);
const MonthLayoutPage = lazy(() =>
  import('./pages/months/MonthLayoutPage').then((m) => ({ default: m.MonthLayoutPage }))
);
const WeekDetailPage = lazy(() =>
  import('./pages/weeks/WeekDetailPage').then((m) => ({ default: m.WeekDetailPage }))
);
const SettingsPage = lazy(() =>
  import('./pages/settings/SettingsPage').then((m) => ({ default: m.SettingsPage }))
);
const ShareManagementPage = lazy(() =>
  import('./pages/share/ShareManagementPage').then((m) => ({ default: m.ShareManagementPage }))
);
const UserManagementPage = lazy(() =>
  import('./pages/admin/UserManagementPage').then((m) => ({ default: m.UserManagementPage }))
);

export const App: React.FC = () => {
  const currentYear = new Date().getFullYear();

  return (
    <BrowserRouter>
      <AuthProvider>
        <ToastProvider>
          <div className="app-layout">
            <ChineseDecoration />
            <Navbar />
            <main className="main-content">
              <Suspense
                fallback={
                  <div
                    style={{
                      padding: '48px 16px',
                      textAlign: 'center',
                      color: '#D4566A',
                      fontFamily: 'Comfortaa, cursive',
                    }}
                  >
                    <i className="fa-solid fa-spinner fa-spin" style={{ fontSize: '1.6rem', marginRight: '8px' }}></i>
                    Cargando vista...
                  </div>
                }
              >
                <Routes>
                  {/* Rutas públicas */}
                  <Route path="/login" element={<LoginPage />} />
                  <Route path="/register" element={<RegisterPage />} />
                  <Route path="/change-password" element={<ForceChangePasswordPage />} />

                  {/* Rutas protegidas */}
                  <Route
                    path="/"
                    element={
                      <ProtectedRoute>
                        <LandingPage />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/years"
                    element={
                      <ProtectedRoute>
                        <YearListPage />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/years/:yearId"
                    element={
                      <ProtectedRoute>
                        <YearDashboardPage />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/years/:yearId/months/:monthId"
                    element={
                      <ProtectedRoute>
                        <MonthLayoutPage />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/years/:yearId/months/:monthId/weeks/:weekId"
                    element={
                      <ProtectedRoute>
                        <WeekDetailPage />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/settings"
                    element={
                      <ProtectedRoute>
                        <SettingsPage />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/share"
                    element={
                      <ProtectedRoute allowedRoles={['regular', 'admin', 'viewer']}>
                        <ShareManagementPage />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/admin"
                    element={
                      <ProtectedRoute allowedRoles={['admin']}>
                        <UserManagementPage />
                      </ProtectedRoute>
                    }
                  />

                  {/* Comodín */}
                  <Route path="*" element={<Navigate to="/" replace />} />
                </Routes>
              </Suspense>
            </main>
            <footer className="app-footer">
              <div className="footer-container">
                <span>🌸 熊猫理财 El panda ahorrador &copy; {currentYear}</span>
              </div>
            </footer>
          </div>
        </ToastProvider>
      </AuthProvider>
    </BrowserRouter>
  );
};
