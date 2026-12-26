import { describe, expect, test } from 'bun:test';
import {
  COMMENT_MAX_LENGTH,
  MESSAGE_MAX_LENGTH,
  POST_COMMENT_MAX_LENGTH,
  SPACE_REPLY_MAX_LENGTH,
} from '@robis/shared';
import { pageShortcutsFor } from '@robis/web/features/calendar/calendar-keys.ts';
import {
  mayReplyTo,
  replyErrorWords,
  replyLabelOf,
  replyMaxLengthOf,
  replyTargetOf,
  sentHrefOf,
} from '@robis/web/lib/inbox-reply.ts';
import { inboxReplyDraftBox, replyDraftBox } from '@robis/web/lib/kept-draft.ts';
import { INBOX_SHORTCUTS, isReplyKey } from '@robis/web/lib/list-keys.ts';

/**
 * Answering from the inbox: which entries can be answered, where the answer
 * goes, who may send it, and where "Sent" leads.
 */

const item = (
  kind: string,
  payload: Record<string, unknown>,
  workspaceId: string | null = 'ws',
) => ({
  kind,
  workspaceId,
  actorName: 'Ana',
  payload,
});

describe('which entries can be answered, and where the answer goes', () => {
  test('a mention in an issue comment is answered with a comment on that issue', () => {
    const target = replyTargetOf(
      item('mention', { issueId: 'i1', commentId: 'c1', issueKey: 'WEB-4', excerpt: 'Can you?' }),
    );
    expect(target).toEqual({ place: 'issue', workspaceId: 'ws', issueId: 'i1', issueKey: 'WEB-4' });
  });

  test('a comment on your issue is answered on the issue too', () => {
    expect(replyTargetOf(item('issue_comment', { issueId: 'i1', excerpt: 'Done?' }))).toEqual({
      place: 'issue',
      workspaceId: 'ws',
      issueId: 'i1',
      issueKey: null,
    });
  });

  test('a chat mention is answered in its room, as a reply to that message', () => {
    expect(
      replyTargetOf(
        item('mention', { channelId: 'ch', messageId: 'm1', title: '#design', excerpt: 'Hi' }),
      ),
    ).toEqual({
      place: 'room',
      workspaceId: 'ws',
      channelId: 'ch',
      messageId: 'm1',
      roomName: '#design',
    });
  });

  test('an ask in chat is answered in its room, as a reply to the message asking', () => {
    expect(replyTargetOf(item('ask', { channelId: 'ch', messageId: 'm2', title: '#ops' }))).toEqual(
      { place: 'room', workspaceId: 'ws', channelId: 'ch', messageId: 'm2', roomName: '#ops' },
    );
  });

  test('a direct message notice is answered in that conversation', () => {
    expect(replyTargetOf(item('direct_message', { conversationId: 'dc' }))).toEqual({
      place: 'direct',
      workspaceId: 'ws',
      conversationId: 'dc',
      name: 'Ana',
    });
  });

  test('a reply in a space is answered under that reply', () => {
    expect(
      replyTargetOf(item('space_reply', { threadId: 't1', replyId: 'r1', title: 'Launch' })),
    ).toEqual({
      place: 'thread',
      workspaceId: 'ws',
      threadId: 't1',
      parentId: 'r1',
      title: 'Launch',
    });
  });

  test('a mention in a thread itself is answered in the thread, under nothing', () => {
    expect(replyTargetOf(item('mention', { threadId: 't1', title: 'Launch' }))).toEqual({
      place: 'thread',
      workspaceId: 'ws',
      threadId: 't1',
      parentId: null,
      title: 'Launch',
    });
  });

  test('a mention on the feed is answered with a comment on the post', () => {
    expect(replyTargetOf(item('mention', { postId: 'p1', title: 'a post' }))).toEqual({
      place: 'post',
      workspaceId: 'ws',
      postId: 'p1',
    });
  });

  test('kinds nobody said anything in cannot be answered', () => {
    for (const kind of [
      'assignment',
      'meeting',
      'meeting_soon',
      'issue_due',
      'cycle_ending',
      'space_answer',
      'space_duplicate',
      'story_reply',
      'nudge',
      'reminder',
      'no_answer',
    ]) {
      expect(
        replyTargetOf(item(kind, { issueId: 'i1', threadId: 't1', channelId: 'c' })),
      ).toBeNull();
    }
  });

  test('an entry missing where it was said, or its workspace, cannot be answered', () => {
    expect(replyTargetOf(item('mention', { excerpt: 'Hi' }))).toBeNull();
    expect(replyTargetOf(item('mention', { channelId: 'ch' }))).toBeNull();
    expect(replyTargetOf(item('direct_message', {}))).toBeNull();
    expect(replyTargetOf(item('space_reply', {}))).toBeNull();
    expect(replyTargetOf(item('mention', { issueId: 'i1' }, null))).toBeNull();
  });

  test('ids that are not words are not trusted', () => {
    expect(replyTargetOf(item('mention', { issueId: 42 }))).toBeNull();
    expect(replyTargetOf(item('direct_message', { conversationId: '' }))).toBeNull();
  });
});

describe('who may answer', () => {
  const issue = replyTargetOf(item('mention', { issueId: 'i1' }))!;
  const room = replyTargetOf(item('mention', { channelId: 'c', messageId: 'm' }))!;
  const thread = replyTargetOf(item('space_reply', { threadId: 't', replyId: 'r' }))!;
  const post = replyTargetOf(item('mention', { postId: 'p' }))!;
  const direct = replyTargetOf(item('direct_message', { conversationId: 'd' }))!;

  test('nobody whose role in the workspace is not known, or who left it', () => {
    for (const target of [issue, room, thread, post, direct]) {
      expect(mayReplyTo(target, undefined)).toBe(false);
    }
  });

  test('a guest answers where the server lets a guest write', () => {
    for (const target of [issue, room, thread, post, direct]) {
      expect(mayReplyTo(target, 'GUEST')).toBe(true);
    }
  });

  test('members and up answer everywhere', () => {
    for (const role of ['MEMBER', 'ADMIN', 'OWNER'] as const) {
      expect(mayReplyTo(issue, role)).toBe(true);
      expect(mayReplyTo(direct, role)).toBe(true);
    }
  });
});

describe('what the box says and holds', () => {
  test('the button names where the answer goes', () => {
    expect(replyLabelOf(replyTargetOf(item('mention', { issueId: 'i', issueKey: 'WEB-4' }))!)).toBe(
      'Reply on WEB-4',
    );
    expect(replyLabelOf(replyTargetOf(item('issue_comment', { issueId: 'i' }))!)).toBe(
      'Reply on the issue',
    );
    expect(
      replyLabelOf(replyTargetOf(item('ask', { channelId: 'c', messageId: 'm', title: '#ops' }))!),
    ).toBe('Reply in #ops');
    expect(replyLabelOf(replyTargetOf(item('direct_message', { conversationId: 'd' }))!)).toBe(
      'Reply to Ana',
    );
    expect(
      replyLabelOf(replyTargetOf(item('space_reply', { threadId: 't', title: 'Launch' }))!),
    ).toBe('Reply in Launch');
    expect(replyLabelOf(replyTargetOf(item('mention', { postId: 'p' }))!)).toBe(
      'Comment on the post',
    );
  });

  test('in Spanish, it names the same places', () => {
    const label = (kind: string, payload: Record<string, unknown>) =>
      replyLabelOf(replyTargetOf(item(kind, payload))!, 'es');
    expect(label('mention', { issueId: 'i', issueKey: 'WEB-4' })).toBe('Responder en WEB-4');
    expect(label('issue_comment', { issueId: 'i' })).toBe('Responder en la tarea');
    expect(label('ask', { channelId: 'c', messageId: 'm' })).toBe('Responder en la sala');
    expect(label('direct_message', { conversationId: 'd' })).toBe('Responder a Ana');
    expect(label('space_reply', { threadId: 't' })).toBe('Responder en el hilo');
    expect(label('mention', { postId: 'p' })).toBe('Comentar en la publicación');
  });

  test('each place keeps the length its own box allows', () => {
    expect(replyMaxLengthOf(replyTargetOf(item('mention', { issueId: 'i' }))!)).toBe(
      COMMENT_MAX_LENGTH,
    );
    expect(replyMaxLengthOf(replyTargetOf(item('ask', { channelId: 'c', messageId: 'm' }))!)).toBe(
      MESSAGE_MAX_LENGTH,
    );
    expect(replyMaxLengthOf(replyTargetOf(item('direct_message', { conversationId: 'd' }))!)).toBe(
      MESSAGE_MAX_LENGTH,
    );
    expect(replyMaxLengthOf(replyTargetOf(item('space_reply', { threadId: 't' }))!)).toBe(
      SPACE_REPLY_MAX_LENGTH,
    );
    expect(replyMaxLengthOf(replyTargetOf(item('mention', { postId: 'p' }))!)).toBe(
      POST_COMMENT_MAX_LENGTH,
    );
  });

  test('"Sent" leads to the answer where it now is', () => {
    const at = (kind: string, payload: Record<string, unknown>) =>
      sentHrefOf(replyTargetOf(item(kind, payload))!, 'new');
    expect(at('mention', { issueId: 'i1' })).toBe('/workspaces/ws/issues/i1#comment-new');
    expect(at('ask', { channelId: 'c1', messageId: 'm' })).toBe(
      '/workspaces/ws?channel=c1#message-new',
    );
    expect(at('direct_message', { conversationId: 'd 1' })).toBe(
      '/workspaces/ws/direct?c=d%201#message-new',
    );
    expect(at('space_reply', { threadId: 't1', replyId: 'r' })).toBe(
      '/workspaces/ws/spaces/threads/t1#reply-new',
    );
    expect(at('mention', { postId: 'p1' })).toBe('/workspaces/ws/feed#post-p1');
  });
});

describe('the keys and the kept draft', () => {
  test('R answers the entry in hand, in either case', () => {
    expect(isReplyKey('r')).toBe(true);
    expect(isReplyKey('R')).toBe(true);
    expect(isReplyKey('e')).toBe(false);
  });

  test('each entry keeps its own draft, apart from every other box', () => {
    expect(inboxReplyDraftBox('n1')).toBe('inbox-reply:n1');
    expect(inboxReplyDraftBox('n1')).not.toBe(inboxReplyDraftBox('n2'));
    expect(inboxReplyDraftBox('n1')).not.toBe(replyDraftBox('n1'));
  });

  test('the ? list on the inbox names R with the other keys', () => {
    const page = pageShortcutsFor('/workspaces/w1/inbox');
    expect(page?.title).toBe('In the inbox');
    expect(page?.shortcuts).toBe(INBOX_SHORTCUTS);
    const reply = INBOX_SHORTCUTS.find((one) => one.keys.includes('R'));
    expect(reply?.does).toMatch(/reply/i);
    for (const key of ['E', 'H', 'Z']) {
      expect(INBOX_SHORTCUTS.some((one) => one.keys.includes(key))).toBe(true);
    }
  });
});

describe('what a failed send says', () => {
  test('a place the reader may no longer write in, or that is gone, says so', () => {
    expect(replyErrorWords({ status: 403, message: 'Forbidden' })).toBe(
      'You can no longer reply there. Open it to see why.',
    );
    expect(replyErrorWords({ status: 404, message: 'Not found' })).toBe(
      'You can no longer reply there. Open it to see why.',
    );
  });

  test('too many at once asks for a moment', () => {
    expect(replyErrorWords({ status: 429, message: 'Too many' })).toBe(
      'That is a lot of replies at once. Wait a moment, then send again.',
    );
  });

  test('another refusal is said in the server’s own plain words', () => {
    expect(
      replyErrorWords({
        status: 409,
        message: 'This thread is full. Start a new one to carry on.',
      }),
    ).toBe('This thread is full. Start a new one to carry on.');
  });

  test('a server fault or no answer at all keeps the words and asks to try again', () => {
    expect(replyErrorWords({ status: 500, message: 'boom' })).toBe(
      'That did not send. Your words are still here, so try again in a moment.',
    );
    expect(replyErrorWords(new TypeError('Failed to fetch'))).toBe(
      'That did not send. Your words are still here, so try again in a moment.',
    );
  });

  test('in Spanish, our own words change and the server’s reason is passed on', () => {
    expect(replyErrorWords({ status: 404, message: 'Not found' }, 'es')).toBe(
      'Ya no puedes responder ahí. Ábrelo para ver por qué.',
    );
    expect(replyErrorWords({ status: 429 }, 'es')).toBe(
      'Son muchas respuestas a la vez. Espera un momento y vuelve a enviar.',
    );
    expect(replyErrorWords(new TypeError('Failed to fetch'), 'es')).toBe(
      'No se envió. Tus palabras siguen aquí, así que inténtalo de nuevo en un momento.',
    );
    expect(replyErrorWords({ status: 409, message: 'This thread is full.' }, 'es')).toBe(
      'This thread is full.',
    );
  });
});
