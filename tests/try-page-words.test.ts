import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { MINIMUM_AGE } from '@robis/shared';
import { carriedNote } from '@robis/web/features/sandbox/carried.ts';
import { SANDBOX_HOLDS } from '@robis/web/features/sandbox/sandbox-model.ts';
import { agreeWords } from '@robis/web/lib/agree-words.ts';
import { en } from '@robis/web/lib/i18n/messages/en.ts';
import { es } from '@robis/web/lib/i18n/messages/es.ts';
import { doorTitle, pageTitle, TRY_TITLE } from '@robis/web/lib/tab-title.ts';

/**
 * The try page, where the Spanish sign-in page's "Prueba Robis primero"
 * leads, speaks the visitor's language: every word it shows comes from the
 * message files, and each has Spanish of its own.
 */

const TRY_KEYS = Object.keys(en).filter((key) => key.startsWith('try.')) as (keyof typeof en)[];
const FORM = readFileSync(
  join(import.meta.dir, '..', 'frontend/features/sandbox/try-form.tsx'),
  'utf8',
);

describe('the try page’s words', () => {
  test('there are some, and the holds are among them', () => {
    expect(TRY_KEYS.length).toBeGreaterThan(15);
    for (const key of SANDBOX_HOLDS) expect(TRY_KEYS).toContain(key);
  });

  test.each(TRY_KEYS)('%s has Spanish of its own', (key) => {
    expect(es[key]).toBeTruthy();
    expect(es[key]).not.toBe(en[key]);
  });

  test('none of its English is written into the form itself', () => {
    const shown = TRY_KEYS.map((key) => en[key]).filter((words) => !words.includes('{'));
    expect(shown.filter((words) => FORM.includes(words))).toEqual([]);
    expect(FORM).not.toContain('I am at least');
  });

  test('the age and terms question reads in Spanish, with its two links', () => {
    const agree = agreeWords(MINIMUM_AGE, 'es');
    expect(agree.terms).toBe(es['legal.terms']);
    expect(agree.privacy).toBe(es['legal.privacy']);
    expect(`${agree.before}${agree.terms}${agree.between}${agree.privacy}${agree.after}`).toContain(
      String(MINIMUM_AGE),
    );
  });
});

describe('what a visitor brought from the landing', () => {
  test.each([
    [{ kind: 'plan', text: 'a shop' }, 'try.carried.planHeading', 'try.carried.planNext'],
    [{ kind: 'issue', title: 'Login page' }, 'try.carried.issueHeading', 'try.carried.issueNext'],
  ] as const)('is told in Spanish, keeping what they wrote: %p', (carried, heading, next) => {
    const note = carriedNote(carried, 'es');
    expect(note.heading).toBe(es[heading]);
    expect(note.next).toBe(es[next]);
    expect(note.body).toBe(carried.kind === 'plan' ? carried.text : carried.title);
  });

  test('is told in English by default, as before', () => {
    expect(carriedNote({ kind: 'issue', title: 'Login page' }).heading).toBe(
      'Your issue comes with you',
    );
  });
});

describe('the tab of signing in and trying', () => {
  const login = readFileSync(
    join(import.meta.dir, '..', 'frontend/app/login/login-form.tsx'),
    'utf8',
  );

  test('is named by both pages in every language, in Spanish too', () => {
    expect(FORM).toContain("usePageTitle(t('tab.try'))");
    expect(login).toContain(
      "usePageTitle(t(mode === 'login' ? 'tab.signIn' : 'tab.createAccount'))",
    );
    expect(pageTitle(es['tab.signIn'])).toBe('Iniciar sesión · Robis');
    expect(pageTitle(es['tab.try'])).toBe('Probar · Robis');
  });

  /*
   * Once named only outside English, an English page let go of its tab,
   * and letting go leaves plain Robis: the server's "Try Robis" was lost.
   * Named in English too, with the server's own words, it stays as served.
   */
  test('reads in English exactly as the server named it', () => {
    expect(pageTitle(en['tab.signIn'])).toBe(doorTitle('login'));
    expect(pageTitle(en['tab.createAccount'])).toBe(doorTitle('register'));
    expect(pageTitle(en['tab.try'])).toBe(TRY_TITLE);
    for (const form of [FORM, login]) expect(form).not.toContain("locale === 'en' ? null");
  });
});
