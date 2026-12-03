'use client';

import { diffEdit } from '@robis/shared';
import { useCallback, useEffect, useMemo } from 'react';
import type * as Y from 'yjs';
import { boardText, isShape, readShapes, type Shape } from './whiteboard-model.ts';

/** How long after the last change the words are checked against the shapes. */
const SETTLE_MS = 800;

/** Bring the document's text to the board's words with the smallest edit. */
function mirrorWords(doc: Y.Doc) {
  const text = doc.getText('content');
  const words = boardText(readShapes([...doc.getMap<unknown>('shapes').values()]));
  const { from, to, insert } = diffEdit(text.toString(), words);
  if (to > from) text.delete(from, to - from);
  if (insert) text.insert(from, insert);
}

/**
 * The board's shapes, read from and written to the shared document: one
 * map entry per shape, and the board's words kept as the document's text
 * in the same change, so search, export and versions see them.
 */
export function useBoard(doc: Y.Doc | null, revision: number) {
  // biome-ignore lint/correctness/useExhaustiveDependencies: revision is the change signal
  const shapes = useMemo(
    () => (doc ? readShapes([...doc.getMap<unknown>('shapes').values()]) : []),
    [doc, revision],
  );

  /** New shapes added, ids removed, then the words brought up to date. */
  const change = useCallback(
    (added: readonly Shape[], removed: readonly string[] = []) => {
      if (!doc) return;
      const map = doc.getMap<unknown>('shapes');
      doc.transact(() => {
        for (const id of removed) map.delete(id);
        for (const shape of added) map.set(shape.id, shape);
        mirrorWords(doc);
      });
    },
    [doc],
  );

  /**
   * Some fields of a shape changed: laid over the shape as it is now, so
   * moving a note never undoes words someone else is typing on it, and a
   * shape someone else deleted stays deleted.
   */
  const update = useCallback(
    (id: string, fields: Partial<Omit<Shape, 'id' | 'kind'>>) => {
      if (!doc) return;
      const map = doc.getMap<unknown>('shapes');
      const current = map.get(id);
      if (!isShape(current)) return;
      doc.transact(() => {
        map.set(id, { ...current, ...fields });
        if (fields.text !== undefined) mirrorWords(doc);
      });
    },
    [doc],
  );

  // Two people changing words at once can leave the text short of the
  // board; once things settle, whoever sees a difference puts it right.
  useEffect(() => {
    if (!doc) return;
    const timer = setTimeout(() => {
      const words = boardText(shapes);
      if (doc.getText('content').toString() !== words) doc.transact(() => mirrorWords(doc));
    }, SETTLE_MS);
    return () => clearTimeout(timer);
  }, [doc, shapes]);

  return { shapes, change, update };
}
