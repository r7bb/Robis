import { describe, expect, test } from 'bun:test';
import { ApiError, isRefusal } from '@robis/web/lib/api.ts';

describe('isRefusal', () => {
  test('a 4xx answer is a refusal that trying again will not change', () => {
    for (const status of [400, 403, 404, 409, 422]) {
      expect(isRefusal(new ApiError(status, 'no', 'No'))).toBe(true);
    }
  });

  test('a failing server, a timeout or a rate limit may pass on a second try', () => {
    for (const status of [408, 429, 500, 502, 503]) {
      expect(isRefusal(new ApiError(status, 'later', 'Later'))).toBe(false);
    }
  });

  test('a network failure is not a refusal', () => {
    expect(isRefusal(new TypeError('Failed to fetch'))).toBe(false);
    expect(isRefusal(undefined)).toBe(false);
  });
});
