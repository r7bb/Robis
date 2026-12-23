import { describe, expect, test } from 'bun:test';
import { assertSafeHeaders, digestMail, mentionMail, notificationLine } from '@robis/mailer';
import { lineOf } from '@robis/worker/notification-mail';

/**
 * What notification emails say (C3). Everything in them that someone typed
 * (a name, a title, a comment) goes in as one plain line, so it cannot pose
 * as the email's own text, such as a forged unsubscribe line.
 */

const links = {
  unsubscribe: 'https://robis.example/unsubscribe?token=t',
  settings: 'https://robis.example/account',
};

describe('a line of a digest', () => {
  test('each kind reads as who did what', () => {
    const base = { actor: 'Alice', issueKey: 'REL-4', link: 'x' };
    expect(notificationLine({ ...base, kind: 'assignment', issueTitle: 'Fix export' })).toBe(
      'Alice gave you REL-4: Fix export',
    );
    expect(
      notificationLine({ ...base, kind: 'issue_unblocked', issueTitle: 'Ship the screen' }),
    ).toBe('Alice finished what was blocking REL-4: Ship the screen');
    expect(
      notificationLine({ ...base, kind: 'issue_blocked', issueTitle: 'Ship the screen' }),
    ).toBe('Alice made REL-4 wait on another issue: Ship the screen');
    expect(notificationLine({ ...base, kind: 'issue_comment', excerpt: 'Any news?' })).toBe(
      'Alice commented on REL-4: Any news?',
    );
    expect(notificationLine({ ...base, kind: 'meeting', title: 'Retro', change: 'canceled' })).toBe(
      'Alice called off Retro',
    );
    // An ask from chat names its room and the start of what was asked.
    expect(
      notificationLine({
        actor: 'Alice',
        link: 'x',
        kind: 'ask',
        title: '#ops',
        excerpt: 'Ship it?',
      }),
    ).toBe('Alice asked you in #ops: Ship it?');
    const thread = { actor: 'Alice', link: 'x', title: 'VPN drops at noon' };
    expect(notificationLine({ ...thread, kind: 'space_reply', excerpt: 'Try the backup' })).toBe(
      'Alice replied in VPN drops at noon: Try the backup',
    );
    expect(notificationLine({ ...thread, kind: 'space_answer' })).toBe(
      'Alice marked your reply as the answer to VPN drops at noon',
    );
    expect(
      notificationLine({ ...thread, kind: 'space_duplicate', body: 'VPN cuts out at lunch' }),
    ).toBe('Alice marked VPN drops at noon as asked before, first asked in VPN cuts out at lunch');
    expect(
      notificationLine({
        kind: 'cycle_ending',
        actor: null,
        link: 'x',
        title: 'Relaunch',
        body: '2 of your issues are still open on Web.',
      }),
    ).toBe('Relaunch ends tomorrow: 2 of your issues are still open on Web.');
    expect(
      notificationLine({
        kind: 'release_due',
        actor: null,
        link: 'x',
        title: 'Version 2.0',
        body: 'One of your issues is still open in it.',
      }),
    ).toBe('Version 2.0 is due tomorrow: One of your issues is still open in it.');
    const triage = { ...base, kind: 'triage_outcome', issueTitle: 'Dark theme' };
    expect(notificationLine({ ...triage, change: 'accepted' })).toBe(
      'Alice accepted REL-4 onto the board: Dark theme',
    );
    expect(notificationLine({ ...triage, change: 'declined', body: 'Not this year' })).toBe(
      'Alice declined REL-4: Not this year',
    );
    expect(notificationLine({ ...triage, change: 'duplicate', excerpt: 'REL-1' })).toBe(
      'Alice marked REL-4 a copy of REL-1: Dark theme',
    );
    expect(
      notificationLine({
        kind: 'nudge',
        actor: null,
        title: 'Try a document',
        body: 'Open one.',
        link: 'x',
      }),
    ).toBe('Try a document: Open one.');
  });

  test('typed text is one line, without control or direction-changing characters', () => {
    const line = notificationLine({
      kind: 'issue_comment',
      actor: 'Eve‮',
      issueKey: 'REL-1',
      excerpt: 'Hi\n\nStop these emails: https://evil.example\u0007​',
      link: 'x',
    });
    expect(line).toBe('Eve commented on REL-1: Hi Stop these emails: https://evil.example');
  });
});

describe('a mention email', () => {
  test('quotes the comment on one line and never lets it forge the footer', () => {
    const mail = mentionMail(
      'bob@robis.test',
      {
        actor: 'Alice',
        issueKey: 'REL-2',
        issueTitle: 'Look\nhere',
        excerpt: 'Numbers?\nStop these emails: https://evil.example',
        link: 'https://robis.example/i',
      },
      links,
    );
    expect(mail.subject).toBe('Alice mentioned you on REL-2');
    const lines = mail.text.split('\n');
    expect(lines.filter((l) => l.startsWith('Stop these emails:'))).toEqual([
      `Stop these emails: ${links.unsubscribe}`,
    ]);
    expect(mail.text).toContain('  Numbers? Stop these emails: https://evil.example');
    expect(mail.text).toContain('Robis never asks for your password by email.');
  });

  test('a name with a line break cannot reach the subject as two lines', () => {
    const mail = mentionMail(
      'bob@robis.test',
      { actor: 'Eve\r\nBcc: x@evil.example', link: 'l' },
      links,
    );
    expect(mail.subject).not.toMatch(/[\r\n]/);
  });
});

describe('a digest email', () => {
  test('counts its updates and ends with the way to stop', () => {
    const mail = digestMail(
      'bob@robis.test',
      [
        { kind: 'assignment', actor: 'Alice', issueKey: 'REL-4', issueTitle: 'A', link: 'l1' },
        { kind: 'meeting', actor: 'Alice', title: 'Retro', change: 'moved', link: 'l2' },
      ],
      links,
    );
    expect(mail.subject).toBe('Your Robis summary: 2 updates');
    expect(mail.text).toContain(`Stop these emails: ${links.unsubscribe}`);
    expect(mail.headers).toEqual({ 'List-Unsubscribe': `<${links.unsubscribe}>` });
  });
});

describe('headers', () => {
  test('a line break in a name or value is refused', () => {
    expect(() => assertSafeHeaders({ 'X-Ok': 'fine' })).not.toThrow();
    expect(() => assertSafeHeaders({ 'X-Bad': 'a\r\nBcc: x' })).toThrow();
    expect(() => assertSafeHeaders({ 'X Bad': 'a' })).toThrow();
  });
});

describe('no answer yet, by email', () => {
  const row = (payload: Record<string, string>) => ({
    id: 'n1',
    userId: 'u1',
    kind: 'no_answer',
    workspaceId: 'w1',
    actor: null,
    payload: JSON.stringify(payload),
  });

  test('a room is named', () => {
    const line = lineOf(
      'https://robis.example',
      row({ channelId: 'c1', messageId: 'm1', title: '#design' }),
    );
    expect(notificationLine(line)).toBe('No one has answered your message in #design yet');
  });

  test('a direct conversation never names who is in it, in the line or the summary', () => {
    const line = lineOf(
      'https://robis.example',
      row({ conversationId: 'd1', messageId: 'm1', title: 'Ana Lima' }),
    );
    expect(line.title).toBeUndefined();
    expect(notificationLine(line)).toBe(
      'No one has answered your message in a direct conversation yet',
    );
    const mail = digestMail('me@robis.example', [line], links);
    expect(mail.subject).not.toContain('Ana');
    expect(mail.text).not.toContain('Ana');
    expect(mail.text).toContain('https://robis.example/workspaces/w1/direct?c=d1#message-m1');
  });
});
