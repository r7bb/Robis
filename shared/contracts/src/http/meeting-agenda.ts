import { z } from 'zod';
import {
  AGENDA_ITEM_MINUTES_MAX,
  AGENDA_NOTES_MAX,
  AGENDA_PURPOSES,
  AGENDA_STEPS,
  AGENDA_TITLE_MAX,
  MEETING_AGENDA_MAX,
} from '../meeting-agenda.ts';
import { MOTION_STATES } from '../motions.ts';
import { uuid } from '../schemas.ts';
import { workspaceParams } from './common.ts';
import { contract } from './contract.ts';

/**
 * A meeting's agenda: its items in order, for every meeting. Whoever may
 * read the meeting reads its agenda; whoever may manage the meeting (its
 * organiser, or an admin) sets it, never an agent. An item's document
 * shows only to readers who may open it. A closed session item
 * (organization mode) shows in full only to members and up; anyone else
 * gets it with no title, notes, presenter or document. Ids in paths stay
 * plain strings: one that is not here is a 404.
 */

const meetingParams = workspaceParams.extend({ meetingId: z.string() });

const purpose = z.enum(AGENDA_PURPOSES);

const agendaItem = z.object({
  id: uuid,
  position: z.number().int(),
  /** Null for a closed session item you may not read (a guest or an agent). */
  title: z.string().nullable(),
  purpose,
  /** The minutes planned for it; null when none were. */
  minutes: z.number().int().nullable(),
  /** Who brings it; null for nobody, once their account has gone, or a closed item you may not read. */
  presenter: z.object({ id: uuid, name: z.string() }).nullable(),
  /** The document it rests on; null for none, one you may not open, or a closed item you may not read. */
  document: z.object({ id: uuid, title: z.string() }).nullable(),
  notes: z.string().nullable(),
  /** Discussed in closed session (organization mode): read in full by members and up only. */
  closed: z.boolean(),
  /** When it starts: the meeting's start, moved on by the minutes of the items before it. */
  startsAt: z.string(),
  /** When the chair started it in the meeting; null until then. */
  startedAt: z.string().nullable(),
  /** When the chair moved on from it; null while it runs or before. */
  endedAt: z.string().nullable(),
  /** On the consent agenda: adopted with the other consent items by one motion. */
  consent: z.boolean(),
  /**
   * Taken out of the consent agenda for discussion, by whom (null once
   * their account has gone) and when; null while it stays on, or for an
   * item not on it.
   */
  pulled: z
    .object({ by: z.object({ id: uuid, name: z.string() }).nullable(), at: z.string() })
    .nullable(),
});

/** The consent agenda as it stands, and what the reader may do with it. */
const consentSummary = z.object({
  /** How many items are on the consent agenda, taken out ones included. */
  items: z.number().int(),
  /** How many of them were taken out for discussion. */
  pulled: z.number().int(),
  /** The motion moved to adopt it, while one stands (not failed or withdrawn); else null. */
  motionId: uuid.nullable(),
  /** That motion's state; null with none. */
  motionState: z.enum(MOTION_STATES).nullable(),
  /** Whether you may take an item out (a member who takes part in motions, never an agent or a guest). */
  mayPull: z.boolean(),
  /** Whether you may move it (organization mode, holding a voting seat today). */
  mayMove: z.boolean(),
});

const agendaAnswer = z.object({
  items: z.array(agendaItem),
  /** Whether you may set the agenda. */
  canEdit: z.boolean(),
  /** The minutes of every item together. */
  totalMinutes: z.number().int(),
  /** How long the meeting is. */
  meetingMinutes: z.number().int(),
  /** The item running now in the meeting, and since when; null when none is. */
  running: z.object({ itemId: uuid, startedAt: z.string() }).nullable(),
  consent: consentSummary,
});

/** An item as the meeting before had it, to copy: no id, and no document. */
const copiedItem = z.object({
  title: z.string(),
  purpose,
  minutes: z.number().int().nullable(),
  /** Who brought it; null for nobody, or someone no longer in the workspace. */
  presenter: z.object({ id: uuid, name: z.string() }).nullable(),
  notes: z.string().nullable(),
  /** Whether it was on the consent agenda. */
  consent: z.boolean(),
  /** Whether it was a closed session item; false once organization mode is off. */
  closed: z.boolean(),
});

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullable()
    .optional()
    .transform((value) => (value ? value : null));

const agendaItemInput = z.object({
  /** The item's id when it is already on the agenda: it keeps its id, and a link you may not see. */
  id: uuid.optional(),
  title: z.string().trim().min(1).max(AGENDA_TITLE_MAX),
  purpose: purpose.default('discussion'),
  minutes: z.number().int().min(1).max(AGENDA_ITEM_MINUTES_MAX).nullable().optional(),
  presenterId: uuid.nullable().optional(),
  documentId: uuid.nullable().optional(),
  notes: optionalText(AGENDA_NOTES_MAX),
  /** On the consent agenda. Off, it is no longer taken out either. */
  consent: z.boolean().default(false),
  /** Discussed in closed session: only in organization mode, and never with `consent`. */
  closed: z.boolean().default(false),
});

export const meetingAgendaContracts = {
  'meetingAgenda.list': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/meetings/:meetingId/agenda',
    summary:
      'A meeting’s agenda in order, each item with when it starts; an item’s document shows only if you may open it, and a closed session item’s title, notes, presenter and document only to members and up.',
    params: meetingParams,
    response: agendaAnswer,
  }),
  'meetingAgenda.set': contract({
    method: 'PUT',
    path: '/workspaces/:workspaceId/meetings/:meetingId/agenda',
    summary: `Set a meeting’s agenda, in order, at most ${MEETING_AGENDA_MAX} items, replacing the one before: for its organiser or an admin, never an agent. A presenter must be in the workspace; a document must be a published one of the workspace you may open. An item is marked closed only in organization mode (400 closed_needs_organization; one already closed may stay so) and never also as a consent item (400 closed_not_consent); an editor who may not read closed items edits no agenda that has or would have one (403 closed_needs_member). An item sent back with its id and no document keeps a document you may not open, and stays taken out of the consent agenda while it stays on it.`,
    params: meetingParams,
    body: z.object({
      items: z
        .array(agendaItemInput)
        .max(MEETING_AGENDA_MAX, `An agenda has at most ${MEETING_AGENDA_MAX} items`)
        .refine((items) => {
          const ids = items.flatMap((item) => (item.id ? [item.id] : []));
          return new Set(ids).size === ids.length;
        }, 'Name each item once'),
    }),
    response: agendaAnswer,
  }),
  'meetingAgenda.step': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/meetings/:meetingId/agenda/step',
    summary:
      'Run the agenda in the meeting: `start` starts the first item (409 agenda_running once any has started); `next` ends the running item and starts the next not yet started, or only ends it after the last; `finish` ends the running item and starts none; both need one running (409 agenda_not_running); `reset` clears every item’s times. For the meeting’s organiser or an admin, never an agent; not for a cancelled meeting (409 meeting_canceled) or one without items (409 agenda_empty). Answers with the agenda as it now stands.',
    params: meetingParams,
    body: z.object({ action: z.enum(AGENDA_STEPS) }),
    response: agendaAnswer,
  }),
  'meetingAgenda.pull': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/meetings/:meetingId/agenda/:itemId/pull',
    summary:
      'Take an item off the consent agenda to discuss it: any member who takes part in motions, never a guest or an agent; not for a cancelled meeting (409 meeting_canceled). 409 not_consent for an item not on it; 409 consent_moved once a motion to adopt the consent agenda stands. Taking out an item already taken out changes nothing. Answers with the agenda as it now stands.',
    params: meetingParams.extend({ itemId: z.string() }),
    response: agendaAnswer,
  }),
  'meetingAgenda.moveConsent': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/meetings/:meetingId/agenda/consent-motion',
    summary:
      'Move one motion to adopt the consent agenda, in organization mode, as the holder of a voting seat, through the same checks as any motion. Robis writes its words in your language, listing the consent items not taken out, in order. 409 consent_empty with none; 409 consent_moved while one stands (not failed or withdrawn); 409 consent_too_long when the list is longer than a motion holds. It is then seconded, debated and voted on like any motion, and never amended. Answers with the agenda as it now stands.',
    params: meetingParams,
    body: z.object({ seatId: uuid.optional() }),
    status: 201,
    response: agendaAnswer,
  }),
  'meetingAgenda.previous': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/meetings/:meetingId/agenda/previous',
    summary:
      'The agenda of the meeting before, to copy into this one’s: the items of the latest earlier meeting in the workspace that has any, one of the same title first; null `from` when there is none. Without documents, and without a presenter no longer in the workspace; closed session items only for whoever may read them. Nothing is saved. For the meeting’s organiser or an admin, never an agent.',
    params: meetingParams,
    response: z.object({
      from: z.object({ meetingId: uuid, title: z.string(), startsAt: z.string() }).nullable(),
      items: z.array(copiedItem),
    }),
  }),
} as const;
