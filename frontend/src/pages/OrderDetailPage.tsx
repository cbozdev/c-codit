import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { apiCall } from '@/lib/api';
import { playCodeArrivedSound, unlockAudio } from '@/lib/notify';
import { formatMoney, formatDate } from '@/lib/format';
import type { ServiceOrder } from '@/types/api';
import {
  Copy, CheckCircle2, XCircle, Clock, RefreshCw,
  Phone, ArrowLeft, AlertTriangle, Shield, Zap, Mail,
} from 'lucide-react';
import { clsx } from 'clsx';
import { StatusBadge } from '@/components/StatusBadge';
import { celebrate } from '@/lib/celebrate';

const TIMEOUT_SECONDS = 600; // 10 minutes

export default function OrderDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const qc = useQueryClient();

  const [copied, setCopied]         = useState(false);
  const [codeCopied, setCodeCopied] = useState(false);
  const [now, setNow]               = useState(() => Date.now());

  const order = useQuery({
    queryKey: ['order', id],
    queryFn: () => apiCall<ServiceOrder>({ url: `/orders/${id}` }),
  });

  // Actively poll 5sim for SMS code every 5 seconds when waiting
  useEffect(() => {
    const delivery = order.data?.delivery as Record<string, unknown> | null;
    const smsCode  = delivery?.sms_code as string | null;
    const status   = order.data?.status;

    // Only phone-number orders receive SMS codes; airtime and other orders never do.
    if (status !== 'completed' || smsCode || !delivery?.phone_number) return;

    const interval = setInterval(async () => {
      try {
        const res = await apiCall<{ code: string | null }>({
          method: 'POST',
          url: `/orders/${id}/fetch-code`,
        });
        if (res.code) {
          playCodeArrivedSound();
          qc.invalidateQueries({ queryKey: ['order', id] });
          qc.invalidateQueries({ queryKey: ['orders'] });
          clearInterval(interval);
        }
      } catch {
        // Silently ignore polling errors
      }
    }, 5000);

    return () => clearInterval(interval);
  }, [order.data?.status, (order.data?.delivery as Record<string, unknown> | null)?.sms_code, id, qc]);

  // Tick every second for the timer — uses a fixed reference point
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  const o        = order.data;
  const delivery = o?.delivery as Record<string, unknown> | null;
  const phoneNumber  = delivery?.phone_number as string | null;
  const smsCode      = delivery?.sms_code as string | null;
  const smsText      = delivery?.sms_text as string | null;
  const provisionedAt = o?.provisioned_at ? new Date(o.provisioned_at).getTime() : null;

  // Timer based on server provisioned_at timestamp — survives navigation
  const elapsed  = provisionedAt ? Math.floor((now - provisionedAt) / 1000) : 0;
  const timeLeft = Math.max(0, TIMEOUT_SECONDS - elapsed);
  const mins     = Math.floor(timeLeft / 60);
  const secs     = timeLeft % 60;
  const urgentTime  = timeLeft < 120 && timeLeft > 0;
  const isExpired   = timeLeft === 0 && !!provisionedAt && !smsCode;
  const isVirtualNumber = !!phoneNumber || o?.service?.code?.includes('vnum');
  const isRefunded     = o?.status === 'refunded';
  const isLtrPvadeals  = (delivery?.number_type as string | null) === 'LTR' && o?.service?.provider === 'pvadeals';
  const ltrAllowFlag   = isLtrPvadeals ? !!(delivery?.allow_flag) : true;
  const ltrExpiresAt   = delivery?.expires_at as string | null;

  // Pull service name from request metadata
  const request = o?.request as Record<string, unknown> | null;
  const serviceName = request?.service as string | null;
  const country     = request?.country as string | null;

  // Detect country mismatch between selected country and received phone number prefix
  const COUNTRY_PREFIXES: Record<string, string> = {
    usa: '+1', canada: '+1', uk: '+44', england: '+44',
    russia: '+7', germany: '+49', france: '+33', netherlands: '+31',
    poland: '+48', ukraine: '+38', philippines: '+63', indonesia: '+62',
    india: '+91', brazil: '+55', mexico: '+52', sweden: '+46',
    spain: '+34', italy: '+39', australia: '+61', nigeria: '+234',
    ghana: '+233', kenya: '+254',
  };
  const expectedPrefix = country ? COUNTRY_PREFIXES[country.toLowerCase()] : null;
  const countryMismatch = !!(
    phoneNumber && expectedPrefix && country &&
    country.toLowerCase() !== 'usa' &&  // +1 is ambiguous (US/Canada), skip
    !phoneNumber.startsWith(expectedPrefix)
  ) || !!(
    // Special case: USA/Canada share +1, but we can still flag non-+1 numbers
    phoneNumber && country?.toLowerCase() === 'usa' && !phoneNumber.startsWith('+1')
  );
  const receivedFlag = phoneNumber
    ? Object.entries(COUNTRY_PREFIXES).find(([, pfx]) => phoneNumber.startsWith(pfx))?.[0]
    : null;

  const cancel = useMutation({
    mutationFn: () => apiCall<null>({ method: 'POST', url: `/orders/${id}/cancel` }),
    onSuccess: () => {
      toast.success('Number cancelled. Wallet refunded.');
      qc.invalidateQueries({ queryKey: ['order', id] });
      qc.invalidateQueries({ queryKey: ['orders'] });
      qc.invalidateQueries({ queryKey: ['wallet'] });
    },
    onError: (e) => toast.error((e as Error).message ?? 'Could not cancel.'),
  });

  function copyPhone() {
    if (!phoneNumber) return;
    navigator.clipboard.writeText(phoneNumber);
    setCopied(true);
    toast.success('Phone number copied!');
    setTimeout(() => setCopied(false), 2000);
  }

  function copyCode() {
    if (!smsCode) return;
    navigator.clipboard.writeText(smsCode);
    setCodeCopied(true);
    toast.success('Code copied!');
    setTimeout(() => setCodeCopied(false), 2000);
  }

  if (order.isLoading) {
    return (
      <div className="max-w-2xl space-y-4">
        <div className="h-8 w-48 bg-ink-100 dark:bg-ink-800 rounded animate-pulse" />
        <div className="card-pad space-y-4">
          {[1,2,3].map((i) => (
            <div key={i} className="h-12 bg-ink-100 dark:bg-ink-800 rounded animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  if (!o) {
    return (
      <div className="card-pad max-w-2xl text-center">
        <XCircle className="h-12 w-12 text-rose-600 mx-auto mb-3" />
        <p className="font-medium dark:text-white">Order not found</p>
        <button onClick={() => navigate('/services')} className="btn-outline mt-4">Back to services</button>
      </div>
    );
  }

  return (
    <div className="space-y-5 max-w-2xl" onClick={unlockAudio}>
      <button onClick={() => (window.history.state?.idx > 0 ? navigate(-1) : navigate('/services'))} className="btn-ghost -ml-2 text-sm">
        <ArrowLeft className="h-4 w-4" /> Back
      </button>

      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-ink-950 dark:text-white">
            {o.service?.name ?? 'Order'}
          </h1>
          {/* Show which service was purchased */}
          {serviceName && (
            <div className="flex items-center gap-2 mt-1">
              <span className="badge-muted capitalize">{serviceName}</span>
              {country && <span className="badge-muted capitalize">{country}</span>}
            </div>
          )}
          <p className="text-sm text-ink-500 dark:text-ink-400 mt-1">{formatDate(o.created_at)}</p>
        </div>
        <StatusBadge status={o.status} />
      </div>

      {/* Bill result: electricity token, units, meter */}
      {o.service?.category === 'utility' && (
        <BillDetails order={o} delivery={delivery} request={request} />
      )}

      {/* Virtual number card */}
      {isVirtualNumber && phoneNumber && (
        <div className={clsx(
          'rounded-3xl p-6 border-2',
          isRefunded
            ? 'bg-ink-50 border-ink-200'
            : 'bg-white border-iris-200',
        )}>
          {/* Country mismatch warning */}
          {countryMismatch && !isRefunded && (
            <div className="flex items-start gap-2 mb-4 p-3 rounded-lg bg-amber-500/15 border border-amber-500/30 text-amber-700 text-xs">
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-amber-700" />
              <span>
                You selected <span className="font-semibold capitalize">{country}</span> but received a{' '}
                <span className="font-semibold capitalize">{receivedFlag ?? 'different country'}</span> number.
                This may not work for the app you're trying to verify. Consider cancelling for a refund.
              </span>
            </div>
          )}
          {/* Phone number */}
          <div className="flex items-center gap-3 mb-4">
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-iris-100">
              <Phone className="h-5 w-5 text-iris-600" />
            </div>
            <div>
              <div className="text-xs text-ink-500 uppercase tracking-wide">Your number</div>
              <div className="text-2xl font-mono font-semibold text-ink-950 tracking-wide">{phoneNumber}</div>
            </div>
            <button onClick={copyPhone}
              className={clsx(
                'ml-auto p-2.5 rounded-lg transition',
                copied ? 'bg-brand-300 text-ink-950' : 'bg-ink-100 text-ink-700 hover:bg-ink-200',
              )}>
              {copied ? <CheckCircle2 className="h-5 w-5" /> : <Copy className="h-5 w-5" />}
            </button>
          </div>

          {/* Timer — STR only */}
          {!smsCode && !isRefunded && !isLtrPvadeals && (
            <div className={clsx(
              'flex items-center gap-2 text-sm rounded-lg px-3 py-2 mb-4',
              isExpired   ? 'bg-rose-50 text-rose-600'
              : urgentTime ? 'bg-amber-500/20 text-amber-700'
              : 'bg-ink-50 text-ink-700',
            )}>
              <Clock className={clsx('h-4 w-4 shrink-0', (urgentTime || isExpired) && 'animate-pulse')} />
              {isExpired ? (
                <span>Time expired, cancel for a full refund</span>
              ) : (
                <span>
                  {urgentTime ? 'Expiring soon, ' : 'Time remaining: '}
                  <span className="font-mono font-semibold">
                    {String(mins).padStart(2, '0')}:{String(secs).padStart(2, '0')}
                  </span>
                </span>
              )}
            </div>
          )}

          {/* LTR expiry notice */}
          {isLtrPvadeals && !isRefunded && (
            <div className="flex items-center gap-2 text-sm rounded-lg px-3 py-2 mb-4 bg-ink-50 text-ink-700">
              <Clock className="h-4 w-4 shrink-0" />
              <span>LTR rental, expires {ltrExpiresAt ? formatDate(ltrExpiresAt) : 'at end of rental period'}</span>
            </div>
          )}

          {/* SMS Code box */}
          <div className={clsx(
            'rounded-lg border-2 p-4',
            smsCode
              ? 'border-brand-400 bg-brand-100'
              : 'border-dashed border-ink-200',
          )}>
            {smsCode ? (
              <div>
                <div className="flex items-center gap-2 text-brand-800 text-xs uppercase tracking-wide mb-2">
                  <CheckCircle2 className="h-3.5 w-3.5" /> Verification code received
                </div>
                <div className="flex items-center justify-between gap-4">
                  <div className="text-4xl font-mono font-bold text-ink-950 tracking-[0.2em]">{smsCode}</div>
                  <button onClick={copyCode}
                    className={clsx(
                      'p-2.5 rounded-lg transition',
                      codeCopied ? 'bg-brand-300 text-ink-950' : 'bg-ink-100 text-ink-700 hover:bg-ink-200',
                    )}>
                    {codeCopied ? <CheckCircle2 className="h-5 w-5" /> : <Copy className="h-5 w-5" />}
                  </button>
                </div>
                {smsText && <p className="mt-2 text-xs text-ink-600 break-words">{smsText}</p>}
              </div>
            ) : smsText ? (
              <div>
                <div className="flex items-center gap-2 text-ink-700 text-xs uppercase tracking-wide mb-2">
                  <CheckCircle2 className="h-3.5 w-3.5" /> Message received
                </div>
                <p className="text-sm text-ink-900 break-words">{smsText}</p>
              </div>
            ) : isRefunded ? (
              <div className="text-center py-2">
                <XCircle className="h-8 w-8 text-rose-600 mx-auto mb-2" />
                <p className="text-ink-700 text-sm">Number cancelled, wallet refunded</p>
              </div>
            ) : (
              <div className="text-center py-3">
                <div className="flex items-center justify-center gap-2 text-ink-500 mb-2">
                  <RefreshCw className="h-4 w-4 animate-spin" />
                  <span className="text-sm">Waiting for SMS code…</span>
                </div>
                <p className="text-xs text-ink-500">
                  Use the number above to request your verification code. It will appear here automatically.
                </p>
              </div>
            )}
          </div>

          {/* Actions */}
          {!smsCode && !smsText && !isRefunded && (
            <div className="flex items-center gap-3 mt-4">
              <button
                onClick={async () => {
                  try {
                    const res = await apiCall<{ code: string | null }>({
                      method: 'POST',
                      url: `/orders/${id}/fetch-code`,
                    });
                    if (res.code) {
                      celebrate('code');
                      toast.success('Code received!');
                      qc.invalidateQueries({ queryKey: ['order', id] });
                      qc.invalidateQueries({ queryKey: ['orders'] });
                    } else {
                      toast('No code yet. Keep waiting…', { icon: '' });
                    }
                  } catch (e) {
                    toast.error((e as Error).message ?? 'Could not check for code.');
                  }
                }}
                className={clsx('btn-outline text-sm border-ink-700 text-ink-700 hover:bg-ink-100', isLtrPvadeals ? 'w-full' : 'flex-1')}
              >
                <RefreshCw className="h-4 w-4" />
                Check for code
              </button>
              {(!isLtrPvadeals || ltrAllowFlag) && (
                <button
                  onClick={() => {
                    if (confirm('Cancel this number? You will receive a full refund.')) {
                      cancel.mutate();
                    }
                  }}
                  disabled={cancel.isPending}
                  className="btn flex-1 text-sm border border-rose-800 bg-rose-950/40 text-rose-600 hover:bg-rose-950/80"
                >
                  <XCircle className="h-4 w-4" />
                  {cancel.isPending ? 'Cancelling…' : 'Cancel & refund'}
                </button>
              )}
            </div>
          )}

          {!smsCode && !isRefunded && (
            <div className="mt-4 flex items-start gap-2 text-xs text-ink-500">
              <Shield className="h-3.5 w-3.5 mt-0.5 shrink-0 text-brand-500" />
              {isLtrPvadeals && !ltrAllowFlag ? (
                <span>
                  Enter this number on the platform you're verifying. Codes appear here automatically.
                  LTR numbers cannot be cancelled, they are active until expiry.
                </span>
              ) : (
                <span>
                  Enter this number on the platform you're verifying. The SMS code appears above automatically.
                  If no code arrives within 10 minutes, cancel for a full refund.
                </span>
              )}
            </div>
          )}
        </div>
      )}

      {/* Order summary */}
      <div className="card-pad">
        <h2 className="font-semibold dark:text-white mb-4">Order summary</h2>
        <div className="space-y-3 text-sm">
          <Row label="Reference"    value={o.id} mono />
          <Row label="Service"      value={o.service?.name ?? '—'} />
          {serviceName && <Row label="For"       value={<span className="capitalize">{serviceName}</span>} />}
          {country     && <Row label="Country"   value={<span className="capitalize">{country}</span>} />}
          <Row label="Amount"       value={formatMoney(o.amount_minor, o.currency)} />
          <Row label="Status"       value={<StatusBadge status={o.status} />} />
          {o.provisioned_at && <Row label="Provisioned" value={formatDate(o.provisioned_at)} />}
          {o.refunded_at    && <Row label="Refunded"    value={formatDate(o.refunded_at)} />}
          {o.failure_reason && (
            <div className="flex items-start gap-2 mt-2 p-3 rounded-lg bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900">
              <AlertTriangle className="h-4 w-4 text-rose-500 shrink-0 mt-0.5" />
              <p className="text-xs text-rose-700 dark:text-rose-300">{o.failure_reason}</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function Row({ label, value, mono }: { label: string; value: React.ReactNode; mono?: boolean }) {
  return (
    <div className="flex items-start justify-between gap-4">
      <span className="text-ink-500 dark:text-ink-400 shrink-0">{label}</span>
      <span className={clsx('text-right text-ink-900 dark:text-ink-100', mono && 'font-mono text-xs break-all')}>
        {value}
      </span>
    </div>
  );
}


function formatToken(t: string): string {
  const digits = t.replace(/\s+/g, '');
  return /^\d{16,24}$/.test(digits) ? digits.replace(/(\d{4})(?=\d)/g, '$1 ') : t;
}

function BillDetails({ order, delivery, request }: {
  order: ServiceOrder;
  delivery: Record<string, unknown> | null;
  request: Record<string, unknown> | null;
}) {
  const [copied, setCopied] = useState(false);
  const [otherEmail, setOtherEmail] = useState('');
  const [showOther, setShowOther]   = useState(false);
  const emailReceipt = useMutation({
    mutationFn: (email?: string) => apiCall<{ sent_to: string[] }>({
      method: 'POST', url: `/orders/${order.id}/email-receipt`, data: email ? { email } : {},
    }),
    onSuccess: (d) => { toast.success(`Receipt sent to ${d.sent_to.join(', ')}`); setOtherEmail(''); setShowOther(false); },
    onError: (e) => toast.error((e as Error).message),
  });
  const validOther = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(otherEmail.trim());
  const token     = (delivery?.token as string | null) ?? null;
  const units     = delivery?.units as string | number | null;
  const reference = delivery?.reference as string | null;
  const isPower   = order.service?.code === 'utility_electricity';
  const rows: [string, string | null | undefined][] = [
    ['Meter number',  request?.meter_number as string | undefined],
    ['Meter type',    request?.meter_type as string | undefined],
    ['Smartcard',     request?.smartcard_number as string | undefined],
    ['Phone number',  request?.phone_number as string | undefined],
    ['Provider',      request?.network as string | undefined],
    ['Units',         units != null && units !== '' ? String(units) : null],
    ['Reference',     reference],
  ];

  function copy() {
    if (!token) return;
    navigator.clipboard.writeText(token.replace(/\s+/g, ''));
    setCopied(true);
    toast.success('Token copied');
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <div className="rounded-3xl p-6 border-2 bg-white border-iris-200 space-y-4">
      {isPower && (
        token ? (
          <div className="rounded-2xl bg-brand-100 border-2 border-brand-400 p-4">
            <div className="flex items-center gap-2 text-xs uppercase tracking-wide text-ink-600 mb-2">
              <Zap className="h-4 w-4" /> Electricity token
            </div>
            <div className="flex items-center gap-3">
              <div className="text-2xl sm:text-3xl font-mono font-semibold text-ink-950 tracking-wider break-all select-all">
                {formatToken(token)}
              </div>
              <button onClick={copy} aria-label="Copy token"
                className={clsx('ml-auto p-2.5 rounded-lg transition shrink-0',
                  copied ? 'bg-brand-300 text-ink-950' : 'bg-white text-ink-700 hover:bg-ink-100')}>
                {copied ? <CheckCircle2 className="h-5 w-5" /> : <Copy className="h-5 w-5" />}
              </button>
            </div>
            <p className="text-xs text-ink-600 mt-2">Enter this token on your meter keypad.</p>
          </div>
        ) : order.status === 'completed' && request?.meter_type !== 'postpaid' ? (
          <div className="rounded-2xl border-2 border-dashed border-ink-200 p-4 text-sm text-ink-600">
            Your payment went through, but the token has not arrived from the electricity company yet.
            It usually comes within a few minutes; if it doesn't, contact support with the reference below.
          </div>
        ) : null
      )}
      <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3 text-sm">
        {rows.filter(([, v]) => v).map(([k, v]) => (
          <div key={k}>
            <dt className="text-xs text-ink-500 uppercase tracking-wide">{k}</dt>
            <dd className={clsx('font-medium text-ink-900 break-all', (k === 'Meter type' || k === 'Provider') && 'capitalize')}>{v}</dd>
          </div>
        ))}
        <div>
          <dt className="text-xs text-ink-500 uppercase tracking-wide">Amount</dt>
          <dd className="font-medium text-ink-900">{formatMoney(order.amount_minor, order.currency)}</dd>
        </div>
      </dl>
      {order.status === 'completed' && (
        <div className="border-t border-ink-100 pt-4 space-y-3">
          <div className="flex flex-wrap gap-2">
            <button onClick={() => emailReceipt.mutate(undefined)} disabled={emailReceipt.isPending} className="btn-outline text-sm">
              <Mail className="h-4 w-4" /> {emailReceipt.isPending ? 'Sending…' : 'Email me this receipt'}
            </button>
            <button onClick={() => setShowOther((v) => !v)} className="btn-ghost text-sm">
              Send to another email
            </button>
          </div>
          {showOther && (
            <form className="flex flex-col sm:flex-row gap-2"
              onSubmit={(e) => { e.preventDefault(); if (validOther) emailReceipt.mutate(otherEmail.trim()); }}>
              <input type="email" inputMode="email" className="input flex-1" placeholder="name@example.com"
                value={otherEmail} onChange={(e) => setOtherEmail(e.target.value)} aria-label="Email address" />
              <button type="submit" disabled={!validOther || emailReceipt.isPending} className="btn-brand text-sm">Send</button>
            </form>
          )}
        </div>
      )}
    </div>
  );
}
