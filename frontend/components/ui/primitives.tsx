import Link from 'next/link';
import type { ButtonHTMLAttributes, ReactNode, Ref } from 'react';
import type { Locale } from '../../lib/i18n/locales.ts';
import { translate } from '../../lib/i18n/translate.ts';
import { roleLabel } from '../../lib/role-label.ts';
import { ErrorTabTitle } from './error-tab-title.tsx';

/**
 * The small shared vocabulary every screen is built from.
 *
 * These existed as copied class strings across a dozen files, which is how a
 * design drifts: one card gets a different radius, one button a different
 * disabled state, and nobody notices until they are side by side. Naming them
 * makes a change one edit instead of twelve.
 */

const VARIANTS = {
  // Every variant has a border, transparent where none shows, so a primary
  // and a secondary button side by side are the same height.
  // The one solid fill on a screen, lifted a step like a card (docs/DESIGN.md).
  primary:
    'border border-transparent bg-accent text-accent-contrast shadow-card hover:bg-accent-hover',
  secondary:
    'border border-line bg-raised text-content shadow-card hover:border-muted/50 hover:bg-surface',
  ghost: 'border border-transparent text-muted hover:bg-raised hover:text-content',
  danger: 'border border-danger/40 text-danger-soft hover:bg-danger hover:text-danger-contrast',
} as const;

const SIZES = {
  sm: 'px-2.5 py-1 text-xs',
  md: 'px-3 py-1.5 text-sm',
} as const;

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  /** A plain prop in React 19, passed through to the button. */
  ref?: Ref<HTMLButtonElement>;
  variant?: keyof typeof VARIANTS;
  size?: keyof typeof SIZES;
};

export function Button({
  variant = 'secondary',
  size = 'md',
  className = '',
  type = 'button',
  ...props
}: ButtonProps) {
  return (
    <button
      // Defaulted to "button": an unqualified <button> inside a form submits
      // it, which has caused real bugs here before.
      type={type === 'submit' ? 'submit' : 'button'}
      // Presses give a little under the finger, unless motion is reduced.
      className={`inline-flex items-center justify-center gap-1.5 rounded-md font-medium transition-[color,background-color,border-color,transform] duration-[var(--micro)] ease-[var(--ease)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft motion-safe:active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50 disabled:active:scale-100 ${VARIANTS[variant]} ${SIZES[size]} ${className}`}
      {...props}
    />
  );
}

/** A section heading inside a panel: small, quiet, and consistently spaced. */
export function SectionLabel({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <h3 className="text-xs font-medium text-muted">{children}</h3>
      {action}
    </div>
  );
}

export function InlineError({ children }: { children: ReactNode }) {
  return (
    <p role="alert" className="text-xs text-danger-soft">
      {children}
    </p>
  );
}

/** A count beside a label, e.g. the number of unanswered invitations. */
export function Pill({
  children,
  tone = 'muted',
}: {
  children: ReactNode;
  tone?: 'muted' | 'accent';
}) {
  const styles =
    tone === 'accent'
      ? 'border-accent-soft/40 bg-accent/15 text-accent-soft'
      : 'border-line text-faint';

  return (
    <span
      className={`rounded-full border px-1.5 py-px text-[0.625rem] font-medium tabular-nums ${styles}`}
    >
      {children}
    </span>
  );
}

/** `locale` from the caller's useT, since this file has no hooks; English without it. */
export function RoleBadge({ role, locale = 'en' }: { role: string; locale?: Locale }) {
  return (
    <span className="rounded-full border border-line px-2 py-0.5 text-[0.6875rem] font-medium text-muted">
      {roleLabel(role, locale)}
    </span>
  );
}

/**
 * Marks a demo workspace (C5) wherever its name is shown, so example work
 * is never mistaken for real work. Deleted like any workspace, from home.
 */
export function DemoBadge({ locale = 'en' }: { locale?: Locale }) {
  return (
    <span
      title={translate(locale, 'badge.demoTitle')}
      className="rounded-full border border-accent-soft/50 bg-accent/10 px-2 py-0.5 text-[0.6875rem] font-medium text-accent-soft"
    >
      {translate(locale, 'badge.demo')}
    </span>
  );
}

/**
 * Marks an agent wherever it appears (B5): it acts with a token an admin
 * gave it, and what it does is recorded as an agent's, never a person's.
 * `locale` as for RoleBadge.
 */
export function AgentBadge({ locale = 'en' }: { locale?: Locale }) {
  return (
    <span
      title={translate(locale, 'badge.agentTitle')}
      className="rounded-full border border-accent/40 bg-accent/10 px-2 py-0.5 text-[0.6875rem] font-medium text-accent-soft"
    >
      {translate(locale, 'badge.agent')}
    </span>
  );
}

/** An automation rule acting on its own (B9); `locale` as for RoleBadge. */
export function RuleBadge({ locale = 'en' }: { locale?: Locale }) {
  return (
    <span
      title={translate(locale, 'badge.ruleTitle')}
      className="rounded-full border border-line bg-surface px-2 py-0.5 text-[0.6875rem] font-medium text-muted"
    >
      {translate(locale, 'badge.rule')}
    </span>
  );
}

/** `locale` as for RoleBadge. It names the browser tab with the message, too. */
export function ErrorState({ message, locale = 'en' }: { message: string; locale?: Locale }) {
  return (
    <main className="mx-auto max-w-md px-6 py-24 text-center">
      <ErrorTabTitle message={message} />
      <p className="text-sm text-muted">{message}</p>
      <Link
        href="/workspaces"
        className="mt-5 inline-flex items-center rounded-md border border-line bg-raised px-3 py-1.5 text-sm font-medium text-content shadow-card transition-colors hover:border-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
      >
        {translate(locale, 'error.backToWorkspaces')}
      </Link>
    </main>
  );
}
