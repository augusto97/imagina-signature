import type { FC } from 'react';
import { lazyDialog } from '@/components/shared/lazyDialog';
import { useEditorStore, type EditorModal } from '@/stores/editorStore';

/**
 * The editor's dialogs, each downloaded the first time it opens. (The
 * conflict and load-error dialogs are part of the page: they are what
 * the user needs when the connection is failing.)
 */

interface DialogProps {
  open: boolean;
  onClose: () => void;
}

/** A dialog opened through the editor store (`openModal(name)`). */
function storeDialog(
  name: NonNullable<EditorModal>,
  load: () => Promise<FC<DialogProps>>,
): FC & { preload: () => Promise<void> } {
  const Part = lazyDialog(load, (props) => props.onClose);
  const Host: FC = () => {
    const open = useEditorStore((s) => s.modal === name);
    const closeModal = useEditorStore((s) => s.closeModal);
    return <Part open={open} onClose={closeModal} />;
  };
  return Object.assign(Host, { preload: Part.preload });
}

export const ExportDialog = storeDialog('export', () =>
  import('./ExportModal').then((m) => m.ExportModal),
);
export const PreviewDialog = storeDialog('preview', () =>
  import('./PreviewModal').then((m) => m.PreviewModal),
);
export const TemplatePickerDialog = storeDialog('template-picker', () =>
  import('./TemplatePicker').then((m) => m.TemplatePicker),
);
export const SaveAsTemplateDialog = storeDialog('save-as-template', () =>
  import('./SaveAsTemplateModal').then((m) => m.SaveAsTemplateModal),
);
export const VersionHistoryDialog = storeDialog('history', () =>
  import('./VersionHistoryModal').then((m) => m.VersionHistoryModal),
);
export const OnboardingDialog = storeDialog('onboarding', () =>
  import('../onboarding/OnboardingModal').then((m) => m.OnboardingModal),
);
export const YourDetailsDialog = storeDialog('your-details', () =>
  import('../onboarding/YourDetailsModal').then((m) => m.YourDetailsModal),
);
