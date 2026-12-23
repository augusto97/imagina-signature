import { __ } from '@admin/i18n';
import type { EmployeeMode, TemplateRow } from '@admin/types';

/** Employee modes of a template (1.3.0); labels translate at render time. */
export const EMPLOYEE_MODES: Array<{
  value: EmployeeMode;
  label: () => string;
  hint: () => string;
}> = [
  {
    value: 'free',
    label: () => __('Free'),
    hint: () => __('Employees can change everything except locked blocks.'),
  },
  {
    value: 'locked_design',
    label: () => __('Locked design'),
    hint: () =>
      __(
        'Employees can only change the text of unlocked text blocks. Layout and styles are fixed.',
      ),
  },
  {
    value: 'fields_only',
    label: () => __('Fields only'),
    hint: () =>
      __('Employees only fill in their details (variables and profile). No canvas editing.'),
  },
];

/** The employee mode stored in a template's `settings`. */
export function employeeModeOf(template: TemplateRow): EmployeeMode {
  const settings = (template.json_content as { settings?: { employee_mode?: unknown } } | null)
    ?.settings;
  const mode = settings?.employee_mode;
  return mode === 'locked_design' || mode === 'fields_only' ? mode : 'free';
}
