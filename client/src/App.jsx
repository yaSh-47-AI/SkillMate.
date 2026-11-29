import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext.jsx';
import { SocketProvider } from './context/SocketContext.jsx';
import { AppShell } from './components/layout/AppShell.jsx';
import { AuthPage } from './pages/AuthPage.jsx';
import { OnboardingPage } from './pages/OnboardingPage.jsx';
import { HomePage } from './pages/HomePage.jsx';
import { FeedPage } from './pages/FeedPage.jsx';
import { DiscoverPage } from './pages/DiscoverPage.jsx';
import { CirclesPage } from './pages/CirclesPage.jsx';
import { MessagesPage } from './pages/MessagesPage.jsx';
import { ProfilePage } from './pages/ProfilePage.jsx';

function LoadingScreen() {
  return (
    <div className="min-h-dvh bg-[#09090B] flex items-center justify-center px-4">
      <div className="flex flex-col items-center gap-3">
        <div className="h-9 w-9 rounded-xl bg-[#6366F1] text-white flex items-center justify-center font-bold text-sm animate-pulse">
          SM
        </div>
        <p className="text-xs text-[#A1A1AA]">Loading studio…</p>
      </div>
    </div>
  );
}

function PublicOnlyRoute({ children }) {
  const { isAuthenticated, user, loading } = useAuth();
  if (loading) return <LoadingScreen />;
  if (isAuthenticated) {
    return <Navigate to={user?.onboardingCompleted ? '/' : '/onboarding'} replace />;
  }
  return children;
}

function ProtectedRoute({ children, requireOnboarded = true }) {
  const { isAuthenticated, user, loading } = useAuth();
  if (loading) return <LoadingScreen />;
  if (!isAuthenticated) return <Navigate to="/auth" replace />;
  if (requireOnboarded && !user?.onboardingCompleted) {
    return <Navigate to="/onboarding" replace />;
  }
  return children;
}

export function App() {
  return (
    <AuthProvider>
      <SocketProvider>
        <BrowserRouter>
          <Routes>
            <Route
              path="/auth"
              element={
                <PublicOnlyRoute>
                  <AuthPage />
                </PublicOnlyRoute>
              }
            />
            <Route
              path="/onboarding"
              element={
                <ProtectedRoute requireOnboarded={false}>
                  <OnboardingPage />
                </ProtectedRoute>
              }
            />
            <Route
              element={
                <ProtectedRoute>
                  <AppShell />
                </ProtectedRoute>
              }
            >
              <Route index element={<HomePage />} />
              <Route path="/feed" element={<FeedPage />} />
              <Route path="/discover" element={<DiscoverPage />} />
              <Route path="/circles" element={<CirclesPage />} />
              <Route path="/messages" element={<MessagesPage />} />
              <Route path="/profile" element={<ProfilePage />} />
              <Route path="/u/:username" element={<ProfilePage />} />
            </Route>
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </SocketProvider>
    </AuthProvider>
  );
}

export default App;
