import { describe, expect, test } from 'bun:test';
import { commentLink } from '@robis/web/features/issues/share-link.ts';

/** A comment's own address. */
describe('comment links', () => {
  test('its issue’s page, opened at the comment', () => {
    expect(commentLink('https://robis.me', 'w-1', 'i-2', 'c-3')).toBe(
      'https://robis.me/workspaces/w-1/issues/i-2#comment-c-3',
    );
  });
});
