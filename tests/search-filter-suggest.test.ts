import { describe, expect, test } from 'bun:test';
import {
  activeFilterWord,
  type FilterChoice,
  insertFilterValue,
  matchingChoices,
} from '@robis/web/features/search/filter-suggest-model.ts';

/**
 * The search box suggests what a filter names while it is typed: people
 * after `from:@` and `assignee:@`, rooms after `in:#`, boards after `on:`.
 */

describe('which filter word the caret is in', () => {
  test('a person, a room or a board, and what is typed so far', () => {
    expect(activeFilterWord('deploy from:@an', 15)).toEqual({
      name: 'from',
      of: 'person',
      start: 7,
      query: 'an',
    });
    expect(activeFilterWord('assignee:', 9)).toMatchObject({ of: 'person', query: '' });
    expect(activeFilterWord('in:#op', 6)).toMatchObject({ name: 'in', of: 'room', query: 'op' });
    expect(activeFilterWord('x on:W', 6)).toMatchObject({ name: 'on', of: 'board', query: 'W' });
  });

  test('only at the start of a word, and only up to the caret', () => {
    expect(activeFilterWord('login:@an', 9)).toBeNull();
    expect(activeFilterWord('from:@ana done', 14)).toBeNull();
    expect(activeFilterWord('is:op', 5)).toBeNull();
    expect(activeFilterWord('from:@ana done', 9)).toMatchObject({ query: 'ana' });
  });
});

describe('what it could mean', () => {
  const people: FilterChoice[] = [
    { id: 'me', value: 'me', label: 'Me' },
    { id: '1', value: 'ana.l', label: 'Ana López' },
    { id: '2', value: 'sam', label: 'Samuel Okafor' },
  ];

  test('by value or any word of the label', () => {
    expect(matchingChoices(people, 'lóp').map((c) => c.id)).toEqual(['1']);
    expect(matchingChoices(people, 'SA').map((c) => c.id)).toEqual(['2']);
    expect(matchingChoices(people, '').map((c) => c.id)).toEqual(['me', '1', '2']);
  });

  test('at most six', () => {
    const many = Array.from({ length: 10 }, (_, n) => ({ id: `${n}`, value: `r${n}`, label: '' }));
    expect(matchingChoices(many, 'r')).toHaveLength(6);
  });
});

describe('putting it in', () => {
  test('writes the filter out in full, a space after, the caret past it', () => {
    const word = activeFilterWord('deploy from:an', 14)!;
    expect(insertFilterValue('deploy from:an', word, 'ana.l')).toEqual({
      text: 'deploy from:@ana.l ',
      caret: 19,
    });
    const room = activeFilterWord('in:op deploy', 5)!;
    expect(insertFilterValue('in:op deploy', room, 'ops')).toEqual({
      text: 'in:#ops deploy',
      caret: 8,
    });
    const board = activeFilterWord('on:w', 4)!;
    expect(insertFilterValue('on:w', board, 'WEB').text).toBe('on:WEB ');
    const me = activeFilterWord('assignee:@m', 11)!;
    expect(insertFilterValue('assignee:@m', me, 'me').text).toBe('assignee:me ');
  });
});
