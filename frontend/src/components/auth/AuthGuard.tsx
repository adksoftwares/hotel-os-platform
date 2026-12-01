"use client";

import { useEffect, useState } from 'react';
import { useRouter, usePathname } from 'next/navigation';

export function AuthGuard({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [authorized, setAuthorized] = useState(false);

  useEffect(() => {
    const token = localStorage.getItem('access_token');
    let valid = false;
    if (token && !/^(staff-token-|mock-|offline-)/.test(token)) {
      try {
        const payloadPart = token.split('.')[1];
        if (payloadPart) {
          const normalized = payloadPart.replace(/-/g, '+').replace(/_/g, '/');
          const payload = JSON.parse(atob(normalized));
          valid = typeof payload.exp === 'number' && payload.exp * 1000 > Date.now();
        }
      } catch {
        valid = false;
      }
    }
    if (!valid) {
      localStorage.removeItem('access_token');
      localStorage.removeItem('user');
      setAuthorized(false);
      if (!pathname.startsWith('/login')) router.replace('/login');
      return;
    }
    setAuthorized(true);
  }, [pathname, router]);

  if (!authorized) return <div className="flex h-screen items-center justify-center text-sm text-slate-500">Verifying secure session…</div>;
  return <>{children}</>;
}