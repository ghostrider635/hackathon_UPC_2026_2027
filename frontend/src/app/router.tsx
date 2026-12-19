import { Navigate, createBrowserRouter, type RouteObject } from 'react-router-dom';
import { EmptyState } from '@/core/presentation';
import { ProfilePage } from '@/features/accounts';
import { AdminDashboardPage } from '@/features/admin-dashboard';
import { GuestOnly, LoginPage, ProtectedRoute, RegisterPage, type DemoAccountHint } from '@/features/auth';
import { BeneficiariesPage } from '@/features/beneficiaries';
import { AgentActionsPage, IncidentDetailPage, IncidentsPage } from '@/features/incidents';
import { ResiliencePage } from '@/features/resilience';
import { SecurityCenterPage } from '@/features/security-center';
import { AdminTransactionsPage, HistoryPage, PaymentPage, TransferPage } from '@/features/transactions';
import { AdminLayout, ClientLayout } from './layouts/Layouts';
import { ClientHomePage } from './pages/ClientHomePage';

export function createRoutes(demoAccounts: readonly DemoAccountHint[]): RouteObject[] {
  return [
    { path: '/', element: <Navigate to="/login" replace /> },
    {
      path: '/login',
      element: (
        <GuestOnly>
          <LoginPage demoAccounts={demoAccounts} />
        </GuestOnly>
      ),
    },
    {
      path: '/register',
      element: (
        <GuestOnly>
          <RegisterPage />
        </GuestOnly>
      ),
    },
    {
      path: '/app',
      element: (
        <ProtectedRoute role="CLIENT">
          <ClientLayout />
        </ProtectedRoute>
      ),
      children: [
        { index: true, element: <ClientHomePage /> },
        { path: 'transfer', element: <TransferPage /> },
        { path: 'payment', element: <PaymentPage /> },
        { path: 'history', element: <HistoryPage /> },
        { path: 'beneficiaries', element: <BeneficiariesPage /> },
        { path: 'security', element: <SecurityCenterPage /> },
        { path: 'profile', element: <ProfilePage /> },
      ],
    },
    {
      path: '/admin',
      element: (
        <ProtectedRoute role="ADMIN">
          <AdminLayout />
        </ProtectedRoute>
      ),
      children: [
        { index: true, element: <AdminDashboardPage /> },
        { path: 'transactions', element: <AdminTransactionsPage /> },
        { path: 'incidents', element: <IncidentsPage /> },
        { path: 'incidents/:id', element: <IncidentDetailPage /> },
        { path: 'actions', element: <AgentActionsPage /> },
        { path: 'resilience', element: <ResiliencePage /> },
      ],
    },
    {
      path: '*',
      element: (
        <div className="p-10">
          <EmptyState title="Page introuvable" description="Cette adresse n’existe pas sur RawSecure." />
        </div>
      ),
    },
  ];
}

export function createAppRouter(demoAccounts: readonly DemoAccountHint[]) {
  return createBrowserRouter(createRoutes(demoAccounts));
}
