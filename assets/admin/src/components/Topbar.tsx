import type { FC, ReactNode } from 'react';

interface Props {
  title: string;
  description?: string;
  actions?: ReactNode;
}

/**
 * Page-level header — title + optional description + actions slot.
 *
 * Sized to mirror the Imagina Proposals reference: 19px semibold
 * title, generous vertical padding, actions group at the end.
 */
export const Topbar: FC<Props> = ({ title, description, actions }) => (
  <header className="flex shrink-0 flex-wrap items-end justify-between gap-x-4 gap-y-3 border-b border-[var(--border-default)] bg-[var(--bg-panel)] px-4 py-4 min-[900px]:px-7 min-[900px]:py-6">
    <div className="min-w-0">
      <h1 className="text-[19px] font-semibold leading-snug tracking-tight text-[var(--text-primary)]">
        {title}
      </h1>
      {description && (
        <p className="mt-1 max-w-xl text-[13px] text-[var(--text-secondary)]">{description}</p>
      )}
    </div>
    {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
  </header>
);
