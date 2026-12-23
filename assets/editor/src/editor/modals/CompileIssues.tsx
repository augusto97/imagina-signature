import type { FC, ReactNode } from 'react';
import { AlertOctagon, AlertTriangle } from 'lucide-react';
import type { CompileIssue } from '@/core/compiler/issues';
import { __, _n } from '@/i18n/helpers';

/**
 * Leveled compile diagnostics: errors (the export is broken for
 * recipients) are always expanded in red; warnings sit in an amber list
 * (collapsed unless `expanded`). Shared by the Export and Preview modals.
 *
 * With `onSelect`, every issue that belongs to a block becomes a button
 * that selects that block in the editor.
 */
export const CompileIssues: FC<{
  issues: CompileIssue[];
  onSelect?: (blockId: string) => void;
  expanded?: boolean;
}> = ({ issues, onSelect, expanded = false }) => {
  const errors = issues.filter((i) => i.level === 'error');
  const warnings = issues.filter((i) => i.level === 'warning');
  if (errors.length === 0 && warnings.length === 0) return null;

  const item = (issue: CompileIssue, i: number): ReactNode => (
    <li key={`${issue.blockId ?? 'doc'}-${i}`}>
      {onSelect && issue.blockId ? (
        <button
          type="button"
          onClick={() => onSelect(issue.blockId!)}
          className="is-tap-row min-h-6 rounded text-left align-top underline decoration-dotted underline-offset-2 hover:decoration-solid"
          title={__('Select this block in the editor')}
        >
          {issue.message}
        </button>
      ) : (
        issue.message
      )}
    </li>
  );

  return (
    <div className="flex flex-col gap-2">
      {errors.length > 0 && (
        <div
          role="alert"
          className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-[11.5px] text-red-800"
        >
          <div className="flex items-center gap-1.5 font-semibold">
            <AlertOctagon size={13} />
            {_n(
              '%s problem will break this signature for recipients',
              '%s problems will break this signature for recipients',
              errors.length,
              String(errors.length),
            )}
          </div>
          <ul className="mt-1.5 flex list-disc flex-col gap-1 pl-4">{errors.map(item)}</ul>
        </div>
      )}
      {warnings.length > 0 && (
        <details
          open={expanded || undefined}
          className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-[11.5px] text-amber-900"
        >
          <summary className="is-tap-row flex min-h-6 cursor-pointer items-center gap-1.5 rounded font-medium">
            <AlertTriangle size={12} />
            {_n(
              '%s compile warning',
              '%s compile warnings',
              warnings.length,
              String(warnings.length),
            )}
          </summary>
          <ul className="mt-2 flex list-disc flex-col gap-1 pl-4">{warnings.map(item)}</ul>
        </details>
      )}
    </div>
  );
};
