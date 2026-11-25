import { useState } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from './auth/AuthContext.jsx';
import ProtectedRoute from './components/ProtectedRoute.jsx';
import LoginPage from './pages/LoginPage.jsx';
import NotFoundPage from './pages/NotFoundPage.jsx';
import DashboardPage from './pages/DashboardPage.jsx';
import AdminPage from './pages/AdminPage.jsx';
import PublicVisitorPage from './pages/PublicVisitorPage.jsx';
import SurveyPage from './pages/SurveyPage.jsx';
import VisitorLogPage from './pages/VisitorLogPage.jsx';

function StaffHome() {
  const { user } = useAuth();
  if (user.role === 'administrator') {
    return <DashboardPage />;
  }
  return <Navigate to="/visitors" replace />;
}

export default function App() {
  const [checkoutToken, setCheckoutToken] = useState('');

  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/survey" element={<SurveyPage />} />
      <Route
        path="/"
        element={<PublicVisitorPage onCheckoutReady={setCheckoutToken} />}
      />
      <Route
        path="/checkout/survey"
        element={
          checkoutToken
            ? <SurveyPage checkoutToken={checkoutToken} />
            : <Navigate to="/" replace />
        }
      />
      <Route
        path="/staff"
        element={
          <ProtectedRoute>
            <StaffHome />
          </ProtectedRoute>
        }
      />
      <Route
        path="/dashboard"
        element={
          <ProtectedRoute roles={['reviewer', 'administrator']}>
            <DashboardPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/admin"
        element={
          <ProtectedRoute roles={['administrator']}>
            <AdminPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/visitors"
        element={
          <ProtectedRoute roles={['front_desk', 'administrator']}>
            <VisitorLogPage />
          </ProtectedRoute>
        }
      />
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}
