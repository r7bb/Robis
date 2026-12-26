import { afterEach, describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cycleLine } from '@robis/web/features/insights/cycles-now-model.ts';
import {
  durationLabel,
  type ProjectFlow,
  sampleNote,
  spreadSentence,
  throughputLabel,
  untimedNote,
  waitLines,
  weekLines,
} from '@robis/web/features/insights/flow-model.ts';
import {
  acceptanceTile,
  edgeLabel,
  queueTile,
  readingTile,
} from '@robis/web/features/insights/health-model.ts';
import { decidedWords, waitWords } from '@robis/web/features/insights/triage-insight-model.ts';
import { explanation, headline, type Report } from '@robis/web/features/security/chain-words.ts';
import { describeFold, foldActivity } from '@robis/web/lib/activity-folds.ts';
import { describeEvent, valueLabel } from '@robis/web/lib/audit-events.ts';
import { setFormatLocale } from '@robis/web/lib/i18n/format.ts';
import { Glob } from 'bun';

/**
 * The security page, every line of activity and the Insights page (C9) in
 * the reader's language: English word for word as it always read unless
 * told, and Spanish when asked. Names, keys and titles stay as written.
 */

const read = (path: string) => readFileSync(join(import.meta.dir, '../frontend', path), 'utf8');

afterEach(() => setFormatLocale('en', []));

/** Every event type the backend writes, as tests/audit-events.test.ts reads them. */
function writtenEventTypes(): string[] {
  const root = join(import.meta.dir, '..', 'backend');
  const found = new Set<string>();
  const pattern = /eventType:\s*(?:[\w.!?]+\s*\?\s*)?'([a-z_.]+)'(?:\s*:\s*'([a-z_.]+)')?/g;
  for (const file of new Glob('*/src/**/*.ts').scanSync(root)) {
    for (const match of readFileSync(join(root, file), 'utf8').matchAll(pattern)) {
      found.add(match[1]!);
      if (match[2]) found.add(match[2]);
    }
  }
  return [...found].sort();
}

describe('a line of activity in English reads as it always did', () => {
  test('issues, members and roles', () => {
    expect(describeEvent('issue.created', { key: 'WEB-4', title: 'Fix it' })).toBe(
      'created WEB-4 · Fix it',
    );
    expect(describeEvent('issue.created', {})).toBe('created an issue');
    expect(describeEvent('issue.status_changed', { key: 'WEB-4', from: 'TODO', to: 'DONE' })).toBe(
      'moved WEB-4 from todo to done',
    );
    expect(describeEvent('issue.status_changed', {})).toBe(
      'moved an issue from unknown to unknown',
    );
    expect(describeEvent('member.invited', { email: 'a@b.c', role: 'GUEST' })).toBe(
      'invited a@b.c as guest',
    );
    expect(describeEvent('member.role_changed', { from: 'MEMBER', to: 'ADMIN' })).toBe(
      'changed a member from member to admin',
    );
    expect(describeEvent('member.joined', { role: 'BILLING_VIEWER' })).toBe(
      'joined as billing viewer',
    );
  });

  test('the lines built from parts', () => {
    expect(describeEvent('saved_view.renamed', { to: 'Mine' })).toBe('renamed the view to Mine');
    expect(describeEvent('agent.renamed', { from: 'Bot', to: 'Saphi' })).toBe(
      'renamed the agent Bot to Saphi',
    );
    expect(describeEvent('agent.renamed', {})).toBe('renamed the agent to something new');
    expect(describeEvent('initiative.updated', { name: 'B', from: 'A', status: 'done' })).toBe(
      'renamed the initiative A to B and marked it done',
    );
    expect(describeEvent('initiative.project_removed', { projectName: 'Web' })).toBe(
      'took the board Web out of an initiative',
    );
    expect(describeEvent('issues.imported', { created: 1, source: 'robis' })).toBe(
      'imported 1 issue from a Robis copy',
    );
    expect(describeEvent('issues.imported', { source: 'jira' })).toBe('imported issues');
    expect(describeEvent('workflow.paused', { key: 'triage' })).toMatch(
      /^paused “.+”, as most of its suggestions were declined$/,
    );
    expect(describeEvent('workspace.direct_retention', { days: 1 })).toBe(
      'set direct messages to be kept for 1 day',
    );
    expect(describeEvent('project.update_posted', { health: 'at_risk' })).toBe(
      'posted a project update (at risk)',
    );
    expect(describeEvent('document.moved', { title: 'Plan', parentId: null })).toBe(
      'moved the document Plan to the top level',
    );
    expect(describeEvent('meeting.responded', { response: 'maybe', title: 'Standup' })).toBe(
      'answered maybe to Standup',
    );
    expect(describeEvent('channel.deleted', { name: 'ops' })).toBe('deleted #ops');
    expect(describeEvent('space.reply_deleted', { moderated: true })).toBe(
      'removed someone’s reply in a space',
    );
    expect(describeEvent('request_form.rotated', { name: 'Web' })).toBe(
      'gave a new link to the request form for Web',
    );
  });

  test('a burst of changes folds as before', () => {
    const at = (minute: number, from: string, to: string) => ({
      id: String(minute),
      actorId: 'a',
      actorKind: 'human',
      entityId: 'e',
      eventType: 'issue.status_changed',
      payload: { key: 'WR-1', from, to },
      createdAt: new Date(Date.UTC(2026, 11, 24, 9, minute)).toISOString(),
    });
    const [moved] = foldActivity([at(2, 'IN_PROGRESS', 'DONE'), at(1, 'TODO', 'IN_PROGRESS')]);
    const [back] = foldActivity([at(2, 'DONE', 'TODO'), at(1, 'TODO', 'DONE')]);
    expect(describeFold(moved!)).toBe('moved WR-1 from todo to done in 2 moves');
    expect(describeFold(back!)).toBe('moved WR-1 2 times and left it in todo');
    expect(describeFold(moved!, 'es')).toBe('movió WR-1 de por hacer a hecho en 2 pasos');
    expect(describeFold(back!, 'es')).toBe('movió WR-1 2 veces y la dejó en por hacer');
  });
});

describe('a line of activity in Spanish', () => {
  const WRITTEN = writtenEventTypes();

  test('every event the API writes says something of its own, even with an empty payload', () => {
    expect(WRITTEN.length).toBeGreaterThan(120);
    for (const type of WRITTEN) {
      const line = describeEvent(type, {}, 'es');
      expect({ type, line }).not.toEqual({ type, line: type });
      expect({ type, line }).not.toEqual({ type, line: describeEvent(type, {}) });
      expect(line).not.toContain('undefined');
      expect(line).not.toContain('{');
    }
  });

  test('statuses, roles and health by the names the screens give them', () => {
    expect(valueLabel('IN_REVIEW', 'es')).toBe('en revisión');
    expect(valueLabel('ADMIN', 'es')).toBe('administrador');
    expect(valueLabel('at_risk', 'es')).toBe('en riesgo');
    expect(valueLabel('dropped', 'es')).toBe('descartada');
    expect(valueLabel('BILLING_VIEWER', 'es')).toBe('billing viewer');
    expect(valueLabel(undefined, 'es')).toBe('desconocido');
  });

  test('each kind of line', () => {
    expect(describeEvent('issue.created', { key: 'WEB-4', title: 'Fix it' }, 'es')).toBe(
      'creó WEB-4 · Fix it',
    );
    expect(
      describeEvent('issue.status_changed', { key: 'WEB-4', from: 'IN_REVIEW', to: 'DONE' }, 'es'),
    ).toBe('movió WEB-4 de en revisión a hecho');
    expect(describeEvent('member.added', { username: 'ada', role: 'MEMBER' }, 'es')).toBe(
      'añadió a @ada como miembro',
    );
    expect(describeEvent('member.role_changed', { from: 'MEMBER', to: 'ADMIN' }, 'es')).toBe(
      'cambió a alguien del equipo de miembro a administrador',
    );
    expect(describeEvent('comment.deleted', { moderated: true }, 'es')).toBe(
      'quitó el comentario de otra persona',
    );
    expect(describeEvent('attachment.deleted', {}, 'es')).toBe('borró una imagen');
    expect(describeEvent('workspace.days_off', { count: 1 }, 'es')).toBe(
      'fijó los días libres del espacio de trabajo (1 día)',
    );
    expect(describeEvent('workspace.days_off', { count: 3 }, 'es')).toBe(
      'fijó los días libres del espacio de trabajo (3 días)',
    );
    expect(describeEvent('issues.imported', { created: 12, source: 'csv' }, 'es')).toBe(
      'importó 12 tareas desde un archivo CSV',
    );
    expect(describeEvent('issue.time_logged', { minutes: 90 }, 'es')).toBe(
      'registró 1h 30m en una tarea',
    );
    expect(describeEvent('saved_view.renamed', { to: 'Mía' }, 'es')).toBe(
      'cambió el nombre de la vista a Mía',
    );
    expect(
      describeEvent('initiative.project_added', { projectName: 'Web', name: 'Launch' }, 'es'),
    ).toBe('añadió el tablero Web a la iniciativa Launch');
    expect(describeEvent('initiative.updated', { name: 'Launch', status: 'done' }, 'es')).toBe(
      'marcó la iniciativa Launch como hecha',
    );
    expect(describeEvent('request_form.enabled', { name: 'Web' }, 'es')).toBe(
      'activó el formulario de peticiones de Web',
    );
    expect(describeEvent('meeting.responded', { response: 'yes', title: 'Standup' }, 'es')).toBe(
      'respondió “sí” a Standup',
    );
    expect(describeEvent('document.moved', { title: 'Plan', to: 'Docs' }, 'es')).toBe(
      'movió el documento Plan dentro de Docs',
    );
    expect(describeEvent('project.update_posted', { health: 'on_track' }, 'es')).toBe(
      'publicó una actualización del proyecto (en marcha)',
    );
    expect(describeEvent('channel.created', {}, 'es')).toBe('creó un canal');
    expect(describeEvent('agent.invented', {}, 'es')).toBe('agent.invented');
  });

  test('a burst said in Spanish, counted as written', () => {
    const at = (minute: number) => ({
      id: String(minute),
      actorId: 'a',
      actorKind: 'human',
      entityId: 'e',
      eventType: 'issue.updated',
      payload: {},
      createdAt: new Date(Date.UTC(2026, 11, 24, 9, minute)).toISOString(),
    });
    const [fold] = foldActivity([at(3), at(2), at(1)]);
    expect(describeFold(fold!)).toBe('edited an issue 3 times');
    expect(describeFold(fold!, 'es')).toBe('editó una tarea 3 veces');
  });
});

describe('the chain check on the security page', () => {
  const report = (data: Partial<NonNullable<Report['data']>> | undefined): Report => ({
    isPending: false,
    isError: false,
    error: null,
    data: data && ({ ok: true, checked: 1, fromSeq: 0, broken: null, ...data } as Report['data']),
  });

  test('in English as before', () => {
    expect(headline({ ...report(undefined), isPending: true })).toBe('Checking the chain…');
    expect(headline(report(undefined))).toBe('The chain could not be checked');
    expect(headline(report({ checked: 1 }))).toBe('No break found in all 1 event');
    expect(headline(report({ checked: 1200 }))).toBe('No break found in all 1200 events');
    expect(headline(report({ checked: 3, fromSeq: 9 }))).toBe(
      'No break found in 3 events since the last check',
    );
    const broken = { seq: 7, eventId: null, reason: 'altered', detail: 'Event 7 was changed.' };
    expect(headline(report({ ok: false, broken } as never))).toBe('Broken at event 7');
    expect(explanation(report({ ok: false, broken } as never))).toBe('Event 7 was changed.');
    expect(explanation(report({ fromSeq: 9 }))).toBe(
      'Checked from event #9, where the last check ended; that point is stored with a signature. Events before it were checked then, and a full check walks them all again.',
    );
    expect(explanation({ ...report(undefined), isError: true, error: new Error('Too many') })).toBe(
      'Too many',
    );
  });

  test('in Spanish, with the server’s reasons as sent', () => {
    expect(headline(report({ checked: 1200 }), 'es')).toBe(
      'Ninguna ruptura en el registro entero: 1200 eventos',
    );
    expect(headline(report({ checked: 1, fromSeq: 4 }), 'es')).toBe(
      'Ninguna ruptura en 1 evento desde la última revisión',
    );
    const broken = { seq: 7, eventId: null, reason: 'unverifiable', detail: 'No key.' };
    expect(headline(report({ ok: false, broken } as never), 'es')).toBe(
      'No se puede revisar el evento 7',
    );
    expect(explanation(report({ ok: false, broken } as never), 'es')).toBe('No key.');
    expect(explanation(report({ checkpoint: 'stale' } as never), 'es')).toContain(
      'se revisó todo el registro',
    );
  });
});

const flow = { minSample: 10 as const, weeks: 12 as const };
const project = (over: Partial<ProjectFlow>) =>
  ({
    finished: 6,
    measured: 5,
    throughput: [1, 2],
    cycleTime: { medianSeconds: 0, p25Seconds: 0, p75Seconds: 0, p90Seconds: 0 },
    waits: { inProgressSeconds: 3600, inReviewSeconds: 7200 },
    ...over,
  }) as ProjectFlow;

describe('the Insights page', () => {
  test('cycle time and throughput in English as before', () => {
    expect(durationLabel(3.25 * 86_400)).toBe('3.3 days');
    expect(
      spreadSentence({ medianSeconds: 0, p25Seconds: 7200, p75Seconds: 90_000, p90Seconds: 9e5 }),
    ).toBe('Half took between 2 hours and 25 hours; one in ten took over 10 days.');
    expect(sampleNote(project({ throughput: null }), flow)).toBe(
      'Too few to chart yet. Figures appear once 10 have finished in the last 12 weeks, since a handful is a guess.',
    );
    expect(untimedNote(project({}))).toBe(
      '1 issue never moved into work, so it is counted but not timed.',
    );
    expect(throughputLabel([1, 0, 2])).toBe(
      '3 issues finished over 3 weeks, 2 in the last seven days',
    );
    expect(waitLines(project({})).map((line) => line.status)).toEqual(['In progress', 'In review']);
  });

  test('cycle time and throughput in Spanish, with the locale’s decimal mark', () => {
    setFormatLocale('es', ['es-ES']);
    expect(durationLabel(3.25 * 86_400, 'es')).toBe('3,3 días');
    expect(durationLabel(30 * 60, 'es')).toBe('menos de una hora');
    expect(durationLabel(3600, 'es')).toBe('1 hora');
    expect(
      spreadSentence(
        { medianSeconds: 0, p25Seconds: 60, p75Seconds: 7200, p90Seconds: 90_000 },
        'es',
      ),
    ).toBe(
      'Tres de cada cuatro tardaron menos de 2 horas; una de cada diez tardó más de 25 horas.',
    );
    expect(sampleNote(project({ finished: 0 }), flow, 'es')).toBe(
      'Nada terminado en las últimas 12 semanas.',
    );
    expect(sampleNote(project({ cycleTime: null }), flow, 'es')).toBe(
      'Solo 5 de 6 tienen un inicio registrado. Un tiempo de ciclo necesita 10.',
    );
    expect(untimedNote(project({ measured: 3 }), 'es')).toStartWith('3 tareas nunca pasaron');
    expect(throughputLabel([1], 'es')).toBe(
      '1 tarea terminada en 1 semanas, 1 en los últimos siete días',
    );
    expect(weekLines([4], '2026-11-01T12:00:00.000Z', 'es')[0]).toMatch(
      /^Semana hasta el 8 nov.*: 4 terminadas$/,
    );
    expect(waitLines(project({}), 'es').map((line) => line.status)).toEqual([
      'En curso',
      'En revisión',
    ]);
  });

  test('system health in English as before, and in Spanish', () => {
    const reading = { count: 40, median: { withinMs: 250 }, p95: { withinMs: 2000 } };
    const health = { hours: 24 as const, minSample: 10 as const };
    expect(readingTile(reading, health)).toEqual({
      figure: 'within 250 ms',
      line: 'Half within 250 ms, 19 in 20 within 2 seconds. From 40 timings in the last 24 hours.',
    });
    expect(readingTile(reading, health, 'es')).toEqual({
      figure: 'hasta 250 ms',
      line: 'La mitad, hasta 250 ms; 19 de cada 20, hasta 2 segundos. Sobre 40 mediciones en las últimas 24 horas.',
    });
    const queue = { due: 1, oldestDueSeconds: 90, deadLetters: 1 };
    expect(queueTile(queue)).toEqual({
      figure: '1 due',
      line: 'The oldest has waited 2 minutes. 1 job used up its attempts and needs a look.',
    });
    expect(queueTile(queue, 'es')).toEqual({
      figure: '1 pendiente',
      line: 'El más antiguo lleva 2 minutos esperando. 1 trabajo agotó sus intentos y hay que revisarlo.',
    });
    expect(queueTile({ due: 0, oldestDueSeconds: null, deadLetters: 0 }, 'es').figure).toBe(
      'Despejada',
    );
    expect(edgeLabel(2500, 'en')).toBe('2.5 seconds');
    setFormatLocale('es', ['es-ES']);
    expect(edgeLabel(2500, 'es')).toBe('2,5 segundos');
    expect(acceptanceTile({ accepted: 7, dismissed: 3, rate: 0.7 }, 30, 10, 'es')).toEqual({
      figure: '70 % usadas',
      line: '7 usadas y 3 descartadas en los últimos 30 días.',
    });
  });

  test('triage and running cycles in Spanish, English as before', () => {
    expect(waitWords(30)).toBe('1 day');
    expect(waitWords(30, 'es')).toBe('1 día');
    expect(waitWords(0.5, 'es')).toBe('menos de una hora');
    expect(decidedWords({ accepted: 4, declined: 1, copies: 1 })).toBe(
      '4 accepted, 1 declined, 1 copy',
    );
    expect(decidedWords({ accepted: 4, declined: 1, copies: 1 }, 'es')).toBe(
      '4 aceptadas, 1 rechazada, 1 copia',
    );
    expect(decidedWords({ accepted: 0, declined: 0, copies: 0 }, 'es')).toBe(
      'Aún no hay nada decidido',
    );
    const cycle = { total: 10, done: 3, canceled: 2, added: 1, carried: 2, endsOn: '2026-12-30' };
    expect(cycleLine(cycle, '2026-12-26')).toBe(
      '3 of 8 done · 4 days left · 1 added mid-cycle · 2 carried over',
    );
    expect(cycleLine(cycle, '2026-12-26', 'es')).toBe(
      '3 de 8 hechas · quedan 4 días · 1 añadidas a mitad de ciclo · 2 arrastradas de otros ciclos',
    );
    expect(cycleLine({ ...cycle, carried: 1 }, '2026-12-26', 'es')).toEndWith(
      ' · 1 arrastrada de otro ciclo',
    );
  });
});

describe('the words on these screens', () => {
  test('come from the message files', () => {
    expect(read('app/workspaces/[workspaceId]/security/page.tsx')).toContain(
      "t('security.adminsOnly')",
    );
    expect(read('features/security/chain-status.tsx')).toContain('headline(report, locale)');
    expect(read('features/security/security-view.tsx')).toContain("t('security.export')");
    expect(read('components/activity-feed.tsx')).toContain('describeFold(fold, locale)');
    expect(read('features/profiles/activity-list.tsx')).toContain(
      'describeEvent(event.eventType, event.payload, locale)',
    );
    expect(read('features/insights/insights-view.tsx')).toContain("t('insights.flow.heading')");
    expect(read('features/insights/health-view.tsx')).toContain("t('insights.health.heading')");
    expect(read('features/insights/cycles-now-view.tsx')).toContain(
      'cycleLine(cycle, today, locale)',
    );
    expect(read('features/insights/triage-insight-view.tsx')).toContain(
      'decidedWords(board, locale)',
    );
  });

  test('an export in progress is told by its state, not by the words on screen', () => {
    const view = read('features/security/security-view.tsx');
    expect(view).toContain("disabled={exporting.kind === 'running'}");
    expect(view).not.toContain("=== 'Exporting…'");
  });
});
