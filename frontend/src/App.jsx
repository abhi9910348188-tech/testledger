import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import AppLayout from './components/layout/AppLayout';
import ProtectedRoute from './components/ProtectedRoute';
import { PageLoader } from './components/ui/Feedback';

// Route-based code splitting: each page is its own chunk and is only
// downloaded when the user first navigates to it.
const LoginPage = lazy(() => import('./pages/LoginPage'));
const RegisterPage = lazy(() => import('./pages/RegisterPage'));
const DashboardPage = lazy(() => import('./pages/DashboardPage'));
const MyWorkPage = lazy(() => import('./pages/MyWorkPage'));
const ProjectsPage = lazy(() => import('./pages/ProjectsPage'));
const ProjectDetailPage = lazy(() => import('./pages/ProjectDetailPage'));
const TestCasesPage = lazy(() => import('./pages/TestCasesPage'));
const TestCaseDetailPage = lazy(() => import('./pages/TestCaseDetailPage'));
const TestCaseEditorPage = lazy(() => import('./pages/TestCaseEditorPage'));
const SuitesPage = lazy(() => import('./pages/SuitesPage'));
const SuiteDetailPage = lazy(() => import('./pages/SuiteDetailPage'));
const RunsPage = lazy(() => import('./pages/RunsPage'));
const RunDetailPage = lazy(() => import('./pages/RunDetailPage'));
const DefectsPage = lazy(() => import('./pages/DefectsPage'));
const ActivityPage = lazy(() => import('./pages/ActivityPage'));
const PerformancePage = lazy(() => import('./pages/PerformancePage'));
const UsersPage = lazy(() => import('./pages/UsersPage'));
const NotFoundPage = lazy(() => import('./pages/NotFoundPage'));

export default function App() {
  return (
    <Suspense fallback={<PageLoader />}>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />

        <Route element={<ProtectedRoute />}>
          <Route element={<AppLayout />}>
            <Route index element={<DashboardPage />} />
            <Route path="projects" element={<ProjectsPage />} />
            <Route path="projects/:id" element={<ProjectDetailPage />} />
            <Route path="test-cases" element={<TestCasesPage />} />
            <Route path="test-cases/:id" element={<TestCaseDetailPage />} />
            <Route path="suites" element={<SuitesPage />} />
            <Route path="suites/:id" element={<SuiteDetailPage />} />
            <Route path="runs" element={<RunsPage />} />
            <Route path="runs/:id" element={<RunDetailPage />} />
            <Route path="defects" element={<DefectsPage />} />
            <Route path="performance" element={<PerformancePage />} />

            <Route element={<ProtectedRoute permission="testcases:write" />}>
              <Route path="test-cases/new" element={<TestCaseEditorPage />} />
              <Route path="test-cases/:id/edit" element={<TestCaseEditorPage />} />
            </Route>
            <Route element={<ProtectedRoute permission="executions:run" />}>
              <Route path="my-work" element={<MyWorkPage />} />
            </Route>
            <Route element={<ProtectedRoute permission="audit:view" />}>
              <Route path="activity" element={<ActivityPage />} />
            </Route>
            <Route element={<ProtectedRoute permission="users:manage" />}>
              <Route path="users" element={<UsersPage />} />
            </Route>

            <Route path="forbidden" element={<NotFoundPage forbidden />} />
            <Route path="*" element={<NotFoundPage />} />
          </Route>
        </Route>

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  );
}
