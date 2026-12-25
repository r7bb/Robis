import { describe, expect, test } from 'bun:test';
import { SANDBOX_NOTE } from '@robis/web/features/sandbox/sandbox-model.ts';

describe('the sandbox banner’s words', () => {
  test('both say you are trying Robis, as the sandbox journey looks for', () => {
    expect(SANDBOX_NOTE.full.startsWith('You are trying Robis')).toBe(true);
    expect(SANDBOX_NOTE.short.startsWith('You are trying Robis')).toBe(true);
  });

  test('the phone’s is shorter, and both still say it is removed', () => {
    expect(SANDBOX_NOTE.short.length).toBeLessThan(SANDBOX_NOTE.full.length - 20);
    expect(SANDBOX_NOTE.full).toContain('removed');
    expect(SANDBOX_NOTE.short).toContain('removed');
  });
});
