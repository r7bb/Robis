import { ROSTER_ROLES, type Role } from '@robis/shared';

/**
 * The register of board committees' words and choices without React: the
 * people who may sit on one, what a save sends, what is missing, and what
 * went wrong, in keys the page turns into words.
 */

/** What the form holds: blanks as empty text, members as ids. */
export type CommitteeValues = {
  name: string;
  purpose: string;
  chairId: string;
  memberIds: readonly string[];
  termsDocumentId: string;
  termsReviewOn: string;
};

type Seated = {
  name: string;
  purpose: string | null;
  chair: { userId: string } | null;
  members: readonly { userId: string }[];
  termsDocument: { id: string } | null;
  termsReviewOn: string | null;
};

/** What the form starts from: the committee as the reader sees it, or a new one. */
export function startingValues(committee: Seated | undefined): CommitteeValues {
  return {
    name: committee?.name ?? '',
    purpose: committee?.purpose ?? '',
    chairId: committee?.chair?.userId ?? '',
    memberIds: committee?.members.map((member) => member.userId) ?? [],
    termsDocumentId: committee?.termsDocument?.id ?? '',
    termsReviewOn: committee?.termsReviewOn ?? '',
  };
}

export type CommitteeSent = {
  name: string;
  purpose: string | null;
  chairId: string | null;
  memberIds: string[];
  termsDocumentId: string | null;
  termsReviewOn: string | null;
};

/** The body the API takes: blanks as none, and the chair never also listed as a member. */
export function bodyOf(values: CommitteeValues): CommitteeSent {
  return {
    name: values.name,
    purpose: values.purpose.trim() || null,
    chairId: values.chairId || null,
    memberIds: values.memberIds.filter((id) => id !== values.chairId),
    termsDocumentId: values.termsDocumentId || null,
    termsReviewOn: values.termsReviewOn || null,
  };
}

const same = (a: unknown, b: unknown) =>
  JSON.stringify(Array.isArray(a) ? [...a].sort() : a) ===
  JSON.stringify(Array.isArray(b) ? [...b].sort() : b);

/**
 * Only what changed, so a link the reader cannot see is never cleared by
 * saving something else: a document they cannot open reads as none here.
 */
export function changedOf(before: CommitteeSent, after: CommitteeSent): Partial<CommitteeSent> {
  const keys = Object.keys(after) as (keyof CommitteeSent)[];
  return Object.fromEntries(
    keys.filter((key) => !same(before[key], after[key])).map((key) => [key, after[key]]),
  );
}

/** Whether a member of the workspace may sit on a committee: a person on the roster. */
export function mayBeSeated(member: { kind: string; role: Role }): boolean {
  return member.kind === 'human' && ROSTER_ROLES.includes(member.role);
}

/** What is still missing before it can be saved, or null. */
export function missingKey(values: CommitteeValues, membersMax: number) {
  if (values.name.trim() === '') return 'committees.form.nameNeeded' as const;
  if (bodyOf(values).memberIds.length > membersMax) return 'committees.form.tooMany' as const;
  return null;
}

/** What went wrong with a save, in words. */
export function failedKey(code: string | null) {
  if (code === 'committees_full') return 'committees.form.full' as const;
  if (code === 'committee_exists') return 'committees.form.exists' as const;
  if (code === 'bad_person') return 'committees.form.badPerson' as const;
  if (code === 'bad_document') return 'committees.form.badDocument' as const;
  return 'committees.form.failed' as const;
}

/** The names of the committees the reader sits on, in the register's order. */
export function yourCommittees(list: readonly { name: string; mine: boolean }[]): string[] {
  return list.filter((committee) => committee.mine).map((committee) => committee.name);
}
