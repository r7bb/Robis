import { describe, expect, test } from 'bun:test';
import {
  AGENT_WITHHELD,
  afterApproval,
  agentCan,
  can,
  csvCell,
  defaultChain,
  formatAmount,
  isReimbursementCurrency,
  minorToDecimal,
  parseAmount,
  REIMBURSEMENT_AMOUNT_MAX_MINOR,
  reimbursementCsv,
  requesterMayEdit,
  requesterMayWithdraw,
  stepDecider,
} from '@robis/shared';

/**
 * Reimbursement requests' pure rules (organization mode), without a
 * database: amounts typed and shown, who may decide a step, how the chain
 * moves on, the default chain, and the treasurer's CSV.
 */

describe('amounts', () => {
  test('typed with a point or a comma, with or without thousands, become cents', () => {
    expect(parseAmount('12')).toBe(1200);
    expect(parseAmount('12.5')).toBe(1250);
    expect(parseAmount('12.50')).toBe(1250);
    expect(parseAmount('12,50')).toBe(1250);
    expect(parseAmount(' 1,234.56 ')).toBe(123456);
    expect(parseAmount('1.234,56')).toBe(123456);
    expect(parseAmount('1 234,56')).toBe(123456);
    expect(parseAmount('1,234')).toBe(123400);
    expect(parseAmount('0.01')).toBe(1);
    // Three digits after a mark are thousands, as in "12.345" written in Spain.
    expect(parseAmount('12.345')).toBe(1234500);
  });

  test('nothing, zero, a minus, three decimals, letters or too much are refused', () => {
    for (const typed of ['', '0', '0.00', '-5', '12.3456', '12a', '€12', '1,23,4', '12.', '.5']) {
      expect(parseAmount(typed)).toBeNull();
    }
    expect(parseAmount(minorToDecimal(REIMBURSEMENT_AMOUNT_MAX_MINOR))).toBe(
      REIMBURSEMENT_AMOUNT_MAX_MINOR,
    );
    expect(parseAmount('100000.01')).toBeNull();
  });

  test('shown as a plain number for a spreadsheet, and in the reader’s language', () => {
    expect(minorToDecimal(1250)).toBe('12.50');
    expect(minorToDecimal(5)).toBe('0.05');
    expect(minorToDecimal(100000)).toBe('1000.00');
    expect(formatAmount(1250, 'GBP', 'en')).toBe('£12.50');
    expect(formatAmount(1250, 'EUR', 'es')).toMatch(/^12,50\s€$/);
  });

  test('only the allowed currencies', () => {
    expect(isReimbursementCurrency('EUR')).toBe(true);
    expect(isReimbursementCurrency('JPY')).toBe(false);
    expect(isReimbursementCurrency('eur')).toBe(false);
  });
});

describe('who decides a step', () => {
  const base = { requesterId: 'sam', earlierApprovers: [], actorIsAdmin: false };

  test('the seat’s holder today, and nobody else, admins included', () => {
    expect(stepDecider({ ...base, holderId: 'dana', actorId: 'dana' })).toBe('holder');
    expect(stepDecider({ ...base, holderId: 'dana', actorId: 'eli' })).toBeNull();
    expect(
      stepDecider({ ...base, holderId: 'dana', actorId: 'ada', actorIsAdmin: true }),
    ).toBeNull();
  });

  test('never the requester; their own step goes to an admin who is not them', () => {
    const own = { ...base, holderId: 'sam' };
    expect(stepDecider({ ...own, actorId: 'sam' })).toBeNull();
    expect(stepDecider({ ...own, actorId: 'sam', actorIsAdmin: true })).toBeNull();
    expect(stepDecider({ ...own, actorId: 'ada', actorIsAdmin: true })).toBe('admin');
  });

  test('nobody approves twice: an earlier approver’s next seat goes to another admin', () => {
    const twice = { ...base, holderId: 'dana', earlierApprovers: ['dana'] };
    expect(stepDecider({ ...twice, actorId: 'dana' })).toBeNull();
    expect(stepDecider({ ...twice, actorId: 'dana', actorIsAdmin: true })).toBeNull();
    expect(stepDecider({ ...twice, actorId: 'ada', actorIsAdmin: true })).toBe('admin');
  });

  test('a seat nobody holds is decided by an admin', () => {
    expect(stepDecider({ ...base, holderId: null, actorId: 'ada', actorIsAdmin: true })).toBe(
      'admin',
    );
    expect(stepDecider({ ...base, holderId: null, actorId: 'eli' })).toBeNull();
  });
});

describe('the chain', () => {
  test('moves to the next seat, and the last approval approves', () => {
    expect(afterApproval(0, 2)).toBe(1);
    expect(afterApproval(1, 2)).toBe('approved');
    expect(afterApproval(0, 1)).toBe('approved');
  });

  test('the default is the Treasurer then the President, by name in either language', () => {
    const seats = [
      { id: 'p', name: 'President' },
      { id: 's', name: 'Secretary' },
      { id: 't', name: ' treasurer ' },
    ];
    expect(defaultChain(seats)).toEqual(['t', 'p']);
    expect(
      defaultChain([
        { id: 'p', name: 'Presidencia' },
        { id: 't', name: 'Tesorería' },
      ]),
    ).toEqual(['t', 'p']);
    expect(defaultChain([{ id: 's', name: 'Secretary' }])).toEqual([]);
  });

  test('the requester changes a draft or a request sent back, and withdraws before approval', () => {
    expect(requesterMayEdit('draft')).toBe(true);
    expect(requesterMayEdit('sent_back')).toBe(true);
    expect(requesterMayEdit('submitted')).toBe(false);
    expect(requesterMayWithdraw('submitted')).toBe(true);
    expect(requesterMayWithdraw('approved')).toBe(false);
    expect(requesterMayWithdraw('paid')).toBe(false);
  });
});

describe('who takes part', () => {
  test('members file; admins manage; guests neither; agents never', () => {
    expect(can('MEMBER', 'reimbursement:file')).toBe(true);
    expect(can('GUEST', 'reimbursement:file')).toBe(false);
    expect(can('MEMBER', 'reimbursement:manage')).toBe(false);
    expect(can('ADMIN', 'reimbursement:manage')).toBe(true);
    expect(AGENT_WITHHELD).toContain('reimbursement:file');
    expect(agentCan('MEMBER', 'reimbursement:file')).toBe(false);
  });
});

describe('the treasurer’s CSV', () => {
  test('one row a request, the amount a number, approvers by seat, and no cell a formula', () => {
    const csv = reimbursementCsv([
      {
        spentOn: '2026-12-01',
        purpose: '@SUM(A1), "quoted"',
        amountMinor: 1250,
        currency: 'EUR',
        state: 'paid',
        requesterName: '=cmd',
        submittedOn: '2026-12-02',
        approvedOn: '2026-12-03',
        paidOn: '2026-12-04',
        approvers: [
          { seatName: 'Treasurer', name: 'Dana' },
          { seatName: 'President', name: '+Eli' },
        ],
      },
    ]);
    const [header, row] = csv.trim().split('\r\n');
    expect(header).toBe(
      'Day spent,Purpose,Amount,Currency,Status,Requester,Submitted,Approved,Paid,Approved by',
    );
    expect(row).toBe(
      `2026-12-01,"'@SUM(A1), ""quoted""",12.50,EUR,paid,'=cmd,2026-12-02,2026-12-03,2026-12-04,Treasurer: Dana; President: +Eli`,
    );
  });

  test('a cell starting with =, +, -, @, a tab or a return is kept as text', () => {
    expect(csvCell('-2')).toBe("'-2");
    expect(csvCell('\tx')).toBe("'\tx");
    expect(csvCell('plain')).toBe('plain');
  });
});
