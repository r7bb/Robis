/**
 * Plain-language phrasing for audit events.
 *
 * Shared by the activity feed and the security view, so an event reads the
 * same in both. Built from the stored payload, never by refetching what it
 * names: an entry has to stay truthful after the issue is deleted or the
 * title changes, so it says what the values were at the time.
 */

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
  return payload.moderated === true ? `removed someone's ${what}` : `deleted a ${what}`;
}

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
  'post.deleted': (p) => (p.moderated === true ? "took down someone's post" : 'took down a post'),
  'post.commented': () => 'commented on a post',
  'post.comment_deleted': (p) =>
    p.moderated === true
      ? "took down someone's comment on a post"
      : 'took down a comment on a post',
  'member.cover_set': () => 'set a cover photo',
  'member.cover_removed': () => 'removed their cover photo',
  'story.added': (p) => (p.kind === 'photo' ? 'posted a photo story' : 'posted a story'),
  'story.deleted': (p) =>
    p.moderated === true ? "took down someone's story" : 'took down a story',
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

/**
 * Describe an event. Unknown types fall back to the raw name: better an
 * unstyled truth than an event dropped because this module has not been
 * taught about it yet.
 */
export function describeEvent(eventType: string, payload: Payload): string {
  const phrase = Object.hasOwn(PHRASES, eventType) ? PHRASES[eventType] : undefined;
  return phrase ? phrase(payload) : eventType;
}
