'use client';

import { contracts } from '@robis/shared';
import { useQuery } from '@tanstack/react-query';
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { call } from '../../lib/api.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import type { Locale } from '../../lib/i18n/locales.ts';
import type { MessageKey } from '../../lib/i18n/messages/en.ts';
import { useModalDialog } from '../../lib/use-modal-dialog.ts';
import { useReducedMotion } from '../../lib/use-reduced-motion.ts';
import { useTimeZone } from '../../lib/use-time-zone.ts';
import { workspaceQuery } from '../../lib/workspace-query.ts';
import { saveYearPicture } from './year-picture.ts';
import { reviewYear, type Slide, slidesFor, yearStats, yearTitle } from './year-review-model.ts';
import { CountUp, SlideBody, slideBackground } from './year-slides.tsx';

/** How long each slide shows before the next, unless paused. */
const SLIDE_MS = 6500;

const ROUND =
  'rounded-full border border-white/20 bg-white/10 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70 active:scale-[0.98]';

/** The button on your own profile that opens your year. */
export function YearReviewButton({ workspaceId }: { workspaceId: string }) {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  // Opened from the palette (Your year in review): the address asks for it.
  useEffect(() => {
    if (window.location.hash !== '#year') return;
    setOpen(true);
    history.replaceState(null, '', window.location.pathname + window.location.search);
  }, []);
  const year = reviewYear(new Date());
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="mb-1 rounded-md border border-line bg-raised px-3 py-1.5 text-sm text-content transition-colors hover:bg-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
      >
        {t('yearReview.yours', { year: String(year) })}
      </button>
      {open ? (
        <YearReview workspaceId={workspaceId} year={year} onClose={() => setOpen(false)} />
      ) : null}
    </>
  );
}

/**
 * Your year here as a few slides, like stories: the days you showed up,
 * the work you finished, what you had to say and your busiest month, then
 * all of it on one card you can save as a picture. Taps or arrows move
 * on and back, Space pauses, Escape closes; without motion the slides
 * wait for you instead of moving on by themselves.
 */
function YearReview({
  workspaceId,
  year,
  onClose: closeNow,
}: {
  workspaceId: string;
  year: number;
  onClose: () => void;
}) {
  const { t } = useT();
  const tz = useTimeZone();
  const answer = useQuery({
    queryKey: ['my-year', workspaceId, year, tz],
    queryFn: () =>
      call(contracts['profiles.myYear'], { params: { workspaceId }, query: { year, tz } }),
  });
  const workspace = useQuery({
    ...workspaceQuery(workspaceId),
  });
  const { leave: onClose, dialogProps } = useModalDialog(closeNow);
  const titleId = useId();

  return (
    <dialog
      {...dialogProps}
      aria-labelledby={titleId}
      className="story-viewer m-0 h-dvh max-h-none w-full max-w-none bg-transparent p-0 text-white backdrop:bg-black/90 backdrop:backdrop-blur-sm"
    >
      <h2 id={titleId} className="sr-only">
        {t('yearReview.title')}
      </h2>
      <div className="relative mx-auto flex h-full w-full max-w-[min(100%,calc(100dvh*9/16))] flex-col overflow-hidden bg-black sm:my-[2vh] sm:h-[96dvh] sm:max-w-[calc(96dvh*9/16)] sm:rounded-2xl">
        {answer.data ? (
          <Slides
            data={answer.data}
            place={workspace.data?.workspace.name ?? t('yearReview.thisWorkspace')}
            onClose={onClose}
          />
        ) : (
          <Waiting failed={answer.isError} onClose={onClose} />
        )}
      </div>
    </dialog>
  );
}

function Waiting({ failed, onClose }: { failed: boolean; onClose: () => void }) {
  const { t } = useT();
  return (
    <div className="flex h-full flex-col items-center justify-center gap-4 p-8 text-center">
      {failed ? (
        <>
          <p className="text-white/80">{t('yearReview.loadFailed')}</p>
          <button type="button" className={ROUND} onClick={onClose}>
            {t('yearReview.close')}
          </button>
        </>
      ) : (
        <p className="animate-pulse text-white/60" role="status">
          {t('yearReview.gathering')}
        </p>
      )}
    </div>
  );
}

type YearData = Parameters<typeof slidesFor>[0];

const QUIET =
  'rounded-full px-3 py-1.5 text-sm text-white/80 hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70';

/**
 * Arrows move, Space pauses, anywhere in the dialog; a shortcut held with
 * Alt, Ctrl or Cmd is left to the browser.
 */
function useSlideKeys(
  root: React.RefObject<HTMLElement | null>,
  next: () => void,
  previous: () => void,
  togglePause: () => void,
) {
  useEffect(() => {
    const dialog = root.current?.closest('dialog');
    if (!dialog) return;
    const actions: Record<string, () => void> = {
      ArrowRight: next,
      ArrowLeft: previous,
      ' ': togglePause,
    };
    function onKeyDown(event: KeyboardEvent) {
      const action = actions[event.key];
      if (!action || event.altKey || event.ctrlKey || event.metaKey) return;
      // Space on a focused button presses that button.
      if (event.key === ' ' && event.target instanceof HTMLButtonElement) return;
      event.preventDefault();
      action();
    }
    dialog.addEventListener('keydown', onKeyDown);
    return () => dialog.removeEventListener('keydown', onKeyDown);
  }, [root, next, previous, togglePause]);
}

function Slides({ data, place, onClose }: { data: YearData; place: string; onClose: () => void }) {
  const { t, locale } = useT();
  const stats = useMemo(() => yearStats(data.days, data.year), [data]);
  const slides = useMemo(() => slidesFor(data, stats), [data, stats]);
  const title = yearTitle(stats, data, locale);
  const [at, setAt] = useState(0);
  const [paused, setPaused] = useState(false);
  const reduced = useReducedMotion();
  const slide = slides[at] ?? 'intro';
  const last = at === slides.length - 1;

  const next = useCallback(() => setAt((was) => Math.min(slides.length - 1, was + 1)), [slides]);
  const previous = useCallback(() => setAt((was) => Math.max(0, was - 1)), []);
  const togglePause = useCallback(() => setPaused((was) => !was), []);
  const root = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLElement>(null);
  useSlideKeys(root, next, previous, togglePause);

  // Each new slide takes focus, so a screen reader reads it and a button
  // that has just gone (Next, on the last slide) never strands focus.
  const opened = useRef(false);
  // biome-ignore lint/correctness/useExhaustiveDependencies: at is the change signal
  useEffect(() => {
    if (opened.current) body.current?.focus({ preventScroll: true });
    opened.current = true;
  }, [at]);

  return (
    <div
      ref={root}
      className="relative flex h-full flex-col"
      style={{ background: slideBackground(slide) }}
    >
      <TopBar
        slides={slides}
        at={at}
        year={data.year}
        reduced={reduced}
        paused={paused}
        onPause={togglePause}
        onDone={next}
        onClose={onClose}
      />
      {last ? null : <TapZones onPrevious={previous} onNext={next} />}

      <section
        key={slide}
        ref={body}
        tabIndex={-1}
        aria-label={t('yearReview.slideOf', { at: at + 1, count: slides.length })}
        className="relative flex flex-1 flex-col items-start justify-center px-8 pb-24 pt-24 focus:outline-none"
      >
        {slide === 'summary' ? (
          <Summary
            data={data}
            stats={stats}
            title={title}
            locale={locale}
            onAgain={() => setAt(0)}
            onBack={previous}
          />
        ) : (
          <SlideBody slide={slide} counts={data} stats={stats} title={title} place={place} />
        )}
      </section>

      {last ? null : (
        <div className="absolute inset-x-0 bottom-0 z-20 flex justify-end px-6 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
          <button type="button" onClick={next} className={ROUND}>
            {t('yearReview.next')}
          </button>
        </div>
      )}
    </div>
  );
}

function TopBar({
  slides,
  at,
  year,
  reduced,
  paused,
  onPause,
  onDone,
  onClose,
}: {
  slides: readonly Slide[];
  at: number;
  year: number;
  reduced: boolean;
  paused: boolean;
  onPause: () => void;
  onDone: () => void;
  onClose: () => void;
}) {
  const { t } = useT();
  const last = at === slides.length - 1;
  return (
    <div className="absolute inset-x-0 top-0 z-20 px-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
      <Progress
        slides={slides}
        at={at}
        playing={!reduced && !paused}
        moving={!reduced && !last}
        onDone={onDone}
      />
      <div className="mt-3 flex items-center justify-between">
        <span className="text-sm font-medium text-white/80">Robis · {year}</span>
        <div className="flex gap-1">
          {!reduced && !last ? (
            <button type="button" onClick={onPause} className={QUIET}>
              {paused ? t('yearReview.play') : t('yearReview.pause')}
            </button>
          ) : null}
          <button
            type="button"
            onClick={onClose}
            aria-label={t('yearReview.closeLabel')}
            className={QUIET}
          >
            {t('yearReview.close')}
          </button>
        </div>
      </div>
    </div>
  );
}

/**
 * Back on the left third, on everywhere else, for a tap or a click. They
 * never take focus, so Space still pauses after one; keys do the same.
 */
function TapZones({ onPrevious, onNext }: { onPrevious: () => void; onNext: () => void }) {
  const keepFocus = (event: React.MouseEvent) => event.preventDefault();
  return (
    <>
      <button
        type="button"
        tabIndex={-1}
        aria-hidden="true"
        onMouseDown={keepFocus}
        onClick={onPrevious}
        className="absolute inset-y-0 left-0 z-10 w-1/3 cursor-w-resize"
      />
      <button
        type="button"
        tabIndex={-1}
        aria-hidden="true"
        onMouseDown={keepFocus}
        onClick={onNext}
        className="absolute inset-y-0 right-0 z-10 w-2/3 cursor-e-resize"
      />
    </>
  );
}

type Saving = 'idle' | 'busy' | 'saved' | 'failed';

const SAVE_NOTES: Record<Saving, MessageKey> = {
  idle: 'yearReview.save.idle',
  busy: 'yearReview.save.busy',
  saved: 'yearReview.save.saved',
  failed: 'yearReview.save.failed',
};

function SummaryTiles({ data, stats }: { data: YearData; stats: ReturnType<typeof yearStats> }) {
  const { plural } = useT();
  const tiles = [
    { label: plural('yearReview.daysHere', stats.activeDays), value: stats.activeDays },
    { label: plural('yearReview.inARow', stats.longestRun), value: stats.longestRun },
    { label: plural('yearReview.issuesDone', data.finished), value: data.finished },
    { label: plural('yearReview.messages', data.messages), value: data.messages },
  ];
  return (
    <ul className="mt-8 grid grid-cols-2 gap-3">
      {tiles.map((tile, place) => (
        // By place: a label changes between one and many.
        // biome-ignore lint/suspicious/noArrayIndexKey: four fixed tiles in a fixed order
        <li key={place} className="rounded-2xl border border-white/10 bg-white/[0.06] p-4">
          <span className="block text-3xl font-semibold tracking-tight">
            <CountUp value={tile.value} />
          </span>
          <span className="mt-1 block text-sm text-white/65">{tile.label}</span>
        </li>
      ))}
    </ul>
  );
}

function Summary({
  data,
  stats,
  title,
  locale,
  onAgain,
  onBack,
}: {
  data: YearData;
  stats: ReturnType<typeof yearStats>;
  title: string;
  locale: Locale;
  onAgain: () => void;
  onBack: () => void;
}) {
  const { t } = useT();
  const [saving, setSaving] = useState<Saving>('idle');

  async function save() {
    setSaving('busy');
    const saved = await saveYearPicture(data, stats, title, locale).catch(() => false);
    setSaving(saved ? 'saved' : 'failed');
  }

  return (
    <div className="year-rise w-full">
      <p className="text-sm font-medium text-white/60">
        {t('yearReview.yours', { year: String(data.year) })}
      </p>
      <h2 className="mt-3 text-balance text-4xl font-semibold leading-tight tracking-tight">
        {title}
      </h2>
      <SummaryTiles data={data} stats={stats} />
      <div className="mt-8 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={save}
          disabled={saving === 'busy'}
          className="rounded-full bg-white px-4 py-2 text-sm font-semibold text-black transition-transform hover:bg-white/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70 active:scale-[0.98] disabled:opacity-60"
        >
          {saving === 'busy' ? t('yearReview.saving') : t('yearReview.saveAsPicture')}
        </button>
        <button type="button" onClick={onAgain} className={ROUND}>
          {t('yearReview.again')}
        </button>
        <button type="button" onClick={onBack} className={ROUND}>
          {t('yearReview.back')}
        </button>
      </div>
      <p className="mt-4 text-xs text-white/50" role="status">
        {t(SAVE_NOTES[saving])}
      </p>
    </div>
  );
}

/** A bar per slide: full behind, filling now, empty ahead; the filling one moves on when full. */
function Progress({
  slides,
  at,
  playing,
  moving,
  onDone,
}: {
  slides: readonly Slide[];
  at: number;
  playing: boolean;
  moving: boolean;
  onDone: () => void;
}) {
  return (
    <div className="flex gap-1" aria-hidden="true">
      {slides.map((slide, place) => {
        const filling = place === at && moving;
        return (
          <span key={slide} className="h-0.5 flex-1 overflow-hidden rounded-full bg-white/30">
            <span
              key={place === at ? `${slide}:showing` : slide}
              onAnimationEnd={filling ? onDone : undefined}
              className={`block h-full rounded-full bg-white ${fillOf(place, at, moving)}`}
              style={filling ? fillingStyle(playing) : undefined}
            />
          </span>
        );
      })}
    </div>
  );
}

/** A bar's fill: full behind, filling (or full, without motion) now, empty ahead. */
function fillOf(place: number, at: number, moving: boolean): string {
  if (place < at) return 'w-full';
  if (place > at) return 'w-0';
  return moving ? 'story-progress w-full' : 'w-full';
}

function fillingStyle(playing: boolean) {
  return { animationDuration: `${SLIDE_MS}ms`, animationPlayState: playing ? 'running' : 'paused' };
}
