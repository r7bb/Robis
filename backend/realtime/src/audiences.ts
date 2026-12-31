import {
  channels,
  type Database,
  directConversations,
  directParticipants,
  documents,
  issues,
  memberNow,
  projectMembers,
  projects,
  workspaceMembers,
  workspaces,
} from '@robis/database';
import { type HuddlePlace, isUuid, type ServerEvent } from '@robis/shared';
import { and, eq, gte, inArray, isNull } from 'drizzle-orm';

/**
 * Who a room or a direct conversation is for, as the gateway asks it before
 * passing anything on: typing in a conversation, and huddles in either.
 */

/**
 * A direct conversation's current participants, in a workspace with direct
 * messages on, while it is open to new words; none otherwise. As the API
 * decides it (`loadConversation`): a place left is no place, and one older
 * than its holder's membership neither.
 */
export async function directParticipantIds(
  db: Database,
  workspaceId: string,
  conversationId: string,
): Promise<string[]> {
  const rows = await db
    .select({ userId: directParticipants.userId })
    .from(directParticipants)
    .innerJoin(
      directConversations,
      and(
        eq(directConversations.id, directParticipants.conversationId),
        eq(directConversations.workspaceId, workspaceId),
        isNull(directConversations.closedAt),
      ),
    )
    .innerJoin(
      workspaces,
      and(eq(workspaces.id, workspaceId), eq(workspaces.directMessagesEnabled, true)),
    )
    .innerJoin(
      workspaceMembers,
      and(
        eq(workspaceMembers.workspaceId, workspaceId),
        eq(workspaceMembers.userId, directParticipants.userId),
        memberNow(),
        gte(directParticipants.joinedAt, workspaceMembers.createdAt),
      ),
    )
    .where(
      and(eq(directParticipants.conversationId, conversationId), isNull(directParticipants.leftAt)),
    );
  return rows.map((row) => row.userId);
}

/** A conversation's participants if `userId` is one of them; null otherwise. */
export async function directAudience(
  db: Database,
  workspaceId: string,
  conversationId: string,
  userId: string,
): Promise<string[] | null> {
  const ids = await directParticipantIds(db, workspaceId, conversationId);
  return ids.includes(userId) ? ids : null;
}

/** Whether a room is one of this workspace's. */
async function roomInWorkspace(db: Database, workspaceId: string, roomId: string) {
  const [row] = await db
    .select({ id: channels.id })
    .from(channels)
    .where(and(eq(channels.id, roomId), eq(channels.workspaceId, workspaceId)))
    .limit(1);
  return Boolean(row);
}

/**
 * Whether someone may be in, or see, the huddle at a place: a room of the
 * workspace, if their role may read rooms there, or a direct conversation
 * they are still in.
 */
export async function mayEnterHuddle(
  db: Database,
  who: { userId: string; workspaceId: string; readsChannels: boolean },
  place: HuddlePlace,
): Promise<boolean> {
  if (place.kind === 'room') {
    return who.readsChannels && (await roomInWorkspace(db, who.workspaceId, place.id));
  }
  return (await directAudience(db, who.workspaceId, place.id, who.userId)) !== null;
}

/** The boards an event is about, by id: none for one about no board. */
function boardsOfEvent(event: ServerEvent): string[] {
  if (event.type === 'dependency.changed') return [event.blockerId, event.blockedId];
  return 'projectId' in event ? [event.projectId] : [];
}

/** The issue an event is about when it names no board: a comment or an image on it. */
function issueOfEvent(event: ServerEvent): string | null {
  return 'issueId' in event && !('projectId' in event) ? event.issueId : null;
}

/** The document an event is about: one made, or a comment on one. */
function documentOfEvent(event: ServerEvent): string | null {
  return 'documentId' in event ? event.documentId : null;
}

/**
 * Who may hear an event about a board (private boards, `board-access.ts`):
 * null for anyone in the workspace (an event about no board, or about public
 * ones), else the people who may read every board it names. A board or an
 * issue gone by now hides nothing: nothing is left to read, and the event
 * carries ids alone. Reads only which board an issue is on, which boards are
 * private and who is on them, as the gateway's grants allow.
 */
export async function eventAudience(db: Database, event: ServerEvent): Promise<Set<string> | null> {
  let boards = boardsOfEvent(event).filter(isUuid);
  const issueId = issueOfEvent(event);
  if (issueId !== null && isUuid(issueId)) {
    const [issue] = await db
      .select({ projectId: issues.projectId })
      .from(issues)
      .where(and(eq(issues.id, issueId), eq(issues.workspaceId, event.workspaceId)))
      .limit(1);
    boards = issue ? [issue.projectId] : [];
  }
  const documentId = documentOfEvent(event);
  if (documentId !== null && isUuid(documentId)) {
    // A document on a private board is that board's: its events are its people's.
    const [document] = await db
      .select({ projectId: documents.projectId })
      .from(documents)
      .where(and(eq(documents.id, documentId), eq(documents.workspaceId, event.workspaceId)))
      .limit(1);
    boards = document?.projectId ? [document.projectId] : [];
  }
  if (boards.length === 0) return null;
  const closed = await db
    .select({ id: projects.id })
    .from(projects)
    .where(
      and(
        eq(projects.workspaceId, event.workspaceId),
        inArray(projects.id, boards),
        eq(projects.private, true),
      ),
    );
  if (closed.length === 0) return null;
  const seats = await db
    .select({ projectId: projectMembers.projectId, userId: projectMembers.userId })
    .from(projectMembers)
    .where(
      inArray(
        projectMembers.projectId,
        closed.map((board) => board.id),
      ),
    );
  // Only those on every private board it names.
  const counts = new Map<string, number>();
  for (const seat of seats) counts.set(seat.userId, (counts.get(seat.userId) ?? 0) + 1);
  return new Set([...counts].filter(([, n]) => n === closed.length).map(([userId]) => userId));
}
