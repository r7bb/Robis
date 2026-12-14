import { describe, expect, test } from 'bun:test';
import { roleLabel } from '@robis/web/lib/role-label.ts';

describe('role names as people read them', () => {
  test('each role is a word, not the stored value in capitals', () => {
    expect(roleLabel('OWNER')).toBe('Owner');
    expect(roleLabel('ADMIN')).toBe('Admin');
    expect(roleLabel('MEMBER')).toBe('Member');
    expect(roleLabel('GUEST')).toBe('Guest');
  });

  test('an unknown role is still readable', () => {
    expect(roleLabel('BILLING_VIEWER')).toBe('Billing viewer');
  });
});
