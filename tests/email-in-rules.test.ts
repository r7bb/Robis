import { describe, expect, test } from 'bun:test';
import { mailComment, mailDescription, mailPayload } from '@robis/api/email-in-payload';
import {
  checkMailSignature,
  SIGNATURE_TOLERANCE_SECONDS,
  signMail,
} from '@robis/api/email-in-signature';
import {
  decodeEntities,
  htmlToText,
  isAutomatedMail,
  keyTag,
  mailWords,
  messageKey,
  referencedKeys,
  screenMail,
  senderAddress,
  subjectTitle,
  trimQuoted,
} from '@robis/api/email-in-text';
import { loggableUrl } from '@robis/api/tracing';
import { boardAddress, boardSlug, emailHookPath, normaliseDomain } from '@robis/shared';

/**
 * Email in, the rules on their own: the Worker's signature, HTML made
 * plain, the quoted thread cut, the issue key a subject names, the keys
 * mails are known by, and which mail is a machine's.
 */

const NOW = 1_800_000_000;
const BODY = '{"from":"sam@example.com"}';

describe('the signature', () => {
  const headers = (timestamp: number, secret = 'secret', body = BODY) => ({
    timestamp: String(timestamp),
    signature: signMail(secret, String(timestamp), body),
  });

  test('a body signed with the secret just now is believed', () => {
    expect(checkMailSignature('secret', headers(NOW), BODY, NOW)).toBe('ok');
  });

  test('it is an HMAC-SHA256 over the time, a full stop and the body, in hex', () => {
    const signature = signMail('secret', '1', 'x');
    expect(signature).toMatch(/^sha256=[0-9a-f]{64}$/);
    expect(signMail('secret', '1', 'x')).toBe(signature);
    expect(signMail('secret', '1.', 'x')).not.toBe(signature);
  });

  test('another secret, another body or a changed time is wrong', () => {
    expect(checkMailSignature('other', headers(NOW), BODY, NOW)).toBe('wrong');
    expect(checkMailSignature('secret', headers(NOW), `${BODY} `, NOW)).toBe('wrong');
    const signed = headers(NOW);
    expect(checkMailSignature('secret', { ...signed, timestamp: String(NOW + 1) }, BODY, NOW)).toBe(
      'wrong',
    );
  });

  test('within five minutes either way it holds; past that it is stale', () => {
    const edge = SIGNATURE_TOLERANCE_SECONDS;
    expect(checkMailSignature('secret', headers(NOW - edge), BODY, NOW)).toBe('ok');
    expect(checkMailSignature('secret', headers(NOW + edge), BODY, NOW)).toBe('ok');
    expect(checkMailSignature('secret', headers(NOW - edge - 1), BODY, NOW)).toBe('stale');
    expect(checkMailSignature('secret', headers(NOW + edge + 1), BODY, NOW)).toBe('stale');
  });

  test('missing headers, a time that is not a number or a short signature are refused', () => {
    expect(checkMailSignature('secret', { timestamp: undefined, signature: 'x' }, BODY, NOW)).toBe(
      'missing',
    );
    expect(
      checkMailSignature('secret', { timestamp: String(NOW), signature: undefined }, BODY, NOW),
    ).toBe('missing');
    expect(checkMailSignature('secret', { timestamp: 'soon', signature: 'x' }, BODY, NOW)).toBe(
      'wrong',
    );
    expect(
      checkMailSignature('secret', { timestamp: String(NOW), signature: 'sha256=ab' }, BODY, NOW),
    ).toBe('wrong');
  });
});

describe('HTML made plain', () => {
  test('tags go, blocks and line breaks become new lines, list items a dash', () => {
    const html =
      '<div>Hello <b>team</b>,</div><p>The printer<br>is on fire.</p><ul><li>One</li><li>Two</li></ul>';
    expect(htmlToText(html)).toBe('Hello team,\n\nThe printer\nis on fire.\n\n- One\n- Two');
  });

  test('scripts, styles, the head and comments say nothing', () => {
    const html =
      '<html><head><title>T</title><style>p{color:red}</style></head><body><!-- hidden --><script>alert(1)</script><p>Kept</p></body></html>';
    expect(htmlToText(html)).toBe('Kept');
  });

  test('entities are decoded once, so escaped markup stays words', () => {
    expect(htmlToText('<p>&lt;script&gt;alert(1)&lt;/script&gt; &amp; &#39;x&#x27;</p>')).toBe(
      "<script>alert(1)</script> & 'x'",
    );
    expect(decodeEntities('&nbsp;&unknown;&#0;')).toBe(' &unknown;');
  });

  test('an unclosed tag or a script that never ends stops the reading, never hangs', () => {
    expect(htmlToText('Before <p')).toBe('Before');
    const many = '<script>'.repeat(50_000);
    const started = performance.now();
    expect(htmlToText(`Words ${many}`)).toBe('Words');
    expect(performance.now() - started).toBeLessThan(2000);
  });

  test('the text part is used when there is one, the HTML only when not', () => {
    expect(mailWords({ text: 'Plain words', html: '<p>Other</p>' })).toBe('Plain words');
    expect(mailWords({ text: '  ', html: '<p>From HTML</p>' })).toBe('From HTML');
    expect(mailWords({})).toBe('');
  });
});

describe('the quoted thread', () => {
  test('cut at "On ... wrote:"', () => {
    const text =
      'Thanks, that works.\n\nOn Tue, 3 May 2026 at 10:02, Sam <sam@example.com> wrote:\n> Try again?\n> Sam';
    expect(trimQuoted(text)).toBe('Thanks, that works.');
  });

  test('cut at an attribution a mail app wrapped onto two lines', () => {
    const text =
      'Yes.\n\nOn Tue, 3 May 2026 at 10:02, Sam Example\n<sam@example.com> wrote:\n> Earlier';
    expect(trimQuoted(text)).toBe('Yes.');
  });

  test('cut at Outlook’s header block and at "Original Message"', () => {
    const outlook =
      'Done.\n\n________________________________\nFrom: Sam\nSent: Monday\nSubject: Re: x';
    expect(trimQuoted(outlook)).toBe('Done.');
    const fromBlock = 'Done.\n\nFrom: Sam <sam@example.com>\nSent: Monday\nTo: Support';
    expect(trimQuoted(fromBlock)).toBe('Done.');
    const original = 'Done.\n-----Original Message-----\nFrom: Sam';
    expect(trimQuoted(original)).toBe('Done.');
  });

  test('cut at the signature line, and quoted lines left at the end go', () => {
    expect(trimQuoted('Words\n-- \nSam, Acme')).toBe('Words');
    expect(trimQuoted('Words\n\n> quoted\n> more\n')).toBe('Words');
  });

  test('other languages’ attributions are cut too', () => {
    expect(trimQuoted('Gracias\n\nEl mar, 3 may 2026, Sam escribió:\n> hola')).toBe('Gracias');
    expect(trimQuoted('Danke\n\nAm 03.05.2026 schrieb Sam:\n> hallo')).toBe('Danke');
  });

  test('a mail with nothing quoted is kept whole; one that is all quote is not lost', () => {
    expect(trimQuoted('Line one\nLine two')).toBe('Line one\nLine two');
    expect(trimQuoted('> only a quote')).toBe('> only a quote');
    expect(trimQuoted('From the start: this is a request')).toBe(
      'From the start: this is a request',
    );
  });
});

describe('keys in subjects', () => {
  test('the first key in square brackets, upper case', () => {
    expect(keyTag('Re: [sup-12] Printer')).toEqual({ key: 'SUP', number: 12 });
    expect(keyTag('[WEB-3] and [WEB-4]')).toEqual({ key: 'WEB', number: 3 });
  });

  test('a key without brackets, or something else in brackets, is not one', () => {
    expect(keyTag('About SUP-12')).toBeNull();
    expect(keyTag('[urgent] help')).toBeNull();
    expect(keyTag('[12-SUP]')).toBeNull();
  });

  test('a subject as a title: one line, without Re: or Fwd: in front', () => {
    expect(subjectTitle('Re: RE: Fwd: Printer on fire')).toBe('Printer on fire');
    expect(subjectTitle('AW: SV: Drucker')).toBe('Drucker');
    expect(subjectTitle('Line\none')).toBe('Line one');
    expect(subjectTitle('   ')).toBe('Email with no subject');
    expect(subjectTitle('x'.repeat(500))).toHaveLength(200);
  });
});

describe('the keys mails are known by', () => {
  test('a Message-ID with or without brackets is one key, a hash, never the ID', () => {
    const key = messageKey('<abc@mail.example.com>');
    expect(key).toMatch(/^[0-9a-f]{64}$/);
    expect(messageKey(' abc@mail.example.com ')).toBe(key);
    expect(key).not.toContain('abc');
    expect(messageKey('<other@mail.example.com>')).not.toBe(key);
  });

  test('an empty ID or one with spaces is none', () => {
    expect(messageKey('')).toBeNull();
    expect(messageKey('<>')).toBeNull();
    expect(messageKey('<a b@c>')).toBeNull();
  });

  test('a reply names In-Reply-To first, then References from the nearest back', () => {
    const keys: (string | null)[] = referencedKeys('<c@x>', '<a@x> <b@x>\r\n <c@x>');
    expect(keys).toEqual([messageKey('<c@x>'), messageKey('<b@x>'), messageKey('<a@x>')]);
    expect(referencedKeys(null, null) as unknown).toEqual([]);
    expect(referencedKeys('c@x', undefined) as (string | null)[]).toEqual([messageKey('c@x')]);
  });

  test('at most twenty are read', () => {
    const many = Array.from({ length: 50 }, (_, i) => `<m${i}@x>`).join(' ');
    expect(referencedKeys(null, many)).toHaveLength(20);
  });
});

describe('who sent it', () => {
  test('the address in a From line, lower case', () => {
    expect(senderAddress('Sam Example <Sam@Example.com>')).toBe('sam@example.com');
    expect(senderAddress('sam@example.com')).toBe('sam@example.com');
    expect(senderAddress('Sam')).toBeNull();
  });

  test('auto-replies and bounces are a machine’s; people are not', () => {
    expect(isAutomatedMail({ from: 'sam@example.com' })).toBe(false);
    expect(isAutomatedMail({ from: 'sam@example.com', autoSubmitted: 'no' })).toBe(false);
    expect(isAutomatedMail({ from: 'sam@example.com', autoSubmitted: 'auto-replied' })).toBe(true);
    expect(isAutomatedMail({ from: 'MAILER-DAEMON@mx.example.com' })).toBe(true);
    expect(isAutomatedMail({ from: 'Mail System <postmaster@example.com>' })).toBe(true);
    expect(isAutomatedMail({ from: 'not an address' })).toBe(true);
  });
});

describe('which mail is filed', () => {
  test('a person’s mail with a Message-ID is, known by its key', () => {
    expect(screenMail({ from: 'Sam <sam@example.com>', messageId: '<a@x>' })).toEqual({
      sender: 'sam@example.com',
      key: messageKey('<a@x>')!,
    });
  });

  test('no sender, no Message-ID or a machine’s mail is left out, and says why', () => {
    expect(screenMail({ from: 'nobody', messageId: '<a@x>' })).toEqual({ dropped: 'no_sender' });
    expect(screenMail({ from: 'sam@example.com', messageId: '<>' })).toEqual({
      dropped: 'no_message_id',
    });
    expect(
      screenMail({ from: 'sam@example.com', messageId: '<a@x>', autoSubmitted: 'auto-generated' }),
    ).toEqual({ dropped: 'automated' });
  });
});

describe('what is written in', () => {
  test('the description says it came by email and who to reply to, with notes on files left off', () => {
    expect(
      mailDescription('Help', 'sam@example.com', ['a.exe (not a kind of file Robis keeps)']),
    ).toBe(
      'Help\n\nSent by email\nReply to: sam@example.com\n\nNot attached: a.exe (not a kind of file Robis keeps)',
    );
    expect(mailDescription('', 'sam@example.com', [])).toBe(
      'Sent by email\nReply to: sam@example.com',
    );
  });

  test('long words are cut to fit, the footer kept', () => {
    const description = mailDescription('x'.repeat(30_000), 'sam@example.com', []);
    expect(description.length).toBeLessThanOrEqual(20_000);
    expect(description).toContain('cut to fit');
    expect(description.endsWith('Reply to: sam@example.com')).toBe(true);
    expect(mailComment('y'.repeat(20_000), 'sam@example.com', []).length).toBeLessThanOrEqual(
      10_000,
    );
  });

  test('the payload takes what the Worker sends, nulls included', () => {
    const parsed = mailPayload.safeParse({
      from: 'sam@example.com',
      to: 'support@example.com',
      subject: 'Hi',
      text: 'Words',
      html: null,
      messageId: '<a@x>',
      inReplyTo: null,
      references: null,
      autoSubmitted: null,
      attachments: [{ filename: 'a.txt', contentType: 'text/plain', base64: 'aGk=' }],
    });
    expect(parsed.success).toBe(true);
    expect(mailPayload.safeParse({ from: 'sam@example.com' }).success).toBe(false);
  });
});

describe('addresses', () => {
  test('a domain is written plainly, or refused', () => {
    expect(normaliseDomain(' Example.COM. ')).toBe('example.com');
    expect(normaliseDomain('mail.example.co.uk')).toBe('mail.example.co.uk');
    expect(normaliseDomain('localhost')).toBeNull();
    expect(normaliseDomain('exa mple.com')).toBeNull();
    expect(normaliseDomain('-bad.com')).toBeNull();
    expect(normaliseDomain('example.123')).toBeNull();
  });

  test('a board’s part is its name made plain, else its key', () => {
    expect(boardSlug('Customer Support', 'SUP')).toBe('customer-support');
    expect(boardSlug('Café & Co', 'CAF')).toBe('cafe-co');
    expect(boardSlug('日本', 'JP')).toBe('jp');
    expect(boardSlug('A very long board name indeed', 'X')).toBe('a-very-long-board-na');
  });

  test('the whole address needs the domain; the hook names the token', () => {
    expect(boardAddress('support-abc', 'example.com')).toBe('support-abc@example.com');
    expect(boardAddress('support-abc', null)).toBeNull();
    expect(emailHookPath('tok')).toBe('/api/hooks/email/tok');
  });

  test('the hook’s token is never logged', () => {
    expect(loggableUrl('/hooks/email/abcdef')).toBe('/hooks/email/[token]');
  });
});
