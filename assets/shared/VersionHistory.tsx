import { useEffect, useRef, useState, type FC, type ReactNode } from 'react';
import { History, Loader2, RotateCcw } from 'lucide-react';
import { __ } from '@shared/i18n';
import { absoluteTime, relativeTime } from '@shared/relativeTime';

/** One stored version, as the `…/revisions` endpoints list them (newest first). */
export interface VersionItem {
  id: number;
  /** Who replaced this version — or, when `unsaved`, whose work it is. */
  author: { id: number; name: string; is_you: boolean } | null;
  name: string;
  revision: number;
  /** Changes that were set aside instead of being saved. */
  unsaved: boolean;
  /** UTC, `Y-m-d H:i:s`. */
  created_at: string;
}

export interface VersionContent {
  json_content: unknown;
  /** The company controls the design: only the user's own details and texts come back. */
  partial?: boolean;
}

interface VersionHistoryProps {
  /** What is stored now, for the first entry of the list. */
  current: unknown;
  locale?: string;
  loadList: () => Promise<VersionItem[]>;
  loadVersion: (id: number) => Promise<VersionContent>;
  /** Restores a version; resolves to null when done, or to what went wrong. */
  restore: (id: number) => Promise<string | null>;
  renderPreview: (content: unknown) => ReactNode;
}

const CURRENT = 0;

const message = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

/** Second line of an entry: what happened to that version. */
function describe(item: VersionItem): string {
  const { author } = item;
  if (item.unsaved) {
    if (author?.is_you) return __('Your unsaved changes');
    return author ? __('Unsaved changes by %s', author.name) : __('Unsaved changes');
  }
  if (author?.is_you) return __('Before your changes');
  return author ? __('Before changes by %s', author.name) : __('An earlier version');
}

/**
 * Body of the "Version history" dialog of signatures (editor) and
 * templates (admin app): earlier versions on the left, a live preview of
 * the selected one and "Restore this version" on the right.
 */
export const VersionHistory: FC<VersionHistoryProps> = ({
  current,
  locale,
  loadList,
  loadVersion,
  restore,
  renderPreview,
}) => {
  const [items, setItems] = useState<VersionItem[] | null>(null);
  const [selected, setSelected] = useState(CURRENT);
  const [contents, setContents] = useState<Record<number, VersionContent>>({});
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [restoring, setRestoring] = useState(false);

  const loaders = useRef({ loadList, loadVersion });
  loaders.current = { loadList, loadVersion };

  useEffect(() => {
    let stale = false;
    setError(null);
    loaders.current
      .loadList()
      .then((list) => {
        if (!stale) setItems(Array.isArray(list) ? list : []);
      })
      .catch((e) => {
        if (!stale) setError(message(e));
      });
    return () => {
      stale = true;
    };
  }, [attempt]);

  const missing = selected !== CURRENT && contents[selected] === undefined;
  useEffect(() => {
    if (!missing) return;
    let stale = false;
    setError(null);
    loaders.current
      .loadVersion(selected)
      .then((content) => {
        if (!stale) setContents((known) => ({ ...known, [selected]: content }));
      })
      .catch((e) => {
        if (!stale) setError(message(e));
      });
    return () => {
      stale = true;
    };
  }, [selected, missing, attempt]);

  const onRestore = async (): Promise<void> => {
    setRestoring(true);
    setError(null);
    const problem = await restore(selected);
    setRestoring(false);
    setError(problem);
  };

  const version = contents[selected];
  const content = selected === CURRENT ? current : version?.json_content;

  return (
    <div className="flex min-h-[320px] flex-col gap-4 md:h-[60vh] md:flex-row">
      <fieldset className="flex shrink-0 flex-col gap-1 overflow-y-auto md:w-60 md:pr-1">
        <legend className="sr-only">{__('Versions')}</legend>
        <Entry
          title={__('Current version')}
          detail={__('What is saved now')}
          checked={selected === CURRENT}
          onSelect={() => setSelected(CURRENT)}
          autoFocus
        />
        {items?.map((item) => (
          <Entry
            key={item.id}
            title={relativeTime(item.created_at, locale)}
            detail={describe(item)}
            hint={absoluteTime(item.created_at, locale)}
            checked={selected === item.id}
            onSelect={() => setSelected(item.id)}
          />
        ))}
        {items === null && !error && <Loading label={__('Loading versions…')} />}
        {items?.length === 0 && (
          <p className="flex items-start gap-2 px-2 py-3 text-[12px] text-[var(--text-secondary)]">
            <History size={14} className="mt-0.5 shrink-0" aria-hidden />
            {__('No earlier versions yet. Every time the design changes, the previous one is kept here.')}
          </p>
        )}
      </fieldset>

      <section
        aria-label={__('Preview of the selected version')}
        aria-live="polite"
        className="flex min-w-0 flex-1 flex-col gap-3"
      >
        <div className="flex min-h-[200px] flex-1 items-center justify-center overflow-hidden rounded-md border border-[var(--border-default)] bg-white p-2">
          {content === undefined
            ? !error && <Loading label={__('Loading this version…')} />
            : renderPreview(content)}
        </div>

        {error && (
          <p role="alert" className="flex flex-wrap items-center gap-2 text-[12px] text-[var(--danger)]">
            <span>{error}</span>
            {(items === null || missing) && (
              <button
                type="button"
                className="font-medium underline"
                onClick={() => setAttempt((n) => n + 1)}
              >
                {__('Try again')}
              </button>
            )}
          </p>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="min-w-0 flex-1 text-[12px] text-[var(--text-secondary)]">
            {selected === CURRENT
              ? __('Pick a version to see it here.')
              : version?.partial
                ? __('Your company manages the design, so only your details and texts are restored.')
                : __('The current version stays in this list, so you can always come back to it.')}
          </p>
          <button
            type="button"
            disabled={selected === CURRENT || missing || restoring}
            onClick={() => void onRestore()}
            className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md bg-[var(--accent)] px-3 text-[12.5px] font-medium text-white transition-colors hover:bg-[var(--accent-hover)] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {restoring ? <Loader2 size={14} className="animate-spin" /> : <RotateCcw size={14} />}
            {restoring ? __('Restoring…') : __('Restore this version')}
          </button>
        </div>
      </section>
    </div>
  );
};

interface EntryProps {
  title: string;
  detail: string;
  /** Exact date, on hover. */
  hint?: string;
  checked: boolean;
  onSelect: () => void;
  autoFocus?: boolean;
}

/** A radio button that looks like a list row: one Tab stop, arrows move between versions. */
const Entry: FC<EntryProps> = ({ title, detail, hint, checked, onSelect, autoFocus }) => (
  <label
    title={hint}
    className={`relative block cursor-pointer rounded-md border px-3 py-2 transition-colors focus-within:ring-2 focus-within:ring-[var(--accent)] focus-within:ring-offset-1 ${
      checked
        ? 'border-[var(--border-selected)] bg-[var(--bg-selected)]'
        : 'border-transparent hover:bg-[var(--bg-hover)]'
    }`}
  >
    <input
      type="radio"
      name="imgsig-version"
      className="sr-only"
      checked={checked}
      onChange={onSelect}
      data-autofocus={autoFocus ? '' : undefined}
    />
    <span className="block text-[12.5px] font-medium text-[var(--text-primary)] first-letter:uppercase">
      {title}
    </span>
    <span className="block text-[11.5px] text-[var(--text-secondary)]">{detail}</span>
  </label>
);

const Loading: FC<{ label: string }> = ({ label }) => (
  <p className="flex items-center gap-2 px-2 py-3 text-[12px] text-[var(--text-secondary)]">
    <Loader2 size={14} className="animate-spin" aria-hidden />
    {label}
  </p>
);
