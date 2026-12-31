/**
 * The register of delegated authority (organization mode): who may decide
 * or approve what, up to what limit, on whose authority. A delegation is
 * to a seat, so it follows whoever holds the seat on a day, or to a named
 * person. Ending one keeps it in the register, marked ended on its day.
 * Kept here so the API, the web app and the tests agree on the limits and
 * on where a delegation stands on a day.
 */

/** The most delegations one workspace's register holds that have not ended. */
export const DELEGATIONS_MAX = 200;

/** The most one register keeps in all, ended ones included, so it stays one page. */
export const DELEGATIONS_KEPT_MAX = 2000;

/** The longest "what is delegated", in characters. */
export const DELEGATION_WHAT_MAX = 120;

/** The longest limit, in characters: "up to £5,000 a payment". */
export const DELEGATION_LIMIT_MAX = 60;

/** The longest source written as text, in characters: "Board meeting 12 March". */
export const DELEGATION_SOURCE_MAX = 200;

/** Changes to the register one person makes in a minute. */
export const DELEGATION_WRITES_PER_MINUTE = 60;

/** The most delegations to review Your day lists. */
export const MY_DELEGATION_REVIEWS_SHOWN = 20;

/** To whom a delegation is made: a seat, or a named person. */
export const DELEGATION_HOLDER_KINDS = ['seat', 'person'] as const;
export type DelegationHolderKind = (typeof DELEGATION_HOLDER_KINDS)[number];

/** Where a delegation stands on a day. */
export const DELEGATION_STANDINGS = ['in_force', 'not_started', 'ended'] as const;
export type DelegationStanding = (typeof DELEGATION_STANDINGS)[number];

/**
 * Who holds a delegation today: a person on the roster (`held`), nobody
 * because its seat is empty or archived (`vacant`), or nobody because the
 * person named has left or deleted their account (`left`).
 */
export const DELEGATION_HOLDER_STATES = ['held', 'vacant', 'left'] as const;
export type DelegationHolderState = (typeof DELEGATION_HOLDER_STATES)[number];

type Dated = { startsOn: string; endsOn: string | null; endedOn: string | null };

/**
 * Where a delegation stands on `today`: ended once someone ended it (from
 * that day) or once its end day has passed; not started before its start
 * day; in force otherwise. Days are `YYYY-MM-DD`, so they compare as text.
 */
export function delegationStanding(delegation: Dated, today: string): DelegationStanding {
  if (delegation.endedOn !== null && delegation.endedOn <= today) return 'ended';
  if (delegation.endsOn !== null && delegation.endsOn < today) return 'ended';
  if (delegation.startsOn > today) return 'not_started';
  return 'in_force';
}

/** Its review day has come and it has not ended. */
export function delegationReviewIsDue(
  delegation: Dated & { reviewOn: string },
  today: string,
): boolean {
  return delegation.reviewOn <= today && delegationStanding(delegation, today) !== 'ended';
}

const STANDING_ORDER: Record<DelegationStanding, number> = {
  in_force: 0,
  not_started: 1,
  ended: 2,
};

/**
 * The register's order on `today`: in force first, then not yet started,
 * then ended; within each, the soonest review day, then by what is
 * delegated, then by id so two alike keep their places.
 */
export function sortDelegations<D extends Dated & { id: string; what: string; reviewOn: string }>(
  list: readonly D[],
  today: string,
): D[] {
  return [...list].sort(
    (a, b) =>
      STANDING_ORDER[delegationStanding(a, today)] - STANDING_ORDER[delegationStanding(b, today)] ||
      a.reviewOn.localeCompare(b.reviewOn) ||
      a.what.localeCompare(b.what, 'en') ||
      a.id.localeCompare(b.id),
  );
}
