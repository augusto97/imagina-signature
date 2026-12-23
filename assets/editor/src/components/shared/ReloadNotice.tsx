import { useState, type FC } from 'react';
import { Loader2, RefreshCw } from 'lucide-react';
import { __ } from '@/i18n/helpers';
import { saveAndReload } from '@/utils/reloadPage';
import { Modal } from './Modal';

/**
 * What shows when a part of the editor can't be downloaded: after an
 * update of the plugin the page still asks for the previous version's
 * files, which are gone. Loading the page again always fixes that.
 */

const message = (): string =>
  __(
    'This part of the editor couldn’t be loaded. The plugin may have just been updated, or your connection dropped for a moment. Reload the page to continue.',
  );

const ReloadButton: FC<{ autoFocus?: boolean }> = ({ autoFocus }) => {
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      disabled={busy}
      data-autofocus={autoFocus ? '' : undefined}
      onClick={() => {
        setBusy(true);
        void saveAndReload().finally(() => setBusy(false));
      }}
      className="is-btn is-btn-primary"
    >
      {busy ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />}
      {__('Save and reload')}
    </button>
  );
};

/** In place of a dialog. */
export const ReloadDialog: FC<{ onClose: () => void }> = ({ onClose }) => (
  <Modal open title={__('Reload to continue')} onClose={onClose} width={440}>
    <p className="text-[13px] leading-relaxed text-[var(--text-secondary)]">{message()}</p>
    <div className="mt-4 flex flex-wrap justify-end gap-2">
      <button type="button" onClick={onClose} className="is-btn">
        {__('Not now')}
      </button>
      <ReloadButton autoFocus />
    </div>
  </Modal>
);

/** In place of something inside a panel. */
export const ReloadNotice: FC = () => (
  <div
    role="alert"
    className="flex flex-col items-start gap-2 rounded-md border border-amber-200 bg-amber-50 p-3 text-[12px] leading-relaxed text-amber-900"
  >
    {message()}
    <ReloadButton />
  </div>
);
