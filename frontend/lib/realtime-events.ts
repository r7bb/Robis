import type { ServerEvent } from '@robis/shared';

/**
 * What the web app does with a realtime event (stage 3, item 23), apart from
 * the socket: which cached queries it makes stale, and whether an open board
 * or issue page needs to pull. Pure, so it is tested without a browser.
 */

/** Invalidations and pulls that land this close together are done once. */
export const COALESCE_MS = 150;

/** The query keys an event makes stale. */
export function staleKeys(event: ServerEvent): unknown[][] {
  switch (event.type) {
    case 'attachment.changed':
      return [['attachments', event.workspaceId, event.issueId]];
    case 'issue.created':
    case 'issue.updated':
    case 'issue.deleted':
      // Open-issue counts on the project list move too.
      return [
        ['issues', event.workspaceId, event.projectId],
        ['projects', event.workspaceId],
        // The board's triage inbox, and the likely originals of what waits there.
        ['triage', event.workspaceId, event.projectId],
        ['triage-similar', event.workspaceId],
        ['insights-triage', event.workspaceId],
        // A blocker done frees the issues waiting on it, on any board.
        ['project-blocked', event.workspaceId],
        ['issue-blocks', event.workspaceId],
        // The boards' graphs of what waits on what: a link made or an issue finished.
        ['project-graph', event.workspaceId],
        // The Feed's project health and celebrations come from the issues (Phase 2c).
        ['feed-projects', event.workspaceId],
        ['feed-celebrations', event.workspaceId],
        // Insights' cycle time and throughput come from status moves (Phase 6).
        ['insights-flow', event.workspaceId],
        // The week view shows issues by their due date (B8).
        ['calendar-week', event.workspaceId],
        // A cycle's counts and burn-up are its issues' statuses.
        ['cycles', event.workspaceId, event.projectId],
        // So is how far along each of the board's milestones is.
        ['milestones', event.workspaceId, event.projectId],
        // Customers' open counts and their requests' statuses (customer requests).
        ['customers', event.workspaceId],
        // Signals group the requests by their issues' titles.
        ['signals', event.workspaceId],
        ['cycle-burnup', event.workspaceId],
        ['cycles-current', event.workspaceId],
        ['workload', event.workspaceId],
        // A release's counts are its issues' statuses, on any board.
        ['releases', event.workspaceId],
        ['release', event.workspaceId],
        // Forecasts run on what the boards finish each week.
        ['forecast', event.workspaceId],
        // A deleted issue arrives in the Trash; one brought back leaves it.
        ['trash', event.workspaceId],
        // How far along a board waited on is, and whether it still holds anything up.
        ['board-dependencies', event.workspaceId],
        // Which open parent issues stand on a board's hill, and their names.
        ['hill', event.workspaceId, event.projectId],
        // Where an issue's hand-off to a coding agent stands.
        ['handoffs', event.workspaceId],
        // A risk's page shows how the issues that reduce it stand.
        ['risks', event.workspaceId],
      ];
    case 'project.created':
    case 'project.deleted':
      return [
        ['projects', event.workspaceId],
        ['feed-projects', event.workspaceId],
        ['feed-celebrations', event.workspaceId],
        ['insights-flow', event.workspaceId],
        // A deleted board takes its links with it, from the boards on their other ends.
        ['board-dependencies', event.workspaceId],
        // And its documents.
        ['documents', event.workspaceId],
      ];
    case 'board.access_changed':
      // Who may read a board changed: the boards list, its People and its documents.
      return [
        ['projects', event.workspaceId],
        ['board-people', event.workspaceId, event.projectId],
        ['documents', event.workspaceId],
      ];
    case 'boards.changed':
      // Some private board's readers changed, which one unsaid: the boards
      // list and the documents, which may now hold one fewer board's.
      return [
        ['projects', event.workspaceId],
        ['documents', event.workspaceId],
      ];
    case 'comment.created':
    case 'comment.updated':
    case 'comment.reacted':
      return [['comments', event.workspaceId, event.issueId]];
    case 'member.changed':
      return [
        ['members', event.workspaceId],
        ['invitations', event.workspaceId],
        ['workspace', event.workspaceId],
        // Every open profile here (B2): a title, a cover or a role changed.
        ['profile', event.workspaceId],
        // Someone joined, or turned celebrations off (Phase 2c).
        ['feed-celebrations', event.workspaceId],
      ];
    /*
     * Chat invalidates rather than appending the pushed row: the event
     * carries ids only, so the message is re-read through the authorised
     * endpoint. It costs a round trip per burst and keeps one place where
     * access is decided.
     */
    case 'message.created':
    case 'message.deleted':
      // The room's unread count moves with them, and an answer lets a
      // "remind me if no one answers" go.
      return [
        ['messages', event.workspaceId, event.channelId],
        ['channel-reads', event.workspaceId],
        ['answer-reminders', event.workspaceId],
      ];
    case 'message.updated':
      // An ask on it made or closed: Needs you on the home reads itself again.
      return [['messages', event.workspaceId, event.channelId], ['asks']];
    case 'message.reacted':
      return [['messages', event.workspaceId, event.channelId]];
    case 'channel.created':
    case 'channel.deleted':
      return [['channels', event.workspaceId]];
    case 'meeting.changed':
      // The week view shows meetings too (B8), and a heads-up already in the
      // inbox may now say the meeting was called off or moved.
      return [
        ['meetings', event.workspaceId],
        ['calendar-week', event.workspaceId],
        ['notifications'],
        // A committee's next meeting and how many it has held, on the register.
        ['committees', event.workspaceId],
      ];
    case 'risks.changed':
      // A risk added or changed: the register, each risk's page, and Your day's reviews.
      return [['risks', event.workspaceId], ['my-risk-reviews']];
    case 'surveys.changed':
      // A survey opened, answered, reminded or closed: the list, each page, and Your day's list.
      return [['surveys', event.workspaceId], ['my-surveys']];
    case 'skills.changed':
      // A skill added, changed or taken off, or a rating: the matrix.
      return [['skills', event.workspaceId]];
    case 'committees.changed':
      // A committee added, changed or removed, or its members set: the register,
      // and the meetings, which name their committee.
      return [
        ['committees', event.workspaceId],
        ['meetings', event.workspaceId],
      ];
    case 'delegations.changed':
      // A delegation added, changed or ended: the register, and Your day's reviews.
      return [['delegations', event.workspaceId], ['my-delegation-reviews']];
    case 'document_confirmations.changed':
      // A round asked, confirmed, reminded or closed: each document's round, and Your day's list.
      return [['document-confirmations', event.workspaceId], ['my-document-confirmations']];
    case 'time_polls.changed':
      // A poll answered or closed: its tallies and who has answered.
      return [['meetings', event.workspaceId, 'time-polls']];
    case 'resolutions.changed':
      // A written resolution proposed, answered or settled: its count and roll,
      // Your day's list of those waiting on you, and a decision it became.
      return [
        ['resolutions', event.workspaceId],
        ['my-resolutions'],
        ['decisions', event.workspaceId],
      ];
    case 'motions.changed':
      // The meetings list too: a card says when self check-in is open.
      return [
        ['motions', event.workspaceId, event.meetingId],
        ['meetings', event.workspaceId],
      ];
    case 'signup_sheets.changed':
      // Every sheet on the page: who signed up, the waitlists and each reader's own place;
      // the week, which shows each sheet on its day with the reader's place; and Your day,
      // which shows the reader's own shifts today and tomorrow, across their workspaces.
      return [
        ['signup-sheets', event.workspaceId],
        ['calendar-week', event.workspaceId],
        ['my-signup-shifts'],
      ];
    case 'budgets.changed':
      // Every budget read so far, its list, and the lines a request's picker offers.
      return [
        ['budgets', event.workspaceId],
        ['budget-lines', event.workspaceId],
      ];
    case 'service_hours.changed':
      // Every range of the record read so far: each reader's own, or a keeper's all.
      return [['service-hours', event.workspaceId]];
    case 'minutes.changed':
      // The meeting's minutes, the list motions draw on, every meeting's
      // motions (which name them), and the document, so approved minutes
      // open read only (O5).
      return [
        ['minutes', event.workspaceId],
        ['motions', event.workspaceId],
        ['document', event.workspaceId, event.documentId],
      ];
    case 'document.created':
      return [['documents', event.workspaceId]];
    case 'document.commented':
      // An open document's thread reads itself again; ids only, as for an issue's.
      return [['document-comments', event.workspaceId, event.documentId]];
    case 'label.changed':
      // Every board's dots and chips, the picker and the Labels page read them.
      return [['labels', event.workspaceId]];
    case 'milestone.changed':
      // The board's milestones line, its cards' marks, the issue's picker and the hill.
      return [
        ['milestones', event.workspaceId, event.projectId],
        ['hill', event.workspaceId, event.projectId],
      ];
    case 'hill.changed':
      // A dot moved: the board's hill, its ghosts and its history.
      return [['hill', event.workspaceId, event.projectId]];
    case 'retro.changed':
      // An open retrospective's cards and +1s, and the board's list of them.
      return [
        ['retro', event.workspaceId, event.retroId],
        ['retros', event.workspaceId, event.projectId],
      ];
    case 'dependency.changed':
      // What either board waits on or holds up, and the initiatives that mark waiting boards.
      return [
        ['board-dependencies', event.workspaceId],
        ['initiatives', event.workspaceId],
      ];
    case 'board_states.changed':
      // The board's columns, its settings and the issue's status picker;
      // a status deleted moves its issues, so they are read again too.
      return [
        ['board-states', event.workspaceId, event.projectId],
        ['issues', event.workspaceId, event.projectId],
      ];
    case 'board_fields.changed':
      // The board's fields, its settings and the issue's Fields section; a
      // field deleted, or a choice taken off, changes its issues' values.
      return [
        ['board-fields', event.workspaceId, event.projectId],
        ['issues', event.workspaceId, event.projectId],
      ];
    case 'issue_types.changed':
      // Every picker, card mark, filter and the Types page read the types; the
      // boards' list says which types each board uses.
      return [
        ['issue-types', event.workspaceId],
        ['projects', event.workspaceId],
      ];
    case 'cycle.changed':
      // Robis made the board's cycles or moved work on: its cycle line and cards.
      return [
        ['cycles', event.workspaceId, event.projectId],
        ['issues', event.workspaceId, event.projectId],
      ];
    case 'feed.changed':
      return [['feed', event.workspaceId]];
    case 'celebration.changed':
      return [['feed-celebrations', event.workspaceId]];
    case 'space.changed':
      return [
        ['spaces', event.workspaceId],
        ...(event.threadId ? [['space-thread', event.workspaceId, event.threadId]] : []),
        ['spaces-leaders', event.workspaceId],
      ];
    case 'direct.changed':
      // Yours alone, as a notification is: the list, its counts, and the one open.
      return [
        ['direct', event.workspaceId],
        ['direct-messages', event.workspaceId, event.conversationId],
        ['answer-reminders', event.workspaceId],
      ];
    case 'notification.created':
      // Yours alone (the gateway sends it to no one else): the inbox reads
      // itself again, and so does Needs you, for an ask of you.
      return [['notifications'], ['asks']];
    case 'story.changed':
      // With no story named, the owner turned stories on or off.
      return event.storyId
        ? [['stories', event.workspaceId]]
        : [
            ['stories', event.workspaceId],
            ['workspace', event.workspaceId],
          ];
  }
}

/** Whether an open board for `projectId` should pull for this event. */
export function concernsBoard(event: ServerEvent, projectId: string): boolean {
  // A label merged or deleted changes which labels its cards carry; rare, so a pull.
  if (event.type === 'label.changed') return true;
  // Some board's readers changed, perhaps this one's and perhaps to leave
  // the viewer out: a pull finds out, and shows the board gone if it is.
  if (event.type === 'boards.changed') return true;
  // A milestone deleted takes itself off its issues; rare too, so a pull.
  if (event.type === 'milestone.changed') return event.projectId === projectId;
  // A status of the board's own deleted moves its cards to their category's own.
  if (event.type === 'board_states.changed') return event.projectId === projectId;
  // A field deleted, or a choice taken off, changes values on its cards.
  if (event.type === 'board_fields.changed') return event.projectId === projectId;
  // Automatic cycles made or work moved on: its cards may sit in another cycle.
  if (event.type === 'cycle.changed') return event.projectId === projectId;
  return (
    (event.type === 'issue.created' ||
      event.type === 'issue.updated' ||
      event.type === 'issue.deleted') &&
    event.projectId === projectId
  );
}

/** Whether an open issue page should refresh for this event. */
export function concernsIssue(event: ServerEvent, issueId: string): boolean {
  switch (event.type) {
    case 'label.changed':
      // Its labels may have been merged or deleted.
      return true;
    case 'milestone.changed':
      // Its milestone may have been renamed or deleted.
      return true;
    case 'board_states.changed':
      // Its board's own status may have been renamed or deleted.
      return true;
    case 'board_fields.changed':
      // Its board's fields may have changed, and its values with them.
      return true;
    case 'issue.updated':
    case 'issue.deleted':
    case 'comment.created':
    case 'comment.updated':
    case 'comment.reacted':
    case 'attachment.changed':
      return event.issueId === issueId;
    default:
      return false;
  }
}

export type Timers = {
  set: (run: () => void, ms: number) => unknown;
  clear: (handle: unknown) => void;
};

const realTimers: Timers = {
  set: (run, ms) => setTimeout(run, ms),
  clear: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
};

/**
 * Collect what arrives within `windowMs` of the first item and hand it to
 * `flush` once, together. A burst of events (an import, a teammate moving
 * five cards) becomes one refetch per key rather than one per event.
 */
export function coalescer<T>(
  flush: (items: T[]) => void,
  windowMs = COALESCE_MS,
  timers: Timers = realTimers,
) {
  let pending: T[] = [];
  let timer: unknown;
  let scheduled = false;
  return {
    push(item: T) {
      pending.push(item);
      if (scheduled) return;
      scheduled = true;
      timer = timers.set(() => {
        const items = pending;
        pending = [];
        scheduled = false;
        flush(items);
      }, windowMs);
    },
    /** Drop what is waiting; for a page being left. */
    cancel() {
      if (scheduled) timers.clear(timer);
      pending = [];
      scheduled = false;
    },
  };
}

/** Each key once, however many events named it. */
export function uniqueKeys(keys: readonly unknown[][]): unknown[][] {
  const seen = new Map<string, unknown[]>();
  for (const key of keys) seen.set(JSON.stringify(key), key);
  return [...seen.values()];
}
