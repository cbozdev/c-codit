import { useQuery } from '@tanstack/react-query';
import { apiCall } from '@/lib/api';

/** Service categories currently switched on (public endpoint, refreshed every minute). */
export function useLiveServices() {
  const q = useQuery({
    queryKey: ['public-service-status'],
    queryFn: () => apiCall<{ live_categories: string[] }>({ url: '/status/services' }),
    staleTime: 60_000,
    refetchInterval: 60_000,
    retry: false,
  });
  const live = q.isSuccess ? new Set(q.data.live_categories) : null;
  /** null while unknown, so callers can fall back to their default. */
  return { isLive: (category: string): boolean | null => (live ? live.has(category) : null) };
}
