import { useCallback, useEffect, useMemo, useRef, useState, type FC } from 'react';
import { ArrowLeft, Plus, Sparkles } from 'lucide-react';
import { systemVariables } from '@/core/compiler/variables';
import { useEditorStore } from '@/stores/editorStore';
import { usePersistenceStore } from '@/stores/persistenceStore';
import { useSchemaStore } from '@/stores/schemaStore';
import { useSelectionStore } from '@/stores/selectionStore';
import { useToastStore } from '@/stores/toastStore';
import {
  useTemplateLibraryStore,
  useTemplates,
  type TemplateRow,
} from '@/stores/templateLibraryStore';
import {
  exampleValues,
  isExampleValue,
  mergeTemplateIntoSchema,
  templateDefaults,
} from '@/stores/schemaUtils';
import { __ } from '@/i18n/helpers';
import { cn } from '@/utils/cn';
import { Modal } from '@/components/shared/Modal';
import { focusCanvas } from '@/editor/blockActions';
import { TemplateBrowser } from '@/editor/templates/TemplateGallery';
import { isUsableTemplate } from '@/editor/templates/templateLibrary';
import { detailFields, photoAvatar, variablesFromForm } from '@/editor/templates/templateDetails';
import { DetailsForm, DetailsPreview } from './DetailsForm';

type Step = 'pick' | 'details';

/** Width of the live preview box, in CSS px. */
const PREVIEW_WIDTH = 520;
const PREVIEW_HEIGHT = 360;

/**
 * "Create your signature" — the guided first run, opened when the
 * editor starts a NEW signature on an empty canvas (see
 * {@link OnboardingHost}) or from the empty canvas' "Browse templates".
 *
 *  1. Choose a template (the library's cards, category chips, search)
 *     or start blank.
 *  2. Your details: a form generated from the template's variables —
 *     profile / brand-kit fields read-only, the template's examples as
 *     placeholders of the rest — next to a live preview (which does show
 *     the examples). "Create signature" applies the template with what
 *     was typed, blank fields staying blank, through the same undoable
 *     `replaceSchema` path as the template picker.
 */
export const OnboardingModal: FC = () => {
  const modal = useEditorStore((s) => s.modal);
  const closeModal = useEditorStore((s) => s.closeModal);
  const open = modal === 'onboarding';
  const { templates, error } = useTemplates(open);
  const retry = useTemplateLibraryStore((s) => s.invalidate);

  const [step, setStep] = useState<Step>('pick');
  const [template, setTemplate] = useState<TemplateRow | null>(null);

  const wasOpen = useRef(false);
  useEffect(() => {
    if (!open) {
      setStep('pick');
      setTemplate(null);
      if (wasOpen.current) focusCanvas();
    }
    wasOpen.current = open;
  }, [open]);

  // Each step starts at its top, with the focus of the button that is gone.
  const top = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const body = top.current?.closest('.is-modal-body');
    if (body) body.scrollTop = 0;
    if (document.activeElement === document.body) {
      top.current?.closest<HTMLElement>('[role="dialog"]')?.focus({ preventScroll: true });
    }
  }, [step]);

  const pick = useCallback((row: TemplateRow) => {
    setTemplate(row);
    setStep('details');
  }, []);

  return (
    <Modal
      open={open}
      title={__('Create your signature')}
      onClose={closeModal}
      width={step === 'pick' ? 960 : 1000}
    >
      <div ref={top}>
        <Steps step={step} />
      </div>
      {step === 'pick' && (
        <div className="mt-4">
          <p className="mb-3 text-[12.5px] text-[var(--text-secondary)]">
            {__('Pick a starting point. You can change every block, colour and field later.')}
          </p>
          {error && (
            <div
              role="alert"
              className="mb-3 flex items-center justify-between gap-3 rounded-md bg-red-50 p-3 text-sm text-red-700"
            >
              <span>{__('Failed to load templates: %s', error)}</span>
              <button type="button" className="font-semibold underline" onClick={retry}>
                {__('Retry')}
              </button>
            </div>
          )}
          {!error && templates === null && (
            <p className="text-sm text-[var(--text-muted)]">{__('Loading…')}</p>
          )}
          {(templates !== null || error) && (
            <TemplateBrowser
              templates={templates ?? []}
              onPick={pick}
              columns={3}
              leading={<StartBlankCard onClick={closeModal} />}
            />
          )}
        </div>
      )}
      {step === 'details' && template && isUsableTemplate(template.json_content) && (
        <DetailsStep template={template} onBack={() => setStep('pick')} onDone={closeModal} />
      )}
    </Modal>
  );
};

const Steps: FC<{ step: Step }> = ({ step }) => (
  <ol className="flex items-center gap-2 text-[11.5px]">
    {(
      [
        ['pick', __('Choose a template')],
        ['details', __('Your details')],
      ] as const
    ).map(([key, label], i) => {
      const active = step === key;
      const done = step === 'details' && key === 'pick';
      return (
        <li key={key} className="flex items-center gap-2">
          {i > 0 && <span aria-hidden className="h-px w-6 bg-[var(--border-strong)]" />}
          <span
            aria-current={active ? 'step' : undefined}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-medium',
              active
                ? 'bg-[var(--accent)] text-white'
                : done
                  ? 'bg-[var(--bg-selected)] text-[var(--accent-hover)]'
                  : 'bg-[var(--bg-hover)] text-[var(--text-secondary)]',
            )}
          >
            <span className="tabular-nums">{i + 1}</span>
            {label}
          </span>
        </li>
      );
    })}
  </ol>
);

const StartBlankCard: FC<{ onClick: () => void }> = ({ onClick }) => (
  <button
    type="button"
    onClick={onClick}
    className="flex items-center gap-x-3 gap-y-2 rounded-lg border border-dashed border-[var(--border-strong)] p-4 text-left sm:min-h-[200px] sm:flex-col sm:justify-center sm:text-center transition-colors hover:border-[var(--accent)] hover:bg-[var(--bg-hover)]"
  >
    <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--bg-hover)] text-[var(--text-secondary)]">
      <Plus size={16} aria-hidden="true" />
    </span>
    <span className="flex flex-col gap-1 sm:max-w-[200px]">
      <span className="text-[13px] font-semibold text-[var(--text-primary)]">
        {__('Start blank')}
      </span>
      <span className="text-[11.5px] text-[var(--text-muted)]">
        {__('An empty signature to build block by block.')}
      </span>
    </span>
  </button>
);

interface DetailsStepProps {
  template: TemplateRow;
  onBack: () => void;
  onDone: () => void;
}

const DetailsStep: FC<DetailsStepProps> = ({ template, onBack, onDone }) => {
  const replaceSchema = useSchemaStore((s) => s.replaceSchema);
  const clearSelection = useSelectionStore((s) => s.clearSelection);
  const showToast = useToastStore((s) => s.show);

  const schema = template.json_content;
  const examples = useMemo(() => exampleValues(schema.variables), [schema]);
  const defaults = useMemo(() => templateDefaults(schema.variables), [schema]);
  const fields = useMemo(() => detailFields(schema, systemVariables()), [schema]);
  const avatar = useMemo(() => photoAvatar(schema.blocks), [schema]);
  // Blank, except where the signature already has a value of its own
  // (onboarding reopened on an existing signature).
  const [values, setValues] = useState<Record<string, string>>(() => {
    const own = useSchemaStore.getState().schema.variables ?? {};
    const initial = { ...defaults };
    for (const { key, readOnly } of fields) {
      const value = own[key];
      if (!readOnly && typeof value === 'string' && !isExampleValue(key, value, examples)) {
        initial[key] = value;
      }
    }
    return initial;
  });

  const onChange = useCallback((key: string, value: string) => {
    setValues((prev) => ({ ...prev, [key]: value }));
  }, []);

  const variables = useMemo(
    () => variablesFromForm(fields, values, defaults),
    [fields, values, defaults],
  );

  const create = (): void => {
    const current = useSchemaStore.getState().schema;
    const next = mergeTemplateIntoSchema(current, schema);
    // What the user just confirmed in the form wins over older values,
    // a field they cleared included.
    for (const { key, readOnly } of fields) if (!readOnly) delete next.variables[key];
    next.variables = { ...next.variables, ...variables };
    replaceSchema(next, { undoable: true });
    usePersistenceStore.getState().markNewSignatureReady();
    clearSelection();
    onDone();
    showToast(__('Your signature is ready. Select any block to fine-tune it.'), 'success');
  };

  return (
    <div className="mt-4 flex flex-col gap-4">
      <div className="grid grid-cols-1 gap-6 md:grid-cols-[minmax(0,1fr)_auto]">
        <div className="md:max-h-[58vh] md:overflow-y-auto md:pr-1">
          <p className="mb-3 text-[12.5px] text-[var(--text-secondary)]">
            {__(
              'Check the details for "%s". Everything can be changed later from the canvas.',
              template.name,
            )}
          </p>
          <DetailsForm
            fields={fields}
            values={values}
            examples={examples}
            onChange={onChange}
            photoAvatar={avatar}
          />
        </div>
        <div className="is-live-preview">
          <DetailsPreview
            schema={schema}
            values={variables}
            examples
            width={PREVIEW_WIDTH}
            height={PREVIEW_HEIGHT}
          />
        </div>
      </div>
      <div className="is-modal-actions">
        <button
          type="button"
          onClick={onBack}
          className="is-btn is-btn-quiet mr-auto"
        >
          <ArrowLeft size={14} className="rtl:-scale-x-100" aria-hidden="true" />
          <span className="max-sm:hidden">{__('Back to templates')}</span>
          <span className="sm:hidden">{__('Back')}</span>
        </button>
        <button
          type="button"
          onClick={create}
          className="is-btn is-btn-primary"
        >
          <Sparkles size={14} aria-hidden="true" />
          {__('Create signature')}
        </button>
      </div>
    </div>
  );
};
