import { describe, expect, test } from 'bun:test';
import { notificationLine } from '@robis/mailer';
import {
  AGENT_WITHHELD,
  agentCan,
  can,
  contracts,
  HEAT_IMPACTS,
  HEAT_LIKELIHOODS,
  heatMapCounts,
  inHeatCell,
  type RiskStatus,
  reviewIsDue,
  riskBand,
  riskKey,
  riskNumberOf,
  riskScore,
  type ServerEvent,
  sortRisks,
} from '@robis/shared';
import { risksCsv, risksCsvName } from '@robis/web/features/risks/risk-csv.ts';
import {
  DEFAULT_FILTERS,
  isFiltered,
  listQuery,
  pressCell,
  riskHref,
  shownRisks,
} from '@robis/web/features/risks/risk-model.ts';
import { describeEvent } from '@robis/web/lib/audit-events.ts';
import { describeNotification, notificationHref } from '@robis/web/lib/notification-text.ts';
import { staleKeys } from '@robis/web/lib/realtime-events.ts';

/**
 * The risk register's rules without a database: the key, the score and its
 * band, the order, the heat map and the filters it drives, the CSV, the
 * permissions, and how a notice and the trail read.
 */

type Row = {
  number: number;
  likelihood: number;
  impact: number;
  reviewOn: string | null;
  status: RiskStatus;
};

const risk = (number: number, over: Partial<Row> = {}): Row => ({
  number,
  likelihood: 3,
  impact: 3,
  reviewOn: null,
  status: 'open',
  ...over,
});

describe('the key', () => {
  test('a risk’s key is RISK and its number, read back in any case', () => {
    expect(riskKey(3)).toBe('RISK-3');
    expect(riskNumberOf('RISK-3')).toBe(3);
    expect(riskNumberOf(' risk-12 ')).toBe(12);
  });

  test.each(['DEC-3', 'RISK-0', 'RISK-', 'RISK-3a', ''])('%p is not a risk key', (key) => {
    expect(riskNumberOf(key)).toBeNull();
  });
});

describe('the score', () => {
  test('is likelihood times impact', () => {
    expect(riskScore({ likelihood: 4, impact: 5 })).toBe(20);
    expect(riskScore({ likelihood: 1, impact: 1 })).toBe(1);
  });

  test.each([
    [1, 'low'],
    [4, 'low'],
    [5, 'medium'],
    [9, 'medium'],
    [10, 'high'],
    [25, 'high'],
  ] as const)('a score of %p reads as %p', (score, band) => {
    expect(riskBand(score)).toBe(band);
  });
});

describe('the order', () => {
  test('highest score first, then the soonest review, undated after dated, then by key', () => {
    const list = [
      risk(1, { likelihood: 2, impact: 2 }),
      risk(2, { likelihood: 5, impact: 5 }),
      risk(3, { reviewOn: null }),
      risk(4, { reviewOn: '2027-02-01' }),
      risk(5, { reviewOn: '2027-01-15' }),
      risk(6, { reviewOn: null }),
    ];
    expect(sortRisks(list).map((r) => r.number)).toEqual([2, 5, 4, 3, 6, 1]);
  });

  test('leaves the list it was given as it was', () => {
    const list = [risk(1, { impact: 1 }), risk(2, { impact: 5 })];
    sortRisks(list);
    expect(list.map((r) => r.number)).toEqual([1, 2]);
  });
});

describe('the heat map', () => {
  test('rows run likelihood 5 down to 1, columns impact 1 up to 5', () => {
    expect([...HEAT_LIKELIHOODS]).toEqual([5, 4, 3, 2, 1]);
    expect([...HEAT_IMPACTS]).toEqual([1, 2, 3, 4, 5]);
  });

  test('counts each standing risk in its cell, and never a closed one', () => {
    const counts = heatMapCounts([
      risk(1, { likelihood: 5, impact: 1 }),
      risk(2, { likelihood: 5, impact: 1, status: 'mitigating' }),
      risk(3, { likelihood: 1, impact: 5, status: 'accepted' }),
      risk(4, { likelihood: 1, impact: 5, status: 'closed' }),
    ]);
    expect(counts).toHaveLength(5);
    expect(counts[0]).toEqual([2, 0, 0, 0, 0]);
    expect(counts[4]).toEqual([0, 0, 0, 0, 1]);
    expect(counts.flat().reduce((a, b) => a + b, 0)).toBe(3);
  });

  test('a pressed cell narrows the list to its standing risks; pressed again, it lets go', () => {
    const cell = { likelihood: 4, impact: 2 };
    const list = [
      risk(1, { likelihood: 4, impact: 2 }),
      risk(2, { likelihood: 4, impact: 2, status: 'closed' }),
      risk(3, { likelihood: 2, impact: 4 }),
    ];
    expect(inHeatCell(list[0]!, cell)).toBe(true);
    expect(shownRisks(list, cell).map((r) => r.number)).toEqual([1]);
    expect(shownRisks(list, null)).toHaveLength(3);
    expect(pressCell(null, cell)).toEqual(cell);
    expect(pressCell(cell, { ...cell })).toBeNull();
    expect(pressCell(cell, { likelihood: 1, impact: 1 })).toEqual({ likelihood: 1, impact: 1 });
  });
});

describe('the filters', () => {
  test('ask for every risk not closed until told otherwise, and say when they narrow', () => {
    expect(listQuery(DEFAULT_FILTERS)).toEqual({ status: 'standing' });
    expect(isFiltered(DEFAULT_FILTERS)).toBe(false);
    const all = { ...DEFAULT_FILTERS, status: '' as const };
    expect(listQuery(all)).toEqual({});
    expect(isFiltered(all)).toBe(true);
    expect(listQuery({ ...DEFAULT_FILTERS, ownerId: 'u1' })).toEqual({
      status: 'standing',
      ownerId: 'u1',
    });
    expect(isFiltered({ ...DEFAULT_FILTERS, cell: { likelihood: 1, impact: 1 } })).toBe(true);
    expect(riskHref('w1', 'r1')).toBe('/workspaces/w1/risks/r1');
  });

  test('the API takes the standing status and refuses an unknown one', () => {
    const query = contracts['risks.list'].query;
    expect(query?.safeParse({ status: 'standing' }).success).toBe(true);
    expect(query?.safeParse({ status: 'gone' }).success).toBe(false);
  });
});

describe('the review day', () => {
  test('has come on the day or after, for a risk not closed', () => {
    const today = '2026-12-31';
    expect(reviewIsDue({ reviewOn: '2026-12-31', status: 'open' }, today)).toBe(true);
    expect(reviewIsDue({ reviewOn: '2026-11-01', status: 'accepted' }, today)).toBe(true);
    expect(reviewIsDue({ reviewOn: '2027-01-01', status: 'open' }, today)).toBe(false);
    expect(reviewIsDue({ reviewOn: '2026-11-01', status: 'closed' }, today)).toBe(false);
    expect(reviewIsDue({ reviewOn: null, status: 'open' }, today)).toBe(false);
  });
});

describe('the CSV', () => {
  const row = {
    key: 'RISK-1',
    title: '=HYPERLINK("x")',
    description: 'Line one, with a comma',
    likelihood: 4,
    impact: 5,
    ownerName: null,
    status: 'mitigating' as const,
    mitigation: null,
    reviewOn: '2027-01-15',
  };

  test('heads its columns, keeps a formula as text and puts the score in', () => {
    const lines = risksCsv([row], 'en').split('\r\n');
    expect(lines[0]).toBe(
      'Key,Title,Description,Likelihood,Impact,Score,Owner,Status,Mitigation,Review day',
    );
    expect(lines[1]).toStartWith('RISK-1,"\'=HYPERLINK(""x"")","Line one, with a comma",4,5,20,,');
    expect(lines[1]).toEndWith(',Mitigating,,2027-01-15');
    expect(lines[2]).toBe('');
    expect(risksCsvName('2026-12-31')).toBe('risk-register-2026-12-31.csv');
  });

  test('speaks the reader’s language', () => {
    const [header] = risksCsv([], 'es').split('\r\n');
    expect(header).not.toContain('Likelihood');
  });
});

describe('who may do what', () => {
  test('members, admins and owners keep the register; guests and agents only read it', () => {
    expect(can('MEMBER', 'risk:manage')).toBe(true);
    expect(can('ADMIN', 'risk:manage')).toBe(true);
    expect(can('OWNER', 'risk:manage')).toBe(true);
    expect(can('GUEST', 'risk:manage')).toBe(false);
    expect(can('GUEST', 'risk:read')).toBe(true);
    expect(AGENT_WITHHELD).toContain('risk:manage');
    expect(agentCan('MEMBER', 'risk:manage')).toBe(false);
    expect(agentCan('MEMBER', 'risk:read')).toBe(true);
  });
});

describe('how it reads', () => {
  const notice = {
    kind: 'risk',
    workspaceId: 'w1',
    actorName: 'Sam',
    payload: { riskId: 'r1', riskKey: 'RISK-3', title: 'Supplier fails', change: 'risk_owner' },
  };

  test('the notice names who made you the owner, and opens the risk', () => {
    expect(describeNotification(notice)).toMatchObject({
      actor: 'Sam',
      did: 'made you the owner of the risk',
      subject: 'Supplier fails',
    });
    expect(notificationHref(notice)).toBe('/workspaces/w1/risks/r1');
    expect(
      describeNotification({ ...notice, payload: { riskId: 'r1', riskKey: 'RISK-3' } }).subject,
    ).toBe('RISK-3');
  });

  test('the email line says the same in English and Spanish', () => {
    const line = { kind: 'risk', actor: 'Sam', title: 'Supplier fails', link: 'x' };
    expect(notificationLine(line)).toBe('Sam made you the owner of the risk Supplier fails');
    expect(notificationLine(line, 'es')).toBe('Sam te hizo responsable del riesgo Supplier fails');
  });

  test('the trail names the risk by its key and title', () => {
    const line = describeEvent('risk.created', { key: 'RISK-3', title: 'Supplier fails' });
    expect(line).toContain('RISK-3');
    expect(line).toEndWith(' · Supplier fails');
    expect(describeEvent('risk.updated', { key: 'RISK-3' })).toContain('changed the risk');
  });

  test('a change to the register refreshes the register and Your day', () => {
    const changed: ServerEvent = { type: 'risks.changed', workspaceId: 'w1', actorId: null };
    expect(staleKeys(changed)).toEqual([['risks', 'w1'], ['my-risk-reviews']]);
  });
});
