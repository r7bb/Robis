/**
 * Issues opened lately, per workspace, kept on this device only, so the
 * palette can offer them before anything is typed. Only what an issue's
 * page already showed this person is kept: its id, key and title.
 */

export type RecentIssue = { id: string; key: string; title: string };

/** How many are kept: enough to jump back, few enough to read at a glance. */
export const RECENT_KEPT = 8;

/** The list with `issue` at the front, once, the oldest dropped past `RECENT_KEPT`. */
export function withVisit(list: readonly RecentIssue[], issue: RecentIssue): RecentIssue[] {
  const entry = { id: issue.id, key: issue.key, title: issue.title };
  return [entry, ...list.filter((item) => item.id !== issue.id)].slice(0, RECENT_KEPT);
}

const storageKey = (workspaceId: string) => `robis:recent-issues:${workspaceId}`;

/** What is kept for this workspace; nothing if storage is blocked or holds something else. */
export function recentIssues(workspaceId: string): RecentIssue[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(storageKey(workspaceId)) ?? '[]');
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is RecentIssue =>
          typeof item?.id === 'string' &&
          typeof item?.key === 'string' &&
          typeof item?.title === 'string',
      )
      .slice(0, RECENT_KEPT);
  } catch {
    return [];
  }
}

/** Note that `issue` was opened here. */
export function noteVisit(workspaceId: string, issue: RecentIssue) {
  try {
    localStorage.setItem(
      storageKey(workspaceId),
      JSON.stringify(withVisit(recentIssues(workspaceId), issue)),
    );
  } catch {
    // A private window or blocked storage: the palette simply has no Recent group.
  }
}

/** Forget an issue (deleted), so the palette does not offer a page that is gone. */
export function forgetVisit(workspaceId: string, issueId: string) {
  try {
    const kept = recentIssues(workspaceId).filter((item) => item.id !== issueId);
    localStorage.setItem(storageKey(workspaceId), JSON.stringify(kept));
  } catch {
    // As above: nothing kept, nothing to forget.
  }
}
