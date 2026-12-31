import { generateSessionToken, hashPassword, removeAllSignInLinks } from '@robis/auth';
import {
  agentHandoffs,
  attachments,
  authTokens,
  boardSkillRatings,
  boardSkills,
  boardWatchers,
  calendarFeeds,
  celebrationReactions,
  charterAgreements,
  chatIdentities,
  checkinRatings,
  checkinResponses,
  clearMailStop,
  commentReactions,
  committeeMembers,
  committees,
  type Database,
  dashboards,
  decisionFollows,
  delegations,
  deletedPrivateBoards,
  deleteProofsOf,
  deleteStories,
  documentConfirmPeople,
  documentConfirmRounds,
  documentLinks,
  documentWatchers,
  enqueue,
  eraseDirect,
  erasureRequests,
  favourites,
  forgetDrafts,
  holdProofs,
  issueStars,
  issueWatchers,
  meetingAgendaItems,
  meetingAttendees,
  meetingPaperNotes,
  memberInterestConfirmations,
  memberInterests,
  memberNow,
  messageReactions,
  mutations,
  notifications,
  postReactions,
  posts,
  projectMembers,
  queueCoverPurge,
  queueKeysPurge,
  queuePostPhotoPurge,
  queueReceiptPurge,
  reimbursementReceipts,
  reimbursementRequests,
  removeWorkspace,
  retroVotes,
  riskIssues,
  risks,
  roomPollVotes,
  STORAGE_PURGE_JOB,
  sessions,
  spaceReplyReactions,
  spaceThreadFollows,
  spaceThreadReactions,
  stories,
  storyReactions,
  surveyPeople,
  surveys,
  type Tx,
  timeBlocks,
  timeEntries,
  timePollPeople,
  users,
  workspaceCharters,
  workspaceInvitations,
  workspaceMembers,
  workspaces,
} from '@robis/database';
import { contracts, seatToday } from '@robis/shared';
import { and, eq, inArray, isNotNull, like, ne, or, sql } from 'drizzle-orm';
import type { FastifyInstance, FastifyReply } from 'fastify';
import { forgetCourseRows } from '../account/course-leftovers.ts';
import { forgetCommitteeMembership } from '../committees/write.ts';
import { confirmItIsYou } from '../confirm-password.ts';
import { serve } from '../contract.ts';
import type { Env } from '../env.ts';
import { ApiError } from '../errors.ts';
import { forgetPersonInFields } from '../issues/field-values.ts';
import { forgetInTrash } from '../issues/trash.ts';
import { deleteProxiesOf, forgetProxies } from '../motions/proxy.ts';
import { currentUser, requireAuth } from '../plugins/authz.ts';
import { rateLimit } from '../plugins/rate-limit.ts';
import { secondFactorCheck } from '../second-factor.ts';
import { forgetSignups } from '../signup-sheets/places.ts';
import { forgetSkillRatings } from '../skills/write.ts';
import { twoFactorKeyOf } from '../two-factor-key.ts';

/** What a deleted account is called wherever its work still shows. */
const DELETED_NAME = 'Deleted user';

type Decision = { id: string; action: 'transfer'; to: string } | { id: string; action: 'delete' };

/** Workspaces this person owns with no other owner: each needs a decision. */
async function soleOwnedWorkspaces(db: Database, userId: string) {
  return db
    .select({ id: workspaces.id, name: workspaces.name })
    .from(workspaceMembers)
    .innerJoin(workspaces, eq(workspaces.id, workspaceMembers.workspaceId))
    .where(
      and(
        eq(workspaceMembers.userId, userId),
        eq(workspaceMembers.role, 'OWNER'),
        sql`not exists (select 1 from workspace_members o where o.workspace_id = ${workspaceMembers.workspaceId} and o.role = 'OWNER' and o.user_id <> ${userId})`,
      ),
    );
}

/** Hand a workspace on, or delete it with its files. */
async function settleWorkspace(tx: Tx, userId: string, decision: Decision) {
  if (decision.action === 'transfer') {
    const [heir] = await tx
      .update(workspaceMembers)
      // The kept observer_since column may be set only on a guest's seat.
      .set({ role: 'OWNER', observerSince: null })
      .where(
        and(
          eq(workspaceMembers.workspaceId, decision.id),
          eq(workspaceMembers.userId, decision.to),
          ne(workspaceMembers.userId, userId),
          memberNow(),
        ),
      )
      .returning({ userId: workspaceMembers.userId });
    if (!heir) {
      throw ApiError.badRequest(
        'A workspace can only be handed to one of its members',
        'transfer_target_not_member',
      );
    }
    return;
  }
  await removeWorkspace(tx, decision.id);
}

/** Empty the account of everything personal; the row stays for its work. */
async function emptyAccount(tx: Tx, userId: string) {
  // Their proof of work pages are held still in every workspace first,
  // before anything here touches a membership row (a publish takes the same
  // lock, then the membership row FOR SHARE; the other order could
  // deadlock), in one order so two erasures cannot cross. A publish under
  // way either finishes first and is deleted below, or waits and finds no
  // membership.
  for (const { workspaceId } of await tx
    .select({ workspaceId: workspaceMembers.workspaceId })
    .from(workspaceMembers)
    .where(eq(workspaceMembers.userId, userId))
    .orderBy(workspaceMembers.workspaceId)) {
    await holdProofs(tx, workspaceId, userId);
  }
  // Their places on sign-up sheets are given up as a leaver's are, each
  // waitlist moving up behind them, before the rows go with the account.
  // The same order as above: membership row, then each sheet and shift.
  for (const { workspaceId } of await tx
    .select({ workspaceId: workspaceMembers.workspaceId })
    .from(workspaceMembers)
    .where(eq(workspaceMembers.userId, userId))
    .orderBy(workspaceMembers.workspaceId)) {
    await forgetSignups(tx, workspaceId, userId, seatToday());
    // Committee places and skill ratings go the way a leaver's do, behind
    // the same membership lock, so a save naming them that is under way
    // finishes first and its rows are deleted here, never left behind.
    await forgetCommitteeMembership(tx, workspaceId, userId);
    await forgetSkillRatings(tx, workspaceId, userId);
    await forgetProxies(tx, workspaceId, userId);
  }
  // Deleted issues waiting in the Trash lose the same marks first, their rows
  // held, so a restore under way finishes before the live tables are emptied
  // and one after reads the emptied copy. (A restore also leaves out what a
  // deleted account did as a person, whatever the copy says.)
  await forgetInTrash(tx, userId);
  // A person field naming them is cleared on every board: the person it named is gone.
  await forgetPersonInFields(tx, userId);
  const [account] = await tx
    .select({
      avatarKind: users.avatarKind,
      avatarRef: users.avatarRef,
      email: users.email,
      emailVerifiedAt: users.emailVerifiedAt,
    })
    .from(users)
    .where(eq(users.id, userId));
  // A stop on mail to their own confirmed address goes with them. Only that
  // one: an address they asked to change to, or one they changed from, is
  // not proven theirs, and clearing its stop on deleting an account would
  // let a stranger turn mail back on to someone who complained.
  if (account?.email && account.emailVerifiedAt) await clearMailStop(tx, account.email);
  if (account?.avatarKind === 'photo' && account.avatarRef) {
    await enqueue(tx, STORAGE_PURGE_JOB, { keys: [account.avatarRef] });
  }

  // Stories are personal: they go with the account, files and all (B2).
  await deleteStories(tx, eq(stories.authorId, userId));
  // Their photo posts go too, files and all: a photo may be of them. Their
  // words stay under "Deleted user", like their messages; their reactions go.
  await queuePostPhotoPurge(tx, and(eq(posts.authorId, userId), isNotNull(posts.photoKey))!);
  await tx.delete(posts).where(and(eq(posts.authorId, userId), eq(posts.kind, 'photo')));
  await tx.delete(postReactions).where(eq(postReactions.userId, userId));
  // Their voice notes go, files and all: a recording is their voice. The
  // words typed out from one stay, as the rest of their comments do.
  const theirVoice = and(
    eq(attachments.uploaderId, userId),
    like(attachments.contentType, 'audio/%'),
  )!;
  // The keys of the rows this delete removed, and only those, are queued.
  const gone = await tx
    .delete(attachments)
    .where(theirVoice)
    .returning({ key: attachments.storageKey });
  await queueKeysPurge(
    tx,
    gone.map((row) => row.key),
  );
  // Their reimbursement requests go, receipts and all, unless the group
  // already approved or paid them: those stay for its accounts, from
  // "Deleted user". A draft, one still waiting, one sent back or one
  // withdrawn goes, with the notices that named it. What each was for is
  // also kept out of the audit log's hashed payload, as a personal field
  // the erasure below clears.
  const unsettled = and(
    eq(reimbursementRequests.requesterId, userId),
    inArray(reimbursementRequests.state, ['draft', 'submitted', 'sent_back', 'withdrawn']),
  )!;
  const unsettledIds = sql`(select id from ${reimbursementRequests} where ${unsettled})`;
  await queueReceiptPurge(tx, sql`${reimbursementReceipts.requestId} in ${unsettledIds}`);
  await tx
    .delete(notifications)
    .where(
      and(
        eq(notifications.entityType, 'reimbursement'),
        sql`${notifications.entityId} in ${unsettledIds}`,
      ),
    );
  await tx.delete(reimbursementRequests).where(unsettled);
  // Their stars and favourites are theirs alone, and go.
  await tx.delete(issueStars).where(eq(issueStars.userId, userId));
  await tx.delete(favourites).where(eq(favourites.userId, userId));
  // Their own dashboards go; shared ones stay for the workspace, with no maker.
  await tx
    .delete(dashboards)
    .where(and(eq(dashboards.ownerId, userId), eq(dashboards.shared, false)));
  await tx.update(dashboards).set({ ownerId: null }).where(eq(dashboards.ownerId, userId));
  // Their drafts go: nobody else ever read them. The links they made to
  // share documents keep working for the workspace, no longer saying who.
  await forgetDrafts(tx, userId, null);
  await tx
    .update(documentLinks)
    .set({ createdBy: null })
    .where(eq(documentLinks.createdBy, userId));
  await tx.delete(issueWatchers).where(eq(issueWatchers.userId, userId));
  await tx.delete(boardWatchers).where(eq(boardWatchers.userId, userId));
  // Off every board they were on; the people they added stay, no longer saying by whom.
  await tx.delete(projectMembers).where(eq(projectMembers.userId, userId));
  await tx.update(projectMembers).set({ addedBy: null }).where(eq(projectMembers.addedBy, userId));
  // Nor among who was on a private board since deleted.
  await tx
    .update(deletedPrivateBoards)
    .set({ memberIds: sql`array_remove(${deletedPrivateBoards.memberIds}, ${userId}::uuid)` })
    .where(sql`${userId}::uuid = any(${deletedPrivateBoards.memberIds})`);
  await tx.delete(documentWatchers).where(eq(documentWatchers.userId, userId));
  await tx.delete(decisionFollows).where(eq(decisionFollows.userId, userId));
  // Their agreements to team charters go: each says what they agreed to.
  // The trail keeps its `charter.agreed` events, as it keeps their other acts.
  await tx.delete(charterAgreements).where(eq(charterAgreements.userId, userId));
  // Their rows in the kept course tables go too: their answers to course
  // mode, and their place teaching any course (courses are no longer in
  // the app, but the rows made while they were are still theirs).
  await forgetCourseRows(tx, userId);
  await tx
    .update(workspaceCharters)
    .set({ chosenBy: null })
    .where(eq(workspaceCharters.chosenBy, userId));
  await tx.delete(spaceThreadFollows).where(eq(spaceThreadFollows.userId, userId));
  // Every kind of reaction goes: each says who reacted, and none is anyone's words.
  for (const table of [
    commentReactions,
    messageReactions,
    storyReactions,
    celebrationReactions,
    spaceThreadReactions,
    spaceReplyReactions,
  ]) {
    await tx.delete(table).where(eq(table.userId, userId));
  }
  // Their votes in room polls go as their reactions do: each says who chose
  // what. Polls they started stay, as their other messages do.
  await tx.delete(roomPollVotes).where(eq(roomPollVotes.userId, userId));
  // Their place on "find a time" polls goes, and their answers with it:
  // when they were free is about them. Polls they made stay, as meetings do.
  await tx.delete(timePollPeople).where(eq(timePollPeople.userId, userId));
  // They present no agenda item any more; the items stay, as meetings do.
  await tx
    .update(meetingAgendaItems)
    .set({ presenterId: null })
    .where(eq(meetingAgendaItems.presenterId, userId));
  // An item they took out of a consent agenda stays out, no longer saying by whom.
  await tx
    .update(meetingAgendaItems)
    .set({ pulledBy: null })
    .where(eq(meetingAgendaItems.pulledBy, userId));
  // Their read and confirm places go, confirmations and all, as their
  // register of interests' confirmations do: each says what they read and
  // when. Rounds they asked stay, no longer saying by whom.
  await tx.delete(documentConfirmPeople).where(eq(documentConfirmPeople.userId, userId));
  await tx
    .update(documentConfirmRounds)
    .set({ askedBy: null })
    .where(eq(documentConfirmRounds.askedBy, userId));
  // Risks they own are owned by nobody now, for someone in the team to take
  // on; the risks stay, as decisions do, and so does who added them.
  await tx.update(risks).set({ ownerId: null }).where(eq(risks.ownerId, userId));
  // Their places in surveys go: whether they answered and on which day.
  // What they answered stays, as it never named them; surveys they opened
  // stay, no longer saying by whom.
  await tx.delete(surveyPeople).where(eq(surveyPeople.userId, userId));
  await tx.update(surveys).set({ createdBy: null }).where(eq(surveys.createdBy, userId));
  // The issues they linked to risks stay linked, no longer saying by whom.
  await tx.update(riskIssues).set({ linkedBy: null }).where(eq(riskIssues.linkedBy, userId));
  // So do their +1s on retrospective cards; the cards they wrote stay, as their comments do.
  await tx.delete(retroVotes).where(eq(retroVotes.userId, userId));
  // Their check in answers go, words and all, and every rating they gave or
  // were given: each is about a person, and none is the workspace's work.
  await tx
    .delete(checkinRatings)
    .where(or(eq(checkinRatings.raterId, userId), eq(checkinRatings.rateeId, userId)));
  await tx.delete(checkinResponses).where(eq(checkinResponses.userId, userId));
  // Their register of interests goes, entries and confirmations: each is
  // about them, in their own words.
  await tx.delete(memberInterests).where(eq(memberInterests.userId, userId));
  await tx
    .delete(memberInterestConfirmations)
    .where(eq(memberInterestConfirmations.userId, userId));
  // Their own notes on meeting papers go: nobody else ever read them.
  await tx.delete(meetingPaperNotes).where(eq(meetingPaperNotes.userId, userId));
  // Their ratings of themselves in skills matrices go: each is about them.
  // Skills they added stay on the list, no longer saying by whom.
  await tx.delete(boardSkillRatings).where(eq(boardSkillRatings.userId, userId));
  await tx.update(boardSkills).set({ createdBy: null }).where(eq(boardSkills.createdBy, userId));
  // Delegations made to them by name stay in the register, as governance
  // records, naming nobody now: they read as made to someone who has left.
  // Those they added or ended stay too, no longer saying by whom.
  await tx.update(delegations).set({ personId: null }).where(eq(delegations.personId, userId));
  await tx.update(delegations).set({ createdBy: null }).where(eq(delegations.createdBy, userId));
  await tx.update(delegations).set({ endedBy: null }).where(eq(delegations.endedBy, userId));
  // Their places on board committees go, and no committee is chaired by
  // them now; committees they added stay, no longer saying by whom.
  await tx.update(committees).set({ chairId: null }).where(eq(committees.chairId, userId));
  await tx.delete(committeeMembers).where(eq(committeeMembers.userId, userId));
  await tx.update(committees).set({ createdBy: null }).where(eq(committees.createdBy, userId));
  // Every proxy they gave or held goes, past meetings' too, with the
  // instructions in them; the votes a proxy cast stay, as any vote does.
  await deleteProxiesOf(tx, userId);
  // Their direct messages go, as do the conversations they were in for
  // them: words written to a few people in private are not kept for those
  // people once the writer chose to leave entirely.
  await eraseDirect(tx, userId);
  // And the covers on their profiles, before the memberships go.
  await queueCoverPurge(tx, eq(workspaceMembers.userId, userId));
  await tx.delete(sessions).where(eq(sessions.userId, userId));
  // The calendar feed's address stops working with the account (B8).
  await tx.delete(calendarFeeds).where(eq(calendarFeeds.userId, userId));
  // Their Slack and Discord accounts are no longer linked to anyone here.
  await tx.delete(chatIdentities).where(eq(chatIdentities.userId, userId));
  await tx.delete(authTokens).where(eq(authTokens.userId, userId));
  // The Google, GitHub or company sign-ins linked to it: each names the
  // person (the provider's id for them, and the address it gave).
  await removeAllSignInLinks(tx, userId);
  await tx.delete(workspaceMembers).where(eq(workspaceMembers.userId, userId));
  // Their proof of work pages go, tombstones and all: each named them.
  await deleteProofsOf(tx, userId);
  await tx.delete(workspaceInvitations).where(eq(workspaceInvitations.userId, userId));
  await tx
    .update(workspaceInvitations)
    .set({ invitedBy: null })
    .where(eq(workspaceInvitations.invitedBy, userId));
  // Agents they added are no one's now, for admins alone to hand work to;
  // their hand-offs stay, no longer saying who asked.
  await tx.update(users).set({ createdBy: null }).where(eq(users.createdBy, userId));
  await tx.update(agentHandoffs).set({ askedBy: null }).where(eq(agentHandoffs.askedBy, userId));
  await tx.delete(notifications).where(eq(notifications.userId, userId));
  await tx.delete(mutations).where(eq(mutations.userId, userId));
  await tx.delete(meetingAttendees).where(eq(meetingAttendees.userId, userId));
  // Time they logged stays as the workspace's record of the work, under
  // "Deleted user"; the notes on it are their own words and go.
  await tx.update(timeEntries).set({ note: null }).where(eq(timeEntries.userId, userId));
  // The time they planned on issues was theirs alone, and goes.
  await tx.delete(timeBlocks).where(eq(timeBlocks.userId, userId));

  const tag = userId.replace(/-/g, '');
  await tx
    .update(users)
    .set({
      name: DELETED_NAME,
      email: `deleted+${tag}@robis.invalid`,
      username: `deleted_${tag.slice(0, 20)}`,
      // A password nobody knows, so nothing can sign in as it.
      passwordHash: await hashPassword(generateSessionToken()),
      avatarKind: null,
      avatarRef: null,
      avatarUpdatedAt: null,
      emailVerifiedAt: null,
      pendingEmail: null,
      pendingEmailAt: null,
      previousEmail: null,
      emailChangedAt: null,
      ageConfirmedAt: null,
      termsVersion: null,
      termsAcceptedAt: null,
      usernameConfirmedAt: null,
      homeLayout: null,
      sidebarGroups: null,
      locale: null,
      timeOff: [],
      deletedAt: sql`now()`,
    })
    .where(eq(users.id, userId));
  // The audit trail's personal fields and old usernames are erased by
  // audit:erase's own role, which this request asks for.
  await tx.insert(erasureRequests).values({ subjectId: userId });
}

/**
 * `DELETE /auth/me` (stage 1, item 10). Confirmed with the password; every
 * workspace you alone own needs a decision first (409 lists them); then, in
 * one transaction, each is handed on or deleted with its files, and the
 * account is emptied and an erasure requested. What you wrote in shared
 * workspaces stays, under "Deleted user". Confirmed with a provider in
 * place of the password, it asks for the two-factor code too when that is
 * on; the workspace decisions are checked first, so a missing one does
 * not use the confirmation up.
 */
export async function accountDeletionRoutes(
  app: FastifyInstance,
  opts: { db: Database; env: Env; clearSession: (reply: FastifyReply) => void },
) {
  const { db } = opts;
  const assertSecondFactor = secondFactorCheck(app, db, twoFactorKeyOf(opts.env));
  serve(
    app,
    contracts['auth.deleteAccount'],
    {
      preHandler: [requireAuth, rateLimit({ name: 'account-delete', limit: 10, windowMs: 60_000 })],
    },
    async (request, { body: input }, reply) => {
      const user = currentUser(request);
      const owned = await soleOwnedWorkspaces(db, user.id);
      const decisions = new Map(input.workspaces.map((d) => [d.id, d as Decision]));
      const undecided = owned.filter((w) => !decisions.has(w.id));
      if (undecided.length > 0) {
        return reply.status(409).send({
          error: 'workspace_decision_needed',
          message: 'Choose what happens to each workspace you alone own first',
          workspaces: undecided,
        });
      }
      await confirmItIsYou(db, request, user.id, input.password, async (by) => {
        if (by === 'provider') await assertSecondFactor(user.id, user.hasTwoFactor, input.code);
      });

      await db.transaction(async (tx) => {
        for (const workspace of owned) {
          await settleWorkspace(tx, user.id, decisions.get(workspace.id)!);
        }
        await emptyAccount(tx, user.id);
      });
      opts.clearSession(reply);
      return undefined;
    },
  );
}
