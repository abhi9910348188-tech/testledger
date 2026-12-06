import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { PageLoader } from './ui/Feedback';

export default function ProtectedRoute({ permission }) {
  const { isAuthenticated, booting, can } = useAuth();
  const location = useLocation();

  if (booting) return <PageLoader />;
  if (!isAuthenticated) return <Navigate to="/login" replace state={{ from: location }} />;
  if (permission && !can(permission)) return <Navigate to="/forbidden" replace />;
  return <Outlet />;
}
