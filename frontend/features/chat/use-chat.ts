'use client';

import { contracts } from '@robis/shared';
import {
  type InfiniteData,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { call } from '../../lib/api.ts';
import { sendImage } from '../../lib/upload.ts';
import { uploadable } from '../issues/attachments.tsx';
import { withSentMessage } from './receipts.ts';
import type { ChatMessage, MessagePage } from './types.ts';

/**
 * Data access for chat.
 *
 * Kept apart from the components so the rendering code is about layout and
 * this file is about caching. It also means the query keys live in one place
 * -- they are a contract with `lib/realtime.ts`, which invalidates them by
 * name from a long way away, and a typo there fails silently.
 */

function channelsKey(workspaceId: string) {
  return ['channels', workspaceId] as const;
}

function messagesKey(workspaceId: string, channelId: string) {
  return ['messages', workspaceId, channelId] as const;
}

export function useChannels(workspaceId: string) {
  return useQuery({
    queryKey: channelsKey(workspaceId),
    queryFn: () => call(contracts['channels.list'], { params: { workspaceId } }),
  });
}

/**
 * Chat history, paged backwards.
 *
 * The server returns newest-first, which is the order a chat window needs its
 * first page in. Each further page is older, so the flattened result is
 * reverse-chronological and the view reverses it once for display rather
 * than re-sorting on every render.
 */
export function useMessages(workspaceId: string, channelId: string | null) {
  return useInfiniteQuery({
    queryKey: messagesKey(workspaceId, channelId ?? 'none'),
    enabled: channelId !== null,
    initialPageParam: undefined as string | undefined,
    // Only runs once a channel is chosen (`enabled` above).
    queryFn: ({ pageParam }) =>
      call(contracts['messages.list'], {
        params: { workspaceId, channelId: channelId as string },
        query: { cursor: pageParam },
      }),
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
}

/** Oldest-first, which is the order they are read in. */
export function flattenMessages(pages: MessagePage[] | undefined): ChatMessage[] {
  if (!pages) return [];

  return pages.flatMap((page) => page.messages).reverse();
}

export function useSendMessage(workspaceId: string, channelId: string | null) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ body, replyToId }: { body: string; replyToId?: string }) =>
      call(contracts['messages.create'], {
        params: { workspaceId, channelId: channelId as string },
        body: replyToId ? { body, replyToId } : { body },
      }),
    /*
     * No optimistic insert: what is on its way shows as its own bubble
     * (MessageList's `sending`), and the server's answer goes in by id.
     *
     * The sender is subscribed to the same realtime feed as everyone else, so
     * their own message arrives through the socket within a frame or two of
     * the response. An optimistic row would have to be reconciled against
     * that arrival by id, and getting it wrong shows the message twice --
     * a visible bug traded for latency nobody can perceive on a local
     * network. Offline is covered by the mutation queue, not by this.
     */
    onSuccess: (answer) => {
      if (!channelId) return;
      // The server's own copy, in place at once, so the bubble shown while it
      // was sending gives way to it in the same frame (receipts.ts).
      queryClient.setQueryData<InfiniteData<MessagePage>>(
        messagesKey(workspaceId, channelId),
        (data) => withSentMessage(data, answer.message),
      );
      queryClient.invalidateQueries({ queryKey: messagesKey(workspaceId, channelId) });
      // A message may name an issue; its In chat list is read again.
      queryClient.invalidateQueries({ queryKey: ['discussion', workspaceId] });
    },
  });
}

/**
 * The same words to several rooms at once (Also send to): all of them, or
 * none. Each room's copy goes in by id, as one sent alone does, and each
 * room is read again.
 */
export function useBroadcastMessage(workspaceId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ body, channelIds }: { body: string; channelIds: readonly string[] }) =>
      call(contracts['messages.broadcast'], {
        params: { workspaceId },
        body: { body, channelIds: [...channelIds] },
      }),
    onSuccess: (answer) => {
      for (const message of answer.messages) {
        const key = messagesKey(workspaceId, message.channelId);
        queryClient.setQueryData<InfiniteData<MessagePage>>(key, (data) =>
          withSentMessage(data, message),
        );
        queryClient.invalidateQueries({ queryKey: key });
      }
      queryClient.invalidateQueries({ queryKey: ['discussion', workspaceId] });
    },
  });
}

/**
 * Post a picture to the room (B2): a pasted screenshot or a photo, as its
 * own message. Each gets a key of its own, so a retry after a lost answer
 * is the same picture, not a second one.
 */
export function useSendPicture(workspaceId: string, channelId: string | null) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (file: Blob) =>
      sendImage(
        'POST',
        `/workspaces/${workspaceId}/channels/${channelId as string}/images`,
        await uploadable(file),
        crypto.randomUUID(),
      ),
    onSuccess: () => {
      if (!channelId) return;
      queryClient.invalidateQueries({ queryKey: messagesKey(workspaceId, channelId) });
    },
  });
}

export function useCreateChannel(workspaceId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (name: string) =>
      call(contracts['channels.create'], { params: { workspaceId }, body: { name } }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: channelsKey(workspaceId) }),
  });
}

export function useDeleteMessage(workspaceId: string, channelId: string | null) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (messageId: string) =>
      call(contracts['messages.delete'], { params: { workspaceId, messageId } }),
    onSuccess: () => {
      if (!channelId) return;
      queryClient.invalidateQueries({ queryKey: messagesKey(workspaceId, channelId) });
    },
  });
}
