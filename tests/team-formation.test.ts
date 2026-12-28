import { describe, expect, test } from 'bun:test';
import {
  type Candidate,
  formTeams,
  hourRuns,
  parseFree,
  parseRoster,
  ROSTER_MAX,
  teamCount,
  teamSummary,
} from '@robis/shared';

/**
 * Forming course teams: reading a roster, every bad line reported by its
 * number; and the formation itself, within the sizes, spreading skills,
 * keeping free hours together, never leaving someone alone with no shared
 * hour when it can be helped, the same every time, and reading nothing of
 * a person but their skills and free hours.
 */

const free = (text: string) => parseFree(text) ?? [];
const person = (id: string, skills: string[], hours = ''): Candidate => ({
  id,
  skills,
  free: free(hours),
});

describe('reading a roster', () => {
  test('names, addresses, skills and free times, with any other column left unread', () => {
    const roster = parseRoster(
      [
        'Name,Email,Skills,Free,Gender',
        'Ada Lovelace,ADA@example.edu,Design; Python;design,Mon 9-12;wed 14-16,F',
        '"Hopper, Grace",grace@example.edu,,,',
        '',
        'Alan,alan@example.edu,maths,Friday 17-18,M',
      ].join('\r\n'),
    );
    expect(roster.problems).toEqual([]);
    expect(roster.ignored).toEqual(['Gender']);
    expect(roster.people).toEqual([
      {
        line: 2,
        name: 'Ada Lovelace',
        email: 'ada@example.edu',
        skills: ['design', 'python'],
        free: [9, 10, 11, 2 * 24 + 14, 2 * 24 + 15],
      },
      { line: 3, name: 'Hopper, Grace', email: 'grace@example.edu', skills: [], free: [] },
      { line: 5, name: 'Alan', email: 'alan@example.edu', skills: ['maths'], free: [4 * 24 + 17] },
    ]);
    // Nothing of the column it did not read is kept anywhere.
    expect(JSON.stringify(roster.people)).not.toContain('"F"');
  });

  test('every bad line is reported by its number', () => {
    const roster = parseRoster(
      [
        'name,email,skills,free',
        ',nobody@example.edu,,',
        'Bad Address,not-an-address,,',
        'Ada,ada@example.edu,,',
        'Ada Again,ADA@example.edu,,',
        'Late,late@example.edu,,Mon 18-9',
        'Odd Day,odd@example.edu,,Someday 9-10',
        `Too Many,many@example.edu,${Array.from({ length: 13 }, (_, i) => `s${i}`).join(';')},`,
        '"Unclosed,u@example.edu,,',
        `${'x'.repeat(121)},long@example.edu,,`,
      ].join('\n'),
    );
    expect(roster.problems).toEqual([
      { line: 2, problem: 'missing_name' },
      { line: 3, problem: 'bad_email' },
      { line: 5, problem: 'duplicate_email' },
      { line: 6, problem: 'bad_free' },
      { line: 7, problem: 'bad_free' },
      { line: 8, problem: 'too_many_skills' },
      { line: 9, problem: 'bad_quotes' },
      { line: 10, problem: 'name_too_long' },
    ]);
    expect(roster.people.map((one) => one.name)).toEqual(['Ada']);
  });

  test('a roster without its header columns, or too big, is refused as a whole', () => {
    expect(parseRoster('').problems).toEqual([{ line: 1, problem: 'no_header' }]);
    expect(parseRoster('\nfull name,address\nAda,ada@x.edu').problems).toEqual([
      { line: 2, problem: 'no_name_column' },
      { line: 2, problem: 'no_email_column' },
    ]);
    const lines = Array.from({ length: ROSTER_MAX + 1 }, (_, i) => `P${i},p${i}@example.edu`);
    const big = parseRoster(['name,email', ...lines].join('\n'));
    expect(big.problems).toEqual([{ line: ROSTER_MAX + 2, problem: 'too_many_people' }]);
  });

  test('free times read as hours of the week, and show back as runs', () => {
    expect(parseFree('Sun 22-24')).toEqual([6 * 24 + 22, 6 * 24 + 23]);
    expect(parseFree('Mon 9-25')).toBeNull();
    expect(parseFree('Mon 9')).toBeNull();
    expect(hourRuns(free('Mon 9-11; Mon 11-12; Tue 0-1'))).toEqual([
      { day: 0, from: 9, to: 12 },
      { day: 1, from: 0, to: 1 },
    ]);
  });
});

describe('how many teams', () => {
  test('as few as keep every team within the sizes, or none when none can', () => {
    expect(teamCount(10, 4, 5)).toBe(2);
    expect(teamCount(13, 4, 5)).toBe(3);
    expect(teamCount(11, 4, 5)).toBeNull();
    expect(teamCount(7, 4, 5)).toBeNull();
    expect(teamCount(3, 4, 5)).toBeNull();
    expect(teamCount(4, 4, 5)).toBe(1);
    expect(teamCount(0, 2, 3)).toBeNull();
  });
});

describe('forming teams', () => {
  test('every team within the sizes, and everyone in exactly one', () => {
    for (const [people, min, max] of [
      [10, 4, 5],
      [23, 3, 4],
      [37, 4, 6],
      [12, 2, 2],
    ] as const) {
      const candidates = Array.from({ length: people }, (_, i) => person(`p${i}`, [`s${i % 5}`]));
      const formed = formTeams(candidates, { min, max });
      if (!formed.ok) throw new Error('expected teams');
      for (const team of formed.teams) {
        expect(team.length).toBeGreaterThanOrEqual(min);
        expect(team.length).toBeLessThanOrEqual(max);
      }
      expect(formed.teams.flat().sort()).toEqual(candidates.map((one) => one.id).sort());
    }
    expect(formTeams([person('a', [])], { min: 2, max: 3 })).toEqual({
      ok: false,
      reason: 'sizes',
    });
    expect(formTeams([], { min: 2, max: 3 })).toEqual({ ok: false, reason: 'empty' });
  });

  test('skills spread so each team covers as many as it can', () => {
    const skills = ['design', 'code', 'writing', 'testing'];
    const candidates = skills.flatMap((skill) => [
      person(`${skill}-1`, [skill]),
      person(`${skill}-2`, [skill]),
    ]);
    const formed = formTeams(candidates, { min: 4, max: 4 });
    if (!formed.ok) throw new Error('expected teams');
    for (const team of formed.teams) {
      const members = candidates.filter((one) => team.includes(one.id));
      expect(teamSummary(members).skills).toEqual([...skills].sort());
    }
  });

  test('free hours kept together, the whole team sharing as many as can be', () => {
    const candidates = [
      person('m1', [], 'Mon 9-12'),
      person('f1', [], 'Fri 17-20'),
      person('m2', [], 'Mon 9-12'),
      person('f2', [], 'Fri 17-20'),
      person('m3', [], 'Mon 10-12'),
      person('f3', [], 'Fri 18-20'),
    ];
    const formed = formTeams(candidates, { min: 3, max: 3 });
    if (!formed.ok) throw new Error('expected teams');
    expect(formed.teams.map((team) => [...team].sort())).toEqual([
      ['m1', 'm2', 'm3'],
      ['f1', 'f2', 'f3'],
    ]);
    const monday = teamSummary(candidates.filter((one) => one.id.startsWith('m')));
    expect(monday).toMatchObject({ shared: free('Mon 10-12'), alone: 0 });
  });

  test('nobody alone with no shared hour when it can be helped, even over skills', () => {
    // Spreading skills would pair each Monday person with a Tuesday one,
    // and leave all four sharing no hour with their teammate.
    const candidates = [
      person('a', ['x'], 'Mon 9-10'),
      person('c', ['y'], 'Tue 9-10'),
      person('b', ['x'], 'Mon 9-10'),
      person('d', ['y'], 'Tue 9-10'),
    ];
    const formed = formTeams(candidates, { min: 2, max: 2 });
    if (!formed.ok) throw new Error('expected teams');
    expect(formed.teams.map((team) => [...team].sort()).sort()).toEqual([
      ['a', 'b'],
      ['c', 'd'],
    ]);
  });

  test('the same people and sizes give the same teams every time', () => {
    const candidates = Array.from({ length: 40 }, (_, i) =>
      person(
        `p${i}`,
        [`s${i % 7}`, `t${i % 3}`],
        `${['Mon', 'Tue', 'Wed'][i % 3]} ${8 + (i % 5)}-${12 + (i % 4)}`,
      ),
    );
    const first = formTeams(candidates, { min: 4, max: 5 });
    const again = formTeams(
      candidates.map((one) => ({ ...one })),
      { min: 4, max: 5 },
    );
    expect(again).toEqual(first);
  });

  test('reads nothing of a person but their id, skills and free hours', () => {
    const read = new Set<string>();
    const watched = Array.from({ length: 9 }, (_, i) => {
      const record = {
        id: `p${i}`,
        skills: [`s${i % 3}`],
        free: free(i % 2 ? 'Mon 9-11' : 'Tue 9-11'),
        name: `Person ${i}`,
        email: `p${i}@example.edu`,
        gender: i % 2 ? 'f' : 'm',
        race: 'withheld',
      };
      return new Proxy(record, {
        get(target, key, receiver) {
          read.add(String(key));
          return Reflect.get(target, key, receiver);
        },
      });
    });
    const formed = formTeams(watched, { min: 3, max: 3 });
    expect(formed.ok).toBe(true);
    expect([...read].sort()).toEqual(['free', 'id', 'skills']);
  });

  test('a full roster forms in good time', () => {
    const candidates = Array.from({ length: 400 }, (_, i) =>
      person(
        `p${i}`,
        [`s${i % 11}`, `t${i % 13}`],
        `${['Mon', 'Wed', 'Fri'][i % 3]} ${9 + (i % 6)}-${15 + (i % 5)}`,
      ),
    );
    const started = performance.now();
    const formed = formTeams(candidates, { min: 4, max: 5 });
    expect(formed.ok).toBe(true);
    expect(performance.now() - started).toBeLessThan(4_000);
  });
});
