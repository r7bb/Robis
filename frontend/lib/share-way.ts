/**
 * Sharing a link: handed to the phone's own share sheet (messages, mail,
 * whatever is installed) where there is one and a finger is the pointer,
 * copied otherwise, which is what a desktop's share sheet would do less well.
 */
export function shareWay(device: { canShare: boolean; coarsePointer: boolean }): 'share' | 'copy' {
  return device.canShare && device.coarsePointer ? 'share' : 'copy';
}

/** After the share sheet failed: put away by the person says nothing; anything else falls back to copying. */
export function afterShareFailed(error: unknown): 'quiet' | 'copy' {
  return error instanceof DOMException && error.name === 'AbortError' ? 'quiet' : 'copy';
}

/** What a share button says: Share or Copy link, then how a copy went for a moment. */
export function shareLabel(
  said: 'copied' | 'failed' | null,
  way: 'share' | 'copy',
  copied = 'Copied',
): string {
  if (said === 'copied') return copied;
  if (said === 'failed') return 'Could not copy';
  return way === 'share' ? 'Share' : 'Copy link';
}
