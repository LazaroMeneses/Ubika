import { Navigate, Route, Routes } from 'react-router-dom';
import { AppShell } from '@/layouts/AppShell';
import { FoundationOverviewPage } from '@/pages/FoundationOverviewPage';
import { WorkspaceModulePage } from '@/pages/WorkspaceModulePage';

export function AppRoutes() {
  return (
    <Routes>
      <Route element={<AppShell />}>
        <Route index element={<FoundationOverviewPage />} />
        <Route path="memory" element={<WorkspaceModulePage moduleId="memory" />} />
        <Route path="assistant" element={<WorkspaceModulePage moduleId="assistant" />} />
        <Route path="projects" element={<WorkspaceModulePage moduleId="projects" />} />
        <Route path="decisions" element={<WorkspaceModulePage moduleId="decisions" />} />
        <Route path="processes" element={<WorkspaceModulePage moduleId="processes" />} />
        <Route path="settings" element={<WorkspaceModulePage moduleId="settings" />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
