import type { FC } from 'react';
import { __ } from '@admin/i18n';
import { cn } from '@admin/utils/cn';
import { formatNumber } from '@admin/utils/format';
import { attentionBreakdown, statCards, type Tone } from './model';
import type { TeamChannels, TeamStateFilter, TeamSummary as Summary } from './types';

const TONES: Record<Tone, string> = {
  success: 'text-emerald-800',
  warning: 'text-amber-800',
  danger: 'text-red-800',
  info: 'text-[var(--text-primary)]',
  muted: 'text-[var(--text-secondary)]',
};

interface Props {
  summary: Summary;
  channels: TeamChannels;
  state: TeamStateFilter;
  onState: (state: TeamStateFilter) => void;
}

/**
 * The whole team at a glance: four figures that add up, why some people
 * need attention, and how far each channel got. Figures and reasons
 * filter the list.
 */
export const TeamSummary: FC<Props> = ({ summary, channels, state, onState }) => {
  const reasons = attentionBreakdown(summary);
  const outOf = (value: number): string =>
    __('%1$s of %2$s', formatNumber(value), formatNumber(summary.with_signature));

  return (
    <section aria-label={__('Summary')} className="space-y-3">
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 min-[900px]:gap-3">
        {statCards(summary).map((card) => {
          const active = card.filter === state;
          return (
            <button
              key={card.filter}
              type="button"
              onClick={() => onState(card.filter)}
              aria-pressed={active}
              className={cn(
                'rounded-lg border bg-[var(--bg-panel)] px-4 py-3 text-start shadow-[var(--shadow-xs)] transition-colors hover:bg-[var(--bg-hover)]',
                active
                  ? 'border-[var(--accent)] ring-1 ring-[var(--accent)]'
                  : 'border-[var(--border-default)]',
              )}
            >
              <span className="block text-[12px] font-medium text-[var(--text-secondary)]">
                {card.label}
              </span>
              <span
                className={cn(
                  'mt-0.5 block text-[22px] font-semibold leading-tight tabular-nums',
                  TONES[card.tone],
                )}
              >
                {card.value}
              </span>
            </button>
          );
        })}
      </div>

      {reasons.length > 0 && (
        <div className="overflow-hidden rounded-lg border border-amber-200 bg-amber-50 sm:px-4 sm:py-2.5 min-[900px]:flex min-[900px]:items-center min-[900px]:gap-3">
          <p className="shrink-0 px-4 pb-1.5 pt-3 text-[12.5px] font-semibold text-amber-900 sm:mb-2 sm:p-0 min-[900px]:mb-0">
            {__('Why they need attention')}
          </p>
          <ul className="divide-y divide-amber-200 sm:flex sm:flex-wrap sm:gap-1.5 sm:divide-y-0">
            {reasons.map((reason) => {
              const active = reason.filter === state;
              return (
                <li key={reason.filter}>
                  <button
                    type="button"
                    onClick={() => onState(active ? 'all' : reason.filter)}
                    aria-pressed={active}
                    className={cn(
                      // Rows on phones, chips from there up.
                      'is-touch flex min-h-7 w-full items-center gap-1.5 px-4 py-1 text-start text-[13px] font-medium transition-colors sm:w-auto sm:rounded-full sm:border sm:px-2.5 sm:text-[12px]',
                      active
                        ? 'border-amber-900 bg-amber-900 text-white'
                        : 'border-amber-300 text-amber-900 hover:bg-amber-100 sm:bg-white',
                    )}
                  >
                    <span className="min-w-8 font-semibold tabular-nums sm:min-w-0">
                      {formatNumber(reason.count)}
                    </span>
                    {reason.label}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      <dl className="flex flex-wrap gap-x-6 gap-y-1 px-1 text-[12px] text-[var(--text-secondary)]">
        {(
          [
            [
              __('In Gmail'),
              channels.gmail.configured ? outOf(summary.gmail_pushed) : __('Not connected'),
            ],
            [
              __('Outlook add-in'),
              channels.outlook.enabled ? outOf(summary.outlook_delivered) : __('Off'),
            ],
            [__('Installed by hand'), outOf(summary.installed)],
          ] as const
        ).map(([label, value]) => (
          <div key={label} className="flex gap-1.5">
            <dt>{label}</dt>
            <dd className="font-medium tabular-nums text-[var(--text-primary)]">{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
};
