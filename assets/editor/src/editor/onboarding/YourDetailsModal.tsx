import { useCallback, useMemo, useState, type FC } from 'react';
import { systemVariables } from '@/core/compiler/variables';
import type { SignatureSchema } from '@/core/schema/signature';
import { useEditorStore } from '@/stores/editorStore';
import { useSchemaStore } from '@/stores/schemaStore';
import { useToastStore } from '@/stores/toastStore';
import { __ } from '@/i18n/helpers';
import { Modal } from '@/components/shared/Modal';
import { isCompactNow } from '@/hooks/useMediaQuery';
import { detailFields, photoAvatar, variablesFromForm } from '@/editor/templates/templateDetails';
import { DetailsForm, DetailsPreview } from './DetailsForm';

/**
 * Topbar "Your details": the onboarding's second step for the signature
 * being edited — every variable its blocks use, profile / brand-kit
 * values read-only, the rest editable, with a live preview. Saving
 * writes the variables in ONE undoable step.
 */
export const YourDetailsModal: FC = () => {
  const open = useEditorStore((s) => s.modal === 'your-details');
  const closeModal = useEditorStore((s) => s.closeModal);
  return (
    <Modal open={open} title={__('Your details')} onClose={closeModal} width={1000}>
      {open && <YourDetailsBody onClose={closeModal} />}
    </Modal>
  );
};

const YourDetailsBody: FC<{ onClose: () => void }> = ({ onClose }) => {
  // A snapshot: the form edits a copy and saves on demand.
  const [schema] = useState<SignatureSchema>(() => useSchemaStore.getState().schema);
  const setVariables = useSchemaStore((s) => s.setVariables);
  const showToast = useToastStore((s) => s.show);

  const base = useMemo(() => ({ ...(schema.variables ?? {}) }), [schema]);
  const fields = useMemo(() => detailFields(schema, systemVariables()), [schema]);
  const avatar = useMemo(() => photoAvatar(schema.blocks), [schema]);
  const [values, setValues] = useState<Record<string, string>>(base);

  const onChange = useCallback((key: string, value: string) => {
    setValues((prev) => ({ ...prev, [key]: value }));
  }, []);

  const variables = useMemo(() => variablesFromForm(fields, values, base), [fields, values, base]);

  const save = (): void => {
    if (JSON.stringify(variables) !== JSON.stringify(base)) {
      // Not `replaceSchema`: that one is refused when the signature
      // follows a company template, and these are the employee's own data.
      setVariables(variables);
      showToast(
        isCompactNow() ? __('Details updated.') : __('Details updated. Press Ctrl+Z to undo.'),
        'success',
      );
    }
    onClose();
  };

  if (fields.length === 0) {
    return (
      <div className="flex flex-col gap-4">
        <p className="text-[12.5px] text-[var(--text-secondary)]">
          {__(
            'This signature has no fields yet. Pick a template, or insert fields such as {{job_title}} into a text block.',
          )}
        </p>
        <div className="flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="is-btn"
          >
            {__('Close')}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-1 gap-6 md:grid-cols-[minmax(0,1fr)_auto]">
        <div className="md:max-h-[62vh] md:overflow-y-auto md:pr-1">
          <DetailsForm
            fields={fields}
            values={values}
            onChange={onChange}
            photoAvatar={avatar}
            ownHint={__('Used wherever this signature shows them.')}
          />
        </div>
        <div className="is-live-preview">
          <DetailsPreview schema={schema} values={variables} width={520} height={360} />
        </div>
      </div>
      <div className="is-modal-actions">
        <button
          type="button"
          onClick={onClose}
          className="is-btn"
        >
          {__('Cancel')}
        </button>
        <button
          type="button"
          onClick={save}
          className="is-btn is-btn-primary"
        >
          {__('Save details')}
        </button>
      </div>
    </div>
  );
};
