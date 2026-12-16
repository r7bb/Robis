import { describe, expect, test } from 'bun:test';
import {
  chatDraftBox,
  commentDraftBox,
  DRAFT_KEPT_FOR_MS,
  draftKey,
  draftToKeep,
  draftToRestore,
  replyDraftBox,
  threadDraftBoxes,
  whenLeaving,
} from '@robis/web/lib/kept-draft.ts';

/**
 * Unsent words kept on the device: what is written down, and what is put
 * back into the box when it comes again.
 */
describe('kept drafts', () => {
  const now = Date.UTC(2026, 11, 6, 12);

  test('each box has its own key among the kept snapshots', () => {
    expect(draftKey('comment:abc')).toBe('draft:comment:abc');
    expect(draftKey('chat:1')).not.toBe(draftKey('chat:2'));
  });

  test('a chat room has one box name, shared by its composer and the room list', () => {
    expect(chatDraftBox('room-1')).toBe('chat:room-1');
    expect(draftKey(chatDraftBox('room-1'))).toBe('draft:chat:room-1');
  });

  test('an issue’s comment box has one name, shared by the thread and the board', () => {
    expect(commentDraftBox('i-1')).toBe('comment:i-1');
    expect(commentDraftBox('i-1')).not.toBe(chatDraftBox('i-1'));
  });

  test('a new thread keeps its title and details in two boxes of its own space', () => {
    const boxes = threadDraftBoxes('s-1');
    expect(boxes.title).not.toBe(boxes.body);
    expect(threadDraftBoxes('s-2').body).not.toBe(boxes.body);
    expect(boxes.body).not.toBe(chatDraftBox('s-1'));
  });

  test('a thread has one reply box, and each reply its own box beneath', () => {
    expect(replyDraftBox('t-1')).toBe('reply:t-1');
    expect(replyDraftBox('t-1', 'r-1')).toBe('reply:t-1:r-1');
    expect(replyDraftBox('t-1', 'r-1')).not.toBe(replyDraftBox('t-1', 'r-2'));
  });

  test('words are kept as typed, with when; a blank box keeps nothing', () => {
    expect(draftToKeep('  Half a thought\n', now)).toEqual({ text: '  Half a thought\n', at: now });
    expect(draftToKeep('', now)).toBeNull();
    expect(draftToKeep('  \n\t ', now)).toBeNull();
  });

  test('a recent draft comes back word for word', () => {
    const kept = draftToKeep('Ship it on Tuesday', now - 60_000);
    expect(draftToRestore(kept, now)).toBe('Ship it on Tuesday');
    expect(draftToRestore({ text: 'Two weeks', at: now - DRAFT_KEPT_FOR_MS }, now)).toBe(
      'Two weeks',
    );
  });

  test('an old draft is let go rather than put back', () => {
    expect(draftToRestore({ text: 'Stale', at: now - DRAFT_KEPT_FOR_MS - 1 }, now)).toBeNull();
  });

  test('nothing, a forgotten draft, or anything malformed puts back nothing', () => {
    expect(draftToRestore(undefined, now)).toBeNull();
    expect(draftToRestore(null, now)).toBeNull();
    expect(draftToRestore('words', now)).toBeNull();
    expect(draftToRestore({ text: '   ', at: now }, now)).toBeNull();
    expect(draftToRestore({ text: 'No date' }, now)).toBeNull();
    expect(draftToRestore({ text: 42, at: now }, now)).toBeNull();
  });
});

describe('a draft is written down as the page is left', () => {
  const setUp = (visibilityState = 'visible') => {
    const win = new EventTarget();
    const doc = Object.assign(new EventTarget(), { visibilityState });
    let ran = 0;
    const stop = whenLeaving(win, doc, () => {
      ran += 1;
    });
    return { win, doc, stop, ran: () => ran };
  };

  test('on a reload or closing the tab (pagehide)', () => {
    const { win, ran } = setUp();
    win.dispatchEvent(new Event('pagehide'));
    expect(ran()).toBe(1);
  });

  test('when a phone puts the browser away (hidden), not when it comes back', () => {
    const { doc, ran } = setUp();
    doc.visibilityState = 'hidden';
    doc.dispatchEvent(new Event('visibilitychange'));
    doc.visibilityState = 'visible';
    doc.dispatchEvent(new Event('visibilitychange'));
    expect(ran()).toBe(1);
  });

  test('not once the box is gone', () => {
    const { win, stop, ran } = setUp();
    stop();
    win.dispatchEvent(new Event('pagehide'));
    expect(ran()).toBe(0);
  });
});
