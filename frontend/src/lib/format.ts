import { useCurrency } from '@/context/currency';

function naira(amountNgn: number): string {
  // Whole naira for normal amounts; kobo only for tiny per-unit prices.
  const digits = Math.abs(amountNgn) < 100 ? 2 : 0;
  return '₦' + amountNgn.toLocaleString('en-NG', { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

/** Wallet amount in minor units. Dollars are shown in naira when the ₦ switch is on. */
export function formatMoney(minor: number, currency = 'USD'): string {
  const { display, ngnPerUsd } = useCurrency.getState();
  if (currency === 'USD' && display === 'NGN' && ngnPerUsd) return naira((minor / 100) * ngnPerUsd);
  return formatMoneyExact(minor, currency);
}

/** A dollar price (decimal, e.g. 0.35). Follows the ₦/$ switch like formatMoney. */
export function formatUsd(usd: number, digits = 2): string {
  const { display, ngnPerUsd } = useCurrency.getState();
  if (display === 'NGN' && ngnPerUsd) return naira(usd * ngnPerUsd);
  return '$' + usd.toFixed(digits);
}

/** Always in the stored currency, ignoring the switch (admin screens, ledgers). */
export function formatMoneyExact(minor: number, currency = 'USD'): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(minor / 100);
}

export function formatDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  return d.toLocaleString(undefined, {
    year: 'numeric', month: 'short', day: 'numeric',
    hour: '2-digit', minute: '2-digit',
  });
}

export function relativeTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso).getTime();
  const diffSec = Math.round((d - Date.now()) / 1000);
  const abs = Math.abs(diffSec);
  const rtf = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' });
  if (abs < 60)    return rtf.format(diffSec, 'second');
  if (abs < 3600)  return rtf.format(Math.round(diffSec / 60),   'minute');
  if (abs < 86400) return rtf.format(Math.round(diffSec / 3600), 'hour');
  return rtf.format(Math.round(diffSec / 86400), 'day');
}
