import type { FieldValue } from '@robis/shared';

/**
 * Which of an issue's properties show in its rail (UI review, finding 7):
 * Status, Priority, Assignee and Due always; any other once it has a
 * value; the rest wait behind Add property. Cycle and Milestone are left
 * out altogether on a board that has none, rather than saying so. The
 * same for the board's own fields: those with a value, or required before
 * Done, show; the rest are added. No React.
 */

/** Every property, in the order the rail lists them. */
const PROPERTY_ORDER = [
  'type',
  'status',
  'priority',
  'assignee',
  'delegate',
  'due',
  'estimate',
  'cycle',
  'milestone',
  'release',
  'partOf',
  'labels',
] as const;

export type PropertyName = (typeof PROPERTY_ORDER)[number];

/** Shown on every issue, set or not: what people look for first. */
export const ALWAYS_SHOWN: readonly PropertyName[] = ['status', 'priority', 'assignee', 'due'];

/** What the rail needs to know of the issue and its board. */
export type PropertyFacts = {
  /** The board has types to pick from. */
  typed: boolean;
  typeId: string | null;
  delegateId: string | null;
  /** An estimate is set, in whatever the board estimates. */
  estimated: boolean;
  cycleId: string | null;
  /** The board has cycles; unknown while they load counts as none. */
  boardCycles: boolean;
  milestoneId: string | null;
  boardMilestones: boolean;
  releaseId: string | null;
  hasParent: boolean;
  labels: number;
};

/** Whether the property can be on this issue at all. */
function offered(name: PropertyName, facts: PropertyFacts): boolean {
  switch (name) {
    case 'type':
      return facts.typed;
    // Handed to an agent from the issue's actions, never added here.
    case 'delegate':
      return facts.delegateId !== null;
    case 'cycle':
      return facts.boardCycles || facts.cycleId !== null;
    case 'milestone':
      return facts.boardMilestones || facts.milestoneId !== null;
    default:
      return true;
  }
}

/** Whether it has a value worth showing without being asked. */
function set(name: PropertyName, facts: PropertyFacts): boolean {
  switch (name) {
    case 'type':
      return facts.typeId !== null;
    case 'delegate':
      return true;
    case 'estimate':
      return facts.estimated;
    case 'cycle':
      return facts.cycleId !== null;
    case 'milestone':
      return facts.milestoneId !== null;
    case 'release':
      return facts.releaseId !== null;
    case 'partOf':
      return facts.hasParent;
    case 'labels':
      return facts.labels > 0;
    default:
      return ALWAYS_SHOWN.includes(name);
  }
}

/**
 * The properties the rail shows, in order, and those Add property offers.
 * One added stays shown while the issue is open, even emptied again.
 */
export function propertyRows(
  facts: PropertyFacts,
  added: ReadonlySet<string>,
): { shown: PropertyName[]; addable: PropertyName[] } {
  const shown: PropertyName[] = [];
  const addable: PropertyName[] = [];
  for (const name of PROPERTY_ORDER) {
    if (!offered(name, facts)) continue;
    if (set(name, facts) || added.has(name)) shown.push(name);
    else if (name !== 'delegate') addable.push(name);
  }
  return { shown, addable };
}

/** The key a board field goes by among what was added, beside the properties' names. */
export const fieldKey = (fieldId: string) => `field:${fieldId}`;

/** Whether a field's value says anything: not missing, blank or an empty list. */
function hasValue(value: FieldValue | null | undefined): boolean {
  if (value === null || value === undefined || value === '') return false;
  return !Array.isArray(value) || value.length > 0;
}

/** The board's own fields: those with a value or required before Done show; the rest are offered. */
export function fieldRows<F extends { id: string; required: boolean }>(
  fields: readonly F[],
  values: Readonly<Record<string, FieldValue | null | undefined>>,
  added: ReadonlySet<string>,
): { shown: F[]; addable: F[] } {
  const shown: F[] = [];
  const addable: F[] = [];
  for (const field of fields) {
    if (field.required || hasValue(values[field.id]) || added.has(fieldKey(field.id))) {
      shown.push(field);
    } else addable.push(field);
  }
  return { shown, addable };
}
