import { useEffect, useState, type FC } from 'react';
import { Save } from 'lucide-react';
import { Button } from '@admin/components/Button';
import { Modal } from '@admin/components/Modal';
import { Spinner } from '@admin/components/Spinner';
import { apiCall, ApiError } from '@admin/api';
import { __, _n } from '@admin/i18n';
import { cn } from '@admin/utils/cn';
import { Banner, Field, Toggle } from '@admin/pages/settings/_shared';
import { formatNumber } from '@admin/utils/format';
import type { TemplateRow } from '@admin/types';
import type { DirectoryUser, GroupRow } from '@admin/directoryTypes';
import { MemberPicker } from './MemberPicker';

interface Props {
  /** The group to edit; null creates one. */
  group: GroupRow | null;
  onClose: () => void;
  /** After a successful save. `people`: how many will get the group's template. */
  onSaved: (people: number) => void;
}

const GROUP_COLORS = [
  '#64748b',
  '#2563eb',
  '#0891b2',
  '#16a34a',
  '#ca8a04',
  '#ea580c',
  '#dc2626',
  '#db2777',
  '#9333ea',
];

/** Most member pages (of 100) loaded for display. */
const MAX_MEMBER_PAGES = 20;

/**
 * Create / edit dialog: name, description, colour, assigned template,
 * compliance-footer override and members.
 */
export const GroupDialog: FC<Props> = ({ group, onClose, onSaved }) => {
  const [name, setName] = useState(group?.name ?? '');
  const [description, setDescription] = useState(group?.description ?? '');
  const [color, setColor] = useState(group?.color ?? GROUP_COLORS[0]!);
  const [templateId, setTemplateId] = useState<number | null>(group?.template_id ?? null);
  // Null: not touched, so it follows whether the template changed.
  const [giveTemplate, setGiveTemplate] = useState<boolean | null>(null);
  const [footerEnabled, setFooterEnabled] = useState(
    group?.compliance_footer_override.enabled ?? false,
  );
  const [footerHtml, setFooterHtml] = useState(group?.compliance_footer_override.html ?? '');
  const [members, setMembers] = useState<DirectoryUser[] | null>(group ? null : []);
  const [initialIds, setInitialIds] = useState<number[]>([]);
  // False when not every member could be loaded: the list is then
  // read-only, since saving it would drop the members we never saw.
  const [membersComplete, setMembersComplete] = useState(true);
  const [templates, setTemplates] = useState<TemplateRow[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void apiCall<TemplateRow[]>('/templates?per_page=100')
      .then((rows) => setTemplates(Array.isArray(rows) ? rows : []))
      .catch(() => setTemplates([]));
  }, []);

  useEffect(() => {
    if (!group) return;
    let alive = true;
    void (async () => {
      const loaded: DirectoryUser[] = [];
      let failed = false;
      try {
        for (let page = 1; page <= MAX_MEMBER_PAGES; page++) {
          const rows = await apiCall<DirectoryUser[]>(
            `/admin/users?group=${group.id}&per_page=100&page=${page}`,
          );
          loaded.push(...rows);
          if (rows.length < 100) break;
        }
      } catch (e) {
        failed = true;
        if (alive) setError((e as Error).message);
      }
      if (alive) {
        setMembers(loaded);
        setInitialIds(loaded.map((m) => m.id).sort((a, b) => a - b));
        setMembersComplete(!failed && loaded.length >= group.member_count);
      }
    })();
    return () => {
      alive = false;
    };
  }, [group]);

  const give = giveTemplate ?? templateId !== (group?.template_id ?? null);

  const onSave = async (): Promise<void> => {
    if (name.trim() === '' || members === null) return;
    setBusy(true);
    setError(null);
    const body = {
      name,
      description,
      color,
      template_id: templateId,
      compliance_footer_override: { enabled: footerEnabled, html: footerHtml },
    };
    try {
      const saved = group
        ? await apiCall<GroupRow & { people?: number }>(`/admin/groups/${group.id}`, {
            method: 'PATCH',
            body: { ...body, give_template: give },
          })
        : await apiCall<GroupRow & { people?: number }>('/admin/groups', { method: 'POST', body });

      let people = saved.people ?? 0;
      const ids = members.map((m) => m.id).sort((a, b) => a - b);
      if (membersComplete && ids.join(',') !== initialIds.join(',')) {
        await apiCall(`/admin/groups/${saved.id}/members`, {
          method: 'PUT',
          body: { user_ids: ids },
        });
        // Whoever joins gets it as well; whoever leaves no longer does.
        if (templates.some((t) => t.id === templateId)) {
          const before = new Set(initialIds);
          const now = new Set(ids);
          if (people > 0) people -= initialIds.filter((id) => !now.has(id)).length;
          people += ids.filter((id) => !before.has(id)).length;
        }
      }
      onSaved(Math.max(0, people));
    } catch (e) {
      setError(e instanceof ApiError ? e.message : (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open
      title={group ? __('Edit group') : __('New group')}
      onClose={onClose}
      width={640}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            {__('Cancel')}
          </Button>
          <Button
            variant="primary"
            onClick={() => void onSave()}
            disabled={busy || name.trim() === '' || members === null}
            icon={busy ? <Spinner size={12} /> : <Save size={14} />}
          >
            {group ? __('Save group') : __('Create group')}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {error && <Banner type="error" message={error} onDismiss={() => setError(null)} />}

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_auto]">
          <Field label={__('Name')}>
            <input
              type="text"
              value={name}
              maxLength={100}
              onChange={(e) => setName(e.target.value)}
              placeholder={__('e.g. Sales, Madrid office…')}
              autoFocus
            />
          </Field>
          <Field label={__('Colour')}>
            <div className="flex flex-wrap items-center gap-1.5 py-1.5">
              {GROUP_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  aria-label={__('Use colour %s', c)}
                  aria-pressed={color === c}
                  onClick={() => setColor(c)}
                  className={cn(
                    'h-6 w-6 rounded-full ring-offset-2 transition-shadow [@media(pointer:coarse)]:h-8 [@media(pointer:coarse)]:w-8',
                    color === c && 'ring-2 ring-[var(--accent)]',
                  )}
                  style={{ background: c }}
                />
              ))}
            </div>
          </Field>
        </div>

        <Field label={__('Description (optional)')}>
          <textarea rows={2} value={description} onChange={(e) => setDescription(e.target.value)} />
        </Field>

        <Field
          label={__('Assigned template (optional)')}
          hint={__(
            'Whoever joins the group gets a signature linked to this template, in the background. It becomes their main one if they had none finished, or if theirs came from this group’s previous template or from a group they left.',
          )}
        >
          <select
            value={templateId ?? ''}
            onChange={(e) => {
              setTemplateId(e.target.value ? Number(e.target.value) : null);
              setGiveTemplate(null);
            }}
          >
            <option value="">{__('— None —')}</option>
            {templateId !== null && !templates.some((t) => t.id === templateId) && (
              <option value={templateId}>{__('Template #%s', String(templateId))}</option>
            )}
            {templates.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </Field>

        {group && group.member_count > 0 && templateId !== null && (
          <Toggle
            checked={give}
            onChange={setGiveTemplate}
            label={__('Also give it to the current members')}
            hint={_n(
              '%s person is in the group now. The signatures they already have are kept.',
              '%s people are in the group now. The signatures they already have are kept.',
              group.member_count,
              formatNumber(group.member_count),
            )}
          />
        )}

        <div className="space-y-2">
          <Toggle
            checked={footerEnabled}
            onChange={setFooterEnabled}
            label={__('Own compliance footer')}
            hint={__(
              'Replaces the site-wide footer for members. Leave the HTML empty to ship no footer. If a user is in several groups with their own footer, the first group alphabetically wins.',
            )}
          />
          {footerEnabled && (
            <textarea
              rows={4}
              value={footerHtml}
              onChange={(e) => setFooterHtml(e.target.value)}
              aria-label={__('HTML of the group’s footer')}
              className="font-mono text-[12px]"
              placeholder={__('Paste or write the HTML disclaimer here…')}
            />
          )}
        </div>

        <Field
          label={
            members === null ? __('Members') : __('Members (%s)', formatNumber(members.length))
          }
        >
          {members === null ? (
            <div className="flex justify-center p-4">
              <Spinner size={16} />
            </div>
          ) : membersComplete ? (
            <MemberPicker members={members} onChange={setMembers} />
          ) : (
            <p className="rounded-md bg-amber-50 px-3 py-2 text-[12px] text-amber-800">
              {__(
                'Not every member could be loaded, so the member list is read-only here. Use the CSV import to add people to this group.',
              )}
            </p>
          )}
        </Field>
      </div>
    </Modal>
  );
};
