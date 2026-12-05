import { lazy, Suspense } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './auth/AuthContext';
import { ProtectedRoute } from './auth/ProtectedRoute';
import { LoginPage } from './pages/LoginPage';
import { StudentDashboard } from './pages/StudentDashboard';
import { NotFoundPage } from './pages/NotFoundPage';
import { LoadingState } from './components/common/LoadingState';

// Teacher screens and the password page are only needed by some visitors, so they load on demand
// instead of weighing down a student's first paint.
const TeacherDashboard = lazy(() => import('./pages/TeacherDashboard').then((m) => ({ default: m.TeacherDashboard })));
const TeacherGradingPage = lazy(() =>
  import('./pages/TeacherGradingPage').then((m) => ({ default: m.TeacherGradingPage })),
);
const UserManagementPage = lazy(() =>
  import('./pages/admin/UserManagementPage').then((m) => ({ default: m.UserManagementPage })),
);
const ContentStudioPage = lazy(() =>
  import('./pages/admin/ContentStudioPage').then((m) => ({ default: m.ContentStudioPage })),
);
const TeacherProfilePage = lazy(() =>
  import('./pages/admin/TeacherProfilePage').then((m) => ({ default: m.TeacherProfilePage })),
);
const AnalyticsPage = lazy(() => import('./pages/admin/AnalyticsPage').then((m) => ({ default: m.AnalyticsPage })));
// The chat button loads after the page so it never delays a student's first paint.
const ChatWidget = lazy(() => import('./components/chat/ChatWidget').then((m) => ({ default: m.ChatWidget })));
const ChangePasswordPage = lazy(() =>
  import('./pages/ChangePasswordPage').then((m) => ({ default: m.ChangePasswordPage })),
);

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Suspense
          fallback={
            <div className="mx-auto w-full max-w-5xl p-6">
              <LoadingState />
            </div>
          }
        >
        <Routes>
          <Route path="/" element={<Navigate to="/login" replace />} />
          <Route path="/login" element={<LoginPage role="STUDENT" />} />
          <Route path="/teacher/login" element={<LoginPage role="TEACHER" />} />
          <Route path="/change-password" element={<ChangePasswordPage />} />
          <Route
            path="/dashboard/student"
            element={
              <ProtectedRoute role="STUDENT">
                <StudentDashboard />
              </ProtectedRoute>
            }
          />
          <Route
            path="/dashboard/admin"
            element={
              <ProtectedRoute role="TEACHER">
                <TeacherDashboard />
              </ProtectedRoute>
            }
          />
          <Route
            path="/dashboard/admin/users"
            element={
              <ProtectedRoute role="TEACHER">
                <UserManagementPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/dashboard/admin/studio"
            element={
              <ProtectedRoute role="TEACHER">
                <ContentStudioPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/dashboard/admin/grading"
            element={
              <ProtectedRoute role="TEACHER">
                <TeacherGradingPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/dashboard/admin/analytics"
            element={
              <ProtectedRoute role="TEACHER">
                <AnalyticsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/dashboard/admin/profile"
            element={
              <ProtectedRoute role="TEACHER">
                <TeacherProfilePage />
              </ProtectedRoute>
            }
          />
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
        </Suspense>
        {/* Student and teacher chat, on every signed-in page. */}
        <Suspense fallback={null}>
          <ChatWidget />
        </Suspense>
      </AuthProvider>
    </BrowserRouter>
  );
}
