import { describe, expect, test } from 'bun:test';
import { weekStepFor } from '@robis/web/features/calendar/calendar-keys.ts';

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

  test('nothing with Command, Ctrl or Alt, held down, or another key', () => {
    expect(press('j', { metaKey: true })).toBeNull();
    expect(press('k', { ctrlKey: true })).toBeNull();
    expect(press('t', { altKey: true })).toBeNull();
    expect(press('n', { repeat: true })).toBeNull();
    expect(press('x')).toBeNull();
    expect(press('ArrowRight')).toBeNull();
  });
});
