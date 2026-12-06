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
