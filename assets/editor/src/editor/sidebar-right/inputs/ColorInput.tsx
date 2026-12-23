import { useId, type FC } from 'react';
import { RotateCcw } from 'lucide-react';
import { __ } from '@/i18n/helpers';
import { cn } from '@/utils/cn';
import { Field } from './_shared';
import { brandPalette } from './brandPalette';

interface Props {
  label: string;
  value: string;
  onChange: (value: string) => void;
  /**
   * When set, a reset button is shown next to the hex field (e.g. to
   * go back to the inherited canvas colour). Omit it while the value is
   * already the inherited one.
   */
  onReset?: () => void;
  /** Tooltip of the reset button. */
  resetLabel?: string;
}

/**
 * Native HTML colour picker + hex text input pair. The native
 * control is fast everywhere; the text input lets the user paste a
 * hex code or a CSS named colour.
 *
 * If the site admin configured a brand palette
 * (`IMGSIG_EDITOR_CONFIG.brandPalette`), the swatches render as a
 * row of small clickable circles below the picker — single-click to
 * apply, no typing required.
 */
export const ColorInput: FC<Props> = ({ label, value, onChange, onReset, resetLabel }) => {
  const palette = brandPalette();
  const id = useId();

  return (
    <Field label={label} htmlFor={id}>
      <div className="flex flex-col gap-1.5">
        <div className="flex items-center gap-1.5">
          <input
            id={id}
            type="color"
            className="is-color-well !h-7 !w-9 shrink-0 !p-0.5"
            value={value}
            onChange={(e) => onChange(e.target.value)}
          />
          <input
            type="text"
            aria-label={__('%s: color code', label)}
            className="min-w-0 flex-1 font-mono"
            value={value}
            onChange={(e) => onChange(e.target.value)}
          />
          {onReset && (
            <button
              type="button"
              title={resetLabel ?? __('Reset')}
              aria-label={resetLabel ?? __('Reset')}
              onClick={(e) => {
                e.preventDefault();
                onReset();
              }}
              className="is-tap inline-flex h-6 w-6 shrink-0 items-center justify-center rounded text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
            >
              <RotateCcw size={11} />
            </button>
          )}
        </div>
        {palette.length > 0 && (
          <div
            role="group"
            className="flex flex-wrap items-center gap-1.5"
            aria-label={__('Brand palette')}
          >
            {palette.map((swatch) => {
              const active = swatch.toLowerCase() === value.toLowerCase();
              return (
                <button
                  key={swatch}
                  type="button"
                  title={swatch}
                  aria-label={swatch}
                  aria-pressed={active}
                  onClick={() => onChange(swatch)}
                  className={cn(
                    'is-swatch h-[18px] w-[18px] shrink-0 rounded-full ring-1 ring-inset transition-transform hover:scale-110',
                    active ? 'ring-[var(--accent)] ring-offset-1' : 'ring-[var(--border-strong)]',
                  )}
                  style={{ backgroundColor: swatch }}
                />
              );
            })}
          </div>
        )}
      </div>
    </Field>
  );
};
