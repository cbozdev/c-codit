import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { animate, motion, useReducedMotion } from 'framer-motion';
import { formatMoney } from '@/lib/format';

/** Fades and lifts its children into place the first time they scroll into view. */
export function Reveal({ children, delay = 0, className, y = 18 }: { children: ReactNode; delay?: number; className?: string; y?: number }) {
  const reduce = useReducedMotion();
  return (
    <motion.div
      className={className}
      initial={reduce ? false : { opacity: 0, y }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: '-60px' }}
      transition={{ duration: 0.55, delay, ease: [0.22, 1, 0.36, 1] }}
    >
      {children}
    </motion.div>
  );
}

/** Staggers a list of children as they enter the viewport. */
export function Stagger({ children, className, as = 'div' }: { children: ReactNode; className?: string; as?: 'div' | 'ol' | 'ul' }) {
  const reduce = useReducedMotion();
  const Comp = motion[as];
  return (
    <Comp
      className={className}
      initial={reduce ? false : 'hidden'}
      whileInView="show"
      viewport={{ once: true, margin: '-60px' }}
      variants={{ hidden: {}, show: { transition: { staggerChildren: 0.07 } } }}
    >
      {children}
    </Comp>
  );
}

export const staggerItem = {
  hidden: { opacity: 0, y: 16 },
  show: { opacity: 1, y: 0, transition: { duration: 0.45, ease: [0.22, 1, 0.36, 1] } },
};

/** Money amount that counts smoothly from its previous value to the new one. */
export function MoneyCounter({ minor, currency = 'USD', className }: { minor: number; currency?: string; className?: string }) {
  const reduce = useReducedMotion();
  const [shown, setShown] = useState(minor);
  const prev = useRef(minor);

  useEffect(() => {
    if (reduce || prev.current === minor || document.hidden) { setShown(minor); prev.current = minor; return; }
    const controls = animate(prev.current, minor, {
      duration: 0.9,
      ease: [0.22, 1, 0.36, 1],
      onUpdate: (v) => setShown(Math.round(v)),
    });
    prev.current = minor;
    // Browsers pause animations in hidden windows; make sure the real amount always shows.
    const settle = setTimeout(() => setShown(minor), 1100);
    return () => { controls.stop(); clearTimeout(settle); };
  }, [minor, reduce]);

  return <span className={className}>{formatMoney(shown, currency)}</span>;
}
