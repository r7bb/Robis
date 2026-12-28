'use client';

import { InfoIcon } from '@phosphor-icons/react';
import { CONTRIBUTION_FROM_TRAIL, durationText } from '@robis/shared';
import Link from 'next/link';
import { useId, useState } from 'react';
import { useT } from '../../lib/i18n/locale-context.tsx';
import {
  CATEGORY_COUNT,
  CATEGORY_HINT,
  CATEGORY_MORE,
  CATEGORY_TITLE,
  categoryAnchor,
  itemDay,
  kindLabel,
  type RecordCategory,
  type RecordItem,
  refHref,
  sourceBadge,
  sourceLabel,
} from './contribution-model.ts';

const RING = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft';

/**
 * One category of a record: from ten events up, the figure in words with
 * the events one press away; below ten, the events themselves (the ten
 * rule). Never a score, and never beside anyone else's.
 */
export function CategoryCard({
  workspaceId,
  entry,
}: {
  workspaceId: string;
  entry: RecordCategory;
}) {
  const { t, plural } = useT();
  const [open, setOpen] = useState(false);
  const listId = useId();
  const headingId = useId();
  const counted = entry.count !== null;
  return (
    <section
      id={categoryAnchor(entry.category)}
      aria-labelledby={headingId}
      className="flex scroll-mt-24 flex-col rounded-xl border border-line/70 bg-raised p-4 shadow-card"
    >
      <CardHead entry={entry} headingId={headingId} />
      {entry.count !== null ? (
        <>
          <p className="mt-3 text-balance text-lg font-semibold tracking-tight text-content tabular-nums">
            {plural(CATEGORY_COUNT[entry.category], entry.count)}
          </p>
          <TotalLine entry={entry} />
          <button
            type="button"
            aria-expanded={open}
            aria-controls={listId}
            onClick={() => setOpen((was) => !was)}
            className={`mt-2 self-start rounded text-xs font-medium text-accent-soft hover:underline ${RING}`}
          >
            {t(open ? 'contribution.hideEvents' : 'contribution.showEvents')}
          </button>
        </>
      ) : null}
      {!counted && entry.items.length === 0 ? (
        <p className="mt-3 text-xs text-muted">{t('contribution.nothing')}</p>
      ) : null}
      {!counted || open ? (
        <div id={listId}>
          <ItemList workspaceId={workspaceId} entry={entry} />
          {entry.more ? (
            <p className="mt-2 text-[0.6875rem] text-faint">
              {t('contribution.newest', { count: entry.items.length })}
            </p>
          ) : null}
        </div>
      ) : null}
      {entry.partial ? (
        <p className="mt-2 text-[0.6875rem] text-faint">{t('contribution.partial')}</p>
      ) : null}
    </section>
  );
}

/**
 * A card's title with where its events come from as a badge, one plain
 * line, and an info button that opens the longer definition and the full
 * sentence behind the badge: by press, tap or keyboard, never by hover
 * alone.
 */
function CardHead({ entry, headingId }: { entry: RecordCategory; headingId: string }) {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const sourceId = useId();
  const title = t(CATEGORY_TITLE[entry.category]);
  const more = CATEGORY_MORE[entry.category];
  const verifiable = CONTRIBUTION_FROM_TRAIL.includes(entry.category);
  return (
    <>
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
          <h3 id={headingId} className="text-sm font-medium text-content">
            {title}
          </h3>
          <span
            title={t(sourceLabel(entry.category))}
            aria-describedby={sourceId}
            className={`rounded-full border px-1.5 py-px text-[0.6875rem] font-medium leading-4 ${
              verifiable ? 'border-accent/40 text-accent-soft' : 'border-line text-muted'
            }`}
          >
            {t(sourceBadge(entry.category))}
          </span>
        </div>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={panelId}
          aria-label={t('contribution.more', { category: title })}
          onClick={() => setOpen((was) => !was)}
          className={`-m-2.5 inline-flex h-11 w-11 shrink-0 items-center sm:-m-1.5 sm:h-8 sm:w-8 justify-center rounded-md text-faint transition-colors hover:text-content aria-expanded:text-content ${RING}`}
        >
          <InfoIcon aria-hidden="true" className="h-4 w-4" />
        </button>
      </div>
      <p className="mt-0.5 text-pretty text-xs leading-relaxed text-muted">
        {t(CATEGORY_HINT[entry.category])}
      </p>
      <div
        id={panelId}
        hidden={!open}
        className="mt-2 space-y-1 rounded-lg bg-surface px-3 py-2 text-pretty text-xs leading-relaxed text-muted"
      >
        {more ? <p>{t(more)}</p> : null}
        <p id={sourceId}>
          <span className="font-medium text-content">{t(sourceBadge(entry.category))}.</span>{' '}
          {t(sourceLabel(entry.category))}
        </p>
      </div>
    </>
  );
}

/** Characters written or minutes logged over every event, where the category has them. */
function TotalLine({ entry }: { entry: RecordCategory }) {
  const { t } = useT();
  if (!entry.total) return null;
  const text =
    entry.category === 'time'
      ? t('contribution.loggedTotal', { time: durationText(entry.total.minutes) })
      : t('contribution.writtenTotal', {
          inserted: entry.total.inserted,
          removed: entry.total.removed,
        });
  return <p className="mt-0.5 text-xs text-muted tabular-nums">{text}</p>;
}

function ItemList({ workspaceId, entry }: { workspaceId: string; entry: RecordCategory }) {
  if (entry.items.length === 0) return null;
  return (
    <ul className="mt-3 divide-y divide-line/60 border-t border-line/60">
      {entry.items.map((item, index) => (
        <ItemRow
          // Events have no id of their own; their place in a fixed list is stable.
          // biome-ignore lint/suspicious/noArrayIndexKey: the list is never reordered in place
          key={index}
          workspaceId={workspaceId}
          entry={entry}
          item={item}
        />
      ))}
    </ul>
  );
}

function ItemRow({
  workspaceId,
  entry,
  item,
}: {
  workspaceId: string;
  entry: RecordCategory;
  item: RecordItem;
}) {
  const { t } = useT();
  const href = refHref(workspaceId, item.ref);
  const kind = kindLabel(item.kind);
  const label = refLabel(item.ref, t);
  const detail =
    item.minutes !== null
      ? durationText(item.minutes)
      : item.written
        ? t('contribution.written', {
            inserted: item.written.inserted,
            removed: item.written.removed,
          })
        : null;
  return (
    <li className="flex items-start justify-between gap-3 py-2">
      <div className="min-w-0">
        {href ? (
          <Link
            href={href}
            className={`block truncate rounded text-sm text-content hover:underline ${RING}`}
          >
            {label}
          </Link>
        ) : (
          <span className="block truncate text-sm text-content">{label}</span>
        )}
        {kind ? <span className="text-[0.6875rem] text-faint">{t(kind)}</span> : null}
      </div>
      <div className="shrink-0 text-right text-xs tabular-nums text-faint">
        {detail ? <div className="text-muted">{detail}</div> : null}
        <time dateTime={new Date(item.at).toISOString()}>{itemDay(item.at, entry.category)}</time>
      </div>
    </li>
  );
}

type Say = ReturnType<typeof useT>['t'];

/** What an event is about, in words. */
function refLabel(ref: RecordItem['ref'], t: Say): string {
  switch (ref.type) {
    case 'issue':
      return `${ref.key} ${ref.title}`;
    case 'ask':
      return t('contribution.askItem');
    case 'decision':
      return ref.title ?? t('contribution.decisionUntitled');
    default:
      return ref.title;
  }
}
