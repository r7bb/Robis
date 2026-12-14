import { describe, expect, test } from 'bun:test';
import {
  SANDBOX_COOKIE,
  sandboxCookie,
  saysSandbox,
} from '@robis/web/features/sandbox/sandbox-cookie.ts';

describe('the note that this browser is in a sandbox', () => {
  test('is set for a day and cleared at once, for the whole site', () => {
    expect(sandboxCookie(true)).toBe(`${SANDBOX_COOKIE}=1; path=/; max-age=86400; samesite=lax`);
    expect(sandboxCookie(false)).toBe(`${SANDBOX_COOKIE}=; path=/; max-age=0; samesite=lax`);
  });

  test('is read as set only when it says so', () => {
    expect(saysSandbox('1')).toBe(true);
    expect(saysSandbox(undefined)).toBe(false);
    expect(saysSandbox('')).toBe(false);
  });
});
