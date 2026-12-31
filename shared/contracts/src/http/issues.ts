import { z } from 'zod';
import { fieldValueOutput } from '../board-fields.ts';
import { ISSUE_PRIORITIES, ISSUE_STATUSES, USER_KINDS } from '../domain.ts';
import { MESSAGE_REACTIONS } from '../limits.ts';
import { SUB_ISSUES_FROM_LIST_MAX } from '../list-items.ts';
import { RISK_STATUSES } from '../risks.ts';
import {
  createCommentSchema,
  createIssueSchema,
  listIssuesQuerySchema,
  similarIssuesQuerySchema,
  updateIssueSchema,
  uuid,
} from '../schemas.ts';
import { workspaceParams } from './common.ts';
import { contract, timestamp } from './contract.ts';
import { seatOwnerShape } from './seats.ts';

/** Ids stay plain strings: one that is not an issue is a 404, not a 400. */
const issueParams = workspaceParams.extend({ issueId: z.string() });
const projectParams = workspaceParams.extend({ projectId: z.string() });

const status = z.enum(ISSUE_STATUSES);
const priority = z.enum(ISSUE_PRIORITIES);

/** An issue as the API shows it; `key` is its project's key and number, `WEB-4`. */
const issue = z.object({
  id: uuid,
  workspaceId: uuid,
  projectId: uuid,
  number: z.number().int(),
  key: z.string(),
  title: z.string(),
  description: z.string().nullable(),
  status,
  /** One of its board's own statuses inside `status`, or null for the category's own. */
  stateId: uuid.nullable().default(null),
  priority,
  /** When its priority was set, filed or changed since: a resolve target runs from here. */
  prioritySince: timestamp.nullable().default(null),
  assigneeId: uuid.nullable(),
  /** The agent that last acted on it, beside the human assignee (B5). */
  delegateId: uuid.nullable(),
  /** The seat that owns it (O1), or null; its holder today is who it is shown as owned by. */
  ownerSeatId: uuid.nullable().default(null),
  /** Where the card sits on the board (C1). */
  position: z.string(),
  /** The day it is due, `2026-11-24`, or null (C1). */
  dueOn: z.string().nullable(),
  /** How long it is expected to take, in minutes, or null for no estimate. */
  estimateMinutes: z.number().int().nullable().default(null),
  /** Its estimate in points (1, 2, 3, 5, 8 or 13; a size is kept as its points), or null. */
  estimatePoints: z.number().int().nullable().default(null),
  /** The issue it is part of, or null (C1). */
  parentId: uuid.nullable(),
  /** Its type (issue-types.ts), or null for none. */
  typeId: uuid.nullable().default(null),
  /** The cycle it is planned for, or null. */
  cycleId: uuid.nullable().default(null),
  /** The milestone it counts towards, one of its board's, or null. */
  milestoneId: uuid.nullable().default(null),
  /** The release it is part of, or null. */
  releaseId: uuid.nullable().default(null),
  /** How many times it was carried straight on from one cycle to another unfinished. */
  carriedOver: z.number().int().nonnegative().default(0),
  /** When it arrived in its project's triage inbox; null once decided, or never there. */
  triageEnteredAt: timestamp.nullable().default(null),
  /** Marked a copy of this issue, in triage or from its own page, or null. */
  duplicateOfId: uuid.nullable().default(null),
  /** Why it was declined from triage, or null. */
  triageDeclinedReason: z.string().nullable().default(null),
  /**
   * When it was moved to Done on a board that asks for approval, and went
   * to In review to wait for an approver instead; null when not waiting.
   */
  approvalAskedAt: timestamp.nullable().default(null),
  /** Who moved it to Done, while it waits for approval. */
  approvalAskedBy: uuid.nullable().default(null),
  /** Its values for its board's own fields, by field id; a field with none is left out. */
  fields: z.record(z.string(), fieldValueOutput).default({}),
  createdBy: uuid,
  createdAt: timestamp,
  updatedAt: timestamp,
});

/** A parent or sub-issue as its relative's page shows it (C1). */
const relative = z.object({ id: uuid, key: z.string(), title: z.string(), status });
/** A sub-issue as its parent's page lists it: when it is due and who has it. */
const subIssue = relative.extend({
  dueOn: z.string().nullable().default(null),
  assigneeId: uuid.nullable().default(null),
});

/** Who each `@handle` in a comment meant when it was written, by today's username. */
const mention = z.object({ handle: z.string(), userId: uuid, username: z.string() });

const comment = z.object({
  id: uuid,
  body: z.string(),
  createdAt: timestamp,
  authorId: uuid,
  authorName: z.string(),
  /** An agent's comment is marked as one (B5). */
  authorKind: z.enum(USER_KINDS),
  mentions: z.array(mention),
  /** When its author last changed its words, or null. */
  editedAt: timestamp.nullable().default(null),
  /** When it was pinned to the top of the issue, or null; at most one an issue is. */
  pinnedAt: timestamp.nullable().default(null),
  /** Who pinned it, by name, while it is pinned. */
  pinnedByName: z.string().nullable().default(null),
  /** The quick reactions on it, the same six as chat, `mine` for whoever asks. */
  reactions: z
    .array(
      z.object({
        reaction: z.enum(MESSAGE_REACTIONS),
        count: z.number().int().positive(),
        mine: z.boolean(),
      }),
    )
    .default([]),
});

const commentReactionParams = workspaceParams.extend({
  commentId: z.string(),
  reaction: z.enum(MESSAGE_REACTIONS),
});

export const issueContracts = {
  'issues.suggestions': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/issues/suggestions',
    summary:
      'Hints for a draft, from one call to the suggestion service: issues it may duplicate, and a suggested priority (or a refusal with the counts it needs, or null for nothing to say).',
    params: workspaceParams,
    query: similarIssuesQuerySchema,
    // The ML service's answer, already checked by the API's client; kept
    // loose here so nothing it sends can turn a hint into an error.
    response: z.object({
      similar: z.array(z.object({ id: z.string(), title: z.string(), score: z.number() })),
      suggestion: z
        .union([
          z.object({ priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'URGENT']), score: z.number() }),
          z.object({ priority: z.null(), trainedOn: z.number(), needed: z.number() }),
        ])
        .nullable(),
    }),
  }),
  'issues.list': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/projects/:projectId/issues',
    summary: "A page of a project's issues, newest first, with a cursor for the next.",
    params: projectParams,
    query: listIssuesQuerySchema,
    response: z.object({
      issues: z.array(
        issue
          .pick({
            id: true,
            projectId: true,
            number: true,
            key: true,
            title: true,
            status: true,
            stateId: true,
            priority: true,
            assigneeId: true,
            position: true,
            dueOn: true,
            estimateMinutes: true,
            estimatePoints: true,
            parentId: true,
            typeId: true,
            cycleId: true,
            milestoneId: true,
            releaseId: true,
            carriedOver: true,
            approvalAskedAt: true,
            fields: true,
            createdAt: true,
            updatedAt: true,
          })
          .extend({
            assigneeName: z.string().nullable(),
            labelIds: z.array(uuid),
            /** Every entry of time logged on it, in minutes, for the card beside the estimate. */
            loggedMinutes: z.number().int().default(0),
            /** How many comments it has, for the card. */
            commentCount: z.number().int().default(0),
            /** How many customers asked for it, for the card. */
            customerCount: z.number().int().default(0),
            /** The customers who asked for it, for the board's Customer filter and order. */
            customerIds: z.array(uuid).default([]),
            /** Since when it has been in its status, for a card stuck there a while. */
            statusSince: timestamp,
            /** When its priority was set, for a card near or past its resolve target. */
            prioritySince: timestamp.nullable().default(null),
            /** When it was last moved to done, or null while it is not: the board folds older ones. */
            completedAt: timestamp.nullable().default(null),
            /** Its description's checklist, ticked of all, for the card; null with none. */
            checklist: z
              .object({ done: z.number().int(), total: z.number().int() })
              .nullable()
              .default(null),
          }),
      ),
      nextCursor: z.string().nullable(),
    }),
  }),
  'issues.create': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/projects/:projectId/issues',
    summary: 'File an issue; it takes the next number in its project.',
    params: projectParams,
    body: createIssueSchema,
    status: 201,
    response: z.object({ issue }),
  }),
  'issues.subIssuesFromList': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/issues/:issueId/sub-issues/from-list',
    summary:
      'Make sub-issues of an issue from the items of a list, on its board, skipping any it already has by title; at most 25 at once.',
    params: workspaceParams.extend({ issueId: z.string() }),
    body: z.object({
      titles: z.array(z.string().trim().min(1).max(200)).min(1).max(SUB_ISSUES_FROM_LIST_MAX),
    }),
    status: 201,
    response: z.object({
      created: z.array(z.object({ id: uuid, key: z.string(), title: z.string() })),
      /** Items already a sub-issue, or given twice, so not made again. */
      skipped: z.number().int().nonnegative(),
    }),
  }),
  'issues.get': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/issues/:issueId',
    summary: 'One issue, with its labels, the issue it is part of, and its sub-issues.',
    params: issueParams,
    response: z.object({
      issue: issue.extend({
        labelIds: z.array(uuid),
        parent: relative.nullable(),
        children: z.array(subIssue),
        /** Issues marked copies of this one, in triage or from their own page: others asking for it too. */
        copies: z.array(relative).default([]),
        /** The issue this one was marked a copy of, from any board, or null. */
        duplicateOf: relative.nullable().default(null),
        /** When it moved to its status: its last move, or when it was filed if it never moved. */
        statusSince: timestamp,
        /** Time spent in each status before its last move, in board order; the stretch it is in now is not counted. */
        statusTimes: z
          .array(z.object({ status: z.enum(ISSUE_STATUSES), ms: z.number().int().nonnegative() }))
          .default([]),
        /** The seat that owns it and who holds that seat today: "Treasurer (Dana)". */
        ownerSeat: seatOwnerShape,
        /** Risks in the register it reduces, by key: "Reduces RISK-3". */
        risks: z
          .array(
            z.object({
              id: uuid,
              key: z.string(),
              title: z.string(),
              status: z.enum(RISK_STATUSES),
            }),
          )
          .default([]),
      }),
    }),
  }),
  'issues.update': contract({
    method: 'PATCH',
    path: '/workspaces/:workspaceId/issues/:issueId',
    summary:
      'Change an issue: its title, description, status, priority, assignee, place on the board, due day, estimate (minutes, or points 1, 2, 3, 5, 8 or 13; other points are refused with 400 on any board, and both are kept whatever the board shows) or parent.',
    params: issueParams,
    body: updateIssueSchema,
    response: z.object({ issue }),
  }),
  'issues.delete': contract({
    method: 'DELETE',
    path: '/workspaces/:workspaceId/issues/:issueId',
    summary:
      'Delete an issue: it waits in the Trash, with its comments and files, for 30 days before it is gone for good.',
    params: issueParams,
    status: 204,
    response: null,
  }),
  'comments.list': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/issues/:issueId/comments',
    summary: "An issue's comments, oldest first.",
    params: issueParams,
    response: z.object({ comments: z.array(comment) }),
  }),
  'comments.create': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/issues/:issueId/comments',
    summary: 'Comment on an issue; anyone it @mentions is told.',
    params: issueParams,
    body: createCommentSchema,
    status: 201,
    response: z.object({ comment }),
  }),
  'comments.update': contract({
    method: 'PATCH',
    path: '/workspaces/:workspaceId/comments/:commentId',
    summary:
      'Change the words of your own comment; it is marked as edited. Anyone it newly @mentions is told; only its author may, admins included.',
    params: workspaceParams.extend({ commentId: z.string() }),
    body: createCommentSchema,
    response: z.object({ comment }),
  }),
  'comments.react': contract({
    method: 'PUT',
    path: '/workspaces/:workspaceId/comments/:commentId/reactions/:reaction',
    summary: 'Add your reaction to a comment on an issue; adding it twice is one.',
    params: commentReactionParams,
    response: z.object({ reactions: comment.shape.reactions }),
  }),
  'comments.unreact': contract({
    method: 'DELETE',
    path: '/workspaces/:workspaceId/comments/:commentId/reactions/:reaction',
    summary: 'Take your reaction off a comment on an issue.',
    params: commentReactionParams,
    response: z.object({ reactions: comment.shape.reactions }),
  }),
  'comments.pin': contract({
    method: 'PUT',
    path: '/workspaces/:workspaceId/comments/:commentId/pin',
    summary:
      'Pin a comment to the top of its issue, in place of any comment pinned there before. Members and admins.',
    params: workspaceParams.extend({ commentId: z.string() }),
    response: z.object({ ok: z.literal(true) }),
  }),
  'comments.unpin': contract({
    method: 'DELETE',
    path: '/workspaces/:workspaceId/comments/:commentId/pin',
    summary: 'Take a comment off the top of its issue. Members and admins.',
    params: workspaceParams.extend({ commentId: z.string() }),
    response: z.object({ ok: z.literal(true) }),
  }),
  'comments.delete': contract({
    method: 'DELETE',
    path: '/workspaces/:workspaceId/comments/:commentId',
    summary: "Delete your own comment, or as an admin, anyone's.",
    params: workspaceParams.extend({ commentId: z.string() }),
    status: 204,
    response: null,
  }),
} as const;
