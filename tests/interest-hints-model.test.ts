import { describe, expect, test } from 'bun:test';
import { contracts, INTEREST_WATCH_FOR_MAX, interestHints } from '@robis/shared';
import { hintNames } from '@robis/web/features/interests/interest-model.ts';
import { en } from '@robis/web/lib/i18n/messages/en.ts';
import { es } from '@robis/web/lib/i18n/messages/es.ts';

/**
 * Interest hints without a database: a name to watch for, from a person's
 * register of interests, found in a motion, an agenda item or a paper's
 * title as a whole phrase, whatever its case, accents or spacing; the
 * checks the contract makes on the name; and the copy in both languages.
 */

const harbour = { id: 'e1', watchFor: 'Harbour Boats' };
const text = (id: string, words: string, kind = 'motion') => ({ kind, id, text: words });

describe('interest hints', () => {
  test('find a name whatever its case', () => {
    expect(
      interestHints([harbour], [text('m1', 'Award the contract to HARBOUR boats Ltd.')]),
    ).toEqual([
      { kind: 'motion', id: 'm1', entries: [{ entryId: 'e1', watchFor: 'Harbour Boats' }] },
    ]);
  });

  test('find only the whole phrase, never part of a longer word', () => {
    for (const words of [
      'Repair the Harbour Boatshed roof',
      'Harbour Boatsmiths',
      'XHarbour Boats',
    ]) {
      expect(interestHints([harbour], [text('m1', words)])).toEqual([]);
    }
    for (const words of [
      '(Harbour Boats)',
      'Harbour Boats’ yard',
      'harbour boats.',
      'Harbour Boats_',
    ]) {
      const found = interestHints([harbour], [text('m1', words)]).length;
      expect([words, found]).toEqual([words, words.endsWith('_') ? 0 : 1]);
    }
  });

  test('find a name with hidden marks in the words', () => {
    expect(
      interestHints([harbour], [text('m1', 'Sell to Harbour\u200B Boats\u2060.')]),
    ).toHaveLength(1);
  });

  test('read accents and letters beyond English as letters', () => {
    const zoe = { id: 'e2', watchFor: 'Zoë Martín' };
    expect(interestHints([zoe], [text('m1', 'Thanks to zoe martin for the report')])).toHaveLength(
      1,
    );
    expect(interestHints([zoe], [text('m1', 'ZOË MARTÍN will present')])).toHaveLength(1);
    expect(interestHints([zoe], [text('m1', 'Zoë Martínez will present')])).toEqual([]);
    const asa = { id: 'e3', watchFor: 'Åsa' };
    expect(interestHints([asa], [text('m1', 'Åsaberg AB')])).toEqual([]);
    expect(interestHints([asa], [text('m1', 'ÅSA, the treasurer')])).toHaveLength(1);
  });

  test('read any run of spaces, tabs or new lines as one space', () => {
    const spaced = { id: 'e4', watchFor: '  Harbour   Boats ' };
    expect(interestHints([spaced], [text('m1', 'Ask harbour\n\t boats for a quote')])).toHaveLength(
      1,
    );
  });

  test('find nothing with no names, a blank name or no words', () => {
    expect(interestHints([], [text('m1', 'Harbour Boats')])).toEqual([]);
    expect(interestHints([harbour], [])).toEqual([]);
    expect(interestHints([{ id: 'e5', watchFor: null }], [text('m1', 'Harbour Boats')])).toEqual(
      [],
    );
    expect(interestHints([{ id: 'e6', watchFor: '   ' }], [text('m1', ' ')])).toEqual([]);
    expect(interestHints([harbour], [text('m1', '')])).toEqual([]);
  });

  test('list every name each text mentions, in the order given, a text once however many parts it has', () => {
    const kestrel = { id: 'e7', watchFor: 'Kestrel' };
    const quay = { id: 'e8', watchFor: 'Quayside' };
    const found = interestHints(
      [harbour, kestrel, quay],
      [
        text('a1', 'Kestrel lease', 'agenda_item'),
        text('m1', 'Nothing here'),
        text('a1', 'Harbour Boats and Kestrel both quoted', 'agenda_item'),
        text('p1', 'Quayside accounts', 'paper'),
        text('a2', 'Kestrel again', 'agenda_item'),
      ],
    );
    expect(found).toEqual([
      {
        kind: 'agenda_item',
        id: 'a1',
        entries: [
          { entryId: 'e1', watchFor: 'Harbour Boats' },
          { entryId: 'e7', watchFor: 'Kestrel' },
        ],
      },
      { kind: 'paper', id: 'p1', entries: [{ entryId: 'e8', watchFor: 'Quayside' }] },
      { kind: 'agenda_item', id: 'a2', entries: [{ entryId: 'e7', watchFor: 'Kestrel' }] },
    ]);
  });

  test('do not join a title and its notes into one phrase', () => {
    const found = interestHints(
      [harbour],
      [
        text('a1', 'Repairs to the harbour', 'agenda_item'),
        text('a1', 'Boats first', 'agenda_item'),
      ],
    );
    expect(found).toEqual([]);
  });
});

describe('the contract', () => {
  const body = contracts['interests.create'].body;
  const base = { kind: 'directorship' as const, description: 'Director, Harbour Boats Ltd' };

  test('takes a name to watch for of 2 to 80 characters, trimmed, or none', () => {
    expect(body.safeParse({ ...base, watchFor: '  Harbour Boats ' }).data).toEqual({
      ...base,
      watchFor: 'Harbour Boats',
    });
    expect(body.safeParse({ ...base, watchFor: null }).success).toBe(true);
    expect(body.safeParse(base).data).toEqual(base);
    expect(body.safeParse({ ...base, watchFor: 'x'.repeat(INTEREST_WATCH_FOR_MAX) }).success).toBe(
      true,
    );
    for (const watchFor of [
      'H',
      ' H ',
      'x'.repeat(INTEREST_WATCH_FOR_MAX + 1),
      'Harbour\u0000Boats',
      'Harbour\nBoats',
      'Harbour\u0007',
    ]) {
      expect([watchFor, body.safeParse({ ...base, watchFor }).success]).toEqual([watchFor, false]);
    }
    expect(contracts['interests.update'].body.safeParse({ watchFor: null }).success).toBe(true);
  });
});

describe('the words', () => {
  test('name what a text mentions, joined as each language joins a list', () => {
    const entries = [
      { entryId: 'e1', watchFor: 'Harbour Boats' },
      { entryId: 'e2', watchFor: 'Kestrel' },
    ];
    expect(hintNames(entries.slice(0, 1), 'en')).toBe('Harbour Boats');
    expect(hintNames(entries, 'en')).toBe('Harbour Boats and Kestrel');
    expect(hintNames(entries, 'es')).toBe('Harbour Boats y Kestrel');
  });

  test('the copy says it is yours alone, in both languages, with no dashes or straight apostrophes', () => {
    for (const words of [en, es]) {
      const copy = Object.entries(words).filter(
        ([key]) => key.startsWith('interests.hint.') || key.startsWith('interests.form.watchFor'),
      );
      expect(copy.length).toBe(8);
      for (const [, line] of copy) {
        expect(line).not.toMatch(/[\u2013\u2014']/);
        expect(line).not.toMatch(/secure|guarantee|complian|seguro|garantiza/i);
      }
    }
    expect(en['interests.hint.motion']).toBe(
      'This mentions {names}, from your register of interests.',
    );
    expect(en['interests.form.watchFor']).toBe('Name to watch for (optional)');
    expect(en['interests.form.watchForHelp']).toContain('only you');
  });
});
