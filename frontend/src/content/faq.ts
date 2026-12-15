export type FaqItem = { q: string; a: string };
export type FaqGroup = { title: string; items: FaqItem[] };

export const FAQ: FaqGroup[] = [
  {
    title: 'Getting started',
    items: [
      {
        q: 'What is C-codit?',
        a: 'C-codit is a prepaid wallet for digital services. You add money once, then use that balance to buy virtual phone numbers, proxies and airtime. eSIM data, gift cards, bill payments and social media growth are on the way and will use the same balance.',
      },
      {
        q: 'How much does it cost to open an account?',
        a: 'Nothing. Creating an account is free and there are no monthly or setup fees. You only pay the price shown for each service you buy.',
      },
      {
        q: 'Do I need to verify my identity?',
        a: 'You only need to confirm your email address to get started. We may ask for more information if we see unusual activity on an account, to keep everyone safe.',
      },
    ],
  },
  {
    title: 'Wallet & payments',
    items: [
      {
        q: 'How do I add money to my wallet?',
        a: 'Go to Wallet and choose card or crypto. Card and bank payments are processed securely by Flutterwave. Crypto payments (USDT, BTC, ETH and many more coins) are processed by NOWPayments. Your balance updates as soon as the payment is confirmed.',
      },
      {
        q: 'What currency is my wallet in?',
        a: 'Wallet balances are held in US dollars. If you pay in another currency, it is converted at the rate shown before you confirm the payment.',
      },
      {
        q: 'Can I withdraw my balance?',
        a: 'Wallet balance is prepaid credit for use on C-codit services, so it cannot be withdrawn to a bank account or sent to another user. Please only add what you plan to spend.',
      },
      {
        q: 'My payment went through but my balance did not update.',
        a: 'Card payments usually reflect within a minute. Crypto payments are credited once the blockchain confirms them, which can take longer depending on the coin. If it has been more than 30 minutes, contact support with your payment reference and we will check it for you.',
      },
    ],
  },
  {
    title: 'Orders & refunds',
    items: [
      {
        q: 'What happens if an order fails?',
        a: 'If a service cannot be delivered, for example a virtual number never receives an SMS code, the money is returned to your wallet automatically. You can see every refund in your Transactions page.',
      },
      {
        q: 'What is the difference between short-term and long-term numbers?',
        a: 'Short-term numbers are for a single verification code and expire after a few minutes. Long-term (rental) numbers stay yours for the period you choose, so you can receive codes from the same number again.',
      },
      {
        q: 'Can I cancel a number if no code arrives?',
        a: 'Yes. If a short-term number has not received a code, you can cancel it from the order page and the full amount goes back to your wallet. Long-term rentals stay active until they expire.',
      },
    ],
  },
  {
    title: 'Security & support',
    items: [
      {
        q: 'How do you keep my money safe?',
        a: 'Every movement of money is recorded in a double-entry ledger, so balances always add up. Payment confirmations are verified directly with the payment provider before your wallet is credited, and duplicate charges are blocked automatically. You can also turn on two-factor authentication in your profile.',
      },
      {
        q: 'Do you store my card details?',
        a: 'No. Card details are entered on Flutterwave\'s secure checkout and never touch our servers.',
      },
      {
        q: 'How do I contact support?',
        a: 'Use the live chat button on any page, or email support@c-codit.com. Include your order or payment reference so we can help faster.',
      },
    ],
  },
];

export const FAQ_HIGHLIGHTS: FaqItem[] = [FAQ[1].items[0], FAQ[2].items[0], FAQ[1].items[2], FAQ[3].items[0]];
