'use client';

import type { NotificationItem } from '../lib/api.ts';
import { type CatchUpCard, cardPlace } from '../lib/catch-up-deck.ts';
import { useT } from '../lib/i18n/locale-context.tsx';
import { whyPriority } from '../lib/priority-inbox.ts';
import { ago, formatExact } from '../lib/time.ts';
import { bodyFor, headlineFor } from './inbox-entry.tsx';
import { PriorityReasonLine } from './priority-reason.tsx';
import { Avatar } from './ui/avatar.tsx';

/** How a card looks, wherever it sits in the deck: the top one, the one behind, or one flying off. */
export const CARD_LOOK =
  'deck-card group/deck absolute inset-0 flex flex-col [justify-content:safe_center] overflow-hidden rounded-2xl border border-line bg-raised p-5 text-left text-content shadow-xl';

const MARK =
  'pointer-events-none absolute top-4 hidden rounded-full bg-accent px-3 py-1 text-xs font-semibold text-accent-contrast';

/**
 * The word over a card being pulled: what letting go there does, on the
 * side the card is leaving from, so it stays in sight as the card goes.
 */
function GoingMark() {
  const { t } = useT();
  return (
    <span aria-hidden="true">
      <span className={`${MARK} left-4 group-data-[going=done]/deck:inline`}>
        {t('entry.done')}
      </span>
      <span className={`${MARK} right-4 group-data-[going=snooze]/deck:inline`}>
        {t('entry.snooze')}
      </span>
      <span className={`${MARK} left-1/2 -translate-x-1/2 group-data-[going=open]/deck:inline`}>
        {t('deck.open')}
      </span>
    </span>
  );
}

/**
 * What one catch-up card says: why it needs you (in Priority), who did
 * what and to what, where, when, and the words the entry already carries
 * (a comment's, a reply's). A direct message never shows its words here,
 * as in the inbox.
 */
export function CatchUpCardFace({
  card,
  today,
  now,
}: {
  card: CatchUpCard<NotificationItem>;
  today: string;
  now: number;
}) {
  const { locale } = useT();
  const { item, more } = card;
  const why = whyPriority(item, today, now, locale);
  const body = bodyFor(item, why !== null, locale);
  const place = cardPlace(item);
  // A place named as the words already say it would only be said twice.
  const placeName = place?.name && place.name !== body ? place.name : null;

  return (
    <>
      <GoingMark />
      {why ? <PriorityReasonLine why={why} /> : null}
      <span className="mt-1 flex items-start gap-3">
        {item.actorName ? (
          <Avatar name={item.actorName} seed={item.actorId ?? undefined} size="lg" />
        ) : null}
        <span className="min-w-0 flex-1">
          <span className="block text-base leading-snug text-content">
            {headlineFor(item, why !== null, locale)}
          </span>
          <time
            dateTime={item.createdAt}
            title={formatExact(item.createdAt)}
            className="mt-1 block text-xs text-muted"
          >
            {ago(item.createdAt, now)}
          </time>
        </span>
      </span>
      {place ? (
        <span className="mt-4 block truncate text-xs text-muted">
          <span className="font-medium text-content/80">{place.area}</span>
          {placeName ? ` · ${placeName}` : null}
        </span>
      ) : null}
      {body ? (
        <span className="mt-3 block min-h-0 overflow-hidden">
          <span className="line-clamp-[9] block border-l-2 border-line pl-3 text-[15px] leading-relaxed text-content/90">
            {body}
          </span>
        </span>
      ) : (
        <span className="flex-1" />
      )}
      {more > 0 ? (
        <span className="mt-3 block text-xs text-muted">
          and {more} more {more === 1 ? 'comment' : 'comments'} on it
        </span>
      ) : null}
    </>
  );
}
