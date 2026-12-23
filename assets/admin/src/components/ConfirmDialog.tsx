import type { FC, ReactNode } from 'react';
import { Button } from '@admin/components/Button';
import { Modal } from '@admin/components/Modal';
import { Spinner } from '@admin/components/Spinner';
import { __ } from '@admin/i18n';

interface Props {
  open: boolean;
  title: string;
  confirmLabel: string;
  /** Red button for something that deletes or replaces (the default). */
  tone?: 'danger' | 'primary';
  /** The action is running: nothing can be pressed. */
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  children: ReactNode;
}

/** Question before something that can't be undone. "Cancel" has the focus. */
export const ConfirmDialog: FC<Props> = ({
  open,
  title,
  confirmLabel,
  tone = 'danger',
  busy = false,
  onConfirm,
  onCancel,
  children,
}) => (
  <Modal
    open={open}
    role="alertdialog"
    title={title}
    onClose={busy ? () => {} : onCancel}
    width={440}
    footer={
      <>
        <Button size="sm" type="button" onClick={onCancel} disabled={busy} data-autofocus="">
          {__('Cancel')}
        </Button>
        <Button
          size="sm"
          type="button"
          variant={tone}
          icon={busy ? <Spinner size={12} /> : undefined}
          onClick={onConfirm}
          disabled={busy}
        >
          {confirmLabel}
        </Button>
      </>
    }
  >
    <div className="space-y-2 text-[13px] leading-relaxed text-[var(--text-secondary)] [overflow-wrap:anywhere]">
      {children}
    </div>
  </Modal>
);
