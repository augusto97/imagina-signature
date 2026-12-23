import { useEffect } from 'react';
import { loadSignature } from '@/services/loadSignature';

/**
 * Loads the signature once on mount. `markLoaded()` opens the autosave
 * gate, so loading never triggers a save.
 */
export function useLoadSignature(): void {
  useEffect(() => {
    let mounted = true;
    void loadSignature(() => mounted);
    return () => {
      mounted = false;
    };
  }, []);
}
