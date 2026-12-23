/**
 * "Detach from template" (1.3.0): turns a linked signature into a free
 * copy. Its blocks already carry the employee's text overrides, so the
 * design is kept exactly as it is; the server sets `link_mode` to
 * `detached` and drops `overrides` (it refuses when the template's
 * employee mode isn't `free`, unless the user manages templates).
 */

import { apiCall } from '@/bridge/apiClient';
import { detachedSchema } from '@/core/schema/locks';
import { usePersistenceStore } from '@/stores/persistenceStore';
import { useSchemaStore } from '@/stores/schemaStore';
import { useToastStore } from '@/stores/toastStore';
import {
  compileForServer,
  conflictingRow,
  errorMessage,
  persistence,
  type SignatureRow,
} from '@/services/persistence';
import { __ } from '@/i18n/helpers';

/** Detaches the signature being edited. Resolves to true on success. */
export async function detachFromTemplate(): Promise<boolean> {
  const toast = useToastStore.getState().show;

  // Store pending edits first so nothing is lost — and so the PATCH
  // below is the last word on this row. With a conflict on screen the
  // user has to choose a version before anything else.
  if (!(await persistence.flush())) return false;
  const id = persistence.currentId();
  if (id <= 0) return false;

  const schema = detachedSchema(useSchemaStore.getState().schema);
  const compiled = compileForServer(schema);
  const revision = persistence.currentRevision();

  try {
    const row = await apiCall<SignatureRow>(`/signatures/${id}`, {
      method: 'PATCH',
      body: {
        link_mode: 'detached',
        json_content: schema,
        ...(revision > 0 ? { expected_revision: revision } : {}),
        ...(compiled ? { html: compiled.html, text: compiled.text } : {}),
      },
    });
    persistence.open({ json_content: schema, link_mode: 'detached', ...row });
    usePersistenceStore.getState().markSaved();
    toast(
      __('Detached. This signature is now your own copy and no longer follows the template.'),
      'success',
    );
    return true;
  } catch (e) {
    if (conflictingRow(e)) {
      // Changed since it was loaded (the template was just updated…):
      // show that version first, so the user knows what they detach.
      await persistence.saveNow({ silent: true });
      toast(__('The signature was updated just now. Check it, then detach it again.'), 'info');
      return false;
    }
    toast(__('Could not detach the signature: %s', errorMessage(e)), 'error');
    return false;
  }
}
