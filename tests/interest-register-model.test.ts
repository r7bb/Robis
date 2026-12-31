import { describe, expect, test } from 'bun:test';
import {
  changedSinceConfirmed,
  contracts,
  INTEREST_DESCRIPTION_MAX,
  INTEREST_KINDS,
} from '@robis/shared';
import {
  interestDay,
  kindWords,
  shortDescription,
  splitRegister,
} from '@robis/web/features/interests/interest-model.ts';
import { describeEvent } from '@robis/web/lib/audit-events.ts';
import { en } from '@robis/web/lib/i18n/messages/en.ts';
import { es } from '@robis/web/lib/i18n/messages/es.ts';
import { SEATS_TABS } from '@robis/web/lib/page-tabs.ts';

/**
 * The register of interests without a database: whether entries changed
 * after a confirmation, kinds and days in words, a description shortened
 * for a button's name, the reader's own line apart from everyone else's,
 * the trail's phrases, the checks the contract makes, and the copy in
 * both languages.
 */

describe('changed since confirmed', () => {
  const confirmed = '2026-12-30T10:00:00.000Z';

  test('is false when never confirmed, or when nothing changed after', () => {
    expect(changedSinceConfirmed([{ updatedAt: '2026-12-31T09:00:00.000Z' }], null)).toBe(false);
    expect(changedSinceConfirmed([], confirmed)).toBe(false);
    expect(changedSinceConfirmed([{ updatedAt: '2026-12-30T09:59:59.999Z' }], confirmed)).toBe(
      false,
    );
    expect(changedSinceConfirmed([{ updatedAt: confirmed }], confirmed)).toBe(false);
  });

  test('is true when any entry changed after', () => {
    expect(
      changedSinceConfirmed(
        [{ updatedAt: '2026-12-29T00:00:00.000Z' }, { updatedAt: '2026-12-30T10:00:00.001Z' }],
        confirmed,
      ),
    ).toBe(true);
  });
});

describe('words', () => {
  test('every kind has words in each language', () => {
    for (const kind of INTEREST_KINDS) {
      expect(kindWords(kind, 'en').length).toBeGreaterThan(0);
      expect(kindWords(kind, 'es').length).toBeGreaterThan(0);
    }
    expect(kindWords('gift')).toBe('Gift or hospitality');
    expect(kindWords('directorship', 'es')).toBe('Cargo de administración');
  });

  test('a day reads without its weekday, as written in each language', () => {
    expect(interestDay('2021-04-01')).toBe('1 Apr 2021');
    expect(interestDay('2021-04-01', 'es')).toContain('2021');
  });

  test('a long description is cut at a word for a button’s name', () => {
    expect(shortDescription('  Director,\n a housing  charity ')).toBe(
      'Director, a housing charity',
    );
    const long = 'Trustee of a small charity that runs a community garden and a weekly lunch club';
    const short = shortDescription(long);
    expect(short.endsWith('…')).toBe(true);
    expect(short.length).toBeLessThanOrEqual(61);
    expect(long.startsWith(short.slice(0, -1))).toBe(true);
  });

  test('the reader’s own line is apart, everyone else in the order given', () => {
    const people = [{ userId: 'a' }, { userId: 'b' }, { userId: 'c' }];
    expect(splitRegister(people, 'b')).toEqual({
      me: { userId: 'b' },
      others: [{ userId: 'a' }, { userId: 'c' }],
    });
    expect(splitRegister(people, 'z').me).toBeNull();
  });
});

describe('the trail', () => {
  test('names the kind and never more', () => {
    expect(describeEvent('interest.added', { kind: 'directorship' })).toBe(
      'added an entry to their register of interests · Directorship',
    );
    expect(describeEvent('interest.removed', {})).toBe(
      'removed an entry from their register of interests',
    );
    expect(describeEvent('interest.changed', { kind: 'gift' }, 'es')).toBe(
      'cambió una entrada de su registro de intereses · Regalo o invitación',
    );
    expect(describeEvent('interest.confirmed', { entries: 2 })).toBe(
      'confirmed their register of interests is up to date',
    );
  });
});

describe('the contract', () => {
  const body = contracts['interests.create'].body;

  test('takes a known kind, a description of 1 to 500 characters and a real day', () => {
    expect(body.safeParse({ kind: 'gift', description: ' Theatre tickets ' }).data).toEqual({
      kind: 'gift',
      description: 'Theatre tickets',
    });
    for (const bad of [
      { kind: 'hobby', description: 'Sailing' },
      { kind: 'gift', description: '' },
      { kind: 'gift', description: '\u200b' },
      { kind: 'gift', description: 'x'.repeat(INTEREST_DESCRIPTION_MAX + 1) },
      { kind: 'gift', description: 'Tickets', since: '1899-12-31' },
      { kind: 'gift', description: 'Tickets', since: '2021-02-29' },
    ]) {
      expect(body.safeParse(bad).success).toBe(false);
    }
    expect(body.safeParse({ kind: 'other', description: 'x', since: '1900-01-01' }).success).toBe(
      true,
    );
  });

  test('a change needs at least one field', () => {
    expect(contracts['interests.update'].body.safeParse({}).success).toBe(false);
    expect(contracts['interests.update'].body.safeParse({ since: null }).success).toBe(true);
  });
});

describe('the page', () => {
  test('Interests is a tab after Yearly dates', () => {
    const at = SEATS_TABS.findIndex((tab) => tab.path === 'seats/dates');
    expect(SEATS_TABS[at + 1]).toEqual({ path: 'seats/interests', label: 'nav.interests' });
  });

  test('every button’s name for a screen reader begins with the words on it, in each language', () => {
    for (const words of [en, es]) {
      for (const [named, visible] of [
        ['interests.editNamed', 'interests.edit'],
        ['interests.removeNamed', 'interests.remove'],
      ] as const) {
        expect(words[named].startsWith(words[visible])).toBe(true);
      }
    }
  });

  test('the copy uses no dashes and claims nothing it cannot', () => {
    const copy = [en, es].flatMap((words) =>
      Object.entries(words)
        .filter(([key]) => key.startsWith('interests.') || key.startsWith('audit.interest.'))
        .map(([, text]) => text),
    );
    expect(copy.length).toBeGreaterThan(80);
    for (const text of copy) {
      expect(text).not.toMatch(/[\u2013\u2014']/);
      expect(text).not.toMatch(/complian|statutory|legal|cumple/i);
    }
  });
});
