import { useCallback, useEffect, useState, type FC } from 'react';
import { RefreshCw } from 'lucide-react';
import { Button } from '@admin/components/Button';
import { Spinner } from '@admin/components/Spinner';
import { Topbar } from '@admin/components/Topbar';
import { apiCall, getConfig } from '@admin/api';
import { __ } from '@admin/i18n';
import { ActivitySection } from './status/ActivitySection';
import { StatusSection } from './status/StatusSection';
import type { StatusResponse } from './status/types';

/**
 * "Activity & status" (`imgsig_manage_team`, 1.4.0): what needs
 * attention, with what to do about it, and who changed what. Server and
 * storage checks only reach people with `imgsig_manage_storage`.
 */
export const StatusPage: FC = () => {
  const canRunChecks = getConfig().capabilities.manage_storage;
  const [data, setData] = useState<StatusResponse | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);

  const load = useCallback(async (path: string, method: 'GET' | 'POST'): Promise<void> => {
    setBusy(true);
    try {
      setData(await apiCall<StatusResponse>(path, { method }));
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
      setReload((n) => n + 1);
    }
  }, []);

  useEffect(() => {
    void load('/admin/status', 'GET');
  }, [load]);

  const run = (what: 'checks' | 'retry_upgrade'): void => {
    void load(what === 'checks' ? '/admin/status/run' : '/admin/status/retry-upgrade', 'POST');
  };

  return (
    <div className="flex h-full flex-col">
      <Topbar
        title={__('Activity & status')}
        description={__('Whether everything is working, and who changed what.')}
        actions={
          <Button
            icon={<RefreshCw size={14} aria-hidden className={busy ? 'animate-spin' : undefined} />}
            disabled={busy}
            onClick={() => (canRunChecks ? run('checks') : void load('/admin/status', 'GET'))}
          >
            {busy ? __('Checking…') : __('Check again')}
          </Button>
        }
      />
      <div className="flex-1 overflow-auto p-4 sm:p-6">
        <div className="mx-auto max-w-5xl space-y-8">
          <section aria-labelledby="imgsig-status-title" className="space-y-3">
            <h2
              id="imgsig-status-title"
              className="text-[15px] font-semibold text-[var(--text-primary)]"
            >
              {__('Status')}
            </h2>
            {error && (
              <p
                role="alert"
                className="rounded-md border border-red-200 bg-red-50 px-3 py-2.5 text-[13px] text-red-800"
              >
                {error}
              </p>
            )}
            {data ? (
              <StatusSection data={data} busy={busy} onRun={run} />
            ) : (
              busy && <Spinner className="text-[var(--text-secondary)]" />
            )}
          </section>
          <section aria-labelledby="imgsig-activity-title" className="space-y-3">
            <h2
              id="imgsig-activity-title"
              className="text-[15px] font-semibold text-[var(--text-primary)]"
            >
              {__('Recent activity')}
            </h2>
            <ActivitySection reload={reload} />
          </section>
        </div>
      </div>
    </div>
  );
};
