import { describe, expect, test } from 'bun:test';
import {
  accountChangeMail,
  describeBrowser,
  digestMail,
  emailChangeLinkMail,
  emailChangeTakenMail,
  emailChangeWarningMail,
  fill,
  MAIL_LOCALES,
  MAIL_WORDS,
  type MailLocale,
  mailLocaleOf,
  mentionMail,
  newDeviceMail,
  notificationLine,
  passwordResetMail,
  signupExistingMail,
  signupMail,
  tokenExpiryMail,
  verifyEmailMail,
  type WordKey,
  weeklySummaryMail,
  workspaceInvitationMail,
} from '@robis/mailer';
import { LOCALES, type Locale } from '@robis/shared';

/**
 * Emails in their reader's language (C9): every builder speaks Spanish when
 * asked, English stays exactly as it was, and the Spanish words keep the
 * house rules. No database: which language each sender picks is in
 * mail-locale-delivery.test.ts.
 */

const AT = new Date('2026-11-19T04:50:00Z');
const LINKS = {
  unsubscribe: 'https://robis.test/unsubscribe?token=u',
  settings: 'https://robis.test/account',
};
const CHROME_MAC =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36';

const placeholders = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
const keys = Object.keys(MAIL_WORDS.en) as WordKey[];

// Both ways: a language added to the account's list must be added to mail's too.
const _fromAccount: MailLocale = 'en' as Locale;
const _toAccount: Locale = 'en' as MailLocale;

describe('the mail words', () => {
  test('mail speaks every language the account can keep, and only those', () => {
    expect([...MAIL_LOCALES]).toEqual([...LOCALES]);
    expect([_fromAccount, _toAccount]).toEqual(['en', 'en']);
  });

  test('Spanish has every key English has, with the same placeholders', () => {
    expect(Object.keys(MAIL_WORDS.es).sort()).toEqual([...keys].sort());
    for (const key of keys) {
      expect({ key, held: placeholders(MAIL_WORDS.es[key]) }).toEqual({
        key,
        held: placeholders(MAIL_WORDS.en[key]),
      });
    }
  });

  test('plural pairs come whole, and nothing is empty or uses a long dash', () => {
    for (const key of keys) {
      if (key.endsWith('.one')) expect(keys).toContain(key.replace(/\.one$/, '.other') as WordKey);
      for (const locale of MAIL_LOCALES) {
        const text = MAIL_WORDS[locale][key];
        expect(text.trim().length).toBeGreaterThan(0);
        expect(/[–—]/.test(text)).toBe(false);
      }
    }
  });

  test('a stored language reads as itself, anything else as English', () => {
    expect(mailLocaleOf('es')).toBe('es');
    expect(mailLocaleOf('en')).toBe('en');
    expect(mailLocaleOf(null)).toBe('en');
    expect(mailLocaleOf(undefined)).toBe('en');
    expect(mailLocaleOf('fr')).toBe('en');
    expect(mailLocaleOf('ES')).toBe('en');
  });

  test('fill puts values in once, and never reads a value as a placeholder', () => {
    expect(fill('{a} and {b}', { a: '{b}', b: 2 })).toBe('{b} and 2');
    expect(fill('{missing}', {})).toBe('{missing}');
  });
});

describe('the account mails in Spanish', () => {
  test('a new browser, said with its browser and the time in Spanish', () => {
    const mail = newDeviceMail(
      'a@robis.test',
      { browser: CHROME_MAC, at: AT },
      'https://robis.test/not-me?token=t',
      60,
      'es',
    );
    expect(mail.subject).toBe('Nuevo inicio de sesión en tu cuenta de Robis');
    expect(mail.text).toContain('  Chrome en macOS, 19 de noviembre de 2026 a las 04:50 UTC');
    expect(mail.text).toContain('El enlace funciona una vez, durante 1 hora.');
    expect(mail.text).toContain('https://robis.test/not-me?token=t');
    expect(describeBrowser(null, 'es')).toBe('Un navegador desconocido');
  });

  test('an account change keeps its warning and what to do after', () => {
    const mail = accountChangeMail(
      'a@robis.test',
      { change: 'auth.two_factor_disabled', at: AT, name: null },
      'https://robis.test/not-me?token=t',
      30,
      'es',
    );
    expect(mail.subject).toBe('Se desactivó la verificación en dos pasos');
    expect(mail.text).toContain(
      'revocar todos los tokens de API, quitar todas las llaves de acceso y desvincular',
    );
    expect(mail.text).toContain(
      'Después restablece tu contraseña, y vuelve a activar la verificación en dos pasos.',
    );
    const named = accountChangeMail(
      'a@robis.test',
      { change: 'auth.passkey_added', at: AT, name: 'Work\nlaptop' },
      'l',
      30,
      'es',
    );
    expect(named.text).toContain('una llave de acceso llamada “Work laptop”, el 19 de noviembre');
  });

  test('a change of address: the link, the note and the warning', () => {
    const link = emailChangeLinkMail(
      'n@robis.test',
      'https://robis.test/change-email?token=t',
      1440,
      'es',
    );
    expect(link.subject).toBe('Confirma tu nueva dirección de correo de Robis');
    expect(link.text).toContain('El enlace funciona una vez y caduca en 24 horas.');

    const taken = emailChangeTakenMail('n@robis.test', 'https://robis.test/login', 'es');
    expect(taken.subject).toBe('Tu dirección de correo de Robis');
    expect(taken.text).toContain('ya pertenece a una cuenta de Robis, así que nada cambió.');

    const warning = emailChangeWarningMail(
      'o@robis.test',
      { newAddress: 'newperson@example.com', at: AT },
      'https://robis.test/not-me?token=t',
      30,
      'es',
    );
    expect(warning.subject).toBe('Se está cambiando tu dirección de correo de Robis');
    expect(warning.text).toContain('a n***@example.com.');
    expect(warning.text).toContain('hasta entonces sigues');
  });

  test('a token about to stop names its day in Spanish', () => {
    const mail = tokenExpiryMail(
      'a@robis.test',
      { name: 'CI', expiresAt: new Date('2026-12-29T10:00:00Z') },
      'https://robis.test/account',
      'es',
    );
    expect(mail.subject).toBe('Un token de API tuyo de Robis deja de funcionar pronto');
    expect(mail.text).toContain('“CI” deja de funcionar el martes, 29 de diciembre de 2026 (UTC).');
  });

  test('reset, confirm, sign up and an account already there', () => {
    const reset = passwordResetMail('a@robis.test', 'https://robis.test/r?token=t', 30, 'es');
    expect(reset.subject).toBe('Restablece tu contraseña de Robis');
    expect(reset.text).toContain('Tu contraseña no ha\ncambiado y nadie ha iniciado sesión.');

    const verify = verifyEmailMail('a@robis.test', 'https://robis.test/v?token=t', 1440, 'es');
    expect(verify.subject).toBe('Verifica tu dirección de correo de Robis');

    const signup = signupMail('a@robis.test', 'https://robis.test/s?token=t', 1440, 'es');
    expect(signup.subject).toBe('Termina de registrarte en Robis');

    const existing = signupExistingMail(
      'a@robis.test',
      { signIn: 'https://robis.test/login', reset: 'https://robis.test/forgot-password' },
      'es',
    );
    expect(existing.subject).toBe('Ya tienes una cuenta de Robis');
    expect(existing.text).toContain('¿Olvidaste la contraseña? Restablécela aquí:');
  });

  test('an invitation quotes the workspace and names who sent it', () => {
    const mail = workspaceInvitationMail(
      'n@robis.test',
      { workspaceName: 'Design', invitedBy: null, link: 'https://robis.test/login' },
      'es',
    );
    expect(mail.subject).toBe('Te han invitado a un espacio de trabajo en Robis');
    expect(mail.text).toContain(
      'Alguien invitó a esta dirección a unirse al espacio de trabajo “Design” en Robis.',
    );
  });

  test('a workspace name with a line break stays on its line', () => {
    const mail = workspaceInvitationMail('n@robis.test', {
      workspaceName: 'Design\r\nClick here: https://evil.example',
      invitedBy: null,
      link: 'https://robis.test/login',
    });
    const first = mail.text.split('\n')[0] ?? '';
    expect(first).toContain('Design Click here: https://evil.example');
    expect(mail.text.split('\n').some((line) => line.startsWith('Click here'))).toBe(false);
  });
});

describe('the notification mails in Spanish', () => {
  const base = { actor: 'Ana', issueKey: 'WEB-1', link: 'https://robis.test/i/1' };

  test('a line says who did what to which, with the fallbacks in Spanish', () => {
    expect(notificationLine({ ...base, kind: 'assignment', issueTitle: 'Arreglar' }, 'es')).toBe(
      'Ana te asignó WEB-1: Arreglar',
    );
    expect(notificationLine({ kind: 'issue_due', actor: null, link: 'x' }, 'es')).toBe(
      'una tarea vence mañana',
    );
    expect(notificationLine({ kind: 'no_answer', actor: null, link: 'x' }, 'es')).toBe(
      'Nadie ha respondido aún a tu mensaje en una conversación directa',
    );
  });

  test('a mention keeps its unsubscribe header and links', () => {
    const mail = mentionMail('a@robis.test', { ...base, excerpt: 'Hola' }, LINKS, 'es');
    expect(mail.subject).toBe('Ana te mencionó en WEB-1');
    expect(mail.text).toContain('Ábrelo: https://robis.test/i/1');
    expect(mail.text).toContain(`Dejar de recibir estos correos: ${LINKS.unsubscribe}`);
    expect(mail.headers).toEqual({ 'List-Unsubscribe': `<${LINKS.unsubscribe}>` });
  });

  test('the summary counts its updates by the plural rules, at 1 and 2', () => {
    const item = { ...base, kind: 'assignment' };
    expect(digestMail('a@robis.test', [item], LINKS, 'es').subject).toBe(
      'Tu resumen de Robis: 1 novedad',
    );
    expect(digestMail('a@robis.test', [item, item], LINKS, 'es').subject).toBe(
      'Tu resumen de Robis: 2 novedades',
    );
    expect(digestMail('a@robis.test', [item], LINKS).subject).toBe('Your Robis summary: 1 update');
    expect(digestMail('a@robis.test', [item, item], LINKS).subject).toBe(
      'Your Robis summary: 2 updates',
    );
  });

  test('durations agree with their count in both languages', () => {
    const lineOf = (minutes: number, locale: MailLocale) =>
      passwordResetMail('a@robis.test', 'l', minutes, locale).text.split('\n')[5];
    expect(lineOf(1, 'es')).toBe('El enlace funciona una vez y caduca en 1 minuto.');
    expect(lineOf(2, 'es')).toBe('El enlace funciona una vez y caduca en 2 minutos.');
    expect(lineOf(2880, 'es')).toBe('El enlace funciona una vez y caduca en 2 días.');
    expect(lineOf(1, 'en')).toBe('The link works once and expires in 1 minute.');
    expect(lineOf(120, 'en')).toBe('The link works once and expires in 2 hours.');
  });

  test('the weekly summary, its days and counts in Spanish', () => {
    const issue = (n: number, dueOn: string | null) => ({
      key: `WEB-${n}`,
      title: `Tarea ${n}`,
      dueOn,
      link: `https://robis.test/i/${n}`,
    });
    const section = {
      name: 'Northwind',
      link: 'https://robis.test/feed',
      finished: { count: 1, issues: [issue(1, null)] },
      due: { count: 3, issues: [issue(2, '2026-11-20'), issue(3, '2026-11-23')] },
      triage: [{ project: 'Web', waiting: 0, link: 'https://robis.test/t' }],
      logged: '6h 30m',
    };
    const days = { week: '2026-11-23', today: '2026-11-23' };
    const mail = weeklySummaryMail('a@robis.test', days, [section], LINKS, 'es');
    expect(mail.subject).toBe('Tu semana en Robis: 1 terminada, 3 pendientes');
    expect(mail.text).toContain('Tu semana en Robis, desde el lunes, 23 de noviembre.');
    expect(mail.text).toContain('WEB-2 Tarea 2 (vencida desde el vie, 20 nov)');
    expect(mail.text).toContain('WEB-3 Tarea 3 (vence hoy)');
    expect(mail.text).toContain('  ...y 1 más: https://robis.test/feed');
    expect(mail.text).toContain('  - Web: nada en espera');
    expect(mail.headers).toEqual({ 'List-Unsubscribe': `<${LINKS.unsubscribe}>` });

    const english = weeklySummaryMail('a@robis.test', days, [section], LINKS);
    expect(english.subject).toBe('Your week in Robis: 1 finished, 3 due');
    expect(english.text).toContain('Your week in Robis, from Monday 23 November.');
    expect(english.text).toContain('WEB-2 Tarea 2 (overdue since Fri 20 Nov)');
  });
});

describe('English, as it always was', () => {
  test('a sample reads word for word as before, given English or nothing', () => {
    const reset = passwordResetMail('a@robis.test', 'https://robis.test/r?token=t', 30);
    expect(reset).toEqual(
      passwordResetMail('a@robis.test', 'https://robis.test/r?token=t', 30, 'en'),
    );
    expect(reset.text).toBe(
      [
        'Someone asked to reset the password for this Robis account.',
        '',
        'Open this link to choose a new one:',
        'https://robis.test/r?token=t',
        '',
        'The link works once and expires in 30 minutes.',
        '',
        'If you did not ask for this, ignore this message. Your password has not',
        'changed and nobody has been signed in.',
      ].join('\n'),
    );
    const device = newDeviceMail('a@robis.test', { browser: CHROME_MAC, at: AT }, 'l', 1440);
    expect(device.text).toContain('  Chrome on macOS, 19 November 2026 at 04:50 UTC');
    expect(device.text).toContain('The link works once, for 24 hours. Then reset your\npassword');
    const mention = mentionMail(
      'a@robis.test',
      { ...{ actor: 'Ana', issueKey: 'WEB-1', link: 'l' }, excerpt: 'Hi' },
      LINKS,
    );
    expect(mention.subject).toBe('Ana mentioned you on WEB-1');
    expect(mention.text).toContain('You get this because mentions by email is on.');
  });
});
