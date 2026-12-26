import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DOORS } from '@robis/web/components/front-door/doors.ts';
import { pictureLines } from '@robis/web/features/year-review/year-picture.ts';
import {
  longDay,
  monthName,
  weekdayLine,
  type YearCounts,
  yearNumber,
  yearStats,
  yearTitle,
} from '@robis/web/features/year-review/year-review-model.ts';
import { agreeWords } from '@robis/web/lib/agree-words.ts';
import { en, type MessageKey } from '@robis/web/lib/i18n/messages/en.ts';
import { es } from '@robis/web/lib/i18n/messages/es.ts';
import { translate, translatePlural } from '@robis/web/lib/i18n/translate.ts';
import { unsubscribeKindWords } from '@robis/web/lib/notification-kinds.ts';

/**
 * The pages around signing in, in the chosen language: signing in with a
 * password, a passkey or a code, signing up with its age and terms question,
 * a forgotten password, confirming an address, the consent steps, the
 * unsubscribe page, the welcome step, the first run and the year in review.
 */

const read = (path: string) => readFileSync(join(import.meta.dir, '../frontend', path), 'utf8');

/** English as each screen said it before it moved, word for word. */
const MOVED: Partial<Record<MessageKey, string>> = {
  'door.signin': 'Your boards, documents and rooms, where you left them.',
  'door.welcome': 'A photo, one taken now, or a pattern. Any of them will do.',
  'auth.failed': 'Robis could not finish that. Try again.',
  'auth.backToSignIn': 'Back to sign in',
  'login.subtitle': 'Sign in to your workspace.',
  'login.registerSubtitle': 'Create an account.',
  'login.oneMoreStep': 'One more step to sign in.',
  'login.sendLink': 'Send me a link',
  'login.forgot': 'Forgot your password?',
  'login.needAccount': 'Need an account?',
  'login.haveAccount': 'Already have an account?',
  'login.unreachable': 'Could not reach Robis. Check your connection and try again.',
  'login.inviteHint':
    'Robis is invite only for now. A code, or an invitation from a workspace to this address, lets you in.',
  'passkeyLogin.signIn': 'Sign in with a passkey',
  'passkeyLogin.waiting': 'Waiting for your passkey…',
  'codeStep.lead':
    'Type the six-digit code from your authenticator app, or one of your recovery codes.',
  'askInvite.heading': 'Ask for an invite code',
  'askInvite.tooMany': 'Too many asks from this network just now. Try again in an hour.',
  'signup.subtitle': 'Finish creating your account.',
  'signup.create': 'Create account',
  'signup.needsLink': 'This page needs the link from your sign-up email.',
  'forgot.title': 'Reset your password',
  'forgot.subtitle': 'We’ll email you a link.',
  'forgot.send': 'Send reset link',
  'reset.choose': 'Choose a new password',
  'reset.set': 'Set new password',
  'reset.mismatch': 'Passwords do not match.',
  'reset.signedOut':
    'Every device signed in to this account has been signed out, including this one.',
  'verify.confirm': 'Confirm my address',
  'verify.expiry':
    'Verification links expire after 24 hours and work only once. Your account still works either way; confirming only proves the address is yours.',
  'consent.agree': 'Agree and continue',
  'consent.chooseOther': 'Choose a different one',
  'unsubscribe.stop': 'Stop these emails',
  'unsubscribe.ask': 'Stop emails for these? Anything in the app stays there.',
  'welcome.title': 'Put a face to your name.',
  'welcome.lead':
    'Your teammates see this beside everything you post. Choose one to start; you can change it any time in Account.',
  'firstRun.title.team': 'Its look, and a teammate',
  'firstRun.createWorkspace': 'Create workspace',
  'firstRun.openDemo': 'Look around a demo workspace',
  'firstRun.createProject': 'Create the project',
  'yearReview.title': 'Your year in review',
  'yearReview.saveAsPicture': 'Save as a picture',
  'yearReview.save.idle': 'The picture has numbers only: no workspace, project or teammate names.',
  'yearReview.busiestMonth': 'was your busiest month.',
  'yearReview.quietLine':
    'Nothing of yours in {place} this year yet. One issue, one message, and next year’s review starts writing itself.',
};

/** Where each moved line used to be written, so none is left behind in English. */
const SOURCES: Record<string, readonly string[]> = {
  'app/login/login-form.tsx': ['Need an account?', 'Send me a link', 'Check your inbox'],
  'app/login/passkey-button.tsx': ["'Sign in with a passkey'", 'That passkey could not be used.'],
  'app/login/code-step.tsx': ['six-digit code', 'Checking…'],
  'app/login/ask-invite.tsx': ['Ask for an invite code', 'Thanks for asking'],
  'app/signup/signup-form.tsx': ['I am at least', 'Create account', 'privacy notice'],
  'app/forgot-password/page.tsx': ['Send reset link', 'Nothing arrived?'],
  'app/reset-password/page.tsx': ['Set new password', 'Passwords do not match.'],
  'app/verify-email/page.tsx': ['Confirm my address', 'Verification links expire'],
  'app/unsubscribe/page.tsx': ['Stop these emails', 'Notification emails'],
  'features/account/consent-flow.tsx': ['I am at least', 'Agree and continue', 'Keep @'],
  'features/welcome/welcome-flow.tsx': ['Put a face to your name.', 'Continue'],
  'features/first-run/first-run-flow.tsx': ['Name your workspace', 'Create the project'],
  'features/year-review/year-review.tsx': ['Save as a picture', 'Gathering your year'],
  'features/year-review/year-slides.tsx': ['Days you showed up', 'was your busiest month'],
  'features/year-review/year-review-model.ts': ['A quiet year here', "'January'"],
  'components/front-door/doors.ts': ['where you left them'],
};

function counts(fields: Partial<YearCounts> = {}): YearCounts {
  return {
    year: 2026,
    days: [],
    finished: 0,
    opened: 0,
    comments: 0,
    messages: 0,
    documents: 0,
    posts: 0,
    projects: [],
    ...fields,
  };
}

describe('the moved English', () => {
  test('reads word for word as before', () => {
    for (const [key, english] of Object.entries(MOVED)) {
      expect({ key, english: en[key as MessageKey] }).toEqual({ key, english });
    }
  });

  test('says something of its own in Spanish', () => {
    for (const [key, english] of Object.entries(MOVED)) {
      expect({ key, spanish: es[key as MessageKey] }).not.toEqual({ key, spanish: english });
    }
  });

  test('is gone from the screens, which ask for it by key', () => {
    for (const [path, lines] of Object.entries(SOURCES)) {
      const source = read(path);
      for (const line of lines) {
        expect({ path, line, holds: source.includes(line) }).toEqual({ path, line, holds: false });
      }
    }
    expect(read('app/login/login-form.tsx')).toContain("t('login.needAccount')");
    expect(read('features/year-review/year-review.tsx')).toContain("t('yearReview.saveAsPicture')");
  });

  test('every page of the front door names its panel line by key', () => {
    for (const door of Object.values(DOORS)) {
      expect(en[door.line]).toBeTruthy();
      expect(es[door.line]).not.toBe(en[door.line]);
    }
  });
});

describe('sentences built around a link or a name', () => {
  test('the age and terms question keeps its two links, in either language', () => {
    expect(agreeWords(16)).toEqual({
      before: 'I am at least 16, and I agree to the ',
      terms: 'terms',
      between: ' and the ',
      privacy: 'privacy notice',
      after: '.',
    });
    const spanish = agreeWords(16, 'es');
    expect(spanish).toEqual({
      before: 'Tengo al menos 16 años y acepto los ',
      terms: 'términos',
      between: ' y el ',
      privacy: 'aviso de privacidad',
      after: '.',
    });
    const words = agreeWords(16);
    expect(words.before + words.terms + words.between + words.privacy + words.after).toBe(
      'I am at least 16, and I agree to the terms and the privacy notice.',
    );
  });

  test('a sign-up link sent, a reset link sent and trying Robis first', () => {
    expect(translate('en', 'login.sentBody', { address: 'ada@robis.test' })).toBe(
      'If ada@robis.test can be used for a new account, a link to finish signing up is on its way. It works once, for 24 hours. Nothing arrived? Check spam, or send it again.',
    );
    const [before, after] = translate('en', 'forgot.sent', { minutes: 30 }).split('{address}');
    expect(`${before}ada@robis.test${after}`).toBe(
      'If ada@robis.test has a Robis account, a reset link is on its way. The link works once and expires in 30 minutes.',
    );
    const [lead, rest] = translate('en', 'login.tryFirst').split('{link}');
    expect(`${lead}${translate('en', 'login.tryFirstLink')}${rest}`).toBe(
      'No account yet? Try Robis first, no sign-up needed.',
    );
    expect(translate('es', 'login.tryFirst').split('{link}')).toHaveLength(2);
    expect(translate('es', 'forgot.sent', { minutes: 30 }).split('{address}')).toHaveLength(2);
  });

  test('the consent steps, the welcome and the first run', () => {
    expect(translate('en', 'consent.keep', { username: 'ada' })).toBe('Keep @ada');
    expect(translate('es', 'consent.keep', { username: 'ada' })).toBe('Quedarme con @ada');
    expect(translate('en', 'consent.changed', { version: '2026-10-20' })).toBe(
      'The terms changed since you agreed to them on 2026-10-20. Read them again, and agree to go on.',
    );
    expect(translate('en', 'welcome.helloName', { name: 'Ada' })).toBe('Welcome, Ada');
    expect(translate('es', 'welcome.helloName', { name: 'Ada' })).toBe(
      'Te damos la bienvenida, Ada',
    );
    expect(translate('en', 'firstRun.step', { step: 1, count: 3 })).toBe('Step 1 of 3');
    expect(translate('en', 'firstRun.invited', { names: 'ada, ben' })).toBe('Invited: ada, ben');
    expect(
      translate('en', 'firstRun.starters', {
        description: 'Ship a product: bugs, features and releases.',
      }),
    ).toBe('Ship a product: bugs, features and releases. Five starter issues.');
    expect(translate('en', 'reset.tooShort', { count: 12 })).toBe('Use at least 12 characters.');
  });
});

describe('the unsubscribe page', () => {
  test('names the weekly summary and each notification kind in either language', () => {
    expect(unsubscribeKindWords('weekly_summary')).toEqual({
      name: 'Weekly summary',
      when: 'On Mondays: what you finished, what is due, and any week of yours on triage.',
    });
    expect(unsubscribeKindWords('weekly_summary', 'es').name).toBe('Resumen semanal');
    expect(unsubscribeKindWords('mention', 'es').name).toBe('Menciones');
    expect(unsubscribeKindWords('mention').name).not.toBe('Menciones');
  });
});

describe('the year in review', () => {
  test('its title follows the year in either language', () => {
    expect(yearTitle(yearStats([], 2026), counts())).toBe('A quiet year here');
    expect(yearTitle(yearStats([], 2026), counts(), 'es')).toBe('Un año tranquilo por aquí');
    expect(yearTitle(yearStats([], 2026), counts({ finished: 60 }), 'es')).toBe(
      'Un año de sacar cosas adelante',
    );
  });

  test('a day, a month and a weekday as English always read them, and in Spanish', () => {
    expect(longDay('2026-03-03')).toBe('Tuesday 3 March');
    expect(longDay('2026-03-03', 'es')).toBe('martes, 3 de marzo');
    expect(monthName(0)).toBe('January');
    expect(monthName(2, 'es')).toBe('Marzo');
    expect(weekdayLine(1)).toBe('And Tuesdays were your day.');
    expect(weekdayLine(5, 'es')).toBe('Y los sábados fueron tu día.');
    expect(yearNumber(12345)).toBe('12,345');
  });

  test('counts agree with one or many', () => {
    expect(translatePlural('en', 'yearReview.longestRun', 1)).toBe(
      'Your longest run was 1 day in a row.',
    );
    expect(translatePlural('en', 'yearReview.longestRun', 2)).toBe(
      'Your longest run was 2 days in a row.',
    );
    expect(translatePlural('en', 'yearReview.busiest', 9, { day: 'Tuesday 3 March' })).toBe(
      'Your busiest was Tuesday 3 March, with 9 things done.',
    );
    expect(translatePlural('en', 'yearReview.filed', 1)).toBe('And 1 issue you filed.');
    expect(translatePlural('es', 'yearReview.filed', 1)).toBe('Y 1 tarea que abriste.');
    expect(translatePlural('es', 'yearReview.filed', 2)).toBe('Y 2 tareas que abriste.');
    expect(translatePlural('en', 'yearReview.issuesDone', 1)).toBe('issue done');
    expect(translatePlural('es', 'yearReview.daysHere', 2)).toBe('días aquí');
  });

  test('the picture’s lines read as before in English, and in Spanish', () => {
    const data = counts({ days: [{ day: '2026-02-02', count: 3 }], finished: 1, messages: 12 });
    const stats = yearStats(data.days, 2026);
    expect(pictureLines(data, stats)).toEqual(['1 day here', '1 issue finished', '12 messages']);
    expect(pictureLines(data, stats, 'es')).toEqual([
      '1 día aquí',
      '1 tarea terminada',
      '12 mensajes',
    ]);
  });
});
