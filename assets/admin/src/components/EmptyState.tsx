import type { FC, ReactNode } from 'react';

interface Props {
  icon?: ReactNode;
  title: string;
  description?: string;
  action?: ReactNode;
  /** Level of the title: 2 right under the page title, 3 inside a section. */
  level?: 2 | 3;
}

export const EmptyState: FC<Props> = ({ icon, title, description, action, level = 2 }) => {
  const Title = level === 2 ? 'h2' : 'h3';
  return (
    <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-[var(--border-default)] bg-[var(--bg-panel-soft)] px-5 py-12 sm:py-16 text-center">
      {icon && (
        <div aria-hidden className="mb-4 text-[var(--text-muted)]">
          {icon}
        </div>
      )}
      <Title className="mb-1 text-[15px] font-semibold text-[var(--text-primary)]">{title}</Title>
      {description && (
        <p className="mb-4 max-w-sm text-[13px] text-[var(--text-secondary)]">{description}</p>
      )}
      {action}
    </div>
  );
};
