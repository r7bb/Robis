'use client';

import { contracts, type MessageReaction } from '@robis/shared';
import {
  type InfiniteData,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { useEffect } from 'react';
import { call } from '../../lib/api.ts';
import { sendImage } from '../../lib/upload.ts';
import { type RoomReader, withSentMessage } from '../chat/receipts.ts';
import { uploadable } from '../issues/attachments.tsx';
import { type DirectPage, directKeys } from './direct-model.ts';

/**
 * Data access for direct messages, apart from the screens, as chat's is
 * (`features/chat/use-chat.ts`). Every call names a conversation of the
 * person's own; the server answers 404 for any other.
 */

export function useConversations(workspaceId: string, enabled = true) {
  return useQuery({
    queryKey: directKeys.list(workspaceId),
    enabled,
    queryFn: () => call(contracts['direct.list'], { params: { workspaceId } }),
  });
}

export function useConversation(workspaceId: string, conversationId: string | null) {
  return useQuery({
    queryKey: directKeys.conversation(workspaceId, conversationId ?? 'none'),
    enabled: conversationId !== null,
    queryFn: () =>
      call(contracts['direct.get'], {
        params: { workspaceId, conversationId: conversationId as string },
      }),
    retry: false,
  });
}

export function useDirectMessages(workspaceId: string, conversationId: string | null) {
  return useInfiniteQuery({
    queryKey: directKeys.messages(workspaceId, conversationId ?? 'none'),
    enabled: conversationId !== null,
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) =>
      call(contracts['direct.messages'], {
        params: { workspaceId, conversationId: conversationId as string },
        query: { cursor: pageParam },
      }),
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    retry: false,
  });
}

export function useStartDirect(workspaceId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (userIds: string[]) =>
      call(contracts['direct.start'], { params: { workspaceId }, body: { userIds } }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: directKeys.list(workspaceId) }),
  });
}

export function useSendDirect(workspaceId: string, conversationId: string | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ body, replyToId }: { body: string; replyToId?: string }) =>
      call(contracts['direct.send'], {
        params: { workspaceId, conversationId: conversationId as string },
        body: replyToId ? { body, replyToId } : { body },
      }),
    onSuccess: (answer) => {
      if (!conversationId) return;
      // The server's own copy, in place at once, so the bubble shown while it
      // was sending gives way to it in the same frame, as a room's does.
      queryClient.setQueryData<InfiniteData<DirectPage>>(
        directKeys.messages(workspaceId, conversationId),
        (data) => withSentMessage(data, answer.message),
      );
      queryClient.invalidateQueries({ queryKey: directKeys.messages(workspaceId, conversationId) });
      queryClient.invalidateQueries({ queryKey: directKeys.list(workspaceId) });
    },
  });
}

/** Read receipts are asked again this often while a conversation is open, as a room's are. */
const READERS_POLL_MS = 15_000;
/** About how long a message takes to be marked read by someone with the conversation open. */
const READ_SETTLES_MS = 2500;

/**
 * How far each other person in the conversation has read it, for the ticks
 * and "Read by" under your newest message. Kept under the messages' key, so
 * a live change to the conversation asks again; and asked again as messages
 * come in and every few seconds, as a read sends nobody else a live event.
 */
export function useDirectReaders(
  workspaceId: string,
  conversationId: string,
  newestId: string | undefined,
): readonly RoomReader[] {
  const queryClient = useQueryClient();
  const readers = useQuery({
    queryKey: readersKey(workspaceId, conversationId),
    queryFn: () => call(contracts['direct.readers'], { params: { workspaceId, conversationId } }),
    refetchInterval: READERS_POLL_MS,
    retry: false,
  });
  useEffect(() => {
    if (!newestId) return;
    const askAgain = () =>
      void queryClient.invalidateQueries({ queryKey: readersKey(workspaceId, conversationId) });
    askAgain();
    const later = setTimeout(askAgain, READ_SETTLES_MS);
    return () => clearTimeout(later);
  }, [queryClient, workspaceId, conversationId, newestId]);
  return readers.data?.readers ?? NO_READERS;
}

const NO_READERS: readonly RoomReader[] = [];

/** Under the messages' key, so whatever reads a conversation again reads its receipts too. */
const readersKey = (workspaceId: string, conversationId: string) =>
  [...directKeys.messages(workspaceId, conversationId), 'readers'] as const;

export function useMarkDirectRead(workspaceId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (conversationId: string) =>
      call(contracts['direct.markRead'], { params: { workspaceId, conversationId } }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: directKeys.list(workspaceId) }),
  });
}

/** Mark these conversations read at once: Mark all read over the list. */
export function useMarkAllDirectRead(workspaceId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (conversationIds: readonly string[]) =>
      Promise.all(
        conversationIds.map((conversationId) =>
          call(contracts['direct.markRead'], { params: { workspaceId, conversationId } }),
        ),
      ),
    // Read again either way: some may have gone through before one failed.
    onSettled: () => queryClient.invalidateQueries({ queryKey: directKeys.list(workspaceId) }),
  });
}

/** Mark a conversation unread from one of its messages, to come back to it. */
export function useMarkDirectUnread(workspaceId: string, conversationId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (messageId: string) =>
      call(contracts['direct.markUnread'], {
        params: { workspaceId, conversationId },
        body: { messageId },
      }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: directKeys.list(workspaceId) }),
  });
}

export function useMuteDirect(workspaceId: string, conversationId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (muted: boolean) =>
      call(contracts[muted ? 'direct.mute' : 'direct.unmute'], {
        params: { workspaceId, conversationId },
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: directKeys.list(workspaceId) });
      queryClient.invalidateQueries({
        queryKey: directKeys.conversation(workspaceId, conversationId),
      });
    },
  });
}

/** Read a conversation's messages, pins and place in the list again, after a change to one. */
function useRefresh(workspaceId: string, conversationId: string) {
  const queryClient = useQueryClient();
  return () => {
    queryClient.invalidateQueries({ queryKey: directKeys.messages(workspaceId, conversationId) });
    queryClient.invalidateQueries({ queryKey: directKeys.list(workspaceId) });
  };
}

/** Send a picture as its own message. No retry key: a picture sent twice is plain to see, and nothing keeps its answer. */
export function useSendDirectPicture(workspaceId: string, conversationId: string) {
  const refresh = useRefresh(workspaceId, conversationId);
  return useMutation({
    mutationFn: async (file: Blob) =>
      sendImage(
        'POST',
        `/workspaces/${workspaceId}/direct/${conversationId}/images`,
        await uploadable(file),
      ),
    onSuccess: refresh,
  });
}

/** Everything one may do to a message already sent: edit, delete, react, pin. */
export function useDirectChanges(workspaceId: string, conversationId: string) {
  const refresh = useRefresh(workspaceId, conversationId);
  const edit = useMutation({
    mutationFn: ({ messageId, body }: { messageId: string; body: string }) =>
      call(contracts['direct.update'], { params: { workspaceId, messageId }, body: { body } }),
    onSettled: refresh,
  });
  const remove = useMutation({
    mutationFn: (messageId: string) =>
      call(contracts['direct.delete'], { params: { workspaceId, messageId } }),
    onSettled: refresh,
  });
  const react = useMutation({
    mutationFn: ({
      messageId,
      reaction,
      on,
    }: {
      messageId: string;
      reaction: MessageReaction;
      on: boolean;
    }) =>
      call(contracts[on ? 'direct.react' : 'direct.unreact'], {
        params: { workspaceId, messageId, reaction },
      }),
    onSettled: refresh,
  });
  const pin = useMutation({
    mutationFn: ({ messageId, pinned }: { messageId: string; pinned: boolean }) =>
      call(contracts[pinned ? 'direct.pin' : 'direct.unpin'], {
        params: { workspaceId, messageId },
      }),
    onSettled: refresh,
  });
  return { edit, remove, react, pin };
}

/** Leave a conversation for good; the list reads again without it. */
export function useLeaveDirect(workspaceId: string, conversationId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => call(contracts['direct.leave'], { params: { workspaceId, conversationId } }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: directKeys.list(workspaceId) }),
  });
}

/** A conversation's pins, under its messages' key so every change reads them again. */
export function useDirectPins(workspaceId: string, conversationId: string) {
  return useQuery({
    queryKey: [...directKeys.messages(workspaceId, conversationId), 'pins'],
    queryFn: () => call(contracts['direct.pins'], { params: { workspaceId, conversationId } }),
    retry: false,
  });
}

/** The people you blocked here, yours alone. */
export function useBlocks(workspaceId: string) {
  return useQuery({
    queryKey: ['direct-blocks', workspaceId],
    queryFn: () => call(contracts['direct.blocks'], { params: { workspaceId } }),
  });
}

/** Block or unblock someone; your conversations read again, as a 1:1 may have closed. */
export function useBlock(workspaceId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ userId, blocked }: { userId: string; blocked: boolean }) =>
      call(contracts[blocked ? 'direct.block' : 'direct.unblock'], {
        params: { workspaceId, userId },
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['direct-blocks', workspaceId] });
      queryClient.invalidateQueries({ queryKey: directKeys.list(workspaceId) });
      queryClient.invalidateQueries({ queryKey: ['direct-messages', workspaceId] });
    },
  });
}

/** Report someone else's message, with those before it you ticked. */
export function useReportDirect(workspaceId: string) {
  return useMutation({
    mutationFn: ({
      messageId,
      includeIds,
      note,
    }: {
      messageId: string;
      includeIds: string[];
      note: string;
    }) =>
      call(contracts['direct.report'], {
        params: { workspaceId, messageId },
        body: note.trim() ? { includeIds, note } : { includeIds },
      }),
  });
}

/** The admins' queue of reports. */
export function useDirectReports(workspaceId: string) {
  return useQuery({
    queryKey: ['direct-reports', workspaceId],
    queryFn: () => call(contracts['direct.reports'], { params: { workspaceId } }),
  });
}

export function useResolveReport(workspaceId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (reportId: string) =>
      call(contracts['direct.resolveReport'], { params: { workspaceId, reportId } }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['direct-reports', workspaceId] }),
  });
}

/** Your own messages matching `query`; nothing is asked until there is something to find. */
export function useDirectSearch(workspaceId: string, query: string) {
  const q = query.trim();
  return useQuery({
    queryKey: ['direct-search', workspaceId, q],
    enabled: q.length > 0,
    queryFn: () => call(contracts['direct.search'], { params: { workspaceId }, query: { q } }),
    staleTime: 30_000,
  });
}

/** A one-time link to your own messages, followed at once so it is spent by its download. */
export function useDownloadDirect(workspaceId: string) {
  return useMutation({
    mutationFn: () => call(contracts['direct.downloadLink'], { params: { workspaceId } }),
    onSuccess: ({ url }) => window.location.assign(url),
  });
}
