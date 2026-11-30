/**
 * Which new issues wait in a project's triage inbox.
 *
 * Only where the project has triage on, and then only work that arrives from
 * outside the team's own planning: filed with a token (a person's script or an
 * agent's), by an agent however it reached the API, or sent with `triage`, as
 * something shared to Robis is. A member filing from the board, a template, a
 * repeat, an import, a starter issue and Sapha (which files as the person) all
 * go straight onto the board, as they always have.
 */
export function goesToTriage(
  project: { triageEnabled: boolean },
  from: { kind: string; viaToken: boolean; asked: boolean },
): boolean {
  if (!project.triageEnabled) return false;
  return from.viaToken || from.kind === 'agent' || from.asked;
}

/** Only a person decides what happens to work in triage; an agent may read the inbox. */
export const decidesTriage = (user: { kind: string }) => user.kind === 'human';
