'use client';

import { type SyntheticEvent, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useT } from '../lib/i18n/locale-context.tsx';
import type { MessageKey } from '../lib/i18n/messages/en.ts';
import { useLeaving } from '../lib/use-leaving.ts';
import { useOverlay } from '../lib/use-overlay.ts';

/**
 * Destructive actions, behind a confirmation.
 *
 * Everything deletable in Robis cascades to something: a workspace takes its
 * projects, issues and comments with it, a project takes its issues, a
 * document takes its edit history. Almost none of it is recoverable (an issue
 * waits in the Trash, which `outcome` says), so the dialog names what is
 * about to go and what goes with it rather than asking a generic
 * "are you sure?".
 *
 * The dialog is a real modal rather than `window.confirm`: the native one
 * cannot say what will cascade, cannot be styled to match the theme, and
 * blocks the event loop while it is open, which would stall the sync flush
 * and the WebSocket in the background.
 *
 * It is drawn at the end of the page, not where the button is: a card with
 * a transform or a filter (a workspace tile, a board card) makes `fixed`
 * mean "fixed to the card", which clipped the dialog to the tile.
 */

/**
 * React still passes events up from a portal to the button's ancestors,
 * which here are often a link or a draggable card: a click in the dialog
 * must not open the tile it came from or start a drag. Keys are left to
 * travel: stopping them here would also stop the document listener that
 * closes the dialog on Escape and keeps Tab inside it, and the cards
 * ignore keys that start anywhere but on themselves.
 */
function keepInside(event: SyntheticEvent) {
  event.stopPropagation();
}

function TrashIcon() {
  return (
    <svg
      viewBox="0 0 16 16"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      className="h-4 w-4"
    >
      <path d="M2.5 4h11M6 4V2.75A.75.75 0 0 1 6.75 2h2.5a.75.75 0 0 1 .75.75V4M6.5 7v4.5M9.5 7v4.5M3.75 4l.6 8.4a1 1 0 0 0 1 .93h5.3a1 1 0 0 0 1-.93l.6-8.4" />
    </svg>
  );
}

/**
 * Each kind of thing in the viewer's language. A kind not named here is
 * said as the caller gave it, so a new one still reads, in English.
 */
const KIND_WORDS: Readonly<Record<string, MessageKey>> = {
  agent: 'delete.kind.agent',
  board: 'delete.kind.board',
  comment: 'delete.kind.comment',
  connection: 'delete.kind.connection',
  dashboard: 'delete.kind.dashboard',
  document: 'delete.kind.document',
  feed: 'delete.kind.feed',
  initiative: 'delete.kind.initiative',
  issue: 'delete.kind.issue',
  label: 'delete.kind.label',
  member: 'delete.kind.member',
  milestone: 'delete.kind.milestone',
  message: 'delete.kind.message',
  project: 'delete.kind.project',
  release: 'delete.kind.release',
  rule: 'delete.kind.rule',
  'saved reply': 'delete.kind.savedReply',
  'saved view': 'delete.kind.savedView',
  selection: 'delete.kind.selection',
  webhook: 'delete.kind.webhook',
  workspace: 'delete.kind.workspace',
};

export type DeleteButtonProps = {
  /** What is being deleted, e.g. "REL-12" or the workspace name. */
  name: string;
  /** The kind of thing, lowercase: "issue", "project", "workspace". */
  kind: string;
  /** What else disappears. Rendered as a warning when present. */
  cascade?: string;
  /**
   * What happens to it, after its name, when that is not gone for good:
   * an issue waits in the Trash. Said as a note rather than a warning.
   */
  outcome?: string;
  /** Called with the password when `requiresPassword` is set. */
  onConfirm: (password: string) => void | Promise<void>;
  /**
   * Ask for the password before deleting: for the things whose loss
   * cannot be undone for anyone (a workspace, the account). The server
   * asks for it too; this is where it is typed.
   */
  requiresPassword?: boolean;
  /** Hidden entirely when false, for callers whose role forbids the action. */
  allowed?: boolean;
  /** Tucked into a list row, so it can sit inside a link without triggering it. */
  className?: string;
  /** What a menu standing in for it calls it (Delete), rather than its long name. */
  menuLabel?: string;
  /** Words on the button instead of the bin alone, for an action as large as Empty trash. */
  buttonText?: string;
};

export function DeleteButton({
  name,
  kind,
  cascade,
  outcome,
  onConfirm,
  requiresPassword = false,
  allowed = true,
  className = '',
  menuLabel,
  buttonText,
}: DeleteButtonProps) {
  const { t } = useT();
  const kindKey = KIND_WORDS[kind];
  const kindWord = kindKey ? t(kindKey) : kind;
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState('');
  const passwordId = useId();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const titleId = useId();
  const cancelRef = useRef<HTMLButtonElement>(null);
  /** Where focus came from, so closing puts it back. */
  const openerRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const layerRef = useRef<HTMLDivElement>(null);

  // Cancel is focused rather than the destructive action: a stray Enter on an
  // opened dialog should not delete anything.
  useEffect(() => {
    if (open) cancelRef.current?.focus();
  }, [open]);

  function close() {
    setOpen(false);
    setError(null);
    setPassword('');
  }
  // Escape, Cancel and the backdrop play the way out first.
  const dismiss = useLeaving(layerRef, close);

  // Tab kept inside, Escape closing it, the page behind still, and focus back
  // on the button that opened it when it goes, however it goes (C9).
  useOverlay({
    active: open,
    onClose: dismiss,
    panel: dialogRef,
    returnFocus: () => openerRef.current,
  });

  if (!allowed) return null;

  async function confirm() {
    setBusy(true);
    setError(null);

    try {
      await onConfirm(password);
      setOpen(false);
      setPassword('');
    } catch (cause) {
      // Staying open with the reason visible beats closing and leaving the row
      // on screen with no explanation.
      setError(cause instanceof Error ? cause.message : t('delete.failed'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button
        ref={openerRef}
        type="button"
        // Words on the button name it themselves.
        aria-label={buttonText ? undefined : t('delete.label', { kind: kindWord, name })}
        title={t('delete.title', { kind: kindWord })}
        data-menu-label={menuLabel}
        // Found by what it deletes, not its words, which follow the language.
        data-delete-kind={kind}
        onClick={(event) => {
          // These often sit inside a link or a draggable card.
          event.preventDefault();
          event.stopPropagation();
          setOpen(true);
        }}
        // An unseen margin around the icon widens the place to press, for a
        // finger, without moving anything beside it.
        className={`relative inline-flex items-center gap-1.5 rounded p-1.5 text-faint after:absolute after:-inset-1 after:content-[''] transition hover:bg-danger/10 hover:text-danger-soft focus:outline-none focus-visible:ring-1 focus-visible:ring-danger ${buttonText ? 'px-2.5 text-sm font-medium' : ''} ${className}`}
      >
        <TrashIcon />
        {buttonText ? <span>{buttonText}</span> : null}
      </button>

      {open &&
        createPortal(
          // biome-ignore lint/a11y/noStaticElementInteractions: a boundary that keeps the dialog's events from the card behind it (see `keepInside`), not a control.
          <div
            ref={layerRef}
            className="modal-layer fixed inset-0 z-50 flex items-center justify-center p-4"
            role="presentation"
            onClick={keepInside}
            onPointerDown={keepInside}
            onMouseDown={keepInside}
          >
            {/* The dismiss-on-click-outside target is a real button rather than
              a handler on a plain div, so it is announced and reachable
              instead of being a click trap for anyone not using a mouse. It
              is out of the tab order because Cancel already does this. */}
            <button
              type="button"
              aria-label={t('delete.cancelDeletion')}
              tabIndex={-1}
              onClick={dismiss}
              className="absolute inset-0 h-full w-full cursor-default bg-black/60"
            />

            <div
              ref={dialogRef}
              role="alertdialog"
              aria-modal="true"
              aria-labelledby={titleId}
              className="modal-panel relative w-full max-w-sm rounded-2xl border border-line bg-raised p-5 shadow-dialog sm:p-6"
            >
              <h2 id={titleId} className="text-base font-semibold text-content">
                {t('delete.title', { kind: kindWord })}
              </h2>

              <p className="mt-2 text-sm text-muted">
                <span className="font-medium text-content">{name}</span>{' '}
                {outcome ?? t('delete.permanent')}
              </p>

              {cascade && (
                <p
                  className={`mt-2 rounded-md border px-3 py-2 text-xs ${outcome ? 'border-line bg-surface text-muted' : 'border-danger/30 bg-danger/10 text-danger-soft'}`}
                >
                  {cascade}
                </p>
              )}

              {requiresPassword && (
                <div className="mt-3">
                  <label htmlFor={passwordId} className="block text-xs text-muted">
                    {t('delete.password')}
                  </label>
                  <input
                    id={passwordId}
                    type="password"
                    autoComplete="current-password"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' && password) {
                        event.preventDefault();
                        void confirm();
                      }
                    }}
                    className="mt-1 w-full rounded-md border border-line bg-surface px-3 py-2 text-sm text-content outline-none transition focus-visible:border-danger focus-visible:ring-2 focus-visible:ring-danger/40"
                  />
                </div>
              )}

              {error && (
                <p role="alert" className="mt-3 text-sm text-danger-soft">
                  {error}
                </p>
              )}

              <div className="mt-5 flex justify-end gap-2">
                <button
                  ref={cancelRef}
                  type="button"
                  onClick={dismiss}
                  disabled={busy}
                  className="rounded-md border border-line bg-raised px-3 py-1.5 text-sm text-content shadow-card transition-colors hover:border-muted/50 disabled:opacity-50"
                >
                  {t('delete.cancel')}
                </button>

                <button
                  type="button"
                  onClick={confirm}
                  disabled={busy || (requiresPassword && !password)}
                  className="rounded-md bg-danger px-3 py-1.5 text-sm font-medium text-danger-contrast shadow-card transition-colors hover:bg-danger-hover disabled:opacity-50"
                >
                  {busy ? t('delete.deleting') : t('delete.confirm')}
                </button>
              </div>
            </div>
          </div>,
          // Inside the app's skin when there is one (docs/DESIGN.md), so the
          // dialog has its type and shape; it is fixed, so where it sits in
          // the tree does not move it.
          document.querySelector('[data-app]') ?? document.body,
        )}
    </>
  );
}
