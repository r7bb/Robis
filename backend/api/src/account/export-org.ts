import {
  duesMarks,
  duesPeriods,
  type Executor,
  memberInterestConfirmations,
  memberInterests,
  reimbursementReceipts,
  reimbursementRequests,
  seats,
  seatTerms,
  serviceHours,
  signupEntries,
  signupSheets,
  signupShifts,
  workspaces,
} from '@robis/database';
import { hoursOfQuarters } from '@robis/shared';
import { and, asc, count, eq } from 'drizzle-orm';

/** More than any one person files or holds; a bound all the same. */
const ROWS_MAX = 2_000;

/**
 * Organization mode in a person's own copy: the reimbursement requests they
 * filed (what for, how much, where each stands, and how many receipts went
 * with it; the receipt images stay on the request's page), the seats
 * they were given, with each term's dates, and their own dues marks (paid
 * or waived, when, and any note the keeper wrote), and the service hours
 * they logged (the day, the hours, what they did, their note, where each
 * stands and any reason it was declined), and the shifts they signed up
 * for on sign-up sheets (the sheet, its day, the shift, a place or the
 * waitlist, and when their hours were credited), and their own register of
 * interests with when they last confirmed it. Whatever workspace each is in,
 * and whether or not organization mode is on there now. Who marked or
 * decided them is another person, and stays out; so does who else signed up.
 */
export async function organizationOf(db: Executor, userId: string) {
  const [requests, terms, dues, hours, signups, interests, confirmations] = await Promise.all([
    db
      .select({
        workspace: workspaces.name,
        purpose: reimbursementRequests.purpose,
        amountMinor: reimbursementRequests.amountMinor,
        currency: reimbursementRequests.currency,
        spentOn: reimbursementRequests.spentOn,
        state: reimbursementRequests.state,
        submittedAt: reimbursementRequests.submittedAt,
        approvedAt: reimbursementRequests.approvedAt,
        paidOn: reimbursementRequests.paidOn,
        withdrawnAt: reimbursementRequests.withdrawnAt,
        createdAt: reimbursementRequests.createdAt,
        receipts: count(reimbursementReceipts.id),
      })
      .from(reimbursementRequests)
      .innerJoin(workspaces, eq(workspaces.id, reimbursementRequests.workspaceId))
      .leftJoin(
        reimbursementReceipts,
        and(
          eq(reimbursementReceipts.workspaceId, reimbursementRequests.workspaceId),
          eq(reimbursementReceipts.requestId, reimbursementRequests.id),
        ),
      )
      .where(eq(reimbursementRequests.requesterId, userId))
      .groupBy(reimbursementRequests.id, workspaces.name)
      .orderBy(asc(workspaces.name), asc(reimbursementRequests.createdAt))
      .limit(ROWS_MAX),
    db
      .select({
        workspace: workspaces.name,
        seat: seats.name,
        startsOn: seatTerms.startsOn,
        endsOn: seatTerms.endsOn,
      })
      .from(seatTerms)
      .innerJoin(
        seats,
        and(eq(seats.id, seatTerms.seatId), eq(seats.workspaceId, seatTerms.workspaceId)),
      )
      .innerJoin(workspaces, eq(workspaces.id, seatTerms.workspaceId))
      .where(eq(seatTerms.userId, userId))
      .orderBy(asc(workspaces.name), asc(seatTerms.startsOn))
      .limit(ROWS_MAX),
    db
      .select({
        workspace: workspaces.name,
        period: duesPeriods.name,
        amountMinor: duesPeriods.amountMinor,
        currency: duesPeriods.currency,
        dueOn: duesPeriods.dueOn,
        status: duesMarks.status,
        note: duesMarks.note,
        markedAt: duesMarks.markedAt,
      })
      .from(duesMarks)
      .innerJoin(
        duesPeriods,
        and(
          eq(duesPeriods.id, duesMarks.periodId),
          eq(duesPeriods.workspaceId, duesMarks.workspaceId),
        ),
      )
      .innerJoin(workspaces, eq(workspaces.id, duesMarks.workspaceId))
      .where(eq(duesMarks.memberId, userId))
      .orderBy(asc(workspaces.name), asc(duesPeriods.createdAt))
      .limit(ROWS_MAX),
    db
      .select({
        workspace: workspaces.name,
        servedOn: serviceHours.servedOn,
        quarters: serviceHours.quarters,
        what: serviceHours.what,
        note: serviceHours.note,
        status: serviceHours.status,
        declineReason: serviceHours.declineReason,
        loggedAt: serviceHours.loggedAt,
        decidedAt: serviceHours.decidedAt,
      })
      .from(serviceHours)
      .innerJoin(workspaces, eq(workspaces.id, serviceHours.workspaceId))
      .where(eq(serviceHours.memberId, userId))
      .orderBy(asc(workspaces.name), asc(serviceHours.servedOn), asc(serviceHours.loggedAt))
      .limit(ROWS_MAX),
    db
      .select({
        workspace: workspaces.name,
        sheet: signupSheets.title,
        heldOn: signupSheets.heldOn,
        shift: signupShifts.label,
        waitlisted: signupEntries.waitlisted,
        signedUpAt: signupEntries.signedUpAt,
        creditedAt: signupEntries.creditedAt,
      })
      .from(signupEntries)
      .innerJoin(signupShifts, eq(signupShifts.id, signupEntries.shiftId))
      .innerJoin(signupSheets, eq(signupSheets.id, signupShifts.sheetId))
      .innerJoin(workspaces, eq(workspaces.id, signupEntries.workspaceId))
      .where(eq(signupEntries.memberId, userId))
      .orderBy(asc(workspaces.name), asc(signupSheets.heldOn), asc(signupEntries.signedUpAt))
      .limit(ROWS_MAX),
    db
      .select({
        workspace: workspaces.name,
        kind: memberInterests.kind,
        description: memberInterests.description,
        since: memberInterests.since,
        watchFor: memberInterests.watchFor,
        createdAt: memberInterests.createdAt,
        updatedAt: memberInterests.updatedAt,
      })
      .from(memberInterests)
      .innerJoin(workspaces, eq(workspaces.id, memberInterests.workspaceId))
      .where(eq(memberInterests.userId, userId))
      .orderBy(asc(workspaces.name), asc(memberInterests.createdAt))
      .limit(ROWS_MAX),
    db
      .select({ workspace: workspaces.name, confirmedAt: memberInterestConfirmations.confirmedAt })
      .from(memberInterestConfirmations)
      .innerJoin(workspaces, eq(workspaces.id, memberInterestConfirmations.workspaceId))
      .where(eq(memberInterestConfirmations.userId, userId))
      .orderBy(asc(workspaces.name))
      .limit(ROWS_MAX),
  ]);
  return {
    reimbursementRequests: requests,
    seatTerms: terms,
    duesMarks: dues,
    serviceHours: hours.map(({ quarters, ...entry }) => ({
      ...entry,
      hours: hoursOfQuarters(quarters),
    })),
    signups: signups.map(({ waitlisted, ...signup }) => ({
      ...signup,
      status: waitlisted ? ('waiting' as const) : ('taken' as const),
    })),
    interests,
    interestConfirmations: confirmations,
  };
}
