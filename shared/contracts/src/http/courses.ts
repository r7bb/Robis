import { z } from 'zod';
import {
  COURSE_CODE_MAX,
  COURSE_NAME_MAX,
  COURSE_ROLES,
  COURSE_TEAMS_MAX,
  COURSE_TERM_MAX,
  COURSES_PER_PERSON_MAX,
} from '../courses.ts';
import { ROSTER_MAX, ROSTER_PROBLEMS, ROSTER_TEXT_MAX } from '../roster.ts';
import { uuid } from '../schemas.ts';
import { TEAM_SIZE_MAX, TEAM_SIZE_MIN } from '../team-formation.ts';
import {
  BOARD_SIGNALS,
  CHARTER_SIGNALS,
  CHECKIN_SIGNALS,
  DECISION_SIGNALS,
} from '../team-health.ts';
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
      /** Made by this course ("Form teams") rather than joined. */
      made: z.boolean(),
      /** Nobody has ever joined it: the course's owner may delete a team it made. */
      empty: z.boolean(),
    }),
  ),
  /** Teams asked to join and not answered yet: the address asked, not the team's name. */
  asked: z.array(z.object({ workspaceId: uuid, requestedAt: timestamp })),
  /** People asked to teach the course who have not answered, by the address typed. */
  invited: z.array(z.object({ id: uuid, email: z.string(), invitedAt: timestamp })),
  /**
   * This course's team invitation mails over the last week: sent, waiting
   * for a later day under the daily mail budget, and not mailed at all
   * because the address had two course invitation mails that week already
   * (the invitation is there when they sign in).
   */
  mail: z.object({
    sent: z.number().int().nonnegative(),
    waiting: z.number().int().nonnegative(),
    held: z.number().int().nonnegative(),
  }),
});

/** A course as a team sees it: who teaches it, never more. */
const courseForTeam = z.object({
  id: uuid,
  name: z.string(),
  term: z.string(),
  code: z.string().nullable(),
  instructors: z.array(person),
});

/** A signal: its state and the day it is about (UTC), never a time. */
const signal = <S extends readonly [string, ...string[]]>(states: S) =>
  z.object({ state: z.enum(states), on: z.iso.date().nullable() });

/**
 * A team's health (`team-health.ts`): four signals about the team as a
 * whole, each a state and a date, never a name or a count. The same for
 * the instructors and for the team itself.
 */
const teamHealth = z.object({
  checkin: signal(CHECKIN_SIGNALS),
  charter: signal(CHARTER_SIGNALS),
  board: signal(BOARD_SIGNALS),
  decisions: signal(DECISION_SIGNALS),
});

const linkView = z.object({
  /**
   * The course this team is linked to, if any; its instructors read it as
   * observers. `health` is what they see of the team at a glance, shown
   * to the team as well; null while course mode is off.
   */
  course: courseForTeam
    .extend({
      linkedAt: timestamp,
      health: teamHealth.nullable(),
      /** The team's owner, so everyone in it knows whose team it is; null with none yet. */
      owner: z.object({ name: z.string() }).nullable(),
    })
    .nullable(),
  /** Courses asking this team to join; for its owners only (empty to anyone else). */
  requests: z.array(courseForTeam.extend({ requestedAt: timestamp })),
  /** Whether the reader may say yes or no, or leave the course: an owner. */
  mayAnswer: z.boolean(),
});

const teamSize = z.number().int().min(TEAM_SIZE_MIN).max(TEAM_SIZE_MAX);

/**
 * The teams proposed from a roster, kept until they are made. It holds
 * names and addresses, for the course's instructors only.
 */
const proposal = z.object({
  min: teamSize,
  max: teamSize,
  people: z.array(
    z.object({
      id: uuid,
      line: z.number().int().positive(),
      name: z.string(),
      email: z.string(),
      skills: z.array(z.string()),
      /** Hours of the week free, 0 (Monday 0:00) to 167. */
      free: z.array(z.number().int().min(0).max(167)),
    }),
  ),
  /** Each team's people by id, in roster order. */
  teams: z.array(z.array(uuid)),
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
      /** Courses asking you to teach them, to your confirmed address. */
      invitations: z.array(
        z.object({
          id: uuid,
          course: z.object({ name: z.string(), term: z.string(), code: z.string().nullable() }),
          invitedBy: z.string().nullable(),
          invitedAt: timestamp,
        }),
      ),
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
      'Ask someone to teach the course with you, by address (the course’s owner). They become an instructor only when they say yes, on their courses page. Answered the same whether or not the address has an account.',
    params: courseParams,
    body: z.object({ email: z.email().max(254) }),
    status: 202,
    response: z.object({ asked: z.literal(true) }),
  }),
  'courses.withdrawInstructor': contract({
    method: 'DELETE',
    path: '/courses/:courseId/instructor-invitations/:invitationId',
    summary: 'Withdraw an invitation to teach the course (the course’s owner).',
    params: courseParams.extend({ invitationId: uuid }),
    response: null,
  }),
  'courses.invitation.accept': contract({
    method: 'POST',
    path: '/courses/invitations/:invitationId',
    summary:
      'Say yes to teaching a course you were asked to, by your confirmed address: you become one of its instructors.',
    params: z.object({ invitationId: uuid }),
    response: z.object({ courseId: uuid }),
  }),
  'courses.invitation.decline': contract({
    method: 'DELETE',
    path: '/courses/invitations/:invitationId',
    summary: 'Say no to teaching a course you were asked to.',
    params: z.object({ invitationId: uuid }),
    response: null,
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
  'courses.deleteTeam': contract({
    method: 'DELETE',
    path: '/courses/:courseId/teams/:workspaceId/workspace',
    summary:
      'Delete a team the course made that nobody has joined (the course’s owner), with its waiting invitations.',
    params: courseTeamParams,
    response: null,
  }),

  'courses.health': contract({
    method: 'GET',
    path: '/courses/:courseId/health',
    summary:
      'For an instructor: each linked team’s health at a glance, four plain signals with a date and no names (check in round missed, charter not agreed, board quiet, no decisions lately). Each team sees its own. Teams not in course mode are left out.',
    params: courseParams,
    response: z.object({ teams: z.array(z.object({ workspaceId: uuid, health: teamHealth })) }),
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

  'courses.roster.get': contract({
    method: 'GET',
    path: '/courses/:courseId/roster',
    summary: 'The teams proposed from a roster, if one is waiting to be made into teams.',
    params: courseParams,
    response: z.object({ proposal: proposal.nullable() }),
  }),
  'courses.roster.propose': contract({
    method: 'POST',
    path: '/courses/:courseId/roster',
    summary:
      'Read a roster (CSV: name, email, optional skills and free times) and propose teams within the sizes, from skills and free hours alone. Any bad line is reported by number and nothing is kept; otherwise the roster replaces any before it until teams are made.',
    params: courseParams,
    body: z
      .object({
        csv: z.string().max(ROSTER_TEXT_MAX),
        min: teamSize,
        max: teamSize,
        /**
         * The instructor's word that they may share these students' names and
         * addresses with Robis for forming teams, and that the students are 16
         * or older (DRAFT wording, for lawyer review).
         */
        allowed: z.literal(true),
      })
      .refine((sizes) => sizes.min <= sizes.max, {
        message: 'The smallest size is above the largest',
      }),
    response: z.object({
      proposal: proposal.nullable(),
      problems: z.array(z.object({ line: z.number().int(), problem: z.enum(ROSTER_PROBLEMS) })),
      /** Columns the roster had that were not read. */
      ignored: z.array(z.string()),
      /** Why no teams were proposed from a roster that read well: none in it, or no count fits the sizes. */
      unformed: z.enum(['empty', 'sizes']).nullable(),
    }),
  }),
  'courses.roster.discard': contract({
    method: 'DELETE',
    path: '/courses/:courseId/roster',
    summary: 'Delete the roster and its proposal without making teams.',
    params: courseParams,
    response: null,
  }),
  'courses.roster.createTeams': contract({
    method: 'POST',
    path: '/courses/:courseId/roster/teams',
    summary:
      'Make the teams as finally arranged: one course mode workspace each, linked to the course, every person invited by email. The roster is then deleted; only the invitations remain.',
    params: courseParams,
    body: z.object({
      teams: z
        .array(
          z.object({
            name: z.string().trim().min(1).max(COURSE_NAME_MAX),
            people: z.array(uuid).min(1).max(TEAM_SIZE_MAX),
          }),
        )
        .min(1)
        .max(COURSE_TEAMS_MAX),
      /** The clock the teams' check ins open on. */
      timeZone: z.string().max(64).optional(),
      /** How many invitations the instructor was told would go: everyone on the roster. */
      confirmInvitations: z.number().int().min(1).max(ROSTER_MAX),
    }),
    status: 201,
    response: courseDetail,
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
