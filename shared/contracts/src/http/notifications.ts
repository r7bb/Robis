import { z } from 'zod';
import { ISSUE_PRIORITIES } from '../domain.ts';
import { NOTIFICATION_CHANGES } from '../notification-changes.ts';
import { uuid } from '../schemas.ts';
import { contract, timestamp } from './contract.ts';

/** The id stays a plain string: one that is not yours is a 404, not a 400. */
const notificationParams = z.object({ notificationId: z.string() });

/**
 * What a notification says, by kind. The fields each kind uses are named;
 * anything else it carries passes through, so a new kind needs no change here.
 */
const payload = z.looseObject({
  /** Mentions, comments on your issue and assignments. */
  issueId: z.string().optional(),
  issueKey: z.string().nullable().optional(),
  issueTitle: z.string().nullable().optional(),
  excerpt: z.string().optional(),
  /** Invitations, and a workspace export or yearbook ready. */
  workspaceName: z.string().nullable().optional(),
  /** A ready export's kind (`data` or `yearbook`), so a yearbook says it is one; none on older ones. */
  exportKind: z.string().optional(),
  role: z.string().optional(),
  /** Meeting changes (C3), and what triage decided (moved/changed/canceled; accepted/declined/duplicate). */
  meetingId: z.string().optional(),
  startsAt: z.string().optional(),
  /** A meeting about to start: when the occurrence ends, and its link to join, if it has one. */
  endsAt: z.string().optional(),
  joinUrl: z.string().optional(),
  /** Set on a heads-up once its meeting is called off or moved, so it no longer counts down. */
  overtaken: z.enum(['canceled', 'moved']).optional(),
  /** A "find a time" poll you are asked to answer. */
  pollId: z.string().optional(),
  /** A meeting's papers sent (`papers_sent`): how many of them you may open. */
  papers: z.number().int().optional(),
  /** An agenda item whose paper is due tomorrow (`paper_due`; `body` its title). */
  itemId: z.string().optional(),
  /**
   * A day something is due: a paper's deadline (`paper_due`), or the day a
   * document is to be confirmed by, null when it has none (`confirm_asked`).
   */
  dueOn: z.string().nullable().optional(),
  /** A written resolution opened for your seat, closing within a day, or how one ended (organization mode). */
  resolutionId: z.string().optional(),
  /**
   * A decision followed: superseded or reversed by a newer one; the team
   * charter, chosen or changed; and a meeting's time to find (`poll`) or
   * found (`scheduled`).
   */
  change: z.enum(NOTIFICATION_CHANGES).optional(),
  /** Replies and answers in spaces (C3). */
  threadId: z.string().optional(),
  replyId: z.string().optional(),
  /** A cycle about to end, and its board. */
  cycleId: z.string().optional(),
  projectId: z.string().optional(),
  /** A release due tomorrow. */
  releaseId: z.string().optional(),
  /** Nudges, the thread a space notification is about, and a cycle's name. */
  title: z.string().optional(),
  body: z.string().optional(),
  nudge: z.string().optional(),
});

const notification = z.object({
  id: uuid,
  kind: z.string(),
  workspaceId: uuid.nullable(),
  entityType: z.string(),
  /** Null for a notification about no one thing (a nudge, say). */
  entityId: z.string().nullable(),
  payload,
  readAt: timestamp.nullable(),
  /** Put off until then; in the future, it is waiting under Later. */
  snoozedUntil: timestamp.nullable(),
  createdAt: timestamp,
  actorId: uuid.nullable(),
  actorName: z.string().nullable(),
  /**
   * Where the issue it is about stands now, read fresh, for the Priority
   * inbox: still open or not, how many open issues wait on it (counted only
   * while it is given to you), and its priority. Null when it names no
   * issue, or one in a workspace you are no longer in.
   */
  issue: z
    .object({
      open: z.boolean(),
      blocking: z.number().int(),
      priority: z.enum(ISSUE_PRIORITIES),
    })
    .nullable(),
});

export const notificationContracts = {
  'notifications.list': contract({
    method: 'GET',
    path: '/notifications',
    summary:
      'Your last 100 notifications, newest first (one back from a snooze counts from then), with how many are unread; snoozed ones are listed but not counted.',
    // `1` or `true` for unread only.
    query: z.object({ unread: z.string().optional() }),
    response: z.object({ notifications: z.array(notification), unreadCount: z.number().int() }),
  }),
  'notifications.read': contract({
    method: 'POST',
    path: '/notifications/:notificationId/read',
    summary: 'Mark one notification read.',
    params: notificationParams,
    response: z.object({ notification: z.object({ id: uuid, readAt: timestamp.nullable() }) }),
  }),
  'notifications.delete': contract({
    method: 'DELETE',
    path: '/notifications/:notificationId',
    summary: 'Dismiss a notification.',
    params: notificationParams,
    status: 204,
    response: null,
  }),
  'notifications.snooze': contract({
    method: 'PUT',
    path: '/notifications/:notificationId/snooze',
    summary:
      'Put a notification off until a time up to 90 days ahead, back as unread then; null brings it back now.',
    params: notificationParams,
    body: z.object({ until: z.coerce.date().nullable() }),
    response: z.object({
      notification: z.object({
        id: uuid,
        readAt: timestamp.nullable(),
        snoozedUntil: timestamp.nullable(),
      }),
    }),
  }),
  'notifications.readAll': contract({
    method: 'POST',
    path: '/notifications/read-all',
    summary: 'Mark every notification read.',
    response: z.object({ marked: z.number().int() }),
  }),
} as const;
