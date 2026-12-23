'use client';

import { contracts } from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useRef, useState } from 'react';
import { call } from '../../lib/api.ts';
import { placeBefore } from './chat-place.ts';
import type { RoomReader } from './receipts.ts';
import type { ChatMessage } from './types.ts';

/** Other rooms are counted again this often: their messages are not pushed to this tab. */
const UNREAD_POLL_MS = 30_000;
const DAY_MS = 86_400_000;

function useRoomReads(workspaceId: string) {
  return useQuery({
    queryKey: ['channel-reads', workspaceId],
    queryFn: () => call(contracts['channels.unread'], { params: { workspaceId } }),
    refetchInterval: UNREAD_POLL_MS,
  });
}

/** Each room's unread count, by room id; a room you muted waits for nobody, so counts none. */
export function useUnread(workspaceId: string): ReadonlyMap<string, number> {
  const reads = useRoomReads(workspaceId);
  return new Map(
    (reads.data?.rooms ?? []).map((room) => [room.channelId, room.muted ? 0 : room.unread]),
  );
}

/** The rooms you muted, by id. */
export function useMutedRooms(workspaceId: string): ReadonlySet<string> {
  const reads = useRoomReads(workspaceId);
  return new Set(
    (reads.data?.rooms ?? []).filter((room) => room.muted).map((room) => room.channelId),
  );
}

/** Mute the room for yourself, or unmute it; the counts are read again after. */
export function useMuteRoom(workspaceId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ channelId, mute }: { channelId: string; mute: boolean }) =>
      call(contracts[mute ? 'channels.mute' : 'channels.unmute'], {
        params: { workspaceId, channelId },
      }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['channel-reads', workspaceId] }),
  });
}

/**
 * Where "New" goes in the open room: how far you had read when you opened
 * it, held while you stay, and the room marked read while it is in view
 * (on opening, and as messages arrive with the tab showing). Marked unread
 * from a message, "New" moves to it and the room is left unread until you
 * go to another room.
 */
export function useReadPlace(
  workspaceId: string,
  channelId: string | null,
  newestId: string | undefined,
): { since: string | null; markUnreadFrom: (message: ChatMessage) => void } {
  const queryClient = useQueryClient();
  const [since, setSince] = useState<{ channelId: string; at: string | null } | null>(null);
  const held = useRef<string | null>(null);
  // The room marked unread here: not marked read again while it stays open.
  const leftUnread = useRef<string | null>(null);
  const recount = () => queryClient.invalidateQueries({ queryKey: ['channel-reads', workspaceId] });
  // The last mark read on its way, so a mark unread is never overtaken by it.
  const marking = useRef<Promise<unknown>>(Promise.resolve());
  const mark = useMutation({
    mutationFn: (id: string) => {
      const sent = call(contracts['channels.markRead'], { params: { workspaceId, channelId: id } });
      marking.current = sent.catch(() => undefined);
      return sent;
    },
    onSuccess: recount,
  });
  const unmark = useMutation({
    mutationFn: async (message: ChatMessage) => {
      await marking.current;
      return call(contracts['channels.markUnread'], {
        params: { workspaceId, channelId: message.channelId },
        body: { messageId: message.id },
      });
    },
    onSuccess: recount,
    // Not kept: "New" is taken down and the room is marked read again as it would have been.
    onError: (_error, message) => {
      leftUnread.current = null;
      setSince({ channelId: message.channelId, at: null });
    },
  });

  const { mutate: unmarkFrom } = unmark;
  const markUnreadFrom = useCallback(
    (message: ChatMessage) => {
      leftUnread.current = message.channelId;
      setSince({ channelId: message.channelId, at: placeBefore(message.createdAt) });
      unmarkFrom(message);
    },
    [unmarkFrom],
  );

  // The place as it was on opening, read once per room.
  useEffect(() => {
    if (!channelId || held.current === channelId) return;
    held.current = channelId;
    leftUnread.current = null;
    void call(contracts['channels.unread'], { params: { workspaceId } }).then(({ rooms }) => {
      const room = rooms.find((r) => r.channelId === channelId);
      // Never read: the last day counts as new, as the count does.
      const neverRead = new Date(Date.now() - DAY_MS).toISOString();
      // Marked unread while this was asked: that place stands.
      if (leftUnread.current === channelId) return;
      setSince({ channelId, at: room && room.unread > 0 ? (room.lastReadAt ?? neverRead) : null });
    });
  }, [workspaceId, channelId]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: marked on opening and on each newest message, not on every render of the mutation.
  useEffect(() => {
    if (!channelId || !newestId) return;
    const markIfShown = () => {
      if (leftUnread.current === channelId) return;
      if (document.visibilityState === 'visible') mark.mutate(channelId);
    };
    markIfShown();
    document.addEventListener('visibilitychange', markIfShown);
    return () => document.removeEventListener('visibilitychange', markIfShown);
  }, [channelId, newestId]);

  return { since: since && since.channelId === channelId ? since.at : null, markUnreadFrom };
}

/** Mark these rooms read at once, as opening each would, then count again. */
export function useMarkAllRead(workspaceId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (channelIds: readonly string[]) =>
      Promise.all(
        channelIds.map((channelId) =>
          call(contracts['channels.markRead'], { params: { workspaceId, channelId } }),
        ),
      ),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['channel-reads', workspaceId] }),
  });
}

/** Read receipts are asked again this often while the room is open and the tab shown. */
const READERS_POLL_MS = 15_000;
/** About how long a message takes to be marked read by someone with the room open. */
const READ_SETTLES_MS = 2500;

/**
 * How far each other member has read the open room, for the ticks and the
 * "Read by" under your newest message. Asked again as messages come in and
 * every few seconds while the tab is shown: a read sends no live event.
 */
export function useRoomReaders(
  workspaceId: string,
  channelId: string | null,
  newestId: string | undefined,
): readonly RoomReader[] {
  const queryClient = useQueryClient();
  const readers = useQuery({
    queryKey: ['channel-readers', workspaceId, channelId],
    enabled: channelId !== null,
    queryFn: () =>
      call(contracts['channels.readers'], {
        params: { workspaceId, channelId: channelId as string },
      }),
    refetchInterval: READERS_POLL_MS,
  });
  // Asked again when the newest message changes, and once more a moment
  // later: whoever has the room open marks it read as it arrives there.
  useEffect(() => {
    if (!channelId || !newestId) return;
    const askAgain = () =>
      void queryClient.invalidateQueries({ queryKey: ['channel-readers', workspaceId, channelId] });
    askAgain();
    const later = setTimeout(askAgain, READ_SETTLES_MS);
    return () => clearTimeout(later);
  }, [queryClient, workspaceId, channelId, newestId]);
  return readers.data?.readers ?? NO_READERS;
}

const NO_READERS: readonly RoomReader[] = [];
