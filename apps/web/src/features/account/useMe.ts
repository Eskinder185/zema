import { useEffect, useState } from 'react';
import type { MeResponse } from '@zema/contracts';
import { useProfile } from '../../app/store';
import { api } from '../../lib/api';

/** The signed-in account (id doubles as the instructor "share code") and its roles. Guests get none. */
export function useMe(): { me: MeResponse | null; loaded: boolean; roles: string[] } {
  const signedIn = useProfile((s) => s.devIdentity !== null);
  const [state, setState] = useState<{ me: MeResponse | null; loaded: boolean }>({ me: null, loaded: false });
  useEffect(() => {
    if (!signedIn) return;
    let cancelled = false;
    api
      .me()
      .then((me) => !cancelled && setState({ me, loaded: true }))
      .catch(() => !cancelled && setState({ me: null, loaded: true }));
    return () => {
      cancelled = true;
    };
  }, [signedIn]);
  const active = signedIn ? state : { me: null, loaded: true };
  return { ...active, roles: active.me?.roles ?? [] };
}

export const hasAnyRole = (roles: string[], ...wanted: string[]) => roles.includes('admin') || wanted.some((w) => roles.includes(w));
