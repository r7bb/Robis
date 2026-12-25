import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describeEvent } from '@robis/web/lib/audit-events.ts';
import { Glob } from 'bun';

/**
 * Every event type the backend writes, read from its source so a new event
 * cannot ship as its raw name: `eventType: 'x.y'`, and the
 * `eventType: cond ? 'x.a' : 'x.b'` form.
 */
function writtenEventTypes(): string[] {
  const root = join(import.meta.dir, '..', 'backend');
  const found = new Set<string>();
  const pattern = /eventType:\s*(?:[\w.!?]+\s*\?\s*)?'([a-z_.]+)'(?:\s*:\s*'([a-z_.]+)')?/g;
  for (const file of new Glob('*/src/**/*.ts').scanSync(root)) {
    for (const match of readFileSync(join(root, file), 'utf8').matchAll(pattern)) {
      found.add(match[1]!);
      if (match[2]) found.add(match[2]);
    }
  }
  return [...found].sort();
}

const WRITTEN = writtenEventTypes();

describe('describing audit events', () => {
  test('the scan finds the events the backend writes, computed names included', () => {
    expect(WRITTEN.length).toBeGreaterThan(120);
    expect(WRITTEN).toContain('project.demo_filled');
    expect(WRITTEN).toContain('workflow.all_resumed');
    expect(WRITTEN).toContain('release.publication_updated');
  });

  test('every event the API writes reads as a sentence, even with an empty payload', () => {
    for (const type of WRITTEN) {
      const sentence = describeEvent(type, {});
      expect(sentence).not.toBe(type);
      expect(sentence).not.toContain('undefined');
    }
  });

  test('moderation reads differently from retracting your own words', () => {
    expect(describeEvent('comment.deleted', { moderated: true })).toBe('removed someone’s comment');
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

  test('filling the demo board reads as what happened, not its name', () => {
    expect(describeEvent('project.demo_filled', { update: true, blocks: 3 })).toBe(
      'filled the board with examples to try',
    );
  });

  test('label changes name the labels added, or say they were taken off', () => {
    expect(describeEvent('issue.labels_changed', { labels: ['bug', 'ui'], added: ['ui'] })).toBe(
      'labelled an issue ui',
    );
    expect(describeEvent('issue.labels_changed', { labels: ['bug'], added: [] })).toBe(
      'changed the labels on an issue',
    );
    expect(describeEvent('issue.labels_changed', { labels: [], added: [] })).toBe(
      'took the labels off an issue',
    );
    expect(describeEvent('label.merged', { name: 'bugs', into: 'bug', issues: 4 })).toBe(
      'merged the label bugs into bug',
    );
    expect(describeEvent('label.updated', { name: 'Bug', from: 'bug' })).toBe(
      'renamed the label bug to Bug',
    );
    expect(describeEvent('label.updated', { name: 'bug', from: 'bug' })).toBe(
      'edited the label bug',
    );
  });

  test('time says how much, in hours and minutes', () => {
    expect(describeEvent('issue.time_logged', { minutes: 90 })).toBe('logged 1h 30m on an issue');
    expect(describeEvent('issue.time_logged', { minutes: 45 })).toBe('logged 45m on an issue');
    expect(describeEvent('issue.time_removed', { minutes: 120 })).toBe('removed 2h of logged time');
    expect(describeEvent('issue.time_logged', {})).toBe('logged time on an issue');
  });

  test('a workflow change says what changed, by the workflow name people see', () => {
    expect(describeEvent('workflow.changed', { key: 'stale_reviews', paused: true })).toBe(
      'paused “Chase stale reviews”',
    );
    expect(describeEvent('workflow.changed', { key: 'triage', enabled: true })).toBe(
      'turned on “Triage new issues”',
    );
    expect(describeEvent('workflow.changed', { key: 'weekly_update', zone: 'Europe/London' })).toBe(
      'changed “Draft the weekly update”',
    );
    expect(describeEvent('workflow.changed', { key: 'retired', enabled: false })).toBe(
      'turned off a workflow',
    );
    expect(describeEvent('workflow.all_paused', {})).toBe('paused every workflow');
  });

  test('an import says how many issues came in and from where', () => {
    expect(describeEvent('issues.imported', { source: 'csv', created: 12 })).toBe(
      'imported 12 issues from a CSV file',
    );
    expect(describeEvent('issues.imported', { source: 'github', created: 1 })).toBe(
      'imported 1 issue from GitHub',
    );
  });

  test('a release edit says whether it was renamed or its day moved', () => {
    expect(describeEvent('release.updated', { name: 'Spring' })).toBe(
      'renamed a release to Spring',
    );
    expect(describeEvent('release.updated', { targetOn: '2027-03-01' })).toBe(
      'moved the target day of a release',
    );
    expect(describeEvent('release.shipped', { name: 'Spring' })).toBe('shipped Spring');
  });
});
