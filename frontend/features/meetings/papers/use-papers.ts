'use client';

import { contracts, type ResponseOf } from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { call } from '../../../lib/api.ts';

type PapersAnswer = ResponseOf<(typeof contracts)['meetingPapers.list']>;
export type MeetingPaper = PapersAnswer['papers'][number];

/**
 * A meeting's papers, under the meetings key, so the realtime
 * `meeting.changed` (sent when papers are set) reads them again.
 */
const papersKey = (workspaceId: string, meetingId: string) =>
  ['meetings', workspaceId, 'papers', meetingId] as const;

/** Your day's papers to read, across every workspace. */
export const MY_MEETING_PAPERS_KEY = ['my-meeting-papers'] as const;

export function useMeetingPapers(workspaceId: string, meetingId: string) {
  return useQuery({
    queryKey: papersKey(workspaceId, meetingId),
    queryFn: () => call(contracts['meetingPapers.list'], { params: { workspaceId, meetingId } }),
  });
}

/** Set the papers in order: the answer is the list as it now stands, put straight in the cache. */
export function useSetPapers(workspaceId: string, meetingId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (documentIds: string[]) =>
      call(contracts['meetingPapers.set'], {
        params: { workspaceId, meetingId },
        body: { documentIds },
      }),
    onSuccess: (answer) => queryClient.setQueryData(papersKey(workspaceId, meetingId), answer),
  });
}

/**
 * Mark a paper as read by you, or take the mark back, then read the counts
 * again, and Your day's papers to read with them.
 */
export function useMarkPaperRead(workspaceId: string, meetingId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ documentId, read }: { documentId: string; read: boolean }) => {
      const params = { workspaceId, meetingId, documentId };
      return read
        ? call(contracts['meetingPapers.read'], { params })
        : call(contracts['meetingPapers.unread'], { params });
    },
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: papersKey(workspaceId, meetingId) }),
        queryClient.invalidateQueries({ queryKey: MY_MEETING_PAPERS_KEY }),
      ]),
  });
}
