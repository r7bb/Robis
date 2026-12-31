import { describe, expect, test } from 'bun:test';
import { notificationLine } from '@robis/mailer';
import {
  contracts,
  DELEGATION_WHAT_MAX,
  delegationReviewIsDue,
  delegationStanding,
  NOTIFICATION_CHANGES,
  NOTIFICATION_KINDS,
  type ServerEvent,
  sortDelegations,
} from '@robis/shared';
import {
  aYearOn,
  delegationGroups,
  delegationHref,
  holderWords,
} from '@robis/web/features/delegations/delegation-model.ts';
import { describeEvent } from '@robis/web/lib/audit-events.ts';
import { en } from '@robis/web/lib/i18n/messages/en.ts';
import { es } from '@robis/web/lib/i18n/messages/es.ts';
import { describeNotification, notificationHref } from '@robis/web/lib/notification-text.ts';
import { SEATS_TABS } from '@robis/web/lib/page-tabs.ts';
import { staleKeys } from '@robis/web/lib/realtime-events.ts';

/**
 * The register of delegated authority without a database: where a
 * delegation stands on a day, when its review is due, the register's
 * order and groups, who holds one in words, the first review day, the
 * checks the contract makes, and how the notice, the trail and the page
 * read.
 */

const TODAY = '2027-03-10';

const dated = (startsOn: string, endsOn: string | null = null, endedOn: string | null = null) => ({
  startsOn,
  endsOn,
  endedOn,
});

describe('where a delegation stands', () => {
  test.each([
    ['in force from today', dated(TODAY), 'in_force'],
    ['in force on its last day', dated('2027-01-01', TODAY), 'in_force'],
    ['ended the day after its last day', dated('2027-01-01', '2027-03-09'), 'ended'],
    ['ended from the day someone ended it', dated('2027-01-01', null, TODAY), 'ended'],
    ['not yet started before its first day', dated('2027-03-11'), 'not_started'],
    ['ended, if ended before it started', dated('2027-04-01', null, TODAY), 'ended'],
  ] as const)('%s', (_name, delegation, standing) => {
    expect(delegationStanding(delegation, TODAY)).toBe(standing);
  });

  test('its review is due once its day has come, unless it has ended', () => {
    expect(delegationReviewIsDue({ ...dated('2027-01-01'), reviewOn: TODAY }, TODAY)).toBe(true);
    expect(delegationReviewIsDue({ ...dated('2027-01-01'), reviewOn: '2027-03-11' }, TODAY)).toBe(
      false,
    );
    expect(
      delegationReviewIsDue({ ...dated('2027-01-01', null, TODAY), reviewOn: '2027-02-01' }, TODAY),
    ).toBe(false);
    // Not yet started still comes up for review: the record wants looking at.
    expect(delegationReviewIsDue({ ...dated('2027-04-01'), reviewOn: TODAY }, TODAY)).toBe(true);
  });
});

describe('the register', () => {
  const row = (id: string, what: string, reviewOn: string, days: ReturnType<typeof dated>) => ({
    id,
    what,
    reviewOn,
    ...days,
  });

  test('lists in force first, then not yet started, then ended, the soonest review first', () => {
    const list = [
      row('e', 'Ended', '2027-01-01', dated('2026-01-01', '2026-12-31')),
      row('n', 'Later', '2027-01-01', dated('2027-06-01')),
      row('b', 'Banking', '2027-09-01', dated('2027-01-01')),
      row('a', 'Approve', '2027-09-01', dated('2027-01-01')),
      row('s', 'Soon', '2027-04-01', dated('2027-01-01')),
    ];
    expect(sortDelegations(list, TODAY).map((d) => d.id)).toEqual(['s', 'a', 'b', 'n', 'e']);
    expect(list.map((d) => d.id)).toEqual(['e', 'n', 'b', 'a', 's']);
  });

  test('groups by where each stands, in force first, leaving out a group with none', () => {
    const groups = delegationGroups([
      { id: '1', standing: 'ended' as const },
      { id: '2', standing: 'in_force' as const },
      { id: '3', standing: 'in_force' as const },
    ]);
    expect(groups.map((g) => [g.standing, g.items.map((d) => d.id)])).toEqual([
      ['in_force', ['2', '3']],
      ['ended', ['1']],
    ]);
  });

  test('says who holds one today, in each language', () => {
    const seat = {
      kind: 'seat' as const,
      seatName: 'Treasurer',
      name: 'Dana',
      state: 'held' as const,
    };
    expect(holderWords(seat)).toBe('Treasurer, held today by Dana');
    expect(holderWords({ ...seat, name: null, state: 'vacant' })).toBe('Treasurer, vacant today');
    expect(holderWords(seat, 'en', true)).toBe('Treasurer');
    expect(holderWords({ ...seat, name: null, state: 'vacant' }, 'es')).toBe(
      'Treasurer, vacante hoy',
    );
    const person = { kind: 'person' as const, seatName: null, name: 'Ana', state: 'held' as const };
    expect(holderWords(person)).toBe('Ana');
    expect(holderWords({ ...person, name: null, state: 'left' })).toBe('Someone who has left');
    expect(holderWords({ ...person, name: null, state: 'left' }, 'es')).toBe(
      'Alguien que se ha ido',
    );
  });

  test.each([
    ['2027-03-10', '2028-03-10'],
    ['2028-02-29', '2029-02-28'],
    ['2027-12-31', '2028-12-31'],
  ])('a first review a year on from %s falls on %s', (day, next) => {
    expect(aYearOn(day)).toBe(next);
  });
});

describe('the contract', () => {
  const create = contracts['delegations.create'].body;
  const update = contracts['delegations.update'].body;
  const base = {
    what: 'Approve spending',
    to: { kind: 'seat', seatId: '00000000-0000-4000-8000-000000000001' },
    startsOn: '2027-01-01',
    reviewOn: '2027-12-01',
  };

  test('takes a seat or a person, tidies the words, and wants days in order', () => {
    expect(create.parse({ ...base, what: ' Approve\u200b  spending ', limit: '  ' })).toMatchObject(
      { what: 'Approve spending', limit: null },
    );
    expect(
      create.safeParse({ ...base, to: { kind: 'person', userId: base.to.seatId } }).success,
    ).toBe(true);
    for (const wrong of [
      { ...base, what: 'x'.repeat(DELEGATION_WHAT_MAX + 1) },
      { ...base, to: { kind: 'person', seatId: base.to.seatId } },
      { ...base, endsOn: '2026-12-31' },
      { ...base, reviewOn: undefined },
    ]) {
      expect(create.safeParse(wrong).success).toBe(false);
    }
    expect(update.safeParse({}).success).toBe(false);
    expect(update.safeParse({ endsOn: null }).success).toBe(true);
  });
});

describe('around the page', () => {
  test('the notice tells the person in the inbox and by email, and leads to the delegation', () => {
    expect(NOTIFICATION_KINDS).toContain('delegation');
    expect(NOTIFICATION_CHANGES).toContain('delegation_to_you');
    const notice = {
      kind: 'delegation',
      workspaceId: 'w1',
      actorName: 'Olive',
      payload: { delegationId: 'd1', title: 'Approve spending', change: 'delegation_to_you' },
    };
    expect(describeNotification(notice)).toMatchObject({
      actor: 'Olive',
      did: 'delegated authority to you:',
      subject: 'Approve spending',
    });
    expect(notificationHref(notice)).toBe(delegationHref('w1', 'd1'));
    expect(delegationHref('w1', 'd1')).toBe('/workspaces/w1/seats/delegations#delegation-d1');
    expect(
      notificationLine({
        kind: 'delegation',
        actor: 'Olive',
        title: 'Approve spending',
        change: 'delegation_to_you',
        link: '',
      }),
    ).toBe('Olive delegated authority to you: Approve spending');
  });

  test('the trail names what is delegated, and open pages read the register again', () => {
    expect(describeEvent('delegation.added', { what: 'Approve spending' })).toBe(
      'added the delegation Approve spending',
    );
    expect(describeEvent('delegation.ended', { what: 'Approve spending' }, 'es')).toBe(
      'terminó la delegación Approve spending',
    );
    const changed: ServerEvent = { type: 'delegations.changed', workspaceId: 'w1', actorId: null };
    expect(staleKeys(changed)).toEqual([['delegations', 'w1'], ['my-delegation-reviews']]);
  });

  test('Delegations is a tab after Committees', () => {
    const at = SEATS_TABS.findIndex((tab) => tab.path === 'seats/committees');
    expect(SEATS_TABS[at + 1]).toEqual({ path: 'seats/delegations', label: 'nav.delegations' });
  });

  test('every button’s name for a screen reader begins with the words on it, in each language', () => {
    for (const words of [en, es]) {
      for (const [named, visible] of [
        ['delegations.editNamed', 'delegations.edit'],
        ['delegations.endNamed', 'delegations.end'],
        ['delegations.endYesNamed', 'delegations.endYes'],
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
            key.startsWith('delegations.') ||
            key.startsWith('audit.delegation.') ||
            key === 'nav.delegations' ||
            key.endsWith('.delegation') ||
            key.endsWith('Delegation') ||
            key === 'note.delegationToYou' ||
            key === 'brief.seatDelegations',
        )
        .map(([, text]) => text),
    );
    expect(copy.length).toBeGreaterThan(170);
    for (const text of copy) {
      expect(text).not.toMatch(/[\u2013\u2014']/);
      expect(text).not.toMatch(/complian|guarantee|secure|anonym|legal|cumple|garantiz|anónim/i);
    }
  });
});
