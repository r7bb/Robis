/**
 * Which of an issue's relations show in full and which wait as a quiet
 * button (issue-relations.tsx): one with something in it shows, as does
 * one just opened; an empty one is a button for whoever may add to it, and
 * nothing for anyone else. No React.
 */

/** The relations, in the order the issue lists them. */
export const RELATIONS = ['sub', 'blocked', 'related', 'customers'] as const;

export type Relation = (typeof RELATIONS)[number];

export function relationsShown({
  filled,
  opened,
  allowed,
}: {
  /** Whether each has something in it (for sub-issues: a parent, or a list to make them from). */
  filled: Readonly<Record<Relation, boolean>>;
  /** Those opened from their button while the issue is open. */
  opened: ReadonlySet<Relation>;
  /** Whether this person may add to each. */
  allowed: Readonly<Record<Relation, boolean>>;
}): { shown: Relation[]; closed: Relation[] } {
  const shown = RELATIONS.filter(
    (relation) => filled[relation] || (opened.has(relation) && allowed[relation]),
  );
  const closed = RELATIONS.filter((relation) => !shown.includes(relation) && allowed[relation]);
  return { shown, closed };
}
