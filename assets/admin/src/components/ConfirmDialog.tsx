import type { FC, ReactNode } from 'react';
import { Button } from '@admin/components/Button';
import { Modal } from '@admin/components/Modal';
import { Spinner } from '@admin/components/Spinner';
import { __ } from '@admin/i18n';

interface Props {
  open: boolean;
  title: string;
  confirmLabel: string;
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
  busy = false,
  onConfirm,
  onCancel,
  children,
}) => (
  <Modal
    open={open}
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
          variant="danger"
          icon={busy ? <Spinner size={12} /> : undefined}
          onClick={onConfirm}
          disabled={busy}
        >
          {confirmLabel}
        </Button>
      </>
    }
  >
    <div className="text-[13px] leading-relaxed text-[var(--text-secondary)]">{children}</div>
  </Modal>
);
