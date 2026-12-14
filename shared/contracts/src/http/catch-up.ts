import { z } from 'zod';
import { ISSUE_STATUSES } from '../domain.ts';
import { uuid } from '../schemas.ts';
import { contract, timestamp } from './contract.ts';

/** How far back a catch-up reaches: a long holiday is still a list, not a history. */
export const CATCH_UP_DAYS_MAX = 7;

/** Where an issue is, in one of your workspaces. */
const place = z.object({
  workspaceId: uuid,
  workspaceName: z.string(),
});

/**
 * An issue someone else changed since you last looked: filed (`created`),
 * moved to another column (`moved`), or finished either way (`closed`).
 * When it was both filed and moved, finishing it is what is said, then
 * filing it.
 */
const changedIssue = place.extend({
  id: uuid,
  key: z.string(),
  title: z.string(),
  change: z.enum(['created', 'moved', 'closed']),
  status: z.enum(ISSUE_STATUSES),
  actorName: z.string().nullable(),
  at: timestamp,
});

/** Comments others wrote on an issue you watch or are assigned, since you last looked. */
const commentedIssue = place.extend({
  issueId: uuid,
  key: z.string(),
  title: z.string(),
  count: z.number().int(),
  /** The newest of them, to open the issue at. */
  commentId: uuid,
  actorName: z.string().nullable(),
  at: timestamp,
});

/** A room with messages waiting for you, as the chat counts them. */
const waitingRoom = place.extend({
  channelId: uuid,
  name: z.string(),
  unread: z.number().int(),
});

export const catchUpContracts = {
  'workspaces.catchUp': contract({
    method: 'GET',
    path: '/workspaces/catch-up',
    summary:
      'Catch me up: across your workspaces, the issues others filed, moved or closed since a moment (at most a week back), the comments on issues you watch or are assigned, and the rooms with messages waiting.',
    query: z.object({ since: z.iso.datetime({ offset: true }) }),
    response: z.object({
      /** The moment it reads from, after the week's limit. */
      since: timestamp,
      issues: z.array(changedIssue),
      comments: z.array(commentedIssue),
      rooms: z.array(waitingRoom),
    }),
  }),
} as const;
