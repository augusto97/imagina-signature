import { useEffect, useMemo, useState, type FC } from 'react';
import {
  Plus,
  Search,
  FileSignature,
  Copy,
  Trash2,
  X,
  Star,
  MonitorSmartphone,
} from 'lucide-react';
import { Page } from '@admin/components/Page';
import { Button } from '@admin/components/Button';
import { Notice } from '@admin/components/Notice';
import { TrashSwitch, TrashView } from '@admin/components/TrashView';
import { EmptyState } from '@admin/components/EmptyState';
import { Spinner } from '@admin/components/Spinner';
import { apiCall, getConfig } from '@admin/api';
import { useNotice } from '@admin/hooks/useNotice';
import { __, _n } from '@admin/i18n';
import { Loading } from '@admin/pages/settings/_shared';
import { SignatureList, type RowAction } from './signatures/SignatureList';
import { cn } from '@admin/utils/cn';
import type { SignatureRow } from '@admin/types';

type StatusFilter = 'all' | SignatureRow['status'];

/**
 * Signatures listing — fetches `/signatures`, renders the list
 * ({@link SignatureList}: table or, on a phone, cards), supports a status filter and a name search, plus per-row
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

  /** Nothing to search or filter yet. */
  const nothing = items !== null && items.length === 0;

  // The company decides the main signature: don't offer to replace it.
  const primaryLocked = (items ?? []).some((row) => row.is_primary && row.company_managed);

  /** What can be done with a signature, besides opening it. */
  const rowActions = (row: SignatureRow): RowAction[] => {
    const name = row.name || __('Untitled');
    const disabled = busyId === row.id;
    const list: RowAction[] = [];
    if (row.is_primary) {
      list.push({
        id: 'install',
        icon: MonitorSmartphone,
        label: __('Install'),
        name: __('Install %s in your email client', name),
        disabled,
        onSelect: () => void onInstall(row),
      });
    } else if (!primaryLocked) {
      list.push({
        id: 'primary',
        icon: Star,
        label: __('Make primary'),
        name: __('Make %s the primary signature', name),
        disabled,
        onSelect: () => void onMakePrimary(row),
      });
    }
    list.push({
      id: 'duplicate',
      icon: Copy,
      label: __('Duplicate'),
      name: __('Duplicate %s', name),
      disabled,
      onSelect: () => void onDuplicate(row),
    });
    if (!row.company_managed) {
      list.push({
        id: 'delete',
        icon: Trash2,
        label: __('Delete'),
        name: __('Delete %s', name),
        destructive: true,
        disabled,
        onSelect: () => void onDelete(row),
      });
    }
    return list;
  };

  return (
    <>
      <Page
        title={__('My Signatures')}
        description={__('Visual editor for HTML email signatures. Each user sees only their own.')}
        actions={
          <Button
            variant="primary"
            icon={<Plus size={14} aria-hidden />}
            onClick={() => {
              window.location.href = newSignatureUrl;
            }}
          >
            {__('New signature')}
          </Button>
        }
      >
        <div className="mx-auto max-w-6xl">
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <TrashSwitch
              label={__('Signatures')}
              trash={trash}
              onChange={(on) => {
                setTrash(on);
                dismiss();
                clearSelection();
              }}
            />
            <div className={trash || nothing ? 'hidden' : 'relative w-full sm:w-72'}>
              <Search
                size={14}
                aria-hidden
                className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)]"
              />
              <input
                type="search"
                placeholder={__('Search by name…')}
                aria-label={__('Search by name…')}
                className="!ps-9"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <select
              className={trash || nothing ? '!hidden' : '!w-auto max-w-full'}
              aria-label={__('Status')}
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
            >
              <option value="all">{__('All statuses')}</option>
              <option value="draft">{__('Drafts')}</option>
              <option value="ready">{__('Ready')}</option>
              <option value="archived">{__('Archived')}</option>
            </select>
            <span role="status" className="ms-auto text-[12px] text-[var(--text-secondary)]">
              {items === null || trash || nothing
                ? ''
                : _n('One signature', '%s signatures', filtered.length, String(filtered.length))}
            </span>
          </div>

          {!trash && selected.size > 0 && (
            <div
              role="group"
              aria-label={__('Selected signatures')}
              className="sticky top-0 z-10 mb-3 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-[var(--accent)] bg-[var(--bg-selected)] py-2 pe-2 ps-4"
            >
              <span role="status" className="text-[13px] font-medium text-[var(--text-primary)]">
                {_n(
                  '%s signature selected',
                  '%s signatures selected',
                  selected.size,
                  String(selected.size),
                )}
              </span>
              <div className="ms-auto flex items-center gap-1">
                <Button
                  size="sm"
                  variant="ghost"
                  icon={<X size={12} aria-hidden />}
                  onClick={clearSelection}
                  disabled={bulkBusy}
                >
                  {__('Clear')}
                </Button>
                <Button
                  size="sm"
                  variant="danger"
                  icon={bulkBusy ? <Spinner size={12} /> : <Trash2 size={12} aria-hidden />}
                  onClick={() => void onBulkDelete()}
                  disabled={bulkBusy}
                >
                  {__('Delete selected')}
                </Button>
              </div>
            </div>
          )}

          <div
            className={cn(
              'rounded-lg',
              (trash || error !== null || filtered.length > 0) &&
                'border border-[var(--border-default)] bg-[var(--bg-panel)] shadow-[var(--shadow-xs)]',
            )}
          >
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
              <div className="flex flex-col items-center gap-3 p-6 text-center">
                <p role="alert" className="text-[13px] text-[var(--danger)]">
                  {error}
                </p>
                <Button size="sm" onClick={() => void load()}>
                  {__('Try again')}
                </Button>
              </div>
            )}

            {!trash && !error && items === null && <Loading />}

            {!trash && !error && items !== null && filtered.length === 0 && (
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
                      icon={<Plus size={14} aria-hidden />}
                      onClick={() => {
                        window.location.href = newSignatureUrl;
                      }}
                    >
                      {__('New signature')}
                    </Button>
                  ) : null
                }
              />
            )}

            {!trash && !error && filtered.length > 0 && (
              <SignatureList
                rows={filtered}
                selected={selected}
                allSelected={allVisibleSelected}
                someSelected={someVisibleSelected}
                onToggle={toggleSelected}
                onToggleAll={toggleAllVisible}
                editUrl={editorUrl}
                actions={rowActions}
              />
            )}
          </div>
        </div>
      </Page>
      <Notice notice={notice} onDismiss={dismiss} />
    </>
  );
};
