import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { apiCall } from '@/lib/api';
import { formatDate, formatUsd } from '@/lib/format';
import {
  Globe, Wifi, Smartphone, Star, Copy, Eye, EyeOff,
  CheckCircle2, XCircle, Clock, ShoppingCart, Filter, ChevronDown,
  ToggleLeft, ToggleRight,
} from 'lucide-react';
import { clsx } from 'clsx';
import { celebrate } from '@/lib/celebrate';

// ─── Types ────────────────────────────────────────────────────────────────────

type AgentLoc = { cc: string; reg: string; city: string; zip: string; isp: string };
type Agent = {
  id: string;
  ip: string;
  host: string;
  conn: 'wifi' | 'cell';
  dev: string;
  stars: number;
  loc: AgentLoc;
  leases: { count: number; worn: boolean };
  score: number;
  actv: number;
  priceShrC: number;
  priceExcC: number;
  blacklists: { listIDs: string[] };
};

type AgentsResponse = {
  agents: Agent[];
  cursor: string | null;
  total: number;
  segments: { cities: string[]; isps: string[]; regions: string[] } | null;
};

type BigMamaLease = {
  id: string;
  lease_id: string;
  agent_id: string;
  status: string;
  proxy_type: string;
  protocol: string;
  host: string;
  port: number;
  username: string;
  password: string;
  proxy_url: string;
  location_country: string;
  location_city: string | null;
  isp: string | null;
  region: string | null;
  conn: string | null;
  agent_ip: string | null;
  exclusive: boolean;
  auto_renew: boolean;
  daily_price_cents: number | null;
  duration_days: number;
  expires_at: string | null;
  provisioned_at: string | null;
  created_at: string;
};

// ─── Helpers ──────────────────────────────────────────────────────────────────

const FLAG: Record<string, string> = {
  US: '🇺🇸', GB: '🇬🇧', DE: '🇩🇪', FR: '🇫🇷', CA: '🇨🇦', AU: '🇦🇺',
  JP: '🇯🇵', NL: '🇳🇱', SG: '🇸🇬', IN: '🇮🇳', BR: '🇧🇷', IT: '🇮🇹',
  ES: '🇪🇸', MX: '🇲🇽', KR: '🇰🇷', RU: '🇷🇺', PL: '🇵🇱', SE: '🇸🇪',
  NO: '🇳🇴', FI: '🇫🇮', DK: '🇩🇰', CH: '🇨🇭', AT: '🇦🇹', BE: '🇧🇪',
  PT: '🇵🇹', NG: '🇳🇬', ZA: '🇿🇦', UA: '🇺🇦', CZ: '🇨🇿', HU: '🇭🇺',
  RO: '🇷🇴', TR: '🇹🇷', ID: '🇮🇩', TH: '🇹🇭', PH: '🇵🇭', VN: '🇻🇳',
  AR: '🇦🇷', CO: '🇨🇴', CL: '🇨🇱', PE: '🇵🇪', EG: '🇪🇬', IL: '🇮🇱',
};

/** Cents → display price, following the ₦/$ switch (includes the currency sign). */
function centsToUsd(cents: number) {
  return formatUsd(cents / 100);
}

function Stars({ count }: { count: number }) {
  return (
    <span className="flex items-center gap-0.5">
      {Array.from({ length: 5 }).map((_, i) => (
        <Star
          key={i}
          className={clsx('h-3 w-3', i < count ? 'text-amber-700 fill-amber-400' : 'text-ink-800 dark:text-ink-700')}
        />
      ))}
    </span>
  );
}

// ─── Main page ────────────────────────────────────────────────────────────────

export default function BigMamaPage() {
  const [tab, setTab] = useState<'marketplace' | 'leases'>('marketplace');

  return (
    <div className="space-y-6 max-w-5xl">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-ink-950 dark:text-white">BigMama Proxies</h1>
        <p className="text-sm text-ink-600 dark:text-ink-400 mt-1">
          Lease real-device residential &amp; mobile proxies from the BigMama Network marketplace.
        </p>
      </div>

      {/* Tabs */}
      <div className="flex gap-1 p-1 bg-ink-100 dark:bg-ink-800 rounded-lg w-fit">
        {(['marketplace', 'leases'] as const).map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={clsx(
              'px-5 py-2 text-sm font-medium rounded-lg transition capitalize',
              tab === t
                ? 'bg-white dark:bg-ink-900 text-ink-900 dark:text-white shadow-sm'
                : 'text-ink-500 dark:text-ink-400 hover:text-ink-700 dark:hover:text-ink-200',
            )}
          >
            {t === 'marketplace' ? 'Marketplace' : 'My Leases'}
          </button>
        ))}
      </div>

      {tab === 'marketplace' ? <MarketplaceTab /> : <LeasesTab />}
    </div>
  );
}

// ─── Marketplace tab ──────────────────────────────────────────────────────────

function MarketplaceTab() {
  const [cc, setCc]         = useState('');
  const [conn, setConn]     = useState('');
  const [city, setCity]     = useState('');
  const [minStars, setMin]  = useState('');
  const [cursor, setCursor] = useState(0);
  const [buying, setBuying] = useState<Agent | null>(null);

  const params = Object.fromEntries(
    Object.entries({ cc, conn, city, exstars: minStars, cursor: String(cursor) }).filter(([, v]) => v !== ''),
  );

  const { data, isLoading, isError } = useQuery<AgentsResponse>({
    queryKey: ['bigmama', 'agents', params],
    queryFn: () => apiCall<AgentsResponse>({ url: '/bigmama/agents', params }),
    staleTime: 30_000,
  });

  const agents = data?.agents ?? [];

  return (
    <div className="space-y-4">
      {/* Filters */}
      <div className="card-pad dark:bg-ink-900">
        <div className="flex items-center gap-2 mb-3">
          <Filter className="h-4 w-4 text-ink-500" />
          <span className="text-sm font-medium dark:text-white">Filters</span>
          {data && (
            <span className="ml-auto text-xs text-ink-500">
              {data.total} agents available
            </span>
          )}
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div>
            <label className="label">Country</label>
            <input
              value={cc}
              onChange={(e) => { setCc(e.target.value.toUpperCase().slice(0, 2)); setCursor(0); }}
              placeholder="US, GB, DE…"
              className="input text-sm"
              maxLength={2}
            />
          </div>
          <div>
            <label className="label">Connection</label>
            <div className="relative">
              <select
                value={conn}
                onChange={(e) => { setConn(e.target.value); setCursor(0); }}
                className="input text-sm appearance-none pr-8"
              >
                <option value="">Any</option>
                <option value="wifi">WiFi (Residential)</option>
                <option value="cell">Cell (Mobile)</option>
              </select>
              <ChevronDown className="absolute right-2 top-1/2 -translate-y-1/2 h-4 w-4 text-ink-500 pointer-events-none" />
            </div>
          </div>
          <div>
            <label className="label">City</label>
            <input
              value={city}
              onChange={(e) => { setCity(e.target.value); setCursor(0); }}
              placeholder="New York, Miami…"
              className="input text-sm"
            />
          </div>
          <div>
            <label className="label">Min Stars</label>
            <div className="relative">
              <select
                value={minStars}
                onChange={(e) => { setMin(e.target.value); setCursor(0); }}
                className="input text-sm appearance-none pr-8"
              >
                <option value="">Any</option>
                {[1, 2, 3, 4, 5].map((s) => (
                  <option key={s} value={String(s)}>{s}+ stars</option>
                ))}
              </select>
              <ChevronDown className="absolute right-2 top-1/2 -translate-y-1/2 h-4 w-4 text-ink-500 pointer-events-none" />
            </div>
          </div>
        </div>
      </div>

      {/* Results */}
      <div className="card-pad dark:bg-ink-900">
        {isLoading ? (
          <div className="py-12 text-center text-sm text-ink-500">Loading agents…</div>
        ) : isError ? (
          <div className="py-12 text-center text-sm text-rose-500">Failed to load agents. Check that BigMama is configured in admin settings.</div>
        ) : agents.length === 0 ? (
          <div className="py-12 text-center text-sm text-ink-500">No agents match your filters. Try broadening the search.</div>
        ) : (
          <>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {agents.map((a) => (
                <AgentCard key={a.id} agent={a} onLease={() => setBuying(a)} />
              ))}
            </div>
            {/* Pagination */}
            <div className="mt-4 flex items-center justify-between text-sm">
              <button
                onClick={() => setCursor(Math.max(0, cursor - 20))}
                disabled={cursor === 0}
                className="btn-outline py-1.5 px-3 text-xs disabled:opacity-40"
              >
                ← Prev
              </button>
              <span className="text-ink-500">Showing {agents.length} of {data?.total ?? 0}</span>
              <button
                onClick={() => data?.cursor ? setCursor(parseInt(data.cursor)) : null}
                disabled={!data?.cursor}
                className="btn-outline py-1.5 px-3 text-xs disabled:opacity-40"
              >
                Next →
              </button>
            </div>
          </>
        )}
      </div>

      {/* Lease modal */}
      {buying && (
        <LeaseModal agent={buying} onClose={() => setBuying(null)} />
      )}
    </div>
  );
}

// ─── Agent card ───────────────────────────────────────────────────────────────

function AgentCard({ agent, onLease }: { agent: Agent; onLease: () => void }) {
  const loc  = agent.loc;
  const flag = FLAG[loc.cc] ?? '';
  const isCell = agent.conn === 'cell';

  return (
    <div className="rounded-lg border border-ink-100 dark:border-ink-700 p-4 flex flex-col gap-3 hover:border-brand-300 dark:hover:border-brand-700 transition">
      {/* Header */}
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-lg leading-none">{flag}</span>
            <span className="font-medium text-sm dark:text-white truncate">{loc.city || loc.reg || loc.cc}</span>
            {isCell
              ? <Smartphone className="h-3.5 w-3.5 text-purple-500 shrink-0" />
              : <Wifi className="h-3.5 w-3.5 text-blue-500 shrink-0" />}
          </div>
          <p className="text-xs text-ink-500 mt-0.5 truncate">{loc.isp}</p>
        </div>
        <Stars count={agent.stars} />
      </div>

      {/* IP / activity */}
      <div className="text-xs text-ink-500 dark:text-ink-400 space-y-0.5">
        <div className="font-mono">{agent.ip}</div>
        <div className="flex items-center gap-3">
          <span>Activity: {Math.round(agent.actv * 100)}%</span>
          <span>Score: {agent.score.toFixed(2)}</span>
        </div>
        {agent.leases.count > 0 && (
          <span className="text-amber-500">Shared ({agent.leases.count} leases)</span>
        )}
        {agent.blacklists?.listIDs?.length > 0 && (
          <span className="text-rose-600">Blacklisted</span>
        )}
      </div>

      {/* Price + action */}
      <div className="flex items-center justify-between mt-auto pt-1 border-t border-ink-100 dark:border-ink-700">
        <div>
          <div className="text-xs text-ink-500">Shared / Exclusive</div>
          <div className="text-sm font-semibold dark:text-white">
            {centsToUsd(agent.priceShrC)}<span className="text-ink-500 font-normal">/day</span>
            {' '}&middot;{' '}
            {centsToUsd(agent.priceExcC)}/day
          </div>
        </div>
        <button
          onClick={onLease}
          className="flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-lg bg-brand-600 text-black hover:bg-brand-700 transition"
        >
          <ShoppingCart className="h-3.5 w-3.5" />
          Lease
        </button>
      </div>
    </div>
  );
}

// ─── Lease modal ──────────────────────────────────────────────────────────────

function LeaseModal({ agent, onClose }: { agent: Agent; onClose: () => void }) {
  const qc            = useQueryClient();
  const [days, setDays]       = useState(1);
  const [exclusive, setExcl]  = useState(false);

  const pricePerDay = exclusive ? agent.priceExcC : agent.priceShrC;
  // Platform charges with 25% markup
  const userChargePerDay = Math.ceil(pricePerDay * 1.25);
  const totalCents       = userChargePerDay * days;

  const mut = useMutation({
    mutationFn: () => apiCall<BigMamaLease>({
      method: 'POST',
      url:    '/bigmama/leases',
      data:   { agent_id: agent.id, price_cents: pricePerDay, exclusive, duration_days: days },
    }),
    onSuccess: () => {
      celebrate('order');
      toast.success('Proxy leased! Check "My Leases" tab.');
      qc.invalidateQueries({ queryKey: ['bigmama', 'leases'] });
      onClose();
    },
    onError: (e) => toast.error((e as Error).message ?? 'Lease failed.'),
  });

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50">
      <div className="bg-white dark:bg-ink-900 rounded-lg shadow-xl p-6 max-w-sm w-full">
        <h3 className="font-semibold text-lg dark:text-white flex items-center gap-2">
          <Globe className="h-5 w-5 text-brand-600" />
          Lease proxy
        </h3>

        <div className="mt-4 rounded-lg bg-ink-50 dark:bg-ink-800 p-3 text-sm space-y-1">
          <div className="flex justify-between">
            <span className="text-ink-500">Location</span>
            <span className="dark:text-white font-medium">{FLAG[agent.loc.cc] ?? ''} {agent.loc.city || agent.loc.cc}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-ink-500">ISP</span>
            <span className="dark:text-white truncate max-w-[180px] text-right">{agent.loc.isp}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-ink-500">Type</span>
            <span className="dark:text-white">{agent.conn === 'cell' ? 'Mobile' : 'Residential'} SOCKS5</span>
          </div>
          <div className="flex justify-between">
            <span className="text-ink-500">IP</span>
            <span className="font-mono dark:text-white">{agent.ip}</span>
          </div>
        </div>

        <div className="mt-4 space-y-3">
          {/* Duration */}
          <div>
            <label className="label">Duration</label>
            <div className="flex gap-2 flex-wrap">
              {[1, 3, 7, 14, 30].map((d) => (
                <button
                  key={d}
                  onClick={() => setDays(d)}
                  className={clsx(
                    'px-3 py-1.5 rounded-lg text-sm font-medium border transition',
                    days === d
                      ? 'bg-brand-600 border-brand-600 text-ink-950'
                      : 'border-ink-200 dark:border-ink-700 text-ink-600 dark:text-ink-400 hover:border-brand-400',
                  )}
                >
                  {d}d
                </button>
              ))}
            </div>
          </div>

          {/* Exclusive toggle */}
          <label className="flex items-center justify-between cursor-pointer">
            <div>
              <p className="text-sm font-medium dark:text-white">Exclusive access</p>
              <p className="text-xs text-ink-500">Only you use this IP (costs more)</p>
            </div>
            <button
              type="button"
              onClick={() => setExcl((v) => !v)}
              className={clsx(
                'relative inline-flex h-6 w-11 rounded-full transition-colors',
                exclusive ? 'bg-brand-600' : 'bg-ink-300 dark:bg-ink-600',
              )}
            >
              <span className={clsx(
                'inline-block h-4 w-4 m-1 rounded-full bg-white shadow transition-transform',
                exclusive ? 'translate-x-5' : 'translate-x-0',
              )} />
            </button>
          </label>

          {/* Price summary */}
          <div className="rounded-lg bg-brand-50 dark:bg-brand-950/30 border border-brand-200 dark:border-brand-900 p-3 text-sm">
            <div className="flex justify-between text-ink-500">
              <span>{centsToUsd(userChargePerDay)}/day × {days} day{days > 1 ? 's' : ''}</span>
              <span className="font-semibold text-brand-700 dark:text-brand-300">{centsToUsd(totalCents)}</span>
            </div>
            <p className="text-xs text-ink-500 mt-1">Charged from your wallet balance.</p>
          </div>
        </div>

        <div className="mt-5 flex gap-2 justify-end">
          <button onClick={onClose} className="btn-outline" disabled={mut.isPending}>
            Cancel
          </button>
          <button
            onClick={() => mut.mutate()}
            disabled={mut.isPending}
            className="btn-primary flex items-center gap-2"
          >
            <ShoppingCart className="h-4 w-4" />
            {mut.isPending ? 'Leasing…' : `Lease for ${centsToUsd(totalCents)}`}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── My Leases tab ────────────────────────────────────────────────────────────

function LeasesTab() {
  const { data, isLoading } = useQuery<BigMamaLease[]>({
    queryKey: ['bigmama', 'leases'],
    queryFn: () => apiCall<BigMamaLease[]>({ url: '/bigmama/leases' }),
  });

  if (isLoading) return <div className="card-pad dark:bg-ink-900 py-12 text-center text-sm text-ink-500">Loading leases…</div>;

  const leases = data ?? [];

  if (leases.length === 0) {
    return (
      <div className="card-pad dark:bg-ink-900 py-12 text-center text-sm text-ink-500">
        No BigMama leases yet.{' '}
        <button className="text-brand-600 hover:underline" onClick={() => {}}>Browse the marketplace →</button>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {leases.map((l) => <LeaseRow key={l.id} lease={l} />)}
    </div>
  );
}

// ─── Lease row ────────────────────────────────────────────────────────────────

function LeaseRow({ lease }: { lease: BigMamaLease }) {
  const qc                      = useQueryClient();
  const [showPw, setShowPw]     = useState(false);
  const [copied, setCopied]     = useState(false);
  const flag                    = FLAG[lease.location_country] ?? '';
  const isActive                = lease.status === 'active';

  const refundMut = useMutation({
    mutationFn: () => apiCall({ method: 'DELETE', url: `/bigmama/leases/${lease.id}` }),
    onSuccess: () => {
      toast.success('Lease cancelled and wallet refunded.');
      qc.invalidateQueries({ queryKey: ['bigmama', 'leases'] });
    },
    onError: (e) => toast.error((e as Error).message ?? 'Refund failed.'),
  });

  const renewMut = useMutation({
    mutationFn: (enabled: boolean) => apiCall({
      method: 'POST',
      url:    `/bigmama/leases/${lease.id}/auto-renew`,
      data:   { enabled },
    }),
    onSuccess: (_, enabled) => {
      toast.success(enabled ? 'Auto-renew enabled.' : 'Auto-renew disabled.');
      qc.invalidateQueries({ queryKey: ['bigmama', 'leases'] });
    },
    onError: (e) => toast.error((e as Error).message ?? 'Failed to toggle auto-renew.'),
  });

  function copyProxy() {
    navigator.clipboard.writeText(lease.proxy_url);
    setCopied(true);
    toast.success('Proxy URL copied!');
    setTimeout(() => setCopied(false), 2000);
  }

  const statusColor = {
    active:    'text-emerald-600 bg-emerald-50 dark:bg-emerald-950/30 dark:text-emerald-400',
    cancelled: 'text-ink-500 bg-ink-100 dark:bg-ink-700 dark:text-ink-400',
    expired:   'text-amber-600 bg-amber-50 dark:bg-amber-950/30 dark:text-amber-400',
  }[lease.status] ?? 'text-ink-500 bg-ink-100';

  return (
    <div className="card-pad dark:bg-ink-900 space-y-3">
      {/* Header row */}
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-lg">{flag}</span>
            <span className="font-medium dark:text-white">
              {lease.location_city || lease.location_country}
            </span>
            {lease.conn === 'cell'
              ? <Smartphone className="h-3.5 w-3.5 text-purple-500" />
              : <Wifi className="h-3.5 w-3.5 text-blue-500" />}
            <span className={clsx('text-xs px-2 py-0.5 rounded-full font-medium capitalize', statusColor)}>
              {lease.status}
            </span>
            {lease.exclusive && (
              <span className="text-xs px-2 py-0.5 rounded-full bg-amber-50 dark:bg-amber-950/30 text-amber-600 dark:text-amber-400 font-medium">
                Exclusive
              </span>
            )}
          </div>
          {lease.isp && <p className="text-xs text-ink-500 mt-0.5">{lease.isp}</p>}
          {lease.agent_ip && <p className="text-xs font-mono text-ink-500">{lease.agent_ip}</p>}
        </div>
        {lease.expires_at && (
          <div className="text-right text-xs text-ink-500 shrink-0">
            <Clock className="h-3 w-3 inline mr-1" />
            Expires {formatDate(lease.expires_at)}
          </div>
        )}
      </div>

      {/* SOCKS5 credentials */}
      {isActive && (
        <div className="rounded-lg bg-ink-50 dark:bg-ink-800 p-3 text-xs font-mono space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-ink-500">Host:Port</span>
            <span className="dark:text-white">{lease.host}:{lease.port}</span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-ink-500">Username</span>
            <span className="dark:text-white truncate max-w-[200px]">{lease.username}</span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-ink-500">Password</span>
            <div className="flex items-center gap-1">
              <span className="dark:text-white">
                {showPw ? lease.password : '••••••••••'}
              </span>
              <button onClick={() => setShowPw((v) => !v)} className="text-ink-500 hover:text-ink-700 p-0.5">
                {showPw ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
              </button>
            </div>
          </div>
          <div className="pt-1 border-t border-ink-200 dark:border-ink-700">
            <button
              onClick={copyProxy}
              className={clsx(
                'flex items-center gap-1.5 text-xs font-sans font-medium transition',
                copied ? 'text-brand-600' : 'text-ink-500 hover:text-ink-700 dark:hover:text-ink-200',
              )}
            >
              {copied ? <CheckCircle2 className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? 'Copied!' : 'Copy proxy URL'}
            </button>
          </div>
        </div>
      )}

      {/* Actions */}
      {isActive && (
        <div className="flex items-center gap-2 flex-wrap">
          {/* Auto-renew */}
          <button
            onClick={() => renewMut.mutate(!lease.auto_renew)}
            disabled={renewMut.isPending}
            className="flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-lg border border-ink-200 dark:border-ink-700 text-ink-600 dark:text-ink-400 hover:border-brand-400 hover:text-brand-600 disabled:opacity-40 transition"
          >
            {lease.auto_renew
              ? <ToggleRight className="h-4 w-4 text-brand-600" />
              : <ToggleLeft  className="h-4 w-4" />}
            Auto-renew {lease.auto_renew ? 'on' : 'off'}
          </button>

          {/* Refund */}
          <button
            onClick={() => {
              if (confirm('Cancel this lease and refund your wallet?')) refundMut.mutate();
            }}
            disabled={refundMut.isPending}
            className="flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-lg border border-rose-200 dark:border-rose-900 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 disabled:opacity-40 transition"
          >
            <XCircle className={clsx('h-3.5 w-3.5', refundMut.isPending && 'animate-spin')} />
            {refundMut.isPending ? 'Cancelling…' : 'Cancel & refund'}
          </button>
        </div>
      )}
    </div>
  );
}
