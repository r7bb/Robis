import { z } from 'zod';
import { CHAT_PROVIDERS } from '../chat-bridge.ts';
import { DECISION_DISSENT_KINDS, DECISION_DISSENT_MAX } from '../decision-dissent.ts';
import {
  DECISION_CONFIDENCE,
  DECISION_OPTION_LABEL_MAX,
  DECISION_OPTION_REASON_MAX,
  DECISION_OPTIONS_MAX,
  DECISION_RATIONALE_MAX,
  DECISION_REPLACE_KINDS,
  DECISION_SOURCE_KINDS,
  DECISION_SOURCES_MAX,
  DECISION_STATEMENT_MAX,
  DECISION_STATES,
  DECISION_TITLE_MAX,
} from '../decisions.ts';
import { withoutHiddenMarks } from '../hidden-marks.ts';
import { dueDateSchema, uuid } from '../schemas.ts';
import { workspaceParams } from './common.ts';
import { contract, timestamp } from './contract.ts';
import { seatOwnerShape } from './seats.ts';

/**
 * Decisions: what a team chose, why, and what it set aside, keyed `DEC-12`
 * per workspace, with links to where it was said. Read by anyone who reads
 * the workspace, guests included; proposed by members and agents; decided
 * by its owner or an admin, never by an agent. Ids in paths stay plain
 * strings: one that is not here is a 404.
 */

/** Decisions one list answers with at most. */
export const DECISIONS_LIST_MAX = 200;

/** A line of text, trimmed and without hidden marks; nothing but those is blank. */
const line = (max: number, blank: string) =>
  z
    .string()
    .trim()
    .min(1, blank)
    .max(max, `Keep it to ${max} characters`)
    .transform((text) => withoutHiddenMarks(text).trim())
    .pipe(z.string().min(1, blank));

/** Plain text as written, without hidden marks: trimmed, and blank means none. */
const prose = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Keep it to ${max} characters`)
    .transform((text) => withoutHiddenMarks(text).trim() || null)
    .nullable();

const optionInput = z.object({
  label: line(DECISION_OPTION_LABEL_MAX, 'Name the option'),
  chosen: z.boolean().default(false),
  reason: prose(DECISION_OPTION_REASON_MAX).optional(),
});

const optionsInput = z
  .array(optionInput)
  .max(DECISION_OPTIONS_MAX, `Keep it to ${DECISION_OPTIONS_MAX} options`);

/** Where a decision came from, as asked for: what kind of thing, and its id. */
export const decisionSourceInput = z.object({
  kind: z.enum(DECISION_SOURCE_KINDS),
  refId: uuid,
});

const sourcesInput = z
  .array(decisionSourceInput)
  .max(DECISION_SOURCES_MAX, `Keep it to ${DECISION_SOURCES_MAX} sources`);

/** What a new decision says, whether started fresh or as a correction of another. */
export const decisionInput = z.object({
  title: line(DECISION_TITLE_MAX, 'Give the decision a title'),
  statement: line(DECISION_STATEMENT_MAX, 'Say what was decided'),
  rationale: prose(DECISION_RATIONALE_MAX).optional(),
  confidence: z.enum(DECISION_CONFIDENCE).optional(),
  ownerId: uuid.nullable().optional(),
  projectId: uuid.nullable().optional(),
  revisitOn: dueDateSchema.nullable().optional(),
  options: optionsInput.optional(),
  sources: sourcesInput.optional(),
});

/** A decision in a list or on a card. */
const decisionSummary = z.object({
  id: uuid,
  number: z.number().int().positive(),
  key: z.string(),
  title: z.string(),
  statement: z.string(),
  status: z.enum(DECISION_STATES),
  confidence: z.enum(DECISION_CONFIDENCE),
  projectId: uuid.nullable(),
  ownerId: uuid.nullable(),
  ownerName: z.string().nullable(),
  /** The seat that owns it (O1), or null. */
  ownerSeatId: uuid.nullable().default(null),
  proposedById: uuid.nullable(),
  decidedAt: timestamp.nullable(),
  revisitOn: z.string().nullable(),
  createdAt: timestamp,
  updatedAt: timestamp,
});

const decisionLink = z.object({ id: uuid, key: z.string(), title: z.string() });

const decisionOption = z.object({
  id: uuid,
  position: z.number().int().nonnegative(),
  label: z.string(),
  chosen: z.boolean(),
  reason: z.string().nullable(),
});

/**
 * A source as one reader sees it. `shown` is what they may open; `hidden`
 * is one they cannot read, told only by its kind; `gone` is one deleted
 * since. Ids and words are sent for `shown` alone.
 */
const decisionSource = z.object({
  kind: z.enum(DECISION_SOURCE_KINDS),
  state: z.enum(['shown', 'hidden', 'gone']),
  refId: uuid.nullable(),
  /** What it is called: a room's name, a thread's or meeting's title, an issue's key and title. */
  title: z.string().nullable(),
  /** A few words of it, for a message, reply or comment. */
  excerpt: z.string().nullable(),
  /** Where it lives, to link to it. */
  channelId: uuid.nullable(),
  threadId: uuid.nullable(),
  issueId: uuid.nullable(),
  projectId: uuid.nullable(),
  addedAt: timestamp,
});

/**
 * Whether the words still match what was decided. `intact`: they hash to
 * what the `decision.decided` event holds, and that event to its own hash.
 * `changed`: the words differ from what was decided. `event_altered`: the
 * event itself no longer holds. `event_missing`: decided, with no event to
 * check against. `proposed`: nothing decided yet.
 */
export const DECISION_VERIFY_STATES = [
  'proposed',
  'intact',
  'changed',
  'event_altered',
  'event_missing',
] as const;

const decisionVerification = z.object({
  state: z.enum(DECISION_VERIFY_STATES),
  /** The `decision.decided` event checked against, named by its place in the trail. */
  event: z.object({ id: uuid, seq: z.number().int().positive(), at: timestamp }).nullable(),
});

const historyEntry = z.object({
  seq: z.number().int().positive(),
  eventType: z.string(),
  at: timestamp,
  actorId: uuid.nullable(),
  actorName: z.string().nullable(),
});

/**
 * Words of dissent as written: trimmed, without hidden marks, and with no
 * control characters but line breaks and tabs, as a message's words are.
 */
const dissentWords = z
  .string()
  .trim()
  .min(1, 'Say what concerns you')
  .max(DECISION_DISSENT_MAX, `Keep it to ${DECISION_DISSENT_MAX} characters`)
  .refine(
    // biome-ignore lint/suspicious/noControlCharactersInRegex: matching them is the point.
    (value) => !/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(value),
    { message: 'Remove the control characters from it' },
  )
  .transform((text) => withoutHiddenMarks(text).trim())
  .pipe(z.string().min(1, 'Say what concerns you'));

/** An objection or concern on a decision, oldest first; never edited once posted. */
const decisionDissent = z.object({
  id: uuid,
  kind: z.enum(DECISION_DISSENT_KINDS),
  body: z.string(),
  authorId: uuid.nullable(),
  /** Null once the account is gone: the words stay, as a comment's do. */
  authorName: z.string().nullable(),
  /**
   * Who wrote it is left out for a course's observer, who reads a team's
   * decisions without who made them: then both the above are null.
   */
  authorHidden: z.boolean(),
  createdAt: timestamp,
});

const decisionDetail = z.object({
  decision: decisionSummary.extend({
    rationale: z.string().nullable(),
    proposedByName: z.string().nullable(),
    decidedById: uuid.nullable(),
    decidedByName: z.string().nullable(),
    replaces: decisionLink.extend({ how: z.enum(DECISION_REPLACE_KINDS) }).nullable(),
    replacedBy: decisionLink.nullable(),
    /** The seat that owns it and who holds that seat today. */
    ownerSeat: seatOwnerShape,
  }),
  options: z.array(decisionOption),
  sources: z.array(decisionSource),
  /**
   * The Slack or Discord message it was recorded from (X3), and the link
   * back to it on that app's own pages; null for one made in Robis. The link
   * is null when the app sent too little to build one.
   */
  chatSource: z
    .object({ provider: z.enum(CHAT_PROVIDERS), link: z.string().nullable() })
    .nullable(),
  history: z.array(historyEntry),
  /** Objections and concerns recorded on it, oldest first: shown first when it is looked at again. */
  dissent: z.array(decisionDissent),
  verification: decisionVerification,
  /**
   * The board as it was the moment this was decided (Rewind, R6): its own
   * board, or else that of the first issue it came from that the reader
   * may read, and the moment of its `decision.decided` event, to open the
   * board rewound to then. Null while proposed, with no board, or when the
   * reader may not read the board.
   */
  boardWhenDecided: z.object({ projectId: uuid, at: timestamp }).nullable(),
  following: z.boolean(),
  /** What the reader may do to it now. */
  may: z.object({
    edit: z.boolean(),
    changeOwner: z.boolean(),
    changeRevisit: z.boolean(),
    decide: z.boolean(),
    supersede: z.boolean(),
    addSource: z.boolean(),
    follow: z.boolean(),
    /** Record an objection or concern: anyone who reads it, but an agent or the observer. */
    dissent: z.boolean(),
  }),
});

const decisionParams = workspaceParams.extend({ decisionId: z.string() });

export const decisionContracts = {
  'decisions.list': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/decisions',
    summary:
      'A workspace’s decisions, newest first, filtered by board, status, owner or a revisit day that has come; with `q`, the ones whose title, statement or reasons match, best first.',
    params: workspaceParams,
    query: z.object({
      projectId: uuid.optional(),
      status: z.enum(DECISION_STATES).optional(),
      ownerId: uuid.optional(),
      /** Only those whose revisit day is on or before this day. */
      revisitBy: dueDateSchema.optional(),
      q: z.string().trim().max(200).optional(),
    }),
    response: z.object({ decisions: z.array(decisionSummary) }),
  }),
  'decisions.get': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/decisions/:decisionId',
    summary:
      'One decision with its options, the sources the reader may read, its history and whether its words still match what was decided.',
    params: decisionParams,
    response: decisionDetail,
  }),
  'decisions.byKey': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/decision-keys/:key',
    summary: 'A decision by its key, as `DEC-12`, for a card where the key is written.',
    params: workspaceParams.extend({ key: z.string().max(20) }),
    response: z.object({ decision: decisionSummary }),
  }),
  'decisions.linked': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/decisions-linked',
    summary:
      'The decisions that name one issue, document, meeting or thread as a source, for its page.',
    params: workspaceParams,
    query: z.object({ kind: z.enum(DECISION_SOURCE_KINDS), refId: uuid }),
    response: z.object({ decisions: z.array(decisionSummary) }),
  }),
  'decisions.create': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/decisions',
    summary:
      'Propose a decision: a title and a statement, and if wanted the reasons, the options weighed, an owner, a board, a day to look again and where it came from. Never a direct message as a source.',
    params: workspaceParams,
    body: decisionInput,
    status: 201,
    response: decisionDetail,
  }),
  'decisions.update': contract({
    method: 'PATCH',
    path: '/workspaces/:workspaceId/decisions/:decisionId',
    summary:
      'Change a proposed decision’s words, options, confidence or board; its owner and revisit day change at any time. Once decided its words never change.',
    params: decisionParams,
    body: z
      .object({
        title: line(DECISION_TITLE_MAX, 'Give the decision a title'),
        statement: line(DECISION_STATEMENT_MAX, 'Say what was decided'),
        rationale: prose(DECISION_RATIONALE_MAX),
        confidence: z.enum(DECISION_CONFIDENCE),
        ownerId: uuid.nullable(),
        projectId: uuid.nullable(),
        revisitOn: dueDateSchema.nullable(),
        options: optionsInput,
      })
      .partial()
      .refine((v) => Object.keys(v).length > 0, 'No fields to update'),
    response: decisionDetail,
  }),
  'decisions.decide': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/decisions/:decisionId/decide',
    summary:
      'Mark a proposed decision decided: its owner or an admin, never an agent. Its words are fixed from here, and a decision it replaces is superseded or reversed.',
    params: decisionParams,
    response: decisionDetail,
  }),
  'decisions.supersede': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/decisions/:decisionId/supersede',
    summary:
      'Propose a decision that supersedes a decided one. The old one stands until the new one is decided.',
    params: decisionParams,
    body: decisionInput,
    status: 201,
    response: decisionDetail,
  }),
  'decisions.reverse': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/decisions/:decisionId/reverse',
    summary:
      'Propose a decision that reverses a decided one, linked both ways. The old one stands until the new one is decided.',
    params: decisionParams,
    body: decisionInput,
    status: 201,
    response: decisionDetail,
  }),
  'decisions.follow': contract({
    method: 'PUT',
    path: '/workspaces/:workspaceId/decisions/:decisionId/follow',
    summary: 'Follow a decision, to hear when it is superseded or reversed, or stop.',
    params: decisionParams,
    body: z.object({ following: z.boolean() }),
    response: z.object({ following: z.boolean() }),
  }),
  'decisions.verify': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/decisions/:decisionId/verify',
    summary:
      'Check a decided decision’s words against the hash its `decision.decided` audit event holds, and that event against its own hash.',
    params: decisionParams,
    response: decisionVerification,
  }),
  'decisions.sources': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/decisions/:decisionId/sources',
    summary: 'Where a decision came from, as the reader may see it.',
    params: decisionParams,
    response: z.object({ sources: z.array(decisionSource) }),
  }),
  'decisions.addSource': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/decisions/:decisionId/sources',
    summary:
      'Link a decision to where it came from: a room message, a Space thread or reply, a meeting, an issue, a document or a comment. A direct message is refused. Adding one already there changes nothing.',
    params: decisionParams,
    body: decisionSourceInput,
    status: 201,
    response: z.object({ sources: z.array(decisionSource) }),
  }),
  'decisions.dissent': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/decisions/:decisionId/dissent',
    summary:
      'Record an objection or a concern on a proposed or decided decision. It never blocks the decision, is committed to in the audit trail by a hash of its words, and cannot be edited or taken back. Not an agent, and not the course observer.',
    params: decisionParams,
    body: z.object({ kind: z.enum(DECISION_DISSENT_KINDS), body: dissentWords }),
    status: 201,
    response: z.object({ dissent: z.array(decisionDissent) }),
  }),
  'decisions.revisitMine': contract({
    method: 'GET',
    path: '/decisions/revisit',
    summary:
      'The decided decisions you own that have a day to look again, across your workspaces, soonest first.',
    response: z.object({
      decisions: z.array(decisionSummary.extend({ workspaceId: uuid, workspaceName: z.string() })),
    }),
  }),
} as const;
