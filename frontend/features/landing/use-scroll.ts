'use client';

import { type RefObject, useEffect, useRef, useState } from 'react';

/**
 * Scroll behaviour for the landing page, built on IntersectionObserver.
 *
 * Deliberately no `scroll` listener anywhere. A scroll handler runs on every
 * frame the page moves, on the main thread, and the usual fix (throttling)
 * trades jank for lag. IntersectionObserver does the same work off the main
 * thread and only calls back when something actually crosses a boundary.
 *
 * It is also why there is no animation library here. The whole page needs
 * two primitives -- "is this on screen" and "which step am I on" -- and both
 * are a dozen lines of platform API. Adding Motion or GSAP for that would be
 * a dependency, a bundle, and a second way of doing things.
 */

/** Honour the OS setting, and react if it changes mid-session. */
export function useReducedMotion(): boolean {
  // Starts false so the server and the first client render agree. A true
  // value here would be a hydration mismatch on every machine that prefers
  // reduced motion.
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReduced(query.matches);

    const onChange = (event: MediaQueryListEvent) => setReduced(event.matches);
    query.addEventListener('change', onChange);

    return () => query.removeEventListener('change', onChange);
  }, []);

  return reduced;
}

/**
 * True once the element has been scrolled into view, and true forever after.
 *
 * One-way on purpose: content that fades out again when you scroll back up
 * is a page fighting its reader. Disconnecting after the first hit also
 * means the observer costs nothing for the rest of the session.
 */
export function useInView<T extends HTMLElement>(): [RefObject<T | null>, boolean] {
  const ref = useRef<T>(null);
  const [shown, setShown] = useState(false);

  useEffect(() => {
    const element = ref.current;
    if (!element) return;

    // No IntersectionObserver (very old browsers, some test runners) means
    // show everything rather than show nothing.
    if (typeof IntersectionObserver === 'undefined') {
      setShown(true);
      return;
    }

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) return;

        setShown(true);
        observer.disconnect();
      },
      // A little inside the viewport, so a reveal finishes as the element
      // settles rather than starting the moment its first pixel appears.
      { rootMargin: '0px 0px -12% 0px', threshold: 0.15 },
    );

    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  return [ref, shown];
}

/**
 * True once the sentinel has scrolled up past the top of the viewport.
 *
 * The landing page puts the sentinel under its wordmark, so this answers
 * "has the name scrolled away", which is when the header takes over.
 *
 * Driven by an observer rather than by reading `scrollY`: it fires only when
 * the sentinel crosses the edge, where a scroll handler would run on every
 * frame to answer the same yes/no question. "Above" is checked explicitly,
 * because a sentinel below the fold, on a very short viewport, is also not
 * intersecting and must not count as scrolled.
 */
/** Far enough below the screen to cover any page, in pixels. */
const FAR_BELOW = 1_000_000;

export function useScrolled(): [RefObject<HTMLDivElement | null>, boolean] {
  const sentinel = useRef<HTMLDivElement>(null);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const element = sentinel.current;
    if (!element || typeof IntersectionObserver === 'undefined') return;

    const observer = new IntersectionObserver(
      ([entry]) =>
        setScrolled(Boolean(entry && !entry.isIntersecting && entry.boundingClientRect.top < 0)),
      // The root reaches far below the screen, so the sentinel counts as
      // in view anywhere under the top edge and out only once it is above
      // it. With the plain viewport a jump straight past it (an anchor, the
      // End key, a fast fling) never changed its state, so the callback
      // never fired and the header stayed see-through over the page.
      { threshold: 0, rootMargin: `0px 0px ${FAR_BELOW}px 0px` },
    );

    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  return [sentinel, scrolled];
}

/** Where the step line sits, as a fraction of the viewport from the top; matches the `rootMargin` below. */
const STEP_LINE = 0.85;

/**
 * The step being read: the last spacer whose top has reached the line, or
 * the first while none has. Past the end it stays on the last.
 */
export function stepAt(tops: readonly number[], line: number): number {
  let step = 0;
  for (const [index, top] of tops.entries()) {
    if (top <= line) step = index;
  }
  return step;
}

/**
 * Which step of a sticky sequence is currently being read.
 *
 * The pattern: a tall container, a `position: sticky` stage that stays put,
 * and one spacer per step scrolling past behind it. Each spacer is observed,
 * and whichever is crossing the middle of the viewport is the active step.
 *
 * Discrete steps rather than a continuous 0-to-1 progress value. Continuous
 * progress needs the scroll position on every frame; this needs a callback
 * only when the reader crosses from one step into the next, and the
 * cross-fade between them is a CSS transition the compositor owns.
 */
export function useActiveStep(count: number): [RefObject<HTMLDivElement | null>[], number] {
  // Refs are created once and kept, so the array identity is stable across
  // renders and the effect below does not re-subscribe on every paint.
  const refs = useRef<RefObject<HTMLDivElement | null>[]>([]);
  if (refs.current.length !== count) {
    refs.current = Array.from({ length: count }, (_, i) => refs.current[i] ?? { current: null });
  }

  const [active, setActive] = useState(0);

  useEffect(() => {
    const elements = refs.current.map((ref) => ref.current).filter((el) => el !== null);
    if (elements.length === 0 || typeof IntersectionObserver === 'undefined') return;

    const observer = new IntersectionObserver(
      // Read from where the spacers are rather than from which one entered:
      // a fast scroll or the Home key can jump clean over a short spacer, and
      // it would never report entering. Any crossing is enough to ask.
      () => {
        const line = window.innerHeight * STEP_LINE;
        setActive(
          stepAt(
            elements.map((element) => element.getBoundingClientRect().top),
            line,
          ),
        );
      },
      /*
       * A one-pixel line across the viewport. Collapsing the root to a
       * line means exactly one spacer can intersect at a time, so there is
       * never an ambiguous moment where two steps both claim to be active
       * and the stage flickers between them.
       *
       * The line sits low, at 85%, rather than at the middle. The
       * spacers follow a sticky stage, so scrolling stops once the
       * container's bottom reaches the viewport's -- and everything below
       * the line at that moment is never traversed. With the line at 50%
       * that dead zone was half a viewport, and the last step was active
       * for 45px of a 709px scroll: it showed for one sampled frame out
       * of eleven. Dropping the line to 85% shrinks the dead zone to 15%
       * of a viewport, which a short tail spacer then absorbs.
       */
      { rootMargin: '-85% 0px -15% 0px', threshold: 0 },
    );

    for (const element of elements) observer.observe(element);
    return () => observer.disconnect();
  }, []);

  return [refs.current, active];
}
