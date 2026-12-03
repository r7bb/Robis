'use client';

import { useCallback, useMemo } from 'react';
import { type Collaborator, useSharedDoc } from './use-shared-doc.ts';

export type DocumentState = {
  text: string;
  collaborators: Collaborator[];
  connected: boolean;
  /** Replace the range [from, to) with `insert`. */
  edit: (from: number, to: number, insert: string) => void;
  reportCursor: (cursor: number | null) => void;
};

/**
 * A text document bound to React over the realtime gateway (use-shared-doc.ts).
 *
 * The `Y.Doc` is the source of truth, not React state. Every local edit is
 * applied to the document first and React re-renders from the result, which is
 * what makes a remote edit arriving mid-keystroke merge instead of fighting the
 * local one.
 */
export function useDocument(workspaceId: string, documentId: string): DocumentState {
  const { doc, revision, connected, collaborators, report } = useSharedDoc(workspaceId, documentId);
  // Read again whenever the document changes, local or remote.
  // biome-ignore lint/correctness/useExhaustiveDependencies: revision is the change signal
  const text = useMemo(() => doc?.getText('content').toString() ?? '', [doc, revision]);

  /**
   * Apply a text change as a delete plus an insert on the shared type.
   *
   * Sending the whole textarea value would destroy the point of the CRDT: it
   * would look like "delete everything, insert everything", and a concurrent
   * edit would be wiped rather than merged.
   */
  const edit = useCallback(
    (from: number, to: number, insert: string) => {
      if (!doc) return;
      const content = doc.getText('content');
      // One transaction so remote peers see a single atomic change.
      doc.transact(() => {
        if (to > from) content.delete(from, to - from);
        if (insert) content.insert(from, insert);
      });
    },
    [doc],
  );

  const reportCursor = useCallback((cursor: number | null) => report({ cursor }), [report]);

  return { text, collaborators, connected, edit, reportCursor };
}
