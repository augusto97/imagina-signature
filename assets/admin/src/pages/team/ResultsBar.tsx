import { useRef, type FC, type ReactNode } from 'react';
import { LayoutTemplate, Mail, MailCheck, MoreHorizontal, Send, X } from 'lucide-react';
import { ActionMenu, type MenuAction } from '@admin/components/ActionMenu';
import { Button } from '@admin/components/Button';
import { WIDE, useMediaQuery } from '@admin/hooks/useMediaQuery';
import { __, _n } from '@admin/i18n';
import { formatNumber } from '@admin/utils/format';
import type { BulkAction } from './model';

const ICONS: Record<BulkAction, ReactNode> = {
  assign: <LayoutTemplate size={14} aria-hidden />,
  invite: <Send size={14} aria-hidden />,
  gmail: <Mail size={14} aria-hidden />,
  approve: <MailCheck size={14} aria-hidden />,
};

/** Labels translated at render time. */
const LABELS: Record<BulkAction, () => string> = {
  assign: () => __('Assign a template'),
  invite: () => __('Send invitations'),
  gmail: () => __('Push to Gmail'),
  approve: () => __('Approve addresses'),
};

interface Props {
  /** "1–50 of 2,003 people". */
  range: string;
  /** Results of the filter, on every page. */
  total: number;
  /** People ticked; 0 = nothing selected. */
  selected: number;
  /** Every person of this page is ticked, and there are more pages. */
  offerAll: boolean;
  /** Every result is ticked. */
  all: boolean;
  actions: BulkAction[];
  /** The list of everyone ticked is being prepared. */
  busy: boolean;
  onSelectAll: () => void;
  onClear: () => void;
  onAction: (action: BulkAction) => void;
}

/**
 * The line above the list: how many people there are or, once some are
 * ticked, what to do with them. It keeps its height, so ticking the first
 * box doesn't move the rows; on phones the selection moves to the bottom
 * of the screen, at hand while scrolling.
 */
export const ResultsBar: FC<Props> = ({
  range,
  total,
  selected,
  offerAll,
  all,
  actions,
  busy,
  onSelectAll,
  onClear,
  onAction,
}) => {
  const wide = useMediaQuery(WIDE);
  const bar = useRef<HTMLDivElement>(null);

  if (selected === 0) {
    return (
      <p className="flex min-h-12 items-center px-1 text-[13px] text-[var(--text-secondary)]">
        {range}
      </p>
    );
  }

  const items: MenuAction[] = actions.map((action) => ({
    key: action,
    label: LABELS[action](),
    icon: ICONS[action],
    onSelect: () => onAction(action),
  }));
  const count = (
    <span
      data-selected={selected}
      className="px-1 text-[13px] font-semibold tabular-nums text-[var(--text-primary)]"
    >
      {all && selected === total
        ? _n(
            'The only result is selected',
            'All %s results selected',
            selected,
            formatNumber(selected),
          )
        : _n('%s person selected', '%s people selected', selected, formatNumber(selected))}
    </span>
  );
  const everyone = offerAll && (
    <button
      type="button"
      data-select-everyone=""
      onClick={() => {
        // This button goes away: the next Tab is the first action.
        bar.current?.focus({ preventScroll: true });
        onSelectAll();
      }}
      className="is-touch rounded px-1 text-start text-[13px] font-medium text-[var(--accent-hover)] underline underline-offset-2"
    >
      {__('Select all %s results', formatNumber(total))}
    </button>
  );

  if (!wide) {
    return (
      <>
        <p className="flex min-h-12 items-center px-1 text-[13px] text-[var(--text-secondary)]">
          {range}
        </p>
        <div
          ref={bar}
          tabIndex={-1}
          role="group"
          aria-label={__('Selected people')}
          data-bottom-bar=""
          className="fixed inset-x-0 bottom-0 z-40 flex items-center gap-2 border-t border-[var(--accent)] bg-[var(--bg-selected)] px-3 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-2 shadow-[0_-6px_16px_rgba(15,23,42,0.08)]"
        >
          <button
            type="button"
            onClick={onClear}
            aria-label={__('Clear selection')}
            className="is-touch-icon inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
          >
            <X size={18} aria-hidden />
          </button>
          <div className="flex min-w-0 flex-1 flex-col">
            {count}
            {everyone}
          </div>
          <ActionMenu
            label={busy ? __('Preparing…') : __('Actions for the selected people')}
            items={busy ? items.map((item) => ({ ...item, disabled: true })) : items}
            className="min-h-10 bg-[var(--accent)] px-4 text-[13.5px] font-medium text-white hover:bg-[var(--accent-hover)]"
          >
            {busy ? __('Preparing…') : __('Actions')}
            <MoreHorizontal size={16} aria-hidden />
          </ActionMenu>
        </div>
      </>
    );
  }

  return (
    <div
      ref={bar}
      tabIndex={-1}
      role="group"
      aria-label={__('Selected people')}
      className="sticky top-0 z-20 flex min-h-12 flex-wrap items-center gap-2 rounded-lg border border-[var(--accent)] bg-[var(--bg-selected)] px-3 py-1.5 shadow-[var(--shadow-sm)]"
    >
      {count}
      {everyone}
      <span className="ms-auto flex flex-wrap items-center gap-2">
        {items.map((item) => (
          <Button
            key={item.key}
            size="sm"
            type="button"
            icon={item.icon}
            onClick={item.onSelect}
            disabled={busy}
          >
            {item.label}
          </Button>
        ))}
        <Button size="sm" type="button" variant="ghost" onClick={onClear}>
          {__('Clear selection')}
        </Button>
      </span>
    </div>
  );
};
