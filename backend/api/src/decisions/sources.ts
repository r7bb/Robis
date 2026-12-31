import {
  channels,
  comments,
  decisionSources,
  directConversations,
  directMessages,
  documents,
  type Executor,
  hiddenBoardIds,
  issues,
  meetings,
  messages,
  projects,
  resolutions,
  spaceReplies,
  spaceThreads,
} from '@robis/database';
import {
  can,
  type DecisionSourceKind,
  type Permission,
  plainWords,
  type Role,
} from '@robis/shared';
import { and, asc, eq, inArray, or } from 'drizzle-orm';
import { ApiError } from '../errors.ts';

/** How much of a message, reply or comment a source shows. */
const EXCERPT_LENGTH = 140;

/** What each kind of source needs to be read, as its own page asks. */
const READ_PERMISSION: Record<DecisionSourceKind, Permission> = {
  message: 'channel:read',
  thread: 'workspace:read',
  reply: 'workspace:read',
  meeting: 'meeting:read',
  issue: 'issue:read',
  document: 'project:read',
  comment: 'comment:read',
  // A written resolution reads as the meetings do (organization mode).
  resolution: 'meeting:read',
};

/** Who is reading: a document draft is its writer's alone. */
export type SourceReader = { id: string; role: Role };

/** A source as one reader sees it (`decisionSource` in the contract). */
export type SourceView = {
  kind: DecisionSourceKind;
  state: 'shown' | 'hidden' | 'gone';
  refId: string | null;
  title: string | null;
  excerpt: string | null;
  channelId: string | null;
  threadId: string | null;
  issueId: string | null;
  projectId: string | null;
  addedAt: Date;
};

/** What a source points at, when it exists in this workspace. */
type Found = {
  title: string | null;
  excerpt: string | null;
  channelId: string | null;
  threadId: string | null;
  issueId: string | null;
  projectId: string | null;
  /** A document draft: only its writer reads it. */
  draftOf: string | null;
};

const NOTHING_ELSE = {
  excerpt: null,
  channelId: null,
  threadId: null,
  issueId: null,
  projectId: null,
  draftOf: null,
} as const;

const excerptOf = (body: string) => body.slice(0, EXCERPT_LENGTH);
/** A message's or a comment's opening, as it reads without its formatting marks. */
const wordsOf = (body: string) => excerptOf(plainWords(body));

/** The things these ids point at, of one kind, in this workspace only. */
async function findAll(
  db: Executor,
  workspaceId: string,
  kind: DecisionSourceKind,
  ids: readonly string[],
): Promise<Map<string, Found>> {
  if (ids.length === 0) return new Map();
  const list = [...ids];
  switch (kind) {
    case 'message': {
      const rows = await db
        .select({
          id: messages.id,
          body: messages.body,
          channelId: messages.channelId,
          name: channels.name,
        })
        .from(messages)
        .innerJoin(channels, eq(channels.id, messages.channelId))
        .where(and(eq(messages.workspaceId, workspaceId), inArray(messages.id, list)));
      return new Map(
        rows.map((r) => [
          r.id,
          {
            ...NOTHING_ELSE,
            title: `#${r.name}`,
            excerpt: wordsOf(r.body),
            channelId: r.channelId,
          },
        ]),
      );
    }
    case 'thread': {
      const rows = await db
        .select({ id: spaceThreads.id, title: spaceThreads.title })
        .from(spaceThreads)
        .where(and(eq(spaceThreads.workspaceId, workspaceId), inArray(spaceThreads.id, list)));
      return new Map(rows.map((r) => [r.id, { ...NOTHING_ELSE, title: r.title, threadId: r.id }]));
    }
    case 'reply': {
      const rows = await db
        .select({
          id: spaceReplies.id,
          body: spaceReplies.body,
          deletedAt: spaceReplies.deletedAt,
          threadId: spaceReplies.threadId,
          title: spaceThreads.title,
        })
        .from(spaceReplies)
        .innerJoin(spaceThreads, eq(spaceThreads.id, spaceReplies.threadId))
        .where(and(eq(spaceReplies.workspaceId, workspaceId), inArray(spaceReplies.id, list)));
      return new Map(
        rows
          // A reply taken down is gone, as its thread shows it.
          .filter((r) => r.deletedAt === null)
          .map((r) => [
            r.id,
            { ...NOTHING_ELSE, title: r.title, excerpt: excerptOf(r.body), threadId: r.threadId },
          ]),
      );
    }
    case 'meeting': {
      const rows = await db
        .select({ id: meetings.id, title: meetings.title })
        .from(meetings)
        .where(and(eq(meetings.workspaceId, workspaceId), inArray(meetings.id, list)));
      return new Map(rows.map((r) => [r.id, { ...NOTHING_ELSE, title: r.title }]));
    }
    case 'issue': {
      const rows = await db
        .select({
          id: issues.id,
          title: issues.title,
          number: issues.number,
          key: projects.key,
          projectId: issues.projectId,
        })
        .from(issues)
        .innerJoin(projects, eq(projects.id, issues.projectId))
        .where(and(eq(issues.workspaceId, workspaceId), inArray(issues.id, list)));
      return new Map(
        rows.map((r) => [
          r.id,
          {
            ...NOTHING_ELSE,
            title: `${r.key}-${r.number} ${r.title}`,
            issueId: r.id,
            projectId: r.projectId,
          },
        ]),
      );
    }
    case 'document': {
      const rows = await db
        .select({
          id: documents.id,
          title: documents.title,
          draft: documents.draft,
          createdBy: documents.createdBy,
          projectId: documents.projectId,
        })
        .from(documents)
        .where(and(eq(documents.workspaceId, workspaceId), inArray(documents.id, list)));
      return new Map(
        rows.map((r) => [
          r.id,
          {
            ...NOTHING_ELSE,
            title: r.title,
            projectId: r.projectId,
            draftOf: r.draft ? r.createdBy : null,
          },
        ]),
      );
    }
    case 'resolution': {
      const rows = await db
        .select({ id: resolutions.id, text: resolutions.text })
        .from(resolutions)
        .where(and(eq(resolutions.workspaceId, workspaceId), inArray(resolutions.id, list)));
      return new Map(
        rows.map((r) => [r.id, { ...NOTHING_ELSE, title: null, excerpt: excerptOf(r.text) }]),
      );
    }
    case 'comment': {
      const rows = await db
        .select({
          id: comments.id,
          body: comments.body,
          issueId: comments.issueId,
          title: issues.title,
          projectId: issues.projectId,
        })
        .from(comments)
        .innerJoin(issues, eq(issues.id, comments.issueId))
        .where(
          and(
            eq(comments.workspaceId, workspaceId),
            eq(issues.workspaceId, workspaceId),
            inArray(comments.id, list),
          ),
        );
      return new Map(
        rows.map((r) => [
          r.id,
          {
            ...NOTHING_ELSE,
            title: r.title,
            excerpt: wordsOf(r.body),
            issueId: r.issueId,
            projectId: r.projectId,
          },
        ]),
      );
    }
  }
}

/**
 * Whether this reader may read the thing a source points at. `hidden` holds
 * the private boards they are not on: an issue, comment or document there
 * shows only its kind, as anything else they may not read does.
 */
function mayRead(
  reader: SourceReader,
  kind: DecisionSourceKind,
  found: Found,
  hidden: ReadonlySet<string>,
): boolean {
  if (!can(reader.role, READ_PERMISSION[kind])) return false;
  if (found.projectId && hidden.has(found.projectId)) return false;
  return found.draftOf === null || found.draftOf === reader.id;
}

/**
 * Refuse a direct message, or a direct conversation, offered as a source:
 * their words stay between the people in them, whoever offers them and
 * whatever kind they are offered as. Checked before anything else is
 * looked up, so the answer is the same whether the reader is in it or not.
 */
async function refuseDirect(db: Executor, workspaceId: string, refId: string) {
  const [direct] = await db
    .select({ id: directMessages.id })
    .from(directMessages)
    .where(and(eq(directMessages.workspaceId, workspaceId), eq(directMessages.id, refId)))
    .limit(1);
  const [conversation] = direct
    ? [direct]
    : await db
        .select({ id: directConversations.id })
        .from(directConversations)
        .where(
          and(eq(directConversations.workspaceId, workspaceId), eq(directConversations.id, refId)),
        )
        .limit(1);
  if (conversation) {
    throw ApiError.badRequest(
      'A direct message can never be where a decision came from',
      'direct_message_source',
    );
  }
}

/**
 * Check a source someone offers: never a direct message, and something of
 * that kind in this workspace that they may read. Anything else is a 404,
 * as the thing itself would be.
 */
export async function checkSource(
  db: Executor,
  workspaceId: string,
  reader: SourceReader,
  source: { kind: DecisionSourceKind; refId: string },
) {
  await refuseDirect(db, workspaceId, source.refId);
  const found = (await findAll(db, workspaceId, source.kind, [source.refId])).get(source.refId);
  const hidden = await hiddenBoardIds(db, workspaceId, reader.id);
  if (!found || !mayRead(reader, source.kind, found, hidden)) {
    throw ApiError.notFound('Source not found');
  }
}

/**
 * A decision's sources as this reader sees them, in the order added. One
 * they cannot read says only its kind; one deleted since says it is gone.
 */
export async function sourcesFor(
  db: Executor,
  workspaceId: string,
  decisionId: string,
  reader: SourceReader,
): Promise<SourceView[]> {
  const rows = await db
    .select({
      kind: decisionSources.kind,
      refId: decisionSources.refId,
      addedAt: decisionSources.addedAt,
    })
    .from(decisionSources)
    .where(
      and(eq(decisionSources.workspaceId, workspaceId), eq(decisionSources.decisionId, decisionId)),
    )
    .orderBy(asc(decisionSources.addedAt), asc(decisionSources.kind), asc(decisionSources.refId));
  const kinds = [...new Set(rows.map((row) => row.kind))];
  const found = new Map(
    await Promise.all(
      kinds.map(
        async (kind) =>
          [
            kind,
            await findAll(
              db,
              workspaceId,
              kind,
              rows.filter((row) => row.kind === kind).map((row) => row.refId),
            ),
          ] as const,
      ),
    ),
  );
  const hidden = await hiddenBoardIds(db, workspaceId, reader.id);
  return rows.map((row) => viewOf(reader, row, found.get(row.kind)?.get(row.refId), hidden));
}

function viewOf(
  reader: SourceReader,
  row: { kind: DecisionSourceKind; refId: string; addedAt: Date },
  found: Found | undefined,
  hidden: ReadonlySet<string>,
): SourceView {
  const blank = {
    kind: row.kind,
    refId: null,
    title: null,
    excerpt: null,
    channelId: null,
    threadId: null,
    issueId: null,
    projectId: null,
    addedAt: row.addedAt,
  };
  if (!found) return { ...blank, state: 'gone' };
  if (!mayRead(reader, row.kind, found, hidden)) return { ...blank, state: 'hidden' };
  const { draftOf: _draft, ...shown } = found;
  return { ...shown, kind: row.kind, state: 'shown', refId: row.refId, addedAt: row.addedAt };
}

/** The decision ids that name this thing as a source, in this workspace. */
export async function decisionsNaming(
  db: Executor,
  workspaceId: string,
  kind: DecisionSourceKind,
  refId: string,
): Promise<string[]> {
  // A thread's page also lists the decisions made from its replies.
  const replyIds =
    kind === 'thread'
      ? (
          await db
            .select({ id: spaceReplies.id })
            .from(spaceReplies)
            .where(and(eq(spaceReplies.workspaceId, workspaceId), eq(spaceReplies.threadId, refId)))
        ).map((reply) => reply.id)
      : [];
  const rows = await db
    .select({ decisionId: decisionSources.decisionId })
    .from(decisionSources)
    .where(
      and(
        eq(decisionSources.workspaceId, workspaceId),
        replyIds.length > 0
          ? or(
              and(eq(decisionSources.kind, kind), eq(decisionSources.refId, refId)),
              and(eq(decisionSources.kind, 'reply'), inArray(decisionSources.refId, replyIds)),
            )
          : and(eq(decisionSources.kind, kind), eq(decisionSources.refId, refId)),
      ),
    );
  return [...new Set(rows.map((row) => row.decisionId))];
}

/**
 * Whether the thing a source names is one `viewerId` may know of: an
 * issue, comment or document on a private board they are not on is not,
 * so the decisions it led to are not listed for it.
 */
export async function sourceVisible(
  db: Executor,
  workspaceId: string,
  kind: DecisionSourceKind,
  refId: string,
  viewerId: string,
): Promise<boolean> {
  if (kind !== 'issue' && kind !== 'comment' && kind !== 'document') return true;
  const found = (await findAll(db, workspaceId, kind, [refId])).get(refId);
  if (!found?.projectId) return true;
  return !(await hiddenBoardIds(db, workspaceId, viewerId)).has(found.projectId);
}
