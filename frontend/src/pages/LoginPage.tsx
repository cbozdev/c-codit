import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '@/context/auth';
import { Logo } from '@/components/Logo';
import { SocialAuthButtons } from '@/components/SocialAuthButtons';
import toast from 'react-hot-toast';
import FatherChristmas, { santaGreeting } from '@/components/FatherChristmas';
import { Snowfall, currentSeason } from '@/components/Festive';

import { Eye, EyeOff, XCircle, ShieldCheck, Zap, Globe } from 'lucide-react';

const FEATURES = [
  { icon: Zap,          title: 'Instant top-up',   desc: 'Card, bank transfer, or 100+ crypto coins.' },
  { icon: Globe,        title: 'Global coverage',  desc: 'Virtual numbers, proxies & gift cards worldwide.' },
  { icon: ShieldCheck,  title: 'Auto-refund',       desc: 'Failed delivery? Money is back in seconds.' },
];

export default function LoginPage() {
  const navigate            = useNavigate();
  const [params]            = useSearchParams();
  const next                = params.get('next') ?? '/dashboard';
  const { login, loading }  = useAuth();

  const REMEMBER_KEY = 'ccodit_remembered_email';
  const savedEmail   = localStorage.getItem(REMEMBER_KEY) ?? '';

  const [email, setEmail]           = useState(savedEmail);
  const [password, setPassword]     = useState('');
  const [show, setShow]             = useState(false);
  const [pwFocus, setPwFocus]       = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [errors, setErrors]         = useState<{ email?: string; password?: string; general?: string }>({});

  function clearErr(field: string) {
    setErrors((e) => { const n = { ...e }; delete n[field as keyof typeof n]; return n; });
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrors({});

    const localErrors: typeof errors = {};
    if (!email.trim())              localErrors.email    = 'Please enter your email address.';
    else if (!email.includes('@'))  localErrors.email    = 'Please enter a valid email address.';
    if (!password)                  localErrors.password = 'Please enter your password.';

    if (Object.keys(localErrors).length > 0) { setErrors(localErrors); return; }

    try {
      const trimmedEmail = email.trim().toLowerCase();
      if (rememberMe) {
        localStorage.setItem(REMEMBER_KEY, trimmedEmail);
      } else {
        localStorage.removeItem(REMEMBER_KEY);
      }

      const result = await login(trimmedEmail, password, rememberMe);
      if (result?.requires_2fa) {
        navigate('/2fa', { state: { challenge: result.challenge, rememberMe: result.rememberMe }, replace: true });
        return;
      }
      toast.success('Welcome back!');
      navigate(next, { replace: true });
    } catch (err) {
      const msg = (err as Error).message ?? '';
      if (msg.toLowerCase().includes('invalid credentials') || msg.toLowerCase().includes('credential')) {
        setErrors({ general: 'Incorrect email or password. Please try again.' });
      } else if (msg.toLowerCase().includes('suspended')) {
        setErrors({ general: 'Your account has been suspended. Please contact support.' });
      } else if (msg.toLowerCase().includes('too many')) {
        setErrors({ general: 'Too many login attempts. Please wait a moment and try again.' });
      } else {
        setErrors({ general: msg || 'Login failed. Please try again.' });
      }
    }
  }

  return (
    <div className="min-h-screen grid lg:grid-cols-2 bg-paper">

      {/* ── Left panel ── */}
      <div className="hidden lg:flex flex-col justify-between p-12 relative overflow-hidden bg-iris-600">
        <div className="absolute -right-24 -bottom-24 h-80 w-80 rounded-full bg-iris-500" aria-hidden />
        {!currentSeason() && <div className="absolute right-16 top-24 h-24 w-24 rounded-full bg-brand-300" aria-hidden />}
        <Snowfall count={34} fall={1200} />

        <div className="relative">
          <Link to="/" aria-label="C-codit home" className="inline-block"><Logo dark /></Link>
        </div>

        <div className="relative space-y-8">
          <FatherChristmas greeting={santaGreeting('login')} covering={pwFocus && !show} />
          <div>
            <h1 className="font-display text-5xl font-bold text-white leading-[1.02]">
              Welcome back to<br />your wallet.
            </h1>
            <p className="mt-3 text-iris-100 text-lg">
              Pick up where you left off, services, balance, and full transaction history.
            </p>
          </div>

          <div className="space-y-4">
            {FEATURES.map(({ icon: Icon, title, desc }) => (
              <div key={title} className="flex items-start gap-3">
                <div className="h-8 w-8 rounded-xl bg-white/15 flex items-center justify-center shrink-0 mt-0.5">
                  <Icon className="h-4 w-4 text-brand-300" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-white">{title}</p>
                  <p className="text-xs text-iris-100 mt-0.5">{desc}</p>
                </div>
              </div>
            ))}
          </div>
        </div>

        <p className="relative text-xs text-iris-200">© {new Date().getFullYear()} C-codit · All rights reserved.</p>
      </div>

      {/* ── Right panel ── */}
      <div className="flex items-center justify-center p-6 sm:p-12 bg-paper">
        <div className="w-full max-w-sm">
          <div className="lg:hidden mb-6"><Link to="/" aria-label="C-codit home" className="inline-block"><Logo /></Link></div>
          {currentSeason() && (
            <div className="lg:hidden relative mb-7 overflow-hidden rounded-3xl bg-iris-600 px-4 pt-4 pb-3">
              <Snowfall count={18} fall={260} />
              <div className="absolute -right-8 -top-8 h-28 w-28 rounded-full bg-iris-500" aria-hidden />
              <FatherChristmas size="sm" className="!w-[172px]" greeting={santaGreeting('login', true)} covering={pwFocus && !show} />
            </div>
          )}

          <h2 className="font-display text-3xl font-semibold text-ink-950 dark:text-white">Sign in</h2>
          <p className="mt-1 text-sm text-ink-500 dark:text-ink-400">Enter your email and password to continue.</p>

          {errors.general && (
            <div className="mt-5 flex items-start gap-2 rounded-lg border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 px-4 py-3 text-sm text-rose-700 dark:text-rose-400">
              <XCircle className="h-4 w-4 mt-0.5 shrink-0" />
              <span>{errors.general}</span>
            </div>
          )}

          <form onSubmit={onSubmit} className="mt-6 space-y-4" noValidate>
            <div>
              <label htmlFor="email" className="label">Email address</label>
              <input
                id="email" type="email" autoComplete="email"
                value={email}
                onChange={(e) => { setEmail(e.target.value); clearErr('email'); clearErr('general'); }}
                className={`input ${errors.email ? 'border-rose-400 focus:border-rose-400 focus:ring-rose-400/20' : ''}`}
                placeholder="you@example.com"
              />
              {errors.email && (
                <p className="mt-1 text-xs text-rose-600 flex items-center gap-1">
                  <XCircle className="h-3.5 w-3.5 shrink-0" /> {errors.email}
                </p>
              )}
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label htmlFor="password" className="label mb-0">Password</label>
                <Link to="/forgot-password" className="text-xs text-brand-600 dark:text-brand-400 hover:underline font-medium">
                  Forgot password?
                </Link>
              </div>
              <div className="relative">
                <input
                  id="password" type={show ? 'text' : 'password'}
                  autoComplete="current-password" value={password}
                  onChange={(e) => { setPassword(e.target.value); clearErr('password'); clearErr('general'); }}
                  onFocus={() => setPwFocus(true)} onBlur={() => setPwFocus(false)}
                  className={`input pr-10 ${errors.password ? 'border-rose-400 focus:border-rose-400 focus:ring-rose-400/20' : ''}`}
                  placeholder="Your password"
                />
                <button type="button" onClick={() => setShow((s) => !s)}
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-ink-400 hover:text-ink-700 dark:hover:text-ink-200"
                  aria-label="Toggle password visibility">
                  {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              {errors.password && (
                <p className="mt-1 text-xs text-rose-600 flex items-center gap-1">
                  <XCircle className="h-3.5 w-3.5 shrink-0" /> {errors.password}
                </p>
              )}
            </div>

            <label className="flex items-center justify-between cursor-pointer select-none py-1">
              <span className="text-sm text-ink-700 dark:text-ink-300 font-medium">Remember me</span>
              <button
                type="button"
                role="switch"
                aria-checked={rememberMe}
                onClick={() => setRememberMe((v) => !v)}
                className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-brand-500 focus:ring-offset-2 ${
                  rememberMe ? 'bg-iris-600' : 'bg-ink-300 dark:bg-ink-600'
                }`}
              >
                <span className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                  rememberMe ? 'translate-x-6' : 'translate-x-1'
                }`} />
              </button>
            </label>

            <button type="submit" disabled={loading} className="btn-brand w-full py-3 text-base font-semibold">
              {loading ? (
                <span className="flex items-center justify-center gap-2">
                  <span className="h-4 w-4 animate-spin rounded-full border-2 border-black/20 border-t-black" />
                  Signing in…
                </span>
              ) : 'Sign in'}
            </button>
          </form>

          <div className="mt-6">
            <SocialAuthButtons redirectTo={next} />
          </div>

          <p className="mt-8 text-sm text-ink-500 dark:text-ink-400 text-center">
            Don't have an account?{' '}
            <Link to="/register" className="text-brand-600 dark:text-brand-400 hover:underline font-semibold">Create account</Link>
          </p>
        </div>
      </div>
    </div>
  );
}
