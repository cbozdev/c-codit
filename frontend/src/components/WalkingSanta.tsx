import { useEffect, useState } from 'react';
import FatherChristmas from '@/components/FatherChristmas';
import { currentSeason } from '@/components/Festive';

/**
 * Father Christmas strolls across the bottom of the dashboard: once shortly
 * after it opens, then every few minutes. Only he is clickable (tap for
 * presents); the strip around him lets clicks through. Hidden for users who
 * prefer reduced motion, and outside the festive season.
 */
const WALK_MS = 16000;
const EVERY_MS = 3 * 60 * 1000;

export default function WalkingSanta({ name }: { name?: string | null }) {
  const season = currentSeason();
  const [walk, setWalk] = useState(0); // increments to restart the walk
  const [visible, setVisible] = useState(false);
  const reduce = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  useEffect(() => {
    if (!season || reduce) return;
    const start = () => { setWalk((w) => w + 1); setVisible(true); };
    const first = window.setTimeout(start, 3000);
    const again = window.setInterval(() => { if (!document.hidden) start(); }, EVERY_MS);
    return () => { clearTimeout(first); clearInterval(again); };
  }, [season, reduce]);

  useEffect(() => {
    if (!visible) return;
    const t = window.setTimeout(() => setVisible(false), WALK_MS + 200);
    return () => clearTimeout(t);
  }, [visible, walk]);

  if (!season || reduce || !visible) return null;

  const first = name?.split(' ')[0];
  const greeting = season === 'newyear'
    ? `Happy New Year${first ? `, ${first}` : ''}!`
    : `Merry Christmas${first ? `, ${first}` : ''}!`;

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-[76px] z-30 h-[150px] overflow-hidden lg:bottom-3 lg:left-[17rem]" aria-hidden={false}>
      <div key={walk} className="santa-walk pointer-events-auto absolute bottom-0" style={{ animationDuration: `${WALK_MS}ms` }}>
        <div className="santa-bob relative">
          <FatherChristmas
            size="sm"
            greeting={greeting}
            bubbleClass="-top-2 left-[104px] px-3 py-1.5 text-xs"
            className="!w-[104px]"
          />
          {/* boots */}
          <div className="absolute -bottom-[6px] left-1/2 flex -translate-x-1/2 gap-5" aria-hidden>
            <span className="santa-boot santa-boot-l" />
            <span className="santa-boot santa-boot-r" />
          </div>
        </div>
      </div>
    </div>
  );
}
