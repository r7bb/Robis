import { describe, expect, test } from 'bun:test';
import { filterMembers } from '@robis/web/lib/member-filter.ts';

const TEAM = [
  { name: 'Ada Lovelace', username: 'ada', title: 'Backend', bio: 'Queues and retries.' },
  { name: 'Zoë Park', username: 'zoe', title: 'Design lead', bio: null },
  { name: 'Ben Okafor', username: 'ben', title: null, bio: 'Designs onboarding.' },
];
const names = (query: string) => filterMembers(TEAM, query).map((m) => m.username);

describe('finding someone on the People page', () => {
  test('by name, username, title or bio, in either case', () => {
    expect(names('lovelace')).toEqual(['ada']);
    expect(names('@ben')).toEqual(['ben']);
    expect(names('BACKEND')).toEqual(['ada']);
    expect(names('retries')).toEqual(['ada']);
  });

  test('every word must fit; accents need not be typed', () => {
    expect(names('design')).toEqual(['zoe', 'ben']);
    expect(names('design lead')).toEqual(['zoe']);
    expect(names('zoe')).toEqual(['zoe']);
  });

  test('nothing typed is everyone; nothing that fits is no one', () => {
    expect(names('  ')).toEqual(['ada', 'zoe', 'ben']);
    expect(names('nobody')).toEqual([]);
  });
});
