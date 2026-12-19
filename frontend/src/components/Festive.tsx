import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { X } from 'lucide-react';

/**
 * Seasonal touches. Everything here switches itself on and off by date, so
 * nothing has to be removed after the holidays.
 *   1 Dec – 26 Dec  → Christmas
 *   27 Dec – 6 Jan  → New Year
 */
export type Season = 'christmas' | 'newyear' | null;

export function currentSeason(d = new Date()): Season {
  const m = d.getMonth();
  const day = d.getDate();
  if (m === 11 && day <= 26) return 'christmas';
  if ((m === 11 && day >= 27) || (m === 0 && day <= 6)) return 'newyear';
  return null;
}

function seasonYear(d = new Date()) {
  return d.getMonth() === 11 ? d.getFullYear() + 1 : d.getFullYear();
}

/** Greeting for the dashboard header, or null to keep the normal one. */
export function festiveGreeting(d = new Date()): string | null {
  const m = d.getMonth();
  const day = d.getDate();
  if (m === 11 && day >= 24 && day <= 26) return 'Merry Christmas';
  if ((m === 11 && day === 31) || (m === 0 && day <= 2)) return 'Happy New Year';
  return null;
}

export function festiveSubtitle(d = new Date()): string | null {
  const s = currentSeason(d);
  if (s === 'christmas') return 'Season’s greetings from all of us at C-codit.';
  if (s === 'newyear') return `Wishing you a great ${seasonYear(d)} from all of us at C-codit.`;
  return null;
}

/** A thin, dismissible ribbon. Dismissal is remembered for the season. */
export function FestiveRibbon({ variant = 'app' }: { variant?: 'app' | 'site' }) {
  const season = currentSeason();
  const key = season ? `ccodit_festive_${season}_${seasonYear()}` : '';
  const [hidden, setHidden] = useState(() => {
    try { return !key || localStorage.getItem(key) === '1'; } catch { return false; }
  });
  if (!season || hidden) return null;

  const close = () => {
    try { localStorage.setItem(key, '1'); } catch { /* private mode */ }
    setHidden(true);
  };

  const text = season === 'christmas'
    ? <>Merry Christmas from C-codit. Keep family and friends connected this season with <Link to="/services/utility" className="font-semibold underline underline-offset-2">airtime and data</Link>.</>
    : <>Happy New Year from C-codit. Thank you for being with us. Here’s to a great {seasonYear()}.</>;

  return (
    <div
      role="note"
      className={[
        'festive-ribbon relative flex items-center gap-3 overflow-hidden text-sm text-white',
        season === 'christmas' ? 'bg-[#b3261e]' : 'bg-iris-700',
        variant === 'site' ? 'rounded-2xl px-4 py-2.5' : 'rounded-2xl px-4 py-3 mb-6',
      ].join(' ')}
    >
      <Ornament season={season} />
      <p className="relative min-w-0 flex-1 leading-snug">{text}</p>
      <button onClick={close} aria-label="Dismiss" className="relative shrink-0 rounded-full p-1 text-white/80 hover:bg-white/15 hover:text-white">
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}

function Ornament({ season }: { season: Exclude<Season, null> }) {
  if (season === 'newyear') {
    return (
      <svg viewBox="0 0 24 24" className="relative h-5 w-5 shrink-0" aria-hidden>
        <path d="M12 2l1.8 5.4L19 9l-5.2 1.6L12 16l-1.8-5.4L5 9l5.2-1.6z" fill="#cdff57" />
        <circle cx="19" cy="18" r="1.6" fill="#fff" /><circle cx="5" cy="19" r="1.1" fill="#fff" />
      </svg>
    );
  }
  // Simple bauble: cap, loop and a ball with a highlight.
  return (
    <svg viewBox="0 0 24 24" className="relative h-5 w-5 shrink-0" aria-hidden>
      <path d="M12 1.5c-1.2 0-1.6 1.6-.6 2.2" stroke="#fff" strokeWidth="1.3" fill="none" strokeLinecap="round" />
      <rect x="9.8" y="3.6" width="4.4" height="2.6" rx=".6" fill="#f4c542" />
      <circle cx="12" cy="14.2" r="8" fill="#cdff57" />
      <path d="M4.6 12.6c2.4 1.4 12.4 1.4 14.8 0" stroke="#7fb208" strokeWidth="1.4" fill="none" />
      <circle cx="9" cy="10.8" r="1.6" fill="#fff" opacity=".85" />
    </svg>
  );
}

/**
 * Light snowfall that sits over a positioned parent. Pure CSS; static
 * for users who prefer reduced motion. Renders nothing out of season.
 */
export function Snowfall({ count = 26, className = '', fall }: { count?: number; className?: string; fall?: number }) {
  const season = currentSeason();
  const flakes = useMemo(() => Array.from({ length: count }, (_, i) => {
    // Deterministic spread so it looks the same on every render.
    const r = (n: number) => ((Math.sin(i * 9301 + n * 49297) + 1) / 2);
    return {
      left: `${(r(1) * 100).toFixed(2)}%`,
      size: 4 + Math.round(r(2) * 5),
      delay: `${(-r(3) * 14).toFixed(2)}s`,
      duration: `${(9 + r(4) * 9).toFixed(2)}s`,
      drift: `${Math.round((r(5) - 0.5) * 60)}px`,
      opacity: (0.45 + r(6) * 0.5).toFixed(2),
    };
  }), [count]);
  if (season !== 'christmas') return null;

  return (
    <div className={`pointer-events-none absolute inset-0 overflow-hidden ${className}`} style={fall ? { ['--fall' as string]: `${fall}px` } : undefined} aria-hidden>
      {flakes.map((f, i) => (
        <span
          key={i}
          className="snowflake"
          style={{
            left: f.left, width: f.size, height: f.size, opacity: Number(f.opacity),
            animationDelay: f.delay, animationDuration: f.duration,
            ['--drift' as string]: f.drift,
          }}
        />
      ))}
    </div>
  );
}
