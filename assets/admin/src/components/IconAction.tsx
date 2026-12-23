import type { FC, ReactNode } from 'react';
import { cn } from '@admin/utils/cn';

interface Props {
  icon: ReactNode;
  /** Accessible name, with the row it acts on: "Edit Welcome message". */
  label: string;
  /** Short text on hover: "Edit". */
  tooltip: string;
  destructive?: boolean;
  disabled?: boolean;
  onClick: () => void;
}

/** Square icon-only button for the actions of a row or card. */
export const IconAction: FC<Props> = ({ icon, label, tooltip, destructive, disabled, onClick }) => (
  <button
    type="button"
    onClick={onClick}
    disabled={disabled}
    title={tooltip}
    aria-label={label}
    className={cn(
      'inline-flex h-8 w-8 items-center justify-center rounded-md transition-colors focus-visible:ring-2 focus-visible:ring-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-50',
      destructive
        ? 'text-[var(--text-muted)] hover:bg-[color-mix(in_srgb,var(--danger)_12%,transparent)] hover:text-[var(--danger)]'
        : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]',
    )}
  >
    {icon}
  </button>
);
