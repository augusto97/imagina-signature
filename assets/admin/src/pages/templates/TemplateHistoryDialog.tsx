import { lazy, Suspense, type FC } from 'react';
import { Modal } from '@admin/components/Modal';
import { Spinner } from '@admin/components/Spinner';
import { apiCall, getConfig } from '@admin/api';
import { __ } from '@admin/i18n';
import type { PropagationProgress, TemplateRow } from '@admin/types';
import { VersionHistory, type VersionContent, type VersionItem } from '@shared/VersionHistory';

const Preview = lazy(() =>
  import('./TemplateVersionPreview').then((m) => ({ default: m.TemplateVersionPreview })),
);

export type SavedTemplate = TemplateRow & { propagation?: PropagationProgress };

interface Props {
  template: TemplateRow | null;
  onClose: () => void;
  onRestored: (row: SavedTemplate) => void;
}

/** Earlier designs of a template: look at them and bring one back. */
export const TemplateHistoryDialog: FC<Props> = ({ template, onClose, onRestored }) => {
  const path = `/templates/${template?.id ?? 0}/revisions`;

  const restore = async (id: number): Promise<string | null> => {
    try {
      onRestored(await apiCall<SavedTemplate>(`${path}/${id}/restore`, { method: 'POST' }));
      return null;
    } catch (e) {
      return (e as Error).message;
    }
  };

  return (
    <Modal
      open={template !== null}
      title={__('Version history of “%s”', template?.name ?? '')}
      onClose={onClose}
      width={920}
    >
      {template && (
        <VersionHistory
          current={template.json_content}
          locale={getConfig().locale}
          loadList={() => apiCall<VersionItem[]>(path)}
          loadVersion={(id) => apiCall<VersionContent>(`${path}/${id}`)}
          restore={restore}
          renderPreview={(content) => (
            <Suspense fallback={<Spinner size={20} />}>
              <Preview content={content} pluginUrl={getConfig().pluginUrl ?? ''} />
            </Suspense>
          )}
        />
      )}
    </Modal>
  );
};
