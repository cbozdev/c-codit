import { useState } from 'react';
import type { FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Mail, MessageCircle, ShieldAlert, Scale, Send } from 'lucide-react';
import PublicLayout, { PageHero } from '@/components/site/PublicLayout';
import { usePageMeta } from '@/lib/seo';
import { openLiveChat, SUPPORT_EMAIL } from '@/lib/support';

const TOPICS = ['Wallet top-up', 'An order', 'Refund', 'My account', 'Business enquiry', 'Something else'];

const CHANNELS = [
  { icon: MessageCircle, title: 'Live chat',        desc: 'Fastest way to reach us. Available from any page.',       action: 'chat' as const },
  { icon: Mail,          title: 'Email support',    desc: SUPPORT_EMAIL,                                            href: `mailto:${SUPPORT_EMAIL}` },
  { icon: ShieldAlert,   title: 'Privacy requests', desc: 'privacy@c-codit.com',                                    href: 'mailto:privacy@c-codit.com' },
  { icon: Scale,         title: 'Legal',            desc: 'legal@c-codit.com',                                      href: 'mailto:legal@c-codit.com' },
];

export default function ContactPage() {
  usePageMeta({
    title: 'Contact us',
    description: 'Get help with your C-codit wallet, orders or account by live chat or email.',
    path: '/contact',
  });

  const [form, setForm] = useState({ name: '', email: '', topic: TOPICS[0], reference: '', message: '' });
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [k]: e.target.value }));

  // There is no contact endpoint on the API, so the form prepares an email in the
  // visitor's own mail app, addressed to support, with everything filled in.
  function onSubmit(e: FormEvent) {
    e.preventDefault();
    const subject = `[${form.topic}] ${form.reference ? `Ref ${form.reference}, ` : ''}${form.name}`;
    const body = `${form.message}\n\n—\nName: ${form.name}\nEmail: ${form.email}\nTopic: ${form.topic}\nReference: ${form.reference || 'n/a'}`;
    window.location.href = `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  }

  return (
    <PublicLayout>
      <PageHero
        eyebrow="Contact"
        title="We're here to help."
        intro="Questions about a payment, an order or your account? Reach us by live chat or email. Including your order or payment reference helps us answer faster."
      />

      <section className="site-container py-20 lg:py-24 grid lg:grid-cols-5 gap-12">
        <div className="lg:col-span-2 space-y-4">
          {CHANNELS.map(({ icon: Icon, title, desc, href, action }) => {
            const inner = (
              <>
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-marker text-ink-950">
                  <Icon className="h-5 w-5" />
                </span>
                <span>
                  <span className="block font-semibold text-ink-900">{title}</span>
                  <span className="block text-sm text-ink-600">{desc}</span>
                </span>
              </>
            );
            const cls = 'flex w-full items-center gap-4 rounded-lg border-2 border-ink-950 bg-white p-5 text-left transition hover:shadow-hard-sm hover:-translate-x-0.5 hover:-translate-y-0.5';
            return action === 'chat'
              ? <button key={title} onClick={openLiveChat} className={cls}>{inner}</button>
              : <a key={title} href={href} className={cls}>{inner}</a>;
          })}
          <p className="pt-2 text-sm text-ink-500">
            Looking for quick answers? Try the <Link to="/faq" className="font-medium text-brand-700 hover:underline">FAQ</Link>.
          </p>
        </div>

        <form onSubmit={onSubmit} className="lg:col-span-3 slab p-6 sm:p-8 space-y-5">
          <div>
            <h2 className="text-xl font-semibold text-ink-950">Send us a message</h2>
            <p className="mt-1 text-sm text-ink-500">This opens your email app with your message ready to send to {SUPPORT_EMAIL}.</p>
          </div>
          <div className="grid sm:grid-cols-2 gap-5">
            <div>
              <label className="label" htmlFor="c-name">Your name</label>
              <input id="c-name" className="input" required value={form.name} onChange={set('name')} autoComplete="name" />
            </div>
            <div>
              <label className="label" htmlFor="c-email">Email on your account</label>
              <input id="c-email" type="email" className="input" required value={form.email} onChange={set('email')} autoComplete="email" />
            </div>
            <div>
              <label className="label" htmlFor="c-topic">Topic</label>
              <select id="c-topic" className="input" value={form.topic} onChange={set('topic')}>
                {TOPICS.map((t) => <option key={t}>{t}</option>)}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="c-ref">Order or payment reference <span className="text-ink-500 font-normal">(optional)</span></label>
              <input id="c-ref" className="input" value={form.reference} onChange={set('reference')} />
            </div>
          </div>
          <div>
            <label className="label" htmlFor="c-msg">How can we help?</label>
            <textarea id="c-msg" className="input min-h-[140px]" required value={form.message} onChange={set('message')} />
          </div>
          <button type="submit" className="btn-ink py-3 px-6">
            <Send className="h-4 w-4" /> Prepare email
          </button>
        </form>
      </section>
    </PublicLayout>
  );
}
