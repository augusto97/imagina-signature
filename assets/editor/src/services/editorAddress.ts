import { getConfig } from '@/bridge/apiClient';

/**
 * Puts the open signature in the address bar, so reloading the page
 * brings the same one back: `…&id=27` in wp-admin, `…/editor/27/` on the
 * public page, whose router only reads the path. 0 = not saved yet.
 */
export function showInAddressBar(signatureId: number): void {
  try {
    const url = new URL(window.location.href);
    if (getConfig().frontendContext === 'public') {
      const page = url.pathname.replace(/\/editor(\/\d+)?\/?$/, '/editor/');
      url.pathname = signatureId > 0 ? `${page}${signatureId}/` : page;
      url.searchParams.delete('id');
    } else if (signatureId > 0) {
      url.searchParams.set('id', String(signatureId));
    } else {
      url.searchParams.delete('id');
    }
    window.history.replaceState(null, '', url.toString());
  } catch {
    // history API unavailable — non-fatal.
  }
}
