'use client';

import { contracts } from '@robis/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { call } from '../../lib/api.ts';
import { formatDate } from '../../lib/i18n/format.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';

/**
 * Your calendar feed (B8): one private address a calendar app subscribes
 * to, for your meetings in every workspace you are in. The address is
 * shown once, when it is made; making another replaces it, and turning it
 * off makes the old one stop working at once. It can also carry your open
 * issues on their due days, if you turn that on.
 */

const FIELD =
  'w-full rounded-md border border-line bg-surface px-3 py-2 font-mono text-xs text-content focus:border-accent-soft focus:outline-none';
const BUTTON =
  'rounded-md bg-accent px-3 py-1.5 text-sm font-medium text-accent-contrast transition hover:bg-accent-hover disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/60';
const QUIET_BUTTON =
  'rounded-md border border-line px-3 py-1.5 text-sm text-muted transition-colors hover:bg-surface hover:text-content disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft';

const FEED_KEY = ['calendar-feed'] as const;

const dateOf = (iso: string) => formatDate(iso);

/**
 * Whether the feed also carries your open issues, each as an all-day event
 * on the day it is due. Off until turned on, since it widens what the
 * address shows; the answer replaces the cached status, so the box follows.
 */
function DueIssuesSwitch({ on }: { on: boolean }) {
  const { t } = useT();
  const queryClient = useQueryClient();
  const set = useMutation({
    mutationFn: (dueIssues: boolean) =>
      call(contracts['calendar.updateFeed'], { body: { dueIssues } }),
    onSuccess: (answer) => queryClient.setQueryData(FEED_KEY, answer),
  });
  const shownOn = set.isPending ? (set.variables ?? on) : on;

  return (
    <div className="rounded-lg border border-line/70 bg-surface px-4 py-3">
      <label className="flex items-start justify-between gap-4">
        <span>
          <span className="block text-content">{t('calFeed.dueTitle')}</span>
          <span className="block max-w-[60ch] text-xs text-faint">{t('calFeed.dueBody')}</span>
        </span>
        <input
          type="checkbox"
          checked={shownOn}
          aria-disabled={set.isPending}
          onChange={(event) => {
            if (set.isPending) return;
            set.mutate(event.target.checked);
          }}
          className="mt-0.5 h-4 w-4 shrink-0 accent-accent"
        />
      </label>
      {set.isError ? (
        <p role="alert" className="mt-2 text-xs text-danger-soft">
          {t('calFeed.notSaved')}
        </p>
      ) : null}
    </div>
  );
}

export function CalendarFeed() {
  const { t } = useT();
  const queryClient = useQueryClient();
  const status = useQuery({
    queryKey: FEED_KEY,
    queryFn: () => call(contracts['calendar.feed']),
  });
  const [shown, setShown] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const make = useMutation({
    mutationFn: () => call(contracts['calendar.createFeed']),
    onSuccess: (made) => {
      setShown(made.url);
      setCopied(false);
      void queryClient.invalidateQueries({ queryKey: FEED_KEY });
    },
  });
  const revoke = useMutation({
    mutationFn: () => call(contracts['calendar.revokeFeed']),
    onSuccess: () => {
      setShown(null);
      void queryClient.invalidateQueries({ queryKey: FEED_KEY });
    },
  });
  const busy = make.isPending || revoke.isPending;
  const feed = status.data?.feed ?? null;

  async function copy(url: string) {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="space-y-3 text-sm text-muted">
      <p className="max-w-[65ch] leading-relaxed">{t('calFeed.lead')}</p>

      {shown ? (
        <div className="space-y-2">
          <label className="block text-xs text-faint" htmlFor="calendar-feed-url">
            {t('calFeed.shownOnce')}
          </label>
          <div className="flex gap-2">
            <input
              id="calendar-feed-url"
              readOnly
              value={shown}
              className={FIELD}
              onFocus={(event) => event.currentTarget.select()}
            />
            <button type="button" className={QUIET_BUTTON} onClick={() => void copy(shown)}>
              {copied ? t('calFeed.copied') : t('calFeed.copy')}
            </button>
          </div>
          <p className="text-xs text-faint">{t('calFeed.paste')}</p>
        </div>
      ) : null}

      {feed ? <DueIssuesSwitch on={feed.dueIssues} /> : null}

      {status.isPending ? null : feed ? (
        <div className="flex flex-wrap items-center gap-2">
          <p className="mr-auto text-xs text-faint">
            {t('calFeed.onSince', { date: dateOf(String(feed.createdAt)) })}
          </p>
          <button
            type="button"
            className={QUIET_BUTTON}
            disabled={busy}
            onClick={() => make.mutate()}
          >
            {t('calFeed.newAddress')}
          </button>
          <button
            type="button"
            className={QUIET_BUTTON}
            disabled={busy}
            onClick={() => revoke.mutate()}
          >
            {t('calFeed.turnOff')}
          </button>
        </div>
      ) : (
        <button type="button" className={BUTTON} disabled={busy} onClick={() => make.mutate()}>
          {t('calFeed.make')}
        </button>
      )}

      {make.isError || revoke.isError ? (
        <p role="alert" className="text-xs text-danger-soft">
          {t('calFeed.failed')}
        </p>
      ) : null}
    </div>
  );
}
