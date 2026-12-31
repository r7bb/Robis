import {
  attendanceExpectations,
  budgetLines,
  budgets,
  duesMarks,
  duesPeriods,
  type Executor,
  handoverItems,
  handovers,
  meetingPresence,
  meetingProxies,
  minutes,
  minutesVersions,
  motionInterests,
  motions,
  motionTotals,
  motionVotes,
  orgDates,
  quorumRules,
  reimbursementApprovers,
  reimbursementReceipts,
  reimbursementRequests,
  reimbursementSettings,
  reimbursementSteps,
  retroCards,
  retros,
  retroVotes,
  seats,
  seatTerms,
  serviceHours,
  serviceHoursGoals,
  signupEntries,
  signupSheets,
  signupShifts,
} from '@robis/database';
import { showsBreakdown } from '@robis/shared';
import { and, count, eq, ne } from 'drizzle-orm';
import { type ExportFile, extensionOf, without } from './rows.ts';

/**
 * The organization layer of a workspace export: seats and who held them,
 * handovers, the yearly dates, motions with their votes and the interests
 * declared on them, attendance and its expectation, minutes,
 * retrospectives, reimbursements, the dues record, service hours with
 * their goal, sign-up sheets and term budgets. A student
 * organization that leaves Robis takes with it what it knows, as an admin
 * reads it in the app.
 *
 * Left out on purpose: a secret ballot's record of which seats voted
 * (`motion_ballots`), a vote's totals the members' view does not show, who
 * gave a retrospective card its +1s, and reimbursement drafts. Each is
 * said where it is read below.
 */

/** What the rest of the export kept: boards, issues and documents, and the decisions shown. */
export type Kept = {
  board: (row: { projectId: string | null }) => boolean;
  issue: (row: { issueId: string | null }) => boolean;
  doc: (row: { documentId: string }) => boolean;
  decisionIds: ReadonlySet<string>;
};

/** An id the export holds, or null where it points at something left out. */
const shownOr = (id: string | null, shown: (id: string) => boolean) =>
  id !== null && shown(id) ? id : null;

async function seatRows(
  db: Executor,
  workspaceId: string,
  shown: { retro: (id: string) => boolean; doc: (id: string) => boolean },
) {
  return {
    // Every seat, archived ones too, so who held it stays readable; its
    // binder named only where that document is in the export.
    'seats.jsonl': (await db.select().from(seats).where(eq(seats.workspaceId, workspaceId))).map(
      (row) => ({ ...row, binderDocumentId: shownOr(row.binderDocumentId, shown.doc) }),
    ),
    'seat-terms.jsonl': await db
      .select()
      .from(seatTerms)
      .where(eq(seatTerms.workspaceId, workspaceId)),
    // A handover keeps its look back and its letter only where they are in the export.
    'handovers.jsonl': (
      await db.select().from(handovers).where(eq(handovers.workspaceId, workspaceId))
    ).map((row) => ({
      ...row,
      retroId: shownOr(row.retroId, shown.retro),
      letterDocumentId: shownOr(row.letterDocumentId, shown.doc),
    })),
    'handover-items.jsonl': await db
      .select()
      .from(handoverItems)
      .where(eq(handoverItems.workspaceId, workspaceId)),
    'org-dates.jsonl': await db
      .select()
      .from(orgDates)
      .where(eq(orgDates.workspaceId, workspaceId)),
  };
}

async function motionRows(db: Executor, workspaceId: string, kept: Kept) {
  const motionList = await db.select().from(motions).where(eq(motions.workspaceId, workspaceId));
  const motionOf = new Map(motionList.map((row) => [row.id, row]));
  // A vote's totals only where the members' view shows them: once it is
  // settled, and then for a roll call, or three votes or more
  // (`showsBreakdown`). Totals still counting, or too few to show, would
  // tell how a seat voted in a secret ballot or a small vote.
  const totals = (
    await db.select().from(motionTotals).where(eq(motionTotals.workspaceId, workspaceId))
  ).filter((row) => {
    const motion = motionOf.get(row.motionId);
    const settled = motion?.state === 'adopted' || motion?.state === 'failed';
    return settled && motion.method !== null && showsBreakdown(motion.method, row);
  });
  const minutesList = (
    await db.select().from(minutes).where(eq(minutes.workspaceId, workspaceId))
  ).filter(kept.doc);
  const minutesIds = new Set(minutesList.map((row) => row.id));
  return {
    // The quorum rule, and who the chair marked present: what quorum was counted from.
    'quorum-rules.jsonl': await db
      .select()
      .from(quorumRules)
      .where(eq(quorumRules.workspaceId, workspaceId)),
    'meeting-presence.jsonl': await db
      .select()
      .from(meetingPresence)
      .where(eq(meetingPresence.workspaceId, workspaceId)),
    // The share of meetings members are asked to be at, which the record compares with.
    'attendance-expectations.jsonl': await db
      .select()
      .from(attendanceExpectations)
      .where(eq(attendanceExpectations.workspaceId, workspaceId)),
    // A motion on minutes the export leaves out keeps none of them: not
    // the minutes' id, and not a correction's text, which is the minutes'
    // own words.
    'motions.jsonl': motionList.map((row) => ({
      ...row,
      decisionId: shownOr(row.decisionId, (id) => kept.decisionIds.has(id)),
      ...(row.minutesId !== null && !minutesIds.has(row.minutesId)
        ? { minutesId: null, minutesAction: null, minutesText: null, minutesTextHash: null }
        : {}),
    })),
    // Roll calls only (a secret ballot never writes here): each seat's vote
    // and who cast it, as every reader of the meeting sees it by seat and
    // the trail keeps it by person. A secret ballot's `motion_ballots`, the
    // seats that voted, stay out: members see only how many while it is
    // open, and the seats beside the totals would narrow who chose what.
    'motion-votes.jsonl': await db
      .select()
      .from(motionVotes)
      .where(eq(motionVotes.workspaceId, workspaceId)),
    // Interests declared on motions, with their notes: every reader of the
    // meeting sees them by seat, and who declared for the seat is kept as a
    // roll call vote's is.
    'motion-interests.jsonl': await db
      .select()
      .from(motionInterests)
      .where(eq(motionInterests.workspaceId, workspaceId)),
    // Proxies at meetings: which seat, who appointed, who votes for it and
    // when, never the instructions, which only the holder, the proxy and
    // owners and admins read in the app.
    'meeting-proxies.jsonl': (
      await db.select().from(meetingProxies).where(eq(meetingProxies.workspaceId, workspaceId))
    ).map((row) => without(row, 'instructions')),
    'motion-totals.jsonl': totals,
    // Minutes kept in a document on a private board the exporter is not on stay out.
    'minutes.jsonl': minutesList,
    'minutes-versions.jsonl': (
      await db.select().from(minutesVersions).where(eq(minutesVersions.workspaceId, workspaceId))
    ).filter((row) => minutesIds.has(row.minutesId)),
  };
}

async function retroRows(db: Executor, workspaceId: string, kept: Kept) {
  const retroList = (
    await db.select().from(retros).where(eq(retros.workspaceId, workspaceId))
  ).filter(kept.board);
  const retroIds = new Set(retroList.map((row) => row.id));
  // Who gave a card its +1s is never shown, only how many: counted, never listed.
  const votes = new Map(
    (
      await db
        .select({ cardId: retroVotes.cardId, votes: count() })
        .from(retroVotes)
        .where(eq(retroVotes.workspaceId, workspaceId))
        .groupBy(retroVotes.cardId)
    ).map((row) => [row.cardId, row.votes]),
  );
  // A card is not anonymous: the board shows its writer by name, so `authorId` stays.
  const cards = (await db.select().from(retroCards).where(eq(retroCards.workspaceId, workspaceId)))
    .filter((card) => retroIds.has(card.retroId))
    .map((card) => ({
      ...card,
      issueId: kept.issue(card) ? card.issueId : null,
      decisionId: shownOr(card.decisionId, (id) => kept.decisionIds.has(id)),
      votes: votes.get(card.id) ?? 0,
    }));
  return { retroIds, rows: { 'retros.jsonl': retroList, 'retro-cards.jsonl': cards } };
}

/**
 * Reimbursements. The export needs `workspace:export`, which only owners
 * and admins hold, as they hold `reimbursement:manage`: they read every
 * submitted request in the app (`reimbursements/access.ts`), so every one
 * leaves here. A draft is its requester's alone, admins' included, so
 * drafts and their receipts stay out. A receipt's bytes go under `files/`
 * and its storage key stays behind.
 */
async function reimbursementRows(db: Executor, workspaceId: string) {
  const requests = await db
    .select()
    .from(reimbursementRequests)
    .where(
      and(
        eq(reimbursementRequests.workspaceId, workspaceId),
        ne(reimbursementRequests.state, 'draft'),
      ),
    );
  const requestIds = new Set(requests.map((row) => row.id));
  const receipts = (
    await db
      .select()
      .from(reimbursementReceipts)
      .where(eq(reimbursementReceipts.workspaceId, workspaceId))
  ).filter((row) => requestIds.has(row.requestId));
  const files: ExportFile[] = receipts.map((row) => ({
    key: row.storageKey,
    path: `files/reimbursement-receipts/${row.id}.${extensionOf(row.contentType)}`,
  }));
  const fileOf = new Map(files.map((file) => [file.key, file.path]));
  const rows = {
    'reimbursement-settings.jsonl': await db
      .select()
      .from(reimbursementSettings)
      .where(eq(reimbursementSettings.workspaceId, workspaceId)),
    'reimbursement-approvers.jsonl': await db
      .select()
      .from(reimbursementApprovers)
      .where(eq(reimbursementApprovers.workspaceId, workspaceId)),
    'reimbursement-requests.jsonl': requests,
    'reimbursement-steps.jsonl': (
      await db
        .select()
        .from(reimbursementSteps)
        .where(eq(reimbursementSteps.workspaceId, workspaceId))
    ).filter((row) => requestIds.has(row.requestId)),
    'reimbursement-receipts.jsonl': receipts.map((row) => ({
      ...without(row, 'storageKey'),
      file: fileOf.get(row.storageKey) ?? null,
    })),
  };
  return { rows, files };
}

/**
 * The dues record: every period, archived ones too, and every mark with
 * who made it and its note. Owners and admins, the only ones who export,
 * keep the record in the app and read all of it. Marks of people who have
 * since left stay, as they do in the database: the record of who paid.
 */
async function duesRows(db: Executor, workspaceId: string) {
  return {
    'dues-periods.jsonl': await db
      .select()
      .from(duesPeriods)
      .where(eq(duesPeriods.workspaceId, workspaceId)),
    'dues-marks.jsonl': await db
      .select()
      .from(duesMarks)
      .where(eq(duesMarks.workspaceId, workspaceId)),
  };
}

/**
 * Service hours: every entry, waiting, approved or declined, with who
 * decided it and when, and the goal. Owners and admins, the only ones who export, read
 * them all in the app. A leaver's entries are already gone with them.
 */
async function serviceHourRows(db: Executor, workspaceId: string) {
  return {
    'service-hours.jsonl': await db
      .select()
      .from(serviceHours)
      .where(eq(serviceHours.workspaceId, workspaceId)),
    // The approved hours each member is asked to reach, which the record compares with.
    'service-hours-goals.jsonl': await db
      .select()
      .from(serviceHoursGoals)
      .where(eq(serviceHoursGoals.workspaceId, workspaceId)),
  };
}

/**
 * Sign-up sheets: every sheet, its shifts, and each sign-up with its place
 * or its spot on the waitlist and when its hours were credited. Owners
 * and admins, the only ones who export, read all of it in the app. A
 * leaver's sign-ups are already gone with them.
 */
async function signupRows(db: Executor, workspaceId: string) {
  return {
    'signup-sheets.jsonl': await db
      .select()
      .from(signupSheets)
      .where(eq(signupSheets.workspaceId, workspaceId)),
    'signup-shifts.jsonl': await db
      .select()
      .from(signupShifts)
      .where(eq(signupShifts.workspaceId, workspaceId)),
    'signup-entries.jsonl': await db
      .select()
      .from(signupEntries)
      .where(eq(signupEntries.workspaceId, workspaceId)),
  };
}

/**
 * Term budgets: every budget, archived or in use, and its lines with what
 * each plans and the dues period an income line collects. What counts
 * against a line is each request's `budgetLineId`, in
 * reimbursement-requests.jsonl. Every member reads budgets in the app.
 */
async function budgetRows(db: Executor, workspaceId: string) {
  return {
    'budgets.jsonl': await db.select().from(budgets).where(eq(budgets.workspaceId, workspaceId)),
    'budget-lines.jsonl': await db
      .select()
      .from(budgetLines)
      .where(eq(budgetLines.workspaceId, workspaceId)),
  };
}

/** The organization layer's rows, by file name, with the receipts they point at. */
export async function organizationRows(db: Executor, workspaceId: string, kept: Kept) {
  const retro = await retroRows(db, workspaceId, kept);
  const money = await reimbursementRows(db, workspaceId);
  const rows: Record<string, readonly object[]> = {
    ...(await seatRows(db, workspaceId, {
      retro: (id) => retro.retroIds.has(id),
      doc: (id) => kept.doc({ documentId: id }),
    })),
    ...(await motionRows(db, workspaceId, kept)),
    ...retro.rows,
    ...money.rows,
    ...(await duesRows(db, workspaceId)),
    ...(await serviceHourRows(db, workspaceId)),
    ...(await signupRows(db, workspaceId)),
    ...(await budgetRows(db, workspaceId)),
  };
  return { rows, files: money.files };
}
