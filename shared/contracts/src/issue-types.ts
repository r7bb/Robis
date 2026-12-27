import type { IssuePriority, LabelColour } from './domain.ts';
import type { Locale } from './locales.ts';

/**
 * Issue types (Bug, Feature, Task): kept for the whole workspace, each with
 * an icon from a small fixed set and one of the label colours. An issue may
 * have one or none; none is how every issue filed before types existed
 * stays, and nothing ever forces one on it. A type is archived, never
 * deleted: issues keep it, but it cannot be picked again until it is put
 * back. A board may use only some types, and one of its fields may apply to
 * only some types. Kept apart from the database and the screen, so the API,
 * the board and the settings agree and it is tested on its own.
 */

/** The icons a type may show, each one the app already draws. */
export const ISSUE_TYPE_ICONS = [
  'check',
  'bug',
  'sparkle',
  'lightning',
  'book',
  'wrench',
  'flask',
  'question',
  'shield',
  'paintbrush',
  'lifebuoy',
  'rocket',
] as const;
export type IssueTypeIcon = (typeof ISSUE_TYPE_ICONS)[number];

/** Types in use (not archived) a workspace keeps at most; an import makes new ones only below it. */
export const ISSUE_TYPES_MAX = 20;
/** Types a workspace keeps at all, archived ones too. */
export const ISSUE_TYPES_KEPT_MAX = 50;
export const ISSUE_TYPE_NAME_MAX = 40;
export const ISSUE_TYPE_DESCRIPTION_MAX = 200;

/** As a type filter: issues with no type. */
export const NO_TYPE = 'none';

/** A type as the rules below read it. */
export type IssueTypeLike = {
  id: string;
  name: string;
  archived: boolean;
  position: number;
};

/** A type the workspace starts with, its name in each language Robis speaks. */
type DefaultType = {
  icon: IssueTypeIcon;
  colour: LabelColour;
  names: Readonly<Record<Locale, string>>;
};

/** Task, Bug and Feature: what a workspace's types start as, the first time they are opened. */
export const DEFAULT_ISSUE_TYPES: readonly DefaultType[] = [
  { icon: 'check', colour: 'sky', names: { en: 'Task', es: 'Tarea' } },
  { icon: 'bug', colour: 'rose', names: { en: 'Bug', es: 'Error' } },
  { icon: 'sparkle', colour: 'violet', names: { en: 'Feature', es: 'Función' } },
];

/** The starting types in one language, in their order. */
export function defaultTypesFor(locale: Locale = 'en') {
  return DEFAULT_ISSUE_TYPES.map((type, position) => ({
    name: type.names[locale],
    icon: type.icon,
    colour: type.colour,
    position,
  }));
}

const key = (name: string) => name.trim().toLocaleLowerCase('en');

/**
 * The type a name from elsewhere means (an import's "Bug"), matched by name
 * whatever its case; a starting type also by its name in another language,
 * so a Jira "Bug" finds a workspace's "Error". Archived ones match too: an
 * import brings history in.
 */
export function typeNamed<T extends Pick<IssueTypeLike, 'name'>>(
  types: readonly T[],
  name: string,
): T | undefined {
  const wanted = key(name);
  if (!wanted) return undefined;
  const exact = types.find((type) => key(type.name) === wanted);
  if (exact) return exact;
  const starting = DEFAULT_ISSUE_TYPES.find((type) =>
    Object.values(type.names).some((word) => key(word) === wanted),
  );
  if (!starting) return undefined;
  const words = new Set(Object.values(starting.names).map(key));
  return types.find((type) => words.has(key(type.name)));
}

/** In their order, then by name. */
export function typesInOrder<T extends Pick<IssueTypeLike, 'position' | 'name'>>(
  types: readonly T[],
): T[] {
  return [...types].sort((a, b) => a.position - b.position || a.name.localeCompare(b.name));
}

/**
 * Whether a board takes a type: every type when it names none, otherwise
 * only those it names.
 */
export function boardTakesType(boardTypeIds: readonly string[], typeId: string): boolean {
  return boardTypeIds.length === 0 || boardTypeIds.includes(typeId);
}

/**
 * The types that may be picked for an issue on a board: in use and taken
 * by the board, in their order. The issue's own type stays listed even
 * when archived or not the board's, so a picker can still show it.
 */
export function pickableTypes<T extends IssueTypeLike>(
  types: readonly T[],
  boardTypeIds: readonly string[],
  current: string | null = null,
): T[] {
  return typesInOrder(
    types.filter(
      (type) => type.id === current || (!type.archived && boardTakesType(boardTypeIds, type.id)),
    ),
  );
}

/** Why a type may not be given to an issue on a board, or null when it may. */
export function typeRefusal(
  type: Pick<IssueTypeLike, 'id' | 'archived'> | undefined,
  boardTypeIds: readonly string[],
): 'unknown' | 'archived' | 'not_on_board' | null {
  if (!type) return 'unknown';
  if (type.archived) return 'archived';
  return boardTakesType(boardTypeIds, type.id) ? null : 'not_on_board';
}

/**
 * Whether one of a board's fields applies to an issue of a type: a field
 * naming no types applies to every issue, and an issue with no type sees
 * every field, as it did before types.
 */
export function fieldAppliesTo(
  field: { typeIds?: readonly string[] },
  typeId: string | null | undefined,
): boolean {
  const only = field.typeIds ?? [];
  return only.length === 0 || !typeId || only.includes(typeId);
}

/** Only the fields that apply to an issue of this type, in the order given. */
export function fieldsForType<T extends { typeIds?: readonly string[] }>(
  fields: readonly T[],
  typeId: string | null | undefined,
): T[] {
  return fields.filter((field) => fieldAppliesTo(field, typeId));
}

/**
 * The order asked for, when it names every one of the workspace's types
 * once and nothing else; null for a list made before one was added.
 */
export function orderedTypeIds(
  wanted: readonly string[],
  known: readonly string[],
): string[] | null {
  const ids = wanted.map((id) => id.toLowerCase());
  const have = new Set(known);
  if (ids.length !== have.size || new Set(ids).size !== ids.length) return null;
  return ids.every((id) => have.has(id)) ? ids : null;
}

/** How many more types an import may make, with `inUse` types not archived already. */
export function roomForTypes(inUse: number, kept: number): number {
  return Math.max(0, Math.min(ISSUE_TYPES_MAX - inUse, ISSUE_TYPES_KEPT_MAX - kept));
}

/** What a type's starting template gives a new issue of that type. */
export type TypeTemplateStart = { description: string | null; priority: IssuePriority };

/**
 * A new issue filled from its type's starting template: the template's
 * description when none was written, and its priority when none was
 * chosen. Whatever the person gave is kept.
 */
export function fromTypeTemplate<T extends { description?: string; priority: IssuePriority }>(
  input: T,
  start: TypeTemplateStart | null,
): T {
  if (!start) return input;
  const description = input.description?.trim() ? input.description : start.description;
  return {
    ...input,
    ...(description ? { description } : {}),
    priority: input.priority === 'NONE' ? start.priority : input.priority,
  };
}

/**
 * Every type's id in order after one in use moves up (-1) or down (+1)
 * among those in use; archived ones keep their places after them. The
 * same order when it cannot move that way.
 */
export function movedTypeOrder<T extends IssueTypeLike>(
  types: readonly T[],
  id: string,
  by: -1 | 1,
): string[] {
  const inUse = typesInOrder(types.filter((type) => !type.archived));
  const archived = typesInOrder(types.filter((type) => type.archived));
  const from = inUse.findIndex((type) => type.id === id);
  const to = from + by;
  if (from >= 0 && to >= 0 && to < inUse.length) {
    const moved = [...inUse];
    [moved[from], moved[to]] = [moved[to]!, moved[from]!];
    return [...moved, ...archived].map((type) => type.id);
  }
  return [...inUse, ...archived].map((type) => type.id);
}
