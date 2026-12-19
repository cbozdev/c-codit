import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { ArrowRight, Menu, X, Mail, MessageCircle, ShieldCheck } from 'lucide-react';
import { clsx } from 'clsx';
import { Logo } from '@/components/Logo';
import { Reveal } from '@/components/motion';
import { useAuth } from '@/context/auth';
import { ThemeToggle, ThemeSwitch } from '@/components/ThemeToggle';
import { FestiveRibbon } from '@/components/Festive';
import { openLiveChat } from '@/lib/support';

const NAV = [
  { to: '/#services', label: 'Services' },
  { to: '/pricing',   label: 'Pricing' },
  { to: '/about',     label: 'About' },
  { to: '/faq',       label: 'FAQ' },
  { to: '/contact',   label: 'Contact' },
];

function SiteHeader() {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const loc = useLocation();

  useEffect(() => { setOpen(false); }, [loc.pathname, loc.hash]);
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  return (
    <header className="sticky top-0 z-50 px-3 pt-3">
      <div
        className={clsx(
          'mx-auto max-w-7xl rounded-2xl border transition-all duration-300',
          scrolled || open
            ? 'border-ink-100 bg-white/95 shadow-soft backdrop-blur'
            : 'border-transparent bg-transparent',
        )}
      >
        <div className="h-14 px-3 sm:px-4 flex items-center justify-between gap-6">
          <Link to="/" aria-label="C-codit home"><Logo /></Link>

          <nav className="hidden md:flex items-center gap-1" aria-label="Main">
            {NAV.map(({ to, label }) => (
              <NavLink key={to} to={to}
                className={({ isActive }) => clsx(
                  'px-3 py-2 rounded-lg text-sm font-medium transition',
                  isActive && !to.includes('#') ? 'text-ink-950 bg-ink-50' : 'text-ink-600 hover:text-ink-950 hover:bg-ink-50',
                )}>
                {label}
              </NavLink>
            ))}
          </nav>

          <div className="hidden md:flex items-center gap-2">
            <ThemeToggle />
            {user ? (
              <Link to="/dashboard" className="btn-primary">
                Dashboard <ArrowRight className="h-4 w-4" />
              </Link>
            ) : (
              <>
                <Link to="/login" className="px-3 py-2 text-sm font-semibold text-ink-700 hover:text-ink-950 transition">Sign in</Link>
                <Link to="/register" className="btn-primary">Get started <ArrowRight className="h-4 w-4" /></Link>
              </>
            )}
          </div>

          <ThemeToggle className="md:hidden ml-auto -mr-4" />
          <button
            className="md:hidden p-2 -mr-1 rounded-lg text-ink-950 hover:bg-ink-50"
            onClick={() => setOpen((v) => !v)}
            aria-label={open ? 'Close menu' : 'Open menu'}
            aria-expanded={open}
          >
            {open ? <X className="h-6 w-6" /> : <Menu className="h-6 w-6" />}
          </button>
        </div>

        {open && (
          <nav className="md:hidden px-4 pb-5 flex flex-col" aria-label="Mobile">
            {NAV.map(({ to, label }) => (
              <Link key={to} to={to} className="py-3 font-display text-xl font-semibold text-ink-950 border-b border-ink-100">
                {label}
              </Link>
            ))}
            <div className="flex items-center justify-between pt-5">
              <span className="text-sm font-semibold text-ink-600">Appearance</span>
              <ThemeSwitch />
            </div>
            <div className="grid grid-cols-2 gap-3 pt-5">
              {user ? (
                <Link to="/dashboard" className="col-span-2 btn-primary py-3">Go to dashboard</Link>
              ) : (
                <>
                  <Link to="/login" className="btn-outline py-3">Sign in</Link>
                  <Link to="/register" className="btn-primary py-3">Get started</Link>
                </>
              )}
            </div>
          </nav>
        )}
      </div>
    </header>
  );
}

const FOOTER_COLS = [
  {
    title: 'Services',
    links: [
      { to: '/register', label: 'Virtual numbers' },
      { to: '/register', label: 'Proxies' },
      { to: '/register', label: 'Airtime' },
      { to: '/#services', label: 'Coming soon' },
    ],
  },
  {
    title: 'Company',
    links: [
      { to: '/about',   label: 'About us' },
      { to: '/pricing', label: 'Pricing' },
      { to: '/faq',     label: 'FAQ' },
      { to: '/contact', label: 'Contact' },
    ],
  },
  {
    title: 'Legal',
    links: [
      { to: '/legal/terms',   label: 'Terms of Service' },
      { to: '/legal/privacy', label: 'Privacy Policy' },
      { to: '/legal/cookies', label: 'Cookie Policy' },
    ],
  },
];

function SiteFooter() {
  return (
    <footer className="relative mt-10 bg-ink-950 text-ink-400">
      <div className="site-container py-16 grid gap-10 lg:grid-cols-5">
        <div className="lg:col-span-2 max-w-sm">
          <Link to="/" aria-label="C-codit home"><Logo dark /></Link>
          <p className="mt-4 text-sm leading-relaxed">
            One prepaid wallet for the digital services you use every day. Fund it once by card or
            crypto, then pay for numbers, proxies and airtime in seconds.
          </p>
          <div className="mt-5 flex flex-col gap-2 text-sm">
            <a href="mailto:support@c-codit.com" className="inline-flex items-center gap-2 hover:text-white transition">
              <Mail className="h-4 w-4" /> support@c-codit.com
            </a>
            <button onClick={openLiveChat} className="inline-flex items-center gap-2 hover:text-white transition text-left">
              <MessageCircle className="h-4 w-4" /> Live chat
            </button>
          </div>
        </div>
        {FOOTER_COLS.map((col) => (
          <div key={col.title}>
            <h3 className="text-xs font-semibold uppercase tracking-[0.14em] text-ink-200">{col.title}</h3>
            <ul className="mt-4 space-y-2.5 text-sm">
              {col.links.map((l) => (
                <li key={l.label}><Link to={l.to} className="hover:text-white transition">{l.label}</Link></li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <div className="border-t border-white/[0.08]">
        <div className="site-container py-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs">
          <span>© {new Date().getFullYear()} C-codit</span>
          <span className="inline-flex items-center gap-1.5">
            <ShieldCheck className="h-3.5 w-3.5 text-brand-300" />
            Card payments by Flutterwave. Crypto payments by NOWPayments.
          </span>
        </div>
      </div>
    </footer>
  );
}

/** Page band used at the top of every public page except the homepage. */
export function PageHero({ eyebrow, title, intro }: { eyebrow: string; title: ReactNode; intro?: ReactNode }) {
  return (
    <section className="relative overflow-hidden">
      <Reveal className="relative site-container pt-14 pb-14 lg:pt-24 lg:pb-20 max-w-4xl">
        <p className="eyebrow">{eyebrow}</p>
        <h1 className="mt-5 text-[2.6rem] sm:text-6xl font-bold leading-[1.02] text-ink-950">{title}</h1>
        {intro && <p className="mt-6 max-w-2xl text-lg text-ink-600 leading-relaxed">{intro}</p>}
      </Reveal>
    </section>
  );
}

export function CtaBand() {
  const { user } = useAuth();
  return (
    <section className="site-container py-16 lg:py-24">
      <div className="relative overflow-hidden rounded-[2.5rem] bg-iris-600 px-6 py-14 sm:px-12 lg:py-16">
        <div className="absolute -right-16 -top-16 h-64 w-64 rounded-full bg-brand-300" aria-hidden />
        <div className="absolute -bottom-20 right-40 h-40 w-40 rounded-full bg-sun-400" aria-hidden />
        <div className="relative grid items-end gap-8 lg:grid-cols-[1fr_auto]">
          <div>
            <h2 className="max-w-2xl font-display text-4xl font-bold leading-[1.05] text-white sm:text-5xl">
              Open a wallet, add $5 and try it.
            </h2>
            <p className="mt-4 max-w-xl text-lg text-iris-100">The account is free. If an order doesn't go through, the money goes straight back to your balance.</p>
          </div>
          <div className="relative flex flex-col gap-3 sm:flex-row">
            <Link to={user ? '/dashboard' : '/register'} className="btn-dark px-6 py-3.5 text-base">
              {user ? 'Go to dashboard' : 'Create your account'} <ArrowRight className="h-4 w-4" />
            </Link>
            <Link to="/contact" className="inline-flex items-center justify-center gap-2 rounded-full bg-white px-6 py-3.5 text-base font-semibold text-ink-950 transition hover:bg-ink-50">Ask us something</Link>
          </div>
        </div>
      </div>
    </section>
  );
}

export default function PublicLayout({ children }: { children: ReactNode }) {
  const loc = useLocation();

  useEffect(() => {
    if (loc.hash) {
      const el = document.getElementById(loc.hash.slice(1));
      if (el) { el.scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
    }
    window.scrollTo(0, 0);
  }, [loc.pathname, loc.hash]);

  return (
    <div className="min-h-screen flex flex-col bg-paper text-ink-700 public-site">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[60] btn-primary">Skip to content</a>
      <SiteHeader />
      <main id="main" className="flex-1 -mt-[4.25rem] pt-[4.25rem]">
        <div className="site-container pt-3 empty:hidden"><FestiveRibbon variant="site" /></div>
        {children}
      </main>
      <SiteFooter />
    </div>
  );
}
