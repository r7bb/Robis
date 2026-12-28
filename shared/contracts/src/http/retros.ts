import { z } from 'zod';
import { withoutHiddenMarks } from '../hidden-marks.ts';
import { RETRO_CARD_MAX, RETRO_COLUMNS, RETRO_SUBJECT_KINDS } from '../retros.ts';
import { uuid } from '../schemas.ts';
import { workspaceParams } from './common.ts';
import { contract, timestamp } from './contract.ts';

/**
 * Retrospectives: one for a board's cycle or milestone, in three columns,
 * with cards members add and +1, each able to become an issue or a
 * decision. Read by anyone who may read the board, never by a course
 * team's observer; written by whoever may edit its issues while it is
 * open; read only once closed. Ids in paths stay plain strings: one that
 * is not here is a 404.
 */

const projectParams = workspaceParams.extend({ projectId: z.string() });
const retroParams = workspaceParams.extend({ retroId: z.string() });
const cardParams = retroParams.extend({ cardId: z.string() });

/** A card's words: trimmed, without hidden marks, not blank. */
const cardBody = z
  .string()
  .trim()
  .min(1, 'Write something on the card')
  .max(RETRO_CARD_MAX, `Keep it to ${RETRO_CARD_MAX} characters`)
  .transform((text) => withoutHiddenMarks(text).trim())
  .pipe(z.string().min(1, 'Write something on the card'));

/** A retrospective in a board's list: what it looks back on and how far it got. */
const retroSummary = z.object({
  id: uuid,
  projectId: uuid,
  subjectKind: z.enum(RETRO_SUBJECT_KINDS),
  subjectId: uuid,
  /** The cycle's or milestone's name. */
  subjectName: z.string(),
  cards: z.number().int().nonnegative(),
  createdAt: timestamp,
  closedAt: timestamp.nullable(),
});

/** What a card became, by key, to link to. */
const madeLink = z.object({ id: uuid, key: z.string() });

const retroCard = z.object({
  id: uuid,
  column: z.enum(RETRO_COLUMNS),
  body: z.string(),
  authorId: uuid.nullable(),
  authorName: z.string().nullable(),
  createdAt: timestamp,
  votes: z.number().int().nonnegative(),
  votedByMe: z.boolean(),
  issue: madeLink.nullable(),
  decision: madeLink.nullable(),
});

const retroDetail = z.object({
  retro: retroSummary.extend({
    projectName: z.string(),
    createdByName: z.string().nullable(),
    closedByName: z.string().nullable(),
  }),
  cards: z.array(retroCard),
  /** What the reader may do now. */
  may: z.object({
    write: z.boolean(),
    close: z.boolean(),
    makeIssue: z.boolean(),
    makeDecision: z.boolean(),
  }),
});

export const retroContracts = {
  'retros.list': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/projects/:projectId/retros',
    summary: 'A board’s retrospectives, one per cycle or milestone, newest first.',
    params: projectParams,
    response: z.object({ retros: z.array(retroSummary) }),
  }),
  'retros.create': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/projects/:projectId/retros',
    summary:
      'Start the retrospective for one of the board’s cycles or milestones. A second for the same one is refused.',
    params: projectParams,
    body: z.object({ subjectKind: z.enum(RETRO_SUBJECT_KINDS), subjectId: uuid }),
    status: 201,
    response: retroDetail,
  }),
  'retros.get': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/retros/:retroId',
    summary: 'One retrospective with its cards, their +1s and what each became.',
    params: retroParams,
    response: retroDetail,
  }),
  'retros.addCard': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/retros/:retroId/cards',
    summary: 'Add a card to a column of an open retrospective.',
    params: retroParams,
    body: z.object({ column: z.enum(RETRO_COLUMNS), body: cardBody }),
    status: 201,
    response: retroDetail,
  }),
  'retros.vote': contract({
    method: 'PUT',
    path: '/workspaces/:workspaceId/retros/:retroId/cards/:cardId/vote',
    summary: '+1 a card, once per person, or take the +1 back, while the retrospective is open.',
    params: cardParams,
    body: z.object({ voted: z.boolean() }),
    response: retroDetail,
  }),
  'retros.cardToIssue': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/retros/:retroId/cards/:cardId/issue',
    summary: 'File an issue on the retrospective’s board from a card, which then links to it.',
    params: cardParams,
    status: 201,
    response: retroDetail,
  }),
  'retros.cardToDecision': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/retros/:retroId/cards/:cardId/decision',
    summary: 'Propose a decision from a card, which then links to it.',
    params: cardParams,
    status: 201,
    response: retroDetail,
  }),
  'retros.close': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/retros/:retroId/close',
    summary: 'Close a retrospective: from then on it is read only.',
    params: retroParams,
    response: retroDetail,
  }),
} as const;
