'use client';

import { type CourseAnswer, contracts } from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { call } from '../../lib/api.ts';
import { type CourseState, courseKeys } from './course-model.ts';

/** Course mode as the reader may see it; off until asked for, where it cannot be on. */
export function useCourse(workspaceId: string, enabled = true) {
  return useQuery({
    queryKey: courseKeys.state(workspaceId),
    enabled,
    queryFn: () => call(contracts['course.get'], { params: { workspaceId } }),
  });
}

/** Keep the answer the server gave, and let the pages that depend on it read again. */
function useSettle(workspaceId: string) {
  const client = useQueryClient();
  return async (state: CourseState) => {
    client.setQueryData(courseKeys.state(workspaceId), state);
    await client.invalidateQueries({ queryKey: ['workspace', workspaceId] });
    await client.invalidateQueries({ queryKey: ['checkins', workspaceId] });
    await client.invalidateQueries({ queryKey: ['members', workspaceId] });
  };
}

/** A member's own answer, to the words the page showed. */
export function useAnswerCourse(workspaceId: string) {
  const settle = useSettle(workspaceId);
  return useMutation({
    mutationFn: ({ answer, version }: { answer: CourseAnswer; version: string }) =>
      call(contracts['course.answer'], { params: { workspaceId }, body: { answer, version } }),
    onSuccess: settle,
  });
}

/** An admin turning course mode on or off, check ins on this browser's clock. */
export function useSetCourse(workspaceId: string) {
  const settle = useSettle(workspaceId);
  return useMutation({
    mutationFn: (on: boolean) =>
      call(contracts['course.set'], {
        params: { workspaceId },
        body: { on, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC' },
      }),
    onSuccess: settle,
  });
}

/** An admin making a guest the observer, or stopping. */
export function useSetObserver(workspaceId: string) {
  const settle = useSettle(workspaceId);
  return useMutation({
    mutationFn: ({ userId, observer }: { userId: string; observer: boolean }) =>
      call(contracts['course.setObserver'], {
        params: { workspaceId, userId },
        body: { observer },
      }),
    onSuccess: settle,
  });
}
