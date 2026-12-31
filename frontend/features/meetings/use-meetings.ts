'use client';

import { contracts } from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { call } from '../../lib/api.ts';
import type { MeetingChanges } from './edit-meeting-model.ts';
import type { Meeting, MeetingAnswer, MeetingResponse, NewMeeting } from './types.ts';

/**
 * Data access for meetings.
 *
 * The query key is shared with `lib/realtime.ts`, which invalidates
 * `['meetings', workspaceId]` whenever a `meeting.changed` event arrives.
 * Exporting the builder rather than spelling the array out in both places
 * means a rename cannot silently stop refreshing one of them.
 */
function meetingsKey(workspaceId: string, scope: MeetingScope, committeeId: string | null) {
  return ['meetings', workspaceId, scope, committeeId ?? 'all'] as const;
}

export type MeetingScope = 'upcoming' | 'past';

/** Upcoming or past meetings; only one committee's when `committeeId` is given. */
export function useMeetings(
  workspaceId: string,
  scope: MeetingScope = 'upcoming',
  committeeId: string | null = null,
) {
  return useQuery({
    queryKey: meetingsKey(workspaceId, scope, committeeId),
    queryFn: () =>
      call(contracts['meetings.list'], {
        params: { workspaceId },
        query: committeeId ? { scope, committeeId } : { scope },
      }),
    /*
     * "in 20 minutes" goes stale on its own, with no server change to notice.
     * A slow poll keeps the countdown honest without a socket event for the
     * passage of time; the realtime invalidation handles actual edits.
     */
    refetchInterval: scope === 'upcoming' ? 60_000 : false,
  });
}

/** Both scopes move when anything changes, so they are invalidated together. */
function invalidateAll(workspaceId: string) {
  return { queryKey: ['meetings', workspaceId] as const };
}

export function useScheduleMeeting(workspaceId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (meeting: NewMeeting) =>
      call(contracts['meetings.create'], { params: { workspaceId }, body: meeting }),
    onSuccess: () => queryClient.invalidateQueries(invalidateAll(workspaceId)),
  });
}

/** Change a meeting's title, time, length or join link: only the fields given. */
export function useUpdateMeeting(workspaceId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ meetingId, changes }: { meetingId: string; changes: MeetingChanges }) =>
      call(contracts['meetings.update'], { params: { workspaceId, meetingId }, body: changes }),
    onSuccess: () => queryClient.invalidateQueries(invalidateAll(workspaceId)),
  });
}

/** Put a meeting in a committee of the workspace, or in none. */
export function useSetMeetingCommittee(workspaceId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ meetingId, committeeId }: { meetingId: string; committeeId: string | null }) =>
      call(contracts['meetings.update'], {
        params: { workspaceId, meetingId },
        body: { committeeId },
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['committees', workspaceId] });
      return queryClient.invalidateQueries(invalidateAll(workspaceId));
    },
  });
}

/** Your day's meetings with quorum at risk, across every workspace. */
export const MY_QUORUM_RISKS_KEY = ['my-quorum-risks'] as const;

/** Answer a meeting, then read its meetings again, and Your day's quorum at risk with them. */
export function useRespondToMeeting(workspaceId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ meetingId, response }: { meetingId: string; response: MeetingAnswer }) =>
      call(contracts['meetings.respond'], {
        params: { workspaceId, meetingId },
        body: { response },
      }),
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries(invalidateAll(workspaceId)),
        queryClient.invalidateQueries({ queryKey: MY_QUORUM_RISKS_KEY }),
      ]),
  });
}

export function useCancelMeeting(workspaceId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (meetingId: string) =>
      call(contracts['meetings.delete'], { params: { workspaceId, meetingId } }),
    onSuccess: () => queryClient.invalidateQueries(invalidateAll(workspaceId)),
  });
}

/** Put a meeting's notice on the public record, or take it down. */
export function useMeetingNotice(workspaceId: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ meetingId, published }: { meetingId: string; published: boolean }) =>
      call(contracts['meetings.notice'], {
        params: { workspaceId, meetingId },
        body: { published },
      }),
    onSuccess: () => queryClient.invalidateQueries(invalidateAll(workspaceId)),
  });
}

/** How many invitees have actually said yes, for the summary line. */
export function countAccepted(meeting: Meeting): number {
  return meeting.attendees.filter((attendee) => attendee.response === 'yes').length;
}

/** The caller's own answer, or null when they were never on the invite list. */
export function responseOf(meeting: Meeting, userId: string | null): MeetingResponse | null {
  if (!userId) return null;

  return meeting.attendees.find((attendee) => attendee.userId === userId)?.response ?? null;
}
