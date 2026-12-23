import type { FC, ReactNode } from 'react';

interface FieldProps {
  label: string;
  /**
   * Id of the control. Needed when the field holds more than one (a
   * reset button, a second input): the label then names only that one.
   */
  htmlFor?: string;
  hint?: string;
  children: ReactNode;
}

/**
 * Shared label + control wrapper used by every property input.
 *
 * The label is uppercase / tracked / muted to match the section
 * headers, and an optional one-line hint can be set below the
 * control without breaking alignment with sibling fields.
 */
export const Field: FC<FieldProps> = ({ label, htmlFor, hint, children }) => {
  const note = hint && (
    <span className="mt-1 block text-[11px] leading-tight text-[var(--text-muted)]">{hint}</span>
  );
  if (htmlFor !== undefined) {
    return (
      <div>
        <label htmlFor={htmlFor} className="is-section-label mb-1 block">
          {label}
        </label>
        {children}
        {note}
      </div>
    );
  }
  return (
    <label className="block">
      <span className="is-section-label mb-1 block">{label}</span>
      {children}
      {note}
    </label>
  );
};
