import { describe, expect, test } from 'bun:test';
import { workspaceIdIn } from '@robis/shared';
import { healthLines, namesLine, shortId } from '@robis/web/features/courses/courses-model.ts';
import {
  coverage,
  defaultNames,
  movePerson,
  outsideSizes,
  teamsToMake,
} from '@robis/web/features/courses/form-teams-model.ts';
import { describeEvent } from '@robis/web/lib/audit-events.ts';

/** The pure pieces of courses above team workspaces. */

const ID = '0b7c9a52-3f4e-4d1a-9c2b-5e6f7a8b9c0d';

describe('the workspace a pasted address names', () => {
  test('an address, an id alone, or neither', () => {
    expect(workspaceIdIn(`https://robis.me/workspaces/${ID}/issues?x=1`)).toBe(ID);
    expect(workspaceIdIn(`  ${ID.toUpperCase()}  `)).toBe(ID);
    expect(workspaceIdIn('https://robis.me/workspaces/team-rocket')).toBeNull();
    expect(workspaceIdIn('')).toBeNull();
  });
});

describe('a course on screen', () => {
  test('names in the order sent, and an asked team by the end of its id', () => {
    expect(namesLine([{ name: 'Ines' }, { name: 'Cora' }])).toBe('Ines, Cora');
    expect(shortId(ID)).toBe('8b9c0d');
  });

  test('the team’s activity names the course', () => {
    expect(describeEvent('course.linked', { course: 'Studio' })).toBe(
      'put the team on the course Studio',
    );
    expect(describeEvent('course.unlinked', { course: 'Studio' })).toBe(
      'took the team off the course Studio',
    );
    expect(describeEvent('course.request_declined', { course: 'Studio' })).toBe(
      'said no to joining the course Studio',
    );
  });
});

describe('arranging proposed teams by hand', () => {
  const people = [
    { id: 'a', line: 2, name: 'Ada', email: 'a@x.edu', skills: ['design'], free: [9, 10] },
    { id: 'b', line: 3, name: 'Ben', email: 'b@x.edu', skills: ['code'], free: [10, 11] },
    { id: 'c', line: 4, name: 'Cy', email: 'c@x.edu', skills: [], free: [30] },
  ];

  test('a move takes someone out of one team and into another, places kept', () => {
    const teams = [['a', 'b'], ['c']];
    expect(movePerson(teams, 'c', 0)).toEqual([['a', 'b', 'c'], []]);
    expect(movePerson(teams, 'a', 1)).toEqual([['b'], ['c', 'a']]);
    // Nothing changed in place.
    expect(teams).toEqual([['a', 'b'], ['c']]);
  });

  test('teams made with their names, empty ones left out', () => {
    expect(defaultNames('Studio', 2)).toEqual(['Studio Team 1', 'Studio Team 2']);
    expect(teamsToMake([['a'], [], ['b']], ['One ', 'Two', 'Three'])).toEqual([
      { name: 'One', people: ['a'] },
      { name: 'Three', people: ['b'] },
    ]);
  });

  test('what a team covers, and who shares no hour', () => {
    expect(coverage(['a', 'b'], people)).toEqual({
      skills: ['code', 'design'],
      shared: [10],
      alone: 0,
      runs: [{ day: 0, from: 10, to: 11 }],
      size: 2,
    });
    expect(coverage(['a', 'c'], people).alone).toBe(2);
    expect(outsideSizes(2, { min: 3, max: 4 })).toBe(true);
    expect(outsideSizes(3, { min: 3, max: 4 })).toBe(false);
  });
});

describe('team health lines', () => {
  test('four lines in order, quiet with no date reads as never, the rest flagged as sent', () => {
    const day = '2027-03-01T09:00:00.000Z';
    expect(
      healthLines({
        checkin: { state: 'missed', on: day },
        charter: { state: 'agreed', on: day },
        board: { state: 'quiet', on: null },
        decisions: { state: 'quiet', on: day },
      }),
    ).toEqual([
      { key: 'teamHealth.checkin.missed', on: day, flagged: true },
      { key: 'teamHealth.charter.agreed', on: day, flagged: false },
      { key: 'teamHealth.board.never', on: null, flagged: true },
      { key: 'teamHealth.decisions.quiet', on: day, flagged: true },
    ]);
  });

  test('too few who said yes: one line, no signals', () => {
    const tooFew = { state: 'too_few', on: null } as const;
    expect(
      healthLines({ checkin: tooFew, charter: tooFew, board: tooFew, decisions: tooFew }),
    ).toEqual([{ key: 'teamHealth.tooFew', on: null, flagged: false }]);
  });
});
