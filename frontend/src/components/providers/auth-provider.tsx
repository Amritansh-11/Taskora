'use client';
import { useEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';
import { useAuth } from '@/store/auth';
import { api } from '@/lib/api';

const PUBLIC_AUTH_FREE_PATHS = new Set([
  '/',
  '/login',
  '/register',
  '/forgot-password',
  '/reset-password',
]);

/**
 * Hydrates the auth store via silent `/auth/refresh` when entering authenticated
 * app routes, without firing spurious 401 refresh probes on public/auth pages.
 */
export function AuthProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const setAccessToken = useAuth((s) => s.setAccessToken);
  const setUser = useAuth((s) => s.setUser);
  const setHydrated = useAuth((s) => s.setHydrated);
  const inFlightRef = useRef<Promise<void> | null>(null);

  useEffect(() => {
    if (PUBLIC_AUTH_FREE_PATHS.has(pathname)) return;
    const state = useAuth.getState();
    if (state.hydrated) return;
    if (state.accessToken && state.user) {
      setHydrated(true);
      return;
    }

    if (!inFlightRef.current) {
      inFlightRef.current = (async () => {
        try {
          const { accessToken } = await api<{ accessToken: string }>('/api/auth/refresh', {
            method: 'POST',
            skipAuth: true,
          });
          setAccessToken(accessToken);
          const me = await api<{ id: string; name: string; email: string; avatarUrl?: string }>(
            '/api/auth/me',
          );
          setUser({ _id: me.id, name: me.name, email: me.email, avatarUrl: me.avatarUrl });
        } catch {
          // No active session — protected layouts handle redirecting to /login.
        } finally {
          inFlightRef.current = null;
          setHydrated(true);
        }
      })();
    }
  }, [pathname, setAccessToken, setUser, setHydrated]);

  return <>{children}</>;
}