import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { NUDGE_GUIDES, roomPollCountLine } from '@robis/shared';
import { issueCardFacts, NOBODY, SOMEONE_GONE } from '@robis/web/features/chat/issue-hover-card.ts';
import {
  POLL_CLOSE_CHOICES,
  pollCloseLabel,
  pollCountLine,
  pollDraftProblem,
  whoChose,
} from '@robis/web/features/chat/poll-model.ts';
import { closedBecause, conversationName } from '@robis/web/features/direct/direct-model.ts';
import { EMPTY_VIEWS } from '@robis/web/lib/empty-views.ts';
import { en, type MessageKey } from '@robis/web/lib/i18n/messages/en.ts';
import { es } from '@robis/web/lib/i18n/messages/es.ts';
import { translate, translatePlural } from '@robis/web/lib/i18n/translate.ts';

/**
 * The last sweep of English held in place on the signed-in screens: the
 * sidebar's marks, the frame, the empty views, quick capture, direct
 * messages, asking someone, polls in a room, the card over an issue key,
 * the whiteboard, the hints under a new issue's title, sharing to Robis and
 * the assistance frames. English word for word as it always read, Spanish
 * when asked, and each count agreeing with its word at one and at two.
 */

const read = (path: string) => readFileSync(join(import.meta.dir, '..', 'frontend', path), 'utf8');

const MOVED: Record<string, string> = {
  'sidebar.youWatch': 'You watch this board',
  'sidebar.watchingComma': 'Watching,',
  'sidebar.inTriageComma': 'waiting in triage,',
  'sidebar.openIssues': 'open issues',
  'sidebar.whiteboardMark': 'board',
  'sidebar.workspace': 'Workspace',
  'sidebar.starred': 'Starred',
  'frame.skipToMain': 'Skip to the main content',
  'chat.roomActionsBar': 'room actions',
  'chat.moreRoomActions': 'More room actions',
  'update.ready': 'A new version of Robis is ready.',
  'update.reload': 'Reload',
  'update.later': 'Later',
  'badge.demoTitle': 'Example work to look around. Delete it from the home page when done.',
  'badge.demo': 'Demo',
  'error.backToWorkspaces': 'Back to workspaces',
  'firstRun.firstProject': 'First project',
  'twoFactorNeeded.title': 'Two-factor sign-in needed',
  'twoFactorNeeded.body':
    'It takes a minute: scan a code with an authenticator app on your phone, and type the number it shows.',
  'twoFactorNeeded.turnOn': 'Turn on two-factor',
  'twoFactorNeeded.back': 'Back to your workspaces',
  'empty.boards': 'No boards yet',
  'empty.boardsBody':
    'Projects group related issues and give them short readable keys, so you can say "REL-104" instead of pasting a URL.',
  'empty.boardsAction': 'Name the first board',
  'empty.docs': 'No docs yet',
  'empty.docsBody':
    'Documents merge concurrent edits instead of overwriting them, so two people can type in the same paragraph and both keep their words.',
  'empty.docsAction': 'Try a sample',
  'empty.agents': 'No agents yet',
  'empty.agentsBody':
    'An agent is a member that works through the API with its own token, and every change it makes is recorded.',
  'empty.agentsAction': 'Add an agent',
  'empty.rules': 'No rules yet',
  'empty.rulesBody':
    'A rule does one thing when something happens to an issue: move it, assign it, comment on it, tell someone, post to a channel or call a webhook.',
  'empty.rulesAction': 'Write the first rule',
  'capture.failed': 'That did not work. Try again.',
  'capture.title': 'New issue',
  'capture.toAdd': 'to add,',
  'capture.toClose': 'to close',
  'capture.titleLabel': 'Title',
  'capture.placeholder': 'What needs doing? Add !high for priority',
  'capture.linkBack': 'With a link back to {from} in its description.',
  'capture.noBoards': 'Make a board first; then issues have somewhere to go.',
  'capture.board': 'Board',
  'capture.another': 'Add another after this',
  'capture.cancel': 'Cancel',
  'capture.adding': 'Adding…',
  'capture.add': 'Add issue',
  'capture.priority': 'Priority:',
  'capture.added': 'Issue added',
  'capture.addedTo': 'Added to {board}',
  'capture.open': 'Open',
  'direct.backToList': 'Back to conversations',
  'direct.actions': 'conversation actions',
  'direct.moreActions': 'More conversation actions',
  'direct.muteTip': 'A muted conversation still counts unread, but does not tell you',
  'direct.mute': 'Mute',
  'direct.unmute': 'Unmute',
  'direct.pinnedCount': 'Pinned {count}',
  'direct.pinnedTitle': 'Pinned in this conversation',
  'direct.leave': 'Leave',
  'direct.leaveTitle': 'Leave this conversation?',
  'direct.leaveBody':
    'It goes from your list for good, and nothing more reaches you from it. What you wrote stays for the others.',
  'direct.block': 'Block',
  'direct.blockTitle': 'Block {name}?',
  'direct.blockBody':
    '{name} is not told. This conversation closes, neither of you can start another here, and in groups you share their messages fold away. Unblock them any time from the foot of your list.',
  'direct.nameTwo': '{first} and {second}',
  'direct.nameMore': '{names} and {count} more',
  'direct.closedGroup': 'Everyone else has left, so this conversation is read-only.',
  'direct.closedGone': 'They are no longer here, so this conversation is read-only.',
  'direct.closed': 'This conversation is closed, so it is read-only.',
  'direct.conversations': 'Conversations',
  'direct.newMessage': 'New message',
  'direct.pickOne': 'Pick a conversation, or start one. Only the people in a conversation read it.',
  'direct.markAllFailed': 'Not all were marked read. Try again.',
  'direct.notOn': 'Direct messages are not on in this workspace.',
  'direct.noneStart': 'No conversations yet. Start one with New message.',
  'direct.noneWait': 'No conversations yet. When someone writes to you, it shows here.',
  'direct.readOnly': 'Read-only',
  'direct.notHere':
    'This conversation is not here. It may have closed, or it was never yours to read.',
  'direct.start':
    'The start of your conversation. Only the people in it read it here; admins and owners cannot.',
  'direct.markUnreadFailed': 'That was not marked unread. Try again.',
  'direct.sendFailed': 'Could not send that message. Check your connection and try again.',
  'direct.report': 'Report',
  'direct.cancel': 'Cancel',
  'direct.findPlaceholder': 'Find someone by name…',
  'direct.startNote':
    'Only the people in a conversation read it here; admins and owners cannot. The words are kept on this workspace’s server and its backups, as everything in Robis is. Pick up to {count} people; a group is new each time, so nobody reads what was said before they were in it.',
  'direct.nobodyByName': 'Nobody here by that name.',
  'direct.startFailed': 'That did not start. Try again.',
  'direct.pickSomeone': 'Pick someone',
  'direct.messageThem': 'Message them',
  'direct.offTitle': 'Direct messages are off',
  'direct.offYou':
    'This workspace has not turned on private messages between members. You can turn them on with the switch under the workspace settings.',
  'direct.offOwner':
    'This workspace has not turned on private messages between members. An owner can turn them on.',
  'direct.goToSwitch': 'Go to the switch',
  'direct.folded': 'A message from someone you blocked.',
  'direct.showIt': 'Show it',
  'direct.search': 'Search your messages',
  'direct.searchPlaceholder': 'Search your messages…',
  'direct.searchFailed': 'That search did not run.',
  'direct.searchNone': 'Nothing in your conversations matches that.',
  'direct.preparing': 'Preparing your download…',
  'direct.download': 'Download my messages',
  'direct.downloadFailed': 'The download did not start.',
  'direct.confirmFailed': 'That did not go through. Try again.',
  'direct.messages': 'Messages',
  'direct.earlier': 'Earlier messages',
  'direct.messageName': 'Message {name}',
  'ask.someone': 'Ask someone',
  'ask.aboutMessage': 'Ask someone about this message',
  'ask.close': 'Close',
  'ask.told': 'They are told, and it waits in their Needs you until it is answered.',
  'ask.of': 'Ask of',
  'ask.pick': 'Pick someone',
  'ask.cancel': 'Cancel',
  'ask.askName': 'Ask {name}',
  'ask.ask': 'Ask',
  'ask.neededBy': 'Needed by, if there is a day',
  'ask.clear': 'Clear',
  'ask.noDay': 'No day yet',
  'pull.refreshing': 'Refreshing',
  'pull.done': 'Done',
  'assist.generated': 'Generated, check before using',
  'assist.close': 'Close {title}',
  'assist.makeIssue': 'Make an issue',
  'assist.issueTitle': 'New issue from this message',
  'assist.made': 'Made',
  'assist.drafting': 'Drafting…',
  'assist.noSuggestion': 'No suggestion; write your own.',
  'assist.title': 'Title',
  'assist.board': 'Board',
  'assist.priority': 'Priority',
  'assist.create': 'Create',
  'assist.nothingToSummarise': 'Nothing to summarise yet.',
  'assist.source': 'Source {number}',
  'assist.summarising': 'Summarising…',
  'assist.summarise': 'Summarise',
  'assist.summary': 'Summary',
  'assist.noSummary': 'No summary this time.',
  'assist.draftAgenda': 'Draft agenda',
  'assist.useAgenda': 'Use as agenda',
  'assist.noDraft': 'No draft this time.',
  'assist.nothingOnIt': 'Nothing to put on it.',
  'assist.agendaTitle': 'Draft agenda',
  'poll.close.never': 'When I close it',
  'poll.close.hour': 'In 1 hour',
  'poll.close.day': 'In 1 day',
  'poll.close.threeDays': 'In 3 days',
  'poll.close.week': 'In a week',
  'poll.close.at': 'At a time I pick',
  'poll.noVotesYet': 'No votes yet',
  'poll.closedNoVotes': 'Closed. No votes',
  'poll.closedLine': 'Closed. {line}',
  'poll.writeQuestion': 'Write a question first',
  'poll.questionTooLong': 'Keep the question to {count} characters',
  'poll.pickWhen': 'Pick when the poll closes',
  'poll.andLast': '{names} and {last}',
  'poll.startFailed': 'Could not start the poll. Check your connection and try again.',
  'poll.newIn': 'New poll in #{name}',
  'poll.cancelPoll': 'Cancel the poll',
  'poll.question': 'Question',
  'poll.questionPlaceholder': 'What should we ask?',
  'poll.answersRange': 'Answers, {min} to {max}',
  'poll.answer': 'Answer {number}',
  'poll.removeAnswer': 'Remove answer {number}',
  'poll.addAnswer': 'Add an answer',
  'poll.pickMany': 'People can pick more than one',
  'poll.closes': 'Closes',
  'poll.closingTime': 'Closing time',
  'poll.cancel': 'Cancel',
  'poll.starting': 'Starting…',
  'poll.start': 'Start poll',
  'poll.voteFailed': 'That did not go through. Check your connection and try again.',
  'poll.pickAny': 'Poll, pick any',
  'poll.pickOne': 'Poll, pick one',
  'poll.closesWhen': 'Closes {when}',
  'poll.closePoll': 'Close poll',
  'poll.chosenBy': 'chosen by {who}',
  'hover.nobody': 'Nobody has it',
  'hover.someoneGone': 'Someone no longer here',
  'hover.failed': 'Could not load this issue.',
  'hover.loading': 'Loading…',
  'hover.waits': 'Waits on an issue not yet done',
  'hover.status': 'Status',
  'hover.assignee': 'Assignee',
  'hover.due': 'Due',
  'whiteboard.tools': 'Tools',
  'whiteboard.tool.select': 'Select',
  'whiteboard.tool.note': 'Note',
  'whiteboard.tool.rect': 'Box',
  'whiteboard.tool.ellipse': 'Oval',
  'whiteboard.tool.text': 'Text',
  'whiteboard.tool.arrow': 'Arrow',
  'whiteboard.colour': 'Colour',
  'whiteboard.colour.yellow': 'Yellow',
  'whiteboard.colour.pink': 'Pink',
  'whiteboard.colour.blue': 'Blue',
  'whiteboard.colour.green': 'Green',
  'whiteboard.colour.purple': 'Purple',
  'whiteboard.colour.grey': 'Grey',
  'whiteboard.delete': 'Delete',
  'whiteboard.zoomOut': 'Zoom out',
  'whiteboard.zoomIn': 'Zoom in',
  'whiteboard.fit': 'Fit',
  'whiteboard.chosen': '{kind} chosen.',
  'whiteboard.chosenText': '{kind} chosen: {text}.',
  'whiteboard.label': 'Whiteboard',
  'whiteboard.hint':
    'Drag the board to move around · pinch or Ctrl-scroll to zoom · double-click to write',
  'whiteboard.role': 'whiteboard',
  'whiteboard.keys':
    'Whiteboard. Letters pick a tool, Enter places or writes, [ and ] step through shapes, arrows nudge, Delete removes.',
  'whiteboard.empty':
    'Pick Note, Box or Oval, then press anywhere on the board. Draw an Arrow from one shape to another.',
  'whiteboard.words': 'Words on this shape',
  'hint.filingAs': 'Filing as',
  'hint.clear': 'Clear',
  'hint.readsLike': 'Reads like',
  'hint.use': 'Use',
  'hint.notThis': 'Not this',
  'hint.similarOne': 'A similar issue already exists',
  'hint.similarMany': 'Similar issues already exist',
  'hint.match': '{percent}% match',
  'hint.notDuplicate': 'Not a duplicate',
  'share.photo': 'Shared photo',
  'share.fromApp': 'Shared from another app',
  'share.failed': 'That did not work. Try again.',
  'share.signInFirst': 'Sign in to save what was shared; it waits here until you do.',
  'share.signIn': 'Sign in',
  'share.looking': 'Looking…',
  'share.nothing':
    'Nothing is waiting. Share a photo, a PDF or a link to Robis from another app, and it arrives here. A link can fill it in too:',
  'share.formLabel': 'Make an issue of what was shared',
  'share.imageAlt': 'Shared {number} of {count}',
  'share.attached': 'Attached to the issue',
  'share.title': 'Title',
  'share.board': 'Board',
  'share.toTriage': '{board} (to triage)',
  'share.noBoards': 'Make a board first; then share again.',
  'share.saving': 'Saving…',
  'share.make': 'Make the issue',
  'share.discard': 'Discard',
  'share.heading': 'Shared to Robis',
  'share.lead': 'Pick the board it goes on; it becomes an issue there.',
  'river.quiet': 'A quiet two weeks. Activity in your workspaces flows in here.',
  'boards.loadFailed': 'The boards could not be loaded. Check your connection and reload the page.',
  'boards.loading': 'Loading…',
  'reply.manage': 'Manage saved replies',
  'calendar.moveFailed': 'That due day could not be moved: {reason}',
  'ownLink.issue': 'Issue',
  'ownLink.document': 'Document',
  'ownLink.board': 'Board',
  'sandbox.label': 'Sandbox',
  'go.opening': 'Opening…',
};

const person = (name: string, left = false) => ({ id: name, name, left, avatar: null }) as never;

describe('the last English moved into the message files', () => {
  test('reads in English word for word as it did', () => {
    for (const [key, words] of Object.entries(MOVED)) {
      expect(en[key as MessageKey]).toBe(words);
    }
  });

  test('has Spanish of its own for every moved line', () => {
    for (const key of Object.keys(MOVED)) {
      const spanish = es[key as MessageKey];
      expect(spanish.length).toBeGreaterThan(0);
      if (/[a-z]{4}/.test(MOVED[key] ?? '') && MOVED[key] !== 'Demo') {
        expect({ key, spanish }).not.toEqual({ key, spanish: MOVED[key] });
      }
    }
  });
});

describe('the empty views', () => {
  test('say in English what EMPTY_VIEWS keeps, each view by its keys', () => {
    const words = {
      boards: ['empty.boards', 'empty.boardsBody', 'empty.boardsAction'],
      docs: ['empty.docs', 'empty.docsBody', 'empty.docsAction'],
      agents: ['empty.agents', 'empty.agentsBody', 'empty.agentsAction'],
      rules: ['empty.rules', 'empty.rulesBody', 'empty.rulesAction'],
    } as const;
    for (const [view, [title, body, action]] of Object.entries(words)) {
      const copy = EMPTY_VIEWS[view as keyof typeof words];
      expect(en[title]).toBe(copy.title);
      expect(en[body]).toBe(copy.body);
      expect(en[action]).toBe(copy.action?.label ?? '');
    }
    expect(en['empty.boardsBody']).toBe(NUDGE_GUIDES.create_project.summary);
    expect(en['empty.docsBody']).toBe(NUDGE_GUIDES.try_document.summary);
  });

  test('every view is in the reader’s language', () => {
    const view = read('components/empty-view.tsx');
    for (const key of Object.keys(EMPTY_VIEWS))
      expect(view).toMatch(new RegExp(`\\n  ${key}: \\{`));
    expect(view).not.toContain('if (!words) return copy');
  });

  test('in Spanish', () => {
    expect(es['empty.boards']).toBe('Aún no hay tableros');
    expect(es['empty.rulesAction']).toBe('Escribir la primera regla');
  });
});

describe('direct messages', () => {
  test('name a conversation in English as before', () => {
    expect(conversationName({ people: [] })).toBe('A deleted account');
    expect(conversationName({ people: [person('Sam Lee'), person('Ana Ruiz')] })).toBe(
      'Sam Lee and Ana Ruiz',
    );
    expect(
      conversationName({
        people: [person('Sam Lee'), person('Ana Ruiz'), person('Bo Li'), person('Cy Ng')],
      }),
    ).toBe('Sam, Ana and 2 more');
  });

  test('and in Spanish', () => {
    expect(conversationName({ people: [] }, 'es')).toBe('Una cuenta eliminada');
    expect(conversationName({ people: [person('Sam Lee'), person('Ana Ruiz')] }, 'es')).toBe(
      'Sam Lee y Ana Ruiz',
    );
    expect(
      conversationName({ people: [person('Sam Lee'), person('Ana Ruiz'), person('Bo Li')] }, 'es'),
    ).toBe('Sam, Ana y 1 más');
  });

  test('say why a conversation takes no more words, in either language', () => {
    expect(closedBecause({ readOnly: true, isGroup: true, people: [] })).toBe(
      'Everyone else has left, so this conversation is read-only.',
    );
    expect(closedBecause({ readOnly: true, people: [person('Sam', true)] }, 'es')).toBe(
      'Esa persona ya no está aquí, así que esta conversación es de solo lectura.',
    );
    expect(closedBecause({ readOnly: true, people: [person('Sam')] }, 'es')).toBe(
      'Esta conversación está cerrada, así que es de solo lectura.',
    );
  });

  test('count a group with its word, at one and two', () => {
    expect(translatePlural('en', 'direct.startGroup', 2)).toBe('Start a group of 2');
    expect(translatePlural('es', 'direct.startGroup', 2)).toBe('Empezar un grupo de 2');
    expect(translatePlural('es', 'direct.startGroup', 1)).toBe('Empezar un grupo de 1');
  });
});

describe('polls in a room', () => {
  const now = new Date('2026-12-20T10:00:00');
  const draft = { question: '', answers: ['a', 'b'], close: 'never' as const, closeAt: '' };

  test('say what stops a poll, in either language', () => {
    expect(pollDraftProblem(draft, now)).toBe('Write a question first');
    expect(pollDraftProblem(draft, now, 'es')).toBe('Escribe primero una pregunta');
    expect(pollDraftProblem({ ...draft, question: 'q', close: 'at' }, now, 'es')).toBe(
      'Elige cuándo se cierra la encuesta',
    );
  });

  test('name each closing choice, English as POLL_CLOSE_CHOICES keeps it', () => {
    for (const choice of POLL_CLOSE_CHOICES) {
      expect(pollCloseLabel(choice.value)).toBe(choice.label);
    }
    expect(pollCloseLabel('week', 'es')).toBe('En una semana');
  });

  test('count who voted as the shared line does in English, and agree at one and two', () => {
    for (const voters of [0, 1, 2]) {
      for (const closed of [false, true]) {
        expect(pollCountLine(voters, closed)).toBe(roomPollCountLine(voters, closed));
      }
    }
    expect(pollCountLine(1, false, 'es')).toBe('Votó 1 persona');
    expect(pollCountLine(2, true, 'es')).toBe('Cerrada. Votaron 2 personas');
    expect(translatePlural('es', 'poll.votes', 1)).toBe('1 voto');
  });

  test('say who chose an answer', () => {
    const nameOf = (id: string) => id;
    expect(whoChose(['Ana', 'Ben'], 2, nameOf)).toBe('Ana and Ben');
    expect(whoChose(['Ana', 'Ben', 'Cy'], 5, nameOf)).toBe('Ana, Ben, Cy and 2 more');
    expect(whoChose(['Ana', 'Ben'], 2, nameOf, 'es')).toBe('Ana y Ben');
    expect(whoChose(['Ana', 'Ben', 'Cy'], 5, nameOf, 'es')).toBe('Ana, Ben, Cy y 2 más');
  });
});

describe('the card over an issue key', () => {
  const issue = {
    key: 'REL-4',
    title: 'Ship',
    status: 'IN_PROGRESS',
    assigneeId: null,
    dueOn: null,
  };

  test('reads as before in English', () => {
    const facts = issueCardFacts(issue as never, null, [], '2026-12-20');
    expect(facts.status).toBe('In progress');
    expect(facts.assignee).toBe(NOBODY);
    expect(
      issueCardFacts({ ...issue, assigneeId: 'gone' } as never, null, [], '2026-12-20').assignee,
    ).toBe(SOMEONE_GONE);
  });

  test('and in Spanish', () => {
    const facts = issueCardFacts(issue as never, null, [], '2026-12-20', 'es');
    expect(facts.status).toBe(es['status.IN_PROGRESS']);
    expect(facts.assignee).toBe('Nadie la tiene');
  });
});

describe('counts with their words', () => {
  test('agree at one and two', () => {
    expect(translatePlural('en', 'home.openOfYours', 1)).toBe('open issue of yours');
    expect(translatePlural('en', 'home.openOfYours', 2)).toBe('open issues of yours');
    expect(translatePlural('es', 'home.openOfYours', 1)).toBe('tarea tuya abierta');
    expect(translatePlural('es', 'home.openOfYours', 2)).toBe('tareas tuyas abiertas');
    expect(translatePlural('es', 'whiteboard.shapes', 1)).toBe('1 forma en la pizarra.');
    expect(translatePlural('es', 'whiteboard.shapes', 2)).toBe('2 formas en la pizarra.');
    expect(translatePlural('es', 'hint.priorityStart', 1, { has: 0 })).toContain('1 tarea tiene');
    expect(translatePlural('es', 'hint.priorityStart', 2, { has: 0 })).toContain('2 tareas tienen');
  });

  test('keep the English they always had', () => {
    expect(translatePlural('en', 'whiteboard.shapes', 1)).toBe('1 shapes on the board.');
    expect(translatePlural('en', 'whiteboard.shapes', 2)).toBe('2 shapes on the board.');
    expect(translatePlural('en', 'poll.peopleVoted', 1)).toBe('1 person voted');
    expect(translatePlural('en', 'poll.peopleVoted', 2)).toBe('2 people voted');
    expect(translate('en', 'sandbox.endsTomorrow', { time: '00:00' })).toBe('at 00:00 tomorrow');
  });
});

describe('screens that moved', () => {
  test('find nothing by words that change with the language', () => {
    // The whiteboard's tools and colours are named by message keys now.
    const toolbar = read('features/whiteboard/toolbar.tsx');
    expect(toolbar).toContain('whiteboard.tool.');
    expect(toolbar).not.toContain('COLOUR_NAMES');
    // The first board's suggested name follows the language until it is edited.
    expect(read('features/first-run/first-run-flow.tsx')).toContain("t('firstRun.firstProject')");
    expect(read('features/workspace/sidebar.tsx')).not.toContain('Watching,');
  });
});
