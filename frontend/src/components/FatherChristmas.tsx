import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { currentSeason } from '@/components/Festive';

/**
 * Interactive Father Christmas for the sign-in / sign-up screens.
 *  - eyes follow the pointer (or the field being typed in), and he blinks
 *  - covers his eyes while a password is being typed (`covering`)
 *  - tap him: he laughs, waves and throws a handful of presents
 * Drawn inline as SVG, so it is crisp at any size and costs no downloads.
 * Renders nothing outside the festive season.
 */
/** What Father Christmas says on the auth screens. */
export function santaGreeting(page: 'login' | 'register', short = false): string {
  const ny = currentSeason() === 'newyear';
  if (page === 'login') return ny ? 'Happy New Year!' : short ? 'Welcome back!' : 'Welcome back! Tap me.';
  return ny ? 'New year, new wallet!' : short ? 'Merry Christmas!' : 'Merry Christmas! Tap me.';
}

type Props = {
  greeting: string;
  covering?: boolean;
  size?: 'lg' | 'sm';
  /** Overrides where the speech bubble sits (used by the walking dashboard Santa). */
  bubbleClass?: string;
  className?: string;
};

// Eye centres and the resting / covering positions of the mittens, in SVG units.
const EYE_L = { x: 89, y: 104 };
const EYE_R = { x: 111, y: 104 };
const SHOULDER_L = { x: 56, y: 172 };
const SHOULDER_R = { x: 144, y: 172 };
const REST_L = { x: 40, y: 206 };
const REST_R = { x: 160, y: 206 };
const WAVE_R = { x: 176, y: 132 };

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const mix = (p: { x: number; y: number }, q: { x: number; y: number }, t: number) => ({ x: lerp(p.x, q.x, t), y: lerp(p.y, q.y, t) });

type Gift = { id: number; dx: number; rot: number; color: string; ribbon: string; delay: number };
const GIFT_COLORS = [
  ['#cdff57', '#7c3aed'], ['#ffffff', '#d62f2f'], ['#f4c542', '#1f7a4a'], ['#7c3aed', '#cdff57'], ['#d62f2f', '#f4c542'],
];

export default function FatherChristmas({ greeting, covering = false, size = 'lg', className = '', bubbleClass }: Props) {
  const season = currentSeason();
  const uid = useId().replace(/:/g, '');
  const coatId = `fc-coat-${uid}`, faceId = `fc-face-${uid}`;
  const svgRef = useRef<SVGSVGElement>(null);
  const pupilL = useRef<SVGCircleElement>(null);
  const pupilR = useRef<SVGCircleElement>(null);
  const armL = useRef<SVGPathElement>(null);
  const armR = useRef<SVGPathElement>(null);
  const mitL = useRef<SVGGElement>(null);
  const mitR = useRef<SVGGElement>(null);

  const target = useRef({ x: 0, y: 0 });       // where the pupils want to be (-1..1)
  const look = useRef({ x: 0, y: 0 });
  const cover = useRef(0);
  const coverTarget = useRef(0);
  const waveUntil = useRef(0);
  const waveAmt = useRef(0);

  const [laughing, setLaughing] = useState(false);
  const [blink, setBlink] = useState(false);
  const [gifts, setGifts] = useState<Gift[]>([]);
  const [msg, setMsg] = useState<string | null>(null);
  const giftId = useRef(0);

  const reduce = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  useEffect(() => { coverTarget.current = covering ? 1 : 0; }, [covering]);

  // Wave hello shortly after he arrives.
  useEffect(() => {
    if (!season) return;
    const t = window.setTimeout(() => { waveUntil.current = performance.now() + 1700; }, 650);
    return () => clearTimeout(t);
  }, [season]);

  // Look at a point on screen.
  const lookAt = useCallback((cx: number, cy: number) => {
    const svg = svgRef.current;
    if (!svg) return;
    const r = svg.getBoundingClientRect();
    const ex = r.left + r.width * 0.5;
    const ey = r.top + r.height * 0.47;
    const dx = cx - ex, dy = cy - ey;
    const d = Math.max(1, Math.hypot(dx, dy));
    const k = Math.min(1, d / 220);
    target.current = { x: (dx / d) * k, y: (dy / d) * k };
  }, []);

  useEffect(() => {
    if (!season) return;
    const onMove = (e: PointerEvent) => lookAt(e.clientX, e.clientY);
    const onFocus = (e: FocusEvent) => {
      const el = e.target as HTMLElement | null;
      if (!el || !el.getBoundingClientRect) return;
      const r = el.getBoundingClientRect();
      lookAt(r.left + Math.min(r.width, 160), r.top + r.height / 2);
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('pointerdown', onMove, { passive: true });
    document.addEventListener('focusin', onFocus);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerdown', onMove);
      document.removeEventListener('focusin', onFocus);
    };
  }, [season, lookAt]);

  // Animation loop: eases pupils and arms; writes straight to the SVG.
  useEffect(() => {
    if (!season) return;
    let raf = 0;
    const tick = (now: number) => {
      const ease = reduce ? 1 : 0.16;
      look.current.x = lerp(look.current.x, target.current.x, ease);
      look.current.y = lerp(look.current.y, target.current.y, ease);
      cover.current = lerp(cover.current, coverTarget.current, reduce ? 1 : 0.14);
      const waving = now < waveUntil.current;
      waveAmt.current = lerp(waveAmt.current, waving ? 1 : 0, reduce ? 1 : 0.12);

      const px = look.current.x * 2.8, py = look.current.y * 2.6;
      pupilL.current?.setAttribute('cx', String(EYE_L.x + px));
      pupilL.current?.setAttribute('cy', String(EYE_L.y + py));
      pupilR.current?.setAttribute('cx', String(EYE_R.x + px));
      pupilR.current?.setAttribute('cy', String(EYE_R.y + py));

      const c = cover.current;
      const l = mix(REST_L, { x: EYE_L.x - 2, y: EYE_L.y + 2 }, c);
      let r = mix(REST_R, { x: EYE_R.x + 2, y: EYE_R.y + 2 }, c);
      if (waveAmt.current > 0.01) {
        const wobble = reduce ? 0 : Math.sin(now / 110) * 9;
        r = mix(r, { x: WAVE_R.x + wobble, y: WAVE_R.y - Math.abs(wobble) * 0.3 }, waveAmt.current * (1 - c));
      }
      const arm = (s: { x: number; y: number }, m: { x: number; y: number }, side: number) =>
        `M${s.x} ${s.y} Q${lerp(s.x, m.x, 0.5) + side * 14} ${lerp(s.y, m.y, 0.5) + 6} ${m.x} ${m.y}`;
      armL.current?.setAttribute('d', arm(SHOULDER_L, l, -1));
      armR.current?.setAttribute('d', arm(SHOULDER_R, r, 1));
      mitL.current?.setAttribute('transform', `translate(${l.x} ${l.y}) rotate(${lerp(0, 25, c)})`);
      mitR.current?.setAttribute('transform', `translate(${r.x} ${r.y}) rotate(${lerp(0, -25, c) + waveAmt.current * -20})`);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [season, reduce]);

  // Blink now and then.
  useEffect(() => {
    if (!season || reduce) return;
    let t: number;
    const loop = () => {
      t = window.setTimeout(() => {
        setBlink(true);
        window.setTimeout(() => setBlink(false), 140);
        loop();
      }, 2600 + Math.random() * 3200);
    };
    loop();
    return () => clearTimeout(t);
  }, [season, reduce]);

  useEffect(() => {
    if (covering) setMsg('No peeking, I promise!');
    else setMsg(null);
  }, [covering]);

  const onTap = () => {
    setLaughing(true);
    waveUntil.current = performance.now() + 1400;
    setMsg(season === 'newyear' ? 'Happy New Year!' : 'Ho ho ho! Merry Christmas!');
    const base = giftId.current;
    const fresh: Gift[] = Array.from({ length: 5 }, (_, i) => {
      const [color, ribbon] = GIFT_COLORS[(base + i) % GIFT_COLORS.length];
      return { id: base + i, dx: (i - 2) * 34 + (Math.random() - 0.5) * 24, rot: (Math.random() - 0.5) * 70, color, ribbon, delay: i * 45 };
    });
    giftId.current += fresh.length;
    setGifts((g) => [...g, ...fresh]);
    window.setTimeout(() => setGifts((g) => g.filter((x) => !fresh.includes(x))), 1700);
    window.setTimeout(() => { setLaughing(false); setMsg((m) => (m && m.startsWith('No peeking') ? m : null)); }, 1600);
  };

  if (!season) return null;

  const bubble = msg ?? greeting;
  const lg = size === 'lg';

  return (
    <div className={`father-christmas fc-enter relative select-none ${lg ? 'w-[200px]' : 'w-[132px]'} ${className}`}>
      {/* Speech bubble */}
      <div
        key={bubble}
        className={`fc-bubble absolute z-10 whitespace-nowrap rounded-2xl bg-white font-semibold text-ink-950 shadow-lg ${
          bubbleClass ?? (lg ? 'left-[176px] top-6 px-4 py-2.5 text-sm' : 'left-[124px] top-3 px-3 py-2 text-[13px]')
        }`}
        aria-live="polite"
      >
        {bubble}
        <span className="absolute top-1/2 -left-1.5 h-3 w-3 -translate-y-1/2 rotate-45 bg-white" />
      </div>

      <button
        type="button"
        onClick={onTap}
        aria-label="Tap Father Christmas"
        className="block w-full rounded-3xl focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-300"
      >
        <svg ref={svgRef} viewBox="0 0 200 222" className={`w-full overflow-visible ${laughing && !reduce ? 'fc-laugh' : ''}`} aria-hidden>
          <defs>
            <radialGradient id={coatId} cx="50%" cy="20%" r="80%">
              <stop offset="0" stopColor="#ef4444" /><stop offset="1" stopColor="#b91c1c" />
            </radialGradient>
            <radialGradient id={faceId} cx="45%" cy="35%" r="70%">
              <stop offset="0" stopColor="#ffdcc4" /><stop offset="1" stopColor="#f2b896" />
            </radialGradient>
          </defs>

          {/* shadow */}
          <ellipse cx="100" cy="219" rx="70" ry="4" fill="#000" opacity=".15" />

          {/* coat */}
          <path d="M28 222 C28 176 56 156 100 156 C144 156 172 176 172 222 Z" fill={`url(#${coatId})`} />
          <rect x="92" y="168" width="16" height="54" fill="#fff" />
          <rect x="30" y="196" width="140" height="12" fill="#2b1d1d" />
          <rect x="87" y="192" width="26" height="20" rx="4" fill="none" stroke="#f4c542" strokeWidth="3.5" />

          {/* ears + face */}
          <circle cx="66" cy="110" r="8" fill="#f2b896" />
          <circle cx="134" cy="110" r="8" fill="#f2b896" />
          <ellipse cx="100" cy="108" rx="34" ry="32" fill={`url(#${faceId})`} />
          <circle cx="77" cy="118" r="7" fill="#f08a7a" opacity=".55" />
          <circle cx="123" cy="118" r="7" fill="#f08a7a" opacity=".55" />

          {/* beard */}
          <g fill="#fff">
            <path d="M60 112 C52 150 70 184 100 190 C130 184 148 150 140 112 C128 132 72 132 60 112 Z" />
            <circle cx="70" cy="160" r="12" /><circle cx="84" cy="176" r="12" /><circle cx="100" cy="182" r="12" />
            <circle cx="116" cy="176" r="12" /><circle cx="130" cy="160" r="12" />
          </g>
          <path d="M70 150 C80 170 120 170 130 150" stroke="#e6e9f2" strokeWidth="2" fill="none" />

          {/* mouth */}
          {laughing
            ? <ellipse cx="100" cy="137" rx="8" ry="6.5" fill="#7a1f1f" />
            : <path d="M93 135 Q100 141 107 135" stroke="#7a1f1f" strokeWidth="2.6" fill="none" strokeLinecap="round" />}

          {/* moustache + nose */}
          <path d="M100 123 C92 115 76 117 70 129 C80 134 93 133 100 127 C107 133 120 134 130 129 C124 117 108 115 100 123 Z" fill="#fff" />
          <circle cx="100" cy="117" r="7.5" fill="#ec8b74" />
          <circle cx="97.5" cy="114.5" r="2.2" fill="#fff" opacity=".5" />

          {/* eyes */}
          <g style={{ transformOrigin: '100px 104px', transform: blink || laughing ? 'scaleY(0.12)' : 'none', transition: 'transform 90ms' }}>
            <ellipse cx={EYE_L.x} cy={EYE_L.y} rx="6" ry="6.6" fill="#fff" />
            <ellipse cx={EYE_R.x} cy={EYE_R.y} rx="6" ry="6.6" fill="#fff" />
            <circle ref={pupilL} cx={EYE_L.x} cy={EYE_L.y} r="3.4" fill="#2a1b14" />
            <circle ref={pupilR} cx={EYE_R.x} cy={EYE_R.y} r="3.4" fill="#2a1b14" />
          </g>
          {/* brows */}
          <rect x="78" y="90" width="20" height="7" rx="3.5" fill="#fff" transform={`rotate(${laughing ? -12 : -6} 88 93)`} />
          <rect x="102" y="90" width="20" height="7" rx="3.5" fill="#fff" transform={`rotate(${laughing ? 12 : 6} 112 93)`} />

          {/* hat */}
          <g className="fc-hat">
            <path d="M62 80 Q64 34 108 25 Q146 19 164 50 Q156 58 146 55 Q136 64 140 80 Z" fill={`url(#${coatId})`} />
            <g className="fc-pompom"><circle cx="166" cy="52" r="10.5" fill="#fff" /></g>
            <rect x="57" y="72" width="88" height="18" rx="9" fill="#fff" />
          </g>

          {/* arms (drawn last so mittens can cover the eyes) */}
          <path ref={armL} d="" stroke={`url(#${coatId})`} strokeWidth="19" strokeLinecap="round" fill="none" />
          <path ref={armR} d="" stroke={`url(#${coatId})`} strokeWidth="19" strokeLinecap="round" fill="none" />
          <g ref={mitL} transform={`translate(${REST_L.x} ${REST_L.y})`}>
            <circle r="10" cy="-6" fill="#fff" />
            <ellipse rx="11" ry="12" cy="4" fill="#1f7a4a" />
            <ellipse rx="4.5" ry="6" cx="9" cy="0" fill="#1f7a4a" />
          </g>
          <g ref={mitR} transform={`translate(${REST_R.x} ${REST_R.y})`}>
            <circle r="10" cy="-6" fill="#fff" />
            <ellipse rx="11" ry="12" cy="4" fill="#1f7a4a" />
            <ellipse rx="4.5" ry="6" cx="-9" cy="0" fill="#1f7a4a" />
          </g>
        </svg>
      </button>

      {/* presents */}
      <div className="pointer-events-none absolute left-1/2 top-[55%]" aria-hidden>
        {gifts.map((g) => (
          <svg
            key={g.id}
            viewBox="0 0 20 20"
            className={`fc-gift absolute ${lg ? 'h-6 w-6' : 'h-4 w-4'}`}
            style={{ ['--dx' as string]: `${g.dx * (lg ? 1 : 0.6)}px`, ['--rot' as string]: `${g.rot}deg`, animationDelay: `${g.delay}ms` }}
          >
            <rect x="1" y="6" width="18" height="13" rx="2" fill={g.color} />
            <rect x="0" y="4" width="20" height="5" rx="1.5" fill={g.color} stroke="#0002" strokeWidth=".6" />
            <rect x="8.5" y="4" width="3" height="15" fill={g.ribbon} />
            <path d="M10 4 C6 -1 3 3 10 4 C17 3 14 -1 10 4" fill={g.ribbon} />
          </svg>
        ))}
      </div>
    </div>
  );
}
