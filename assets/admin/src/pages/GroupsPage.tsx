import { useCallback, useEffect, useState, type FC } from 'react';
import { FileSpreadsheet, Pencil, Plus, ShieldCheck, Trash2, Users } from 'lucide-react';
import { Button } from '@admin/components/Button';
import { ConfirmDialog } from '@admin/components/ConfirmDialog';
import { EmptyState } from '@admin/components/EmptyState';
import { IconAction } from '@admin/components/IconAction';
import { Page } from '@admin/components/Page';
import { apiCall, ApiError, getConfig } from '@admin/api';
import { __, _n } from '@admin/i18n';
import { cn } from '@admin/utils/cn';
import { formatNumber } from '@admin/utils/format';
import { Banner, Loading, type Flash } from '@admin/pages/settings/_shared';
import type { GroupRow } from '@admin/directoryTypes';
import { GroupDialog } from './groups/GroupDialog';
import { ImportTab } from './groups/ImportTab';

type Tab = 'groups' | 'import';

/**
 * Groups / departments (`imgsig_manage_team`): list with member counts,
 * create / edit dialog with member picker, and the CSV profile import.
 */
export const GroupsPage: FC = () => {
  const [tab, setTab] = useState<Tab>('groups');
  const [groups, setGroups] = useState<GroupRow[] | null>(null);
  const [editing, setEditing] = useState<GroupRow | 'new' | null>(null);
  const [deleting, setDeleting] = useState<GroupRow | null>(null);
  const [busy, setBusy] = useState(false);
  const [flash, setFlash] = useState<Flash | null>(null);

  const load = useCallback((): void => {
    apiCall<GroupRow[]>('/admin/groups')
      .then(setGroups)
      .catch((e: Error) => {
        setGroups([]);
        setFlash({ type: 'error', message: e.message });
      });
  }, []);

  useEffect(load, [load]);

  const onDelete = async (): Promise<void> => {
    if (!deleting) return;
    setBusy(true);
    try {
      await apiCall(`/admin/groups/${deleting.id}`, { method: 'DELETE' });
      setFlash({ type: 'success', message: __('Group “%s” deleted.', deleting.name) });
      setDeleting(null);
      load();
    } catch (e) {
      setFlash({
        type: 'error',
        message: e instanceof ApiError ? e.message : (e as Error).message,
      });
    } finally {
      setBusy(false);
    }
  };

  const TABS: Array<{ id: Tab; label: string; icon: typeof Users }> = [
    { id: 'groups', label: __('Groups'), icon: Users },
    { id: 'import', label: __('Import profiles (CSV)'), icon: FileSpreadsheet },
  ];

  return (
    <>
      <Page
        title={__('Groups')}
        description={__(
          'Organise people into departments or offices. A group can carry its own compliance footer, target banner campaigns and have a template assigned.',
        )}
        actions={
          tab === 'groups' ? (
            <Button
              variant="primary"
              icon={<Plus size={14} aria-hidden />}
              onClick={() => setEditing('new')}
            >
              {__('New group')}
            </Button>
          ) : undefined
        }
      >
        <div className="mx-auto max-w-4xl space-y-4">
          <nav
            aria-label={__('Groups sections')}
            className="flex gap-1 rounded-lg border border-[var(--border-default)] bg-[var(--bg-panel)] p-1 text-[12.5px]"
          >
            {TABS.map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => setTab(id)}
                aria-current={id === tab ? 'page' : undefined}
                className={cn(
                  'is-touch inline-flex flex-1 items-center justify-center gap-1.5 rounded-md px-3 py-1.5 font-medium transition-colors',
                  id === tab
                    ? 'bg-[var(--bg-selected)] text-[var(--accent-hover)]'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]',
                )}
              >
                <Icon size={14} aria-hidden className="shrink-0" />
                {label}
              </button>
            ))}
          </nav>

          {flash && (
            <Banner type={flash.type} message={flash.message} onDismiss={() => setFlash(null)} />
          )}

          {tab === 'import' && <ImportTab />}

          {tab === 'groups' && groups === null && <Loading />}

          {tab === 'groups' && groups !== null && groups.length === 0 && (
            <EmptyState
              icon={<Users size={28} />}
              title={__('No groups yet')}
              description={__(
                'Create groups such as Sales or Madrid office, then add people by hand or with a CSV import.',
              )}
              action={
                <Button
                  variant="primary"
                  icon={<Plus size={14} aria-hidden />}
                  onClick={() => setEditing('new')}
                >
                  {__('Create the first group')}
                </Button>
              }
            />
          )}

          {tab === 'groups' && groups !== null && groups.length > 0 && (
            <ul className="divide-y divide-[var(--border-default)] overflow-hidden rounded-lg border border-[var(--border-default)] bg-[var(--bg-panel)] shadow-[var(--shadow-xs)]">
              {groups.map((g) => (
                <li
                  key={g.id}
                  className="flex items-center gap-2 py-3 pe-2 ps-4 sm:gap-3 sm:pe-4 sm:ps-5"
                >
                  <span
                    aria-hidden
                    className="h-3 w-3 shrink-0 rounded-full"
                    style={{ background: g.color }}
                  />
                  <div className="min-w-0 flex-1 ps-1">
                    <h2 className="text-[13.5px] font-medium text-[var(--text-primary)] [overflow-wrap:anywhere]">
                      {g.name}
                    </h2>
                    {g.description && (
                      <p className="truncate text-[12px] text-[var(--text-secondary)]">
                        {g.description}
                      </p>
                    )}
                    <p className="flex flex-wrap items-center gap-x-3 text-[12px] tabular-nums text-[var(--text-secondary)]">
                      <a
                        href={teamUrl(g.id)}
                        className="py-1 text-[var(--accent)] underline underline-offset-2 hover:text-[var(--accent-hover)]"
                      >
                        {_n(
                          '%s member',
                          '%s members',
                          g.member_count,
                          formatNumber(g.member_count),
                        )}
                      </a>
                      {g.compliance_footer_override.enabled && (
                        <span
                          className="inline-flex items-center gap-1"
                          title={__('Members get this group’s compliance footer.')}
                        >
                          <ShieldCheck size={12} aria-hidden />
                          {__('Own footer')}
                        </span>
                      )}
                    </p>
                  </div>
                  <IconAction
                    icon={<Pencil size={14} aria-hidden />}
                    label={__('Edit group “%s”', g.name)}
                    tooltip={__('Edit group')}
                    onClick={() => setEditing(g)}
                  />
                  <IconAction
                    icon={<Trash2 size={14} aria-hidden />}
                    label={__('Delete group “%s”', g.name)}
                    tooltip={__('Delete group')}
                    destructive
                    onClick={() => setDeleting(g)}
                  />
                </li>
              ))}
            </ul>
          )}
        </div>
      </Page>

      {editing !== null && (
        <GroupDialog
          group={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={(people) => {
            setFlash({
              type: 'success',
              message:
                people > 0
                  ? _n(
                      'Group saved. %s person will get its template, in the background.',
                      'Group saved. %s people will get its template, in the background.',
                      people,
                      formatNumber(people),
                    )
                  : __('Group saved.'),
            });
            setEditing(null);
            load();
          }}
        />
      )}

      <ConfirmDialog
        open={deleting !== null}
        title={__('Delete the group “%s”?', deleting?.name ?? '')}
        confirmLabel={__('Delete group')}
        busy={busy}
        onConfirm={() => void onDelete()}
        onCancel={() => setDeleting(null)}
      >
        <p>
          {__(
            'Its members keep their profiles and signatures; only the group, its footer and its campaign targeting go away.',
          )}
        </p>
      </ConfirmDialog>
    </>
  );
};

/** The Team page with only this group's people. */
function teamUrl(group: number): string {
  const { urls, wpAdminUrl } = getConfig();
  const url = new URL(
    urls.team ?? `${wpAdminUrl}admin.php?page=imagina-signatures-team`,
    window.location.href,
  );
  url.searchParams.set('group', String(group));
  return url.toString();
}
