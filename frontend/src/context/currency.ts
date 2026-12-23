import { create } from 'zustand';
import { apiCall } from '@/lib/api';

/**
 * Display currency. The wallet is always kept in US dollars; this only changes how
 * amounts are shown. Naira figures use the same live rate the app charges bills at,
 * so a naira price shown before paying matches what is taken. Remembered per device.
 */
export type DisplayCurrency = 'USD' | 'NGN';
const KEY = 'ccodit_display_currency';

function readPref(): DisplayCurrency {
  try { return localStorage.getItem(KEY) === 'NGN' ? 'NGN' : 'USD'; } catch { return 'USD'; }
}

type CurrencyState = {
  display: DisplayCurrency;
  ngnPerUsd: number | null;
  setDisplay: (d: DisplayCurrency) => void;
  toggle: () => void;
  loadRate: () => Promise<void>;
};

export const useCurrency = create<CurrencyState>((set, get) => ({
  display: readPref(),
  ngnPerUsd: null,
  setDisplay: (d) => {
    try { localStorage.setItem(KEY, d); } catch { /* storage blocked */ }
    set({ display: d });
    if (d === 'NGN' && !get().ngnPerUsd) void get().loadRate();
  },
  toggle: () => get().setDisplay(get().display === 'USD' ? 'NGN' : 'USD'),
  loadRate: async () => {
    try {
      const res = await apiCall<{ ngn_per_usd: number }>({ url: '/fx' });
      const r = Number(res.ngn_per_usd);
      if (r > 0) set({ ngnPerUsd: r });
    } catch { /* keep showing dollars */ }
  },
}));

/** True when amounts should be shown in naira right now (switch on and a rate loaded). */
export function showingNaira(): boolean {
  const s = useCurrency.getState();
  return s.display === 'NGN' && !!s.ngnPerUsd;
}
