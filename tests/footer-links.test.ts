import { describe, expect, test } from 'bun:test';
import { footerGroups } from '@robis/web/features/landing/footer-links.ts';

const product = (signedIn: boolean) =>
  footerGroups(signedIn)
    .find((group) => group.title === 'Product')
    ?.links.map((link) => link.href) ?? [];

describe('the footer’s links', () => {
  test('a visitor is offered a sandbox and a way to sign in', () => {
    expect(product(false)).toContain('/try');
    expect(product(false)).toContain('/login');
    expect(product(false)).not.toContain('/workspaces');
  });

  test('someone signed in is offered their workspaces instead', () => {
    expect(product(true)).not.toContain('/try');
    expect(product(true)).not.toContain('/login');
    expect(product(true).at(-1)).toBe('/workspaces');
  });

  test('the other groups are the same either way', () => {
    expect(footerGroups(true).slice(1)).toEqual(footerGroups(false).slice(1));
  });
});
