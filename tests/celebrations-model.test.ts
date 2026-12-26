import { describe, expect, test } from 'bun:test';
import { noReactions } from '@robis/shared';
import {
  type Celebration,
  firstName,
  lineOf,
  wellDoneOf,
} from '@robis/web/features/feed/celebrations-model.ts';

/** What a celebration says (Phase 2c), and the well done it starts: no pronouns, the name. */

const base = {
  id: 'x',
  at: '2026-11-20T09:00:00.000Z',
  userId: '00000000-0000-4000-8000-000000000001',
  projectId: null,
  projectName: null,
  cycleName: null,
} as const;
const of = (fields: Pick<Celebration, 'kind' | 'count'> & Partial<Celebration>): Celebration => ({
  ...base,
  reactions: noReactions(),
  ...fields,
});

describe('a celebration', () => {
  test('a cycle cleared names the board and the cycle', () => {
    const cleared = of({
      kind: 'cycle_cleared',
      count: 8,
      userId: null,
      projectName: 'Web',
      cycleName: 'Relaunch',
    });
    expect(lineOf(cleared, 'Someone')).toBe('Web cleared Relaunch: all 8 done');
    expect(wellDoneOf(cleared, 'Someone')).toBe('Relaunch is cleared. Well done, everyone!');
  });

  test('each kind, as the card says it and as the well done starts', () => {
    const name = 'Mia Rossi';
    expect(lineOf(of({ kind: 'issues_done', count: 25 }), name)).toBe(
      'Mia Rossi has finished 25 issues here',
    );
    expect(wellDoneOf(of({ kind: 'issues_done', count: 25 }), name)).toBe(
      'Well done, Mia, on 25 issues finished!',
    );
    expect(lineOf(of({ kind: 'anniversary', count: 1 }), name)).toBe(
      'Mia Rossi has been with the team for a year',
    );
    expect(wellDoneOf(of({ kind: 'anniversary', count: 3 }), name)).toBe(
      'Happy anniversary, Mia: 3 years with the team!',
    );
    expect(lineOf(of({ kind: 'joined', count: null }), name)).toBe(
      'Mia Rossi joined the team this week',
    );
    expect(wellDoneOf(of({ kind: 'joined', count: null }), name)).toBe('Welcome to the team, Mia!');
    const finished = of({
      kind: 'project_finished',
      count: 12,
      userId: null,
      projectName: 'Launch',
    });
    expect(lineOf(finished, 'Someone')).toBe('Launch is done: every issue closed');
    expect(wellDoneOf(finished, 'Someone')).toBe('Launch is done. Well done, everyone!');
  });

  test('a first name is the first word, or the whole name', () => {
    expect(firstName('  Alex  Kim ')).toBe('Alex');
    expect(firstName('Robis')).toBe('Robis');
  });
});

describe('a celebration in Spanish', () => {
  test('its line and its well done read in the chosen language', () => {
    const anniversary = of({ kind: 'anniversary', count: 2 });
    expect(lineOf(anniversary, 'Ana Ruiz', 'es')).toBe('Ana Ruiz lleva 2 años en el equipo');
    expect(lineOf(of({ kind: 'anniversary', count: 1 }), 'Ana Ruiz', 'es')).toBe(
      'Ana Ruiz lleva un año en el equipo',
    );
    expect(wellDoneOf(anniversary, 'Ana Ruiz', 'es')).toBe(
      '¡Feliz aniversario, Ana: 2 años en el equipo!',
    );
    expect(lineOf(of({ kind: 'project_finished', count: null }), 'Ana', 'es')).toBe(
      'Un proyecto está terminado: todas las tareas cerradas',
    );
  });
});
