import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { contracts, LOCALES } from '@robis/shared';
import {
  LOCALES as APP_LOCALES,
  adoptedLocale,
  chosenLocale,
  resolveLocale,
} from '@robis/web/lib/i18n/locales.ts';

/**
 * Which language, now the account keeps one: the account's when signed in,
 * else this browser's choice, else the browser's languages, else English;
 * and the contract takes only a language Robis has, or null.
 */

const ENGLISH_BROWSER = ['en-GB'];

describe('which language comes first', () => {
  test('the account’s, when signed in and one is kept there', () => {
    expect(resolveLocale(chosenLocale('es', 'en'), ENGLISH_BROWSER)).toBe('es');
    expect(resolveLocale(chosenLocale('en', 'es'), ['es-MX'])).toBe('en');
  });

  test('else this browser’s choice: signed out, or an account with none', () => {
    expect(chosenLocale(undefined, 'es')).toBe('es');
    expect(chosenLocale(null, 'es')).toBe('es');
  });

  test('else the browser’s languages, else English', () => {
    expect(chosenLocale(null, null)).toBeNull();
    expect(resolveLocale(chosenLocale(undefined, null), ['fr', 'es-AR'])).toBe('es');
    expect(resolveLocale(chosenLocale(null, null), ['de'])).toBe('en');
  });

  test('anything stored that is not a language Robis has is ignored', () => {
    expect(chosenLocale('klingon', 'es')).toBe('es');
    expect(chosenLocale(null, 'klingon')).toBeNull();
  });
});

describe('the browser takes on the account’s choice', () => {
  test('when the account keeps one that differs', () => {
    expect(adoptedLocale('es', 'en')).toBe('es');
    expect(adoptedLocale('es', null)).toBe('es');
  });

  test('not when they agree, nor signed out, nor when the account keeps none', () => {
    expect(adoptedLocale('es', 'es')).toBeNull();
    expect(adoptedLocale(undefined, 'es')).toBeNull();
    expect(adoptedLocale(null, 'es')).toBeNull();
  });
});

describe('the contract', () => {
  const body = contracts['auth.setLocale'].body;

  test('one list of languages, shared by the app and the server', () => {
    expect(APP_LOCALES).toBe(LOCALES);
  });

  test('takes a language Robis has, or null to follow the browser', () => {
    for (const locale of [...LOCALES, null]) {
      expect(body.safeParse({ locale }).success).toBe(true);
    }
  });

  test('refuses any other language, a wrong case, or none given', () => {
    for (const locale of ['fr', 'ES', '', 7, undefined]) {
      expect(body.safeParse({ locale }).success).toBe(false);
    }
    expect(body.safeParse({}).success).toBe(false);
  });

  test('me carries the language, null when none is kept', () => {
    const me = contracts['auth.me'].response.shape.user;
    expect(me.shape.locale.parse(undefined)).toBeNull();
    expect(me.shape.locale.parse('es')).toBe('es');
    expect(me.shape.locale.safeParse('fr').success).toBe(false);
  });
});

describe('the database check', () => {
  test('allows exactly the languages Robis has', () => {
    const root = join(import.meta.dir, '..');
    const schema = readFileSync(join(root, 'backend/database/src/schema.ts'), 'utf8');
    const check = schema.match(/users_locale_known',\s*sql`\$\{t\.locale\} in \(([^)]*)\)`/);
    expect(check).not.toBeNull();
    const allowed = [...(check?.[1] ?? '').matchAll(/'([a-z-]+)'/g)].map((m) => m[1]);
    expect(allowed.sort()).toEqual([...LOCALES].sort());
  });
});
