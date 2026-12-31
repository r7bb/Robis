import { z } from 'zod';
import { MEETING_PAPERS_MAX } from '../meeting-papers.ts';
import { uuid } from '../schemas.ts';
import { workspaceParams } from './common.ts';
import { contract } from './contract.ts';

/**
 * A meeting's papers (a board pack): the workspace documents to read
 * before it, in order. Whoever may read the meeting reads its papers, each
 * only where its document is theirs to open; whoever may manage the
 * meeting (its organiser, or an admin) sets them. Ids in paths stay plain
 * strings: one that is not here is a 404.
 */

const meetingParams = workspaceParams.extend({ meetingId: z.string() });
const paperParams = meetingParams.extend({ documentId: z.string() });

const paper = z.object({
  documentId: uuid,
  title: z.string(),
  position: z.number().int(),
  /** Whether you have marked it as read. */
  readByMe: z.boolean(),
  /** How many people in the workspace today have marked it as read. */
  readCount: z.number().int(),
  /** Who put it on the meeting; null once their account has gone. */
  addedByName: z.string().nullable(),
});

const papersAnswer = z.object({
  /** The meeting itself, so its pack can open with it. */
  meeting: z.object({
    title: z.string(),
    agenda: z.string().nullable(),
    startsAt: z.string(),
    durationMinutes: z.number().int(),
    canceled: z.boolean(),
  }),
  papers: z.array(paper),
  /** The people asked to the meeting who are in the workspace today. */
  attendeeCount: z.number().int(),
  /** Whether you may set the meeting's papers. */
  canEdit: z.boolean(),
});

export const meetingPaperContracts = {
  'meetingPapers.list': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/meetings/:meetingId/papers',
    summary:
      'A meeting’s papers in order, each with whether you have read it and how many have, leaving out any document you may not open.',
    params: meetingParams,
    response: papersAnswer,
  }),
  'meetingPapers.set': contract({
    method: 'PUT',
    path: '/workspaces/:workspaceId/meetings/:meetingId/papers',
    summary: `Set a meeting’s papers, in order, at most ${MEETING_PAPERS_MAX}: for its organiser or an admin. Each must be a published document of the workspace you may open. Papers kept keep their reads; a paper taken off loses them.`,
    params: meetingParams,
    body: z.object({
      documentIds: z
        .array(uuid)
        .max(MEETING_PAPERS_MAX, `A meeting has at most ${MEETING_PAPERS_MAX} papers`)
        .refine((ids) => new Set(ids).size === ids.length, 'Name each paper once'),
    }),
    response: papersAnswer,
  }),
  'meetingPapers.read': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/meetings/:meetingId/papers/:documentId/read',
    summary: 'Mark a paper as read by you. Already marked changes nothing.',
    params: paperParams,
    response: null,
  }),
  'meetingPapers.unread': contract({
    method: 'DELETE',
    path: '/workspaces/:workspaceId/meetings/:meetingId/papers/:documentId/read',
    summary: 'Take back your mark that a paper was read. Not marked changes nothing.',
    params: paperParams,
    response: null,
  }),
} as const;
