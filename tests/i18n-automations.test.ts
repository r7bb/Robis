import { afterEach, describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { WorkflowView } from '@robis/shared';
import { actionHint } from '@robis/web/features/automations/rule-draft.ts';
import {
  actionLabel,
  previewLine,
  ruleSentence,
  runLabel,
  runsLine,
  TRIGGERS,
  triggerLabel,
} from '@robis/web/features/automations/rule-model.ts';
import {
  basisLine,
  chanceWords,
  type Forecast,
  finishLine,
  methodLines,
  releaseChanceLine,
} from '@robis/web/features/forecast/forecast-model.ts';
import { doneLine, whenLine } from '@robis/web/features/releases/release-words.ts';
import {
  countReplies,
  KINDS,
  leaderLine,
  PERIODS,
  repliesLine,
  SORTS,
} from '@robis/web/features/spaces/spaces-model.ts';
import { callsLine, tallyLine } from '@robis/web/features/workflows/workflow-words.ts';
import { setFormatLocale } from '@robis/web/lib/i18n/format.ts';
import { en } from '@robis/web/lib/i18n/messages/en.ts';
import { es } from '@robis/web/lib/i18n/messages/es.ts';

/**
 * The Automations page (rules, what they did, webhooks and workflows), the
 * Releases page with its forecast, and Spaces (C9) in the reader's language:
 * English word for word as it always read, Spanish when asked, and every
 * count agreeing with its word at one and at two. Names people wrote and a
 * workflow's own sentence stay as written.
 */

afterEach(() => setFormatLocale('en', []));

const read = (path: string) => readFileSync(join(import.meta.dir, '../frontend', path), 'utf8');
const nameOf = (id: string) => (id === 'u1' ? 'Ada' : 'someone');
const urgentFirst = {
  trigger: 'issue.created' as const,
  conditions: [{ field: 'priority' as const, op: 'is' as const, value: 'URGENT' }],
  action: { kind: 'assign' as const, userId: 'u1' },
};
const runs = (applied: number, unmatched: number, stopped: number, failed: number) => ({
  applied,
  unmatched,
  stopped,
  failed,
});
const preview = { days: 14, seen: 0, matched: 0, issues: [], partial: false };

describe('a rule in English reads as it always did', () => {
  test('each trigger, in the order the form offers them', () => {
    expect(TRIGGERS.map((trigger) => triggerLabel(trigger))).toEqual([
      'an issue is filed',
      'an issue changes status',
      'a label is added to an issue',
      'a customer asks for an issue',
      'a document is renamed or moved',
      'a set time comes round (a schedule)',
      'a webhook arrives',
    ]);
  });

  test('the sentence, with no condition, one, and two', () => {
    expect(ruleSentence(urgentFirst, nameOf)).toBe(
      'When an issue is filed and its priority is urgent, assign it to Ada.',
    );
    expect(ruleSentence({ ...urgentFirst, conditions: [] }, nameOf)).toBe(
      'When an issue is filed, assign it to Ada.',
    );
    expect(
      ruleSentence(
        {
          trigger: 'issue.status_changed',
          conditions: [
            { field: 'status', op: 'is', value: 'IN_REVIEW' },
            { field: 'assignee', op: 'is_not', value: 'nobody' },
            { field: 'title', op: 'contains', value: 'login' },
          ],
          action: { kind: 'set_status', status: 'CANCELED' },
        },
        nameOf,
      ),
    ).toBe(
      'When an issue changes status and its status is in review and assignee is not nobody and title contains “login”, set the status to canceled.',
    );
  });

  test('every action', () => {
    const say = (action: Parameters<typeof actionLabel>[0]) => actionLabel(action, nameOf);
    expect(say({ kind: 'set_priority', priority: 'NONE' })).toBe('set the priority to none');
    expect(say({ kind: 'assign', userId: null })).toBe('leave it unassigned');
    expect(say({ kind: 'comment', body: 'Hi' })).toBe('comment on it');
    expect(say({ kind: 'notify', who: 'assignee', message: 'x' })).toBe('tell its assignee');
    expect(say({ kind: 'notify', who: 'reporter', message: 'x' })).toBe('tell its reporter');
    expect(say({ kind: 'post_to_channel', channelId: 'c', message: 'x' } as never)).toBe(
      'post in a channel',
    );
    expect(say({ kind: 'webhook', url: 'https://hooks.example.com/a' })).toBe(
      'send a webhook to hooks.example.com',
    );
  });

  test('a month of runs, one and many', () => {
    expect(runsLine(runs(1, 1, 1, 1))).toBe(
      'Last 30 days: acted 1 time, 1 not matched, 1 stopped in a chain, 1 failed.',
    );
    expect(runsLine(runs(2, 2, 2, 2))).toBe(
      'Last 30 days: acted 2 times, 2 not matched, 2 stopped in a chain, 2 failed.',
    );
    // Counts stay plain, as they always were.
    expect(runsLine(runs(1200, 0, 0, 0))).toBe('Last 30 days: acted 1200 times.');
  });

  test('trying it, and what each run came to', () => {
    expect(previewLine({ ...preview, seen: 2, partial: true })).toBe(
      'In the last 14 days, 2 changes of this kind, and this rule would have acted on none of them. Only the latest ones were looked at.',
    );
    expect(previewLine({ ...preview, seen: 1, matched: 1 })).toBe(
      'In the last 14 days, this rule would have acted 1 time, out of 1 change of this kind.',
    );
    expect(
      (['applied', 'unmatched', 'own_change', 'stopped', 'failed'] as const).map((o) =>
        runLabel(o),
      ),
    ).toEqual(['Acted', 'Not matched', 'Its own change', 'Stopped in a chain', 'Failed']);
  });

  test('the action field’s hints', () => {
    expect(actionHint('set_status')).toBe('TODO, IN_PROGRESS, IN_REVIEW, DONE or CANCELED');
    expect(actionHint('set_priority')).toBe('NONE, LOW, MEDIUM, HIGH or URGENT');
    expect(actionHint('comment')).toBe('What the comment says');
    expect(actionHint('notify')).toBe('What the assignee is told');
    expect(actionHint('webhook')).toBe('https://…');
    expect(actionHint('assign')).toBeUndefined();
  });
});

describe('a rule in Spanish', () => {
  test('the sentence takes the names the columns and badges give', () => {
    expect(ruleSentence(urgentFirst, nameOf, 'es')).toBe(
      'Cuando se crea una tarea y su prioridad es urgente, asignarla a Ada.',
    );
    expect(
      ruleSentence(
        {
          trigger: 'issue.label_added',
          conditions: [
            { field: 'label', op: 'is', value: 'bug' },
            { field: 'status', op: 'is', value: 'IN_PROGRESS' },
          ],
          action: { kind: 'set_status', status: 'DONE' },
        },
        nameOf,
        'es',
      ),
    ).toBe(
      'Cuando se añade una etiqueta a una tarea y su etiqueta es “bug” y estado es en curso, cambiar el estado a hecho.',
    );
    expect(ruleSentence({ ...urgentFirst, conditions: [] }, nameOf, 'es')).toBe(
      'Cuando se crea una tarea, asignarla a Ada.',
    );
  });

  test('every action', () => {
    const say = (action: Parameters<typeof actionLabel>[0]) => actionLabel(action, nameOf, 'es');
    expect(say({ kind: 'set_priority', priority: 'HIGH' })).toBe('cambiar la prioridad a alta');
    expect(say({ kind: 'assign', userId: null })).toBe('dejarla sin asignar');
    expect(say({ kind: 'notify', who: 'reporter', message: 'x' })).toBe('avisar a quien la creó');
    expect(say({ kind: 'webhook', url: 'https://hooks.example.com/a' })).toBe(
      'enviar un webhook a hooks.example.com',
    );
  });

  test('a month of runs agrees at one and at two', () => {
    expect(runsLine(runs(1, 1, 1, 1), 'es')).toBe(
      'Últimos 30 días: actuó 1 vez, 1 no coincidió, 1 se detuvo en una cadena, 1 falló.',
    );
    expect(runsLine(runs(2, 2, 2, 2), 'es')).toBe(
      'Últimos 30 días: actuó 2 veces, 2 no coincidieron, 2 se detuvieron en una cadena, 2 fallaron.',
    );
    expect(runsLine(runs(0, 0, 0, 0), 'es')).toBeNull();
  });

  test('trying it', () => {
    expect(previewLine(preview, 'es')).toBe(
      'En los últimos 14 días no pasó nada de este tipo, así que no había nada en qué probarla.',
    );
    expect(previewLine({ ...preview, seen: 1 }, 'es')).toBe(
      'En los últimos 14 días, 1 cambio de este tipo, y esta regla no habría actuado en ninguno.',
    );
    expect(previewLine({ ...preview, seen: 2, matched: 2, partial: true }, 'es')).toBe(
      'En los últimos 14 días, esta regla habría actuado 2 veces, de 2 cambios de este tipo. Solo se miraron los más recientes.',
    );
    expect(runLabel('own_change', 'es')).toBe('Su propio cambio');
    expect(triggerLabel('issue.status_changed', 'es')).toBe('una tarea cambia de estado');
    expect(actionHint('notify', 'es')).toBe('Lo que se le dice a su responsable');
  });
});

describe('a workflow’s month in numbers', () => {
  const workflow = (
    proposals: WorkflowView['proposals'],
    runsThisMonth: number,
    calls: number | null,
  ): WorkflowView =>
    ({
      proposals,
      runsThisMonth,
      rewordable: calls !== null,
      providerCallsThisMonth: calls ?? 0,
    }) as WorkflowView;
  const each = (n: number) => ({ approved: n, declined: n, expired: n, pending: n });

  test('in English, as it always read', () => {
    expect(tallyLine(workflow(each(1), 1, 1))).toBe(
      'Proposals in 30 days: 1 approved, 1 declined, 1 lapsed, 1 waiting · 1 run this month · 1 language model call this month',
    );
    expect(tallyLine(workflow(each(2), 2, 2))).toBe(
      'Proposals in 30 days: 2 approved, 2 declined, 2 lapsed, 2 waiting · 2 runs this month · 2 language model calls this month',
    );
    expect(tallyLine(workflow(each(0), 0, null))).toBeNull();
    expect(callsLine(workflow(each(0), 0, 0))).toBe('0 language model calls this month');
    expect(callsLine(workflow(each(0), 0, null))).toBeNull();
  });

  test('in Spanish, agreeing at one and at two', () => {
    expect(tallyLine(workflow(each(1), 1, 1), 'es')).toBe(
      'Sugerencias en 30 días: 1 aprobada, 1 rechazada, 1 caducada, 1 en espera · 1 ejecución este mes · 1 llamada a un modelo de lenguaje este mes',
    );
    expect(tallyLine(workflow(each(2), 2, 2), 'es')).toBe(
      'Sugerencias en 30 días: 2 aprobadas, 2 rechazadas, 2 caducadas, 2 en espera · 2 ejecuciones este mes · 2 llamadas a un modelo de lenguaje este mes',
    );
  });
});

describe('a release’s line', () => {
  const release = (done: number, total: number) => ({
    shippedAt: null,
    targetOn: '2026-12-15',
    total,
    done,
    canceled: 1,
  });

  test('in English, as it always read', () => {
    expect(whenLine(release(1, 3))).toBe('Aimed at Tue 15 Dec');
    expect(whenLine({ shippedAt: '2026-12-15T10:00:00.000Z', targetOn: null })).toBe(
      'Shipped Tue 15 Dec',
    );
    expect(whenLine({ shippedAt: null, targetOn: null })).toBe('No day set');
    expect(doneLine(release(1, 3))).toBe('1 of 2 done');
    expect(doneLine(release(2, 4))).toBe('2 of 3 done');
  });

  test('in Spanish, agreeing at one and at two', () => {
    setFormatLocale('es', []);
    expect(whenLine(release(1, 3), 'es')).toMatch(/^Prevista para el mar.* 15 dic/);
    expect(whenLine({ shippedAt: null, targetOn: null }, 'es')).toBe('Sin día fijado');
    expect(doneLine(release(1, 3), 'es')).toBe('1 de 2 hecha');
    expect(doneLine(release(2, 4), 'es')).toBe('2 de 3 hechas');
  });
});

describe('a release’s forecast in Spanish', () => {
  const base: Forecast = {
    today: '2026-12-14',
    remaining: 12,
    state: 'forecast',
    likelyOn: '2027-01-11',
    surelyOn: '2027-01-25',
    by: '2027-01-15',
    chance: 0.62,
    trials: 2000,
    history: {
      since: '2026-09-21T12:00:00.000Z',
      throughput: [3, 4, 0, 5, 2, 3, 4, 3, 5, 2, 3, 4],
      weeksWithDone: 11,
      minWeeks: 3,
      boards: ['Web'],
    },
  };
  const of = (changes: Partial<Forecast>, history: Partial<Forecast['history']> = {}) => ({
    ...base,
    ...changes,
    history: { ...base.history, ...history },
  });
  const little = { state: 'too_little_history' as const, likelyOn: null, chance: null };

  test('the dates and the chance', () => {
    setFormatLocale('es', []);
    expect(finishLine(base, 'es')).toMatch(/^Probablemente para el lun.* 11 ene.*, casi seguro/);
    expect(finishLine(of({ likelyOn: null }), 'es')).toBe(
      'No en menos de dos años al ritmo reciente.',
    );
    expect(chanceWords(0.83, 'es')).toBe('Alrededor de un 85% de probabilidad');
    expect(chanceWords(0.01, 'es')).toBe('Menos de un 5% de probabilidad');
    expect(releaseChanceLine(base, 'es')).toMatch(
      /^Alrededor de un 60% de probabilidad para su día, el vie.* 15 ene/,
    );
  });

  test('what it rests on, a week and weeks', () => {
    expect(basisLine(base, 'es')).toBe(
      'Según 12 semanas de trabajo terminado en Web, unas 3 por semana.',
    );
    expect(basisLine(of({}, { boards: ['Web', 'App'], throughput: [1, 1] }), 'es')).toBe(
      'Según 2 semanas de trabajo terminado en Web y App, alrededor de 1 por semana.',
    );
    expect(basisLine(of(little, { throughput: [0, 2, 0], weeksWithDone: 1 }), 'es')).toBe(
      'Se terminó trabajo en Web en 1 semana de las últimas 3; una previsión necesita 3.',
    );
    expect(basisLine(of(little, { throughput: [0], weeksWithDone: 0 }), 'es')).toBe(
      'Nada terminado en Web en 1 semana de historial; una previsión necesita 3 semanas con trabajo terminado.',
    );
    expect(
      basisLine(of(little, { throughput: [], weeksWithDone: 0, boards: ['A', 'B', 'C'] }), 'es'),
    ).toBe(
      'Nada terminado en 3 tableros todavía; una previsión necesita 3 semanas con trabajo terminado.',
    );
  });

  test('how it is worked out, one open issue and many', () => {
    const [first, second] = methodLines(of({ remaining: 1 }), 'release', 'es');
    expect(first).toBe(
      'Las próximas semanas se simulan 2000 veces; cada semana toma el número de tareas terminadas en una de las últimas 12 semanas, elegida al azar, hasta que la tarea abierta esté terminada.',
    );
    expect(second).toContain('la parte terminada para su día.');
    expect(methodLines(of({ remaining: 2 }), 'cycle', 'es')[0]).toContain(
      'hasta que las 2 tareas abiertas estén terminadas.',
    );
    expect(methodLines(base, 'cycle', 'es')[1]).toContain('para su último día');
  });

  test('English stays as it was, one open issue and many', () => {
    expect(methodLines(of({ remaining: 1 }), 'release')[0]).toContain(
      'until the open issue is done.',
    );
    expect(methodLines(of({ remaining: 2 }), 'release')[0]).toContain(
      'until the 2 open issues are done.',
    );
    expect(basisLine(of(little, { throughput: [0], weeksWithDone: 0 }))).toBe(
      'Nothing finished on Web in the last 1 week; a forecast needs 3 weeks with finished work.',
    );
  });
});

describe('spaces', () => {
  test('replies and the helpful line, at one and at two', () => {
    expect(repliesLine(0)).toBe('No replies yet');
    expect(countReplies(0)).toBe('0 replies');
    expect(countReplies(1)).toBe('1 reply');
    expect(repliesLine(0, 'es')).toBe('Todavía sin respuestas');
    expect(repliesLine(1, 'es')).toBe('1 respuesta');
    expect(repliesLine(2, 'es')).toBe('2 respuestas');
    expect(leaderLine(1, 1, 'es')).toBe('1 útil · 1 respuesta');
    expect(leaderLine(2, 2, 'es')).toBe('2 útiles · 2 respuestas');
  });

  test('every kind, sort and period has its words in both languages', () => {
    const keys = [
      ...Object.values(KINDS).flatMap((kind) => [kind.label, kind.hint]),
      ...Object.values(SORTS),
      ...Object.values(PERIODS),
    ];
    for (const key of keys) {
      expect(en[key]).toBeTruthy();
      expect(es[key]).toBeTruthy();
    }
    expect(en[KINDS.question.hint]).toBe('Ask, and mark the reply that solved it');
    expect(es[SORTS.unanswered]).toBe('Sin respuesta');
  });
});

describe('the pages read their words from the message files', () => {
  test('no English left in place on the pages that moved', () => {
    const page = (path: string) => read(path);
    expect(page('features/automations/rules-view.tsx')).not.toContain('Signing secret:');
    expect(page('features/automations/webhooks-panel.tsx')).not.toContain("'An issue is filed'");
    expect(page('features/workflows/workflows-panel.tsx')).not.toContain('Pause all');
    expect(page('features/releases/releases-view.tsx')).not.toContain('Ship now');
    expect(page('features/releases/publish-panel.tsx')).not.toContain('Public page');
    expect(page('features/spaces/reply-tree.tsx')).not.toContain("'Mark as the answer'");
    expect(page('features/spaces/thread-view.tsx')).not.toContain('Pin to the top');
  });

  test('the English kept in place is what people wrote, and the shared catalogue', () => {
    // A workflow's name, sentence and pause note come from the server as written.
    const panel = read('features/workflows/workflows-panel.tsx');
    expect(panel).toContain('{workflow.name}');
    expect(panel).toContain('{workflow.sentence}');
    expect(panel).toContain('{workflow.pauseNote}');
  });
});
