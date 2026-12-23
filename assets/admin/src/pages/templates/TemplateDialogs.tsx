import { useEffect, useState, type FC, type FormEvent } from 'react';
import { Button } from '@admin/components/Button';
import { Modal } from '@admin/components/Modal';
import { apiCall, ApiError } from '@admin/api';
import { __, _n } from '@admin/i18n';
import { Banner, Field } from '@admin/pages/settings/_shared';
import type { EmployeeMode, PropagationProgress, TemplateRow } from '@admin/types';
import { cn } from '@admin/utils/cn';
import { WP_ROLES } from '@admin/utils/roles';
import { EMPLOYEE_MODES, employeeModeOf } from './employeeMode';
import { saveTemplate } from './saveTemplate';

// ---------------------------------------------------------------------------
// New template
// ---------------------------------------------------------------------------

interface NewTemplateModalProps {
  open: boolean;
  onClose: () => void;
  onCreated: (row: TemplateRow) => void;
}

export const NewTemplateModal: FC<NewTemplateModalProps> = ({ open, onClose, onCreated }) => {
  const [name, setName] = useState('');
  const [category, setCategory] = useState('general');
  const [description, setDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setName('');
      setCategory('general');
      setDescription('');
      setFormError(null);
      setSubmitting(false);
    }
  }, [open]);

  const submit = async (e: FormEvent): Promise<void> => {
    e.preventDefault();
    if (!name.trim() || submitting) return;

    setSubmitting(true);
    setFormError(null);

    const now = new Date().toISOString();
    const slug = slugify(name);

    try {
      const created = await apiCall<TemplateRow>('/templates', {
        method: 'POST',
        body: {
          slug,
          name: name.trim(),
          category: category.trim() || 'general',
          description: description.trim(),
          json_content: {
            schema_version: '1.0',
            meta: { created_at: now, updated_at: now, editor_version: '1.0.0' },
            canvas: {
              width: 600,
              background_color: '#ffffff',
              font_family: 'Arial, sans-serif',
              font_size: 14,
              text_color: '#111827',
              link_color: '#1d4ed8',
            },
            blocks: [],
            variables: {},
          },
        },
      });
      onCreated(created);
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : (err as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      title={__('Create template')}
      onClose={submitting ? () => {} : onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={submitting}>
            {__('Cancel')}
          </Button>
          <Button variant="primary" onClick={submit} disabled={!name.trim() || submitting}>
            {submitting ? __('Creating…') : __('Create template')}
          </Button>
        </>
      }
    >
      <form className="flex flex-col gap-3" onSubmit={submit}>
        <Field label={__('Name')}>
          <input
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={__('Sales Active')}
            disabled={submitting}
            data-autofocus
          />
        </Field>
        <Field
          label={__('Category')}
          hint={__('Used to group templates in the picker (e.g. “sales”, “medical”).')}
        >
          <input
            type="text"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            disabled={submitting}
          />
        </Field>
        <Field label={__('Description')}>
          <textarea
            rows={3}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            disabled={submitting}
          />
        </Field>

        {formError && (
          <Banner type="error" message={formError} onDismiss={() => setFormError(null)} />
        )}
      </form>
    </Modal>
  );
};

// ---------------------------------------------------------------------------
// Edit template — name / category / description / visible_to_roles
// ---------------------------------------------------------------------------

interface EditTemplateModalProps {
  open: boolean;
  template: TemplateRow | null;
  onClose: () => void;
  /** `close` false keeps the dialog open to show the propagation summary. */
  onSaved: (row: TemplateRow, close?: boolean) => void;
}

export const EditTemplateModal: FC<EditTemplateModalProps> = ({
  open,
  template,
  onClose,
  onSaved,
}) => {
  const [name, setName] = useState('');
  const [category, setCategory] = useState('');
  const [description, setDescription] = useState('');
  const [roles, setRoles] = useState<string[]>([]);
  const [employeeMode, setEmployeeMode] = useState<EmployeeMode>('free');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [propagation, setPropagation] = useState<PropagationProgress | null>(null);

  useEffect(() => {
    if (open && template) {
      setName(template.name);
      setCategory(template.category);
      setDescription(template.description ?? '');
      setRoles(template.visible_to_roles ?? []);
      setEmployeeMode(employeeModeOf(template));
      setFormError(null);
      setSubmitting(false);
      setPropagation(null);
    }
  }, [open, template]);

  const toggleRole = (slug: string): void => {
    setRoles((prev) => (prev.includes(slug) ? prev.filter((r) => r !== slug) : [...prev, slug]));
  };

  const submit = async (e: FormEvent): Promise<void> => {
    e.preventDefault();
    if (!template || !name.trim() || submitting) return;

    setSubmitting(true);
    setFormError(null);

    // A new employee mode changes the design JSON, which the server
    // propagates to every signature linked to the template.
    const modeChanged = employeeMode !== employeeModeOf(template);

    try {
      const next = await saveTemplate(
        template,
        {
          name: name.trim(),
          category: category.trim() || 'general',
          description: description.trim(),
          visible_to_roles: roles,
        },
        modeChanged ? employeeMode : null,
      );
      if (next.propagation && next.propagation.total > 0) {
        setPropagation(next.propagation);
        onSaved(next, false);
        return;
      }
      onSaved(next);
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : (err as Error).message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      title={__('Edit template')}
      onClose={submitting ? () => {} : onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={submitting}>
            {__('Cancel')}
          </Button>
          <Button variant="primary" onClick={submit} disabled={!name.trim() || submitting}>
            {submitting ? __('Saving…') : __('Save')}
          </Button>
        </>
      }
    >
      <form className="flex flex-col gap-3" onSubmit={submit}>
        <Field label={__('Name')}>
          <input
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            disabled={submitting}
            data-autofocus
          />
        </Field>
        <Field label={__('Category')}>
          <input
            type="text"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            disabled={submitting}
          />
        </Field>
        <Field label={__('Description')}>
          <textarea
            rows={3}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            disabled={submitting}
          />
        </Field>
        <Field
          label={__('Visible to roles')}
          hint={__('Empty = visible to all users with “Use signatures”. Tick to scope.')}
        >
          <div role="group" aria-label={__('Visible to roles')} className="flex flex-wrap gap-1.5">
            {WP_ROLES.map(({ slug, label }) => {
              const active = roles.includes(slug);
              return (
                <button
                  type="button"
                  key={slug}
                  aria-pressed={active}
                  onClick={() => toggleRole(slug)}
                  disabled={submitting}
                  className={cn(
                    'is-touch min-h-7 rounded-full border px-3 text-[12px] font-medium transition-colors',
                    active
                      ? 'border-transparent bg-[var(--accent-hover)] text-white'
                      : 'border-[var(--border-default)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]',
                  )}
                >
                  {label()}
                </button>
              );
            })}
          </div>
        </Field>

        <Field
          label={__('Employee mode')}
          hint={EMPLOYEE_MODES.find((m) => m.value === employeeMode)?.hint()}
        >
          <select
            value={employeeMode}
            onChange={(e) => setEmployeeMode(e.target.value as EmployeeMode)}
            disabled={submitting}
          >
            {EMPLOYEE_MODES.map((m) => (
              <option key={m.value} value={m.value}>
                {m.label()}
              </option>
            ))}
          </select>
        </Field>

        {propagation && (
          <p
            role="status"
            className="rounded-md bg-[var(--bg-selected)] px-3 py-2 text-[12.5px] text-[var(--text-primary)]"
          >
            {propagation.status === 'done'
              ? _n(
                  'Saved. %s linked signature was updated.',
                  'Saved. %s linked signatures were updated.',
                  propagation.updated,
                  String(propagation.updated),
                )
              : _n(
                  'Saved. %s linked signature is being updated in the background.',
                  'Saved. %s linked signatures are being updated in the background.',
                  propagation.total,
                  String(propagation.total),
                )}
          </p>
        )}

        {formError && (
          <Banner type="error" message={formError} onDismiss={() => setFormError(null)} />
        )}
      </form>
    </Modal>
  );
};

// ---------------------------------------------------------------------------
// Shared
// ---------------------------------------------------------------------------

function slugify(value: string): string {
  return (
    value
      .toLowerCase()
      .normalize('NFKD')
      // U+0300..U+036F = combining diacriticals — strip so "Médico" -> "medico".
      .replace(/[̀-ͯ]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60)
  );
}
