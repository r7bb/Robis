/** Sharing an issue: its link, and whether to hand it to the phone's share sheet or copy it. */

/** The issue's own page, on the address the app is served from. */
export function issueLink(origin: string, workspaceId: string, issueId: string): string {
  return `${origin}/workspaces/${encodeURIComponent(workspaceId)}/issues/${encodeURIComponent(issueId)}`;
}

/**
 * The phone's share sheet where there is one and a finger is the pointer;
 * copied otherwise, which is what a desktop's share sheet would do less well.
 */
export function shareWay(device: { canShare: boolean; coarsePointer: boolean }): 'share' | 'copy' {
  return device.canShare && device.coarsePointer ? 'share' : 'copy';
}

/**
 * The issue as a Markdown link, `[WEB-12 Fix the login](https://…)`, for a
 * doc, a pull request or a chat that renders Markdown. Brackets and
 * backslashes in the title are escaped so they cannot end the link early.
 */
export function markdownLink(issueKey: string, title: string, url: string): string {
  const text = `${issueKey} ${title}`.replace(/[\\[\]]/g, (c) => `\\${c}`).replace(/\s+/g, ' ');
  return `[${text.trim()}](${url.replace(/[()]/g, encodeURIComponent)})`;
}

/** A comment's own address: its issue's page, opened at the comment. */
export function commentLink(
  origin: string,
  workspaceId: string,
  issueId: string,
  commentId: string,
): string {
  return `${issueLink(origin, workspaceId, issueId)}#comment-${encodeURIComponent(commentId)}`;
}
