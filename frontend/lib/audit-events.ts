/**
 * Plain-language phrasing for audit events.
 *
 * Shared by the activity feed and the security view, so an event reads the
 * same in both. Built from the stored payload, never by refetching what it
 * names: an entry has to stay truthful after the issue is deleted or the
 * title changes, so it says what the values were at the time.
 */

import { WORKFLOW_CATALOGUE, type WorkflowKey } from '@robis/shared';

type Payload = Record<string, unknown>;

function text(payload: Payload, key: string): string | undefined {
  const value = payload[key];
  return typeof value === 'string' ? value : undefined;
}

function label(value: string | undefined): string {
  return value ? value.toLowerCase().replaceAll('_', ' ') : 'unknown';
}

function named(prefix: string, value: string | undefined): string {
  return value ? `${prefix} ${value}` : prefix;
}

function moved(payload: Payload): string {
  return `from ${label(text(payload, 'from'))} to ${label(text(payload, 'to'))}`;
}

function issue(payload: Payload, verb: string): string {
  const title = text(payload, 'title');
  return `${verb} ${text(payload, 'key') ?? 'an issue'}${title ? ` · ${title}` : ''}`;
}

function channel(payload: Payload, verb: string): string {
  const name = text(payload, 'name');
  return name ? `${verb} #${name}` : `${verb} a channel`;
}

/**
 * Who a member event is about. Newer events carry the username; events
 * written before usernames existed carry an email, shown as it was recorded.
 */
function who(payload: Payload): string {
  const username = text(payload, 'username');
  if (username) return `@${username}`;
  return text(payload, 'email') ?? 'a member';
}

function removal(payload: Payload, what: string): string {
  return payload.moderated === true ? `removed someone’s ${what}` : `deleted a ${what}`;
}

function count(payload: Payload, key: string): number | undefined {
  const value = payload[key];
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

function names(payload: Payload, key: string): string[] {
  const value = payload[key];
  return Array.isArray(value) ? value.filter((item) => typeof item === 'string') : [];
}

function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

/** Minutes as people write them on a timesheet: 45m, 2h, 1h 30m. */
function duration(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return `${rest}m`;
  return rest === 0 ? `${hours}h` : `${hours}h ${rest}m`;
}

/** A workflow by the name the Automations page gives it. */
function workflow(payload: Payload): string {
  const key = text(payload, 'key') ?? text(payload, 'workflow');
  return key && Object.hasOwn(WORKFLOW_CATALOGUE, key)
    ? `“${WORKFLOW_CATALOGUE[key as WorkflowKey].name}”`
    : 'a workflow';
}

function workflowChange(p: Payload): string {
  const which = workflow(p);
  if (p.paused === true) return `paused ${which}`;
  if (p.paused === false) return `resumed ${which}`;
  if (p.enabled === true) return `turned on ${which}`;
  if (p.enabled === false) return `turned off ${which}`;
  return `changed ${which}`;
}

function labelsChanged(p: Payload): string {
  const added = names(p, 'added');
  if (added.length > 0) return `labelled an issue ${added.join(', ')}`;
  return names(p, 'labels').length > 0
    ? 'changed the labels on an issue'
    : 'took the labels off an issue';
}

const IMPORT_SOURCES: Record<string, string> = {
  csv: 'a CSV file',
  github: 'GitHub',
  robis: 'a Robis copy',
};

function imported(p: Payload): string {
  const made = count(p, 'created');
  const source = text(p, 'source');
  const from =
    source && Object.hasOwn(IMPORT_SOURCES, source) ? ` from ${IMPORT_SOURCES[source]}` : '';
  return `${made === undefined ? 'imported issues' : `imported ${plural(made, 'issue', 'issues')}`}${from}`;
}

function releaseUpdated(p: Payload): string {
  const name = text(p, 'name');
  if (name) return `renamed a release to ${name}`;
  return Object.hasOwn(p, 'targetOn') ? 'moved the target day of a release' : 'edited a release';
}

/** "renamed the initiative A to B", "marked the initiative A done", or which was edited. */
function initiativeUpdated(p: Payload): string {
  const name = text(p, 'name');
  const from = text(p, 'from');
  const status = text(p, 'status');
  if (name && from && from !== name) {
    const renamed = `renamed the initiative ${from} to ${name}`;
    return status ? `${renamed} and marked it ${label(status)}` : renamed;
  }
  if (name && status) return `marked the initiative ${name} ${label(status)}`;
  return named('edited the initiative', name);
}

/** "added the board Web to the initiative Launch", or as much of it as is known. */
function initiativeBoard(p: Payload, verb: 'added' | 'took', where: 'to' | 'out of'): string {
  const board = text(p, 'projectName');
  const name = text(p, 'name');
  return `${verb} ${board ? `the board ${board}` : 'a board'} ${where} ${name ? `the initiative ${name}` : 'an initiative'}`;
}

function labelUpdated(p: Payload): string {
  const name = text(p, 'name');
  const from = text(p, 'from');
  if (name && from && from !== name) return `renamed the label ${from} to ${name}`;
  return named('edited the label', name);
}

/** A change to a board's public request form, naming the board. */
function formChange(p: Payload, verb: string): string {
  const board = text(p, 'name');
  return board ? `${verb} for ${board}` : verb;
}

function timeLogged(p: Payload): string {
  const minutes = count(p, 'minutes');
  return minutes === undefined
    ? 'logged time on an issue'
    : `logged ${duration(minutes)} on an issue`;
}

function timeRemoved(p: Payload): string {
  const minutes = count(p, 'minutes');
  return minutes === undefined
    ? 'removed logged time'
    : `removed ${duration(minutes)} of logged time`;
}

/**
 * The work around issues: labels, time, triage, workflows, releases and the
 * rest. Kept apart from the older phrases only to keep each table readable.
 */
const WORK_PHRASES: Record<string, (payload: Payload) => string> = {
  'project.demo_filled': () => 'filled the board with examples to try',
  'issue.labels_changed': labelsChanged,
  'issue.blocker_added': () => 'marked an issue as waiting on another',
  'issue.blocker_removed': () => 'said an issue no longer waits on another',
  'issue.related_added': () => 'linked two issues as related',
  'issue.related_removed': () => 'unlinked two related issues',
  'issue.customer_request_added': (p) =>
    `noted that ${text(p, 'name') ?? 'a customer'} asked for an issue`,
  'issue.customer_request_removed': (p) =>
    `took ${text(p, 'name') ?? 'a customer'} off an issue they asked for`,
  'customer.renamed': (p) => {
    const name = text(p, 'name');
    const from = text(p, 'from');
    return name && from ? `renamed the customer ${from} to ${name}` : 'renamed a customer';
  },
  'customer.deleted': (p) => named('deleted the customer', text(p, 'name')),
  'initiative.created': (p) => named('started the initiative', text(p, 'name')),
  'initiative.updated': initiativeUpdated,
  'initiative.deleted': (p) => named('deleted the initiative', text(p, 'name')),
  'initiative.project_added': (p) => initiativeBoard(p, 'added', 'to'),
  'initiative.project_removed': (p) => initiativeBoard(p, 'took', 'out of'),
  'issue.time_logged': timeLogged,
  'issue.time_removed': timeRemoved,
  'issue.proposal_made': (p) => `suggested a change to ${text(p, 'key') ?? 'an issue'}`,
  'issue.proposal_approved': () => 'approved a suggested change to an issue',
  'issue.proposal_declined': () => 'declined a suggested change to an issue',
  'issue.triage_accepted': () => 'accepted an issue from triage',
  'issue.triage_declined': () => 'declined an issue in triage',
  'issue.triage_duplicate': (p) => named('marked an issue in triage as a copy of', text(p, 'of')),
  'issue.triage_snoozed': (p) => issue(p, 'snoozed'),
  'issue.triage_unsnoozed': (p) => issue(p, 'brought back'),
  'issues.imported': imported,
  'comment.pinned': () => 'pinned a comment on an issue',
  'comment.unpinned': () => 'unpinned a comment on an issue',
  'attachment.added': (p) =>
    typeof p.commentId === 'string'
      ? 'added a picture to a comment'
      : 'added a picture to an issue',
  'attachment.deleted': (p) => removal(p, 'picture'),
  'label.created': (p) => named('created the label', text(p, 'name')),
  'label.updated': labelUpdated,
  'label.deleted': (p) => named('deleted the label', text(p, 'name')),
  'label.merged': (p) => {
    const from = text(p, 'name');
    const into = text(p, 'into');
    return from && into ? `merged the label ${from} into ${into}` : 'merged two labels';
  },
  'issue_template.created': (p) => named('added the issue template', text(p, 'name')),
  'issue_template.removed': (p) => named('removed the issue template', text(p, 'name')),
  'board_template.created': (p) => named('saved the board template', text(p, 'name')),
  'board_template.removed': (p) => named('removed the board template', text(p, 'name')),
  'saved_view.created': (p) => named('saved the view', text(p, 'name')),
  'saved_view.renamed': (p) =>
    `renamed the view ${text(p, 'from') ?? ''} to ${text(p, 'to') ?? 'something new'}`.replace(
      '  ',
      ' ',
    ),
  'saved_view.deleted': (p) => named('deleted the view', text(p, 'name')),
  'repeat.created': (p) => named('set up the recurring issue', text(p, 'title')),
  'repeat.removed': (p) => named('stopped the recurring issue', text(p, 'title')),
  'cycle.created': (p) => named('created the cycle', text(p, 'name')),
  'cycle.removed': (p) => named('removed the cycle', text(p, 'name')),
  'automation.created': (p) => named('added the automation', text(p, 'name')),
  'automation.updated': (p) => named('edited the automation', text(p, 'name')),
  'automation.deleted': (p) => named('deleted the automation', text(p, 'name')),
  'workflow.changed': workflowChange,
  'workflow.paused': (p) => `paused ${workflow(p)}, as most of its suggestions were declined`,
  'workflow.all_paused': () => 'paused every workflow',
  'workflow.all_resumed': () => 'resumed every workflow',
  'project.workflow_approver_set': () => 'chose who approves suggested changes on a board',
  'project.update_drafted': () => 'drafted a project update',
  'project.update_draft_discarded': () => 'discarded a drafted project update',
  'project.update_posted': (p) => {
    const health = text(p, 'health');
    return health ? `posted a project update (${label(health)})` : 'posted a project update';
  },
  'project.update_removed': () => 'removed a project update',
  'release.created': (p) => named('planned the release', text(p, 'name')),
  'release.updated': releaseUpdated,
  'release.removed': (p) => named('removed the release', text(p, 'name')),
  'release.shipped': (p) => named('shipped', text(p, 'name')),
  'release.published': (p) => named('published the notes for', text(p, 'name')),
  'release.publication_updated': (p) => named('updated the published notes for', text(p, 'name')),
  'release.unpublished': (p) => named('took down the published notes for', text(p, 'name')),
  'release.taken_down': (p) => named('took down the published notes for', text(p, 'name')),
  'request_form.enabled': (p) => formChange(p, 'turned on the request form'),
  'request_form.updated': (p) => formChange(p, 'reworded the request form'),
  'request_form.disabled': (p) => formChange(p, 'turned off the request form'),
  'request_form.rotated': (p) => formChange(p, 'gave a new link to the request form'),
  'workspace.changelog_published': () => 'published the public changelog',
  'workspace.changelog_unpublished': () => 'took down the public changelog',
  'workspace.changelog_taken_down': () => 'took down the public changelog',
  'meeting.notes_saved': () => 'saved meeting notes',
  'github.connected': () => 'connected GitHub',
  'github.disconnected': () => 'disconnected GitHub',
  'webhook.created': (p) => named('added a webhook to', text(p, 'host')),
  'webhook.updated': () => 'edited a webhook',
  'webhook.deleted': (p) => named('removed the webhook to', text(p, 'host')),
  'workspace.assist_enabled': (p) =>
    p.enabled === true ? 'turned assistance on' : 'turned assistance off',
  'workspace.export_requested': () => 'asked for a copy of the workspace',
  'workspace.export_ready': () => 'finished a copy of the workspace',
  'workspace.export_link': () => 'made a download link for a copy of the workspace',
  'workspace.export_downloaded': () => 'downloaded a copy of the workspace',
};

/** One phrasing per event type. */
const PHRASES: Record<string, (payload: Payload) => string> = {
  'agent.created': (p) => `added the agent ${who(p)}`,
  'agent.token_issued': (p) => `gave ${who(p)} a new token`,
  'agent.token_revoked': (p) => `revoked a token of ${who(p)}`,
  'agent.removed': (p) => `removed the agent ${who(p)}`,
  'agent.renamed': (p) =>
    `renamed the agent ${text(p, 'from') ?? ''} to ${text(p, 'to') ?? 'something new'}`.replace(
      '  ',
      ' ',
    ),
  'space.created': (p) => named('started the space', text(p, 'name')),
  'space.updated': (p) => {
    const from = text(p, 'name');
    const to = text(p, 'renamedTo');
    if (to) return from ? `renamed the space ${from} to ${to}` : `renamed a space to ${to}`;
    return named('edited the space', from);
  },
  'space.archived': (p) => named('archived the space', text(p, 'name')),
  'space.unarchived': (p) => named('reopened the space', text(p, 'name')),
  'space.thread_pinned': () => 'pinned a thread to the top of a space',
  'space.thread_unpinned': () => 'unpinned a thread in a space',
  'space.issue_linked': () => 'linked an issue to a thread',
  'space.issue_unlinked': () => 'took an issue off a thread',
  'space.thread_marked_duplicate': () => 'marked a thread as asked before',
  'space.thread_unmarked_duplicate': () => 'said a thread was not asked before',
  'space.thread_created': (p) =>
    text(p, 'space') ? `started a thread in ${text(p, 'space')}` : 'started a thread',
  'space.thread_deleted': (p) => removal(p, 'thread'),
  'space.thread_edited': (p) =>
    p.titleChanged === true && p.bodyChanged !== true
      ? 'retitled a thread in a space'
      : 'edited a thread in a space',
  'space.replied': () => 'replied in a space',
  'space.reply_deleted': (p) => removal(p, 'reply in a space'),
  'space.reply_edited': () => 'edited a reply in a space',
  'issue.created': (p) => issue(p, 'created'),
  'issue.status_changed': (p) => `moved ${text(p, 'key') ?? 'an issue'} ${moved(p)}`,
  'issue.updated': (p) => `edited ${text(p, 'key') ?? 'an issue'}`,
  'issue.deleted': (p) => issue(p, 'deleted'),
  'project.created': (p) => named('created the project', text(p, 'name')),
  'project.updated': (p) => named('edited the project', text(p, 'name')),
  'project.deleted': (p) => named('deleted the project', text(p, 'name')),
  'workspace.created': () => 'created this workspace',
  'workspace.updated': () => 'updated the workspace',
  'workspace.two_factor_required': (p) =>
    p.required === true
      ? 'required two-factor sign-in of everyone'
      : 'stopped requiring two-factor sign-in',
  'workspace.days_off': (p) =>
    typeof p.count === 'number' && p.count > 0
      ? `set the workspace’s days off (${p.count} ${p.count === 1 ? 'day' : 'days'})`
      : 'cleared the workspace’s days off',
  'workspace.resolve_targets': (p) =>
    Array.isArray(p.priorities) && p.priorities.length > 0
      ? 'set how long issues may take to resolve'
      : 'cleared the targets for resolving issues',
  'workspace.stories_enabled': (p) =>
    p.enabled === true ? 'turned stories on' : 'turned stories off',
  'workspace.direct_messages_enabled': (p) =>
    p.enabled === true ? 'turned direct messages on' : 'turned direct messages off',
  'workspace.direct_retention': (p) =>
    typeof p.days === 'number'
      ? `set direct messages to be kept for ${p.days} ${p.days === 1 ? 'day' : 'days'}`
      : 'set direct messages to be kept until their authors delete them',
  // A report names no words and no one: the queue says the rest, to admins.
  'direct.report_created': () => 'reported a direct message',
  'direct.report_resolved': () => 'resolved a report of a direct message',
  'member.profile_updated': () => 'updated their profile',
  'message.image_added': () => 'posted a picture in chat',
  'post.created': (p) => (p.kind === 'photo' ? 'posted a photo to the feed' : 'posted to the feed'),
  'post.updated': () => 'edited a post',
  'post.deleted': (p) => (p.moderated === true ? 'took down someone’s post' : 'took down a post'),
  'post.commented': () => 'commented on a post',
  'post.comment_deleted': (p) =>
    p.moderated === true
      ? 'took down someone’s comment on a post'
      : 'took down a comment on a post',
  'member.cover_set': () => 'set a cover photo',
  'member.cover_removed': () => 'removed their cover photo',
  'story.added': (p) => (p.kind === 'photo' ? 'posted a photo story' : 'posted a story'),
  'story.deleted': (p) =>
    p.moderated === true ? 'took down someone’s story' : 'took down a story',
  'audit.keyed': () => 'started signing this audit trail',
  'audit.read': () => 'read the audit trail',
  'audit.exported': () => 'exported part of the audit trail',
  'audit.verified': (p) =>
    p.ok === true
      ? 'checked the audit trail and found no break'
      : 'checked the audit trail and found a break',
  'member.added': (p) => `added ${who(p)} as ${label(text(p, 'role'))}`,
  'member.invited': (p) => `invited ${who(p)} as ${label(text(p, 'role'))}`,
  'member.joined': (p) => `joined as ${label(text(p, 'role'))}`,
  'member.invite_declined': () => 'declined an invitation',
  'member.invite_lapsed': () => 'answered an invitation that no longer stood',
  'member.invite_revoked': (p) => `withdrew the invitation to ${who(p)}`,
  'member.removed': (p) => `removed ${who(p)}`,
  'member.left': () => 'left the workspace',
  'member.role_changed': (p) => `changed ${who(p)} ${moved(p)}`,
  'comment.created': () => 'commented on an issue',
  'comment.edited': () => 'edited a comment',
  'comment.deleted': (p) => removal(p, 'comment'),
  'message.deleted': (p) => removal(p, 'message'),
  'poll.closed': () => 'closed a poll in a room',
  'document.created': (p) => named('created the document', text(p, 'title')),
  'document.updated': (p) => `renamed a document to ${text(p, 'to') ?? 'something new'}`,
  'document.deleted': (p) => named('deleted the document', text(p, 'title')),
  'document.moved': (p) => {
    const what = named('moved the document', text(p, 'title'));
    const to = text(p, 'to');
    if (to) return `${what} inside ${to}`;
    return p.parentId === null ? `${what} to the top level` : what;
  },
  'channel.created': (p) => channel(p, 'created'),
  'channel.updated': (p) => channel(p, 'edited'),
  'channel.deleted': (p) => channel(p, 'deleted'),
  'meeting.created': (p) => named('scheduled', text(p, 'title')),
  'meeting.updated': (p) => named('changed the meeting', text(p, 'title')),
  'meeting.canceled': (p) => named('cancelled', text(p, 'title')),
  'meeting.responded': (p) => {
    const response = text(p, 'response');
    return `${response ? `answered ${response} to` : 'answered'} ${text(p, 'title') ?? 'a meeting'}`;
  },
};

const ALL_PHRASES: Record<string, (payload: Payload) => string> = {
  ...PHRASES,
  ...WORK_PHRASES,
};

/**
 * Describe an event. Unknown types fall back to the raw name: better an
 * unstyled truth than an event dropped because this module has not been
 * taught about it yet.
 */
export function describeEvent(eventType: string, payload: Payload): string {
  const phrase = Object.hasOwn(ALL_PHRASES, eventType) ? ALL_PHRASES[eventType] : undefined;
  return phrase ? phrase(payload) : eventType;
}
