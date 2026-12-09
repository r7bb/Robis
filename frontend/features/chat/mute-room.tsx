'use client';

import { useMutedRooms, useMuteRoom } from './use-reads.ts';

/**
 * Mute the open room, as Slack has it: yours alone. Its messages stop
 * counting as waiting (the room list, the next unread room), and a mention
 * there still tells you. Pressed again, it is heard as before.
 */
export function MuteRoom({
  workspaceId,
  channelId,
}: {
  workspaceId: string;
  channelId: string | null;
}) {
  const muted = useMutedRooms(workspaceId);
  const toggle = useMuteRoom(workspaceId);
  if (!channelId) return null;
  const on = muted.has(channelId);
  return (
    <button
      type="button"
      aria-pressed={on}
      disabled={toggle.isPending}
      onClick={() => toggle.mutate({ channelId, mute: !on })}
      title={
        on
          ? 'Muted: its messages do not count as waiting; a mention still tells you'
          : 'Mute this room: its messages stop counting as waiting'
      }
      className={`shrink-0 rounded-md px-1.5 py-1 text-xs transition-colors hover:bg-surface hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft disabled:opacity-50 ${
        on ? 'text-accent-soft' : 'text-muted'
      }`}
    >
      {on ? 'Muted' : 'Mute'}
    </button>
  );
}
