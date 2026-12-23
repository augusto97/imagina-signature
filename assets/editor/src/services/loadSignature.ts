import { apiCall, ApiError, getConfig } from '@/bridge/apiClient';
import { newSignatureSchema } from '@/services/brandKitDefaults';
import { errorMessage, persistence, type SignatureRow } from '@/services/persistence';
import { usePersistenceStore } from '@/stores/persistenceStore';
import { useSchemaStore } from '@/stores/schemaStore';
import { useToastStore } from '@/stores/toastStore';
import { __ } from '@/i18n/helpers';

/**
 * Loads the signature identified by `IMGSIG_EDITOR_CONFIG.signatureId`.
 *
 *  - Id `0` (new signature): nothing is fetched, the canvas starts with
 *    the brand-kit-styled empty schema.
 *  - A signature that no longer exists: the editor starts a new one, so
 *    the user's edits create a fresh row instead of failing forever.
 *  - Any other failure keeps the editor closed (`loadError`, see
 *    `LoadErrorDialog`): saving an empty canvas over a signature that
 *    merely failed to load would destroy it.
 *
 * `isCurrent` false = the caller went away meanwhile.
 */
export async function loadSignature(isCurrent: () => boolean = () => true): Promise<void> {
  const { signatureId } = getConfig();
  const store = usePersistenceStore.getState();
  persistence.initialize();
  if (signatureId === 0) {
    useSchemaStore.getState().setSchema(newSignatureSchema());
    store.markLoaded();
    return;
  }

  let row: SignatureRow;
  try {
    row = await apiCall<SignatureRow>(`/signatures/${signatureId}`);
  } catch (e) {
    if (!isCurrent()) return;
    if (e instanceof ApiError && e.status === 404) {
      persistence.resetToNew();
      store.markLoaded();
    } else {
      store.setLoadError(errorMessage(e));
    }
    return;
  }
  if (!isCurrent()) return;

  if (!persistence.open(row)) {
    useToastStore
      .getState()
      .show(
        __('This signature has no readable content yet. Start adding blocks to populate it.'),
        'info',
      );
  }
  store.markLoaded();
}
