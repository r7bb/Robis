import type { MessageKey } from '../../lib/i18n/messages/en.ts';
import type { PluralKey } from '../../lib/i18n/translate.ts';
import { staleKeys, uniqueKeys } from '../../lib/realtime-events.ts';

/**
 * The note that says where a deleted issue went (the Trash) and offers to
 * bring it back. Held outside React so it outlives the page that deleted:
 * the issue page leaves for the board the moment its issue is gone. One
 * note at a time; a new delete replaces the last. Pure apart from the
 * listeners, so it is tested without a browser.
 */

/** How long the note stays when nobody is reaching for it. */
export const TRASHED_SHOWN_MS = 10_000;
/** How long "Back on the board" stays once they are restored. */
export const RESTORED_SHOWN_MS = 3_000;

export type TrashedIssue = { readonly id: string; readonly key: string };

export type TrashedNote = {
  readonly workspaceId: string;
  readonly issues: readonly TrashedIssue[];
  /** Tells one note from the next, so a timer for an old one never clears a new one. */
  readonly serial: number;
};

let current: TrashedNote | null = null;
let serial = 0;
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

/** Say these issues just went to the Trash; replaces any note on show. Nothing to say, nothing shown. */
export function noteTrashed(workspaceId: string, issues: readonly TrashedIssue[]): void {
  if (issues.length === 0) return;
  serial += 1;
  current = { workspaceId, issues: issues.map(({ id, key }) => ({ id, key })), serial };
  emit();
}

/** Take the note away: this one only, when a serial is given, so a stale timer leaves a newer one be. */
export function clearTrashed(only?: number): void {
  if (!current || (only !== undefined && current.serial !== only)) return;
  current = null;
  emit();
}

/** The note on show, if any. */
export function trashedNote(): TrashedNote | null {
  return current;
}

/** Hear the note change; returns how to stop. For `useSyncExternalStore`. */
export function subscribeTrashed(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** What the note says: one issue by its key, several by how many. */
export type TrashedSaying =
  | { readonly kind: 'one'; readonly key: MessageKey; readonly vars: { readonly key: string } }
  | { readonly kind: 'many'; readonly key: PluralKey; readonly count: number };

export function trashedSaying(issues: readonly TrashedIssue[]): TrashedSaying {
  const [only] = issues;
  if (issues.length === 1 && only) {
    return { kind: 'one', key: 'trashed.issue', vars: { key: only.key } };
  }
  return { kind: 'many', key: 'trashed.many', count: issues.length };
}

/** The cached queries a restore makes stale: those an issue arriving on its board does. */
export function restoredKeys(
  workspaceId: string,
  restored: readonly { readonly id: string; readonly projectId: string }[],
): unknown[][] {
  return uniqueKeys([
    ...restored.flatMap(({ id, projectId }) =>
      staleKeys({ type: 'issue.created', workspaceId, projectId, issueId: id, actorId: '' }),
    ),
    // An issue page left open on one of them reads it again.
    ['issue', workspaceId],
  ]);
}
