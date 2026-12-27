import { z } from 'zod';
import { auditEventsQuerySchema, uuid } from '../schemas.ts';
import { SEARCH_FILTER_KINDS } from '../search-filters.ts';
import { workspaceParams } from './common.ts';
import { contract } from './contract.ts';

/**
 * One audit event, in the shape the export API and the SIEM stream share.
 * The payload is whatever the event recorded, as written at the time, by
 * code that may be older than this: any JSON value, or the raw text of one
 * that could not be read.
 */
const auditEvent = z.object({
  /** The same event always carries the same key, so a receiver can de-duplicate. */
  key: uuid,
  workspaceId: uuid,
  seq: z.number().int(),
  occurredAt: z.string(),
  actor: z.object({ id: uuid.nullable(), kind: z.enum(['human', 'agent', 'system', 'rule']) }),
  actorName: z.string().nullable(),
  requestId: z.string().nullable(),
  entity: z.object({ type: z.string(), id: z.string() }),
  type: z.string(),
  payload: z.unknown(),
  prevHash: z.string().nullable(),
  hash: z.string(),
  /** Which key signed it: null for an event from before signing. */
  keyId: z.string().nullable(),
  /** Personal fields kept outside the hash; null once erased. */
  personal: z.record(z.string(), z.unknown()).nullable(),
  personalCommitment: z.string().nullable(),
});

/** What search finds. */
export const SEARCH_KINDS = [
  'issue',
  'document',
  'comment',
  'message',
  'thread',
  'reply',
  'meeting',
] as const;

/** The most results one search returns: the box shows 20, the results page asks for more. */
export const SEARCH_LIMIT_MAX = 50;

export const auditContracts = {
  'audit.events': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/audit/events',
    summary:
      "A page of a workspace's audit trail: newest first, or from a sequence number onwards for an export.",
    params: workspaceParams,
    query: auditEventsQuerySchema,
    response: z.object({ events: z.array(auditEvent), nextCursor: z.number().int().nullable() }),
  }),
  'audit.actors': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/audit/actors',
    summary: 'Everyone who appears in the trail, members first, former members after.',
    params: workspaceParams,
    response: z.object({
      actors: z.array(
        z.object({
          id: uuid,
          username: z.string().nullable(),
          name: z.string().nullable(),
          /** No longer a member: still listed, because their events still are. */
          former: z.boolean(),
        }),
      ),
    }),
  }),
  'audit.verify': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/audit/verify',
    summary:
      'Check the chain, from the last signed checkpoint, or from the start with full=1; names the first bad link.',
    params: workspaceParams,
    query: z.object({ full: z.string().optional() }),
    response: z.object({
      ok: z.boolean(),
      checked: z.number().int(),
      fromSeq: z.number().int(),
      head: z.object({ seq: z.number().int(), hash: z.string() }).nullable(),
      broken: z
        .object({
          seq: z.number().int(),
          eventId: z.string().nullable(),
          reason: z.enum([
            'missing',
            'altered',
            'relinked',
            'truncated',
            'downgraded',
            'unverifiable',
            'unsigned',
          ]),
          detail: z.string(),
        })
        .nullable(),
      checkpoint: z.enum(['none', 'used', 'rejected', 'stale']),
    }),
  }),
  'search.workspace': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/search',
    summary:
      'Issues, documents, comments, chat, space threads and replies, and meetings matching a query, best first; one kind with type (thread includes replies), more with limit. Filters typed in q (from:@name, assignee:@name, in:#room, on:KEY, is:open|done, before:/after:YYYY-MM-DD, during:today|week|month) narrow it; with filters alone, the newest first.',
    params: workspaceParams,
    query: z.object({
      q: z.string().optional(),
      type: z.enum(SEARCH_KINDS).optional(),
      limit: z.coerce.number().int().min(1).max(SEARCH_LIMIT_MAX).optional(),
      /**
       * The searcher's IANA time zone, for the days the date filters mean;
       * UTC when absent or not one the server knows.
       */
      timeZone: z.string().max(64).optional(),
    }),
    response: z.object({
      query: z.string(),
      /** The filters that narrowed the search; any others in q were searched as words. */
      filters: z.array(z.object({ kind: z.enum(SEARCH_FILTER_KINDS), value: z.string() })),
      results: z.array(
        z.object({
          kind: z.enum(SEARCH_KINDS),
          id: uuid,
          title: z.string(),
          /**
           * An excerpt in plain text pieces, the matched terms marked. Never
           * markup: whatever the text says, it is shown as text.
           */
          parts: z.array(z.object({ text: z.string(), match: z.boolean() })),
          rank: z.number(),
          issueId: uuid.nullable(),
          projectId: uuid.nullable(),
          /** The room a message is in. */
          channelId: uuid.nullable(),
          /** The thread a thread hit is, or a reply is in. */
          threadId: uuid.nullable(),
        }),
      ),
    }),
  }),
} as const;
