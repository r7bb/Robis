'use client';

import { CaretLeftIcon, CaretRightIcon } from '@phosphor-icons/react';
import {
  type KeyboardEvent,
  type PointerEvent,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react';
import { dayLine } from '../../lib/i18n/format.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { localInputValue } from '../chat/schedule-times.ts';
import {
  type ChangeDay,
  changeStops,
  fractionOf,
  momentAt,
  type Span,
  stepFrom,
  tickLayout,
} from './rewind-model.ts';
import { momentLine } from './rewind-words.ts';

/** A step by key or button waits this long for the next before the board is read. */
const KEY_SETTLE_MS = 400;
/** A typed date and time waits a little longer: it is often changed a part at a time. */
const PICK_SETTLE_MS = 700;
/** Page Up and Page Down move a tenth of the track. */
const PAGE_FRACTION = 0.1;

/** The id the handle carries, so opening Rewind can put focus on it. */
const REWIND_HANDLE = 'data-rewind-handle';

/** How many frames to wait for a control to show before giving up on focusing it. */
const FOCUS_FRAMES = 120;

/** Focus what `find` finds once it is on the page, trying a frame at a time for a while. */
export function focusWhenShown(find: () => HTMLElement | null, frames = FOCUS_FRAMES) {
  const found = find();
  if (found) {
    found.focus({ preventScroll: true });
    return;
  }
  if (frames > 0) requestAnimationFrame(() => focusWhenShown(find, frames - 1));
}

/** The handle on a wide screen, the date and time on a phone: whichever is shown. */
export const timelineControl = () =>
  [...document.querySelectorAll<HTMLElement>(`[${REWIND_HANDLE}], input[name="rewind-at"]`)].find(
    (el) => el.getClientRects().length > 0,
  ) ?? null;

const STEP_BUTTON =
  'inline-flex size-7 shrink-0 items-center justify-center rounded-md text-muted transition-colors hover:bg-raised hover:text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent';
const PHONE_BUTTON =
  'inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-full border border-line bg-raised px-3 text-sm text-content shadow-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft disabled:cursor-not-allowed disabled:opacity-50';

/**
 * Rewind's timeline (R5): a slim track under the board's name with a tick
 * for each day that had changes and a handle to drag, the arrow keys
 * stepping from change to change; on a phone, a date and time picker with
 * Previous change and Next change. The moment moves on screen at once; the
 * board is read once the handle is let go, or the keys or the picker have
 * settled, so a drag is one request, not one per pixel.
 */
export function RewindTimeline({
  at,
  span,
  days,
  stops: exactStops,
  onMove,
}: {
  /** The moment the board shows, as time. */
  at: number;
  span: Span;
  days: readonly ChangeDay[];
  /**
   * Where Previous and Next change go, when each change is known to the
   * moment (a document's versions); by default, the close of each day
   * with changes, as the board counts them.
   */
  stops?: readonly number[];
  /** Read the board at this moment. */
  onMove: (at: number) => void;
}) {
  const { t } = useT();
  const [shown, setShown] = useState(at);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => setShown(at), [at]);
  useEffect(() => () => clearTimeout(timer.current), []);

  const stops = useMemo(() => exactStops ?? changeStops(days, span), [exactStops, days, span]);
  // Exact stops are stepped to exactly: two versions can be a moment apart.
  const slack = exactStops ? 0 : undefined;
  const settle = useCallback(
    (next: number, waitMs: number) => {
      setShown(next);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => onMove(next), waitMs);
    },
    [onMove],
  );
  const step = (direction: -1 | 1) => {
    const next = stepFrom(stops, shown, direction, slack);
    if (next !== null) settle(next, KEY_SETTLE_MS);
  };
  const before = stepFrom(stops, shown, -1, slack) !== null;
  const after = stepFrom(stops, shown, 1, slack) !== null;

  return (
    <div className="mt-3">
      <Track
        span={span}
        days={days}
        shown={shown}
        onShow={setShown}
        onSettle={settle}
        onStep={step}
        stops={stops}
        slack={slack}
      />
      <div className="md:hidden">
        <PhonePicker span={span} shown={shown} onPick={(next) => settle(next, PICK_SETTLE_MS)} />
      </div>
      <div className="mt-2 flex gap-2 md:hidden">
        <button type="button" onClick={() => step(-1)} disabled={!before} className={PHONE_BUTTON}>
          <CaretLeftIcon aria-hidden="true" size={14} weight="bold" />
          {t('rewind.previous')}
        </button>
        <button type="button" onClick={() => step(1)} disabled={!after} className={PHONE_BUTTON}>
          {t('rewind.next')}
          <CaretRightIcon aria-hidden="true" size={14} weight="bold" />
        </button>
      </div>
    </div>
  );
}

/** The desktop track: Previous change, the ticks and the handle, Next change, and the moment in words. */
function Track({
  span,
  days,
  shown,
  stops,
  slack,
  onShow,
  onSettle,
  onStep,
}: {
  span: Span;
  days: readonly ChangeDay[];
  shown: number;
  stops: readonly number[];
  /** How far from a stop still counts as at it (`stepFrom`). */
  slack: number | undefined;
  /** The handle moved while it is held: shown, not yet read. */
  onShow: (at: number) => void;
  onSettle: (at: number, waitMs: number) => void;
  onStep: (direction: -1 | 1) => void;
}) {
  const { t, plural } = useT();
  const hintId = useId();
  const rail = useRef<HTMLDivElement>(null);
  const [held, setHeld] = useState(false);
  const ticks = useMemo(() => tickLayout(days, span), [days, span]);
  const placeOf = (clientX: number) => {
    const box = rail.current?.getBoundingClientRect();
    if (!box || box.width === 0) return shown;
    return momentAt((clientX - box.left) / box.width, span);
  };
  const press = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    setHeld(true);
    onShow(placeOf(event.clientX));
    rail.current?.querySelector<HTMLElement>(`[${REWIND_HANDLE}]`)?.focus({ preventScroll: true });
  };
  const drag = (event: PointerEvent<HTMLDivElement>) => {
    if (held) onShow(placeOf(event.clientX));
  };
  const letGo = (event: PointerEvent<HTMLDivElement>) => {
    if (!held) return;
    setHeld(false);
    onSettle(placeOf(event.clientX), 0);
  };
  const onKey = (event: KeyboardEvent<HTMLDivElement>) => {
    const jump: Record<string, () => void> = {
      ArrowLeft: () => onStep(-1),
      ArrowDown: () => onStep(-1),
      ArrowRight: () => onStep(1),
      ArrowUp: () => onStep(1),
      Home: () => onSettle(stops[0] ?? span.from, KEY_SETTLE_MS),
      End: () => onSettle(span.to, KEY_SETTLE_MS),
      PageUp: () =>
        onSettle(momentAt(fractionOf(shown, span) + PAGE_FRACTION, span), KEY_SETTLE_MS),
      PageDown: () =>
        onSettle(momentAt(fractionOf(shown, span) - PAGE_FRACTION, span), KEY_SETTLE_MS),
    };
    const act = jump[event.key];
    if (!act) return;
    event.preventDefault();
    act();
  };
  const left = `${fractionOf(shown, span) * 100}%`;
  const said = momentLine(shown);
  const before = stepFrom(stops, shown, -1, slack) !== null;
  const after = stepFrom(stops, shown, 1, slack) !== null;

  return (
    <div className="hidden items-center gap-2 md:flex">
      <button
        type="button"
        onClick={() => onStep(-1)}
        disabled={!before}
        aria-label={t('rewind.previous')}
        title={t('rewind.previous')}
        className={STEP_BUTTON}
      >
        <CaretLeftIcon aria-hidden="true" size={14} weight="bold" />
      </button>
      <div className="min-w-0 flex-1">
        {/* The whole rail takes the pointer, so a press anywhere on it moves the handle there. */}
        <div
          ref={rail}
          data-rewind-track=""
          onPointerDown={press}
          onPointerMove={drag}
          onPointerUp={letGo}
          onPointerCancel={letGo}
          className="relative h-8 cursor-pointer touch-none select-none"
        >
          <div
            aria-hidden="true"
            className="absolute inset-x-0 top-1/2 h-px -translate-y-1/2 bg-line"
          />
          {ticks.map((tick) => (
            <span
              key={tick.day}
              aria-hidden="true"
              title={plural('rewind.tick', tick.count, {
                day: dayLine(tick.day),
                count: tick.count,
              })}
              className="absolute bottom-1/2 w-0.5 -translate-x-1/2 rounded-full bg-muted/70"
              style={{
                left: `${tick.left * 100}%`,
                height: `${Math.round(4 + tick.weight * 10)}px`,
              }}
            />
          ))}
          <div
            role="slider"
            tabIndex={0}
            {...{ [REWIND_HANDLE]: '' }}
            aria-label={t('rewind.handle')}
            aria-valuemin={span.from}
            aria-valuemax={span.to}
            aria-valuenow={shown}
            aria-valuetext={said}
            aria-describedby={hintId}
            onKeyDown={onKey}
            style={{ left }}
            className={`absolute top-1/2 flex size-6 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft ${
              held ? '' : 'motion-safe:transition-[left] motion-safe:duration-[var(--micro)]'
            }`}
          >
            <span
              aria-hidden="true"
              className="size-3.5 rounded-full border-2 border-surface bg-content shadow-card"
            />
          </div>
        </div>
        <div aria-hidden="true" className="flex justify-between text-[0.6875rem] text-faint">
          <span>{t('rewind.start')}</span>
          <span>{t('rewind.now')}</span>
        </div>
        <p id={hintId} className="sr-only">
          {t('rewind.hint')}
        </p>
      </div>
      <button
        type="button"
        onClick={() => onStep(1)}
        disabled={!after}
        aria-label={t('rewind.next')}
        title={t('rewind.next')}
        className={STEP_BUTTON}
      >
        <CaretRightIcon aria-hidden="true" size={14} weight="bold" />
      </button>
      <span
        aria-hidden="true"
        className="min-w-[11rem] shrink-0 text-right text-xs tabular-nums text-muted"
      >
        {said}
      </span>
    </div>
  );
}

/** On a phone: the moment as a date and time to pick, on the reader's clock. */
function PhonePicker({
  span,
  shown,
  onPick,
}: {
  span: Span;
  shown: number;
  onPick: (at: number) => void;
}) {
  const { t } = useT();
  const [typed, setTyped] = useState(() => localInputValue(new Date(shown)));
  useEffect(() => setTyped(localInputValue(new Date(shown))), [shown]);
  return (
    <label className="flex w-full flex-col gap-1 text-xs text-faint">
      {t('rewind.pick')}
      <input
        type="datetime-local"
        name="rewind-at"
        value={typed}
        min={localInputValue(new Date(span.from))}
        max={localInputValue(new Date(span.to))}
        onChange={(event) => {
          setTyped(event.target.value);
          const picked = new Date(event.target.value).getTime();
          if (!Number.isNaN(picked)) onPick(Math.min(span.to, Math.max(span.from, picked)));
        }}
        className="block min-h-11 w-full rounded-md border border-line bg-surface px-3 text-base text-content focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
      />
    </label>
  );
}
