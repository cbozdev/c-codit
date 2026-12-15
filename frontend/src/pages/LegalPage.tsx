import { Link, useParams } from 'react-router-dom';
import PublicLayout from '@/components/site/PublicLayout';
import { usePageMeta } from '@/lib/seo';

// Date the legal text below was last changed. Update it whenever you edit the documents.
const LAST_UPDATED = '27 April 2026';

const DOCS: Record<string, { title: string; content: string }> = {
  terms: {
    title: 'Terms of Service',
    content: `
## 1. Acceptance of Terms
By creating an account or using C-codit ("the Platform"), you agree to be bound by these Terms of Service. If you do not agree, do not use the Platform.

## 2. Eligibility
You must be at least 18 years of age and legally capable of entering into a binding contract. By using the Platform, you represent that you meet these requirements.

## 3. Your Account
You are responsible for maintaining the confidentiality of your account credentials. You must immediately notify us if you suspect unauthorised access. We are not liable for losses caused by compromised credentials.

## 4. Wallet & Payments
- Wallet balances represent prepaid credit for use on C-codit services only.
- Balances are not deposits, do not earn interest, and are non-transferable to other users.
- Wallet top-ups are processed by Flutterwave (card/bank transfer) or NowPayments (cryptocurrency).
- Refunds are issued to your C-codit wallet, not to original payment methods, except where required by law.

## 5. Services
- **Virtual Numbers**: Numbers are disposable and provided by third-party SMS providers (5sim, SMS-Man). We do not guarantee delivery of SMS codes.
- **Utility Bills**: Bill payments are processed via Flutterwave's Bills API. Processing times depend on the biller.
- **Gift Cards**: Gift cards are delivered digitally. All sales are final once the code is delivered.
- **eSIM**: Coming soon. Terms will be updated when available.

## 6. Prohibited Use
You may not use the Platform to: (a) violate any applicable law; (b) commit fraud; (c) access services for which you are not authorised; (d) attempt to circumvent security measures; or (e) use virtual numbers for illegal activity.

## 7. Refunds
Failed service deliveries are automatically refunded to your wallet. We do not process refunds to external payment methods except where legally required.

## 8. Limitation of Liability
To the maximum extent permitted by law, C-codit's total liability for any claim shall not exceed the amount you paid in the 30 days preceding the claim.

## 9. Changes
We may update these Terms at any time. Continued use of the Platform after changes constitutes acceptance.

## 10. Contact
For questions about these Terms, email **legal@c-codit.com**.
    `,
  },
  privacy: {
    title: 'Privacy Policy',
    content: `
## 1. Data We Collect
- **Account data**: Name, email address, phone number (optional), country.
- **Transaction data**: Wallet top-up history, service purchases, order details.
- **Usage data**: Login timestamps, IP address, device/browser type (for security purposes).
- **Payment data**: We do not store card numbers. Payments are processed by Flutterwave and NowPayments.

## 2. How We Use Your Data
- To provide and operate C-codit services.
- To detect and prevent fraud and abuse.
- To send transactional emails (receipts, security alerts).
- To comply with legal obligations.

## 3. Data Sharing
We do not sell your personal data. We share limited data with:
- **Payment processors** (Flutterwave, NowPayments): For payment processing.
- **SMS providers** (5sim, SMS-Man): Phone number lookup only.
- **Infrastructure providers** (Render, AWS): Hosting and storage.
- **Law enforcement**: When required by valid legal process.

## 4. Data Retention
We retain account data for as long as your account is active, plus 7 years for financial records. You may request deletion by emailing **privacy@c-codit.com**.

## 5. Security
We use TLS encryption for all data in transit, bcrypt hashing for passwords, and access controls for all internal systems. We perform regular security reviews.

## 6. Cookies
We use only essential session cookies. We do not use advertising or tracking cookies.

## 7. Your Rights
Depending on your jurisdiction, you may have rights to: access your data, correct inaccurate data, delete your data, and port your data. Contact **privacy@c-codit.com** to exercise these rights.

## 8. Children
The Platform is not intended for persons under 18. We do not knowingly collect data from children.

## 9. Changes
We will notify you of material changes by email or in-app notice.

## 10. Contact
**Data Controller**: C-codit  
**Email**: privacy@c-codit.com
    `,
  },
  cookies: {
    title: 'Cookie Policy',
    content: `
## What Are Cookies
Cookies are small text files stored on your device when you visit a website.

## Cookies We Use
We use only **strictly necessary cookies**:
- **Session cookie**: Keeps you logged in during your browser session.
- **CSRF token**: Protects against cross-site request forgery attacks.

We do **not** use advertising cookies, analytics cookies, or third-party tracking cookies.

## Managing Cookies
You can disable cookies in your browser settings. Disabling essential cookies will prevent you from logging in.

## Contact
For questions about our cookie use, email **privacy@c-codit.com**.
    `,
  },
};

function inline(text: string): React.ReactNode[] {
  return text.split(/\*\*(.*?)\*\*/g).map((p, i) => (i % 2 === 1 ? <strong key={i} className="font-semibold text-ink-900">{p}</strong> : p));
}

function renderMarkdown(text: string): React.ReactNode {
  const out: React.ReactNode[] = [];
  let list: string[] = [];
  let key = 0;
  const flush = () => {
    if (!list.length) return;
    out.push(<ul key={key++} className="my-3 ml-5 list-disc space-y-1.5">{list.map((l, i) => <li key={i}>{inline(l)}</li>)}</ul>);
    list = [];
  };
  for (const raw of text.trim().split('\n')) {
    const line = raw.trim();
    if (line.startsWith('- ')) { list.push(line.slice(2)); continue; }
    flush();
    if (!line) continue;
    if (line.startsWith('## ')) out.push(<h2 key={key++}>{line.slice(3)}</h2>);
    else out.push(<p key={key++} className="my-3">{inline(line)}</p>);
  }
  flush();
  return out;
}

export default function LegalPage() {
  const { doc = 'terms' } = useParams<{ doc: string }>();
  const key = DOCS[doc] ? doc : 'terms';
  const page = DOCS[key];
  usePageMeta({ title: page.title, description: `C-codit ${page.title}.`, path: `/legal/${key}` });

  return (
    <PublicLayout>
      <div className="site-container max-w-3xl py-14 lg:py-20">
        <nav className="flex gap-6 border-b border-ink-100 mb-10" aria-label="Legal documents">
          {Object.entries(DOCS).map(([k, val]) => (
            <Link key={k} to={`/legal/${k}`}
              className={`-mb-px border-b-2 pb-3 text-sm font-medium transition ${
                key === k ? 'border-ink-900 text-ink-900' : 'border-transparent text-ink-500 hover:text-ink-800'
              }`}>
              {val.title}
            </Link>
          ))}
        </nav>

        <h1 className="text-4xl font-semibold tracking-tight text-ink-950">{page.title}</h1>
        <p className="mt-3 text-sm text-ink-500">Last updated {LAST_UPDATED}</p>

        <div className="prose-legal mt-6">{renderMarkdown(page.content)}</div>

        <div className="mt-14 border-t border-ink-100 pt-8 text-sm text-ink-500">
          Questions? Email <a href="mailto:legal@c-codit.com" className="font-medium text-brand-700 hover:underline">legal@c-codit.com</a>
        </div>
      </div>
    </PublicLayout>
  );
}
