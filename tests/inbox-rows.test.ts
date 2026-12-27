import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { subjectFace } from '@robis/web/lib/notification-text.ts';

/**
 * Inbox rows that say each thing once (UI review, finding 10): the reason
 * as an icon named for it, not a label over a headline that says the same;
 * the unread dot at the row's left edge; and a room or a place set in the
 * body face, a room linked, with mono kept for issue keys.
 */
const read = (path: string) => readFileSync(join(import.meta.dir, '../frontend', path), 'utf8');
const entry = read('components/inbox-entry.tsx');
const reason = read('components/priority-reason.tsx');

const item = (payload: Record<string, unknown>, workspaceId: string | null = 'w1') => ({
  workspaceId,
  payload,
});

describe('how a subject is set', () => {
  test('an issue key as code', () => {
    expect(subjectFace(item({ issueKey: 'REL-3' }), 'REL-3')).toBe('issue');
  });

  test('a room in the body face, linked', () => {
    expect(subjectFace(item({ channelId: 'c1', title: '#general' }), '#general')).toBe('room');
  });

  test('a place on the feed or a document in plain words', () => {
    expect(
      subjectFace(item({ postId: 'p1', title: 'a comment on a post' }), 'a comment on a post'),
    ).toBe('words');
    expect(subjectFace(item({ documentId: 'd1' }), 'Launch plan')).toBe('words');
  });

  test('a room with no workspace to link into is plain words', () => {
    expect(subjectFace(item({ channelId: 'c1' }, null), '#general')).toBe('words');
    expect(subjectFace(item({}), '#general')).toBe('words');
  });
});

describe('an inbox row', () => {
  test('shows its reason as an icon whose name is the reason, not a line of words', () => {
    expect(entry).not.toContain('PriorityReasonLine');
    expect(entry).toContain('<PriorityReasonIcon why={why} id={reasonId} />');
    expect(reason).toContain('role="img"');
    expect(reason).toContain('aria-label={why.label}');
  });

  test('says when in its own headline, since no label above says it', () => {
    expect(entry).toContain('bodyFor(item, false, locale)');
    expect(entry).toContain('headlineParts(item, false, locale)');
  });

  test('has its unread dot at the left edge, level with the first line', () => {
    expect(entry).toMatch(/data-unread-dot\s+className="pointer-events-none absolute left-1\.5/);
  });

  test('links a room apart from the entry, never one link inside another', () => {
    expect(entry).toContain("after:absolute after:inset-0 after:content-['']");
    expect(entry).toContain('channelHref(item.workspaceId, headline.room.channelId)');
    expect(entry).not.toContain('namesIssue');
  });
});
