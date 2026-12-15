import { Link } from 'react-router-dom';
import { ArrowRight, Check, X } from 'lucide-react';
import PublicLayout, { CtaBand, PageHero } from '@/components/site/PublicLayout';
import { usePageMeta } from '@/lib/seo';

const FREE = [
  'Opening and keeping an account',
  'Monthly or setup fees (there are none)',
  'Refunds for failed orders, which are automatic',
  'Live chat and email support',
  'Two-factor authentication and security alerts',
];

const SERVICES = [
  { name: 'Phone numbers',       how: 'Priced per number, by app and country. Long-term rentals are priced by how long you keep the number.' },
  { name: 'Proxies',             how: 'Priced per proxy in the marketplace, by location, type and rental period.' },
  { name: 'Airtime',             how: 'The top-up amount you enter, converted to USD at the rate shown before you pay.' },
  { name: 'Coming soon',         how: 'eSIM data, gift cards, data bundles, electricity, TV and social media growth. Prices will be shown in your dashboard at launch.' },
];

export default function PricingPage() {
  usePageMeta({
    title: 'Pricing',
    description: 'C-codit is free to join with no monthly fees. Pay only for the services you buy, with the full price shown before you confirm.',
    path: '/pricing',
  });

  return (
    <PublicLayout>
      <PageHero
        eyebrow="Pricing"
        title="Free account. Pay only for what you use."
        intro="There are no subscriptions and no hidden charges. Every service shows its exact price in your dashboard before you confirm, and that is the amount taken from your wallet."
      />

      <section className="site-container py-20 lg:py-24 grid lg:grid-cols-5 gap-10">
        <div className="lg:col-span-2 slab p-8 h-fit">
          <p className="eyebrow text-brand-600">Your account</p>
          <div className="mt-4 flex items-baseline gap-2">
            <span className="font-display text-6xl font-semibold text-ink-950">$0</span>
            <span className="text-ink-500">/ forever</span>
          </div>
          <p className="mt-3 text-ink-600">Everything below is included at no cost.</p>
          <ul className="mt-6 space-y-3">
            {FREE.map((f) => (
              <li key={f} className="flex gap-3 text-sm text-ink-700">
                <Check className="h-5 w-5 shrink-0 text-brand-600" /> {f}
              </li>
            ))}
          </ul>
          <Link to="/register" className="mt-8 btn-ink w-full py-3">
            Create free account <ArrowRight className="h-4 w-4" />
          </Link>
        </div>

        <div className="lg:col-span-3">
          <h2 className="text-2xl font-semibold tracking-tight text-ink-950">How each service is priced</h2>
          <p className="mt-2 text-ink-600">
            Provider prices change often, so live prices are shown inside your dashboard rather than on this page.
          </p>
          <div className="mt-8 border-t-2 border-ink-950 divide-y divide-ink-950/15">
            {SERVICES.map(({ name, how }) => (
              <div key={name} className="grid sm:grid-cols-3 gap-2 py-5">
                <div className="font-medium text-ink-900">{name}</div>
                <div className="sm:col-span-2 text-sm text-ink-600 leading-relaxed">{how}</div>
              </div>
            ))}
          </div>

          <div className="mt-10 grid sm:grid-cols-2 gap-5">
            <div className="rounded-lg border-2 border-ink-950/15 bg-white p-6">
              <h3 className="font-semibold text-ink-900">Adding funds</h3>
              <p className="mt-2 text-sm text-ink-600 leading-relaxed">
                We don't add a fee on top of your top-up. Your card issuer, bank or crypto network may apply
                their own charges, and these are shown on the checkout page before you pay.
              </p>
            </div>
            <div className="rounded-lg border-2 border-ink-950/15 bg-white p-6">
              <h3 className="font-semibold text-ink-900">Refunds</h3>
              <p className="mt-2 text-sm text-ink-600 leading-relaxed">
                If an order can't be delivered, the full amount is returned to your wallet automatically.
                Balances are prepaid credit and can't be withdrawn.
              </p>
            </div>
          </div>

          <div className="mt-10 flex items-start gap-3 rounded-lg bg-marker/60 p-5 text-sm text-ink-600">
            <X className="h-5 w-5 shrink-0 text-rose-500" />
            <span>No subscriptions, no minimum spend and no charges for an inactive account.</span>
          </div>
        </div>
      </section>

      <CtaBand />
    </PublicLayout>
  );
}
