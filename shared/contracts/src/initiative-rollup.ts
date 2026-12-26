import type { ProjectUpdateHealth } from './http/project-updates.ts';

/**
 * An initiative's numbers, added up from its boards': how many boards, how
 * many of their issues are closed out of all, and how many boards last said
 * they were on track, at risk or off track, or said nothing lately. The
 * API works these out for every initiative from two lists it reads at once.
 */

/** One board's own numbers. */
export type BoardStanding = {
  issuesTotal: number;
  issuesClosed: number;
  health: ProjectUpdateHealth | null;
};

export type HealthCounts = Record<ProjectUpdateHealth | 'none', number>;

export type InitiativeRollUp = {
  projectCount: number;
  issuesTotal: number;
  issuesClosed: number;
  health: HealthCounts;
};

/** Nothing yet: no boards, no issues, no health. */
export function emptyRollUp(): InitiativeRollUp {
  return {
    projectCount: 0,
    issuesTotal: 0,
    issuesClosed: 0,
    health: { on_track: 0, at_risk: 0, off_track: 0, none: 0 },
  };
}

/** A board with no issues and no recent update, for one missing from the standings. */
const UNKNOWN_BOARD: BoardStanding = { issuesTotal: 0, issuesClosed: 0, health: null };

/**
 * Each initiative's roll-up, by id, from its links to boards and each
 * board's standing. A board linked twice to one initiative counts once; a
 * board with no standing counts as empty with no health. Every id in
 * `initiativeIds` is in the answer, with nothing in it if it has no boards.
 */
export function rollUpInitiatives(
  initiativeIds: readonly string[],
  links: readonly { initiativeId: string; projectId: string }[],
  standings: ReadonlyMap<string, BoardStanding>,
): Map<string, InitiativeRollUp> {
  const boardsOf = new Map<string, Set<string>>(initiativeIds.map((id) => [id, new Set()]));
  for (const link of links) boardsOf.get(link.initiativeId)?.add(link.projectId);
  return new Map(
    [...boardsOf].map(([id, boards]) => [
      id,
      [...boards].reduce(
        (sum, projectId) => addBoard(sum, standings.get(projectId) ?? UNKNOWN_BOARD),
        emptyRollUp(),
      ),
    ]),
  );
}

function addBoard(sum: InitiativeRollUp, board: BoardStanding): InitiativeRollUp {
  const said = board.health ?? 'none';
  return {
    projectCount: sum.projectCount + 1,
    issuesTotal: sum.issuesTotal + board.issuesTotal,
    issuesClosed: sum.issuesClosed + board.issuesClosed,
    health: { ...sum.health, [said]: sum.health[said] + 1 },
  };
}
