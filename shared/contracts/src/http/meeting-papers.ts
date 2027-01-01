import { z } from 'zod';
import {
  MEETING_PAPERS_MAX,
  MY_PAPERS_AHEAD_DAYS,
  PAPER_NOTE_MAX,
  PAPERS_RESEND_HOURS,
  SHARED_PAPER_NOTES_MAX,
} from '../meeting-papers.ts';
import { PAPERS_CHANGED_CHECKED } from '../papers-changed.ts';
import { PAPERS_TO_SEND_AHEAD_DAYS } from '../papers-to-send.ts';
import { hasControlCharacters, uuid } from '../schemas.ts';
import { workspaceParams } from './common.ts';
import { contract, timestamp } from './contract.ts';
import { shortNoticeSchema } from './meetings.ts';

/**
 * A meeting's papers (a board pack): the workspace documents to read
 * before it, in order. Whoever may read the meeting reads its papers, each
 * only where its document is theirs to open; whoever may manage the
 * meeting (its organiser, or an admin) sets them. Ids in paths stay plain
 * strings: one that is not here is a 404.
 */

const meetingParams = workspaceParams.extend({ meetingId: z.string() });
const paperParams = meetingParams.extend({ documentId: z.string() });

/** Someone else's note on a paper, shared with the others who may open it. */
const sharedNote = z.object({
  userId: uuid,
  /** The writer's display name. */
  name: z.string(),
  note: z.string(),
  /** When the note was last changed. */
  updatedAt: timestamp,
});

const paper = z.object({
  documentId: uuid,
  title: z.string(),
  position: z.number().int(),
  /** Whether you have marked it as read, for its words as they are now. */
  readByMe: z.boolean(),
  /**
   * Whether its words changed since you marked it as read: `readByMe` is
   * then false until you mark it again. False for a read marked before
   * versions were kept.
   */
  changedSinceRead: z.boolean(),
  /**
   * Whether its words changed since the papers were sent, or since the
   * people asked were last told it changed. Only for whoever may send the
   * papers, once they are sent; false for everyone else, and for a paper
   * added after sending.
   */
  changedSinceSent: z.boolean(),
  /**
   * How many people in the workspace today have marked it as read, for its
   * words as they are now (or before versions were kept).
   */
  readCount: z.number().int(),
  /** Who put it on the meeting; null once their account has gone. */
  addedByName: z.string().nullable(),
  /** Your own notes on it; null when you have none. */
  myNote: z.string().nullable(),
  /** Whether you have shared your note with the others who may open the paper. */
  myNoteShared: z.boolean(),
  /**
   * The notes others shared on it, newest first, at most
   * SHARED_PAPER_NOTES_MAX: only from people still in the workspace who may
   * still open the paper, never your own. Empty for an agent.
   */
  sharedNotes: z.array(sharedNote),
});

/** Your own notes on a paper as saved: null once cleared. */
const paperNote = z.object({
  myNote: z.string().nullable(),
  updatedAt: timestamp.nullable(),
  /** Whether the note is shared with the others who may open the paper; false once cleared. */
  shared: z.boolean(),
});

const papersAnswer = z.object({
  /** The meeting itself, so its pack can open with it. */
  meeting: z.object({
    title: z.string(),
    agenda: z.string().nullable(),
    startsAt: z.string(),
    /** The last week's start, for a weekly meeting; `startsAt` for a one-off. */
    lastStartsAt: z.string(),
    durationMinutes: z.number().int(),
    canceled: z.boolean(),
    /** The board committee it is a meeting of; null for none. */
    committeeName: z.string().nullable(),
    shortNotice: shortNoticeSchema,
  }),
  papers: z.array(paper),
  /** The people asked to the meeting who are in the workspace today. */
  attendeeCount: z.number().int(),
  /** Whether you may set the meeting's papers. */
  canEdit: z.boolean(),
  /** Whether you may send the papers to the people asked: as canEdit, but never an agent. */
  canSend: z.boolean(),
  /** When the papers were last sent to the people asked; null if never. */
  papersSentAt: timestamp.nullable(),
});

/** A meeting coming up with papers you have yet to read, for Your day. */
const meetingToReadFor = z.object({
  meetingId: uuid,
  workspaceId: uuid,
  workspaceName: z.string(),
  title: z.string(),
  /** The next start: for a weekly meeting, its next week. */
  startsAt: timestamp,
  /**
   * The papers you may open and have not marked as read, in order;
   * `changed` for one you had read whose words changed since.
   */
  unread: z.array(z.object({ documentId: uuid, title: z.string(), changed: z.boolean() })),
  /** How many papers on the meeting you may open, read or not. */
  total: z.number().int(),
});

/**
 * A coming meeting whose papers you may send and have not, with something
 * to chase or send, for Your day. Counts only: no paper or item is named.
 */
const meetingToSendFor = z.object({
  workspaceId: uuid,
  workspaceName: z.string(),
  meetingId: uuid,
  meetingTitle: z.string(),
  /** The next start: for a weekly meeting, its next week. */
  startsAt: timestamp,
  /** How many papers on the meeting you may open. */
  papers: z.number().int(),
  /** How many agenda items still wait for their paper, closed session items among them. */
  waiting: z.number().int(),
  /** How many of those are past the papers deadline. */
  late: z.number().int(),
  /** The papers deadline, in the meeting's time zone; null for none. */
  papersDueOn: z.string().nullable(),
  /**
   * How many people sending the papers would tell now: asked, not declined,
   * a person in the workspace today, not you, and able to open at least one
   * paper (left out while it has none). 0 when nobody would be told.
   */
  recipients: z.number().int(),
});

/**
 * A coming meeting whose papers you may send and were sent, with a paper
 * you may open whose words changed since, for Your day. Counts only: no
 * paper is named.
 */
const meetingChangedFor = z.object({
  workspaceId: uuid,
  workspaceName: z.string(),
  meetingId: uuid,
  meetingTitle: z.string(),
  /** The next start: for a weekly meeting, its next week. */
  startsAt: timestamp,
  /** How many papers you may open changed since they were sent, or since people were told. */
  changed: z.number().int(),
});

export const meetingPaperContracts = {
  'meetingPapers.mine': contract({
    method: 'GET',
    path: '/me/meeting-papers',
    summary: `Meetings you are asked to and have not declined, in every workspace you are in, starting within ${MY_PAPERS_AHEAD_DAYS} days, that carry papers you may open and have not marked as read; soonest first. Called-off meetings are left out. An agent has none.`,
    response: z.object({ meetings: z.array(meetingToReadFor) }),
  }),
  'meetingPapers.toSendMine': contract({
    method: 'GET',
    path: '/me/papers-to-send',
    summary: `Meetings whose papers you may send (their organiser, or an admin) and have not been sent, in every workspace you are in today, next starting within ${PAPERS_TO_SEND_AHEAD_DAYS} days, neither called off nor started (for a weekly meeting, its last week), that carry a paper or an agenda item still waiting for its paper; soonest first. Each with how many papers you may open, and how many items wait and are late, a closed session item counted only if you may read it in full and never named, and how many people sending them would tell now (asked, not declined, a person in the workspace today, not you, and able to open at least one paper, that part left out while it has none). An agent has none.`,
    response: z.object({ meetings: z.array(meetingToSendFor) }),
  }),
  'meetingPapers.changedMine': contract({
    method: 'GET',
    path: '/me/papers-changed',
    summary: `Meetings whose papers you may send (their organiser, or an admin) and were sent, in every workspace you are in today, next starting within ${PAPERS_TO_SEND_AHEAD_DAYS} days, neither called off nor started (for a weekly meeting, its last week), with a paper you may open whose words changed since it was sent or since the people asked were last told it changed; soonest first. Only the ${PAPERS_CHANGED_CHECKED} soonest such meetings with a sent paper you may open are checked. Each with how many papers changed, never which. An agent has none.`,
    response: z.object({ meetings: z.array(meetingChangedFor) }),
  }),
  'meetingPapers.list': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/meetings/:meetingId/papers',
    summary:
      'A meeting’s papers in order, each with whether you have read it and how many have (for its words as they are now), whether its words changed since you read it, your own note and the notes others shared on it, leaving out any document you may not open.',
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
  'meetingPapers.send': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/meetings/:meetingId/papers/send',
    summary: `Tell the people asked to a meeting, who have not declined and are still in the workspace, that its papers are ready, in the inbox and by email, each with how many they may open; nobody who may open none is told. For its organiser or an admin, never an agent, while the meeting has papers, stands and has not started (for a weekly meeting, its last week); once every ${PAPERS_RESEND_HOURS} hours. 409 no_recipients when nobody would be told, and then the wait does not start. The told count is everyone it was for, whatever their own notice settings.`,
    params: meetingParams,
    response: z.object({
      papersSentAt: timestamp,
      /** How many people were told. */
      told: z.number().int(),
    }),
  }),
  'meetingPapers.tellChanged': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/meetings/:meetingId/papers/:documentId/tell-changed',
    summary:
      'Tell the people asked to a meeting that one of its papers changed since the papers were sent, in the inbox and by email, naming the meeting and the paper: the people sending tells (not declined, still in the workspace, not you), but only those who may open that paper. For whoever may send the papers, never an agent, while the meeting stands and has not started. Once for each version of the words; then the paper no longer shows as changed since sent. 404 for a paper not on the meeting or one you may not open; 409 papers_not_sent before the papers were sent, paper_not_changed when its words are as sent (or it was added after sending), no_recipients when nobody would be told, and then it still shows as changed.',
    params: paperParams,
    response: z.object({
      /** How many people were told. */
      told: z.number().int(),
    }),
  }),
  'meetingPapers.read': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/meetings/:meetingId/papers/:documentId/read',
    summary:
      'Mark a paper as read by you, for its words as they are now. Already marked for the same words changes nothing; marked before its words changed, it is read again for the new words.',
    params: paperParams,
    response: null,
  }),
  'meetingPapers.note': contract({
    method: 'PUT',
    path: '/workspaces/:workspaceId/meetings/:meetingId/papers/:documentId/note',
    summary: `Save your own notes on a paper, at most ${PAPER_NOTE_MAX} characters; blank clears them. Unshared, only you read them. Shared, the others who may open the paper read them under it (people, not agents), at most ${SHARED_PAPER_NOTES_MAX} a paper, newest first; shared = false makes them yours alone again at once, and leaving shared out keeps the choice as it was, and leaving text out changes only the sharing (nothing when there is no note). Notes are in no workspace export, trail or realtime event. For people who may open the paper, not agents.`,
    params: paperParams,
    body: z
      .object({
        /** Left out, the words stay as they are and only the sharing changes. */
        text: z
          .string()
          .max(PAPER_NOTE_MAX, `Notes on a paper are at most ${PAPER_NOTE_MAX} characters`)
          .refine((value) => !hasControlCharacters(value), {
            message: 'Remove the control characters from the notes',
          })
          .optional(),
        /** Share the note with the others who may open the paper; left out, as it was (a new note is not shared). */
        shared: z.boolean().optional(),
      })
      .refine((body) => body.text !== undefined || body.shared !== undefined, {
        message: 'Send the notes, whether they are shared, or both',
      }),
    response: paperNote,
  }),
  'meetingPapers.unread': contract({
    method: 'DELETE',
    path: '/workspaces/:workspaceId/meetings/:meetingId/papers/:documentId/read',
    summary: 'Take back your mark that a paper was read. Not marked changes nothing.',
    params: paperParams,
    response: null,
  }),
} as const;
