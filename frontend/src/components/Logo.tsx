import { useEffect } from 'react';
import { useQuery } from '@tanstack/react-query';
import { apiCall } from '@/lib/api';
import { clsx } from 'clsx';

type AppSettings = { logo_url?: string | null; favicon_url?: string | null; app_name?: string | null };

export function useAppSettings() {
  return useQuery<AppSettings>({
    queryKey: ['app-settings'],
    queryFn: () => apiCall<AppSettings>({ url: '/settings' }),
    staleTime: 5 * 60 * 1000,
    retry: false,
  });
}

export function Logo({ className, dark = false }: { className?: string; dark?: boolean }) {
  const { data } = useAppSettings();
  const logoUrl   = data?.logo_url;
  const faviconUrl = data?.favicon_url;

  useEffect(() => {
    if (!faviconUrl) return;
    let link = document.querySelector<HTMLLinkElement>('link[rel~="icon"]');
    if (!link) {
      link = document.createElement('link');
      link.rel = 'icon';
      document.head.appendChild(link);
    }
    link.href = faviconUrl;
  }, [faviconUrl]);

  return (
    <div className={clsx('flex items-center gap-2', className)}>
      {logoUrl ? (
        <img src={logoUrl} alt="Logo" className="h-8 w-8 rounded-lg object-contain" />
      ) : (
        <span
          className="flex h-8 w-8 items-center justify-center rounded-xl bg-iris-600"
        >
          <svg viewBox="0 0 24 24" className="h-5 w-5 text-white">
            <path d="M16 8a6 6 0 1 0 0 8" stroke="currentColor" strokeWidth="2.5" fill="none" strokeLinecap="round" />
            <circle cx="15" cy="12" r="1.8" fill="#cdff57" />
          </svg>
        </span>
      )}
      <span className={clsx('font-display text-xl font-bold tracking-tight', dark ? 'text-white' : 'text-ink-950')}>
        {data?.app_name || 'C-codit'}
      </span>
    </div>
  );
}
