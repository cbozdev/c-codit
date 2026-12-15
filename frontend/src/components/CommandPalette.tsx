import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Command } from 'cmdk';
import { motion } from 'framer-motion';
import {
  LayoutDashboard, Wallet, ListOrdered, LayoutGrid, Smartphone, CalendarClock, Globe,
  Zap, Gift, User, Shield, LifeBuoy, LogOut, Plus, Search, CornerDownLeft,
} from 'lucide-react';
import { useAuth } from '@/context/auth';
import { openLiveChat } from '@/lib/support';

type Entry = { label: string; hint?: string; icon: React.ComponentType<{ className?: string }>; run: () => void; keywords?: string[] };

export const openCommandPalette = () => window.dispatchEvent(new Event('open-command-palette'));

export default function CommandPalette() {
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  const { user, logout } = useAuth();
  const isAdmin = user?.roles?.includes('admin');

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setOpen((o) => !o); }
      if (e.key === 'Escape') setOpen(false);
    };
    const onOpen = () => setOpen(true);
    window.addEventListener('keydown', onKey);
    window.addEventListener('open-command-palette', onOpen);
    return () => { window.removeEventListener('keydown', onKey); window.removeEventListener('open-command-palette', onOpen); };
  }, []);

  const go = (to: string) => () => navigate(to);

  const groups: { heading: string; items: Entry[] }[] = [
    {
      heading: 'Quick actions',
      items: [
        { label: 'Add funds', hint: 'Card, bank or crypto', icon: Plus, run: go('/wallet'), keywords: ['top up', 'deposit', 'fund', 'pay', 'wallet'] },
        { label: 'Get a number', hint: 'One-time SMS code', icon: Smartphone, run: go('/str-numbers'), keywords: ['sms', 'otp', 'whatsapp', 'telegram', 'verification'] },
        { label: 'Rent a number', hint: 'Keep it for longer', icon: CalendarClock, run: go('/ltr-numbers'), keywords: ['ltr', 'rental', 'long term'] },
        { label: 'Buy a proxy', icon: Globe, run: go('/proxy'), keywords: ['ip', 'socks', 'residential'] },
        { label: 'Buy airtime', icon: Zap, run: go('/services/utility'), keywords: ['recharge', 'top up', 'mtn', 'glo', 'airtel', '9mobile'] },
      ],
    },
    {
      heading: 'Go to',
      items: [
        { label: 'Dashboard', icon: LayoutDashboard, run: go('/dashboard'), keywords: ['home'] },
        { label: 'Wallet', icon: Wallet, run: go('/wallet'), keywords: ['balance'] },
        { label: 'Transactions', icon: ListOrdered, run: go('/transactions'), keywords: ['history', 'activity', 'receipts'] },
        { label: 'All services', icon: LayoutGrid, run: go('/services') },
        { label: 'Refer & earn', icon: Gift, run: go('/referral'), keywords: ['invite', 'bonus'] },
        { label: 'Profile & security', icon: User, run: go('/profile'), keywords: ['password', '2fa', 'two-factor', 'account'] },
        ...(isAdmin ? [{ label: 'Admin', icon: Shield, run: go('/admin'), keywords: ['users', 'metrics'] }] : []),
      ],
    },
    {
      heading: 'Other',
      items: [
        { label: 'Talk to support', icon: LifeBuoy, run: openLiveChat, keywords: ['help', 'chat'] },
        { label: 'Sign out', icon: LogOut, run: async () => { await logout(); navigate('/login', { replace: true }); }, keywords: ['logout'] },
      ],
    },
  ];

  return (
    // Opens with a short animation and closes instantly, so it never depends on an
    // exit animation finishing (browsers pause animations in hidden windows).
    open ? (
        <motion.div className="fixed inset-0 z-[70] flex items-start justify-center px-4 pt-[12vh]"
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.12 }}>
          <div className="absolute inset-0 bg-ink-950/40 backdrop-blur-sm" onClick={() => setOpen(false)} />
          <motion.div
            initial={{ y: -8, scale: 0.98 }} animate={{ y: 0, scale: 1 }} transition={{ duration: 0.16 }}
            className="relative w-full max-w-xl overflow-hidden rounded-3xl border border-ink-100 bg-white shadow-lift">
            <Command label="Search C-codit" loop
              filter={(value, search, keywords) => {
                const q = search.trim().toLowerCase();
                if (!q) return 1;
                const v = value.toLowerCase();
                if (v.startsWith(q)) return 1;
                if (v.includes(q)) return 0.8;
                if (keywords?.some((k) => k.toLowerCase().includes(q))) return 0.5;
                return 0;
              }}>
              <div className="flex items-center gap-3 border-b border-ink-100 px-4">
                <Search className="h-4 w-4 text-ink-500" />
                <Command.Input autoFocus placeholder="Search pages and actions…"
                  className="h-14 flex-1 bg-transparent text-base text-ink-950 outline-none placeholder:text-ink-500 dark:text-white" />
                <kbd className="kbd">Esc</kbd>
              </div>
              <Command.List className="max-h-[55vh] overflow-y-auto p-2">
                <Command.Empty className="px-3 py-8 text-center text-sm text-ink-500">Nothing matches that.</Command.Empty>
                {groups.map((g) => (
                  <Command.Group key={g.heading} heading={g.heading}
                    className="[&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:pb-1 [&_[cmdk-group-heading]]:pt-3 [&_[cmdk-group-heading]]:text-[10.5px] [&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:tracking-[0.14em] [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:text-ink-600">
                    {g.items.map(({ label, hint, icon: Icon, run, keywords }) => (
                      <Command.Item key={label} value={label} keywords={keywords}
                        onSelect={() => { setOpen(false); run(); }}
                        className="group flex cursor-pointer items-center gap-3 rounded-xl px-3 py-2.5 text-sm text-ink-800 transition-colors data-[selected=true]:bg-iris-50 data-[selected=true]:text-iris-700">
                        <Icon className="h-4 w-4 text-ink-500 group-data-[selected=true]:text-iris-600" />
                        <span className="font-medium">{label}</span>
                        {hint && <span className="text-xs text-ink-500">{hint}</span>}
                        <CornerDownLeft className="ml-auto h-3.5 w-3.5 opacity-0 group-data-[selected=true]:opacity-60" />
                      </Command.Item>
                    ))}
                  </Command.Group>
                ))}
              </Command.List>
            </Command>
          </motion.div>
        </motion.div>
    ) : null
  );
}
