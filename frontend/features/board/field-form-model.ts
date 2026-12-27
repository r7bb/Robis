import {
  type BoardFieldKind,
  CHOICE_FIELD_KINDS,
  type FieldOption,
  LABEL_COLOURS,
  type LabelColour,
} from '@robis/shared';

/**
 * A board field's settings as its form holds them, and what the form sends:
 * every setting when it is added, only those changed when it is changed.
 * Bounds are typed as text, so a half-written number is never lost; one
 * that does not read as a number is said, not sent. No React here.
 */

export type ChoiceDraft = { id?: string; name: string; colour: LabelColour };

export type FieldDraft = {
  name: string;
  kind: BoardFieldKind;
  description: string;
  options: ChoiceDraft[];
  min: string;
  max: string;
  required: boolean;
  onCard: boolean;
  /** The issue types it is only for; none for every issue. */
  typeIds: string[];
};

/** A field as it is kept, as far as its form reads it. */
export type FieldShape = {
  name: string;
  kind: BoardFieldKind;
  description: string | null;
  options: readonly FieldOption[];
  min: number | null;
  max: number | null;
  required: boolean;
  onCard: boolean;
  typeIds?: readonly string[];
};

export const offersChoices = (kind: BoardFieldKind) => CHOICE_FIELD_KINDS.includes(kind);

/** A new field's form: text, nothing else set. */
export function blankDraft(): FieldDraft {
  return {
    name: '',
    kind: 'text',
    description: '',
    options: [],
    min: '',
    max: '',
    required: false,
    onCard: false,
    typeIds: [],
  };
}

/** A kept field as its form starts. */
export function draftOf(field: FieldShape): FieldDraft {
  return {
    name: field.name,
    kind: field.kind,
    description: field.description ?? '',
    options: field.options.map((o) => ({ id: o.id, name: o.name, colour: o.colour })),
    min: field.min === null ? '' : String(field.min),
    max: field.max === null ? '' : String(field.max),
    required: field.required,
    onCard: field.onCard,
    typeIds: [...(field.typeIds ?? [])],
  };
}

/** The next choice to add: unnamed, in the next colour along. */
export function nextChoice(options: readonly ChoiceDraft[]): ChoiceDraft {
  return { name: '', colour: LABEL_COLOURS[options.length % LABEL_COLOURS.length]! };
}

/** A bound as typed: null for none, a number, or `false` for one that does not read. */
function bound(text: string): number | null | false {
  const trimmed = text.trim();
  if (trimmed === '') return null;
  const value = Number(trimmed);
  return Number.isFinite(value) ? value : false;
}

export type DraftProblem = 'name' | 'bounds' | 'choiceName';

/** What stops the form being sent, or null when it may be. */
export function draftProblem(draft: FieldDraft): DraftProblem | null {
  if (!draft.name.trim()) return 'name';
  if (offersChoices(draft.kind) && draft.options.some((o) => !o.name.trim())) return 'choiceName';
  if (draft.kind !== 'number') return null;
  const min = bound(draft.min);
  const max = bound(draft.max);
  if (min === false || max === false) return 'bounds';
  return min !== null && max !== null && min > max ? 'bounds' : null;
}

/** The settings a draft says, as the API takes them. */
function settingsOf(draft: FieldDraft) {
  const min = bound(draft.min);
  const max = bound(draft.max);
  const number = draft.kind === 'number';
  return {
    name: draft.name.trim(),
    description: draft.description.trim() || null,
    options: offersChoices(draft.kind)
      ? draft.options.map((o) => ({
          ...(o.id ? { id: o.id } : {}),
          name: o.name.trim(),
          colour: o.colour,
        }))
      : [],
    min: number && min !== false ? min : null,
    max: number && max !== false ? max : null,
    required: draft.required,
    onCard: draft.onCard,
  };
}

/** A new field, to send: only for some types when it says so. */
export function createBody(draft: FieldDraft) {
  return {
    kind: draft.kind,
    ...settingsOf(draft),
    ...(draft.typeIds.length > 0 ? { typeIds: draft.typeIds } : {}),
  };
}

type Settings = ReturnType<typeof settingsOf> & { typeIds: string[] };

/** The same types, whatever their order. */
const sameTypes = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((id) => b.includes(id));

/** Only what changed, to send; empty when nothing did. */
export function updateBody(field: FieldShape, draft: FieldDraft): Partial<Settings> {
  const next = settingsOf(draft);
  const before = settingsOf(draftOf(field));
  const changed = Object.fromEntries(
    Object.entries(next).filter(
      ([key, value]) =>
        JSON.stringify(value) !== JSON.stringify(before[key as keyof typeof before]),
    ),
  ) as Partial<Settings>;
  return sameTypes(field.typeIds ?? [], draft.typeIds)
    ? changed
    : { ...changed, typeIds: draft.typeIds };
}

/** The draft with a type ticked or not. */
export function withType(draft: FieldDraft, typeId: string, on: boolean): FieldDraft {
  const rest = draft.typeIds.filter((id) => id !== typeId);
  return { ...draft, typeIds: on ? [...rest, typeId] : rest };
}
