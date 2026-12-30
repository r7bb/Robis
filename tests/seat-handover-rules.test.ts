import { describe, expect, test } from 'bun:test';
import {
  binderHeadings,
  binderSections,
  binderText,
  handoverChecklist,
  handoverClosesOn,
  handoverCompletes,
  handoverDue,
  handoverOpensOn,
  letterText,
  letterTitle,
  mayManageHandover,
  mayTickHandover,
  SEAT_HANDOVER_LABEL_MAX,
  SEAT_HANDOVER_LEAD_DAYS,
  SEAT_HANDOVER_SECTIONS_MAX,
  SEAT_HANDOVER_WORK_MAX,
} from '@robis/shared';
import { describeEvent } from '@robis/web/lib/audit-events.ts';

/**
 * Handovers between a seat's holders (O3) without a database: the days a
 * handover opens, closes and completes on, the checklist it starts with,
 * the letter, who may do what, and the trail's lines.
 */

describe('the days', () => {
  test('a handover opens two weeks before the outgoing term’s last day', () => {
    expect(SEAT_HANDOVER_LEAD_DAYS).toBe(14);
    expect(handoverOpensOn('2027-07-31')).toBe('2027-07-17');
    // Across a month and a year.
    expect(handoverOpensOn('2027-01-05')).toBe('2026-12-22');
  });

  test('a term is due its handover from that day to its last, and not a day either side', () => {
    const term = { startsOn: '2026-08-01', endsOn: '2027-07-31' };
    expect(handoverDue(term, '2027-07-16')).toBe(false);
    expect(handoverDue(term, '2027-07-17')).toBe(true);
    expect(handoverDue(term, '2027-07-31')).toBe(true);
    expect(handoverDue(term, '2027-08-01')).toBe(false);
  });

  test('a term shorter than two weeks is due from its first day, never before it starts', () => {
    const short = { startsOn: '2027-07-25', endsOn: '2027-07-31' };
    expect(handoverDue(short, '2027-07-20')).toBe(false);
    expect(handoverDue(short, '2027-07-25')).toBe(true);
  });

  test('it closes on the incoming term’s first day, or the day after the end with nobody named', () => {
    expect(handoverClosesOn({ endsOn: '2027-07-31' }, { startsOn: '2027-08-01' })).toBe(
      '2027-08-01',
    );
    expect(handoverClosesOn({ endsOn: '2027-07-31' }, { startsOn: '2027-09-01' })).toBe(
      '2027-09-01',
    );
    expect(handoverClosesOn({ endsOn: '2027-12-31' }, null)).toBe('2028-01-01');
  });

  test('it completes once the incoming term has started, and only while open', () => {
    const open = { state: 'open' as const };
    const next = { startsOn: '2027-08-01' };
    expect(handoverCompletes(open, next, '2027-07-31')).toBe(false);
    expect(handoverCompletes(open, next, '2027-08-01')).toBe(true);
    expect(handoverCompletes(open, next, '2027-08-09')).toBe(true);
    // Nobody to hand over to: it waits.
    expect(handoverCompletes(open, null, '2027-08-09')).toBe(false);
    expect(handoverCompletes({ state: 'cancelled' }, next, '2027-08-01')).toBe(false);
    expect(handoverCompletes({ state: 'completed' }, next, '2027-08-01')).toBe(false);
  });
});

describe('the checklist', () => {
  test('walks through the binder’s own sections, each once and in order', () => {
    const text = [
      '# Binder: Treasurer',
      'Intro.',
      '## How to do the job',
      '- a line',
      '## Bank and cards ##',
      '### Not a section',
      '## How to do the job',
      '##',
    ].join('\n');
    expect(binderSections(text)).toEqual(['How to do the job', 'Bank and cards']);
  });

  test('falls back to the template’s sections when the binder is gone or has none', () => {
    expect(binderSections(null)).toEqual(binderHeadings('en'));
    expect(binderSections('Just a paragraph.', 'es')).toEqual(binderHeadings('es'));
    // A new binder's sections are the template's.
    const fresh = binderText({ name: 'Treasurer', workspaceId: 'w', id: 's' });
    expect(binderSections(fresh)).toEqual(binderHeadings('en'));
    expect(binderHeadings('en')).toContain('Where passwords are kept');
  });

  test('keeps at most its share of sections', () => {
    const many = Array.from({ length: 30 }, (_, i) => `## Part ${i}`).join('\n');
    expect(binderSections(many)).toHaveLength(SEAT_HANDOVER_SECTIONS_MAX);
  });

  test('lists each section, then the open work to hand on, in the holder’s language', () => {
    const work = [
      { key: 'BUD-4', title: 'File the reimbursements' },
      { key: 'D-2', title: 'Use one bank account' },
    ];
    expect(handoverChecklist({ sections: ['Contacts'], work })).toEqual([
      'Go through “Contacts” in the binder together',
      'Hand on BUD-4: File the reimbursements',
      'Hand on D-2: Use one bank account',
    ]);
    expect(handoverChecklist({ sections: ['Contactos'], work: work.slice(0, 1) }, 'es')).toEqual([
      'Repasad juntos «Contactos» de la carpeta',
      'Pasar BUD-4: File the reimbursements',
    ]);
  });

  test('for the paying seat, ends with each dues record in use, without its counts', () => {
    const work = [{ key: 'BUD-4', title: 'File the reimbursements' }];
    expect(
      handoverChecklist({ sections: [], work, dues: ['Spring term', 'Trip deposit'] }),
    ).toEqual([
      'Hand on BUD-4: File the reimbursements',
      'Hand on the “Spring term” dues record',
      'Hand on the “Trip deposit” dues record',
    ]);
    expect(handoverChecklist({ sections: [], work: [], dues: ['Primavera'] }, 'es')).toEqual([
      'Pasar el registro de cuotas «Primavera»',
    ]);
  });

  test('for the paying seat, a budget in use follows the dues records, by name only', () => {
    expect(
      handoverChecklist({
        sections: [],
        work: [],
        dues: ['Spring term'],
        budgets: ['Spring 2027'],
      }),
    ).toEqual(['Hand on the “Spring term” dues record', 'Hand on the “Spring 2027” budget']);
    expect(handoverChecklist({ sections: [], work: [], budgets: ['Primavera'] }, 'es')).toEqual([
      'Pasar el presupuesto «Primavera»',
    ]);
  });

  test('caps the open work and clips a long line', () => {
    const work = Array.from({ length: 50 }, (_, i) => ({ key: `W-${i}`, title: 'x'.repeat(300) }));
    const lines = handoverChecklist({ sections: [], work });
    expect(lines).toHaveLength(SEAT_HANDOVER_WORK_MAX);
    for (const line of lines) {
      expect(line.length).toBeLessThanOrEqual(SEAT_HANDOVER_LABEL_MAX);
      expect(line.endsWith('…')).toBe(true);
    }
  });
});

describe('the letter to the next holder', () => {
  test('has its title and three parts, in the writer’s language', () => {
    const letter = { wentWell: 'The budget.', stop: ' Late receipts. ', watch: 'The audit.' };
    expect(letterTitle('Treasurer')).toBe('Letter to the next Treasurer');
    expect(letterText('Treasurer', letter)).toBe(
      [
        '# Letter to the next Treasurer',
        '## What went well',
        'The budget.',
        '## What to stop',
        'Late receipts.',
        '## What to watch',
        'The audit.\n',
      ].join('\n\n'),
    );
    expect(letterTitle('Tesorería', 'es')).toBe('Carta para quien ocupe Tesorería después');
    expect(letterText('Tesorería', letter, 'es')).toContain('## Lo que fue bien');
  });
});

describe('who may do what', () => {
  const holders = { fromUserId: 'dana', toUserId: 'eli' };
  const as = (userId: string, role: 'OWNER' | 'ADMIN' | 'MEMBER' | 'GUEST', agent = false) => ({
    userId,
    role,
    agent,
  });

  test('admins and owners manage a handover; nobody else, and never an agent', () => {
    expect(mayManageHandover(as('o', 'OWNER'))).toBe(true);
    expect(mayManageHandover(as('a', 'ADMIN'))).toBe(true);
    expect(mayManageHandover(as('dana', 'MEMBER'))).toBe(false);
    expect(mayManageHandover(as('g', 'GUEST'))).toBe(false);
    expect(mayManageHandover(as('bot', 'ADMIN', true))).toBe(false);
  });

  test('the outgoing and incoming holders and admins tick; others, guests and agents do not', () => {
    expect(mayTickHandover(as('dana', 'MEMBER'), holders)).toBe(true);
    expect(mayTickHandover(as('eli', 'MEMBER'), holders)).toBe(true);
    expect(mayTickHandover(as('a', 'ADMIN'), holders)).toBe(true);
    expect(mayTickHandover(as('sam', 'MEMBER'), holders)).toBe(false);
    // A holder made a guest, an observer (a guest) and an agent never write.
    expect(mayTickHandover(as('dana', 'GUEST'), holders)).toBe(false);
    expect(mayTickHandover(as('eli', 'MEMBER', true), holders)).toBe(false);
    expect(mayTickHandover(as('sam', 'MEMBER'), { fromUserId: null, toUserId: null })).toBe(false);
  });
});

describe('the trail’s lines', () => {
  test('each step of a handover, by the seat’s name', () => {
    expect(describeEvent('handover.opened', { name: 'Treasurer' })).toBe(
      'opened the handover for Treasurer',
    );
    expect(
      describeEvent('handover.item_done', {
        name: 'Treasurer',
        label: 'Pass the keys',
        done: true,
      }),
    ).toBe('ticked “Pass the keys” in the handover for Treasurer');
    expect(
      describeEvent('handover.item_done', {
        name: 'Treasurer',
        label: 'Pass the keys',
        done: false,
      }),
    ).toBe('unticked “Pass the keys” in the handover for Treasurer');
    expect(describeEvent('handover.letter_written', { name: 'Treasurer' })).toBe(
      'wrote the letter to the next Treasurer',
    );
    expect(describeEvent('handover.completed', { name: 'Treasurer' })).toBe(
      'completed the handover for Treasurer',
    );
    expect(describeEvent('handover.cancelled', { name: 'Treasurer' })).toBe(
      'cancelled the handover for Treasurer',
    );
    expect(describeEvent('handover.updated', { name: 'Treasurer', removeAccess: true })).toBe(
      'set the handover for Treasurer to make the outgoing holder a guest at the end',
    );
    expect(describeEvent('handover.updated', { name: 'Treasurer', removeAccess: false })).toBe(
      'set the handover for Treasurer to keep the outgoing holder’s access',
    );
    expect(describeEvent('handover.retro_linked', { name: 'Treasurer' })).toBe(
      'linked a retrospective to the handover for Treasurer',
    );
    expect(describeEvent('handover.completed', { name: 'Tesorería' }, 'es')).toBe(
      'completó el traspaso de Tesorería',
    );
  });
});
