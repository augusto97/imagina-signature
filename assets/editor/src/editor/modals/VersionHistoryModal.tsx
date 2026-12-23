import type { FC } from 'react';
import { Modal } from '@/components/shared/Modal';
import { SignaturePreview } from '@/components/shared/SignaturePreview';
import { apiCall, getConfig } from '@/bridge/apiClient';
import { persistence } from '@/services/persistence';
import { useEditorStore } from '@/stores/editorStore';
import { useSchemaStore } from '@/stores/schemaStore';
import { useToastStore } from '@/stores/toastStore';
import { __ } from '@/i18n/helpers';
import { VersionHistory, type VersionContent, type VersionItem } from '@shared/VersionHistory';

/** Earlier versions of the signature being edited: look at them and bring one back. */
export const VersionHistoryModal: FC = () => {
  const open = useEditorStore((s) => s.modal === 'history');
  const closeModal = useEditorStore((s) => s.closeModal);
  const current = useSchemaStore((s) => s.schema);
  const showToast = useToastStore((s) => s.show);

  if (!open) return null;

  const path = `/signatures/${persistence.currentId()}/revisions`;

  const restore = async (id: number): Promise<string | null> => {
    const problem = await persistence.restoreVersion(id);
    if (problem === null) {
      closeModal();
      showToast(
        __('Version restored. The one you had before is in the version history.'),
        'success',
      );
    }
    return problem;
  };

  return (
    <Modal open title={__('Version history')} onClose={closeModal} width={920}>
      <VersionHistory
        current={current}
        locale={getConfig().locale}
        loadList={() => apiCall<VersionItem[]>(path)}
        loadVersion={(id) => apiCall<VersionContent>(`${path}/${id}`)}
        restore={restore}
        renderPreview={(content) => (
          <SignaturePreview
            content={content}
            title={__('Preview of the selected version')}
            maxHeight={420}
          />
        )}
      />
    </Modal>
  );
};
