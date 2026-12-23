import { useEffect } from 'react';
import { useEditorStore } from '@/stores/editorStore';
import { usePersistenceStore } from '@/stores/persistenceStore';
import { RichTextEditor } from '@/tiptap/RichTextEditor';

/**
 * Downloads, once the signature is on screen and the browser has nothing
 * better to do, what the user needs next: the text editor. It waits while
 * a dialog is open (the welcome guide has its own forms), and everything
 * else waits until it is asked for. Skipped on a metered connection.
 */
export function usePreloadParts(): void {
  const isLoaded = usePersistenceStore((s) => s.isLoaded);
  const inDialog = useEditorStore((s) => s.modal !== null);

  useEffect(() => {
    if (!isLoaded || inDialog || savesData()) return undefined;
    const run = (): void => void RichTextEditor.preload();
    if (typeof window.requestIdleCallback === 'function') {
      const id = window.requestIdleCallback(run, { timeout: 4000 });
      return () => window.cancelIdleCallback(id);
    }
    const id = window.setTimeout(run, 1500);
    return () => window.clearTimeout(id);
  }, [isLoaded, inDialog]);
}

function savesData(): boolean {
  const { connection } = navigator as Navigator & { connection?: { saveData?: boolean } };
  return connection?.saveData === true;
}
