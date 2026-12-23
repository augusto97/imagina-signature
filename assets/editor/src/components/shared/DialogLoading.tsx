import type { FC } from 'react';
import { Loader2 } from 'lucide-react';
import { __ } from '@/i18n/helpers';
import { onTop } from './onTop';

/** Shown while a dialog downloads, if it takes long enough to notice. */
export const DialogLoading: FC = () =>
  onTop(
    <div
      role="status"
      className="is-modal-overlay is-appear-late z-50 !items-center bg-black/40 text-white"
    >
      <Loader2 size={28} className="animate-spin" aria-hidden="true" />
      <span className="sr-only">{__('Loading…')}</span>
    </div>,
  );
