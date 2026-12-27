import { describe, expect, test } from 'bun:test';
import {
  bearerTokenMatches,
  eventTime,
  MAIL_EVENTS_MAX,
  parseMailEvents,
} from '@robis/api/mail-events';
import { mailAddressHash, mailAddressHashes, normaliseAddress } from '@robis/database';
import { MemoryMailer } from '@robis/mailer';
import { isComplaint, MAIL_STOP_REASONS, mailStopReasonOf } from '@robis/shared';
import { sendingAs, suppressingMailer } from '@robis/worker/mail-suppression';

/**
 * Bounces and complaints, the parts that need no database: which of the
 * provider's events stop mail, reading what its webhook posts, the token
 * check, and the fingerprint an address is kept by.
 */

const NOW = new Date('2026-12-27T12:00:00Z');
const NOW_S = Math.floor(NOW.getTime() / 1000);
const TOKEN = 'a'.repeat(16) + 'b'.repeat(16) + 'c'.repeat(16);

describe('which events stop mail', () => {
  test('a hard bounce, an invalid address, a block and a complaint stop it', () => {
    for (const reason of ['hard_bounce', 'invalid_email', 'blocked', 'spam']) {
      expect(mailStopReasonOf(reason)).toBe(reason as (typeof MAIL_STOP_REASONS)[number]);
    }
    expect(MAIL_STOP_REASONS).toHaveLength(4);
  });

  test('every other event stops nothing, a soft bounce included', () => {
    for (const event of [
      'soft_bounce',
      'delivered',
      'request',
      'opened',
      'unique_opened',
      'click',
      'deferred',
      'unsubscribed',
      'error',
      'proxy_open',
      'something_new',
      '',
    ]) {
      expect(mailStopReasonOf(event)).toBeNull();
    }
  });

  test('read without regard to case or spaces around it', () => {
    expect(mailStopReasonOf('  HARD_BOUNCE ')).toBe('hard_bounce');
  });

  test('only spam is a complaint', () => {
    expect(isComplaint('spam')).toBe(true);
    expect(isComplaint('hard_bounce')).toBe(false);
    expect(isComplaint('invalid_email')).toBe(false);
    expect(isComplaint('blocked')).toBe(false);
  });
});

describe('reading the webhook', () => {
  const event = (fields: Record<string, unknown>) => ({
    event: 'hard_bounce',
    email: 'Ada@Example.com',
    ts_event: NOW_S - 60,
    id: 1,
    'message-id': '<x@example.com>',
    subject: 'Reset your password',
    reason: 'mailbox does not exist',
    ...fields,
  });

  test('one event as an object, with only three fields read', () => {
    const parsed = parseMailEvents(event({}), NOW);
    expect(parsed).toEqual({
      events: [
        {
          reason: 'hard_bounce',
          email: 'Ada@Example.com',
          at: new Date((NOW_S - 60) * 1000),
        },
      ],
      unreadable: 0,
    });
    expect(Object.keys(parsed!.events[0]!).sort()).toEqual(['at', 'email', 'reason']);
  });

  test('a batch as an array, ignored events kept with no reason', () => {
    const parsed = parseMailEvents(
      [event({}), event({ event: 'delivered' }), event({ event: 'spam', email: 'b@example.com' })],
      NOW,
    );
    expect(parsed?.events.map((e) => e.reason)).toEqual(['hard_bounce', null, 'spam']);
    expect(parsed?.unreadable).toBe(0);
  });

  test('junk in a batch is counted and skipped, the rest still read', () => {
    const parsed = parseMailEvents(
      [
        event({}),
        null,
        42,
        'hard_bounce',
        [],
        { event: 'hard_bounce' },
        { email: 'a@example.com' },
        event({ email: 'not an address' }),
        event({ email: 'no-at-sign' }),
        event({ email: `${'a'.repeat(320)}@example.com` }),
        event({ event: 'x'.repeat(65) }),
        event({ event: 7 }),
      ],
      NOW,
    );
    expect(parsed?.events).toHaveLength(1);
    expect(parsed?.unreadable).toBe(11);
  });

  test('neither an object nor an array is refused', () => {
    for (const body of [null, undefined, 'text', 3, true]) {
      expect(parseMailEvents(body, NOW)).toBeNull();
    }
  });

  test('more than the cap is refused whole; the cap itself is read', () => {
    const full = Array.from({ length: MAIL_EVENTS_MAX }, () => event({}));
    expect(parseMailEvents(full, NOW)?.events).toHaveLength(MAIL_EVENTS_MAX);
    expect(parseMailEvents([...full, event({})], NOW)).toBeNull();
  });

  test('an empty batch is read as nothing', () => {
    expect(parseMailEvents([], NOW)).toEqual({ events: [], unreadable: 0 });
  });

  test('an unreadable time does not drop the event', () => {
    const parsed = parseMailEvents(event({ ts_event: { nested: true }, ts: 'soon' }), NOW);
    expect(parsed?.events[0]?.at).toEqual(NOW);
  });
});

describe('when an event happened', () => {
  test('ts_event first, then ts, then now', () => {
    expect(eventTime({ ts_event: NOW_S - 10, ts: NOW_S - 99 }, NOW)).toEqual(
      new Date((NOW_S - 10) * 1000),
    );
    expect(eventTime({ ts: NOW_S - 99 }, NOW)).toEqual(new Date((NOW_S - 99) * 1000));
    expect(eventTime({}, NOW)).toEqual(NOW);
  });

  test('a time before 2020 or over a day ahead is not believed', () => {
    expect(eventTime({ ts_event: 1000 }, NOW)).toEqual(NOW);
    expect(eventTime({ ts_event: NOW_S + 2 * 24 * 60 * 60 }, NOW)).toEqual(NOW);
    expect(eventTime({ ts_event: NOW_S + 60 }, NOW)).toEqual(new Date((NOW_S + 60) * 1000));
  });

  test('digits in a string are read as seconds', () => {
    const parsed = parseMailEvents(
      { event: 'spam', email: 'a@example.com', ts_event: String(NOW_S - 5) },
      NOW,
    );
    expect(parsed?.events[0]?.at).toEqual(new Date((NOW_S - 5) * 1000));
  });
});

describe('the bearer token', () => {
  test('the right token passes, in any case of the scheme and with spaces', () => {
    expect(bearerTokenMatches(`Bearer ${TOKEN}`, TOKEN)).toBe(true);
    expect(bearerTokenMatches(`bearer ${TOKEN}`, TOKEN)).toBe(true);
    expect(bearerTokenMatches(`Bearer   ${TOKEN}  `, TOKEN)).toBe(true);
  });

  test('a wrong, short, longer or missing token fails', () => {
    expect(bearerTokenMatches(`Bearer ${TOKEN.slice(1)}x`, TOKEN)).toBe(false);
    expect(bearerTokenMatches(`Bearer ${TOKEN.slice(0, -1)}`, TOKEN)).toBe(false);
    expect(bearerTokenMatches(`Bearer ${TOKEN}x`, TOKEN)).toBe(false);
    expect(bearerTokenMatches('Bearer ', TOKEN)).toBe(false);
    expect(bearerTokenMatches('', TOKEN)).toBe(false);
    expect(bearerTokenMatches(undefined, TOKEN)).toBe(false);
  });

  test('another scheme, or the token alone, fails', () => {
    expect(bearerTokenMatches(TOKEN, TOKEN)).toBe(false);
    expect(bearerTokenMatches(`Basic ${TOKEN}`, TOKEN)).toBe(false);
    expect(bearerTokenMatches(`Bearer ${TOKEN} extra`, TOKEN)).toBe(false);
  });

  test('nothing passes when no token is set', () => {
    expect(bearerTokenMatches('Bearer ', '')).toBe(false);
    expect(bearerTokenMatches(`Bearer ${TOKEN}`, '')).toBe(false);
  });
});

describe('the fingerprint an address is kept by', () => {
  const secret = Buffer.alloc(32, 7);
  const other = Buffer.alloc(32, 8);

  test('addresses are trimmed and lowercased', () => {
    expect(normaliseAddress('  Ada@Example.COM ')).toBe('ada@example.com');
  });

  test('the same address however it is written, 64 hex characters, never the address', () => {
    const hash = mailAddressHash(secret, 'ada@example.com');
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(mailAddressHash(secret, ' ADA@example.com ')).toBe(hash);
    expect(hash).not.toContain('ada');
  });

  test('another address or another key gives another fingerprint', () => {
    const hash = mailAddressHash(secret, 'ada@example.com');
    expect(mailAddressHash(secret, 'bob@example.com')).not.toBe(hash);
    expect(mailAddressHash(other, 'ada@example.com')).not.toBe(hash);
  });

  test('keyed for this purpose: not a plain SHA-256 or an HMAC with the audit key itself', async () => {
    const { createHash, createHmac } = await import('node:crypto');
    const hash = mailAddressHash(secret, 'ada@example.com');
    expect(hash).not.toBe(createHash('sha256').update('ada@example.com').digest('hex'));
    expect(hash).not.toBe(createHmac('sha256', secret).update('ada@example.com').digest('hex'));
  });

  test('written under the current key, looked up under every key held', () => {
    const keyring = {
      currentId: 'new',
      keys: new Map([
        ['old', other],
        ['new', secret],
      ]),
    };
    const { current, all } = mailAddressHashes('Ada@example.com', keyring);
    expect(current).toBe(mailAddressHash(secret, 'ada@example.com'));
    expect(all).toEqual([current, mailAddressHash(other, 'ada@example.com')]);
  });
});

describe('the mailer that skips stopped addresses', () => {
  test('outside a mail job it refuses to send, so nothing skips the check', async () => {
    const inner = new MemoryMailer();
    const mailer = suppressingMailer(inner);
    await expect(
      mailer.send({ to: 'ada@example.com', subject: 'Hello', text: 'Hi' }),
    ).rejects.toThrow('outside a mail job');
    expect(inner.sent).toHaveLength(0);
  });

  test('an address that can never receive mail goes straight through, with no lookup', async () => {
    const inner = new MemoryMailer();
    const mailer = suppressingMailer(inner);
    await mailer.send({ to: 'agent@robis.invalid', subject: 'Hello', text: 'Hi' });
    expect(inner.sent).toHaveLength(1);
  });

  test('each handler keeps its kind and still runs', async () => {
    const ran: string[] = [];
    const handlers = sendingAs({
      'mail.one': async () => {
        ran.push('one');
      },
    });
    expect(Object.keys(handlers)).toEqual(['mail.one']);
    await handlers['mail.one']!({}, { db: {} as never });
    expect(ran).toEqual(['one']);
  });
});
