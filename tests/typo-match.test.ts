import { describe, expect, test } from 'bun:test';
import { matchScore, rankCommands } from '@robis/web/lib/commands.ts';
import { nearWord, withinOneEdit } from '@robis/web/lib/typo-match.ts';

describe('one slip of the finger', () => {
  test('a letter swapped, missing, extra or wrong is one edit', () => {
    expect(withinOneEdit('calendar', 'calendra')).toBe(true);
    expect(withinOneEdit('calendar', 'calndar')).toBe(true);
    expect(withinOneEdit('calendar', 'callendar')).toBe(true);
    expect(withinOneEdit('calendar', 'calender')).toBe(true);
    expect(withinOneEdit('calendar', 'calendar')).toBe(true);
  });

  test('two slips, or a different word, is not', () => {
    expect(withinOneEdit('calendar', 'calnedra')).toBe(false);
    expect(withinOneEdit('insights', 'inbox')).toBe(false);
  });

  test('a word near one in the text, or near the start of one, is found', () => {
    expect(nearWord('go to calendar', 'calender')).toBe(true);
    expect(nearWord('go to calendar', 'calnd')).toBe(true);
    expect(nearWord('open insights', 'insihgts')).toBe(true);
  });

  test('short words must be typed right: four letters are too few to guess at', () => {
    expect(nearWord('go to feed', 'fed')).toBe(false);
    expect(nearWord('go to feed', 'fees')).toBe(false);
  });
});

describe('the palette forgives a typo, below every true match', () => {
  test('a misspelt word still finds its command', () => {
    expect(matchScore('Go to calendar', 'calender')).toBeGreaterThan(0);
    expect(matchScore('Open insights', 'insihgts')).toBeGreaterThan(0);
    expect(matchScore('Go to calendar', 'go calnedra')).toBe(0);
  });

  test('a command matching exactly ranks above one matching only with a typo', () => {
    const commands = [
      { id: 'near', title: 'Clear reminders', group: 'Actions' as const },
      { id: 'exact', title: 'Clean up labels', group: 'Actions' as const },
    ];
    expect(rankCommands(commands, 'clean').map((c) => c.id)).toEqual(['exact', 'near']);
  });
});
