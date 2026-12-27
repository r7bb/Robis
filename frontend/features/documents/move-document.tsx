'use client';

import { canMoveInside, contracts, documentTree, draftNestingAllowed } from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { InlineError } from '../../components/ui/primitives.tsx';
import { ApiError, call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { TOOL_BUTTON } from '../board/board-classes.ts';
import { ToolDialog } from '../board/tool-dialog.tsx';
import { documentsQuery } from './documents-query.ts';

/** Each level in, in the list of places: spaces that a select keeps. */
const INDENT = '   ';

/**
 * Move to…: a button that opens the document's place in a dialog, so it
 * shows whether the button sits in a row or waits in a menu, and the list
 * of places fits a phone's width.
 */
export function MoveDocument(props: {
  workspaceId: string;
  documentId: string;
  parentId: string | null;
}) {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        data-doc-move=""
        onClick={() => setOpen(true)}
        className={TOOL_BUTTON}
      >
        {t('doc.moveTo')}
      </button>
      {open ? (
        <ToolDialog title={t('doc.moveTitle')} onClose={() => setOpen(false)}>
          <MovePlaces {...props} onMoved={() => setOpen(false)} />
        </ToolDialog>
      ) : null}
    </>
  );
}

/**
 * The document's place, at the top level or inside another document. Only
 * the places the server would take are offered: never the document
 * itself, one of its own pages, or anywhere too deep for it and the pages
 * it brings.
 */
function MovePlaces({
  workspaceId,
  documentId,
  parentId,
  onMoved,
}: {
  workspaceId: string;
  documentId: string;
  parentId: string | null;
  onMoved: () => void;
}) {
  const { t } = useT();
  const queryClient = useQueryClient();
  const documents = useQuery(documentsQuery(workspaceId));
  const label = useId();
  const all = documents.data?.documents ?? [];
  const self = all.find((document) => document.id === documentId);
  // Only a draft goes inside a draft, as the server has it.
  const places = documentTree(all).filter(
    ({ document }) =>
      document.id === parentId ||
      (canMoveInside(all, documentId, document.id) &&
        draftNestingAllowed({ draft: self?.draft ?? false }, document)),
  );

  const move = useMutation({
    mutationFn: (to: string | null) =>
      call(contracts['documents.move'], {
        params: { workspaceId, documentId },
        body: { parentId: to },
      }),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['documents', workspaceId] }),
        queryClient.invalidateQueries({ queryKey: ['document', workspaceId, documentId] }),
      ]);
      onMoved();
    },
  });

  const error = move.error
    ? move.error instanceof ApiError
      ? move.error.message
      : t('doc.moveFailed')
    : null;

  return (
    <div className="space-y-2">
      <label htmlFor={label} className="block text-xs text-muted">
        {t('doc.moveLabel')}
      </label>
      <select
        id={label}
        value={parentId ?? ''}
        disabled={!documents.isSuccess || move.isPending}
        onChange={(event) => move.mutate(event.target.value || null)}
        className="w-full min-w-0 rounded-md border border-line bg-surface px-2 py-2 text-base text-content outline-none focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/60 disabled:opacity-60 sm:py-1.5 sm:text-sm"
      >
        <option value="">{t('doc.topLevel')}</option>
        {places.map(({ document, depth }) => (
          <option key={document.id} value={document.id}>
            {`${INDENT.repeat(depth)}${document.title}`}
          </option>
        ))}
      </select>
      {error ? <InlineError>{error}</InlineError> : null}
    </div>
  );
}
