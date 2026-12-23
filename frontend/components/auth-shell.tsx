'use client';

import { GeistSans } from 'geist/font/sans';
import Link from 'next/link';
import { Logo } from './brand/logo.tsx';

/**
 * A single centred column for a signed-out step: the product name, a line of
 * orientation, then a short form. Trying Robis (/try) uses it; the account
 * pages (signing in, signing up, passwords, addresses) have the front door
 * (components/front-door) instead, and share the fields and buttons below.
 *
 * Centred on purpose. The anti-centre bias that applies to a marketing hero
 * does not apply here: a credential form is a single focused task, and
 * off-centre composition on a trust surface reads as a mistake rather than as
 * a decision.
 *
 * The mark at the top is the same as on the public pages, in the same
 * Geist, and goes home: someone who landed here from a link can get back
 * to what Robis is without editing the address.
 *
 * `min-h-[100dvh]` rather than `min-h-screen`: on iOS Safari `100vh` counts
 * the area behind the address bar, so a centred column visibly jumps when the
 * bar collapses.
 */
export function AuthShell({
  title,
  subtitle,
  children,
  footer,
}: {
  /** The step's own heading; left out where the subtitle says it all (signing in). */
  title?: string;
  subtitle: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
}) {
  return (
    <main className={`grid min-h-[100dvh] place-items-center px-4 py-10 ${GeistSans.className}`}>
      <div className="w-full max-w-sm">
        <h1>
          <Link
            href="/"
            className="inline-flex rounded text-content transition-opacity duration-[var(--micro)] ease-[var(--ease)] hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
          >
            <Logo />
          </Link>
        </h1>
        <p className="mt-4 text-sm text-muted">{subtitle}</p>

        {title ? <h2 className="mt-8 text-sm font-medium text-content">{title}</h2> : null}

        {children}

        {footer && <div className="mt-6 text-sm text-muted">{footer}</div>}
      </div>
    </main>
  );
}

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
