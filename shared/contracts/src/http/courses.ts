import { z } from 'zod';
import {
  COURSE_CODE_MAX,
  COURSE_NAME_MAX,
  COURSE_ROLES,
  COURSE_TERM_MAX,
  COURSES_PER_PERSON_MAX,
} from '../courses.ts';
import { uuid } from '../schemas.ts';
import { workspaceParams } from './common.ts';
import { contract, timestamp } from './contract.ts';
import {
  observerCheckins,
  observerDecisions,
  observerOverview,
  observerPeriodQuery,
  observerRecord,
} from './course.ts';

/**
 * A course above team workspaces. An instructor (a person with a confirmed
 * address, never a visitor's sandbox or an agent) makes a course, adds
 * co-instructors, and asks course mode teams to join; a team's owner says
 * yes or no. Instructors read each linked team exactly as its observer
 * does (`observer.*`), each look in the team's own activity, and nothing
 * more. Everything here is kept to the course's own instructors: anyone
 * else is answered 404, as if there were no course.
 */

const courseParams = z.object({ courseId: uuid });
const courseTeamParams = courseParams.extend({ workspaceId: uuid });
const person = z.object({ userId: uuid, name: z.string() });

const trimmed = (max: number) => z.string().trim().min(1).max(max);

const courseInput = z.object({
  name: trimmed(COURSE_NAME_MAX),
  term: trimmed(COURSE_TERM_MAX),
  code: trimmed(COURSE_CODE_MAX).nullable().optional(),
});

const courseSummary = z.object({
  id: uuid,
  name: z.string(),
  term: z.string(),
  code: z.string().nullable(),
  /** The reader's own place on it. */
  role: z.enum(COURSE_ROLES),
});

const courseDetail = z.object({
  course: courseSummary,
  instructors: z.array(person.extend({ role: z.enum(COURSE_ROLES) })),
  /** Teams linked to the course, by name. */
  teams: z.array(
    z.object({
      workspaceId: uuid,
      name: z.string(),
      linkedAt: timestamp,
      /** Instructors read a team only while it is in course mode. */
      courseMode: z.boolean(),
    }),
  ),
  /** Teams asked to join and not answered yet: the address asked, not the team's name. */
  asked: z.array(z.object({ workspaceId: uuid, requestedAt: timestamp })),
});

/** A course as a team sees it: who teaches it, never more. */
const courseForTeam = z.object({
  id: uuid,
  name: z.string(),
  term: z.string(),
  code: z.string().nullable(),
  instructors: z.array(person),
});

const linkView = z.object({
  /** The course this team is linked to, if any; its instructors read it as observers. */
  course: courseForTeam.extend({ linkedAt: timestamp }).nullable(),
  /** Courses asking this team to join; for its owners only (empty to anyone else). */
  requests: z.array(courseForTeam.extend({ requestedAt: timestamp })),
  /** Whether the reader may say yes or no, or leave the course: an owner. */
  mayAnswer: z.boolean(),
});

export const courseInstructorContracts = {
  'courses.list': contract({
    method: 'GET',
    path: '/courses',
    summary: 'The courses you teach, with how many teams each has.',
    response: z.object({
      courses: z.array(courseSummary.extend({ teams: z.number().int().nonnegative() })),
      /** Whether you may make a course: a person with a confirmed address, not a sandbox. */
      mayCreate: z.boolean(),
    }),
  }),
  'courses.create': contract({
    method: 'POST',
    path: '/courses',
    summary: `Make a course (a name, a term, an optional code); you are its owner. A person with a confirmed address only, never a sandbox or an agent; at most ${COURSES_PER_PERSON_MAX} at once.`,
    body: courseInput,
    status: 201,
    response: courseDetail,
  }),
  'courses.get': contract({
    method: 'GET',
    path: '/courses/:courseId',
    summary: 'A course you teach: its instructors, its linked teams and the teams asked to join.',
    params: courseParams,
    response: courseDetail,
  }),
  'courses.delete': contract({
    method: 'DELETE',
    path: '/courses/:courseId',
    summary:
      'Delete a course (its owner). Its teams stay as they are, no longer linked to anything.',
    params: courseParams,
    response: null,
  }),
  'courses.addInstructor': contract({
    method: 'POST',
    path: '/courses/:courseId/instructors',
    summary:
      'Add a co-instructor by the confirmed address of their existing account (the course’s owner).',
    params: courseParams,
    body: z.object({ email: z.email().max(254) }),
    response: courseDetail,
  }),
  'courses.removeInstructor': contract({
    method: 'DELETE',
    path: '/courses/:courseId/instructors/:userId',
    summary:
      'Remove an instructor (the owner), or leave the course yourself. An owner who leaves hands the course to the instructor there longest; the last to leave deletes it.',
    params: courseParams.extend({ userId: uuid }),
    response: null,
  }),
  'courses.askTeam': contract({
    method: 'POST',
    path: '/courses/:courseId/teams',
    summary:
      'Ask a course mode team to join, by its address or id. The team’s owner says yes or no; nothing is linked until they do. Answered the same whatever the address names.',
    params: courseParams,
    body: z.object({ workspace: z.string().trim().min(1).max(500) }),
    status: 202,
    response: z.object({ asked: z.literal(true) }),
  }),
  'courses.removeTeam': contract({
    method: 'DELETE',
    path: '/courses/:courseId/teams/:workspaceId',
    summary: 'Take a team off the course, or withdraw the request to join. The team stays.',
    params: courseTeamParams,
    response: null,
  }),

  'courses.team.overview': contract({
    method: 'GET',
    path: '/courses/:courseId/teams/:workspaceId/observer',
    summary:
      'For an instructor, on a linked team in course mode: what the team’s observer reads, the people who agreed by name and the rest only as not yet agreed. In the team’s activity.',
    params: courseTeamParams,
    response: observerOverview,
  }),
  'courses.team.record': contract({
    method: 'GET',
    path: '/courses/:courseId/teams/:workspaceId/observer/people/:userId',
    summary:
      'For an instructor: one agreed member’s record as counts, as the team’s observer reads it. In the team’s activity.',
    params: courseTeamParams.extend({ userId: uuid }),
    query: observerPeriodQuery,
    response: observerRecord,
  }),
  'courses.team.checkins': contract({
    method: 'GET',
    path: '/courses/:courseId/teams/:workspaceId/observer/checkins',
    summary:
      'For an instructor: the team’s check in rounds as counts for the whole team, as the observer reads them. In the team’s activity.',
    params: courseTeamParams,
    response: observerCheckins,
  }),
  'courses.team.decisions': contract({
    method: 'GET',
    path: '/courses/:courseId/teams/:workspaceId/observer/decisions',
    summary:
      'For an instructor: the team’s decisions without who made them, as the observer reads them. In the team’s activity.',
    params: courseTeamParams,
    response: observerDecisions,
  }),

  'course.link.get': contract({
    method: 'GET',
    path: '/workspaces/:workspaceId/course/link',
    summary:
      'For the team: the course it is linked to and who teaches it, and, for its owners, courses asking it to join.',
    params: workspaceParams,
    response: linkView,
  }),
  'course.link.answer': contract({
    method: 'PUT',
    path: '/workspaces/:workspaceId/course/link/:courseId',
    summary:
      'An owner’s yes or no to a course asking this team to join. Yes needs course mode on, and the team on no other course.',
    params: workspaceParams.extend({ courseId: uuid }),
    body: z.object({ accept: z.boolean() }),
    response: linkView,
  }),
  'course.link.leave': contract({
    method: 'DELETE',
    path: '/workspaces/:workspaceId/course/link',
    summary: 'An owner takes the team off its course; its instructors stop reading it at once.',
    params: workspaceParams,
    response: linkView,
  }),
} as const;
