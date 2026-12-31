import {
  type Executor,
  memberNow,
  resolutionSeats,
  resolutions,
  seats,
  seatTerms,
  workspaceMembers,
  workspaces,
} from '@robis/database';
import { can, MY_RESOLUTIONS_SHOWN, type Role } from '@robis/shared';
import { and, asc, eq, gt, gte, isNull, lte, ne, or } from 'drizzle-orm';
import { excerptOf } from './settle.ts';

type Asker = { id: string; hasTwoFactor: boolean };
type When = { today: string; now: Date };

/** The seats fixed on open resolutions that the asker holds today and has not answered. */
function waitingRows(db: Executor, user: Asker, ctx: When) {
  return db
    .select({
      id: resolutions.id,
      workspaceId: resolutions.workspaceId,
      workspaceName: workspaces.name,
      text: resolutions.text,
      closesAt: resolutions.closesAt,
      seatId: seats.id,
      seatName: seats.name,
      role: workspaceMembers.role,
    })
    .from(resolutionSeats)
    .innerJoin(resolutions, eq(resolutions.id, resolutionSeats.resolutionId))
    .innerJoin(workspaces, eq(workspaces.id, resolutions.workspaceId))
    .innerJoin(seats, eq(seats.id, resolutionSeats.seatId))
    .innerJoin(
      workspaceMembers,
      and(
        eq(workspaceMembers.workspaceId, resolutions.workspaceId),
        eq(workspaceMembers.userId, user.id),
        memberNow(),
      ),
    )
    .innerJoin(
      seatTerms,
      and(
        eq(seatTerms.seatId, resolutionSeats.seatId),
        eq(seatTerms.workspaceId, resolutionSeats.workspaceId),
        eq(seatTerms.userId, user.id),
        lte(seatTerms.startsOn, ctx.today),
        gte(seatTerms.endsOn, ctx.today),
      ),
    )
    .where(
      and(
        eq(resolutions.state, 'open'),
        gt(resolutions.closesAt, ctx.now),
        eq(workspaces.organizationMode, true),
        user.hasTwoFactor ? undefined : eq(workspaces.requireTwoFactor, false),
        isNull(seats.archivedAt),
        isNull(resolutionSeats.answer),
        // An interest an earlier holder declared leaves the seat to answer.
        or(
          eq(resolutionSeats.declared, false),
          isNull(resolutionSeats.answeredBy),
          ne(resolutionSeats.answeredBy, user.id),
        ),
      ),
    )
    .orderBy(asc(resolutions.closesAt), asc(resolutions.id), asc(seats.name))
    .limit(MY_RESOLUTIONS_SHOWN * 2);
}

/**
 * Written resolutions waiting on you, for Your day: open ones, in every
 * workspace in organization mode you are a member of (and may answer in),
 * where a seat fixed on them is yours today and has neither answered nor
 * declared an interest. Soonest to close first. One past its closing time
 * is not waiting on anyone, whether or not it has been settled yet.
 */
export async function myWaitingResolutions(db: Executor, user: Asker, ctx: When) {
  const rows = await waitingRows(db, user, ctx);
  return rows
    .filter((row) => can(row.role as Role, 'motion:take_part'))
    .slice(0, MY_RESOLUTIONS_SHOWN)
    .map(({ role: _role, text, ...row }) => ({ ...row, excerpt: excerptOf(text) }));
}
