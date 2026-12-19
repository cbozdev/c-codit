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
  const id = (n: string) => `fc-${n}-${uid}`;
  const u = (n: string) => `url(#${id(n)})`;
  const svgRef = useRef<SVGSVGElement>(null);
  const pupilL = useRef<SVGGElement>(null);
  const pupilR = useRef<SVGGElement>(null);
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
  const lastSig = useRef('');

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

      const px = look.current.x * 2.2, py = look.current.y * 1.7;
      const c = cover.current;
      // Skip DOM writes when nothing moved, so an idle Santa costs nothing.
      const sig = `${px.toFixed(2)}|${py.toFixed(2)}|${c.toFixed(3)}|${waveAmt.current.toFixed(3)}|${waveAmt.current > 0.01 ? Math.round(now / 16) : 0}`;
      if (sig === lastSig.current) { raf = requestAnimationFrame(tick); return; }
      lastSig.current = sig;
      const eye = `translate(${px.toFixed(2)} ${py.toFixed(2)})`;
      pupilL.current?.setAttribute('transform', eye);
      pupilR.current?.setAttribute('transform', eye);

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
          bubbleClass ?? (lg ? 'left-[176px] top-6 px-4 py-2.5 text-sm' : 'left-[150px] top-1 px-3 py-2 text-[13px]')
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
            <radialGradient id={id('coat')} cx="42%" cy="18%" r="95%">
              <stop offset="0" stopColor="#f0463c" /><stop offset=".45" stopColor="#c8211c" /><stop offset="1" stopColor="#7d0d0c" />
            </radialGradient>
            <linearGradient id={id('sleeve')} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="#e2342c" /><stop offset="1" stopColor="#9b1512" />
            </linearGradient>
            <radialGradient id={id('hat')} cx="35%" cy="30%" r="85%">
              <stop offset="0" stopColor="#f14a3f" /><stop offset=".6" stopColor="#c41e1a" /><stop offset="1" stopColor="#860f0d" />
            </radialGradient>
            <radialGradient id={id('fur')} cx="40%" cy="30%" r="80%">
              <stop offset="0" stopColor="#ffffff" /><stop offset=".65" stopColor="#f3f5f9" /><stop offset="1" stopColor="#d5dbe6" />
            </radialGradient>
            <linearGradient id={id('beard')} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#ffffff" /><stop offset=".55" stopColor="#f1f3f8" /><stop offset="1" stopColor="#d3d9e4" />
            </linearGradient>
            <radialGradient id={id('skin')} cx="45%" cy="38%" r="70%">
              <stop offset="0" stopColor="#ffe3d1" /><stop offset=".6" stopColor="#f6c2a3" /><stop offset="1" stopColor="#e0997a" />
            </radialGradient>
            <radialGradient id={id('cheek')} cx="50%" cy="50%" r="50%">
              <stop offset="0" stopColor="#ff7f73" stopOpacity=".75" /><stop offset="1" stopColor="#ff7f73" stopOpacity="0" />
            </radialGradient>
            <radialGradient id={id('nose')} cx="38%" cy="32%" r="75%">
              <stop offset="0" stopColor="#ffc9b6" /><stop offset=".55" stopColor="#f19a83" /><stop offset="1" stopColor="#cf6f5c" />
            </radialGradient>
            <linearGradient id={id('belt')} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#4a3530" /><stop offset=".5" stopColor="#2a1c19" /><stop offset="1" stopColor="#140c0b" />
            </linearGradient>
            <linearGradient id={id('gold')} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="#fff1b0" /><stop offset=".35" stopColor="#f2c14e" /><stop offset=".7" stopColor="#c98f12" /><stop offset="1" stopColor="#8a5a00" />
            </linearGradient>
            <radialGradient id={id('glove')} cx="35%" cy="30%" r="80%">
              <stop offset="0" stopColor="#4b3f3b" /><stop offset=".6" stopColor="#221a18" /><stop offset="1" stopColor="#0d0908" />
            </radialGradient>
            <radialGradient id={id('iris')} cx="50%" cy="50%" r="50%">
              <stop offset="0" stopColor="#8fb6e8" /><stop offset=".7" stopColor="#4a78b5" /><stop offset="1" stopColor="#2c4f80" />
            </radialGradient>
            <radialGradient id={id('shadow')} cx="50%" cy="50%" r="50%">
              <stop offset="0" stopColor="#000" stopOpacity=".28" /><stop offset="1" stopColor="#000" stopOpacity="0" />
            </radialGradient>
          </defs>

          {/* ground shadow */}
          <ellipse cx="100" cy="219" rx="78" ry="6" fill={u('shadow')} />

          {/* coat */}
          <path d="M24 222 C24 184 46 163 80 158 L120 158 C154 163 176 184 176 222 Z" fill={u('coat')} />
          <path d="M44 222 C46 200 54 184 66 174" stroke="#7d0d0c" strokeOpacity=".45" strokeWidth="3" fill="none" strokeLinecap="round" />
          <path d="M156 222 C154 200 146 184 134 174" stroke="#7d0d0c" strokeOpacity=".45" strokeWidth="3" fill="none" strokeLinecap="round" />
          <path d="M60 170 C70 164 82 162 92 162" stroke="#ff8a7a" strokeOpacity=".35" strokeWidth="2" fill="none" strokeLinecap="round" />
          {/* fur placket */}
          <g fill={u('fur')}>
            <rect x="89" y="168" width="22" height="54" rx="6" />
            <circle cx="89" cy="176" r="4" /><circle cx="89" cy="186" r="4" /><circle cx="89" cy="212" r="4" />
            <circle cx="111" cy="176" r="4" /><circle cx="111" cy="186" r="4" /><circle cx="111" cy="212" r="4" />
          </g>
          {/* belt */}
          <rect x="26" y="197" width="148" height="14" rx="2" fill={u('belt')} />
          <path d="M28 200 H84 M116 200 H172 M28 208 H84 M116 208 H172" stroke="#6b4c42" strokeWidth=".8" strokeDasharray="2.5 2" />
          <rect x="84" y="192.5" width="32" height="23" rx="3.5" fill="none" stroke={u('gold')} strokeWidth="4.5" />
          <rect x="84" y="192.5" width="32" height="23" rx="3.5" fill="none" stroke="#fff6cf" strokeOpacity=".5" strokeWidth=".8" />
          <rect x="98" y="196" width="4" height="16" rx="1.5" fill={u('gold')} />

          {/* ears */}
          <ellipse cx="67" cy="110" rx="7.5" ry="9" fill={u('skin')} />
          <ellipse cx="133" cy="110" rx="7.5" ry="9" fill={u('skin')} />
          <path d="M66 106 C63 109 64 114 67 116" stroke="#d48a6c" strokeWidth="1.5" fill="none" strokeLinecap="round" />
          <path d="M134 106 C137 109 136 114 133 116" stroke="#d48a6c" strokeWidth="1.5" fill="none" strokeLinecap="round" />

          {/* face */}
          <ellipse cx="100" cy="108" rx="33" ry="31" fill={u('skin')} />
          <ellipse cx="79" cy="118" rx="10" ry="8" fill={u('cheek')} />
          <ellipse cx="121" cy="118" rx="10" ry="8" fill={u('cheek')} />

          {/* beard: big soft mass with curls and strands */}
          <g fill={u('beard')}>
            <path d="M61 108 C54 130 56 158 70 176 C80 189 90 196 100 201 C110 196 120 189 130 176 C144 158 146 130 139 108 C132 124 118 131 100 131 C82 131 68 124 61 108 Z" />
            <circle cx="66" cy="160" r="11" /><circle cx="76" cy="176" r="11" /><circle cx="88" cy="189" r="10" />
            <circle cx="100" cy="194" r="10" /><circle cx="112" cy="189" r="10" /><circle cx="124" cy="176" r="11" /><circle cx="134" cy="160" r="11" />
            <circle cx="60" cy="140" r="8" /><circle cx="140" cy="140" r="8" />
          </g>
          <g stroke="#cfd6e2" strokeWidth="1.2" fill="none" strokeLinecap="round" opacity=".9">
            <path d="M70 142 C72 156 78 168 86 180" /><path d="M82 146 C84 160 88 172 94 186" /><path d="M100 150 C100 164 100 176 100 190" />
            <path d="M118 146 C116 160 112 172 106 186" /><path d="M130 142 C128 156 122 168 114 180" />
            <path d="M64 150 C66 160 70 168 74 174" /><path d="M136 150 C134 160 130 168 126 174" />
          </g>

          {/* mouth */}
          {laughing ? (
            <g>
              <path d="M90 134 C92 146 108 146 110 134 C104 136 96 136 90 134 Z" fill="#6e1616" />
              <path d="M92 135 C96 136.5 104 136.5 108 135 L107.5 137 C103 138 97 138 92.5 137 Z" fill="#fff" />
              <ellipse cx="100" cy="142" rx="5" ry="2.6" fill="#e0625a" />
            </g>
          ) : (
            <path d="M93 135.5 Q100 140.5 107 135.5" stroke="#8a2a24" strokeWidth="2.4" fill="none" strokeLinecap="round" />
          )}

          {/* moustache */}
          <g fill={u('fur')} stroke="#dfe4ec" strokeWidth=".8">
            <path d="M100 125 C95 119 85 118 77 122 C70 126 66 133 61 131 C64 140 78 142 89 137 C95 134 98 131 100 128 Z" />
            <path d="M100 125 C105 119 115 118 123 122 C130 126 134 133 139 131 C136 140 122 142 111 137 C105 134 102 131 100 128 Z" />
          </g>
          <path d="M70 131 C78 133 86 132 93 128 M130 131 C122 133 114 132 107 128" stroke="#d3d9e4" strokeWidth="1" fill="none" strokeLinecap="round" />

          {/* nose */}
          <ellipse cx="100" cy="118" rx="8" ry="7.2" fill={u('nose')} />
          <ellipse cx="97.2" cy="115" rx="2.6" ry="1.8" fill="#fff" opacity=".6" />

          {/* eyes */}
          <g style={{ transformOrigin: '100px 104px', transform: blink || laughing ? 'scaleY(0.1)' : 'none', transition: 'transform 90ms' }}>
            <ellipse cx={EYE_L.x} cy={EYE_L.y} rx="5.4" ry="4.8" fill="#fbfbfe" />
            <ellipse cx={EYE_R.x} cy={EYE_R.y} rx="5.4" ry="4.8" fill="#fbfbfe" />
            <g ref={pupilL}>
              <circle cx={EYE_L.x} cy={EYE_L.y} r="3" fill={u('iris')} />
              <circle cx={EYE_L.x} cy={EYE_L.y} r="1.45" fill="#14141f" />
              <circle cx={EYE_L.x - 1} cy={EYE_L.y - 1.1} r=".85" fill="#fff" />
            </g>
            <g ref={pupilR}>
              <circle cx={EYE_R.x} cy={EYE_R.y} r="3" fill={u('iris')} />
              <circle cx={EYE_R.x} cy={EYE_R.y} r="1.45" fill="#14141f" />
              <circle cx={EYE_R.x - 1} cy={EYE_R.y - 1.1} r=".85" fill="#fff" />
            </g>
          </g>
          {/* upper lids give the eyes a kind, smiling shape */}
          <path d={`M${EYE_L.x - 6} ${EYE_L.y - 1.5} Q${EYE_L.x} ${EYE_L.y - 7.5} ${EYE_L.x + 6} ${EYE_L.y - 1.5}`} stroke="#d99a7d" strokeWidth="1.6" fill="none" strokeLinecap="round" />
          <path d={`M${EYE_R.x - 6} ${EYE_R.y - 1.5} Q${EYE_R.x} ${EYE_R.y - 7.5} ${EYE_R.x + 6} ${EYE_R.y - 1.5}`} stroke="#d99a7d" strokeWidth="1.6" fill="none" strokeLinecap="round" />
          <path d={`M${EYE_L.x + 4} ${EYE_L.y + 5.5} q3 1.5 5 -.5 M${EYE_R.x - 4} ${EYE_R.y + 5.5} q-3 1.5 -5 -.5`} stroke="#e1a68a" strokeWidth="1" fill="none" strokeLinecap="round" />

          {/* spectacles */}
          <g stroke={u('gold')} strokeWidth="1.4" fill="#fff" fillOpacity=".07">
            <circle cx={EYE_L.x} cy={EYE_L.y + 1} r="8.2" />
            <circle cx={EYE_R.x} cy={EYE_R.y + 1} r="8.2" />
            <path d={`M${EYE_L.x + 8} ${EYE_L.y} Q100 ${EYE_L.y - 3} ${EYE_R.x - 8} ${EYE_R.y}`} fill="none" />
            <path d={`M${EYE_L.x - 8} ${EYE_L.y} L68 ${EYE_L.y - 2} M${EYE_R.x + 8} ${EYE_R.y} L132 ${EYE_R.y - 2}`} fill="none" />
          </g>
          <path d={`M${EYE_L.x - 5} ${EYE_L.y - 3} q2 -2.5 5 -3 M${EYE_R.x - 5} ${EYE_R.y - 3} q2 -2.5 5 -3`} stroke="#fff" strokeOpacity=".7" strokeWidth="1" fill="none" strokeLinecap="round" />

          {/* bushy brows */}
          <g fill={u('fur')} stroke="#dde2ea" strokeWidth=".7">
            <path d="M76 96 C79 89 88 86 97 90 C94 92 92 92 90 93 C86 93 81 95 76 96 Z" transform={`rotate(${laughing ? -7 : 0} 88 92)`} />
            <path d="M124 96 C121 89 112 86 103 90 C106 92 108 92 110 93 C114 93 119 95 124 96 Z" transform={`rotate(${laughing ? 7 : 0} 112 92)`} />
          </g>

          {/* hat */}
          <g className="fc-hat">
            <path d="M58 82 C56 52 74 27 106 22 C133 18 152 30 161 48 C165 56 167 62 165 67 C157 60 149 58 143 62 C141 68 142 76 143 82 Z" fill={u('hat')} />
            <path d="M106 24 C124 30 138 44 144 62 C139 50 128 38 110 31 Z" fill="#7d0d0c" opacity=".35" />
            <path d="M74 40 C82 32 94 27 104 26" stroke="#ff9d8f" strokeOpacity=".45" strokeWidth="2.2" fill="none" strokeLinecap="round" />
            <g className="fc-pompom" fill={u('fur')}>
              <circle cx="166" cy="64" r="9.5" />
              <circle cx="159" cy="60" r="5.5" /><circle cx="173" cy="60" r="5.5" /><circle cx="160" cy="70" r="5.5" /><circle cx="172" cy="70" r="5.5" />
              <circle cx="166" cy="55" r="5" /><circle cx="166" cy="73" r="5" />
            </g>
            {/* fur brim */}
            <g fill={u('fur')}>
              <rect x="53" y="71" width="94" height="20" rx="10" />
              {[58, 66, 74, 82, 90, 98, 106, 114, 122, 130, 138].map((x) => <circle key={`t${x}`} cx={x + 1} cy="72" r="4.6" />)}
              {[60, 68, 76, 84, 92, 100, 108, 116, 124, 132, 140].map((x) => <circle key={`b${x}`} cx={x} cy="90" r="4.2" />)}
            </g>
            <path d="M58 88 C80 93 120 93 142 88" stroke="#c9d0dc" strokeWidth="1.4" fill="none" strokeLinecap="round" />
          </g>

          {/* arms (drawn last so the gloves can cover the eyes) */}
          <path ref={armL} d="" stroke={u('sleeve')} strokeWidth="21" strokeLinecap="round" fill="none" />
          <path ref={armR} d="" stroke={u('sleeve')} strokeWidth="21" strokeLinecap="round" fill="none" />
          <g ref={mitL} transform={`translate(${REST_L.x} ${REST_L.y})`}>
            <g fill={u('fur')}><circle cx="-6" cy="-7" r="6" /><circle cx="0" cy="-9" r="6.5" /><circle cx="6" cy="-7" r="6" /><circle cx="0" cy="-5" r="6" /></g>
            <ellipse rx="10.5" ry="11.5" cy="5" fill={u('glove')} />
            <ellipse rx="4.2" ry="6.2" cx="9" cy="1" fill={u('glove')} />
            <ellipse rx="3.5" ry="2.2" cx="-3.5" cy="0" fill="#fff" opacity=".18" />
          </g>
          <g ref={mitR} transform={`translate(${REST_R.x} ${REST_R.y})`}>
            <g fill={u('fur')}><circle cx="-6" cy="-7" r="6" /><circle cx="0" cy="-9" r="6.5" /><circle cx="6" cy="-7" r="6" /><circle cx="0" cy="-5" r="6" /></g>
            <ellipse rx="10.5" ry="11.5" cy="5" fill={u('glove')} />
            <ellipse rx="4.2" ry="6.2" cx="-9" cy="1" fill={u('glove')} />
            <ellipse rx="3.5" ry="2.2" cx="3.5" cy="0" fill="#fff" opacity=".18" />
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
