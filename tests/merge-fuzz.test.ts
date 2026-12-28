import { describe, expect, test } from 'bun:test';
import * as Y from 'yjs';

/**
 * Randomised merge tests for shared documents.
 *
 * Several writers edit one document's text at once while their edits reach
 * the gateway late, out of order and sometimes twice; the gateway stores them
 * the way the document room does (a merged update per author, compacted into a
 * snapshot now and then), and a second gateway learns them only from storage.
 * Whatever the order, everyone must end up reading the same words, and a
 * document loaded back from storage must read the same as the live copies.
 *
 * Each run is seeded, so a failure names a seed that replays it exactly.
 */

const RUNS = 150;
const WRITERS = 4;
const STEPS = 60;

/** A small seeded generator (mulberry32), so a failing run can be replayed. */
function seeded(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Rand = () => number;

const pick = (rand: Rand, below: number) => Math.floor(rand() * below);

const WORDS = ['plan ', 'ship ', 'fix ', 'é ', '名 ', '\n', '- [ ] ', 'ok '];

function textOf(doc: Y.Doc): string {
  return doc.getText('content').toString();
}

/** One random edit: mostly typing, sometimes deleting a span. */
function edit(doc: Y.Doc, rand: Rand) {
  const text = doc.getText('content');
  const length = text.length;
  if (length > 0 && rand() < 0.3) {
    const at = pick(rand, length);
    text.delete(at, 1 + pick(rand, Math.min(6, length - at)));
    return;
  }
  text.insert(pick(rand, length + 1), WORDS[pick(rand, WORDS.length)] ?? 'x');
}

function shuffled<T>(items: readonly T[], rand: Rand): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = pick(rand, i + 1);
    [out[i], out[j]] = [out[j] as T, out[i] as T];
  }
  return out;
}

type Sent = { author: number; update: Uint8Array };

/** What storage holds: a snapshot plus the merged edits stored after it. */
type Stored = { snapshot: Uint8Array | null; updates: Uint8Array[] };

function load(stored: Stored, rand: Rand): Y.Doc {
  const doc = new Y.Doc();
  if (stored.snapshot) Y.applyUpdate(doc, stored.snapshot);
  for (const update of shuffled(stored.updates, rand)) Y.applyUpdate(doc, update);
  return doc;
}

/** Store a burst as the room does: one merged update per author. */
function persist(stored: Stored, burst: readonly Sent[]) {
  const byAuthor = new Map<number, Uint8Array[]>();
  for (const { author, update } of burst) {
    byAuthor.set(author, [...(byAuthor.get(author) ?? []), update]);
  }
  for (const updates of byAuthor.values()) stored.updates.push(Y.mergeUpdates(updates));
}

/** Compaction: fold everything stored into one snapshot. */
function compact(stored: Stored, rand: Rand) {
  stored.snapshot = Y.encodeStateAsUpdate(load(stored, rand));
  stored.updates = [];
}

function run(seed: number) {
  const rand = seeded(seed);
  const writers = Array.from({ length: WRITERS }, () => new Y.Doc());
  const gateway = new Y.Doc();
  const stored: Stored = { snapshot: null, updates: [] };
  let inFlight: Sent[] = [];

  writers.forEach((doc, author) => {
    doc.on('update', (update: Uint8Array, origin: unknown) => {
      if (origin !== 'gateway') inFlight.push({ author, update });
    });
  });

  for (let step = 0; step < STEPS; step++) {
    const author = pick(rand, WRITERS);
    edit(writers[author] as Y.Doc, rand);

    // Deliver some of what is in flight, in any order, sometimes twice.
    if (rand() < 0.4 && inFlight.length > 0) {
      const burst = shuffled(inFlight, rand).slice(0, 1 + pick(rand, inFlight.length));
      inFlight = inFlight.filter((sent) => !burst.includes(sent));
      if (rand() < 0.2) inFlight.push(burst[0] as Sent);
      for (const { update } of burst) Y.applyUpdate(gateway, update);
      persist(stored, burst);
      // The gateway passes the burst on to everyone, who may also see it late.
      const relay = Y.mergeUpdates(burst.map((sent) => sent.update));
      for (const doc of writers) if (rand() < 0.7) Y.applyUpdate(doc, relay, 'gateway');
    }
    if (rand() < 0.05) compact(stored, rand);
  }

  // Everything still in flight finally arrives.
  for (const { update } of shuffled(inFlight, rand)) Y.applyUpdate(gateway, update);
  persist(stored, inFlight);
  const full = Y.encodeStateAsUpdate(gateway);
  for (const doc of writers) Y.applyUpdate(doc, full, 'gateway');

  return { writers, gateway, stored, rand };
}

describe('documents merge the same way whatever the order', () => {
  test(`${RUNS} seeded runs of ${WRITERS} writers converge`, () => {
    for (let seed = 1; seed <= RUNS; seed++) {
      const { writers, gateway } = run(seed);
      const expected = textOf(gateway);
      for (const doc of writers) {
        if (textOf(doc) !== expected) throw new Error(`seed ${seed}: a writer reads differently`);
      }
    }
  });

  test('a document loaded from storage reads the same as the live copy', () => {
    for (let seed = 1; seed <= RUNS; seed++) {
      const { gateway, stored, rand } = run(seed);
      const loaded = load(stored, rand);
      expect({ seed, text: textOf(loaded) }).toEqual({ seed, text: textOf(gateway) });
    }
  });

  test('a second gateway that only reads storage catches up exactly', () => {
    for (let seed = 1; seed <= RUNS; seed++) {
      const { gateway, stored, rand } = run(seed);
      const other = new Y.Doc();
      // It hears the stored edits one at a time, in any order and some twice.
      const heard = [...(stored.snapshot ? [stored.snapshot] : []), ...stored.updates];
      for (const update of shuffled([...heard, ...heard.slice(0, 2)], rand)) {
        Y.applyUpdate(other, update);
      }
      expect({ seed, text: textOf(other) }).toEqual({ seed, text: textOf(gateway) });
    }
  });

  test('a writer who goes offline and comes back merges without losing words', () => {
    for (let seed = 1; seed <= 50; seed++) {
      const rand = seeded(seed * 7919);
      const online = new Y.Doc();
      const offline = new Y.Doc();
      Y.applyUpdate(offline, Y.encodeStateAsUpdate(online));
      for (let step = 0; step < 30; step++) edit(rand() < 0.5 ? online : offline, rand);
      const mark = `seed${seed}`;
      offline.getText('content').insert(0, mark);

      Y.applyUpdate(online, Y.encodeStateAsUpdate(offline, Y.encodeStateVector(online)));
      Y.applyUpdate(offline, Y.encodeStateAsUpdate(online, Y.encodeStateVector(offline)));

      expect(textOf(online)).toBe(textOf(offline));
      expect(textOf(online)).toContain(mark);
    }
  });
});
