import { useEffect, useState, type FC } from 'react';
import { X } from 'lucide-react';
import { CronHelp } from './CronHelp';
import { Spinner } from './Spinner';
import { getConfig } from '@admin/api';
import { startBackgroundWork, type WorkOverview } from '@admin/services/backgroundWork';
import { __, _n } from '@admin/i18n';
import { formatNumber } from '@admin/utils/format';

const HIDE_KEY = 'imgsig-cron-notice-hidden';
const HIDE_DAYS = 7;

function hiddenUntil(): number {
  try {
    return Number(window.localStorage.getItem(HIDE_KEY) ?? 0);
  } catch {
    return 0;
  }
}

/**
 * On every admin page: processes queued work that WP-Cron left behind
 * ({@link startBackgroundWork}) and, when WP-Cron isn't running at all,
 * says so with the exact fix. Renders nothing while things are fine.
 */
export const BackgroundWork: FC = () => {
  const { page, capabilities, frontendContext, urls } = getConfig();
  const enabled = capabilities.manage_team === true && frontendContext !== 'public';
  const [work, setWork] = useState<WorkOverview | null>(null);
  const [working, setWorking] = useState(false);
  const [hidden, setHidden] = useState(() => hiddenUntil() > Date.now());

  useEffect(() => {
    if (!enabled) return undefined;
    return startBackgroundWork((next, busy) => {
      setWork(next);
      setWorking(busy);
    });
  }, [enabled]);

  if (!enabled || !work) return null;

  const pending = work.items.reduce((sum, item) => sum + item.pending, 0);
  // The status page explains it in full.
  const showCron = work.cron.state === 'stopped' && page !== 'status' && !hidden;
  if (!showCron && !(working && pending > 0)) return null;

  const hide = (): void => {
    setHidden(true);
    try {
      window.localStorage.setItem(HIDE_KEY, String(Date.now() + HIDE_DAYS * 86_400_000));
    } catch {
      // Private browsing: hidden until the next page.
    }
  };

  return (
    <>
      {/* Floats: it comes and goes by itself and mustn't move the page. */}
      {working && pending > 0 && (
        <p
          role="status"
          className="is-notice pointer-events-none fixed bottom-4 end-4 z-30 ms-4 flex items-center gap-2 rounded-2xl border border-[var(--border-default)] bg-[var(--bg-panel)] px-4 py-2 text-[12.5px] text-[var(--text-secondary)] shadow-[var(--shadow-md)]"
        >
          <Spinner size={12} />
          {_n(
            'Finishing pending work: %s item left. Keep this page open.',
            'Finishing pending work: %s items left. Keep this page open.',
            pending,
            formatNumber(pending),
          )}
        </p>
      )}
      {showCron && (
        <div className="flex shrink-0 items-start gap-3 border-b border-[var(--border-default)] bg-[var(--bg-panel-soft)] px-4 py-2.5 text-[12.5px] text-[var(--text-secondary)] min-[900px]:px-7">
          <details className="min-w-0 flex-1">
            <summary className="cursor-pointer">
              {__(
                'Scheduled tasks aren’t running on this server, so automatic sends only move forward while this page is open.',
              )}{' '}
              <span className="font-medium text-[var(--accent)]">{__('How to fix it')}</span>
            </summary>
            <div className="mt-3 max-w-2xl pb-1">
              {work.cron.commands ? (
                <CronHelp commands={work.cron.commands} />
              ) : (
                <p>
                  {__(
                    'Ask whoever manages this WordPress site to open “Activity & status”: the solution is there.',
                  )}
                </p>
              )}
              {urls.status && (
                <p className="mt-3">
                  <a href={urls.status} className="text-[var(--accent)] underline">
                    {__('Open Activity & status')}
                  </a>
                </p>
              )}
            </div>
          </details>
          <button
            type="button"
            onClick={hide}
            aria-label={__('Hide this notice for a week')}
            title={__('Hide this notice for a week')}
            className="is-touch-icon inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md hover:bg-[var(--bg-hover)]"
          >
            <X size={13} aria-hidden />
          </button>
        </div>
      )}
    </>
  );
};
