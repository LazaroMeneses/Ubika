import { Navigate, Route, Routes } from 'react-router-dom';
import {
  OnboardingRoute,
  ProtectedRoute,
  PublicOnlyRoute,
} from '@/features/authentication/RouteGuards';
import { AppShell } from '@/layouts/AppShell';
import { FoundationOverviewPage } from '@/pages/FoundationOverviewPage';
import { OnboardingPage } from '@/pages/OnboardingPage';
import { WorkspaceModulePage } from '@/pages/WorkspaceModulePage';
import { ForgotPasswordPage } from '@/pages/auth/ForgotPasswordPage';
import { LoginPage } from '@/pages/auth/LoginPage';
import { RegisterPage } from '@/pages/auth/RegisterPage';
import { ResetPasswordPage } from '@/pages/auth/ResetPasswordPage';

export function AppRoutes() {
  return (
    <Routes>
      {/* Public Auth Routes */}
      <Route element={<PublicOnlyRoute />}>
        <Route path="/auth/login" element={<LoginPage />} />
        <Route path="/auth/register" element={<RegisterPage />} />
        <Route path="/auth/forgot-password" element={<ForgotPasswordPage />} />
      </Route>

      {/* Password Recovery completion route (requires active recovery session from email link) */}
      <Route path="/auth/reset-password" element={<ResetPasswordPage />} />

      {/* Authenticated Enterprise Onboarding Route */}
      <Route element={<OnboardingRoute />}>
        <Route path="/onboarding" element={<OnboardingPage />} />
      </Route>

      {/* Protected Multi-Tenant Workspace */}
      <Route element={<ProtectedRoute />}>
        <Route element={<AppShell />}>
          <Route index element={<FoundationOverviewPage />} />
          <Route path="memory" element={<WorkspaceModulePage moduleId="memory" />} />
          <Route path="assistant" element={<WorkspaceModulePage moduleId="assistant" />} />
          <Route path="projects" element={<WorkspaceModulePage moduleId="projects" />} />
          <Route path="decisions" element={<WorkspaceModulePage moduleId="decisions" />} />
          <Route path="processes" element={<WorkspaceModulePage moduleId="processes" />} />
          <Route path="settings" element={<WorkspaceModulePage moduleId="settings" />} />
        </Route>
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
