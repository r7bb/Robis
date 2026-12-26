import { describe, expect, test } from 'bun:test';
import { PROJECT_TEMPLATES, TEMPLATE_DETAILS, THEME_IDS, THEMES } from '@robis/shared';
import { FACE_FILTERS } from '@robis/web/lib/face/stickers.ts';
import { en, type MessageKey } from '@robis/web/lib/i18n/messages/en.ts';
import { es } from '@robis/web/lib/i18n/messages/es.ts';
import { translatePlural } from '@robis/web/lib/i18n/translate.ts';
import { labelCascade, labelUse, mergeSentence, moreIssues } from '@robis/web/lib/label-title.ts';
import {
  BOARD_STARTS,
  boardStartLabel,
  boardStartLine,
  templateDescription,
  templateLabel,
} from '@robis/web/lib/new-board.ts';

/**
 * Making a board in the chosen language: the sidebar's New board with its
 * choices and the line under them, the built-in templates' names and what
 * each is for, the theme names, the labels page and the camera. English
 * word for word as it always read, Spanish when asked, and each count
 * agreeing with its word at one and at two.
 */

const MOVED: Record<string, string> = {
  'newBoard.button': 'New board',
  'newBoard.empty': 'Empty',
  'newBoard.templateGone': 'That template has gone.',
  'newBoard.removeTemplate': 'Remove template',
  'newBoard.removeForGood': 'Remove for good?',
  'newBoard.panelPlaceholder': 'New project',
  'newBoard.panelName': 'New project name',
  'newBoard.panelFailed': 'Could not load projects.',
  'newBoard.cascade': 'Every issue and comment in this project is deleted with it.',
  'sidebar.newDoc': 'New doc',
  'sidebar.docKind.text': 'Doc',
  'sidebar.docKind.whiteboard': 'Whiteboard',
  'sidebar.thenEnter': '{name}, then Enter…',
  'sidebar.addFailed': 'That could not be made. Try again.',
  'labels.title': 'Labels',
  'labels.lead':
    'Every label in this workspace and what it is for. The description shows wherever the label does, when you hover it.',
  'labels.loading': 'Loading labels…',
  'labels.noneYet': 'No labels yet.',
  'labels.addHint': 'Add one above, or from any issue under Labels.',
  'labels.membersAdd': 'Members add them, here or from any issue.',
  'labels.findPlaceholder': 'Find a label by name or what it is for…',
  'labels.find': 'Find a label',
  'labels.order': 'Order labels',
  'labels.byName': 'By name',
  'labels.mostUsed': 'Most used first',
  'labels.noMatch': 'No label matches that.',
  'labels.new': 'New label',
  'labels.noDescription': 'No description',
  'labels.merge': 'Merge',
  'labels.name': 'Label name',
  'labels.namePlaceholder': 'Name, e.g. Bug',
  'labels.colourField': 'Label colour',
  'labels.what': 'What the label is for',
  'labels.whatPlaceholder': 'What it is for, e.g. Something that worked and stopped…',
  'labels.add': 'Add label',
  'labels.mergeInto': 'Merge {name} into',
  'labels.chooseLabel': 'Choose a label…',
  'labels.merging': 'Merging…',
  'labels.issuesFailed': 'Its issues could not be loaded. Try again.',
  'camera.denied':
    'Camera access was turned down. You can allow it in your browser settings, or upload a photo instead.',
  'camera.noneForPicture': 'No camera is available here. Upload a photo or pick a pattern instead.',
  'camera.none': 'No camera is available here. Choose a photo instead.',
  'camera.preview': 'Camera preview',
  'camera.starting': 'Starting the camera…',
  'camera.take': 'Take the picture',
  'camera.filterLoading': 'Getting the face filters ready (about 18 MB, once)…',
  'camera.filterFailed': 'Face filters do not work in this browser. The camera still does.',
  'camera.lookingForFace': 'Looking for a face…',
  'camera.onDevice': 'Runs on this device; the camera’s picture is not sent anywhere.',
  'camera.filters': 'Face filter',
};

describe('the moved English', () => {
  test('reads word for word as before', () => {
    for (const [key, english] of Object.entries(MOVED)) {
      expect({ key, english: en[key as MessageKey] }).toEqual({ key, english });
    }
  });

  test('says something of its own in Spanish', () => {
    for (const [key, english] of Object.entries(MOVED)) {
      expect({ key, spanish: es[key as MessageKey] }).not.toEqual({ key, spanish: english });
    }
  });

  test('names each theme and face filter as the shared lists do', () => {
    for (const id of THEME_IDS) {
      expect(en[`theme.${id}`]).toBe(THEMES[id].label);
    }
    for (const filter of FACE_FILTERS) {
      expect(en[`camera.filter.${filter.id}`]).toBe(filter.name);
    }
  });
});

describe('the built-in templates', () => {
  test('read in English as the server names them', () => {
    for (const id of PROJECT_TEMPLATES) {
      expect(templateLabel(id)).toBe(TEMPLATE_DETAILS[id].label);
      expect(templateDescription(id)).toBe(TEMPLATE_DETAILS[id].description);
    }
  });

  test('have a name and a line of their own in Spanish', () => {
    const spanish = Object.fromEntries(
      PROJECT_TEMPLATES.map((id) => [id, [templateLabel(id, 'es'), templateDescription(id, 'es')]]),
    );
    expect(spanish).toEqual({
      software: ['Software', 'Lanzar un producto: errores, funciones y versiones.'],
      event: [
        'Planificación de eventos',
        'Organizar un evento: lugar, ponentes, entradas y el propio día.',
      ],
      coursework: ['Estudios', 'Sacar adelante un curso: lecturas, trabajos y exámenes.'],
    });
  });
});

describe('a new board’s choices', () => {
  test('are named in either language', () => {
    expect(BOARD_STARTS.map((start) => boardStartLabel(start))).toEqual([
      'Empty',
      'Software',
      'Event planning',
      'Coursework',
    ]);
    expect(BOARD_STARTS.map((start) => boardStartLabel(start, 'es'))).toEqual([
      'Vacío',
      'Software',
      'Planificación de eventos',
      'Estudios',
    ]);
  });

  test('say what an empty board and a built-in template bring', () => {
    expect(boardStartLine('blank', null)).toBe('An empty board.');
    expect(boardStartLine('blank', null, 'es')).toBe('Un tablero vacío.');
    expect(boardStartLine('event', null)).toBe(
      'Run an event: venue, speakers, tickets and the day itself. 5 starter issues.',
    );
    expect(boardStartLine('event', null, 'es')).toBe(
      'Organizar un evento: lugar, ponentes, entradas y el propio día. 5 tareas para empezar.',
    );
  });

  test('say what a saved template brings, its count agreeing at one and two', () => {
    const saved = (issueCount: number, triageEnabled: boolean) => ({
      description: 'For launches',
      issueCount,
      triageEnabled,
    });
    expect(boardStartLine('saved:t1', saved(1, true))).toBe(
      'For launches. 1 issue to start with. Triage on.',
    );
    expect(boardStartLine('saved:t1', saved(2, false))).toBe(
      'For launches. 2 issues to start with.',
    );
    expect(boardStartLine('saved:t1', saved(1, true), 'es')).toBe(
      'For launches. 1 tarea para empezar. Con triaje.',
    );
    expect(
      boardStartLine('saved:t1', { description: null, issueCount: 2, triageEnabled: false }, 'es'),
    ).toBe('2 tareas para empezar.');
  });

  test('say when a saved template has gone', () => {
    expect(boardStartLine('saved:t1', null)).toBe('That template has gone.');
    expect(boardStartLine('saved:t1', null, 'es')).toBe('Esa plantilla ya no existe.');
  });

  test('count starter issues and open issues at one and two', () => {
    const vars = { description: 'Ship it.' };
    expect(translatePlural('en', 'newBoard.starters', 1, vars)).toBe('Ship it. 1 starter issue.');
    expect(translatePlural('en', 'newBoard.starters', 2, vars)).toBe('Ship it. 2 starter issues.');
    expect(translatePlural('es', 'newBoard.starters', 1, vars)).toBe(
      'Ship it. 1 tarea para empezar.',
    );
    expect(translatePlural('es', 'newBoard.starters', 2, vars)).toBe(
      'Ship it. 2 tareas para empezar.',
    );
    expect(translatePlural('en', 'newBoard.openIssues', 1)).toBe('1 open issue');
    expect(translatePlural('en', 'newBoard.openIssues', 2)).toBe('2 open issues');
    expect(translatePlural('es', 'newBoard.openIssues', 1)).toBe('1 tarea abierta');
    expect(translatePlural('es', 'newBoard.openIssues', 2)).toBe('2 tareas abiertas');
  });
});

describe('the labels page', () => {
  test('says how much a label is used', () => {
    expect([0, 1, 2].map((n) => labelUse(n))).toEqual([
      'Not on any issue',
      'On 1 issue',
      'On 2 issues',
    ]);
    expect([0, 1, 2].map((n) => labelUse(n, 'es'))).toEqual([
      'En ninguna tarea',
      'En 1 tarea',
      'En 2 tareas',
    ]);
  });

  test('says what deleting a label takes with it', () => {
    expect([0, 1, 2].map((n) => labelCascade(n))).toEqual([
      'No issue has it, so nothing else changes.',
      'It comes off the one issue that has it.',
      'It comes off the 2 issues that have it.',
    ]);
    expect([0, 1, 2].map((n) => labelCascade(n, 'es'))).toEqual([
      'Ninguna tarea la tiene, así que nada más cambia.',
      'Se quita de la única tarea que la tiene.',
      'Se quita de las 2 tareas que la tienen.',
    ]);
  });

  test('says what merging does', () => {
    expect([0, 1, 2].map((n) => mergeSentence('Bug', 'Defect', n))).toEqual([
      'No issue has Bug, so it is simply deleted.',
      'The one issue with Bug gets Defect instead, and Bug is deleted.',
      'The 2 issues with Bug get Defect instead, and Bug is deleted.',
    ]);
    expect([0, 1, 2].map((n) => mergeSentence('Bug', 'Defect', n, 'es'))).toEqual([
      'Ninguna tarea tiene Bug, así que simplemente se borra.',
      'La única tarea con Bug pasa a tener Defect, y Bug se borra.',
      'Las 2 tareas con Bug pasan a tener Defect, y Bug se borra.',
    ]);
  });

  test('says how many issues the list leaves out', () => {
    expect(moreIssues(10, 10)).toBeNull();
    expect(moreIssues(11, 10)).toBe('and 1 more issue');
    expect(moreIssues(12, 10)).toBe('and 2 more issues');
    expect(moreIssues(11, 10, 'es')).toBe('y 1 tarea más');
    expect(moreIssues(12, 10, 'es')).toBe('y 2 tareas más');
  });
});
