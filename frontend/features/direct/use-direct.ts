'use client';

import { contracts } from '@robis/shared';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { call } from '../../lib/api.ts';
import { directKeys } from './direct-model.ts';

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
    onSuccess: () => {
      if (!conversationId) return;
      queryClient.invalidateQueries({ queryKey: directKeys.messages(workspaceId, conversationId) });
      queryClient.invalidateQueries({ queryKey: directKeys.list(workspaceId) });
    },
  });
}

export function useMarkDirectRead(workspaceId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (conversationId: string) =>
      call(contracts['direct.markRead'], { params: { workspaceId, conversationId } }),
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
