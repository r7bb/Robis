/** What the chat panel can do for a room from its menu; null where it cannot. */
export type RoomActs = {
  open: () => void;
  markRead: (() => void) | null;
  mute: ((on: boolean) => void) | null;
  /** Settles once the link is on the clipboard, or could not be put there. */
  copyLink: (() => Promise<unknown>) | null;
};

export type RoomChoice = { label: string; run: () => unknown; done?: string; failed?: string };

/**
 * A chat room's menu on a right click in the room list: open it (unless
 * you are in it), mark it read (when messages wait there), mute or unmute
 * it, and copy its link.
 */
export function roomChoices(
  room: { waiting: number; muted: boolean; here: boolean },
  acts: RoomActs,
): RoomChoice[] {
  const { markRead, mute, copyLink } = acts;
  return [
    ...(room.here ? [] : [{ label: 'Open', run: acts.open }]),
    ...(markRead && room.waiting > 0 ? [{ label: 'Mark read', run: markRead }] : []),
    ...(mute ? [{ label: room.muted ? 'Unmute' : 'Mute', run: () => mute(!room.muted) }] : []),
    ...(copyLink
      ? [{ label: 'Copy link', run: copyLink, done: 'Link copied', failed: 'Could not copy' }]
      : []),
  ];
}
