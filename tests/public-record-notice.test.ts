import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { MEETING_AGENDA_MAX_LENGTH } from '@robis/shared';
import { noticeLength, noticeWhen } from '@robis/web/features/public-record/record-words.ts';

/**
 * A meeting notice on the public record, as the page words it: the start
 * in the meeting's own zone, named; its length; and the agenda as plain
 * text with its line breaks, never markup and never a join link.
 */

const ITEM = readFileSync(
  join(import.meta.dir, '../frontend/features/public-record/notice-item.tsx'),
  'utf8',
);

describe('a notice’s words', () => {
  test('the start in its own zone, with the zone named', () => {
    const at = '2027-01-12T18:00:00.000Z';
    // The runtime's own words for the zone vary ("GMT", "GMT+0"); the rest does not.
    const london = noticeWhen(at, 'Europe/London');
    expect(london).toMatch(/^Tuesday,? 12 January 2027 at 18:00 GMT.* \(Europe\/London\)$/);
    const newYork = noticeWhen(at, 'America/New_York');
    expect(newYork).toMatch(/12 January 2027 at 13:00 .+ \(America\/New York\)$/);
    expect(noticeWhen(at, 'UTC')).toMatch(/^Tuesday,? 12 January 2027 at 18:00 UTC$/);
  });

  test('an unknown zone falls back to UTC rather than failing the page', () => {
    expect(noticeWhen('2027-01-12T18:00:00.000Z', 'Not/AZone')).toMatch(
      /^Tuesday,? 12 January 2027 at 18:00 UTC$/,
    );
  });

  test('its length in words', () => {
    expect(noticeLength(45)).toBe('45 minutes');
    expect(noticeLength(60)).toBe('1 hour');
    expect(noticeLength(90)).toBe('1 hour 30 minutes');
    expect(noticeLength(121)).toBe('2 hours 1 minute');
  });
});

describe('the agenda on the page', () => {
  test('is text with its line breaks kept, never set as markup, and no link is drawn', () => {
    expect(ITEM).toContain('whitespace-pre-wrap');
    expect(ITEM).not.toContain('dangerouslySetInnerHTML');
    expect(ITEM).not.toContain('MarkdownView');
    expect(ITEM).not.toContain('joinUrl');
    expect(ITEM).not.toContain('href');
  });

  test('is bounded where it is written', () => {
    expect(MEETING_AGENDA_MAX_LENGTH).toBe(5000);
  });
});
