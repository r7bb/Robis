import { describe, expect, test } from 'bun:test';
import { describeEvent } from '@robis/web/lib/audit-events.ts';

/** Every event type the API writes. Kept in step with `tests/audit.test.ts`. */
const WRITTEN = [
  'workspace.created',
  'workspace.updated',
  'project.created',
  'project.updated',
  'project.deleted',
  'issue.created',
  'issue.status_changed',
  'issue.updated',
  'issue.deleted',
  'comment.created',
  'comment.edited',
  'comment.deleted',
  'document.created',
  'document.updated',
  'document.deleted',
  'channel.created',
  'channel.updated',
  'channel.deleted',
  'message.deleted',
  'poll.closed',
  'meeting.created',
  'meeting.updated',
  'meeting.responded',
  'meeting.canceled',
  'member.added',
  'member.invited',
  'member.joined',
  'member.invite_declined',
  'member.invite_lapsed',
  'member.invite_revoked',
  'member.role_changed',
  'member.removed',
  'member.left',
  'space.updated',
  'space.thread_pinned',
  'space.thread_unpinned',
  'space.archived',
  'space.unarchived',
  'space.thread_edited',
  'space.reply_edited',
  'space.issue_linked',
  'space.issue_unlinked',
  'space.thread_marked_duplicate',
  'space.thread_unmarked_duplicate',
];

describe('describing audit events', () => {
  test('every event the API writes reads as a sentence, even with an empty payload', () => {
    for (const type of WRITTEN) {
      const sentence = describeEvent(type, {});
      expect(sentence).not.toBe(type);
      expect(sentence).not.toContain('undefined');
    }
  });

  test('moderation reads differently from retracting your own words', () => {
    expect(describeEvent('comment.deleted', { moderated: true })).toBe("removed someone's comment");
    expect(describeEvent('comment.deleted', { moderated: false })).toBe('deleted a comment');
  });

  test('days off say how many, or that they were cleared', () => {
    expect(describeEvent('workspace.days_off', { count: 2 })).toBe(
      'set the workspace’s days off (2 days)',
    );
    expect(describeEvent('workspace.days_off', { count: 1 })).toBe(
      'set the workspace’s days off (1 day)',
    );
    expect(describeEvent('workspace.days_off', { count: 0 })).toBe(
      'cleared the workspace’s days off',
    );
  });

  test('an unknown type is shown as itself rather than dropped', () => {
    expect(describeEvent('agent.invented', {})).toBe('agent.invented');
    // Not fooled by names that exist on every object.
    expect(describeEvent('toString', {})).toBe('toString');
  });

  test('member events name the username, and older ones the email they recorded', () => {
    expect(describeEvent('member.added', { username: 'ada', role: 'MEMBER' })).toBe(
      'added @ada as member',
    );
    expect(describeEvent('member.removed', { email: 'old@robis.test' })).toBe(
      'removed old@robis.test',
    );
  });

  test('renaming a space names the old and new names; other edits name the space', () => {
    expect(describeEvent('space.updated', { name: 'Help', renamedTo: 'Help desk' })).toBe(
      'renamed the space Help to Help desk',
    );
    expect(describeEvent('space.updated', { name: 'Help', descriptionChanged: true })).toBe(
      'edited the space Help',
    );
    expect(describeEvent('space.updated', { renamedTo: 'IT help' })).toBe(
      'renamed a space to IT help',
    );
  });

  test('a thread edit says whether only its title changed, never the words', () => {
    expect(describeEvent('space.thread_edited', { titleChanged: true })).toBe(
      'retitled a thread in a space',
    );
    expect(describeEvent('space.thread_edited', { titleChanged: true, bodyChanged: true })).toBe(
      'edited a thread in a space',
    );
    expect(describeEvent('space.reply_edited', { threadId: 't' })).toBe(
      'edited a reply in a space',
    );
  });

  test('archiving a space names it', () => {
    expect(describeEvent('space.archived', { name: 'Help' })).toBe('archived the space Help');
    expect(describeEvent('space.unarchived', { name: 'Help' })).toBe('reopened the space Help');
  });

  test('a status move names both ends', () => {
    expect(
      describeEvent('issue.status_changed', { key: 'WEB-4', from: 'IN_REVIEW', to: 'DONE' }),
    ).toBe('moved WEB-4 from in review to done');
  });
});
