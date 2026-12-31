import { describe, expect, test } from 'bun:test';
import { textHash } from '@robis/api/document-confirm-version';
import { notificationLine } from '@robis/mailer';
import {
  confirmationsCsv,
  confirmProgress,
  DOCUMENT_CONFIRM_REMIND_GAP_MS,
  mayRemind,
  toConfirmOrder,
  versionLabel,
} from '@robis/shared';
import {
  dayStanding,
  sectionParts,
  splitPeople,
} from '@robis/web/features/documents/confirm/confirm-model.ts';
import { describeNotification, notificationHref } from '@robis/web/lib/notification-text.ts';
import { staleKeys } from '@robis/web/lib/realtime-events.ts';

/**
 * Read and confirm's pure parts: the version a confirmation names, a
 * round's count, when a reminder may go, Your day's order, the CSV, and
 * what the document page shows whom.
 */

describe('the version of a text', () => {
  test('is the sha256 of its words, the same words the same hash', () => {
    expect(textHash('')).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
    expect(textHash('Be kind.')).toBe(textHash('Be kind.'));
    expect(textHash('Be kind.')).not.toBe(textHash('Be kind. '));
    expect(textHash('Café')).toMatch(/^[0-9a-f]{64}$/);
  });

  test('is shown by its first twelve characters', () => {
    const hash = textHash('Be kind.');
    expect(versionLabel(hash)).toBe(hash.slice(0, 12));
    expect(versionLabel(hash)).toHaveLength(12);
  });
});

describe('a round’s count', () => {
  test.each([
    [[], { confirmed: 0, total: 0, waiting: 0 }],
    [[{ confirmedAt: null }], { confirmed: 0, total: 1, waiting: 1 }],
    [
      [{ confirmedAt: '2026-12-01T10:00:00Z' }, { confirmedAt: null }, { confirmedAt: new Date() }],
      { confirmed: 2, total: 3, waiting: 1 },
    ],
  ])('of %p is %p', (people, counted) => {
    expect(confirmProgress(people)).toEqual(counted);
  });
});

describe('a reminder', () => {
  const now = new Date('2026-12-31T12:00:00Z');
  test.each([
    ['never sent', null, true],
    ['sent a minute ago', new Date(now.getTime() - 60_000), false],
    [
      'sent a day less a second ago',
      new Date(now.getTime() - DOCUMENT_CONFIRM_REMIND_GAP_MS + 1000),
      false,
    ],
    ['sent a day ago', new Date(now.getTime() - DOCUMENT_CONFIRM_REMIND_GAP_MS), true],
    [
      'sent a day ago, as a string',
      new Date(now.getTime() - DOCUMENT_CONFIRM_REMIND_GAP_MS).toISOString(),
      true,
    ],
  ])('may go when %s: %p', (_when, last, may) => {
    expect(mayRemind(last, now)).toBe(may);
  });
});

describe('Your day’s order', () => {
  test('soonest due first, no day last, then the longest asked', () => {
    const list = [
      { title: 'No day, later', dueOn: null, askedAt: '2026-12-20T00:00:00Z' },
      { title: 'March', dueOn: '2027-03-01', askedAt: '2026-12-01T00:00:00Z' },
      { title: 'No day, earlier', dueOn: null, askedAt: '2026-12-10T00:00:00Z' },
      { title: 'January, later', dueOn: '2027-01-15', askedAt: '2026-12-20T00:00:00Z' },
      { title: 'January, earlier', dueOn: '2027-01-15', askedAt: '2026-12-02T00:00:00Z' },
    ];
    expect(toConfirmOrder(list).map((item) => item.title)).toEqual([
      'January, earlier',
      'January, later',
      'March',
      'No day, earlier',
      'No day, later',
    ]);
    // A copy: the list given is left as it was.
    expect(list[0]?.title).toBe('No day, later');
  });

  test.each([
    [null, 'open'],
    ['2026-12-30', 'overdue'],
    ['2026-12-31', 'due'],
    ['2027-01-04', 'due'],
  ] as const)('a document due %p stands %p on 31 December', (dueOn, standing) => {
    expect(dayStanding(dueOn, '2026-12-31')).toBe(standing);
  });
});

describe('the CSV', () => {
  const hash = textHash('Be kind.');

  test('a header, then each person: when they confirmed and the version', () => {
    const csv = confirmationsCsv([
      {
        name: 'Ana',
        username: 'ana',
        confirmedAt: new Date('2026-12-30T09:00:00Z'),
        confirmedHash: hash,
      },
      { name: 'Ben', username: 'ben', confirmedAt: null, confirmedHash: null },
    ]);
    expect(csv.split('\r\n')).toEqual([
      'Name,Username,Confirmed at,Version',
      `Ana,ana,2026-12-30T09:00:00.000Z,${hash.slice(0, 12)}`,
      'Ben,ben,,',
      '',
    ]);
  });

  test.each(['=1+1', '+SUM(A1)', '-2', '@cmd', ' =trim', '\tTab'])(
    'keeps a name that is a formula (%p) as text',
    (name) => {
      const [, row] = confirmationsCsv([
        { name, username: 'x', confirmedAt: null, confirmedHash: null },
      ]).split('\r\n');
      expect(row?.startsWith(`'${name}`) || row?.startsWith(`"'${name}`)).toBe(true);
    },
  );

  test('quotes a name with a comma or a quote', () => {
    const [, row] = confirmationsCsv([
      { name: 'Ward, "Al"', username: 'al', confirmedAt: null, confirmedHash: null },
    ]).split('\r\n');
    expect(row).toBe('"Ward, ""Al""",al,,');
  });
});

describe('what the document page shows', () => {
  const me = (asked: boolean, confirmedAt: string | null = null) => ({ asked, confirmedAt });
  const open = (asked: boolean, confirmedAt: string | null = null) => ({
    closedAt: null,
    me: me(asked, confirmedAt),
  });

  test.each([
    ['nothing while loading', undefined, false, { viewer: 'none', manager: 'none' }],
    [
      'nothing on a draft',
      { round: open(true), canManage: true },
      true,
      { viewer: 'none', manager: 'none' },
    ],
    [
      'the way to ask, to a manager with no round',
      { round: null, canManage: true },
      false,
      { viewer: 'none', manager: 'ask' },
    ],
    [
      'nothing, to a reader with no round',
      { round: null, canManage: false },
      false,
      { viewer: 'none', manager: 'none' },
    ],
    [
      'the ask, to someone asked',
      { round: open(true), canManage: false },
      false,
      { viewer: 'asked', manager: 'none' },
    ],
    [
      'that they confirmed',
      { round: open(true, '2026-12-30T00:00:00Z'), canManage: false },
      false,
      { viewer: 'confirmed', manager: 'none' },
    ],
    [
      'nothing, to someone not asked',
      { round: open(false), canManage: false },
      false,
      { viewer: 'none', manager: 'none' },
    ],
    [
      'the round and the ask, to a manager asked',
      { round: open(true), canManage: true },
      false,
      { viewer: 'asked', manager: 'open' },
    ],
    [
      'a closed round to a manager, and no ask to anyone',
      { round: { closedAt: '2026-12-30T00:00:00Z', me: me(true) }, canManage: true },
      false,
      { viewer: 'none', manager: 'closed' },
    ],
  ] as const)('%s', (_name, answer, draft, parts) => {
    expect(sectionParts(answer, draft)).toEqual(parts);
  });

  test('splits people into those who confirmed and those who have not, in order', () => {
    const people = [
      { name: 'Ana', confirmedAt: '2026-12-30T00:00:00Z' },
      { name: 'Ben', confirmedAt: null },
      { name: 'Cleo', confirmedAt: '2026-12-29T00:00:00Z' },
    ];
    const { confirmed, waiting } = splitPeople(people);
    expect(confirmed.map((p) => p.name)).toEqual(['Ana', 'Cleo']);
    expect(waiting.map((p) => p.name)).toEqual(['Ben']);
  });
});

describe('telling people', () => {
  const item = (change: string) => ({
    kind: 'document_confirm',
    workspaceId: 'w1',
    actorName: 'Ana',
    payload: { documentId: 'd1', title: 'Staff handbook', change },
  });

  test.each([
    [
      'confirm_asked',
      'asked you to confirm you have read',
      'Ana asked you to confirm you have read Staff handbook',
    ],
    [
      'confirm_reminder',
      'reminded you to confirm you have read',
      'Ana reminded you to confirm you have read Staff handbook',
    ],
  ])('%s: the inbox and the email say so, and lead to the document', (change, did, line) => {
    expect(describeNotification(item(change))).toMatchObject({
      actor: 'Ana',
      did,
      subject: 'Staff handbook',
    });
    expect(notificationHref(item(change))).toBe('/workspaces/w1/documents/d1');
    expect(
      notificationLine({
        kind: 'document_confirm',
        actor: 'Ana',
        title: 'Staff handbook',
        change,
        link: 'x',
      }),
    ).toBe(line);
  });

  test('open pages read the round and Your day again', () => {
    expect(
      staleKeys({ type: 'document_confirmations.changed', workspaceId: 'w1', actorId: null }),
    ).toEqual([['document-confirmations', 'w1'], ['my-document-confirmations']]);
  });
});
