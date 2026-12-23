/**
 * Unsent words, kept on the device so a reload or a wander to another page
 * does not lose them, as Slack keeps a channel's half-written message.
 *
 * Kept through the sync engine's snapshots, so they are stamped with whose
 * device it is and go on sign-out like everything else kept offline: a
 * shared computer never shows one person's draft to the next.
 */

/** A draft not touched in this long is old news, not something to finish. */
export const DRAFT_KEPT_FOR_MS = 14 * 24 * 60 * 60 * 1000;

/** How long typing pauses before the words are written down. */
export const DRAFT_SAVE_DELAY_MS = 400;

export type KeptDraft = { text: string; at: number };

/** Said on the window when a box's draft is written down, with the box's name. */
export const DRAFT_KEPT = 'robis:draft-kept';

/** A chat room's box, named the one way the composer and the room list both use. */
export function chatDraftBox(channelId: string): string {
  return `chat:${channelId}`;
}

/** An issue's comment box, named the one way the thread and the board both use. */
export function commentDraftBox(issueId: string): string {
  return `comment:${issueId}`;
}

/** A space's new-thread boxes: the title and the details are kept apart. */
export function threadDraftBoxes(spaceId: string): { title: string; body: string } {
  return { title: `thread-title:${spaceId}`, body: `thread:${spaceId}` };
}

/** A thread's reply box, or the box under one reply when answering it. */
export function replyDraftBox(threadId: string, parentId?: string): string {
  return parentId ? `reply:${threadId}:${parentId}` : `reply:${threadId}`;
}

/** The reply box under one inbox entry, kept apart from the box where the answer will go. */
export function inboxReplyDraftBox(notificationId: string): string {
  return `inbox-reply:${notificationId}`;
}

/** The snapshot key for one box's draft. */
export function draftKey(box: string): string {
  return `draft:${box}`;
}

/** What to keep for these words: nothing for an empty or blank box. */
export function draftToKeep(text: string, now: number): KeptDraft | null {
  return text.trim() ? { text, at: now } : null;
}

/** The words to put back, if what was kept is a real, recent draft. */
export function draftToRestore(kept: unknown, now: number): string | null {
  if (!kept || typeof kept !== 'object') return null;
  const { text, at } = kept as Partial<KeptDraft>;
  if (typeof text !== 'string' || typeof at !== 'number' || !text.trim()) return null;
  if (now - at > DRAFT_KEPT_FOR_MS) return null;
  return text;
}

/**
 * Run `write` as the page is left: a reload or a closed tab (pagehide), or
 * a phone putting the browser away (hidden), which may be the last chance
 * before it is closed. Words typed within the save delay would otherwise
 * be lost, and a box just emptied would come back with its old draft.
 * Returns the way to stop listening.
 */
export function whenLeaving(
  win: EventTarget,
  doc: EventTarget & { visibilityState: string },
  write: () => void,
): () => void {
  const onHidden = () => {
    if (doc.visibilityState === 'hidden') write();
  };
  win.addEventListener('pagehide', write);
  doc.addEventListener('visibilitychange', onHidden);
  return () => {
    win.removeEventListener('pagehide', write);
    doc.removeEventListener('visibilitychange', onHidden);
  };
}
