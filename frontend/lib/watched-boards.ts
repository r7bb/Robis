/**
 * The boards you watch, as the account page lists them, narrowed to one
 * workspace: the ids the sidebar marks as watched.
 */

/** The query key of your list of watched boards, shared by all who read it. */
export const BOARD_WATCHES_KEY = ['board-watches'] as const;

export function watchedIn(
  boards: readonly { workspaceId: string; projectId: string }[] | undefined,
  workspaceId: string,
): ReadonlySet<string> {
  return new Set(
    (boards ?? []).filter((b) => b.workspaceId === workspaceId).map((b) => b.projectId),
  );
}
