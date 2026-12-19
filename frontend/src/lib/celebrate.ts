/**
 * Small "it worked" moment for successful orders: a short chime (synthesised
 * with Web Audio, no files to download), a burst of confetti and a light
 * vibration on phones. Sound can be switched off (Sounds toggle in the menu);
 * confetti is skipped for users who prefer reduced motion.
 */
type Kind = 'order' | 'code' | 'funds';

const SOUND_KEY = 'ccodit_sounds';
let ctx: AudioContext | null = null;

export function soundsOn(): boolean {
  try { return localStorage.getItem(SOUND_KEY) !== 'off'; } catch { return true; }
}
export function setSoundsOn(on: boolean) {
  try { localStorage.setItem(SOUND_KEY, on ? 'on' : 'off'); } catch { /* storage blocked */ }
}

function chime(kind: Kind) {
  try {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    ctx = ctx ?? new AC();
    if (ctx.state === 'suspended') void ctx.resume();
    // order/funds: rising major arpeggio; code: two quick bright pings
    const notes = kind === 'code' ? [1318.5, 1760] : kind === 'funds' ? [659.25, 830.6, 987.8, 1318.5] : [523.25, 659.25, 783.99, 1046.5];
    const step = kind === 'code' ? 0.09 : 0.075;
    const now = ctx.currentTime + 0.02;
    const master = ctx.createGain();
    master.gain.value = 0.16;
    master.connect(ctx.destination);
    notes.forEach((f, i) => {
      const t = now + i * step;
      const osc = ctx!.createOscillator();
      const g = ctx!.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, t);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(1, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.55);
      osc.connect(g).connect(master);
      osc.start(t);
      osc.stop(t + 0.6);
      // soft octave shimmer
      const o2 = ctx!.createOscillator();
      const g2 = ctx!.createGain();
      o2.type = 'triangle';
      o2.frequency.setValueAtTime(f * 2, t);
      g2.gain.setValueAtTime(0.0001, t);
      g2.gain.exponentialRampToValueAtTime(0.18, t + 0.01);
      g2.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
      o2.connect(g2).connect(master);
      o2.start(t);
      o2.stop(t + 0.32);
    });
  } catch { /* audio not available */ }
}

const COLORS = ['#5f37f5', '#cdff57', '#ffa94d', '#4cc2ff', '#ff86b2', '#ffffff', '#d62f2f'];

function confetti(kind: Kind) {
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
  const count = kind === 'code' ? 22 : 46;
  const layer = document.createElement('div');
  layer.className = 'cc-confetti';
  layer.setAttribute('aria-hidden', 'true');
  for (let i = 0; i < count; i++) {
    const p = document.createElement('i');
    const angle = (Math.random() * 120 + 30) * (Math.PI / 180); // upward fan
    const power = 260 + Math.random() * 320;
    p.style.setProperty('--x', `${Math.cos(angle) * power * (Math.random() < 0.5 ? -1 : 1)}px`);
    p.style.setProperty('--y', `${-Math.sin(angle) * power}px`);
    p.style.setProperty('--r', `${Math.round(Math.random() * 720 - 360)}deg`);
    p.style.setProperty('--d', `${900 + Math.random() * 700}ms`);
    p.style.background = COLORS[i % COLORS.length];
    if (i % 3 === 0) p.style.borderRadius = '50%';
    layer.appendChild(p);
  }
  document.body.appendChild(layer);
  window.setTimeout(() => layer.remove(), 1900);
}

export function celebrate(kind: Kind = 'order') {
  if (soundsOn()) chime(kind);
  confetti(kind);
  try { navigator.vibrate?.(kind === 'code' ? [18, 40, 18] : 28); } catch { /* not supported */ }
}

/** Preview the chime (used when sounds are switched back on). */
export function celebrateSoundOnly() { chime('code'); }
