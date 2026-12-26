'use client';

import { type KeyboardEvent, useEffect, useRef, useState } from 'react';
import { useT } from '../../lib/i18n/locale-context.tsx';
import type { MessageKey } from '../../lib/i18n/messages/en.ts';
import { segmentedStyle } from '../../lib/segmented.ts';
import { linkedPostId } from './feed-model.ts';

/**
 * The feed's two tabs: Following, only the people and spaces you follow,
 * quiet; Everyone, the whole workspace with all that is happening in it
 * (the check-in, the day's shots, celebrations, how the projects are doing)
 * above the posts, less anyone you muted. The tab you left on is remembered
 * in this browser.
 */

const FEED_TABS = ['following', 'everyone', 'saved'] as const;
export type FeedTab = (typeof FEED_TABS)[number];

const LABELS: Record<FeedTab, MessageKey> = {
  following: 'feed.tab.following',
  everyone: 'feed.tab.everyone',
  saved: 'feed.tab.saved',
};

const tabKey = (workspaceId: string) => `robis-feed-tab:${workspaceId}`;
const isTab = (value: unknown): value is FeedTab =>
  typeof value === 'string' && (FEED_TABS as readonly string[]).includes(value);

export const tabId = (tab: FeedTab) => `feed-tab-${tab}`;
export const panelId = (tab: FeedTab) => `feed-panel-${tab}`;

export function useFeedTab(workspaceId: string): [FeedTab, (tab: FeedTab) => void] {
  const [tab, setTab] = useState<FeedTab>('everyone');
  useEffect(() => {
    try {
      // A link to one post opens on Everyone, where any post can be.
      if (linkedPostId(window.location.hash)) return;
      const stored = window.localStorage.getItem(tabKey(workspaceId));
      if (isTab(stored)) setTab(stored);
    } catch {
      // Storage refused: the feed opens on Everyone.
    }
  }, [workspaceId]);
  const choose = (next: FeedTab) => {
    setTab(next);
    try {
      window.localStorage.setItem(tabKey(workspaceId), next);
    } catch {
      // Remembered for this visit only.
    }
  };
  return [tab, choose];
}

export function FeedTabs({
  tab,
  onChange,
  waiting,
}: {
  tab: FeedTab;
  onChange: (tab: FeedTab) => void;
  /** Something on Everyone is waiting for you, such as this week's check-in. */
  waiting: boolean;
}) {
  const { t } = useT();
  const buttons = useRef<Record<FeedTab, HTMLButtonElement | null>>({
    following: null,
    everyone: null,
    saved: null,
  });

  // Arrow keys move between tabs, as a tab list does (WAI-ARIA).
  function keys(event: KeyboardEvent<HTMLDivElement>) {
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    const next = FEED_TABS[(FEED_TABS.indexOf(tab) + step + FEED_TABS.length) % FEED_TABS.length]!;
    onChange(next);
    buttons.current[next]?.focus();
  }

  return (
    <div
      role="tablist"
      aria-label={t('feed.tabs')}
      onKeyDown={keys}
      className="segmented mt-6 grid grid-cols-3 gap-1 rounded-xl border border-line/70 bg-raised p-1 shadow-card"
      style={segmentedStyle(FEED_TABS.length, FEED_TABS.indexOf(tab), {
        radius: '8px',
        pill: 'surface',
      })}
    >
      {FEED_TABS.map((id) => (
        <button
          key={id}
          ref={(element) => {
            buttons.current[id] = element;
          }}
          id={tabId(id)}
          type="button"
          role="tab"
          aria-selected={tab === id}
          aria-controls={panelId(id)}
          tabIndex={tab === id ? 0 : -1}
          onClick={() => onChange(id)}
          className={`relative rounded-lg px-3 py-1.5 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft ${
            tab === id ? 'font-medium text-content' : 'text-muted hover:text-content'
          }`}
        >
          {t(LABELS[id])}
          {id === 'everyone' && waiting ? (
            <>
              <span
                aria-hidden="true"
                className="ml-1.5 inline-block size-1.5 shrink-0 rounded-full bg-accent align-middle"
              />
              <span className="sr-only"> {t('feed.tab.waiting')}</span>
            </>
          ) : null}
        </button>
      ))}
    </div>
  );
}
