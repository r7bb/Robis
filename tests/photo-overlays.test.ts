import { describe, expect, test } from 'bun:test';
import {
  changed,
  hit,
  OVERLAY_TEXT_MAX,
  removed,
  stickerOverlay,
  textOverlay,
} from '@robis/web/lib/photo-edit/overlays.ts';

/**
 * Words and stickers on a story photo: made in the middle, moved and sized
 * within the frame, removed, and picked up by the box last drawn for them.
 */

describe('overlays', () => {
  test('words start in the middle, trimmed to their longest; a sticker a little higher', () => {
    const words = textOverlay(`  ${'a'.repeat(200)}  `);
    expect(words).toMatchObject({ kind: 'text', x: 0.5, y: 0.5, boxed: false });
    expect(words.text).toHaveLength(OVERLAY_TEXT_MAX);
    const fire = stickerOverlay('🔥');
    expect(fire).toMatchObject({ kind: 'sticker', text: '🔥', x: 0.5 });
    expect(fire.y).toBeLessThan(0.5);
    expect(fire.id).not.toBe(words.id);
  });

  test('changed within the frame and a size range; the others and the old list untouched', () => {
    const a = textOverlay('Launch day');
    const b = stickerOverlay('🎉');
    const list = [a, b];
    const moved = changed(list, a.id, { x: 1.4, y: -0.2, size: 5 });
    expect(moved[0]).toMatchObject({ x: 1, y: 0, size: 0.3 });
    expect(moved[1]).toBe(b);
    expect(list[0]!.x).toBe(0.5);
    expect(changed(list, a.id, { size: 0 })[0]!.size).toBe(0.03);
    expect(changed(list, a.id, { boxed: true, colour: '#ffd84a' })[0]).toMatchObject({
      boxed: true,
      colour: '#ffd84a',
    });
    expect(removed(list, a.id)).toEqual([b]);
  });

  test('a press picks up the topmost overlay under it, or none', () => {
    const boxes = [
      { id: 'under', left: 0, top: 0, right: 100, bottom: 100 },
      { id: 'over', left: 50, top: 50, right: 150, bottom: 150 },
    ];
    expect(hit(boxes, 75, 75)).toBe('over');
    expect(hit(boxes, 10, 10)).toBe('under');
    expect(hit(boxes, 200, 200)).toBeNull();
  });
});
