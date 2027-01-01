'use client';

import { contracts, type ResponseOf } from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { call } from '../../../lib/api.ts';
import { withMyNote } from './papers-model.ts';

export type PapersAnswer = ResponseOf<(typeof contracts)['meetingPapers.list']>;
export type MeetingPaper = PapersAnswer['papers'][number];
export type SharedPaperNote = MeetingPaper['sharedNotes'][number];

/**
 * A meeting's papers, under the meetings key, so the realtime
 * `meeting.changed` (sent when papers are set) reads them again.
 */
const papersKey = (workspaceId: string, meetingId: string) =>
  ['meetings', workspaceId, 'papers', meetingId] as const;

/** Your day's papers to read, across every workspace. */
export const MY_MEETING_PAPERS_KEY = ['my-meeting-papers'] as const;

/** Your day's papers to send, across every workspace. */
export const MY_PAPERS_TO_SEND_KEY = ['my-papers-to-send'] as const;

/** Your day's papers changed since they were sent, across every workspace. */
export const MY_PAPERS_CHANGED_KEY = ['my-papers-changed'] as const;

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
    onSuccess: async (answer) => {
      queryClient.setQueryData(papersKey(workspaceId, meetingId), answer);
      // A paper added or taken off changes what Your day counts.
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: MY_PAPERS_TO_SEND_KEY }),
        queryClient.invalidateQueries({ queryKey: MY_PAPERS_CHANGED_KEY }),
      ]);
    },
  });
}

/**
 * Send the papers to the people asked, then read the papers again for when
 * they went, and Your day's papers to send and changed papers with them.
 */
export function useSendPapers(workspaceId: string, meetingId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => call(contracts['meetingPapers.send'], { params: { workspaceId, meetingId } }),
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: papersKey(workspaceId, meetingId) }),
        queryClient.invalidateQueries({ queryKey: MY_PAPERS_TO_SEND_KEY }),
        queryClient.invalidateQueries({ queryKey: MY_PAPERS_CHANGED_KEY }),
      ]),
  });
}

/**
 * Tell the people asked that a sent paper changed, then read the papers
 * again, so its mark clears, and Your day's changed papers with them.
 */
export function useTellPaperChanged(workspaceId: string, meetingId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (documentId: string) =>
      call(contracts['meetingPapers.tellChanged'], {
        params: { workspaceId, meetingId, documentId },
      }),
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: papersKey(workspaceId, meetingId) }),
        queryClient.invalidateQueries({ queryKey: MY_PAPERS_CHANGED_KEY }),
      ]),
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

/**
 * Save your own notes on a paper (blank clears them), shared with the
 * others who may open it or not (left out, as it was), then put what was
 * saved in the meeting's papers in place, for the card and the pack alike.
 * Others read a shared note when they next load the papers: no event is
 * sent, so nothing else needs reading again.
 */
export function useSavePaperNote(workspaceId: string, meetingId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      documentId,
      text,
      shared,
    }: {
      documentId: string;
      text?: string;
      shared?: boolean;
    }) =>
      call(contracts['meetingPapers.note'], {
        params: { workspaceId, meetingId, documentId },
        body: {
          ...(text === undefined ? {} : { text }),
          ...(shared === undefined ? {} : { shared }),
        },
      }),
    onSuccess: (saved, { documentId }) =>
      queryClient.setQueryData<PapersAnswer>(papersKey(workspaceId, meetingId), (old) =>
        old ? { ...old, papers: withMyNote(old.papers, documentId, saved) } : old,
      ),
  });
}
