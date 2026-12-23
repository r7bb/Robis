import { describe, expect, test } from 'bun:test';
import {
  arrived,
  followText,
  MIA_PHRASES,
  mergeReceipt,
  miaPhrase,
  QUEUE_DOTS_MAX,
  queueDots,
  WIRE_SEED,
  waitingLabel,
  wireStatus,
} from '@robis/web/features/how-it-works/wire-model.ts';
import { SyncPair } from '@robis/web/features/landing/sync-pair.ts';

/*
 * "Cut the wire" on How it works lets a visitor cause a merge. These hold
 * the words around it to what actually happened, and walk the visitor's
 * path through the real pair of documents the demo runs on.
 */

describe('the counters and the status line', () => {
  test('a queue counts its changes in plain words', () => {
    expect(waitingLabel(0)).toBe('Nothing waiting');
    expect(waitingLabel(1)).toBe('1 change waiting');
    expect(waitingLabel(7)).toBe('7 changes waiting');
  });

  test('a long queue draws a capped row of dots and says there are more', () => {
    expect(queueDots(3)).toEqual({ dots: 3, more: false });
    expect(queueDots(QUEUE_DOTS_MAX + 5)).toEqual({ dots: QUEUE_DOTS_MAX, more: true });
    expect(queueDots(-1)).toEqual({ dots: 0, more: false });
  });

  test('offline, the status names both queues', () => {
    expect(wireStatus({ online: false, you: 2, mia: 1, merged: null })).toBe(
      "Offline. 2 changes waiting on your side, 1 change waiting on Mia's.",
    );
  });

  test('back online, it reports the merge it made', () => {
    expect(wireStatus({ online: true, you: 0, mia: 0, merged: 5 })).toBe(
      'Back online. 5 changes merged, and both screens now read the same.',
    );
    expect(wireStatus({ online: true, you: 0, mia: 0, merged: 0 })).toBe(
      'Back online. There was nothing to merge.',
    );
  });
});

describe("Mia's phrases", () => {
  test('come round in turn', () => {
    expect(miaPhrase(0)).toBe(MIA_PHRASES[0]!);
    expect(miaPhrase(MIA_PHRASES.length)).toBe(MIA_PHRASES[0]!);
    expect(miaPhrase(1)).toBe(MIA_PHRASES[1]!);
  });
});

describe('carets', () => {
  test('a caret after text that arrived in front of it moves along with it', () => {
    expect(followText('Ship it', 'Mia: Ship it', 4)).toBe(9);
  });

  test('a caret before the change stays put', () => {
    expect(followText('Ship it', 'Ship it today', 2)).toBe(2);
  });
});

describe('the visitor cuts the wire, both type, and the wire comes back', () => {
  test('both edits survive, both screens match, and the receipt names each', () => {
    const pair = new SyncPair(WIRE_SEED);
    pair.setOnline(false);

    pair.edit('you', `Please ${WIRE_SEED}`);
    pair.edit('mia', `${WIRE_SEED}${miaPhrase(0)}`);
    expect(pair.pending('you')).toBe(1);
    expect(pair.pending('mia')).toBe(1);

    const before = { you: pair.text('you'), mia: pair.text('mia') };
    const { merged } = pair.setOnline(true);
    const after = { you: pair.text('you'), mia: pair.text('mia') };

    expect(merged).toBe(2);
    expect(after.you).toBe(after.mia);
    expect(after.you).toBe(`Please ${WIRE_SEED}${miaPhrase(0)}`);

    const receipt = mergeReceipt(arrived(before.mia, after.mia), arrived(before.you, after.you));
    expect(receipt).toEqual([
      'Your card received "before Friday" from Mia.',
      'Mia\'s card received "Please" from you.',
    ]);
  });

  test('a merge with nothing to exchange says so', () => {
    expect(mergeReceipt('', '')).toEqual(['Neither side had changed, so nothing crossed.']);
  });
});
