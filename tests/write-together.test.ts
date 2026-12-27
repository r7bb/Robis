import { describe, expect, test } from 'bun:test';
import { NOTES_KEPT, SAMPLE_DOCUMENTS } from '@robis/scripts/demo/doc-content.ts';
import {
  caretIndex,
  type LineCaret,
  startLine,
  typeAt,
} from '@robis/scripts/demo/write-together.ts';
import * as Y from 'yjs';

/**
 * Two teammates typing into one document at once (demo:day's writing
 * together), as two replicas whose edits cross on the wire: each types a
 * character, then what each sent reaches the other only a few keystrokes
 * later, as over a socket. Both lines must arrive whole, in both replicas,
 * whichever replica's edits win a tie and however late the second starts.
 */

const PLAN = SAMPLE_DOCUMENTS[0]!;
const FIRST = '- Plan a rollback if sign-ups drop after the release.';
const SECOND = '- Book a quiet hour on launch day to watch the dashboards.';

/** A replica whose outgoing edits wait in a queue until the wire delivers them. */
type Replica = { doc: Y.Doc; text: Y.Text; outbox: Uint8Array[] };

function replica(clientID: number, state: Uint8Array): Replica {
  const doc = new Y.Doc();
  doc.clientID = clientID;
  Y.applyUpdate(doc, state, 'remote');
  const outbox: Uint8Array[] = [];
  doc.on('update', (update: Uint8Array, origin: unknown) => {
    if (origin !== 'remote') outbox.push(update);
  });
  return { doc, text: doc.getText('content'), outbox };
}

function deliver(from: Replica, to: Replica) {
  for (const update of from.outbox.splice(0)) Y.applyUpdate(to.doc, update, 'remote');
}

/** Notes written on earlier days. */
const earlier = (count: number) =>
  Array.from({ length: count }, (_, i) => `- Earlier note ${i + 1}.`);

/** The document as both open it: the opening, and `notes` notes already written. */
function opened(notes: number): Uint8Array {
  const doc = new Y.Doc();
  const written = earlier(notes).map((line) => `${line}\n`);
  doc.getText('content').insert(0, PLAN.opening + written.join(''));
  return Y.encodeStateAsUpdate(doc);
}

/** One writer typing one line, a character at a time. */
class Typist {
  private caret: LineCaret | null = null;
  private typed = 0;
  constructor(
    readonly replica: Replica,
    private readonly line: string,
  ) {}

  get done() {
    return this.caret !== null && this.typed === this.line.length;
  }

  step() {
    const { text } = this.replica;
    if (!this.caret) {
      this.caret = startLine(text);
      return;
    }
    typeAt(text, this.caret, this.line[this.typed]!);
    this.typed += 1;
    // The caret others see sits right after what this writer has typed.
    const at = caretIndex(text, this.caret);
    expect(text.toString().slice(at - this.typed, at)).toBe(this.line.slice(0, this.typed));
  }
}

type Case = { ids: [number, number]; lag: number; head: number; notes: number };

function writeTogether({ ids, lag, head, notes }: Case) {
  const state = opened(notes);
  const a = replica(ids[0], state);
  const b = replica(ids[1], state);
  const first = new Typist(a, FIRST);
  const second = new Typist(b, SECOND);
  for (let tick = 0; !(first.done && second.done); tick += 1) {
    if (!first.done) first.step();
    // The second starts a moment after the first, as people do.
    if (tick >= head && !second.done) second.step();
    if (tick % lag === lag - 1) {
      deliver(a, b);
      deliver(b, a);
    }
  }
  deliver(a, b);
  deliver(b, a);
  return [a.text.toString(), b.text.toString()] as const;
}

const cases: Case[] = [];
for (const ids of [
  [1, 2],
  [2, 1],
] as [number, number][]) {
  for (const lag of [1, 2, 3, 5]) {
    for (const head of [0, 1, 4, 12]) {
      for (const notes of [2, NOTES_KEPT]) cases.push({ ids, lag, head, notes });
    }
  }
}

describe('writing together in one document', () => {
  test.each(cases)('both lines arrive whole: %o', (shape) => {
    const [mine, theirs] = writeTogether(shape);
    // Both replicas agree.
    expect(theirs).toBe(mine);
    const lines = mine.split('\n');
    expect(lines).toContain(FIRST);
    expect(lines).toContain(SECOND);
    // Every line is one that was meant: the opening's, a note's or one just typed.
    const meant = new Set([...PLAN.opening.split('\n'), ...earlier(shape.notes), FIRST, SECOND]);
    for (const line of lines) expect(meant.has(line)).toBe(true);
    // The two new lines are the last notes, and the document still keeps about a page of them.
    expect(lines.at(-1)).toBe('');
    expect(new Set(lines.slice(-3, -1))).toEqual(new Set([FIRST, SECOND]));
    const notes = lines.filter((line) => line.startsWith('- '));
    expect(notes.length).toBeLessThanOrEqual(NOTES_KEPT + 1);
  });

  test('a line starts on its own line, in an empty text or after one with no line end', () => {
    for (const [before, after] of [
      ['', '- One.\n'],
      ['Notes', 'Notes\n- One.\n'],
      ['Notes\n', 'Notes\n- One.\n'],
    ]) {
      const text = new Y.Doc().getText('content');
      text.insert(0, before!);
      const caret = startLine(text);
      typeAt(text, caret, '- On');
      typeAt(text, caret, 'e.');
      expect(text.toString()).toBe(after!);
      expect(caretIndex(text, caret)).toBe(after!.length - 1);
    }
  });
});
