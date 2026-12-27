import {
  HUDDLE_MAX_PEOPLE,
  type HuddlePerson,
  type HuddlePlace,
  huddleKey,
  type PresenceMessage,
} from '@robis/shared';

/**
 * Who is in which huddle, in memory only.
 *
 * Like presence (presence.ts), each gateway instance knows its own
 * connections and hears about the others' over the presence channel. An
 * entry is a connection in a huddle: nothing about what was said, and
 * nothing written anywhere. A connection is in one huddle at most, a person
 * is in a huddle once (joining again from another tab takes the place of
 * the first), and a huddle holds HUDDLE_MAX_PEOPLE at most.
 */

export type HuddleEntry = {
  connectionId: string;
  instanceId: string;
  workspaceId: string;
  place: HuddlePlace;
  userId: string;
  name: string;
  muted: boolean;
  sharing: boolean;
  /** When this connection joined, which decides who stays when a person joins twice. */
  joinedAt: number;
  /** Refreshed while it stays: an entry from a peer not heard of past HUDDLE_TTL_MS goes. */
  lastSeenAt: number;
};

/** A peer's entry not re-sent within this long is dropped, as presence's are. */
export const HUDDLE_TTL_MS = 45_000;

/** A place within a workspace, as returned when its huddle changed. */
export type HuddleSpot = { workspaceId: string; place: HuddlePlace };

export type JoinOutcome =
  | {
      ok: true;
      /** The huddle this connection was in before, if it was in another. */
      left: HuddleEntry | null;
      /** The same person's other connection that this one took the place of. */
      replaced: HuddleEntry | null;
    }
  | { ok: false; reason: 'full' };

export type UpdateOutcome =
  | { ok: true; entry: HuddleEntry }
  | { ok: false; reason: 'not_in' | 'sharing_taken' };

type HuddleGossip = Extract<PresenceMessage, { kind: 'huddle.upsert' | 'huddle.remove' }>;

const keyOf = (entry: Pick<HuddleEntry, 'workspaceId' | 'place'>) =>
  huddleKey(entry.workspaceId, entry.place);

const spotOf = (entry: HuddleEntry): HuddleSpot => ({
  workspaceId: entry.workspaceId,
  place: entry.place,
});

/** Spots, once each. */
function uniqueSpots(entries: readonly (HuddleEntry | null)[]): HuddleSpot[] {
  const seen = new Map<string, HuddleSpot>();
  for (const entry of entries) if (entry) seen.set(keyOf(entry), spotOf(entry));
  return [...seen.values()];
}

/** Of two connections of one person in one huddle, the one that stays: the later join. */
function keeps(a: HuddleEntry, b: HuddleEntry): HuddleEntry {
  if (a.joinedAt !== b.joinedAt) return a.joinedAt > b.joinedAt ? a : b;
  return a.connectionId > b.connectionId ? a : b;
}

export function personOf(entry: HuddleEntry): HuddlePerson {
  return {
    peerId: entry.connectionId,
    userId: entry.userId,
    name: entry.name,
    muted: entry.muted,
    sharing: entry.sharing,
  };
}

export class HuddleRegistry {
  private readonly entries = new Map<string, HuddleEntry>();

  get(connectionId: string): HuddleEntry | null {
    return this.entries.get(connectionId) ?? null;
  }

  /** Who is in the huddle at a place, earliest first. */
  peopleIn(workspaceId: string, place: HuddlePlace): HuddleEntry[] {
    const key = huddleKey(workspaceId, place);
    return [...this.entries.values()]
      .filter((entry) => keyOf(entry) === key)
      .sort((a, b) => a.joinedAt - b.joinedAt || a.connectionId.localeCompare(b.connectionId));
  }

  /**
   * Put a connection in a huddle: refused when it is full. Joining one huddle
   * leaves any other; the same person's other connection there is replaced.
   */
  join(entry: HuddleEntry): JoinOutcome {
    const before = this.get(entry.connectionId);
    const others = this.peopleIn(entry.workspaceId, entry.place).filter(
      (other) => other.connectionId !== entry.connectionId,
    );
    const replaced = others.find((other) => other.userId === entry.userId) ?? null;
    const staying = others.length - (replaced ? 1 : 0);
    if (staying >= HUDDLE_MAX_PEOPLE) return { ok: false, reason: 'full' };

    if (replaced) this.entries.delete(replaced.connectionId);
    const sameHuddle = before !== null && keyOf(before) === keyOf(entry);
    this.entries.set(
      entry.connectionId,
      sameHuddle ? { ...before, lastSeenAt: entry.lastSeenAt } : entry,
    );
    return { ok: true, left: sameHuddle ? null : before, replaced };
  }

  /** Take a connection out of its huddle; what it was, or null if it was in none. */
  leave(connectionId: string): HuddleEntry | null {
    const entry = this.get(connectionId);
    if (entry) this.entries.delete(connectionId);
    return entry;
  }

  /** Muted, or sharing a screen: one person shares at a time in a huddle. */
  update(connectionId: string, change: { muted?: boolean; sharing?: boolean }): UpdateOutcome {
    const entry = this.get(connectionId);
    if (!entry) return { ok: false, reason: 'not_in' };
    if (change.sharing === true) {
      const sharer = this.peopleIn(entry.workspaceId, entry.place).find(
        (other) => other.sharing && other.connectionId !== connectionId,
      );
      if (sharer) return { ok: false, reason: 'sharing_taken' };
    }
    const next: HuddleEntry = {
      ...entry,
      muted: change.muted ?? entry.muted,
      sharing: change.sharing ?? entry.sharing,
    };
    this.entries.set(connectionId, next);
    return { ok: true, entry: next };
  }

  /** Keep a connection's entry fresh (it is re-sent to the other instances). */
  touch(connectionId: string, now: number): HuddleEntry | null {
    const entry = this.get(connectionId);
    if (!entry) return null;
    const next = { ...entry, lastSeenAt: now };
    this.entries.set(connectionId, next);
    return next;
  }

  /**
   * The one a handshake message may go to: `to`, when both it and `from`
   * are in the same huddle, in the same workspace, and are not the same
   * connection. Null otherwise, and then nothing is passed on.
   */
  relayTarget(from: string, to: string): HuddleEntry | null {
    if (from === to) return null;
    const sender = this.get(from);
    const target = this.get(to);
    if (!sender || !target) return null;
    if (sender.workspaceId !== target.workspaceId || keyOf(sender) !== keyOf(target)) return null;
    return target;
  }

  /**
   * Apply another instance's news. Returns the huddles that changed, and any
   * of this instance's own entries that a later join of the same person
   * elsewhere took the place of (they are already gone from here).
   */
  apply(
    message: HuddleGossip,
    myInstanceId: string,
    now: number,
  ): { changed: HuddleSpot[]; displaced: HuddleEntry[] } {
    if (message.instanceId === myInstanceId) return { changed: [], displaced: [] };
    if (message.kind === 'huddle.remove') {
      return { changed: uniqueSpots([this.leave(message.connectionId)]), displaced: [] };
    }
    const { kind: _kind, ...fields } = message;
    const entry: HuddleEntry = { ...fields, lastSeenAt: now };
    const before = this.get(entry.connectionId);
    const twin = this.peopleIn(entry.workspaceId, entry.place).find(
      (other) => other.userId === entry.userId && other.connectionId !== entry.connectionId,
    );
    if (twin && keeps(twin, entry) === twin) {
      // This one lost to a later join of the same person: it is not kept.
      return { changed: uniqueSpots([this.leave(entry.connectionId)]), displaced: [] };
    }
    if (twin) this.entries.delete(twin.connectionId);
    this.entries.set(entry.connectionId, entry);
    const displaced = twin && twin.instanceId === myInstanceId ? [twin] : [];
    const visible =
      !before ||
      keyOf(before) !== keyOf(entry) ||
      before.muted !== entry.muted ||
      before.sharing !== entry.sharing ||
      before.name !== entry.name;
    const changed = visible || twin ? uniqueSpots([before, entry]) : [];
    return { changed, displaced };
  }

  /** Every entry an instance had, when it says it is going. */
  removeInstance(instanceId: string): HuddleSpot[] {
    const gone = [...this.entries.values()].filter((entry) => entry.instanceId === instanceId);
    for (const entry of gone) this.entries.delete(entry.connectionId);
    return uniqueSpots(gone);
  }

  /** Other instances' entries not heard of for too long: their gateway went without a word. */
  sweep(myInstanceId: string, now: number): HuddleSpot[] {
    const stale = [...this.entries.values()].filter(
      (entry) => entry.instanceId !== myInstanceId && now - entry.lastSeenAt > HUDDLE_TTL_MS,
    );
    for (const entry of stale) this.entries.delete(entry.connectionId);
    return uniqueSpots(stale);
  }

  /** This instance's own entries, to re-send to the others. */
  localEntries(instanceId: string): HuddleEntry[] {
    return [...this.entries.values()].filter((entry) => entry.instanceId === instanceId);
  }

  get size(): number {
    return this.entries.size;
  }
}
