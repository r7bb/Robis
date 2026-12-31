import { describe, expect, test } from 'bun:test';
import {
  BUDGET_LINES_MAX,
  budgetDatesHold,
  budgetTotals,
  type LineFigures,
  leftOrOver,
  parseAmount,
  parsePlanned,
} from '@robis/shared';
import { budgetCsv, budgetCsvName } from '@robis/web/features/budgets/budget-csv.ts';
import {
  approvalHeadroom,
  blankLine,
  briefBudgetWords,
  budgetDays,
  checkBudget,
  copyBudgetDraft,
  draftOf,
  droppedLines,
  lineRemaining,
  remainingWords,
} from '@robis/web/features/budgets/budget-model.ts';
import { describeEvent } from '@robis/web/lib/audit-events.ts';
import { en } from '@robis/web/lib/i18n/messages/en.ts';
import { es } from '@robis/web/lib/i18n/messages/es.ts';
import { SEATS_TABS } from '@robis/web/lib/page-tabs.ts';
import { staleKeys } from '@robis/web/lib/realtime-events.ts';

/**
 * Term budgets without a database: the days a budget may span, the
 * totals and what remains or is over, the words a page shows, the form
 * checked into the body the API takes, and the copy in both languages.
 */

const line = (patch: Partial<LineFigures>): LineFigures => ({
  kind: 'spending',
  plannedMinor: 0,
  committedMinor: 0,
  paidMinor: 0,
  waitingMinor: 0,
  collectedMinor: null,
  ...patch,
});

describe('a budget’s days', () => {
  test.each([
    ['2026-09-01', '2027-08-31', true],
    ['2027-01-01', '2027-01-01', true],
    ['2027-01-01', '2027-12-31', true],
    ['2027-01-01', '2028-01-01', false],
    ['2027-03-01', '2027-02-28', false],
    // A year after 29 February is 28 February, as the database counts it.
    ['2028-02-29', '2029-02-27', true],
    ['2028-02-29', '2029-02-28', false],
  ])('from %s to %s holds: %p', (startsOn, endsOn, holds) => {
    expect(budgetDatesHold(startsOn, endsOn)).toBe(holds);
  });
});

describe('the totals', () => {
  test('spending lines add their plans and actuals, income lines their plans and dues collected', () => {
    const totals = budgetTotals([
      line({ plannedMinor: 50_000, committedMinor: 20_000, paidMinor: 10_000, waitingMinor: 500 }),
      line({ plannedMinor: 10_000, paidMinor: 4_000 }),
      line({ kind: 'income', plannedMinor: 80_000, collectedMinor: 7_500 }),
      line({ kind: 'income', plannedMinor: 3_000, collectedMinor: null }),
    ]);
    expect(totals).toEqual({
      plannedSpendingMinor: 60_000,
      committedMinor: 20_000,
      paidMinor: 14_000,
      waitingMinor: 500,
      remainingMinor: 26_000,
      plannedIncomeMinor: 83_000,
      collectedMinor: 7_500,
    });
  });

  test('a budget with no lines adds up to nothing', () => {
    expect(budgetTotals([]).remainingMinor).toBe(0);
  });

  test('what remains is never read with a minus sign: past the plan it is over', () => {
    expect(leftOrOver(2_500)).toEqual({ kind: 'left', minor: 2_500 });
    expect(leftOrOver(0)).toEqual({ kind: 'left', minor: 0 });
    expect(leftOrOver(-600)).toEqual({ kind: 'over', minor: 600 });
  });

  test('a line’s remaining is its plan less committed and paid, waiting left out', () => {
    expect(lineRemaining({ plannedMinor: 1_000, committedMinor: 300, paidMinor: 200 })).toBe(500);
    expect(lineRemaining({ plannedMinor: 0, committedMinor: 300, paidMinor: 0 })).toBe(-300);
  });
});

describe('the words', () => {
  test('remaining and over read in each language, with the amount in the budget’s currency', () => {
    expect(remainingWords(26_000, 'EUR')).toEqual({
      label: 'Remaining',
      amount: '€260.00',
      over: false,
    });
    expect(remainingWords(-600, 'GBP')).toEqual({ label: 'Over by', amount: '£6.00', over: true });
    const spanish = remainingWords(-600, 'EUR', 'es');
    expect(spanish.label).toBe('Excedido en');
    expect(spanish.amount.replace(/\s/g, ' ')).toBe('6,00 €');
  });

  test('the welcome brief reads what is left or over, and income only when some is planned', () => {
    const totals = {
      currency: 'GBP',
      plannedSpendingMinor: 50_000,
      remainingMinor: 12_000,
      plannedIncomeMinor: 80_000,
      collectedMinor: 30_000,
    };
    expect(briefBudgetWords(totals)).toEqual({
      spending: '£120.00 left of £500.00 planned spending',
      income: '£300.00 collected of £800.00 planned income',
      over: false,
    });
    expect(briefBudgetWords({ ...totals, remainingMinor: -600, plannedIncomeMinor: 0 })).toEqual({
      spending: 'Over by £6.00 on £500.00 planned spending',
      income: null,
      over: true,
    });
    const spanish = briefBudgetWords({ ...totals, currency: 'EUR' }, 'es');
    expect(spanish.spending.replace(/\s/g, ' ')).toBe(
      'Quedan 120,00 € de 500,00 € de gasto previsto',
    );
  });

  test('a budget’s days in words, the year shown only when it is not this one', () => {
    const budget = { startsOn: '2027-01-11', endsOn: '2027-05-28' };
    expect(budgetDays(budget, '2027-02-01')).toBe('11 January to 28 May');
    expect(budgetDays(budget, '2026-12-30')).toBe('11 January 2027 to 28 May 2027');
    expect(budgetDays(budget, '2027-02-01', 'es')).toBe('Del 11 de enero al 28 de mayo');
  });

  test('what a line plans is nothing or an amount up to a million, typed either way', () => {
    expect(parsePlanned('0')).toBe(0);
    expect(parsePlanned('0,00')).toBe(0);
    expect(parsePlanned('250')).toBe(25_000);
    expect(parsePlanned('1.234,50')).toBe(123_450);
    expect(parsePlanned('1,000,000.00')).toBe(100_000_000);
    expect(parsePlanned('1,000,000.01')).toBeNull();
    expect(parsePlanned('')).toBeNull();
    expect(parsePlanned('-5')).toBeNull();
    expect(parsePlanned('lots')).toBeNull();
    // A request's amount keeps its own, lower, limit.
    expect(parseAmount('100,000.01')).toBeNull();
    expect(parseAmount('100,000.00')).toBe(10_000_000);
  });
});

describe('the form', () => {
  const ready = {
    name: ' Spring 2027 ',
    startsOn: '2027-01-11',
    endsOn: '2027-05-28',
    lines: [
      { ...blankLine('a'), name: ' Room hire ', planned: '500' },
      { ...blankLine('b', 'income'), name: 'Dues', planned: '0', duesPeriodId: 'period-1' },
      { ...blankLine('c'), name: 'Snacks', planned: '100', duesPeriodId: 'stale' },
    ],
  };

  test('a ready draft becomes the body, trimmed, in cents, dues only on income', () => {
    const { problems, body } = checkBudget(ready);
    expect(problems).toEqual({ line: {} });
    expect(body).toEqual({
      name: 'Spring 2027',
      startsOn: '2027-01-11',
      endsOn: '2027-05-28',
      lines: [
        { name: 'Room hire', kind: 'spending', plannedMinor: 50_000, duesPeriodId: null },
        { name: 'Dues', kind: 'income', plannedMinor: 0, duesPeriodId: 'period-1' },
        { name: 'Snacks', kind: 'spending', plannedMinor: 10_000, duesPeriodId: null },
      ],
    });
  });

  test('each problem is said where it is, and nothing is sent', () => {
    const { problems, body } = checkBudget({
      name: '  ',
      startsOn: '2027-01-11',
      endsOn: '2028-01-11',
      lines: [
        { ...blankLine('a'), name: '', planned: '500' },
        { ...blankLine('b'), name: 'Snacks', planned: 'a lot' },
      ],
    });
    expect(body).toBeNull();
    expect(problems).toEqual({
      name: 'budgets.form.nameMissing',
      endsOn: 'budgets.form.datesBad',
      line: {
        a: { name: 'budgets.form.lineNameMissing' },
        b: { planned: 'budgets.form.plannedBad' },
      },
    });
    expect(checkBudget({ ...ready, startsOn: '' }).problems.startsOn).toBe(
      'budgets.form.dayMissing',
    );
    expect(checkBudget({ ...ready, lines: [] }).problems.lines).toBe('budgets.form.noLines');
    const many = Array.from({ length: BUDGET_LINES_MAX + 1 }, (_, n) => ({
      ...blankLine(`l${n}`),
      name: `Line ${n}`,
      planned: '1',
    }));
    expect(checkBudget({ ...ready, lines: many }).problems.lines).toBe('budgets.form.tooManyLines');
  });

  test('a budget to change keeps each line by its id; the lines left out are named', () => {
    const budget = {
      name: 'Spring 2027',
      startsOn: '2027-01-11',
      endsOn: '2027-05-28',
      lines: [
        {
          id: 'l1',
          name: 'Room hire',
          kind: 'spending' as const,
          plannedMinor: 50_000,
          dues: null,
        },
        {
          id: 'l2',
          name: 'Dues',
          kind: 'income' as const,
          plannedMinor: 80_000,
          dues: { periodId: 'p1' },
        },
      ],
    };
    const draft = draftOf(budget);
    expect(draft.lines.map((one) => [one.id, one.planned, one.duesPeriodId])).toEqual([
      ['l1', '500.00', ''],
      ['l2', '800.00', 'p1'],
    ]);
    expect(checkBudget(draft).body?.lines.map((one) => one.id)).toEqual(['l1', 'l2']);
    expect(droppedLines(budget.lines, draft.lines.slice(1))).toEqual([budget.lines[0]!]);
    expect(draftOf(undefined).lines).toHaveLength(1);
  });
});

describe('the page', () => {
  test('Budget is a tab after Dues', () => {
    const paths = SEATS_TABS.map((tab) => tab.path);
    expect(paths.slice(paths.indexOf('seats/dues'), paths.indexOf('seats/dues') + 2)).toEqual([
      'seats/dues',
      'seats/budget',
    ]);
    expect(SEATS_TABS.find((tab) => tab.path === 'seats/budget')?.label).toBe('nav.budget');
  });

  test('a change reads every budget again, and the lines a request’s picker offers', () => {
    expect(staleKeys({ type: 'budgets.changed', workspaceId: 'ws-1', actorId: null })).toEqual([
      ['budgets', 'ws-1'],
      ['budget-lines', 'ws-1'],
    ]);
  });

  test('the trail names the budget, and the line a request was put on', () => {
    const payload = { name: 'Spring 2027', startsOn: '2027-01-11', endsOn: '2027-05-28' };
    expect(describeEvent('budget.created', payload)).toBe('made the budget Spring 2027');
    expect(describeEvent('budget.unarchived', payload, 'es')).toBe(
      'recuperó el presupuesto Spring 2027',
    );
    expect(describeEvent('reimbursement.budget_line_set', { line: 'Room hire' })).toBe(
      'put a reimbursement request on the budget line Room hire',
    );
    expect(describeEvent('reimbursement.budget_line_set', { line: null })).toBe(
      'took a reimbursement request off its budget line',
    );
  });

  test('every button’s name for a screen reader begins with the words on it, in each language', () => {
    for (const words of [en, es]) {
      const pairs = [
        ['budgets.editFor', 'budgets.edit'],
        ['budgets.archiveFor', 'budgets.archive'],
        ['budgets.archiveYesFor', 'budgets.archiveYes'],
        ['budgets.archiveKeepFor', 'budgets.archiveKeep'],
        ['budgets.unarchiveFor', 'budgets.unarchive'],
        ['budgets.deleteFor', 'budgets.delete'],
        ['budgets.deleteYesFor', 'budgets.deleteYes'],
        ['budgets.deleteKeepFor', 'budgets.deleteKeep'],
        ['budgets.form.removeLineFor', 'budgets.form.removeLine'],
      ] as const;
      for (const [named, visible] of pairs) {
        expect({ named, ok: words[named].startsWith(words[visible]) }).toEqual({ named, ok: true });
      }
    }
  });

  test('the copy has no long dashes, uses the curly apostrophe, and claims nothing it cannot', () => {
    for (const words of [en, es]) {
      for (const [key, value] of Object.entries(words)) {
        if (!key.startsWith('budgets.') && !key.startsWith('reimburse.budgetLine')) continue;
        expect({
          key,
          dash: /[\u2013\u2014]/.test(value),
          straight: value.includes("'"),
          claims: /\b(secure|compliant|guarantee)/i.test(value),
        }).toEqual({ key, dash: false, straight: false, claims: false });
      }
    }
    expect(en['budgets.noMoney']).toContain('no money moves through Robis');
    expect(es['budgets.noMoney']).toContain('ningún dinero pasa por Robis');
  });
});

describe('a budget as CSV', () => {
  const line = (over: Partial<Parameters<typeof budgetCsv>[0]['lines'][number]>) => ({
    name: 'Snacks',
    kind: 'spending' as const,
    plannedMinor: 10_000,
    committedMinor: 2_500,
    paidMinor: 8_000,
    waitingMinor: 1_000,
    dues: null,
    ...over,
  });

  test('spending first then income, sums as plain numbers, over shown with a minus', () => {
    const csv = budgetCsv(
      {
        currency: 'GBP',
        lines: [
          line({
            name: 'Dues',
            kind: 'income',
            plannedMinor: 80_000,
            dues: { collectedMinor: 30_050 },
          }),
          line({}),
          line({ name: 'Bake sale', kind: 'income', plannedMinor: 5_000 }),
        ],
      },
      'en',
    );
    expect(csv.split('\r\n')).toEqual([
      'Line,Kind,Planned,Committed,Paid,Waiting,Remaining,Collected,Currency',
      'Snacks,Spending,100.00,25.00,80.00,10.00,-5.00,,GBP',
      'Dues,Income,800.00,,,,,300.50,GBP',
      'Bake sale,Income,50.00,,,,,,GBP',
      '',
    ]);
  });

  test('headers in Spanish, a formula kept as text, and the file’s name', () => {
    const csv = budgetCsv({ currency: 'EUR', lines: [line({ name: '=SUM(A1)' })] }, 'es');
    const [header, first] = csv.split('\r\n');
    expect(header).toBe(
      'Partida,Tipo,Previsto,Comprometido,Pagado,Pendiente,Disponible,Cobrado,Moneda',
    );
    expect(first?.startsWith(`"'=SUM(A1)"`) || first?.startsWith(`'=SUM(A1)`)).toBe(true);
    expect(budgetCsvName('Spring 2027', '2026-12-30')).toBe('budget-spring-2027-2026-12-30.csv');
    expect(budgetCsvName('!!!', '2026-12-30')).toBe('budget-term-2026-12-30.csv');
  });
});

describe('before approving a request on a line', () => {
  const line = { name: 'Snacks', plannedMinor: 15_000, committedMinor: 5_000, paidMinor: 8_000 };

  test('what is left now, and what approving leaves or how far over it goes', () => {
    expect(approvalHeadroom(line, 'GBP', { amountMinor: 1_500, currency: 'GBP' })).toEqual({
      text: 'Snacks has £20.00 left; approving leaves £5.00.',
      over: false,
    });
    expect(approvalHeadroom(line, 'GBP', { amountMinor: 2_500, currency: 'GBP' })).toEqual({
      text: 'Snacks has £20.00 left; approving puts it £5.00 over.',
      over: true,
    });
    const over = { ...line, paidMinor: 10_300 };
    expect(approvalHeadroom(over, 'GBP', { amountMinor: 1_500, currency: 'GBP' })?.text).toBe(
      'Snacks is already £3.00 over; approving puts it £18.00 over.',
    );
  });

  test('nothing for a request in another currency, and Spanish words', () => {
    expect(approvalHeadroom(line, 'GBP', { amountMinor: 1_500, currency: 'EUR' })).toBeNull();
    const spanish = approvalHeadroom(line, 'EUR', { amountMinor: 2_500, currency: 'EUR' }, 'es');
    expect(spanish?.text.replace(/\s/g, ' ')).toBe(
      'A Snacks le quedan 20,00 €; si se aprueba, se excede en 5,00 €.',
    );
  });
});

describe('copying a budget for next period', () => {
  const autumn = {
    startsOn: '2026-09-01',
    endsOn: '2027-01-31',
    lines: [
      { name: 'Room hire', kind: 'spending' as const, plannedMinor: 50_000 },
      { name: 'Dues', kind: 'income' as const, plannedMinor: 80_000 },
    ],
  };

  test('starts the day after it ends and lasts as long, with the same lines and no ids', () => {
    const draft = copyBudgetDraft(autumn);
    expect([draft.name, draft.startsOn, draft.endsOn]).toEqual(['', '2027-02-01', '2027-07-03']);
    expect(draft.lines).toEqual([
      { key: 'copy-0', name: 'Room hire', kind: 'spending', planned: '500.00', duesPeriodId: '' },
      { key: 'copy-1', name: 'Dues', kind: 'income', planned: '800.00', duesPeriodId: '' },
    ]);
    expect(budgetDatesHold(draft.startsOn, draft.endsOn)).toBe(true);
  });

  test.each([
    ['2028-01-01', '2028-12-31', '2029-01-01', '2029-12-31'],
    ['2027-03-01', '2028-02-29', '2028-03-01', '2029-02-28'],
  ])('a full year from %s to %s copies to a year that holds', (startsOn, endsOn, from, to) => {
    const draft = copyBudgetDraft({ ...autumn, startsOn, endsOn });
    expect([draft.startsOn, draft.endsOn]).toEqual([from, to]);
    expect(budgetDatesHold(draft.startsOn, draft.endsOn)).toBe(true);
  });

  test('saves as a new budget once it has a name', () => {
    const draft = copyBudgetDraft(autumn);
    expect(checkBudget(draft).problems.name).toBeDefined();
    const body = checkBudget({ ...draft, name: 'Spring' }).body;
    expect(body?.lines.map((line) => [line.id, line.plannedMinor, line.duesPeriodId])).toEqual([
      [undefined, 50_000, null],
      [undefined, 80_000, null],
    ]);
  });

  test('the copy button and its form have words in both languages', () => {
    for (const messages of [en, es]) {
      expect(messages['budgets.copyFor']).toStartWith(messages['budgets.copy']);
      expect(messages['budgets.form.copyLabel']).toContain('{name}');
    }
  });
});
