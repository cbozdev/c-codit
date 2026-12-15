import { useEffect, useRef } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { apiCall } from '@/lib/api';
import { formatMoney } from '@/lib/format';
import type { Wallet } from '@/types/api';

type Notif = { id: number; title: string; body: string | null; read: boolean };
type NotifData = { items: Notif[]; unread: number };

/**
 * Keeps the signed-in app live without a reload:
 * - re-checks the wallet every 20 s (and whenever the tab regains focus) and
 *   announces any incoming funds, refreshing the activity lists with it;
 * - pops up newly arrived notifications (orders, payments, security alerts).
 * Renders nothing.
 */
export default function LiveUpdates() {
  const qc = useQueryClient();

  const wallet = useQuery({
    queryKey: ['wallet'],
    queryFn: () => apiCall<Wallet>({ url: '/wallet' }),
    refetchInterval: 20_000,
    refetchOnWindowFocus: true,
  });

  const lastBalance = useRef<number | null>(null);
  useEffect(() => {
    const now = wallet.data?.balance_minor;
    if (now == null) return;
    const before = lastBalance.current;
    lastBalance.current = now;
    if (before == null || now === before) return;
    qc.invalidateQueries({ queryKey: ['transactions'] });
    qc.invalidateQueries({ queryKey: ['orders'] });
    if (now > before) {
      toast.success(`${formatMoney(now - before, wallet.data?.currency ?? 'USD')} added to your wallet`, { id: 'funds-in', duration: 6000 });
    }
  }, [wallet.data?.balance_minor, wallet.data?.currency, qc]);

  const notifs = useQuery<NotifData>({
    queryKey: ['notifications'],
    queryFn: () => apiCall<NotifData>({ method: 'GET', url: '/notifications' }),
    refetchInterval: 30_000,
    refetchOnWindowFocus: true,
    staleTime: 15_000,
  });

  const seen = useRef<Set<number> | null>(null);
  useEffect(() => {
    const items = notifs.data?.items;
    if (!items) return;
    if (seen.current === null) {           // first load: remember what is already there, announce nothing
      seen.current = new Set(items.map((n) => n.id));
      return;
    }
    const fresh = items.filter((n) => !n.read && !seen.current!.has(n.id));
    fresh.forEach((n) => seen.current!.add(n.id));
    fresh.slice(0, 3).forEach((n) => toast(n.body ? `${n.title}\n${n.body}` : n.title, { id: `n-${n.id}`, duration: 7000 }));
  }, [notifs.data]);

  return null;
}
