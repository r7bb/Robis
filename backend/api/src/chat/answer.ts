import { generateSessionToken, hashSessionToken } from '@robis/auth';
import {
  chatIdentities,
  chatLinkRequests,
  type Database,
  projects,
  publishEvent,
  users,
  workspaceMembers,
} from '@robis/database';
import {
  CHAT_LINK_TTL_MS,
  CHAT_PROVIDER_NAMES,
  type ChatProvider,
  can,
  createIssueSchema,
} from '@robis/shared';
import { and, eq, lt } from 'drizzle-orm';
import { strike } from '../plugins/rate-limit.ts';
import type { RateStore } from '../plugins/rate-store.ts';
import { fileIssue } from '../routes/issues.ts';
import { goesToTriage } from '../routes/triage-rules.ts';
import type { ChatCommand } from './commands.ts';

/**
 * What Robis answers to a command from Slack or Discord, once its signature
 * is good. The answer is seen by the person who typed it alone. An issue is
 * filed only for someone linked to a member who may file issues here, on
 * the board the admin chose, through the same path as filing one in Robis,
 * and only so many a minute.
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
  await deps.db.transaction(async (tx) => {
    await tx.delete(chatLinkRequests).where(lt(chatLinkRequests.expiresAt, new Date()));
    await tx.insert(chatLinkRequests).values({
      workspaceId: asker.workspaceId,
      provider: asker.provider,
      externalId: asker.externalId,
      linkHash: hashSessionToken(token),
      expiresAt: new Date(Date.now() + CHAT_LINK_TTL_MS),
    });
  });
  return {
    text: `Open this link in the next ten minutes and sign in to Robis to link your ${CHAT_PROVIDER_NAMES[asker.provider]} account. It works once, and only you can see it:`,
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

/** The member someone there is linked to, with what they may do; null if not linked or gone. */
async function linkedMember(db: Database, asker: Asker) {
  const [row] = await db
    .select({
      userId: chatIdentities.userId,
      role: workspaceMembers.role,
      kind: users.kind,
      deletedAt: users.deletedAt,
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
  return row && !row.deletedAt ? row : null;
}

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
  if (!can(member.role, 'issue:create')) {
    return {
      text: 'Your role in this Robis workspace cannot file issues. Ask an admin if you need to.',
    };
  }
  const [project] = asker.defaultProjectId
    ? await deps.db
        .select({ id: projects.id, name: projects.name, triageEnabled: projects.triageEnabled })
        .from(projects)
        .where(
          and(eq(projects.id, asker.defaultProjectId), eq(projects.workspaceId, asker.workspaceId)),
        )
    : [];
  if (!project) {
    return { text: 'An admin has not chosen a board for issues filed from here yet.' };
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
