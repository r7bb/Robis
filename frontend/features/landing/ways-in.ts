/**
 * The ways in that the public pages offer, and which one leads.
 *
 * Signing up needs an invite code for now, so the main way in is trying
 * Robis without an account, for everyone: it is the filled button in the
 * hero, the header and the closing band. Sign in is the quieter second, for
 * those who already have an account; someone already signed in gets the
 * way back to their workspaces as the second instead. Trying while signed
 * in starts a separate sandbox, and the try page says so first.
 */

export type WayIn = { readonly href: string; readonly label: string };

export const TRY_IT: WayIn = { href: '/try', label: 'Try it first' };
export const SIGN_IN: WayIn = { href: '/login', label: 'Sign in' };
export const OPEN_WORKSPACES: WayIn = { href: '/workspaces', label: 'Open your workspaces' };

export type WaysIn = { readonly main: WayIn; readonly second: WayIn | null };

/** The main way in, and the second if there is one, for a visitor. */
export function waysIn(signedIn: boolean): WaysIn {
  return { main: TRY_IT, second: signedIn ? OPEN_WORKSPACES : SIGN_IN };
}
