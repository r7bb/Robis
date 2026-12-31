import { listSignInLinks } from '@robis/auth';
import {
  accountEvents,
  answerReminders,
  boardWatchers,
  calendarFeeds,
  channels,
  charterAgreements,
  chatIdentities,
  dashboards,
  decisionFollows,
  decisions,
  documentAuthorCounts,
  documents,
  documentText,
  documentWatchers,
  type Executor,
  favourites,
  issues,
  loadDocument,
  mailStopOf,
  memberNow,
  messages,
  notificationSettings,
  passkeys,
  personalAccessTokens,
  projectMembers,
  projectRowVisibleTo,
  projects,
  roomPollOptions,
  roomPolls,
  roomPollVotes,
  savedReplies,
  sessions,
  timeBlocks,
  twoFactor,
  users,
  workspaceMembers,
  workspaces,
} from '@robis/database';
import { type ChatProvider, decisionKey, readDashboardWidgets } from '@robis/shared';
import { and, asc, desc, eq, gt, sql } from 'drizzle-orm';
import { checkinsOf } from './export-checkins.ts';
import { committeesOf } from './export-committees.ts';
import { documentConfirmationsOf } from './export-confirmations.ts';
import { delegationsToYou } from './export-delegations.ts';
import { organizationOf } from './export-org.ts';
import { paperNotesOf } from './export-paper-notes.ts';
import { proofPagesOf } from './export-proofs.ts';
import { proxiesOf } from './export-proxies.ts';
import { risksOwnedBy } from './export-risks.ts';
import { skillRatingsOf } from './export-skills.ts';
import { surveysAskedOf } from './export-surveys.ts';
import { timePollAnswersOf } from './export-time-polls.ts';

/**
 * A copy of the account details Robis keeps about one person, gathered for
 * the account holder. Each read names its columns, so nothing secret can come along by
 * accident: no password hash, token or session hash, sealed two-factor
 * secret, recovery code, passkey key or calendar link. Providers linked for
 * signing in come with the id each gave the person and the address it gave. What the person wrote
 * inside a workspace belongs to that workspace and leaves in its export,
 * apart from their drafts, which are theirs alone.
 */

/** The trail's newest entries kept in a copy; far beyond any real account. */
const TRAIL_MAX = 10_000;
/** More than any account can hold of each list below; a bound all the same. */
const LIST_MAX = 1_000;
/** Time blocks: a few years of full weeks. */
const TIME_BLOCKS_KEPT_MAX = 20_000;
/** Days of writing: years of daily writing across many documents. */
const WRITING_DAYS_MAX = 20_000;

async function accountOf(db: Executor, userId: string) {
  const [row] = await db
    .select({
      id: users.id,
      email: users.email,
      emailConfirmedAt: users.emailVerifiedAt,
      pendingEmail: users.pendingEmail,
      previousEmail: users.previousEmail,
      name: users.name,
      username: users.username,
      createdAt: users.createdAt,
      localTimeZone: users.localTimeZone,
      statusEmoji: users.statusEmoji,
      statusText: users.statusText,
      statusUntil: users.statusUntil,
      quietFrom: users.quietFrom,
      quietUntil: users.quietUntil,
      quietZone: users.quietZone,
      pushPausedUntil: users.pushPausedUntil,
      weeklySummary: users.weeklySummary,
      locale: users.locale,
      timeOff: users.timeOff,
      ageConfirmedAt: users.ageConfirmedAt,
      termsVersion: users.termsVersion,
      termsAcceptedAt: users.termsAcceptedAt,
    })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  if (!row) return null;
  const { statusEmoji, statusText, statusUntil, quietFrom, quietUntil, quietZone, ...rest } = row;
  // Whether Robis stopped mailing the address (a bounce or a spam
  // complaint): said in words, never the fingerprint it is kept by.
  // Only for a confirmed address, as on the account page (`mail-stop.ts`).
  const stop = row.emailConfirmedAt ? await mailStopOf(db, row.email) : null;
  return {
    ...rest,
    mailStopped: stop ? { reason: stop.reason, since: stop.firstSeenAt } : null,
    status:
      statusEmoji || statusText
        ? { emoji: statusEmoji, text: statusText, until: statusUntil }
        : null,
    quietHours:
      quietFrom !== null && quietUntil !== null
        ? { from: quietFrom, until: quietUntil, zone: quietZone }
        : null,
  };
}

async function workspacesOf(db: Executor, userId: string) {
  const rows = await db
    .select({
      id: workspaces.id,
      name: workspaces.name,
      role: workspaceMembers.role,
      joinedAt: workspaceMembers.createdAt,
      title: workspaceMembers.title,
      workingOn: workspaceMembers.workingOn,
      bio: workspaceMembers.bio,
      pronouns: workspaceMembers.pronouns,
      company: workspaceMembers.company,
      school: workspaceMembers.school,
      location: workspaceMembers.location,
      website: workspaceMembers.website,
      links: workspaceMembers.links,
      intro: workspaceMembers.intro,
    })
    .from(workspaceMembers)
    .innerJoin(workspaces, eq(workspaces.id, workspaceMembers.workspaceId))
    .where(eq(workspaceMembers.userId, userId))
    .orderBy(asc(workspaceMembers.createdAt))
    .limit(LIST_MAX);
  return rows.map(({ id, name, role, joinedAt, ...profile }) => ({
    id,
    name,
    role,
    joinedAt,
    profile,
  }));
}

async function tokensOf(db: Executor, userId: string, names: ReadonlyMap<string, string>) {
  const rows = await db
    .select({
      name: personalAccessTokens.name,
      scopes: personalAccessTokens.scopes,
      createdAt: personalAccessTokens.createdAt,
      lastUsedAt: personalAccessTokens.lastUsedAt,
      expiresAt: personalAccessTokens.expiresAt,
      revokedAt: personalAccessTokens.revokedAt,
      workspaceIds: personalAccessTokens.workspaceIds,
    })
    .from(personalAccessTokens)
    .where(eq(personalAccessTokens.userId, userId))
    .orderBy(asc(personalAccessTokens.createdAt))
    .limit(LIST_MAX);
  return rows.map(({ workspaceIds, scopes, ...token }) => ({
    ...token,
    scopes: [...scopes],
    // A workspace since left is named as such, never by its id.
    workspaces: workspaceIds
      ? workspaceIds.map((id) => names.get(id) ?? 'a workspace you have left')
      : null,
  }));
}

function sessionsOf(db: Executor, userId: string, now: Date) {
  return db
    .select({
      createdAt: sessions.createdAt,
      lastUsedAt: sessions.lastUsedAt,
      expiresAt: sessions.expiresAt,
      userAgent: sessions.userAgent,
    })
    .from(sessions)
    .where(and(eq(sessions.userId, userId), gt(sessions.expiresAt, now)))
    .orderBy(asc(sessions.createdAt))
    .limit(LIST_MAX);
}

async function securityOf(db: Executor, userId: string) {
  const [keys, [second]] = await Promise.all([
    db
      .select({
        name: passkeys.name,
        createdAt: passkeys.createdAt,
        lastUsedAt: passkeys.lastUsedAt,
      })
      .from(passkeys)
      .where(eq(passkeys.userId, userId))
      .orderBy(asc(passkeys.createdAt))
      .limit(LIST_MAX),
    db
      .select({ confirmedAt: twoFactor.confirmedAt })
      .from(twoFactor)
      .where(eq(twoFactor.userId, userId))
      .limit(1),
  ]);
  const since = second?.confirmedAt ?? null;
  return {
    passkeys: keys,
    twoFactor: { on: since !== null, since },
    // Google, GitHub or company sign-ins linked: the provider's id for the
    // person and the address it gave are theirs, so both are in the copy.
    signInLinks: (await listSignInLinks(db, userId)).slice(0, LIST_MAX),
  };
}

/**
 * Reminders set for when nobody answers a message: where (a room or a
 * direct conversation, in which workspace) and when. Never which message,
 * nor its words.
 */
function answerRemindersOf(db: Executor, userId: string) {
  return db
    .select({
      workspace: workspaces.name,
      place: sql<
        'room' | 'direct'
      >`case when ${answerReminders.messageId} is null then 'direct' else 'room' end`,
      dueAt: answerReminders.dueAt,
      createdAt: answerReminders.createdAt,
    })
    .from(answerReminders)
    .innerJoin(workspaces, eq(workspaces.id, answerReminders.workspaceId))
    .where(eq(answerReminders.userId, userId))
    .orderBy(asc(answerReminders.dueAt))
    .limit(LIST_MAX);
}

/**
 * Polls this person started in chat rooms: where, how many answers, and
 * when it opened and closed. The question and answers are words written in
 * the workspace, and leave in its export, as their other messages do.
 */
function roomPollsOf(db: Executor, userId: string) {
  return db
    .select({
      workspace: workspaces.name,
      room: channels.name,
      answers: sql<number>`(select count(*)::int from ${roomPollOptions} where ${roomPollOptions.messageId} = ${roomPolls.messageId})`,
      multiple: roomPolls.multiple,
      createdAt: roomPolls.createdAt,
      closesAt: roomPolls.closesAt,
      closedAt: roomPolls.closedAt,
    })
    .from(roomPolls)
    .innerJoin(messages, eq(messages.id, roomPolls.messageId))
    .innerJoin(channels, eq(channels.id, messages.channelId))
    .innerJoin(workspaces, eq(workspaces.id, roomPolls.workspaceId))
    .where(eq(messages.authorId, userId))
    .orderBy(asc(roomPolls.createdAt))
    .limit(LIST_MAX);
}

/** Polls this person voted in: where, how many answers they picked, and when. Never which. */
function roomPollVotesOf(db: Executor, userId: string) {
  const votedAt = sql`max(${roomPollVotes.createdAt})`.mapWith(roomPollVotes.createdAt);
  return db
    .select({
      workspace: workspaces.name,
      room: channels.name,
      picks: sql<number>`count(*)::int`,
      votedAt,
    })
    .from(roomPollVotes)
    .innerJoin(roomPolls, eq(roomPolls.messageId, roomPollVotes.messageId))
    .innerJoin(messages, eq(messages.id, roomPollVotes.messageId))
    .innerJoin(channels, eq(channels.id, messages.channelId))
    .innerJoin(workspaces, eq(workspaces.id, roomPolls.workspaceId))
    .where(eq(roomPollVotes.userId, userId))
    .groupBy(roomPollVotes.messageId, workspaces.name, channels.name)
    .orderBy(asc(votedAt))
    .limit(LIST_MAX);
}

async function pollsOf(db: Executor, userId: string) {
  const [started, voted] = await Promise.all([
    roomPollsOf(db, userId),
    roomPollVotesOf(db, userId),
  ]);
  return { roomPolls: started, roomPollVotes: voted };
}

/** Time you planned on issues (Plan my week), in every workspace, oldest first. */
function timeBlocksOf(db: Executor, userId: string) {
  return (
    db
      .select({
        workspace: workspaces.name,
        issue: sql<string>`${projects.key} || '-' || ${issues.number}`,
        startsAt: timeBlocks.startsAt,
        endsAt: timeBlocks.endsAt,
        createdAt: timeBlocks.createdAt,
      })
      .from(timeBlocks)
      .innerJoin(workspaces, eq(workspaces.id, timeBlocks.workspaceId))
      .innerJoin(issues, eq(issues.id, timeBlocks.issueId))
      .innerJoin(projects, eq(projects.id, issues.projectId))
      // Not one on a private board you are no longer on: its key is not yours to keep.
      .where(and(eq(timeBlocks.userId, userId), projectRowVisibleTo(userId)))
      .orderBy(asc(timeBlocks.startsAt))
      .limit(TIME_BLOCKS_KEPT_MAX)
  );
}

/**
 * How much you wrote in each document, day by day: counts kept for
 * contribution records, never the words (those are the workspace's). The
 * workspace's name and the document's title only where you are still a
 * member; where you are not, the ids and the counts alone.
 */
async function documentWritingOf(db: Executor, userId: string) {
  const member = sql<boolean>`${workspaceMembers.userId} is not null`;
  const rows = await db
    .select({
      workspaceId: documentAuthorCounts.workspaceId,
      documentId: documentAuthorCounts.documentId,
      member,
      workspace: workspaces.name,
      document: documents.title,
      day: documentAuthorCounts.day,
      inserted: documentAuthorCounts.inserted,
      removed: documentAuthorCounts.removed,
    })
    .from(documentAuthorCounts)
    .innerJoin(workspaces, eq(workspaces.id, documentAuthorCounts.workspaceId))
    .innerJoin(documents, eq(documents.id, documentAuthorCounts.documentId))
    .leftJoin(
      workspaceMembers,
      and(
        eq(workspaceMembers.workspaceId, documentAuthorCounts.workspaceId),
        eq(workspaceMembers.userId, userId),
        memberNow(),
      ),
    )
    .where(eq(documentAuthorCounts.userId, userId))
    .orderBy(
      asc(documentAuthorCounts.workspaceId),
      asc(documentAuthorCounts.documentId),
      asc(documentAuthorCounts.day),
    )
    .limit(WRITING_DAYS_MAX);
  return rows.map(({ member: still, workspace, document, ...counts }) => ({
    ...counts,
    workspace: still ? workspace : null,
    document: still ? document : null,
  }));
}

/** Dashboards you made, private and shared, with the views on each. */
async function dashboardsOf(db: Executor, userId: string) {
  const rows = await db
    .select({
      workspace: workspaces.name,
      name: dashboards.name,
      shared: dashboards.shared,
      widgets: dashboards.widgets,
      createdAt: dashboards.createdAt,
      updatedAt: dashboards.updatedAt,
    })
    .from(dashboards)
    .innerJoin(workspaces, eq(workspaces.id, dashboards.workspaceId))
    .where(eq(dashboards.ownerId, userId))
    .orderBy(asc(workspaces.name), asc(dashboards.createdAt))
    .limit(LIST_MAX);
  return rows.map((row) => ({ ...row, widgets: readDashboardWidgets(row.widgets) }));
}

async function settingsOf(db: Executor, userId: string) {
  const [settings, replies, watches, follows, reminders, [feed], kept, decided, agreed, seats] =
    await Promise.all([
      db
        .select({
          kind: notificationSettings.kind,
          channel: notificationSettings.channel,
          enabled: notificationSettings.enabled,
        })
        .from(notificationSettings)
        .where(eq(notificationSettings.userId, userId))
        .limit(LIST_MAX),
      db
        .select({
          title: savedReplies.title,
          body: savedReplies.body,
          createdAt: savedReplies.createdAt,
        })
        .from(savedReplies)
        .where(eq(savedReplies.userId, userId))
        .orderBy(asc(savedReplies.createdAt))
        .limit(LIST_MAX),
      db
        .select({ workspace: workspaces.name, board: projects.name })
        .from(boardWatchers)
        .innerJoin(projects, eq(projects.id, boardWatchers.projectId))
        .innerJoin(workspaces, eq(workspaces.id, boardWatchers.workspaceId))
        .where(and(eq(boardWatchers.userId, userId), projectRowVisibleTo(userId)))
        .limit(LIST_MAX),
      db
        .select({ workspace: workspaces.name, document: documents.title })
        .from(documentWatchers)
        .innerJoin(documents, eq(documents.id, documentWatchers.documentId))
        .innerJoin(workspaces, eq(workspaces.id, documentWatchers.workspaceId))
        .where(eq(documentWatchers.userId, userId))
        .limit(LIST_MAX),
      answerRemindersOf(db, userId),
      db
        .select({
          createdAt: calendarFeeds.createdAt,
          dueIssues: calendarFeeds.dueIssues,
          plannedTime: calendarFeeds.plannedTime,
          orgDates: calendarFeeds.orgDates,
        })
        .from(calendarFeeds)
        .where(eq(calendarFeeds.userId, userId))
        .limit(1),
      db
        .select({
          workspace: workspaces.name,
          kind: favourites.kind,
          targetId: favourites.targetId,
          position: favourites.position,
          createdAt: favourites.createdAt,
        })
        .from(favourites)
        .innerJoin(workspaces, eq(workspaces.id, favourites.workspaceId))
        .where(eq(favourites.userId, userId))
        .orderBy(asc(workspaces.name), asc(favourites.position))
        .limit(LIST_MAX),
      db
        .select({
          workspace: workspaces.name,
          number: decisions.number,
          decision: decisions.title,
        })
        .from(decisionFollows)
        .innerJoin(decisions, eq(decisions.id, decisionFollows.decisionId))
        .innerJoin(workspaces, eq(workspaces.id, decisionFollows.workspaceId))
        .where(eq(decisionFollows.userId, userId))
        .orderBy(asc(workspaces.name), asc(decisions.number))
        .limit(LIST_MAX),
      db
        .select({
          workspace: workspaces.name,
          document: documents.title,
          version: charterAgreements.documentVersion,
          agreedAt: charterAgreements.agreedAt,
        })
        .from(charterAgreements)
        .innerJoin(documents, eq(documents.id, charterAgreements.documentId))
        .innerJoin(workspaces, eq(workspaces.id, charterAgreements.workspaceId))
        .where(eq(charterAgreements.userId, userId))
        .orderBy(asc(workspaces.name), asc(charterAgreements.agreedAt))
        .limit(LIST_MAX),
      // The boards you were added to, and when: yours to know, by name, as
      // you read them already.
      db
        .select({
          workspace: workspaces.name,
          board: projects.name,
          private: projects.private,
          addedAt: projectMembers.createdAt,
        })
        .from(projectMembers)
        .innerJoin(projects, eq(projects.id, projectMembers.projectId))
        .innerJoin(workspaces, eq(workspaces.id, projectMembers.workspaceId))
        .where(eq(projectMembers.userId, userId))
        .orderBy(asc(workspaces.name), asc(projects.name))
        .limit(LIST_MAX),
    ]);
  return {
    notificationSettings: settings,
    savedReplies: replies,
    boardWatches: watches,
    boardSeats: seats,
    documentFollows: follows,
    decisionFollows: decided.map(({ number, ...row }) => ({ ...row, key: decisionKey(number) })),
    charterAgreements: agreed,
    favourites: kept,
    answerReminders: reminders,
    calendarFeed: feed ?? null,
  };
}

async function trailOf(db: Executor, userId: string) {
  // The newest, so a copy always ends with itself; one past the most says
  // whether older entries were left out.
  const rows = await db
    .select({
      seq: accountEvents.seq,
      event: accountEvents.eventType,
      at: accountEvents.createdAt,
      payload: accountEvents.payload,
    })
    .from(accountEvents)
    .where(eq(accountEvents.userId, userId))
    .orderBy(desc(accountEvents.seq))
    .limit(TRAIL_MAX + 1);
  const complete = rows.length <= TRAIL_MAX;
  const trail = rows
    .slice(0, TRAIL_MAX)
    .reverse()
    .map(({ payload, ...event }) => ({
      ...event,
      details: JSON.parse(payload) as Record<string, unknown>,
    }));
  return { trail, trailComplete: complete };
}

/**
 * Drafts you started and have not published, with their words as they
 * read now: yours alone, so here rather than in any workspace's export.
 */
async function draftsOf(db: Executor, userId: string) {
  const rows = await db
    .select({
      id: documents.id,
      workspace: workspaces.name,
      title: documents.title,
      createdAt: documents.createdAt,
      updatedAt: documents.updatedAt,
    })
    .from(documents)
    .innerJoin(workspaces, eq(workspaces.id, documents.workspaceId))
    .where(and(eq(documents.createdBy, userId), eq(documents.draft, true)))
    .orderBy(asc(workspaces.name), asc(documents.createdAt))
    .limit(LIST_MAX);
  const drafts = [];
  for (const { id, ...row } of rows) {
    drafts.push({ ...row, text: documentText(await loadDocument(db, id)) });
  }
  return drafts;
}

/**
 * Your accounts in Slack or Discord linked to you in a workspace: which
 * app, the id it gave you there, and since when.
 */
async function chatLinksOf(db: Executor, userId: string) {
  const rows = await db
    .select({
      workspace: workspaces.name,
      app: chatIdentities.provider,
      idThere: chatIdentities.externalId,
      linkedAt: chatIdentities.createdAt,
    })
    .from(chatIdentities)
    .innerJoin(workspaces, eq(workspaces.id, chatIdentities.workspaceId))
    .where(eq(chatIdentities.userId, userId))
    .orderBy(asc(workspaces.name), asc(chatIdentities.provider))
    .limit(LIST_MAX);
  return rows.map((row) => ({ ...row, app: row.app as ChatProvider }));
}

/** Everything above, for one account; null if it is gone. */
export async function accountCopy(db: Executor, userId: string, now: Date = new Date()) {
  const account = await accountOf(db, userId);
  if (!account) return null;
  const joined = await workspacesOf(db, userId);
  const names = new Map(joined.map((w) => [w.id, w.name]));
  const [
    tokens,
    open,
    security,
    settings,
    made,
    drafts,
    polls,
    planned,
    written,
    chatLinks,
    checkins,
    proofPages,
    timePollAnswers,
    organization,
    documentConfirmations,
    risksOwned,
    surveysAsked,
    skillRatings,
    paperNotes,
    delegationsNamingYou,
    committeesSatOn,
    proxiesGivenOrHeld,
    trail,
  ] = await Promise.all([
    tokensOf(db, userId, names),
    sessionsOf(db, userId, now),
    securityOf(db, userId),
    settingsOf(db, userId),
    dashboardsOf(db, userId),
    draftsOf(db, userId),
    pollsOf(db, userId),
    timeBlocksOf(db, userId),
    documentWritingOf(db, userId),
    chatLinksOf(db, userId),
    checkinsOf(db, userId, now),
    proofPagesOf(db, userId),
    timePollAnswersOf(db, userId),
    organizationOf(db, userId),
    documentConfirmationsOf(db, userId),
    risksOwnedBy(db, userId),
    surveysAskedOf(db, userId),
    skillRatingsOf(db, userId),
    paperNotesOf(db, userId),
    delegationsToYou(db, userId),
    committeesOf(db, userId),
    proxiesOf(db, userId),
    trailOf(db, userId),
  ]);
  return {
    format: 'robis-account' as const,
    version: 1 as const,
    exportedAt: now,
    account,
    workspaces: joined,
    sessions: open,
    tokens,
    ...security,
    ...settings,
    dashboards: made,
    drafts,
    ...polls,
    timeBlocks: planned,
    documentWriting: written,
    chatLinks,
    ...checkins,
    proofPages,
    timePollAnswers,
    ...organization,
    documentConfirmations,
    risksOwned,
    surveysAsked,
    skillRatings,
    paperNotes,
    delegations: delegationsNamingYou,
    committees: committeesSatOn,
    proxies: proxiesGivenOrHeld,
    ...trail,
  };
}
