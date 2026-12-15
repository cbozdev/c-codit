import { create } from 'zustand';

// C-codit uses one bright theme everywhere. The store is kept so existing
// imports keep working; there is no theme switch in the UI.
type ThemeState = {
  dark: boolean;
  toggle: () => void;
  setDark: (v: boolean) => void;
};

document.documentElement.classList.remove('dark');
try { localStorage.removeItem('ccodit_theme'); } catch { /* storage blocked */ }

export const useTheme = create<ThemeState>(() => ({
  dark: false,
  toggle: () => {},
  setDark: () => {},
}));
