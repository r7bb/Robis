import { describe, expect, test } from 'bun:test';
import {
  afterDecided,
  filedByLine,
  keyEffect,
  listArrow,
  matchesLine,
  movedTo,
  openAt,
  targetWords,
  triageActionOf,
  waitedTooLong,
  waitingLine,
} from '@robis/web/features/triage/triage-model.ts';

/** The triage inbox's keys and words, without a browser. */

const press = (
  key: string,
  held: Partial<Record<'metaKey' | 'ctrlKey' | 'altKey', boolean>> = {},
) => triageActionOf({ key, metaKey: false, ctrlKey: false, altKey: false, ...held });

describe('keys', () => {
  test('J and K move, A D R S decide, and anything held with a modifier is someone else’s', () => {
    expect(press('j')).toBe('next');
    // The arrows stay the page's; on the list they move (listArrow).
    expect(press('ArrowUp')).toBeNull();
    expect(press('a')).toBe('accept');
    expect(press('d')).toBe('duplicate');
    expect(press('r')).toBe('decline');
    expect(press('s')).toBe('snooze');
    expect(press('a', { metaKey: true })).toBeNull();
    expect(press('j', { ctrlKey: true })).toBeNull();
    expect(press('x')).toBeNull();
  });

  test('a decision key asks only where deciding is allowed; moving always works', () => {
    const plain = { metaKey: false, ctrlKey: false, altKey: false };
    expect(keyEffect({ key: 'j', ...plain }, false)).toEqual({ move: 1 });
    expect(keyEffect({ key: 'k', ...plain }, false)).toEqual({ move: -1 });
    expect(keyEffect({ key: 'a', ...plain }, true)).toEqual({ ask: 'accept' });
    expect(keyEffect({ key: 'a', ...plain }, false)).toBeNull();
    expect(keyEffect({ key: 'q', ...plain }, true)).toBeNull();
  });

  test('on the list, the arrows move; elsewhere they are the page’s', () => {
    expect(listArrow('ArrowDown')).toBe(1);
    expect(listArrow('ArrowUp')).toBe(-1);
    expect(listArrow('j')).toBe(0);
  });

  test('the open issue is the one chosen wherever it moves, then the one in its place', () => {
    expect(openAt(['a', 'b', 'c'], 'c', 0)).toBe(2);
    expect(openAt(['b', 'c'], 'a', 0)).toBe(0);
    expect(openAt(['a', 'b'], 'c', 2)).toBe(1);
    expect(openAt([], 'a', 3)).toBe(0);
  });

  test('moving stays within the list', () => {
    expect(movedTo(0, -1, 3)).toBe(0);
    expect(movedTo(2, 1, 3)).toBe(2);
    expect(movedTo(1, 1, 3)).toBe(2);
    expect(movedTo(0, 1, 0)).toBe(0);
  });

  test('after a decision, the next one takes its place, or the last if it was last', () => {
    expect(afterDecided(1, 3)).toBe(1);
    expect(afterDecided(3, 3)).toBe(2);
    expect(afterDecided(0, 0)).toBe(0);
  });
});

describe('words', () => {
  test('who filed it says when it was an agent', () => {
    expect(filedByLine({ name: 'Intake bot', kind: 'agent' })).toBe(
      'Filed by Intake bot, an agent',
    );
    expect(filedByLine({ name: 'Sam Lee', kind: 'human' })).toBe('Filed by Sam Lee');
  });

  test('the count, with snoozed ones after', () => {
    expect(waitingLine(0, 0)).toBe('Nothing waiting');
    expect(waitingLine(3, 0)).toBe('3 waiting');
    expect(waitingLine(1, 2)).toBe('1 waiting, 2 snoozed');
    expect(waitingLine(3, 1, 2)).toBe('3 waiting, 2 past their target, 1 snoozed');
    expect(waitingLine(2, 0, 1)).toBe('2 waiting, 1 past its target');
  });

  test('each priority has its target: urgent four hours, high a day, the rest two days', () => {
    const now = Date.parse('2026-11-30T12:00:00Z');
    expect(waitedTooLong('2026-11-28T13:00:00Z', now)).toBe(false);
    expect(waitedTooLong('2026-11-28T11:00:00Z', now)).toBe(true);
    expect(waitedTooLong('2026-11-30T09:00:00Z', now, 'URGENT')).toBe(false);
    expect(waitedTooLong('2026-11-30T07:00:00Z', now, 'URGENT')).toBe(true);
    expect(waitedTooLong('2026-11-29T13:00:00Z', now, 'HIGH')).toBe(false);
    expect(waitedTooLong('2026-11-29T11:00:00Z', now, 'HIGH')).toBe(true);
    expect(targetWords('URGENT')).toBe('the target is 4 hours');
    expect(targetWords('HIGH')).toBe('the target is a day');
    expect(targetWords('LOW')).toBe('the target is 2 days');
  });

  test('the picker says what its list is', () => {
    expect(matchesLine('', false, 0)).toBe('Looking for likely originals…');
    expect(matchesLine('', true, 0)).toBe('No likely originals found. Search by key or words.');
    expect(matchesLine('', true, 2)).toBe('Likely originals, most alike first');
    expect(matchesLine('safari', true, 0)).toBe('Nothing matches “safari”.');
    expect(matchesLine('safari', true, 4)).toBe('4 matching');
    expect(matchesLine('', false, 0, true)).toBe(
      'Could not look just now. Try a key or a few words.',
    );
  });

  test('the same words in Spanish', () => {
    expect(filedByLine({ name: 'Intake bot', kind: 'agent' }, 'es')).toBe(
      'Creada por Intake bot, un agente',
    );
    expect(filedByLine({ name: 'Sam Lee', kind: 'human' }, 'es')).toBe('Creada por Sam Lee');
    expect(waitingLine(0, 0, 0, 'es')).toBe('Nada pendiente');
    expect(waitingLine(1, 0, 0, 'es')).toBe('1 pendiente');
    expect(waitingLine(3, 1, 2, 'es')).toBe('3 pendientes, 2 fuera de plazo, 1 pospuesta');
    expect(targetWords('URGENT', 'es')).toBe('el plazo es de 4 horas');
    expect(targetWords('HIGH', 'es')).toBe('el plazo es de un día');
    expect(targetWords('LOW', 'es')).toBe('el plazo es de 2 días');
    expect(matchesLine('safari', true, 0, false, 'es')).toBe('Nada coincide con “safari”.');
    expect(matchesLine('safari', true, 1, false, 'es')).toBe('1 coincide');
    expect(matchesLine('', true, 2, false, 'es')).toBe(
      'Posibles originales, las más parecidas primero',
    );
  });
});
