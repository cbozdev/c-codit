import { Link } from 'react-router-dom';
import { MessageCircle } from 'lucide-react';
import PublicLayout, { PageHero } from '@/components/site/PublicLayout';
import { FaqList } from '@/components/site/FaqList';
import { FAQ } from '@/content/faq';
import { usePageMeta } from '@/lib/seo';
import { openLiveChat } from '@/lib/support';

export default function FaqPage() {
  usePageMeta({
    title: 'Frequently asked questions',
    description: 'Answers about C-codit accounts, wallet top-ups, refunds, virtual numbers, security and support.',
    path: '/faq',
  });

  return (
    <PublicLayout>
      <PageHero
        eyebrow="Help centre"
        title="Frequently asked questions"
        intro="Everything you need to know about your account, wallet, orders and refunds."
      />

      <section className="site-container py-20 lg:py-24 grid lg:grid-cols-4 gap-12">
        <nav className="hidden lg:block" aria-label="FAQ sections">
          <ul className="sticky top-24 space-y-1 text-sm">
            {FAQ.map((g) => (
              <li key={g.title}>
                <a href={`#${slug(g.title)}`} className="block rounded-md px-3 py-2 font-medium text-ink-600 hover:bg-white hover:text-ink-950">
                  {g.title}
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <div className="lg:col-span-3 space-y-14">
          {FAQ.map((g) => (
            <div key={g.title} id={slug(g.title)} className="scroll-mt-24">
              <h2 className="text-xl font-semibold text-ink-950 mb-5">{g.title}</h2>
              <FaqList items={g.items} />
            </div>
          ))}

          <div className="rounded-lg bg-ink-950 p-8 sm:flex items-center justify-between gap-6">
            <div>
              <h2 className="text-xl font-semibold text-ink-950">Still need help?</h2>
              <p className="mt-1 text-ink-700">Our support team can look up your order and sort it out.</p>
            </div>
            <div className="mt-5 sm:mt-0 flex gap-3 shrink-0">
              <button onClick={openLiveChat} className="btn rounded-md bg-brand-500 text-black hover:bg-brand-400 font-semibold">
                <MessageCircle className="h-4 w-4" /> Live chat
              </button>
              <Link to="/contact" className="btn border border-ink-100 text-ink-950 hover:bg-ink-100">Contact us</Link>
            </div>
          </div>
        </div>
      </section>
    </PublicLayout>
  );
}

function slug(s: string) {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, '-');
}
