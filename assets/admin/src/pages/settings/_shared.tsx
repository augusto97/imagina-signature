import {
  cloneElement,
  isValidElement,
  useEffect,
  useId,
  useRef,
  type FC,
  type HTMLAttributes,
  type ReactNode,
} from 'react';
import { AlertCircle, CheckCircle2, ExternalLink } from 'lucide-react';
import { announce } from '@admin/utils/announce';
import { Spinner } from '@admin/components/Spinner';
import { __ } from '@admin/i18n';
import { cn } from '@admin/utils/cn';

/**
 * Form section with title + optional description, used inside the
 * Settings tabs. Mirrors the row spacing the Storage tab inherited
 * from the original SettingsPage layout.
 */
export const Section: FC<{
  title: string;
  description?: string;
  children: ReactNode;
}> = ({ title, description, children }) => (
  <section className="space-y-3 border-b border-[var(--border-default)] px-4 py-5 last:border-b-0 sm:px-5">
    <header>
      <h2 className="text-[14px] font-semibold text-[var(--text-primary)]">{title}</h2>
      {description && (
        <p className="mt-0.5 text-[12px] text-[var(--text-secondary)]">{description}</p>
      )}
    </header>
    <div className="space-y-3">{children}</div>
  </section>
);

/** The white card a tab's sections sit in. */
export const Panel: FC<{ children: ReactNode }> = ({ children }) => (
  <div className="overflow-hidden rounded-lg border border-[var(--border-default)] bg-[var(--bg-panel)] shadow-[var(--shadow-xs)]">
    {children}
  </div>
);

/** Last row of a {@link Panel}: the button that saves it. */
export const PanelFooter: FC<{ children: ReactNode }> = ({ children }) => (
  <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[var(--border-default)] bg-[var(--bg-panel-soft)] px-4 py-4 sm:px-5">
    {children}
  </div>
);

export const Loading: FC = () => (
  <div className="flex justify-center p-10">
    <Spinner size={20} />
  </div>
);

/** A setting that is on or off, with what it does. */
export const Toggle: FC<{
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  hint?: string;
  disabled?: boolean;
}> = ({ checked, onChange, label, hint, disabled }) => {
  const id = useId();
  return (
    <label className="flex cursor-pointer items-start gap-3 rounded-md border border-[var(--border-default)] bg-[var(--bg-panel-soft)] p-3">
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
        aria-labelledby={`${id}-label`}
        aria-describedby={hint ? `${id}-hint` : undefined}
        className="mt-0.5"
      />
      <span className="min-w-0 flex-1">
        <span
          id={`${id}-label`}
          className="block text-[13px] font-medium text-[var(--text-primary)]"
        >
          {label}
        </span>
        {hint && (
          <span id={`${id}-hint`} className="mt-0.5 block text-[12px] text-[var(--text-secondary)]">
            {hint}
          </span>
        )}
      </span>
    </label>
  );
};

/** Link to somewhere else, always in a new tab. */
export const NewTabLink: FC<{ href: string; className?: string; children: ReactNode }> = ({
  href,
  className,
  children,
}) => (
  <a
    href={href}
    target="_blank"
    rel="noopener noreferrer"
    className={cn(
      'text-[var(--accent)] underline underline-offset-2 [overflow-wrap:anywhere] hover:text-[var(--accent-hover)]',
      className,
    )}
  >
    {children}
    <ExternalLink size={11} aria-hidden className="ms-1 inline-block align-baseline" />
    <span className="sr-only"> {__('(opens in a new tab)')}</span>
  </a>
);

const CONTROLS = ['input', 'select', 'textarea'];

/**
 * A labelled control with its help and its error.
 *
 * One `<input>`, `<select>` or `<textarea>` gets the label, and the help
 * and the error through `aria-describedby`. Anything else (a colour with
 * its text field, a list of buttons) becomes a named group: the controls
 * inside need their own names.
 */
export const Field: FC<{
  label: string;
  hint?: ReactNode;
  error?: string | null;
  children: ReactNode;
}> = ({ label, hint, error, children }) => {
  const id = useId();
  const describedBy =
    [hint ? `${id}-hint` : '', error ? `${id}-error` : ''].filter(Boolean).join(' ') || undefined;
  const single =
    isValidElement<HTMLAttributes<HTMLElement>>(children) &&
    typeof children.type === 'string' &&
    CONTROLS.includes(children.type);
  const labelClass = 'mb-1 block text-[12px] font-medium text-[var(--text-secondary)]';

  return (
    <div
      {...(single
        ? {}
        : { role: 'group', 'aria-labelledby': `${id}-label`, 'aria-describedby': describedBy })}
      className="min-w-0"
    >
      {single ? (
        <label htmlFor={children.props.id ?? id} className={labelClass}>
          {label}
        </label>
      ) : (
        <span id={`${id}-label`} className={labelClass}>
          {label}
        </span>
      )}
      {single
        ? cloneElement(children, {
            id: children.props.id ?? id,
            'aria-describedby': describedBy,
            'aria-invalid': error ? true : undefined,
          })
        : children}
      {hint && (
        <span id={`${id}-hint`} className="mt-1 block text-[12px] text-[var(--text-muted)]">
          {hint}
        </span>
      )}
      {error && (
        <span
          id={`${id}-error`}
          role="alert"
          className="mt-1 block text-[12px] font-medium text-[var(--danger)]"
        >
          {error}
        </span>
      )}
    </div>
  );
};

/** Result of a save, above the form. Scrolled into view and read aloud: the button may be far below. */
export const Banner: FC<{
  type: 'success' | 'error';
  message: string;
  onDismiss: () => void;
}> = ({ type, message, onDismiss }) => {
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    box.current?.scrollIntoView?.({ block: 'nearest' });
    if (type === 'success') announce(message);
  }, [type, message]);

  return (
    <div
      ref={box}
      role={type === 'error' ? 'alert' : undefined}
      className={`flex items-start gap-2 rounded-md border px-3 py-2.5 text-[13px] ${
        type === 'success'
          ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
          : 'border-red-200 bg-red-50 text-red-800'
      }`}
    >
      {type === 'success' ? (
        <CheckCircle2 size={16} aria-hidden className="mt-0.5 shrink-0" />
      ) : (
        <AlertCircle size={16} aria-hidden className="mt-0.5 shrink-0" />
      )}
      <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{message}</span>
      <button
        type="button"
        className="is-touch shrink-0 rounded px-1.5 py-0.5 text-[12px] font-medium underline"
        onClick={onDismiss}
      >
        {__('Dismiss')}
      </button>
    </div>
  );
};

export type FlashType = 'success' | 'error';
export interface Flash {
  type: FlashType;
  message: string;
}
