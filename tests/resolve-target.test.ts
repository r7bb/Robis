import { describe, expect, test } from 'bun:test';
import {
  RESOLVE_TARGET_CHOICES,
  resolveBy,
  resolveTargetsSchema,
  targetMark,
  targetSpan,
} from '@robis/shared';

const since = '2026-12-01T09:00:00Z';
const targets = { URGENT: 4, HIGH: 24 };
const at = (iso: string) => new Date(iso);

describe('resolve targets', () => {
  test('the clock runs from when the priority was set, by the hours for that priority', () => {
    const by = resolveBy({ status: 'TODO', priority: 'URGENT', prioritySince: since }, targets);
    expect(by?.toISOString()).toBe('2026-12-01T13:00:00.000Z');
  });

  test('no target for no priority, a priority left out, or no clock', () => {
    expect(resolveBy({ status: 'TODO', priority: 'NONE', prioritySince: since }, targets)).toBe(
      null,
    );
    expect(resolveBy({ status: 'TODO', priority: 'LOW', prioritySince: since }, targets)).toBe(
      null,
    );
    expect(resolveBy({ status: 'TODO', priority: 'HIGH', prioritySince: null }, targets)).toBe(
      null,
    );
  });

  test('quiet early on, near in the last fifth, past once the time is up', () => {
    const issue = {
      status: 'IN_PROGRESS' as const,
      priority: 'HIGH' as const,
      prioritySince: since,
    };
    expect(targetMark(issue, targets, at('2026-12-01T20:00:00Z'))).toBe(null);
    expect(targetMark(issue, targets, at('2026-12-02T05:00:00Z'))?.state).toBe('near');
    const past = targetMark(issue, targets, at('2026-12-02T09:00:00Z'));
    expect(past?.state).toBe('past');
    expect(past?.hours).toBe(24);
  });

  test('a done or canceled issue has no mark, however late', () => {
    for (const status of ['DONE', 'CANCELED'] as const) {
      expect(
        targetMark({ status, priority: 'URGENT', prioritySince: since }, targets, at('2027-01-01')),
      ).toBe(null);
    }
  });

  test('targets are whole hours within ninety days, each priority optional', () => {
    expect(resolveTargetsSchema.safeParse({}).success).toBe(true);
    expect(resolveTargetsSchema.safeParse({ URGENT: 4, LOW: 720 }).success).toBe(true);
    expect(resolveTargetsSchema.safeParse({ URGENT: 0 }).success).toBe(false);
    expect(resolveTargetsSchema.safeParse({ HIGH: 1.5 }).success).toBe(false);
    expect(resolveTargetsSchema.safeParse({ MEDIUM: 24 * 91 }).success).toBe(false);
    for (const choice of RESOLVE_TARGET_CHOICES) {
      expect(resolveTargetsSchema.safeParse({ LOW: choice }).success).toBe(true);
    }
  });

  test('a target in words', () => {
    expect(targetSpan(1)).toBe('an hour');
    expect(targetSpan(4)).toBe('4 hours');
    expect(targetSpan(24)).toBe('a day');
    expect(targetSpan(72)).toBe('3 days');
    expect(targetSpan(168)).toBe('a week');
    expect(targetSpan(336)).toBe('2 weeks');
    expect(targetSpan(720)).toBe('30 days');
    expect(targetSpan(30)).toBe('30 hours');
  });
});
