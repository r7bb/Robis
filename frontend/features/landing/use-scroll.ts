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
 * Whether the element is on screen now, both ways (unlike `useInView`).
 *
 * For anything that moves on its own: it runs while it can be seen and
 * stops when scrolled away, so a page left open in a tab costs nothing.
 */
export function useOnScreen<T extends HTMLElement>(): [RefObject<T | null>, boolean] {
  const ref = useRef<T>(null);
  const [onScreen, setOnScreen] = useState(false);

  useEffect(() => {
    const element = ref.current;
    if (!element || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(([entry]) =>
      setOnScreen(entry?.isIntersecting === true),
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  return [ref, onScreen];
}

/** The band at the top of the screen the header sits in, as a share of the height. */
const HEADER_BAND = 0.08;

/**
 * Whether the element is under the header right now: it covers the thin
 * band at the very top of the screen. The landing uses it to turn the
 * header dark while the dark chapter is behind it.
 */
export function useUnderHeader<T extends HTMLElement>(): [RefObject<T | null>, boolean] {
  const ref = useRef<T>(null);
  const [under, setUnder] = useState(false);

  useEffect(() => {
    const element = ref.current;
    if (!element || typeof IntersectionObserver === 'undefined') return;
    const bottom = `-${Math.round((1 - HEADER_BAND) * 100)}%`;
    const observer = new IntersectionObserver(
      ([entry]) => setUnder(entry?.isIntersecting === true),
      { rootMargin: `0px 0px ${bottom} 0px` },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  return [ref, under];
}

/** How much of an element must be on screen before it plays in. */
const PLAY_AT = 0.5;

/**
 * Marks the element `data-playing` the first time enough of it is on
 * screen, and leaves it so: the questions play in once, not on every pass.
 *
 * Given a `cue`, it waits for that instead: a marker placed further down,
 * so the clip starts on the first scroll rather than on arrival. A cue
 * already scrolled past (the page reloaded further down) plays it at once,
 * so it is never left waiting for a scroll that has already happened.
 */
export function usePlayOnce<T extends HTMLElement>(
  cue?: RefObject<HTMLElement | null>,
): RefObject<T | null> {
  const ref = useRef<T>(null);
  useEffect(() => {
    const element = ref.current;
    const watched = cue?.current ?? element;
    if (!element || !watched || typeof IntersectionObserver === 'undefined') {
      element?.setAttribute('data-playing', '');
      return;
    }
    const observer = new IntersectionObserver(
      ([entry]) => {
        const passed = entry !== undefined && entry.boundingClientRect.bottom < 0;
        if (!entry?.isIntersecting && !passed) return;
        element.setAttribute('data-playing', '');
        observer.disconnect();
      },
      { threshold: cue ? 0 : PLAY_AT },
    );
    observer.observe(watched);
    return () => observer.disconnect();
  }, [cue]);
  return ref;
}
