/**
 * The ways in that the public pages offer, and which one leads.
 *
 * Signing up needs an invite code for now, so a visitor's main way in is
 * trying Robis without an account: it is the filled button in the hero, the
 * header and the closing band, and Get started is the quieter second. A
 * visitor already signed in gets one way: back to their workspaces.
 */

export type WayIn = { readonly href: string; readonly label: string };

export const TRY_IT: WayIn = { href: '/try', label: 'Try it first' };
export const GET_STARTED: WayIn = { href: '/start', label: 'Get started' };
export const OPEN_WORKSPACES: WayIn = { href: '/workspaces', label: 'Open your workspaces' };

export type WaysIn = { readonly main: WayIn; readonly second: WayIn | null };

/** The main way in, and the second if there is one, for a visitor. */
export function waysIn(signedIn: boolean): WaysIn {
  return signedIn ? { main: OPEN_WORKSPACES, second: null } : { main: TRY_IT, second: GET_STARTED };
}
