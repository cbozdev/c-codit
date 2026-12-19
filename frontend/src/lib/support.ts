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

/**
 * Inside the signed-in app on phones the floating chat bubble covers prices
 * and buttons, so it is hidden there; "Help & support" opens the chat instead.
 * Returns a cleanup that brings the bubble back (public pages, desktop).
 */
export function hideChatBubbleOnPhones(): () => void {
  const mq = window.matchMedia('(max-width: 1023px)');
  const w = window as any;
  w.Tawk_API = w.Tawk_API || {};
  const api = w.Tawk_API;
  const apply = () => {
    if (!api.hideWidget) return;
    if (mq.matches && !api.isChatMaximized?.()) api.hideWidget(); else api.showWidget();
  };
  const prevLoad = api.onLoad, prevMin = api.onChatMinimized;
  api.onLoad = () => { prevLoad?.(); apply(); };
  api.onChatMinimized = () => { prevMin?.(); apply(); };
  mq.addEventListener('change', apply);
  apply();
  return () => {
    mq.removeEventListener('change', apply);
    api.onLoad = prevLoad; api.onChatMinimized = prevMin;
    api.showWidget?.();
  };
}
