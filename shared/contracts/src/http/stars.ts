import { z } from 'zod';
import { ISSUE_STATUSES } from '../domain.ts';
import { uuid } from '../schemas.ts';
import { workspaceParams } from './common.ts';
import { contract } from './contract.ts';

/** The most stars one person keeps in a workspace: a short list within reach, not a second board. */
export const STARS_MAX = 50;

/** Ids stay plain strings: one that is not an issue is a 404, not a 400. */
const starParams = workspaceParams.extend({ issueId: z.string() });

const starred = z.object({
  issueId: uuid,
  key: z.string(),
  title: z.string(),
  status: z.enum(ISSUE_STATUSES),
});

/** Issues a person starred, to keep within reach in their sidebar, and issues they watch; theirs alone. */
export const starContracts = {
  'issues.watching': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/issues/:issueId/watch',
    summary: 'Whether you watch this issue: told of each new comment on it.',
    params: starParams,
    response: z.object({ watching: z.boolean() }),
  }),
  'issues.watch': contract({
    method: 'PUT',
    path: '/workspaces/:workspaceId/issues/:issueId/watch',
    summary: 'Watch an issue: be told of each new comment on it, as its filer and assignee are.',
    params: starParams,
    response: z.object({ watching: z.boolean() }),
  }),
  'issues.unwatch': contract({
    method: 'DELETE',
    path: '/workspaces/:workspaceId/issues/:issueId/watch',
    summary: 'Stop watching an issue.',
    params: starParams,
    response: z.object({ watching: z.boolean() }),
  }),
  'stars.list': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/stars',
    summary: 'The issues you starred here, newest first. Nobody else sees them.',
    params: workspaceParams,
    response: z.object({ stars: z.array(starred) }),
  }),
  'stars.add': contract({
    method: 'PUT',
    path: '/workspaces/:workspaceId/issues/:issueId/star',
    summary: `Star an issue; starring it twice is once. At most ${STARS_MAX} here.`,
    params: starParams,
    status: 204,
    response: null,
  }),
  'stars.remove': contract({
    method: 'DELETE',
    path: '/workspaces/:workspaceId/issues/:issueId/star',
    summary: 'Unstar an issue.',
    params: starParams,
    status: 204,
    response: null,
  }),
} as const;
