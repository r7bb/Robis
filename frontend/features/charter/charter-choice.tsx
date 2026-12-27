'use client';

import { useT } from '../../lib/i18n/locale-context.tsx';
import { TOOL_BUTTON } from '../board/board-classes.ts';
import { useCharter, useChooseCharter } from './use-charter.ts';

/**
 * An admin's choice, under a text document's More: make it the team
 * charter (in place of any other), or stop using it as one. Nothing for
 * anyone else, nor for a draft or a whiteboard.
 */
export function CharterChoice({
  workspaceId,
  documentId,
}: {
  workspaceId: string;
  documentId: string;
}) {
  const { t } = useT();
  const state = useCharter(workspaceId, documentId);
  const choose = useChooseCharter(workspaceId, documentId);
  if (!state.data?.mayChoose) return null;
  const isCharter = state.data.charter !== null;
  return (
    <>
      <button
        type="button"
        data-charter-choice=""
        aria-pressed={isCharter}
        disabled={choose.isPending}
        onClick={() => choose.mutate(!isCharter)}
        title={t(isCharter ? 'charter.stopTitle' : 'charter.makeTitle')}
        className={TOOL_BUTTON}
      >
        {t(isCharter ? 'charter.stop' : 'charter.make')}
      </button>
      {choose.isError ? (
        <span role="alert" className="text-xs text-danger-soft">
          {(choose.error as Error).message}
        </span>
      ) : null}
    </>
  );
}
