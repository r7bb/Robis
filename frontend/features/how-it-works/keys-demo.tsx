'use client';

import { MagnifyingGlassIcon } from '@phosphor-icons/react';
import { type KeyboardEvent, useEffect, useState } from 'react';
import { ChapterTitle } from '../landing/chapter.tsx';
import {
  type DemoCard,
  KEYS_START,
  keyFromEvent,
  LEGEND,
  type LegendId,
  PRIORITY_NAMES,
  type Priority,
  press,
  pressLegend,
} from './keys-model.ts';

/**
 * A small board that answers the real board's keys.
 *
 * It listens only while it has focus, so the page's own keys (Tab, Space
 * to scroll, the browser's shortcuts) are never taken. Each press lights
 * its key in the legend and is said in a polite live region. The legend
 * entries are buttons too, so a phone, which has no keyboard to press,
 * can play the same keys by tapping.
 */

/** How long a key stays lit after a press. */
const LIT_MS = 260;

const PRIORITY_TINT: Record<Exclude<Priority, 0>, string> = {
  1: 'bg-tint-coral text-tint-coral-ink',
  2: 'bg-tint-amber text-tint-amber-ink',
  3: 'bg-tint-sky text-tint-sky-ink',
  4: 'bg-tint-sage text-tint-sage-ink',
};

export function KeysDemo() {
  const [state, setState] = useState(KEYS_START);
  const [lit, setLit] = useState<LegendId | null>(null);
  const [focused, setFocused] = useState(false);
  const [mod, setMod] = useState('⌘');

  // The modifier as this machine names it. After mount, so the server and
  // the first render agree.
  useEffect(() => {
    if (!/Mac|iPhone|iPad|iPod/.test(navigator.userAgent)) setMod('Ctrl');
  }, []);

  useEffect(() => {
    if (state.presses === 0) return;
    setLit(state.lit);
    const timer = setTimeout(() => setLit(null), LIT_MS);
    return () => clearTimeout(timer);
  }, [state.presses, state.lit]);

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const key = keyFromEvent(event);
    if (!key) return;
    const next = press(state, key);
    if (next === state) return;
    event.preventDefault();
    setState(next);
  };

  return (
    <section id="try-the-keys" className="mx-auto max-w-[1400px] px-[clamp(1rem,3vw,2.5rem)]">
      <div className="grid gap-[clamp(2.5rem,5vw,5rem)] border-t border-line py-[clamp(4.5rem,12vh,8rem)] lg:grid-cols-12">
        <div className="lg:col-span-5">
          <ChapterTitle aside="Everything has a key, and the keys are the same on every board. These six are enough for most of a day.">
            Try the keys
          </ChapterTitle>
          <p id="keys-help" className="mt-6 max-w-[44ch] text-sm leading-relaxed text-faint">
            Click the board or move to it with Tab, then press C, J, K, P then 1, slash, or {mod} K.
            On a phone, tap the keys below it.
          </p>
        </div>

        <div className="lg:col-span-7">
          <div
            // A screen reader in browse mode keeps single letters for itself;
            // an application hands them to the board, as the whiteboard does.
            role="application"
            aria-roledescription="practice board"
            // biome-ignore lint/a11y/noNoninteractiveTabindex: role=application is a focusable widget that takes its own keys
            tabIndex={0}
            aria-label="Practice board"
            aria-describedby="keys-help"
            onKeyDown={onKeyDown}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            className="relative rounded-[1.75rem] border border-line bg-raised p-[clamp(1rem,2.4vw,1.5rem)] outline-none transition-shadow duration-[var(--micro)] ease-[var(--ease)] focus-visible:ring-2 focus-visible:ring-content focus-visible:ring-offset-4 focus-visible:ring-offset-surface"
          >
            <div className="flex items-center justify-between gap-3 text-sm">
              <span className="font-medium text-content">To do</span>
              <span className="flex items-center gap-2 text-muted">
                <span
                  aria-hidden="true"
                  className={`size-2 rounded-full ${focused ? 'bg-tint-lime ring-1 ring-content/30' : 'bg-line'}`}
                />
                {focused ? 'Listening for keys' : 'Focus here to use the keys'}
              </span>
            </div>

            <ul className="mt-4 grid gap-2">
              {state.cards.map((card, index) => (
                <Card key={card.key} card={card} selected={index === state.selected} />
              ))}
            </ul>

            {state.choosingPriority ? (
              <p className="mt-3 rounded-xl border border-line bg-surface px-4 py-2.5 text-sm text-content">
                Priority: 1 urgent, 2 high, 3 medium, 4 low, 0 none
              </p>
            ) : null}

            {state.paletteOpen ? <Palette /> : null}

            <p className="mt-4 min-h-[2.75em] text-sm text-muted">
              {state.said || 'Nothing pressed yet.'}
            </p>
            <p className="sr-only" aria-live="polite">
              {state.said}
            </p>
          </div>

          <ul className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-3">
            {LEGEND.map((entry) => (
              <li key={entry.id}>
                <button
                  type="button"
                  onClick={() => setState((current) => pressLegend(current, entry.id))}
                  className="flex w-full items-center gap-3 rounded-2xl border border-line bg-surface px-3 py-2.5 text-left text-sm text-content transition-colors duration-[var(--micro)] ease-[var(--ease)] hover:bg-raised focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-content"
                >
                  <span className="flex gap-1">
                    {entry.keys.map((key, index) => (
                      <kbd
                        // biome-ignore lint/suspicious/noArrayIndexKey: the keys of a chord are fixed and positional.
                        key={index}
                        data-keycap=""
                        data-lit={lit === entry.id}
                        className={`grid h-8 min-w-8 place-items-center rounded-lg border border-line px-2 font-sans text-sm font-semibold ${
                          lit === entry.id
                            ? 'bg-tint-lime text-tint-lime-ink'
                            : 'bg-raised text-content'
                        }`}
                      >
                        {key === 'mod' ? mod : key}
                      </kbd>
                    ))}
                  </span>
                  <span>{entry.does}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}

function Card({ card, selected }: { card: DemoCard; selected: boolean }) {
  const priority = card.priority;
  return (
    <li
      data-demo-card=""
      data-selected={selected}
      className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 ${
        selected ? 'border-content bg-surface ring-1 ring-content' : 'border-line bg-surface'
      }`}
    >
      <span className="min-w-0">
        <span className="block font-mono text-xs text-faint">{card.key}</span>
        <span className="block truncate text-base text-content">{card.title}</span>
      </span>
      {priority === 0 ? null : (
        <span
          className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${PRIORITY_TINT[priority]}`}
        >
          {PRIORITY_NAMES[priority]}
        </span>
      )}
      {selected ? <span className="sr-only">(selected)</span> : null}
    </li>
  );
}

/** The palette, drawn over the board. Esc, or the key that opened it, puts it away. */
function Palette() {
  return (
    <div className="absolute inset-x-3 top-12 z-10 rounded-2xl border border-line bg-surface p-2 shadow-[0_30px_60px_-30px_rgb(20_20_20/0.5)] sm:inset-x-8">
      <p className="flex items-center gap-2 border-b border-line px-3 py-3 text-base text-muted">
        <MagnifyingGlassIcon aria-hidden="true" className="size-4" />
        Search or run a command
      </p>
      <ul className="grid gap-0.5 p-1 text-sm text-content">
        <li className="rounded-lg bg-raised px-3 py-2">New issue</li>
        <li className="px-3 py-2">Go to the calendar</li>
        <li className="px-3 py-2">Filter by label</li>
      </ul>
      <p className="px-4 pb-2 text-xs text-faint">Esc closes it</p>
    </div>
  );
}
