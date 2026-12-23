import { useState, type FC } from 'react';
import { getConfig } from '@/bridge/apiClient';
import { loadSignature } from '@/services/loadSignature';
import { onBehalfOf } from '@/services/onBehalf';
import { usePersistenceStore } from '@/stores/persistenceStore';
import { __ } from '@/i18n/helpers';
import { ConfirmDialog } from './ConfirmDialog';

/**
 * The signature could not be opened (connection, server…). The editor
 * stays closed until it is: edits on the empty canvas behind this
 * dialog would replace a signature the user never saw.
 */
export const LoadErrorDialog: FC = () => {
  const loadError = usePersistenceStore((s) => s.loadError);
  const [busy, setBusy] = useState(false);

  const retry = async (): Promise<void> => {
    if (busy) return;
    setBusy(true);
    await loadSignature();
    setBusy(false);
  };

  return (
    <ConfirmDialog
      open={loadError !== null}
      title={__('This signature could not be opened')}
      confirmLabel={busy ? __('Opening…') : __('Try again')}
      cancelLabel={onBehalfOf() ? __('Back to Team') : __('Back to signatures')}
      onConfirm={() => void retry()}
      onCancel={() => {
        window.location.href = getConfig().signaturesUrl;
      }}
    >
      <p>{__('Your signature is safe: nothing was changed. Check your connection and try again.')}</p>
      {loadError && <p className="mt-1 text-[11px]">{loadError}</p>}
    </ConfirmDialog>
  );
};
