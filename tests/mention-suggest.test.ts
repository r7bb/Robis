import { describe, expect, test } from 'bun:test';
import {
  activeHandle,
  insertHandle,
  matchingMembers,
} from '@robis/web/features/feed/mention-suggest-model.ts';

/**
 * Suggesting who to mention while writing: the @word the caret is in, the
 * members it could mean, and the text with the chosen one put in.
 */

const member = (username: string, name: string) => ({
  userId: username,
  username,
  name,
  kind: 'human' as const,
});
const TEAM = [
  member('sam', 'Sam Okafor'),
  member('samira', 'Samira Haddad'),
  member('alex', 'Alex Kim'),
];

describe('the handle being written', () => {
  test('an @word right before the caret, at the start or after a space', () => {
    expect(activeHandle('Thanks @sa', 10)).toEqual({ start: 7, query: 'sa' });
    expect(activeHandle('@', 1)).toEqual({ start: 0, query: '' });
    expect(activeHandle('Hi\n@al', 6)).toEqual({ start: 3, query: 'al' });
  });

  test('not inside an address, after the word ends, or before the caret moves into it', () => {
    expect(activeHandle('mail me@robis.test', 18)).toBeNull();
    expect(activeHandle('Thanks @sam ', 12)).toBeNull();
    expect(activeHandle('Thanks @sam and', 3)).toBeNull();
  });
});

describe('who it could mean', () => {
  test('by what they do here too, after anyone whose name or username fits', () => {
    const team = [
      { ...member('dana', 'Dana Design'), title: null },
      { ...member('lee', 'Lee Park'), title: 'Design lead' },
      { ...member('ola', 'Ola Ade'), title: 'Backend' },
    ];
    expect(matchingMembers(team, 'design', null).map((m) => m.username)).toEqual(['dana', 'lee']);
    expect(matchingMembers(team, 'back', null).map((m) => m.username)).toEqual(['ola']);
    expect(matchingMembers(team, 'lead', null).map((m) => m.username)).toEqual(['lee']);
  });

  test('by username or name, a few at most, never yourself', () => {
    expect(matchingMembers(TEAM, 'sa', 'alex').map((m) => m.username)).toEqual(['sam', 'samira']);
    expect(matchingMembers(TEAM, 'kim', null).map((m) => m.username)).toEqual(['alex']);
    expect(matchingMembers(TEAM, 'sam', 'sam').map((m) => m.username)).toEqual(['samira']);
    expect(matchingMembers(TEAM, '', null)).toHaveLength(3);
    expect(matchingMembers(TEAM, 'zz', null)).toEqual([]);
  });
});

describe('putting it in', () => {
  test('the @word replaced by the handle and a space, the caret after it', () => {
    expect(insertHandle('Thanks @sa for this', { start: 7, query: 'sa' }, 'samira')).toEqual({
      text: 'Thanks @samira for this',
      caret: 15,
    });
    expect(insertHandle('@', { start: 0, query: '' }, 'alex')).toEqual({
      text: '@alex ',
      caret: 6,
    });
  });
});
