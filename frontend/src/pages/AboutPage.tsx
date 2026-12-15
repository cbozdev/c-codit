import { BookCheck, Eye, HeartHandshake, RefreshCw } from 'lucide-react';
import PublicLayout, { CtaBand, PageHero } from '@/components/site/PublicLayout';
import { usePageMeta } from '@/lib/seo';

const VALUES = [
  { icon: Eye,            title: 'Clear prices',        desc: 'You see the full price before you pay. No setup fees, no monthly charges and no surprises on your statement.' },
  { icon: RefreshCw,      title: 'Fair refunds',        desc: 'If we cannot deliver what you paid for, the money goes back to your wallet automatically. You should not have to chase it.' },
  { icon: BookCheck,      title: 'Careful with money',  desc: 'Every transaction is recorded in a double-entry ledger and every payment is verified with the provider before it is credited.' },
  { icon: HeartHandshake, title: 'People who help',     desc: 'When something goes wrong, you can reach a real person on live chat or email who can look into your order.' },
];

export default function AboutPage() {
  usePageMeta({
    title: 'About us',
    description: 'C-codit brings virtual numbers, proxies and airtime into one prepaid wallet, with clear prices and automatic refunds.',
    path: '/about',
  });

  return (
    <PublicLayout>
      <PageHero
        eyebrow="About C-codit"
        title="Digital services should be simple to buy."
        intro="We built C-codit because paying for everyday digital services meant juggling a different website, account and payment method for each one. Now it takes one wallet."
      />

      <section className="site-container py-20 lg:py-24 grid lg:grid-cols-2 gap-14">
        <div>
          <h2 className="section-title">What we do</h2>
          <div className="mt-6 space-y-5 text-lg text-ink-600 leading-relaxed">
            <p>
              C-codit is a prepaid wallet that connects you to the digital services people rely on. Today that
              means phone numbers for receiving verification codes, proxies and airtime. eSIM data, gift cards,
              bill payments and social media growth are being added next.
            </p>
            <p>
              You fund your wallet once, by card, bank transfer or cryptocurrency, and spend from that balance
              across every service. We work with established providers behind the scenes and handle the
              payments, delivery and refunds for you.
            </p>
          </div>
        </div>
        <div>
          <h2 className="section-title">How we look after your money</h2>
          <div className="mt-6 space-y-5 text-lg text-ink-600 leading-relaxed">
            <p>
              Card payments are processed by Flutterwave and crypto payments by NOWPayments, so your card details
              never touch our servers. Before we credit any payment, we confirm it directly with the provider.
            </p>
            <p>
              Inside C-codit, every movement of money is written to a double-entry ledger that cannot be edited
              after the fact. That is what lets us guarantee your balance is always correct and that you are
              never charged twice for the same order.
            </p>
          </div>
        </div>
      </section>

      <section className="bg-white border-y-2 border-ink-950 py-20 lg:py-24">
        <div className="site-container">
          <h2 className="section-title">What we stand for</h2>
          <div className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {VALUES.map(({ icon: Icon, title, desc }) => (
              <div key={title} className="border-t-2 border-ink-950 pt-6">
                <span className="flex h-11 w-11 items-center justify-center rounded-lg bg-marker text-ink-950">
                  <Icon className="h-5 w-5" />
                </span>
                <h3 className="mt-5 font-semibold text-ink-900">{title}</h3>
                <p className="mt-2 text-sm text-ink-600 leading-relaxed">{desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <CtaBand />
    </PublicLayout>
  );
}
