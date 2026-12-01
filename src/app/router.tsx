import { Navigate, Route, Routes } from 'react-router-dom';
import {
  OnboardingRoute,
  ProfilesRoute,
  ProtectedRoute,
  PublicOnlyRoute,
} from '@/features/authentication/RouteGuards';
import { AppShell } from '@/layouts/AppShell';
import { AssistantPage } from '@/pages/AssistantPage';
import { DashboardPage } from '@/pages/DashboardPage';
import { DecisionsPage } from '@/pages/DecisionsPage';
import { GuestMeetingPage } from '@/pages/GuestMeetingPage';
import { MeetingsPage } from '@/pages/MeetingsPage';
import { MemoryPage } from '@/pages/MemoryPage';
import { OnboardingPage } from '@/pages/OnboardingPage';
import { ProcessesPage } from '@/pages/ProcessesPage';
import { ProfilesPage } from '@/pages/ProfilesPage';
import { ProjectsPage } from '@/pages/ProjectsPage';
import { SettingsPage } from '@/pages/SettingsPage';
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

      {/* Password Recovery completion route */}
      <Route path="/auth/reset-password" element={<ResetPasswordPage />} />

      {/* Public Guest Meeting Portal (Wait Room + Host Admission, no registration required) */}
      <Route path="/meet/:roomSlug" element={<GuestMeetingPage />} />

      {/* Authenticated Enterprise Onboarding Route */}
      <Route element={<OnboardingRoute />}>
        <Route path="/onboarding" element={<OnboardingPage />} />
      </Route>

      {/* Vercel-style Profile / Organization Selector */}
      <Route element={<ProfilesRoute />}>
        <Route path="/profiles" element={<ProfilesPage />} />
      </Route>

      {/* Protected Multi-Tenant Workspace (All 7 core modules active) */}
      <Route element={<ProtectedRoute />}>
        <Route element={<AppShell />}>
          <Route index element={<DashboardPage />} />
          <Route path="memory" element={<MemoryPage />} />
          <Route path="assistant" element={<AssistantPage />} />
          <Route path="meetings" element={<MeetingsPage />} />
          <Route path="projects" element={<ProjectsPage />} />
          <Route path="decisions" element={<DecisionsPage />} />
          <Route path="processes" element={<ProcessesPage />} />
          <Route path="settings" element={<SettingsPage />} />
        </Route>
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
