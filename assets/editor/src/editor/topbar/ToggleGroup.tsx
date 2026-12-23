import type { FC } from 'react';
import type { LucideIcon } from 'lucide-react';
import { cn } from '@/utils/cn';

export interface ToggleOption {
  id: string;
  label: string;
  /** Text next to the icon, on screens with room for it; without it the icon stands alone. */
  short?: string;
  icon: LucideIcon;
  active: boolean;
  onPick: () => void;
}

/** View switches: icons in the top bar, icon + text over the full width in the "More" sheet. */
export const ToggleGroup: FC<{ label: string; options: ToggleOption[]; wide?: boolean }> = ({
  label,
  options,
  wide,
}) => (
  <div
    role="group"
    aria-label={label}
    className={cn(
      'items-center gap-0.5 rounded-md border border-[var(--border-default)] bg-[var(--bg-panel)] p-0.5',
      wide ? 'flex' : 'inline-flex',
    )}
  >
    {options.map(({ id, label: name, short, icon: Icon, active, onPick }) => (
      <button
        key={id}
        type="button"
        title={name}
        aria-label={wide || short ? undefined : name}
        aria-pressed={active}
        onClick={onPick}
        className={cn(
          'inline-flex items-center justify-center gap-1 whitespace-nowrap rounded font-medium transition-colors',
          wide
            ? 'h-10 flex-1 gap-2 text-[13px]'
            : short
              ? 'h-[26px] px-1.5 text-[11px]'
              : 'h-[26px] w-7',
          active
            ? 'bg-[var(--bg-selected)] text-[var(--accent-hover)]'
            : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]',
        )}
      >
        <Icon size={wide ? 16 : 13} strokeWidth={1.8} aria-hidden="true" />
        {wide ? name : short && <span className="max-xl:sr-only">{short}</span>}
      </button>
    ))}
  </div>
);
