import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pageShortcutsFor } from '@robis/web/features/calendar/calendar-keys.ts';
import { ISSUE_PAGE_SHORTCUTS } from '@robis/web/features/issues/issue-page-keys.ts';
import { ageOf, toneName } from '@robis/web/features/stories/story-model.ts';
import { groupName, rankCommands, titled } from '@robis/web/lib/commands.ts';
import { focusCommand } from '@robis/web/lib/focus-mode.ts';
import { GO_TO, goToName } from '@robis/web/lib/go-to-keys.ts';
import { en } from '@robis/web/lib/i18n/messages/en.ts';
import { es } from '@robis/web/lib/i18n/messages/es.ts';
import { translatePlural } from '@robis/web/lib/i18n/translate.ts';
import { keyCap } from '@robis/web/lib/key-lines.ts';
import { INBOX_SHORTCUTS } from '@robis/web/lib/list-keys.ts';
import { joinableMeeting, whenOf } from '@robis/web/lib/next-meeting.ts';
import { boardCommands, issueCommands, savedViewCommands } from '@robis/web/lib/page-commands.ts';
import { personPeek } from '@robis/web/lib/palette-peek.ts';
import { personTitle } from '@robis/web/lib/person-title.ts';
import { LOOKS } from '@robis/web/lib/photo-edit/color.ts';
import { adjustmentName, lookName } from '@robis/web/lib/photo-edit/names.ts';
import { statusLabel } from '@robis/web/lib/status-names.ts';
import { awayNotice } from '@robis/web/lib/time-off.ts';
import { type WorkspaceSources, workspaceCommands } from '@robis/web/lib/workspace-commands.ts';
import { anywhereShortcuts } from '@robis/web/lib/workspace-keys.ts';

/**
 * The parts of the app every page shares (C9): the command palette and its
 * quick look, the ? lists, the hover on a person's name, the stories strip
 * and viewer, the year in review's card and the photo editor's controls.
 * English word for word as it always read, Spanish when asked, each count
 * agreeing with its word at one and at two, and a search in Spanish finding
 * a command by its Spanish name while the English one still finds it.
 */

const read = (path: string) => readFileSync(join(import.meta.dir, '../frontend', path), 'utf8');

function sources(extra: Partial<WorkspaceSources> = {}): WorkspaceSources {
  return {
    workspaceId: 'ws-1',
    projects: [
      { id: 'p-rel', key: 'REL', name: 'Release', archived: false },
      { id: 'p-web', key: 'WEB', name: 'Website', archived: false },
    ],
    channels: [],
    people: [{ userId: 'u-ana', name: 'Ana', kind: 'human' }],
    hits: [],
    query: '',
    currentProjectId: null,
    pageFilesIssues: false,
    meId: 'u-me',
    directMessages: true,
    help: () => undefined,
    go: () => undefined,
    ...extra,
  };
}

const titleOf = (list: { id: string; title: string }[], id: string) =>
  list.find((command) => command.id === id)?.title;

describe('the words moved into the message files, English as it read', () => {
  test('each English sentence is the one the screen said', () => {
    const moved: Record<string, string> = {
      'palette.placeholder': 'Search, run a command, or ask Sapha: move REL-4 to done…',
      'palette.lookHint':
        'Right arrow looks at a highlighted issue, document or person; left arrow goes back.',
      'palette.nothing': 'Nothing matches “{query}”.',
      'palette.allResults': 'All results for “{query}”',
      'palette.theirIssues': '{name}’s issues on {board}',
      'palette.account.quiet-hours': 'Pause notifications and quiet hours',
      'peek.nothing': 'Nothing to look at here. Highlight an issue, a document or a person.',
      'keys.boardHasMore':
        'A board has more of its own: press ? there. Keys rest while you type in a field, and with a dialog open.',
      'keys.any.messageActions': 'A chat message’s actions (or right-click it)',
      'story.theirs': "{name}'s story",
      'story.seenFor':
        'Seen by this workspace for 24 hours, then gone. Photos are stored without their location.',
      'story.waitingNote.one':
        'One story is saved on this device and posts when you are back online.',
      'story.waitingNote.other':
        '{count} stories are saved on this device and post when you are back online.',
      'yearCard.ready': 'Your {year} in review is ready',
      'photo.previewLabel':
        'Your photo. Drag or use the arrow keys to move it, the wheel or + and - to zoom. Drag a word or sticker to place it.',
    };
    for (const [key, words] of Object.entries(moved)) {
      expect({ key, words: en[key as keyof typeof en] }).toEqual({ key, words });
    }
  });

  test('the components ask for the keys, not the English', () => {
    expect(read('features/year-review/year-review-card.tsx')).toContain("t('yearCard.ready'");
    expect(read('features/stories/stories-strip.tsx')).toContain("t('story.add')");
    expect(read('features/command/command-palette.tsx')).toContain("t('palette.placeholder')");
    expect(read('features/workspace/workspace-shortcuts.tsx')).toContain("t('keys.boardHasMore')");
    expect(read('features/photo-editor/text-panel.tsx')).not.toContain('Take off');
  });
});

describe('a count agrees with its word at one and at two', () => {
  test('in English and in Spanish', () => {
    const pairs = [
      ['palette.results', '1 result', '2 results', '1 resultado', '2 resultados'],
      ['story.replies', '1 reply', '2 replies', '1 respuesta', '2 respuestas'],
    ] as const;
    for (const [key, oneEn, twoEn, oneEs, twoEs] of pairs) {
      expect(translatePlural('en', key, 1)).toBe(oneEn);
      expect(translatePlural('en', key, 2)).toBe(twoEn);
      expect(translatePlural('es', key, 1)).toBe(oneEs);
      expect(translatePlural('es', key, 2)).toBe(twoEs);
    }
    expect(translatePlural('es', 'story.waitingNote', 1)).toStartWith('Hay una historia guardada');
    expect(translatePlural('es', 'story.waitingNote', 2)).toStartWith('Hay 2 historias guardadas');
  });
});

describe('the command palette', () => {
  test('its groups are headed in the reader’s language', () => {
    expect(groupName('Boards')).toBe('Boards');
    expect(groupName('Or ask Sapha')).toBe('Or ask Sapha');
    expect(groupName('Boards', 'es')).toBe('Tableros');
    expect(groupName('Issues', 'es')).toBe('Tareas');
  });

  test('in English a title adds nothing to its keywords; in Spanish its English is one', () => {
    expect(titled('en', 'palette.focus')).toEqual({ title: 'Focus mode' });
    expect(titled('en', 'palette.focus', undefined, ['zen'])).toEqual({
      title: 'Focus mode',
      keywords: ['zen'],
    });
    expect(titled('es', 'palette.focus', undefined, ['zen'])).toEqual({
      title: 'Modo foco',
      keywords: ['Focus mode', 'zen'],
    });
  });

  test('the workspace’s commands, English as before and Spanish when asked', () => {
    const english = workspaceCommands(sources()).local;
    expect(titleOf(english, 'board:p-rel')).toBe('Release board');
    expect(titleOf(english, 'new-issue')).toBe('New issue in…');
    expect(titleOf(english, 'message:u-ana')).toBe('Message Ana');
    expect(titleOf(english, 'page:saved')).toBe('Saved messages');
    expect(titleOf(english, 'account:status')).toBe('Set a status');
    expect(english.find((c) => c.id === 'account:status')?.hint).toBe('Account');

    const spanish = workspaceCommands(sources({ locale: 'es' })).local;
    expect(titleOf(spanish, 'board:p-rel')).toBe('Tablero Release');
    expect(titleOf(spanish, 'new-issue')).toBe('Nueva tarea en…');
    expect(titleOf(spanish, 'message:u-ana')).toBe('Escribir a Ana');
    expect(titleOf(spanish, 'page:feed')).toBe('Novedades');
    expect(titleOf(spanish, 'page:profile')).toBe('Tu perfil');
    expect(titleOf(spanish, 'account:status')).toBe('Poner un estado');
    expect(titleOf(spanish, 'account:time-off')).toBe(es['account.section.time-off']);
    expect(spanish.find((c) => c.id === 'account:status')?.hint).toBe('Cuenta');
    expect(titleOf(spanish, 'shortcuts')).toBe('Atajos de teclado');
  });

  test('a search in Spanish finds a command by its Spanish name, and by its English one', () => {
    const spanish = workspaceCommands(sources({ locale: 'es' })).local;
    expect(rankCommands(spanish, 'atajos')[0]?.id).toBe('shortcuts');
    expect(rankCommands(spanish, 'tablero release')[0]?.id).toBe('board:p-rel');
    expect(rankCommands(spanish, 'novedades')[0]?.id).toBe('page:feed');
    // Accents need not be typed.
    expect(rankCommands(spanish, 'pagina de estado')[0]?.id).toBe('page:status');
    // The English names still lead there.
    expect(rankCommands(spanish, 'keyboard shortcuts')[0]?.id).toBe('shortcuts');
    expect(rankCommands(spanish, 'release board')[0]?.id).toBe('board:p-rel');
  });

  test('all results for what was typed', () => {
    const found = (locale?: 'es') =>
      workspaceCommands(sources({ query: ' tren ', ...(locale ? { locale } : {}) })).found;
    expect(titleOf(found(), 'search-all')).toBe('All results for “tren”');
    expect(titleOf(found('es'), 'search-all')).toBe('Todos los resultados de “tren”');
  });

  test('an issue’s statuses: “hecho” and “done” both find Done', () => {
    const commands = (locale: 'en' | 'es') =>
      issueCommands({
        issueKey: 'REL-2',
        status: 'TODO',
        statusLabel: (status) => statusLabel(status, locale),
        setStatus: () => undefined,
        locale,
      });
    expect(commands('en')[0]?.title).toBe('Change status of REL-2…');
    expect(commands('en')[0]?.children?.at(-1)?.title).toBe('Change status to Done');
    expect(commands('es')[0]?.title).toBe('Cambiar el estado de REL-2…');
    expect(commands('es')[0]?.children?.at(-1)?.title).toBe('Cambiar el estado a Hecho');
    expect(rankCommands(commands('es'), 'hecho').map((c) => c.id)).toEqual(['issue-status:DONE']);
    expect(rankCommands(commands('es'), 'done').map((c) => c.id)).toEqual(['issue-status:DONE']);
  });

  test('a board’s commands and focus mode', () => {
    const board = (locale: 'en' | 'es') =>
      boardCommands({
        projectName: 'Web',
        compose: () => undefined,
        selecting: false,
        toggleSelecting: () => undefined,
        filtered: true,
        clearFilters: () => undefined,
        showShortcuts: () => undefined,
        locale,
      }).map((c) => c.title);
    expect(board('en')).toEqual([
      'New issue in Web',
      'Select issues',
      'Keyboard shortcuts',
      'Clear filters',
    ]);
    expect(board('es')).toEqual([
      'Nueva tarea en Web',
      'Seleccionar tareas',
      'Atajos de teclado',
      'Quitar los filtros',
    ]);
    expect(savedViewCommands([{ id: 'v', name: 'Mine' }], () => undefined, 'es')[0]?.title).toBe(
      'Abrir una vista guardada…',
    );
    expect(focusCommand(true, () => undefined).title).toBe('Leave focus mode');
    expect(focusCommand(true, () => undefined, 'es').title).toBe('Salir del modo foco');
  });

  test('a meeting to join, and how long it has left', () => {
    const now = new Date('2026-12-26T09:20:00Z');
    const meeting = {
      id: 'm',
      title: 'Review',
      startsAt: '2026-12-26T09:00:00Z',
      durationMinutes: 30,
      joinUrl: 'https://meet.example/x',
    };
    expect(joinableMeeting([meeting], now)?.when).toBe('10 min left');
    expect(joinableMeeting([meeting], now, 'es')?.when).toBe('quedan 10 min');
    const soon = { meeting, state: 'soon' as const, minutesAway: 5 };
    expect(whenOf(soon)).toBe('in 5 min');
    expect(whenOf(soon, 'es')).toBe('en 5 min');
  });

  test('the quick look on a person tells their time in the reader’s language', () => {
    const now = new Date('2026-12-26T12:00:00Z');
    const look = personPeek('Ana', { zone: 'UTC' }, now, 'es');
    expect(look.localTime).toContain('en su zona');
    expect(personPeek('Ana', { zone: 'UTC' }, now).localTime).toContain('for them');
  });
});

describe('the ? lists', () => {
  test('on any page, English word for word and Spanish when asked', () => {
    expect(anywhereShortcuts('MEMBER').map((s) => s.does)).toEqual([
      'The palette',
      'Search',
      'New issue',
      'Focus mode: hide the side panels',
      'Open or close the chat',
      'Chat room before or after this one',
      'Next chat room with messages waiting',
      'Mark every chat room read',
      'A chat message’s actions (or right-click it)',
      'These shortcuts',
    ]);
    const spanish = anywhereShortcuts('MEMBER', 'es');
    expect(spanish[0]).toEqual({ does: 'La paleta', keys: ['mod', 'K'] });
    expect(spanish.at(-1)?.does).toBe('Estos atajos');
    expect(anywhereShortcuts('GUEST', 'es').map((s) => s.does)).not.toContain('Nueva tarea');
  });

  test('each page’s own keys, under its own heading', () => {
    const calendar = pageShortcutsFor('/workspaces/w1/calendar');
    expect(calendar?.title).toBe('On the calendar');
    expect(calendar?.shortcuts.map((s) => s.does)).toEqual([
      'The next week',
      'The week before',
      'Back to this week',
      'New meeting, if you may schedule',
      'From a meeting, the one above, below or on the day beside',
    ]);
    expect(pageShortcutsFor('/workspaces/w1/calendar', 'es')?.title).toBe('En el calendario');
    expect(pageShortcutsFor('/workspaces/w1/calendar', 'es')?.shortcuts[0]?.does).toBe(
      'La semana siguiente',
    );
    expect(pageShortcutsFor('/workspaces/w1/people/u1', 'es')?.shortcuts[0]).toEqual({
      does: 'Editar tu perfil, en el tuyo',
      keys: ['E'],
    });
    expect(pageShortcutsFor('/workspaces/w1/issues/i1', 'es')?.title).toBe('En esta tarea');
    expect(pageShortcutsFor('/workspaces/w1/inbox', 'es')?.title).toBe('En la bandeja');
  });

  test('the same language gives the very same list', () => {
    expect(pageShortcutsFor('/workspaces/w1/inbox')?.shortcuts).toBe(INBOX_SHORTCUTS);
    expect(pageShortcutsFor('/workspaces/w1/issues/i1')?.shortcuts).toBe(ISSUE_PAGE_SHORTCUTS);
    expect(pageShortcutsFor('/workspaces/w1/inbox', 'es')?.shortcuts).toBe(
      pageShortcutsFor('/workspaces/w1/inbox', 'es')?.shortcuts,
    );
  });

  test('an issue’s and the inbox’s keys, English as they read', () => {
    expect(ISSUE_PAGE_SHORTCUTS.map((s) => s.does)).toEqual([
      'Star or unstar it',
      'Watch it, or stop',
      'Give it to yourself, or take yourself off it',
      'Its priority: P, then 1 urgent, 2 high, 3 medium, 4 low, or 0 none',
      'Its labels: pick them, Escape to close',
      'Copy its link',
      'Copy its branch name',
      'Comment, quoting any words you selected',
      'Edit its description',
      'Add an issue it waits on, or holds up',
    ]);
    expect(INBOX_SHORTCUTS.map((s) => s.does)).toEqual([
      'The entry below or above',
      'Open the entry',
      'Reply where it was said, on a mention, comment or message',
      'Done',
      'Snooze, or bring back',
      'Undo done',
    ]);
  });

  test('pages to go to, and keycaps a Spanish keyboard prints otherwise', () => {
    const named = (locale?: 'es') => GO_TO.map((target) => goToName(target, locale));
    expect(named()).toEqual(GO_TO.map((target) => target.name));
    expect(named('es')).toContain('Novedades');
    expect(named('es')).toContain('Tu perfil');
    expect(keyCap('Shift')).toBe('Shift');
    expect(keyCap('Shift', 'es')).toBe('Mayús');
    expect(keyCap('Esc', 'es')).toBe('Esc');
  });
});

describe('a person’s name, pointed at', () => {
  const now = new Date(2027, 0, 8, 10);

  test('their time away in the reader’s language', () => {
    expect(personTitle('Ana', { timeOff: ['2027-01-08'] }, now)).toBe(
      'Ana\nAway today, back Mon 11 Jan',
    );
    expect(personTitle('Ana', { timeOff: ['2027-01-09'] }, now, 'es')).toBe('Ana\nFuera mañana');
    expect(personTitle('Ana', { zone: 'UTC' }, now, 'es')).toContain('en su zona');
  });

  test('who is away, over a conversation, one or several', () => {
    const today = '2027-01-08';
    const ana = { name: 'Ana', timeOff: ['2027-01-09'] };
    const ben = { name: 'Ben', timeOff: ['2027-01-09'] };
    expect(awayNotice([ana], today)).toBe('Ana is away tomorrow.');
    expect(awayNotice([ana, ben], today)).toBe('Away: Ana, away tomorrow; Ben, away tomorrow.');
    expect(awayNotice([ana], today, 'es')).toBe('Ana está fuera mañana.');
    expect(awayNotice([ana, ben], today, 'es')).toBe(
      'Fuera: Ana, fuera mañana; Ben, fuera mañana.',
    );
  });
});

describe('stories and the photo editor', () => {
  test('a story’s age', () => {
    const now = Date.parse('2026-12-26T12:00:00Z');
    const at = (minutes: number) => new Date(now - minutes * 60_000).toISOString();
    expect(ageOf(at(0), now)).toBe('Just now');
    expect(ageOf(at(12), now)).toBe('12 min ago');
    expect(ageOf(at(300), now)).toBe('5 h ago');
    expect(ageOf(at(0), now, 'es')).toBe('Ahora mismo');
    expect(ageOf(at(12), now, 'es')).toBe('hace 12 min');
    expect(ageOf(at(300), now, 'es')).toBe('hace 5 h');
  });

  test('a colour, a look and a slider by name', () => {
    expect(toneName('dusk')).toBe('Dusk');
    expect(toneName('dusk', 'es')).toBe('Atardecer');
    expect(LOOKS.map((look) => lookName(look))).toEqual(LOOKS.map((look) => look.name));
    expect(lookName(LOOKS.find((look) => look.id === 'warm')!, 'es')).toBe('Cálido');
    expect(lookName({ id: 'new-look', name: 'New look' }, 'es')).toBe('New look');
    expect(adjustmentName('brightness')).toBe('Brightness');
    expect(adjustmentName('warmth', 'es')).toBe('Calidez');
  });
});
