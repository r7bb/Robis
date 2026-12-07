import { describe, expect, test } from 'bun:test';
import { isSubmitKey } from '@robis/web/lib/submit-key.ts';

const key = (over: Partial<Parameters<typeof isSubmitKey>[0]>) => ({
  key: 'Enter',
  metaKey: false,
  ctrlKey: false,
  isComposing: false,
  ...over,
});

describe('the key that sends a comment or a post', () => {
  test('Command-Enter or Control-Enter', () => {
    expect(isSubmitKey(key({ metaKey: true }))).toBe(true);
    expect(isSubmitKey(key({ ctrlKey: true }))).toBe(true);
  });

  test('not Enter alone (a new line), not another key, not mid-composition', () => {
    expect(isSubmitKey(key({}))).toBe(false);
    expect(isSubmitKey(key({ key: 'a', metaKey: true }))).toBe(false);
    expect(isSubmitKey(key({ metaKey: true, isComposing: true }))).toBe(false);
  });
});
