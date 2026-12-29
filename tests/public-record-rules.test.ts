import { describe, expect, test } from 'bun:test';
import { loggableUrl } from '@robis/api/tracing';

/**
 * The public record's address is its secret (O6): the logs keep its
 * shape, never the token, whether the page or one of its checks was read.
 */

const TOKEN = 'A'.repeat(43);

describe('the public record in the logs', () => {
  test('the page’s token is replaced', () => {
    expect(loggableUrl(`/public/record/${TOKEN}`)).toBe('/public/record/[token]');
  });

  test('a check keeps what was checked but not the token', () => {
    expect(loggableUrl(`/public/record/${TOKEN}/verify/minutes/m1`)).toBe(
      '/public/record/[token]/verify/minutes/m1',
    );
    expect(loggableUrl(`/public/record/${TOKEN}?x=1`)).toBe('/public/record/[token]?x=1');
  });

  test('the owner’s own route is kept as it was', () => {
    expect(loggableUrl('/workspaces/w1/public-record')).toBe('/workspaces/w1/public-record');
  });
});
