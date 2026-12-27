import { describe, expect, test } from 'bun:test';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * The Feed is the social side and Home owns the day's work (UI review,
 * finding 13): no Your day card with what is overdue and due today on the
 * Feed, while the Feed keeps its check-in, shots, celebrations and posts.
 */
const at = (path: string) => join(import.meta.dir, '../frontend', path);
const feed = readFileSync(at('features/feed/feed-view.tsx'), 'utf8');

describe('the Feed', () => {
  test('shows no Your day: what is due lives on Home', () => {
    expect(feed).not.toContain('YourDay');
    expect(feed).not.toContain('today.mine');
    expect(existsSync(at('features/feed/your-day.tsx'))).toBe(false);
  });

  test('keeps its social side', () => {
    for (const part of ['<CheckIn', '<ShotsStack', '<Celebrations', '<PostComposer']) {
      expect(feed).toContain(part);
    }
  });

  test('Home still has its own Your day', () => {
    expect(existsSync(at('features/home/your-day.tsx'))).toBe(true);
  });
});
