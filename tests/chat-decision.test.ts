import { describe, expect, test } from 'bun:test';
import { discordRequestOf, slackRequestOf } from '@robis/api/chat-commands';
import { decisionWordsOf, plainMessageText } from '@robis/api/chat-decision-words';
import { isSlackResponseUrl } from '@robis/api/chat-slack-reply';
import {
  CHAT_DECISION_ACTION,
  chatMessageLink,
  DECISION_STATEMENT_MAX,
  DECISION_TITLE_MAX,
  isChatMessageLink,
  SLACK_DECISION_CALLBACK,
} from '@robis/shared';

/**
 * Recording a decision from a Slack or Discord message (X3), without the
 * database: what each app sends is read carefully, the message's words
 * become a title and a statement within the decision's limits, and the
 * link back goes only to Slack's or Discord's own pages.
 */

const RESPONSE_URL = 'https://hooks.slack.com/app-actions/T0001/21974584944/yk1S9ndf35Q1flup';

/** A Slack message shortcut as Slack posts it: the JSON in a `payload` form field. */
function slackShortcut(overrides: Record<string, unknown> = {}) {
  const payload = {
    type: 'message_action',
    callback_id: SLACK_DECISION_CALLBACK,
    trigger_id: '13345224609.8534564800.6f8ab1f53e13d0cd',
    response_url: RESPONSE_URL,
    team: { id: 'T0001', domain: 'robis-team' },
    channel: { id: 'C0123', name: 'planning' },
    user: { id: 'U2147', username: 'ada.l', name: 'ada.l' },
    message: {
      type: 'message',
      user: 'U9999',
      ts: '1516229207.000133',
      text: 'We use Postgres\nIt keeps the audit trail in one place.',
    },
    ...overrides,
  };
  return Buffer.from(new URLSearchParams({ payload: JSON.stringify(payload) }).toString());
}

/** A Discord message command as Discord posts it. */
function discordMessageCommand(overrides: Record<string, unknown> = {}) {
  return {
    type: 2,
    guild_id: '772904309264089089',
    channel_id: '772908445358620702',
    member: { user: { id: '167348773423415296', username: 'ian' } },
    data: {
      type: 3,
      name: CHAT_DECISION_ACTION,
      target_id: '867793854505943041',
      resolved: {
        messages: {
          '867793854505943041': {
            id: '867793854505943041',
            channel_id: '772908445358620702',
            author: { id: '1', username: 'someone' },
            content: 'Ship on Fridays\nOnly with a rollback ready.',
          },
        },
      },
    },
    ...overrides,
  };
}

describe('a Slack message shortcut', () => {
  test('is read as a decision to record, with where the message lives and where to answer', () => {
    const asked = slackRequestOf(slackShortcut());
    expect(asked).toEqual({
      kind: 'command',
      teamId: 'T0001',
      externalId: 'T0001:U2147',
      handle: 'ada.l',
      responseUrl: RESPONSE_URL,
      command: {
        kind: 'decision',
        message: {
          channelId: 'C0123',
          messageId: '1516229207.000133',
          words: 'We use Postgres\nIt keeps the audit trail in one place.',
          link: 'https://robis-team.slack.com/archives/C0123/p1516229207000133',
          direct: false,
        },
      },
    });
  });

  test('links a reply in a thread into its thread, as Slack’s own link to a reply does', () => {
    const reply = slackRequestOf(
      slackShortcut({
        message: {
          type: 'message',
          user: 'U9999',
          ts: '1516229300.000200',
          thread_ts: '1516229207.000133',
          text: 'We use Postgres',
        },
      }),
    );
    const link =
      'https://robis-team.slack.com/archives/C0123/p1516229300000200?thread_ts=1516229207.000133&cid=C0123';
    expect(reply).toMatchObject({ command: { kind: 'decision', message: { link } } });
    expect(isChatMessageLink('slack', link)).toBe(true);
  });

  test('links the message that starts a thread, or names a thread of the wrong shape, as a message alone', () => {
    const plain = 'https://robis-team.slack.com/archives/C0123/p1516229207000133';
    for (const thread_ts of ['1516229207.000133', 'yesterday', '1516229207.000133&cid=C9', 42]) {
      const asked = slackRequestOf(
        slackShortcut({
          message: { ts: '1516229207.000133', thread_ts, text: 'We use Postgres' },
        }),
      );
      expect(asked).toMatchObject({ command: { message: { link: plain } } });
    }
  });

  test('keeps no more of the message than its words and ids: never who wrote it', () => {
    expect(JSON.stringify(slackRequestOf(slackShortcut()))).not.toContain('U9999');
  });

  test('is nothing when it is another shortcut, another app’s answer address or a bad id', () => {
    expect(slackRequestOf(slackShortcut({ callback_id: 'something_else' }))).toBeNull();
    expect(slackRequestOf(slackShortcut({ type: 'shortcut' }))).toBeNull();
    expect(
      slackRequestOf(slackShortcut({ response_url: 'https://evil.example/app-actions/x' })),
    ).toBeNull();
    expect(slackRequestOf(slackShortcut({ channel: { id: 'C0/../1', name: 'x' } }))).toBeNull();
    expect(slackRequestOf(slackShortcut({ message: { ts: 'yesterday', text: 'x' } }))).toBeNull();
    expect(slackRequestOf(Buffer.from('payload=not-json'))).toBeNull();
  });

  test('knows a direct message, which can never be where a decision came from', () => {
    for (const channel of [
      { id: 'D0LFFBKLZ', name: 'directmessage' },
      { id: 'G0123', name: 'mpdm-ada--bob-1' },
    ]) {
      const asked = slackRequestOf(slackShortcut({ channel }));
      expect(asked?.kind === 'command' && asked.command).toMatchObject({
        kind: 'decision',
        message: { direct: true },
      });
    }
  });

  test('without a team domain has no link back, and still records', () => {
    const asked = slackRequestOf(slackShortcut({ team: { id: 'T0001' } }));
    expect(asked?.kind === 'command' && asked.command).toMatchObject({
      kind: 'decision',
      message: { link: null },
    });
  });

  test('a slash command is still read as before, with no answer address', () => {
    const body = Buffer.from(
      new URLSearchParams({ team_id: 'T1', user_id: 'U1', text: 'new Fix it' }).toString(),
    );
    const asked = slackRequestOf(body);
    expect(asked).toMatchObject({ kind: 'command', command: { kind: 'new', title: 'Fix it' } });
    expect(asked && 'responseUrl' in asked).toBe(false);
  });
});

describe('a Discord message command', () => {
  test('is read as a decision to record, from the message Discord resolved', () => {
    expect(discordRequestOf(discordMessageCommand())).toEqual({
      kind: 'command',
      teamId: '772904309264089089',
      externalId: '167348773423415296',
      handle: 'ian',
      command: {
        kind: 'decision',
        message: {
          channelId: '772908445358620702',
          messageId: '867793854505943041',
          words: 'Ship on Fridays\nOnly with a rollback ready.',
          link: 'https://discord.com/channels/772904309264089089/772908445358620702/867793854505943041',
          direct: false,
        },
      },
    });
  });

  test('is nothing under another name, or without the message it points at', () => {
    const named = discordMessageCommand();
    expect(
      discordRequestOf({ ...named, data: { ...named.data, name: 'Something else' } }),
    ).toBeNull();
    expect(
      discordRequestOf({ ...named, data: { ...named.data, resolved: { messages: {} } } }),
    ).toBeNull();
    expect(discordRequestOf({ ...named, data: { ...named.data, target_id: 'x' } })).toBeNull();
  });

  test('in a direct message names no server, as a command there does', () => {
    const asked = discordRequestOf(
      discordMessageCommand({
        guild_id: undefined,
        member: undefined,
        user: { id: '167348773423415296', username: 'ian' },
      }),
    );
    expect(asked).toMatchObject({
      kind: 'command',
      teamId: null,
      command: { kind: 'decision', message: { direct: true, link: null } },
    });
  });
});

describe('a message’s words', () => {
  test('in Slack read as plain text: mentions, channels and links without their markup', () => {
    expect(
      plainMessageText(
        'slack',
        'Ask <@U123> in <#C1|planning> and <!here>: see <https://robis.me/a|the doc> or <https://robis.me/b> &amp; 1 &lt; 2',
      ),
    ).toBe(
      'Ask @someone in #planning and @here: see the doc (https://robis.me/a) or https://robis.me/b & 1 < 2',
    );
  });

  test('in Discord read as plain text: nobody’s id is kept from a mention', () => {
    expect(
      plainMessageText('discord', 'Thanks <@123> and <@!456>, ask <@&789> in <#42> <:party:99>'),
    ).toBe('Thanks @someone and @someone, ask @a role in #a channel :party:');
  });

  test('lose control characters and hidden marks, keeping line breaks', () => {
    expect(plainMessageText('discord', 'One\u0007\r\nTwo\u200B\tthree  ')).toBe('One\nTwo\tthree');
  });

  test('become a title from the first line and the whole message as the statement', () => {
    expect(decisionWordsOf('\n  We use   Postgres  \nBecause of the trail.')).toEqual({
      title: 'We use Postgres',
      statement: 'We use   Postgres  \nBecause of the trail.',
    });
  });

  test('are cut to the decision’s limits, with an ellipsis where they were cut', () => {
    const words = decisionWordsOf(`${'t'.repeat(300)}\n${'s'.repeat(5000)}`)!;
    expect(words.title).toHaveLength(DECISION_TITLE_MAX);
    expect(words.title.endsWith('…')).toBe(true);
    expect(words.statement).toHaveLength(DECISION_STATEMENT_MAX);
    expect(words.statement.endsWith('…')).toBe(true);
    // Counted as the decision's own checks count, and never splitting a character in two.
    const emoji = decisionWordsOf('😀'.repeat(200))!;
    expect(emoji.title.length).toBeLessThanOrEqual(DECISION_TITLE_MAX);
    expect(emoji.title).toBe(`${'😀'.repeat(59)}…`);
  });

  test('that are blank record nothing', () => {
    expect(decisionWordsOf('  \n \u200B ')).toBeNull();
    expect(decisionWordsOf('')).toBeNull();
  });
});

describe('a link back to the message', () => {
  test('is built only on Slack’s or Discord’s own pages, from ids of the right shape', () => {
    expect(
      chatMessageLink('slack', {
        teamId: 'T1',
        teamDomain: 'acme',
        channelId: 'C1',
        messageId: '1516229207.000133',
      }),
    ).toBe('https://acme.slack.com/archives/C1/p1516229207000133');
    expect(
      chatMessageLink('slack', {
        teamId: 'T1',
        teamDomain: 'evil.example/x?',
        channelId: 'C1',
        messageId: '1516229207.000133',
      }),
    ).toBeNull();
    expect(chatMessageLink('discord', { teamId: '1', channelId: '2', messageId: '3' })).toBe(
      'https://discord.com/channels/1/2/3',
    );
    expect(chatMessageLink('discord', { teamId: '1', channelId: '2', messageId: 'x' })).toBeNull();
  });

  test('into a Slack thread fits what the database keeps, or falls back to the message alone', () => {
    const reply = { teamId: 'T1', messageId: '1516229300.000200', threadId: '1516229207.000133' };
    const short = chatMessageLink('slack', { ...reply, teamDomain: 'acme', channelId: 'C1' });
    expect(short).toBe(
      'https://acme.slack.com/archives/C1/p1516229300000200?thread_ts=1516229207.000133&cid=C1',
    );
    // A domain and channel id each as long as allowed: the thread would pass 200 characters.
    const long = chatMessageLink('slack', {
      ...reply,
      teamDomain: 'a'.repeat(63),
      channelId: 'C'.repeat(32),
    });
    expect(long).toBe(
      `https://${'a'.repeat(63)}.slack.com/archives/${'C'.repeat(32)}/p1516229300000200`,
    );
    expect(long!.length).toBeLessThanOrEqual(200);
    // Discord has no threads to link to here: its link is unchanged.
    expect(
      chatMessageLink('discord', { teamId: '1', channelId: '2', messageId: '3', threadId: '4' }),
    ).toBe('https://discord.com/channels/1/2/3');
  });

  test('is checked again before it is shown', () => {
    expect(isChatMessageLink('slack', 'https://acme.slack.com/archives/C1/p1516229207000133')).toBe(
      true,
    );
    expect(isChatMessageLink('discord', 'https://discord.com/channels/1/2/3')).toBe(true);
    expect(isChatMessageLink('slack', 'https://discord.com/channels/1/2/3')).toBe(false);
    expect(isChatMessageLink('discord', 'javascript:alert(1)//discord.com/channels/1/2/3')).toBe(
      false,
    );
    expect(
      isChatMessageLink(
        'slack',
        'https://acme.slack.com.evil.example/archives/C1/p1516229207000133',
      ),
    ).toBe(false);
    // A thread link only names its own channel, and carries nothing else.
    const message = 'https://acme.slack.com/archives/C1/p1516229300000200';
    expect(isChatMessageLink('slack', `${message}?thread_ts=1516229207.000133&cid=C1`)).toBe(true);
    for (const query of [
      '?thread_ts=1516229207.000133&cid=C2',
      '?thread_ts=1516229207.000133',
      '?thread_ts=x&cid=C1',
      '?thread_ts=1516229207.000133&cid=C1&next=https://evil.example',
      '?cid=C1&thread_ts=1516229207.000133',
    ]) {
      expect(isChatMessageLink('slack', `${message}${query}`)).toBe(false);
    }
  });
});

describe('where Robis answers a Slack shortcut', () => {
  test('is only Slack’s own answer address', () => {
    expect(isSlackResponseUrl(RESPONSE_URL)).toBe(true);
    expect(isSlackResponseUrl('https://hooks.slack.com/actions/T1/2/abc')).toBe(true);
    for (const url of [
      'http://hooks.slack.com/app-actions/T1/2/abc',
      'https://hooks.slack.com:8443/app-actions/T1/2/abc',
      'https://hooks.slack.com.evil.example/app-actions/T1/2/abc',
      'https://user@hooks.slack.com/app-actions/T1/2/abc',
      'https://hooks.slack.com/services/T1/B2/abc',
      'https://hooks.slack.com/app-actions/T1/2/abc?x=1',
      'not a url',
    ]) {
      expect(isSlackResponseUrl(url)).toBe(false);
    }
  });
});
