'use client';

import Link from 'next/link';

/*
 * The pieces every signed-out form shares: the field, the button, the
 * announced error, the notice and the link. The frame they sit in is the
 * front door (components/front-door).
 */

/**
 * A labelled field.
 *
 * The label sits above the input and is always rendered: a placeholder is not
 * a label, because it disappears as soon as someone types and leaves
 * screen-reader users with nothing.
 *
 * Focus shows a ring rather than only recolouring the 1px border. Swapping a
 * border colour is a very small change to notice when the keyboard is the only
 * way you move through a form.
 */
export function AuthField({
  label,
  value,
  onChange,
  id,
  type = 'text',
  hint,
  error,
  ...rest
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  id: string;
  type?: string;
  hint?: string;
  error?: string;
  autoComplete?: string;
  required?: boolean;
  /** Shown but not changed here, as an address a provider vouched for. */
  readOnly?: boolean;
}) {
  const describedBy = [error ? `${id}-error` : null, hint ? `${id}-hint` : null]
    .filter(Boolean)
    .join(' ');

  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-xs font-medium text-muted">
        {label}
      </label>

      <input
        {...rest}
        id={id}
        type={type}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy || undefined}
        // An address is not prose: red squiggles under it are noise, and the
        // email keyboard is the right one on a phone.
        spellCheck={type === 'email' ? false : undefined}
        inputMode={type === 'email' ? 'email' : undefined}
        className={[
          'w-full rounded-md border bg-raised px-3 py-2 text-sm text-content',
          'outline-none transition focus-visible:ring-2 focus-visible:ring-accent/60',
          error ? 'border-danger' : 'border-line focus-visible:border-accent',
        ].join(' ')}
      />

      {hint && (
        <p id={`${id}-hint`} className="mt-1 text-xs text-faint">
          {hint}
        </p>
      )}

      {error && (
        <p id={`${id}-error`} className="mt-1 text-xs text-danger-soft">
          {error}
        </p>
      )}
    </div>
  );
}

/**
 * The primary action.
 *
 * `active:translate-y-px` gives the press somewhere to land. Both the
 * transition and the nudge drop out under `prefers-reduced-motion`, which
 * Tailwind's `motion-reduce` variant handles.
 */
export function AuthButton({
  children,
  disabled,
  type = 'submit',
  onClick,
}: {
  children: React.ReactNode;
  disabled?: boolean;
  type?: 'submit' | 'button';
  onClick?: () => void;
}) {
  return (
    <button
      type={type}
      disabled={disabled}
      onClick={onClick}
      className={[
        'w-full rounded-md bg-accent px-3 py-2 text-sm font-medium text-accent-contrast',
        'transition hover:bg-accent-hover active:translate-y-px',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60',
        'focus-visible:ring-offset-2 focus-visible:ring-offset-surface',
        'motion-reduce:transition-none motion-reduce:active:translate-y-0',
        'disabled:opacity-50 disabled:active:translate-y-0',
      ].join(' ')}
    >
      {children}
    </button>
  );
}

/**
 * A way in beside the main one (a provider, a passkey): a quieter button
 * filled like a field and edged like one (`data-door-button` in
 * front-door.css), so it reads as a button on Paper and on dark alike
 * rather than a faint outline on the page.
 */
export const AUTH_SECONDARY_BUTTON = [
  'w-full rounded-md border border-line bg-raised px-3 py-2 text-sm font-medium text-content',
  'transition hover:border-content/50 active:translate-y-px',
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60',
  'focus-visible:ring-offset-2 focus-visible:ring-offset-surface',
  'motion-reduce:transition-none motion-reduce:active:translate-y-0',
  'disabled:opacity-50 disabled:active:translate-y-0',
].join(' ');

/** A form-level failure. `role="alert"` so it is announced, not merely shown. */
export function AuthError({ message }: { message: string }) {
  return (
    <p role="alert" className="rounded-md bg-danger/10 px-3 py-2 text-sm text-danger-soft">
      {message}
    </p>
  );
}

/** Confirmation after something that cannot be undone, such as a password change. */
export function AuthNotice({ children }: { children: React.ReactNode }) {
  return (
    <p className="rounded-md border border-line bg-raised px-3 py-3 text-sm text-muted">
      {children}
    </p>
  );
}

/**
 * Underlined at rest, not only on hover: on a phone there is no hover, and
 * grey text alone does not say it can be pressed. The underline is the
 * muted ink at half strength, so it shows on Paper as well as on dark.
 */
export const AUTH_LINK =
  'rounded text-muted underline decoration-muted/50 underline-offset-4 transition-colors hover:text-content hover:decoration-current focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60';

export function AuthLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className={AUTH_LINK}>
      {children}
    </Link>
  );
}
