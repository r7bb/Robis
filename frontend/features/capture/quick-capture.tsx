'use client';

import { contracts, type Role } from '@robis/shared';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { type FormEvent, useCallback, useEffect, useId, useRef, useState } from 'react';
import { priorityLabel } from '../../components/ui/badges.tsx';
import { Kbd } from '../../components/ui/kbd.tsx';
import { call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { announceFiled } from '../../lib/issue-filed.ts';
import { busyElsewhere } from '../../lib/key-guard.ts';
import { may } from '../../lib/permissions.ts';
import { getSyncEngine } from '../../lib/sync.ts';
import { useModalDialog } from '../../lib/use-modal-dialog.ts';
import {
  CAPTURE_TITLE_MAX,
  type CaptureStart,
  isCaptureKey,
  onCaptureAsked,
  readCapture,
  startingBoard,
} from './capture.ts';

/** The board's own new issue field: where it is drawn, C is the board's. By what it is, in any language. */
const BOARD_COMPOSE = 'input[data-new-issue]';
/** How long the note saying where an issue went stays, unless pointed at or focused. */
const ADDED_SHOWN_MS = 6000;

type Added = { id: string; title: string; board: string };

const rememberedKey = (workspaceId: string) => `robis:capture-board:${workspaceId}`;

/** The board last filed to here, kept on this device only. */
function remembered(workspaceId: string): string | null {
  try {
    return localStorage.getItem(rememberedKey(workspaceId));
  } catch {
    return null;
  }
}

function remember(workspaceId: string, projectId: string) {
  try {
    localStorage.setItem(rememberedKey(workspaceId), projectId);
  } catch {
    // A private window or blocked storage: the sheet starts on the first board next time.
  }
}

const FIELD =
  'w-full rounded-md border border-line bg-surface px-3 py-2 text-sm text-content outline-none focus-visible:border-accent focus-visible:ring-2 focus-visible:ring-accent/60';

function CaptureSheet({
  workspaceId,
  asked,
  start,
  onAdded,
  onClose,
}: {
  workspaceId: string;
  asked: string | null;
  /** Words to start with, and a description filed with the first issue. */
  start: CaptureStart | null;
  onAdded: (added: Added) => void;
  onClose: () => void;
}) {
  const { t } = useT();
  const { leave, dialogProps } = useModalDialog(onClose);
  const titleId = useId();
  const field = useRef<HTMLInputElement>(null);
  const projects = useQuery({
    queryKey: ['projects', workspaceId],
    queryFn: () => call(contracts['projects.list'], { params: { workspaceId } }),
  });
  const boards = (projects.data?.projects ?? []).filter((board) => !board.archived);
  const [picked, setPicked] = useState<string | null>(null);
  // Read once, when the sheet opens: only a filed issue changes it.
  const [lastUsed] = useState(() => remembered(workspaceId));
  const board = picked ?? startingBoard(boards, asked, lastUsed);
  const [title, setTitle] = useState(start?.title ?? '');
  // Filed with the first issue only: an issue added after it starts from nothing.
  const [carried, setCarried] = useState(start);
  const [more, setMore] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Filed and on its way out: a second Enter while it leaves must not file it again.
  const done = useRef(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const { title: text, priority } = readCapture(title);
    if (!text || !board || busy || done.current) return;
    setBusy(true);
    setError(null);
    try {
      const engine = getSyncEngine();
      // Through the offline queue: saved on the device now, sent when the network allows.
      const issue = await engine.createIssue(workspaceId, board, {
        title: text,
        ...(priority ? { priority } : {}),
        ...(carried ? { description: carried.description } : {}),
      });
      setCarried(null);
      remember(workspaceId, board);
      announceFiled(board);
      // Kept on the device if the network is not there: the board's own retry sends it.
      engine.flush().catch(() => undefined);
      onAdded({
        id: issue.id,
        title: text,
        board: boards.find((b) => b.id === board)?.name ?? 'the board',
      });
      if (more) {
        setTitle('');
        field.current?.focus();
      } else {
        done.current = true;
        leave();
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t('capture.failed'));
    } finally {
      setBusy(false);
    }
  }

  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: a click on the dimmed page around it (the dialog itself, not its contents) puts it away; from the keyboard, Escape and Cancel do
    <dialog
      {...dialogProps}
      aria-labelledby={titleId}
      onClick={(event) => {
        if (event.target === event.currentTarget) leave();
      }}
      className="action-sheet m-0 mx-auto mt-auto w-full max-w-lg rounded-t-2xl border border-b-0 border-line bg-raised p-0 pb-[env(safe-area-inset-bottom)] text-content shadow-2xl backdrop:bg-black/45 sm:mb-auto sm:mt-[14vh] sm:rounded-2xl sm:border-b"
    >
      <form onSubmit={submit} className="space-y-3 p-5">
        <div className="flex items-baseline justify-between gap-3">
          <h2 id={titleId} className="text-sm font-medium">
            {t('capture.title')}
          </h2>
          <span className="hidden text-xs text-faint sm:inline">
            <Kbd>Enter</Kbd> {t('capture.toAdd')} <Kbd>Esc</Kbd> {t('capture.toClose')}
          </span>
        </div>
        <input
          ref={field}
          autoFocus
          aria-label={t('capture.titleLabel')}
          placeholder={t('capture.placeholder')}
          maxLength={CAPTURE_TITLE_MAX}
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          className={`${FIELD} text-base sm:text-sm`}
        />
        <PriorityRead typed={title} />
        {carried ? (
          <p className="text-xs text-muted">{t('capture.linkBack', { from: carried.from })}</p>
        ) : null}
        {boards.length === 0 && projects.isSuccess ? (
          <p className="text-sm text-muted">{t('capture.noBoards')}</p>
        ) : (
          <label className="block text-xs text-faint">
            {t('capture.board')}
            <select
              className={`${FIELD} mt-1 text-base sm:text-sm`}
              value={board ?? ''}
              onChange={(event) => setPicked(event.target.value)}
            >
              {boards.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <label className="flex min-h-9 items-center gap-2 text-sm text-muted">
            <input
              type="checkbox"
              checked={more}
              onChange={(event) => setMore(event.target.checked)}
              className="h-4 w-4 accent-accent"
            />
            {t('capture.another')}
          </label>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={leave}
              className="min-h-9 rounded-md px-3 text-sm text-muted hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
            >
              {t('capture.cancel')}
            </button>
            <button
              type="submit"
              disabled={busy || !board || !readCapture(title).title}
              className="min-h-9 rounded-md bg-accent px-4 text-sm font-medium text-accent-contrast hover:bg-accent-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft disabled:opacity-50"
            >
              {busy ? t('capture.adding') : t('capture.add')}
            </button>
          </div>
        </div>
        {error ? (
          <p role="alert" className="text-sm text-danger-soft">
            {error}
          </p>
        ) : null}
      </form>
    </dialog>
  );
}

/** The priority read from the title as typed, said back so it is plain before filing. */
function PriorityRead({ typed }: { typed: string }) {
  const { t, locale } = useT();
  const { priority } = readCapture(typed);
  return (
    <p aria-live="polite" className="min-h-4 text-xs text-faint">
      {priority ? (
        <>
          {t('capture.priority')}{' '}
          <span className="font-medium text-content">{priorityLabel(priority, locale)}</span>
        </>
      ) : null}
    </p>
  );
}

/** Where the issue went, with the way to it; goes after a few seconds unless pointed at or focused. */
function AddedNote({
  workspaceId,
  added,
  onDismiss,
}: {
  workspaceId: string;
  added: Added | null;
  onDismiss: () => void;
}) {
  const { t } = useT();
  // Pointed at, or holding focus: either keeps it, so leaving one does not start the clock under the other.
  const [pointed, setPointed] = useState(false);
  const [focused, setFocused] = useState(false);
  const held = pointed || focused;
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new note starts unheld
  useEffect(() => {
    setPointed(false);
    setFocused(false);
  }, [added]);
  useEffect(() => {
    if (!added || held) return;
    const timer = window.setTimeout(onDismiss, ADDED_SHOWN_MS);
    return () => window.clearTimeout(timer);
  }, [added, held, onDismiss]);

  return (
    <div
      aria-live="polite"
      aria-atomic="true"
      className="pointer-events-none fixed inset-x-0 bottom-0 z-40 flex justify-center px-4 pb-[max(1rem,env(safe-area-inset-bottom))]"
    >
      {added ? (
        <section
          key={added.id}
          aria-label={t('capture.added')}
          onPointerEnter={() => setPointed(true)}
          onPointerLeave={() => setPointed(false)}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          className="move-undo pointer-events-auto flex max-w-full items-center gap-3 rounded-full border border-line bg-raised py-1.5 pl-4 pr-1.5 text-sm text-content shadow-lg"
        >
          <span className="min-w-0 truncate">{t('capture.addedTo', { board: added.board })}</span>
          <Link
            href={`/workspaces/${workspaceId}/issues/${added.id}`}
            onClick={onDismiss}
            className="flex min-h-9 shrink-0 items-center rounded-full px-3 text-sm font-medium text-accent-soft transition-colors hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
          >
            {t('capture.open')}
          </Link>
        </section>
      ) : null}
    </div>
  );
}

/**
 * Quick capture: a new issue from any page of a workspace, without leaving
 * it. Opened by C (where the page has no new issue field of its own), the
 * palette's New issue, or the top bar's New button; a title and a board,
 * and it is filed through the offline queue, with a note saying where it
 * went. Only for those who may file issues.
 */
export function QuickCapture({
  workspaceId,
  role,
}: {
  workspaceId: string;
  role: Role | undefined;
}) {
  const { projectId } = useParams<{ projectId?: string }>();
  const allowed = may(role, 'newIssue');
  const [asked, setAsked] = useState<{
    projectId: string | null;
    start: CaptureStart | null;
  } | null>(null);
  const [added, setAdded] = useState<Added | null>(null);
  // The same across renders, so the note's countdown is not restarted by each one.
  const dismiss = useCallback(() => setAdded(null), []);

  useEffect(() => {
    if (!allowed) return;
    return onCaptureAsked(setAsked);
  }, [allowed]);

  useEffect(() => {
    if (!allowed || asked) return;
    function onKey(event: KeyboardEvent) {
      if (!isCaptureKey(event) || busyElsewhere(event)) return;
      if (document.querySelector(BOARD_COMPOSE)) return;
      event.preventDefault();
      setAsked({ projectId: projectId ?? null, start: null });
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [allowed, asked, projectId]);

  return (
    <>
      {asked ? (
        <CaptureSheet
          workspaceId={workspaceId}
          asked={asked.projectId}
          start={asked.start}
          onAdded={setAdded}
          onClose={() => setAsked(null)}
        />
      ) : null}
      <AddedNote workspaceId={workspaceId} added={added} onDismiss={dismiss} />
    </>
  );
}
