import { lazyDialog } from '@/components/shared/lazyDialog';
import type { AssetLibraryModalProps } from './AssetLibraryModal';
import type { ImageCropperModalProps } from './ImageCropperModal';

/** Image dialogs opened from a block's panel, downloaded when first opened. */

export const AssetLibraryDialog = lazyDialog<AssetLibraryModalProps>(
  () => import('./AssetLibraryModal').then((m) => m.AssetLibraryModal),
  (props) => props.onClose,
);

export const ImageCropperDialog = lazyDialog<ImageCropperModalProps>(
  () => import('./ImageCropperModal').then((m) => m.ImageCropperModal),
  (props) => props.onCancel,
);
