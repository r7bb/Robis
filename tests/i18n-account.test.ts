import { describe, expect, test } from 'bun:test';
import { NOTIFICATION_KINDS, USERNAME_HINT } from '@robis/shared';
import { reachLine, untilLine } from '@robis/web/features/account/token-reach.ts';
import { periodLabel } from '@robis/web/features/direct/direct-model.ts';
import { dayName, monthName } from '@robis/web/features/profiles/activity-grid-model.ts';
import { joinedLabel, linkShown } from '@robis/web/features/profiles/profile-model.ts';
import {
  ACCOUNT_GROUPS,
  ACCOUNT_SECTIONS,
  groupNameKey,
  sectionTitleKey,
} from '@robis/web/lib/account-sections.ts';
import { en } from '@robis/web/lib/i18n/messages/en.ts';
import { es } from '@robis/web/lib/i18n/messages/es.ts';
import { translatePlural } from '@robis/web/lib/i18n/translate.ts';
import {
  NOTIFICATION_KIND_NAMES,
  notificationKindWords,
} from '@robis/web/lib/notification-kinds.ts';

/**
 * The account page, a person's profile and the People page's switches
 * (C9) in the reader's language: the helpers that build their sentences
 * take the language, English word for word unless told, and the lines
 * moved into the message files read as they did.
 */

describe('the account page’s sections', () => {
  test('each title in the message files is the English the list and palette use', () => {
    for (const section of ACCOUNT_SECTIONS) {
      expect(en[sectionTitleKey(section.id)]).toBe(section.title);
      expect(es[sectionTitleKey(section.id)]).toBeTruthy();
    }
    for (const group of ACCOUNT_GROUPS) {
      expect(en[groupNameKey(group.id)]).toBe(group.name);
      expect(es[groupNameKey(group.id)]).toBeTruthy();
    }
  });

  test('a few in Spanish', () => {
    expect(es[sectionTitleKey('two-factor')]).toBe('Verificación en dos pasos');
    expect(es[sectionTitleKey('time-off')]).toBe('Días fuera');
    expect(es[groupNameKey('data')]).toBe('Tus datos');
  });
});

describe('lines moved into the message files read as before in English', () => {
  test('the account page’s own forms', () => {
    expect(en['account.sandboxLead']).toBe(
      'This is a sandbox for trying Robis. Its name, sign-in and most settings need an account of your own; the rest is here to try.',
    );
    expect(en['account.passwordChanged']).toBe(
      'Password changed. Every other session was signed out.',
    );
    expect(en['account.sessionsLead']).toBe(
      'Every browser signed in to this account. Sessions are held server-side, so signing one out takes effect immediately rather than waiting for a token to expire.',
    );
    expect(en['account.failed']).toBe('Robis could not finish that. Try again.');
    expect(translatePlural('en', 'account.signOutOthers', 1)).toBe('Sign out 1 other session');
    expect(translatePlural('en', 'account.signOutOthers', 3)).toBe('Sign out 3 other sessions');
    expect(translatePlural('es', 'account.signOutOthers', 3)).toBe('Cerrar 3 sesiones más');
  });

  test('answering an agent’s proposal', () => {
    expect(en['proposal.approve']).toBe('Approve');
    expect(en['proposal.decline']).toBe('Decline');
    expect(en['proposal.approving']).toBe('Approving…');
    expect(en['proposal.whyPlaceholder']).toBe('Why not? (optional)');
    expect(en['proposal.expired']).toBe('Lapsed after seven days; nothing changed');
    expect(en['proposal.someoneWhoEdits']).toBe('someone who edits issues');
    expect(es['proposal.approve']).toBe('Aprobar');
    expect(es['proposal.decline']).toBe('Rechazar');
  });

  test('sign-in, tokens and the history', () => {
    expect(en['tokens.untilDate']).toBe('until {date}');
    expect(en['signIns.notMe']).toBe(
      'Not me: signed out everywhere and passkeys removed, from an email warning',
    );
    expect(translatePlural('en', 'twoFactor.codesLeft', 1)).toBe('1 recovery code left.');
    expect(translatePlural('en', 'twoFactor.codesLeft', 4)).toBe('4 recovery codes left.');
    expect(translatePlural('en', 'signIns.othersOut', 0)).toBe('Signed out 0 other sessions');
  });

  test('the username hint is the one the server gives', () => {
    expect(en['username.hint']).toBe(USERNAME_HINT);
  });

  test('a profile’s year', () => {
    expect(translatePlural('en', 'profile.yearThings', 1)).toBe('1 thing in the last year');
    expect(translatePlural('en', 'profile.yearThings', 12)).toBe('12 things in the last year');
  });
});

describe('where a token reaches and when it stops', () => {
  const names = new Map([['a', 'Ingeniería']]);
  const now = new Date('2026-12-22T12:00:00Z');
  const at = (days: number) => new Date(now.getTime() + days * 24 * 60 * 60 * 1000).toISOString();
  const dateOf = (iso: string) => iso.slice(0, 10);

  test('English unless told', () => {
    expect(reachLine(null, names)).toBe('every workspace');
    expect(reachLine(['a', 'x'], names)).toBe('Ingeniería, 1 you are not in');
    expect(untilLine(null, dateOf, now).text).toBe('until revoked');
    expect(untilLine(at(3), dateOf, now).text).toBe('stops in 3 days');
  });

  test('in Spanish', () => {
    expect(reachLine(null, names, 'es')).toBe('todos los espacios de trabajo');
    expect(reachLine(['a', 'x'], names, 'es')).toBe('Ingeniería, 1 en el que no estás');
    expect(reachLine(['a', 'x', 'y'], names, 'es')).toBe('Ingeniería, 2 en los que no estás');
    expect(untilLine(null, dateOf, now, 'es').text).toBe('hasta que se revoque');
    expect(untilLine(at(8), dateOf, now, 'es').text).toBe('hasta el 2026-12-30');
    expect(untilLine(at(1.5), dateOf, now, 'es').text).toBe('deja de funcionar en 1 día');
    expect(untilLine(at(3), dateOf, now, 'es').text).toBe('deja de funcionar en 3 días');
  });
});

describe('kinds of notification', () => {
  test('English as the unsubscribe page has always said them', () => {
    expect(notificationKindWords('mention')).toEqual({
      name: 'Mentions',
      when: 'Someone writes your @name in a comment.',
    });
    expect(notificationKindWords('triage_outcome').when).toBe(
      'An issue you filed into a board’s triage is accepted, declined or marked a copy.',
    );
    expect(NOTIFICATION_KIND_NAMES.proposal).toEqual({
      name: 'Proposals',
      when: 'An agent proposes a change and you are the one asked to approve or decline it.',
    });
  });

  test('every kind has its words in Spanish', () => {
    expect(notificationKindWords('mention', 'es')).toEqual({
      name: 'Menciones',
      when: 'Alguien escribe tu @usuario en un comentario.',
    });
    for (const kind of NOTIFICATION_KINDS) {
      const words = notificationKindWords(kind, 'es');
      expect(words.name.length).toBeGreaterThan(0);
      expect(words.when.length).toBeGreaterThan(0);
    }
  });
});

describe('a profile and the workspace’s switches', () => {
  test('a retention period', () => {
    expect(periodLabel(365)).toBe('1 year');
    expect(periodLabel(730)).toBe('2 years');
    expect(periodLabel(1)).toBe('1 day');
    expect(periodLabel(90)).toBe('90 days');
    expect(periodLabel(730, 'es')).toBe('2 años');
    expect(periodLabel(1, 'es')).toBe('1 día');
  });

  test('when someone joined, a day and a month', () => {
    expect(joinedLabel('2026-12-01T09:30:00.000Z')).toBe('December 2026');
    expect(joinedLabel('2026-12-01T09:30:00.000Z', 'es')).toBe('diciembre de 2026');
    expect(dayName('2026-12-01')).toBe('Tue 1 Dec');
    expect(monthName(9)).toBe('Sep');
    expect(monthName(1, 'es')).toBe('ene');
  });

  test('a link to a site it does not know by name', () => {
    expect(linkShown('https://rohit.dev/')).toEqual({ site: 'Link', text: 'rohit.dev' });
    expect(linkShown('https://rohit.dev/', 'es').site).toBe('Enlace');
  });
});
