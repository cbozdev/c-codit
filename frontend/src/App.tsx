import { useEffect, lazy, Suspense, Component } from 'react';
import type { ReactNode, ErrorInfo } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useAuth } from '@/context/auth';
import { useCurrency } from '@/context/currency';
import AppShell from '@/components/AppShell';
import { currentSeason } from '@/components/Festive';
import CookieConsent from '@/components/CookieConsent';

class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null };
  static getDerivedStateFromError(error: Error) { return { error }; }
  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('App render error:', error, info);
  }
  render() {
    if (this.state.error) {
      // A new deploy can leave an open tab pointing at old files; a reload fixes that.
      const msg = String((this.state.error as Error)?.message ?? '');
      const staleBuild = /dynamically imported module|Loading chunk|Importing a module script failed/i.test(msg);
      return (
        <div className="min-h-screen grid place-items-center bg-ink-50 px-6">
          <div className="max-w-md w-full rounded-2xl border border-ink-100 bg-white p-8 text-center shadow-soft">
            <div className="mx-auto mb-5 flex h-12 w-12 items-center justify-center rounded-full bg-amber-50 text-2xl">!</div>
            <h1 className="text-xl font-semibold text-ink-900">
              {staleBuild ? 'A new version is available' : 'Something went wrong'}
            </h1>
            <p className="mt-2 text-sm text-ink-600 leading-relaxed">
              {staleBuild
                ? 'We have just updated C-codit. Reload the page to continue.'
                : 'This page hit an unexpected problem. Your wallet and orders are safe. Please reload, and contact support if it keeps happening.'}
            </p>
            <div className="mt-6 flex flex-col sm:flex-row gap-2 justify-center">
              <button onClick={() => window.location.reload()} className="btn-primary">Reload page</button>
              <a href="mailto:support@c-codit.com" className="btn-outline">Contact support</a>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

// Lazy load all pages for better performance
const loadLandingPage = () => import('@/pages/LandingPage');
const LandingPage        = lazy(loadLandingPage);
const loadAboutPage = () => import('@/pages/AboutPage');
const AboutPage          = lazy(loadAboutPage);
const loadPricingPage = () => import('@/pages/PricingPage');
const PricingPage        = lazy(loadPricingPage);
const loadFaqPage = () => import('@/pages/FaqPage');
const FaqPage            = lazy(loadFaqPage);
const loadContactPage = () => import('@/pages/ContactPage');
const ContactPage        = lazy(loadContactPage);
const loadLoginPage = () => import('@/pages/LoginPage');
const LoginPage          = lazy(loadLoginPage);
const loadRegisterPage = () => import('@/pages/RegisterPage');
const RegisterPage       = lazy(loadRegisterPage);
const loadForgotPasswordPage = () => import('@/pages/ForgotPasswordPage');
const ForgotPasswordPage = lazy(loadForgotPasswordPage);
const loadResetPasswordPage = () => import('@/pages/ResetPasswordPage');
const ResetPasswordPage  = lazy(loadResetPasswordPage);
const loadVerifyEmailPage = () => import('@/pages/VerifyEmailPage');
const VerifyEmailPage    = lazy(loadVerifyEmailPage);
const loadDashboardPage = () => import('@/pages/DashboardPage');
const DashboardPage      = lazy(loadDashboardPage);
const loadWalletPage = () => import('@/pages/WalletPage');
const WalletPage         = lazy(loadWalletPage);
const loadWalletConfirmPage = () => import('@/pages/WalletConfirmPage');
const WalletConfirmPage  = lazy(loadWalletConfirmPage);
const loadTransactionsPage = () => import('@/pages/TransactionsPage');
const TransactionsPage   = lazy(loadTransactionsPage);
const loadServicesPage = () => import('@/pages/ServicesPage');
const ServicesPage       = lazy(loadServicesPage);
const loadOrderDetailPage = () => import('@/pages/OrderDetailPage');
const OrderDetailPage    = lazy(loadOrderDetailPage);
const loadProfilePage = () => import('@/pages/ProfilePage');
const ProfilePage        = lazy(loadProfilePage);
const loadReferralPage = () => import('@/pages/ReferralPage');
const ReferralPage       = lazy(loadReferralPage);
const loadAdminPage = () => import('@/pages/AdminPage');
const AdminPage          = lazy(loadAdminPage);
const loadLegalPage = () => import('@/pages/LegalPage');
const LegalPage          = lazy(loadLegalPage);
const loadNotFoundPage = () => import('@/pages/NotFoundPage');
const NotFoundPage       = lazy(loadNotFoundPage);
const loadMyProxiesPage = () => import('@/pages/MyProxiesPage');
const MyProxiesPage      = lazy(loadMyProxiesPage);
const loadLtrNumbersPage = () => import('@/pages/LtrNumbersPage');
const LtrNumbersPage     = lazy(loadLtrNumbersPage);
const loadStrNumbersPage = () => import('@/pages/StrNumbersPage');
const StrNumbersPage     = lazy(loadStrNumbersPage);
const loadTwoFactorPage = () => import('@/pages/TwoFactorPage');
const TwoFactorPage      = lazy(loadTwoFactorPage);

function RequireAuth({ children }: { children: React.ReactNode }) {
  const { user, initialized } = useAuth();
  const loc = useLocation();
  if (!initialized) return <PageSpinner />;
  if (!user) return <Navigate to={`/login?next=${encodeURIComponent(loc.pathname + loc.search)}`} replace />;
  return <>{children}</>;
}

function RequireRole({ role, children }: { role: string; children: React.ReactNode }) {
  const { user } = useAuth();
  if (!user?.roles?.includes(role)) return <Navigate to="/dashboard" replace />;
  return <>{children}</>;
}

// Pages are split into separate files. After the first screen has loaded,
// fetch the rest quietly in the background so later navigation is instant
// (the server is far from most users, so each first download is slow).
const PAGE_LOADERS = [loadLandingPage, loadAboutPage, loadPricingPage, loadFaqPage, loadContactPage, loadLoginPage, loadRegisterPage, loadForgotPasswordPage, loadResetPasswordPage, loadVerifyEmailPage, loadDashboardPage, loadWalletPage, loadWalletConfirmPage, loadTransactionsPage, loadServicesPage, loadOrderDetailPage, loadProfilePage, loadReferralPage, loadLegalPage, loadNotFoundPage, loadMyProxiesPage, loadLtrNumbersPage, loadStrNumbersPage, loadTwoFactorPage];
function preloadPages() {
  const save = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
  if (save) return;
  let i = 0;
  const next = () => {
    if (i >= PAGE_LOADERS.length) return;
    PAGE_LOADERS[i++]().catch(() => {}).finally(() => setTimeout(next, 120));
  };
  const idle = (window as Window & { requestIdleCallback?: (cb: () => void) => void }).requestIdleCallback;
  setTimeout(() => (idle ? idle(next) : next()), 2500);
}

function PageSpinner() {
  return (
    <div className="grid h-screen place-items-center bg-paper">
      <div className="flex flex-col items-center gap-4">
        <div className="relative">
          <div className="h-9 w-9 animate-spin rounded-full border-2 border-iris-100 border-t-iris-600" />
          {currentSeason() && (
            <svg viewBox="0 0 40 30" className="absolute -top-5 left-1/2 h-7 w-9 -translate-x-[40%] -rotate-12" aria-hidden>
              <path d="M5 24 Q7 6 22 4 Q33 3 36 14 L30 16 Q27 11 25 13 Q29 18 30 24 Z" fill="#d62f2f" />
              <circle cx="36" cy="15" r="3.6" fill="#fff" stroke="#e6e9f2" />
              <rect x="2" y="21" width="31" height="7" rx="3.5" fill="#fff" stroke="#e6e9f2" />
            </svg>
          )}
        </div>
        <p className="text-sm text-ink-500">{currentSeason() === 'christmas' ? 'Loading… Merry Christmas!' : 'Loading…'}</p>
      </div>
    </div>
  );
}

export default function App() {
  const initialize = useAuth((s) => s.initialize);
  useEffect(() => { initialize(); }, [initialize]);
  useEffect(() => { preloadPages(); }, []);

  // ₦/$ display switch: load the live rate, refresh it every 30 minutes, and redraw
  // every amount on screen when the choice or the rate's availability changes.
  const display  = useCurrency((s) => s.display);
  const hasRate  = useCurrency((s) => !!s.ngnPerUsd);
  const loadRate = useCurrency((s) => s.loadRate);
  useEffect(() => {
    if (display !== 'NGN') return;
    void loadRate();
    const t = window.setInterval(() => void loadRate(), 30 * 60 * 1000);
    return () => window.clearInterval(t);
  }, [display, loadRate]);
  const moneyKey = display === 'NGN' && hasRate ? 'ngn' : 'usd';

  return (
    <ErrorBoundary>
    <Suspense fallback={<PageSpinner />}>
      <CookieConsent />
      <Routes key={moneyKey}>
        {/* Public */}
        <Route path="/"                   element={<LandingPage />} />
        <Route path="/about"              element={<AboutPage />} />
        <Route path="/pricing"            element={<PricingPage />} />
        <Route path="/faq"                element={<FaqPage />} />
        <Route path="/contact"            element={<ContactPage />} />
        <Route path="/login"              element={<LoginPage />} />
        <Route path="/register"           element={<RegisterPage />} />
        <Route path="/forgot-password"    element={<ForgotPasswordPage />} />
        <Route path="/reset-password"     element={<ResetPasswordPage />} />
        <Route path="/verify-email"       element={<VerifyEmailPage />} />
        <Route path="/2fa"                element={<TwoFactorPage />} />
        <Route path="/legal/:doc"         element={<LegalPage />} />
        <Route path="/legal"              element={<Navigate to="/legal/terms" replace />} />

        {/* Authenticated shell */}
        <Route element={<RequireAuth><AppShell /></RequireAuth>}>
          <Route path="/dashboard"        element={<DashboardPage />} />
          <Route path="/wallet"           element={<WalletPage />} />
          <Route path="/wallet/confirm"   element={<WalletConfirmPage />} />
          <Route path="/transactions"     element={<TransactionsPage />} />
          <Route path="/services"           element={<ServicesPage />} />
          <Route path="/services/:category" element={<ServicesPage />} />
          <Route path="/orders/:id"       element={<OrderDetailPage />} />
          <Route path="/proxy"            element={<MyProxiesPage />} />
          <Route path="/ltr-numbers"      element={<LtrNumbersPage />} />
          <Route path="/str-numbers"      element={<StrNumbersPage />} />
          <Route path="/referral"         element={<ReferralPage />} />
          <Route path="/profile"          element={<ProfilePage />} />
          <Route path="/admin"
            element={<RequireRole role="admin"><AdminPage /></RequireRole>}
          />
        </Route>

        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </Suspense>
    </ErrorBoundary>
  );
}
