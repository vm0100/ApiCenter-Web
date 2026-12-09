import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AdminUnlockModal } from './components/layout/AdminUnlockModal';
import { AppShell } from './components/layout/AppShell';
import { ApiKeysPage } from './pages/ApiKeysPage';
import { AuditLogsPage } from './pages/AuditLogsPage';
import { ConnectionDetailPage } from './pages/ConnectionDetailPage';
import { ConnectionsPage } from './pages/ConnectionsPage';
import { ExecutionReplayPage } from './pages/ExecutionReplayPage';
import { ExecutionsPage } from './pages/ExecutionsPage';
import { FlowEditorPage } from './pages/FlowEditorPage';
import { FlowListPage } from './pages/FlowListPage';
import { FlowVersionsPage } from './pages/FlowVersionsPage';
import { ScriptsPage } from './pages/ScriptsPage';
import { SettingsPage } from './pages/SettingsPage';
import { VariablesPage } from './pages/VariablesPage';

export function App() {
  return (
    <BrowserRouter>
      <AdminUnlockModal />
      <Routes>
        <Route path="/" element={<Navigate to="/flows" replace />} />
        <Route
          path="/flows"
          element={
            <AppShell>
              <FlowListPage />
            </AppShell>
          }
        />
        <Route path="/flows/:id/editor" element={<FlowEditorPage />} />
        <Route
          path="/flows/:id/versions"
          element={
            <AppShell>
              <FlowVersionsPage />
            </AppShell>
          }
        />
        <Route
          path="/connections"
          element={
            <AppShell>
              <ConnectionsPage />
            </AppShell>
          }
        />
        <Route
          path="/connections/:connectionId"
          element={
            <AppShell>
              <ConnectionDetailPage />
            </AppShell>
          }
        />
        <Route path="/scripts" element={<Navigate to="/scripts/modules" replace />} />
        <Route
          path="/scripts/modules"
          element={
            <AppShell>
              <ScriptsPage />
            </AppShell>
          }
        />
        <Route
          path="/scripts/packages"
          element={
            <AppShell>
              <ScriptsPage />
            </AppShell>
          }
        />
        <Route
          path="/variables"
          element={
            <AppShell>
              <VariablesPage />
            </AppShell>
          }
        />
        <Route
          path="/executions"
          element={
            <AppShell>
              <ExecutionsPage />
            </AppShell>
          }
        />
        <Route path="/executions/:executionId" element={<ExecutionReplayPage />} />
        <Route
          path="/api-keys"
          element={
            <AppShell>
              <ApiKeysPage />
            </AppShell>
          }
        />
        <Route path="/settings" element={<Navigate to="/settings/runtime" replace />} />
        <Route
          path="/settings/runtime"
          element={
            <AppShell>
              <SettingsPage />
            </AppShell>
          }
        />
        <Route
          path="/settings/audit-logs"
          element={
            <AppShell>
              <AuditLogsPage />
            </AppShell>
          }
        />
        <Route path="*" element={<Navigate to="/flows" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
