import { describe, expect, test } from 'bun:test';
import { saysNothingAbout } from '@robis/web/features/profiles/profile-model.ts';

describe('the nudge to say who you are', () => {
  test('shown while there is no bio and no intro', () => {
    expect(saysNothingAbout({ bio: null, intro: null })).toBe(true);
    expect(saysNothingAbout({ bio: '  ', intro: '' })).toBe(true);
  });

  test('gone once either is written', () => {
    expect(saysNothingAbout({ bio: 'Queues and retries.', intro: null })).toBe(false);
    expect(saysNothingAbout({ bio: null, intro: '# Hi' })).toBe(false);
  });
});
