'use client';

import { useEffect, useRef, useState } from 'react';
import { lastSeenEntry, newSince, rememberSeenEntry } from '../../lib/whats-new-seen.ts';
import type { Area, Entry } from '../landing/changelog.ts';
import { entrySlug, matchesSearch } from '../landing/whats-new-search.ts';

/** What a row shows closed: the rest of an entry arrives already rendered. */
export type Row = Pick<Entry, 'title' | 'date' | 'area' | 'brief'> & {
  /** Ships something usable end to end (the entry has a `feature`). */
  usable: boolean;
};

type Filters = { query: string; area: Area | null };

/** Longer than an entry takes to fold away, so the page above has stopped moving. */
const SETTLE_MS = 600;

/**
 * The list's place in the address: read once on arriving (the search, the
 * area, and the entry the hash names, opened and brought into view), then
 * kept as they change, without filling the history.
 *
 * Any link to `#an-entry` on the page works the same way after that: the
 * shipping grid's days, the latest entry's card, a pasted address. If the
 * filters hide the entry they are cleared, since a link that lands on
 * nothing is a broken link.
 */
export function useListAddress(
  rows: readonly Row[],
  areas: readonly Area[],
  now: Filters & { open: string | null },
  set: {
    setQuery: (query: string) => void;
    setArea: (area: Area | null) => void;
    setOpen: (title: string | null) => void;
  },
) {
  const [read, setRead] = useState(false);
  const [target, setTarget] = useState<{ title: string } | null>(null);
  const filters = useRef<Filters>(now);
  useEffect(() => {
    filters.current = { query: now.query, area: now.area };
  }, [now.query, now.area]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: the setters are stable; `rows` arrives once from the server.
  useEffect(() => {
    const jump = (slug: string, current: Filters) => {
      const row = rows.find((candidate) => entrySlug(candidate.title) === slug);
      if (!row) return;
      const hidden =
        (current.area !== null && row.area !== current.area) || !matchesSearch(row, current.query);
      if (hidden) {
        set.setArea(null);
        set.setQuery('');
      }
      set.setOpen(row.title);
      // A fresh object each time, so a second jump to the same entry still moves.
      setTarget({ title: row.title });
    };

    const params = new URLSearchParams(window.location.search);
    const arrived: Filters = {
      query: params.get('q') ?? '',
      area: areas.find((candidate) => candidate === params.get('area')) ?? null,
    };
    set.setQuery(arrived.query);
    set.setArea(arrived.area);
    jump(window.location.hash.slice(1), arrived);
    setRead(true);

    const onHash = () => jump(window.location.hash.slice(1), filters.current);
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  useEffect(() => {
    if (!target) return;
    const slug = entrySlug(target.title);
    const bring = () => document.getElementById(slug)?.scrollIntoView({ block: 'start' });
    const frame = requestAnimationFrame(() => {
      bring();
      // The keyboard lands where the eye does: on the entry's own button.
      document
        .getElementById(slug)
        ?.querySelector<HTMLButtonElement>('button[aria-expanded]')
        ?.focus({ preventScroll: true });
    });
    // Again once whatever was open above it has folded away.
    const settle = window.setTimeout(bring, SETTLE_MS);
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(settle);
    };
  }, [target]);

  useEffect(() => {
    if (!read) return;
    const params = new URLSearchParams();
    if (now.query.trim()) params.set('q', now.query.trim());
    if (now.area) params.set('area', now.area);
    const search = params.toString();
    // The newest opens by itself, so it needs no anchor to say so.
    const hash = now.open && now.open !== rows[0]?.title ? `#${entrySlug(now.open)}` : '';
    window.history.replaceState(
      null,
      '',
      `${window.location.pathname}${search ? `?${search}` : ''}${hash}`,
    );
  }, [read, rows, now.query, now.area, now.open]);
}

/**
 * The entries added since this device last opened the page, read once on
 * arrival; the newest is then remembered, so the next visit starts there.
 */
export function useFreshSinceLastVisit(rows: readonly Row[]): ReadonlySet<string> {
  const [fresh, setFresh] = useState<ReadonlySet<string>>(() => new Set());
  // The rows come from the server once, so this runs once per visit.
  useEffect(() => {
    const newest = rows[0]?.title;
    if (!newest) return;
    setFresh(
      newSince(
        rows.map((row) => row.title),
        lastSeenEntry(),
      ),
    );
    rememberSeenEntry(newest);
  }, [rows]);
  return fresh;
}
