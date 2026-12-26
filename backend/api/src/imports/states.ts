import { boardStates, holdLock, type Tx } from '@robis/database';
import { BOARD_STATES_MAX, type IssueStatus, LABEL_COLOURS } from '@robis/shared';
import { and, count, eq, max } from 'drizzle-orm';
import type { ImportedIssue } from './model.ts';

/**
 * The board's own statuses imported issues go into (a Robis export keeps
 * them by name): matched by name, ignoring case, inside the same category,
 * and made where the board has none of that name, while it has room for
 * them. One it cannot have (the name taken in another category, or the
 * board full) leaves its issues in their category's own status. An import
 * from a tracker only matches: its statuses join the board's of the same
 * name and are never made.
 */

/** Where an imported issue's status is found: its category and its name, lower case. */
export const stateKey = (category: IssueStatus, name: string) =>
  `${category}:${name.trim().toLowerCase()}`;

export async function importStateIds(
  tx: Tx,
  at: { workspaceId: string; projectId: string },
  wanted: readonly ImportedIssue[],
  /** Whether a status the board lacks is made (a Robis export), or only matched (a tracker). */
  { make = true }: { make?: boolean } = {},
): Promise<Map<string, string>> {
  const asked = new Map<string, { category: IssueStatus; name: string; colour: string | null }>();
  for (const issue of wanted) {
    if (!issue.state) continue;
    const name = issue.state.name.trim();
    const key = stateKey(issue.status, name);
    if (name && !asked.has(key)) {
      asked.set(key, { category: issue.status, name, colour: issue.state.colour });
    }
  }
  if (asked.size === 0) return new Map();
  // The same lock the board's own changes take, so the count holds.
  await holdLock(tx, `board-states:${at.projectId}`);
  const have = await tx
    .select({ id: boardStates.id, category: boardStates.category, name: boardStates.name })
    .from(boardStates)
    .where(
      and(eq(boardStates.workspaceId, at.workspaceId), eq(boardStates.projectId, at.projectId)),
    );
  const ids = new Map(have.map((state) => [stateKey(state.category, state.name), state.id]));
  const taken = new Set(have.map((state) => state.name.toLowerCase()));
  const [{ n } = { n: 0 }] = await tx
    .select({ n: count() })
    .from(boardStates)
    .where(eq(boardStates.projectId, at.projectId));
  let room = make ? BOARD_STATES_MAX - n : 0;
  let made = 0;
  for (const [key, state] of asked) {
    if (ids.has(key) || taken.has(state.name.toLowerCase()) || room <= 0) continue;
    const [{ last } = { last: null }] = await tx
      .select({ last: max(boardStates.position) })
      .from(boardStates)
      .where(
        and(eq(boardStates.projectId, at.projectId), eq(boardStates.category, state.category)),
      );
    const colour =
      LABEL_COLOURS.find((c) => c === state.colour) ?? LABEL_COLOURS[made % LABEL_COLOURS.length]!;
    const [row] = await tx
      .insert(boardStates)
      .values({
        workspaceId: at.workspaceId,
        projectId: at.projectId,
        category: state.category,
        name: state.name,
        colour,
        position: last === null ? 0 : last + 1,
      })
      .returning({ id: boardStates.id });
    ids.set(key, row!.id);
    taken.add(state.name.toLowerCase());
    room -= 1;
    made += 1;
  }
  return ids;
}
