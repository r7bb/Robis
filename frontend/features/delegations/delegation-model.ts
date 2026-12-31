import { DELEGATION_STANDINGS, type DelegationStanding } from '@robis/shared';
import type { Locale } from '../../lib/i18n/locales.ts';
import { translate } from '../../lib/i18n/translate.ts';

/**
 * The register of delegated authority's words and groups without React:
 * the register grouped by where each delegation stands, who holds one
 * today in words, and the links and days the page needs.
 */

type Standing = { standing: DelegationStanding };

/** The register in its groups, in force first, leaving out a group with none. */
export function delegationGroups<D extends Standing>(
  list: readonly D[],
): { standing: DelegationStanding; items: D[] }[] {
  return DELEGATION_STANDINGS.map((standing) => ({
    standing,
    items: list.filter((delegation) => delegation.standing === standing),
  })).filter((group) => group.items.length > 0);
}

type Holder = {
  kind: 'seat' | 'person';
  seatName: string | null;
  name: string | null;
  state: 'held' | 'vacant' | 'left';
};

/**
 * To whom a delegation is made and who holds it today, in the reader's
 * language: "Treasurer, held today by Dana", "Treasurer, vacant today",
 * "Dana", or "Someone who has left". An ended delegation names only the
 * seat, since who holds it today no longer matters.
 */
export function holderWords(holder: Holder, locale: Locale = 'en', ended = false): string {
  if (holder.kind === 'seat') {
    const seat = holder.seatName ?? translate(locale, 'delegations.holder.aSeat');
    if (ended) return seat;
    return holder.state === 'held' && holder.name
      ? translate(locale, 'delegations.holder.seatHeld', { seat, name: holder.name })
      : translate(locale, 'delegations.holder.seatVacant', { seat });
  }
  return holder.state === 'held' && holder.name
    ? holder.name
    : translate(locale, 'delegations.holder.left');
}

/** A delegation's place in the register: the Delegations tab, at that delegation. */
export const delegationHref = (workspaceId: string, delegationId: string) =>
  `/workspaces/${workspaceId}/seats/delegations#delegation-${delegationId}`;

/** The same day a year on, for a first review; 29 February falls to the 28th. */
export function aYearOn(day: string): string {
  const [year, month, date] = day.split('-').map(Number) as [number, number, number];
  const lastOfMonth = new Date(Date.UTC(year + 1, month, 0)).getUTCDate();
  return new Date(Date.UTC(year + 1, month - 1, Math.min(date, lastOfMonth)))
    .toISOString()
    .slice(0, 10);
}
