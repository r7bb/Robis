import { describe, expect, test } from 'bun:test';
import { localTimeLine } from '@robis/web/lib/local-time.ts';
import { factsOf, personTitle } from '@robis/web/lib/person-title.ts';

const NOW = new Date('2026-12-11T15:00:00Z');

describe('the words on a name when it is pointed at', () => {
  test('what they do, their bio and their local time, a line each', () => {
    expect(
      personTitle('Rohit', { title: 'Founder', bio: 'Builds Robis.', zone: 'Europe/London' }, NOW),
    ).toBe(`Rohit · Founder\nBuilds Robis.\n${localTimeLine('Europe/London', NOW)}`);
  });

  test('only what there is', () => {
    expect(personTitle('Mia', { bio: 'Design.' }, NOW)).toBe('Mia\nDesign.');
    expect(personTitle('Mia', { title: 'Design lead' }, NOW)).toBe('Mia · Design lead');
  });

  test('their pronouns beside their name, when they gave them', () => {
    expect(personTitle('Rohit', { pronouns: 'he/him', title: 'Founder' }, NOW)).toBe(
      'Rohit (he/him) · Founder',
    );
    expect(personTitle('Mia', { pronouns: 'she/her' }, NOW)).toBe('Mia (she/her)');
  });

  test('nothing more than the name: no tooltip at all', () => {
    expect(personTitle('John', {}, NOW)).toBeUndefined();
    expect(personTitle('John', { bio: '  ', title: null, zone: null }, NOW)).toBeUndefined();
  });

  test('a long bio is cut with an ellipsis', () => {
    const shown = personTitle('Alex', { bio: 'x'.repeat(200) }, NOW)!;
    expect(shown.split('\n')[1]).toBe(`${'x'.repeat(119)}…`);
  });
});

describe('factsOf', () => {
  test('a member’s profile becomes what their name says', () => {
    expect(
      factsOf({ title: 'Founder', pronouns: 'he/him', bio: 'Builds Robis', localTimeZone: 'UTC' }),
    ).toEqual({ title: 'Founder', pronouns: 'he/him', bio: 'Builds Robis', zone: 'UTC' });
  });

  test('someone no longer listed says nothing more', () => {
    expect(factsOf(undefined)).toEqual({});
    expect(personTitle('Someone', factsOf(undefined), NOW)).toBeUndefined();
  });
});
