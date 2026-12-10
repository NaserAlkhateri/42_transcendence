import { lazy, Suspense, type ReactNode } from 'react'
import { BrowserRouter, Route, Routes } from 'react-router-dom'

import { AuthProvider } from './auth/AuthProvider'
import { useAuth } from './auth/auth-context'
import { Spinner } from './components/ui'
import { ErrorBoundary } from './components/ErrorBoundary'
import { AppLayout } from './layouts/AppLayout'
import { LiveProvider } from './live/LiveProvider'
import { LanguageProvider } from './i18n/LanguageProvider'
import { useT } from './i18n/context'
import { HomePage } from './pages/HomePage'
import { NotFoundPage } from './pages/NotFoundPage'
import { RequireAuth, RequireGuest, RequireRole } from './routes/guards'

// Pages behind a sign-in are split into their own chunks so the first load stays small.
const DesignSystemPage = lazy(() => import('./pages/DesignSystemPage').then(m => ({default: m.DesignSystemPage})))
const LoginPage = lazy(() => import('./pages/LoginPage').then((m) => ({ default: m.LoginPage })))
const SignupPage = lazy(() => import('./pages/SignupPage').then((m) => ({ default: m.SignupPage })))
const ProfilePage = lazy(() => import('./pages/ProfilePage').then((m) => ({ default: m.ProfilePage })))
const AdminUsersPage = lazy(() => import('./pages/AdminUsersPage').then((m) => ({ default: m.AdminUsersPage })))
const AdminApiKeysPage = lazy(() => import('./pages/AdminApiKeysPage').then((m) => ({ default: m.AdminApiKeysPage })))
const AdminOrganizationsPage = lazy(() => import('./pages/AdminOrganizationsPage').then((m) => ({ default: m.AdminOrganizationsPage })))
const RegisterOrganizationPage = lazy(() => import('./pages/organizations/RegisterOrganizationPage').then((m) => ({ default: m.RegisterOrganizationPage })))
const OrganizationPage = lazy(() => import('./pages/organizations/OrganizationPage').then((m) => ({ default: m.OrganizationPage })))
const PrivacyPolicyPage = lazy(() => import('./pages/legal/LegalPages').then((m) => ({ default: m.PrivacyPolicyPage })))
const TermsOfServicePage = lazy(() => import('./pages/legal/LegalPages').then((m) => ({ default: m.TermsOfServicePage })))
const VehicleTimelinePage = lazy(() => import('./pages/VehicleTimelinePage').then((m) => ({ default: m.VehicleTimelinePage })))
const WatchlistPage = lazy(() => import('./pages/WatchlistPage').then((m) => ({ default: m.WatchlistPage })))
const NewRecordPage = lazy(() => import('./pages/workshop/NewRecordPage').then((m) => ({ default: m.NewRecordPage })))
const CorrectRecordPage = lazy(() => import('./pages/workshop/CorrectRecordPage').then((m) => ({ default: m.CorrectRecordPage })))
const ImportRecordsPage = lazy(() => import('./pages/workshop/ImportRecordsPage').then((m) => ({ default: m.ImportRecordsPage })))
const EntityDashboardPage = lazy(() => import('./pages/organizations/EntityDashboardPage').then((m) => ({ default: m.EntityDashboardPage })))
const DashboardRedirect = lazy(() => import('./pages/organizations/EntityDashboardPage').then((m) => ({ default: m.DashboardRedirect })))
const RecordSearchPage = lazy(() => import('./pages/RecordSearchPage').then((m) => ({ default: m.RecordSearchPage })))
const AdminFlagsPage = lazy(() => import('./pages/AdminFlagsPage').then((m) => ({ default: m.AdminFlagsPage })))
const AdminAuditPage = lazy(() => import('./pages/AdminAuditPage').then((m) => ({ default: m.AdminAuditPage })))

export function App() {
  return (
    <LanguageProvider>
      <ErrorBoundary>
        <BrowserRouter>
          <AuthProvider>
            <LiveProvider><AppRoutes /></LiveProvider>
          </AuthProvider>
        </BrowserRouter>
      </ErrorBoundary>
    </LanguageProvider>
  )
}

/** While the session probe or a page chunk loads: a calm spinner and label in the middle of the content area. It holds
 *  the area's height, so the footer does not jump, and fades in only after a moment, so a quick load shows nothing. */
function PageLoading() {
  const t = useT()
  return (
    <div className="flex min-h-[50dvh] items-center justify-center">
      <div className="flex items-center gap-3 text-sm text-ink-600 transition-opacity delay-300 duration-300 starting:opacity-0">
        <Spinner size="md" className="text-brand-700" label={t('layout.loadingPage')} />
        {/* The spinner announces the label; this copy is for sighted users only. */}
        <span aria-hidden="true">{t('layout.loadingPage')}</span>
      </div>
    </div>
  )
}

/** Route table. Add new pages here and their nav entry in `lib/roles.ts` (navItemsFor). */
function AppRoutes() {
  const { user } = useAuth()

  return (
    <Routes>
      <Route element={<AppLayout />}>
        {user === undefined ? (
          // Waiting for the first /me answer: don't flash the login page for signed-in users.
          <Route path="*" element={<PageLoading />} />
        ) : (
          <>
            <Route index element={<HomePage />} />
            <Route path="design-system" element={<Lazy><DesignSystemPage /></Lazy>} />
            <Route path="vehicles/:vin" element={<Lazy><VehicleTimelinePage /></Lazy>} />
            <Route path="watchlist" element={<Lazy><RequireAuth><WatchlistPage /></RequireAuth></Lazy>} />
            <Route path="login" element={<Lazy><RequireGuest><LoginPage /></RequireGuest></Lazy>} />
            <Route path="signup" element={<Lazy><RequireGuest><SignupPage /></RequireGuest></Lazy>} />
            <Route path="profile" element={<Lazy><RequireAuth>{user ? <ProfilePage user={user} /> : null}</RequireAuth></Lazy>} />
            <Route
              path="workshop/records/new"
              element={<Lazy><RequireRole roles={['entity_admin', 'entity_staff']}><NewRecordPage /></RequireRole></Lazy>}
            />
            <Route
              path="workshop/records/import"
              element={<Lazy><RequireRole roles={['entity_admin', 'entity_staff']}><ImportRecordsPage /></RequireRole></Lazy>}
            />
            <Route
              path="workshop/corrections"
              element={<Lazy><RequireRole roles={['entity_admin', 'entity_staff']}><CorrectRecordPage /></RequireRole></Lazy>}
            />
            <Route
              path="workshop/records"
              element={<Lazy><RequireRole roles={['entity_admin', 'entity_staff']}><RecordSearchPage key="organization" scope="organization" /></RequireRole></Lazy>}
            />
            <Route
              path="organizations/register"
              element={<Lazy><RequireAuth><RegisterOrganizationPage /></RequireAuth></Lazy>}
            />
            <Route path="organizations/:id" element={<Lazy><RequireAuth><OrganizationPage /></RequireAuth></Lazy>} />
            <Route path="organizations/:id/dashboard" element={<Lazy><RequireAuth><EntityDashboardPage /></RequireAuth></Lazy>} />
            <Route
              path="dashboard"
              element={<Lazy><RequireRole roles={['entity_admin', 'entity_staff']}><DashboardRedirect /></RequireRole></Lazy>}
            />
            <Route
              path="admin/organizations"
              element={<Lazy><RequireRole roles={['platform_admin']}><AdminOrganizationsPage /></RequireRole></Lazy>}
            />
            <Route
              path="admin/api-keys"
              element={<Lazy><RequireRole roles={['platform_admin']}><AdminApiKeysPage /></RequireRole></Lazy>}
            />
            <Route
              path="admin/users"
              element={<Lazy><RequireRole roles={['platform_admin']}><AdminUsersPage /></RequireRole></Lazy>}
            />
            <Route
              path="admin/records"
              element={<Lazy><RequireRole roles={['platform_admin']}><RecordSearchPage key="admin" scope="admin" /></RequireRole></Lazy>}
            />
            <Route
              path="admin/flags"
              element={<Lazy><RequireRole roles={['platform_admin']}><AdminFlagsPage /></RequireRole></Lazy>}
            />
            <Route
              path="admin/audit"
              element={<Lazy><RequireRole roles={['platform_admin']}><AdminAuditPage /></RequireRole></Lazy>}
            />
            <Route path="privacy" element={<Lazy><PrivacyPolicyPage /></Lazy>} />
            <Route path="terms" element={<Lazy><TermsOfServicePage /></Lazy>} />
            <Route path="*" element={<NotFoundPage />} />
          </>
        )}
      </Route>
    </Routes>
  )
}

function Lazy({ children }: { children: ReactNode }) {
  return <Suspense fallback={<PageLoading />}>{children}</Suspense>
}
