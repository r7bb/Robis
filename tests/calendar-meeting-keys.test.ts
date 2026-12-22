import { describe, expect, test } from 'bun:test';
import {
  type Block,
  meetingAfter,
  meetingStepOf,
} from '@robis/web/features/calendar/meeting-keys.ts';

const press = (key: string, over: Partial<Parameters<typeof meetingStepOf>[0]> = {}) =>
  meetingStepOf({ key, metaKey: false, ctrlKey: false, altKey: false, shiftKey: false, ...over });

describe('the arrow keys on a meeting', () => {
  test('each arrow is a step, held down too', () => {
    expect(press('ArrowUp')).toBe('up');
    expect(press('ArrowDown')).toBe('down');
    expect(press('ArrowLeft')).toBe('left');
    expect(press('ArrowRight')).toBe('right');
  });

  test('nothing with Alt (the chat rooms), Shift, Command or Ctrl, or another key', () => {
    expect(press('ArrowDown', { altKey: true })).toBeNull();
    expect(press('ArrowDown', { shiftKey: true })).toBeNull();
    expect(press('ArrowLeft', { metaKey: true })).toBeNull();
    expect(press('ArrowRight', { ctrlKey: true })).toBeNull();
    expect(press('j')).toBeNull();
    expect(press('Enter')).toBeNull();
  });
});

describe('the meeting a step goes to', () => {
  // Deliberately out of order: the step reads the days and times, not where
  // each block sits in the page.
  const week: Block[] = [
    { day: '2026-12-21', top: 0.5 }, // 0: Monday midday
    { day: '2026-12-21', top: 0.1 }, // 1: Monday morning
    { day: '2026-12-23', top: 0.2 }, // 2: Wednesday morning
    { day: '2026-12-23', top: 0.6 }, // 3: Wednesday afternoon
    { day: '2026-12-21', top: 0.9 }, // 4: Monday evening
    { day: '2026-12-26', top: 0.5 }, // 5: Saturday
  ];

  test('down and up go along the day by time, and stop at its ends', () => {
    expect(meetingAfter(week, 1, 'down')).toBe(0);
    expect(meetingAfter(week, 0, 'down')).toBe(4);
    expect(meetingAfter(week, 4, 'down')).toBeNull();
    expect(meetingAfter(week, 0, 'up')).toBe(1);
    expect(meetingAfter(week, 1, 'up')).toBeNull();
  });

  test('right and left go to the nearest day with a meeting, skipping empty days', () => {
    expect(meetingAfter(week, 1, 'right')).toBe(2);
    expect(meetingAfter(week, 3, 'right')).toBe(5);
    expect(meetingAfter(week, 5, 'left')).toBe(3);
    expect(meetingAfter(week, 2, 'left')).toBe(1);
  });

  test('across days it lands on the meeting nearest in time of day', () => {
    expect(meetingAfter(week, 4, 'right')).toBe(3);
    expect(meetingAfter(week, 0, 'right')).toBe(3);
    expect(meetingAfter(week, 3, 'left')).toBe(0);
  });

  test('two equally near: the earlier one', () => {
    const tie: Block[] = [
      { day: '2026-12-21', top: 0.5 },
      { day: '2026-12-22', top: 0.75 },
      { day: '2026-12-22', top: 0.25 },
    ];
    expect(meetingAfter(tie, 0, 'right')).toBe(2);
  });

  test('two at the same time on a day: one after the other, in the grid’s order', () => {
    const sideBySide: Block[] = [
      { day: '2026-12-21', top: 0.3 },
      { day: '2026-12-21', top: 0.3 },
    ];
    expect(meetingAfter(sideBySide, 0, 'down')).toBe(1);
    expect(meetingAfter(sideBySide, 1, 'up')).toBe(0);
  });

  test('nowhere to go at the week’s ends, alone, or from a meeting not there', () => {
    expect(meetingAfter(week, 5, 'right')).toBeNull();
    expect(meetingAfter(week, 1, 'left')).toBeNull();
    expect(meetingAfter([{ day: '2026-12-21', top: 0 }], 0, 'down')).toBeNull();
    expect(meetingAfter(week, -1, 'down')).toBeNull();
    expect(meetingAfter([], 0, 'right')).toBeNull();
  });
});
