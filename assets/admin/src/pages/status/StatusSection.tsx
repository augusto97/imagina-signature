import type { FC } from 'react';
import { AlertTriangle, CheckCircle2, Info, XCircle } from 'lucide-react';
import { Button } from '@admin/components/Button';
import { CronHelp } from '@admin/components/CronHelp';
import { __, _n } from '@admin/i18n';
import { cn } from '@admin/utils/cn';
import type { CheckStatus, StatusCheck, StatusResponse } from './types';

/** Icon, colour and spoken name of each status. */
const LOOK: Record<CheckStatus, { icon: typeof Info; tone: string; name: () => string }> = {
  error: { icon: XCircle, tone: 'text-[var(--danger)]', name: () => __('Problem') },
  warning: { icon: AlertTriangle, tone: 'text-[var(--warning)]', name: () => __('Worth a look') },
  info: { icon: Info, tone: 'text-[var(--accent)]', name: () => __('Information') },
  ok: { icon: CheckCircle2, tone: 'text-[var(--success)]', name: () => __('Working') },
};

interface CheckProps {
  check: StatusCheck;
  cron: StatusResponse['cron'];
  busy: boolean;
  onRun: (what: 'checks' | 'retry_upgrade') => void;
}

const Check: FC<CheckProps> = ({ check, cron, busy, onRun }) => {
  const look = LOOK[check.status];
  const Icon = look.icon;
  const run = check.action?.run;

  return (
    <li className="flex gap-3 px-4 py-4 sm:px-5">
      <Icon size={18} aria-hidden className={cn('mt-0.5 shrink-0', look.tone)} />
      <div className="min-w-0 flex-1 space-y-1.5">
        <h3 className="text-[13.5px] font-semibold text-[var(--text-primary)]">
          <span className="sr-only">{look.name()}: </span>
          {check.label}
        </h3>
        {check.detail && (
          <p className="max-w-3xl text-[13px] text-[var(--text-secondary)]">{check.detail}</p>
        )}
        {check.id === 'cron' && check.status === 'error' && cron.commands && (
          <div className="max-w-3xl rounded-lg border border-[var(--border-default)] bg-[var(--bg-panel-soft)] p-4 text-[var(--text-secondary)]">
            <CronHelp commands={cron.commands} />
          </div>
        )}
        {check.technical && (
          <details className="text-[12px] text-[var(--text-secondary)]">
            <summary className="is-touch cursor-pointer py-0.5 underline-offset-2 hover:underline">
              {__('Technical detail')}
            </summary>
            <pre className="mt-1.5 max-w-3xl whitespace-pre-wrap break-words rounded-md bg-[var(--bg-hover)] px-3 py-2 font-mono text-[11.5px] text-[var(--text-primary)]">
              {check.technical}
            </pre>
          </details>
        )}
        {check.action?.url && (
          <a
            href={check.action.url}
            className="is-touch inline-flex items-center py-0.5 text-[13px] font-medium text-[var(--accent)] underline"
          >
            {check.action.label}
          </a>
        )}
        {run && (
          <div className="pt-1">
            <Button size="sm" disabled={busy} onClick={() => onRun(run)}>
              {check.action?.label}
            </Button>
          </div>
        )}
      </div>
    </li>
  );
};

interface Props {
  data: StatusResponse;
  busy: boolean;
  onRun: (what: 'checks' | 'retry_upgrade') => void;
}

/** What needs attention, each with what to do; the rest is folded away. */
export const StatusSection: FC<Props> = ({ data, busy, onRun }) => {
  const problems = data.checks.filter((c) => c.status === 'error' || c.status === 'warning');
  const rest = data.checks.filter((c) => c.status === 'info' || c.status === 'ok');
  const list = 'divide-y divide-[var(--border-default)]';

  return (
    <div className="overflow-hidden rounded-lg border border-[var(--border-default)] bg-[var(--bg-panel)]">
      <p
        role="status"
        className={cn(
          'flex items-center gap-2 border-b border-[var(--border-default)] px-4 py-3 text-[13.5px] sm:px-5 font-medium',
          problems.length > 0 ? 'bg-amber-50 text-amber-900' : 'bg-emerald-50 text-emerald-900',
        )}
      >
        {problems.length > 0
          ? _n(
              '%s thing needs your attention',
              '%s things need your attention',
              problems.length,
              String(problems.length),
            )
          : __('Everything is working')}
      </p>
      {problems.length > 0 && (
        <ul className={list}>
          {problems.map((check) => (
            <Check key={check.id} check={check} cron={data.cron} busy={busy} onRun={onRun} />
          ))}
        </ul>
      )}
      <details
        open={problems.length === 0}
        className={problems.length > 0 ? 'border-t border-[var(--border-default)]' : undefined}
      >
        <summary className="cursor-pointer px-4 py-3 sm:px-5 text-[13px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]">
          {_n('%s more check', '%s more checks', rest.length, String(rest.length))}
        </summary>
        <ul className={cn(list, 'border-t border-[var(--border-default)]')}>
          {rest.map((check) => (
            <Check key={check.id} check={check} cron={data.cron} busy={busy} onRun={onRun} />
          ))}
        </ul>
      </details>
    </div>
  );
};
