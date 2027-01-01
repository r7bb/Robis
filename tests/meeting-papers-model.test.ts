import { describe, expect, test } from 'bun:test';
import { contracts, PAPER_NOTE_MAX } from '@robis/shared';
import {
  type ChosenPaper,
  MATCHES_SHOWN,
  matchingDocuments,
  movePaper,
  NOTE_LEFT_SHOWN_FROM,
  noteChanged,
  noteCharsLeft,
  readLine,
  unshareAtOnce,
  withMyNote,
  withoutPaper,
  withPaper,
} from '@robis/web/features/meetings/papers/papers-model.ts';
import { describeEvent } from '@robis/web/lib/audit-events.ts';
import { translate, translatePlural } from '@robis/web/lib/i18n/translate.ts';

/**
 * A meeting's papers without a database: the editor's list (moved, added
 * to and taken from, each time a new list), the documents its search
 * offers, how a paper's reads are put, and the trail's line.
 */

const paper = (documentId: string, title = documentId): ChosenPaper => ({ documentId, title });
const doc = (id: string, title: string, draft = false) => ({ id, title, draft });

describe('the editor’s list of papers', () => {
  const list = [paper('a'), paper('b'), paper('c')];

  test('moves a paper up or down one place, leaving the list it was given alone', () => {
    expect(movePaper(list, 1, -1).map((p) => p.documentId)).toEqual(['b', 'a', 'c']);
    expect(movePaper(list, 1, 1).map((p) => p.documentId)).toEqual(['a', 'c', 'b']);
    expect(list.map((p) => p.documentId)).toEqual(['a', 'b', 'c']);
  });

  test('stays as it was when a paper is already at that end, or is not there', () => {
    expect(movePaper(list, 0, -1)).toEqual(list);
    expect(movePaper(list, 2, 1)).toEqual(list);
    expect(movePaper(list, 7, -1)).toEqual(list);
  });

  test('adds a paper at the end, once, and never past the most a meeting carries', () => {
    expect(withPaper(list, paper('d'), 20).map((p) => p.documentId)).toEqual(['a', 'b', 'c', 'd']);
    expect(withPaper(list, paper('b'), 20)).toEqual(list);
    expect(withPaper(list, paper('d'), 3)).toEqual(list);
  });

  test('takes a paper off', () => {
    expect(withoutPaper(list, 'b').map((p) => p.documentId)).toEqual(['a', 'c']);
    expect(withoutPaper(list, 'z')).toEqual(list);
  });
});

describe('the documents the search offers', () => {
  const documents = [
    doc('1', 'Annual accounts'),
    doc('2', 'Accounts draft', true),
    doc('3', 'Chair’s report'),
    doc('4', 'Plan for the year'),
  ];

  test('are published ones whose title holds the words, in any case, not already chosen', () => {
    expect(matchingDocuments(documents, '  ACCOUNTS ', []).map((d) => d.id)).toEqual(['1']);
    expect(matchingDocuments(documents, '', [paper('3')]).map((d) => d.id)).toEqual(['1', '4']);
  });

  test('are at most a handful at once', () => {
    const many = Array.from({ length: MATCHES_SHOWN + 5 }, (_, i) => doc(`${i}`, `Paper ${i}`));
    expect(matchingDocuments(many, 'paper', [])).toHaveLength(MATCHES_SHOWN);
  });
});

describe('how a paper’s reads are put', () => {
  test.each([
    [2, 5, { kind: 'share', read: 2, total: 5 }],
    [0, 3, { kind: 'share', read: 0, total: 3 }],
    [4, 3, { kind: 'count', read: 4 }],
    [1, 0, { kind: 'count', read: 1 }],
  ] as const)('%i read of %i asked', (read, asked, expected) => {
    expect(readLine(read, asked)).toEqual(expected);
  });

  test('reads as plain words in English and Spanish', () => {
    expect(translate('en', 'meetingPapers.readOf', { read: 2, total: 5 })).toBe('2 of 5 read');
    expect(translate('es', 'meetingPapers.readOf', { read: 2, total: 5 })).toBe(
      '2 de 5 lo han leído',
    );
  });
});

describe('the trail', () => {
  test('says the papers were set and for which meeting', () => {
    expect(describeEvent('meeting.papers_set', { title: 'AGM', count: 2 })).toBe(
      'set the papers for AGM',
    );
    expect(describeEvent('meeting.papers_set', {})).toBe('set the papers for');
  });
});

describe('your own notes on a paper', () => {
  const papers = [
    { documentId: 'a', title: 'Accounts', myNote: null, myNoteShared: false },
    { documentId: 'b', title: 'Plan', myNote: 'Old words', myNoteShared: true },
  ];
  const saved = (myNote: string | null, shared = false) => ({ myNote, shared });

  test('a saved note takes its paper’s place in a new list; the old list is left as it was', () => {
    const next = withMyNote(papers, 'a', saved('Ask about reserves', true));
    expect(next.map((one) => one.myNote)).toEqual(['Ask about reserves', 'Old words']);
    expect(next.map((one) => one.myNoteShared)).toEqual([true, true]);
    expect(next[1]).toBe(papers[1]);
    expect(papers[0]?.myNote).toBeNull();
    expect(papers[0]?.myNoteShared).toBe(false);
    const cleared = withMyNote(papers, 'b', saved(null));
    expect(cleared.map((one) => one.myNote)).toEqual([null, null]);
    expect(cleared.map((one) => one.myNoteShared)).toEqual([false, false]);
    expect(withMyNote(papers, 'nowhere', saved('x'))).toEqual(papers);
  });

  test.each([
    ['nothing typed and nothing saved', { text: '', shared: false }, null, false, false],
    ['the same words', { text: 'Words', shared: false }, 'Words', false, false],
    [
      'the same words with spaces at the ends',
      { text: ' Words\n', shared: true },
      'Words',
      true,
      false,
    ],
    ['new words', { text: 'Other words', shared: false }, 'Words', false, true],
    ['the same words, now to be shared', { text: 'Words', shared: true }, 'Words', false, true],
    ['the same words, no longer shared', { text: 'Words', shared: false }, 'Words', true, true],
    ['sharing with nothing typed', { text: '  ', shared: true }, null, false, false],
    ['words cleared', { text: '', shared: false }, 'Words', false, true],
  ])('%s: Save is offered is %p', (_, draft, note, shared, changed) => {
    expect(noteChanged(draft, { note, shared })).toBe(changed);
  });

  test.each([
    ['a shared note unticked', { note: 'Words', shared: true }, false, true],
    ['a shared note ticked again', { note: 'Words', shared: true }, true, false],
    ['an unshared note unticked', { note: 'Words', shared: false }, false, false],
    ['no note yet', { note: null, shared: false }, false, false],
  ])('%s makes it private at once is %p', (_, savedNote, checked, atOnce) => {
    expect(unshareAtOnce(savedNote, checked)).toBe(atOnce);
  });

  test.each([
    [0, null],
    [PAPER_NOTE_MAX - NOTE_LEFT_SHOWN_FROM - 1, null],
    [PAPER_NOTE_MAX - NOTE_LEFT_SHOWN_FROM, NOTE_LEFT_SHOWN_FROM],
    [PAPER_NOTE_MAX - 1, 1],
    [PAPER_NOTE_MAX, 0],
    [PAPER_NOTE_MAX + 5, 0],
  ])('with %i characters written, the characters left shown are %p', (length, left) => {
    expect(noteCharsLeft(length, PAPER_NOTE_MAX)).toBe(left);
  });

  test('the contract takes up to the cap and no more', () => {
    const body = contracts['meetingPapers.note'].body;
    expect(body.safeParse({ text: 'x'.repeat(PAPER_NOTE_MAX) }).success).toBe(true);
    expect(body.safeParse({ text: 'x'.repeat(PAPER_NOTE_MAX + 1) }).success).toBe(false);
    expect(body.safeParse({ text: '' }).success).toBe(true);
  });

  test('the contract takes a choice to share, or none to keep it as it was', () => {
    const body = contracts['meetingPapers.note'].body;
    expect(body.parse({ text: 'x', shared: true })).toEqual({ text: 'x', shared: true });
    expect(body.parse({ text: 'x' })).toEqual({ text: 'x' });
    expect(body.safeParse({ text: 'x', shared: 'yes' }).success).toBe(false);
  });

  test('names the choice and who sees a shared note, in English and Spanish', () => {
    expect(translate('en', 'paperNotes.share')).toBe('Share with the others reading this paper');
    expect(translate('en', 'paperNotes.sharedAbout')).toBe(
      'Only people who can open this paper see a shared note.',
    );
    expect(translate('en', 'paperNotes.sharedHeading')).toBe('Shared notes');
    expect(translate('es', 'paperNotes.share')).toBe('Compartir con quienes leen este documento');
    expect(translate('es', 'paperNotes.sharedHeading')).toBe('Notas compartidas');
  });

  test('says only you can see them, and counts down in English and Spanish', () => {
    expect(translate('en', 'paperNotes.onlyYou')).toBe('Only you can see these notes in Robis.');
    expect(translate('es', 'paperNotes.onlyYou')).toBe('Solo tú puedes ver estas notas en Robis.');
    expect(translatePlural('en', 'paperNotes.left', 1)).toBe('1 character left');
    expect(translatePlural('en', 'paperNotes.left', 12)).toBe('12 characters left');
    expect(translatePlural('es', 'paperNotes.left', 1)).toBe('Queda 1 carácter');
    expect(translatePlural('es', 'paperNotes.left', 12)).toBe('Quedan 12 caracteres');
  });
});
