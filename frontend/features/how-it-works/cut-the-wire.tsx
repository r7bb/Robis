'use client';

import { diffEdit } from '@robis/shared';
import {
  type ChangeEvent,
  type RefObject,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { SyncPair } from '../landing/sync-pair.ts';
import { useReducedMotion } from '../landing/use-scroll.ts';
import {
  arrived,
  CUT_MESSAGE,
  followText,
  mergeReceipt,
  miaPhrase,
  WIRE_SEED,
  wireStatus,
} from './wire-model.ts';
import { WirePane, WireSwitch } from './wire-parts.tsx';
import './how-it-works.css';

/**
 * Cut the wire: the page's one claim about sync, made by the visitor.
 *
 * Two copies of one card, yours and Mia's, are two real Yjs documents
 * (`SyncPair`). The switch decides whether updates cross between them. Cut
 * it, type, and the changes queue on each side; join it again and the
 * missing updates are exchanged by state vector, the way a client catching
 * up after a train tunnel does. Mia is a script that types a phrase when
 * the wire is cut, or when asked; nothing leaves the tab.
 */

const KEY_MS = 70;
/** A beat between cutting the wire and Mia starting, so the cut reads first. */
const MIA_DELAY_MS = 900;
const FLASH_MS = 1200;
const TITLE_MAX = 160;

type Merge = { count: number; receipt: string[]; miaGot: { from: number; to: number } | null };

export function CutTheWire({ sectionRef }: { sectionRef?: RefObject<HTMLElement | null> }) {
  const reduced = useReducedMotion();
  const [pair, setPair] = useState(() => new SyncPair(WIRE_SEED));
  const [, setVersion] = useState(0);
  const [merge, setMerge] = useState<Merge | null>(null);
  const [flash, setFlash] = useState(false);
  const [sparks, setSparks] = useState({ right: 0, left: 0 });
  const [miaTyping, setMiaTyping] = useState(false);
  const [miaCaret, setMiaCaret] = useState(WIRE_SEED.length);
  const [said, setSaid] = useState('');

  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const turn = useRef(0);
  // A ref as well as state: a turn scheduled from an earlier render must
  // still see that she is already typing.
  const typingNow = useRef(false);

  useEffect(() => pair.subscribe(() => setVersion((v) => v + 1)), [pair]);
  useEffect(() => () => clearAll(timers.current), []);

  const online = pair.isOnline();
  const you = pair.text('you');
  const mia = pair.text('mia');

  const later = useCallback((run: () => void, ms: number) => {
    timers.current.push(setTimeout(run, ms));
  }, []);

  /** Mia types her next phrase on the end of her copy, a letter at a time. */
  const miaTypes = useCallback(() => {
    if (typingNow.current) return;
    const phrase = miaPhrase(turn.current);
    turn.current += 1;

    if (reduced) {
      const text = pair.text('mia');
      pair.edit('mia', text + phrase);
      setMiaCaret(text.length + phrase.length);
      if (pair.isOnline()) setSparks((s) => ({ ...s, left: s.left + 1 }));
      return;
    }

    typingNow.current = true;
    setMiaTyping(true);
    let caret = pair.text('mia').length;
    let seen = pair.text('mia');
    let typed = 0;

    const tick = () => {
      // Your letters may have arrived in front of her caret since the last one.
      const now = pair.text('mia');
      caret = followText(seen, now, caret);
      const next = now.slice(0, caret) + phrase.charAt(typed) + now.slice(caret);
      pair.edit('mia', next);
      caret += 1;
      typed += 1;
      seen = pair.text('mia');
      setMiaCaret(caret);
      setMerge(retireMark);
      if (pair.isOnline()) setSparks((s) => ({ ...s, left: s.left + 1 }));
      if (typed < phrase.length) {
        later(tick, KEY_MS);
        return;
      }
      typingNow.current = false;
      setMiaTyping(false);
    };
    later(tick, KEY_MS);
  }, [later, pair, reduced]);

  const toggle = () => {
    if (online) {
      pair.setOnline(false);
      setMerge(null);
      setSaid(CUT_MESSAGE);
      later(miaTypes, MIA_DELAY_MS);
      return;
    }

    const before = { you: pair.text('you'), mia: pair.text('mia') };
    const { merged } = pair.setOnline(true);
    const after = { you: pair.text('you'), mia: pair.text('mia') };
    const toMia = before.mia === after.mia ? null : diffEdit(before.mia, after.mia);

    setMiaCaret((caret) => followText(before.mia, after.mia, caret));
    setMerge({
      count: merged,
      receipt: mergeReceipt(arrived(before.mia, after.mia), arrived(before.you, after.you)),
      miaGot: toMia ? { from: toMia.from, to: toMia.from + toMia.insert.length } : null,
    });
    setSaid(wireStatus({ online: true, you: 0, mia: 0, merged }));
    setFlash(true);
    later(() => setFlash(false), FLASH_MS);
  };

  const onType = (event: ChangeEvent<HTMLTextAreaElement>) => {
    const next = event.target.value.slice(0, TITLE_MAX);
    const before = pair.text('mia');
    pair.edit('you', next);
    if (pair.isOnline()) {
      setMiaCaret((caret) => followText(before, pair.text('mia'), caret));
      setSparks((s) => ({ ...s, right: s.right + 1 }));
    }
    setMerge(retireMark);
  };

  const reset = () => {
    clearAll(timers.current);
    timers.current = [];
    turn.current = 0;
    typingNow.current = false;
    setPair(new SyncPair(WIRE_SEED));
    setMerge(null);
    setFlash(false);
    setMiaTyping(false);
    setMiaCaret(WIRE_SEED.length);
    setSaid('Started again. Both copies read the same and the wire is joined.');
  };

  return (
    <section
      ref={sectionRef}
      id="cut-the-wire"
      aria-labelledby="wire-title"
      data-on-dark=""
      data-hiw-sheet=""
      className="relative isolate overflow-hidden rounded-[2rem] bg-surface-deep text-content"
    >
      <div className="mx-auto max-w-[1400px] px-[clamp(1.25rem,4vw,3.5rem)] py-[clamp(4rem,11vh,7.5rem)]">
        <div className="grid gap-6 lg:grid-cols-12 lg:items-end">
          <h2
            id="wire-title"
            className="text-[clamp(2.6rem,7vw,6rem)] font-semibold leading-[0.95] tracking-[-0.05em] lg:col-span-6"
          >
            Cut the wire
          </h2>
          <p className="max-w-[46ch] text-pretty text-[clamp(1.02rem,1.3vw,1.2rem)] leading-relaxed text-muted lg:col-span-6 lg:justify-self-end">
            Every change lands in your browser first and crosses when the network allows. Try it:
            edit your copy of the card, cut the network, keep going while Mia does the same, then
            join it again.
          </p>
        </div>

        <div
          data-online={online}
          className="mt-[clamp(2.5rem,7vh,4.5rem)] grid items-center gap-0 lg:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]"
        >
          <WirePane
            who="You"
            tint="lime"
            pending={pair.pending('you')}
            online={online}
            flash={flash}
          >
            <label htmlFor="wire-you" className="sr-only">
              Your copy of the card title
            </label>
            <textarea
              id="wire-you"
              value={you}
              onChange={onType}
              rows={3}
              maxLength={TITLE_MAX}
              spellCheck={false}
              className="block w-full resize-none rounded-lg bg-transparent text-[clamp(1.1rem,1.6vw,1.35rem)] font-medium leading-snug tracking-[-0.01em] text-content outline-none"
            />
            <CaretKeeper value={you} id="wire-you" />
          </WirePane>

          <WireSwitch online={online} onToggle={toggle} sparks={sparks} />

          <WirePane
            who="Mia"
            note="simulated"
            tint="sky"
            pending={pair.pending('mia')}
            online={online}
            flash={flash}
          >
            <MiaText text={mia} caret={miaCaret} typing={miaTyping} got={merge?.miaGot ?? null} />
          </WirePane>
        </div>

        <div className="mt-8 grid gap-6 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-start">
          <div className="min-h-[4.5rem]">
            <p className="text-base font-medium text-content">
              {wireStatus({
                online,
                you: pair.pending('you'),
                mia: pair.pending('mia'),
                merged: merge?.count ?? null,
              })}
            </p>
            {merge ? (
              <ul className="mt-2 space-y-1 text-sm text-muted">
                {merge.receipt.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            ) : null}
            {/* Read out on a cut, a merge or a restart, not on every letter. */}
            <p className="sr-only" aria-live="polite">
              {[said, ...(merge?.receipt ?? [])].join(' ')}
            </p>
          </div>

          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={miaTypes}
              // Not \`disabled\`: that would drop keyboard focus from the button mid-press.
              aria-disabled={miaTyping}
              className="rounded-full border border-line px-5 py-2.5 text-sm font-medium text-content transition-colors duration-[var(--micro)] ease-[var(--ease)] hover:border-content/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent aria-disabled:opacity-50"
            >
              {miaTyping ? 'Mia is typing' : 'Let Mia type'}
            </button>
            <button
              type="button"
              onClick={reset}
              className="rounded-full border border-line px-5 py-2.5 text-sm font-medium text-content transition-colors duration-[var(--micro)] ease-[var(--ease)] hover:border-content/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              Start again
            </button>
          </div>
        </div>

        <p className="mt-10 max-w-[70ch] border-t border-line pt-6 text-sm leading-relaxed text-faint">
          This runs in the page. Each copy is a real Yjs document, the same CRDT library Robis uses
          for documents, and the switch only decides whether updates cross between them. Mia is
          simulated, and nothing you type here leaves this tab.
        </p>
      </div>
    </section>
  );
}

/**
 * Keeps your caret where it was when Mia's letters arrive while you type.
 * React puts a controlled field's caret at the end whenever its value is
 * set from outside, so the last known selection is remembered and moved
 * over the text that arrived.
 */
function CaretKeeper({ value, id }: { value: string; id: string }) {
  const last = useRef({ value, start: value.length, end: value.length });

  useEffect(() => {
    const field = document.getElementById(id);
    if (!(field instanceof HTMLTextAreaElement)) return;
    const remember = () => {
      last.current = {
        value: field.value,
        start: field.selectionStart,
        end: field.selectionEnd,
      };
    };
    const events = ['select', 'keyup', 'input', 'pointerup', 'focus'] as const;
    for (const name of events) field.addEventListener(name, remember);
    return () => {
      for (const name of events) field.removeEventListener(name, remember);
    };
  }, [id]);

  useLayoutEffect(() => {
    const field = document.getElementById(id);
    const before = last.current;
    if (!(field instanceof HTMLTextAreaElement) || before.value === value) return;
    const start = followText(before.value, value, before.start);
    const end = followText(before.value, value, before.end);
    if (document.activeElement === field) field.setSelectionRange(start, end);
    last.current = { value, start, end };
  }, [id, value]);

  return null;
}

/** Mia's copy, with her caret while she types and what you sent marked after a merge. */
function MiaText({
  text,
  caret,
  typing,
  got,
}: {
  text: string;
  caret: number;
  typing: boolean;
  got: { from: number; to: number } | null;
}) {
  const at = Math.max(0, Math.min(caret, text.length));
  const body = got ? (
    <>
      {text.slice(0, got.from)}
      <mark className="rounded bg-tint-lime px-0.5 text-tint-lime-ink">
        {text.slice(got.from, got.to)}
      </mark>
      {text.slice(got.to)}
    </>
  ) : typing ? (
    <>
      {text.slice(0, at)}
      <span
        aria-hidden="true"
        className="relative inline-block h-[1.1em] w-0 align-[-0.15em] after:absolute after:inset-y-0 after:-left-px after:w-[2px] after:rounded-full after:bg-tint-sky-ink"
      />
      {text.slice(at)}
    </>
  ) : (
    text
  );

  return (
    <p className="min-h-[calc(3*1.375em)] whitespace-pre-wrap break-words text-[clamp(1.1rem,1.6vw,1.35rem)] font-medium leading-snug tracking-[-0.01em] text-content">
      <span className="sr-only">Mia's copy: </span>
      {body}
    </p>
  );
}

/**
 * A new edit retires the last merge's highlight: once the text has moved
 * on, the marked range no longer shows what arrived, only some letters.
 */
function retireMark(last: Merge | null): Merge | null {
  return last?.miaGot ? { ...last, miaGot: null } : last;
}

function clearAll(list: ReturnType<typeof setTimeout>[]) {
  for (const timer of list) clearTimeout(timer);
}
