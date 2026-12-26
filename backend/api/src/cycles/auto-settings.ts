import {
  cycles,
  type Database,
  type Executor,
  type projects,
  publishEvent,
  type Tx,
} from '@robis/database';
import { canonicalZone, firstFreeDay } from '@robis/shared';
import { eq } from 'drizzle-orm';
import { boardToday, makeAutoCycles } from './auto.ts';

/** The board settings that make up its automatic cycles. */
const CYCLE_KEYS = [
  'cycleWeeks',
  'cycleCooldownDays',
  'cycleStartsOn',
  'cyclesAhead',
  'cycleAutoRollover',
  'cycleTimeZone',
] as const;

type CycleSettings = {
  cycleWeeks?: number | null;
  cycleCooldownDays?: number;
  cycleStartsOn?: string;
  cyclesAhead?: number;
  cycleAutoRollover?: boolean;
  cycleTimeZone?: string;
};

/** Whether a change to a board touches its automatic cycles. */
export function touchesCycles(input: object): boolean {
  return CYCLE_KEYS.some((key) => Object.hasOwn(input, key));
}

type Saved = CycleSettings & { cyclesAutoSince?: Date | null };

/**
 * When automatic cycles were turned on, as this change leaves it: now when
 * it turns them on, cleared when it turns them off, else as it was. Only a
 * cycle ending on or after that day has its work moved on by itself.
 */
function sinceFor(
  before: Pick<typeof projects.$inferSelect, 'cycleWeeks'>,
  input: CycleSettings,
  now: Date,
): Pick<Saved, 'cyclesAutoSince'> {
  if (input.cycleWeeks === null) return { cyclesAutoSince: null };
  if (input.cycleWeeks !== undefined && before.cycleWeeks === null) return { cyclesAutoSince: now };
  return {};
}

/**
 * The automatic-cycle part of a change to a board, as it is saved: the zone
 * in its canonical spelling, when they were turned on, and, when they are
 * turned on with no first day ever chosen, the first day no cycle covers on
 * that zone's calendar, so the first automatic cycle starts after any
 * planned by hand.
 */
export async function cycleSettingsFor(
  db: Executor,
  before: Pick<
    typeof projects.$inferSelect,
    'id' | 'cycleWeeks' | 'cycleStartsOn' | 'cycleTimeZone'
  >,
  input: CycleSettings,
  now: Date,
): Promise<Saved> {
  const timeZone =
    input.cycleTimeZone === undefined ? undefined : (canonicalZone(input.cycleTimeZone) ?? 'UTC');
  // Only these keys: the rest of the change is the route's to shape.
  const given = Object.fromEntries(
    CYCLE_KEYS.filter((key) => input[key] !== undefined).map((key) => [key, input[key]]),
  ) as CycleSettings;
  const settings = {
    ...given,
    ...(timeZone ? { cycleTimeZone: timeZone } : {}),
    ...sinceFor(before, input, now),
  };
  if (!input.cycleWeeks || input.cycleStartsOn || before.cycleStartsOn) return settings;

  const planned = await db
    .select({ endsOn: cycles.endsOn })
    .from(cycles)
    .where(eq(cycles.projectId, before.id));
  const today = boardToday(timeZone ?? before.cycleTimeZone, now);
  return { ...settings, cycleStartsOn: firstFreeDay(planned, today) };
}

/**
 * Automatic cycles turned on or changed: the ones missing are made in the
 * same change, so the board shows them at once, as Robis's own. Returns how
 * many were made.
 */
export async function cyclesMadeOnSave(
  tx: Tx,
  requestId: string,
  input: object,
  saved: Pick<typeof projects.$inferSelect, 'id' | 'cycleWeeks'>,
  now: Date,
): Promise<number> {
  if (!touchesCycles(input) || saved.cycleWeeks === null) return 0;
  return makeAutoCycles(tx, { id: null, kind: 'system', requestId }, saved.id, now);
}

/**
 * Open boards read their cycles again. The change is committed, so a
 * publish that fails is logged rather than answered as a failure.
 */
export async function tellBoardOfCycles(
  db: Database,
  log: { warn: (fields: object, message: string) => void },
  event: { workspaceId: string; projectId: string; actorId: string | null },
) {
  try {
    await publishEvent(db, { type: 'cycle.changed', ...event });
  } catch (error) {
    log.warn({ err: error, projectId: event.projectId }, 'automatic cycles: board event not sent');
  }
}
