import type { ComponentProps, FC } from 'react';
import { lazyPart } from '@/components/shared/lazyPart';
import { ReloadNotice } from '@/components/shared/ReloadNotice';
import { __ } from '@/i18n/helpers';
import type { TiptapEditor } from './TiptapEditor';

export type RichTextEditorProps = ComponentProps<typeof TiptapEditor>;

/** Same frame as the editor, so nothing moves when it arrives. */
const Loading: FC<RichTextEditorProps> = ({ minHeight = 80 }) => (
  <div
    role="status"
    className="rounded border border-[var(--border-default)] bg-[var(--bg-panel)]"
  >
    <div className="is-rich-toolbar h-[31px] border-b border-[var(--border-default)] bg-[var(--bg-hover)]" />
    <div className="p-2" style={{ minHeight }}>
      <span className="sr-only">{__('Loading…')}</span>
      <span aria-hidden="true" className="is-skeleton block h-3.5 w-2/3 rounded" />
    </div>
  </div>
);

/**
 * The rich text editor (Tiptap), a third of the app's weight: downloaded
 * right after the page is ready (see `usePreloadParts`) or when the
 * first text is selected, whichever comes first.
 */
export const RichTextEditor = lazyPart<RichTextEditorProps>(
  () => import('./TiptapEditor').then((m) => m.TiptapEditor),
  { loading: Loading, failed: ReloadNotice },
);
