import { describe, expect, test } from 'bun:test';
import { notificationLine } from '@robis/mailer';
import { hears, NOTIFICATION_KINDS, type ServerEvent } from '@robis/shared';
import { describeEvent } from '@robis/web/lib/audit-events.ts';
import { NOTIFICATION_KIND_NAMES } from '@robis/web/lib/notification-kinds.ts';
import { describeNotification, notificationHref } from '@robis/web/lib/notification-text.ts';
import { staleKeys } from '@robis/web/lib/realtime-events.ts';
import { linkOf } from '@robis/worker/notification-mail';

/**
 * Comments on documents, the parts with no database: what a live change
 * makes stale, how the inbox and an email say a comment and where they
 * lead, and how the trail reads.
 */

const commented: ServerEvent = {
  type: 'document.commented',
  workspaceId: 'w1',
  documentId: 'd1',
  actorId: 'a1',
};

const entry = (kind: string, payload: Record<string, string>) => ({
  kind,
  workspaceId: 'w1',
  actorName: 'Ada',
  payload,
});

describe('a comment on a document, live', () => {
  test('makes the open document’s thread stale, and only that', () => {
    expect(staleKeys(commented)).toEqual([['document-comments', 'w1', 'd1']]);
  });

  test('reaches whoever shows the workspace', () => {
    expect(hears(new Set(['workspace']), commented)).toBe(true);
    expect(hears(new Set(['issue:i1']), commented)).toBe(false);
  });
});

describe('a comment on a document, in the inbox', () => {
  const payload = {
    documentId: 'd1',
    commentId: 'c1',
    title: 'Launch plan',
    excerpt: 'Looks good',
  };

  test('is a kind people can turn off, named in words', () => {
    expect(NOTIFICATION_KINDS).toContain('document_comment');
    expect(NOTIFICATION_KIND_NAMES.document_comment.name).toBe('Comments on documents you follow');
  });

  test('says who commented on which document, and what they said', () => {
    expect(describeNotification(entry('document_comment', payload))).toEqual({
      actor: 'Ada',
      did: 'commented on',
      subject: 'Launch plan',
      body: 'Looks good',
    });
    expect(
      describeNotification(entry('document_comment', payload), undefined, undefined, 'es'),
    ).toMatchObject({ did: 'comentó en', subject: 'Launch plan' });
  });

  test('a document with no title on the entry is still named', () => {
    const { title: _title, ...untitled } = payload;
    expect(describeNotification(entry('document_comment', untitled)).subject).toBe('a document');
  });

  test('a mention in one names the document', () => {
    expect(describeNotification(entry('mention', payload))).toMatchObject({
      did: 'mentioned you',
      subject: 'Launch plan',
    });
  });

  test('opens the document at the comment, and at its top without one', () => {
    expect(notificationHref(entry('document_comment', payload))).toBe(
      '/workspaces/w1/documents/d1#doc-comment-c1',
    );
    expect(notificationHref(entry('mention', { documentId: 'd1' }))).toBe(
      '/workspaces/w1/documents/d1',
    );
  });
});

describe('a comment on a document, by email', () => {
  test('leads to the document at the comment', () => {
    const row = { workspaceId: 'w1', kind: 'document_comment' };
    expect(linkOf('https://robis.example', row, { documentId: 'd1', commentId: 'c1' })).toBe(
      'https://robis.example/workspaces/w1/documents/d1#doc-comment-c1',
    );
  });

  test('its digest line names the document and the words, in each language', () => {
    const line = {
      kind: 'document_comment',
      actor: 'Ada',
      issueKey: null,
      issueTitle: null,
      excerpt: 'Looks good',
      title: 'Launch plan',
      link: 'https://robis.example/workspaces/w1/documents/d1',
    };
    expect(notificationLine(line)).toBe('Ada commented on Launch plan: Looks good');
    expect(notificationLine(line, 'es')).toBe('Ada comentó en Launch plan: Looks good');
    expect(notificationLine({ ...line, title: undefined })).toBe(
      'Ada commented on a document you follow: Looks good',
    );
  });
});

describe('a comment on a document, in the trail', () => {
  test('reads as a sentence, and moderation reads differently from retracting', () => {
    expect(describeEvent('document.commented', { documentId: 'd1' })).toBe(
      'commented on a document',
    );
    expect(describeEvent('document.comment_edited', {})).toBe('edited a comment');
    expect(describeEvent('document.comment_deleted', { moderated: true })).toBe(
      'removed someone’s comment',
    );
    expect(describeEvent('document.comment_deleted', { moderated: false })).toBe(
      'deleted a comment',
    );
  });
});
