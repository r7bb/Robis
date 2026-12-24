'use client';

import dynamic from 'next/dynamic';
import { type ReactNode, useEffect, useRef, useState } from 'react';

/**
 * Whether the element is in view or about to be: false until it first comes
 * within `rootMargin` of the viewport, then true for good (stage 3, item 33).
 * Where there is no IntersectionObserver, true at once.
 */
function useNearView<T extends Element>(rootMargin = '200px') {
  const ref = useRef<T>(null);
  const [near, setNear] = useState(false);

  useEffect(() => {
    const element = ref.current;
    if (!element || near) return;
    if (typeof IntersectionObserver === 'undefined') {
      setNear(true);
      return;
    }
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) {
          setNear(true);
          observer.disconnect();
        }
      },
      { rootMargin },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [near, rootMargin]);

  return { ref, near };
}

/**
 * Render `children` only once this spot is near the viewport, and `fallback`
 * until then. With a component loaded through `next/dynamic`, its code is
 * then fetched after the page has hydrated, not as part of it: the landing
 * becomes usable first and the heavy parts arrive as they come into view.
 */
export function WhenNear({
  children,
  fallback = null,
  className,
  id,
}: {
  children: ReactNode;
  fallback?: ReactNode;
  className?: string;
  /** An anchor on the spot itself, there before the code is, so a link can land on it. */
  id?: string;
}) {
  const { ref, near } = useNearView<HTMLDivElement>();
  return (
    <div ref={ref} id={id} className={className}>
      {near ? children : fallback}
    </div>
  );
}

/**
 * The landing's heavy piece, the WebGL dot field, in a chunk of its own
 * fetched only when rendered. It does not render on the server and appears
 * once its spot is near the viewport (`WhenNear`); until then the CSS dot
 * grid it draws over shows instead. Under `prefers-reduced-motion` it draws
 * one still frame.
 */
export const LazyField = dynamic(() => import('./dot-field.tsx').then((m) => m.DotField), {
  ssr: false,
});

/**
 * Cut the wire, the hands-on sync demo from How it works, on the landing
 * too. Two Yjs documents are not small, so it is a chunk of its own,
 * fetched only once its spot nears the viewport (`WhenNear`).
 */
export const LazyCutTheWire = dynamic(
  () => import('../how-it-works/cut-the-wire.tsx').then((m) => m.CutTheWire),
  { ssr: false },
);

/** The landing's rule toy (`make-a-rule.tsx`), fetched once its spot nears the screen. */
export const LazyMakeARule = dynamic(() => import('./make-a-rule.tsx').then((m) => m.MakeARule), {
  ssr: false,
});

/** The duplicate finder and the planner, tried by the visitor (`catch-the-duplicate.tsx`, `plan-a-project.tsx`). */
export const LazyCatchTheDuplicate = dynamic(
  () => import('./catch-the-duplicate.tsx').then((m) => m.CatchTheDuplicate),
  { ssr: false },
);

export const LazyPlanAProject = dynamic(
  () => import('./plan-a-project.tsx').then((m) => m.PlanAProject),
  { ssr: false },
);
