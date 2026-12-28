import { describe, expect, test } from 'bun:test';
import { workspaceIdIn } from '@robis/shared';
import { namesLine, shortId } from '@robis/web/features/courses/courses-model.ts';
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
