import { afterEach, describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { blockHint } from '@robis/web/features/issues/block-link.ts';
import {
  foldHistory,
  foldLine,
  foldSpan,
  type HistoryChange,
  historyLine,
} from '@robis/web/features/issues/history-lines.ts';
import {
  assigneeName,
  foldWarning,
  propertiesSummary,
} from '@robis/web/features/issues/properties-summary.ts';
import { quickDueDays } from '@robis/web/lib/due-date.ts';
import { EMPTY_VIEWS } from '@robis/web/lib/empty-views.ts';
import { setFormatLocale } from '@robis/web/lib/i18n/format.ts';
import { cycleOption, releaseOption } from '@robis/web/lib/plan-option-labels.ts';
import { shareLabel } from '@robis/web/lib/share-way.ts';
import { spanWords, targetLine } from '@robis/web/lib/target-words.ts';
import { spanInWords, timeInStatus } from '@robis/web/lib/time-in-status.ts';
import { awayOnDueLine, pickerName } from '@robis/web/lib/time-off.ts';

/**
 * An issue's page and its peek (C9) in the reader's language: the helpers
 * that build its sentences take the language, English word for word unless
 * told, and Spanish when asked.
 */

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

afterEach(() => setFormatLocale('en', []));

describe('how long an issue has sat in its status', () => {
  test('English is as it was, Spanish counts in its own words', () => {
    expect(spanInWords(10 * 60_000)).toBe('less than an hour');
    expect(spanInWords(HOUR)).toBe('1 hour');
    expect(spanInWords(HOUR, 'es')).toBe('1 hora');
    expect(spanInWords(5 * HOUR, 'es')).toBe('5 horas');
    expect(spanInWords(DAY, 'es')).toBe('1 día');
    expect(spanInWords(15 * DAY, 'es')).toBe('2 semanas');
    expect(spanInWords(70 * DAY, 'es')).toBe('2 meses');
    expect(spanInWords(-5, 'es')).toBe('menos de una hora');
  });

  test('from a moment, as the status line says it', () => {
    const now = new Date('2026-12-26T12:00:00Z');
    const since = new Date(now.getTime() - 3 * DAY);
    expect(timeInStatus(since, now)).toBe('3 days');
    expect(timeInStatus(since, now, 'es')).toBe('3 días');
  });
});

describe('the resolve target under the priority', () => {
  const by = new Date('2026-12-02T09:00:00Z');
  const at = (iso: string) => new Date(iso);

  test('English is as it was', () => {
    expect(targetLine(by, at('2026-12-02T10:00:00Z'))).toMatch(/, by 1 hour$/);
    expect(spanWords(48)).toBe('2 days');
  });

  test('Spanish says when, and how far past it is', () => {
    setFormatLocale('es', []);
    expect(targetLine(by, at('2026-12-01T00:00:00Z'), 'es')).toMatch(/^Resolver antes del /);
    expect(targetLine(by, at('2026-12-02T09:20:00Z'), 'es')).toMatch(/, ahora mismo$/);
    expect(targetLine(by, at('2026-12-02T10:00:00Z'), 'es')).toMatch(/, por 1 hora$/);
    expect(targetLine(by, at('2026-12-02T12:00:00Z'), 'es')).toMatch(/, por 3 horas$/);
    expect(targetLine(by, at('2026-12-06T09:00:00Z'), 'es')).toMatch(/, por 4 días$/);
    expect(spanWords(168, 'es')).toBe('una semana');
  });
});

describe('who has it, and when it is due', () => {
  const ana = { name: 'Ana', timeOff: ['2027-01-08'] };

  test('an assignee away on the due day, in either language', () => {
    expect(awayOnDueLine(ana, '2027-01-08')).toBe('Ana is away on the day it is due.');
    expect(awayOnDueLine(ana, '2027-01-08', 'es')).toBe('Ana no está el día que vence.');
  });

  test('the assignee list marks who is away, in Spanish too', () => {
    expect(pickerName(ana, '2027-01-07', 'es')).toBe('Ana (fuera mañana)');
    expect(pickerName({ name: 'Ben' }, '2027-01-07', 'es')).toBe('Ben');
  });

  test('the quick due days are named in the reader’s language', () => {
    expect(quickDueDays('2026-11-18').map((d) => d.label)).toEqual([
      'Today',
      'Tomorrow',
      'Friday',
      'Monday',
    ]);
    expect(quickDueDays('2026-11-18', 'es')).toEqual([
      { label: 'Hoy', day: '2026-11-18' },
      { label: 'Mañana', day: '2026-11-19' },
      { label: 'Viernes', day: '2026-11-20' },
      { label: 'Lunes', day: '2026-11-23' },
    ]);
  });
});

describe('the Cycle and Release lists', () => {
  const today = new Date('2026-12-24T10:00:00');

  test('English is as it was', () => {
    const cycle = { name: 'Cycle 1', startsOn: '2026-12-07', endsOn: '2026-12-20' };
    expect(cycleOption(cycle, today)).toBe('Cycle 1 (7 Dec to 20 Dec)');
    expect(releaseOption({ name: '2.3', shippedAt: '2026-12-01', targetOn: null }, today)).toBe(
      '2.3 (shipped)',
    );
  });

  test('Spanish gives its own words between the days', () => {
    setFormatLocale('es', []);
    const cycle = { name: 'Ciclo 1', startsOn: '2026-12-07', endsOn: '2026-12-20' };
    expect(cycleOption(cycle, today, 'es')).toMatch(/^Ciclo 1 \(7 .+ a 20 .+\)$/);
    expect(
      releaseOption({ name: '2.3', shippedAt: '2026-12-01', targetOn: null }, today, 'es'),
    ).toBe('2.3 (publicada)');
    expect(
      releaseOption({ name: '2.4', shippedAt: null, targetOn: '2026-12-30' }, today, 'es'),
    ).toMatch(/^2\.4 \(prevista para el 30 .+\)$/);
  });
});

describe('the actions on an issue and a comment', () => {
  test('a share button says how it went in the reader’s language', () => {
    expect(shareLabel(null, 'copy')).toBe('Copy link');
    expect(shareLabel(null, 'copy', undefined, 'es')).toBe('Copiar enlace');
    expect(shareLabel(null, 'share', undefined, 'es')).toBe('Compartir');
    expect(shareLabel('copied', 'copy', undefined, 'es')).toBe('Copiado');
    expect(shareLabel('failed', 'copy', undefined, 'es')).toBe('No se pudo copiar');
  });

  test('the Blocked by box’s hint, in either language', () => {
    expect(blockHint('waits', 'WR-3')).toBe('Waits on, by key: WR-12');
    expect(blockHint('waits', 'WR-3', 'es')).toBe('Espera a, por clave: WR-12');
    expect(blockHint('holds', undefined, 'es')).toBe('Frena a, por clave: REL-14');
  });
});

describe('the history of an issue', () => {
  const event = (eventType: string, extra: Partial<HistoryChange> = {}): HistoryChange => ({
    eventType,
    from: null,
    to: null,
    fields: [],
    seq: 1,
    at: '2026-12-26T09:00:00Z',
    actorName: 'Ana',
    actorKind: 'user',
    ...extra,
  });

  test('English is as it was', () => {
    expect(historyLine(event('issue.updated', { fields: ['assigneeId', 'dueOn'] }))).toBe(
      'changed the assignee and the due date',
    );
  });

  test('Spanish says each change in its own words, statuses by their column names', () => {
    expect(historyLine(event('issue.created'), 'es')).toBe('creó la tarea');
    expect(
      historyLine(event('issue.status_changed', { from: 'TODO', to: 'IN_PROGRESS' }), 'es'),
    ).toBe('la movió de Por hacer a En curso');
    expect(
      historyLine(
        event('issue.updated', { fields: ['title', 'estimateMinutes', 'cycleId'] }),
        'es',
      ),
    ).toBe('cambió el título, la estimación y el ciclo');
    expect(historyLine(event('issue.updated', { fields: ['position'] }), 'es')).toBe(
      'la movió en el tablero',
    );
    expect(historyLine(event('comment.deleted'), 'es')).toBe('borró un comentario');
  });

  test('a burst folds into one line in Spanish too', () => {
    const changes = [
      event('issue.status_changed', {
        seq: 3,
        at: '2026-12-26T09:09:00Z',
        from: 'IN_PROGRESS',
        to: 'DONE',
      }),
      event('issue.status_changed', {
        seq: 2,
        at: '2026-12-26T09:02:00Z',
        from: 'TODO',
        to: 'IN_PROGRESS',
      }),
    ];
    const [fold] = foldHistory(changes);
    expect(foldLine(fold!, 'es')).toBe('la movió de Por hacer a Hecho en 2 pasos');
    expect(foldSpan(fold!, (at) => new Date(at).toISOString().slice(11, 16), 'es')).toBe(
      '09:02 a 09:09',
    );
  });
});

describe('the properties folded into a line', () => {
  const today = '2026-12-25';

  test('in Spanish: status, priority, nobody, by their own names', () => {
    expect(
      propertiesSummary(
        { status: 'IN_PROGRESS', priority: 'URGENT', assignee: null, dueOn: null, today },
        'es',
      ),
    ).toBe('En curso · Urgente · Sin asignar');
    expect(assigneeName('u1', undefined, 'es')).toBe('Asignada');
  });

  test('keeps an assignee away on the due day in sight, in Spanish', () => {
    const members = [{ userId: 'u1', name: 'Ben', timeOff: [today] }];
    const issue = { status: 'IN_PROGRESS' as const, assigneeId: 'u1', dueOn: today };
    expect(foldWarning(issue, members, 'es')).toBe('Ben no está el día que vence.');
  });
});

describe('the comment box', () => {
  test('is found by what it is, not by its name, which follows the language', () => {
    const thread = readFileSync(
      join(import.meta.dir, '..', 'frontend/components/comment-thread.tsx'),
      'utf8',
    );
    expect(thread).toContain('data-comment-box=""');
    const action = EMPTY_VIEWS.comments.action;
    expect(action && 'focus' in action ? action.focus : null).toBe('textarea[data-comment-box]');
  });
});
