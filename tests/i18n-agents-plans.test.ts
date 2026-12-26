import { describe, expect, test } from 'bun:test';
import { importSummary } from '@robis/web/features/imports/import-words.ts';
import {
  awayNote,
  dateRange,
  dayRange,
  daysLabel,
  laneAwayLine,
  planDay,
  planProblem,
  roleLabel,
  workingDaysLabel,
} from '@robis/web/features/plans/plan-words.ts';
import { groupsOf, runGroup, runGroupLabel } from '@robis/web/features/workflows/run-source.ts';
import { describeAgentChange, valueWords } from '@robis/web/lib/agent-change-text.ts';
import { en, type MessageKey } from '@robis/web/lib/i18n/messages/en.ts';
import { es } from '@robis/web/lib/i18n/messages/es.ts';
import { translatePlural } from '@robis/web/lib/i18n/translate.ts';
import { notReadyReason, type PlanTask } from '@robis/web/lib/plan-model.ts';

/**
 * The Agents page, Plan a project and Import issues in the chosen
 * language: English word for word as it always read, Spanish when asked,
 * and each count agreeing with its word at one and at two. Sapha, the
 * planner's own questions and task names, workflow names and the server's
 * reasons stay as they are written.
 */

const MOVED: Record<string, string> = {
  'agentWork.title': 'Agents at work',
  'agentWork.workspaces': 'Workspaces',
  'agentWork.lead':
    'What this workspace’s agents did, call by call, and whether people kept their changes.',
  'agentWork.loading': 'Loading…',
  'agentWork.adminsOnly': 'Only admins and owners can see what agents did here.',
  'agentWork.unloaded': 'Agent activity could not be loaded. {reason}',
  'agentWork.keptHeading': 'What people did with their changes',
  'agentWork.keptLead':
    'Each change is judged after seven days: still there is kept, changed again by a person is edited, set back or deleted is reverted.',
  'agentWork.keptNone': 'No agents have changed anything yet.',
  'agentWork.col.agent': 'Agent',
  'agentWork.col.kept': 'Kept',
  'agentWork.col.edited': 'Edited',
  'agentWork.col.reverted': 'Reverted',
  'agentWork.col.pending': 'Pending',
  'agentWork.col.pendingTitle': 'Younger than seven days',
  'agentWork.col.workflow': 'Workflow',
  'agentWork.col.approved': 'Approved',
  'agentWork.col.declined': 'Declined',
  'agentWork.col.lapsed': 'Lapsed',
  'agentWork.col.waiting': 'Waiting',
  'agentWork.col.runsMonth': 'Runs this month',
  'agentWork.workflowsHeading': 'Workflows and their proposals',
  'agentWork.workflowsLead':
    'Proposals over the last thirty days by how they ended. One nobody answers in seven days lapses.',
  'agentWork.trailHeading': 'What they changed',
  'agentWork.trailLead':
    'The latest changes agents made, newest first. Undo puts one back while nobody has changed it since.',
  'agentWork.undoFailed': 'That could not be undone.',
  'agentWork.trailUnloaded': 'The changes could not be loaded.',
  'agentWork.trailNone': 'No agent has changed anything yet.',
  'agentWork.undo': 'Undo',
  'agentWork.state.undone': 'Undone',
  'agentWork.state.changed': 'Changed since',
  'agentWork.state.gone': 'Deleted',
  'agentWork.state.manual': 'Remove from its page',
  'agentWork.runsHeading': 'Latest runs',
  'agentWork.runsLead':
    'Every call an agent made here, with whether it worked, was refused, or failed, and how long it took. What it sent is not kept.',
  'agentWork.runsAll': 'All',
  'agentWork.runsOf': 'Show runs of',
  'agentWork.runsNone': 'No runs yet.',
  'agentWork.outcome.ok': 'ok',
  'agentWork.outcome.denied': 'denied',
  'agentWork.outcome.error': 'error',
  'agentWork.group.triage': 'triage run',
  'agentWork.group.calls': 'calls',
  'agentWork.hintsHeading': 'The composer’s hints in use',
  'agentWork.hints.duplicate': 'Duplicate hints',
  'agentWork.hints.priority': 'Priority suggestions',
  'agentWork.hintsUsed': 'Used {accepted} of {total}{share}, set aside {dismissed}',
  'agentWork.hintsOffline':
    'A different measurement: offline, on a labelled set judged by hand, the duplicate finder at a threshold of {threshold} was right for {correct} of {hints} hints (precision {precision}) and found {found} of {pairs} duplicates (recall {recall}). People here choosing a hint is not the same as a hint being right. Priority suggestions have no offline evaluation.',
  'agentChange.commented': '{agent} commented on {issue}',
  'agentChange.opened': '{agent} opened {issue}',
  'agentChange.changed': '{agent} changed {field} on {issue}',
  'agentChange.set': '{agent} set {field} on {issue} from {from} to {to}',
  'agentChange.deletedIssue': 'a deleted issue',
  'agentChange.none': 'none',
  'agentChange.theStatus': 'the status',
  'plan.title': 'Plan a project',
  'plan.lead':
    'Describe the app and who is building it. You get the tasks, who does each, what waits for what and a finish day, to change before any of it goes on the board.',
  'plan.membersOnly': 'Only members who can add issues can plan a project.',
  'plan.leave': 'Leave this plan without adding it to the board?',
  'plan.draftFailed': 'The plan could not be drafted. Try again.',
  'plan.fileFailed': 'The plan could not be added to the board. Try again.',
  'plan.problem.unavailable': 'The planner is not answering just now. Try again in a moment.',
  'plan.problem.refused':
    'The planner could not read that. Try describing the app in a sentence or two.',
  'plan.problem.rateLimited': 'That is a lot of plans in a minute. Wait a moment and try again.',
  'plan.problem.badAssignee':
    'Someone on the plan is no longer in this workspace. Pick them again.',
  'plan.problem.loop': 'Some tasks wait for each other in a loop. Take one of those waits away.',
  'plan.notReady.title': 'Give the issue it goes under a title.',
  'plan.notReady.noTasks': 'Add a task first.',
  'plan.notReady.untitled': 'Give every task a title.',
  'plan.notReady.loop': 'Some tasks wait for each other in a loop.',
  'plan.role.design': 'Design',
  'plan.role.frontend': 'Front end',
  'plan.role.backend': 'Back end',
  'plan.role.testing': 'Testing',
  'plan.platform.web': 'A website or web app',
  'plan.platform.phone': 'A phone app',
  'plan.platform.api': 'An API for other apps',
  'plan.describeLabel': 'What are you building?',
  'plan.describePlaceholder': 'A calculator web app that keeps a history of past sums…',
  'plan.describeHint':
    'A sentence or two is enough. The planner asks about anything it is unsure of.',
  'plan.drafting': 'Drafting…',
  'plan.draft': 'Draft the plan',
  'plan.peopleLegend': 'Who is building it?',
  'plan.peopleHint':
    'Pick the people and what each of them does. Tasks are shared out by that, and nobody is given two things at once. Leave everyone out to plan the work first.',
  'plan.personDoes': 'What {name} does',
  'plan.questionsLead':
    'A few things the planner was not sure of for the {app}. Answer what you know; anything left follows its best guess.',
  'plan.showPlan': 'Show the plan',
  'plan.back': 'Back',
  'plan.yes': 'Yes',
  'plan.no': 'No',
  'plan.startLabel': 'Work starts on',
  'plan.startHint':
    'Each task is due on the working day it should end, weekends and days off skipped. Clear the day to add the tasks without due days.',
  'plan.undatedHint': 'No due days: the tasks go on the board undated. Pick a day to date them.',
  'plan.daysOffHint':
    'Holidays and other days nobody works, skipped as weekends are. The workspace’s own are here to start with.',
  'plan.issueLabel': 'The issue it goes under',
  'plan.summary': '{tasks}, about {days} from start to finish.',
  'plan.summaryDone': '{tasks}, about {days} from start to finish, done by {day}.',
  'plan.everyTaskSetsEnd': 'One after another, every task moves the finish day if it runs late.',
  'plan.markedSetEnd': 'Tasks marked as setting the finish day move it if they run late.',
  'plan.nobodyYet': 'Nobody yet',
  'plan.nothingFor': 'Nothing for {name} in this plan yet.',
  'plan.tookOut': 'Took out {title}.',
  'plan.theTask': 'the task',
  'plan.undo': 'Undo',
  'plan.adding': 'Adding to the board…',
  'plan.addLegend': 'Add a task',
  'plan.newTaskTitle': 'New task title',
  'plan.newTaskPlaceholder': 'Write the help page…',
  'plan.kindOfWork': 'Kind of work',
  'plan.whoDoesIt': 'Who does it',
  'plan.add': 'Add',
  'plan.untitled': 'Untitled task',
  'plan.setsFinish': 'Sets the finish day',
  'plan.waitsForList': 'Waits for {tasks}',
  'plan.taskTitle': 'Title',
  'plan.who': 'Who',
  'plan.daysField': 'Days',
  'plan.waitsFor': 'Waits for',
  'plan.alreadyWaits': '{title} already waits for this task',
  'plan.done': 'Done',
  'plan.removeTask': 'Remove task',
  'plan.dayNumber': 'Day {day}',
  'plan.dayNumbers': 'Days {first} to {last}',
  'plan.dateRange': '{first} to {last}',
  'plan.awayNote': 'Days away worked round: {people}.',
  'plan.laneAway': 'Away {days}',
  'importPage.title': 'Import issues',
  'importPage.lead':
    'Bring issues onto this board from a CSV file, a Robis export, GitHub, Linear or Jira. Running the same import again adds nothing.',
  'importPage.membersOnly': 'Only members who can add issues and labels can import.',
  'importPage.csvTitle': 'From a CSV file',
  'importPage.csvHint':
    'The first row names the columns: title (needed), description, status, priority, labels and id. Statuses such as open, in progress or closed are mapped. A CSV export from Linear or Jira reads as it is. An issue deleted after importing comes back if the same file is imported again.',
  'importPage.robisTitle': 'From a Robis export',
  'importPage.robisHint':
    'The zip an admin downloads from People, Export. Every issue in it comes here, with its labels and comments.',
  'importPage.githubTitle': 'From GitHub',
  'importPage.githubHint':
    'A repository’s issues, not its pull requests, with their labels and comments. Open issues arrive to do, closed ones done. A token is needed only for a private repository or a higher rate limit; it is used for this import alone and never kept. A read-only token is enough.',
  'importPage.repo': 'Repository, as owner/name',
  'importPage.repoPlaceholder': 'owner/name',
  'importPage.token': 'Token (optional)',
  'importPage.importing': 'Importing…',
  'importPage.tooLarge': 'That file is larger than {size} MB.',
  'importPage.failed': 'The import did not work.',
  'importPage.row': 'Row {row}: {reason}',
  'importPage.line': 'Line {row}: {reason}',
};

/** Words that are the same in both languages. */
const SAME_IN_SPANISH = new Set([
  'agentWork.outcome.error',
  'plan.role.frontend',
  'plan.role.backend',
  'plan.no',
]);

describe('the moved English', () => {
  test('reads word for word as before', () => {
    for (const [key, english] of Object.entries(MOVED)) {
      expect({ key, english: en[key as MessageKey] }).toEqual({ key, english });
    }
  });

  test('says something of its own in Spanish', () => {
    for (const [key, english] of Object.entries(MOVED)) {
      if (SAME_IN_SPANISH.has(key)) continue;
      expect({ key, spanish: es[key as MessageKey] }).not.toEqual({ key, spanish: english });
    }
  });
});

describe('counts agree with their words', () => {
  const pairs: [string, Record<string, string | number>, string, string, string, string][] = [
    ['agentWork.steps', {}, '1 step', '2 steps', '1 paso', '2 pasos'],
    [
      'agentWork.stepsNotOk',
      { refused: 1 },
      '1 step, 1 not ok',
      '2 steps, 1 not ok',
      '1 paso, 1 con problemas',
      '2 pasos, 1 con problemas',
    ],
    ['agentWork.moreSteps', {}, 'and 1 more', 'and 2 more', 'y 1 más', 'y 2 más'],
    [
      'plan.daysOffFull',
      {},
      'At most 1 day off on one plan.',
      'At most 2 days off on one plan.',
      'Como mucho 1 día libre en un plan.',
      'Como mucho 2 días libres en un plan.',
    ],
    ['plan.tasks', {}, '1 task', '2 tasks', '1 tarea', '2 tareas'],
    [
      'plan.moreQuestions',
      {},
      'Answer 1 more question',
      'Answer 2 more questions',
      'Responder 1 pregunta más',
      'Responder 2 preguntas más',
    ],
    [
      'plan.addTasks',
      {},
      'Add 1 task to the board',
      'Add 2 tasks to the board',
      'Añadir 1 tarea al tablero',
      'Añadir 2 tareas al tablero',
    ],
    [
      'importPage.newLabels',
      {},
      '1 new label',
      '2 new labels',
      '1 etiqueta nueva',
      '2 etiquetas nuevas',
    ],
    ['importPage.comments', {}, '1 comment', '2 comments', '1 comentario', '2 comentarios'],
    [
      'importPage.alreadyHere',
      {},
      '1 already here',
      '2 already here',
      '1 ya estaba aquí',
      '2 ya estaban aquí',
    ],
  ];

  test('at one and at two, in both languages', () => {
    for (const [key, vars, enOne, enTwo, esOne, esTwo] of pairs) {
      const say = (locale: 'en' | 'es', count: number) =>
        translatePlural(locale, key as Parameters<typeof translatePlural>[1], count, vars);
      expect([key, say('en', 1), say('en', 2), say('es', 1), say('es', 2)]).toEqual([
        key,
        enOne,
        enTwo,
        esOne,
        esTwo,
      ]);
    }
  });
});

describe('an agent’s change in a sentence', () => {
  const base = { agentName: 'Triage bot', entityType: 'issue' as const, issueKey: 'REL-4' };

  test('reads in English as before', () => {
    expect(describeAgentChange({ ...base, field: 'priority', before: 'NONE', after: 'HIGH' })).toBe(
      'Triage bot set the priority on REL-4 from none to high',
    );
    expect(
      describeAgentChange({ ...base, field: 'status', before: 'TODO', after: 'CANCELED' }),
    ).toBe('Triage bot set the status on REL-4 from To do to Cancelled');
    expect(
      describeAgentChange({ ...base, field: 'dueOn', before: null, after: '2027-01-04' }),
    ).toBe('Triage bot set the due date on REL-4 from none to 2027-01-04');
    expect(describeAgentChange({ ...base, field: 'labels', before: [], after: ['a'] })).toBe(
      'Triage bot changed the labels on REL-4',
    );
  });

  test('reads in Spanish, with statuses and priorities as the board names them', () => {
    expect(
      describeAgentChange({ ...base, field: 'priority', before: 'NONE', after: 'HIGH' }, 'es'),
    ).toBe('Triage bot cambió la prioridad en REL-4 de ninguna a alta');
    expect(
      describeAgentChange({ ...base, field: 'status', before: 'TODO', after: 'DONE' }, 'es'),
    ).toBe(`Triage bot cambió el estado en REL-4 de ${es['status.TODO']} a ${es['status.DONE']}`);
    expect(
      describeAgentChange({ ...base, field: 'dueOn', before: null, after: '2027-01-04' }, 'es'),
    ).toBe('Triage bot cambió la fecha de vencimiento en REL-4 de nada a 2027-01-04');
    expect(
      describeAgentChange({ ...base, field: 'description', before: 'a', after: 'b' }, 'es'),
    ).toBe('Triage bot cambió la descripción en REL-4');
    expect(
      describeAgentChange(
        { ...base, entityType: 'comment', field: 'created', before: null, after: null },
        'es',
      ),
    ).toBe('Triage bot comentó en REL-4');
    expect(
      describeAgentChange({ ...base, field: 'created', before: null, after: null }, 'es'),
    ).toBe('Triage bot creó REL-4');
    expect(
      describeAgentChange(
        { ...base, issueKey: null, field: 'priority', before: 'LOW', after: 'URGENT' },
        'es',
      ),
    ).toBe('Triage bot cambió la prioridad en una tarea eliminada de baja a urgente');
  });

  test('keeps a value it does not know as it was stored', () => {
    expect(valueWords('status', 'ARCHIVED', 'es')).toBe('ARCHIVED');
    expect(valueWords('title', 'Corto', 'es')).toBe('“Corto”');
    expect(valueWords('dueOn', null, 'es')).toBe('nada');
  });
});

describe('the word beside a run', () => {
  test('names the triage agent and plain calls in either language, a workflow as written', () => {
    expect(runGroupLabel(runGroup('triage'))).toBe('triage run');
    expect(runGroupLabel(runGroup('mcp'))).toBe('calls');
    expect(runGroupLabel(runGroup('triage'), 'es')).toBe('triaje');
    expect(runGroupLabel(runGroup('mcp'), 'es')).toBe('llamadas');
    expect(runGroupLabel(runGroup('workflow:stale_reviews'), 'es')).toBe('Chase stale reviews');
    expect(groupsOf(['mcp', 'triage'])).toEqual(['triage_agent', 'calls']);
  });
});

describe('the plan’s own words', () => {
  test('name each kind of work in either language', () => {
    const roles = ['design', 'frontend', 'backend', 'testing'] as const;
    expect(roles.map((role) => roleLabel(role))).toEqual([
      'Design',
      'Front end',
      'Back end',
      'Testing',
    ]);
    expect(roles.map((role) => roleLabel(role, 'es'))).toEqual([
      'Diseño',
      'Front end',
      'Back end',
      'Pruebas',
    ]);
  });

  test('count days at one and at two, and halves as the language writes them', () => {
    expect([daysLabel(1), daysLabel(2), daysLabel(2.5)]).toEqual(['1 day', '2 days', '2.5 days']);
    expect([daysLabel(1, 'es'), daysLabel(2, 'es'), daysLabel(2.5, 'es')]).toEqual([
      '1 día',
      '2 días',
      '2,5 días',
    ]);
    expect([workingDaysLabel(1), workingDaysLabel(14.5)]).toEqual([
      '1 working day',
      '14.5 working days',
    ]);
    expect([workingDaysLabel(1, 'es'), workingDaysLabel(2, 'es')]).toEqual([
      '1 día laborable',
      '2 días laborables',
    ]);
  });

  test('number the days of a task, or date them', () => {
    expect([dayRange(0, 1), dayRange(0, 3)]).toEqual(['Day 1', 'Days 1 to 3']);
    expect([dayRange(0, 1, 'es'), dayRange(0, 3, 'es')]).toEqual(['Día 1', 'Días 1 a 3']);
    expect(dateRange('2027-01-04', 0, 3)).toBe(
      `${planDay('2027-01-04')} to ${planDay('2027-01-06')}`,
    );
    expect(dateRange('2027-01-04', 0, 3, undefined, 'es')).toBe(
      `${planDay('2027-01-04')} a ${planDay('2027-01-06')}`,
    );
  });

  test('say whose days away the dates work round, at one day and at two', () => {
    const away = new Map([
      ['ana', new Set([1, 2])],
      ['ben', new Set([0])],
    ]);
    const tasks = [
      { assigneeId: 'ana', start: 0, end: 5 },
      { assigneeId: 'ben', start: 0, end: 2 },
    ];
    const people = [
      { id: 'ana', name: 'Ana' },
      { id: 'ben', name: 'Ben' },
    ];
    expect(awayNote(away, tasks, people)).toBe(
      'Days away worked round: Ana (2 days), Ben (1 day).',
    );
    expect(awayNote(away, tasks, people, 'es')).toBe(
      'Fechas ajustadas a los días de ausencia de: Ana (2 días), Ben (1 día).',
    );
  });

  test('name a lane’s days away, and count the rest at one and at two', () => {
    const days = ['2027-01-04', '2027-01-05', '2027-01-06'].map(planDay).join('; ');
    expect(laneAwayLine(new Set([0, 1, 2, 3]), 10, '2027-01-04')).toBe(`Away ${days} and 1 more`);
    expect(laneAwayLine(new Set([0, 1, 2, 3, 4]), 10, '2027-01-04')).toBe(
      `Away ${days} and 2 more`,
    );
    expect(laneAwayLine(new Set([0, 1, 2, 3]), 10, '2027-01-04', undefined, 'es')).toBe(
      `Ausente: ${days} y 1 más`,
    );
    expect(laneAwayLine(new Set([1]), 5, '2027-01-04', undefined, 'es')).toBe(
      `Ausente: ${planDay('2027-01-05')}`,
    );
  });

  test('say why a plan could not be drafted, or fall back', () => {
    expect(planProblem('plan_loop', 'x')).toBe(
      'Some tasks wait for each other in a loop. Take one of those waits away.',
    );
    expect(planProblem('rate_limited', 'x', 'es')).toBe(
      'Son muchos planes en un minuto. Espera un momento y vuelve a intentarlo.',
    );
    expect(planProblem('toString', 'Otra cosa', 'es')).toBe('Otra cosa');
    expect(planProblem(undefined, 'Otra cosa', 'es')).toBe('Otra cosa');
  });

  test('say why the plan cannot be added yet', () => {
    const task = (key: string, extra: Partial<PlanTask> = {}): PlanTask =>
      ({
        key,
        title: key,
        role: 'frontend',
        days: 1,
        assigneeId: null,
        waitsFor: [],
        ...extra,
      }) as PlanTask;
    expect(notReadyReason(' ', [task('a')])).toBe('Give the issue it goes under a title.');
    expect(notReadyReason(' ', [task('a')], 'es')).toBe(
      'Ponle un título a la tarea que lo agrupa.',
    );
    expect(notReadyReason('Plan', [], 'es')).toBe('Añade una tarea primero.');
    expect(notReadyReason('Plan', [task('a', { title: ' ' })], 'es')).toBe(
      'Ponle un título a cada tarea.',
    );
    expect(
      notReadyReason(
        'Plan',
        [task('a', { waitsFor: ['b'] }), task('b', { waitsFor: ['a'] })],
        'es',
      ),
    ).toBe('Algunas tareas se esperan unas a otras en círculo.');
  });
});

describe('what an import did', () => {
  const result = (
    found: number,
    created: number,
    skipped = 0,
    labelsCreated = 0,
    comments = 0,
  ) => ({
    found,
    created,
    skipped,
    labelsCreated,
    comments,
  });

  test('reads in English as the import journey expects', () => {
    expect(importSummary(result(2, 2))).toBe('2 of 2 issues added.');
    expect(importSummary(result(2, 0, 2))).toBe('0 of 2 issues added, 2 already here.');
    expect(importSummary(result(5, 3, 2, 2, 4))).toBe(
      '3 of 5 issues added, 2 already here, 2 new labels, 4 comments.',
    );
  });

  test('agrees with its counts at one', () => {
    expect(importSummary(result(1, 1, 0, 1, 1))).toBe(
      '1 of 1 issue added, 1 new label, 1 comment.',
    );
  });

  test('reads in Spanish', () => {
    expect(importSummary(result(1, 1, 0, 1, 1), 'es')).toBe(
      '1 de 1 tarea añadida, 1 etiqueta nueva, 1 comentario.',
    );
    expect(importSummary(result(5, 3, 2, 2, 4), 'es')).toBe(
      '3 de 5 tareas añadidas, 2 ya estaban aquí, 2 etiquetas nuevas, 4 comentarios.',
    );
  });
});
