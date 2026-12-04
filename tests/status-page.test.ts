import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { beatDays, pruneBeats, recordBeat, statusBeats } from '@robis/database';
import { expectedMinutes, STATUS_WINDOW_DAYS, statusOf, windowDays } from '@robis/shared';
import {
  healthOf,
  percent,
  statusCardText,
  verdict,
} from '@robis/web/features/status/status-model.ts';
import { closeHarness, getHarness, request, resetDatabase } from './harness.ts';

/**
 * The public status page: each service's beats become its state now and
 * its uptime per day, a missing minute counting as down.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

const at = (iso: string) => Date.parse(iso);

describe('the minutes a day should have', () => {
  test('a whole day after the record began is 1440', () => {
    expect(
      expectedMinutes('2026-11-01', new Date('2026-10-01T00:00:00Z'), at('2026-12-03T12:00:00Z')),
    ).toBe(1440);
  });

  test('the first day counts from the first beat, today up to the last full minute', () => {
    expect(
      expectedMinutes('2026-12-01', new Date('2026-12-01T12:00:00Z'), at('2026-12-03T00:00:00Z')),
    ).toBe(720);
    expect(
      expectedMinutes('2026-12-03', new Date('2026-12-01T00:00:00Z'), at('2026-12-03T01:30:40Z')),
    ).toBe(90);
  });

  test('none before the record began, or with no record at all', () => {
    expect(
      expectedMinutes('2026-11-30', new Date('2026-12-01T00:00:00Z'), at('2026-12-03T00:00:00Z')),
    ).toBe(0);
    expect(expectedMinutes('2026-12-02', null, at('2026-12-03T00:00:00Z'))).toBe(0);
  });

  test('the window is the last 90 UTC days, ending today', () => {
    const days = windowDays(at('2026-12-03T05:00:00Z'));
    expect(days).toHaveLength(STATUS_WINDOW_DAYS);
    expect(days.at(-1)).toBe('2026-12-03');
    expect(days[0]).toBe('2026-09-05');
  });
});

describe('each part’s status', () => {
  const now = at('2026-12-03T12:00:30Z');
  const since = new Date('2026-12-02T00:00:00Z');

  test('a missing minute counts as down; days before the record have no figure', () => {
    const [api] = statusOf({
      components: ['api'],
      days: [
        { component: 'api', day: '2026-12-02', minutes: 1440 - 144 },
        { component: 'api', day: '2026-12-03', minutes: 720 },
      ],
      latest: [{ component: 'api', at: new Date('2026-12-03T11:59:00Z') }],
      since,
      now,
    });
    const day = (d: string) => api?.days.find((x) => x.day === d)?.uptime;
    expect(day('2026-12-01')).toBeNull();
    expect(day('2026-12-02')).toBeCloseTo(0.9);
    expect(day('2026-12-03')).toBe(1);
    expect(api?.uptime).toBeCloseTo((1296 + 720) / (1440 + 720));
    expect(api?.up).toBe(true);
  });

  test('down when its latest beat is more than three minutes old, or there is none', () => {
    const status = statusOf({
      components: ['api', 'worker'],
      days: [],
      latest: [{ component: 'api', at: new Date('2026-12-03T11:56:00Z') }],
      since,
      now,
    });
    expect(status.map((s) => s.up)).toEqual([false, false]);
  });

  test('more beats than minutes (two instances, a clock skew) never passes 100%', () => {
    const [worker] = statusOf({
      components: ['worker'],
      days: [{ component: 'worker', day: '2026-12-02', minutes: 5000 }],
      latest: [],
      since,
      now,
    });
    expect(worker?.days.find((d) => d.day === '2026-12-02')?.uptime).toBe(1);
  });
});

describe('how the page reads the figures', () => {
  test('a missed minute never rounds up to 100%', () => {
    expect(percent(1)).toBe('100%');
    expect(percent(1 - 1 / (90 * 1440))).toBe('99.99%');
    expect(percent(0.995)).toBe('99.5%');
    expect(percent(0.5)).toBe('50%');
  });

  test('a day’s shade from its uptime, and none without a record', () => {
    expect([1, 0.995, 0.99, 0.95, 0.94, null].map(healthOf)).toEqual([
      'good',
      'good',
      'dipped',
      'dipped',
      'poor',
      'none',
    ]);
  });

  test('the line across the top names what is down', () => {
    const parts = (up: boolean[]) =>
      ['App and API', 'Live updates', 'Background work'].map((name, i) => ({ name, up: !!up[i] }));
    expect(verdict(parts([true, true, true])).text).toBe('Everything is working');
    expect(verdict(parts([true, false, true])).text).toBe('Live updates is down');
    expect(verdict(parts([true, false, false])).text).toBe(
      'Live updates and Background work are down',
    );
    expect(verdict(parts([false, false, false]))).toEqual({ allUp: false, text: 'Robis is down' });
  });
});

describe('the link picture', () => {
  test('the line across the top, and each part’s figure where there is one', () => {
    expect(
      statusCardText([
        { component: 'api', up: true, uptime: 0.9995 },
        { component: 'realtime', up: false, uptime: 1 },
        { component: 'worker', up: true, uptime: null },
      ]),
    ).toEqual({
      title: 'Live updates is down',
      detail: 'App and API 99.95% · Live updates 100% up over 90 days',
    });
  });

  test('no figures before any record', () => {
    expect(statusCardText([{ component: 'api', up: true, uptime: null }])).toEqual({
      title: 'Everything is working',
    });
  });
});

describe('beats in the database', () => {
  test('one row a minute however often it is written; old ones pruned', async () => {
    const { ownerDb: db } = await getHarness();
    const minute = at('2026-12-03T10:15:00Z');
    await recordBeat(db, 'api', minute + 1_000);
    await recordBeat(db, 'api', minute + 59_000);
    await recordBeat(db, 'worker', minute);
    await recordBeat(db, 'api', at('2026-08-01T00:00:00Z'));
    const days = await beatDays(db, new Date('2026-12-01T00:00:00Z'));
    expect(days).toEqual([
      { component: 'api', day: '2026-12-03', minutes: 1 },
      { component: 'worker', day: '2026-12-03', minutes: 1 },
    ]);
    await pruneBeats(db, at('2026-12-03T12:00:00Z'));
    expect(await db.select().from(statusBeats)).toHaveLength(2);
  });
});

describe('GET /status', () => {
  test('open to anyone, signed in or not: each part, up now from its beat', async () => {
    const { ownerDb: db } = await getHarness();
    await recordBeat(db, 'api');
    const answer = await request('/status');
    expect(answer.statusCode).toBe(200);
    const body = answer.json() as {
      components: { component: string; up: boolean; days: unknown[] }[];
    };
    expect(body.components.map((c) => c.component)).toEqual(['api', 'realtime', 'worker']);
    expect(body.components[0]?.up).toBe(true);
    expect(body.components[1]?.up).toBe(false);
    expect(body.components[0]?.days).toHaveLength(STATUS_WINDOW_DAYS);
    expect(answer.headers['cache-control']).toBe('public, max-age=30');
  });
});
