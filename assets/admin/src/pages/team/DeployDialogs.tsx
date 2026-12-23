import { useEffect, useState, type FC } from 'react';
import { BatchButtons, BatchProgress } from '@admin/components/BatchProgress';
import { Button } from '@admin/components/Button';
import { Modal } from '@admin/components/Modal';
import { apiCall, ApiError } from '@admin/api';
import { isActive, useBatch } from '@admin/hooks/useBatch';
import { __, _n } from '@admin/i18n';
import { formatNumber } from '@admin/utils/format';
import type { InvitationProgress } from '@admin/pages/settings/InvitationsTab';
import { ReadinessReview } from './ReadinessReview';
import { optionalPeople, useReadiness, type Readiness } from './readiness';
import { ResultList, type ResultRow } from './ResultList';
import { targetBody, targetSize, type Target } from './target';
import type { GmailPushRow } from './types';

const MESSAGE_MAX = 2000;

function errorText(e: unknown): string {
  return e instanceof ApiError || e instanceof Error ? e.message : String(e);
}

function recipientsOf(review: Readiness | null, include: boolean): number {
  return review ? review.ready + review.warnings + (include ? optionalPeople(review) : 0) : 0;
}

const sendLabel = (recipients: number): string =>
  recipients > 0
    ? _n('Send to %s person', 'Send to %s people', recipients, formatNumber(recipients))
    : __('Send');

interface InviteProps {
  /** Who to invite; null = closed. Keep the same object while it is open. */
  target: Target | null;
  /** The message, when it was written before opening the dialog. */
  message?: string;
  onClose: () => void;
  /** Called with the queue once `people` invitations are in it. */
  onQueued: (progress: InvitationProgress, people: number) => void;
}

/**
 * Emails the chosen people their personal install link through the
 * invitations queue (`POST /admin/deploy/invitations`, sent in the
 * background in batches; progress in Settings → Invitations). Their
 * signatures are reviewed first; people with problems are left out
 * unless the admin says otherwise.
 */
export const InviteDialog: FC<InviteProps> = ({ target, message: given, onClose, onQueued }) => {
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [include, setInclude] = useState(false);
  const open = target !== null;
  const { review, error: reviewError, checked } = useReadiness(target, 'install');

  useEffect(() => {
    if (open) {
      setMessage('');
      setError(null);
      setBusy(false);
      setInclude(false);
    }
  }, [open]);

  const recipients = recipientsOf(review, include);

  const send = async (): Promise<void> => {
    if (!target || recipients === 0 || busy) return;
    setBusy(true);
    setError(null);
    try {
      onQueued(
        await apiCall<InvitationProgress>('/admin/deploy/invitations', {
          method: 'POST',
          body: {
            ...targetBody(target),
            message: (given ?? message).trim(),
            include_problems: include,
          },
        }),
        recipients,
      );
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      title={__('Send install invitations')}
      onClose={busy ? () => {} : onClose}
      width={520}
      footer={
        <>
          <Button variant="ghost" size="sm" onClick={onClose} disabled={busy}>
            {__('Cancel')}
          </Button>
          <Button
            variant="primary"
            size="sm"
            onClick={() => void send()}
            disabled={busy || recipients === 0}
          >
            {busy ? __('Sending…') : sendLabel(recipients)}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3 text-[13px]">
        <p className="text-[var(--text-secondary)]">
          {__('Each person gets an email with their own link to install their signature.')}
        </p>
        <ReadinessReview
          review={review}
          error={reviewError}
          checked={checked}
          total={target ? targetSize(target) : 0}
          include={include}
          onInclude={setInclude}
          disabled={busy}
        />
        {given === undefined && (
          <>
            <label className="flex flex-col gap-1.5">
              <span className="text-[12px] font-medium text-[var(--text-primary)]">
                {__('Personal message (optional)')}
              </span>
              <textarea
                rows={4}
                maxLength={MESSAGE_MAX}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                disabled={busy}
              />
            </label>
            <p className="text-[12px] text-[var(--text-secondary)]">
              {__('You can follow the sending in Settings → Invitations.')}
            </p>
          </>
        )}
        {error && (
          <p
            role="alert"
            className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-[12.5px] text-red-800"
          >
            {error}
          </p>
        )}
      </div>
    </Modal>
  );
};

interface GmailPushResponse {
  results: GmailPushRow[];
  next_offset: number | null;
  total: number;
  processed: number;
}

interface GmailProps {
  /** Who to push; null = closed. Keep the same object while it is open. */
  target: Target | null;
  /** Push even when the same HTML was already pushed. */
  force?: boolean;
  /** `tried`: something was sent, so the list has news. */
  onClose: (tried: boolean) => void;
}

/** Status labels of `POST /admin/deploy/gmail/push` results, translated at render time. */
const PUSH_STATUS: Record<string, () => string> = {
  pushed: () => __('Pushed'),
  up_to_date: () => __('Already up to date'),
  no_signature: () => __('No signature'),
  draft: () => __('Still a draft'),
  not_drawn: () => __('Empty or not generated'),
  not_ready: () => __('Left out: something to fix'),
  address_held: () => __('Address to approve'),
  no_access: () => __('No longer has access'),
  domain_not_allowed: () => __('Other domain'),
  no_email: () => __('No email'),
  user_not_found: () => __('Unknown user'),
  not_configured: () => __('Not connected'),
  retry: () => __('Will retry'),
  error: () => __('Error'),
};

/** Google or the server refused: worth trying again. Everything else needs a fix first. */
const FAILED = new Set(['error', 'retry']);
const FINE = new Set(['pushed', 'up_to_date']);

function pushResult(row: GmailPushRow): ResultRow {
  return {
    id: row.user_id,
    name: row.name || row.email || `#${row.user_id}`,
    status: (PUSH_STATUS[row.status] ?? (() => row.status))(),
    message: row.error || row.message,
    tone: FAILED.has(row.status) ? 'danger' : FINE.has(row.status) ? 'success' : 'warning',
  };
}

const NOTHING = { rows: [] as GmailPushRow[], processed: 0, total: 0 };

/**
 * Pushes the chosen people's primary signatures to Gmail
 * (`POST /admin/deploy/gmail/push`, 20 per request) with progress, a way
 * to stop, and a second try for the ones that failed. Reviews them first:
 * for people picked by hand it starts by itself when everything is right;
 * otherwise it shows what isn't and waits for the admin.
 */
export const GmailPushDialog: FC<GmailProps> = ({ target, force = false, onClose }) => {
  const [done, setDone] = useState(NOTHING);
  const [include, setInclude] = useState(false);
  const { review, error: reviewError, checked } = useReadiness(target, 'gmail');
  const batch = useBatch<GmailPushResponse>((page) =>
    setDone((sum) => ({
      // A person tried again replaces their first result.
      rows: [
        ...sum.rows.filter((r) => !page.results.some((next) => next.user_id === r.user_id)),
        ...page.results,
      ],
      processed: page.processed,
      total: page.total,
    })),
  );
  const { reset, start, status } = batch;

  useEffect(() => {
    setInclude(false);
    setDone(NOTHING);
    reset();
  }, [target, reset]);

  const push = (who: Target): void => {
    setDone((sum) => ({ ...sum, processed: 0, total: targetSize(who) }));
    start((offset) =>
      apiCall<GmailPushResponse>('/admin/deploy/gmail/push', {
        method: 'POST',
        body: { ...targetBody(who), force, offset, include_problems: include },
      }),
    );
  };

  const recipients = recipientsOf(review, include);
  const allRight = target?.kind === 'people' && review !== null && review.people.length === 0;
  useEffect(() => {
    if (allRight) push(target);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [allRight, target]);

  const pushed = done.rows.filter((r) => r.status === 'pushed').length;
  const current = done.rows.filter((r) => r.status === 'up_to_date').length;
  const failed = done.rows.filter((r) => FAILED.has(r.status));
  const left = done.rows.length - pushed - current - failed.length;
  const summary = [
    _n('%s signature pushed', '%s signatures pushed', pushed, formatNumber(pushed)),
    current > 0
      ? _n('%s already up to date', '%s already up to date', current, formatNumber(current))
      : '',
    left > 0 ? _n('%s left out', '%s left out', left, formatNumber(left)) : '',
    failed.length > 0
      ? _n('%s failed', '%s failed', failed.length, formatNumber(failed.length))
      : '',
  ]
    .filter(Boolean)
    .join(' · ');
  const close = (): void => onClose(done.rows.length > 0);

  return (
    <Modal
      open={target !== null}
      title={__('Push to Gmail')}
      onClose={isActive(status) ? () => {} : close}
      width={560}
      footer={
        status === 'idle' ? (
          <>
            <Button variant="ghost" size="sm" onClick={close}>
              {__('Cancel')}
            </Button>
            <Button
              variant="primary"
              size="sm"
              onClick={() => target && push(target)}
              disabled={recipients === 0}
            >
              {sendLabel(recipients)}
            </Button>
          </>
        ) : (
          <BatchButtons
            status={status}
            onStop={batch.stop}
            onResume={batch.resume}
            onClose={close}
            retry={
              failed.length > 0
                ? {
                    label: _n(
                      'Try the %s that failed again',
                      'Try the %s that failed again',
                      failed.length,
                      formatNumber(failed.length),
                    ),
                    onRetry: () => push({ kind: 'people', ids: failed.map((r) => r.user_id) }),
                  }
                : null
            }
          />
        )
      }
    >
      {status === 'idle' ? (
        <ReadinessReview
          review={review}
          error={reviewError}
          checked={checked}
          total={target ? targetSize(target) : 0}
          include={include}
          onInclude={setInclude}
        />
      ) : (
        <div className="space-y-3 text-[13px]">
          <BatchProgress
            status={status}
            processed={done.processed}
            total={done.total}
            waiting={batch.waiting}
            error={batch.error}
            failed={failed.length}
            summary={summary}
          >
            {done.rows.length > 0 && (
              <p className="text-[12.5px] text-[var(--text-secondary)]">{summary}</p>
            )}
          </BatchProgress>
          {!isActive(status) && <ResultList rows={done.rows.map(pushResult)} />}
        </div>
      )}
    </Modal>
  );
};
