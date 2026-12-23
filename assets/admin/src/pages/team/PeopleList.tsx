import { Fragment, useEffect, useRef, useState, type FC } from 'react';
import { ChevronDown, MailCheck } from 'lucide-react';
import { ActionMenu, type MenuAction } from '@admin/components/ActionMenu';
import { Button } from '@admin/components/Button';
import { WIDE, useMediaQuery } from '@admin/hooks/useMediaQuery';
import { __, _n } from '@admin/i18n';
import { cn } from '@admin/utils/cn';
import { exactly, gmailPill, installPill, linkLabel, outlookPill, statusPill } from './model';
import { isSelected, pageState, type Selection } from './selection';
import { StatePill } from './StatePill';
import type { TeamRow } from './types';

interface Props {
  rows: TeamRow[];
  selection: Selection;
  onToggle: (row: TeamRow) => void;
  onTogglePage: (selected: boolean) => void;
  actions: (row: TeamRow) => MenuAction[];
  onApprove: (row: TeamRow) => void;
}

/** The people of one page: a table on wide screens, cards below 900 px. */
export const PeopleList: FC<Props> = (props) => {
  const wide = useMediaQuery(WIDE);
  const [open, setOpen] = useState<number | null>(null);
  const toggleDetails = (id: number): void => setOpen((now) => (now === id ? null : id));
  const View = wide ? PeopleTable : PeopleCards;
  return <View {...props} open={open} onDetails={toggleDetails} />;
};

interface ViewProps extends Props {
  open: number | null;
  onDetails: (id: number) => void;
}

const HEAD = 'px-3 py-2.5 font-semibold';

const PeopleTable: FC<ViewProps> = ({
  rows,
  selection,
  onToggle,
  onTogglePage,
  actions,
  onApprove,
  open,
  onDetails,
}) => (
  <div className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-panel)] shadow-[var(--shadow-xs)]">
    <table className="w-full table-fixed border-collapse text-start text-[13px]">
      <caption className="sr-only">{__('People, their signature and its status')}</caption>
      <thead>
        <tr className="border-b border-[var(--border-default)] bg-[var(--bg-panel-soft)] text-start text-[11.5px] text-[var(--text-secondary)]">
          <th scope="col" className="w-11 ps-3 text-start">
            <label className="inline-flex h-10 w-7 cursor-pointer items-center">
              <PageCheckbox rows={rows} selection={selection} onTogglePage={onTogglePage} />
            </label>
          </th>
          <th scope="col" className={cn(HEAD, 'text-start')}>
            {__('Person')}
          </th>
          <th scope="col" className={cn(HEAD, 'hidden w-[22%] text-start min-[1160px]:table-cell')}>
            {__('Signature')}
          </th>
          <th scope="col" className={cn(HEAD, 'w-[36%] text-start')}>
            {__('Status')}
          </th>
          <th scope="col" className="w-[84px] px-2">
            <span className="sr-only">{__('Actions')}</span>
          </th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => {
          const expanded = open === row.id;
          const selected = isSelected(selection, row.id);
          const cell = cn(
            'border-t border-[var(--border-subtle)] px-3 py-2 align-middle',
            selected && 'bg-[var(--bg-selected)]',
          );
          return (
            <Fragment key={row.id}>
              <tr className="group">
                <td className={cn(cell, 'pe-0')}>
                  <RowCheckbox row={row} selected={selected} onToggle={onToggle} />
                </td>
                <th scope="row" className={cn(cell, 'text-start font-normal')}>
                  <Identity row={row} />
                </th>
                <td className={cn(cell, 'hidden min-[1160px]:table-cell')}>
                  {row.primary ? (
                    <>
                      <p className="truncate text-[var(--text-primary)]">
                        {row.primary.name || __('Untitled')}
                      </p>
                      <p className="truncate text-[12px] text-[var(--text-secondary)]">
                        {linkLabel(row.primary)}
                      </p>
                    </>
                  ) : (
                    <span className="text-[var(--text-muted)]">—</span>
                  )}
                </td>
                <td className={cell}>
                  <StatePill pill={statusPill(row)} clamp />
                </td>
                <td className={cn(cell, 'px-2')}>
                  <span className="flex items-center justify-end">
                    <DetailsButton row={row} expanded={expanded} onDetails={onDetails} />
                    <ActionMenu
                      label={__('Actions for %s', row.display_name)}
                      items={actions(row)}
                    />
                  </span>
                </td>
              </tr>
              {expanded && (
                <tr>
                  <td
                    id={`imgsig-person-${row.id}`}
                    colSpan={5}
                    className="border-t border-[var(--border-subtle)] bg-[var(--bg-panel-soft)] px-3 py-4 ps-14"
                  >
                    <PersonDetail row={row} onApprove={onApprove} />
                  </td>
                </tr>
              )}
            </Fragment>
          );
        })}
      </tbody>
    </table>
  </div>
);

const PeopleCards: FC<ViewProps> = ({
  rows,
  selection,
  onToggle,
  onTogglePage,
  actions,
  onApprove,
  open,
  onDetails,
}) => (
  <div>
    <label className="mb-2 flex min-h-10 items-center gap-3 px-3 text-[13px] text-[var(--text-secondary)]">
      <PageCheckbox rows={rows} selection={selection} onTogglePage={onTogglePage} plain />
      {__('Select everyone on this page')}
    </label>
    <ul className="divide-y divide-[var(--border-default)] rounded-lg border border-[var(--border-default)] bg-[var(--bg-panel)] shadow-[var(--shadow-xs)]">
      {rows.map((row) => {
        const expanded = open === row.id;
        const selected = isSelected(selection, row.id);
        return (
          <li
            key={row.id}
            className={cn(
              'px-3 py-2.5 first:rounded-t-lg last:rounded-b-lg',
              selected && 'bg-[var(--bg-selected)]',
            )}
          >
            <div className="flex items-start gap-1">
              <RowCheckbox row={row} selected={selected} onToggle={onToggle} />
              <div className="min-w-0 flex-1 ps-1">
                <Identity row={row} compact />
              </div>
              <ActionMenu label={__('Actions for %s', row.display_name)} items={actions(row)} />
            </div>
            <div className="mt-1 flex items-center gap-2 ps-8">
              <StatePill pill={statusPill(row)} clamp className="flex-1" />
              <DetailsButton row={row} expanded={expanded} onDetails={onDetails} />
            </div>
            {expanded && (
              <div id={`imgsig-person-${row.id}`} className="mt-2 pb-1 ps-8">
                <PersonDetail row={row} onApprove={onApprove} />
              </div>
            )}
          </li>
        );
      })}
    </ul>
  </div>
);

const PageCheckbox: FC<
  Pick<Props, 'rows' | 'selection' | 'onTogglePage'> & {
    /** The text beside it is already a label. */
    plain?: boolean;
  }
> = ({ rows, selection, onTogglePage, plain = false }) => {
  const box = useRef<HTMLInputElement>(null);
  const state = pageState(selection, rows);
  useEffect(() => {
    if (box.current) box.current.indeterminate = state === 'some';
  }, [state]);
  return (
    <input
      ref={box}
      type="checkbox"
      data-select-page=""
      checked={state === 'all'}
      onChange={() => onTogglePage(state !== 'all')}
      aria-label={plain ? undefined : __('Select everyone on this page')}
      className="block"
    />
  );
};

/** The box with a target big enough for a finger. */
const RowCheckbox: FC<{
  row: TeamRow;
  selected: boolean;
  onToggle: (row: TeamRow) => void;
}> = ({ row, selected, onToggle }) => (
  <label className="-my-1 inline-flex h-10 w-7 cursor-pointer items-center">
    <input
      type="checkbox"
      checked={selected}
      onChange={() => onToggle(row)}
      aria-label={__('Select %s', row.display_name || row.email)}
    />
  </label>
);

/** `compact`: no room for the group beside the name; the details have it. */
const Identity: FC<{ row: TeamRow; compact?: boolean }> = ({ row, compact = false }) => (
  <span className="flex min-w-0 items-center gap-2.5">
    {row.avatar ? (
      <img
        src={row.avatar}
        alt=""
        width={30}
        height={30}
        loading="lazy"
        className="h-[30px] w-[30px] shrink-0 rounded-full bg-slate-200"
      />
    ) : (
      <span aria-hidden className="h-[30px] w-[30px] shrink-0 rounded-full bg-slate-200" />
    )}
    <span className="min-w-0">
      <span className="flex min-w-0 items-center gap-2">
        <span className="truncate font-medium text-[var(--text-primary)]">{row.display_name}</span>
        {!compact && <GroupChips row={row} />}
      </span>
      <span className="block truncate text-[12px] text-[var(--text-secondary)]">{row.email}</span>
    </span>
  </span>
);

/** The first group; the others are in the details. */
const GroupChips: FC<{ row: TeamRow }> = ({ row }) => {
  const [first, ...others] = row.groups;
  if (!first) return null;
  return (
    <span className="inline-flex min-w-0 max-w-[9rem] shrink-0 items-center gap-1 text-[11.5px] text-[var(--text-secondary)]">
      <span
        aria-hidden
        className="h-2 w-2 shrink-0 rounded-full"
        style={{ background: first.color }}
      />
      <span className="truncate">{first.name}</span>
      {others.length > 0 && <span>+{others.length}</span>}
    </span>
  );
};

const DetailsButton: FC<{
  row: TeamRow;
  expanded: boolean;
  onDetails: (id: number) => void;
}> = ({ row, expanded, onDetails }) => (
  <button
    type="button"
    onClick={() => onDetails(row.id)}
    aria-expanded={expanded}
    aria-controls={expanded ? `imgsig-person-${row.id}` : undefined}
    aria-label={__('Details of %s', row.display_name || row.email)}
    title={__('Details')}
    className="is-touch-icon inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
  >
    <ChevronDown
      size={16}
      aria-hidden
      className={cn('transition-transform', expanded && 'rotate-180')}
    />
  </button>
);

/** Everything about one person: each channel, their signature and groups. */
const PersonDetail: FC<{ row: TeamRow; onApprove: (row: TeamRow) => void }> = ({
  row,
  onApprove,
}) => (
  <div className="space-y-4">
    {row.address_hold && (
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-[12.5px] text-[var(--text-primary)]">
        <p className="min-w-0 flex-1 basis-60">
          {row.address_hold.from
            ? __(
                'They changed their address from %1$s to %2$s. Nothing is sent to it until you approve it.',
                row.address_hold.from,
                row.email,
              )
            : __('They signed up with %s. Nothing is sent to it until you approve it.', row.email)}
        </p>
        <Button size="sm" icon={<MailCheck size={13} aria-hidden />} onClick={() => onApprove(row)}>
          {__('Approve this address')}
        </Button>
      </div>
    )}
    <dl className="grid gap-x-6 gap-y-3 text-[12.5px] sm:grid-cols-2 xl:grid-cols-4">
      <Fact term={__('Signature')}>
        {row.primary ? (
          <>
            <span className="block text-[var(--text-primary)]">
              {row.primary.name || __('Untitled')}
            </span>
            <span className="block text-[var(--text-secondary)]">
              {linkLabel(row.primary)}
              {row.signature_count > 1 &&
                ` · ${_n('%s signature in total', '%s signatures in total', row.signature_count, String(row.signature_count))}`}
            </span>
            <span
              className="block text-[var(--text-secondary)]"
              title={exactly(row.primary.updated_at)}
            >
              {__('Changed on %s', exactly(row.primary.updated_at))}
            </span>
          </>
        ) : (
          <span className="text-[var(--text-secondary)]">{__('No signature yet')}</span>
        )}
      </Fact>
      <Fact term={__('Gmail')}>
        <StatePill pill={gmailPill(row)} />
      </Fact>
      <Fact term={__('Outlook add-in')}>
        <StatePill pill={outlookPill(row)} />
      </Fact>
      <Fact term={__('Installation link')}>
        <StatePill pill={installPill(row)} />
      </Fact>
      {row.groups.length > 0 && (
        <Fact term={_n('Group', 'Groups', row.groups.length)}>
          <span className="text-[var(--text-primary)]">
            {row.groups.map((g) => g.name).join(', ')}
          </span>
        </Fact>
      )}
    </dl>
  </div>
);

const Fact: FC<{ term: string; children: React.ReactNode }> = ({ term, children }) => (
  <div className="min-w-0">
    <dt className="mb-1 text-[12px] font-medium text-[var(--text-secondary)]">{term}</dt>
    <dd className="min-w-0">{children}</dd>
  </div>
);
