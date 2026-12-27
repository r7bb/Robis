import { describe, expect, test } from 'bun:test';
import { createHmac, generateKeyPairSync, sign } from 'node:crypto';
import { commandOf, discordRequestOf, slackRequestOf } from '@robis/api/chat-commands';
import { isFresh, slackSignature, verifyDiscord, verifySlack } from '@robis/api/chat-verify';
import {
  CHAT_EXCERPT_MAX,
  chatEventFor,
  chatEventsOf,
  discordEscape,
  isChatVerifyKey,
  isChatWebhookUrl,
  keyEnding,
  slackEscape,
} from '@robis/shared';
import { API_LOG_FORMAT } from '@robis/telemetry/log';
import {
  type ChatPostFacts,
  chatMessage,
  discordMessage,
  excerptOf,
  plainText,
  slackMessage,
  statusLabel,
} from '@robis/worker/chat-messages';
import Fastify from 'fastify';

/**
 * Slack and Discord, the parts that need no database: who signed a command
 * and when, what was asked, which events a board posts, which addresses are
 * taken, and what a post says in each one's own shape.
 */

const NOW = 1_767_000_000_000;
const SECONDS = String(NOW / 1000);

describe('a command from Slack', () => {
  const secret = 'a1b2c3d4e5f60718293a4b5c6d7e8f90';
  const body = Buffer.from('team_id=T0001&user_id=U2147&command=%2Frobis&text=new+Fix+the+menu');

  test('is signed as Slack documents: v0, HMAC-SHA256 over "v0:<time>:<body>"', () => {
    const expected = `v0=${createHmac('sha256', secret).update(`v0:${SECONDS}:${body.toString()}`).digest('hex')}`;
    expect(slackSignature(secret, SECONDS, body)).toBe(expected);
  });

  test('is believed only with the right signature, within five minutes', () => {
    const signature = slackSignature(secret, SECONDS, body);
    const at = (timestamp: string, sig = signature, now = NOW) =>
      verifySlack({ secret, timestamp, signature: sig, body, now });
    expect(at(SECONDS)).toBe('ok');
    // Five minutes either way is fine; a second more is not, even signed.
    expect(at(SECONDS, signature, NOW + 300_000)).toBe('ok');
    expect(at(SECONDS, signature, NOW + 301_000)).toBe('stale');
    expect(at(SECONDS, signature, NOW - 301_000)).toBe('stale');
    // Another secret, another body, another time, or nothing at all.
    expect(
      verifySlack({ secret: 'x'.repeat(32), timestamp: SECONDS, signature, body, now: NOW }),
    ).toBe('bad signature');
    expect(
      verifySlack({
        secret,
        timestamp: SECONDS,
        signature,
        body: Buffer.from('text=new+x'),
        now: NOW,
      }),
    ).toBe('bad signature');
    expect(at(String(NOW / 1000 + 1))).toBe('bad signature');
    expect(at(SECONDS, '')).toBe('bad signature');
    expect(
      verifySlack({ secret, timestamp: undefined, signature: undefined, body, now: NOW }),
    ).toBe('bad signature');
  });

  test('a time that is not whole seconds is never fresh', () => {
    expect(isFresh(SECONDS, NOW)).toBe(true);
    expect(isFresh(`${SECONDS}.5`, NOW)).toBe(false);
    expect(isFresh('', NOW)).toBe(false);
    expect(isFresh('-1', NOW)).toBe(false);
  });

  test('says who typed it, by team and user, and what they asked', () => {
    expect(slackRequestOf(body)).toEqual({
      kind: 'command',
      externalId: 'T0001:U2147',
      command: { kind: 'new', title: 'Fix the menu' },
    });
    expect(slackRequestOf(Buffer.from('ssl_check=1&token=x'))).toEqual({ kind: 'ssl_check' });
    // Ids of the wrong shape are nobody.
    expect(slackRequestOf(Buffer.from('team_id=T1&user_id=U%3A2&text=link'))).toBeNull();
    expect(slackRequestOf(Buffer.from('text=link'))).toBeNull();
  });
});

describe('a command from Discord', () => {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const raw = publicKey.export({ format: 'der', type: 'spki' }).subarray(-32).toString('hex');
  const body = Buffer.from(JSON.stringify({ type: 1 }));
  const signed = (timestamp: string, bytes = body) =>
    sign(null, Buffer.concat([Buffer.from(timestamp), bytes]), privateKey).toString('hex');

  test('is believed only when the app’s key signed the time and body, within five minutes', () => {
    const signature = signed(SECONDS);
    const check = (fields: Partial<Parameters<typeof verifyDiscord>[0]>) =>
      verifyDiscord({ publicKey: raw, timestamp: SECONDS, signature, body, now: NOW, ...fields });
    expect(check({})).toBe('ok');
    expect(check({ now: NOW + 301_000 })).toBe('stale');
    expect(check({ body: Buffer.from('{"type":2}') })).toBe('bad signature');
    expect(check({ timestamp: String(NOW / 1000 + 1) })).toBe('bad signature');
    expect(check({ signature: signature.replace(/^./, signature[0] === 'a' ? 'b' : 'a') })).toBe(
      'bad signature',
    );
    expect(check({ signature: 'not hex' })).toBe('bad signature');
    expect(check({ publicKey: '00'.repeat(32) })).toBe('bad signature');
    expect(check({ publicKey: 'short' })).toBe('bad signature');
  });

  test('checks the RFC 8032 test vector, a signature over nothing', () => {
    // RFC 8032 section 7.1, test 1: an empty message. Its time is empty
    // too, so the signature is good and the request merely stale.
    expect(
      verifyDiscord({
        publicKey: 'd75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a',
        timestamp: '',
        signature:
          'e5564300c360ac729086e2cc806e828a84877f1eb8e5d974d873e065224901555fb8821590a33bacc61e39701cf9b46bd25bf5f0595bbe24655141438e7a100b',
        body: Buffer.alloc(0),
        now: NOW,
      }),
    ).toBe('stale');
  });

  test('says who typed it and what they asked, in a server or a direct message', () => {
    expect(discordRequestOf({ type: 1 })).toEqual({ kind: 'ping' });
    const command = (
      options: unknown,
      who: object = { member: { user: { id: '80351110224678912' } } },
    ) => discordRequestOf({ type: 2, data: { name: 'robis', options }, ...who });
    expect(
      command([
        { type: 1, name: 'new', options: [{ type: 3, name: 'title', value: '  Fix it ' }] },
      ]),
    ).toEqual({
      kind: 'command',
      externalId: '80351110224678912',
      command: { kind: 'new', title: 'Fix it' },
    });
    expect(command([{ type: 1, name: 'link' }], { user: { id: '42' } })).toEqual({
      kind: 'command',
      externalId: '42',
      command: { kind: 'link' },
    });
    expect(command([{ type: 1, name: 'unlink' }])?.kind).toBe('command');
    expect(command([{ type: 1, name: 'dance' }])).toMatchObject({ command: { kind: 'help' } });
    // Someone else's command, no one, or nonsense: nothing.
    expect(discordRequestOf({ type: 2, data: { name: 'other' }, user: { id: '1' } })).toBeNull();
    expect(command([], { user: { id: 'abc' } })).toBeNull();
    expect(discordRequestOf(null)).toBeNull();
    expect(discordRequestOf('ping')).toBeNull();
  });
});

describe('the words after /robis', () => {
  test('are read as one of new, link or unlink, else help', () => {
    expect(commandOf('new   Fix the   menu ')).toEqual({ kind: 'new', title: 'Fix the   menu' });
    expect(commandOf('NEW x')).toEqual({ kind: 'new', title: 'x' });
    expect(commandOf('new')).toEqual({ kind: 'new', title: '' });
    expect(commandOf('link')).toEqual({ kind: 'link' });
    expect(commandOf(' unlink ')).toEqual({ kind: 'unlink' });
    expect(commandOf('link someone else')).toEqual({ kind: 'help' });
    expect(commandOf('')).toEqual({ kind: 'help' });
    expect(commandOf('delete everything')).toEqual({ kind: 'help' });
  });
});

describe('which news a board posts', () => {
  test('from the audit trail’s events', () => {
    expect(chatEventsOf('issue.created', { key: 'WEB-1' })).toEqual(['issue_created']);
    expect(chatEventsOf('issue.created', { triage: true })).toEqual([]);
    expect(chatEventsOf('issue.triage_accepted', {})).toEqual(['issue_created']);
    expect(chatEventsOf('comment.created', { issueId: 'x' })).toEqual(['comment']);
    expect(chatEventsOf('issue.status_changed', { to: 'IN_PROGRESS' })).toEqual(['status_changed']);
    expect(chatEventsOf('issue.status_changed', { to: 'DONE' })).toEqual([
      'issue_done',
      'status_changed',
    ]);
    const held = { to: 'IN_REVIEW', reason: 'awaiting_approval' };
    expect(chatEventsOf('issue.status_changed', held)).toEqual([
      'approval_asked',
      'status_changed',
    ]);
    expect(chatEventsOf('issue.updated', held)).toEqual(['approval_asked']);
    expect(chatEventsOf('issue.updated', { fields: ['title'] })).toEqual([]);
    expect(chatEventsOf('member.joined', {})).toEqual([]);
    expect(chatEventsOf('issue.created', null)).toEqual(['issue_created']);
  });

  test('once, as the most particular kind the feed wants', () => {
    const done = chatEventsOf('issue.status_changed', { to: 'DONE' });
    expect(chatEventFor(done, ['status_changed', 'issue_done'])).toBe('issue_done');
    expect(chatEventFor(done, ['status_changed'])).toBe('status_changed');
    expect(chatEventFor(done, ['comment'])).toBeNull();
  });
});

describe('a feed’s address', () => {
  test('is only ever Slack’s or Discord’s own incoming webhook', () => {
    expect(isChatWebhookUrl('slack', 'https://hooks.slack.com/services/T000/B000/XXXXyyyy')).toBe(
      true,
    );
    expect(isChatWebhookUrl('discord', 'https://discord.com/api/webhooks/1234/abc_DEF-9')).toBe(
      true,
    );
    expect(isChatWebhookUrl('discord', 'https://discordapp.com/api/webhooks/1234/abc')).toBe(true);
    expect(isChatWebhookUrl('discord', 'https://discord.com/api/v10/webhooks/1234/abc')).toBe(true);
    for (const url of [
      'http://hooks.slack.com/services/T000/B000/XXXX',
      'https://hooks.slack.com:8443/services/T000/B000/XXXX',
      'https://hooks.slack.com.evil.example/services/T000/B000/XXXX',
      'https://evil.example/services/T000/B000/XXXX',
      'https://user:pass@hooks.slack.com/services/T000/B000/XXXX',
      'https://hooks.slack.com/services/T000/B000/XXXX?redirect=1',
      'https://hooks.slack.com/services/T000/B000/../../x',
      'https://hooks.slack.com/workflows/T000/A000/1/x',
      'https://discord.com/api/webhooks/1234/abc',
      'not a url',
    ]) {
      expect(isChatWebhookUrl('slack', url), url).toBe(false);
    }
    for (const url of [
      'https://discord.com/api/channels/1234/messages',
      'https://cdn.discordapp.com/api/webhooks/1234/abc',
      'https://discord.com/api/webhooks/1234/abc#x',
      'https://discord.gg/api/webhooks/1234/abc',
      'https://hooks.slack.com/services/T000/B000/XXXX',
    ]) {
      expect(isChatWebhookUrl('discord', url), url).toBe(false);
    }
  });

  test('and an app’s key has its own shape; only its last four are shown again', () => {
    expect(isChatVerifyKey('slack', 'a1b2c3d4e5f60718293a4b5c6d7e8f90')).toBe(true);
    expect(isChatVerifyKey('slack', 'short')).toBe(false);
    expect(isChatVerifyKey('discord', 'ab'.repeat(32))).toBe(true);
    expect(isChatVerifyKey('discord', 'a1b2c3d4e5f60718293a4b5c6d7e8f90')).toBe(false);
    expect(keyEnding('https://hooks.slack.com/services/T000/B000/XXXXyyyy')).toBe('yyyy');
  });
});

const FACTS: ChatPostFacts = {
  kind: 'issue_created',
  key: 'WEB-12',
  title: 'Fix <!channel> & *the* [menu](https://evil.example)',
  url: 'https://robis.test/workspaces/w/issues/i',
  board: 'Web App',
  actor: 'Ada',
  status: 'To do',
  excerpt: `First line\n\n${'word '.repeat(80)}`,
  at: new Date('2026-12-26T10:00:00.000Z'),
};

describe('a post', () => {
  test('says what happened in plain words, with the issue’s link', () => {
    expect(plainText(FACTS)).toBe(`Ada filed WEB-12: ${FACTS.title} ${FACTS.url}`);
    expect(plainText({ ...FACTS, kind: 'status_changed', status: 'In review' })).toStartWith(
      'Ada moved WEB-12 to In review:',
    );
    expect(plainText({ ...FACTS, kind: 'issue_done', actor: null })).toStartWith(
      'Robis finished WEB-12:',
    );
    expect(plainText({ ...FACTS, kind: 'approval_asked' })).toStartWith(
      'WEB-12 is waiting for approval:',
    );
    expect(plainText({ ...FACTS, kind: 'comment' })).toStartWith('Ada commented on WEB-12:');
  });

  test('carries no more than two hundred characters of a description or comment', () => {
    const cut = excerptOf(FACTS.excerpt)!;
    expect(cut.length).toBe(CHAT_EXCERPT_MAX);
    expect(cut).toStartWith('First line word');
    expect(cut.endsWith('…')).toBe(true);
    expect(excerptOf('  short  ')).toBe('short');
    expect(excerptOf('   ')).toBeNull();
    expect(excerptOf(null)).toBeNull();
  });

  test('in Slack is Block Kit, with everything a person wrote escaped', () => {
    const message = slackMessage(FACTS);
    expect(message.text).toBe(slackEscape(plainText(FACTS)));
    expect(message.text).not.toContain('<!channel>');
    expect(message.text).toContain('&lt;!channel&gt; &amp;');
    expect(message.blocks.map((b) => b.type)).toEqual(['section', 'section', 'context']);
    expect(JSON.parse(JSON.stringify(message.blocks[1]))).toEqual({
      type: 'section',
      text: { type: 'plain_text', text: excerptOf(FACTS.excerpt), emoji: false },
    });
    expect(JSON.stringify(message.blocks[2])).toContain(`<${FACTS.url}|Open WEB-12 in Robis>`);
    expect(message.unfurl_links).toBe(false);
    // Nothing to quote when there is nothing written.
    expect(slackMessage({ ...FACTS, excerpt: null }).blocks).toHaveLength(2);
  });

  test('in Discord is an embed that pings nobody, with markdown escaped', () => {
    const message = discordMessage({ ...FACTS, kind: 'issue_done' });
    expect(message.allowed_mentions).toEqual({ parse: [] });
    const [embed] = message.embeds;
    expect(embed!.url).toBe(FACTS.url);
    expect(embed!.title).toBe(discordEscape(`WEB-12 ${FACTS.title}`));
    expect(embed!.title).toContain('\\[menu\\]\\(https://evil.example\\)');
    expect(embed!.footer).toEqual({ text: 'Web App' });
    expect(embed!.timestamp).toBe('2026-12-26T10:00:00.000Z');
    expect(embed!.color).toBe(0x84cc16);
    expect(message.content).toBe(discordEscape(`Ada finished WEB-12: ${FACTS.title}`));
    const long = discordMessage({ ...FACTS, title: 'x'.repeat(300) }).embeds[0]!.title;
    expect(long.length).toBeLessThanOrEqual(256);
    expect(chatMessage('discord', FACTS)).toEqual(discordMessage(FACTS));
    expect(chatMessage('slack', FACTS)).toEqual(slackMessage(FACTS));
  });

  test('names a status by the board’s own name, else the category’s', () => {
    expect(statusLabel('IN_REVIEW', 'QA')).toBe('QA');
    expect(statusLabel('IN_REVIEW', null)).toBe('In review');
    expect(statusLabel('CANCELED', undefined)).toBe('Cancelled');
    expect(statusLabel(undefined, undefined)).toBe('');
  });
});

describe('the logs', () => {
  test('never hold an app’s key, a webhook address or a command’s signature', () => {
    const lines: string[] = [];
    const app = Fastify({
      logger: { ...API_LOG_FORMAT, stream: { write: (line: string) => lines.push(line) } },
    });
    app.log.info(
      {
        verifyKey: 'slack-signing-secret',
        body: { webhookUrl: 'https://hooks.slack.com/services/T/B/secret-part', secret: 's3' },
        req: { headers: { 'x-slack-signature': 'v0=abc', 'x-signature-ed25519': 'def' } },
      },
      'asked',
    );
    const line = lines.join('');
    for (const value of ['slack-signing-secret', 'secret-part', 's3', 'v0=abc', '"def"']) {
      expect(line).not.toContain(value);
    }
    expect(line).toContain('[redacted]');
  });
});
