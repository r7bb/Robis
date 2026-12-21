/**
 * The chat rooms you pinned to the top of the rail, per workspace, kept on
 * this device the way the phone's tab order is.
 */
import { useSyncExternalStore } from 'react';

/** More than this and pinning stops meaning "at the top". */
export const PINNED_ROOMS_MAX = 10;

const keyOf = (workspaceId: string) => `robis.pinned-rooms.${workspaceId}`;
/** Said on the window when the pins change in this tab; other tabs hear `storage`. */
const CHANGED = 'robis:pinned-rooms';
const NONE: readonly string[] = [];

/** A kept list, if it is one: strings only, each once, at most the cap. */
export function pinnedFrom(kept: unknown): readonly string[] {
  if (!Array.isArray(kept)) return NONE;
  const ids = kept.filter((id): id is string => typeof id === 'string' && id.length > 0);
  return [...new Set(ids)].slice(0, PINNED_ROOMS_MAX);
}

/** The list with the room pinned at the end, or taken off; a full list pins nothing more. */
export function togglePinned(pinned: readonly string[], roomId: string): readonly string[] {
  if (pinned.includes(roomId)) return pinned.filter((id) => id !== roomId);
  if (pinned.length >= PINNED_ROOMS_MAX) return pinned;
  return [...pinned, roomId];
}

function keptText(workspaceId: string): string | null {
  try {
    return localStorage.getItem(keyOf(workspaceId));
  } catch {
    return null;
  }
}

// One array per kept text, so React sees the same list until it changes.
const cache = new Map<string, { text: string | null; pinned: readonly string[] }>();

function currentPinned(workspaceId: string): readonly string[] {
  const text = keptText(workspaceId);
  const was = cache.get(workspaceId);
  if (was && was.text === text) return was.pinned;
  let pinned = NONE;
  try {
    pinned = text ? pinnedFrom(JSON.parse(text)) : NONE;
  } catch {
    pinned = NONE;
  }
  cache.set(workspaceId, { text, pinned });
  return pinned;
}

function save(workspaceId: string, pinned: readonly string[]): void {
  try {
    if (pinned.length === 0) localStorage.removeItem(keyOf(workspaceId));
    else localStorage.setItem(keyOf(workspaceId), JSON.stringify(pinned));
  } catch {
    // Private mode: the pins hold only until the page closes.
  }
  window.dispatchEvent(new Event(CHANGED));
}

function subscribe(changed: () => void): () => void {
  window.addEventListener(CHANGED, changed);
  window.addEventListener('storage', changed);
  return () => {
    window.removeEventListener(CHANGED, changed);
    window.removeEventListener('storage', changed);
  };
}

/** The rooms pinned in this workspace, and a way to pin or unpin one. */
export function usePinnedRooms(workspaceId: string): {
  pinned: readonly string[];
  toggle: (roomId: string) => void;
} {
  const pinned = useSyncExternalStore(
    subscribe,
    () => currentPinned(workspaceId),
    () => NONE,
  );
  return {
    pinned,
    toggle: (roomId) => save(workspaceId, togglePinned(currentPinned(workspaceId), roomId)),
  };
}
