import { Suspense, lazy, useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight, ArrowUpRight, Check, Smartphone, Globe, Zap, Wifi, Gift, TrendingUp,
  ShieldCheck, RotateCcw, Fingerprint, BadgeCheck, CreditCard,
} from 'lucide-react';
import PublicLayout, { CtaBand } from '@/components/site/PublicLayout';
import { FaqList } from '@/components/site/FaqList';
import { FAQ_HIGHLIGHTS } from '@/content/faq';
import { usePageMeta } from '@/lib/seo';
import { useAuth } from '@/context/auth';
import { Reveal, Stagger, staggerItem } from '@/components/motion';
import LiveSmsCard from '@/components/site/LiveSmsCard';
import { useLiveServices } from '@/hooks/useLiveServices';
import { motion, useReducedMotion } from 'framer-motion';

// The 3D scene lives in its own chunk so only the homepage downloads three.js.
import { Snowfall } from '@/components/Festive';
import WinterUpdates from '@/components/WinterUpdates';
const Hero3D = lazy(() => import('@/components/site/Hero3D'));

const SERVICES = [
  { name: 'Phone numbers', icon: Smartphone, category: 'virtual_number',    soon: false, block: 'bg-iris-600 text-white',    sub: 'text-iris-100', wide: true,
    use: 'SMS codes for WhatsApp, Telegram, Google and hundreds of other apps. Use a number once, or rent one for weeks.' },
  { name: 'Proxies',       icon: Globe,      category: 'proxy_marketplace', soon: false, block: 'bg-sky2-300 text-ink-950',  sub: 'text-ink-800', wide: false,
    use: 'Residential IPs from a live marketplace, with SOCKS5 and HTTP logins ready the moment you pay.' },
  { name: 'Airtime',       icon: Zap,        category: 'utility',           soon: false, block: 'bg-brand-300 text-ink-950', sub: 'text-ink-800', wide: false,
    use: 'Top up any Nigerian mobile number in seconds. Data, electricity and TV are next.' },
  { name: 'eSIM data',     icon: Wifi,       category: 'esim',              soon: true,  block: 'bg-sun-300 text-ink-950',   sub: 'text-ink-800', wide: false,
    use: 'Mobile data for trips abroad. Scan a QR code and you are online when you land.' },
  { name: 'Gift cards',    icon: Gift,       category: 'giftcard',          soon: true,  block: 'bg-blush-300 text-ink-950', sub: 'text-ink-800', wide: false,
    use: 'Amazon, Google Play, Netflix and more, delivered to your account.' },
  { name: 'Social growth', icon: TrendingUp, category: 'smm',               soon: true,  block: 'bg-ink-950 text-white',     sub: 'text-ink-300', wide: false,
    use: 'Followers, likes and views for the major platforms, tracked until delivered.' },
];

const APPS = ['WhatsApp', 'Telegram', 'Google', 'Facebook', 'Instagram', 'TikTok', 'X', 'Discord', 'Snapchat', 'Uber'];

function supportsWebGL() {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch { return false; }
}

function HeroVisual() {
  const reduce = useReducedMotion();
  const webgl = useMemo(supportsWebGL, []);
  const fallback = (
    <div className="flex h-full items-center justify-center px-4">
      <LiveSmsCard className="w-full max-w-sm" />
    </div>
  );
  if (reduce || !webgl) return fallback;
  return <Suspense fallback={fallback}><Hero3D /></Suspense>;
}

export default function LandingPage() {
  const { user } = useAuth();
  const { isLive } = useLiveServices();
  const reduce = useReducedMotion();
  usePageMeta({
    title: 'C-codit: virtual numbers, proxies and airtime from one wallet',
    description: 'Fund one wallet by card or crypto and buy virtual phone numbers, proxies and airtime. Free account, automatic refunds on failed orders.',
    path: '/',
  });
  const rise = (delay = 0) => reduce ? {} : {
    initial: { opacity: 0, y: 18 }, animate: { opacity: 1, y: 0 },
    transition: { duration: 0.6, delay, ease: [0.22, 1, 0.36, 1] as const },
  };

  return (
    <PublicLayout>
      {/* Hero */}
      <section className="relative overflow-hidden">
        <Snowfall count={30} className="snow-soft" />
        <div className="site-container grid items-center gap-4 pt-8 pb-6 lg:grid-cols-[1fr_1.05fr] lg:pt-14 lg:pb-12">
          <div>
            <motion.span {...rise(0)} className="eyebrow">Virtual numbers · Proxies · Airtime</motion.span>
            <motion.h1 {...rise(0.05)} className="mt-6 text-[2.7rem] font-bold leading-[1] text-ink-950 sm:text-6xl lg:text-[4.3rem]">
              Get the code. Get the proxy.{' '}
              <span className="relative inline-block whitespace-nowrap">
                <span className="relative z-10">Top up.</span>
                <span className="absolute inset-x-[-4px] bottom-1 z-0 h-[38%] -rotate-1 rounded-md bg-brand-300" />
              </span>
            </motion.h1>
            <motion.p {...rise(0.12)} className="mt-6 max-w-lg text-lg leading-relaxed text-ink-600">
              One wallet for verification numbers, proxies and airtime. Add funds by card, bank transfer or crypto,
              see every price before you pay, and get refunded automatically if an order fails.
            </motion.p>
            <motion.div {...rise(0.2)} className="mt-9 flex flex-col gap-3 sm:flex-row">
              <Link to={user ? '/dashboard' : '/register'} className="btn-primary px-7 py-4 text-base">
                {user ? 'Go to dashboard' : 'Create a free account'} <ArrowRight className="h-4 w-4" />
              </Link>
              <a href="#services" className="btn-outline px-7 py-4 text-base">See services</a>
            </motion.div>
            <motion.div {...rise(0.28)} className="mt-7 flex flex-wrap gap-x-6 gap-y-2 text-sm font-medium text-ink-600">
              {['No monthly fees', 'Automatic refunds', 'Live chat support'].map((t) => (
                <span key={t} className="inline-flex items-center gap-1.5"><Check className="h-4 w-4 text-iris-600" strokeWidth={3} /> {t}</span>
              ))}
            </motion.div>
          </div>
          <div className="relative h-[420px] sm:h-[480px] lg:h-[560px]">
            <div className="absolute left-1/2 top-1/2 aspect-square h-[82%] max-h-[90vw] -translate-x-1/2 -translate-y-1/2 rounded-full bg-iris-100" aria-hidden />
            <div className="relative h-full"><HeroVisual /></div>
          </div>
        </div>
      </section>

      <WinterUpdates variant="landing" />

      {/* Apps strip */}
      <section className="border-y border-ink-100 bg-white py-6">
        <div className="site-container flex flex-wrap items-center justify-center gap-x-8 gap-y-3 text-sm">
          <span className="text-ink-500">Receive codes from</span>
          {APPS.map((a) => <span key={a} className="font-display text-base font-bold text-ink-800">{a}</span>)}
          <span className="text-ink-500">and 500+ more</span>
        </div>
      </section>

      {/* Services */}
      <section id="services" className="scroll-mt-24">
        <div className="site-container py-24 lg:py-28">
          <Reveal className="max-w-2xl">
            <span className="eyebrow">Services</span>
            <h2 className="mt-5 section-title">One balance pays for all of it.</h2>
            <p className="section-intro">Prices and stock for live services are shown in your dashboard. New services use the same wallet when they launch.</p>
          </Reveal>
          <Stagger className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {SERVICES.map(({ name, use, soon: soonByDefault, category, icon: Icon, block, sub, wide }) => {
              const live = category === 'proxy_marketplace' ? true : isLive(category);
              const soon = live === null ? soonByDefault : !live;
              return (
                <motion.div variants={staggerItem} key={name}
                  className={`group relative flex min-h-[250px] flex-col overflow-hidden rounded-4xl p-7 transition duration-300 hover:-translate-y-1 hover:shadow-lift ${block} ${wide ? 'lg:col-span-2' : ''}`}>
                  <div className="flex items-start justify-between">
                    <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white text-ink-950 shadow-soft transition-transform duration-300 group-hover:-rotate-6 group-hover:scale-110">
                      <Icon className="h-6 w-6" />
                    </div>
                    <span className="rounded-full bg-white px-3 py-1 text-xs font-bold text-ink-950">
                      {soon ? 'Coming soon' : 'Live now'}
                    </span>
                  </div>
                  <h3 className="mt-auto pt-10 text-3xl font-bold">{name}</h3>
                  <p className={`mt-2 max-w-md leading-relaxed ${sub}`}>{use}</p>
                  {!soon && (
                    <Link to={user ? '/services' : '/register'} className="mt-5 inline-flex w-fit items-center gap-1.5 rounded-full bg-white px-4 py-2 text-sm font-bold text-ink-950 transition hover:bg-ink-950 hover:text-white">
                      Get started <ArrowUpRight className="h-4 w-4" />
                    </Link>
                  )}
                </motion.div>
              );
            })}
          </Stagger>
        </div>
      </section>

      {/* How it works */}
      <section className="bg-white">
        <div className="site-container py-24 lg:py-28">
          <Reveal className="max-w-2xl">
            <span className="eyebrow">How it works</span>
            <h2 className="mt-5 section-title">Your first code in about two minutes.</h2>
          </Reveal>
          <Stagger className="mt-12 grid gap-4 md:grid-cols-3">
            {[
              { t: 'Sign up', d: 'Use your email or Google. Confirm your email address and you are in.', icon: BadgeCheck, c: 'bg-iris-100 text-iris-700' },
              { t: 'Add money', d: 'Pay by card, bank transfer or crypto. Card payments land within a minute.', icon: CreditCard, c: 'bg-brand-200 text-brand-900' },
              { t: 'Buy', d: 'Pick a service, check the price, confirm. If delivery fails, the money comes back.', icon: Zap, c: 'bg-sun-300 text-ink-950' },
            ].map(({ t, d, icon: Icon, c }, i) => (
              <motion.div variants={staggerItem} key={t} className="rounded-4xl border-2 border-ink-100 bg-paper p-8">
                <div className="flex items-center justify-between">
                  <div className={`flex h-14 w-14 items-center justify-center rounded-2xl ${c}`}><Icon className="h-6 w-6" /></div>
                  <span className="font-display text-5xl font-bold text-ink-200">{i + 1}</span>
                </div>
                <h3 className="mt-8 text-2xl font-bold text-ink-950">{t}</h3>
                <p className="mt-2 leading-relaxed text-ink-600">{d}</p>
              </motion.div>
            ))}
          </Stagger>
        </div>
      </section>

      {/* Money handling */}
      <section id="security" className="scroll-mt-24">
        <div className="site-container py-24 lg:py-28">
          <div className="grid gap-12 rounded-[2.5rem] bg-ink-950 p-8 text-white sm:p-12 lg:grid-cols-2 lg:p-16">
            <Reveal>
              <span className="inline-flex rounded-full bg-brand-300 px-3 py-1 text-sm font-bold text-ink-950">Your money</span>
              <h2 className="mt-5 font-display text-[2.2rem] font-bold leading-[1.02] text-white sm:text-5xl">Built so your balance is always right.</h2>
              <p className="mt-5 text-lg leading-relaxed text-ink-300">
                Every top-up and every purchase is recorded twice, as a debit and a credit, and both sides must match
                before anything is saved.
              </p>
            </Reveal>
            <Stagger className="grid gap-3 sm:grid-cols-2">
              {[
                { t: 'Checked at the source', d: 'We confirm every top-up with the payment provider before crediting it.', icon: ShieldCheck },
                { t: 'Never charged twice', d: 'Each order has a unique key, so a double tap never makes a second charge.', icon: Fingerprint },
                { t: 'Failed orders refund', d: 'If a provider cannot deliver, the amount returns to your balance by itself.', icon: RotateCcw },
                { t: 'Your account, locked', d: 'Two-factor sign-in and alerts whenever something important changes.', icon: BadgeCheck },
              ].map(({ t, d, icon: Icon }) => (
                <motion.div variants={staggerItem} key={t} className="rounded-3xl bg-white/[0.07] p-6">
                  <Icon className="h-6 w-6 text-brand-300" />
                  <h3 className="mt-4 font-sans text-base font-bold tracking-normal text-white">{t}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-ink-300">{d}</p>
                </motion.div>
              ))}
            </Stagger>
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section>
        <div className="site-container grid gap-12 pb-10 lg:grid-cols-[0.8fr_1.2fr]">
          <div>
            <span className="eyebrow">FAQ</span>
            <h2 className="mt-5 section-title">Questions people ask first.</h2>
            <p className="section-intro">Something else? Our team answers on live chat.</p>
            <Link to="/faq" className="btn-outline mt-7">All questions <ArrowUpRight className="h-4 w-4" /></Link>
          </div>
          <FaqList items={FAQ_HIGHLIGHTS} />
        </div>
      </section>

      <CtaBand />
    </PublicLayout>
  );
}
