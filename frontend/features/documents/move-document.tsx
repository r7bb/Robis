'use client';

import { canMoveInside, contracts, documentTree, draftNestingAllowed } from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useId } from 'react';
import { InlineError } from '../../components/ui/primitives.tsx';
import { ApiError, call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { documentsQuery } from './documents-query.ts';

/** Each level in, in the list of places: spaces that a select keeps. */
const INDENT = '   ';

/**
 * Move to…: the document's place, at the top level or inside another
 * document. Only the places the server would take are offered: never the
 * document itself, one of its own pages, or anywhere too deep for it and
 * the pages it brings.
 */
export function MoveDocument({
  workspaceId,
  documentId,
  parentId,
}: {
  workspaceId: string;
  documentId: string;
  parentId: string | null;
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
    },
  });

  const error = move.error
    ? move.error instanceof ApiError
      ? move.error.message
      : t('doc.moveFailed')
    : null;

  return (
    <div data-print-hide="" className="flex flex-col items-end gap-1">
      <div className="flex items-center gap-2">
        <span id={label} className="text-xs text-faint">
          {t('doc.moveTo')}
        </span>
        <select
          aria-labelledby={label}
          value={parentId ?? ''}
          disabled={!documents.isSuccess || move.isPending}
          onChange={(event) => move.mutate(event.target.value || null)}
          className="max-w-[12rem] rounded-md border border-line bg-surface px-2 py-1 text-xs text-content disabled:opacity-60"
        >
          <option value="">{t('doc.topLevel')}</option>
          {places.map(({ document, depth }) => (
            <option key={document.id} value={document.id}>
              {`${INDENT.repeat(depth)}${document.title}`}
            </option>
          ))}
        </select>
      </div>
      {error ? <InlineError>{error}</InlineError> : null}
    </div>
  );
}
