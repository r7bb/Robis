import { describe, expect, test } from 'bun:test';
import {
  COMMITTEE_MEMBERS_MAX,
  COMMITTEE_NAME_MAX,
  contracts,
  type ServerEvent,
  sameCommitteeName,
  sitsOn,
  termsReviewIsDue,
} from '@robis/shared';
import {
  bodyOf,
  changedOf,
  failedKey,
  mayBeSeated,
  missingKey,
  startingValues,
  yourCommittees,
} from '@robis/web/features/committees/committee-model.ts';
import { describeEvent } from '@robis/web/lib/audit-events.ts';
import { en } from '@robis/web/lib/i18n/messages/en.ts';
import { es } from '@robis/web/lib/i18n/messages/es.ts';
import { SEATS_TABS } from '@robis/web/lib/page-tabs.ts';
import { staleKeys } from '@robis/web/lib/realtime-events.ts';

/**
 * The register of board committees without a database: names that are
 * one, who sits on a committee, when its terms are due a review, the
 * checks the contract makes, what the form sends, and how the trail and
 * the page read.
 */

const ID = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

describe('a committee', () => {
  test('has one name whatever its case and spacing', () => {
    expect(sameCommitteeName('Audit', ' audit ')).toBe(true);
    expect(sameCommitteeName('Audit  and risk', 'AUDIT AND RISK')).toBe(true);
    expect(sameCommitteeName('Audit', 'Audit and risk')).toBe(false);
  });

  test('is sat on by its chair and its members, and nobody else', () => {
    const committee = { chair: { userId: 'c' }, members: [{ userId: 'a' }, { userId: 'b' }] };
    expect(sitsOn(committee, 'c')).toBe(true);
    expect(sitsOn(committee, 'b')).toBe(true);
    expect(sitsOn(committee, 'z')).toBe(false);
    expect(sitsOn({ chair: null, members: [] }, 'c')).toBe(false);
  });

  test('has its terms due a review once a set day has come', () => {
    expect(termsReviewIsDue('2027-03-10', '2027-03-10')).toBe(true);
    expect(termsReviewIsDue('2027-03-09', '2027-03-10')).toBe(true);
    expect(termsReviewIsDue('2027-03-11', '2027-03-10')).toBe(false);
    expect(termsReviewIsDue(null, '2027-03-10')).toBe(false);
  });
});

describe('the contract', () => {
  const create = contracts['committees.create'].body;
  const update = contracts['committees.update'].body;

  test('tidies the words, keeps each member once and wants at most 30', () => {
    expect(
      create.parse({ name: ' Audit\u200b  and risk ', purpose: '   ', memberIds: [ID(1), ID(1)] }),
    ).toMatchObject({ name: 'Audit and risk', purpose: null, memberIds: [ID(1)] });
    const many = Array.from({ length: COMMITTEE_MEMBERS_MAX + 1 }, (_, i) => ID(i));
    for (const wrong of [
      { name: '' },
      { name: 'x'.repeat(COMMITTEE_NAME_MAX + 1) },
      { name: 'Audit', memberIds: many },
      { name: 'Audit', chairId: 'someone' },
      { name: 'Audit', termsReviewOn: '31/12/2027' },
    ]) {
      expect(create.safeParse(wrong).success).toBe(false);
    }
    expect(create.safeParse({ name: 'Audit', memberIds: many.slice(1) }).success).toBe(true);
    expect(update.safeParse({}).success).toBe(false);
    expect(update.safeParse({ chairId: null, termsDocumentId: null }).success).toBe(true);
  });
});

describe('the form', () => {
  const committee = {
    name: 'Audit',
    purpose: null,
    chair: { userId: 'c' },
    members: [{ userId: 'a' }, { userId: 'b' }],
    termsDocument: { id: 'd' },
    termsReviewOn: '2027-06-30',
  };

  test('starts from the committee, or blank for a new one', () => {
    expect(startingValues(committee)).toEqual({
      name: 'Audit',
      purpose: '',
      chairId: 'c',
      memberIds: ['a', 'b'],
      termsDocumentId: 'd',
      termsReviewOn: '2027-06-30',
    });
    expect(startingValues(undefined)).toEqual({
      name: '',
      purpose: '',
      chairId: '',
      memberIds: [],
      termsDocumentId: '',
      termsReviewOn: '',
    });
  });

  test('sends blanks as none and never lists the chair as a member too', () => {
    expect(
      bodyOf({ ...startingValues(undefined), name: 'Pay', chairId: 'a', memberIds: ['a', 'b'] }),
    ).toEqual({
      name: 'Pay',
      purpose: null,
      chairId: 'a',
      memberIds: ['b'],
      termsDocumentId: null,
      termsReviewOn: null,
    });
  });

  test('sends only what changed, whatever order the members were chosen in', () => {
    const before = bodyOf(startingValues(committee));
    expect(changedOf(before, { ...before, memberIds: ['b', 'a'] })).toEqual({});
    expect(changedOf(before, { ...before, memberIds: ['a'], termsReviewOn: null })).toEqual({
      memberIds: ['a'],
      termsReviewOn: null,
    });
  });

  test('says what is missing, and what went wrong', () => {
    const values = { ...startingValues(undefined), name: 'Audit' };
    expect(missingKey(values, 2)).toBeNull();
    expect(missingKey({ ...values, name: '  ' }, 2)).toBe('committees.form.nameNeeded');
    expect(missingKey({ ...values, memberIds: ['a', 'b', 'c'] }, 2)).toBe(
      'committees.form.tooMany',
    );
    expect(missingKey({ ...values, chairId: 'a', memberIds: ['a', 'b'] }, 1)).toBeNull();
    expect(failedKey('committees_full')).toBe('committees.form.full');
    expect(failedKey('committee_exists')).toBe('committees.form.exists');
    expect(failedKey('bad_person')).toBe('committees.form.badPerson');
    expect(failedKey('bad_document')).toBe('committees.form.badDocument');
    expect(failedKey(null)).toBe('committees.form.failed');
  });

  test('offers only people on the roster: members and up, never a guest or an agent', () => {
    expect(mayBeSeated({ kind: 'human', role: 'MEMBER' })).toBe(true);
    expect(mayBeSeated({ kind: 'human', role: 'OWNER' })).toBe(true);
    expect(mayBeSeated({ kind: 'human', role: 'GUEST' })).toBe(false);
    expect(mayBeSeated({ kind: 'agent', role: 'MEMBER' })).toBe(false);
  });
});

describe('around the page', () => {
  test('names the committees you sit on, in the register’s order', () => {
    expect(
      yourCommittees([
        { name: 'Audit', mine: true },
        { name: 'Remuneration', mine: false },
        { name: 'Nominations', mine: true },
      ]),
    ).toEqual(['Audit', 'Nominations']);
  });

  test('the trail names the committee, and open pages read the register and the meetings again', () => {
    expect(describeEvent('committee.added', { name: 'Audit' })).toBe('added the committee Audit');
    expect(describeEvent('committee.removed', { name: 'Audit' }, 'es')).toBe(
      'quitó la comisión Audit',
    );
    const changed: ServerEvent = { type: 'committees.changed', workspaceId: 'w1', actorId: null };
    expect(staleKeys(changed)).toEqual([
      ['committees', 'w1'],
      ['meetings', 'w1'],
    ]);
  });

  test('Committees is a tab after Skills', () => {
    const at = SEATS_TABS.findIndex((tab) => tab.path === 'seats/skills');
    expect(SEATS_TABS[at + 1]).toEqual({ path: 'seats/committees', label: 'nav.committees' });
  });

  test('every button’s name for a screen reader begins with the words on it, in each language', () => {
    for (const words of [en, es]) {
      for (const [named, visible] of [
        ['committees.editNamed', 'committees.edit'],
        ['committees.removeNamed', 'committees.remove'],
        ['committees.removeYesNamed', 'committees.removeYes'],
      ] as const) {
        expect(words[named].startsWith(words[visible])).toBe(true);
      }
    }
  });

  test('the copy uses no dashes or straight apostrophes and claims nothing it cannot', () => {
    const copy = [en, es].flatMap((words) =>
      Object.entries(words)
        .filter(
          ([key]) =>
            key.startsWith('committees.') ||
            key.startsWith('audit.committee.') ||
            key === 'nav.committees',
        )
        .map(([, text]) => text),
    );
    expect(copy.length).toBeGreaterThan(110);
    for (const text of copy) {
      expect(text).not.toMatch(/[\u2013\u2014']/);
      expect(text).not.toMatch(/complian|guarantee|secure|anonym|legal|cumple|garantiz|anónim/i);
    }
  });
});
