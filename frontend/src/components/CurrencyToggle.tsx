import { useCurrency } from '@/context/currency';

/**
 * ₦ / $ switch for how amounts are shown. The wallet itself stays in dollars;
 * this only changes the display (see context/currency.ts).
 */
export function CurrencyToggle({ className = '' }: { className?: string }) {
  const display = useCurrency((s) => s.display);
  const setDisplay = useCurrency((s) => s.setDisplay);
  const naira = display === 'NGN';
  return (
    <div
      role="radiogroup"
      aria-label="Show amounts in"
      title={naira ? 'Showing amounts in naira' : 'Showing amounts in US dollars'}
      className={`inline-flex items-center rounded-full border border-ink-200 bg-ink-50 p-0.5 text-xs font-semibold dark:border-ink-700 dark:bg-ink-900 ${className}`}
    >
      {(['NGN', 'USD'] as const).map((c) => (
        <button
          key={c}
          type="button"
          role="radio"
          aria-checked={display === c}
          aria-label={c === 'NGN' ? 'Naira' : 'US dollars'}
          onClick={() => setDisplay(c)}
          className={`h-7 w-7 rounded-full transition ${
            display === c
              ? 'bg-white text-ink-950 shadow-sm dark:bg-ink-700 dark:text-white'
              : 'text-ink-500 hover:text-ink-950 dark:hover:text-white'
          }`}
        >
          {c === 'NGN' ? '₦' : '$'}
        </button>
      ))}
    </div>
  );
}
