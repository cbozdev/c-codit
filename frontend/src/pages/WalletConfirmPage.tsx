import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { motion } from 'framer-motion';
import { apiCall } from '@/lib/api';
import { formatMoney } from '@/lib/format';
import { MoneyCounter } from '@/components/motion';
import { openLiveChat } from '@/lib/support';
import type { Wallet } from '@/types/api';
import { CheckCircle2, Clock } from 'lucide-react';
import { celebrate } from '@/lib/celebrate';

const SLOW_AFTER_MS = 3 * 60_000;

/**
 * Landing page after the payment provider's checkout. Watches the wallet every
 * few seconds and only shows success once the balance has actually gone up.
 */
export default function WalletConfirmPage() {
  const wallet = useQuery({
    queryKey: ['wallet'],
    queryFn: () => apiCall<Wallet>({ url: '/wallet' }),
    refetchInterval: 4_000,
  });

  const start = useRef<number | null>(null);
  const [slow, setSlow] = useState(false);
  useEffect(() => { const t = setTimeout(() => setSlow(true), SLOW_AFTER_MS); return () => clearTimeout(t); }, []);

  const balance = wallet.data?.balance_minor;
  if (balance != null && start.current == null) start.current = balance;
  const credited = balance != null && start.current != null && balance > start.current;
  const currency = wallet.data?.currency ?? 'USD';
  const cheered = useRef(false);
  useEffect(() => {
    if (credited && !cheered.current) { cheered.current = true; celebrate('funds'); }
  }, [credited]);

  return (
    <div className="max-w-lg mx-auto mt-10">
      <div className="card p-8 text-center">
        <div className="flex justify-center">
          {credited ? (
            <motion.span initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: 'spring', stiffness: 260, damping: 18 }}
              className="flex h-16 w-16 items-center justify-center rounded-full bg-marker">
              <CheckCircle2 className="h-8 w-8 text-ink-950" />
            </motion.span>
          ) : (
            <span className="relative flex h-16 w-16 items-center justify-center">
              <span className="absolute inset-0 animate-ping rounded-full bg-brand-400/30" />
              <span className="relative flex h-16 w-16 items-center justify-center rounded-full bg-iris-600">
                <Clock className="h-7 w-7 text-white" />
              </span>
            </span>
          )}
        </div>

        <h1 className="mt-6 font-display text-3xl font-semibold text-ink-950 dark:text-white">
          {credited ? 'Payment received' : 'Confirming your payment'}
        </h1>
        <p className="mt-2 text-sm text-ink-600 dark:text-ink-400">
          {credited
            ? `${formatMoney((balance ?? 0) - (start.current ?? 0), currency)} has been added to your wallet.`
            : 'We are checking with the payment provider. This page updates by itself, so you can leave it open.'}
        </p>

        <div className="mt-7 rounded-md bg-paper px-4 py-4 dark:bg-ink-950">
          <div className="text-xs font-medium text-ink-500">Wallet balance</div>
          <div className="mt-1 font-display text-4xl font-semibold text-ink-950 dark:text-white">
            <MoneyCounter minor={balance ?? 0} currency={currency} />
          </div>
        </div>

        {!credited && slow && (
          <p className="mt-5 text-sm text-ink-600 dark:text-ink-400">
            Taking longer than usual? Crypto payments can need several network confirmations.
            If your card was charged and nothing shows within 30 minutes,{' '}
            <button onClick={openLiveChat} className="font-semibold text-ink-950 underline dark:text-white">contact support</button>.
          </p>
        )}

        <div className="mt-8 flex flex-col sm:flex-row gap-3 justify-center">
          {credited
            ? <Link to="/services" className="btn-primary">Start buying</Link>
            : <Link to="/wallet" className="btn-outline">Back to wallet</Link>}
          <Link to="/transactions" className="btn-outline">View transactions</Link>
        </div>
      </div>
    </div>
  );
}
