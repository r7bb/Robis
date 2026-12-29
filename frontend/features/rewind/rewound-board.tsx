'use client';

import {
  type Avatar as AvatarRef,
  type BoardColumn,
  type contracts,
  ISSUE_PRIORITIES,
  type IssuePriority,
  type IssueStatus,
  type ResponseOf,
} from '@robis/shared';
import Link from 'next/link';
import { Avatar } from '../../components/ui/avatar.tsx';
import { PriorityBadge } from '../../components/ui/badges.tsx';
import { dayLine } from '../../lib/i18n/format.ts';
import { useT } from '../../lib/i18n/locale-context.tsx';
import { statusLabel } from '../../lib/status-names.ts';
import { columnClass, columnsClass } from '../board/board-classes.ts';
import { ColumnHeading } from '../board/column-head.tsx';
import type { SinceMark } from './rewind-model.ts';

export type RewindCard = ResponseOf<(typeof contracts)['projects.rewind']>['issues'][number];
/** A card on the board now, for Compare with now. */
export type NowCard = {
  id: string;
  key: string;
  title: string;
  status: IssueStatus;
  stateId?: string | null;
  pending?: boolean;
};
/** What Compare with now found (`compareWithNow`), or null with it off. */
export type SinceNow = { marks: ReadonlyMap<string, SinceMark>; added: readonly NowCard[] } | null;

const isPriority = (value: unknown): value is IssuePriority =>
  typeof value === 'string' && (ISSUE_PRIORITIES as readonly string[]).includes(value);

/** A card drawn on the rewound board: one from then, or, comparing, one added since. */
type Drawn =
  | { kind: 'then'; card: RewindCard; since?: SinceMark }
  | { kind: 'added'; card: NowCard };

/** The key of the lane for cards whose column the record does not know. */
const UNKNOWN = 'rewind-unknown';

/**
 * The board as it was (R5): its columns, read only, each card as the
 * record had it, and with Compare with now, a word on each card that has
 * moved or gone since and the cards added since drawn with a dashed edge in
 * the columns they are in now. A card whose column the record does not know
 * takes the one it is in now, as nothing since moved it (the API reads a
 * later move for those that did); one that is gone too sits in a lane of
 * its own.
 */
export function RewoundBoard({
  workspaceId,
  columns,
  keyOf,
  cards,
  now,
  diff,
  names,
  avatars,
  labels,
}: {
  workspaceId: string;
  /** The board's columns now, which the past cards are drawn in. */
  columns: readonly BoardColumn[];
  keyOf: (card: { status: IssueStatus; stateId?: string | null }) => string;
  cards: readonly RewindCard[];
  now: readonly NowCard[];
  diff: SinceNow;
  names: ReadonlyMap<string, string>;
  avatars: ReadonlyMap<string, AvatarRef>;
  labels: ReadonlyMap<string, string>;
}) {
  const { locale } = useT();
  const nowById = new Map(now.map((card) => [card.id, card]));
  const placed = cards.map((card) => {
    const status = card.status ?? nowById.get(card.id)?.status;
    const stateId = card.status ? card.stateId : nowById.get(card.id)?.stateId;
    return { card, column: status ? keyOf({ status, stateId: stateId ?? null }) : UNKNOWN };
  });
  const columnName = (key: string) => {
    const column = columns.find((c) => c.key === key);
    return column?.name ?? statusLabel((column?.status ?? key) as IssueStatus, locale);
  };
  const drawnIn = (key: string): Drawn[] => [
    ...placed
      .filter((p) => p.column === key)
      .map((p): Drawn => ({ kind: 'then', card: p.card, since: diff?.marks.get(p.card.id) })),
    ...(diff?.added ?? [])
      .filter((card) => keyOf(card) === key)
      .map((card): Drawn => ({ kind: 'added', card })),
  ];
  const unknown = drawnIn(UNKNOWN);
  const lanes: readonly (BoardColumn | null)[] = unknown.length > 0 ? [...columns, null] : columns;

  return (
    <div data-rewound-board="" className={columnsClass(false)}>
      {lanes.map((column) => {
        const key = column?.key ?? UNKNOWN;
        const drawn = drawnIn(key);
        return (
          <section key={key} data-column={key} className={columnClass(false)}>
            <div className="mb-2 flex min-h-6 items-center px-1">
              {column ? (
                <ColumnHeading
                  status={column.status}
                  own={
                    column.name && column.colour
                      ? { name: column.name, colour: column.colour }
                      : null
                  }
                  count={drawn.filter((d) => d.kind === 'then').length}
                />
              ) : (
                <UnknownHeading count={drawn.length} />
              )}
            </div>
            <ul className="flex flex-col gap-2">
              {drawn.map((item) => (
                <RewoundCard
                  key={`${item.kind}-${item.card.id}`}
                  workspaceId={workspaceId}
                  item={item}
                  columnName={columnName}
                  names={names}
                  avatars={avatars}
                  labels={labels}
                />
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}

function UnknownHeading({ count }: { count: number }) {
  const { t } = useT();
  return (
    <h2 className="flex min-w-0 items-center gap-2 text-sm font-medium text-content">
      <span className="truncate">{t('rewind.unknownColumn')}</span>
      <span className="text-xs font-normal tabular-nums text-faint">{count}</span>
    </h2>
  );
}

const CARD = 'rounded-lg border px-2.5 py-2';

/** One card, read only: its key and priority, its title linking to the issue, and what else the record knew. */
function RewoundCard({
  workspaceId,
  item,
  columnName,
  names,
  avatars,
  labels,
}: {
  workspaceId: string;
  item: Drawn;
  columnName: (key: string) => string;
  names: ReadonlyMap<string, string>;
  avatars: ReadonlyMap<string, AvatarRef>;
  labels: ReadonlyMap<string, string>;
}) {
  const { t } = useT();
  const added = item.kind === 'added';
  const card = item.card;
  const then = item.kind === 'then' ? item.card : null;
  const since = item.kind === 'then' ? item.since : undefined;
  const title = card.title ?? t('rewind.untitled');
  return (
    <li
      data-rewind-card={card.id}
      data-since={added ? 'added' : (since?.kind ?? undefined)}
      className={`${CARD} ${added ? 'border-dashed border-muted/60 bg-transparent' : 'border-line/80 bg-raised shadow-card'}`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="whitespace-nowrap font-mono text-[0.65625rem] tracking-tight text-faint">
          {card.key}
        </span>
        {then && isPriority(then.priority) ? <PriorityBadge priority={then.priority} /> : null}
      </div>
      <Link
        href={`/workspaces/${workspaceId}/issues/${card.id}`}
        className="mt-1 block break-words rounded text-pretty text-[0.8125rem] font-medium leading-[18px] text-content decoration-muted/50 underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-soft"
      >
        {title}
      </Link>
      {then ? <Facts card={then} names={names} avatars={avatars} labels={labels} /> : null}
      {added ? <SinceWord text={t('rewind.since.added')} /> : null}
      {since?.kind === 'removed' ? <SinceWord text={t('rewind.since.removed')} /> : null}
      {since?.kind === 'moved' ? (
        <SinceWord text={t('rewind.since.moved', { column: columnName(since.to) })} />
      ) : null}
    </li>
  );
}

/** The word Compare with now puts on a card. */
function SinceWord({ text }: { text: string }) {
  return (
    <p className="mt-1.5 inline-flex rounded bg-amber-400/15 px-1.5 py-0.5 text-[0.6875rem] font-medium text-amber-200">
      {text}
    </p>
  );
}

/** What the record knew of a card besides its column and title: labels, due day, owner. */
function Facts({
  card,
  names,
  avatars,
  labels,
}: {
  card: RewindCard;
  names: ReadonlyMap<string, string>;
  avatars: ReadonlyMap<string, AvatarRef>;
  labels: ReadonlyMap<string, string>;
}) {
  const { t } = useT();
  const named = (card.labels ?? []).flatMap((id) => {
    const name = labels.get(id);
    return name ? [{ id, name }] : [];
  });
  const owner = card.assignee
    ? card.assignee.kind === 'person'
      ? { id: card.assignee.id, name: names.get(card.assignee.id) ?? t('rewind.formerMember') }
      : { id: null, name: t('rewind.formerMember') }
    : null;
  if (named.length === 0 && !card.dueOn && !owner) return null;
  return (
    <div className="mt-2 flex items-center justify-between gap-2">
      <span className="flex min-w-0 flex-wrap items-center gap-1">
        {named.map((label) => (
          <span
            key={label.id}
            className="max-w-full truncate rounded border border-line px-1 text-[0.625rem] text-muted"
          >
            {label.name}
          </span>
        ))}
        {card.dueOn ? (
          <span className="text-[0.625rem] text-muted">
            {t('rewind.due', { day: dayLine(card.dueOn.slice(0, 10)) })}
          </span>
        ) : null}
      </span>
      {owner ? (
        <span title={owner.name} className="shrink-0">
          <Avatar
            name={owner.name}
            seed={owner.id ?? 'former'}
            avatar={owner.id ? (avatars.get(owner.id) ?? null) : null}
            size="sm"
          />
          <span className="sr-only">{t('rewind.owner', { name: owner.name })}</span>
        </span>
      ) : null}
    </div>
  );
}
