import { useState } from 'react';
import { Moon, Sun, Monitor, Volume2, VolumeX } from 'lucide-react';
import { soundsOn, setSoundsOn, celebrateSoundOnly } from '@/lib/celebrate';
import { useTheme, type ThemeMode } from '@/context/theme';

/** Compact icon button: switches between light and dark. */
export function ThemeToggle({ className = '' }: { className?: string }) {
  const dark = useTheme((s) => s.dark);
  const toggle = useTheme((s) => s.toggle);
  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'}
      title={dark ? 'Light mode' : 'Dark mode'}
      className={`relative inline-flex h-9 w-9 items-center justify-center rounded-full text-ink-600 transition hover:bg-ink-100 hover:text-ink-950 ${className}`}
    >
      <Sun className={`absolute h-[18px] w-[18px] transition-all duration-300 ${dark ? 'rotate-90 scale-0 opacity-0' : 'rotate-0 scale-100 opacity-100'}`} />
      <Moon className={`absolute h-[18px] w-[18px] transition-all duration-300 ${dark ? 'rotate-0 scale-100 opacity-100' : '-rotate-90 scale-0 opacity-0'}`} />
    </button>
  );
}

const OPTIONS: { mode: ThemeMode; label: string; icon: typeof Sun }[] = [
  { mode: 'light', label: 'Light', icon: Sun },
  { mode: 'dark', label: 'Dark', icon: Moon },
  { mode: 'system', label: 'Auto', icon: Monitor },
];

/** Three-way segmented control (Light / Dark / Auto) for menus and settings. */
export function ThemeSwitch({ className = '' }: { className?: string }) {
  const mode = useTheme((s) => s.mode);
  const setMode = useTheme((s) => s.setMode);
  return (
    <div role="radiogroup" aria-label="Appearance" className={`grid grid-cols-3 gap-1 rounded-full bg-ink-100 p-1 ${className}`}>
      {OPTIONS.map(({ mode: m, label, icon: Icon }) => (
        <button
          key={m}
          type="button"
          role="radio"
          aria-checked={mode === m}
          onClick={() => setMode(m)}
          className={`theme-seg inline-flex items-center justify-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition ${
            mode === m ? 'theme-seg-on bg-white text-ink-950 shadow-sm' : 'text-ink-500 hover:text-ink-950'
          }`}
        >
          <Icon className="h-3.5 w-3.5" /> {label}
        </button>
      ))}
    </div>
  );
}

/** Sounds on/off for the order-success chime (lib/celebrate.ts). */
export function SoundToggle({ className = '' }: { className?: string }) {
  const [on, setOn] = useState(soundsOn());
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      onClick={() => { const v = !on; setSoundsOn(v); setOn(v); if (v) celebrateSoundOnly(); }}
      title={on ? 'Sounds on' : 'Sounds off'}
      aria-label={on ? 'Turn sounds off' : 'Turn sounds on'}
      className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-ink-100 text-ink-600 transition hover:text-ink-950 ${className}`}
    >
      {on ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
    </button>
  );
}
