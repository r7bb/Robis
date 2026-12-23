import { describe, expect, test } from 'bun:test';
import {
  CALENDAR_SHORTCUTS,
  pageShortcutsFor,
  weekStepFor,
} from '@robis/web/features/calendar/calendar-keys.ts';
import { meetingStepOf } from '@robis/web/features/calendar/meeting-keys.ts';

const press = (key: string, over: Partial<Parameters<typeof weekStepFor>[0]> = {}) =>
  weekStepFor({ key, metaKey: false, ctrlKey: false, altKey: false, repeat: false, ...over });

describe('the week by keyboard', () => {
  test('J or N the next week, K or P the one before, T this week, either case', () => {
    expect(press('j')).toBe('next');
    expect(press('N')).toBe('next');
    expect(press('k')).toBe('previous');
    expect(press('P')).toBe('previous');
    expect(press('t')).toBe('today');
  });

  test('M a new meeting, either case', () => {
    expect(press('m')).toBe('newMeeting');
    expect(press('M')).toBe('newMeeting');
    expect(press('m', { metaKey: true })).toBeNull();
    expect(press('m', { repeat: true })).toBeNull();
  });

  test('nothing with Command, Ctrl or Alt, held down, or another key', () => {
    expect(press('j', { metaKey: true })).toBeNull();
    expect(press('k', { ctrlKey: true })).toBeNull();
    expect(press('t', { altKey: true })).toBeNull();
    expect(press('n', { repeat: true })).toBeNull();
    expect(press('x')).toBeNull();
    expect(press('ArrowRight')).toBeNull();
  });
});

describe('the ? list on the calendar', () => {
  test('names each key, and each key does what it says', () => {
    const letters = CALENDAR_SHORTCUTS.slice(0, -1);
    const arrows = CALENDAR_SHORTCUTS.at(-1);
    const steps = letters.map((s) => press(s.keys[0]!.toLowerCase()));
    expect(steps).toEqual(['next', 'previous', 'today', 'newMeeting']);
    const drawn: Record<string, string> = {
      '↑': 'ArrowUp',
      '↓': 'ArrowDown',
      '←': 'ArrowLeft',
      '→': 'ArrowRight',
    };
    const moves = arrows!.keys.map((key) =>
      meetingStepOf({
        key: drawn[key] ?? key,
        metaKey: false,
        ctrlKey: false,
        altKey: false,
        shiftKey: false,
      }),
    );
    expect(moves).toEqual(['up', 'down', 'left', 'right']);
  });

  test('only on the calendar', () => {
    expect(pageShortcutsFor('/workspaces/w1/calendar')?.title).toBe('On the calendar');
    expect(pageShortcutsFor('/workspaces/w1/feed')).toBeUndefined();
    expect(pageShortcutsFor('/workspaces/w1/people/u1')?.title).toBe('On a profile');
    expect(pageShortcutsFor('/workspaces/w1/people')).toBeUndefined();
    expect(pageShortcutsFor('/workspaces/w1/issues/i1')?.title).toBe('On this issue');
  });
});
