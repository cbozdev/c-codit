declare global {
  interface Window {
    Tawk_API?: { maximize?: () => void; showWidget?: () => void };
  }
}

export const SUPPORT_EMAIL = 'support@c-codit.com';

/** Opens the Tawk.to live-chat window, or falls back to an email to support. */
export function openLiveChat() {
  const tawk = window.Tawk_API;
  if (tawk?.maximize) {
    tawk.showWidget?.();
    tawk.maximize();
  } else {
    window.location.href = `mailto:${SUPPORT_EMAIL}`;
  }
}
