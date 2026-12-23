import { useEffect, useState, type FC } from 'react';
import { BatchButtons, BatchProgress } from '@admin/components/BatchProgress';
import { ConfirmDialog } from '@admin/components/ConfirmDialog';
import { Modal } from '@admin/components/Modal';
import { apiCall } from '@admin/api';
import { isActive, useBatch } from '@admin/hooks/useBatch';
import { __, _n } from '@admin/i18n';
import { formatNumber } from '@admin/utils/format';
import { targetBody, targetSize, type Target } from './target';

interface ApprovePage {
  approved: number;
  processed: number;
  total: number;
  next_offset: number | null;
}

export interface ApproveRequest {
  target: Target;
  /** Addresses waiting among them. */
  count: number;
  /** The first ones, to check them before confirming. */
  examples: Array<{ id: number; name: string; email: string }>;
}

interface Props {
  request: ApproveRequest | null;
  onClose: () => void;
  onDone: (approved: number) => void;
}

const SHOWN = 10;

/**
 * Confirms that addresses people set themselves are theirs
 * (`POST /admin/team/approve-address`): from then on their signature is
 * sent there.
 */
export const ApproveDialog: FC<Props> = ({ request, onClose, onDone }) => {
  const [done, setDone] = useState({ approved: 0, processed: 0, total: 0 });
  const batch = useBatch<ApprovePage>((page) =>
    setDone((sum) => ({
      approved: sum.approved + page.approved,
      processed: page.next_offset ?? page.total,
      total: page.total,
    })),
  );
  const { reset, status } = batch;

  useEffect(() => {
    setDone({ approved: 0, processed: 0, total: request ? targetSize(request.target) : 0 });
    reset();
  }, [request, reset]);

  // Few people finish in one go: nothing left to look at.
  const finished = status === 'done';
  useEffect(() => {
    if (finished) onDone(done.approved);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [finished]);

  if (!request) return null;

  if (status !== 'idle') {
    return (
      <Modal
        open
        title={__('Approve addresses')}
        onClose={isActive(status) ? () => {} : () => onDone(done.approved)}
        width={440}
        footer={
          <BatchButtons
            status={status}
            onStop={batch.stop}
            onResume={batch.resume}
            onClose={() => onDone(done.approved)}
          />
        }
      >
        <BatchProgress
          status={status}
          processed={done.processed}
          total={done.total}
          waiting={batch.waiting}
          error={batch.error}
        />
      </Modal>
    );
  }

  const { count, examples } = request;
  const more = count - Math.min(examples.length, SHOWN);
  return (
    <ConfirmDialog
      open
      tone="primary"
      title={_n('Approve this address?', 'Approve %s addresses?', count, formatNumber(count))}
      confirmLabel={_n('Approve', 'Approve %s addresses', count, formatNumber(count))}
      onCancel={onClose}
      onConfirm={() =>
        batch.start((offset) =>
          apiCall<ApprovePage>('/admin/team/approve-address', {
            method: 'POST',
            body: { ...targetBody(request.target), offset },
          }),
        )
      }
    >
      <p>
        {_n(
          'From now on their signature is sent to this mailbox. Check that it is really theirs:',
          'From now on their signatures are sent to these mailboxes. Check that they are really theirs:',
          count,
        )}
      </p>
      <ul className="space-y-1">
        {examples.slice(0, SHOWN).map((person) => (
          <li key={person.id} className="text-[var(--text-primary)]">
            {person.name}: <strong className="font-medium">{person.email}</strong>
          </li>
        ))}
        {more > 0 && <li>{_n('and %s more', 'and %s more', more, formatNumber(more))}</li>}
      </ul>
    </ConfirmDialog>
  );
};
