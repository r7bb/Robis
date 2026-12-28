import { contracts, type ResponseOf } from '@robis/shared';
import { call } from '../../lib/api.ts';
import { courseKeys } from './course-model.ts';

/**
 * Where the observer's page reads from: the team's own observer reads the
 * workspace's routes, a linked course's instructor the course's, which
 * answer the same. One page for both, so both see exactly the same.
 */
export type ObserverReads = {
  key: (part: string) => readonly unknown[];
  overview: () => Promise<ResponseOf<(typeof contracts)['observer.overview']>>;
  record: (
    userId: string,
    from: string,
    to: string,
  ) => Promise<ResponseOf<(typeof contracts)['observer.record']>>;
  checkins: () => Promise<ResponseOf<(typeof contracts)['observer.checkins']>>;
  decisions: () => Promise<ResponseOf<(typeof contracts)['observer.decisions']>>;
};

/** The team's own observer, a guest in it. */
export function teamObserverReads(workspaceId: string): ObserverReads {
  const params = { workspaceId };
  return {
    key: (part) => courseKeys.observer(workspaceId, part),
    overview: () => call(contracts['observer.overview'], { params }),
    record: (userId, from, to) =>
      call(contracts['observer.record'], { params: { ...params, userId }, query: { from, to } }),
    checkins: () => call(contracts['observer.checkins'], { params }),
    decisions: () => call(contracts['observer.decisions'], { params }),
  };
}

/** An instructor of the course the team is linked to. */
export function instructorReads(courseId: string, workspaceId: string): ObserverReads {
  const params = { courseId, workspaceId };
  return {
    key: (part) => ['courses', courseId, 'observer', workspaceId, part],
    overview: () => call(contracts['courses.team.overview'], { params }),
    record: (userId, from, to) =>
      call(contracts['courses.team.record'], {
        params: { ...params, userId },
        query: { from, to },
      }),
    checkins: () => call(contracts['courses.team.checkins'], { params }),
    decisions: () => call(contracts['courses.team.decisions'], { params }),
  };
}
