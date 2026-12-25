import { describe, expect, test } from 'bun:test';
import { feedStoriesShape } from '@robis/web/features/stories/strip-shape.ts';

const base = {
  loading: false,
  enabled: true,
  listed: true,
  canPost: true,
  authors: 0,
  waiting: 0,
  composer: true,
};

describe('where the feed offers stories', () => {
  test('room is held while the workspace or the list loads', () => {
    expect(feedStoriesShape({ ...base, loading: true })).toBe('hold');
    expect(feedStoriesShape({ ...base, listed: false })).toBe('hold');
  });

  test('nothing at all with stories off', () => {
    expect(feedStoriesShape({ ...base, enabled: false })).toBe('none');
    expect(feedStoriesShape({ ...base, enabled: false, listed: false })).toBe('none');
  });

  test('the strip shows once anyone has a story', () => {
    expect(feedStoriesShape({ ...base, authors: 1 })).toBe('strip');
    expect(feedStoriesShape({ ...base, authors: 3, canPost: false })).toBe('strip');
  });

  test('the strip shows while one of yours waits for the network', () => {
    expect(feedStoriesShape({ ...base, waiting: 1 })).toBe('strip');
  });

  test('with no stories, adding one is a button beside the post box', () => {
    expect(feedStoriesShape(base)).toBe('button');
  });

  test('with no post box, the strip keeps the way to add one', () => {
    expect(feedStoriesShape({ ...base, composer: false })).toBe('strip');
  });

  test('nothing when nobody has a story and you may not post one', () => {
    expect(feedStoriesShape({ ...base, canPost: false })).toBe('none');
  });
});
