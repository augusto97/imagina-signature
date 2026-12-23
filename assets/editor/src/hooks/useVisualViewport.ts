import { useEffect } from 'react';

/**
 * Keeps the app inside the part of the screen the on-screen keyboard
 * leaves free. Phones don't resize a `position: fixed` page when the
 * keyboard opens: the field being edited would end up behind it.
 *
 * Publishes `--vv-top` / `--vv-height` for `#imagina-editor-root` and the
 * dialogs, only while they differ from the window (a zoomed-in page is
 * left alone).
 */
export function useVisualViewport(): void {
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return undefined;
    const { style, dataset } = document.documentElement;

    const clear = (): void => {
      style.removeProperty('--vv-top');
      style.removeProperty('--vv-height');
      delete dataset.imgsigKeyboard;
    };
    const update = (): void => {
      const covered = window.innerHeight - viewport.height;
      if (Math.abs(viewport.scale - 1) > 0.01 || covered < 2) {
        clear();
        return;
      }
      style.setProperty('--vv-top', `${Math.round(viewport.offsetTop)}px`);
      style.setProperty('--vv-height', `${Math.round(viewport.height)}px`);
      if (covered > 120) dataset.imgsigKeyboard = '';
      else delete dataset.imgsigKeyboard;
    };

    update();
    viewport.addEventListener('resize', update);
    viewport.addEventListener('scroll', update);
    return () => {
      viewport.removeEventListener('resize', update);
      viewport.removeEventListener('scroll', update);
      clear();
    };
  }, []);
}
