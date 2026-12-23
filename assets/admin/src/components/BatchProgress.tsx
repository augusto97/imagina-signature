import { useEffect, useRef, type FC, type ReactNode } from 'react';
import { AlertCircle, AlertTriangle, CheckCircle2, PauseCircle } from 'lucide-react';
import { Button } from './Button';
import { announce } from '@admin/utils/announce';
import { __ } from '@admin/i18n';
import { formatNumber } from '@admin/utils/format';
import { isActive, type BatchStatus } from '@admin/hooks/useBatch';

interface Props {
  status: BatchStatus;
  processed: number;
  total: number;
  /** Seconds until the next try, while the connection is failing. */
  waiting: number | null;
  error: string | null;
  /** People it didn't work for: the end isn't green. */
  failed?: number;
  /** What came out so far: "12 updated · 1 failed". */
  children?: ReactNode;
  /** The same as text, read aloud when it ends. */
  summary?: string;
}

/**
 * How far a long action is and how it ended. Read aloud at each quarter
 * and at the end, not on every batch.
 */
export const BatchProgress: FC<Props> = ({
  status,
  processed,
  total,
  waiting,
  error,
  failed = 0,
  children,
  summary = '',
}) => {
  const percent = total > 0 ? Math.min(100, Math.round((processed / total) * 100)) : 0;
  const shown = status === 'done' ? 100 : percent;
  const count = __('%1$s of %2$s people', formatNumber(processed), formatNumber(total));
  const quarter = Math.floor(percent / 25);
  const said = useRef(0);

  useEffect(() => {
    if (status !== 'running') return;
    if (quarter > said.current && quarter < 4) announce(count);
    said.current = quarter;
    // Only when it enters another quarter.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quarter, status]);

  const headline = {
    idle: '',
    running: waiting === null ? count : __('The connection failed. Trying again in a few seconds…'),
    stopping: __('Stopping after this batch…'),
    paused: __('It stopped at %s', count),
    stopped: __('Stopped at %s', count),
    done: failed > 0 ? __('Finished, but not for everyone') : __('Finished'),
  }[status];

  useEffect(() => {
    if (status === 'done' || status === 'stopped') announce(`${headline}. ${summary}`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status]);

  if (status === 'idle') return null;

  return (
    <div className="space-y-2">
      <p className="flex items-center gap-2 text-[13px] font-medium text-[var(--text-primary)]">
        {status === 'done' && failed > 0 && (
          <AlertTriangle size={15} aria-hidden className="shrink-0 text-[var(--warning)]" />
        )}
        {status === 'done' && failed === 0 && (
          <CheckCircle2 size={15} aria-hidden className="shrink-0 text-[var(--success)]" />
        )}
        {(status === 'paused' || status === 'stopped') && (
          <PauseCircle size={15} aria-hidden className="shrink-0 text-[var(--warning)]" />
        )}
        <span className="tabular-nums">{headline}</span>
        {isActive(status) && (
          <span className="ms-auto text-[12px] font-normal tabular-nums text-[var(--text-secondary)]">
            {percent}%
          </span>
        )}
      </p>
      <div
        className="h-2 overflow-hidden rounded-full bg-[var(--bg-hover)] ring-1 ring-inset ring-[var(--border-default)]"
        role="progressbar"
        aria-label={__('Progress')}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={shown}
        aria-valuetext={count}
      >
        <div
          className="h-full rounded-full bg-[var(--accent)] transition-[width] duration-300"
          style={{ width: `${shown}%` }}
        />
      </div>
      {children}
      {status === 'paused' && (
        <p
          role="alert"
          className="flex gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-[12.5px] text-red-800"
        >
          <AlertCircle size={15} aria-hidden className="mt-px shrink-0" />
          <span className="min-w-0">
            {error} {__('What was already done stays done; press “Continue” to go on from here.')}
          </span>
        </p>
      )}
    </div>
  );
};

/** Buttons under a running or finished action. */
export const BatchButtons: FC<{
  status: BatchStatus;
  onStop: () => void;
  onResume: () => void;
  onClose: () => void;
  /** Second try for the ones that failed, offered once it finished. */
  retry?: { label: string; onRetry: () => void } | null;
}> = ({ status, onStop, onResume, onClose, retry }) => {
  if (isActive(status)) {
    return (
      <Button size="sm" onClick={onStop} disabled={status === 'stopping'}>
        {status === 'stopping' ? __('Stopping…') : __('Stop')}
      </Button>
    );
  }
  const unfinished = status === 'paused' || status === 'stopped';
  return (
    <>
      {unfinished && (
        <Button size="sm" variant="ghost" onClick={onClose}>
          {__('Close')}
        </Button>
      )}
      {retry && !unfinished && (
        <Button size="sm" onClick={retry.onRetry}>
          {retry.label}
        </Button>
      )}
      <Button size="sm" variant="primary" onClick={unfinished ? onResume : onClose}>
        {unfinished ? __('Continue') : __('Done')}
      </Button>
    </>
  );
};
