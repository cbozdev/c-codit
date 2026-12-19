import { create } from 'zustand';

/**
 * Light / dark theme. 'system' follows the device setting and keeps following
 * it if the user changes it later. The choice is remembered per device.
 * index.html applies the class before first paint so there is no flash.
 */
export type ThemeMode = 'light' | 'dark' | 'system';
const KEY = 'ccodit_theme';

const media = typeof window !== 'undefined' ? window.matchMedia('(prefers-color-scheme: dark)') : null;

function readMode(): ThemeMode {
  try {
    const v = localStorage.getItem(KEY);
    if (v === 'light' || v === 'dark' || v === 'system') return v;
  } catch { /* storage blocked */ }
  return 'system';
}

function resolve(mode: ThemeMode) {
  return mode === 'dark' || (mode === 'system' && !!media?.matches);
}

function apply(dark: boolean, animate = false) {
  const root = document.documentElement;
  if (animate) {
    root.classList.add('theme-anim');
    window.setTimeout(() => root.classList.remove('theme-anim'), 350);
  }
  root.classList.toggle('dark', dark);
  root.style.colorScheme = dark ? 'dark' : 'light';
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#0b0c12' : '#faf9f6');
}

type ThemeState = {
  mode: ThemeMode;
  dark: boolean;
  setMode: (m: ThemeMode) => void;
  toggle: () => void;
  setDark: (v: boolean) => void;
};

const initial = readMode();
apply(resolve(initial));

export const useTheme = create<ThemeState>((set, get) => ({
  mode: initial,
  dark: resolve(initial),
  setMode: (mode) => {
    try { localStorage.setItem(KEY, mode); } catch { /* storage blocked */ }
    const dark = resolve(mode);
    apply(dark, true);
    set({ mode, dark });
  },
  toggle: () => get().setMode(get().dark ? 'light' : 'dark'),
  setDark: (v) => get().setMode(v ? 'dark' : 'light'),
}));

media?.addEventListener?.('change', () => {
  const { mode } = useTheme.getState();
  if (mode !== 'system') return;
  const dark = resolve('system');
  apply(dark);
  useTheme.setState({ dark });
});
