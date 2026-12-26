import { describe, expect, test } from 'bun:test';
import {
  type CatchUp,
  type CatchUpMention,
  catchUpGroups,
  catchUpSince,
  sinceSaying,
} from '@robis/web/features/home/catch-up.ts';

const NOW = new Date('2026-12-14T09:00:00.000Z');
const HOUR_MS = 60 * 60 * 1000;
const ago = (hours: number) => new Date(NOW.getTime() - hours * HOUR_MS).toISOString();
const ws = { workspaceId: 'w1', workspaceName: 'Engineering' };

const nothing: CatchUp = { since: ago(24), issues: [], comments: [], rooms: [] };

describe('the moment a catch-up reads from', () => {
  test('the first visit reaches back a day, and this visit is kept for the next', () => {
    expect(catchUpSince({ kept: null, held: null, now: NOW })).toEqual({
      since: ago(24),
      keep: NOW.toISOString(),
    });
  });

  test('a later visit reads from the last one', () => {
    expect(catchUpSince({ kept: ago(30), held: null, now: NOW }).since).toBe(ago(30));
  });

  test('a reload in the same tab keeps the same window', () => {
    expect(catchUpSince({ kept: ago(0), held: ago(30), now: NOW }).since).toBe(ago(30));
  });

  test('a value that is not a moment, or one still to come, is passed over', () => {
    expect(catchUpSince({ kept: 'soon', held: 'garbage', now: NOW }).since).toBe(ago(24));
    const ahead = new Date(NOW.getTime() + HOUR_MS).toISOString();
    expect(catchUpSince({ kept: ahead, held: null, now: NOW }).since).toBe(ago(24));
  });
});

describe('what the card says', () => {
  test('nothing new: no groups, so the card can say you are up to date', () => {
    expect(catchUpGroups(nothing, [], new Map())).toEqual([]);
  });

  test('issues say who did what, each a link to the issue', () => {
    const data: CatchUp = {
      ...nothing,
      issues: [
        {
          ...ws,
          id: 'i1',
          key: 'ENG-1',
          title: 'Fix login',
          change: 'moved',
          status: 'IN_REVIEW',
          actorName: 'Mia',
          at: ago(1),
        },
        {
          ...ws,
          id: 'i2',
          key: 'ENG-2',
          title: 'Ship it',
          change: 'closed',
          status: 'DONE',
          actorName: 'Leo',
          at: ago(2),
        },
        {
          ...ws,
          id: 'i3',
          key: 'ENG-3',
          title: 'New idea',
          change: 'created',
          status: 'TODO',
          actorName: null,
          at: ago(3),
        },
        {
          ...ws,
          id: 'i4',
          key: 'ENG-4',
          title: 'Dropped',
          change: 'closed',
          status: 'CANCELED',
          actorName: 'Mia',
          at: ago(4),
        },
      ],
    };
    const [issues] = catchUpGroups(data, [], new Map());
    expect(issues?.title).toBe('Issues');
    expect(issues?.lines.map((line) => [line.subject, line.label, line.detail, line.href])).toEqual(
      [
        ['ENG-1', 'Fix login', 'Mia moved it to In review', '/workspaces/w1/issues/i1'],
        ['ENG-2', 'Ship it', 'Leo finished it', '/workspaces/w1/issues/i2'],
        ['ENG-3', 'New idea', 'Someone filed it', '/workspaces/w1/issues/i3'],
        ['ENG-4', 'Dropped', 'Mia canceled it', '/workspaces/w1/issues/i4'],
      ],
    );
    expect(issues?.lines[0]?.place).toBe('Engineering');
  });

  test('comments count per issue and open at the newest', () => {
    const data: CatchUp = {
      ...nothing,
      comments: [
        {
          ...ws,
          issueId: 'i1',
          key: 'ENG-1',
          title: 'Fix login',
          count: 3,
          commentId: 'c9',
          actorName: 'Mia',
          at: ago(1),
        },
        {
          ...ws,
          issueId: 'i2',
          key: 'ENG-2',
          title: 'Ship it',
          count: 1,
          commentId: 'c3',
          actorName: 'Leo',
          at: ago(2),
        },
      ],
    };
    const [comments] = catchUpGroups(data, [], new Map());
    expect(comments?.title).toBe('Comments');
    expect(comments?.lines.map((line) => [line.detail, line.href])).toEqual([
      ['3 new, the latest from Mia', '/workspaces/w1/issues/i1#comment-c9'],
      ['1 new, from Leo', '/workspaces/w1/issues/i2#comment-c3'],
    ]);
  });

  test('mentions since the moment, newest first; older ones and other kinds left out', () => {
    const mention = (id: string, hours: number, kind = 'mention'): CatchUpMention => ({
      id,
      kind,
      workspaceId: 'w1',
      actorName: 'Mia',
      createdAt: ago(hours),
      payload: { issueId: 'i1', issueKey: 'ENG-1', excerpt: 'Can you look?', commentId: 'c1' },
    });
    const groups = catchUpGroups(
      { ...nothing, since: ago(5) },
      [mention('m1', 1), mention('m2', 2, 'assignment'), mention('m3', 9)],
      new Map([['w1', 'Engineering']]),
    );
    expect(groups.map((group) => group.title)).toEqual(['Mentions']);
    expect(groups[0]?.lines).toEqual([
      {
        id: 'mention-m1',
        subject: 'ENG-1',
        label: 'Can you look?',
        detail: 'Mia mentioned you',
        place: 'Engineering',
        href: '/workspaces/w1/issues/i1#comment-c1',
      },
    ]);
  });

  test('rooms say how many wait, the most a room counts said as more', () => {
    const data: CatchUp = {
      ...nothing,
      rooms: [
        { ...ws, channelId: 'r1', name: 'general', unread: 4 },
        { ...ws, channelId: 'r2', name: 'ops', unread: 99 },
        { ...ws, channelId: 'r3', name: 'one', unread: 1 },
      ],
    };
    const [chat] = catchUpGroups(data, [], new Map());
    expect(chat?.title).toBe('Chat');
    expect(chat?.lines.map((line) => [line.label, line.detail, line.href])).toEqual([
      ['#general', '4 messages waiting', '/workspaces/w1?channel=r1'],
      ['#ops', '99+ messages waiting', '/workspaces/w1?channel=r2'],
      ['#one', '1 message waiting', '/workspaces/w1?channel=r3'],
    ]);
  });

  test('groups come in a fixed order: issues, comments, mentions, chat', () => {
    const data: CatchUp = {
      ...nothing,
      issues: [
        {
          ...ws,
          id: 'i1',
          key: 'ENG-1',
          title: 'A',
          change: 'created',
          status: 'TODO',
          actorName: 'Mia',
          at: ago(1),
        },
      ],
      rooms: [{ ...ws, channelId: 'r1', name: 'general', unread: 2 }],
    };
    const mention: CatchUpMention = {
      id: 'm1',
      kind: 'mention',
      workspaceId: 'w1',
      actorName: 'Mia',
      createdAt: ago(1),
      payload: { issueId: 'i1', issueKey: 'ENG-1' },
    };
    expect(catchUpGroups(data, [mention], new Map()).map((group) => group.title)).toEqual([
      'Issues',
      'Mentions',
      'Chat',
    ]);
  });
});

describe('how long ago the window opens', () => {
  test('in whole minutes, hours or days, one said as one', () => {
    expect(sinceSaying(NOW.toISOString(), NOW)).toBe('Since a moment ago');
    expect(sinceSaying(new Date(NOW.getTime() - 60_000).toISOString(), NOW)).toBe(
      'Since 1 minute ago',
    );
    expect(sinceSaying(ago(0.5), NOW)).toBe('Since 30 minutes ago');
    expect(sinceSaying(ago(3), NOW)).toBe('Since 3 hours ago');
    expect(sinceSaying(ago(24), NOW)).toBe('Since 1 day ago');
    expect(sinceSaying(ago(24 * 7), NOW)).toBe('Since 7 days ago');
  });

  test('in Spanish too, with the language’s own plurals', () => {
    expect(sinceSaying(NOW.toISOString(), NOW, 'es')).toBe('Desde hace un momento');
    expect(sinceSaying(ago(1), NOW, 'es')).toBe('Desde hace 1 hora');
    expect(sinceSaying(ago(24 * 7), NOW, 'es')).toBe('Desde hace 7 días');
  });
});

describe('the card in Spanish', () => {
  test('names the groups, the change, the status and the rooms in Spanish', () => {
    const data: CatchUp = {
      ...nothing,
      issues: [
        {
          ...ws,
          id: 'i1',
          key: 'ENG-1',
          title: 'A',
          change: 'moved',
          status: 'IN_REVIEW',
          actorName: null,
          at: ago(1),
        },
      ],
      rooms: [{ ...ws, channelId: 'r2', name: 'ops', unread: 99 }],
    };
    const groups = catchUpGroups(data, [], new Map(), 'es');
    expect(groups.map((group) => group.title)).toEqual(['Tareas', 'Chat']);
    expect(groups[0]?.lines[0]?.detail).toBe('Alguien la movió a En revisión');
    expect(groups[1]?.lines[0]?.detail).toBe('99+ mensajes esperando');
  });
});
