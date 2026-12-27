import { generateSessionToken, hashSessionToken } from '@robis/auth';
import {
  chatIdentities,
  chatLinkRequests,
  type Database,
  projectRowVisibleTo,
  projects,
  publishEvent,
  twoFactor,
  users,
  workspaceMembers,
} from '@robis/database';
import {
  ADMISSION_REFUSALS,
  CHAT_LINK_TTL_MS,
  CHAT_PROVIDER_NAMES,
  type ChatProvider,
  can,
  createIssueSchema,
  TERMS_VERSION,
} from '@robis/shared';
import { and, eq, lt, sql } from 'drizzle-orm';
import { settledInRefusal } from '../plugins/authz.ts';
import { strike } from '../plugins/rate-limit.ts';
import type { RateStore } from '../plugins/rate-store.ts';
import { fileIssue } from '../routes/issues.ts';
import { goesToTriage } from '../routes/triage-rules.ts';
import type { ChatCommand } from './commands.ts';
import { linkCodeHash, makeLinkCode } from './link-code.ts';

/**
 * What Robis answers to a command from Slack or Discord, once its signature
 * is good and it came from the team or server the app is pinned to. The
 * answer is seen by the person who typed it alone. An issue is filed only
 * for someone linked to a member who may file issues here and has settled
 * in as the app asks (the terms, a picture, two-factor where required), on
 * the board the admin chose while it is open, through the same path as
 * filing one in Robis, and only so many a minute.
 */

/** Issues one person may file from chat in a minute. */
const FILES_PER_MINUTE = 10;
/** Links one person there may ask for in ten minutes. */
const LINKS_PER_WINDOW = 5;

export type Asker = {
  workspaceId: string;
  provider: ChatProvider;
  /** Their id in Slack or Discord. */
  externalId: string;
  /** Their name there, as sent: kept beside a link while it waits, to show who asked. */
  handle: string | null;
  /** The board `/robis new` files on, if the admin chose one. */
  defaultProjectId: string | null;
};

type Deps = { db: Database; rateStore: RateStore; webOrigin: string; requestId: string };

/** A reply: words, which the route escapes for Slack or Discord, and a link of ours after them. */
export type Reply = { text: string; link?: string };

const HELP = [
  'Robis understands:',
  '/robis new <title>  files an issue on this workspace’s board',
  '/robis link  links your account here to your Robis account',
  '/robis unlink  forgets that link',
].join('\n');

async function makeLink(deps: Deps, asker: Asker): Promise<Reply> {
  const subject = `${asker.workspaceId}:${asker.provider}:${asker.externalId}`;
  if ((await strike(deps.rateStore, 'chat-link', subject, CHAT_LINK_TTL_MS)) > LINKS_PER_WINDOW) {
    return {
      text: 'You have asked for several links just now. Use the last one, or try again in ten minutes.',
    };
  }
  const token = generateSessionToken();
  const code = makeLinkCode();
  await deps.db.transaction(async (tx) => {
    await tx.delete(chatLinkRequests).where(lt(chatLinkRequests.expiresAt, new Date()));
    await tx.insert(chatLinkRequests).values({
      workspaceId: asker.workspaceId,
      provider: asker.provider,
      externalId: asker.externalId,
      handle: asker.handle,
      linkHash: hashSessionToken(token),
      codeHash: linkCodeHash(token, code),
      expiresAt: new Date(Date.now() + CHAT_LINK_TTL_MS),
    });
  });
  return {
    text: [
      'Only you can see this. Open it yourself, signed in as you: never pass the link or code to anyone.',
      `When it asks, type this code: ${code}`,
      `Open this link in the next ten minutes and sign in to Robis to link your ${CHAT_PROVIDER_NAMES[asker.provider]} account:`,
    ].join('\n'),
    link: `${deps.webOrigin}/workspaces/${asker.workspaceId}/chat-link?from=${asker.provider}&token=${token}`,
  };
}

async function unlink(deps: Deps, asker: Asker): Promise<Reply> {
  const gone = await deps.db
    .delete(chatIdentities)
    .where(
      and(
        eq(chatIdentities.workspaceId, asker.workspaceId),
        eq(chatIdentities.provider, asker.provider),
        eq(chatIdentities.externalId, asker.externalId),
      ),
    )
    .returning({ userId: chatIdentities.userId });
  return {
    text:
      gone.length > 0
        ? 'Done: your account here is no longer linked to Robis.'
        : 'Your account here was not linked to Robis.',
  };
}

/**
 * The member someone there is linked to, with what they may do and what
 * they have settled; null if not linked or gone.
 */
async function linkedMember(db: Database, asker: Asker) {
  const [row] = await db
    .select({
      userId: chatIdentities.userId,
      role: workspaceMembers.role,
      kind: users.kind,
      deletedAt: users.deletedAt,
      termsVersion: users.termsVersion,
      avatarKind: users.avatarKind,
      avatarRef: users.avatarRef,
      hasTwoFactor: sql<boolean>`exists (select 1 from ${twoFactor} where ${twoFactor.userId} = ${users.id} and ${twoFactor.confirmedAt} is not null)`,
    })
    .from(chatIdentities)
    .innerJoin(
      workspaceMembers,
      and(
        eq(workspaceMembers.workspaceId, chatIdentities.workspaceId),
        eq(workspaceMembers.userId, chatIdentities.userId),
      ),
    )
    .innerJoin(users, eq(users.id, chatIdentities.userId))
    .where(
      and(
        eq(chatIdentities.workspaceId, asker.workspaceId),
        eq(chatIdentities.provider, asker.provider),
        eq(chatIdentities.externalId, asker.externalId),
      ),
    );
  if (!row || row.deletedAt) return null;
  return {
    userId: row.userId,
    role: row.role,
    kind: row.kind,
    hasAgreed: row.termsVersion === TERMS_VERSION,
    // Both halves, as a session counts a picture.
    hasAvatar: row.avatarKind !== null && row.avatarRef !== null,
    hasTwoFactor: Boolean(row.hasTwoFactor),
  };
}

/**
 * The board `/robis new` files on: chosen, in this workspace, open, and one
 * the member may read: a private board they are not on (board-access.ts)
 * is answered as no board at all, never by its name.
 */
async function boardFor(db: Database, asker: Asker, memberId: string) {
  if (!asker.defaultProjectId) return null;
  const [project] = await db
    .select({
      id: projects.id,
      name: projects.name,
      triageEnabled: projects.triageEnabled,
      archived: projects.archived,
    })
    .from(projects)
    .where(
      and(
        eq(projects.id, asker.defaultProjectId),
        eq(projects.workspaceId, asker.workspaceId),
        projectRowVisibleTo(memberId),
      ),
    );
  return project ?? null;
}

const sentence = (text: string) => (text.endsWith('.') ? text : `${text}.`);

async function fileFromChat(deps: Deps, asker: Asker, title: string): Promise<Reply> {
  const parsed = createIssueSchema.safeParse({ title });
  if (!parsed.success) {
    return {
      text: 'Write a title after new, up to 200 characters: /robis new Fix the sign-in page',
    };
  }
  const member = await linkedMember(deps.db, asker);
  if (!member) {
    return {
      text: 'Link your account to Robis first: type /robis link, then open the link it gives you.',
    };
  }
  // The same gate as every workspace route: a command acts as the member.
  const unsettled = await settledInRefusal(deps.db, member, asker.workspaceId);
  if (unsettled) {
    return { text: `Open Robis first. ${sentence(ADMISSION_REFUSALS[unsettled])}` };
  }
  if (!can(member.role, 'issue:create')) {
    return {
      text: 'Your role in this Robis workspace cannot file issues. Ask an admin if you need to.',
    };
  }
  const project = await boardFor(deps.db, asker, member.userId);
  if (!project) {
    return { text: 'An admin has not chosen a board for issues filed from here yet.' };
  }
  if (project.archived) {
    return {
      text: `${project.name} is archived, so it takes no new issues. Ask an admin to choose another board for issues filed from here.`,
    };
  }
  if ((await strike(deps.rateStore, 'chat-file', member.userId, 60_000)) > FILES_PER_MINUTE) {
    return { text: 'That is a lot of issues in a minute. Wait a moment and try again.' };
  }
  const user = { id: member.userId, kind: member.kind };
  const toTriage = goesToTriage(project, { kind: member.kind, viaToken: true, asked: false });
  const issue = await deps.db.transaction((tx) =>
    fileIssue(
      tx,
      { id: member.userId, kind: member.kind, requestId: deps.requestId },
      {
        user,
        workspaceId: asker.workspaceId,
        projectId: project.id,
        input: parsed.data,
        toTriage,
      },
    ),
  );
  try {
    await publishEvent(deps.db, {
      type: 'issue.created',
      workspaceId: asker.workspaceId,
      projectId: project.id,
      issueId: issue.id,
      actorId: member.userId,
    });
  } catch {
    // The issue is filed either way: an open board catches up on its next refresh.
  }
  const where = issue.triageEnteredAt ? `in ${project.name}’s triage` : `on ${project.name}`;
  return {
    text: `Filed ${issue.key} ${where}: ${issue.title}`,
    link: `${deps.webOrigin}/workspaces/${asker.workspaceId}/issues/${issue.id}`,
  };
}

/** The reply to a command; the route escapes its words for Slack or Discord. */
export async function answerCommand(
  deps: Deps,
  asker: Asker,
  command: ChatCommand,
): Promise<Reply> {
  switch (command.kind) {
    case 'link':
      return makeLink(deps, asker);
    case 'unlink':
      return unlink(deps, asker);
    case 'new':
      return fileFromChat(deps, asker, command.title);
    case 'help':
      return { text: HELP };
  }
}
