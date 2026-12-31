/**
 * The register of board committees (organization mode): each committee's
 * name, purpose, chair and members, its terms of reference and the day
 * they are next reviewed. Owners and admins keep it; every member reads it.
 * Kept here so the API, the web app and the tests agree on the limits and
 * on who sits on a committee.
 */

/** The most committees one workspace's register holds. */
export const COMMITTEES_MAX = 40;

/** The longest committee name, in characters. */
export const COMMITTEE_NAME_MAX = 80;

/** The longest purpose, in characters. */
export const COMMITTEE_PURPOSE_MAX = 500;

/** The most members one committee holds, its chair not counted. */
export const COMMITTEE_MEMBERS_MAX = 30;

/** Changes to the register one person makes in a minute. */
export const COMMITTEE_WRITES_PER_MINUTE = 60;

/** Whether two committee names are one, whatever their case and spacing. */
export function sameCommitteeName(a: string, b: string): boolean {
  const flat = (name: string) => name.replace(/\s+/g, ' ').trim().toLocaleLowerCase('en');
  return flat(a) === flat(b);
}

type Seated = {
  chair: { userId: string } | null;
  members: readonly { userId: string }[];
};

/** Whether `userId` sits on the committee, as its chair or a member. */
export function sitsOn(committee: Seated, userId: string): boolean {
  return (
    committee.chair?.userId === userId ||
    committee.members.some((member) => member.userId === userId)
  );
}

/** Its terms of reference are due a review: a review day set, and come. */
export function termsReviewIsDue(reviewOn: string | null, today: string): boolean {
  return reviewOn !== null && reviewOn <= today;
}
