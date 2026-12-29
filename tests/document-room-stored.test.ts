import { afterAll, expect, test } from 'bun:test';
import { DocumentRoom } from '@robis/realtime/documents';
import * as Y from 'yjs';
import { closeHarness, getHarness } from './harness.ts';

/**
 * An edit another gateway (or the API, restoring a version) stored reaches
 * this gateway's open editors only when the room says it changed the
 * document. An edit that only takes words out leaves the state vector as
 * it was, so the room must not judge by the state vector.
 */

afterAll(closeHarness);

/** A room for a document with nothing stored yet: an empty copy. */
async function emptyRoom() {
  const { gatewayDb } = await getHarness();
  return DocumentRoom.open(gatewayDb, crypto.randomUUID());
}

test('an edit stored elsewhere that only deletes words counts as a change', async () => {
  // Arrange: a room and a second copy holding the same words.
  const room = await emptyRoom();
  const elsewhere = new Y.Doc();
  elsewhere.getText('t').insert(0, 'Ada was here. Ben too. Later words.');
  expect(room.applyStored(Y.encodeStateAsUpdate(elsewhere))).toBe(true);

  // Act: the other copy takes the later words out, as a restore does.
  const known = Y.encodeStateVector(room.doc);
  const text = elsewhere.getText('t');
  const cut = text.toString().indexOf(' Later words.');
  text.delete(cut, ' Later words.'.length);
  const deletion = Y.encodeStateAsUpdate(elsewhere, known);

  // Assert: the room applies it, says so, and reads as the other copy.
  expect(room.applyStored(deletion)).toBe(true);
  expect(room.doc.getText('t').toString()).toBe('Ada was here. Ben too.');
});

test('the same stored edit a second time changes nothing', async () => {
  const room = await emptyRoom();
  const elsewhere = new Y.Doc();
  elsewhere.getText('t').insert(0, 'Once.');
  const update = Y.encodeStateAsUpdate(elsewhere);

  expect(room.applyStored(update)).toBe(true);
  expect(room.applyStored(update)).toBe(false);
});
