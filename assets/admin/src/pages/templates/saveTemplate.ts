import { apiCall, ApiError } from '@admin/api';
import { __, _n } from '@admin/i18n';
import type { EmployeeMode, PropagationProgress, TemplateRow } from '@admin/types';
import type { SavedTemplate } from './TemplateHistoryDialog';

/** The template with another employee mode in its design JSON. */
function withEmployeeMode(content: unknown, mode: EmployeeMode): Record<string, unknown> | null {
  if (content === null || typeof content !== 'object' || Array.isArray(content)) return null;
  const json = content as Record<string, unknown>;
  const settings = json.settings as Record<string, unknown> | undefined;
  return { ...json, settings: { ...(settings ?? {}), employee_mode: mode } };
}

/**
 * Saves a template's details and, when `mode` is given, its employee
 * mode. The mode lives in the design JSON, so if somebody changed the
 * design since the page was loaded it is applied to THEIR design:
 * sending ours would undo what they did.
 */
export async function saveTemplate(
  template: TemplateRow,
  details: Record<string, unknown>,
  mode: EmployeeMode | null,
): Promise<SavedTemplate> {
  const patch = (base: Pick<TemplateRow, 'json_content' | 'revision'>): Promise<SavedTemplate> => {
    const json = mode === null ? null : withEmployeeMode(base.json_content, mode);
    return apiCall<SavedTemplate>(`/templates/${template.id}`, {
      method: 'PATCH',
      body: {
        ...details,
        ...(json ? { json_content: json } : {}),
        ...(json && base.revision ? { expected_revision: base.revision } : {}),
      },
    });
  };

  try {
    return await patch(template);
  } catch (e) {
    const newer =
      e instanceof ApiError && e.status === 409
        ? (e.data as { current?: TemplateRow } | null)?.current
        : undefined;
    if (!newer || newer.deleted_at) throw e;
    return patch(newer);
  }
}

/** What happened to the signatures that follow a template, or '' when none does. */
export function propagationText(propagation: PropagationProgress | undefined): string {
  if (!propagation || propagation.total === 0) return '';
  return propagation.status === 'done'
    ? _n(
        '%s signature that follows it was updated.',
        '%s signatures that follow it were updated.',
        propagation.updated,
        String(propagation.updated),
      )
    : _n(
        '%s signature that follows it is being updated.',
        '%s signatures that follow it are being updated.',
        propagation.total,
        String(propagation.total),
      );
}

/** Notice after restoring an earlier design. */
export function restoredText(row: SavedTemplate): string {
  const followers = propagationText(row.propagation);
  const done = __('Version restored. The one you had before is in the version history.');
  return followers === '' ? done : `${done} ${followers}`;
}
