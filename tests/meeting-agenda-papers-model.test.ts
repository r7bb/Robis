import { describe, expect, test } from 'bun:test';
import {
  agendaPapersToAdd,
  type ChosenPaper,
  withPapers,
} from '@robis/web/features/meetings/papers/papers-model.ts';
import { translatePlural } from '@robis/web/lib/i18n/translate.ts';

const paper = (documentId: string, title = documentId): ChosenPaper => ({ documentId, title });
const item = (document: { id: string; title: string } | null) => ({ document });

describe('the agenda’s papers to add', () => {
  test('lists each item’s document in agenda order, once, leaving out those already chosen', () => {
    const items = [
      item({ id: 'budget', title: 'Budget' }),
      item(null),
      item({ id: 'plan', title: 'Plan' }),
      item({ id: 'budget', title: 'Budget' }),
      item({ id: 'risks', title: 'Risks' }),
    ];
    expect(agendaPapersToAdd([paper('plan')], items)).toEqual([
      paper('budget', 'Budget'),
      paper('risks', 'Risks'),
    ]);
  });

  test('is empty with no agenda, no linked documents, or all already chosen', () => {
    expect(agendaPapersToAdd([], [])).toEqual([]);
    expect(agendaPapersToAdd([], [item(null), item(null)])).toEqual([]);
    expect(agendaPapersToAdd([paper('a')], [item({ id: 'a', title: 'A' })])).toEqual([]);
  });

  test('adds them after the chosen ones, stopping at the most a meeting may have', () => {
    const chosen = [paper('a'), paper('b')];
    expect(withPapers(chosen, [paper('c'), paper('d')], 10)).toEqual([
      paper('a'),
      paper('b'),
      paper('c'),
      paper('d'),
    ]);
    expect(withPapers(chosen, [paper('c'), paper('d')], 3)).toEqual([
      paper('a'),
      paper('b'),
      paper('c'),
    ]);
    expect(withPapers(chosen, [], 3)).toEqual(chosen);
  });

  test('leaves the list it was given as it was', () => {
    const chosen = [paper('a')];
    withPapers(chosen, [paper('b')], 10);
    expect(chosen).toEqual([paper('a')]);
  });

  test('says how many it adds, in English and Spanish', () => {
    expect(translatePlural('en', 'meetingPapers.addAgenda', 1)).toBe('Add the agenda’s paper');
    expect(translatePlural('en', 'meetingPapers.addAgenda', 3)).toBe('Add the agenda’s 3 papers');
    expect(translatePlural('es', 'meetingPapers.addAgenda', 1)).toBe(
      'Añadir el documento del orden del día',
    );
    expect(translatePlural('es', 'meetingPapers.addAgenda', 3)).toBe(
      'Añadir los 3 documentos del orden del día',
    );
  });
});
