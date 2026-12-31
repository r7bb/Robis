import type { HuddleClientMessage, HuddlePlace, HuddleServerMessage } from './huddles.ts';
import type { Scope } from './scopes.ts';
/**
 * Wire format for realtime messages.
 *
 * Shared by the API (which publishes), the gateway (which fans out) and the web
 * client (which reacts), so a change to an event shape is a compile error in
 * all three rather than a silently ignored message.
 */

export const REALTIME_CHANNEL = 'robis_events';

/** Separate channel so a gateway can subscribe to presence without parsing
 * every domain event, and so the two can be split later. */
export const PRESENCE_CHANNEL = 'robis_presence';

/** Server -> client domain events. */
export type ServerEvent =
  /** An issue's attachments changed: ids only, the list is re-read. */
  | {
      type: 'attachment.changed';
      workspaceId: string;
      issueId: string;
      actorId: string;
    }
  | {
      type: 'issue.created';
      workspaceId: string;
      projectId: string;
      issueId: string;
      actorId: string;
    }
  | {
      type: 'issue.updated';
      workspaceId: string;
      projectId: string;
      issueId: string;
      /** Null when Robis changed it of its own (auto-close). */
      actorId: string | null;
    }
  | {
      type: 'issue.deleted';
      workspaceId: string;
      projectId: string;
      issueId: string;
      actorId: string;
    }
  | { type: 'project.created'; workspaceId: string; projectId: string; actorId: string }
  | { type: 'project.deleted'; workspaceId: string; projectId: string; actorId: string }
  /**
   * Who may read a board changed: made private or public, or someone added
   * or taken off (private boards). Ids only: its people re-read the boards
   * list, and each gateway checks its open documents again.
   */
  | { type: 'board.access_changed'; workspaceId: string; projectId: string; actorId: string }
  /**
   * Some board's readers changed, sent to everyone in the workspace when the
   * event above goes to a private board's people only: those who just lost
   * the board (or never had it) re-read their boards list. Names no board
   * and no one, so it tells nobody which private board it was.
   */
  | { type: 'boards.changed'; workspaceId: string; actorId: null }
  | { type: 'comment.created'; workspaceId: string; issueId: string; actorId: string }
  /** A comment's words were changed by its author. Ids only. */
  | { type: 'comment.updated'; workspaceId: string; issueId: string; actorId: string }
  /** Someone reacted to a comment on an issue, or took it back. Ids only. */
  | {
      type: 'comment.reacted';
      workspaceId: string;
      issueId: string;
      commentId: string;
      actorId: string;
    }
  | { type: 'member.changed'; workspaceId: string; actorId: string }
  /** A label made, renamed, recoloured, described or deleted. Ids only. */
  | { type: 'label.changed'; workspaceId: string; actorId: string }
  /**
   * One of a board's milestones made, renamed, moved, reordered or deleted
   * (a deletion clears it from its issues). Ids only.
   */
  | { type: 'milestone.changed'; workspaceId: string; projectId: string; actorId: string }
  /** A dot moved on a board's hill chart. Ids only: the chart is read again. */
  | { type: 'hill.changed'; workspaceId: string; projectId: string; actorId: string }
  /**
   * A board's retrospective started, closed, or one of its cards added,
   * +1'd or made an issue or a decision. Ids only: an open one reads itself
   * again, and the board's list of them.
   */
  | {
      type: 'retro.changed';
      workspaceId: string;
      projectId: string;
      retroId: string;
      actorId: string;
    }
  /**
   * One board began or stopped waiting on another (board dependencies).
   * Ids only: each open board re-reads what it waits on and holds up.
   */
  | {
      type: 'dependency.changed';
      workspaceId: string;
      blockerId: string;
      blockedId: string;
      actorId: string;
    }
  /**
   * One of a board's own statuses made, renamed, recoloured, reordered or
   * deleted (a deletion moves its issues to their category's own). Ids only.
   */
  | { type: 'board_states.changed'; workspaceId: string; projectId: string; actorId: string }
  /**
   * One of a board's own fields made, changed, reordered or deleted (a
   * deletion, or a choice taken off, changes its issues' values). Ids only.
   */
  | { type: 'board_fields.changed'; workspaceId: string; projectId: string; actorId: string }
  /**
   * The workspace's issue types made, changed, ordered, archived or put
   * back, or the types a board uses changed. Ids only.
   */
  | { type: 'issue_types.changed'; workspaceId: string; actorId: string }
  /** A board's cycles changed by Robis itself (automatic cycles): made, or work moved on. */
  | { type: 'cycle.changed'; workspaceId: string; projectId: string; actorId: string | null }
  | { type: 'document.created'; workspaceId: string; documentId: string; actorId: string }
  /** A comment on a document added, changed or deleted. Ids only. */
  | { type: 'document.commented'; workspaceId: string; documentId: string; actorId: string }
  /*
   * Chat carries no body on the wire.
   *
   * A NOTIFY payload is capped at 8000 bytes and fans out to every connected
   * member, including ones whose role may have changed since they connected.
   * Sending only the ids means the client re-reads the message through the
   * same authorised endpoint everything else uses, so there is exactly one
   * place that decides who may see a message.
   */
  | {
      type: 'message.created';
      workspaceId: string;
      channelId: string;
      messageId: string;
      actorId: string;
    }
  | {
      type: 'message.deleted';
      workspaceId: string;
      channelId: string;
      messageId: string;
      actorId: string;
    }
  /** A message's words were changed by its author, or its poll closed. Ids only, as above. */
  | {
      type: 'message.updated';
      workspaceId: string;
      channelId: string;
      messageId: string;
      actorId: string;
    }
  /** Someone reacted to a message or voted in its poll, or took it back. Ids only, as above. */
  | {
      type: 'message.reacted';
      workspaceId: string;
      channelId: string;
      messageId: string;
      actorId: string;
    }
  | { type: 'channel.created'; workspaceId: string; channelId: string; actorId: string }
  | { type: 'channel.deleted'; workspaceId: string; channelId: string; actorId: string }
  | { type: 'meeting.changed'; workspaceId: string; meetingId: string; actorId: string }
  /**
   * A meeting's motions, votes or attendance changed (O4). Ids only, and no
   * actor, on purpose: a secret ballot's timing never names who voted on
   * anyone's screen. An open meeting reads its motions again.
   */
  | { type: 'motions.changed'; workspaceId: string; meetingId: string; actorId: null }
  /**
   * Someone's service hours were logged, decided, undone or withdrawn
   * (organization mode). No ids and no actor: whose hours they were is
   * read again through the record, which shows each reader only theirs.
   */
  | { type: 'service_hours.changed'; workspaceId: string; actorId: null }
  /**
   * A "Find a time" poll was made, answered, closed or deleted. No ids and
   * no actor: who was asked and what they said is read again through the
   * list, which shows each reader only the polls they are on.
   */
  | { type: 'time_polls.changed'; workspaceId: string; actorId: null }
  /**
   * A document's read and confirm round was opened, confirmed, reminded or
   * closed. No ids and no actor: who was asked and who confirmed is read
   * again through the API, which lists people only to those who may edit
   * the document.
   */
  | { type: 'document_confirmations.changed'; workspaceId: string; actorId: null }
  /**
   * A risk in the register was added or changed. No ids and no actor: the
   * register is read again through the API, as everyone in the workspace
   * reads it.
   */
  | { type: 'risks.changed'; workspaceId: string; actorId: null }
  /**
   * A survey was opened, answered, reminded or closed. No ids and no actor,
   * on purpose: who answered when is never sent to anyone's screen, and the
   * survey is read again through the API, which keeps results to those who
   * may read them.
   */
  | { type: 'surveys.changed'; workspaceId: string; actorId: null }
  /**
   * The skills matrix's list of skills changed, or someone rated themselves
   * (organization mode). No ids and no actor: the matrix is read again
   * through the API, which only members read.
   */
  | { type: 'skills.changed'; workspaceId: string; actorId: null }
  /**
   * The register of delegated authority changed: a delegation added,
   * changed or ended (organization mode). No ids and no actor: the register
   * is read again through the API, which only members read.
   */
  | { type: 'delegations.changed'; workspaceId: string; actorId: null }
  /**
   * The register of board committees changed: a committee added, changed
   * or removed, or its members set (organization mode). No ids and no
   * actor: the register is read again through the API, which only members
   * read.
   */
  | { type: 'committees.changed'; workspaceId: string; actorId: null }
  /**
   * A written resolution was proposed, answered, settled or withdrawn
   * (organization mode). No ids and no actor: the list is read again
   * through the API, which settles any whose closing time has passed.
   */
  | { type: 'resolutions.changed'; workspaceId: string; actorId: null }
  /**
   * A sign-up sheet was made, changed, closed, reopened or deleted, or
   * someone signed up, left or moved up from a waitlist (organization
   * mode). No ids and no actor: who signed up is read again through the
   * sheets, which show waitlists only to owners and admins.
   */
  | { type: 'signup_sheets.changed'; workspaceId: string; actorId: null }
  /**
   * A term budget was made, changed, archived, brought back or deleted, or
   * what counts against one moved: a reimbursement request submitted,
   * decided, paid, withdrawn or put on a line, or a dues mark (organization
   * mode). No ids and no actor: who filed what is read again through the
   * budget, which lists requests only to owners and admins.
   */
  | { type: 'budgets.changed'; workspaceId: string; actorId: null }
  /**
   * A meeting's minutes were drafted, submitted, approved or corrected
   * (O5). Open pages read them again, and the document page reads its
   * document again, so an approved one opens read only; the gateway stops
   * taking edits to the document at once.
   */
  | {
      type: 'minutes.changed';
      workspaceId: string;
      meetingId: string;
      documentId: string;
      actorId: string | null;
    }
  /*
   * A story was added or went (B2), or the workspace turned stories on or
   * off (then `storyId` is null). Ids only: the bar re-reads the list, so
   * an expired or hidden story is never sent to anyone.
   */
  | { type: 'story.changed'; workspaceId: string; storyId: string | null; actorId: string | null }
  /** A feed post, a comment on one, or a reaction changed (Phase 2c). Ids only. */
  | { type: 'feed.changed'; workspaceId: string; postId: string; actorId: string }
  /**
   * A notification arrived for `userId`, so their inbox reads itself again
   * at once rather than at its next look. Theirs alone: the gateway sends it
   * to that person's own connections only (scopes.ts `recipientOf`). Ids only.
   */
  | { type: 'notification.created'; workspaceId: string; userId: string }
  /**
   * Something changed in a direct conversation of `userId`'s: a message, a
   * reaction, a pin, or how far they have read. Theirs alone, as above: one
   * event per participant, ids only, never anyone else's connections.
   */
  | { type: 'direct.changed'; workspaceId: string; userId: string; conversationId: string }
  /** Someone reacted to a celebration, or took it back. Ids only. */
  | { type: 'celebration.changed'; workspaceId: string; celebrationId: string; actorId: string }
  /** A space, a thread in one, a reply or a reaction changed. Ids only. */
  | {
      type: 'space.changed';
      workspaceId: string;
      spaceId: string;
      threadId: string | null;
      actorId: string;
    };

export type PresenceUser = {
  userId: string;
  name: string;
  /** Route the user currently has open, e.g. a projectId. Null on the index. */
  location: string | null;
};

/**
 * Document sync messages.
 *
 * Yjs updates are binary, and this socket carries JSON, so they travel
 * base64-encoded. That costs ~33% in size; the alternative is a second binary
 * socket, which is not worth the complexity at this scale. The encoding is
 * confined to these two message types.
 */
export type DocumentClientMessage =
  | { type: 'doc.open'; documentId: string }
  | { type: 'doc.close'; documentId: string }
  /** A Yjs update this client produced, base64-encoded. */
  | { type: 'doc.update'; documentId: string; update: string }
  /** Ephemeral cursor/selection state. Never persisted. */
  | { type: 'doc.awareness'; documentId: string; state: DocumentAwareness };

export type DocumentAwareness = {
  /** Caret offset in the shared text, or null when not focused. */
  cursor: number | null;
  /** Selection end, when a range is selected. */
  anchor?: number | null;
  /** Pointer on a whiteboard, in board coordinates, or null when off it. */
  point?: { x: number; y: number } | null;
};

export type DocumentServerMessage =
  /** Full state on open, so a joining client catches up in one round trip. */
  | { type: 'doc.sync'; documentId: string; update: string }
  | { type: 'doc.update'; documentId: string; update: string; actorId: string }
  | {
      type: 'doc.awareness';
      documentId: string;
      users: (DocumentAwareness & { userId: string; name: string })[];
    };

/** Messages the gateway sends down the socket. */
export type ServerMessage =
  | { type: 'ready'; userId: string; workspaceId: string }
  | { type: 'event'; event: ServerEvent }
  | { type: 'presence'; workspaceId: string; users: PresenceUser[] }
  | { type: 'error'; message: string }
  /** Someone in the workspace is typing in a channel; never stored. */
  | { type: 'typing'; workspaceId: string; channelId: string; userId: string; name: string }
  /** Someone in a direct conversation of yours is typing; sent to its participants only. */
  | {
      type: 'typing.direct';
      workspaceId: string;
      conversationId: string;
      userId: string;
      name: string;
    }
  | HuddleServerMessage
  | DocumentServerMessage;

/** Messages the client sends up the socket. */
export type ClientMessage =
  | { type: 'subscribe'; workspaceId: string }
  /** What this client shows, so it hears only that (see `scopes.ts`). */
  | { type: 'scopes'; scopes: Scope[] }
  | { type: 'location'; location: string | null }
  | { type: 'ping' }
  /** This client is typing in a channel (passed on, at most every couple of seconds). */
  | { type: 'typing'; channelId: string }
  /** This client is typing in a direct conversation of theirs. */
  | { type: 'typing.direct'; conversationId: string }
  | HuddleClientMessage
  | DocumentClientMessage;

/**
 * Presence gossip between gateway instances.
 *
 * Deltas rather than snapshots, so payloads stay small. Instances re-announce
 * their entries periodically, which both refreshes peers' TTLs and repairs any
 * delta that was missed while a listener was reconnecting.
 */
export type PresenceMessage =
  | {
      kind: 'upsert';
      instanceId: string;
      connectionId: string;
      workspaceId: string;
      userId: string;
      name: string;
      location: string | null;
    }
  | { kind: 'remove'; instanceId: string; connectionId: string; workspaceId: string }
  | { kind: 'bye'; instanceId: string }
  /** Someone typing in a channel, passed between instances; not presence, never kept. */
  | {
      kind: 'typing';
      instanceId: string;
      workspaceId: string;
      channelId: string;
      userId: string;
      name: string;
    }
  /** Typing in a direct conversation, with the participants to pass it to. */
  | {
      kind: 'typing.direct';
      instanceId: string;
      workspaceId: string;
      conversationId: string;
      userId: string;
      name: string;
      to: string[];
    }
  /** Someone in a huddle on this instance, re-sent while they stay; never stored. */
  | {
      kind: 'huddle.upsert';
      instanceId: string;
      connectionId: string;
      workspaceId: string;
      place: HuddlePlace;
      userId: string;
      name: string;
      muted: boolean;
      sharing: boolean;
      joinedAt: number;
    }
  | { kind: 'huddle.remove'; instanceId: string; connectionId: string }
  /**
   * A handshake message for someone in a huddle on another instance. `signal`
   * is its JSON, or (`packed`) that JSON deflated and in base64 when it is too
   * long for a notification as it is.
   */
  | {
      kind: 'huddle.signal';
      instanceId: string;
      workspaceId: string;
      from: string;
      to: string;
      signal: string;
      packed: boolean;
    };

/**
 * Postgres NOTIFY truncates payloads above 8000 bytes. Every event above is a
 * handful of uuids, so this is a guard against a future field rather than a
 * limit anyone should be near.
 */
export const MAX_NOTIFY_BYTES = 7500;
