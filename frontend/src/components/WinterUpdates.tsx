import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Zap, Mail, Smartphone, Bell, X, ArrowRight } from 'lucide-react';
import { Snowfall, currentSeason } from '@/components/Festive';

/**
 * "What's new this winter": a seasonal panel for the landing page and the
 * dashboard. Only shows during the festive season (see Festive.tsx).
 */
const UPDATES = [
  {
    icon: Zap,
    title: 'Electricity tokens, always at hand',
    text: 'Open any electricity purchase from your activity to see and copy the token, any time.',
    to: '/transactions', cta: 'See activity',
  },
  {
    icon: Mail,
    title: 'Receipts in your inbox',
    text: 'Bill receipts, token included, are emailed to you. Send a copy to family in one tap.',
    to: '/services/utility', cta: 'Buy power',
  },
  {
    icon: Smartphone,
    title: 'Popular apps first',
    text: 'Numbers for WhatsApp, Telegram and other favourites now sit at the top of the list.',
    to: '/str-numbers', cta: 'Get a number',
  },
  {
    icon: Bell,
    title: 'News in your bell',
    text: 'Service updates and announcements now arrive in the notification bell.',
    to: '/dashboard', cta: null,
  },
] as const;

export default function WinterUpdates({ variant }: { variant: 'landing' | 'dashboard' }) {
  const season = currentSeason();
  const key = `ccodit_winter_updates_${new Date().getMonth() === 11 ? new Date().getFullYear() : new Date().getFullYear() - 1}`;
  const [hidden, setHidden] = useState(() => {
    if (variant !== 'dashboard') return false;
    try { return localStorage.getItem(key) === '1'; } catch { return false; }
  });
  if (!season || hidden) return null;

  const dismiss = () => {
    try { localStorage.setItem(key, '1'); } catch { /* private mode */ }
    setHidden(true);
  };

  const landing = variant === 'landing';

  const panel = (
    <div className="winter-panel relative overflow-hidden rounded-[2rem] text-white">
      <Snowfall count={landing ? 40 : 24} />
      <div className="relative p-6 sm:p-8 lg:p-10">
        <div className="flex items-start justify-between gap-4">
          <div>
            <span className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-xs font-semibold tracking-wide text-brand-300 ring-1 ring-white/15">
              <SnowflakeIcon className="h-3.5 w-3.5" /> Winter updates
            </span>
            <h2 className={`mt-4 font-display font-bold leading-tight ${landing ? 'text-3xl sm:text-4xl' : 'text-2xl'}`}>
              {season === 'christmas' ? 'New this Christmas at C-codit' : 'New this season at C-codit'}
            </h2>
            {landing && (
              <p className="mt-2 max-w-xl text-white/70">
                A few improvements we shipped for the holidays, so topping up and staying connected is easier.
              </p>
            )}
          </div>
          {!landing && (
            <button onClick={dismiss} aria-label="Hide winter updates" className="shrink-0 rounded-full p-1.5 text-white/70 hover:bg-white/10 hover:text-white">
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        <div className={`winter-row mt-6 grid gap-3 sm:grid-cols-2 ${landing ? 'lg:grid-cols-4 lg:gap-4' : 'xl:grid-cols-4'}`}>
          {UPDATES.map(({ icon: Icon, title, text, to, cta }) => (
            <div key={title} className="flex flex-col rounded-2xl bg-white/[0.07] p-4 ring-1 ring-white/10 backdrop-blur-sm transition hover:bg-white/[0.11]">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-300 text-ink-950">
                <Icon className="h-4 w-4" />
              </div>
              <p className="mt-3 font-semibold leading-snug">{title}</p>
              <p className="mt-1 flex-1 text-sm leading-relaxed text-white/70">{text}</p>
              {cta && !landing && (
                <Link to={to} className="mt-3 inline-flex items-center gap-1 text-sm font-semibold text-brand-300 hover:underline">
                  {cta} <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              )}
            </div>
          ))}
        </div>

        {landing && (
          <Link to="/register" className="btn-brand mt-7 inline-flex px-6 py-3">
            Try it free <ArrowRight className="h-4 w-4" />
          </Link>
        )}
      </div>
    </div>
  );

  return landing ? <section className="py-10 sm:py-14"><div className="site-container">{panel}</div></section> : panel;
}

function SnowflakeIcon({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
      <path d="M12 2v20M4.9 6.5l14.2 11M4.9 17.5l14.2-11" />
      <path d="M9.5 3.8 12 6l2.5-2.2M9.5 20.2 12 18l2.5 2.2" />
    </svg>
  );
}
