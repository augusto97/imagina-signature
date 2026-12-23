import type { FC } from 'react';
import { Pencil, Star, type LucideIcon } from 'lucide-react';
import { ActionMenu } from '@admin/components/ActionMenu';
import { IconAction } from '@admin/components/IconAction';
import { StatusPill } from '@admin/components/StatusPill';
import { getConfig } from '@admin/api';
import { useMediaQuery } from '@admin/hooks/useMediaQuery';
import { __ } from '@admin/i18n';
import type { SignatureRow } from '@admin/types';
import { cn } from '@admin/utils/cn';
import { absoluteTime, relativeTime } from '@shared/relativeTime';

export interface RowAction {
  id: string;
  icon: LucideIcon;
  /** Short text: the menu item or the tooltip of the button. */
  label: string;
  /** What it is called without the row around it. */
  name: string;
  destructive?: boolean;
  disabled?: boolean;
  onSelect: () => void;
}

interface Props {
  rows: SignatureRow[];
  selected: ReadonlySet<number>;
  allSelected: boolean;
  someSelected: boolean;
  onToggle: (id: number, on: boolean) => void;
  onToggleAll: (on: boolean) => void;
  editUrl: (id: number) => string;
  actions: (row: SignatureRow) => RowAction[];
}

const nameOf = (row: SignatureRow): string => row.name || __('Untitled');

/** "My signatures": a table, or cards where a table doesn't fit. */
export const SignatureList: FC<Props> = (props) =>
  useMediaQuery('(min-width: 900px)') ? (
    <SignatureTable {...props} />
  ) : (
    <SignatureCards {...props} />
  );

const SignatureTable: FC<Props> = (props) => {
  const { rows, selected, onToggle, editUrl, actions } = props;
  return (
    <table className="w-full text-start text-[13px]">
      <caption className="sr-only">{__('My Signatures')}</caption>
      <thead className="border-b border-[var(--border-default)] bg-[var(--bg-panel-soft)]">
        <tr>
          <th scope="col" className="w-12 rounded-ss-lg py-2.5 pe-1 ps-4 text-start">
            <SelectAll {...props} />
          </th>
          <Th>{__('Name')}</Th>
          <Th>{__('Status')}</Th>
          <Th>{__('Last edited')}</Th>
          <Th end>{__('Actions')}</Th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr
            key={row.id}
            className={cn(
              'border-b border-[var(--border-subtle)] last:border-b-0 hover:bg-[var(--bg-panel-soft)]',
              selected.has(row.id) && 'bg-[var(--bg-selected)]',
            )}
          >
            <td className="w-12 py-3 pe-1 ps-4">
              <SelectRow row={row} selected={selected} onToggle={onToggle} />
            </td>
            <td className="px-4 py-3">
              <Name row={row} editUrl={editUrl} />
            </td>
            <td className="px-4 py-3">
              <StatusPill status={row.status} />
            </td>
            <td className="px-4 py-3 text-[12.5px] text-[var(--text-secondary)]">
              <Edited value={row.updated_at} />
            </td>
            <td className="px-4 py-3 text-end">
              <span className="inline-flex items-center gap-0.5">
                <IconAction
                  icon={<Pencil size={14} aria-hidden />}
                  label={__('Edit %s', nameOf(row))}
                  tooltip={__('Edit')}
                  onClick={() => {
                    window.location.href = editUrl(row.id);
                  }}
                />
                {actions(row).map(({ id, icon: Icon, label, name, onSelect, ...rest }) => (
                  <IconAction
                    key={id}
                    icon={<Icon size={14} aria-hidden />}
                    label={name}
                    tooltip={label}
                    onClick={onSelect}
                    {...rest}
                  />
                ))}
              </span>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
};

const SignatureCards: FC<Props> = (props) => {
  const { rows, selected, onToggle, editUrl, actions } = props;
  return (
    <ul aria-label={__('My Signatures')} className="divide-y divide-[var(--border-default)]">
      {rows.map((row) => (
        <li
          key={row.id}
          className={cn(
            'flex items-start gap-3 py-3 pe-1.5 ps-3',
            selected.has(row.id) && 'bg-[var(--bg-selected)]',
          )}
        >
          <span className="flex h-6 items-center">
            <SelectRow row={row} selected={selected} onToggle={onToggle} />
          </span>
          <div className="min-w-0 flex-1 space-y-1">
            <Name row={row} editUrl={editUrl} />
            <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[12.5px] text-[var(--text-secondary)]">
              <StatusPill status={row.status} />
              <Edited value={row.updated_at} />
            </p>
          </div>
          <ActionMenu
            label={__('Actions for %s', nameOf(row))}
            items={[
              {
                key: 'edit',
                label: __('Edit'),
                icon: <Pencil size={14} aria-hidden />,
                href: editUrl(row.id),
              },
              ...actions(row).map(({ id, icon: Icon, label, destructive, disabled, onSelect }) => ({
                key: id,
                label,
                icon: <Icon size={14} aria-hidden />,
                destructive,
                disabled,
                onSelect,
              })),
            ]}
          />
        </li>
      ))}
    </ul>
  );
};

const Th: FC<{ children: string; end?: boolean }> = ({ children, end }) => (
  <th
    scope="col"
    className={cn(
      'px-4 py-2.5 text-[12px] font-semibold text-[var(--text-secondary)]',
      end ? 'text-end' : 'text-start',
    )}
  >
    {children}
  </th>
);

const Name: FC<{ row: SignatureRow; editUrl: (id: number) => string }> = ({ row, editUrl }) => (
  <>
    <a
      href={editUrl(row.id)}
      className="inline-block py-0.5 font-medium text-[var(--text-primary)] underline-offset-2 [overflow-wrap:anywhere] hover:text-[var(--accent)] hover:underline"
    >
      {nameOf(row)}
    </a>
    {row.is_primary && (
      <span
        className="ms-2 inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-amber-50 px-2 py-0.5 align-middle text-[11px] font-medium text-amber-800 ring-1 ring-inset ring-amber-200"
        title={__('This is the signature deployed to your email clients.')}
      >
        <Star size={10} aria-hidden className="fill-current" />
        {__('Primary')}
      </span>
    )}
    {row.company_managed && (
      <p className="text-[12px] text-[var(--text-secondary)]">{__('Managed by your company')}</p>
    )}
  </>
);

const Edited: FC<{ value: string }> = ({ value }) => {
  const { locale } = getConfig();
  if (!value) return <>—</>;
  return (
    <time dateTime={`${value.replace(' ', 'T')}Z`} title={absoluteTime(value, locale)}>
      {relativeTime(value, locale)}
    </time>
  );
};

const SelectAll: FC<Props> = ({ allSelected, someSelected, onToggleAll }) => (
  <input
    type="checkbox"
    checked={allSelected}
    ref={(node) => {
      // "Some" isn't a React attribute.
      if (node) node.indeterminate = someSelected;
    }}
    onChange={(e) => onToggleAll(e.target.checked)}
    aria-label={__('Select all visible')}
    className="cursor-pointer align-middle"
  />
);

const SelectRow: FC<Pick<Props, 'selected' | 'onToggle'> & { row: SignatureRow }> = ({
  row,
  selected,
  onToggle,
}) => (
  <input
    type="checkbox"
    checked={selected.has(row.id)}
    disabled={row.company_managed}
    onChange={(e) => onToggle(row.id, e.target.checked)}
    aria-label={__('Select %s', nameOf(row))}
    className="cursor-pointer align-middle"
  />
);
