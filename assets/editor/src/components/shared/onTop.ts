import type { ReactNode, ReactPortal } from 'react';
import { createPortal } from 'react-dom';

/**
 * Draws a dialog over the whole app. Many are opened from inside a panel
 * — the image library, the cropper — which would otherwise keep them
 * under whatever covers that panel.
 */
export function onTop(dialog: ReactNode): ReactPortal {
  return createPortal(dialog, document.getElementById('imagina-editor-root') ?? document.body);
}
