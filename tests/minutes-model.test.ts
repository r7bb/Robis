import { describe, expect, test } from 'bun:test';
import {
  draftMinutes,
  lineDiff,
  type MinutesMotion,
  type MinutesRecord,
  type MinutesResolution,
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
  agendaItems: [],
  notes: 'The treasurer reported a balance of 420.',
  present: ['Ana Ruiz', 'Ben Ito', 'Cy Park'],
  apologies: [],
  absent: [],
  quorum: { votingSeats: 3, present: 3, needed: 2, met: true },
  motions: [motion({})],
  decisions: [{ key: 'DEC-4', title: 'Hold the spring fair on the lawn.' }],
  resolutions: [],
  ...over,
});

const quiet = (over: Partial<MinutesRecord> = {}) =>
  record({
    present: ['Ana Ruiz'],
    quorum: { votingSeats: 3, present: 1, needed: 2, met: false },
    motions: [],
    decisions: [],
    ...over,
  });

describe('the agenda in the minutes', () => {
  test('with no items, the text is exactly as it was before agenda items', () => {
    expect(draftMinutes(quiet(), 'en')).toBe(
      '# Minutes: Senate, 12 January\n\nDate: 12 January 2027 at 18:00\n\n## Attendance\n\nPresent: Ana Ruiz.\n\nQuorum: 1 of 3 voting seats present, 2 needed. Quorum was not met.\n\n## Agenda\n\n1. Spring fair\n2. Budget\n\n## Notes and reports\n\nThe treasurer reported a balance of 420.\n\n## Motions\n\nNo motions were moved.\n\n## Decisions\n\nNo decisions were recorded.\n',
    );
    expect(draftMinutes(quiet({ agenda: null }), 'es')).toBe(
      '# Actas: Senate, 12 January\n\nFecha: 12 de enero de 2027 a las 18:00\n\n## Asistencia\n\nPresentes: Ana Ruiz.\n\nQuórum: 1 de 3 cargos con voto presentes, se necesitan 2. No hubo quórum.\n\n## Orden del día\n\nNo se fijó un orden del día.\n\n## Notas e informes\n\nThe treasurer reported a balance of 420.\n\n## Mociones\n\nNo se presentaron mociones.\n\n## Decisiones\n\nNo se registraron decisiones.\n',
    );
  });

  const items: MinutesRecord['agendaItems'] = [
    { title: 'Budget for 2027', purpose: 'decision', minutes: 20, presenter: 'Ana Ruiz' },
    { title: 'Spring fair', purpose: 'discussion', minutes: 1, presenter: null },
    { title: 'Treasurer’s report', purpose: 'information', minutes: null, presenter: 'Ben Ito' },
  ];

  test('keeps the agenda as written, then numbers the items, in English', () => {
    expect(
      draftMinutes(quiet({ agenda: 'Papers went out on Monday.', agendaItems: items }), 'en'),
    ).toContain(
      '## Agenda\n\nPapers went out on Monday.\n\n1. Budget for 2027 (For decision, 20 minutes, presented by Ana Ruiz)\n2. Spring fair (For discussion, 1 minute)\n3. Treasurer’s report (For information, presented by Ben Ito)\n\n## Notes and reports',
    );
  });

  test('in Spanish for a drafter who reads Spanish', () => {
    expect(
      draftMinutes(quiet({ agenda: 'Papers went out on Monday.', agendaItems: items }), 'es'),
    ).toContain(
      '## Orden del día\n\nPapers went out on Monday.\n\n1. Budget for 2027 (Para decidir, 20 minutos, lo presenta Ana Ruiz)\n2. Spring fair (Para debatir, 1 minuto)\n3. Treasurer’s report (Para informar, lo presenta Ben Ito)\n\n## Notas e informes',
    );
  });

  test('with no written agenda, the items alone; an item with neither minutes nor presenter shows its purpose', () => {
    const text = draftMinutes(
      quiet({
        agenda: '   ',
        agendaItems: [
          {
            title: '  Any other\nbusiness ',
            purpose: 'discussion',
            minutes: null,
            presenter: null,
          },
        ],
      }),
      'en',
    );
    expect(text).toContain(
      '## Agenda\n\n1. Any other business (For discussion)\n\n## Notes and reports',
    );
    expect(text).not.toContain('No agenda was set.');
  });
});

describe('an agenda run in the meeting', () => {
  const run: MinutesRecord['agendaItems'] = [
    {
      title: 'Budget for 2027',
      purpose: 'decision',
      minutes: 20,
      presenter: 'Ana Ruiz',
      tookMinutes: 24,
    },
    { title: 'Spring fair', purpose: 'discussion', minutes: null, presenter: null, tookMinutes: 1 },
    { title: 'Apologies', purpose: 'information', minutes: 2, presenter: null, tookMinutes: 0 },
    {
      title: 'Any other business',
      purpose: 'discussion',
      minutes: 5,
      presenter: null,
      tookMinutes: null,
    },
  ];

  test('each item run says what it took; one never run reads as planned', () => {
    expect(draftMinutes(quiet({ agenda: null, agendaItems: run }), 'en')).toContain(
      '## Agenda\n\n1. Budget for 2027 (For decision, 20 minutes, presented by Ana Ruiz; took 24 minutes)\n2. Spring fair (For discussion; took 1 minute)\n3. Apologies (For information, 2 minutes; took under a minute)\n4. Any other business (For discussion, 5 minutes)\n\n## Notes and reports',
    );
  });

  test('in Spanish for a drafter who reads Spanish', () => {
    expect(draftMinutes(quiet({ agenda: null, agendaItems: run }), 'es')).toContain(
      '## Orden del día\n\n1. Budget for 2027 (Para decidir, 20 minutos, lo presenta Ana Ruiz; duró 24 minutos)\n2. Spring fair (Para debatir; duró 1 minuto)\n3. Apologies (Para informar, 2 minutos; duró menos de un minuto)\n4. Any other business (Para debatir, 5 minutos)\n\n## Notas e informes',
    );
  });
});

describe('written resolutions since the last meeting', () => {
  const counts = (over: Partial<MinutesResolution['counts']> = {}) => ({
    agree: 0,
    disagree: 0,
    abstain: 0,
    declared: 0,
    seats: 3,
    ...over,
  });
  const resolved: MinutesResolution[] = [
    {
      text: 'Approve the 2027 budget',
      state: 'passed',
      closedAt: '2027-01-05T10:00:00.000Z',
      rule: 'unanimous',
      counts: counts({ agree: 3 }),
    },
    {
      text: 'Buy a new kettle\nfor the hall',
      state: 'passed',
      closedAt: '2027-01-08T10:00:00.000Z',
      rule: 'majority',
      counts: counts({ agree: 3, disagree: 1, abstain: 1, seats: 5 }),
    },
    {
      text: 'Rename the hall',
      state: 'failed',
      closedAt: '2027-01-09T10:00:00.000Z',
      rule: 'unanimous',
      counts: counts({ agree: 2, abstain: 1 }),
    },
    {
      text: 'Paint the fence',
      state: 'lapsed',
      closedAt: '2027-01-10T10:00:00.000Z',
      rule: 'majority',
      counts: counts({ agree: 1, declared: 1 }),
    },
  ];

  test('come after the decisions, each quoted with how and when it ended and the count', () => {
    expect(draftMinutes(quiet({ resolutions: resolved }), 'en')).toEndWith(
      '## Decisions\n\nNo decisions were recorded.\n\n## Written resolutions since the last meeting\n\n### 1.\n\n> Approve the 2027 budget\n\n- Passed unanimously in writing on 5 January 2027: 3 agree (3 voting seats).\n\n### 2.\n\n> Buy a new kettle\n> for the hall\n\n- Passed by majority in writing on 8 January 2027: 3 agree, 1 disagree, 1 abstaining (5 voting seats).\n\n### 3.\n\n> Rename the hall\n\n- Failed in writing on 9 January 2027, needing every seat: 2 agree, 1 abstaining (3 voting seats).\n\n### 4.\n\n> Paint the fence\n\n- Lapsed on 10 January 2027 without the answers it needed: 1 agree, 1 declared an interest and did not answer (3 voting seats).\n',
    );
  });

  test('in Spanish for a drafter who reads Spanish', () => {
    expect(draftMinutes(quiet({ resolutions: resolved }), 'es')).toEndWith(
      '## Decisiones\n\nNo se registraron decisiones.\n\n## Resoluciones escritas desde la última reunión\n\n### 1.\n\n> Approve the 2027 budget\n\n- Aprobada por unanimidad por escrito el 5 de enero de 2027: 3 a favor (3 cargos con voto).\n\n### 2.\n\n> Buy a new kettle\n> for the hall\n\n- Aprobada por mayoría por escrito el 8 de enero de 2027: 3 a favor, 1 en contra, 1 abstención (5 cargos con voto).\n\n### 3.\n\n> Rename the hall\n\n- Rechazada por escrito el 9 de enero de 2027; necesitaba todos los cargos: 2 a favor, 1 abstención (3 cargos con voto).\n\n### 4.\n\n> Paint the fence\n\n- Caducó el 10 de enero de 2027 sin las respuestas que necesitaba: 1 a favor, 1 con interés declarado, sin responder (3 cargos con voto).\n',
    );
  });

  test('are dated on the day where the meeting was held', () => {
    const late: MinutesResolution = { ...resolved[0]!, closedAt: '2027-01-05T23:30:00.000Z' };
    expect(draftMinutes(quiet({ resolutions: [late] }), 'en')).toContain('on 5 January 2027:');
    expect(draftMinutes(quiet({ timeZone: 'Asia/Tokyo', resolutions: [late] }), 'en')).toContain(
      'on 6 January 2027:',
    );
  });

  test('with none, the part is absent and the text ends at the decisions', () => {
    const text = draftMinutes(record({ resolutions: [] }), 'en');
    expect(text).not.toContain('Written resolutions');
    expect(text).toEndWith('## Decisions\n\n- DEC-4: Hold the spring fair on the lawn.\n');
    expect(draftMinutes(record({ resolutions: [] }), 'es')).not.toContain('Resoluciones escritas');
  });
});

describe('apologies and absences', () => {
  const missed = () => quiet({ apologies: ['Ben Ito', 'Dee O’Hara'], absent: ['Cy Park'] });

  test.each([
    [
      'en',
      'Present: Ana Ruiz.\n\nApologies: Ben Ito, Dee O’Hara.\n\nAbsent: Cy Park.\n\nQuorum: 1 of 3',
    ],
    [
      'es',
      'Presentes: Ana Ruiz.\n\nExcusaron su asistencia: Ben Ito, Dee O’Hara.\n\nAusentes: Cy Park.\n\nQuórum: 1 de 3',
    ],
  ] as const)('follow the present, each on its own line, in %s', (locale, lines) => {
    expect(draftMinutes(missed(), locale)).toContain(lines);
  });

  test('either is left out when empty', () => {
    expect(draftMinutes(quiet({ absent: ['Cy Park'] }), 'en')).toContain(
      'Present: Ana Ruiz.\n\nAbsent: Cy Park.\n\nQuorum:',
    );
    expect(draftMinutes(quiet({ apologies: ['Ben Ito'] }), 'es')).toContain(
      'Presentes: Ana Ruiz.\n\nExcusaron su asistencia: Ben Ito.\n\nQuórum:',
    );
    for (const locale of ['en', 'es'] as const) {
      const text = draftMinutes(quiet(), locale);
      for (const word of ['Apologies', 'Absent', 'Excusaron', 'Ausentes']) {
        expect(text).not.toContain(word);
      }
    }
  });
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
