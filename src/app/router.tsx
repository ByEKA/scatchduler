import { Navigate } from 'react-router';
import type { RouteObject } from 'react-router';
import { RequireAuth } from '@/auth/RequireAuth';
import { PlaceholderPage } from '@/components/common/PlaceholderPage';
import { ProjectPlaceholderPage } from '@/components/common/ProjectPlaceholderPage';
import { AppShell } from '@/components/layout/AppShell';
import { AcceptInvitePage } from '@/pages/AcceptInvitePage';
import { AuthCallbackPage } from '@/pages/AuthCallbackPage';
import { ForgotPasswordPage } from '@/pages/ForgotPasswordPage';
import { HomePage } from '@/pages/HomePage';
import { LibraryPage } from '@/pages/LibraryPage';
import { NotFoundPage } from '@/pages/NotFoundPage';
import { PrivacyPage } from '@/pages/PrivacyPage';
import { ProjectFilesPage } from '@/pages/ProjectFilesPage';
import { ProjectsPage } from '@/pages/ProjectsPage';
import { ResetPasswordPage } from '@/pages/ResetPasswordPage';
import { SchedulePage } from '@/pages/SchedulePage';
import { SignInPage } from '@/pages/SignInPage';

// Route table (spec §4.4, P2 spec §5.4). The auth pages and the privacy notice (Release 1 R34) sit
// outside RequireAuth and AppShell; every other route sits under them, unknown paths included.
export const appRoutes: RouteObject[] = [
  { path: '/sign-in', element: <SignInPage /> },
  { path: '/forgot-password', element: <ForgotPasswordPage /> },
  { path: '/reset-password', element: <ResetPasswordPage /> },
  { path: '/accept-invite', element: <AcceptInvitePage /> },
  { path: '/auth/callback', element: <AuthCallbackPage /> },
  { path: '/privacy', element: <PrivacyPage /> },
  {
    path: '/',
    element: (
      <RequireAuth>
        <AppShell />
      </RequireAuth>
    ),
    children: [
      { index: true, element: <Navigate to="/home" replace /> },
      { path: 'home', element: <HomePage /> },
      { path: 'library', element: <LibraryPage /> },
      { path: 'assets', element: <PlaceholderPage title="Assets" /> },
      { path: 'w/:workspaceId/projects', element: <ProjectsPage /> },
      { path: 'w/:workspaceId/p/:projectId/files', element: <ProjectFilesPage /> },
      {
        path: 'w/:workspaceId/p/:projectId/dashboard',
        element: <ProjectPlaceholderPage section="Dashboard" />,
      },
      { path: 'w/:workspaceId/p/:projectId/schedule', element: <SchedulePage /> },
      { path: 'settings/profile', element: <PlaceholderPage title="Profile" /> },
      { path: 'settings/billing', element: <PlaceholderPage title="Billing" /> },
      { path: 'help/sharing', element: <PlaceholderPage title="Sharing" /> },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
];
