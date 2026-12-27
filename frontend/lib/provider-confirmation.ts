/**
 * How the account page asks "is it you?" before deleting the account,
 * taking a copy of it or linking another provider: the password, or, for
 * an account with none (made by signing up with Google, say), signing in
 * again with a provider linked to it, which counts for ten minutes.
 */

export type ConfirmationMode =
  /** Ask for the password, as always. */
  | 'password'
  /** Confirmed with a provider a moment ago: nothing to ask. */
  | 'confirmed'
  /** No password: offer to confirm with a linked provider. */
  | 'provider'
  /** No password and nothing linked: only Forgot password helps. */
  | 'none';

export function confirmationMode(
  methods: {
    password: boolean;
    linked: readonly unknown[];
    confirmedUntil: string | Date | null;
  },
  now: Date = new Date(),
): ConfirmationMode {
  if (methods.password) return 'password';
  if (methods.confirmedUntil && new Date(methods.confirmedUntil).getTime() > now.getTime()) {
    return 'confirmed';
  }
  return methods.linked.length > 0 ? 'provider' : 'none';
}

/** Where the page notes the section that asked, so the return lands back there. */
export const CONFIRM_RETURN_KEY = 'robis.confirm-return';

/** A section id the page may scroll back to: plain letters and dashes only. */
export function returnSection(stored: string | null): string | null {
  return stored && /^[a-z][a-z-]{0,40}$/.test(stored) ? stored : null;
}
