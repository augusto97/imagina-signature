import { useEffect, useState, type FC, type ReactNode } from 'react';
import { History, LayoutTemplate, Plus, Pencil, Send, Trash2 } from 'lucide-react';
import { Button } from '@admin/components/Button';
import { EmptyState } from '@admin/components/EmptyState';
import { IconAction } from '@admin/components/IconAction';
import { Notice } from '@admin/components/Notice';
import { Page } from '@admin/components/Page';
import { TrashSwitch, TrashView } from '@admin/components/TrashView';
import { AssignTemplateDialog } from '@admin/components/AssignTemplateDialog';
import { apiCall, getConfig } from '@admin/api';
import { useNotice } from '@admin/hooks/useNotice';
import { __ } from '@admin/i18n';
import { Loading } from '@admin/pages/settings/_shared';
import { cn } from '@admin/utils/cn';
import { roleLabel } from '@admin/utils/roles';
import type { TemplateRow } from '@admin/types';
import { templateCategoryLabel } from '@shared/templateCategories';
import { EditTemplateModal, NewTemplateModal } from './templates/TemplateDialogs';
import { TemplateHistoryDialog } from './templates/TemplateHistoryDialog';
import { TemplateThumbnail } from './templates/TemplateThumbnail';
import { EMPLOYEE_MODES, employeeModeOf } from './templates/employeeMode';
import { restoredText } from './templates/saveTemplate';

/**
 * Templates listing — read-open to anyone with `imgsig_use_signatures`,
 * write-only for admins (CLAUDE.md §15.2).
 *
 * Admins (`imgsig_manage_templates`) get these actions per template:
 *  - Edit metadata (name / category / description / role visibility)
 *  - Apply (assigns the template — linked or as a copy — to users in scope,
 *    {@link AssignTemplateDialog}; needs `imgsig_manage_team`)
 *  - Version history of its design, and Delete (to the trash, 1.4.0);
 *    the templates the plugin ships can't be deleted
 *  - The "New template" CTA in the topbar (creates an empty shell)
 */
export const TemplatesPage: FC = () => {
  const config = getConfig();
  const canManage = config.capabilities.manage_templates;
  // Assigning goes through a team endpoint (missing flag = older bootstrap = allowed).
  const canAssign = canManage && config.capabilities.manage_team !== false;

  const [items, setItems] = useState<TemplateRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<TemplateRow | null>(null);
  const [applying, setApplying] = useState<TemplateRow | null>(null);
  const [history, setHistory] = useState<TemplateRow | null>(null);
  const [trash, setTrash] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);
  const { notice, show, fail, dismiss } = useNotice();

  const refetch = (): Promise<void> =>
    apiCall<TemplateRow[]>('/templates?per_page=100')
      .then((data) => {
        // Defensive shape check — without this guard, downstream
        // `.filter()` / `.map()` calls would throw on a malformed
        // response and the page would render the empty state with no
        // useful diagnostic.
        if (!Array.isArray(data)) {
          setError(__('Server returned an unexpected response shape. Reload to retry.'));
          return;
        }
        setItems(data);
        setError(null);
      })
      .catch((e: Error) => setError(e.message));

  useEffect(() => {
    void refetch();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const replaceRow = (row: TemplateRow): void =>
    setItems((prev) => (prev ? prev.map((t) => (t.id === row.id ? row : t)) : prev));

  const onUndoTrash = async (row: TemplateRow): Promise<void> => {
    dismiss();
    try {
      await apiCall(`/templates/${row.id}/restore`, { method: 'POST' });
      await refetch();
      show({ message: __('“%s” is back in the list.', row.name) });
    } catch (e) {
      fail(__('Could not restore it: %s', (e as Error).message));
    }
  };

  const onDelete = async (row: TemplateRow): Promise<void> => {
    setBusyId(row.id);
    try {
      await apiCall(`/templates/${row.id}`, { method: 'DELETE' });
      await refetch();
      show({
        message: __(
          '“%s” was moved to the trash. Signatures that use it keep their design.',
          row.name,
        ),
        action: { label: __('Undo'), onClick: () => void onUndoTrash(row) },
      });
    } catch (e) {
      fail(__('Could not delete: %s', (e as Error).message));
    } finally {
      setBusyId(null);
    }
  };

  return (
    <>
      <Page
        title={__('Templates')}
        description={
          canManage
            ? __(
                'Global signature templates. Tag with roles to scope visibility, or apply in bulk to seed a signature for every user.',
              )
            : __('Browse the signature templates available on this site.')
        }
        actions={
          canManage ? (
            <Button
              variant="primary"
              icon={<Plus size={14} aria-hidden />}
              onClick={() => setCreating(true)}
            >
              {__('New template')}
            </Button>
          ) : undefined
        }
      >
        {canManage && (
          <div className="mb-4">
            <TrashSwitch
              label={__('Templates')}
              trash={trash}
              onChange={(on) => {
                setTrash(on);
                dismiss();
              }}
            />
          </div>
        )}

        {trash && (
          <div className="rounded-lg border border-[var(--border-default)] bg-[var(--bg-panel)] shadow-[var(--shadow-xs)]">
            <TrashView
              endpoint="/templates"
              deleteWarning={__(
                'Signatures that follow it keep their current design, but no longer follow a template. This can’t be undone.',
              )}
              onNotice={show}
              onRestored={() => void refetch()}
            />
          </div>
        )}

        {!trash && error && (
          <div className="flex flex-wrap items-center gap-3 rounded-lg border border-red-200 bg-red-50 p-4">
            <p role="alert" className="text-[13px] text-[var(--danger)]">
              {error}
            </p>
            <Button size="sm" onClick={() => void refetch()}>
              {__('Try again')}
            </Button>
          </div>
        )}

        {!trash && !error && items === null && <Loading />}

        {!trash && !error && items && items.length === 0 && (
          <EmptyState
            icon={<LayoutTemplate size={32} strokeWidth={1.4} />}
            title={__('No templates yet')}
            description={
              canManage
                ? __('Use “New template” to seed one.')
                : __('Templates are typically seeded on plugin activation.')
            }
          />
        )}

        {!trash && !error && items && items.length > 0 && (
          <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 min-[1200px]:grid-cols-3 sm:gap-4">
            {items.map((row) => (
              <li key={row.id} className="flex min-w-0">
                <article
                  aria-labelledby={`imgsig-template-${row.id}`}
                  className="flex w-full min-w-0 flex-col overflow-hidden rounded-lg border border-[var(--border-default)] bg-[var(--bg-panel)] shadow-[var(--shadow-xs)]"
                >
                  <TemplateThumbnail content={row.json_content} />
                  <div className="flex flex-1 flex-col p-4">
                    <h2
                      id={`imgsig-template-${row.id}`}
                      className="text-[14px] font-semibold text-[var(--text-primary)] [overflow-wrap:anywhere]"
                    >
                      {row.name}
                    </h2>
                    <p className="mb-3 mt-1 text-[12.5px] text-[var(--text-secondary)]">
                      {row.description || __('No description provided.')}
                    </p>
                    <ul
                      aria-label={__('About this template')}
                      className="mt-auto flex flex-wrap gap-1.5"
                    >
                      <Tag>{templateCategoryLabel(row.category)}</Tag>
                      {row.is_system && <Tag>{__('Comes with the plugin')}</Tag>}
                      {employeeModeOf(row) !== 'free' && (
                        <Tag tone="warning">
                          {EMPLOYEE_MODES.find((m) => m.value === employeeModeOf(row))?.label()}
                        </Tag>
                      )}
                      <RoleTags roles={row.visible_to_roles} />
                    </ul>
                    {canManage && (
                      <div className="mt-4 flex items-center gap-2 border-t border-[var(--border-default)] pt-3">
                        <Button
                          size="sm"
                          variant="secondary"
                          icon={<Pencil size={12} aria-hidden />}
                          aria-label={__('Edit %s', row.name)}
                          onClick={() => setEditing(row)}
                        >
                          {__('Edit')}
                        </Button>
                        {canAssign && (
                          <Button
                            size="sm"
                            variant="secondary"
                            icon={<Send size={12} aria-hidden />}
                            aria-label={__('Apply %s', row.name)}
                            onClick={() => setApplying(row)}
                          >
                            {__('Apply')}
                          </Button>
                        )}
                        <span className="ms-auto flex items-center gap-0.5">
                          <IconAction
                            icon={<History size={14} aria-hidden />}
                            label={__('Version history of %s', row.name)}
                            tooltip={__('Version history')}
                            onClick={() => setHistory(row)}
                          />
                          {!row.is_system && (
                            <IconAction
                              icon={<Trash2 size={14} aria-hidden />}
                              label={__('Delete %s', row.name)}
                              tooltip={__('Delete')}
                              destructive
                              disabled={busyId === row.id}
                              onClick={() => void onDelete(row)}
                            />
                          )}
                        </span>
                      </div>
                    )}
                  </div>
                </article>
              </li>
            ))}
          </ul>
        )}
      </Page>

      {canManage && (
        <>
          <NewTemplateModal
            open={creating}
            onClose={() => setCreating(false)}
            onCreated={(row) => {
              setCreating(false);
              setItems((prev) => (prev ? [row, ...prev] : [row]));
            }}
          />
          <EditTemplateModal
            open={editing !== null}
            template={editing}
            onClose={() => setEditing(null)}
            onSaved={(row, close = true) => {
              if (close) setEditing(null);
              replaceRow(row);
            }}
          />
          <TemplateHistoryDialog
            template={history}
            onClose={() => setHistory(null)}
            onRestored={(row) => {
              setHistory(null);
              replaceRow(row);
              show({ message: restoredText(row) });
            }}
          />
          {canAssign && (
            <AssignTemplateDialog
              open={applying !== null}
              template={applying}
              onClose={() => setApplying(null)}
            />
          )}
        </>
      )}
      <Notice notice={notice} onDismiss={dismiss} />
    </>
  );
};

const Tag: FC<{ tone?: 'warning'; children: ReactNode }> = ({ tone, children }) => (
  <li
    className={cn(
      'rounded-full px-2 py-0.5 text-[11.5px] font-medium',
      tone === 'warning'
        ? 'bg-amber-50 text-amber-800'
        : 'bg-[var(--bg-hover)] text-[var(--text-secondary)]',
    )}
  >
    {children}
  </li>
);

/** Who sees the template; nothing when everybody does. */
const RoleTags: FC<{ roles: string[] }> = ({ roles = [] }) => (
  <>
    {roles.slice(0, 3).map((role) => (
      <Tag key={role}>{roleLabel(role)}</Tag>
    ))}
    {roles.length > 3 && <Tag>{__('%s more', `+${roles.length - 3}`)}</Tag>}
  </>
);
