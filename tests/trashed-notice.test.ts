import { afterEach, describe, expect, test } from 'bun:test';
import {
  clearTrashed,
  noteTrashed,
  restoredKeys,
  subscribeTrashed,
  trashedNote,
  trashedSaying,
} from '@robis/web/features/trash/trashed-store.ts';
import { en } from '@robis/web/lib/i18n/messages/en.ts';
import { es } from '@robis/web/lib/i18n/messages/es.ts';

/**
 * The note that says a deleted issue went to the Trash: one at a time, a
 * new delete replacing the last, and a stale timer never clearing a newer
 * note than its own.
 */

const WS = 'ws-1';
const one = { id: 'i-1', key: 'WR-12' };
const two = { id: 'i-2', key: 'WR-13' };

afterEach(() => clearTrashed());

describe('the trashed note', () => {
  test('nothing is on show until something is deleted', () => {
    expect(trashedNote()).toBeNull();
  });

  test('says which issues went and where', () => {
    noteTrashed(WS, [one]);
    expect(trashedNote()).toMatchObject({ workspaceId: WS, issues: [one] });
  });

  test('a delete of nothing shows nothing', () => {
    noteTrashed(WS, []);
    expect(trashedNote()).toBeNull();
  });

  test('a new delete replaces the note on show', () => {
    noteTrashed(WS, [one]);
    const first = trashedNote()?.serial;
    noteTrashed(WS, [two]);
    expect(trashedNote()?.issues).toEqual([two]);
    expect(trashedNote()?.serial).not.toBe(first);
  });

  test('keeps its own copy of what it was told', () => {
    const issues = [{ ...one }];
    noteTrashed(WS, issues);
    issues[0] = two;
    expect(trashedNote()?.issues).toEqual([one]);
  });

  test('an old note’s timer leaves a newer note be', () => {
    noteTrashed(WS, [one]);
    const old = trashedNote()?.serial;
    noteTrashed(WS, [two]);
    clearTrashed(old);
    expect(trashedNote()?.issues).toEqual([two]);
  });

  test('clearing its own note takes it away', () => {
    noteTrashed(WS, [one]);
    clearTrashed(trashedNote()?.serial);
    expect(trashedNote()).toBeNull();
  });

  test('listeners hear each change until they stop', () => {
    let heard = 0;
    const stop = subscribeTrashed(() => {
      heard += 1;
    });
    noteTrashed(WS, [one]);
    clearTrashed();
    // Clearing nothing is no change.
    clearTrashed();
    stop();
    noteTrashed(WS, [two]);
    expect(heard).toBe(2);
  });
});

describe('what the note says', () => {
  test('one issue by its key', () => {
    expect(trashedSaying([one])).toEqual({
      kind: 'one',
      key: 'trashed.issue',
      vars: { key: 'WR-12' },
    });
  });

  test('several by how many', () => {
    expect(trashedSaying([one, two])).toEqual({ kind: 'many', key: 'trashed.many', count: 2 });
  });

  test('its words are there in English and Spanish', () => {
    for (const messages of [en, es]) {
      expect(messages['trashed.issue']).toContain('{key}');
      expect(messages['trashed.many.other']).toContain('{count}');
      expect(messages['trashed.back']).toBeTruthy();
      expect(messages['trashed.openTrash']).toBeTruthy();
    }
  });
});

describe('what a restore refreshes', () => {
  test('the board each issue came back to, and any open issue page', () => {
    const keys = restoredKeys(WS, [{ id: 'i-1', projectId: 'p-1' }]);
    expect(keys).toContainEqual(['issues', WS, 'p-1']);
    expect(keys).toContainEqual(['trash', WS]);
    expect(keys).toContainEqual(['issue', WS]);
  });

  test('each key once, however many came back to the same board', () => {
    const keys = restoredKeys(WS, [
      { id: 'i-1', projectId: 'p-1' },
      { id: 'i-2', projectId: 'p-1' },
    ]);
    const said = keys.map((key) => JSON.stringify(key));
    expect(new Set(said).size).toBe(said.length);
  });

  test('nothing back still refreshes an open issue page', () => {
    expect(restoredKeys(WS, [])).toEqual([['issue', WS]]);
  });
});
