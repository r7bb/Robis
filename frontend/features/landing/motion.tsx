'use client';

import type { ReactNode } from 'react';
import { useInView } from './use-scroll.ts';

/**
 * The two moving parts the landing page is built from.
 *
 * Both degrade to "already finished" rather than "never starts". A reveal
 * that fails to fire must leave content visible, because invisible content
 * is a broken page and a missing animation is only a plainer one.
 */

/** Fades and lifts its children the first time they scroll into view. */
export function Reveal({
  children,
  delay = 0,
  className = '',
  as: Tag = 'div',
}: {
  children: ReactNode;
  /** Milliseconds, for staggering siblings. */
  delay?: number;
  className?: string;
  /** `li` when it is a list's item itself: a list holds items, not wrappers around them. */
  as?: 'div' | 'li';
}) {
  const [ref, shown] = useInView<HTMLDivElement & HTMLLIElement>();

  return (
    <Tag
      ref={ref}
      data-reveal=""
      data-shown={shown}
      style={{ '--reveal-delay': `${delay}ms` } as React.CSSProperties}
      className={className}
    >
      {children}
    </Tag>
  );
}
