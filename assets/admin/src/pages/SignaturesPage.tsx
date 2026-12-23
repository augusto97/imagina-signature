import { useEffect, useMemo, useState, type FC } from 'react';
import {
  Plus,
  Search,
  FileSignature,
  Pencil,
  Copy,
  Trash2,
  X,
  Star,
  MonitorSmartphone,
} from 'lucide-react';
import { Topbar } from '@admin/components/Topbar';
import { Button } from '@admin/components/Button';
import { IconAction } from '@admin/components/IconAction';
import { Notice } from '@admin/components/Notice';
import { TrashSwitch, TrashView } from '@admin/components/TrashView';
import { StatusPill } from '@admin/components/StatusPill';
import { EmptyState } from '@admin/components/EmptyState';
import { Spinner } from '@admin/components/Spinner';
import { apiCall, getConfig } from '@admin/api';
import { useNotice } from '@admin/hooks/useNotice';
import { __, _n } from '@admin/i18n';
import type { SignatureRow } from '@admin/types';

type StatusFilter = 'all' | SignatureRow['status'];

/**
 * Signatures listing — fetches `/signatures`, renders the table,
 * supports a status filter and a name search, plus per-row
 * Edit / Duplicate / Delete actions and bulk-delete via row checkboxes.
 * Deleting moves to the trash (1.4.0), with "Undo" and a Trash view.
 */
export const SignaturesPage: FC = () => {
  const config = getConfig();

  const [items, setItems] = useState<SignatureRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [busyId, setBusyId] = useState<number | null>(null);
  /**
   * Set of signature ids currently selected for bulk operations.
   * Cleared on successful bulk action and on every list refresh so
   * stale ids (rows that were deleted by another tab / user) can't
   * accumulate.
   */
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [bulkBusy, setBulkBusy] = useState(false);
  const [trash, setTrash] = useState(false);
  const { notice, show, fail, dismiss } = useNotice();

  const load = (): Promise<void> => {
    return apiCall<SignatureRow[]>('/signatures?per_page=100')
      .then((data) => {
        // Defensive shape check — the cast above is a type-system
        // promise the server is free to break (proxy mangling, a
        // future endpoint that wraps the list in `{ items: [...] }`,
        // a hostile filter). Without this guard, `items.filter(...)`
        // later would throw a confusing "filter is not a function"
        // and the page would render the empty state.
        if (!Array.isArray(data)) {
          setError(__('Server returned an unexpected response shape. Reload to retry.'));
          return;
        }
        setItems(data);
        setError(null);
        setSelected(new Set());
      })
      .catch((e: Error) => setError(e.message));
  };

  useEffect(() => {
    void load();
  }, []);

  const filtered = useMemo(() => {
    if (!items) return [];
    return items.filter((row) => {
      if (statusFilter !== 'all' && row.status !== statusFilter) return false;
      if (search.trim() && !row.name.toLowerCase().includes(search.toLowerCase())) return false;
      return true;
    });
  }, [items, statusFilter, search]);

  // The editor URL template carries `__ID__` as the placeholder
  // (alphanumeric so `esc_url_raw` on the PHP side doesn't strip it
  // — the previous `{id}` placeholder lost its braces, leaving the
  // literal string "id" as the id parameter and breaking every Edit
  // link in the listing).
  const editorUrl = (id: number): string => config.urls.editor.replace('__ID__', String(id));
  const newSignatureUrl = config.urls.editor.replace('__ID__', '0');

  /** Runs an action on one row; what goes wrong is shown with `failure`. */
  const onRow = async (
    row: SignatureRow,
    failure: (message: string) => string,
    action: () => Promise<void>,
  ): Promise<void> => {
    setBusyId(row.id);
    try {
      await action();
    } catch (e) {
      fail(failure((e as Error).message));
    } finally {
      setBusyId(null);
    }
  };

  const onDuplicate = (row: SignatureRow): Promise<void> =>
    onRow(
      row,
      (message) => __('Could not duplicate: %s', message),
      async () => {
        await apiCall(`/signatures/${row.id}/duplicate`, { method: 'POST' });
        await load();
      },
    );

  const onMakePrimary = (row: SignatureRow): Promise<void> =>
    onRow(
      row,
      (message) => __('Could not set the primary signature: %s', message),
      async () => {
        await apiCall(`/signatures/${row.id}/primary`, { method: 'POST' });
        await load();
      },
    );

  /**
   * Opens the caller's personal install page (`GET /me/install-link`
   * creates the token on first use). The tab is opened synchronously so
   * popup blockers allow it, then pointed at the link.
   */
  const onInstall = (row: SignatureRow): Promise<void> => {
    const tab = window.open('', '_blank');
    return onRow(
      row,
      (message) => {
        tab?.close();
        return __('Could not open the install page: %s', message);
      },
      async () => {
        const link = await apiCall<{ url: string }>('/me/install-link');
        if (tab) {
          tab.opener = null;
          tab.location.href = link.url;
        } else {
          window.location.href = link.url;
        }
      },
    );
  };

  /**
   * Moves signatures to the trash and offers to undo it. In parallel:
   * the rows are independent, and one that fails (deleted in another
   * tab, say) doesn't stop the rest.
   */
  const moveToTrash = async (rows: SignatureRow[]): Promise<void> => {
    const results = await Promise.allSettled(
      rows.map((row) => apiCall(`/signatures/${row.id}`, { method: 'DELETE' })),
    );
    const moved = rows.filter((_, i) => results[i]?.status === 'fulfilled');
    const failure = results.find((r): r is PromiseRejectedResult => r.status === 'rejected');
    await load();

    const undo =
      moved.length > 0
        ? { action: { label: __('Undo'), onClick: () => void onUndoTrash(moved) } }
        : {};
    if (failure) {
      show({
        tone: 'error',
        message: __(
          'Moved %s of %s to the trash. The rest could not be deleted: %s',
          String(moved.length),
          String(rows.length),
          (failure.reason as Error).message,
        ),
        ...undo,
      });
      return;
    }
    show({
      message:
        rows.length === 1
          ? __('“%s” was moved to the trash.', rows[0]?.name || __('Untitled'))
          : _n(
              '%s signature was moved to the trash.',
              '%s signatures were moved to the trash.',
              moved.length,
              String(moved.length),
            ),
      ...undo,
    });
  };

  const onUndoTrash = async (rows: SignatureRow[]): Promise<void> => {
    dismiss();
    const results = await Promise.allSettled(
      rows.map((row) => apiCall(`/signatures/${row.id}/restore`, { method: 'POST' })),
    );
    await load();
    const failure = results.find((r): r is PromiseRejectedResult => r.status === 'rejected');
    if (failure) {
      fail(__('Could not restore everything: %s', (failure.reason as Error).message));
    } else {
      show({
        message: _n(
          'The signature is back.',
          '%s signatures are back.',
          rows.length,
          String(rows.length),
        ),
      });
    }
  };

  const onDelete = async (row: SignatureRow): Promise<void> => {
    setBusyId(row.id);
    await moveToTrash([row]);
    setBusyId(null);
  };

  /** Toggle selection for a single row. */
  const toggleSelected = (id: number, on: boolean): void => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  };

  /**
   * Header checkbox: select / deselect every row that's currently
   * VISIBLE under the active filter + search. Hidden rows aren't
   * touched so the user can't accidentally bulk-delete an archived
   * signature they can't see.
   */
  const selectable = filtered.filter((row) => !row.company_managed);
  const allVisibleSelected =
    selectable.length > 0 && selectable.every((row) => selected.has(row.id));
  const someVisibleSelected = selectable.some((row) => selected.has(row.id)) && !allVisibleSelected;

  const toggleAllVisible = (on: boolean): void => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (on) {
        for (const row of selectable) next.add(row.id);
      } else {
        for (const row of filtered) next.delete(row.id);
      }
      return next;
    });
  };

  const onBulkDelete = async (): Promise<void> => {
    const rows = (items ?? []).filter((row) => selected.has(row.id));
    if (rows.length === 0) return;
    setBulkBusy(true);
    await moveToTrash(rows);
    setBulkBusy(false);
  };

  const clearSelection = (): void => setSelected(new Set());

  // The company decides the main signature: don't offer to replace it.
  const primaryLocked = (items ?? []).some((row) => row.is_primary && row.company_managed);

  return (
    <div className="flex h-full flex-col">
      <Topbar
        title={__('My Signatures')}
        description={__('Visual editor for HTML email signatures. Each user sees only their own.')}
        actions={
          <Button
            variant="primary"
            icon={<Plus size={14} />}
            onClick={() => {
              window.location.href = newSignatureUrl;
            }}
          >
            {__('New signature')}
          </Button>
        }
      />

      <div className="flex flex-1 flex-col overflow-hidden p-6">
        {/* Filters */}
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <TrashSwitch
            label={__('Signatures')}
            trash={trash}
            onChange={(on) => {
              setTrash(on);
              dismiss();
              clearSelection();
            }}
          />
          <div className={trash ? 'hidden' : 'relative max-w-xs flex-1'}>
            <Search
              size={14}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)]"
            />
            <input
              type="search"
              placeholder={__('Search by name…')}
              aria-label={__('Search by name…')}
              className="!pl-9"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <select
            className={trash ? '!hidden' : '!w-auto'}
            aria-label={__('Status')}
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
          >
            <option value="all">{__('All statuses')}</option>
            <option value="draft">{__('Drafts')}</option>
            <option value="ready">{__('Ready')}</option>
            <option value="archived">{__('Archived')}</option>
          </select>
          <span className="ml-auto text-[12px] text-[var(--text-muted)]">
            {items === null || trash
              ? ''
              : _n('One signature', '%s signatures', filtered.length, String(filtered.length))}
          </span>
        </div>

        {/* Bulk action bar — only visible when at least one row is
            selected. Sticks visually above the table so the user can
            see the count + action without scrolling. */}
        {!trash && selected.size > 0 && (
          <div className="mb-3 flex items-center gap-3 rounded-lg border border-[var(--accent)]/30 bg-[var(--bg-selected)] px-4 py-2.5">
            <span className="text-[13px] font-medium text-[var(--text-primary)]">
              {_n(
                '%s signature selected',
                '%s signatures selected',
                selected.size,
                String(selected.size),
              )}
            </span>
            <div className="ml-auto flex items-center gap-2">
              <Button
                size="sm"
                variant="ghost"
                icon={<X size={12} />}
                onClick={clearSelection}
                disabled={bulkBusy}
              >
                {__('Clear')}
              </Button>
              <Button
                size="sm"
                variant="danger"
                icon={bulkBusy ? <Spinner size={12} /> : <Trash2 size={12} />}
                onClick={() => void onBulkDelete()}
                disabled={bulkBusy}
              >
                {__('Delete selected')}
              </Button>
            </div>
          </div>
        )}

        {/* Body */}
        <div className="flex-1 overflow-auto rounded-lg border border-[var(--border-default)] bg-[var(--bg-panel)] shadow-[var(--shadow-xs)]">
          {trash && (
            <TrashView
              endpoint="/signatures"
              deleteWarning={__(
                'The signature and its version history are deleted. This can’t be undone.',
              )}
              onNotice={show}
              onRestored={() => void load()}
            />
          )}

          {!trash && error && (
            <div className="p-6 text-center text-[13px] text-[var(--danger)]">{error}</div>
          )}

          {!trash && !error && items === null && (
            <div className="flex h-full items-center justify-center p-10">
              <Spinner size={20} />
            </div>
          )}

          {!trash && !error && items !== null && filtered.length === 0 && (
            <div className="p-6">
              <EmptyState
                icon={<FileSignature size={32} strokeWidth={1.4} />}
                title={
                  items.length === 0
                    ? __('No signatures yet')
                    : __('No signatures match your filters')
                }
                description={
                  items.length === 0
                    ? __('Create your first signature to get started.')
                    : __('Try clearing the search or status filter.')
                }
                action={
                  items.length === 0 ? (
                    <Button
                      variant="primary"
                      icon={<Plus size={14} />}
                      onClick={() => {
                        window.location.href = newSignatureUrl;
                      }}
                    >
                      {__('New signature')}
                    </Button>
                  ) : null
                }
              />
            </div>
          )}

          {!trash && !error && filtered.length > 0 && (
            <table className="w-full text-left text-[13px]">
              <thead className="border-b border-[var(--border-default)] bg-[var(--bg-panel-soft)]">
                <tr>
                  <th className="w-10 px-4 py-2.5">
                    <input
                      type="checkbox"
                      checked={allVisibleSelected}
                      ref={(node) => {
                        // The "indeterminate" state isn't a React
                        // attribute — set it imperatively so the
                        // header checkbox shows the dash when SOME
                        // (but not all) visible rows are selected.
                        if (node) node.indeterminate = someVisibleSelected;
                      }}
                      onChange={(e) => toggleAllVisible(e.target.checked)}
                      aria-label={__('Select all visible')}
                      className="!h-4 !w-4 cursor-pointer"
                    />
                  </th>
                  <Th>{__('Name')}</Th>
                  <Th>{__('Status')}</Th>
                  <Th>{__('Last edited')}</Th>
                  <Th align="right">{__('Actions')}</Th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((row) => {
                  const busy = busyId === row.id;
                  const checked = selected.has(row.id);
                  return (
                    <tr
                      key={row.id}
                      className={
                        'border-b border-[var(--border-subtle)] last:border-b-0 hover:bg-[var(--bg-panel-soft)] ' +
                        (checked ? 'bg-[var(--bg-selected)]' : '')
                      }
                    >
                      <td className="w-10 px-4 py-4">
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={row.company_managed}
                          onChange={(e) => toggleSelected(row.id, e.target.checked)}
                          aria-label={__('Select %s', row.name || __('Untitled'))}
                          className="!h-4 !w-4 cursor-pointer"
                        />
                      </td>
                      <td className="px-5 py-4">
                        <a
                          href={editorUrl(row.id)}
                          className="font-medium text-[var(--text-primary)] hover:text-[var(--accent)]"
                        >
                          {row.name || __('Untitled')}
                        </a>
                        {row.is_primary && (
                          <span
                            className="ml-2 inline-flex items-center gap-1 rounded-full bg-amber-50 px-1.5 py-0.5 align-middle text-[10px] font-semibold uppercase tracking-wide text-amber-700 ring-1 ring-inset ring-amber-200"
                            title={__('This is the signature deployed to your email clients.')}
                          >
                            <Star size={10} className="fill-current" />
                            {__('Primary')}
                          </span>
                        )}
                        {row.company_managed && (
                          <p className="mt-0.5 text-[11.5px] text-[var(--text-secondary)]">
                            {__('Managed by your company')}
                          </p>
                        )}
                      </td>
                      <td className="px-5 py-4">
                        <StatusPill status={row.status} />
                      </td>
                      <td className="px-5 py-4 text-[12.5px] text-[var(--text-secondary)]">
                        {formatDate(row.updated_at)}
                      </td>
                      <td className="px-5 py-4 text-right">
                        <div className="inline-flex items-center gap-0.5">
                          <IconAction
                            icon={<Pencil size={14} />}
                            label={__('Edit %s', row.name || __('Untitled'))}
                            tooltip={__('Edit')}
                            onClick={() => {
                              window.location.href = editorUrl(row.id);
                            }}
                          />
                          {row.is_primary && (
                            <IconAction
                              icon={<MonitorSmartphone size={14} />}
                              label={__(
                                'Install %s in your email client',
                                row.name || __('Untitled'),
                              )}
                              tooltip={__('Install')}
                              disabled={busy}
                              onClick={() => void onInstall(row)}
                            />
                          )}
                          {!row.is_primary && !primaryLocked && (
                            <IconAction
                              icon={<Star size={14} />}
                              label={__(
                                'Make %s the primary signature',
                                row.name || __('Untitled'),
                              )}
                              tooltip={__('Make primary')}
                              disabled={busy}
                              onClick={() => void onMakePrimary(row)}
                            />
                          )}
                          <IconAction
                            icon={<Copy size={14} />}
                            label={__('Duplicate %s', row.name || __('Untitled'))}
                            tooltip={__('Duplicate')}
                            disabled={busy}
                            onClick={() => void onDuplicate(row)}
                          />
                          {!row.company_managed && (
                            <IconAction
                              icon={<Trash2 size={14} />}
                              label={__('Delete %s', row.name || __('Untitled'))}
                              tooltip={__('Delete')}
                              destructive
                              disabled={busy}
                              onClick={() => void onDelete(row)}
                            />
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>
      <Notice notice={notice} onDismiss={dismiss} />
    </div>
  );
};

const Th: FC<{ children: React.ReactNode; align?: 'left' | 'right' }> = ({
  children,
  align = 'left',
}) => (
  <th className="is-section-label px-4 py-2.5 font-semibold" style={{ textAlign: align }}>
    {children}
  </th>
);

function formatDate(value: string): string {
  if (!value) return '—';
  // DB timestamp is "Y-m-d H:i:s" UTC. Convert to local-locale string.
  const iso = value.replace(' ', 'T') + 'Z';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}
