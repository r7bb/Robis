'use client';

import { contracts } from '@robis/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Button } from '../../components/ui/primitives.tsx';
import { call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { announceFiled } from '../../lib/issue-filed.ts';
import { busyElsewhere } from '../../lib/key-guard.ts';
import { may } from '../../lib/permissions.ts';
import { workspaceQuery } from '../../lib/workspace-query.ts';
import {
  clearTrashed,
  RESTORED_SHOWN_MS,
  restoredKeys,
  subscribeTrashed,
  TRASHED_SHOWN_MS,
  type TrashedNote,
  trashedNote,
  trashedSaying,
} from './trashed-store.ts';

/** Nothing is on show while the server renders the page. */
const noNote = () => null;

/** Where the note sits while a pointer or focus is on it, read again when its time is up. */
const HELD = ':hover, :focus-within';

/**
 * After an issue is deleted anywhere in the workspace, a small note at the
 * bottom says it went to the Trash and offers to bring it back. Mounted
 * once, in the workspace layout, so it outlives the issue page that leaves
 * for the board. Said politely to a screen reader; it never takes focus.
 */
export function TrashedNotice() {
  const note = useSyncExternalStore(subscribeTrashed, trashedNote, noNote);
  const { workspaceId } = useParams<{ workspaceId?: string }>();
  const shown = note && note.workspaceId === workspaceId ? note : null;
  return (
    <div
      role="status"
      aria-live="polite"
      aria-atomic="true"
      // Above the phone's bottom bar; in the corner's place on wider screens.
      className="pointer-events-none fixed inset-x-0 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-40 flex justify-center px-3 md:bottom-6"
    >
      {/* Keyed by the note, so a new delete starts with nothing held or restored. */}
      {shown ? <Notice key={shown.serial} note={shown} /> : null}
    </div>
  );
}

type Phase = 'shown' | 'restoring' | 'back' | 'failed';

/**
 * Bring each back, one at a time so a long selection does not land on the
 * server at once. Those that cannot come back are left out; the Trash says why.
 */
async function restoreEach(
  workspaceId: string,
  issues: TrashedNote['issues'],
): Promise<{ id: string; projectId: string }[]> {
  const back: { id: string; projectId: string }[] = [];
  for (const { id } of issues) {
    try {
      const { issue } = await call(contracts['trash.restore'], {
        params: { workspaceId, issueId: id },
      });
      back.push(issue);
    } catch {
      // Counted by the caller as one that did not come back.
    }
  }
  return back;
}

function Notice({ note }: { note: TrashedNote }) {
  const { t, plural } = useT();
  const queryClient = useQueryClient();
  const workspace = useQuery(workspaceQuery(note.workspaceId));
  const mayRestore = may(workspace.data?.workspace.role, 'deleteIssue');
  const [phase, setPhase] = useState<Phase>('shown');
  const [missed, setMissed] = useState(0);
  const [held, setHeld] = useState(false);
  const box = useRef<HTMLElement>(null);
  const dismissButton = useRef<HTMLButtonElement>(null);
  const trashHref = `/workspaces/${note.workspaceId}/trash`;

  const dismiss = useCallback(() => clearTrashed(note.serial), [note.serial]);

  // Gone after a while, but never while someone is reaching for it.
  useEffect(() => {
    if (held || phase === 'restoring') return;
    const wait = phase === 'back' ? RESTORED_SHOWN_MS : TRASHED_SHOWN_MS;
    // A button that went away under focus never says it left: ask the page, not the events.
    const timer = window.setTimeout(() => {
      if (box.current?.matches(HELD)) setHeld(true);
      else dismiss();
    }, wait);
    return () => window.clearTimeout(timer);
  }, [held, phase, dismiss]);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      // A field or a dialog has its own use for Escape.
      if (event.key !== 'Escape' || busyElsewhere(event)) return;
      dismiss();
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [dismiss]);

  async function restore() {
    if (phase === 'restoring') return;
    const hadFocus = box.current?.contains(document.activeElement) ?? false;
    setPhase('restoring');
    const back = await restoreEach(note.workspaceId, note.issues);
    for (const key of restoredKeys(note.workspaceId, back)) {
      void queryClient.invalidateQueries({ queryKey: key });
    }
    // An open board reads its own copy on the device; tell it to look again.
    for (const projectId of new Set(back.map((issue) => issue.projectId))) {
      announceFiled(projectId);
    }
    setMissed(note.issues.length - back.length);
    setPhase(back.length === note.issues.length ? 'back' : 'failed');
    // Restore goes away under the finger; focus stays in the note rather than falling to the page.
    if (hadFocus) requestAnimationFrame(() => dismissButton.current?.focus());
  }

  const saying = trashedSaying(note.issues);
  const text =
    phase === 'back'
      ? t('trashed.back')
      : phase === 'failed'
        ? plural('trashed.failed', missed)
        : saying.kind === 'one'
          ? t(saying.key, saying.vars)
          : plural(saying.key, saying.count);
  const offerRestore = mayRestore && (phase === 'shown' || phase === 'restoring');

  return (
    <section
      ref={box}
      aria-label={t('trashed.label')}
      onPointerEnter={() => setHeld(true)}
      onPointerLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)}
      onBlur={() => setHeld(false)}
      className="move-undo pointer-events-auto flex max-w-full items-center gap-1.5 rounded-xl border border-line bg-raised py-1.5 pl-4 pr-1.5 text-sm text-content shadow-pop"
    >
      <span className="mr-1.5 min-w-0 truncate">{text}</span>
      {offerRestore ? (
        <Button
          variant="primary"
          size="sm"
          className="min-h-8 shrink-0"
          aria-disabled={phase === 'restoring'}
          onClick={() => void restore()}
        >
          {t(phase === 'restoring' ? 'trash.restoring' : 'trash.restore')}
        </Button>
      ) : null}
      {phase === 'back' ? null : (
        <Link
          href={trashHref}
          onClick={dismiss}
          className="inline-flex min-h-8 shrink-0 items-center whitespace-nowrap rounded-md px-2 text-sm font-medium text-accent-soft hover:bg-content/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
        >
          {t('trashed.openTrash')}
        </Link>
      )}
      <button
        ref={dismissButton}
        type="button"
        onClick={dismiss}
        aria-label={t('trashed.dismiss')}
        className="grid size-8 shrink-0 place-items-center rounded-md text-base leading-none text-muted transition-colors hover:bg-content/5 hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
      >
        ×
      </button>
    </section>
  );
}
