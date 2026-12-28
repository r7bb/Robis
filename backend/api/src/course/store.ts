import {
  charterOf,
  courseConsents,
  type Database,
  type Executor,
  users,
  workspaceMembers,
  workspaces,
} from '@robis/database';
import {
  COURSE_CONSENT_VERSION,
  type CourseAnswer,
  can,
  courseQuestionOpen,
  hasAgreedToCourse,
  mayObserve,
  ROLES,
  type Role,
} from '@robis/shared';
import { and, asc, eq, inArray, isNotNull, isNull } from 'drizzle-orm';
import type { FastifyRequest, preHandlerHookHandler } from 'fastify';
import { ApiError } from '../errors.ts';
import { currentMembership, currentUser } from '../plugins/authz.ts';

/**
 * Course mode and the observer (D5), read for the routes: the setting, the
 * team and each one's answer, and whether someone observes. Every read is
 * kept to the one workspace asked about.
 */

/** The roles asked about course mode: the team, as the contribution record has it. */
export const TEAM_ROLES = ROLES.filter((role) => can(role, 'contribution:read_own'));

/** Whether a workspace is for a course, its name, and whether check ins are on. */
export async function courseRowOf(db: Executor, workspaceId: string) {
  const [row] = await db
    .select({
      name: workspaces.name,
      on: workspaces.courseMode,
      checkinEveryWeeks: workspaces.checkinEveryWeeks,
    })
    .from(workspaces)
    .where(eq(workspaces.id, workspaceId));
  return row ?? null;
}

/**
 * Everyone in the team (people, a member or above, accounts not deleted),
 * by name, with their answer to course mode if they gave one.
 */
export async function teamAnswers(db: Executor, workspaceId: string) {
  const rows = await db
    .select({
      userId: users.id,
      name: users.name,
      answer: courseConsents.answer,
      version: courseConsents.version,
      answeredAt: courseConsents.answeredAt,
    })
    .from(workspaceMembers)
    .innerJoin(users, eq(users.id, workspaceMembers.userId))
    .leftJoin(
      courseConsents,
      and(
        eq(courseConsents.workspaceId, workspaceMembers.workspaceId),
        eq(courseConsents.userId, workspaceMembers.userId),
      ),
    )
    .where(
      and(
        eq(workspaceMembers.workspaceId, workspaceId),
        inArray(workspaceMembers.role, TEAM_ROLES),
        eq(users.kind, 'human'),
        isNull(users.deletedAt),
      ),
    )
    .orderBy(asc(users.name), asc(users.id));
  return rows.map((row) => {
    const stored =
      row.answer && row.version
        ? { answer: row.answer as CourseAnswer, version: row.version }
        : null;
    return {
      userId: row.userId,
      name: row.name,
      stored,
      answeredAt: row.answeredAt,
      agreed: hasAgreedToCourse(stored),
    };
  });
}

/** The guests here who observe, by name. */
async function observersOf(db: Executor, workspaceId: string) {
  return db
    .select({ userId: users.id, name: users.name })
    .from(workspaceMembers)
    .innerJoin(users, eq(users.id, workspaceMembers.userId))
    .where(
      and(
        eq(workspaceMembers.workspaceId, workspaceId),
        eq(workspaceMembers.role, 'GUEST'),
        isNotNull(workspaceMembers.observerSince),
      ),
    )
    .orderBy(asc(users.name), asc(users.id));
}

/** Guests who are people, who could be made the observer. */
async function guestsOf(db: Executor, workspaceId: string) {
  return db
    .select({ userId: users.id, name: users.name })
    .from(workspaceMembers)
    .innerJoin(users, eq(users.id, workspaceMembers.userId))
    .where(
      and(
        eq(workspaceMembers.workspaceId, workspaceId),
        eq(workspaceMembers.role, 'GUEST'),
        eq(users.kind, 'human'),
        isNull(users.deletedAt),
      ),
    )
    .orderBy(asc(users.name), asc(users.id));
}

/** Whether this member's seat is an observer's, as stored. */
export async function isObserverSeat(
  db: Executor,
  workspaceId: string,
  userId: string,
): Promise<boolean> {
  const [seat] = await db
    .select({ since: workspaceMembers.observerSince })
    .from(workspaceMembers)
    .where(and(eq(workspaceMembers.workspaceId, workspaceId), eq(workspaceMembers.userId, userId)));
  return seat?.since != null;
}

/** Who is reading, as course mode sees them. */
export type CourseViewer = { id: string; role: Role; agent: boolean };

/** Course mode as one reader may see it: their answer, and the team's only to the team. */
export async function courseStateFor(db: Executor, workspaceId: string, viewer: CourseViewer) {
  const row = await courseRowOf(db, workspaceId);
  if (!row) throw ApiError.notFound('Workspace not found');
  const inTeam = !viewer.agent && can(viewer.role, 'contribution:read_own');
  const mayConfigure = !viewer.agent && can(viewer.role, 'workspace:update');
  const [team, observers, guests, charter, observing] = await Promise.all([
    teamAnswers(db, workspaceId),
    observersOf(db, workspaceId),
    mayConfigure ? guestsOf(db, workspaceId) : Promise.resolve([]),
    inTeam ? charterOf(db, workspaceId) : Promise.resolve(null),
    viewer.role === 'GUEST' ? isObserverSeat(db, workspaceId, viewer.id) : Promise.resolve(false),
  ]);
  const mine = team.find((person) => person.userId === viewer.id);
  const current = mine?.stored && !courseQuestionOpen(mine.stored) ? mine : null;
  return {
    on: row.on,
    version: COURSE_CONSENT_VERSION,
    checkinsOn: row.checkinEveryWeeks !== null,
    charterDocumentId: charter?.documentId ?? null,
    mayConfigure,
    me: {
      asked: inTeam && mine !== undefined,
      observer: mayObserve({ role: viewer.role, observer: observing, agent: viewer.agent }),
      answer: current?.stored?.answer ?? null,
      answeredAt: current?.answeredAt ?? null,
    },
    people: inTeam
      ? team.map(({ userId, name, agreed }) => ({
          userId,
          name,
          standing: agreed ? ('agreed' as const) : ('not_yet' as const),
        }))
      : [],
    observers,
    guests,
  };
}

/** The reader as course mode sees them, from the request. */
export function viewerOf(request: FastifyRequest): CourseViewer {
  const user = currentUser(request);
  return { id: user.id, role: currentMembership(request).role, agent: user.kind === 'agent' };
}

/**
 * After `requireMembership`: the reader is this workspace's observer, a
 * guest an admin chose, while course mode is on, signed in themselves. An
 * agent never is, whatever its role (`observer:read` is withheld from
 * agents), and neither is a personal access token. Anyone else
 * in the workspace is refused with 403; a stranger already had a 404.
 */
export function requireObserver(db: Database): preHandlerHookHandler {
  return async (request: FastifyRequest) => {
    const viewer = viewerOf(request);
    const { workspaceId } = currentMembership(request);
    if (viewer.agent || request.agentToken) throw ApiError.forbidden('An agent never observes');
    // Read in Robis only: a token's reads could be scripted where nobody sees.
    if (request.personalToken) throw ApiError.forbidden('A token never observes');
    if (viewer.role !== 'GUEST') throw ApiError.forbidden('Only the observer reads this');
    const [row, observing] = await Promise.all([
      courseRowOf(db, workspaceId),
      isObserverSeat(db, workspaceId, viewer.id),
    ]);
    if (!row?.on || !mayObserve({ role: viewer.role, observer: observing, agent: viewer.agent })) {
      throw ApiError.forbidden('Only the observer reads this');
    }
  };
}

/**
 * For a guest who observes: the people in the team who have not said yes,
 * whose doings are left out of what the observer reads. Null for anyone
 * else, who reads as before.
 */
export async function hiddenFromObserver(
  db: Executor,
  workspaceId: string,
  viewer: CourseViewer,
): Promise<Set<string> | null> {
  if (viewer.agent || viewer.role !== 'GUEST') return null;
  if (!(await isObserverSeat(db, workspaceId, viewer.id))) return null;
  const team = await teamAnswers(db, workspaceId);
  return new Set(team.filter((person) => !person.agreed).map((person) => person.userId));
}
