import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { earlyNote, planDay, todayAt } from '@robis/web/features/home/day-plan.ts';

/** A local time on one day, so the tests read in clock times. */
const at = (h: number, m = 0) => new Date(2026, 11, 14, h, m);
const DAY_START_HOUR = 9;
const issue = (id: string) => ({ id, title: `Issue ${id}`, key: id, workspaceId: 'w' });

const read = (path: string) =>
  readFileSync(join(import.meta.dir, '..', path), 'utf8').replace(/\s+/g, ' ');

describe('the line above Your day before the day starts', () => {
  test('a meeting under way before the day starts is named, now', () => {
    const now = at(7, 26);
    const meetings = [{ id: 'm', title: 'Release planning', startsAt: at(7), minutes: 60 }];
    const slots = planDay(now, meetings, [issue('A')]);

    expect(earlyNote(slots, now, todayAt(now, DAY_START_HOUR))).toEqual({
      kind: 'meeting-now',
      title: 'Release planning',
    });
  });

  test('with nothing under way it says when the day starts', () => {
    const now = at(7, 26);
    const meetings = [{ id: 'm', title: 'Standup', startsAt: at(8), minutes: 15 }];
    const slots = planDay(now, meetings, [issue('A')]);

    expect(earlyNote(slots, now, todayAt(now, DAY_START_HOUR))).toEqual({ kind: 'starts-at' });
  });

  test('once the day has started there is nothing to say', () => {
    const now = at(10);
    const meetings = [{ id: 'm', title: 'Review', startsAt: at(9, 45), minutes: 60 }];
    const slots = planDay(now, meetings, []);

    expect(earlyNote(slots, now, todayAt(now, DAY_START_HOUR))).toBeNull();
  });
});

describe('Home card headers', () => {
  test('a header is filled with its tint only when the card asks for it', () => {
    const card = read('frontend/features/home/home-card.tsx');

    expect(card).toContain('filled = false,');
    expect(card).toMatch(/const header = filled \? `\$\{block\} \$\{ink\}` : 'text-muted';/);
    // The tint's block and ink appear nowhere else, so a quiet header never takes them.
    expect(card.match(/\$\{block\}/g)).toHaveLength(1);
    expect(card.match(/\$\{ink\}/g)).toHaveLength(1);
  });

  test('Needs you is filled only while something waits', () => {
    const needsYou = read('frontend/features/home/needs-you.tsx');

    expect(needsYou).toContain('filled={waiting > 0}');
    expect(needsYou.match(/filled=/g)).toHaveLength(1);
  });

  test('no other card fills its header', () => {
    for (const card of [
      'your-day',
      'meetings-card',
      'mentions-card',
      'boards-card',
      'decisions-card',
      'catch-up-card',
    ]) {
      expect(read(`frontend/features/home/${card}.tsx`)).not.toContain('filled');
    }
  });
});

describe('times on Home', () => {
  test('share one style that never wraps', () => {
    const card = read('frontend/features/home/home-card.tsx');

    expect(card).toContain(
      "export const HOME_TIME = 'whitespace-nowrap text-xs tabular-nums text-muted';",
    );
  });

  test('Your day and Meetings use it, and neither sets a time in mono', () => {
    for (const card of ['your-day', 'meetings-card']) {
      const source = read(`frontend/features/home/${card}.tsx`);

      expect(source).toContain('HOME_TIME');
      expect(source).not.toMatch(/<time[^>]*font-mono/);
    }
  });

  test('the Your day time column is wide enough for a clock on one line', () => {
    const yourDay = read('frontend/features/home/your-day.tsx');

    expect(yourDay).toContain('grid-cols-[4.5rem_minmax(0,1fr)]');
    expect(yourDay).not.toContain('grid-cols-[3rem');
  });
});
