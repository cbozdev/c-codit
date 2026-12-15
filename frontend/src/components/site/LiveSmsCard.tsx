import { useEffect, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';

const DEMOS = [
  { app: 'WhatsApp', number: '+1 (628) 555-0143', code: '482913' },
  { app: 'Telegram', number: '+44 7700 900418',   code: '61207' },
  { app: 'Google',   number: '+1 (415) 555-0172', code: '730584' },
];

/** Hero demo: a number waits for its SMS, then the code types itself in. Loops through a few apps. */
export default function LiveSmsCard({ className = '' }: { className?: string }) {
  const reduce = useReducedMotion();
  const [i, setI] = useState(0);
  const [typed, setTyped] = useState(reduce ? DEMOS[0].code.length : 0);
  const demo = DEMOS[i];
  const done = typed >= demo.code.length;

  useEffect(() => {
    if (reduce) return;
    let t: ReturnType<typeof setTimeout>;
    if (typed === 0) t = setTimeout(() => setTyped(1), 1600);                  // waiting for SMS
    else if (!done) t = setTimeout(() => setTyped((n) => n + 1), 90);           // digits arrive
    else t = setTimeout(() => { setI((n) => (n + 1) % DEMOS.length); setTyped(0); }, 2600); // hold, next app
    return () => clearTimeout(t);
  }, [typed, done, reduce]);

  const shown = demo.code.slice(0, typed).padEnd(demo.code.length, '·');
  const pretty = shown.length === 6 ? `${shown.slice(0, 3)} ${shown.slice(3)}` : shown;

  return (
    <div className={`relative overflow-hidden rounded-3xl bg-white p-6 shadow-lift ${className}`}>
      <div className="relative flex items-center justify-between gap-3 text-xs font-medium text-ink-500">
        <AnimatePresence mode="wait">
          <motion.span key={demo.app} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }}>
            <span className="text-ink-950 font-semibold">{demo.app}</span> · {demo.number}
          </motion.span>
        </AnimatePresence>
        {done ? (
          <motion.span key={`ok-${i}`} initial={{ scale: 0.8, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}
            className="rounded-full bg-brand-300 px-2.5 py-0.5 font-semibold text-ink-950">Code received</motion.span>
        ) : (
          <span className="flex items-center gap-1.5 rounded-full bg-sun-300/50 px-2.5 py-0.5 text-sun-600">
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-sun-500" /> Waiting for SMS
          </span>
        )}
      </div>
      <div className={`relative mt-4 font-mono text-[2.1rem] font-medium tracking-[0.18em] tabular-nums transition-colors ${done ? 'text-iris-600' : 'text-ink-950'}`} aria-label={`Example code ${demo.code}`}>
        {pretty}
      </div>
      <div className="relative mt-1 text-sm text-ink-500">{done ? 'Arrived seconds after purchase' : 'Number active, listening for messages'}</div>
    </div>
  );
}
