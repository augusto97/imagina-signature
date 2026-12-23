import type { FC } from 'react';
import { cn } from '@admin/utils/cn';
import type { Pill, Tone } from './model';

const TONES: Record<Tone, string> = {
  success: 'bg-emerald-50 text-emerald-800 ring-emerald-200',
  warning: 'bg-amber-50 text-amber-900 ring-amber-200',
  danger: 'bg-red-50 text-red-800 ring-red-200',
  info: 'bg-sky-50 text-sky-800 ring-sky-200',
  muted: 'bg-slate-100 text-slate-700 ring-slate-200',
};

/** A status chip with its date or reason beside it or, in a narrow place, under it. */
export const StatePill: FC<{ pill: Pill; className?: string; clamp?: boolean }> = ({
  pill,
  className,
  clamp = false,
}) => (
  <span className={cn('flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1', className)}>
    <span
      className={cn(
        'inline-flex shrink-0 items-center whitespace-nowrap rounded-full px-2 py-0.5 text-[11.5px] font-medium ring-1 ring-inset',
        TONES[pill.tone],
      )}
    >
      {pill.label}
    </span>
    {pill.detail && (
      <span
        className={cn(
          'min-w-0 text-[12px] leading-snug text-[var(--text-secondary)] [overflow-wrap:anywhere]',
          clamp && 'line-clamp-2',
        )}
        title={pill.title || (clamp ? pill.detail : undefined)}
      >
        {pill.detail}
      </span>
    )}
  </span>
);
