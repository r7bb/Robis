import { describe, expect, test } from 'bun:test';
import { CHANGELOG } from '@robis/web/features/landing/changelog.ts';
import { entrySlug, matchesSearch } from '@robis/web/features/landing/whats-new-search.ts';

/** Searching What's new: every word typed, in the title or the brief, any case. */

describe('searching what’s new', () => {
  const entry = { title: 'Mute a chat room', brief: 'Quiets a busy room for you alone.' };

  test('every word must be there, in the title or the brief, in any case', () => {
    expect(matchesSearch(entry, 'mute')).toBe(true);
    expect(matchesSearch(entry, 'BUSY room')).toBe(true);
    expect(matchesSearch(entry, 'mute calendar')).toBe(false);
  });

  test('nothing typed, or only spaces, matches everything', () => {
    expect(matchesSearch(entry, '')).toBe(true);
    expect(matchesSearch(entry, '   ')).toBe(true);
  });

  test('curly and straight apostrophes are one', () => {
    const quoted = { title: 'An issue’s keys work in its peek', brief: '' };
    expect(matchesSearch(quoted, "issue's keys")).toBe(true);
  });
});

describe('a link to one entry', () => {
  test('a title becomes a short, readable anchor', () => {
    expect(entrySlug('Mute a chat room')).toBe('mute-a-chat-room');
    expect(entrySlug('An issue’s keys work in its peek')).toBe('an-issues-keys-work-in-its-peek');
    expect(entrySlug('Shift-Escape marks every room read')).toBe(
      'shift-escape-marks-every-room-read',
    );
    expect(entrySlug('  Lighthouse 100/100!  ')).toBe('lighthouse-100-100');
  });

  test('every entry has an anchor of its own', () => {
    const slugs = CHANGELOG.map((entry) => entrySlug(entry.title));
    const twice = slugs.filter((slug, at) => slugs.indexOf(slug) !== at);
    expect(twice).toEqual([]);
  });
});
