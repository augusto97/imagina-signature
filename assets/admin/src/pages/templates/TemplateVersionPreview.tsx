import { useMemo, type FC } from 'react';
import '@/core/blocks';
import { SignaturePreview } from '@/components/shared/SignaturePreview';
import { setAssetsBaseUrl } from '@/core/compiler/assets';
import { __ } from '@shared/i18n';

interface Props {
  content: unknown;
  /** Base URL of the plugin (icons and example images). */
  pluginUrl: string;
  title?: string;
  maxHeight?: number;
}

/**
 * A template design drawn by the editor's compiler, with example data
 * where it shows the employee's or the company's. Loaded on demand (its
 * own chunk).
 */
export const TemplateVersionPreview: FC<Props> = ({
  content,
  pluginUrl,
  title,
  maxHeight = 420,
}) => {
  const options = useMemo(() => {
    const base = pluginUrl.replace(/\/+$/, '');
    setAssetsBaseUrl(base);
    return { system: { imgsig_assets_url: base === '' ? '' : `${base}/assets` } };
  }, [pluginUrl]);
  return (
    <SignaturePreview
      content={content}
      title={title ?? __('Preview of the selected version')}
      maxHeight={maxHeight}
      options={options}
    />
  );
};
