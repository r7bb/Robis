import { describe, expect, test } from 'bun:test';
import { CONFIRMATION_TTL_MS, howToConfirm, sameProviderAccount } from '@robis/auth';
import { confirmationMode, returnSection } from '@robis/web/lib/provider-confirmation.ts';

/**
 * Confirming it is you with a linked provider, in place of the password:
 * the rules, without a database.
 */

const linked = { issuer: 'https://accounts.google.com', subject: '1234' };

describe('the provider account that may confirm', () => {
  test('is the very one linked: same issuer and subject', () => {
    expect(sameProviderAccount(linked, { ...linked })).toBe(true);
    expect(sameProviderAccount(linked, { ...linked, subject: '9999' })).toBe(false);
    expect(sameProviderAccount(linked, { ...linked, issuer: 'https://evil.example' })).toBe(false);
    expect(sameProviderAccount(null, linked)).toBe(false);
    expect(sameProviderAccount(undefined, linked)).toBe(false);
  });

  test('confirms for ten minutes', () => {
    expect(CONFIRMATION_TTL_MS).toBe(10 * 60_000);
  });
});

describe('what a route asking for the password does', () => {
  const base = { password: '', passwordless: false, sessionConfirmed: false, linkedProviders: 0 };

  test('checks a password typed for an account that has one', () => {
    expect(howToConfirm({ ...base, password: 'pw' })).toBe('check_password');
    expect(howToConfirm({ ...base, password: 'pw', sessionConfirmed: true })).toBe(
      'check_password',
    );
  });

  test('takes a fresh provider confirmation in place of the password', () => {
    expect(howToConfirm({ ...base, sessionConfirmed: true })).toBe('confirmed');
    expect(
      howToConfirm({ ...base, passwordless: true, sessionConfirmed: true, linkedProviders: 1 }),
    ).toBe('confirmed');
  });

  test('asks for what is missing otherwise', () => {
    expect(howToConfirm(base)).toBe('password_required');
    expect(howToConfirm({ ...base, linkedProviders: 1 })).toBe('password_required');
    expect(howToConfirm({ ...base, passwordless: true, linkedProviders: 1 })).toBe(
      'confirm_with_provider',
    );
    // A password typed for an account with none is not checked against the hidden one.
    expect(howToConfirm({ ...base, password: 'pw', passwordless: true, linkedProviders: 1 })).toBe(
      'confirm_with_provider',
    );
    expect(howToConfirm({ ...base, passwordless: true })).toBe('no_password');
  });
});

describe('the account page', () => {
  const now = new Date('2026-12-26T12:00:00Z');
  const later = '2026-12-26T12:05:00Z';
  const earlier = '2026-12-26T11:55:00Z';

  test('asks for the password when there is one, else offers a linked provider', () => {
    expect(confirmationMode({ password: true, linked: [], confirmedUntil: null }, now)).toBe(
      'password',
    );
    expect(confirmationMode({ password: false, linked: [{}], confirmedUntil: null }, now)).toBe(
      'provider',
    );
    expect(confirmationMode({ password: false, linked: [{}], confirmedUntil: later }, now)).toBe(
      'confirmed',
    );
    expect(confirmationMode({ password: false, linked: [{}], confirmedUntil: earlier }, now)).toBe(
      'provider',
    );
    expect(confirmationMode({ password: false, linked: [], confirmedUntil: null }, now)).toBe(
      'none',
    );
  });

  test('goes back only to a plain section id', () => {
    expect(returnSection('delete-account')).toBe('delete-account');
    expect(returnSection('copy')).toBe('copy');
    expect(returnSection(null)).toBeNull();
    expect(returnSection('x"><script>')).toBeNull();
    expect(returnSection('')).toBeNull();
  });
});
