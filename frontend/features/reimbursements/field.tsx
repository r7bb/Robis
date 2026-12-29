import type { ReactNode } from 'react';

/** The look of every input here, as the organization calendar's forms have it. */
export const FIELD =
  'w-full rounded-md border border-line bg-surface px-2.5 py-2 text-base text-content outline-none placeholder:text-faint focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/60 aria-[invalid=true]:border-danger/60 sm:text-sm';

/** Where a field's error is, for `aria-describedby`. */
export const errorId = (id: string) => `${id}-error`;

/**
 * A field with its label above and, when there is one, its error below,
 * tied to the control by id: the control itself sets `aria-invalid` and
 * `aria-describedby={errorId(id)}`.
 */
export function Field({
  label,
  id,
  error,
  hint,
  className = '',
  children,
}: {
  label: string;
  id: string;
  error?: string | null;
  hint?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1 block text-xs font-medium text-muted">
        {label}
      </label>
      {children}
      {hint && !error ? <p className="mt-1 text-xs text-faint">{hint}</p> : null}
      {error ? (
        <p id={errorId(id)} className="mt-1 text-xs text-danger-soft">
          {error}
        </p>
      ) : null}
    </div>
  );
}
