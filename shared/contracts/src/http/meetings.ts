import { z } from 'zod';
import { MEETING_NOTES_MAX_LENGTH } from '../follow-ups.ts';
import { MY_QUORUM_RISKS_SHOWN } from '../quorum-outlook.ts';
import {
  createMeetingSchema,
  respondToMeetingSchema,
  updateMeetingSchema,
  uuid,
} from '../schemas.ts';
import { workspaceParams } from './common.ts';
import { contract, timestamp } from './contract.ts';

/** The id stays a plain string: one that is not a meeting is a 404, not a 400. */
const meetingParams = workspaceParams.extend({ meetingId: z.string() });

/** A meeting's notes as read: what they say, and who saved them last. */
const meetingNotes = z.object({
  notes: z.string(),
  updatedAt: timestamp.nullable(),
  updatedByName: z.string().nullable(),
  canEdit: z.boolean(),
});

/** A meeting as it is stored: the plan, with no conferencing behind it. */
const meeting = z.object({
  id: uuid,
  title: z.string(),
  agenda: z.string().nullable(),
  startsAt: timestamp,
  durationMinutes: z.number().int(),
  /** An organiser-supplied https link, or null when the meeting has no room. */
  joinUrl: z.string().nullable(),
  /** Set once called off; the row is kept so the past view can say so. */
  canceledAt: timestamp.nullable(),
  /** Null when the organiser's account has since been deleted. */
  organizerId: uuid.nullable(),
  /** The organiser's zone, which a weekly repeat keeps its time of day in (B8). */
  timeZone: z.string(),
  /** Weekly occurrences in all; null for a one-off. */
  repeatCount: z.number().int().nullable(),
  /**
   * The next occurrence still to come (or under way), for a repeat; the
   * first, for a one-off. `startsAt` stays the first.
   */
  nextStartsAt: timestamp,
  /**
   * When its notice went on the workspace's public record (title, start,
   * online or not, agenda; never the join link); null while it is not there.
   */
  noticePublishedAt: timestamp.nullable(),
  /** The board committee it is a meeting of (organization mode); null for none. */
  committeeId: uuid.nullable(),
});

/**
 * Fewer whole days of notice given than the workspace's rules ask for
 * (organization mode, with days of notice set); null when enough was
 * given or none is asked. Everyone who reads the meeting sees it.
 */
export const shortNoticeSchema = z
  .object({ givenDays: z.number().int(), askedDays: z.number().int() })
  .nullable();

/**
 * Quorum ahead of a meeting still to start (organization mode), from the
 * answers so far: the voting seats held on its day, counted per seat, and
 * how their holders answered. A heads-up, never a promise; quorum is
 * counted at the meeting. Null for a meeting past or called off, with no
 * voting seat held on its day, or outside organization mode.
 */
const quorumOutlookSchema = z.object({
  seats: z.number().int().nonnegative(),
  yes: z.number().int().nonnegative(),
  no: z.number().int().nonnegative(),
  maybe: z.number().int().nonnegative(),
  /** Held seats whose holder has not answered, or was not asked. */
  unanswered: z.number().int().nonnegative(),
  /** Voting seats nobody holds that day; not among `seats`. */
  vacant: z.number().int().nonnegative(),
  needed: z.number().int().nonnegative(),
  /** Fewer seats said yes than quorum needs. */
  atRisk: z.boolean(),
});

const attendee = z.object({
  userId: uuid,
  name: z.string(),
  response: z.enum(['pending', 'yes', 'no', 'maybe']),
});

/** The longest window `meetings.mine` answers for: a day and a day's grace. */
export const MY_MEETINGS_MAX_HOURS = 48;
export const MY_MEETINGS_LIMIT = 20;

export const meetingContracts = {
  'meetings.mine': contract({
    method: 'GET',
    path: '/me/meetings',
    summary:
      'Your meetings in a window (at most two days), in every workspace you are in, soonest first; called-off ones left out.',
    // The window comes from the browser, which knows where its day begins.
    query: z.object({
      from: z.iso.datetime({ offset: true }),
      to: z.iso.datetime({ offset: true }),
    }),
    response: z.object({
      meetings: z.array(
        meeting
          .pick({ id: true, title: true, startsAt: true, durationMinutes: true, joinUrl: true })
          .extend({
            workspaceId: uuid,
            workspaceName: z.string(),
            myResponse: z.enum(['pending', 'yes', 'no', 'maybe']),
          }),
      ),
    }),
  }),
  'meetings.quorumRisks': contract({
    method: 'GET',
    path: '/me/quorum-risks',
    summary: `Meetings you organise, or run as an owner or admin, in every workspace in organization mode you are in, starting today or tomorrow on the meeting’s clock, where fewer voting seats said yes than quorum needs; from the answers so far, soonest first, at most ${MY_QUORUM_RISKS_SHOWN}. An agent has none.`,
    response: z.object({
      meetings: z.array(
        z.object({
          meetingId: uuid,
          workspaceId: uuid,
          workspaceName: z.string(),
          title: z.string(),
          /** The next start: for a weekly meeting, its next week. */
          startsAt: timestamp,
          outlook: quorumOutlookSchema,
        }),
      ),
    }),
  }),
  'meetings.list': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/meetings',
    summary:
      'Upcoming meetings, soonest first (and those that ended in the last half hour), or past and called-off ones, latest first; only one committee’s when asked.',
    params: workspaceParams,
    // Anything but `past` reads as upcoming, as it always has.
    query: z.object({
      scope: z.enum(['upcoming', 'past']).catch('upcoming').optional(),
      /** Only the meetings of this committee. */
      committeeId: uuid.optional(),
    }),
    response: z.object({
      meetings: z.array(
        meeting.extend({
          organizerName: z.string().nullable(),
          attendees: z.array(attendee),
          /** Whether self check-in is open now (organization mode); never its code. */
          checkInOpen: z.boolean(),
          /** Its committee's name, beside its id; null for none. */
          committeeName: z.string().nullable(),
          shortNotice: shortNoticeSchema,
          quorumOutlook: quorumOutlookSchema.nullable(),
        }),
      ),
      /** Whether the workspace's public record is on, so a notice may go on it. */
      publicRecordOn: z.boolean(),
    }),
  }),
  'meetings.create': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/meetings',
    summary: 'Schedule a meeting; the organiser is an attendee who has said yes.',
    params: workspaceParams,
    body: createMeetingSchema,
    status: 201,
    response: z.object({ meeting }),
  }),
  'meetings.update': contract({
    method: 'PATCH',
    path: '/workspaces/:workspaceId/meetings/:meetingId',
    summary:
      'Change a meeting you organise, or call it off. A new title or agenda takes its notice off the public record, to be published again by choice; a new time alone keeps it up.',
    params: meetingParams,
    body: updateMeetingSchema,
    response: z.object({ meeting }),
  }),
  'meetings.delete': contract({
    method: 'DELETE',
    path: '/workspaces/:workspaceId/meetings/:meetingId',
    summary: 'Delete a meeting you organise.',
    params: meetingParams,
    status: 204,
    response: null,
  }),
  'meetings.respond': contract({
    method: 'POST',
    path: '/workspaces/:workspaceId/meetings/:meetingId/response',
    summary: 'Say whether you are coming.',
    params: meetingParams,
    body: respondToMeetingSchema,
    response: z.object({ ok: z.literal(true), response: z.enum(['yes', 'no', 'maybe']) }),
  }),
  'meetings.notice': contract({
    method: 'PUT',
    path: '/workspaces/:workspaceId/meetings/:meetingId/notice',
    summary:
      'Put a meeting’s notice on the workspace’s public record, or take it off: its title, start and time zone, whether it is online, and its agenda as written, never the join link. For its organiser or an admin; publishing needs a person (not an agent) with a confirmed email address, the record on and the meeting not cancelled. Taking it off works at any time. Already as asked changes nothing. A new title or agenda, or the record turned off, takes it off too.',
    params: meetingParams,
    body: z.object({ published: z.boolean() }),
    response: z.object({ noticePublishedAt: timestamp.nullable() }),
  }),
  'meetings.notes': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/meetings/:meetingId/notes',
    summary: 'A meeting’s notes, who last saved them and when, and whether you may write them.',
    params: meetingParams,
    response: meetingNotes,
  }),
  'meetings.saveNotes': contract({
    method: 'PUT',
    path: '/workspaces/:workspaceId/meetings/:meetingId/notes',
    summary:
      'Save a meeting’s notes, for anyone in it. With the time they were read, a save over someone else’s since is refused, not lost.',
    params: meetingParams,
    body: z.object({
      notes: z.string().max(MEETING_NOTES_MAX_LENGTH),
      /**
       * When the notes being replaced were saved, as read; null when they
       * never were. Always sent, so no save can skip the check.
       */
      basedOn: timestamp.nullable(),
    }),
    response: meetingNotes,
  }),
} as const;
