import { describe, expect, test } from 'bun:test';
import {
  draftMinutes,
  lineDiff,
  type MinutesMotion,
  type MinutesRecord,
  minutesMotionText,
  minutesReadOnly,
  minutesStatement,
  minutesTitle,
} from '@robis/shared';

/**
 * The minutes Robis drafts from a meeting (O5), without a database: what
 * the Markdown holds, in English and in Spanish, and what it never holds,
 * a secret ballot's choices or a breakdown of fewer than three votes.
 */

const seat = (seatName: string, name: string) => ({ seatName, name });

const motion = (over: Partial<MinutesMotion>): MinutesMotion => ({
  text: 'Hold the spring fair on the lawn.',
  originalText: 'Hold the spring fair on the lawn.',
  amendment: false,
  movedBy: seat('President', 'Ana Ruiz'),
  secondedBy: seat('Treasurer', 'Ben Ito'),
  state: 'adopted',
  method: 'voice',
  result: { adopted: true, totals: { yes: 3, no: 1, abstain: 0 } },
  rollCall: null,
  declared: [],
  ...over,
});

const record = (over: Partial<MinutesRecord> = {}): MinutesRecord => ({
  title: 'Senate, 12 January',
  startsAt: '2027-01-12T18:00:00.000Z',
  timeZone: 'Europe/London',
  agenda: '1. Spring fair\n2. Budget',
  notes: 'The treasurer reported a balance of 420.',
  present: ['Ana Ruiz', 'Ben Ito', 'Cy Park'],
  quorum: { votingSeats: 3, present: 3, needed: 2, met: true },
  motions: [motion({})],
  decisions: [{ key: 'DEC-4', title: 'Hold the spring fair on the lawn.' }],
  ...over,
});

describe('a drafted record', () => {
  test('holds the date, attendance and quorum, agenda, notes, motions and decisions', () => {
    const text = draftMinutes(record(), 'en');
    expect(text).toStartWith('# Minutes: Senate, 12 January\n');
    expect(text).toContain('Date: 12 January 2027 at 18:00');
    expect(text).toContain('Present: Ana Ruiz, Ben Ito, Cy Park.');
    expect(text).toContain('Quorum: 3 of 3 voting seats present, 2 needed. Quorum was met.');
    expect(text).toContain('## Agenda\n\n1. Spring fair\n2. Budget');
    expect(text).toContain('The treasurer reported a balance of 420.');
    expect(text).toContain('> Hold the spring fair on the lawn.');
    expect(text).toContain('Moved by President (Ana Ruiz); seconded by Treasurer (Ben Ito).');
    expect(text).toContain('Voted on by voice vote: adopted. 3 yes, 1 no, 0 abstaining.');
    expect(text).toContain('- DEC-4: Hold the spring fair on the lawn.');
  });

  test('in Spanish for a drafter who reads Spanish', () => {
    const text = draftMinutes(record(), 'es');
    expect(text).toStartWith('# Actas: Senate, 12 January\n');
    expect(text).toContain('Presentes: Ana Ruiz, Ben Ito, Cy Park.');
    expect(text).toContain('## Orden del día');
    expect(text).toContain('Presentada por President (Ana Ruiz); apoyada por Treasurer (Ben Ito).');
    expect(text).toContain('3 a favor, 1 en contra, 0 abstenciones.');
    expect(text).not.toContain('Moved by');
  });

  test('says plainly when nothing was set, taken or moved', () => {
    const text = draftMinutes(
      record({
        agenda: null,
        notes: '',
        present: [],
        quorum: { votingSeats: 0, present: 0, needed: 1, met: false },
        motions: [],
        decisions: [],
      }),
      'en',
    );
    expect(text).toContain('No one was marked present.');
    expect(text).toContain('No agenda was set.');
    expect(text).toContain('No notes were taken.');
    expect(text).toContain('No motions were moved.');
    expect(text).toContain('No decisions were recorded.');
  });

  test('numbers main motions and files an amendment under the motion it amends', () => {
    const text = draftMinutes(
      record({
        motions: [
          motion({ text: 'Hold the fair in May.', originalText: 'Hold the fair in April.' }),
          motion({ amendment: true, text: 'Hold the fair in May.', originalText: 'x' }),
          motion({ text: 'Buy a tent.', state: 'withdrawn', method: null, result: null }),
          motion({ text: 'Paint the hall.', state: 'debating', method: null, result: null }),
        ],
      }),
      'en',
    );
    expect(text).toContain('### 1.');
    expect(text).toContain('### Amendment to motion 1');
    expect(text).toContain('### 2.');
    expect(text).toContain('As amended; first moved as: Hold the fair in April.');
    expect(text).toContain('- Withdrawn.');
    expect(text).toContain('- Not voted on.');
  });

  test('a roll call names each seat’s vote', () => {
    const text = draftMinutes(
      record({
        motions: [
          motion({
            method: 'roll_call',
            result: { adopted: true, totals: { yes: 1, no: 1, abstain: 0 } },
            rollCall: [
              { seatName: 'President', vote: 'yes' },
              { seatName: 'Treasurer', vote: 'no' },
            ],
          }),
        ],
      }),
      'en',
    );
    // A roll call shows its numbers however few: naming the votes is what it is for.
    expect(text).toContain('Voted on by roll call: adopted. 1 yes, 1 no, 0 abstaining.');
    expect(text).toContain('President: yes; Treasurer: no.');
  });

  test('names the seats that declared an interest after the outcome, in English and Spanish', () => {
    const declared = record({
      motions: [motion({ declared: ['Secretary', 'Treasurer'] })],
    });
    expect(draftMinutes(declared, 'en')).toContain(
      '- Voted on by voice vote: adopted. 3 yes, 1 no, 0 abstaining.\n- Declared an interest and did not vote: Secretary, Treasurer.',
    );
    expect(draftMinutes(declared, 'es')).toContain(
      '- Declaración de interés, sin voto: Secretary, Treasurer.',
    );
    // No line when nobody declared.
    expect(draftMinutes(record(), 'en')).not.toContain('Declared an interest');
  });
});

describe('a secret ballot in the minutes', () => {
  test('with fewer than three votes shows the outcome alone, even if handed totals', () => {
    const text = draftMinutes(
      record({
        motions: [
          motion({
            method: 'secret',
            result: { adopted: true, totals: { yes: 2, no: 0, abstain: 0 } },
          }),
        ],
      }),
      'en',
    );
    expect(text).toContain(
      'Voted on by secret ballot: adopted. Too few votes to show a breakdown.',
    );
    expect(text).not.toContain('2 yes');
    expect(text).not.toMatch(/President: (yes|no)/);
  });

  test('with three or more shows totals and never who chose what', () => {
    const text = draftMinutes(
      record({
        motions: [
          motion({
            method: 'secret',
            result: { adopted: false, totals: { yes: 1, no: 2, abstain: 0 } },
            // Never sent for a secret ballot; ignored here if it were.
            rollCall: [{ seatName: 'President', vote: 'yes' }],
          }),
        ],
      }),
      'en',
    );
    expect(text).toContain('Voted on by secret ballot: failed. 1 yes, 2 no, 0 abstaining.');
    expect(text).not.toContain('President: yes');
  });
});

describe('titles and the signed statement', () => {
  test('a title is cut to fit a document’s', () => {
    expect(minutesTitle('A'.repeat(300), 'en')).toHaveLength(200);
    expect(minutesTitle('Senate', 'es')).toBe('Actas: Senate');
  });

  test('the statement names the minutes, the version, the hash and when, line by line', () => {
    expect(
      minutesStatement({
        minutesId: 'm-1',
        version: 2,
        contentHash: 'ab'.repeat(32),
        approvedAt: '2027-01-19T18:30:00.000Z',
      }),
    ).toBe(`robis-minutes-v1\nm-1\n2\n${'ab'.repeat(32)}\n2027-01-19T18:30:00.000Z`);
  });
});

describe('a motion about minutes, and what a correction changes (review H1)', () => {
  const hash = 'ab'.repeat(32);

  test('Robis writes the words, naming the start of the hash, in English and Spanish', () => {
    expect(minutesMotionText('approve', 'Senate, 12 January', hash, 'en')).toBe(
      `That the minutes of Senate, 12 January, as submitted (SHA-256 ${hash.slice(0, 16)}), be approved.`,
    );
    expect(minutesMotionText('correct', 'Senado', hash, 'es')).toBe(
      `Que se corrijan las actas de Senado para que digan lo expuesto en esta moción (SHA-256 ${hash.slice(0, 16)}).`,
    );
  });

  test('submitted and approved minutes are read only; a draft is not', () => {
    expect([
      minutesReadOnly('draft'),
      minutesReadOnly('submitted'),
      minutesReadOnly('approved'),
    ]).toEqual([false, true, true]);
  });

  test('a line diff keeps the shared lines and marks what is taken out and put in', () => {
    const before = ['# Minutes', 'Present: Ana', 'No notes were taken.', 'Close.'].join('\n');
    const after = [
      '# Minutes',
      'Present: Ana, Ben',
      'No notes were taken.',
      'Close.',
      'Signed.',
    ].join('\n');
    expect(lineDiff(before, after)).toEqual([
      { kind: 'same', line: '# Minutes' },
      { kind: 'removed', line: 'Present: Ana' },
      { kind: 'added', line: 'Present: Ana, Ben' },
      { kind: 'same', line: 'No notes were taken.' },
      { kind: 'same', line: 'Close.' },
      { kind: 'added', line: 'Signed.' },
    ]);
    expect(lineDiff('same', 'same')).toEqual([{ kind: 'same', line: 'same' }]);
  });

  test('lines moved about the middle keep the longest run in common', () => {
    const diff = lineDiff(['a', 'b', 'c', 'd'].join('\n'), ['a', 'c', 'b', 'd'].join('\n'));
    const kept = diff.filter((line) => line.kind === 'same').map((line) => line.line);
    expect(kept).toHaveLength(3);
    expect([kept[0], kept[2]]).toEqual(['a', 'd']);
    expect(diff.filter((line) => line.kind !== 'same')).toHaveLength(2);
  });
});
