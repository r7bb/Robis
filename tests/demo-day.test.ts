import { describe, expect, test } from 'bun:test';
import * as content from '@robis/scripts/demo/day-content.ts';
import {
  DUE_SLOTS,
  dayWeights,
  dueOn,
  HISTORY_DAYS,
  localDay,
  localMidnight,
  meetingStarts,
  pastMoment,
} from '@robis/scripts/demo/day-dates.ts';

/**
 * A full working day for the demo (demo:day): the days and times it picks,
 * and the lines it says. The runner itself was watched against the stack.
 */

/** A random source that returns the given values in turn. */
const sequence = (...values: number[]) => {
  let i = 0;
  return () => values[i++ % values.length]!;
};

/** Monday 14 December 2026, twenty past four in the afternoon, local time. */
const MONDAY = new Date(2026, 11, 14, 16, 20);
const MINUTE_MS = 60_000;

describe('due days', () => {
  test('a local day is written as the API takes it, counted from today', () => {
    expect(localDay(MONDAY)).toBe('2026-12-14');
    expect(localDay(MONDAY, -14)).toBe('2026-11-30');
    expect(localDay(MONDAY, 18)).toBe('2027-01-01');
  });

  test('the owner gets six to ten issues, some late, some today, tomorrow, later and none', () => {
    expect(DUE_SLOTS.length).toBeGreaterThanOrEqual(6);
    expect(DUE_SLOTS.length).toBeLessThanOrEqual(10);
    const days = DUE_SLOTS.map((slot) => dueOn(MONDAY, slot));
    expect(days).toContain(null);
    expect(days).toContain('2026-12-14');
    expect(days).toContain('2026-12-15');
    expect(days.some((day) => day !== null && day < '2026-12-14')).toBe(true);
    expect(days.some((day) => day !== null && day > '2026-12-15')).toBe(true);
  });
});

describe("the day's meetings", () => {
  test('a standup in the morning, one under way now and one later, all today', () => {
    const [standup, now, later] = meetingStarts(MONDAY);
    expect(standup.getHours() * 60 + standup.getMinutes()).toBe(9 * 60 + 30);
    expect(now.getTime()).toBeLessThanOrEqual(MONDAY.getTime());
    expect(MONDAY.getTime() - now.getTime()).toBeLessThan(30 * MINUTE_MS);
    expect(later.getTime()).toBeGreaterThan(MONDAY.getTime());
    for (const at of [standup, now, later]) expect(localDay(at)).toBe('2026-12-14');
  });

  test('late at night or just after midnight they still fall on today', () => {
    for (const at of [new Date(2026, 11, 14, 23, 50), new Date(2026, 11, 14, 0, 5)]) {
      for (const start of meetingStarts(at)) expect(localDay(start)).toBe('2026-12-14');
    }
  });

  test('every meeting is long enough for the API and plainly worded', () => {
    expect(content.MEETINGS).toHaveLength(3);
    for (const meeting of content.MEETINGS) {
      expect(meeting.minutes).toBeGreaterThanOrEqual(15);
      expect(/[–—]/.test(meeting.title + meeting.agenda)).toBe(false);
    }
  });
});

describe('two weeks of history', () => {
  test('weekdays are busier than weekends, and today takes its share', () => {
    const weights = dayWeights(MONDAY, sequence(0.5), 0.25);
    expect(weights).toHaveLength(HISTORY_DAYS);
    // Two days ago was Saturday 12 December; three days ago, Friday 11.
    expect(weights[2]!).toBeLessThan(weights[3]! / 4);
    const total = weights.reduce((sum, weight) => sum + weight, 0);
    expect(weights[0]! / total).toBeCloseTo(0.25, 5);
  });

  test('a past moment is on one of the past days, in working hours', () => {
    const weights = dayWeights(MONDAY, sequence(0.5), 0.1);
    for (let i = 0; i < 200; i++) {
      const at = pastMoment(weights, MONDAY, Math.random);
      if (!at) continue;
      expect(at.getTime()).toBeLessThan(localMidnight(MONDAY).getTime());
      expect(at.getTime()).toBeGreaterThanOrEqual(
        localMidnight(MONDAY, 1 - HISTORY_DAYS).getTime(),
      );
      const minutes = at.getHours() * 60 + at.getMinutes();
      expect(minutes).toBeGreaterThanOrEqual(8 * 60 + 30);
      expect(minutes).toBeLessThan(18 * 60 + 30);
    }
  });

  test('a pick of today keeps its own time', () => {
    expect(pastMoment([1, 0, 0], MONDAY, sequence(0.1))).toBeNull();
  });
});

describe("the owner's day in words", () => {
  const mentionBanks = {
    MENTION_CHAT: content.MENTION_CHAT,
    MENTION_ISSUE_COMMENTS: content.MENTION_ISSUE_COMMENTS,
    MENTION_POST_COMMENTS: content.MENTION_POST_COMMENTS,
  };

  test('every mention line names the owner once filled in, and keeps the house rules', () => {
    for (const [name, lines] of Object.entries(mentionBanks)) {
      expect({ name, enough: lines.length >= 6 }).toEqual({ name, enough: true });
      expect(new Set(lines).size).toBe(lines.length);
      for (const line of lines) {
        const said = content.naming(line, 'rohit');
        expect(said).toContain('@rohit');
        expect(said).not.toContain(content.ME);
        expect(/[–—]/.test(said)).toBe(false);
        expect(said.length).toBeLessThanOrEqual(200);
      }
    }
  });

  test('stories and profiles fit the API and keep the house rules', () => {
    for (const story of content.STORIES) {
      expect(story.body.length).toBeLessThanOrEqual(280);
      expect(/[–—]/.test(story.body)).toBe(false);
    }
    for (const profile of Object.values(content.PROFILES)) {
      expect(profile.title.length).toBeLessThanOrEqual(60);
      expect(profile.bio.length).toBeLessThanOrEqual(160);
      expect(profile.workingOn.length).toBeLessThanOrEqual(120);
      expect(/[–—]/.test(Object.values(profile).join(' '))).toBe(false);
    }
  });
});
