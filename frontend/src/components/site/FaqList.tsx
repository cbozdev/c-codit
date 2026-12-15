import { Plus } from 'lucide-react';
import type { FaqItem } from '@/content/faq';

export function FaqList({ items }: { items: FaqItem[] }) {
  return (
    <div className="space-y-3">
      {items.map(({ q, a }) => (
        <details key={q} className="group overflow-hidden rounded-3xl border-2 border-ink-100 bg-white transition open:border-iris-200 [&_summary::-webkit-details-marker]:hidden">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-5 py-4 text-left text-base font-semibold text-ink-950 sm:text-lg">
            {q}
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-ink-50 text-ink-700 transition group-open:bg-iris-600 group-open:text-white">
              <Plus className="h-4 w-4 transition-transform duration-300 group-open:rotate-45" />
            </span>
          </summary>
          <p className="max-w-2xl px-5 pb-5 leading-relaxed text-ink-600">{a}</p>
        </details>
      ))}
    </div>
  );
}
