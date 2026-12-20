import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { apiCall } from '@/lib/api';
import { formatMoney } from '@/lib/format';
import { formatDate } from '@/lib/format';
import type {
  ProxySubscription, ProxyTrialStatus, Wallet,
} from '@/types/api';
import {
  Copy, Eye, EyeOff, RotateCcw, Wifi, WifiOff,
  CheckCircle2, AlertCircle, X,
  Zap, Smartphone, ChevronRight,
} from 'lucide-react';
import { clsx } from 'clsx';
import { celebrate } from '@/lib/celebrate';

// States with very few residential IPs in Decodo's pool — targeting may fall back to any US IP
const LOW_COVERAGE_STATES = new Set(['HI', 'AK', 'WY', 'ND', 'SD', 'VT', 'MT', 'RI', 'DE', 'DC']);

// ─── Static residential geo data (Decodo residential gateway) ─────────────────

const US_STATES: { code: string; name: string }[] = [
  { code: 'AL', name: 'Alabama' },       { code: 'AK', name: 'Alaska' },
  { code: 'AZ', name: 'Arizona' },       { code: 'AR', name: 'Arkansas' },
  { code: 'CA', name: 'California' },    { code: 'CO', name: 'Colorado' },
  { code: 'CT', name: 'Connecticut' },   { code: 'DE', name: 'Delaware' },
  { code: 'FL', name: 'Florida' },       { code: 'GA', name: 'Georgia' },
  { code: 'HI', name: 'Hawaii' },        { code: 'ID', name: 'Idaho' },
  { code: 'IL', name: 'Illinois' },      { code: 'IN', name: 'Indiana' },
  { code: 'IA', name: 'Iowa' },          { code: 'KS', name: 'Kansas' },
  { code: 'KY', name: 'Kentucky' },      { code: 'LA', name: 'Louisiana' },
  { code: 'ME', name: 'Maine' },         { code: 'MD', name: 'Maryland' },
  { code: 'MA', name: 'Massachusetts' }, { code: 'MI', name: 'Michigan' },
  { code: 'MN', name: 'Minnesota' },     { code: 'MS', name: 'Mississippi' },
  { code: 'MO', name: 'Missouri' },      { code: 'MT', name: 'Montana' },
  { code: 'NE', name: 'Nebraska' },      { code: 'NV', name: 'Nevada' },
  { code: 'NH', name: 'New Hampshire' }, { code: 'NJ', name: 'New Jersey' },
  { code: 'NM', name: 'New Mexico' },    { code: 'NY', name: 'New York' },
  { code: 'NC', name: 'North Carolina' },{ code: 'ND', name: 'North Dakota' },
  { code: 'OH', name: 'Ohio' },          { code: 'OK', name: 'Oklahoma' },
  { code: 'OR', name: 'Oregon' },        { code: 'PA', name: 'Pennsylvania' },
  { code: 'RI', name: 'Rhode Island' },  { code: 'SC', name: 'South Carolina' },
  { code: 'SD', name: 'South Dakota' },  { code: 'TN', name: 'Tennessee' },
  { code: 'TX', name: 'Texas' },         { code: 'UT', name: 'Utah' },
  { code: 'VT', name: 'Vermont' },       { code: 'VA', name: 'Virginia' },
  { code: 'WA', name: 'Washington' },    { code: 'WV', name: 'West Virginia' },
  { code: 'WI', name: 'Wisconsin' },     { code: 'WY', name: 'Wyoming' },
  { code: 'DC', name: 'D.C.' },
];

const WORLD_COUNTRIES: { code: string; name: string }[] = [
  { code: 'GB', name: '🇬🇧 United Kingdom' },
  { code: 'CA', name: '🇨🇦 Canada' },
  { code: 'AU', name: '🇦🇺 Australia' },
  { code: 'DE', name: '🇩🇪 Germany' },
  { code: 'FR', name: '🇫🇷 France' },
  { code: 'NL', name: '🇳🇱 Netherlands' },
  { code: 'JP', name: '🇯🇵 Japan' },
  { code: 'SG', name: '🇸🇬 Singapore' },
  { code: 'IN', name: '🇮🇳 India' },
  { code: 'BR', name: '🇧🇷 Brazil' },
  { code: 'NG', name: '🇳🇬 Nigeria' },
  { code: 'ZA', name: '🇿🇦 South Africa' },
  { code: 'KE', name: '🇰🇪 Kenya' },
  { code: 'GH', name: '🇬🇭 Ghana' },
  { code: 'IT', name: '🇮🇹 Italy' },
  { code: 'ES', name: '🇪🇸 Spain' },
  { code: 'PL', name: '🇵🇱 Poland' },
  { code: 'SE', name: '🇸🇪 Sweden' },
  { code: 'NO', name: '🇳🇴 Norway' },
  { code: 'CH', name: '🇨🇭 Switzerland' },
  { code: 'MX', name: '🇲🇽 Mexico' },
  { code: 'AR', name: '🇦🇷 Argentina' },
  { code: 'KR', name: '🇰🇷 South Korea' },
  { code: 'ID', name: '🇮🇩 Indonesia' },
  { code: 'TR', name: '🇹🇷 Turkey' },
  { code: 'UA', name: '🇺🇦 Ukraine' },
  { code: 'RU', name: '🇷🇺 Russia' },
];

// ─── Helpers ──────────────────────────────────────────────────────────────────

const DURATIONS: { days: number; label: string }[] = [
  { days: 1,  label: '1 Day'    },
  { days: 7,  label: '1 Week'   },
  { days: 14, label: '2 Weeks'  },
  { days: 21, label: '3 Weeks'  },
  { days: 30, label: '1 Month'  },
];

const BASE_30D: Record<string, number> = {
  'wifi-http':   1650, 'wifi-socks5':  1950,
  'cell-http':   2250, 'cell-socks5':  2550,
};

function calcPrice(connection: string, protocol: string, days: number, speedUpgrade: boolean): number {
  const daily = Math.ceil((BASE_30D[`${connection}-${protocol}`] ?? 1650) / 30);
  const base  = Math.round(daily * days);
  return speedUpgrade ? Math.round(base * 1.5) : base;
}

function fmt(minor: number): string {
  return '$' + (minor / 100).toFixed(2);
}

function ConfigGroup({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="text-xs font-medium text-ink-500 uppercase tracking-wide mb-2">{label}</p>
      <div className="flex gap-2">{children}</div>
    </div>
  );
}

function ConfigBtn({ active, onClick, label }: { active: boolean; onClick: () => void; label: string }) {
  return (
    <button onClick={onClick}
      className={clsx('flex-1 py-2 rounded-lg border text-xs font-medium transition',
        active
          ? 'bg-ink-900 dark:bg-white border-ink-900 dark:border-white text-white dark:text-ink-900'
          : 'border-ink-200 dark:border-ink-700 text-ink-600 dark:text-ink-300 hover:border-ink-400',
      )}>
      {label}
    </button>
  );
}

function copyText(text: string, label = 'Copied') {
  navigator.clipboard.writeText(text).then(() => toast.success(label));
}

// ─── IP Whitelist Modal ───────────────────────────────────────────────────────

function IpWhitelistModal({ currentIps, onClose }: { currentIps: string[]; onClose: () => void }) {
  const qc = useQueryClient();
  const [ips, setIps] = useState<string[]>([...currentIps, '', '', '', ''].slice(0, 5));

  const save = useMutation({
    mutationFn: () => apiCall<{ ips: string[] }>({
      method: 'PUT', url: '/proxy/whitelist', data: { ips: ips.filter(Boolean) },
    }),
    onSuccess: () => { toast.success('IP whitelist updated.'); qc.invalidateQueries({ queryKey: ['proxy', 'whitelist'] }); onClose(); },
    onError: (e) => toast.error((e as Error).message),
  });

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-ink-950/60 backdrop-blur-sm">
      <div className="bg-white dark:bg-ink-900 rounded-lg shadow-2xl w-full max-w-sm">
        <div className="flex items-center justify-between p-5 border-b border-ink-100 dark:border-ink-800">
          <div>
            <h2 className="font-semibold dark:text-white">Your IPs</h2>
            <p className="text-xs text-ink-500 mt-0.5">Up to 5 IPs for authentication</p>
          </div>
          <button onClick={onClose} className="btn-ghost p-1.5 text-ink-500"><X className="h-4 w-4" /></button>
        </div>
        <div className="p-5 space-y-2.5">
          {ips.map((ip, i) => (
            <div key={i} className="flex items-center gap-2">
              <span className="text-xs text-ink-500 w-4 text-right shrink-0">{i + 1}</span>
              <input
                className="input flex-1 font-mono text-sm"
                placeholder="e.g. 98.97.77.172"
                value={ip}
                onChange={(e) => { const n = [...ips]; n[i] = e.target.value.trim(); setIps(n); }}
              />
            </div>
          ))}
          <p className="text-xs text-ink-500 pt-1">Access is limited to these IPs. You can update them at any time.</p>
        </div>
        <div className="flex gap-3 p-5 pt-0">
          <button onClick={onClose} className="btn-outline flex-1">Cancel</button>
          <button onClick={() => save.mutate()} disabled={save.isPending} className="btn-primary flex-1">
            {save.isPending ? 'Saving…' : 'Update'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Credentials Modal ────────────────────────────────────────────────────────

type TestResult = { success: boolean; ip?: string; country?: string; city?: string | null; speed_ms?: number; error?: string };

// Proxy gateway config — set VITE_HTTP_PROXY_HOST in .env to enable HTTP/HTTPS tab
const HTTP_PROXY_HOST = import.meta.env.VITE_HTTP_PROXY_HOST as string | undefined;
const HTTP_PROXY_PORT = (import.meta.env.VITE_HTTP_PROXY_PORT as string) || '8088';

function CredentialsModal({ sub, onClose }: {
  sub: ProxySubscription; onClose: () => void; onSetupIpAuth?: () => void;
}) {
  const [showPw, setShowPw]   = useState(false);
  const [proto, setProto]     = useState<'socks5' | 'http'>('socks5');
  const [testResult, setTestResult] = useState<TestResult | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['proxy', sub.id, 'credentials'],
    queryFn: () => apiCall<ProxySubscription>({ url: `/proxy/my/${sub.id}`, params: { with_credentials: true } }),
  });

  const testProxy = useMutation({
    mutationFn: () => apiCall<TestResult>({ method: 'POST', url: `/proxy/my/${sub.id}/test` }),
    onSuccess: (r) => setTestResult(r),
    onError: () => setTestResult({ success: false, error: 'Test failed' }),
  });

  const creds    = data ?? sub;
  const pw       = data?.password ?? '';
  const username = creds.username ?? '';

  // SOCKS5 info (direct BigMama)
  const socks5Host = creds.host;
  const socks5Port = String(creds.port);
  const socks5Url  = pw ? `socks5://${username}:${pw}@${socks5Host}:${socks5Port}` : (data?.proxy_url ?? `socks5://${username}:***@${socks5Host}:${socks5Port}`);

  // HTTP/HTTPS gateway info (same credentials, different host/port)
  const httpHost = HTTP_PROXY_HOST ?? '';
  const httpPort = HTTP_PROXY_PORT;
  const httpUrl  = pw ? `http://${username}:${pw}@${httpHost}:${httpPort}` : `http://${username}:***@${httpHost}:${httpPort}`;

  const showHttpTab = !!HTTP_PROXY_HOST;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-ink-950/60 backdrop-blur-sm" onClick={onClose}>
      <div className="bg-white dark:bg-ink-900 rounded-lg shadow-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between p-5 border-b border-ink-100 dark:border-ink-800">
          <div>
            <h2 className="font-semibold dark:text-white">{sub.location_country} Proxy Credentials</h2>
            <p className="text-xs text-ink-500 mt-0.5">Residential · {sub.location_city ?? ''}</p>
          </div>
          <button onClick={onClose} className="btn-ghost p-1.5 text-ink-500"><X className="h-4 w-4" /></button>
        </div>

        {/* Protocol tabs */}
        <div className="flex border-b border-ink-100 dark:border-ink-800">
          <button onClick={() => setProto('socks5')}
            className={clsx('flex-1 py-2.5 text-xs font-semibold transition',
              proto === 'socks5'
                ? 'border-b-2 border-brand-500 text-brand-600 dark:text-brand-400'
                : 'text-ink-500 hover:text-ink-700 dark:hover:text-ink-200')}>
            SOCKS5
          </button>
          {showHttpTab && (
            <button onClick={() => setProto('http')}
              className={clsx('flex-1 py-2.5 text-xs font-semibold transition',
                proto === 'http'
                  ? 'border-b-2 border-brand-500 text-brand-600 dark:text-brand-400'
                  : 'text-ink-500 hover:text-ink-700 dark:hover:text-ink-200')}>
              HTTP / HTTPS
            </button>
          )}
        </div>

        <div className="p-5 space-y-4">
          {isLoading && <p className="text-sm text-ink-500">Loading…</p>}

          {/* ── SOCKS5 tab ── */}
          {proto === 'socks5' && (
            <>
              <div className="rounded-lg bg-ink-50 dark:bg-ink-800 p-3 text-xs text-ink-500 space-y-0.5">
                <p className="font-semibold text-ink-700 dark:text-ink-200 mb-1">Works with: mobile apps, curl, FoxyProxy, Proxy SwitchyOmega</p>
                <p>Set protocol to <strong>SOCKS5</strong>, enter host, port, username and password below.</p>
              </div>
              <CredRow label="Host" value={socks5Host} />
              <CredRow label="Port" value={socks5Port} noCopy />
              {creds.ip && <CredRow label="Exit IP (residential)" value={creds.ip} />}
              <CredRow label="Username" value={username} />
              {pw && (
                <div className="space-y-1">
                  <p className="text-xs font-medium text-ink-500 uppercase tracking-wide">Password</p>
                  <div className="flex items-center gap-2">
                    <div className="flex-1 font-mono text-sm bg-ink-50 dark:bg-ink-800 rounded-lg px-3 py-2 break-all">
                      {showPw ? pw : '••••••••••••'}
                    </div>
                    <button onClick={() => setShowPw(!showPw)} className="btn-ghost p-2">
                      {showPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                    <button onClick={() => copyText(pw, 'Password copied')} className="btn-ghost p-2">
                      <Copy className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              )}
              <div className="space-y-1">
                <p className="text-xs font-medium text-ink-500 uppercase tracking-wide">Full Proxy URL</p>
                <div className="flex items-center gap-2">
                  <div className="flex-1 font-mono text-xs bg-ink-50 dark:bg-ink-800 rounded-lg px-3 py-2 break-all">{socks5Url}</div>
                  {pw && <button onClick={() => copyText(socks5Url, 'URL copied')} className="btn-ghost p-2"><Copy className="h-4 w-4" /></button>}
                </div>
              </div>
            </>
          )}

          {/* ── HTTP / HTTPS tab ── */}
          {proto === 'http' && showHttpTab && (
            <>
              <div className="rounded-lg bg-ink-50 dark:bg-ink-800 p-3 text-xs text-ink-500 space-y-0.5">
                <p className="font-semibold text-ink-700 dark:text-ink-200 mb-1">Works with: Chrome extensions, Firefox, Windows system proxy, any HTTP-aware app</p>
                <p>Set protocol to <strong>HTTP</strong> (handles both HTTP and HTTPS traffic). Use the same username &amp; password as SOCKS5.</p>
              </div>
              <CredRow label="Host" value={httpHost} />
              <CredRow label="Port" value={httpPort} noCopy />
              {creds.ip && <CredRow label="Exit IP (residential)" value={creds.ip} />}
              <CredRow label="Username" value={username} />
              {pw && (
                <div className="space-y-1">
                  <p className="text-xs font-medium text-ink-500 uppercase tracking-wide">Password</p>
                  <div className="flex items-center gap-2">
                    <div className="flex-1 font-mono text-sm bg-ink-50 dark:bg-ink-800 rounded-lg px-3 py-2 break-all">
                      {showPw ? pw : '••••••••••••'}
                    </div>
                    <button onClick={() => setShowPw(!showPw)} className="btn-ghost p-2">
                      {showPw ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                    <button onClick={() => copyText(pw, 'Password copied')} className="btn-ghost p-2">
                      <Copy className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              )}
              <div className="space-y-1">
                <p className="text-xs font-medium text-ink-500 uppercase tracking-wide">Full Proxy URL</p>
                <div className="flex items-center gap-2">
                  <div className="flex-1 font-mono text-xs bg-ink-50 dark:bg-ink-800 rounded-lg px-3 py-2 break-all">{httpUrl}</div>
                  {pw && <button onClick={() => copyText(httpUrl, 'URL copied')} className="btn-ghost p-2"><Copy className="h-4 w-4" /></button>}
                </div>
              </div>
              <div className="rounded-lg bg-brand-50 dark:bg-brand-900/20 border border-brand-200 dark:border-brand-800 p-3 text-xs text-brand-700 dark:text-brand-300 space-y-1">
                <p className="font-semibold">Chrome Extension Setup (Proxy SwitchyOmega / FoxyProxy):</p>
                <p>1. Add new profile → select <strong>HTTP</strong> (not SOCKS5)</p>
                <p>2. Server: <strong>{httpHost}</strong> · Port: <strong>{httpPort}</strong></p>
                <p>3. Enable auth → Username + Password from above</p>
                <p>4. Save and activate, routes both HTTP and HTTPS through the proxy</p>
              </div>
              <div className="rounded-lg bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-700 p-3 text-xs text-amber-700 dark:text-amber-300">
                <p className="font-semibold mb-1">Tip: Proxy SwitchyOmega also supports SOCKS5 natively</p>
                <p>If you use Proxy SwitchyOmega, you can skip this gateway, switch to the <strong>SOCKS5 tab</strong> and connect directly to BigMama for better performance.</p>
              </div>
            </>
          )}

          {/* Check exit IP — available on both tabs */}
          <button
            onClick={() => testProxy.mutate()} disabled={testProxy.isPending}
            className="btn-outline text-xs w-full flex items-center justify-center gap-2">
            <Wifi className="h-3.5 w-3.5" />
            {testProxy.isPending ? 'Checking…' : 'Check Exit IP'}
          </button>
          {testResult && (
            <div className={clsx('rounded-lg px-4 py-3 text-sm border',
              testResult.success
                ? 'bg-green-50 dark:bg-green-900/20 border-green-200 dark:border-green-800'
                : 'bg-rose-50 dark:bg-rose-900/20 border-rose-200 dark:border-rose-800',
            )}>
              {testResult.success ? (
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 text-green-500 shrink-0" />
                    <span className="font-mono font-semibold text-green-700 dark:text-green-300 text-base">{testResult.ip}</span>
                    <button onClick={() => copyText(testResult.ip!, 'IP copied')} className="btn-ghost p-1">
                      <Copy className="h-3 w-3 text-green-600" />
                    </button>
                  </div>
                  <p className="text-xs text-green-600 dark:text-green-400 pl-6">
                    {testResult.country}{testResult.city ? `, ${testResult.city}` : ''} · {testResult.speed_ms}ms
                  </p>
                </div>
              ) : (
                <div className="flex items-center gap-2 text-rose-600 dark:text-rose-400">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span className="text-xs">{testResult.error ?? 'Could not reach proxy'}</span>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function CredRow({ label, value, noCopy = false }: { label: string; value: string; noCopy?: boolean }) {
  return (
    <div className="space-y-1">
      <p className="text-xs font-medium text-ink-500 uppercase tracking-wide">{label}</p>
      <div className="flex items-center gap-2">
        <div className="flex-1 font-mono text-sm bg-ink-50 dark:bg-ink-800 rounded-lg px-3 py-2 break-all">{value}</div>
        {!noCopy && <button onClick={() => copyText(value, `${label} copied`)} className="btn-ghost p-2"><Copy className="h-4 w-4" /></button>}
      </div>
    </div>
  );
}

// ─── Quick Order Modal (fallback) ─────────────────────────────────────────────

function OneByOneModal({ walletMinor, ips, onClose }: {
  walletMinor: number; ips: string[]; onClose: () => void;
}) {
  const qc = useQueryClient();
  const [connection, setConnection]   = useState<'wifi' | 'cell'>('wifi');
  const [protocol, setProtocol]       = useState<'http' | 'socks5'>('http');
  const [durationIdx, setDurationIdx] = useState(0);
  const [speedUpgrade, setSpeed]      = useState(false);
  const [accessIp, setAccessIp]       = useState(ips[0] ?? '');
  const [country, setCountry]         = useState('US');
  const [state, setState]             = useState('');

  const { data: stateAvailData } = useQuery({
    queryKey: ['proxy', 'us-state-availability'],
    queryFn: () => apiCall<{ states: string[]; from_api: boolean }>({ url: '/proxy/us-state-availability' }),
    staleTime: 10 * 60 * 1000,
  });

  const unavailableState = country === 'US' && state
    ? (stateAvailData?.from_api
        ? !stateAvailData.states.includes(state.toLowerCase())
        : LOW_COVERAGE_STATES.has(state))
    : false;

  const days       = DURATIONS[durationIdx]?.days ?? 1;
  const priceMinor = calcPrice(connection, protocol, days, speedUpgrade);
  const insufficient = walletMinor < priceMinor;

  const buy = useMutation({
    mutationFn: () => apiCall<ProxySubscription[]>({
      method: 'POST', url: '/proxy/social-buy',
      data: {
        connection_type:  connection,
        protocol,
        duration_days:    days,
        quantity:         1,
        country_code:     country || undefined,
        state_code:       state   || undefined,
        speed_upgrade:    speedUpgrade,
        session_type:     'sticky',
        rotation_minutes: 30,
        access_ip:        accessIp || undefined,
      },
    }),
    onSuccess: () => {
      celebrate('order');
      toast.success('Proxy activated!');
      qc.invalidateQueries({ queryKey: ['proxy', 'my'] });
      qc.invalidateQueries({ queryKey: ['wallet'] });
      onClose();
    },
    onError: (e) => toast.error((e as Error).message),
  });

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-ink-950/60 backdrop-blur-sm overflow-y-auto">
      <div className="bg-white dark:bg-ink-900 rounded-lg shadow-2xl w-full max-w-lg my-auto">
        <div className="p-5 border-b border-ink-100 dark:border-ink-800 flex items-center justify-between">
          <div>
            <h2 className="font-semibold dark:text-white">Quick Order, Select Location</h2>
            <p className="text-xs text-ink-500 mt-0.5">1 sticky residential proxy · fixed IP per session</p>
          </div>
          <button onClick={onClose} className="btn-ghost p-1.5 text-ink-500"><X className="h-4 w-4" /></button>
        </div>

        <div className="p-5 space-y-5">
          <div>
            <p className="text-xs font-medium text-ink-500 uppercase tracking-wide mb-1.5">Country</p>
            <select className="input text-sm w-full" value={country} onChange={(e) => { setCountry(e.target.value); setState(''); }}>
              <option value="US">🇺🇸 United States</option>
              {WORLD_COUNTRIES.map((c) => (
                <option key={c.code} value={c.code}>{c.name}</option>
              ))}
            </select>
          </div>

          {country === 'US' && (
            <div>
              <p className="text-xs font-medium text-ink-500 uppercase tracking-wide mb-1.5">State</p>
              <select
                className={clsx('input text-sm w-full', unavailableState && 'border-rose-400 dark:border-rose-500')}
                value={state}
                onChange={(e) => setState(e.target.value)}
              >
                <option value="">Any state</option>
                {US_STATES.map((s) => <option key={s.code} value={s.code}>{s.name}</option>)}
              </select>
              {state && unavailableState && (
                <p className="mt-1.5 text-xs text-rose-600 dark:text-rose-400 flex items-start gap-1">
                  <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                  No residential IPs available in {US_STATES.find(s2 => s2.code === state)?.name} right now.
                </p>
              )}
            </div>
          )}

          <ConfigGroup label="Connection">
            {(['wifi', 'cell'] as const).map((v) => (
              <ConfigBtn key={v} active={connection === v} onClick={() => setConnection(v)} label={v === 'wifi' ? 'WiFi' : 'Cellular'} />
            ))}
          </ConfigGroup>

          <ConfigGroup label="Protocol">
            {(['http', 'socks5'] as const).map((v) => (
              <ConfigBtn key={v} active={protocol === v} onClick={() => setProtocol(v)} label={v === 'socks5' ? 'SOCKS5' : 'HTTPS'} />
            ))}
          </ConfigGroup>

          <div>
            <p className="text-xs font-medium text-ink-500 uppercase tracking-wide mb-2">
              Period · <span className="text-ink-900 dark:text-white">{DURATIONS[durationIdx]?.label}</span>
            </p>
            <input type="range" min={0} max={4} step={1} value={durationIdx}
              onChange={(e) => setDurationIdx(Number(e.target.value))} className="w-full accent-brand-500" />
            <div className="flex justify-between text-[10px] text-ink-500 mt-1">
              {DURATIONS.map(({ days: d, label }, i) => (
                <span key={d} className={clsx(durationIdx === i && 'text-brand-600 font-semibold')}>
                  {label}<br />{fmt(calcPrice(connection, protocol, d, speedUpgrade))}
                </span>
              ))}
            </div>
          </div>

          <label className="flex items-center justify-between rounded-lg border border-ink-200 dark:border-ink-700 p-3 cursor-pointer hover:border-brand-400 transition">
            <div>
              <p className="text-sm font-medium dark:text-white">Double the speed limit</p>
              <p className="text-xs text-ink-500">Upgrade to high speed (+50%)</p>
            </div>
            <input type="checkbox" className="sr-only" checked={speedUpgrade} onChange={(e) => setSpeed(e.target.checked)} />
            <div className={clsx('h-5 w-10 rounded-full transition-colors relative shrink-0',
              speedUpgrade ? 'bg-brand-500' : 'bg-ink-200 dark:bg-ink-700')}>
              <span className={clsx('absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-transform',
                speedUpgrade ? 'translate-x-5' : 'translate-x-0.5')} />
            </div>
          </label>

          <div>
            <p className="text-xs font-medium text-ink-500 uppercase tracking-wide mb-1.5">Your Access IP (optional)</p>
            <input className="input font-mono text-sm w-full" placeholder="Your device IP"
              value={accessIp} onChange={(e) => setAccessIp(e.target.value.trim())} />
          </div>

          <div className="rounded-lg bg-ink-50 dark:bg-ink-800 p-3 space-y-1.5 text-sm">
            <div className="flex justify-between text-ink-500">
              <span>1 proxy · {DURATIONS[durationIdx]?.label} · {country}{state ? `-${state}` : ''}</span>
              <span>{connection === 'cell' ? 'Cellular' : 'WiFi'} · {protocol.toUpperCase()}</span>
            </div>
            <div className="flex justify-between font-bold dark:text-white border-t border-ink-200 dark:border-ink-700 pt-1.5">
              <span>Total</span><span>{fmt(priceMinor)}</span>
            </div>
            <div className="flex justify-between text-xs text-ink-500">
              <span>Wallet</span>
              <span className={insufficient ? 'text-rose-600 font-medium' : ''}>{fmt(walletMinor)}</span>
            </div>
          </div>

          {insufficient && (
            <p className="text-xs text-rose-600 bg-rose-50 dark:bg-rose-900/20 rounded-lg px-3 py-2">
              Insufficient balance. Please top up your wallet.
            </p>
          )}
          <p className="text-[11px] text-ink-500">Refund within 1 hour if the proxy doesn't work.</p>
        </div>

        <div className="flex gap-3 p-5 pt-0">
          <button onClick={onClose} className="btn-outline flex-1">Cancel</button>
          <button onClick={() => buy.mutate()} disabled={buy.isPending || insufficient || unavailableState} className="btn-primary flex-1">
            {buy.isPending ? 'Processing…' : `Buy Now · ${fmt(priceMinor)}`}
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── Active Proxy Row ─────────────────────────────────────────────────────────

function ActiveProxyRow({ sub, onViewCreds }: { sub: ProxySubscription; onViewCreds: () => void }) {
  const qc     = useQueryClient();
  const [showRefundConfirm, setShowRefundConfirm] = useState(false);

  const toggleAR = useMutation({
    mutationFn: () => apiCall<{ auto_renew: boolean }>({ method: 'POST', url: `/proxy/my/${sub.id}/toggle-renew` }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['proxy', 'my'] }),
    onError: (e) => toast.error((e as Error).message),
  });

  const rotate = useMutation({
    mutationFn: () => apiCall<ProxySubscription>({ method: 'POST', url: `/proxy/my/${sub.id}/rotate` }),
    onSuccess: () => { toast.success('Session rotated.'); qc.invalidateQueries({ queryKey: ['proxy', 'my'] }); },
    onError: (e) => toast.error((e as Error).message),
  });

  const refund = useMutation({
    mutationFn: () => apiCall<null>({ method: 'POST', url: `/proxy/my/${sub.id}/refund` }),
    onSuccess: () => { toast.success('Refund processed. Funds returned to wallet.'); qc.invalidateQueries({ queryKey: ['proxy', 'my'] }); qc.invalidateQueries({ queryKey: ['wallet'] }); },
    onError: (e) => { toast.error((e as Error).message); setShowRefundConfirm(false); },
  });

  const expires     = new Date(sub.expires_at);
  const daysLeft    = Math.max(0, Math.ceil((expires.getTime() - Date.now()) / 86400000));
  const hoursLeft   = Math.max(0, Math.ceil((expires.getTime() - Date.now()) / 3600000));
  const provisioned = sub.provisioned_at ? new Date(sub.provisioned_at) : null;
  const canRefund   = provisioned && (Date.now() - provisioned.getTime()) < 3600000;
  const stateCode   = sub.state_code;

  return (
    <>
      <tr className="border-b border-ink-50 dark:border-ink-800 hover:bg-ink-50/50 dark:hover:bg-ink-800/30 transition-colors">
        <td className="py-3 pr-4">
          <div className="flex items-center gap-2">
            <span className={clsx('h-2 w-2 rounded-full shrink-0 inline-block',
              sub.status === 'active' ? 'bg-emerald-500' : 'bg-rose-400')} />
            <div>
              {sub.ip && (
                <div className="font-mono text-xs font-semibold dark:text-ink-200">{sub.ip}</div>
              )}
              <div className="font-mono text-[10px] text-ink-500">{sub.host}:{sub.port}</div>
            </div>
          </div>
        </td>
        <td className="py-3 pr-4">
          <span className={clsx('text-[10px] px-1.5 py-0.5 rounded font-mono font-semibold uppercase',
            sub.protocol === 'socks5'
              ? 'bg-violet-100 text-violet-700 dark:bg-violet-900/30 dark:text-violet-400'
              : 'bg-sky-100 text-sky-700 dark:bg-sky-900/30 dark:text-sky-400')}>
            {sub.protocol.toUpperCase()}
          </span>
        </td>
        <td className="py-3 pr-4 text-xs dark:text-ink-300">
          {sub.location_country}{stateCode ? `, ${stateCode}` : ''}{sub.location_city ? `, ${sub.location_city}` : ''}
        </td>
        <td className="py-3 pr-4 text-xs text-ink-500 max-w-[120px] truncate">
          {sub.isp ?? 'Residential'}
        </td>
        <td className="py-3 pr-4 text-xs">
          <span className={clsx(daysLeft < 2 ? 'text-rose-500 font-medium' : 'text-ink-500')}>
            {hoursLeft < 48 ? `${hoursLeft}h left` : `${daysLeft}d left`}
          </span>
        </td>
        <td className="py-3 pr-2">
          <div className="flex items-center gap-1.5 flex-wrap">
            <button onClick={onViewCreds} className="text-xs text-brand-600 dark:text-brand-400 hover:underline whitespace-nowrap">
              Credentials
            </button>
            <button onClick={() => rotate.mutate()} disabled={rotate.isPending}
              className="text-xs text-ink-500 hover:text-ink-700 dark:hover:text-ink-300" title="Rotate session">
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
            {canRefund && (
              <button onClick={() => setShowRefundConfirm(true)}
                className="text-xs text-rose-600 hover:text-rose-700 font-medium whitespace-nowrap">
                Refund
              </button>
            )}
          </div>
        </td>
        <td className="py-3">
          <button onClick={() => toggleAR.mutate()} disabled={toggleAR.isPending}
            className="flex items-center gap-1 text-xs font-medium"
            title={sub.auto_renew ? 'Auto-renew ON' : 'Auto-renew OFF'}>
            <div className={clsx('h-4 w-8 rounded-full transition-colors relative',
              sub.auto_renew ? 'bg-emerald-500' : 'bg-ink-200 dark:bg-ink-700')}>
              <span className={clsx('absolute top-0.5 h-3 w-3 rounded-full bg-white shadow transition-transform',
                sub.auto_renew ? 'translate-x-4' : 'translate-x-0.5')} />
            </div>
            <span className={clsx('text-[10px]', sub.auto_renew ? 'text-emerald-600' : 'text-ink-500')}>
              AR: {sub.auto_renew ? 'ON' : 'OFF'}
            </span>
          </button>
        </td>
      </tr>
      {showRefundConfirm && (
        <tr>
          <td colSpan={7} className="p-0">
            <div className="mx-4 mb-2 rounded-lg border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-900/20 px-4 py-3 flex items-center justify-between gap-4">
              <p className="text-xs text-rose-700 dark:text-rose-300">
                Refund this proxy? Funds will be returned to your wallet immediately.
              </p>
              <div className="flex gap-2 shrink-0">
                <button onClick={() => setShowRefundConfirm(false)} className="text-xs text-ink-500 hover:underline">Cancel</button>
                <button onClick={() => refund.mutate()} disabled={refund.isPending}
                  className="btn-primary text-xs px-3 py-1.5 bg-rose-600 hover:bg-rose-700 border-rose-600">
                  {refund.isPending ? '…' : 'Confirm Refund'}
                </button>
              </div>
            </div>
          </td>
        </tr>
      )}
    </>
  );
}

// ─── Agent Browser (BigMama-style marketplace) ────────────────────────────────

// Exact BigMama API agent object fields per spec
interface BmAgent {
  id: string;
  self?: string;
  ip: string;
  host?: string;
  conn?: string;
  dev?: string;        // device type: android, windows, ios, etc.
  stars?: number;      // quality rating 1–5
  loc?: {
    cc?: string;       // 2-letter country code
    reg?: string;      // region/state name
    city?: string;
    zip?: string;
    isp?: string;
  };
  leases?: { count?: number; worn?: boolean };
  score?: number;      // 0–1 float
  actv?: number;       // activity 0–1 float
  age?: number;        // nanoseconds
  priceShrC: number;   // shared price in cents/day
  priceExcC?: number;  // exclusive/private price in cents/day
  blacklists?: { listIDs?: string[] };
}

const MARKUP = 1.25;

const BM_COUNTRIES = [
  { cc: 'US', flag: '🇺🇸', name: 'United States' },
  { cc: 'GB', flag: '🇬🇧', name: 'United Kingdom' },
  { cc: 'AE', flag: '🇦🇪', name: 'UAE' },
  { cc: 'CA', flag: '🇨🇦', name: 'Canada' },
  { cc: 'IT', flag: '🇮🇹', name: 'Italy' },
  { cc: 'CN', flag: '🇨🇳', name: 'China' },
  { cc: 'DE', flag: '🇩🇪', name: 'Germany' },
  { cc: 'FR', flag: '🇫🇷', name: 'France' },
  { cc: 'AU', flag: '🇦🇺', name: 'Australia' },
  { cc: 'BR', flag: '🇧🇷', name: 'Brazil' },
  { cc: 'IN', flag: '🇮🇳', name: 'India' },
  { cc: 'JP', flag: '🇯🇵', name: 'Japan' },
];

const MAIN_CCS = ['US', 'GB', 'AE', 'CA', 'IT', 'CN'];

function userPrice(cents: number, days: number): string {
  return '$' + ((cents * MARKUP * days) / 100).toFixed(2);
}

function getActivity(a: BmAgent): number | undefined {
  // actv is 0–1 float; convert to integer percentage
  return a.actv !== undefined ? Math.round(a.actv * 100) : undefined;
}

function getExcPrice(a: BmAgent): number | null {
  return a.priceExcC != null && !isNaN(a.priceExcC) ? a.priceExcC : null;
}

function getBlacklists(a: BmAgent): string[] {
  return a.blacklists?.listIDs ?? [];
}

function isNew(a: BmAgent): boolean {
  // worn=false means the IP hasn't been used heavily yet → "New"
  return !(a.leases?.worn ?? false);
}


const CC_FLAGS: Record<string, string> = {
  US:'🇺🇸',GB:'🇬🇧',AE:'🇦🇪',CA:'🇨🇦',IT:'🇮🇹',CN:'🇨🇳',
  DE:'🇩🇪',FR:'🇫🇷',AU:'🇦🇺',BR:'🇧🇷',IN:'🇮🇳',JP:'🇯🇵',
  NG:'🇳🇬',ZA:'🇿🇦',KE:'🇰🇪',GH:'🇬🇭',UA:'🇺🇦',RU:'🇷🇺',
  KR:'🇰🇷',MX:'🇲🇽',ES:'🇪🇸',NL:'🇳🇱',PL:'🇵🇱',SE:'🇸🇪',
};

// stars = 1..5 quality rating per BigMama spec
function StarDots({ stars }: { stars?: number }) {
  const n = Math.min(5, Math.max(0, stars ?? 0));
  return (
    <div className="flex gap-0.5 items-center">
      {Array.from({ length: 5 }).map((_, i) => (
        <span key={i} className={clsx('h-2 w-2 rounded-full',
          i < n
            ? n <= 2 ? 'bg-yellow-400' : 'bg-emerald-500'
            : 'bg-ink-200 dark:bg-ink-700',
        )} />
      ))}
    </div>
  );
}

// dev field: android, windows, ios, macos, etc.
function DevIcon({ dev }: { dev?: string }) {
  if (!dev) return <span className="text-ink-700">—</span>;
  const t = dev.toLowerCase();
  if (t.includes('win'))                           return <span title="Windows" className="text-[11px] text-ink-500">⊞</span>;
  if (t.includes('android'))                       return <Smartphone className="h-3.5 w-3.5 text-ink-500" />;
  if (t.includes('ios') || t.includes('apple') || t.includes('mac')) return <span title="Apple" className="text-[11px] text-ink-500">⌘</span>;
  return <span className="text-ink-500 text-[10px]">{dev.slice(0, 3)}</span>;
}

function HealthBar({ value, max = 100, label }: { value: number; max?: number; label: string }) {
  const pct = Math.min(100, Math.round((value / max) * 100));
  const color = pct >= 80 ? 'bg-emerald-500' : pct >= 50 ? 'bg-yellow-400' : 'bg-rose-400';
  return (
    <div className="space-y-1">
      <div className="flex justify-between text-[10px]">
        <span className="text-ink-500">{label}</span>
        <span className="font-semibold dark:text-ink-200">{pct}%</span>
      </div>
      <div className="h-1.5 w-full rounded-full bg-ink-100 dark:bg-ink-700 overflow-hidden">
        <div className={clsx('h-full rounded-full transition-all', color)} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

function AgentDetailPanel({ agent, walletMinor, onClose, onLeased }: {
  agent: BmAgent;
  walletMinor: number;
  onClose: () => void;
  onLeased: () => void;
}) {
  const qc = useQueryClient();
  const [tab, setTab]   = useState<'blacklists' | 'score'>('blacklists');
  const [days, setDays] = useState(1);

  const leaseMut = useMutation({
    mutationFn: ({ priceCents, exclusive }: { priceCents: number; exclusive: boolean }) =>
      apiCall({ method: 'POST', url: '/bigmama/leases', data: { agent_id: agent.id, price_cents: priceCents, exclusive, duration_days: days } }),
    onSuccess: () => {
      celebrate('order');
      toast.success('Proxy activated!');
      qc.invalidateQueries({ queryKey: ['proxy', 'my'] });
      qc.invalidateQueries({ queryKey: ['wallet'] });
      onLeased();
      onClose();
    },
    onError: (e) => toast.error((e as Error).message),
  });

  const actPct   = getActivity(agent);          // actv 0-1 → 0-100%
  const excPrice = getExcPrice(agent);           // priceExcC cents
  const shrPrice = agent.priceShrC;
  const bls      = getBlacklists(agent);        // blacklists.listIDs
  const scorePct = agent.score != null ? Math.round(agent.score * 100) : undefined;

  const sharedTotal  = Math.round(shrPrice  * MARKUP * days);
  const privateTotal = excPrice != null ? Math.round(excPrice * MARKUP * days) : Infinity;
  const [wantPrivate, setWantPrivate] = useState(false);
  const chosenPrivate = wantPrivate && excPrice != null;
  const chosenPrice   = chosenPrivate ? (excPrice as number) : shrPrice;
  const chosenTotal   = chosenPrivate ? privateTotal : sharedTotal;

  return (
    <div className="flex flex-col h-full min-h-0">
      {/* Header: IP + Country / Region / City (from agent.loc) */}
      <div className="flex items-start justify-between p-4 border-b border-ink-100 dark:border-ink-800">
        <div className="space-y-0.5">
          <p className="font-mono text-sm font-semibold dark:text-white">{agent.ip}</p>
          {agent.loc?.cc && (
            <p className="text-xs font-medium dark:text-ink-200">
              {CC_FLAGS[agent.loc.cc] ?? ''} {agent.loc.cc}
            </p>
          )}
          {agent.loc?.reg  && <p className="text-xs text-ink-500">{agent.loc.reg}</p>}
          {agent.loc?.city && <p className="text-xs text-ink-500">{agent.loc.city}</p>}
          {agent.loc?.isp  && <p className="text-[10px] text-ink-500 mt-0.5 truncate max-w-[200px]">{agent.loc.isp}</p>}
        </div>
        <button onClick={onClose} className="text-ink-500 hover:text-ink-700 dark:hover:text-ink-200 p-1 shrink-0">
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {/* Activity bar (actv 0-1 → %) */}
        {actPct !== undefined && (
          <HealthBar value={actPct} max={100} label="Activity" />
        )}

        {/* Stars quality bar */}
        {agent.stars !== undefined && (
          <div className="space-y-1">
            <div className="flex justify-between text-[10px]">
              <span className="text-ink-500">Quality</span>
              <span className="font-semibold dark:text-ink-200">{agent.stars}/5 stars</span>
            </div>
            <div className="flex gap-1">
              {Array.from({ length: 5 }).map((_, i) => (
                <div key={i} className={clsx('flex-1 h-1.5 rounded-full',
                  i < (agent.stars ?? 0)
                    ? (agent.stars ?? 0) <= 2 ? 'bg-yellow-400' : 'bg-emerald-500'
                    : 'bg-ink-100 dark:bg-ink-700',
                )} />
              ))}
            </div>
          </div>
        )}

        {/* Tabs */}
        <div className="flex border-b border-ink-100 dark:border-ink-800">
          {(['blacklists', 'score'] as const).map((t) => (
            <button key={t} onClick={() => setTab(t)}
              className={clsx('px-3 py-1.5 text-xs font-medium transition',
                tab === t
                  ? 'border-b-2 border-brand-500 text-brand-600 dark:text-brand-400'
                  : 'text-ink-500 hover:text-ink-600 dark:hover:text-ink-300')}>
              {t === 'blacklists' ? 'Blacklists' : 'IP Score'}
            </button>
          ))}
        </div>

        <div className="text-xs min-h-[60px]">
          {tab === 'blacklists' && (
            <div>
              <p className="text-ink-500 font-medium mb-2">Blacklist Records:</p>
              {bls.length === 0 ? (
                <p className="text-emerald-500 font-medium">Clean, no records</p>
              ) : (
                <ul className="space-y-1.5">
                  {bls.map((b) => (
                    <li key={b} className="flex items-center gap-2 text-rose-500">
                      <span className="h-1.5 w-1.5 rounded-full bg-rose-400 shrink-0" />
                      {b}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
          {tab === 'score' && (
            <div>
              <p className="text-ink-500 font-medium mb-2">IP Score:</p>
              {scorePct !== undefined ? (
                <div className="flex items-center gap-3">
                  <div className="flex-1 h-2 rounded-full bg-ink-100 dark:bg-ink-700 overflow-hidden">
                    <div className="h-full rounded-full bg-emerald-500 transition-all"
                      style={{ width: `${scorePct}%` }} />
                  </div>
                  <span className="font-bold text-sm dark:text-white w-10 text-right">{scorePct}%</span>
                </div>
              ) : (
                <p className="text-ink-500">No score data available.</p>
              )}
            </div>
          )}
        </div>

        {/* Duration */}
        <div>
          <p className="text-[10px] text-ink-500 uppercase tracking-wide font-medium mb-2">Duration</p>
          <div className="flex gap-1.5">
            {[1, 3, 7, 14, 30].map((d) => (
              <button key={d} onClick={() => setDays(d)}
                className={clsx('flex-1 py-1.5 rounded-lg border text-xs font-medium transition',
                  days === d
                    ? 'bg-ink-900 dark:bg-white border-ink-900 dark:border-white text-white dark:text-ink-900'
                    : 'border-ink-200 dark:border-ink-700 text-ink-500 dark:text-ink-400 hover:border-ink-400')}>
                {d === 1 ? '1d' : d === 7 ? '1w' : d === 14 ? '2w' : d === 30 ? '1mo' : `${d}d`}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Buy buttons */}
      <div className="p-4 border-t border-ink-100 dark:border-ink-800 space-y-2">
        {walletMinor < chosenTotal && (
          <p className="text-xs text-rose-500 text-center">Insufficient wallet balance, top up first</p>
        )}
        <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Proxy type">
          {([
            { key: true,  label: 'Private', note: 'Only you use it', price: excPrice },
            { key: false, label: 'Shared',  note: 'Up to 3 users',   price: shrPrice },
          ] as const).map((o) => {
            const off = o.price == null;
            const on = !off && wantPrivate === o.key;
            return (
              <button key={o.label} type="button" role="radio" aria-checked={on} disabled={off}
                onClick={() => setWantPrivate(o.key)}
                className={clsx('rounded-xl border-2 px-3 py-2.5 text-left transition disabled:opacity-40 disabled:cursor-not-allowed',
                  on ? 'border-brand-500 bg-brand-50 dark:bg-brand-900/20' : 'border-ink-200 dark:border-ink-700 hover:border-ink-400')}>
                <div className="flex items-center justify-between text-xs font-bold text-ink-950 dark:text-white">
                  {o.label}<span>{off ? 'N/A' : userPrice(o.price as number, days)}</span>
                </div>
                <div className="text-[11px] text-ink-500 mt-0.5">{o.note}</div>
              </button>
            );
          })}
        </div>
        <button
          onClick={() => leaseMut.mutate({ priceCents: chosenPrice, exclusive: chosenPrivate })}
          disabled={leaseMut.isPending || walletMinor < chosenTotal}
          className="w-full py-3 rounded-lg bg-emerald-500 hover:bg-emerald-600 text-white text-sm font-bold transition disabled:opacity-40">
          {leaseMut.isPending ? 'Processing…' : `Buy ${chosenPrivate ? 'private' : 'shared'} proxy · ${userPrice(chosenPrice, days)}`}
        </button>
      </div>
    </div>
  );
}

function AgentBrowser({ walletMinor, onLeased, onQuickOrder }: {
  walletMinor: number;
  onLeased: () => void;
  onQuickOrder?: () => void;
}) {
  const [cc, setCc]               = useState('US');
  const [showMore, setShowMore]   = useState(false);
  const [zipF, setZipF]           = useState('');
  const [connF, setConnF]         = useState('');
  const [starsF, setStarsF]       = useState('');
  const [sharedF, setSharedF]     = useState('');
  const [freshF, setFreshF]       = useState('');
  const [cursor, setCursor]       = useState(0);
  const [selected, setSelected]   = useState<BmAgent | null>(null);
  const [zipInput, setZipInput]   = useState('');

  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['bm', 'agents', cc, connF, starsF, sharedF, freshF, zipF, cursor],
    queryFn: () => apiCall<{ agents: BmAgent[]; cursor: number | null; total: number; segments: Record<string, number> | null }>({
      url: '/bigmama/agents',
      params: {
        cc:      cc || undefined,
        conn:    connF || undefined,
        exstars: starsF || undefined,   // min stars filter
        leases:  sharedF || undefined,  // none=private, some=shared
        fresh:   freshF || undefined,   // fresh/worn
        zip:     zipF || undefined,
        cursor:  cursor > 0 ? cursor : undefined,
      },
    }),
    staleTime: 30_000,
    retry: 1,
  });

  const agents  = data?.agents   ?? [];
  const total   = data?.total    ?? 0;
  const nextCur = data?.cursor   ?? null;
  const segs    = data?.segments ?? {};

  const visibleCountries = BM_COUNTRIES.filter(c => MAIN_CCS.includes(c.cc) || showMore);

  function reset() { setCursor(0); setSelected(null); }
  function selectAgent(a: BmAgent) { setSelected(prev => prev?.id === a.id ? null : a); }

  const filterSelect = 'text-[11px] bg-white dark:bg-ink-900 border border-ink-200 dark:border-ink-700 rounded px-1.5 py-1 text-ink-600 dark:text-ink-400 focus:outline-none focus:border-brand-400 w-full';

  return (
    <div className="mb-6">
      {/* Country tabs */}
      <div className="flex flex-wrap gap-1.5 mb-3">
        {visibleCountries.map(({ cc: code, flag, name }) => {
          const count = segs[code] ?? segs[code.toLowerCase()];
          return (
            <button key={code}
              onClick={() => { setCc(code); reset(); }}
              className={clsx('flex items-center gap-1 px-3 py-1.5 rounded-full border text-xs font-medium transition whitespace-nowrap',
                cc === code
                  ? 'bg-brand-500 border-brand-500 text-ink-950 shadow-sm'
                  : 'border-ink-200 dark:border-ink-700 text-ink-600 dark:text-ink-400 hover:border-brand-400 bg-white dark:bg-ink-900',
              )}>
              {flag} {name}
              {count ? <span className="opacity-70 ml-0.5">({count >= 1000 ? `${(count / 1000).toFixed(1)}k` : count})</span> : null}
            </button>
          );
        })}
        <button onClick={() => setShowMore(!showMore)}
          className="flex items-center gap-0.5 px-3 py-1.5 rounded-full border border-ink-200 dark:border-ink-700 text-xs font-medium text-ink-500 hover:border-ink-400 bg-white dark:bg-ink-900 transition">
          More <ChevronRight className={clsx('h-3 w-3 transition-transform', showMore && 'rotate-90')} />
        </button>
        {onQuickOrder && (
          <button onClick={onQuickOrder}
            className="ml-auto text-xs text-ink-500 hover:text-ink-600 dark:hover:text-ink-300 underline underline-offset-2 transition self-center">
            Quick order
          </button>
        )}
      </div>

      {/* Main panel */}
      <div className="rounded-lg border border-ink-200 dark:border-ink-700 bg-white dark:bg-ink-900 overflow-hidden">
        <div className="flex">
          {/* Agent table */}
          <div className={clsx('overflow-x-auto transition-all', selected ? 'w-[58%] border-r border-ink-100 dark:border-ink-800' : 'w-full')}>
            {isError && (
              <div className="p-6 text-center">
                <p className="text-sm text-rose-500 mb-3">{(error as Error)?.message ?? 'Failed to load proxies'}</p>
                <button onClick={() => refetch()} className="btn-outline text-xs">Retry</button>
              </div>
            )}
            {isLoading && (
              <div className="p-8 text-center">
                <div className="h-5 w-5 mx-auto border-2 border-ink-200 border-t-brand-500 rounded-full animate-spin mb-2" />
                <p className="text-xs text-ink-500">Loading proxies…</p>
              </div>
            )}
            {!isLoading && !isError && (
              <table className="w-full text-xs">
                <thead>
                  {/* Column labels */}
                  <tr className="text-left text-[10px] text-ink-500 uppercase tracking-wide border-b border-ink-50 dark:border-ink-800">
                    {!selected && <th className="px-3 py-2 font-medium">ZIP</th>}
                    <th className="px-3 py-2 font-medium">Stars</th>
                    <th className="px-3 py-2 font-medium">Leases</th>
                    <th className="px-3 py-2 font-medium">Conn</th>
                    <th className="px-3 py-2 font-medium">Dev</th>
                    <th className="px-3 py-2 font-medium">New</th>
                    <th className="px-3 py-2 font-medium text-right">Price</th>
                  </tr>
                  {/* Per-column filters */}
                  <tr className="border-b border-ink-100 dark:border-ink-800 bg-ink-50/60 dark:bg-ink-800/40">
                    {!selected && (
                      <th className="px-2 py-1.5">
                        <form onSubmit={e => { e.preventDefault(); setZipF(zipInput); reset(); }}>
                          <input
                            className={filterSelect}
                            placeholder="Any"
                            value={zipInput}
                            onChange={e => setZipInput(e.target.value)}
                            onBlur={() => { setZipF(zipInput); reset(); }}
                          />
                        </form>
                      </th>
                    )}
                    <th className="px-2 py-1.5">
                      <select className={filterSelect} value={starsF} onChange={e => { setStarsF(e.target.value); reset(); }}>
                        <option value="">Any</option>
                        <option value="1">1+ </option>
                        <option value="2">2+ </option>
                        <option value="3">3+ </option>
                        <option value="4">4+ </option>
                        <option value="5">5 </option>
                      </select>
                    </th>
                    <th className="px-2 py-1.5">
                      <select className={filterSelect} value={sharedF} onChange={e => { setSharedF(e.target.value); reset(); }}>
                        <option value="">Any</option>
                        <option value="none">Private only</option>
                        <option value="some">Shared only</option>
                      </select>
                    </th>
                    <th className="px-2 py-1.5">
                      <select className={filterSelect} value={connF} onChange={e => { setConnF(e.target.value); reset(); }}>
                        <option value="">Any</option>
                        <option value="wifi">WiFi</option>
                        <option value="cell">Cell</option>
                      </select>
                    </th>
                    <th className="px-2 py-1.5" />
                    <th className="px-2 py-1.5">
                      <select className={filterSelect} value={freshF} onChange={e => { setFreshF(e.target.value); reset(); }}>
                        <option value="">Any</option>
                        <option value="fresh">New</option>
                        <option value="worn">Worn</option>
                      </select>
                    </th>
                    <th className="px-2 py-1.5" />
                  </tr>
                </thead>
                <tbody>
                  {agents.length === 0 && (
                    <tr>
                      <td colSpan={8} className="py-10 text-center text-sm text-ink-500">
                        No agents available for this filter.
                      </td>
                    </tr>
                  )}
                  {agents.map((a) => (
                    <tr key={a.id}
                      onClick={() => selectAgent(a)}
                      className={clsx(
                        'border-b border-ink-50 dark:border-ink-800/60 cursor-pointer transition-colors',
                        selected?.id === a.id
                          ? 'bg-brand-50 dark:bg-brand-900/20'
                          : 'hover:bg-ink-50 dark:hover:bg-ink-800/40',
                      )}>
                      {/* ZIP from loc.zip */}
                      {!selected && (
                        <td className="px-3 py-2.5 text-ink-500 font-mono">
                          {a.loc?.zip && /^[0-9A-Za-z -]{3,10}$/.test(a.loc.zip) ? a.loc.zip : '—'}
                        </td>
                      )}
                      {/* Stars quality dots */}
                      <td className="px-3 py-2.5"><StarDots stars={a.stars} /></td>
                      {/* Lease count — 0 = exclusive available */}
                      <td className="px-3 py-2.5">
                        {(a.leases?.count ?? 0) === 0
                          ? <span className="text-emerald-600 dark:text-emerald-400 font-medium">Private</span>
                          : <span className="text-ink-500">{a.leases?.count} shared</span>}
                      </td>
                      {/* conn: wifi / cell */}
                      <td className="px-3 py-2.5">
                        {a.conn === 'cell'
                          ? <Smartphone className="h-3.5 w-3.5 text-ink-500" />
                          : <Wifi className="h-3.5 w-3.5 text-ink-500" />}
                      </td>
                      {/* dev: device type */}
                      <td className="px-3 py-2.5"><DevIcon dev={a.dev} /></td>
                      {/* New = not worn */}
                      <td className="px-3 py-2.5">
                        {isNew(a)
                          ? <span className="text-emerald-500 font-medium">Yes</span>
                          : <span className="text-ink-500">No</span>}
                      </td>
                      {/* Shared price with markup */}
                      <td className="px-3 py-2.5 text-right font-semibold text-emerald-600 dark:text-emerald-400">
                        ${((a.priceShrC * MARKUP) / 100).toFixed(2)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            {/* Pagination */}
            {!isLoading && !isError && agents.length > 0 && (
              <div className="flex items-center justify-between px-4 py-2.5 border-t border-ink-50 dark:border-ink-800 text-[11px] text-ink-500">
                <span>{total.toLocaleString()} proxies</span>
                <div className="flex gap-1.5">
                  <button onClick={() => { setCursor(0); setSelected(null); }} disabled={cursor === 0}
                    className="px-2 py-1 rounded border border-ink-200 dark:border-ink-700 disabled:opacity-40 hover:border-ink-400 transition">
                    ← First
                  </button>
                  <button onClick={() => { if (nextCur) { setCursor(nextCur); setSelected(null); } }} disabled={!nextCur}
                    className="px-2 py-1 rounded border border-ink-200 dark:border-ink-700 disabled:opacity-40 hover:border-ink-400 transition">
                    Next →
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Detail panel */}
          {selected && (
            <div className="w-[42%] flex flex-col" style={{ maxHeight: 520 }}>
              <AgentDetailPanel
                agent={selected}
                walletMinor={walletMinor}
                onClose={() => setSelected(null)}
                onLeased={onLeased}
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export default function MyProxiesPage() {
  const qc = useQueryClient();
  const [activeTab, setActiveTab]       = useState<'active' | 'history'>('active');
  const [credsSub, setCredsSub]         = useState<ProxySubscription | null>(null);
  const [showIpModal, setShowIpModal]   = useState(false);
  const [showQuickOrder, setShowQuickOrder] = useState(false);

  const wallet = useQuery({
    queryKey: ['wallet'],
    queryFn:  () => apiCall<Wallet>({ url: '/wallet' }),
    staleTime: 30_000,
  });

  const whitelist = useQuery({
    queryKey: ['proxy', 'whitelist'],
    queryFn:  () => apiCall<{ ips: string[] }>({ url: '/proxy/whitelist' }),
    staleTime: 60_000,
  });

  const active = useQuery({
    queryKey: ['proxy', 'my'],
    queryFn:  () => apiCall<{ items: ProxySubscription[] }>({ url: '/proxy/my' }),
    staleTime: 15_000,
  });

  const history = useQuery({
    queryKey: ['proxy', 'history'],
    queryFn:  () => apiCall<{ items: ProxySubscription[] }>({ url: '/proxy/my/history' }),
    enabled:  activeTab === 'history',
    staleTime: 60_000,
  });

  // Quick order and the free trial go through Decodo / ProxyEmpire; hide them while both are off.
  const providerStatus = useQuery({
    queryKey: ['public-service-status'],
    queryFn:  () => apiCall<{ live_categories: string[]; proxy_quick_order?: boolean }>({ url: '/status/services' }),
    staleTime: 60_000,
  });
  const quickOrderOn = providerStatus.data?.proxy_quick_order === true;

  const trialStatus = useQuery({
    queryKey: ['proxy', 'trial-status'],
    queryFn:  () => apiCall<ProxyTrialStatus>({ url: '/proxy/trial-status' }),
    staleTime: 300_000,
  });

  const claimTrial = useMutation({
    mutationFn: () => apiCall<ProxySubscription>({ method: 'POST', url: '/proxy/claim-trial' }),
    onSuccess: () => {
      celebrate('order');
      toast.success('Trial proxy activated!');
      qc.invalidateQueries({ queryKey: ['proxy', 'my'] });
      qc.invalidateQueries({ queryKey: ['proxy', 'trial-status'] });
    },
    onError: (e) => toast.error((e as Error).message),
  });

  const now          = Date.now();
  const activeItems  = (active.data?.items ?? []).filter(s => s.status === 'active' && (!s.expires_at || new Date(s.expires_at).getTime() > now));
  const historyItems = history.data?.items ?? [];
  const ips          = whitelist.data?.ips ?? [];
  const walletMinor  = wallet.data?.balance_minor ?? 0;
  const trial        = trialStatus.data;

  return (
    <div className="max-w-5xl">

      {/* Balance warning */}
      {wallet.data && wallet.data.balance_minor < 100 && (
        <div className="mb-4 rounded-2xl bg-iris-50 border border-iris-200 text-iris-700 text-sm text-center py-2.5 px-4">
          Add funds to buy a proxy. Your balance is {formatMoney(wallet.data.balance_minor, wallet.data.currency ?? 'USD')}.
        </div>
      )}

      {/* Agent browser marketplace */}
      <AgentBrowser
        walletMinor={walletMinor}
        onLeased={() => {
          qc.invalidateQueries({ queryKey: ['proxy', 'my'] });
          qc.invalidateQueries({ queryKey: ['wallet'] });
        }}
        onQuickOrder={quickOrderOn ? () => setShowQuickOrder(true) : undefined}
      />

      {/* Active / History nav */}
      <div className="flex items-center justify-between mb-4 flex-wrap gap-2">
        <div className="flex items-center gap-1 text-sm">
          <button onClick={() => setActiveTab('active')}
            className={clsx('font-medium transition', activeTab === 'active' ? 'text-ink-900 dark:text-white' : 'text-ink-500 hover:text-ink-600 dark:hover:text-ink-300')}>
            Active proxies ({activeItems.length})
          </button>
          <span className="text-ink-700 mx-1">·</span>
          <button onClick={() => setActiveTab('history')}
            className={clsx('font-medium transition', activeTab === 'history' ? 'text-ink-900 dark:text-white' : 'text-ink-500 hover:text-ink-600 dark:hover:text-ink-300')}>
            History ({historyItems.length})
          </button>
        </div>
        <button onClick={() => setShowIpModal(true)}
          className="flex items-center gap-1 text-sm text-ink-500 hover:text-ink-800 dark:hover:text-ink-200 transition">
          <Wifi className="h-3.5 w-3.5 text-ink-500 shrink-0" />
          <span>Your IPs:</span>
          <span className="font-mono text-ink-700 dark:text-ink-300">{ips[0] ?? 'None'}</span>
          {ips.length > 1 && <span className="text-ink-500 text-xs">+{ips.length - 1}</span>}
          <span className="text-brand-500 font-medium ml-0.5">Update</span>
        </button>
      </div>

      {/* Trial banner */}
      {activeTab === 'active' && quickOrderOn && trial && !trial.claimed && (
        <div className="mb-4 rounded-lg bg-brand-50 dark:bg-brand-900/20 border border-brand-200 dark:border-brand-700 flex items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-2 text-sm">
            <Zap className="h-4 w-4 text-brand-500 shrink-0" />
            <span className="font-medium text-brand-700 dark:text-brand-300">Try a free 24h proxy</span>
          </div>
          <button onClick={() => claimTrial.mutate()} disabled={claimTrial.isPending}
            className="btn-outline text-brand-600 border-brand-300 text-xs">
            {claimTrial.isPending ? 'Activating…' : 'Claim Free Trial'}
          </button>
        </div>
      )}

      {/* Active proxy table */}
      {activeTab === 'active' && activeItems.length > 0 && (
        <div className="mb-5 rounded-lg border border-ink-100 dark:border-ink-800 bg-white dark:bg-ink-900 overflow-x-auto">
          <table className="w-full">
            <thead>
              <tr className="text-left text-[10px] text-ink-500 uppercase tracking-wide border-b border-ink-100 dark:border-ink-800">
                <th className="px-4 py-2.5 font-medium">IP / Host</th>
                <th className="px-2 py-2.5 font-medium">Protocol</th>
                <th className="px-2 py-2.5 font-medium">Location</th>
                <th className="px-2 py-2.5 font-medium">ISP</th>
                <th className="px-2 py-2.5 font-medium">Expires</th>
                <th className="px-2 py-2.5 font-medium">Actions</th>
                <th className="px-2 py-2.5 font-medium">Auto Renew</th>
              </tr>
            </thead>
            <tbody>
              {activeItems.map((s) => (
                <ActiveProxyRow key={s.id} sub={s} onViewCreds={() => setCredsSub(s)} />
              ))}
            </tbody>
          </table>
        </div>
      )}

      {activeTab === 'active' && active.isLoading && (
        <p className="text-sm text-ink-500 mb-4">Loading…</p>
      )}

      {/* History */}
      {activeTab === 'history' && (
        <div className="space-y-2">
          {history.isLoading && <p className="text-sm text-ink-500">Loading…</p>}
          {!history.isLoading && historyItems.length === 0 && (
            <div className="text-center py-12 text-ink-500">
              <WifiOff className="h-8 w-8 mx-auto mb-2 opacity-40" />
              <p className="text-sm">No proxy history yet.</p>
            </div>
          )}
          {historyItems.map((s) => (
            <div key={s.id} className="rounded-lg border border-ink-100 dark:border-ink-800 p-4 flex items-center justify-between gap-4 opacity-75">
              <div>
                <p className="font-medium text-sm dark:text-white">{s.location_country} · {s.protocol.toUpperCase()}</p>
                <p className="text-xs text-ink-500 mt-0.5">{s.status} · {formatDate(s.expires_at)}</p>
              </div>
              <button onClick={() => setCredsSub(s)} className="btn-ghost text-xs px-3 py-2">
                <Eye className="h-3.5 w-3.5 mr-1 inline" /> View
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Modals */}
      {showIpModal    && <IpWhitelistModal currentIps={ips} onClose={() => setShowIpModal(false)} />}
      {credsSub       && <CredentialsModal sub={credsSub} onClose={() => setCredsSub(null)} onSetupIpAuth={() => { setCredsSub(null); setShowIpModal(true); }} />}
      {showQuickOrder && <OneByOneModal walletMinor={walletMinor} ips={ips} onClose={() => setShowQuickOrder(false)} />}
    </div>
  );
}
