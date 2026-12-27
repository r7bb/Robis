import { describe, expect, test } from 'bun:test';
import {
  CONFIRMATION_MAX_AUTH_AGE_SECONDS,
  CONFIRMATION_TTL_MS,
  howToConfirm,
  sameProviderAccount,
} from '@robis/auth';
import { canConfirmWith, type SignInProvider } from '@robis/shared';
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

  test('waits five minutes to be used, and asks for a sign-in no older than two', () => {
    expect(CONFIRMATION_TTL_MS).toBe(5 * 60_000);
    expect(CONFIRMATION_MAX_AUTH_AGE_SECONDS).toBe(120);
  });

  test('is never GitHub, which cannot be made to ask again', () => {
    expect(canConfirmWith('google')).toBe(true);
    expect(canConfirmWith('oidc')).toBe(true);
    expect(canConfirmWith('github')).toBe(false);
  });
});

describe('what a route asking for the password does', () => {
  const base = {
    password: '',
    passwordless: false,
    sessionConfirmed: false,
    linked: [] as SignInProvider[],
  };
  const noPassword = { ...base, passwordless: true };

  test('checks a password typed for an account that has one', () => {
    expect(howToConfirm({ ...base, password: 'pw' })).toBe('check_password');
    expect(howToConfirm({ ...base, password: 'pw', sessionConfirmed: true })).toBe(
      'check_password',
    );
  });

  test('never takes a provider confirmation for an account with a password', () => {
    expect(howToConfirm({ ...base, sessionConfirmed: true })).toBe('password_required');
    expect(howToConfirm({ ...base, sessionConfirmed: true, linked: ['google'] })).toBe(
      'password_required',
    );
  });

  test('takes a fresh provider confirmation for an account with no password', () => {
    expect(howToConfirm({ ...noPassword, sessionConfirmed: true, linked: ['google'] })).toBe(
      'confirmed',
    );
  });

  test('asks for what is missing otherwise', () => {
    expect(howToConfirm(base)).toBe('password_required');
    expect(howToConfirm({ ...base, linked: ['google'] })).toBe('password_required');
    expect(howToConfirm({ ...noPassword, linked: ['google'] })).toBe('confirm_with_provider');
    expect(howToConfirm({ ...noPassword, linked: ['github', 'oidc'] })).toBe(
      'confirm_with_provider',
    );
    // A password typed for an account with none is not checked against the hidden one.
    expect(howToConfirm({ ...noPassword, password: 'pw', linked: ['google'] })).toBe(
      'confirm_with_provider',
    );
    expect(howToConfirm(noPassword)).toBe('no_password');
  });

  test('sends an account with only GitHub linked to set a password', () => {
    expect(howToConfirm({ ...noPassword, linked: ['github'] })).toBe('set_password');
  });
});

describe('the account page', () => {
  const now = new Date('2026-12-26T12:00:00Z');
  const later = '2026-12-26T12:05:00Z';
  const earlier = '2026-12-26T11:55:00Z';

  test('asks for the password when there is one, else offers a linked provider', () => {
    const google = [{ provider: 'google' as const }];
    expect(confirmationMode({ password: true, linked: [], confirmedUntil: null }, now)).toBe(
      'password',
    );
    // A confirmation never stands in for a password the account has.
    expect(confirmationMode({ password: true, linked: google, confirmedUntil: later }, now)).toBe(
      'password',
    );
    expect(confirmationMode({ password: false, linked: google, confirmedUntil: null }, now)).toBe(
      'provider',
    );
    expect(confirmationMode({ password: false, linked: google, confirmedUntil: later }, now)).toBe(
      'confirmed',
    );
    expect(
      confirmationMode({ password: false, linked: google, confirmedUntil: earlier }, now),
    ).toBe('provider');
    expect(confirmationMode({ password: false, linked: [], confirmedUntil: null }, now)).toBe(
      'none',
    );
  });

  test('with only GitHub linked, says to set a password', () => {
    const github = [{ provider: 'github' as const }];
    expect(confirmationMode({ password: false, linked: github, confirmedUntil: null }, now)).toBe(
      'set_password',
    );
    expect(
      confirmationMode(
        {
          password: false,
          linked: [...github, { provider: 'oidc' as const }],
          confirmedUntil: null,
        },
        now,
      ),
    ).toBe('provider');
  });

  test('goes back only to a plain section id', () => {
    expect(returnSection('delete-account')).toBe('delete-account');
    expect(returnSection('copy')).toBe('copy');
    expect(returnSection(null)).toBeNull();
    expect(returnSection('x"><script>')).toBeNull();
    expect(returnSection('')).toBeNull();
  });
});
