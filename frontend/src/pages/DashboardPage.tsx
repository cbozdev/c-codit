import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router-dom';
import { MoneyCounter } from '@/components/motion';
import { apiCall } from '@/lib/api';
import { useAuth } from '@/context/auth';
import { formatMoney, relativeTime } from '@/lib/format';
import type { Paginated, Transaction, Wallet } from '@/types/api';
import { StatusBadge } from '@/components/StatusBadge';
import {
  ArrowDownToLine, ArrowUpRight, Wallet as WalletIcon,
  Smartphone, Gift, Zap, TrendingUp, ShoppingBag,
  RefreshCw, Globe, MapPin, CalendarClock, Wifi, LayoutGrid, ListOrdered,
} from 'lucide-react';
import { Snowfall, festiveGreeting, festiveSubtitle } from '@/components/Festive';
import WinterUpdates from '@/components/WinterUpdates';
import WalkingSanta from '@/components/WalkingSanta';
import { startTour } from '@/lib/tour';
import { CurrencyToggle } from '@/components/CurrencyToggle';

const TX_ICON: Record<string, { icon: React.ComponentType<{ className?: string }>; color: string; bg: string }> = {
  wallet_funding:   { icon: ArrowDownToLine, color: 'text-brand-800',   bg: 'bg-brand-200' },
  service_purchase: { icon: ShoppingBag,     color: 'text-iris-700',    bg: 'bg-iris-100' },
  refund:           { icon: RefreshCw,       color: 'text-sky2-500',    bg: 'bg-sky2-300/40' },
  adjustment:       { icon: TrendingUp,      color: 'text-sun-600',     bg: 'bg-sun-300/50' },
};

// Each shortcut gets its own colour so the grid scans by colour, not just by label.
const TILE = ['bg-iris-100 text-iris-700', 'bg-brand-200 text-brand-900', 'bg-sky2-300/50 text-ink-900', 'bg-sun-300/60 text-ink-900', 'bg-blush-300/60 text-ink-900'];

export default function DashboardPage() {
  const navigate = useNavigate();
  const { user } = useAuth();

  const wallet = useQuery({
    queryKey: ['wallet'],
    queryFn: () => apiCall<Wallet>({ url: '/wallet' }),
  });

  const recentTx = useQuery({
    queryKey: ['transactions', { per_page: 5 }],
    queryFn: () => apiCall<Paginated<Transaction>>({
      url: '/wallet/transactions',
      params: { per_page: 5 },
    }),
  });

  // Shortcuts for a service category only appear while an admin has that category switched on.
  const services = useQuery({
    queryKey: ['services'],
    queryFn: () => apiCall<{ category: string; is_active: boolean }[]>({ url: '/services' }),
  });
  const live = new Set((services.data ?? []).filter((x) => x.is_active).map((x) => x.category));

  const QUICK_ACTIONS = [
    { to: '/str-numbers',         icon: Smartphone,    title: 'Get a number',  desc: 'Receive an SMS code in minutes.',  needs: 'virtual_number' },
    { to: '/ltr-numbers',         icon: CalendarClock, title: 'Rent a number', desc: 'Keep a number for weeks.',         needs: 'virtual_number' },
    { to: '/proxy',               icon: Globe,         title: 'Proxies',       desc: 'Residential IPs by country.',      needs: null },
    { to: '/services/utility',    icon: Zap,           title: 'Airtime',       desc: 'Top up a phone in seconds.',       needs: 'utility' },
    { to: '/services/esim',       icon: Wifi,          title: 'eSIM data',     desc: 'Travel data in 200+ countries.',   needs: 'esim' },
    { to: '/services/gift-cards', icon: Gift,          title: 'Gift cards',    desc: 'Amazon, Google Play, Netflix.',    needs: 'giftcard' },
    { to: '/services/smm',        icon: TrendingUp,    title: 'Social growth', desc: 'Followers, likes and views.',      needs: 'smm' },
    { to: '/services',            icon: LayoutGrid,    title: 'All services',  desc: 'Browse everything.',               needs: null },
  ].filter((a) => !a.needs || (services.isSuccess
    ? live.has(a.needs)
    : ['virtual_number', 'utility'].includes(a.needs)));  // until the list loads, show only the usual live ones

  const hour = new Date().getHours();
  const greeting = festiveGreeting() ?? (hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening');
  const subtitle = festiveSubtitle();

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-ink-950">
            {greeting}, {user?.name?.split(' ')[0] ?? 'there'}
          </h1>
          <p className="mt-1 text-sm text-ink-500">{subtitle ? <>{subtitle} Here is your balance and recent activity.</> : 'Here is your balance and recent activity.'}</p>
        </div>
        <button onClick={startTour} className="btn-outline shrink-0 text-sm">
          <MapPin className="h-4 w-4" /> Take a tour
        </button>
      </div>

      {/* Wallet card */}
      <div data-tour="wallet-card" className="relative overflow-hidden rounded-[2rem] bg-iris-600 text-white">
        <div className="absolute -right-10 -top-14 h-48 w-48 rounded-full bg-brand-300" aria-hidden />
        <div className="absolute right-28 -bottom-16 h-32 w-32 rounded-full bg-iris-400" aria-hidden />
        <Snowfall count={18} />
        <div className="relative p-6 sm:p-8">

          <div className="relative flex flex-col gap-6 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <div className="flex items-center gap-2 text-sm font-medium text-iris-100">
                <WalletIcon className="h-4 w-4" /> Available balance
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-3">
                <div className="font-display text-4xl sm:text-5xl font-bold tracking-tight text-white">
                  {wallet.isLoading
                    ? <span className="inline-block h-12 w-52 animate-pulse rounded-xl bg-white/20" />
                    : <MoneyCounter minor={wallet.data?.balance_minor ?? 0} currency={wallet.data?.currency ?? 'USD'} />}
                </div>
                <CurrencyToggle tone="onBrand" />
              </div>
              <div className="mt-3 inline-flex items-center gap-2 rounded-full bg-white/15 px-3 py-1 text-xs font-medium text-white">
                <span className="h-1.5 w-1.5 rounded-full bg-brand-300" />
                {wallet.data?.currency ?? 'USD'} wallet
              </div>
            </div>
            <div className="flex gap-2">
              <Link to="/wallet" className="btn-brand px-5 py-3">
                <ArrowDownToLine className="h-4 w-4" /> Add funds
              </Link>
              <Link to="/transactions" className="inline-flex items-center gap-2 rounded-full bg-white px-5 py-3 text-sm font-semibold text-ink-950 transition hover:bg-ink-50">
                <ListOrdered className="h-4 w-4" /> History
              </Link>
            </div>
          </div>
        </div>
      </div>

      {/* Quick actions */}
      <div data-tour="quick-actions">
        <div className="mb-4 flex items-baseline justify-between">
          <h2 className="font-display text-xl font-bold text-ink-950">What do you need today?</h2>
          <Link to="/services" className="text-sm font-semibold text-iris-600 hover:text-iris-700 transition">Browse all</Link>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
          {QUICK_ACTIONS.map(({ to, icon: Icon, title, desc }, i) => (
            <Link key={title} to={to}
              className="card card-hover group flex flex-col gap-4 p-4 sm:p-5">
              <div className={`h-11 w-11 rounded-2xl ${TILE[i % TILE.length]} flex items-center justify-center transition-transform duration-300 group-hover:-rotate-6 group-hover:scale-110`}>
                <Icon className="h-5 w-5" />
              </div>
              <div>
                <div className="flex items-center gap-1 font-semibold text-[15px] text-ink-950 leading-tight">
                  {title}
                  
                </div>
                <div className="mt-1 hidden text-xs leading-snug text-ink-500 sm:block">{desc}</div>
              </div>
            </Link>
          ))}
        </div>
      </div>

      <WinterUpdates variant="dashboard" />
      <WalkingSanta name={user?.name} />

      {/* Recent activity */}
      <div className="card overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-ink-100">
          <h2 className="font-display text-lg font-bold text-ink-950">Recent activity</h2>
          <Link to="/transactions"
            className="text-sm text-iris-600 hover:text-iris-700 inline-flex items-center gap-1 font-medium transition">
            See all <ArrowUpRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        {recentTx.isLoading ? (
          <div className="px-5 py-8 space-y-3">
            {[...Array(3)].map((_, i) => (
              <div key={i} className="flex items-center gap-3 animate-pulse">
                <div className="h-9 w-9 rounded-lg bg-ink-100 shrink-0" />
                <div className="flex-1 space-y-1.5">
                  <div className="h-3.5 bg-ink-100 rounded w-1/2" />
                  <div className="h-2.5 bg-ink-100 rounded w-1/3" />
                </div>
                <div className="h-4 bg-ink-100 rounded w-16" />
              </div>
            ))}
          </div>
        ) : (recentTx.data?.items.length ?? 0) === 0 ? (
          <div className="px-5 py-12 text-center">
            <div className="h-12 w-12 rounded-full bg-iris-100 flex items-center justify-center mx-auto mb-3">
              <WalletIcon className="h-5 w-5 text-iris-600" />
            </div>
            <p className="text-sm font-medium text-ink-600 dark:text-ink-300">No transactions yet</p>
            <p className="text-xs text-ink-400 dark:text-ink-500 mt-1">Fund your wallet to get started.</p>
            <Link to="/wallet" className="btn-primary mt-5">
              <ArrowDownToLine className="h-3.5 w-3.5" /> Add funds
            </Link>
          </div>
        ) : (
          <ul className="divide-y divide-ink-100">
            {recentTx.data!.items.map((tx) => {
              const isCredit = tx.type === 'wallet_funding' || tx.type === 'refund';
              const txMeta = TX_ICON[tx.type] ?? TX_ICON.service_purchase;
              const TxIcon = txMeta.icon;
              return (
                <li key={tx.id}
                  {...(tx.order_id ? {
                    role: 'button', tabIndex: 0, title: 'View order details',
                    onClick: () => navigate(`/orders/${tx.order_id}`),
                    onKeyDown: (e: React.KeyboardEvent) => { if (e.key === 'Enter') navigate(`/orders/${tx.order_id}`); },
                  } : {})}
                  className={`px-5 py-3.5 flex items-center gap-3 transition hover:bg-ink-50 ${tx.order_id ? 'cursor-pointer' : ''}`}>
                  <div className={`h-10 w-10 rounded-xl ${txMeta.bg} flex items-center justify-center shrink-0`}>
                    <TxIcon className={`h-4 w-4 ${txMeta.color}`} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="font-medium text-sm truncate text-ink-900 dark:text-white">
                      {tx.description ?? tx.type.replace(/_/g, ' ')}
                    </div>
                    <div className="text-xs text-ink-400 dark:text-ink-500 mt-0.5">
                      {tx.reference} · {relativeTime(tx.created_at)}
                    </div>
                  </div>
                  <div className="text-right shrink-0 space-y-1">
                    <div className={`font-mono font-semibold text-sm ${
                      isCredit ? 'text-brand-700' : 'text-ink-950'
                    }`}>
                      {isCredit ? '+' : '−'}{formatMoney(tx.amount_minor, tx.currency)}
                    </div>
                    <div><StatusBadge status={tx.status} /></div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
