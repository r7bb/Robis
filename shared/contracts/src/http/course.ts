import { z } from 'zod';
import { COURSE_ANSWERS, courseConsentSchema } from '../consent.ts';
import { CONTRIBUTION_CATEGORIES, CONTRIBUTION_MIN_COUNT } from '../contribution.ts';
import { OBSERVER_MIN_AGREED, OBSERVER_MIN_ANSWERED, OBSERVER_MIN_RATERS } from '../course.ts';
import { DECISION_CONFIDENCE, DECISION_STATES } from '../decisions.ts';
import { uuid } from '../schemas.ts';
import { workspaceParams } from './common.ts';
import { contract, timestamp } from './contract.ts';

/**
 * Course mode and the observer (D5). The setting, each member's answer to
 * what will be recorded and who can see it, and an admin's choice of a
 * guest as the observer; then the observer's own reads, each written to
 * the audit trail. An observer reads counts only: never a rating, never
 * who rated whom, never a note, and nothing of anyone who has not said yes.
 */

const day = z.iso.date();

/** Agreed to course mode as it reads now, or not yet (no answer, an older one, or no). */
const standing = z.enum(['agreed', 'not_yet']);

const course = z.object({
  on: z.boolean(),
  /** The version of the words a member is asked about; answer with it. */
  version: z.string(),
  /** Check ins are on (course mode turns them on; an admin may change them after). */
  checkinsOn: z.boolean(),
  /** The workspace's team charter, if it has one; null for guests. */
  charterDocumentId: uuid.nullable(),
  /** Whether the reader may turn course mode on or off and choose the observer. */
  mayConfigure: z.boolean(),
  me: z.object({
    /** In the team, so asked: a person who is a member, an admin or an owner. */
    asked: z.boolean(),
    /** The reader is the observer here. */
    observer: z.boolean(),
    /** Their answer to the words as they read now; null if none yet. */
    answer: z.enum(COURSE_ANSWERS).nullable(),
    answeredAt: timestamp.nullable(),
  }),
  /**
   * Everyone asked, and whether they agreed; to the team only (a guest sees
   * an empty list). A no and no answer read the same: not yet agreed.
   */
  people: z.array(z.object({ userId: uuid, name: z.string(), standing })),
  /** Who observes, for everyone here to see. */
  observers: z.array(z.object({ userId: uuid, name: z.string() })),
  /** Guests who could be made the observer, for those who may choose; empty otherwise. */
  guests: z.array(z.object({ userId: uuid, name: z.string() })),
});

const categoryName = z.enum(CONTRIBUTION_CATEGORIES);

/** The period of a record an observer asks for; widened to whole weeks. */
export const observerPeriodQuery = z.object({ from: day.optional(), to: day.optional() });

/** What an observer reads, the same for a team's own observer and a linked course's instructors. */
export const observerOverview = z.object({
  workspace: z.string(),
  agreed: z.array(z.object({ userId: uuid, name: z.string() })),
  /** Not yet agreed: a name, and nothing more. */
  notYet: z.array(z.object({ name: z.string() })),
});

export const observerRecord = z.object({
  user: z.object({ id: uuid, name: z.string() }),
  from: day,
  to: day,
  minCount: z.literal(CONTRIBUTION_MIN_COUNT),
  categories: z.array(
    z.object({
      category: categoryName,
      /** Null below the ten. */
      count: z.number().int().nonnegative().nullable(),
      /** True for every count under ten, none included. */
      fewerThanTen: z.boolean(),
    }),
  ),
});

export const observerCheckins = z.object({
  rounds: z.array(
    z.object({
      opensOn: day,
      closesAt: timestamp,
      agreed: z.number().int().nonnegative(),
      /** True when the round is below the floors: then answered and ratings are null. */
      tooFewToShow: z.boolean(),
      answered: z.number().int().nonnegative().nullable(),
      ratings: z
        .object({
          yes: z.number().int().nonnegative(),
          partly: z.number().int().nonnegative(),
          no: z.number().int().nonnegative(),
        })
        .nullable(),
    }),
  ),
});

export const observerDecisions = z.object({
  decisions: z.array(
    z.object({
      id: uuid,
      key: z.string(),
      title: z.string(),
      statement: z.string(),
      status: z.enum(DECISION_STATES),
      confidence: z.enum(DECISION_CONFIDENCE),
      decidedAt: timestamp.nullable(),
      createdAt: timestamp,
    }),
  ),
});

export const courseContracts = {
  'course.get': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/course',
    summary:
      'Whether this team is for a course, your own answer to what is recorded and who can see it, who in the team has agreed, and who observes.',
    params: workspaceParams,
    response: course,
  }),
  'course.set': contract({
    method: 'PUT',
    path: '/workspaces/:workspaceId/course',
    summary:
      'Turn course mode on or off (workspace:update). On turns on check ins every 4 weeks if they were off, and asks each member in the team. Off ends any observer.',
    params: workspaceParams,
    body: z.object({
      on: z.boolean(),
      /** The clock check ins open on, if course mode turns them on; the workspace's otherwise. */
      timeZone: z.string().max(64).optional(),
    }),
    response: course,
  }),
  'course.answer': contract({
    method: 'PUT',
    path: '/workspaces/:workspaceId/course/consent',
    summary:
      'Your answer, as a person in the team: yes, the observer may read your record as counts; or no. Refused with 409 when the words changed since the page showed them. Kept in your account’s own history too.',
    params: workspaceParams,
    body: courseConsentSchema,
    response: course,
  }),
  'course.setObserver': contract({
    method: 'PUT',
    path: '/workspaces/:workspaceId/course/observers/:userId',
    summary:
      'Make a guest the observer, or stop (member:set_role). Only a guest who is a person, only while course mode is on.',
    params: workspaceParams.extend({ userId: uuid }),
    body: z.object({ observer: z.boolean() }),
    response: course,
  }),

  'observer.overview': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/observer',
    summary:
      'For the observer: the people in the team, those who agreed by name with a way to their record, the rest only as not yet agreed. Written to the audit trail.',
    params: workspaceParams,
    response: observerOverview,
  }),
  'observer.record': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/observer/people/:userId',
    summary: `For the observer: one agreed member's contribution record as counts per category, in whole weeks (Monday to Sunday by UTC, the period asked for widened to them), below ${CONTRIBUTION_MIN_COUNT} events only that there were fewer, never the events. 404 for anyone who has not agreed. Written to the audit trail.`,
    params: workspaceParams.extend({ userId: uuid }),
    query: observerPeriodQuery,
    response: observerRecord,
  }),
  'observer.checkins': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/observer/checkins',
    summary: `For the observer: each check in round that is over, as counts for the team as a whole among those who agreed: how many answered, and every rating added up. Shown only with at least ${OBSERVER_MIN_AGREED} agreed, ${OBSERVER_MIN_ANSWERED} answers and ${OBSERVER_MIN_RATERS} raters; below that the round is its dates and tooFewToShow. Never one person’s ratings, never who rated whom, never a note. Written to the audit trail.`,
    params: workspaceParams,
    response: observerCheckins,
  }),
  'observer.decisions': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/observer/decisions',
    summary:
      'For the observer: the team’s decisions, newest first, without who proposed, owns or decided each. Written to the audit trail.',
    params: workspaceParams,
    response: observerDecisions,
  }),
} as const;
