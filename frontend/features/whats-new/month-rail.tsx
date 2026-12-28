'use client';

import { useEffect, useState } from 'react';
import { monthAnchor } from './timeline.ts';

type Month = { key: string; label: string; count: number };

/**
 * The months beside the list, as links, with the one you are reading
 * marked. An IntersectionObserver watches the month sections rather than
 * a scroll listener: it calls back only when a section crosses the line,
 * not on every frame the page moves.
 */
export function MonthRail({ months }: { months: readonly Month[] }) {
  const active = useActiveMonth(months);

  if (months.length < 2) return null;
  return (
    <nav aria-label="Months" data-wn-rail="">
      <ol className="flex flex-wrap gap-x-5 gap-y-2 lg:flex-col lg:gap-y-1">
        {months.map((month) => (
          <li key={month.key}>
            <a
              href={`#${monthAnchor(month.key)}`}
              aria-current={active === month.key ? 'location' : undefined}
              className={`flex items-center gap-3 rounded py-1 text-sm transition-colors duration-[var(--micro)] ease-[var(--ease)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft ${
                active === month.key ? 'text-content' : 'text-muted hover:text-content'
              }`}
            >
              {month.label}
              <span className="font-mono text-[0.6875rem] tabular-nums text-faint">
                {month.count}
              </span>
            </a>
          </li>
        ))}
      </ol>
    </nav>
  );
}

/** The top fraction of the screen a month must reach into to count as the one being read. */
const READING_BAND = '0px 0px -65% 0px';

function useActiveMonth(months: readonly Month[]): string | null {
  const [active, setActive] = useState<string | null>(months[0]?.key ?? null);
  const keys = months.map((month) => month.key).join(' ');

  // `keys` stands for `months`, whose identity changes every render.
  useEffect(() => {
    const order = keys.split(' ').filter(Boolean);
    const sections = order
      .map((key) => document.getElementById(monthAnchor(key)))
      .filter((section): section is HTMLElement => section !== null);
    if (sections.length === 0 || typeof IntersectionObserver === 'undefined') return;

    const inBand = new Set<string>();
    const observer = new IntersectionObserver(
      (changes) => {
        for (const change of changes) {
          const key = change.target.id.replace(/^month-/, '');
          if (change.isIntersecting) inBand.add(key);
          else inBand.delete(key);
        }
        // Between two months, or above the list, the last one read stays marked.
        const first = order.find((key) => inBand.has(key));
        if (first) setActive(first);
      },
      { rootMargin: READING_BAND },
    );
    for (const section of sections) observer.observe(section);
    return () => observer.disconnect();
  }, [keys]);

  return active;
}
