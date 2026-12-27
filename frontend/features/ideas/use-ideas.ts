'use client';

import { contracts, type ResponseOf } from '@robis/shared';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { call } from '../../lib/api.ts';

export type IdeaPageState = ResponseOf<(typeof contracts)['ideas.page']>;
export type TeamIdea = ResponseOf<(typeof contracts)['ideas.ideas']>['ideas'][number];

const pageKey = (workspaceId: string, projectId: string) => ['idea-page', workspaceId, projectId];
const ideasKey = (workspaceId: string, projectId: string) => ['ideas', workspaceId, projectId];

/** A board's feedback page, for its admins: null before it was first turned on, and the widget's path. */
export function useIdeaPage(workspaceId: string, projectId: string, enabled: boolean) {
  return useQuery({
    queryKey: pageKey(workspaceId, projectId),
    queryFn: () => call(contracts['ideas.page'], { params: { workspaceId, projectId } }),
    enabled,
  });
}

/** Turn the page on or off, or give it a new link; the answer is the page as it now stands. */
export function useIdeaPageChange(workspaceId: string, projectId: string) {
  const queryClient = useQueryClient();
  const params = { workspaceId, projectId };
  return useMutation({
    mutationFn: (kind: 'enable' | 'disable' | 'rotate') => {
      const route =
        kind === 'enable'
          ? contracts['ideas.enable']
          : kind === 'disable'
            ? contracts['ideas.disable']
            : contracts['ideas.rotate'];
      return call(route, { params, body: {} });
    },
    onSuccess: (answer) =>
      queryClient.setQueryData<IdeaPageState>(pageKey(workspaceId, projectId), (before) => ({
        widgetPath: before?.widgetPath ?? null,
        page: answer.page,
      })),
  });
}

/** The ideas sent through the board's page, newest first, a page at a time. */
export function useIdeas(workspaceId: string, projectId: string) {
  return useInfiniteQuery({
    queryKey: ideasKey(workspaceId, projectId),
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) =>
      call(contracts['ideas.ideas'], {
        params: { workspaceId, projectId },
        query: pageParam === null ? {} : { cursor: pageParam },
      }),
    getNextPageParam: (last) => last.nextCursor,
  });
}

export type IdeaChange =
  | { kind: 'state'; state: 'public' | 'hidden' }
  | { kind: 'words'; title: string; details: string }
  | { kind: 'link'; issueKey: string | null }
  | { kind: 'delete' };

/** One change to one idea; the list is read again once it is done. */
export function useIdeaChange(workspaceId: string, projectId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ ideaId, change }: { ideaId: string; change: IdeaChange }) => {
      const params = { workspaceId, projectId, ideaId };
      switch (change.kind) {
        case 'delete':
          return call(contracts['ideas.deleteIdea'], { params });
        case 'state':
          return call(contracts['ideas.updateIdea'], { params, body: { state: change.state } });
        case 'words':
          return call(contracts['ideas.updateIdea'], {
            params,
            body: { title: change.title, details: change.details },
          });
        case 'link':
          return call(contracts['ideas.updateIdea'], {
            params,
            body: { issueKey: change.issueKey },
          });
      }
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: ideasKey(workspaceId, projectId) }),
  });
}

/** Remove an address from every idea in the workspace that has it. */
export function useForgetIdeaEmail(workspaceId: string, projectId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (email: string) =>
      call(contracts['ideas.forgetEmail'], { params: { workspaceId }, body: { email } }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ideasKey(workspaceId, projectId) }),
  });
}
