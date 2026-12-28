import { FIRST_WEEK_SHOWN_DAYS, type Holdings } from '@robis/shared';

/**
 * Handing on what someone holds before they leave, the pure parts: who may
 * take it, what each choice sends, and whether anything was chosen at all.
 * Every piece starts as it is; nothing is required.
 */

/** Leave it as it is, give it to nobody, or a teammate's id. */
export const KEEP = 'keep';
export const NOBODY = 'nobody';
export type Choice = typeof KEEP | typeof NOBODY | (string & {});

export type HoldingKind = 'issues' | 'decisions' | 'meetings';
export const HOLDING_KINDS: readonly HoldingKind[] = ['issues', 'decisions', 'meetings'];

/** Each piece's choice, by kind and id; a piece not named stays as it is. */
export type Choices = Readonly<Record<HoldingKind, Readonly<Record<string, Choice>>>>;

export const NO_CHOICES: Choices = { issues: {}, decisions: {}, meetings: {} };

type Person = { userId: string; name: string; kind: string };

/** Who may take something on: the people here other than the one leaving, by name. */
export function teammatesOf(members: readonly Person[], leavingId: string) {
  return members
    .filter((member) => member.kind === 'human' && member.userId !== leavingId)
    .map(({ userId, name }) => ({ userId, name }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** The same choice for every piece held: Give everything to. */
export function chooseAll(holdings: Holdings, choice: Choice): Choices {
  const all = (items: readonly { id: string }[]) =>
    Object.fromEntries(items.map((item) => [item.id, choice]));
  return {
    issues: all(holdings.issues),
    decisions: all(holdings.decisions),
    meetings: all(holdings.meetings),
  };
}

/** One piece's choice changed, the rest kept. */
export function choose(choices: Choices, kind: HoldingKind, id: string, choice: Choice): Choices {
  return { ...choices, [kind]: { ...choices[kind], [id]: choice } };
}

const handOnList = (chosen: Readonly<Record<string, Choice>>) =>
  Object.entries(chosen)
    .filter(([, choice]) => choice !== KEEP)
    .map(([id, choice]) => ({ id, to: choice === NOBODY ? null : choice }));

/** What the handover sends: every piece not kept as it is, and the note if there is one. */
export function handoverBody(choices: Choices, note: string) {
  const trimmed = note.trim();
  return {
    issues: handOnList(choices.issues),
    decisions: handOnList(choices.decisions),
    meetings: handOnList(choices.meetings),
    ...(trimmed ? { note: trimmed } : {}),
  };
}

/** Whether there is anything to send at all, or leaving can go straight ahead. */
export function handsAnythingOn(body: ReturnType<typeof handoverBody>): boolean {
  return (
    body.issues.length + body.decisions.length + body.meetings.length > 0 || body.note !== undefined
  );
}

/** How many pieces they hold, of every kind. */
export const heldCount = (holdings: Holdings) =>
  holdings.issues.length + holdings.decisions.length + holdings.meetings.length;

const DAY_MS = 86_400_000;

/** Whether someone joined within the days Home offers the catch-up. */
export function joinedRecently(joinedAt: string | Date | undefined, now: Date): boolean {
  if (!joinedAt) return false;
  const age = now.getTime() - new Date(joinedAt).getTime();
  return age >= 0 && age < FIRST_WEEK_SHOWN_DAYS * DAY_MS;
}
