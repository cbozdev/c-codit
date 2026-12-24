import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { FestiveRibbon } from '@/components/Festive';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '@/context/auth';
import { apiCall } from '@/lib/api';
import { openLiveChat, hideChatBubbleOnPhones } from '@/lib/support';
import type { Wallet as WalletT } from '@/types/api';
import { Logo } from './Logo';
import NotificationBell from './NotificationBell';
import { ThemeToggle, ThemeSwitch, SoundToggle } from './ThemeToggle';
import { CurrencyToggle } from './CurrencyToggle';
import LiveUpdates from './LiveUpdates';
import CommandPalette, { openCommandPalette } from './CommandPalette';
import { MoneyCounter } from './motion';
import { motion, useReducedMotion } from 'framer-motion';
import {
  LayoutDashboard, Wallet, ListOrdered, LayoutGrid, Smartphone, CalendarClock,
  Globe, Gift, User as UserIcon, LogOut, Shield, Menu, X, Plus,
  LifeBuoy, Search,
} from 'lucide-react';
import { clsx } from 'clsx';

type Item = { to: string; label: string; icon: React.ComponentType<{ className?: string }>; tourId?: string; end?: boolean };

const GROUPS: { title: string; items: Item[] }[] = [
  {
    title: 'Overview',
    items: [
      { to: '/dashboard',    label: 'Dashboard',    icon: LayoutDashboard, tourId: 'nav-dashboard' },
      { to: '/wallet',       label: 'Wallet',       icon: Wallet,          tourId: 'nav-wallet', end: true },
      { to: '/transactions', label: 'Transactions', icon: ListOrdered,     tourId: 'nav-transactions' },
    ],
  },
  {
    title: 'Services',
    items: [
      { to: '/services',    label: 'All services',       icon: LayoutGrid,    tourId: 'nav-services' },
      { to: '/str-numbers', label: 'Short-term numbers', icon: Smartphone,    tourId: 'nav-str' },
      { to: '/ltr-numbers', label: 'Long-term numbers',  icon: CalendarClock, tourId: 'nav-ltr' },
      { to: '/proxy',       label: 'Proxies',            icon: Globe,         tourId: 'nav-proxy' },
    ],
  },
  {
    title: 'Account',
    items: [
      { to: '/referral', label: 'Refer & earn', icon: Gift },
      { to: '/profile',  label: 'Profile & security', icon: UserIcon },
    ],
  },
];

const MOBILE_TABS: Item[] = [
  { to: '/dashboard',    label: 'Home',     icon: LayoutDashboard, tourId: 'nav-dashboard' },
  { to: '/services',     label: 'Services', icon: LayoutGrid,      tourId: 'nav-services' },
  { to: '/wallet',       label: 'Wallet',   icon: Wallet,          tourId: 'nav-wallet', end: true },
  { to: '/transactions', label: 'Activity', icon: ListOrdered,     tourId: 'nav-transactions' },
];

function Avatar({ name }: { name?: string }) {
  const initials = (name ?? 'U').split(' ').map((w) => w[0]).slice(0, 2).join('').toUpperCase();
  return (
    <div className="h-9 w-9 rounded-full bg-brand-300 flex items-center justify-center text-ink-950 text-xs font-bold shrink-0">
      {initials}
    </div>
  );
}

function NavItem({ item, onClick }: { item: Item; onClick?: () => void }) {
  const { to, label, icon: Icon, tourId, end } = item;
  return (
    <NavLink to={to} end={end} onClick={onClick} data-tour={tourId}
      className={({ isActive }) => clsx(
        'group relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-all duration-200',
        isActive
          ? 'bg-iris-50 text-iris-700 font-semibold'
          : 'text-ink-600 hover:bg-ink-50 hover:text-ink-950',
      )}>
      {({ isActive }) => (
        <>
                    <Icon className={clsx('h-[18px] w-[18px] shrink-0 transition-colors', isActive ? 'text-iris-600' : 'text-ink-400 group-hover:text-ink-700')} />
          {label}
        </>
      )}
    </NavLink>
  );
}

function BalanceCard({ onNav }: { onNav?: () => void }) {
  const wallet = useQuery({ queryKey: ['wallet'], queryFn: () => apiCall<WalletT>({ url: '/wallet' }) });
  return (
    <div className="relative mx-3 mt-4 overflow-hidden rounded-3xl bg-iris-600 p-4 text-white">
      <div className="relative text-[11px] font-semibold uppercase tracking-[0.14em] text-iris-200">Wallet balance</div>
      <div className="relative mt-1 font-display text-2xl font-semibold tracking-tight">
        {wallet.isLoading
          ? <span className="inline-block h-6 w-24 animate-pulse rounded bg-white/20" />
          : <MoneyCounter minor={wallet.data?.balance_minor ?? 0} currency={wallet.data?.currency ?? 'USD'} />}
      </div>
      <Link to="/wallet" onClick={onNav}
        className="relative mt-3 flex items-center justify-center gap-1.5 rounded-full bg-brand-300 py-2 text-sm font-semibold text-ink-950 transition hover:bg-brand-200">
        <Plus className="h-4 w-4" /> Add funds
      </Link>
    </div>
  );
}

export default function AppShell() {
  const navigate = useNavigate();
  const loc = useLocation();
  const { user, logout } = useAuth();
  const isAdmin = user?.roles?.includes('admin');
  const [mobileOpen, setMobileOpen] = useState(false);
  const reduceMotion = useReducedMotion();

  useEffect(() => { setMobileOpen(false); }, [loc.pathname]);
  // Lock the page behind the phone menu so a swipe scrolls the menu, not the dashboard.
  useEffect(() => {
    if (!mobileOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = prev; };
  }, [mobileOpen]);
  useEffect(() => hideChatBubbleOnPhones(), []);

  async function onLogout() {
    await logout();
    navigate('/login', { replace: true });
  }

  const closeMobile = () => setMobileOpen(false);

  const SidebarBody = ({ onNav }: { onNav?: () => void }) => (
    <>
      <BalanceCard onNav={onNav} />
      <button onClick={() => { onNav?.(); openCommandPalette(); }}
        className="mx-3 mt-3 flex items-center gap-2 rounded-xl border-2 border-ink-100 bg-white px-3 py-2 text-sm text-ink-500 transition hover:border-ink-200 hover:text-ink-800">
        <Search className="h-4 w-4" /> Search or jump to
        {!onNav && <kbd className="kbd ml-auto">{navigator.platform.toLowerCase().includes('mac') ? '⌘K' : 'Ctrl K'}</kbd>}
      </button>
      <nav className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-4 space-y-6 [-webkit-overflow-scrolling:touch]" aria-label="App">
        {GROUPS.map((g) => (
          <div key={g.title}>
            <div className="px-3 pb-2 text-[10.5px] font-semibold uppercase tracking-[0.16em] text-ink-400">{g.title}</div>
            <div className="space-y-0.5">
              {g.items.map((item) => <NavItem key={item.to} item={item} onClick={onNav} />)}
              {g.title === 'Account' && isAdmin && (
                <NavLink to="/admin" onClick={onNav}
                  className={({ isActive }) => clsx(
                    'flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors',
                    isActive ? 'bg-sun-300/40 text-sun-600 font-semibold' : 'text-ink-600 hover:bg-ink-50 hover:text-ink-950',
                  )}>
                  <Shield className="h-4 w-4 shrink-0 text-amber-500" /> Admin
                </NavLink>
              )}
            </div>
          </div>
        ))}
      </nav>

      <div className="border-t border-ink-100 p-3 space-y-0.5">
        <button onClick={openLiveChat}
          className="w-full flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium text-ink-600 transition hover:bg-ink-50 hover:text-ink-950">
          <LifeBuoy className="h-[18px] w-[18px] text-ink-400" /> Help & support
        </button>
        <div className="mt-2 flex items-center gap-2">
          <ThemeSwitch className="flex-1" />
          {!onNav && <CurrencyToggle className="shrink-0" />}
          <SoundToggle />
        </div>
        <div className="mt-2 flex items-center gap-2.5 rounded-2xl bg-ink-50 px-2.5 py-2">
          <Link to="/profile" onClick={onNav} className="flex min-w-0 flex-1 items-center gap-2.5">
            <Avatar name={user?.name} />
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-ink-950">{user?.name}</p>
              <p className="truncate text-xs text-ink-500">{user?.email}</p>
            </div>
          </Link>
          <button onClick={onLogout} title="Sign out" aria-label="Sign out"
            className="rounded-lg p-2 text-ink-500 transition hover:bg-rose-50 hover:text-rose-600">
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </div>
    </>
  );

  return (
    <div className="min-h-screen flex bg-paper">
      <LiveUpdates />
      <CommandPalette />
      {/* Desktop sidebar */}
      <aside className="hidden lg:flex w-[17rem] shrink-0 flex-col border-r border-ink-100 bg-white sticky top-0 h-screen z-40">
        <div className="h-16 px-5 border-b border-ink-100 flex items-center justify-between">
          <Link to="/dashboard" aria-label="Dashboard"><Logo /></Link>
          <div className="flex items-center gap-0.5">
            <ThemeToggle />
            <NotificationBell align="left" />
          </div>
        </div>
        {SidebarBody({})}
      </aside>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true">
          <div className="absolute inset-0 bg-ink-950/40 backdrop-blur-sm" onClick={closeMobile} />
          <aside className="absolute right-0 top-0 bottom-0 w-80 max-w-[85vw] flex flex-col bg-white shadow-2xl">
            <div className="h-16 px-5 border-b border-ink-100 flex items-center justify-between">
              <Logo />
              <button onClick={closeMobile} className="btn-ghost p-2" aria-label="Close menu"><X className="h-5 w-5" /></button>
            </div>
            {SidebarBody({ onNav: closeMobile })}
          </aside>
        </div>
      )}

      <div className="flex-1 flex flex-col min-w-0">
        {/* Mobile top bar */}
        <header className="lg:hidden h-14 flex items-center justify-between px-4 border-b border-ink-100 bg-white/95 backdrop-blur sticky top-0 z-30">
          <Link to="/dashboard" aria-label="Dashboard"><Logo /></Link>
          <div className="flex items-center gap-1">
            <button onClick={openCommandPalette} className="btn-ghost p-2" aria-label="Search"><Search className="h-4 w-4" /></button>
            <CurrencyToggle />
            <ThemeToggle />
            <NotificationBell />
          </div>
        </header>

        <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-10 py-6 sm:py-8 pb-24 lg:pb-10">
          <motion.div key={loc.pathname}
            initial={reduceMotion ? false : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}>
            <FestiveRibbon />
            <Outlet />
          </motion.div>
        </main>

        {/* Mobile bottom tabs */}
        <nav className="lg:hidden fixed bottom-0 inset-x-0 z-30 grid grid-cols-5 border-t border-ink-100 bg-white/95 backdrop-blur pb-[env(safe-area-inset-bottom)]" aria-label="Tabs">
          {MOBILE_TABS.map(({ to, label, icon: Icon, tourId, end }) => (
            <NavLink key={to} to={to} end={end} data-tour-mobile={tourId}
              className={({ isActive }) => clsx(
                'flex flex-col items-center gap-1 py-2.5 text-[11px] font-medium transition-colors',
                isActive ? 'text-iris-600' : 'text-ink-400',
              )}>
              <Icon className="h-5 w-5" />
              {label}
            </NavLink>
          ))}
          <button onClick={() => setMobileOpen(true)}
            className="flex flex-col items-center gap-1 py-2.5 text-[11px] font-medium text-ink-400" aria-label="Open menu">
            <Menu className="h-5 w-5" />
            More
          </button>
        </nav>
      </div>
    </div>
  );
}

