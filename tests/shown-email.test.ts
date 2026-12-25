import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { shownEmail } from '@robis/web/lib/shown-email.ts';

/**
 * An address under the reserved .invalid domain (RFC 2606) can never be
 * written to, so a list of members leaves it out instead of showing a long
 * placeholder, such as a demo sandbox's visitor address.
 */
describe('shownEmail', () => {
  test('keeps a real address', () => {
    expect(shownEmail('mia@robis.test')).toBe('mia@robis.test');
    expect(shownEmail('someone@example.com')).toBe('someone@example.com');
  });

  test('leaves out an address under .invalid, whatever its case', () => {
    expect(shownEmail('0d4f2dd5-2210-40f3-9c4c-343a890d305f@sandbox.invalid')).toBeNull();
    expect(shownEmail('a@INVALID')).toBeNull();
    expect(shownEmail('a@x.Invalid')).toBeNull();
  });

  test('does not mistake a domain that only contains the word', () => {
    expect(shownEmail('a@invalid.example.com')).toBe('a@invalid.example.com');
    expect(shownEmail('a@notinvalid')).toBe('a@notinvalid');
  });

  test('nothing in, nothing out', () => {
    expect(shownEmail(null)).toBeNull();
    expect(shownEmail(undefined)).toBeNull();
    expect(shownEmail('')).toBeNull();
  });

  test('the member list shows only what it lets through', () => {
    const list = readFileSync(
      join(import.meta.dir, '../frontend/components/member-list.tsx'),
      'utf8',
    );
    expect(list).toContain('shownEmail(member.email)');
  });
});
