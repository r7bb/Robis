import { afterAll, beforeEach, describe, expect, test } from 'bun:test';
import { csvCell } from '@robis/shared';
import { exportRange, timeCsv } from '@robis/web/lib/time-csv.ts';
import {
  closeHarness,
  createActor,
  createProject,
  createWorkspace,
  request,
  resetDatabase,
} from './harness.ts';

/**
 * Exporting a board's time as CSV: the server gives the entries between two
 * days, oldest first, for that board only; the browser writes the file,
 * every cell plain text that no spreadsheet would run as a formula.
 */

beforeEach(resetDatabase);
afterAll(closeHarness);

describe('the file', () => {
  test('one row an entry, hours a number, quoted where it must be', () => {
    const csv = timeCsv([
      {
        spentOn: '2026-11-30',
        userName: 'Ada',
        issueKey: 'WEB-1',
        issueTitle: 'Fix login, again',
        minutes: 90,
        note: 'She said "soon"',
      },
    ]);
    expect(csv).toBe(
      'Day,Person,Issue,Title,Minutes,Hours,Duration,Note\r\n' +
        '2026-11-30,Ada,WEB-1,"Fix login, again",90,1.50,1h 30m,"She said ""soon"""\r\n',
    );
  });

  test('a cell a spreadsheet would run as a formula is kept as text', () => {
    expect(csvCell('=HYPERLINK("http://x")')).toBe('"\'=HYPERLINK(""http://x"")"');
    expect(csvCell('+1')).toBe("'+1");
    expect(csvCell('-2')).toBe("'-2");
    expect(csvCell('@SUM(A1)')).toBe("'@SUM(A1)");
    expect(csvCell('plain')).toBe('plain');
    expect(csvCell(45)).toBe('45');
  });

  test('the spans, on the asker’s calendar, January’s last month in the year before', () => {
    expect(exportRange('this-month', '2026-12-01')).toEqual({
      from: '2026-12-01',
      to: '2026-12-01',
    });
    expect(exportRange('last-month', '2026-12-01')).toEqual({
      from: '2026-11-01',
      to: '2026-11-30',
    });
    expect(exportRange('last-month', '2027-01-15')).toEqual({
      from: '2026-12-01',
      to: '2026-12-31',
    });
    expect(exportRange('last-month', '2028-03-10')).toEqual({
      from: '2028-02-01',
      to: '2028-02-29',
    });
    expect(exportRange('last-30', '2026-12-01')).toEqual({ from: '2026-11-02', to: '2026-12-01' });
  });
});

describe('the entries', () => {
  test('between two days, oldest first, this board only; a bad span refused', async () => {
    const me = await createActor('Me');
    const workspace = await createWorkspace(me);
    const web = await createProject(me, workspace.id, 'Web');
    const other = await createProject(me, workspace.id, 'Other');
    const ws = `/workspaces/${workspace.id}`;
    const file = async (projectId: string, title: string) =>
      (
        await request(`${ws}/projects/${projectId}/issues`, {
          method: 'POST',
          actor: me,
          payload: { title },
        })
      ).json().issue as { id: string; key: string };
    const login = await file(web.id, 'Fix login');
    const elsewhere = await file(other.id, 'Not this board');
    const log = (issueId: string, minutes: number, spentOn: string, note?: string) =>
      request(`${ws}/issues/${issueId}/time`, {
        method: 'POST',
        actor: me,
        payload: { minutes, spentOn, ...(note ? { note } : {}) },
      });
    await log(login.id, 30, '2026-11-20', 'Second');
    await log(login.id, 60, '2026-11-10', 'First');
    await log(login.id, 15, '2026-10-01', 'Too early');
    await log(elsewhere.id, 45, '2026-11-15');

    const span = await request(`${ws}/projects/${web.id}/time?from=2026-11-01&to=2026-11-30`, {
      actor: me,
    });
    expect(span.statusCode).toBe(200);
    const body = span.json() as {
      entries: { spentOn: string; issueKey: string; minutes: number; note: string | null }[];
      truncated: boolean;
    };
    expect(body.truncated).toBe(false);
    expect(body.entries.map((e) => [e.spentOn, e.issueKey, e.minutes, e.note])).toEqual([
      ['2026-11-10', login.key, 60, 'First'],
      ['2026-11-20', login.key, 30, 'Second'],
    ]);

    const backwards = await request(`${ws}/projects/${web.id}/time?from=2026-11-30&to=2026-11-01`, {
      actor: me,
    });
    expect(backwards.json().error).toBe('bad_range');
    const tooLong = await request(`${ws}/projects/${web.id}/time?from=2025-01-01&to=2026-11-30`, {
      actor: me,
    });
    expect(tooLong.json().error).toBe('range_too_long');
    const stranger = await createActor('Stranger');
    const refused = await request(`${ws}/projects/${web.id}/time?from=2026-11-01&to=2026-11-30`, {
      actor: stranger,
    });
    expect(refused.statusCode).toBe(404);
  });
});
