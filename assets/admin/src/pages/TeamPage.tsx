import { useEffect, useMemo, useRef, useState, type FC } from 'react';
import {
  IdCard,
  LayoutTemplate,
  Link2,
  Mail,
  MailCheck,
  Pencil,
  RotateCw,
  Send,
  Users,
} from 'lucide-react';
import type { MenuAction } from '@admin/components/ActionMenu';
import { AssignTemplateDialog } from '@admin/components/AssignTemplateDialog';
import { Button } from '@admin/components/Button';
import { EmptyState } from '@admin/components/EmptyState';
import { announce } from '@admin/utils/announce';
import { Modal } from '@admin/components/Modal';
import { Notice } from '@admin/components/Notice';
import { Page } from '@admin/components/Page';
import { ProfileForm } from '@admin/components/ProfileForm';
import { Spinner } from '@admin/components/Spinner';
import { apiCall, getConfig } from '@admin/api';
import { useNotice } from '@admin/hooks/useNotice';
import { __, _n } from '@admin/i18n';
import { cn } from '@admin/utils/cn';
import { formatNumber } from '@admin/utils/format';
import type { GroupRow } from '@admin/directoryTypes';
import { copyText } from './settings/microsoft365/browser';
import { ApproveDialog, type ApproveRequest } from './team/ApproveDialog';
import { GmailPushDialog, InviteDialog } from './team/DeployDialogs';
import { adviceFor, editorUrl, type BulkAction } from './team/model';
import { PeopleList } from './team/PeopleList';
import { ResultsBar } from './team/ResultsBar';
import * as pick from './team/selection';
import { TeamFilters } from './team/TeamFilters';
import { TeamSummary } from './team/TeamSummary';
import type { Target } from './team/target';
import type { TeamRow, TeamSelectionResponse, TeamStateFilter } from './team/types';
import { filterFromUrl, PER_PAGE, useTeam, type TeamFilter } from './team/useTeam';

const SEARCH_DEBOUNCE_MS = 300;

function errorText(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

/** `?profile=<id>` — the editor's "edit profile" link when editing on someone's behalf. */
function profileFromUrl(): number | null {
  const id = Number(new URLSearchParams(window.location.search).get('profile'));
  return Number.isInteger(id) && id > 0 ? id : null;
}

/** The dialog that is open and who it is for. */
type Open =
  | { action: 'assign' | 'invite'; target: Target }
  | { action: 'gmail'; target: Target; force: boolean };

/**
 * Team console (`imgsig_manage_team`): everyone who can use signatures,
 * each with one status, and the actions that solve it — for one person,
 * for the ones ticked, or for every result of a filter at once.
 */
export const TeamPage: FC = () => {
  const config = getConfig();
  const [filter, setFilter] = useState<TeamFilter>(filterFromUrl);
  const [search, setSearch] = useState(filter.search);
  const [page, setPage] = useState(1);
  const { data, loading, error, refresh } = useTeam(filter, page);
  const [groups, setGroups] = useState<GroupRow[]>([]);
  const [selection, setSelection] = useState<pick.Selection>(pick.NOBODY);
  const [preparing, setPreparing] = useState(false);
  const { notice, show, fail, dismiss } = useNotice();

  const [open, setOpen] = useState<Open | null>(null);
  const [approve, setApprove] = useState<ApproveRequest | null>(null);
  const [link, setLink] = useState<{ name: string; url: string } | null>(null);
  const [profileFor, setProfileFor] = useState<{ id: number; name: string } | null>(() => {
    const id = profileFromUrl();
    return id ? { id, name: '' } : null;
  });
  const results = useRef<HTMLElement>(null);

  const rows = useMemo(() => data?.items ?? [], [data]);
  const total = data?.total ?? 0;
  const channels = data?.channels ?? {
    gmail: { configured: false, auto_push: false },
    outlook: { enabled: false },
  };

  /** Another filter is another list: nothing stays ticked out of sight. */
  const applyFilter = (change: Partial<TeamFilter>): void => {
    setFilter((now) => ({ ...now, ...change }));
    setPage(1);
    setSelection(pick.NOBODY);
  };

  useEffect(() => {
    const next = search.trim();
    if (next === filter.search) return undefined;
    const timer = window.setTimeout(() => applyFilter({ search: next }), SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  useEffect(() => {
    apiCall<GroupRow[]>('/admin/groups')
      .then((list) => setGroups(Array.isArray(list) ? list : []))
      .catch(() => setGroups([]));
  }, []);

  // New rows: keep what is ticked up to date, and say how many there are.
  useEffect(() => {
    if (!data) return;
    setSelection((now) => pick.refreshPeople(now, data.items));
    // The last page can disappear once its people are solved.
    if (data.items.length === 0 && data.total > 0 && page > 1) {
      setPage(Math.max(1, data.total_pages));
      return;
    }
    announce(rangeText(data.total, data.page, data.items.length));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);

  const goTo = (next: number): void => {
    setPage(next);
    results.current?.scrollIntoView?.({ block: 'start' });
    results.current?.focus({ preventScroll: true });
  };

  /** Once an action finishes, its people are done with. */
  const finish = (): void => {
    setSelection(pick.NOBODY);
    refresh();
    // The button that opened the dialog may be gone with the selection.
    window.setTimeout(() => {
      if (document.activeElement !== document.body) return;
      (results.current ?? document.getElementById('imgsig-main'))?.focus({ preventScroll: true });
    });
  };

  const run = (action: Exclude<BulkAction, 'approve'>, target: Target, force = false): void =>
    setOpen(action === 'gmail' ? { action, target, force } : { action, target });

  const approvePeople = (people: TeamRow[]): void => {
    const held = people.filter((row) => row.address_hold);
    if (held.length === 0) return;
    setApprove({
      target: { kind: 'people', ids: held.map((row) => row.id) },
      count: held.length,
      examples: held.map((row) => ({ id: row.id, name: row.display_name, email: row.email })),
    });
  };

  /** Everyone the filter finds, minus `except`: the server makes and keeps the list. */
  const runForAll = async (action: BulkAction, except: ReadonlySet<number>): Promise<void> => {
    setPreparing(true);
    try {
      const found = await apiCall<TeamSelectionResponse>('/admin/team/selection', {
        method: 'POST',
        body: { ...filter, exclude: [...except] },
      });
      const target: Target = {
        kind: 'selection',
        selection: found.selection,
        total: found.total,
      };
      if (action !== 'approve') {
        run(action, target);
      } else if (found.address_held > 0) {
        setApprove({
          target,
          count: found.address_held,
          examples: rows
            .filter((row) => row.address_hold && !except.has(row.id))
            .map((row) => ({ id: row.id, name: row.display_name, email: row.email })),
        });
      } else {
        show({ message: __('Nobody among them has an address to approve.') });
      }
    } catch (e) {
      fail(errorText(e));
    } finally {
      setPreparing(false);
    }
  };

  const runBulk = (action: BulkAction): void => {
    if (selection.mode === 'all') {
      void runForAll(action, selection.except);
      return;
    }
    const people = [...selection.people.values()];
    if (action === 'approve') {
      approvePeople(people);
      return;
    }
    // Nothing to send to somebody without a signature.
    const able = action === 'assign' ? people : people.filter((row) => row.primary !== null);
    if (able.length === 0) {
      fail(__('Nobody among them has a signature yet. Assign them a template first.'));
      return;
    }
    run(action, { kind: 'people', ids: able.map((row) => row.id) });
  };

  const bulkActions = (): BulkAction[] => {
    const someHeld =
      selection.mode === 'all'
        ? ['all', 'attention', 'address_held'].includes(filter.state) &&
          (data?.summary.address_held ?? 0) > 0
        : [...selection.people.values()].some((row) => row.address_hold);
    return [
      'assign',
      'invite',
      ...(channels.gmail.configured ? (['gmail'] as const) : []),
      ...(someHeld ? (['approve'] as const) : []),
    ];
  };

  const copyInstallLink = async (row: TeamRow): Promise<void> => {
    try {
      const { url } = await apiCall<{ url: string }>(`/admin/deploy/install-links/${row.id}`);
      if (await copyText(url)) {
        show({ message: __('Install link of %s copied to the clipboard.', row.display_name) });
      } else {
        setLink({ name: row.display_name, url });
      }
    } catch (e) {
      fail(errorText(e));
    }
  };

  const rowActions = (row: TeamRow): MenuAction[] => {
    const one: Target = { kind: 'people', ids: [row.id] };
    const items: MenuAction[] = [];
    if (row.address_hold) {
      items.push({
        key: 'approve',
        label: __('Approve this address'),
        icon: <MailCheck size={14} aria-hidden />,
        onSelect: () => approvePeople([row]),
      });
    }
    const edit = editorUrl(config.urls.editor, row);
    if (edit) {
      items.push({
        key: 'edit',
        label: __('Edit signature on their behalf'),
        icon: <Pencil size={14} aria-hidden />,
        href: edit,
      });
    }
    items.push(
      {
        key: 'profile',
        label: __('Edit profile'),
        icon: <IdCard size={14} aria-hidden />,
        onSelect: () => setProfileFor({ id: row.id, name: row.display_name }),
      },
      {
        key: 'assign',
        label: __('Assign a template'),
        icon: <LayoutTemplate size={14} aria-hidden />,
        onSelect: () => run('assign', one),
      },
      {
        key: 'invite',
        label: __('Send install invitation'),
        icon: <Send size={14} aria-hidden />,
        disabled: row.primary === null,
        onSelect: () => run('invite', one),
      },
      {
        key: 'link',
        label: __('Copy install link'),
        icon: <Link2 size={14} aria-hidden />,
        onSelect: () => void copyInstallLink(row),
      },
    );
    if (channels.gmail.configured) {
      items.push({
        key: 'gmail',
        label: __('Push to Gmail'),
        icon: <Mail size={14} aria-hidden />,
        disabled: row.primary === null,
        onSelect: () => run('gmail', one, true),
      });
    }
    return items;
  };

  const nobody = data?.summary.users === 0 && !filter.search && filter.group === 0;
  const updating = data?.summary.updating ?? 0;
  const advice = total > 0 ? adviceFor(filter.state) : null;
  const selected = pick.selectedCount(selection, total);
  const adviceAction =
    advice?.action && (advice.action !== 'gmail' || channels.gmail.configured)
      ? advice.action
      : null;

  return (
    <>
      <Page
        title={__('Team')}
        description={__('Everyone who can use signatures, and whether theirs is in their email.')}
      >
        <div
          className={cn(
            'mx-auto max-w-[80rem] space-y-4',
            selected > 0 && 'pb-20 min-[900px]:pb-0',
          )}
        >
          {updating > 0 && (
            <p role="status" className="text-[12.5px] text-[var(--text-secondary)]">
              {_n(
                '%s signature is being updated with the latest changes.',
                '%s signatures are being updated with the latest changes.',
                updating,
                formatNumber(updating),
              )}
            </p>
          )}

          {data && !nobody && (
            <TeamSummary
              summary={data.summary}
              channels={channels}
              state={filter.state}
              onState={(state: TeamStateFilter) => applyFilter({ state })}
            />
          )}

          {!nobody && (
            <TeamFilters
              search={search}
              onSearch={setSearch}
              group={filter.group}
              groups={groups}
              onGroup={(group) => applyFilter({ group })}
              state={filter.state}
              onState={(state) => applyFilter({ state })}
            />
          )}

          {error && (
            <div
              role="alert"
              className="flex flex-wrap items-center gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-[13px] text-red-800"
            >
              <span className="min-w-0 flex-1">{__('The list couldn’t be loaded: %s', error)}</span>
              <Button size="sm" icon={<RotateCw size={13} aria-hidden />} onClick={refresh}>
                {__('Try again')}
              </Button>
            </div>
          )}

          {!data && loading && (
            <div className="flex min-h-[24rem] justify-center p-10">
              <Spinner size={20} />
            </div>
          )}

          {/* The same element with and without results: it can keep the focus. */}
          {data && (
            <section
              ref={results}
              tabIndex={-1}
              aria-label={__('People')}
              aria-busy={loading}
              className="scroll-mt-4 space-y-2"
            >
              {total === 0 ? (
                <EmptyState
                  icon={<Users size={28} />}
                  title={nobody ? __('Nobody can use signatures yet') : __('Nobody matches')}
                  description={
                    nobody
                      ? __('Give a role the “Use signatures” capability to see people here.')
                      : filter.state === 'all'
                        ? __('Try another name, email or group.')
                        : __('Nobody is in this situation with these filters.')
                  }
                  action={
                    !nobody && (
                      <Button
                        onClick={() => {
                          setSearch('');
                          applyFilter({ search: '', group: 0, state: 'all' });
                        }}
                      >
                        {__('Show everyone')}
                      </Button>
                    )
                  }
                />
              ) : (
                <>
                  {advice && (
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border border-[var(--border-default)] bg-[var(--bg-panel)] px-4 py-3 text-[13px] text-[var(--text-primary)]">
                      <p className="min-w-0 flex-1 basis-64">{advice.text}</p>
                      {adviceAction && (
                        <Button
                          size="sm"
                          variant="primary"
                          disabled={preparing || loading}
                          icon={preparing ? <Spinner size={12} /> : undefined}
                          onClick={() => void runForAll(adviceAction, new Set())}
                        >
                          {advice.label(total)}
                        </Button>
                      )}
                    </div>
                  )}

                  <ResultsBar
                    range={rangeText(total, data.page, rows.length)}
                    total={total}
                    selected={selected}
                    all={selection.mode === 'all'}
                    offerAll={
                      selection.mode === 'some' &&
                      total > rows.length &&
                      pick.pageState(selection, rows) === 'all'
                    }
                    actions={bulkActions()}
                    busy={preparing}
                    onSelectAll={() => {
                      setSelection({ mode: 'all', except: new Set() });
                      announce(__('All %s results selected', formatNumber(total)));
                    }}
                    onClear={() => {
                      setSelection(pick.NOBODY);
                      results.current
                        ?.querySelector<HTMLInputElement>('[data-select-page]')
                        ?.focus({ preventScroll: true });
                    }}
                    onAction={runBulk}
                  />

                  <div className={cn('transition-opacity', loading && 'opacity-60')}>
                    <PeopleList
                      rows={rows}
                      selection={selection}
                      onToggle={(row) => setSelection((now) => pick.toggle(now, row))}
                      onTogglePage={(on) => setSelection((now) => pick.setMany(now, rows, on))}
                      actions={rowActions}
                      onApprove={(row) => approvePeople([row])}
                    />
                  </div>

                  {data.total_pages > 1 && (
                    <nav
                      aria-label={__('Pages')}
                      className="flex items-center justify-between gap-2 pt-2 text-[13px] text-[var(--text-secondary)] min-[900px]:justify-end min-[900px]:gap-3"
                    >
                      <Button
                        size="sm"
                        onClick={() => goTo(page - 1)}
                        disabled={page <= 1 || loading}
                      >
                        {__('Previous')}
                      </Button>
                      <span className="tabular-nums">
                        {__(
                          'Page %1$s of %2$s',
                          formatNumber(data.page),
                          formatNumber(data.total_pages),
                        )}
                      </span>
                      <Button
                        size="sm"
                        onClick={() => goTo(page + 1)}
                        disabled={page >= data.total_pages || loading}
                      >
                        {__('Next')}
                      </Button>
                    </nav>
                  )}
                </>
              )}
            </section>
          )}
        </div>
      </Page>

      <AssignTemplateDialog
        open={open?.action === 'assign'}
        template={null}
        target={open?.target ?? { kind: 'people', ids: [] }}
        onClose={(changed) => {
          setOpen(null);
          if (changed) finish();
        }}
      />

      <InviteDialog
        target={open?.action === 'invite' ? open.target : null}
        onClose={() => setOpen(null)}
        onQueued={(_, queued) => {
          setOpen(null);
          show({
            message: _n(
              '%s invitation queued. It is sent in the background.',
              '%s invitations queued. They are sent in batches in the background.',
              queued,
              formatNumber(queued),
            ),
          });
          finish();
        }}
      />

      <GmailPushDialog
        target={open?.action === 'gmail' ? open.target : null}
        force={open?.action === 'gmail' && open.force}
        onClose={(tried) => {
          setOpen(null);
          if (tried) finish();
        }}
      />

      <ApproveDialog
        request={approve}
        onClose={() => setApprove(null)}
        onDone={(approved) => {
          setApprove(null);
          show({
            message: _n(
              '%s address approved.',
              '%s addresses approved.',
              approved,
              formatNumber(approved),
            ),
          });
          finish();
        }}
      />

      <Modal
        open={link !== null}
        title={__('Install link of %s', link?.name ?? '')}
        onClose={() => setLink(null)}
      >
        <label className="block text-[12.5px] text-[var(--text-secondary)]">
          <span className="mb-1.5 block">
            {__('The browser didn’t let us copy it. Select it and copy it by hand:')}
          </span>
          <input
            type="text"
            readOnly
            value={link?.url ?? ''}
            data-autofocus=""
            onFocus={(e) => e.currentTarget.select()}
          />
        </label>
      </Modal>

      <Modal
        open={profileFor !== null}
        title={profileFor?.name ? __('Profile of %s', profileFor.name) : __('Profile')}
        onClose={() => setProfileFor(null)}
        width={680}
      >
        {profileFor && (
          <ProfileForm
            endpoint={`/admin/users/${profileFor.id}/profile`}
            onSaved={(payload) => {
              const changed = (payload.saved?.changed.length ?? 0) > 0;
              show({
                message: changed
                  ? __('Profile saved. Their signatures show the new details.')
                  : __('Profile saved.'),
              });
              refresh();
            }}
          />
        )}
      </Modal>

      <Notice notice={notice} onDismiss={dismiss} />
    </>
  );
};

/** "1–50 of 2,003 people". */
function rangeText(total: number, page: number, shown: number): string {
  if (shown === 0) return __('Nobody matches');
  if (total === shown) return _n('%s person', '%s people', total, formatNumber(total));
  const from = (page - 1) * PER_PAGE + 1;
  return __(
    '%1$s–%2$s of %3$s people',
    formatNumber(from),
    formatNumber(from + shown - 1),
    formatNumber(total),
  );
}
