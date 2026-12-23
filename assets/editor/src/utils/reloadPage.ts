import { persistence } from '@/services/persistence';
import { usePersistenceStore } from '@/stores/persistenceStore';

/**
 * Loads the page again, past every cache: the unique query string makes
 * even an aggressive CDN / page cache fetch the HTML anew, which links to
 * the files of the current version.
 */
export function reloadPage(): void {
  const url = new URL(window.location.href);
  url.searchParams.set('imgsig_cache_bust', String(Date.now()));
  window.location.href = url.toString();
}

/**
 * Same, storing pending changes first. When they can't be stored the
 * browser asks before leaving (`useAutosave`); a conflict shows its
 * dialog instead of reloading.
 */
export async function saveAndReload(): Promise<void> {
  const stored = await persistence.flush().catch(() => false);
  // Only a conflict stops it: `flush()` has opened its dialog.
  if (!stored && usePersistenceStore.getState().conflict) return;
  reloadPage();
}
