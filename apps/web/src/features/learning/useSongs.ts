import { useEffect, useState } from 'react';
import type { LibraryItemRead } from '@zema/contracts';
import { useProfile } from '../../app/store';
import { api } from '../../lib/api';

/** The learner's own imports (needs a signed-in/dev account; offline or guest → empty, never invented). */
export function useSongs(): { items: LibraryItemRead[]; loaded: boolean } {
  const signedIn = useProfile((s) => s.devIdentity !== null);
  const [state, setState] = useState<{ items: LibraryItemRead[]; loaded: boolean }>({ items: [], loaded: false });
  useEffect(() => {
    if (!signedIn) {
      setState({ items: [], loaded: true });
      return;
    }
    let cancelled = false;
    api
      .libraryItems()
      .then((items) => !cancelled && setState({ items, loaded: true }))
      .catch(() => !cancelled && setState({ items: [], loaded: true }));
    return () => {
      cancelled = true;
    };
  }, [signedIn]);
  return state;
}
