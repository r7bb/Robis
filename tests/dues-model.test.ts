import { describe, expect, test } from 'bun:test';
import {
  AGENT_WITHHELD,
  can,
  contracts,
  DUES_MARKS,
  DUES_NAME_MAX,
  DUES_NOTE_MAX,
} from '@robis/shared';
import {
  countWords,
  filterRoster,
  markedByWords,
  ownStatusLine,
  periodWords,
  rosterCounts,
  STATUS_LABELS,
  unmarkedMentions,
} from '@robis/web/features/dues/dues-model.ts';
import { describeEvent } from '@robis/web/lib/audit-events.ts';
import { en } from '@robis/web/lib/i18n/messages/en.ts';
import { es } from '@robis/web/lib/i18n/messages/es.ts';
import { SEATS_TABS } from '@robis/web/lib/page-tabs.ts';

/**
 * The dues record's words and sums (organization mode): how a roster
 * stands, the filter for those not marked yet, a member's own line in
 * English and Spanish, the audit phrases, and the checks the contract
 * makes on what a keeper types.
 */

const TODAY = '2026-12-30';

const line = (name: string, status: 'paid' | 'waived' | null) => ({
  member: { name },
  mark: status ? { status } : null,
});

describe('a roster’s sums', () => {
  const lines = [line('Ada', 'paid'), line('Ben', null), line('Cy', 'waived'), line('Dee', null)];

  test('counts paid, waived and not marked yet', () => {
    expect(rosterCounts(lines)).toEqual({ paid: 1, waived: 1, unmarked: 2 });
    expect(rosterCounts([])).toEqual({ paid: 0, waived: 0, unmarked: 0 });
  });

  test('the filter keeps those not marked yet, in order, and leaves the list as it was', () => {
    expect(filterRoster(lines, 'unmarked').map((l) => l.member.name)).toEqual(['Ben', 'Dee']);
    const everyone = filterRoster(lines, 'all');
    expect(everyone).toEqual(lines);
    expect(everyone).not.toBe(lines);
    expect(lines).toHaveLength(4);
  });

  test('the counts in words, in either language', () => {
    expect(countWords({ paid: 3, waived: 1, unmarked: 5 })).toEqual([
      '3 paid',
      '1 waived',
      '5 not marked',
    ]);
    expect(countWords({ paid: 3, waived: 1, unmarked: 5 }, 'es')).toEqual([
      'Pagado: 3',
      'Exento: 1',
      'Sin marcar: 5',
    ]);
  });

  test('every status has its name', () => {
    for (const status of [...DUES_MARKS, 'unmarked' as const]) {
      expect(en[STATUS_LABELS[status]]).toBeTruthy();
    }
  });
});

describe('a member’s own line', () => {
  test('paid on a day, waived, or who to ask', () => {
    const asked = { today: TODAY, payingSeat: 'Treasurer' };
    expect(ownStatusLine({ status: 'paid', markedOn: '2026-10-03' }, asked)).toBe(
      'You paid on 3 October',
    );
    expect(ownStatusLine({ status: 'paid', markedOn: '2025-10-03' }, asked)).toBe(
      'You paid on 3 October 2025',
    );
    expect(ownStatusLine({ status: 'waived', markedOn: '2026-10-03' }, asked)).toBe('Waived');
    expect(ownStatusLine(null, asked)).toBe('Not marked yet: ask the Treasurer');
    expect(ownStatusLine(null, { today: TODAY, payingSeat: null })).toBe(
      'Not marked yet: ask an owner or admin',
    );
  });

  test('in Spanish too', () => {
    const asked = { today: TODAY, payingSeat: 'Tesorería', locale: 'es' as const };
    expect(ownStatusLine({ status: 'paid', markedOn: '2026-10-03' }, asked)).toBe(
      'Pagaste el 3 de octubre',
    );
    expect(ownStatusLine({ status: 'waived', markedOn: '2026-10-03' }, asked)).toBe(
      'Exento de pago',
    );
    expect(ownStatusLine(null, asked)).toBe('Sin marcar aún: pregunta a Tesorería');
  });
});

describe('a period and a mark in words', () => {
  test('the amount each, and the due day when there is one', () => {
    const period = { amountMinor: 1500, currency: 'GBP', dueOn: '2026-10-31' };
    expect(periodWords(period, TODAY)).toBe('£15.00 each, due 31 October');
    expect(periodWords({ ...period, dueOn: null }, TODAY)).toBe('£15.00 each');
    // Spanish puts a no-break space before the currency; read as a plain one here.
    expect(periodWords(period, TODAY, 'es').replace(/\s/g, ' ')).toBe(
      '15,00 GBP por persona, vence el 31 de octubre',
    );
  });

  test('who marked it and when, a former member when their account has gone', () => {
    const mark = { status: 'paid' as const, markedOn: '2026-10-03', markedByName: 'Dana' };
    expect(markedByWords(mark, TODAY)).toBe('Dana, 3 October');
    expect(markedByWords({ ...mark, markedByName: null }, TODAY)).toBe('Former member, 3 October');
    expect(markedByWords(null, TODAY)).toBe('');
  });
});

describe('the record’s trail', () => {
  test('each dues event reads as a sentence naming the period and the member', () => {
    const marked = { name: 'Autumn dues', status: 'paid', username: 'sam' };
    expect(describeEvent('dues.marked', marked)).toBe('marked @sam paid for Autumn dues');
    expect(describeEvent('dues.marked', { ...marked, status: 'waived' })).toBe(
      'waived Autumn dues for @sam',
    );
    expect(describeEvent('dues.unmarked', { name: 'Autumn dues', username: 'sam' })).toBe(
      'undid the mark for @sam on Autumn dues',
    );
    expect(describeEvent('dues.period_created', { name: 'Autumn dues' })).toBe(
      'added the dues period Autumn dues',
    );
    expect(describeEvent('dues.period_archived', { name: 'Autumn dues' }, 'es')).toBe(
      'archivó el periodo de cuotas Autumn dues',
    );
    expect(describeEvent('dues.marked', marked, 'es')).toBe(
      'marcó a @sam como pagado en Autumn dues',
    );
  });
});

describe('who takes part, and where it is', () => {
  test('members and up keep or read their dues; a guest and an agent do not', () => {
    expect(can('MEMBER', 'reimbursement:file')).toBe(true);
    expect(can('GUEST', 'reimbursement:file')).toBe(false);
    expect(AGENT_WITHHELD).toContain('reimbursement:file');
    expect(can('ADMIN', 'reimbursement:manage')).toBe(true);
    expect(can('MEMBER', 'reimbursement:manage')).toBe(false);
  });

  test('Dues is a tab beside Seats, Yearly dates, Interests, Resolutions, Skills, Committees, Delegations, Reimbursements, Budget, Attendance, Service hours and Sign-ups', () => {
    expect(SEATS_TABS.map((tab) => tab.path)).toEqual([
      'seats',
      'seats/dates',
      'seats/interests',
      'seats/resolutions',
      'seats/skills',
      'seats/committees',
      'seats/delegations',
      'seats/reimbursements',
      'seats/dues',
      'seats/budget',
      'seats/attendance',
      'seats/service-hours',
      'seats/signups',
    ]);
  });

  test('the copy says no money moves, in both languages, and claims nothing it cannot', () => {
    expect(en['dues.noMoney']).toContain('nobody pays through Robis');
    expect(es['dues.noMoney']).toContain('nadie paga a través de Robis');
    const words = Object.entries({ ...en })
      .filter(([key]) => key.startsWith('dues.') || key.startsWith('audit.dues.'))
      .flatMap(([key]) => [en[key as keyof typeof en], es[key as keyof typeof es]]);
    for (const text of words) {
      expect(/secure|compliant|guarantee|segur|garant/i.test(text)).toBe(false);
      expect(/[–—]/.test(text)).toBe(false);
      expect(text).not.toContain("'");
    }
  });
});

describe('what a keeper types', () => {
  const create = contracts['dues.create'].body!;
  const mark = contracts['dues.mark'].body!;
  const PERIOD = { name: 'Autumn dues', amountMinor: 1500, currency: 'EUR', dueOn: null };

  test('a period has a name, an amount above nothing and a known currency', () => {
    expect(create.safeParse(PERIOD).success).toBe(true);
    expect(create.safeParse({ ...PERIOD, name: ' \u200b ' }).success).toBe(false);
    expect(create.safeParse({ ...PERIOD, name: 'x'.repeat(DUES_NAME_MAX + 1) }).success).toBe(
      false,
    );
    expect(create.safeParse({ ...PERIOD, amountMinor: 0 }).success).toBe(false);
    expect(create.safeParse({ ...PERIOD, amountMinor: 12.5 }).success).toBe(false);
    expect(create.safeParse({ ...PERIOD, currency: 'JPY' }).success).toBe(false);
    expect(create.safeParse({ ...PERIOD, dueOn: '2026-02-30' }).success).toBe(false);
  });

  test('a note is trimmed, blank is none, and it is kept short', () => {
    expect(mark.parse({ status: 'paid', note: '  cash  ' })).toEqual({
      status: 'paid',
      note: 'cash',
    });
    expect(mark.parse({ status: 'waived', note: '   ' })).toEqual({ status: 'waived', note: null });
    expect(mark.safeParse({ status: 'paid', note: 'x'.repeat(DUES_NOTE_MAX + 1) }).success).toBe(
      false,
    );
    expect(mark.safeParse({ status: 'owed' }).success).toBe(false);
  });
});

describe('the names not marked, to paste into a reminder', () => {
  test('each @username not marked yet, in the roster’s order, on one line', () => {
    const lines = [
      { member: { username: 'ines' }, mark: null },
      { member: { username: 'tomas' }, mark: { status: 'paid' as const } },
      { member: { username: 'mara' }, mark: null },
      { member: { username: 'leo' }, mark: { status: 'waived' as const } },
    ];
    expect(unmarkedMentions(lines)).toBe('@ines @mara');
  });

  test('nobody left to mark gives nothing to copy', () => {
    expect(unmarkedMentions([{ member: { username: 'ines' }, mark: { status: 'paid' } }])).toBe('');
  });
});
