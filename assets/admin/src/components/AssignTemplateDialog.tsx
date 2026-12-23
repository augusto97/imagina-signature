import { useEffect, useId, useState, type FC, type ReactNode } from 'react';
import { BatchButtons, BatchProgress } from '@admin/components/BatchProgress';
import { Button } from '@admin/components/Button';
import { Modal } from '@admin/components/Modal';
import { apiCall, getConfig } from '@admin/api';
import { isActive, useBatch } from '@admin/hooks/useBatch';
import { __, _n } from '@admin/i18n';
import { ResultList, type ResultRow } from '@admin/pages/team/ResultList';
import { targetBody, targetSize, type Target } from '@admin/pages/team/target';
import { cn } from '@admin/utils/cn';
import { formatNumber } from '@admin/utils/format';
import { WP_ROLES } from '@admin/utils/roles';
import type { AssignResult, TemplateRow } from '@admin/types';
import type { GroupRow } from '@admin/directoryTypes';

type Scope =
  | { kind: 'all' }
  | { kind: 'role'; role: string }
  | { kind: 'groups'; ids: number[] }
  | { kind: 'users'; ids: string };

type AssignMode = 'linked' | 'copy';

/** Running totals of an assignment. */
interface AssignTotals {
  total: number;
  processed: number;
  created: number;
  updated: number;
  skipped: number;
  failures: ResultRow[];
}

const EMPTY_TOTALS: AssignTotals = {
  total: 0,
  processed: 0,
  created: 0,
  updated: 0,
  skipped: 0,
  failures: [],
};

interface Props {
  open: boolean;
  /**
   * The template to assign (Templates page). Null: the dialog loads the
   * template list and shows a picker (Team page).
   */
  template: TemplateRow | null;
  /**
   * Fixed audience (the Team page selection). When given, the user
   * scope picker is replaced by "N selected people".
   */
  target?: Target;
  /** `changed`: somebody got the template, even if it was stopped halfway. */
  onClose: (changed: boolean) => void;
}

/** Whether the bootstrap lets this user manage the team (missing on older bootstraps = yes). */
function canManageTeam(): boolean {
  try {
    return getConfig().capabilities.manage_team !== false;
  } catch {
    return false;
  }
}

function isGroupRow(value: unknown): value is GroupRow {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as { id?: unknown }).id === 'number' &&
    typeof (value as { name?: unknown }).name === 'string'
  );
}

/**
 * Assigns a template — linked or as a copy — to every user in scope
 * through `POST /admin/templates/:id/assign`, 50 per request, with
 * progress, a way to stop and a second try for whoever failed.
 *
 * Scope: everyone who can use signatures, one WordPress role, one or
 * more groups (`/admin/groups`), explicit user ids — or the fixed
 * `target` the Team page passes.
 *
 *  - Linked: each user's signature follows the template — later edits
 *    of the template reach it; employees keep their details and text.
 *  - Copy: each user gets an independent copy (users who already have
 *    one from this template are skipped).
 */
export const AssignTemplateDialog: FC<Props> = ({ open, template, target, onClose }) => {
  const [scope, setScope] = useState<Scope>({ kind: 'all' });
  const [mode, setMode] = useState<AssignMode>('linked');
  const [makePrimary, setMakePrimary] = useState(true);
  const [formError, setFormError] = useState<string | null>(null);
  const [totals, setTotals] = useState<AssignTotals>(EMPTY_TOTALS);
  const [groups, setGroups] = useState<GroupRow[]>([]);
  const [templates, setTemplates] = useState<TemplateRow[] | null>(null);
  const [templateId, setTemplateId] = useState<number>(0);

  const batch = useBatch<AssignResult>((page) =>
    setTotals((sum) => ({
      total: page.total,
      processed: page.next_offset ?? page.total,
      created: sum.created + page.created,
      updated: sum.updated + page.updated,
      skipped: sum.skipped + page.skipped,
      failures: [
        ...sum.failures,
        ...(page.failures ?? []).map((failure) => ({
          id: failure.user_id,
          name: failure.name,
          status: __('Failed'),
          message: failure.message,
          tone: 'danger' as const,
        })),
      ],
    })),
  );
  const { reset, status } = batch;
  const scopeName = useId();
  const modeName = useId();
  const running = isActive(status);
  const close = (): void => onClose(totals.created + totals.updated > 0);

  const fixedUsers = target !== undefined;

  useEffect(() => {
    if (!open) return;
    setScope({ kind: 'all' });
    setMode('linked');
    setMakePrimary(true);
    setFormError(null);
    setTotals(EMPTY_TOTALS);
    reset();
    setTemplateId(template?.id ?? 0);

    let alive = true;
    if (!fixedUsers && canManageTeam()) {
      apiCall<unknown>('/admin/groups')
        .then((rows) => alive && setGroups(Array.isArray(rows) ? rows.filter(isGroupRow) : []))
        .catch(() => alive && setGroups([]));
    }
    if (!template) {
      setTemplates(null);
      apiCall<TemplateRow[]>('/templates?per_page=100')
        .then((rows) => {
          if (!alive) return;
          const list = Array.isArray(rows) ? rows : [];
          setTemplates(list);
          setTemplateId((current) => current || list[0]?.id || 0);
        })
        .catch((e: Error) => {
          if (!alive) return;
          setTemplates([]);
          setFormError(e.message);
        });
    }
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, template?.id]);

  const selected = template ?? templates?.find((t) => t.id === templateId) ?? null;

  const targets = (): Record<string, unknown> | null => {
    if (target) return targetBody(target);
    if (scope.kind === 'all') return { all: true };
    if (scope.kind === 'role') {
      if (!scope.role) {
        setFormError(__('Pick a role.'));
        return null;
      }
      return { role: scope.role };
    }
    if (scope.kind === 'groups') {
      if (scope.ids.length === 0) {
        setFormError(__('Pick at least one group.'));
        return null;
      }
      return { group_ids: scope.ids };
    }
    const ids = scope.ids
      .split(',')
      .map((s) => Number.parseInt(s.trim(), 10))
      .filter((n) => Number.isInteger(n) && n > 0);
    if (ids.length === 0) {
      setFormError(__('Provide at least one user ID.'));
      return null;
    }
    return { user_ids: ids };
  };

  const assign = (body: Record<string, unknown>): void => {
    if (!selected) return;
    // "Everyone" is decided by the first batch: people who arrive or
    // leave while it runs don't move the rest of the list.
    let who = body;
    batch.start(async (offset) => {
      const page = await apiCall<AssignResult>(`/admin/templates/${selected.id}/assign`, {
        method: 'POST',
        body: { ...who, mode, make_primary: makePrimary, offset },
      });
      if (page.selection) who = { selection: page.selection };
      return page;
    });
  };

  const submit = (): void => {
    if (status !== 'idle') return;
    setFormError(null);
    if (!selected) {
      setFormError(__('Pick a template.'));
      return;
    }
    const body = targets();
    if (body) assign(body);
  };

  const retry = (): void => {
    const ids = totals.failures.map((failure) => failure.id);
    setTotals((sum) => ({ ...sum, failures: [], processed: 0, total: ids.length }));
    assign({ user_ids: ids });
  };

  const done = totals.created + totals.updated;
  const summary = [
    _n('%s person has it', '%s people have it', done, formatNumber(done)),
    totals.skipped > 0
      ? _n('%s already had it', '%s already had it', totals.skipped, formatNumber(totals.skipped))
      : '',
    totals.failures.length > 0
      ? _n('%s failed', '%s failed', totals.failures.length, formatNumber(totals.failures.length))
      : '',
  ]
    .filter(Boolean)
    .join(' · ');

  const toggleGroup = (id: number): void => {
    setScope((prev) => {
      const ids = prev.kind === 'groups' ? prev.ids : [];
      return {
        kind: 'groups',
        ids: ids.includes(id) ? ids.filter((g) => g !== id) : [...ids, id],
      };
    });
  };

  return (
    <Modal
      open={open}
      title={template ? __('Apply “%s”', template.name) : __('Assign a template')}
      onClose={running ? () => {} : close}
      footer={
        status !== 'idle' ? (
          <BatchButtons
            status={status}
            onStop={batch.stop}
            onResume={batch.resume}
            onClose={close}
            retry={
              totals.failures.length > 0
                ? {
                    label: _n(
                      'Try the %s that failed again',
                      'Try the %s that failed again',
                      totals.failures.length,
                      formatNumber(totals.failures.length),
                    ),
                    onRetry: retry,
                  }
                : null
            }
          />
        ) : (
          <>
            <Button variant="ghost" size="sm" onClick={close}>
              {__('Cancel')}
            </Button>
            <Button variant="primary" size="sm" onClick={submit} disabled={!selected}>
              {__('Apply')}
            </Button>
          </>
        )
      }
    >
      {status !== 'idle' ? (
        <div className="space-y-3 text-[13px]">
          <BatchProgress
            status={status}
            processed={totals.processed}
            total={totals.total || (target ? targetSize(target) : 0)}
            waiting={batch.waiting}
            error={batch.error}
            failed={totals.failures.length}
            summary={summary}
          >
            {totals.processed > 0 && (
              <p className="text-[12.5px] text-[var(--text-secondary)]">{summary}</p>
            )}
          </BatchProgress>
          {!running && <ResultList rows={totals.failures} />}
        </div>
      ) : (
        <form
          className="flex flex-col gap-4 text-[13px]"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          {!template && (
            <label className="flex flex-col gap-1.5">
              <span className="text-[12px] font-medium text-[var(--text-primary)]">
                {__('Template')}
              </span>
              <select
                value={templateId}
                onChange={(e) => setTemplateId(Number(e.target.value))}
                disabled={templates === null || templates.length === 0}
              >
                {templates === null && <option value={0}>{__('Loading…')}</option>}
                {templates?.length === 0 && <option value={0}>{__('No templates yet')}</option>}
                {templates?.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </label>
          )}

          {target ? (
            <p className="rounded-md border border-[var(--border-default)] bg-[var(--bg-panel-soft)] p-3 text-[12.5px] text-[var(--text-primary)]">
              {_n(
                'For %s selected person',
                'For %s selected people',
                targetSize(target),
                formatNumber(targetSize(target)),
              )}
            </p>
          ) : (
            <fieldset className="flex flex-col gap-2">
              <legend className="mb-1.5 text-[12px] font-medium text-[var(--text-primary)]">
                {__('Who gets it')}
              </legend>
              <>
                <ScopeOption
                  label={__('All eligible users')}
                  description={__('Everyone with the “Use signatures” capability.')}
                  checked={scope.kind === 'all'}
                  name={scopeName}
                  onSelect={() => setScope({ kind: 'all' })}
                />

                <ScopeOption
                  label={__('By role')}
                  description={__('Limit to a single WordPress role.')}
                  checked={scope.kind === 'role'}
                  name={scopeName}
                  onSelect={() => setScope({ kind: 'role', role: 'editor' })}
                >
                  {scope.kind === 'role' && (
                    <select
                      value={scope.role}
                      onChange={(e) => setScope({ kind: 'role', role: e.target.value })}
                      aria-label={__('Role')}
                      className="!w-auto max-w-full"
                    >
                      {WP_ROLES.map(({ slug, label }) => (
                        <option key={slug} value={slug}>
                          {label()}
                        </option>
                      ))}
                    </select>
                  )}
                </ScopeOption>

                {groups.length > 0 && (
                  <ScopeOption
                    label={__('By group')}
                    description={__('Members of one or more groups.')}
                    checked={scope.kind === 'groups'}
                    name={scopeName}
                    onSelect={() => setScope({ kind: 'groups', ids: [] })}
                  >
                    {scope.kind === 'groups' && (
                      <div
                        className="flex flex-wrap gap-x-4 gap-y-1.5"
                        role="group"
                        aria-label={__('Groups')}
                      >
                        {groups.map((g) => (
                          <label
                            key={g.id}
                            className="inline-flex min-h-6 items-center gap-1.5 text-[12.5px]"
                          >
                            <input
                              type="checkbox"
                              checked={scope.ids.includes(g.id)}
                              onChange={() => toggleGroup(g.id)}
                            />
                            <span
                              aria-hidden
                              className="h-2.5 w-2.5 rounded-full"
                              style={{ background: g.color }}
                            />
                            {g.name}
                            {typeof g.member_count === 'number' && (
                              <span className="text-[var(--text-muted)]">({g.member_count})</span>
                            )}
                          </label>
                        ))}
                      </div>
                    )}
                  </ScopeOption>
                )}

                <ScopeOption
                  label={__('Specific user IDs')}
                  description={__('Comma-separated WP user IDs. Useful for targeted campaigns.')}
                  checked={scope.kind === 'users'}
                  name={scopeName}
                  onSelect={() => setScope({ kind: 'users', ids: '' })}
                >
                  {scope.kind === 'users' && (
                    <input
                      type="text"
                      value={scope.ids}
                      onChange={(e) => setScope({ kind: 'users', ids: e.target.value })}
                      placeholder="1, 2, 3"
                      aria-label={__('User IDs')}
                    />
                  )}
                </ScopeOption>
              </>
            </fieldset>
          )}

          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1.5 text-[12px] font-medium text-[var(--text-primary)]">
              {__('Mode')}
            </legend>
            <ScopeOption
              label={__('Linked (recommended)')}
              description={__(
                'Signatures follow this template: when you edit it, everyone gets the new design. Employees keep their details and text.',
              )}
              checked={mode === 'linked'}
              name={modeName}
              onSelect={() => setMode('linked')}
            />
            <ScopeOption
              label={__('Independent copy')}
              description={__(
                'Each user gets an independent copy. Later template changes don’t reach it; users who already have a copy are skipped.',
              )}
              checked={mode === 'copy'}
              name={modeName}
              onSelect={() => setMode('copy')}
            />
          </fieldset>

          <label className="flex cursor-pointer items-center gap-2.5 text-[12.5px]">
            <input
              type="checkbox"
              checked={makePrimary}
              onChange={(e) => setMakePrimary(e.target.checked)}
            />
            <span className="text-[var(--text-secondary)]">
              {__('Make it each user’s primary signature (the one deployed to Gmail and Outlook)')}
            </span>
          </label>

          {formError && (
            <p
              role="alert"
              className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-[12.5px] text-red-800"
            >
              {formError}
            </p>
          )}
        </form>
      )}
    </Modal>
  );
};

const ScopeOption: FC<{
  /** Radio group it belongs to. */
  name: string;
  label: string;
  description: string;
  checked: boolean;
  onSelect: () => void;
  children?: ReactNode;
}> = ({ name, label, description, checked, onSelect, children }) => {
  const id = useId();
  return (
    <div
      className={cn(
        'flex flex-col gap-2 rounded-md border p-3 transition-colors',
        checked
          ? 'border-[var(--accent)] bg-[var(--bg-selected)]'
          : 'border-[var(--border-default)] hover:bg-[var(--bg-hover)]',
      )}
    >
      <label className="flex cursor-pointer items-start gap-2.5">
        <input
          type="radio"
          name={name}
          checked={checked}
          onChange={onSelect}
          aria-describedby={id}
          className="mt-0.5"
        />
        <span className="flex-1">
          <span className="block text-[12.5px] font-medium text-[var(--text-primary)]">
            {label}
          </span>
          <span id={id} className="block text-[12px] text-[var(--text-secondary)]">
            {description}
          </span>
        </span>
      </label>
      {checked && children && <div className="ms-6">{children}</div>}
    </div>
  );
};
