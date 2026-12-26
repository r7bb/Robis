'use client';

import { contracts } from '@robis/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useRef, useState } from 'react';
import { call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { issueHref } from '../../lib/links.ts';
import { DuplicatePicker } from '../triage/duplicate-picker.tsx';

const ACTION =
  'rounded px-2 py-1 text-xs text-muted transition-colors hover:bg-surface hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft disabled:opacity-60';

/**
 * Both issues change with a mark or its undo: each page, its history and its
 * customers. Every issue of the workspace is refreshed, as the original's
 * id is not always at hand.
 */
function useSettle(workspaceId: string) {
  const queryClient = useQueryClient();
  return () => {
    void queryClient.invalidateQueries({ queryKey: ['issue', workspaceId] });
    void queryClient.invalidateQueries({ queryKey: ['issue-customers', workspaceId] });
  };
}

/** What the issue page tells these parts: whether it is a copy, and of what. */
type Marked = {
  duplicateOfId: string | null;
  triageEnteredAt: string | null;
  duplicateOf: { id: string; key: string; title: string } | null;
};

/**
 * The action and the parts under the actions share this: whether the picker
 * is open, the action to put the keyboard back on as it closes, and how
 * many customer requests the mark just made on this issue moved.
 */
export function useMarkDuplicate(issueId: string) {
  const [open, setOpen] = useState(false);
  const [moved, setMoved] = useState<{ issueId: string; requests: number } | null>(null);
  const action = useRef<HTMLButtonElement>(null);
  return {
    open,
    setOpen,
    action,
    movedHere: moved?.issueId === issueId ? moved.requests : null,
    noteMoved: (requests: number) => setMoved({ issueId, requests }),
  };
}

type Marking = ReturnType<typeof useMarkDuplicate>;

/**
 * Mark as duplicate, beside the issue's other actions, for whoever may
 * change the board's issues, on an issue not already a copy and not in
 * triage (which marks its own). Opens the picker under the actions.
 */
export function MarkDuplicateAction({
  marking,
  issue,
  canEdit,
}: {
  marking: Marking;
  issue: Marked;
  canEdit: boolean;
}) {
  const { t } = useT();
  if (!canEdit || issue.duplicateOfId || issue.triageEnteredAt) return null;
  return (
    <button
      ref={marking.action}
      type="button"
      data-mark-duplicate=""
      aria-expanded={marking.open}
      onClick={() => marking.setOpen(true)}
      title={t('issue.markDuplicateTitle')}
      className={ACTION}
    >
      {t('issue.markDuplicate')}
    </button>
  );
}

/** Under the issue's actions: the picker while it is open, and the note on a duplicate. */
export function DuplicateNotes({
  workspaceId,
  issueId,
  issue,
  canEdit,
  marking,
}: {
  workspaceId: string;
  issueId: string;
  issue: Marked;
  canEdit: boolean;
  marking: Marking;
}) {
  return (
    <>
      {marking.open && !issue.duplicateOfId ? (
        <MarkDuplicatePanel
          workspaceId={workspaceId}
          issueId={issueId}
          onClose={() => {
            marking.setOpen(false);
            marking.action.current?.focus();
          }}
          onMarked={(requests) => {
            marking.setOpen(false);
            marking.noteMoved(requests);
          }}
        />
      ) : null}
      {issue.duplicateOf ? (
        <DuplicateOfNote
          workspaceId={workspaceId}
          issueId={issueId}
          original={issue.duplicateOf}
          canEdit={canEdit}
          requestsMoved={marking.movedHere}
        />
      ) : null}
    </>
  );
}

/**
 * Which issue this one copies: the same picker triage uses, the duplicate
 * model's matches first, a key or a few words to search instead. Choosing
 * one marks it at once; the note that replaces this offers Undo.
 */
function MarkDuplicatePanel({
  workspaceId,
  issueId,
  onClose,
  onMarked,
}: {
  workspaceId: string;
  issueId: string;
  onClose: () => void;
  /** Marked: how many customer requests went to the original. */
  onMarked: (requestsMoved: number) => void;
}) {
  const { t } = useT();
  const settle = useSettle(workspaceId);
  const mark = useMutation({
    mutationFn: (duplicateOfId: string) =>
      call(contracts['issues.markDuplicate'], {
        params: { workspaceId, issueId },
        body: { duplicateOfId },
      }),
    onSuccess: (answer) => {
      settle();
      onMarked(answer.requestsMoved);
    },
  });
  return (
    <section
      aria-label={t('issue.markDuplicateLabel')}
      data-mark-duplicate-panel=""
      className="mt-3 rounded-md border border-line bg-raised p-3"
    >
      <DuplicatePicker
        workspaceId={workspaceId}
        issueId={issueId}
        pending={mark.isPending}
        onCancel={onClose}
        onPick={(duplicateOfId) => {
          mark.reset();
          mark.mutate(duplicateOfId);
        }}
      />
      {mark.isPending ? (
        <p role="status" className="mt-2 text-xs text-faint">
          {t('issue.markingDuplicate')}
        </p>
      ) : null}
      {mark.isError ? (
        <p role="alert" className="mt-2 text-xs text-danger-soft">
          {(mark.error as Error).message}
        </p>
      ) : null}
    </section>
  );
}

/**
 * On a duplicate's page: which issue it copies, from any board, linked;
 * and Undo for whoever may edit it, which reopens it as it was if it is
 * still cancelled. What moved to the original stays there.
 */
function DuplicateOfNote({
  workspaceId,
  issueId,
  original,
  canEdit,
  requestsMoved,
}: {
  workspaceId: string;
  issueId: string;
  original: { id: string; key: string; title: string };
  canEdit: boolean;
  /** Customer requests moved by the mark just made here, or null. */
  requestsMoved: number | null;
}) {
  const { t, plural } = useT();
  const settle = useSettle(workspaceId);
  const undo = useMutation({
    mutationFn: () =>
      call(contracts['issues.unmarkDuplicate'], { params: { workspaceId, issueId } }),
    onSuccess: settle,
  });
  return (
    <div
      data-duplicate-of={original.id}
      className="mt-3 rounded-md border border-line bg-raised px-3 py-2 text-sm text-muted"
    >
      <p className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <span>{t('issue.duplicateOf')}</span>
        <Link
          href={issueHref(workspaceId, original.id)}
          className="min-w-0 rounded text-content underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60"
        >
          <span className="mr-1.5 font-mono text-xs text-faint">{original.key}</span>
          {original.title}
        </Link>
        {canEdit ? (
          <button
            type="button"
            data-undo-duplicate=""
            onClick={() => undo.mutate()}
            disabled={undo.isPending}
            aria-label={t('issue.undoDuplicateLabel', { key: original.key })}
            className={`ml-auto ${ACTION}`}
          >
            {t('issue.undoDuplicate')}
          </button>
        ) : null}
      </p>
      {requestsMoved ? (
        <p role="status" className="mt-1 text-xs text-faint">
          {plural('issue.requestsMoved', requestsMoved)}
        </p>
      ) : null}
      {undo.isError ? (
        <p role="alert" className="mt-1 text-xs text-danger-soft">
          {(undo.error as Error).message}
        </p>
      ) : null}
    </div>
  );
}
