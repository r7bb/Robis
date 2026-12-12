import { describe, expect, test } from 'bun:test';
import { isEditKey } from '@robis/web/features/profiles/use-edit-key.ts';

const press = (key: string, over: Partial<Parameters<typeof isEditKey>[0]> = {}) =>
  isEditKey({ key, metaKey: false, ctrlKey: false, altKey: false, repeat: false, ...over });

describe('E edits your profile', () => {
  test('E alone, either case', () => {
    expect(press('e')).toBe(true);
    expect(press('E')).toBe(true);
  });

  test('not with Command, Ctrl or Alt, not held, not another key', () => {
    expect(press('e', { metaKey: true })).toBe(false);
    expect(press('e', { ctrlKey: true })).toBe(false);
    expect(press('e', { altKey: true })).toBe(false);
    expect(press('e', { repeat: true })).toBe(false);
    expect(press('r')).toBe(false);
  });
});
